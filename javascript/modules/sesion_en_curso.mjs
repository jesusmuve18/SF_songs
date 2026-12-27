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
const session = Number(params.get('sesion') ?? NaN);
let pos = Number(params.get('pos') ?? NaN);

/** La canción de la sesión que se está viendo, leída otra vez: { list, songs, item }; null si ya no es esta. */
function readCurrent() {
    const list = readSessions();
    const songs = Array.isArray(list[session]) ? list[session].slice(1) : [];
    const item = songs[pos - 1];
    if (!item?.href) return null;
    const url = new URL(normalizeSongHref(item.href), location.href);
    const id = new URLSearchParams(location.search).get('id') || '';
    const isSame = (url.searchParams.get('id') || '') === id && url.pathname.split('/').pop() === location.pathname.split('/').pop();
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

let { songs = [] } = readCurrent() || {};

const TURN_MS = 260;
const TURN = { duration: TURN_MS, easing: 'cubic-bezier(0.25, 0.7, 0.3, 1)' };
const LOADER_AFTER_MS = 80; // si la canción tarda más que esto en estar lista, sale el icono de carga
const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
const byId = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const painters = {
    'cancion.html': () => import('./pintar_cancion.mjs'),
    'salmo.html': () => import('./pintar_salmo.mjs'),
};
let isTurning = false;
let strip = null; // las partes de la franja: { box, track, previous, here, next, back, forward, menu }
let sheet = null; // todo lo de la canción (cabecera, datos y letra), sin la franja

/** La hoja que se va: una copia quieta de la canción, que sale por un lado mientras la nueva entra por el otro. */
function copySheet() {
    const copy = sheet.cloneNode(true);
    copy.classList.add('es-pasada');
    copy.inert = true;
    copy.setAttribute('aria-hidden', 'true');
    return { copy, top: sheet.getBoundingClientRect().top };
}

async function turnSheet({ copy, top }, side) {
    const page = byId('pagina');
    copy.style.top = `${top - sheet.getBoundingClientRect().top}px`; // donde se estaba viendo
    sheet.after(copy); // detrás: los id repetidos siguen encontrando primero los de la canción nueva
    page.style.overflowX = 'clip'; // lo que sale por un lado no ensancha la página
    const move = (node, from, to) => node.animate([{ transform: `translateX(${from}vw)` }, { transform: `translateX(${to}vw)` }], TURN).finished;
    await Promise.allSettled([move(copy, 0, -side * 100), move(sheet, side * 100, 0)]);
    copy.remove();
    page.style.overflowX = '';
}

/** Pasa a otra canción sin salir de la página: la franja se queda en su sitio y solo cambia lo que lleva dentro. */
async function goTo(to) {
    if (isTurning || !songs[to - 1] || to === pos) return;
    const address = sessionHref(songs[to - 1].href, session, to);
    const url = new URL(address, location.href);
    const load = painters[url.pathname.split('/').pop()];
    if (!load) {
        location.replace(address);
        return;
    }
    isTurning = true;
    closeMenu();
    const side = to > pos ? 1 : -1;
    const preparing = load().then(({ prepare }) => prepare(url.searchParams.get('id')));
    const strips = turnStrip(to, side);
    const arrive = (paint) => {
        pos = to;
        page = null;
        // Sustituye a esta en el historial: «atrás» vuelve a la sesión, no a la canción anterior
        history.replaceState(history.state, '', address);
        cancion.clear();
        document.dispatchEvent(new Event('sf-cancion')); // lo escuchan scroll.mjs y pintar_salmo.mjs
        paint();
        scrollTo({ top: 0, left: 0, behavior: 'instant' });
    };
    try {
        const paint = await Promise.race([preparing, sleep(LOADER_AFTER_MS)]);
        if (paint) {
            const old = isStill ? null : copySheet();
            arrive(paint);
            await Promise.all([strips, old && turnSheet(old, side)]);
        } else {
            byId('cuerpo').classList.add('is-loading');
            byId('song-loader').classList.remove('hidden');
            const [ready] = await Promise.all([preparing, strips]);
            arrive(ready);
        }
        fillStrip();
    } catch {
        location.replace(address); // no ha llegado el propio programa: que lo intente la página entera
    } finally {
        isTurning = false;
    }
}

/** Trae lo que haga falta para que pasar a cualquiera de la sesión sea inmediato. */
function warmUp() {
    for (const [file, load] of Object.entries(painters)) {
        if (songs.some((song) => normalizeSongHref(song?.href).includes(file))) load().then(({ prepare }) => prepare('')).catch(() => {});
    }
}

// ---------------------------------------------------------------- la franja

const icon = (points) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="${points}"/></svg>`;

function make(tag, className, text = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    if (tag === 'button') node.type = 'button';
    return node;
}

function arrowButton(step, points, label) {
    const button = make('button', 'sesion-flecha');
    button.innerHTML = icon(points);
    button.setAttribute('aria-label', label);
    button.addEventListener('click', () => goTo(pos + step));
    return button;
}

/** Escribe una canción en una hoja de la franja: en cuál va y su título. */
function fillLeaf(leaf, to) {
    leaf.replaceChildren();
    if (!songs[to - 1]) return;
    const title = make('span', 'sesion-titulo');
    title.append(make('span', 'sesion-titulo-texto', songs[to - 1].titulo));
    title.insertAdjacentHTML('beforeend', icon('6 9 12 15 18 9'));
    leaf.append(make('span', 'sesion-donde', `${readSessions()[session]?.[0] ?? 'Sesión'} · ${to} de ${songs.length}`), title);
}

/** Pone en la franja la canción que se está viendo y, a los lados, las que asoman al arrastrarla. */
function fillStrip() {
    songs = readCurrent()?.songs || songs; // se le puede haber añadido alguna
    fillLeaf(strip.previous, pos - 1);
    fillLeaf(strip.here, pos);
    fillLeaf(strip.next, pos + 1);
    slideStrip(0);
    for (const [button, to] of [[strip.back, pos - 1], [strip.forward, pos + 1]]) {
        button.disabled = !songs[to - 1];
        button.title = songs[to - 1]?.titulo || '';
    }
}

/** Mueve lo de dentro de la franja, en píxeles desde su sitio. */
function slideStrip(x) {
    strip.track.style.transform = x ? `translateX(${x}px)` : '';
}

const stripOffset = () => new DOMMatrix(getComputedStyle(strip.track).transform).m41;

/** Desde donde la haya dejado el dedo hasta `x`. */
function animateStrip(x) {
    const from = stripOffset();
    slideStrip(x);
    if (isStill || from === x) return undefined;
    return strip.track.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${x}px)` }], TURN).finished.catch(() => {});
}

