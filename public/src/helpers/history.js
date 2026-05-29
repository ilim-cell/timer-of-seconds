export function createHistoryRenderer(elements, getHistoryItems) {
    function renderHistory() {
        const historyItems = getHistoryItems();
        if (!historyItems.length) {
            elements.historyList.innerHTML = '<div class="history-item"><span>No history yet</span><span>—</span></div>';
            return;
        }

        elements.historyList.innerHTML = historyItems
            .slice(0, 12)
            .map((item) => {
                const date = new Date(item.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
                const label = item.label || (item.mode === 'duration' ? 'Duration timer' : 'Date timer');
                return `<div class="history-item"><div><strong>${item.action}</strong><br>${label}</div><div>${date}</div></div>`;
            })
            .join('');
    }

    return { renderHistory };
}
