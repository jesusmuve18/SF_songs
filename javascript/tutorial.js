/**
 * Tutorial de la web: enseña las páginas de verdad, dentro de un marco, mientras un cursor las usa. Con «Pruébalo tú»
 * espera a que lo haga quien mira. Los pasos están en tutorial_pasos.mjs; el cursor y el bocadillo, en demostracion.mjs,
 * que comparte con el tutorial del editor de cantorales.
 *
 * Las páginas del marco no ven los datos del dispositivo, sino los de prácticas (window.sfPractica), que empiezan de
 * cero en cada paso: lo hace modules/practica.mjs.
 */
import './modules/cabecera.mjs';
import { createRun, finder, isVisible, NO_SIDE, placeBubble, STOPPED } from './modules/demostracion.mjs';
import { CHAPTERS } from './modules/tutorial_pasos.mjs';

const STEPS = CHAPTERS.flatMap((chapter) => chapter.steps);
const PAD = 5; // aire alrededor de lo que se señala
const LOAD_MS = 15000;

const $ = (sel) => document.querySelector(sel);
const [stage, frame, cover, ring, hole, bubble, caption, keys, cursor] = ['#escena', '#pagina-real', '#tapa', '.tu-ring', '#tu-hueco', '.tu-bubble', '.tu-caption', '.tu-keys', '.tu-cursor'].map($);
const [picker, previous, next, pause, tryIt] = ['#ficha-pasos', '#ficha-anterior', '#ficha-siguiente', '#ficha-pausa', '#ficha-probar'].map($);
const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
const view = () => frame.contentWindow;
const find = finder(view);
const scene = { look: [], target: null, allowed: null, also: null };

let index = 0;
let run = null;
let isTry = false;
let isPaused = false;
let isDone = false;
let side = NO_SIDE;

// ---------------------------------------------------------------- la página del marco

/** Lo que las páginas ven como localStorage. */
const saved = new Map();
window.sfPractica = {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => { saved.set(key, String(value)); },
    removeItem: (key) => { saved.delete(key); },
};

/** Abre una página en el marco, con los datos de prácticas del paso. */
function openPage({ page, data = {} }, turn) {
    saved.clear();
    const theme = localStorage.getItem('theme'); // se ve como la tenga puesta quien mira
    if (theme) saved.set('theme', theme);
    for (const [key, value] of Object.entries(data)) saved.set(key, JSON.stringify(value));
    const url = new URL(page, location.href);
    url.searchParams.set('paso', turn); // si solo cambiara lo de detrás de #, no se recargaría
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`No se abre ${page}`)), LOAD_MS);
        frame.addEventListener('load', () => {
            clearTimeout(timer);
            resolve();
        }, { once: true });
        view().location.replace(url);
    });
}

/** Si no se ve entero, lo lleva al centro de la página. */
function reveal(node) {
    const box = node.getBoundingClientRect();
    if (box.top < 70 || box.bottom > stage.clientHeight - 80) node.scrollIntoView({ block: box.height > stage.clientHeight - 150 ? 'start' : 'center', behavior: 'instant' });
}

// ---------------------------------------------------------------- lo que se dibuja encima, en cada fotograma

function rectOf(node) {
    const box = node.getBoundingClientRect();
    return { left: Math.max(0, box.left - PAD), top: Math.max(0, box.top - PAD), right: Math.min(stage.clientWidth, box.right + PAD), bottom: Math.min(stage.clientHeight, box.bottom + PAD) };
}

let painted = '';

function paint() {
    requestAnimationFrame(paint);
    const aimed = scene.target && find(scene.target);
    const target = isVisible(aimed) ? rectOf(aimed) : null;
    const now = JSON.stringify([caption.textContent, target, Boolean(scene.allowed), stage.clientWidth, stage.clientHeight]);
    if (now === painted) return;
    painted = now;
    const size = target && { width: Math.max(0, target.right - target.left), height: Math.max(0, target.bottom - target.top) };
    ring.classList.toggle('hidden', !target);
    if (target) Object.assign(ring.style, { left: `${target.left}px`, top: `${target.top}px`, width: `${size.width}px`, height: `${size.height}px` });
    for (const [name, value] of Object.entries(target ? { x: target.left, y: target.top, ...size } : { width: 0, height: 0 })) hole.setAttribute(name, value);
    // El agujero por el que se puede tocar la página
    const { left, top, right, bottom } = (scene.allowed && target) || { left: 0, top: 0, right: 0, bottom: 0 };
    cover.style.clipPath = scene.allowed && target ? `path(evenodd, "M0 0H${stage.clientWidth}V${stage.clientHeight}H0Z M${left} ${top}H${right}V${bottom}H${left}Z")` : '';
    frame.inert = !scene.allowed;
    side = placeBubble({ bubble, side, anchor: target, lit: [], width: stage.clientWidth, height: stage.clientHeight }).side;
}

