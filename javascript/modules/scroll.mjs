import { cancion } from './cancion.mjs';

const BUTTON_ID = 'pauseButton';
const BUTTON_FRAME_ID = 'pauseButton-frame';

const IMG_BASE = location.pathname.includes('/songs/') ? '..' : '.';
const PAUSE_ICON = `${IMG_BASE}/images/pause_2.svg`;
const PLAY_ICON = `${IMG_BASE}/images/play_2.svg`;
const OCULTO = 'hidden-fade-out';
const VISIBLE = 'shown';

let rafId = null;
let scrolling = false;
let lastTime = 0;
let virtualY = 0;
let lastAppliedY = 0;
let currentPxPerSec = 0;
let userTouching = false;
let lastWheelTs = 0;

/**
 * Convierte la velocidad (1..100) en píxeles por segundo con una curva progresiva
 * y cómoda para leer y tocar guitarra/piano (~15 px/s en la velocidad por defecto 60).
 */
function speedToPxPerSec(speed) {
    const s = Math.max(0, Math.min(100, Number(speed) || 0));
    if (s <= 0) return 0;
    return 3 + Math.pow((s - 1) / 99, 2.2) * 38;
}

function getMaxScrollY() {
    return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}

function setIcon(img) {
    const icon = document.getElementById(BUTTON_ID);
    if (icon) icon.setAttribute('src', img);
}

function fadeIcon() {
    const iconFrame = document.getElementById(BUTTON_FRAME_ID);
    if (iconFrame) {
        iconFrame.classList.remove(VISIBLE);
        iconFrame.classList.add(OCULTO);
    }
}

function showIcon() {
    const iconFrame = document.getElementById(BUTTON_FRAME_ID);
    if (iconFrame) {
        iconFrame.classList.remove(OCULTO);
        iconFrame.classList.add(VISIBLE);
    }
}

function syncSpeedControls() {
    const speed = cancion.getSpeed();
    const slider = document.getElementById('scroll-speed-bar');
    const valEl = document.getElementById('scroll-speed-value');
    if (slider) slider.value = speed;
    if (valEl) valEl.textContent = speed;
}

function stopScrolling() {
    if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
    }
    scrolling = false;
    setIcon(PLAY_ICON);
    showIcon();
}

function step(now) {
    if (!scrolling) return;

    const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.1) : 0;
    lastTime = now;

    const maxY = getMaxScrollY();
    if (maxY <= 1) {
        stopScrolling();
        return;
    }

    // Si el usuario está deslizando con el dedo o moviendo la rueda, no luchamos contra él
    if (userTouching || (now - lastWheelTs) < 160) {
        virtualY = window.scrollY;
        lastAppliedY = window.scrollY;
        rafId = requestAnimationFrame(step);
        return;
    }

    // Re-sincronizar si el usuario movió el scroll manualmente (barra o inercia)
    if (Math.abs(window.scrollY - lastAppliedY) > 2.5) {
        virtualY = window.scrollY;
    }

    if (currentPxPerSec > 0) {
        virtualY += currentPxPerSec * dt;
        if (virtualY >= maxY - 0.5) {
            window.scrollTo({ top: maxY, left: window.scrollX, behavior: 'instant' });
            stopScrolling();
            return;
        }
        window.scrollTo({ top: virtualY, left: window.scrollX, behavior: 'instant' });
        lastAppliedY = window.scrollY;
    }

    rafId = requestAnimationFrame(step);
}

function startScrolling(speed) {
    if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
    }

    const maxY = getMaxScrollY();
    if (maxY <= 1 || window.scrollY >= maxY - 2) {
        stopScrolling();
        return;
    }

    currentPxPerSec = speedToPxPerSec(speed);
    if (currentPxPerSec <= 0) {
        stopScrolling();
        return;
    }

    scrolling = true;
    virtualY = window.scrollY;
    lastAppliedY = window.scrollY;
    lastTime = 0;

    setIcon(PAUSE_ICON);
    fadeIcon();
    rafId = requestAnimationFrame(step);
}

function toggleScrolling() {
    if (scrolling) {
        stopScrolling();
    } else {
        startScrolling(cancion.getSpeed());
    }
}

function updateScroll() {
    syncSpeedControls();
    if (!scrolling) return;
    currentPxPerSec = speedToPxPerSec(cancion.getSpeed());
    if (currentPxPerSec <= 0) {
        stopScrolling();
    }
}

function isEditableElement(el) {
    if (!el) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function hasOpenModal() {
    return Boolean(document.querySelector('.adv-modal-backdrop:not(.hidden)'));
}

// Re-sincronizar suavemente cuando el usuario interactúa con toque o rueda
window.addEventListener('touchstart', (ev) => {
    if (!scrolling) return;
    if (ev.target && (ev.target.closest('#pauseButton-frame') || ev.target.closest('#speed-bar') || ev.target.closest('#contenedor-tools'))) {
        return;
    }
    userTouching = true;
}, { passive: true });

window.addEventListener('touchend', () => {
    if (userTouching) {
        userTouching = false;
        virtualY = window.scrollY;
        lastAppliedY = window.scrollY;
    }
}, { passive: true });

window.addEventListener('touchcancel', () => {
    if (userTouching) {
        userTouching = false;
        virtualY = window.scrollY;
        lastAppliedY = window.scrollY;
    }
}, { passive: true });

window.addEventListener('wheel', () => {
    if (!scrolling) return;
    lastWheelTs = performance.now();
}, { passive: true });

document.addEventListener('visibilitychange', () => {
    if (document.hidden && scrolling) {
        lastTime = 0;
    }
});

document.addEventListener('click', (ev) => {
    if (
        ev.target.closest('#speed-bar') ||
        ev.target.closest('#contenedor-tools') ||
        ev.target.closest('#song-topbar') ||
        ev.target.closest('.adv-modal-backdrop') ||
        ev.target.closest('#chord-popover') ||
        ev.target.closest('#song-body b[data-chord-key]') ||
        ev.target.closest('#original-tone[data-chord-key]')
    ) {
        return;
    }

    if (ev.target.closest(`#${BUTTON_FRAME_ID}`) || ev.target.matches(`#${BUTTON_ID}`)) {
        toggleScrolling();
    } else if (scrolling) {
        stopScrolling();
    }
});

// Controles de teclado
document.addEventListener('keydown', (ev) => {
    if (isEditableElement(document.activeElement) || hasOpenModal()) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;

    if (ev.key === ' ') {
        ev.preventDefault();
        toggleScrolling();
    } else if (ev.key === '+') {
        if (cancion.getSpeed() < 100) {
            cancion.incSpeed(5);
            updateScroll();
        }
    } else if (ev.key === '-') {
        if (cancion.getSpeed() > 1) {
            cancion.incSpeed(-5);
            updateScroll();
        }
    }
});

document.addEventListener('DOMContentLoaded', () => {
    showIcon();
    syncSpeedControls();
});

export { updateScroll };
