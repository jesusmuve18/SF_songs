import { cancion } from './cancion.mjs';

const BUTTON_ID = 'pauseButton';
const BUTTON_FRAME_ID = 'pauseButton-frame';

const IMG_BASE = location.pathname.includes('/songs/') ? '..' : '.';
const PAUSE_ICON = `${IMG_BASE}/images/pause_2.svg`;
const PLAY_ICON = `${IMG_BASE}/images/play_2.svg`;
const OCULTO = 'hidden-fade-out';
const VISIBLE = 'shown';

const SPEEDS_KEY = 'scrollSpeeds'; // velocidad elegida en cada canción
const SETTLE_MS = 140;              // tras mover la página a mano se sigue cuando lleva este tiempo quieta
const EASE_S = 0.35;                // lo que tarda en coger velocidad

let rafId = null;
let scrolling = false;
let lastTime = 0;
let position = 0;       // posición exacta, con decimales
let lastScrollY = 0;    // la última que se ha visto en la página
let pxPerSec = 0;       // velocidad de ahora; se acerca poco a poco a targetPxPerSec
let targetPxPerSec = 0;
let isTouching = false;
let quietSince = 0;     // desde cuándo está quieta la página después de moverla a mano; 0 = no se ha movido
let wakeLock = null;
let stickyBlocks = [];  // bloques [Fijo] de la canción

/**
 * Convierte la velocidad (1..100) en píxeles por segundo con una curva progresiva
 * y cómoda para leer y tocar guitarra/piano (~15 px/s en la velocidad por defecto 60).
 */
function speedToPxPerSec(speed) {
    const s = Math.max(0, Math.min(100, Number(speed) || 0));
    if (s <= 0) return 0;
    return 3 + Math.pow((s - 1) / 99, 2.2) * 38;
}

const getMaxScrollY = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

// El navegador solo desplaza la página a píxeles enteros, y tan despacio eso se ve a saltos. Lo que falta hasta la
// posición exacta se añade moviendo el texto, que sí admite decimales.
const content = () => document.getElementById('cuerpo');

function moveTo(y) {
    window.scrollTo({ top: Math.floor(y), left: window.scrollX, behavior: 'instant' });
    lastScrollY = window.scrollY;
    const node = content();
    if (!node) return;
    const shift = lastScrollY - y;
    node.style.transform = `translate3d(0, ${shift.toFixed(3)}px, 0)`;
    // Los bloques [Fijo] que ya están pegados arriba no se mueven con el resto
    for (const block of stickyBlocks) {
        block.style.transform = '';
        if (block.getBoundingClientRect().top - shift < 0.5) block.style.transform = `translate3d(0, ${(-shift).toFixed(3)}px, 0)`;
    }
}

/** La página se está moviendo sola (y no a mano). Lo consulta cancion.mjs para no cerrar los diagramas. */
function setAutoMoving(isMoving) {
    document.documentElement.classList.toggle('is-autoscrolling', isMoving);
    const node = content();
    if (!node) return;
    node.style.willChange = isMoving ? 'transform' : '';
    if (isMoving) stickyBlocks = [...node.querySelectorAll('.bloque-fijo')];
    else for (const moved of [node, ...stickyBlocks]) moved.style.transform = '';
}

/** Cede el control a quien está moviendo la página; step() lo recupera cuando se queda quieta. */
function yieldToUser() {
    if (!scrolling) return;
    if (!quietSince) setAutoMoving(false);
    quietSince = performance.now();
    lastScrollY = window.scrollY;
}

/** Mantiene la pantalla encendida mientras se desplaza, si el navegador lo permite. */
async function keepScreenOn(isOn) {
    if (!isOn) {
        wakeLock?.release().catch(() => {});
        wakeLock = null;
        return;
    }
    if (wakeLock || !navigator.wakeLock) return;
    try {
        const lock = await navigator.wakeLock.request('screen');
        if (!scrolling || wakeLock) lock.release();
        else {
            wakeLock = lock;
            lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
        }
    } catch { /* poca batería o sin permiso: se apagará como siempre */ }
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
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    if (scrolling && !quietSince) {
        const y = Math.round(position);
        setAutoMoving(false);
        window.scrollTo({ top: y, left: window.scrollX, behavior: 'instant' });
    }
    scrolling = false;
    quietSince = 0;
    setAutoMoving(false);
    keepScreenOn(false);
    setIcon(PLAY_ICON);
    showIcon();
}

