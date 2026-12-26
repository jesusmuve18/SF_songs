/**
 * Tocar una sesión de principio a fin. Una canción (o un salmo) abierta desde su sesión lleva `&sesion=N&pos=M` en la
 * dirección: entonces sale una franja para pasar de una a otra, se aplica su tono, cejilla y versión, y lo que se
 * cambie se guarda en la sesión.
 *
 * Una sesión es [título, canción, canción…] en localStorage («sesiones»); cada canción, { titulo, autor, href, ajustes }.
 * ajustes solo guarda lo que no es lo habitual: { tono: semitonos, cejilla: traste, version: 'full' | 'reduced' }.
 */
import { cancion } from './cancion.mjs';
import { normalizeSongHref } from '../db_client.js';

/** Deja solo ajustes válidos: pueden venir de un enlace. Devuelve undefined si no queda ninguno. */
export function cleanAdjustments(raw) {
    if (!raw || typeof raw !== 'object') return undefined;
    const out = {};
    if (Number.isInteger(raw.tono) && raw.tono !== 0 && Math.abs(raw.tono) <= 12) out.tono = raw.tono;
    if (Number.isInteger(raw.cejilla) && raw.cejilla >= 0 && raw.cejilla <= 24) out.cejilla = raw.cejilla;
    if (['full', 'reduced'].includes(raw.version)) out.version = raw.version;
    return Object.keys(out).length > 0 ? out : undefined;
}

/** Los ajustes en una línea: «Tono +2 · Cejilla 3 · Reducida». */
export function describeAdjustments({ tono, cejilla, version } = {}) {
    return [
        tono && `Tono ${tono > 0 ? '+' : '−'}${Math.abs(tono)}`,
        cejilla !== undefined && (cejilla ? `Cejilla ${cejilla}` : 'Sin cejilla'),
        version && (version === 'reduced' ? 'Reducida' : 'Normal'),
    ].filter(Boolean).join(' · ');
}

/** Dirección de la canción número `pos` (desde 1) de una sesión. */
export function sessionHref(href, session, pos) {
    const url = new URL(normalizeSongHref(href), location.href);
    url.searchParams.set('sesion', session);
    url.searchParams.set('pos', pos);
    return `./${url.pathname.split('/').pop()}${url.search}`;
}

