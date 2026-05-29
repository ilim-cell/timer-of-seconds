import { STORAGE_KEYS, defaultSettings, defaultTimerPrefs, loadJson, saveJson } from './helpers/storage.js';
import { createNotifier } from './helpers/notifications.js';
import { createTimerDisplay } from './helpers/timerDisplay.js';
import { createHistoryRenderer } from './helpers/history.js';
import { createPopupSheet } from './helpers/popupSheet.js';

const env = (typeof import.meta !== 'undefined' && import.meta?.env) ? import.meta.env : {};
const isDevRuntime = Boolean(env.DEV) || location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(location.hostname);
const useAppCheckDebugFallback = isDevRuntime || String(env.VITE_APPCHECK_DEBUG || '').toLowerCase() === 'true';
if (useAppCheckDebugFallback) {
    globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
}
const firebaseConfig = {
    apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyCyc-NyPfrpHN5yDANOQNhugd2k3U751rY',
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'timerofseconds.firebaseapp.com',
    databaseURL: env.VITE_FIREBASE_DATABASE_URL || 'https://timerofseconds-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: env.VITE_FIREBASE_PROJECT_ID || 'timerofseconds',
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'timerofseconds.firebasestorage.app',
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '101878712700',
    appId: env.VITE_FIREBASE_APP_ID || '1:101878712700:web:9913357c2bae9be4a37cf9'
};

const popupDesktop = window.matchMedia('(min-width: 768px)');
const popupMeta = {
    info: { eyebrow: 'Action', title: 'About' },
    timer: { eyebrow: 'Action', title: 'Timer' },
    account: { eyebrow: 'Action', title: 'Account' },
    settings: { eyebrow: 'Action', title: 'Settings' },
    history: { eyebrow: 'Action', title: 'History' }
};

// defaults moved to helpers/storage.js

const elements = {
    appShell: document.getElementById('appShell'),
    display: document.getElementById('timerDisplay'),
    timerTapTarget: document.getElementById('timerTapTarget'),
    glow: document.getElementById('ambientGlow'),
    targetInput: document.getElementById('targetInput'),
    startBtn: document.getElementById('startBtn'),
    useDurationBtn: document.getElementById('useDurationBtn'),
    emailInput: document.getElementById('emailInput'),
    passwordInput: document.getElementById('passwordInput'),
    emailPassBtn: document.getElementById('emailPassBtn'),
    logoutBtn: document.getElementById('logoutBtn'),
    userEmail: document.getElementById('userEmail'),
    loggedOutView: document.getElementById('loggedOutView'),
    loggedInView: document.getElementById('loggedInView'),
    actionBackdrop: document.getElementById('actionBackdrop'),
    actionPopup: document.getElementById('actionPopup'),
    actionPopupPanel: document.getElementById('actionPopupPanel'),
    actionPopupHandle: document.getElementById('actionPopupHandle'),
    actionPopupEyebrow: document.getElementById('actionPopupEyebrow'),
    actionPopupTitle: document.getElementById('actionPopupTitle'),
    actionPopupClose: document.getElementById('actionPopupClose'),
    timerPanelTarget: document.getElementById('timerPanelTarget'),
    timerFocusBtn: document.getElementById('timerFocusBtn'),
    timerChangeBtn: document.getElementById('timerChangeBtn'),
    timerPauseBtn: document.getElementById('timerPauseBtn'),
    timerCancelBtn: document.getElementById('timerCancelBtn'),
    clearHistoryBtn: document.getElementById('clearHistoryBtn'),
    navHistory: document.getElementById('navHistory'),
    historyDrawer: document.getElementById('historyDrawer'),
    historyList: document.getElementById('historyList'),
    durationPickerToggle: document.getElementById('durationPickerToggle'),
    lowPowerToggle: document.getElementById('lowPowerToggle'),
    // clock style controls removed
    openDatePickerBtn: document.getElementById('openDatePickerBtn'),
    bottomNotification: document.getElementById('bottomNotification'),
    notifText: document.getElementById('notificationText'),
    notifIcon: document.getElementById('notifIcon'),
    notifClose: document.getElementById('notifClose'),
    emailPassIcon: document.getElementById('emailPassIcon'),
    emailPassLabel: document.getElementById('emailPassLabel'),
    durationContainer: document.getElementById('durationContainer'),
    navButtons: Array.from(document.querySelectorAll('.nav-item[data-nav-action]')),
    popupSections: {
        info: document.getElementById('infoPanel'),
        timer: document.getElementById('timerPanel'),
        history: document.getElementById('historyPanel'),
        account: document.getElementById('accountPanel'),
        settings: document.getElementById('settingsPanel')
    }
};

