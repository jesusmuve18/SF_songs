/**
 * Gestos sobre la canción o el salmo, en pantallas táctiles:
 *   dos toques con un dedo      la letra empieza a avanzar (o se para)
 *   dos toques con dos dedos    abre o cierra los ajustes
 *   dos dedos quietos           velocidad: sin levantarlos, a la derecha más deprisa y a la izquierda más despacio
 * El zoom de pellizcar sigue funcionando: mueve los dedos antes de HOLD_MS.
 */
import { cancion } from './cancion.mjs';
import { toggleSettings } from './ajustes.mjs';
import { applySpeed, closeSpeedBar, openSpeedBar } from './ajuste_velocidad_tactil.mjs';
import { isScrolling, keepMovingUnderTouch, toggleScrolling } from './scroll.mjs';

const TAP_MS = 280;      // lo que dura un toque, como mucho
const BETWEEN_MS = 320;  // y lo que puede pasar hasta el segundo
const HOLD_MS = 400;
const TAP_PX = 14;       // lo que se puede mover un dedo sin dejar de estar quieto
const NEAR_PX = 45;      // los dos toques, en el mismo sitio
const PX_PER_POINT = 3;  // cuánto hay que mover los dedos para cambiar un punto la velocidad

const CONTROLS = 'a, button, input, select, [role="dialog"], .adv-modal-backdrop, #controls, #contenedor-tools, #mesa-panel, .grabaciones, .sesion-franja';
const TAPPABLE = '#song-body b[data-chord-key], #original-tone, #chord-popover'; // ya hacen algo al tocarlos

let touch = null;     // lo que están haciendo los dedos, desde que se apoya el primero hasta que se levanta el último
let lastTap = null;   // el toque anterior, por si este es el segundo

const middleX = (touches) => [...touches].reduce((sum, { clientX }) => sum + clientX, 0) / touches.length;

function startSpeed() {
    touch.speed = { x: touch.x, from: cancion.getSpeed() };
    lastTap = null;
    openSpeedBar();
    keepMovingUnderTouch(); // se ve cómo queda mientras se cambia
    navigator.vibrate?.(15);
}

document.addEventListener('touchstart', (ev) => {
    if (ev.touches.length === 1) {
        clearTimeout(touch?.timer);
        touch = { at: ev.timeStamp, fingers: 0, points: new Map(), wasScrolling: isScrolling() };
    }
    if (!touch) touch = { at: ev.timeStamp, fingers: 0, points: new Map(), wasScrolling: isScrolling() };
    for (const { identifier, clientX, clientY, target } of ev.changedTouches) {
        touch.points.set(identifier, { x: clientX, y: clientY });
        if (target.closest?.(CONTROLS)) touch.isOther = true;
        if (target.closest?.(TAPPABLE)) touch.isTappable = true;
    }
    touch.fingers = Math.max(touch.fingers, ev.touches.length);
    clearTimeout(touch.timer);
    if (ev.touches.length !== 2 || touch.fingers !== 2 || touch.isOther || touch.hasMoved) return;
    touch.x = middleX(ev.touches);
    touch.timer = setTimeout(startSpeed, HOLD_MS);
}, { passive: true });

document.addEventListener('touchmove', (ev) => {
    if (!touch) return;
    if (touch.speed) {
        ev.preventDefault(); // ni zoom ni mover la página
        if (ev.touches.length === 2) applySpeed(touch.speed.from + (middleX(ev.touches) - touch.speed.x) / PX_PER_POINT);
        return;
    }
    if (touch.hasMoved) return;
    touch.hasMoved = [...ev.changedTouches].some(({ identifier, clientX, clientY }) => {
        const start = touch.points.get(identifier);
        return start && Math.hypot(clientX - start.x, clientY - start.y) > TAP_PX;
    });
    if (touch.hasMoved) clearTimeout(touch.timer);
    else if (touch.fingers === 2) touch.x = middleX(ev.touches);
}, { passive: false });

document.addEventListener('touchend', (ev) => {
    if (!touch) return;
    clearTimeout(touch.timer);
    if (touch.fingers > 1 && ev.cancelable) ev.preventDefault(); // que no cuente también como un toque normal
    if (ev.touches.length > 0) return; // queda otro dedo
    const done = touch;
    touch = null;
    if (done.speed) {
        closeSpeedBar();
        return;
    }

    const isTap = !done.hasMoved && !done.isOther && done.fingers <= 2 && ev.timeStamp - done.at < TAP_MS
        && !(done.fingers === 1 && done.isTappable);
    const [{ x, y }] = done.points.values();
    const first = lastTap;
    lastTap = isTap ? { x, y, fingers: done.fingers, at: ev.timeStamp, wasScrolling: done.wasScrolling } : null;
    if (!isTap || first?.fingers !== done.fingers || done.at - first.at > BETWEEN_MS) return;
    if (done.fingers === 1 && Math.hypot(x - first.x, y - first.y) > NEAR_PX) return;

    lastTap = null;
    if (ev.cancelable) ev.preventDefault();
    if (done.fingers === 2) toggleSettings();
    else if (!first.wasScrolling) toggleScrolling(); // si avanzaba, ya la ha parado el primer toque
});

document.addEventListener('touchcancel', () => {
    clearTimeout(touch?.timer);
    if (touch?.speed) closeSpeedBar();
    touch = lastTap = null;
});

// Algunos móviles abren su menú al dejar los dedos quietos
document.addEventListener('contextmenu', (ev) => { if (touch?.fingers > 1) ev.preventDefault(); });