function turnStrip(to, side) {
    fillLeaf(side > 0 ? strip.next : strip.previous, to);
    return animateStrip(-side * strip.track.clientWidth);
}

/** La franja sigue al dedo y, al soltarla pasada una cuarta parte o con un gesto rápido, cambia de canción. */
function watchDrag(center) {
    let start = null;
    let dx = 0;
    center.addEventListener('touchstart', (ev) => {
        const [touch] = ev.touches;
        start = ev.touches.length === 1 && !isTurning ? { x: touch.clientX, y: touch.clientY, at: ev.timeStamp, isDrag: false } : null;
        dx = 0;
    }, { passive: true });
    center.addEventListener('touchmove', (ev) => {
        if (!start || isTurning) return;
        const [touch] = ev.touches;
        dx = touch.clientX - start.x;
        if (!start.isDrag) {
            if (Math.abs(touch.clientY - start.y) > Math.max(8, Math.abs(dx))) start = null; // está moviendo la página
            else if (Math.abs(dx) > 8) start.isDrag = true;
            if (!start?.isDrag) return;
            closeMenu();
        }
        ev.preventDefault();
        const hasMore = songs[pos - 1 + (dx < 0 ? 1 : -1)];
        slideStrip(hasMore ? dx : dx / 4); // en los extremos se resiste
    }, { passive: false });
    const release = (ev) => {
        const wasDrag = start?.isDrag && !isTurning;
        const isFast = wasDrag && ev.timeStamp - start.at < 300 && Math.abs(dx) > 40;
        start = null;
        if (!wasDrag) return;
        const to = pos + (dx < 0 ? 1 : -1);
        if (ev.type === 'touchend' && songs[to - 1] && (isFast || Math.abs(dx) > center.clientWidth / 4)) goTo(to);
        else animateStrip(0);
    };
    center.addEventListener('touchend', release);
    center.addEventListener('touchcancel', release);
}

