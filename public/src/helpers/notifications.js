export function createNotifier(elements) {
    let notificationTimer = null;
    let notificationQueue = [];

    function showNextNotification() {
        if (!notificationQueue.length) return;
        const { message, type } = notificationQueue.shift();
        elements.notifText.innerText = message;
        elements.bottomNotification.classList.remove('notif-info', 'notif-success', 'notif-warning');
        elements.bottomNotification.classList.add(`notif-${type}`);
        const map = { warning: 'warning', success: 'check_circle', info: 'info' };
        const iconName = map[type] || 'info';
        const iconSpan = elements.notifIcon;
        if (iconSpan) iconSpan.textContent = iconName;
        elements.bottomNotification.classList.add('show');

        clearTimeout(notificationTimer);
        notificationTimer = setTimeout(() => dismissNotification(), 3000);
    }

    function enqueueNotification(message, type = 'info') {
        notificationQueue.push({ message, type });
        if (elements.bottomNotification.classList.contains('show')) return;
        showNextNotification();
    }

    function dismissNotification() {
        elements.bottomNotification.classList.remove('show');
        clearTimeout(notificationTimer);
        setTimeout(showNextNotification, 160);
    }

    return { enqueueNotification, dismissNotification, showNextNotification };
}
