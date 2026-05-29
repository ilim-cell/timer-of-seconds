export function createTimerDisplay(elements, getTimerState) {
    function formatSeconds(totalSeconds) {
        const safeValue = Math.max(0, Math.floor(totalSeconds));
        return String(safeValue);
    }

    function updateVisuals(distanceSeconds, totalSeconds) {
        const ratio = totalSeconds > 0 ? (distanceSeconds / totalSeconds) : 0;
        if (ratio > 0.6) {
            elements.glow.style.background = 'radial-gradient(circle, #0a1931 0%, transparent 75%)';
        } else if (ratio > 0.2) {
            elements.glow.style.background = 'radial-gradient(circle, #f97316 0%, transparent 75%)';
        } else {
            elements.glow.style.background = 'radial-gradient(circle, #fbbf24 0%, transparent 75%)';
        }
    }

    function renderDisplay() {
        const timerState = getTimerState();
        const value = timerState.status === 'idle' ? 0 : timerState.remainingSeconds;
        elements.display.innerText = formatSeconds(value);
        const total = timerState.totalSeconds || Math.max(60, value);
        updateVisuals(value, total);
    }

    return { renderDisplay, updateVisuals, formatSeconds };
}
