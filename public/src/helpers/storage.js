export const STORAGE_KEYS = {
    settings: 'seconds:v2:settings',
    timerPrefs: 'seconds:v2:timerPrefs',
    timer: 'seconds:v2:timer',
    history: 'seconds:v2:history'
};

export const defaultSettings = {
    lowPower: false
};

export const defaultTimerPrefs = {
    useDurationPicker: false,
    lastPresetMinutes: null
};

export function loadJson(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        if (Array.isArray(fallback)) return Array.isArray(parsed) ? parsed : fallback;
        if (parsed && typeof parsed === 'object') return { ...fallback, ...parsed };
        return fallback;
    } catch {
        return fallback;
    }
}

export function saveJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
}