let settings = loadJson(STORAGE_KEYS.settings, defaultSettings);
let timerPrefs = loadJson(STORAGE_KEYS.timerPrefs, defaultTimerPrefs);
let timerState = loadJson(STORAGE_KEYS.timer, {
    mode: null,
    status: 'idle',
    targetEpochMs: null,
    remainingSeconds: 0,
    startedAt: null,
    totalSeconds: 0,
    label: ''
});
if (Object.prototype.hasOwnProperty.call(settings, 'useDurationPicker') || Object.prototype.hasOwnProperty.call(settings, 'lastPresetMinutes')) {
    timerPrefs = {
        ...timerPrefs,
        useDurationPicker: !!settings.useDurationPicker,
        lastPresetMinutes: settings.lastPresetMinutes ?? timerPrefs.lastPresetMinutes
    };
    delete settings.useDurationPicker;
    delete settings.lastPresetMinutes;
    saveJson(STORAGE_KEYS.settings, settings);
    saveJson(STORAGE_KEYS.timerPrefs, timerPrefs);
}
let historyItems = loadJson(STORAGE_KEYS.history, []);
let notificationTimer = null;
let tickTimer = null;
let activePopupAction = null;
let activePopupButton = null;
let popupHideTimer = null;
let lastFocusedBeforePopup = null;
let currentUser = null;
let dbUnsubscribe = null;
let firebaseServices = null;
// Notification fallback queue to avoid runtime errors before notifier is initialized
const _notificationQueueFallback = [];
function enqueueNotification(message, type = 'info') {
    _notificationQueueFallback.push({ message, type });
}
function dismissNotification() { /* noop until initialized */ }

let editorMode = timerState.mode || (timerPrefs?.useDurationPicker ? 'duration' : 'date');
let activeSheetSnap = 'mid';
let dragState = null;

const sheetSnapRatios = {
    full: 0.00,
    mid: 0.18,
    peek: 0.50
};

// create timer display helper (wires into live timerState)
const timerDisplay = createTimerDisplay(elements, () => timerState);
function renderDisplay() { return timerDisplay.renderDisplay(); }
function updateVisuals(distanceSeconds, totalSeconds) { return timerDisplay.updateVisuals(distanceSeconds, totalSeconds); }

// history renderer
const historyRenderer = createHistoryRenderer(elements, () => historyItems);

// popup / sheet helper
const popupSheet = createPopupSheet({ elements, popupDesktop, sheetSnapRatios });



function saveTimerState(sync = true) {
    saveJson(STORAGE_KEYS.timer, timerState);
    if (sync) syncRemoteState();
}

function saveHistory(sync = true) {
    saveJson(STORAGE_KEYS.history, historyItems);
    if (sync) syncRemoteState();
}