// ---------------------------------------------------------------- la lista de canciones

const isMenuOpen = () => Boolean(strip) && !strip.menu.hidden;

function closeMenu(giveFocus = false) {
    if (!isMenuOpen()) return;
    strip.menu.hidden = true;
    strip.here.setAttribute('aria-expanded', 'false');
    if (giveFocus) strip.here.focus();
}

function openMenu() {
    if (isTurning) return;
    songs = readCurrent()?.songs || songs;
    strip.menu.replaceChildren(...songs.map((song, i) => {
        const option = make('button', 'sesion-opcion');
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(i + 1 === pos));
        option.tabIndex = -1;
        option.append(make('span', 'sesion-numero', i + 1), make('span', 'sesion-opcion-titulo', song?.titulo));
        option.addEventListener('click', () => {
            closeMenu(true);
            goTo(i + 1);
        });
        return option;
    }));
    strip.menu.hidden = false;
    strip.here.setAttribute('aria-expanded', 'true');
    const current = strip.menu.children[pos - 1];
    current?.focus({ preventScroll: true });
    if (current) strip.menu.scrollTop = current.offsetTop - (strip.menu.clientHeight - current.offsetHeight) / 2;
}

function watchMenu() {
    strip.here.addEventListener('click', () => (isMenuOpen() ? closeMenu() : openMenu()));
    document.addEventListener('pointerdown', (ev) => {
        if (!ev.target.closest('.sesion-menu, .sesion-hoja')) closeMenu();
    });
    strip.box.addEventListener('focusout', (ev) => {
        if (ev.relatedTarget && !strip.box.contains(ev.relatedTarget)) closeMenu();
    });
    strip.menu.addEventListener('keydown', (ev) => {
        const options = [...strip.menu.children];
        const at = options.indexOf(document.activeElement);
        const target = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[ev.key];
        if (target !== undefined) options[Math.max(0, Math.min(options.length - 1, target))].focus();
        else if (ev.key === 'Escape') closeMenu(true);
        else if (ev.key === 'Enter' || ev.key === ' ') document.activeElement.click();
        else if (ev.key === 'Tab') return;
        ev.preventDefault();
        ev.stopPropagation(); // las teclas de la página (tono, desplazamiento…) no cuentan con la lista abierta
    });
}

function buildStrip() {
    const center = make('div', 'sesion-centro');
    const [previous, next] = ['es-anterior', 'es-siguiente'].map((side) => {
        const leaf = make('div', `sesion-hoja ${side}`);
        leaf.setAttribute('aria-hidden', 'true');
        return leaf;
    });
    const here = make('button', 'sesion-hoja');
    here.title = 'Canciones de la sesión';
    here.setAttribute('aria-haspopup', 'listbox');
    here.setAttribute('aria-expanded', 'false');
    const track = make('div', 'sesion-pista');
    track.append(previous, here, next);
    center.append(track);
    const menu = make('div', 'sesion-menu');
    menu.hidden = true;
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', 'Canciones de la sesión');
    const [back, forward] = [arrowButton(-1, '15 18 9 12 15 6', 'Anterior'), arrowButton(1, '9 18 15 12 9 6', 'Siguiente')];
    const box = make('div', 'sesion-franja');
    box.append(back, center, forward, menu);
    strip = { box, track, previous, here, next, back, forward, menu };
    fillStrip();
    watchDrag(center);
    watchMenu();
}

/** Junta lo de la canción en una hoja, para moverla entera y dejar quieta la franja. */
function buildSheet() {
    const body = byId('cuerpo');
    sheet = make('div', 'sesion-cancion');
    sheet.append(...[...body.children].filter((node) => node.id !== 'song-loader'));
    const stage = make('div', 'sesion-escena');
    stage.append(sheet);
    body.prepend(strip.box);
    body.append(stage);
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
        if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat || isMenuOpen()) return;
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
    buildStrip();
    buildSheet();
    warmUp();
    watchSwipes();
    watchKeys();
    keepScreenOn();
    document.addEventListener('visibilitychange', keepScreenOn);
}

if (isPlaying) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
}