function step(now) {
    if (!scrolling) return;
    rafId = requestAnimationFrame(step);
    const dt = lastTime ? Math.min(Math.max(0, now - lastTime) / 1000, 0.1) : 0;
    lastTime = now;

    // La han movido con el dedo, la rueda o la barra, o sigue con la inercia
    if (Math.abs(window.scrollY - lastScrollY) > 1) yieldToUser();
    if (isTouching) quietSince = performance.now();
    if (quietSince) {
        if (performance.now() - quietSince < SETTLE_MS) return;
        quietSince = 0;
        position = window.scrollY;
        pxPerSec = 0;
        setAutoMoving(true);
    }

    pxPerSec += (targetPxPerSec - pxPerSec) * Math.min(1, dt / EASE_S * 3);
    position += pxPerSec * dt;
    const maxY = getMaxScrollY();
    if (position >= maxY - 0.5) {
        position = maxY;
        stopScrolling();
        return;
    }
    moveTo(position);
}

function startScrolling(speed) {
    const maxY = getMaxScrollY();
    targetPxPerSec = speedToPxPerSec(speed);
    if (maxY <= 1 || targetPxPerSec <= 0) return;

    if (rafId !== null) cancelAnimationFrame(rafId);
    scrolling = true;
    position = window.scrollY;
    lastScrollY = window.scrollY;
    lastTime = 0;
    pxPerSec = 0;
    quietSince = 0;
    if (window.scrollY >= maxY - 2) {
        // Ya estaba al final: vuelve arriba y empieza de nuevo cuando llegue
        quietSince = performance.now() + 200;
        window.scrollTo({ top: 0, left: window.scrollX, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    } else {
        setAutoMoving(true);
    }

    keepScreenOn(true);
    setIcon(PAUSE_ICON);
    fadeIcon();
    rafId = requestAnimationFrame(step);
}

export const isScrolling = () => scrolling;

/** Con los dedos puestos, la letra espera; así sigue avanzando (gestos.mjs, al cambiar la velocidad). */
export function keepMovingUnderTouch() {
    isTouching = false;
}

export function toggleScrolling() {
    if (scrolling) {
        stopScrolling();
    } else {
        startScrolling(cancion.getSpeed());
    }
}

/** Id de la canción o el salmo que se está viendo. */
const pageId = () => new URLSearchParams(location.search).get('id') || '';

function readSpeeds() {
    try {
        return JSON.parse(localStorage.getItem(SPEEDS_KEY)) || {};
    } catch {
        return {};
    }
}

/** Aplica la velocidad que se acaba de elegir y la recuerda para la próxima vez que se abra esta canción. */
function updateScroll() {
    syncSpeedControls();
    const speed = cancion.getSpeed();
    const speeds = readSpeeds();
    if (speed === DEFAULT_SPEED) delete speeds[pageId()];
    else speeds[pageId()] = speed;
    try {
        localStorage.setItem(SPEEDS_KEY, JSON.stringify(speeds));
    } catch { /* sin espacio: solo vale para esta visita */ }
    targetPxPerSec = speedToPxPerSec(speed);
    if (scrolling && targetPxPerSec <= 0) stopScrolling();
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

window.addEventListener('touchstart', (ev) => {
    if (!scrolling || ev.target.closest?.('#controls, #contenedor-tools, #mesa-panel, .mesa-boton')) return;
    isTouching = true;
}, { passive: true });

for (const type of ['touchend', 'touchcancel']) {
    window.addEventListener(type, (ev) => {
        if (ev.touches.length > 0) return; // queda otro dedo
        isTouching = false;
    }, { passive: true });
}

window.addEventListener('wheel', (ev) => {
    if (!ev.ctrlKey) yieldToUser();
}, { passive: true });

document.addEventListener('visibilitychange', () => {
    lastTime = 0;
    if (!document.hidden && scrolling) keepScreenOn(true); // el navegador lo suelta al cambiar de aplicación
});

document.addEventListener('click', (ev) => {
    if (
        ev.target.closest('#speed-bar') ||
        ev.target.closest('.mesa-boton') ||
        ev.target.closest('#contenedor-tools') ||
        ev.target.closest('#song-topbar') ||
        ev.target.closest('.adv-modal-backdrop') ||
        ev.target.closest('#chord-popover') ||
        ev.target.closest('#song-body b[data-chord-key]') ||
        ev.target.closest('#original-tone')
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
        if (!ev.repeat) toggleScrolling();
    } else if (ev.key === '+') {
        cancion.incSpeed(5);
        updateScroll();
    } else if (ev.key === '-') {
        cancion.incSpeed(-5);
        updateScroll();
    }
});

document.addEventListener('DOMContentLoaded', () => {
    showIcon();
    syncSpeedControls();
});

const DEFAULT_SPEED = cancion.getSpeed();
const loadSpeed = () => cancion.setSpeed(readSpeeds()[pageId()] ?? DEFAULT_SPEED);
loadSpeed();

// Al pasar a otra canción de la sesión sin salir de la página
document.addEventListener('sf-cancion', () => {
    stopScrolling();
    loadSpeed();
    syncSpeedControls();
});

export { updateScroll };