function focusablesInPopup() {
    return Array.from(elements.actionPopupPanel.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter((node) => !node.classList.contains('hidden') && node.offsetParent !== null);
}

function trapPopupFocus(event) {
    if (event.key !== 'Tab' || elements.actionPopup.classList.contains('hidden')) return;
    const focusables = focusablesInPopup();
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
}

function setChipActive(chips, activeId) {
    chips.forEach((chip) => chip.classList.toggle('active', chip.id === activeId));
}

function applySettingsUI() {
    elements.lowPowerToggle.checked = !!settings.lowPower;
    elements.durationPickerToggle.checked = editorMode === 'duration';
    elements.targetInput.classList.toggle('hidden', editorMode === 'duration');
    elements.durationContainer.classList.toggle('hidden', editorMode !== 'duration');
    elements.openDatePickerBtn.classList.toggle('hidden', editorMode === 'duration');
    elements.display.classList.remove('digital-style');

    const blurAmount = settings.lowPower ? 'blur(50px)' : 'blur(140px)';
    elements.glow.style.filter = blurAmount;
    elements.glow.classList.toggle('animate-glow', !settings.lowPower);
}
// timer display logic moved to ./helpers/timerDisplay.js

function updateTimerPanelStatus() {
    if (timerState.status === 'idle') {
        elements.timerPanelTarget.innerText = 'No active timer.';
    } else if (timerState.mode === 'duration') {
        const status = timerState.status === 'paused' ? 'Paused' : 'Running';
        elements.timerPanelTarget.innerText = `${status} duration • ${timerState.remainingSeconds}s left`;
    } else {
        elements.timerPanelTarget.innerText = `Target: ${timerState.label || 'date timer'}`;
    }

    const showPause = timerState.mode === 'duration' && timerState.status !== 'idle';
    elements.timerPauseBtn.classList.toggle('hidden', !showPause);
    try {
        const icon = timerState.status === 'paused' ? 'play_arrow' : 'pause';
        const label = timerState.status === 'paused' ? 'Resume timer' : 'Pause timer';
        const span = elements.timerPauseBtn.querySelector('.btn-icon');
        if (span) span.textContent = icon;
        elements.timerPauseBtn.setAttribute('aria-label', label);
    } catch (e) { /* ignore */ }
}

function renderHistory() {
    return historyRenderer.renderHistory();
}

// Notification helpers moved to helpers/notifications.js

function addHistory(action) {
    if (!timerState.mode || timerState.status === 'idle') return;
    historyItems.unshift({
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        action,
        mode: timerState.mode,
        label: timerState.label,
        at: new Date().toISOString(),
        duration: timerState.totalSeconds || timerState.remainingSeconds
    });
    historyItems = historyItems.slice(0, 100);
    saveHistory(true);
    renderHistory();
}

function startTicker() {
    if (tickTimer) clearInterval(tickTimer);
    const intervalMs = settings.lowPower ? 2000 : 1000;
    tickTimer = setInterval(tick, intervalMs);
}

function stopTicker() {
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = null;
}

function resetTimer(sync = true) {
    stopTicker();
    timerState = {
        mode: null,
        status: 'idle',
        targetEpochMs: null,
        remainingSeconds: 0,
        startedAt: null,
        totalSeconds: 0,
        label: ''
    };
    saveTimerState(sync);
    renderDisplay();
    updateTimerPanelStatus();
}

function startDateTimer(targetDate, sync = true) {
    const targetEpochMs = targetDate.getTime();
    const remainingSeconds = Math.max(0, Math.ceil((targetEpochMs - Date.now()) / 1000));
    timerState = {
        mode: 'date',
        status: 'running',
        targetEpochMs,
        remainingSeconds,
        startedAt: Date.now(),
        totalSeconds: Math.max(remainingSeconds, 60),
        label: targetDate.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
    };
    saveTimerState(sync);
    renderDisplay();
    updateTimerPanelStatus();
    startTicker();
}

function startDurationTimer(totalSeconds, sync = true) {
    const now = Date.now();
    timerState = {
        mode: 'duration',
        status: 'running',
        targetEpochMs: now + totalSeconds * 1000,
        remainingSeconds: totalSeconds,
        startedAt: now,
        totalSeconds,
        label: `${totalSeconds}s duration`
    };
    saveTimerState(sync);
    renderDisplay();
    updateTimerPanelStatus();
    startTicker();
}

function pauseOrResumeDuration() {
    if (timerState.mode !== 'duration' || timerState.status === 'idle') return;

    if (timerState.status === 'running') {
        timerState.remainingSeconds = Math.max(0, Math.ceil((timerState.targetEpochMs - Date.now()) / 1000));
        timerState.status = 'paused';
        timerState.targetEpochMs = null;
        saveTimerState(true);
        stopTicker();
        enqueueNotification('Duration paused', 'info');
    } else if (timerState.status === 'paused') {
        timerState.status = 'running';
        timerState.targetEpochMs = Date.now() + timerState.remainingSeconds * 1000;
        saveTimerState(true);
        startTicker();
        enqueueNotification('Duration resumed', 'success');
    }

    renderDisplay();
    updateTimerPanelStatus();
}

function cancelTimer() {
    if (timerState.status !== 'idle') {
        addHistory('Canceled');
        resetTimer(true);
        enqueueNotification('Timer canceled', 'warning');
    }
}

function tick() {
    if (timerState.status !== 'running') return;
    const remaining = Math.max(0, Math.ceil((timerState.targetEpochMs - Date.now()) / 1000));
    timerState.remainingSeconds = remaining;
    saveTimerState(false);
    renderDisplay();
    updateTimerPanelStatus();

    if (remaining <= 0) {
        addHistory('Completed');
        enqueueNotification('Timer complete', 'success');
        resetTimer(true);
    }
}

function setEditorMode(mode) {
    editorMode = mode;
    timerPrefs.useDurationPicker = mode === 'duration';
    saveJson(STORAGE_KEYS.timerPrefs, timerPrefs);
    applySettingsUI();
}

function applyQuickPreset(minutes) {
    setEditorMode('duration');
    startDurationTimer(minutes * 60, true);
    timerPrefs.lastPresetMinutes = minutes;
    saveJson(STORAGE_KEYS.timerPrefs, timerPrefs);
    applySettingsUI();
    enqueueNotification(`Started ${minutes}m timer`, 'success');
    closeActionPopup({ restoreFocus: true });
}

function openNativeDatePicker() {
    if (!elements.targetInput) return;
    if (typeof elements.targetInput.showPicker === 'function') {
        elements.targetInput.showPicker();
        return;
    }
    elements.targetInput.focus();
    elements.targetInput.click();
}

function positionActionPopup(button) {
    return popupSheet.positionActionPopup(button);
}

function offsetForSnap(snap) {
    return popupSheet.offsetForSnap(snap);
}

function applySheetSnap(snap, { animate = true } = {}) {
    return popupSheet.applySheetSnap(snap, { animate });
}

function nearestSheetSnap(offset) {
    return popupSheet.nearestSheetSnap(offset);
}

function bindSheetDrag() {
    return popupSheet.bindSheetDrag();
}

function openActionPopup(action, button = null) {
        const section = elements.popupSections[action];
    if (!section) return;

    if (popupHideTimer) {
        clearTimeout(popupHideTimer);
        popupHideTimer = null;
    }

    const nextButton = button || document.querySelector(`.nav-item[data-nav-action="${action}"]`);
    const isSameAction = activePopupAction === action && !elements.actionPopup.classList.contains('hidden');
    if (isSameAction) {
        closeActionPopup({ restoreFocus: true });
        return;
    }

    lastFocusedBeforePopup = document.activeElement;

    elements.navButtons.forEach((navButton) => {
        navButton.classList.toggle('popup-active', navButton === nextButton);
        navButton.setAttribute('aria-expanded', navButton === nextButton ? 'true' : 'false');
    });

    activePopupAction = action;
    activePopupButton = nextButton;

    Object.entries(elements.popupSections).forEach(([panelAction, panel]) => {
        panel.classList.toggle('hidden', panelAction !== action);
    });

    const { eyebrow, title } = popupMeta[action] || popupMeta.info;
    elements.actionPopupEyebrow.innerText = eyebrow;
    elements.actionPopupTitle.innerText = title;
    updateTimerPanelStatus();

    if (!popupDesktop.matches) {
        applySheetSnap(action === 'timer' || action === 'settings' || action === 'history' ? 'full' : 'mid', { animate: true });
    }

    elements.actionBackdrop.classList.remove('hidden');
    elements.actionPopup.classList.remove('hidden');
    elements.actionBackdrop.setAttribute('aria-hidden', 'false');
    elements.actionPopup.setAttribute('aria-hidden', 'false');
    document.body.classList.add('popup-active');
    elements.appShell.inert = true;

    requestAnimationFrame(() => {
        positionActionPopup(activePopupButton);
        elements.actionBackdrop.classList.add('open');
        elements.actionPopup.classList.add('open');
        elements.actionPopupClose.focus();
    });
}

function closeActionPopup({ restoreFocus = false } = {}) {
    if (elements.actionPopup.classList.contains('hidden') && elements.actionBackdrop.classList.contains('hidden')) return;

    if (elements.actionPopup.contains(document.activeElement)) {
        elements.actionPopupClose.focus();
    }

    const restoreTarget = restoreFocus ? (activePopupButton || lastFocusedBeforePopup) : null;

    elements.navButtons.forEach((navButton) => {
        navButton.classList.remove('popup-active');
        navButton.setAttribute('aria-expanded', 'false');
    });

    elements.actionBackdrop.classList.remove('open');
    elements.actionPopup.classList.remove('open');
    document.body.classList.remove('popup-active');
    elements.appShell.inert = false;

    activePopupAction = null;
    activePopupButton = null;

    if (popupHideTimer) clearTimeout(popupHideTimer);
    popupHideTimer = setTimeout(() => {
        elements.actionBackdrop.classList.add('hidden');
        elements.actionPopup.classList.add('hidden');
        elements.actionBackdrop.setAttribute('aria-hidden', 'true');
        elements.actionPopup.setAttribute('aria-hidden', 'true');
        popupHideTimer = null;
    }, 260);

    elements.actionPopupPanel.style.setProperty('--sheet-offset', `${offsetForSnap('mid')}px`);

    if (restoreTarget) {
        requestAnimationFrame(() => {
            if (restoreTarget?.focus) restoreTarget.focus();
        });
    }
}

function syncRemoteState() {
    if (!firebaseServices || !currentUser) return;
    firebaseServices.set(
        firebaseServices.ref(firebaseServices.db, `users/${currentUser.uid}`),
        { timer: timerState, history: historyItems.slice(0, 50) }
    ).catch((error) => {
        console.warn('db write failed', error);
    });
}

async function initializeFirebase() {
    try {
        const [appModule, authModule, dbModule] = await Promise.all([
            import('https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js'),
            import('https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js'),
            import('https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js')
        ]);

        const app = appModule.initializeApp(firebaseConfig);
        const recaptchaKey = (window.__RECAPTCHA_SITE_KEY || env.VITE_RECAPTCHA_SITE_KEY);
        const appCheckEnabled = Boolean(recaptchaKey);

        if (appCheckEnabled) {
            try {
                const appCheckModule = await import('https://www.gstatic.com/firebasejs/10.7.1/firebase-app-check.js');
                if (useAppCheckDebugFallback) {
                    enqueueNotification('App Check debug mode enabled for local development', 'info');
                } else {
                    appCheckModule.initializeAppCheck(app, {
                        provider: new appCheckModule.ReCaptchaV3Provider(recaptchaKey),
                        isTokenAutoRefreshEnabled: true
                    });
                }
            } catch (error) {
                console.warn('AppCheck init failed', error);
                if (String(error?.code || error?.message || '').includes('recaptcha')) {
                    enqueueNotification('App Check could not verify reCAPTCHA; continuing without it', 'warning');
                }
            }
        } else if (isDevRuntime) {
            enqueueNotification('App Check skipped: missing site key', 'warning');
        }

        firebaseServices = {
            auth: authModule.getAuth(app),
            db: dbModule.getDatabase(app),
            onAuthStateChanged: authModule.onAuthStateChanged,
            signInWithEmailAndPassword: authModule.signInWithEmailAndPassword,
            createUserWithEmailAndPassword: authModule.createUserWithEmailAndPassword,
            signOut: authModule.signOut,
            ref: dbModule.ref,
            set: dbModule.set,
            onValue: dbModule.onValue
        };

        firebaseServices.onAuthStateChanged(firebaseServices.auth, (user) => {
            currentUser = user;
            if (dbUnsubscribe) {
                try { dbUnsubscribe(); } catch {}
                dbUnsubscribe = null;
            }

            if (user) {
                elements.loggedOutView.classList.add('hidden');
                elements.loggedInView.classList.remove('hidden');
                elements.userEmail.innerText = user.email;

                dbUnsubscribe = firebaseServices.onValue(
                    firebaseServices.ref(firebaseServices.db, `users/${user.uid}`),
                    (snapshot) => {
                        const data = snapshot.val();
                        if (!data) return;

                        if (data.history && Array.isArray(data.history) && data.history.length && historyItems.length === 0) {
                            historyItems = data.history;
                            saveHistory(false);
                            renderHistory();
                        }

                        if (data.timer && timerState.status === 'idle') {
                            timerState = {
                                ...timerState,
                                ...data.timer
                            };
                            saveTimerState(false);
                            renderDisplay();
                            updateTimerPanelStatus();
                            if (timerState.status === 'running') startTicker();
                        }
                    },
                    (error) => {
                        console.warn('db read failed', error);
                        enqueueNotification('Cloud sync read failed', 'warning');
                    }
                );
            } else {
                elements.loggedOutView.classList.remove('hidden');
                elements.loggedInView.classList.add('hidden');
            }
        });
    } catch (error) {
        console.warn('Firebase init failed', error);
        enqueueNotification('Firebase not available', 'warning');
    }
}

function mapAuthError(error) {
    const code = error?.code || '';
    if (code.includes('wrong-password') || code.includes('invalid-credential')) return 'Wrong email or password.';
    if (code.includes('invalid-email')) return 'Invalid email format.';
    if (code.includes('too-many-requests')) return 'Too many attempts. Try again later.';
    if (code.includes('operation-not-allowed')) return 'Email/password sign-in is disabled in Firebase Auth.';
    if (code.includes('network-request-failed')) return 'Network error. Check your connection.';
    return error?.message || 'Authentication failed.';
}

function setSignInLoading(loading) {
    if (!elements.emailPassBtn) return;
    elements.emailPassBtn.disabled = loading;
    elements.emailPassBtn.classList.toggle('button-loading', loading);
    if (elements.emailPassIcon) elements.emailPassIcon.textContent = loading ? 'progress_activity' : 'login';
    if (elements.emailPassLabel) elements.emailPassLabel.textContent = loading ? 'Signing In...' : 'Sign In';
    elements.emailPassBtn.setAttribute('aria-label', loading ? 'Signing in' : 'Sign in');
}

if (elements.emailPassBtn) elements.emailPassBtn.onclick = async () => {
    if (!firebaseServices) {
        enqueueNotification('Auth unavailable', 'warning');
        return;
    }

    const email = elements.emailInput.value.trim();
    const pass = elements.passwordInput.value;
    if (!email || !pass) {
        enqueueNotification('Email and password required', 'warning');
        return;
    }

    setSignInLoading(true);
    try {
        await firebaseServices.signInWithEmailAndPassword(firebaseServices.auth, email, pass);
        enqueueNotification('Signed in', 'success');
        closeActionPopup({ restoreFocus: true });
    } catch (error) {
        if (error?.code === 'auth/user-not-found') {
            try {
                await firebaseServices.createUserWithEmailAndPassword(firebaseServices.auth, email, pass);
                enqueueNotification('Account created', 'success');
                closeActionPopup({ restoreFocus: true });
            } catch (nestedError) {
                enqueueNotification(mapAuthError(nestedError), 'warning');
            }
            return;
        }
        enqueueNotification(mapAuthError(error), 'warning');
    } finally {
        setSignInLoading(false);
    }
};

if (elements.logoutBtn) elements.logoutBtn.onclick = () => {
    if (!firebaseServices) {
        enqueueNotification('Auth unavailable', 'warning');
        return;
    }
    firebaseServices.signOut(firebaseServices.auth);
    enqueueNotification('Signed out', 'info');
};

if (elements.startBtn) elements.startBtn.onclick = () => {
    if (editorMode === 'date') {
        const selectedDate = new Date(elements.targetInput.value);
        if (!selectedDate || Number.isNaN(selectedDate.getTime()) || selectedDate <= new Date()) {
            enqueueNotification('Pick a future date/time', 'warning');
            return;
        }
        startDateTimer(selectedDate, true);
        enqueueNotification('Date timer started', 'success');
    } else {
        const days = parseInt(document.getElementById('d_days').value || '0', 10);
        const hours = parseInt(document.getElementById('d_hours').value || '0', 10);
        const mins = parseInt(document.getElementById('d_minutes').value || '0', 10);
        const secs = parseInt(document.getElementById('d_seconds').value || '0', 10);
        const totalSeconds = days * 86400 + hours * 3600 + mins * 60 + secs;
        if (totalSeconds <= 0) {
            enqueueNotification('Set a duration greater than zero', 'warning');
            return;
        }
        startDurationTimer(totalSeconds, true);
        enqueueNotification('Duration timer started', 'success');
    }

    closeActionPopup({ restoreFocus: true });
};

if (elements.useDurationBtn) elements.useDurationBtn.onclick = () => setEditorMode('duration');
if (elements.durationPickerToggle) elements.durationPickerToggle.onchange = () => setEditorMode(elements.durationPickerToggle.checked ? 'duration' : 'date');
if (elements.lowPowerToggle) elements.lowPowerToggle.onchange = () => {
    settings.lowPower = elements.lowPowerToggle.checked;
    saveJson(STORAGE_KEYS.settings, settings);
    applySettingsUI();
    if (timerState.status === 'running') startTicker();
};

if (elements.timerTapTarget) elements.timerTapTarget.onclick = () => openActionPopup('timer', document.getElementById('navTimer'));
if (elements.timerFocusBtn) elements.timerFocusBtn.onclick = () => closeActionPopup({ restoreFocus: true });
if (elements.timerPauseBtn) elements.timerPauseBtn.onclick = pauseOrResumeDuration;
if (elements.timerCancelBtn) elements.timerCancelBtn.onclick = cancelTimer;

if (elements.clearHistoryBtn) elements.clearHistoryBtn.onclick = () => {
    historyItems = [];
    saveHistory(true);
    renderHistory();
    enqueueNotification('History cleared', 'info');
};

if (elements.openDatePickerBtn) elements.openDatePickerBtn.onclick = openNativeDatePicker;

elements.actionBackdrop.addEventListener('click', () => closeActionPopup({ restoreFocus: true }));
elements.actionPopupClose.addEventListener('click', () => closeActionPopup({ restoreFocus: true }));
elements.actionPopupPanel.addEventListener('keydown', trapPopupFocus);
elements.notifClose.addEventListener('click', dismissNotification);

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
        closeActionPopup({ restoreFocus: true });
    }
});

