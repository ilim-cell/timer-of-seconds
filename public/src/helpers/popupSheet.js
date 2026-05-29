export function createPopupSheet({ elements, popupDesktop, sheetSnapRatios }) {
    let activeSheetSnap = 'mid';
    let dragState = null;

    function offsetForSnap(snap) {
        const ratio = sheetSnapRatios[snap] ?? sheetSnapRatios.mid;
        return Math.round(window.innerHeight * ratio);
    }

    function nearestSheetSnap(offset) {
        const entries = Object.entries(sheetSnapRatios).map(([snap]) => ({ snap, offset: offsetForSnap(snap) }));
        entries.sort((a, b) => Math.abs(a.offset - offset) - Math.abs(b.offset - offset));
        return entries[0]?.snap || 'mid';
    }

    function applySheetSnap(snap, { animate = true } = {}) {
        activeSheetSnap = snap;
        elements.actionPopupPanel.dataset.sheetSnap = snap;
        if (animate) {
            elements.actionPopupPanel.classList.remove('dragging');
        } else {
            elements.actionPopupPanel.classList.add('dragging');
        }
        elements.actionPopupPanel.style.setProperty('--sheet-offset', `${offsetForSnap(snap)}px`);
    }

    function positionActionPopup(button) {
        if (!popupDesktop.matches || !button) {
            elements.actionPopupPanel.style.removeProperty('left');
            elements.actionPopupPanel.style.removeProperty('top');
            return;
        }

        const panelRect = elements.actionPopupPanel.getBoundingClientRect();
        const buttonRect = button.getBoundingClientRect();
        const viewportPadding = 16;
        const left = Math.min(
            Math.max(viewportPadding, buttonRect.left + (buttonRect.width / 2) - (panelRect.width / 2)),
            window.innerWidth - panelRect.width - viewportPadding
        );
        const preferredTop = buttonRect.top - panelRect.height - 16;
        const fallbackTop = buttonRect.bottom + 16;
        const top = preferredTop >= viewportPadding
            ? preferredTop
            : Math.min(window.innerHeight - panelRect.height - viewportPadding, fallbackTop);

        elements.actionPopupPanel.style.left = `${left}px`;
        elements.actionPopupPanel.style.top = `${Math.max(viewportPadding, top)}px`;
    }

    function bindSheetDrag() {
        if (popupDesktop.matches) return;

        const panel = elements.actionPopupPanel;
        const handle = elements.actionPopupHandle;

        const onPointerMove = (event) => {
            if (!dragState) return;
            event.preventDefault();
            const delta = event.clientY - dragState.startY;
            const nextOffset = Math.max(offsetForSnap('full'), Math.min(offsetForSnap('peek'), dragState.startOffset + delta));
            const dt = Math.max(1, event.timeStamp - dragState.lastTs);
            dragState.velocity = (event.clientY - dragState.lastY) / dt;
            dragState.lastY = event.clientY;
            dragState.lastTs = event.timeStamp;
            panel.classList.add('dragging');
            panel.style.setProperty('--sheet-offset', `${Math.round(nextOffset)}px`);
            panel.dataset.sheetSnap = nearestSheetSnap(nextOffset);
        };

        const onPointerUp = (event) => {
            if (!dragState) return;
            try { handle.releasePointerCapture(event.pointerId); } catch {}
            const currentOffsetRaw = panel.style.getPropertyValue('--sheet-offset');
            const currentOffset = parseFloat(currentOffsetRaw) || offsetForSnap(activeSheetSnap);
            const velocity = dragState.velocity || 0;
            const flickThreshold = 0.55;
            dragState = null;
            panel.classList.remove('dragging');

            let finalSnap = nearestSheetSnap(currentOffset);
            if (Math.abs(velocity) >= flickThreshold) {
                const snapOrder = ['full', 'mid', 'peek'];
                const currentIndex = Math.max(0, snapOrder.indexOf(finalSnap));
                const direction = velocity > 0 ? 1 : -1;
                const targetIndex = Math.min(snapOrder.length - 1, Math.max(0, currentIndex + direction));
                finalSnap = snapOrder[targetIndex];
            }

            applySheetSnap(finalSnap, { animate: true });
        };

        handle.addEventListener('pointerdown', (event) => {
            if (popupDesktop.matches || elements.actionPopup.classList.contains('hidden')) return;
            event.preventDefault();
            const currentOffsetRaw = panel.style.getPropertyValue('--sheet-offset');
            dragState = {
                startY: event.clientY,
                startOffset: parseFloat(currentOffsetRaw) || offsetForSnap(activeSheetSnap),
                lastY: event.clientY,
                lastTs: event.timeStamp,
                velocity: 0
            };
            try { handle.setPointerCapture(event.pointerId); } catch {}
            panel.classList.add('dragging');
        });

        handle.addEventListener('pointermove', onPointerMove);
        handle.addEventListener('pointerup', onPointerUp);
        handle.addEventListener('pointercancel', onPointerUp);
    }

    return { positionActionPopup, offsetForSnap, applySheetSnap, nearestSheetSnap, bindSheetDrag, getActiveSnap: () => activeSheetSnap };
}