function readSessions() {
    try {
        const list = JSON.parse(localStorage.getItem('sesiones'));
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
}

const params = new URLSearchParams(location.search);
const pageId = params.get('id') || '';
const session = Number(params.get('sesion') ?? NaN);
const pos = Number(params.get('pos') ?? NaN);

/** La canción de la sesión que se está viendo, leída otra vez: { list, songs, item }; null si ya no es esta. */
function readCurrent() {
    const list = readSessions();
    const songs = Array.isArray(list[session]) ? list[session].slice(1) : [];
    const item = songs[pos - 1];
    if (!item?.href) return null;
    const url = new URL(normalizeSongHref(item.href), location.href);
    const isSame = url.searchParams.get('id') === pageId && url.pathname.split('/').pop() === location.pathname.split('/').pop();
    return isSame ? { list, songs, item } : null; // se ha borrado o reordenado, o el enlace es de otra persona
}

const isPlaying = Boolean(readCurrent());
let page = null;        // { capo, version, getVersion(), setVersion(v) }: lo habitual de esta canción
let isApplying = false;

/** Cómo está puesta ahora la canción, si no es como viene. */
export function currentAdjustments() {
    if (!page) return undefined;
    const tono = Number(cancion.getTone()) || 0;
    const cejilla = Number(cancion.getCapo()) || 0;
    const version = page.getVersion();
    return cleanAdjustments({ tono, cejilla: cejilla === page.capo ? undefined : cejilla, version: version === page.version ? undefined : version });
}

function save(next) {
    const now = readCurrent();
    if (!now) return;
    if (JSON.stringify(next) === JSON.stringify(now.item.ajustes)) return;
    if (next) now.item.ajustes = next;
    else delete now.item.ajustes;
    localStorage.setItem('sesiones', JSON.stringify(now.list));
}

/** Lo llama la página cada vez que pinta la canción desde cero. */
export function applySession(info) {
    page = info;
    const now = isPlaying && readCurrent();
    if (!now) return;
    const { tono = 0, cejilla = info.capo, version = info.version } = now.item.ajustes || {};
    withoutSaving(() => {
        if (version !== info.getVersion()) info.setVersion(version);
        cancion.setCapo(cejilla);
        cancion.setTone(tono);
    });
}

/** Hace algo con la canción sin que cuente como un cambio de quien la usa. */
export function withoutSaving(action) {
    const was = isApplying;
    isApplying = true;
    action();
    isApplying = was;
}

document.addEventListener('sf-ajuste', () => {
    if (isPlaying && page && !isApplying) save(currentAdjustments());
});

// ---------------------------------------------------------------- pasar de una a otra

const { songs = [] } = readCurrent() || {};

const TURN_KEY = 'sesion-paso'; // hacia dónde se ha pasado, para que la canción nueva entre por ese lado
const TURN_MS = 160;
const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
let isLeaving = false;

/** Mientras la hoja se mueve, lo que sale por un lado no ensancha la página. */
const clipSides = (isOn) => { document.getElementById('pagina').style.overflowX = isOn ? 'clip' : ''; };

/** Pasa a otra canción como quien pasa una hoja: esta sale por un lado y la nueva entra por el otro. */
async function goTo(to) {
    if (isLeaving || to < 1 || to > songs.length || to === pos) return;
    isLeaving = true;
    const side = to > pos ? 1 : -1;
    sessionStorage.setItem(TURN_KEY, side);
    if (!isStill) {
        clipSides(true);
        await document.getElementById('cuerpo').animate(
            [{ transform: 'none', opacity: 1 }, { transform: `translateX(${-side * 45}%)`, opacity: 0 }],
            { duration: TURN_MS, easing: 'ease-in', fill: 'forwards' },
        ).finished;
    }
    // Sustituye a esta en el historial: «atrás» vuelve a la sesión, no a la canción anterior
    location.replace(sessionHref(songs[to - 1].href, session, to));
}

function turnIn() {
    const side = Number(sessionStorage.getItem(TURN_KEY));
    sessionStorage.removeItem(TURN_KEY);
    if (!side || isStill) return;
    clipSides(true);
    document.getElementById('cuerpo').animate(
        [{ transform: `translateX(${side * 45}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: TURN_MS + 60, easing: 'ease-out' },
    ).finished.finally(() => clipSides(false));
}

const arrow = (points) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="${points}"/></svg>`;

function make(tag, className, text = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}

function arrowButton(to, points, label) {
    const button = make('button', 'sesion-flecha');
    button.type = 'button';
    button.innerHTML = arrow(points);
    button.disabled = to < 1 || to > songs.length;
    button.title = button.disabled ? '' : `${label}: ${songs[to - 1].titulo}`;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', () => goTo(to));
    return button;
}

/** Lo que asoma al arrastrar la franja: la canción de al lado. */
function buildLeaf(to, side) {
    const leaf = make('div', `sesion-hoja ${side}`);
    leaf.setAttribute('aria-hidden', 'true');
    if (songs[to - 1]) leaf.append(make('span', 'sesion-donde', side === 'es-siguiente' ? 'Siguiente' : 'Anterior'), make('strong', 'sesion-titulo', songs[to - 1].titulo));
    return leaf;
}

/** La franja sigue al dedo y, al soltarla pasada una cuarta parte o con un gesto rápido, cambia de canción. */
function watchDrag(center, track) {
    let start = null;
    let dx = 0;
    const slide = (x, isSmooth) => {
        track.style.transition = isSmooth ? `transform ${TURN_MS}ms ease-out` : 'none';
        track.style.transform = x ? `translateX(${typeof x === 'number' ? `${x}px` : x})` : '';
    };
    center.addEventListener('touchstart', (ev) => {
        const [touch] = ev.touches;
        start = ev.touches.length === 1 && !isLeaving ? { x: touch.clientX, y: touch.clientY, at: ev.timeStamp, isDrag: false } : null;
        dx = 0;
    }, { passive: true });
    center.addEventListener('touchmove', (ev) => {
        if (!start) return;
        const [touch] = ev.touches;
        dx = touch.clientX - start.x;
        if (!start.isDrag) {
            if (Math.abs(touch.clientY - start.y) > Math.max(8, Math.abs(dx))) start = null; // está moviendo la página
            else if (Math.abs(dx) > 8) start.isDrag = true;
            if (!start?.isDrag) return;
        }
        ev.preventDefault();
        const hasMore = songs[pos - 1 + (dx < 0 ? 1 : -1)];
        slide(hasMore ? dx : dx / 4, false); // en los extremos se resiste
    }, { passive: false });
    const release = (ev) => {
        if (!start?.isDrag) { start = null; return; }
        const isFast = ev.timeStamp - start.at < 300 && Math.abs(dx) > 40;
        const to = pos + (dx < 0 ? 1 : -1);
        const isTurned = ev.type === 'touchend' && songs[to - 1] && (isFast || Math.abs(dx) > center.clientWidth / 4);
        start = null;
        slide(isTurned ? `${dx < 0 ? -100 : 100}%` : 0, true);
        if (isTurned) goTo(to);
    };
    center.addEventListener('touchend', release);
    center.addEventListener('touchcancel', release);
}

function buildStrip() {
    const strip = make('div', 'sesion-franja');
    const list = make('select', 'sesion-lista');
    list.setAttribute('aria-label', 'Canción de la sesión');
    songs.forEach((song, i) => list.add(new Option(`${i + 1}. ${song.titulo}`, i + 1, false, i + 1 === pos)));
    list.addEventListener('change', () => goTo(Number(list.value)));
    const here = make('label', 'sesion-hoja');
    here.append(make('span', 'sesion-donde', `${readSessions()[session][0]} · ${pos} de ${songs.length}`), list);
    const track = make('div', 'sesion-pista');
    track.append(buildLeaf(pos - 1, 'es-anterior'), here, buildLeaf(pos + 1, 'es-siguiente'));
    const center = make('div', 'sesion-centro');
    center.append(track);
    watchDrag(center, track);
    strip.append(arrowButton(pos - 1, '15 18 9 12 15 6', 'Anterior'), center, arrowButton(pos + 1, '9 18 15 12 9 6', 'Siguiente'));
    return strip;
}

/** Deslizar a los lados cambia de canción. Solo gestos claros: tocando es fácil rozar la pantalla. */
function watchSwipes() {
    let start = null;
    window.addEventListener('touchstart', (ev) => {
        const touch = ev.touches[0];
        const isEdge = touch.clientX < 28 || touch.clientX > innerWidth - 28; // ahí manda el gesto «atrás» del móvil
        start = ev.touches.length === 1 && !isEdge && !ev.target.closest('input, select, button, a, [role="dialog"], #controls, #contenedor-tools, .sesion-franja')
            ? { x: touch.clientX, y: touch.clientY, at: ev.timeStamp } : null;
    }, { passive: true });
    window.addEventListener('touchend', (ev) => {
        if (!start) return;
        const [dx, dy] = [ev.changedTouches[0].clientX - start.x, ev.changedTouches[0].clientY - start.y];
        const isClear = Math.abs(dx) > Math.max(90, innerWidth * 0.25) && Math.abs(dy) < Math.abs(dx) * 0.4 && ev.timeStamp - start.at < 700;
        start = null;
        if (isClear && !getSelection().toString()) goTo(pos + (dx < 0 ? 1 : -1));
    }, { passive: true });
}

/** Flechas del teclado y pedales Bluetooth, que mandan flechas o «avanzar página». */
function watchKeys() {
    document.addEventListener('keydown', (ev) => {
        if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat) return;
        if (document.activeElement?.matches('input, textarea, select') || document.querySelector('.adv-modal-backdrop:not(.hidden)')) return;
        const isAtEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 4;
        if (ev.key === 'ArrowRight' || (ev.key === 'PageDown' && isAtEnd)) goTo(pos + 1);
        else if (ev.key === 'ArrowLeft' || (ev.key === 'PageUp' && scrollY <= 4)) goTo(pos - 1);
        else return;
        ev.preventDefault();
    });
}

/** La pantalla no se apaga durante la sesión, si el navegador lo permite. */
async function keepScreenOn() {
    if (document.visibilityState === 'visible') await navigator.wakeLock?.request('screen').catch(() => {});
}

function start() {
    document.getElementById('cuerpo').prepend(buildStrip());
    turnIn();
    watchSwipes();
    watchKeys();
    keepScreenOn();
    document.addEventListener('visibilitychange', keepScreenOn);
}

if (isPlaying) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
}