elements.navButtons.forEach((button) => {
    button.addEventListener('click', (event) => {
        event.preventDefault();
        const action = button.dataset.navAction;
        if (!action) return;
        openActionPopup(action, button);
    });
});

window.addEventListener('resize', () => {
    if (!popupDesktop.matches && !elements.actionPopup.classList.contains('hidden')) {
        popupSheet.applySheetSnap(popupSheet.getActiveSnap(), { animate: false });
    }
    if (activePopupButton) positionActionPopup(activePopupButton);
});
window.addEventListener('scroll', () => {
    if (activePopupButton && popupDesktop.matches) positionActionPopup(activePopupButton);
}, true);

window.onload = () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    elements.targetInput.value = tomorrow.toISOString().slice(0, 16);

    applySettingsUI();
    renderDisplay();
    updateTimerPanelStatus();
    renderHistory();
    popupSheet.bindSheetDrag();
    popupSheet.applySheetSnap('mid', { animate: false });

    // initialize notification helper
    const notifier = createNotifier(elements);
    // expose small wrappers to keep existing calls unchanged
    window.enqueueNotification = notifier.enqueueNotification;
    window.dismissNotification = notifier.dismissNotification;
    // flush any queued notifications that occurred before init
    while (_notificationQueueFallback.length) {
        const item = _notificationQueueFallback.shift();
        window.enqueueNotification(item.message, item.type);
    }

    if (timerState.status === 'running' && timerState.targetEpochMs) {
        tick();
        startTicker();
    }

    initializeFirebase();

    if (!env.VITE_FIREBASE_API_KEY && isDevRuntime) {
        window.enqueueNotification('Using fallback Firebase config', 'info');
    }
};