// ---------------------------------------------------------------- pasos

function renderControls() {
    pause.textContent = isTry || isDone ? 'Repetir' : isPaused ? 'Seguir' : 'Pausar';
    tryIt.textContent = isTry ? 'Ver la demostración' : 'Pruébalo tú';
    tryIt.classList.toggle('hidden', Boolean(STEPS[index].isTour));
}

let turn = 0;

async function play() {
    run?.stop();
    const step = STEPS[index];
    Object.assign(scene, { look: [], target: null, allowed: null, also: null });
    const current = createRun({ extra: {}, scene, cursor, keys, caption, isTry, isStill, reveal, view, watch: () => view().document.body.innerText });
    run = current;
    isPaused = false;
    isDone = false;
    document.body.classList.toggle('is-try', isTry);
    caption.textContent = '';
    renderControls();
    try {
        await openPage(step, ++turn);
        await current.t.until(step.ready);
        await current.t.wait(isTry ? 0 : 900);
        await step.play(current.t);
        await current.t.wait(isTry ? 0 : 1200);
        caption.textContent = isTry ? '¡Hecho! Ya sabes cómo va.' : '';
    } catch (err) {
        if (err === STOPPED || run !== current) return;
        console.error(err);
        caption.textContent = 'No se ha podido completar la demostración.';
    }
    isDone = true;
    document.body.dataset.done = index;
    scene.target = null;
    renderControls();
}

function show(to) {
    index = Math.max(0, Math.min(STEPS.length - 1, to));
    const { title, text, tips = [] } = STEPS[index];
    picker.value = String(index);
    $('#ficha-titulo').textContent = title;
    $('#ficha-explicacion').textContent = text;
    $('#ficha-consejos').replaceChildren(...tips.map((tip) => Object.assign(document.createElement('li'), { textContent: tip })));
    $('.ficha-texto').scrollTop = 0;
    $('#ficha-cuenta').textContent = `${index + 1} de ${STEPS.length}`;
    $('.ficha-avance i').style.width = `${((index + 1) / STEPS.length) * 100}%`;
    previous.disabled = index === 0;
    next.textContent = index === STEPS.length - 1 ? 'Terminar' : 'Siguiente';
    history.replaceState(null, '', `#${index + 1}`); // al recargar se sigue por donde iba
    isTry = false;
    side = NO_SIDE;
    play();
}

function close() {
    run?.stop();
    if (document.referrer.startsWith(location.origin) && history.length > 1) history.back();
    else location.replace('./index.html');
}

let count = 0;
picker.replaceChildren(...CHAPTERS.map(({ title, steps }) => {
    const group = document.createElement('optgroup');
    group.label = title;
    group.append(...steps.map((step) => new Option(`${++count}. ${step.title}`, count - 1)));
    return group;
}));

picker.addEventListener('change', () => show(Number(picker.value)));
previous.addEventListener('click', () => show(index - 1));
next.addEventListener('click', () => (index < STEPS.length - 1 ? show(index + 1) : close()));
$('#ficha-salir').addEventListener('click', close);
tryIt.addEventListener('click', () => {
    isTry = !isTry;
    play();
});
pause.addEventListener('click', () => {
    if (isTry || isDone) {
        play();
        return;
    }
    isPaused = !isPaused;
    run.setPaused(isPaused);
    renderControls();
});
document.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.target.matches('select')) return;
    if (ev.key === 'Escape') close();
    else if (ev.key === 'ArrowRight' && index < STEPS.length - 1) show(index + 1);
    else if (ev.key === 'ArrowLeft' && index > 0) show(index - 1);
});

cursor.style.transform = `translate(${stage.clientWidth / 2}px, ${stage.clientHeight / 2}px)`;
show(Number(location.hash.slice(1)) - 1 || 0);
paint();
