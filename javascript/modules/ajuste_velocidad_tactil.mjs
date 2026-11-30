import { cancion } from './cancion.mjs';
import { updateScroll } from './scroll.mjs';

document.addEventListener('DOMContentLoaded', () => {
    const btnFrame = document.getElementById('pauseButton-frame');
    const speedBar = document.getElementById('speed-bar');
    const slider = document.getElementById('scroll-speed-bar');
    const valueEl = document.getElementById('scroll-speed-value');
    const toolsInput = document.getElementById('input-ajuste-velocidad');

    if (!btnFrame || !speedBar || !slider) return;

    slider.removeAttribute('oninput');

    const LONG_PRESS_MS = 350;
    let pressTimer = null;
    let longPressTriggered = false;
    let draggingFromButton = false;
    let movedOnSlider = false;
    let activePointerId = null;

    function applySpeed(val) {
        const clamped = Math.max(1, Math.min(100, Math.round(val)));
        cancion.setSpeed(clamped);
        updateScroll();
        slider.value = clamped;
        if (valueEl) valueEl.textContent = clamped;
        if (toolsInput) toolsInput.value = clamped;
    }

    function syncSliderUI() {
        const speed = cancion.getSpeed();
        slider.value = speed;
        if (valueEl) valueEl.textContent = speed;
        if (toolsInput) toolsInput.value = speed;
    }

    function openSpeedBar() {
        syncSliderUI();
        speedBar.classList.add('speed-bar-open');
    }

    function closeSpeedBar() {
        speedBar.classList.remove('speed-bar-open');
    }

    function updateSpeedFromClientX(clientX) {
        const rect = slider.getBoundingClientRect();
        if (rect.width <= 0) return;
        // Solo empieza a ajustar cuando el dedo entra en la zona del deslizable
        if (!movedOnSlider && clientX > rect.right + 6) return;
        movedOnSlider = true;
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        applySpeed(1 + ratio * 99);
    }

    function onDocumentPointerMove(e) {
        if (!draggingFromButton || e.pointerId !== activePointerId) return;
        e.preventDefault();
        updateSpeedFromClientX(e.clientX);
    }

    function onDocumentPointerUp(e) {
        if (e.pointerId !== activePointerId) return;
        clearTimeout(pressTimer);
        document.removeEventListener('pointermove', onDocumentPointerMove);
        document.removeEventListener('pointerup', onDocumentPointerUp);
        document.removeEventListener('pointercancel', onDocumentPointerUp);

        if (draggingFromButton && movedOnSlider) {
            closeSpeedBar();
        }
        draggingFromButton = false;
        movedOnSlider = false;
        activePointerId = null;
    }

    btnFrame.addEventListener('pointerdown', (e) => {
        if (e.button && e.button !== 0) return;
        longPressTriggered = false;
        draggingFromButton = false;
        movedOnSlider = false;
        activePointerId = e.pointerId;

        clearTimeout(pressTimer);
        pressTimer = setTimeout(() => {
            longPressTriggered = true;
            draggingFromButton = true;
            openSpeedBar();
        }, LONG_PRESS_MS);

        document.addEventListener('pointermove', onDocumentPointerMove, { passive: false });
        document.addEventListener('pointerup', onDocumentPointerUp);
        document.addEventListener('pointercancel', onDocumentPointerUp);
    });

    btnFrame.addEventListener('contextmenu', (e) => e.preventDefault());

    btnFrame.addEventListener('click', (e) => {
        if (longPressTriggered) {
            e.preventDefault();
            e.stopPropagation();
            longPressTriggered = false;
        }
    }, true);

    slider.addEventListener('input', () => {
        applySpeed(Number(slider.value));
    });

    document.addEventListener('pointerdown', (e) => {
        if (!speedBar.classList.contains('speed-bar-open')) return;
        if (!e.target.closest('#speed-bar') && !e.target.closest('#pauseButton-frame')) {
            closeSpeedBar();
        }
    });

    syncSliderUI();
});
