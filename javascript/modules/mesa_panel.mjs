/**
 * Botón del micrófono en las canciones y su panel: silenciar y mover el volumen de los canales elegidos en la mesa de
 * sonido (mesa.mjs) sin salir de la canción. Solo aparece si se ha puesto la dirección de la mesa en Configuración.
 */
import { createMixer, permissionState, readSettings, saveSettings } from './mesa.mjs';

const MIC = '<path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15z"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><line x1="12" y1="18" x2="12" y2="21.5"/>';
const SLASH = '<line x1="4" y1="3.5" x2="20" y2="20.5"/>';
const svg = (inner) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

const { host } = readSettings();
let mixer = null;
let isChoosing = false;
let problem = ''; // por qué no se puede ni intentar

/** Crea un elemento. Los nombres de los canales vienen de la mesa: nunca se interpretan como HTML. */
function h(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (key === 'onclick') node.addEventListener('click', value);
        else if (key === 'html') node.innerHTML = value;
        else if (value !== false && value != null) node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...children.filter((c) => c != null && c !== false));
    return node;
}

const chosen = () => readSettings().channels;
const isSilent = (state) => state.isMuted || state.byGroup;

// ---------------------------------------------------------------- botones

const makeButton = (id) => h('button', { id, type: 'button', class: 'mesa-boton', onclick: () => togglePanel() });
const topButton = makeButton('mesa-boton');
const floatButton = makeButton('mesa-boton-flotante');
floatButton.classList.add('hidden');

function paintButtons() {
    const states = mixer?.getStatus() === 'open' ? chosen().map((id) => mixer.get(id)).filter(Boolean) : [];
    const live = states.filter((s) => !isSilent(s)).length;
    const [kind, label] = states.length === 0 ? ['off', 'Mesa de sonido']
        : live === 0 ? ['muted', 'Mesa de sonido: en silencio'] : ['live', `Mesa de sonido: ${live} de ${states.length} sonando`];
    for (const button of [topButton, floatButton]) {
        button.dataset.state = kind;
        button.title = label;
        button.setAttribute('aria-label', label);
        const icon = kind === 'muted' ? MIC + SLASH : MIC;
        if (button.dataset.icon !== kind) button.innerHTML = svg(icon);
        button.dataset.icon = kind;
    }
}

// ---------------------------------------------------------------- panel

const status = h('span', { class: 'mesa-estado', role: 'status' });
const body = h('div', { class: 'mesa-cuerpo' });
const chooseButton = h('button', { type: 'button', class: 'mesa-enlace', onclick: () => { isChoosing = !isChoosing; paint(true); } });
const panel = h('section', { id: 'mesa-panel', class: 'hidden', role: 'dialog', 'aria-label': 'Mesa de sonido' },
    h('header', {}, h('strong', {}, 'Mesa de sonido'), status, h('button', { type: 'button', class: 'mesa-cerrar', 'aria-label': 'Cerrar', onclick: () => togglePanel(false) }, '×')),
    body,
    h('footer', {}, chooseButton, h('a', { class: 'mesa-enlace', href: `http://${host}/`, target: 'mesa', rel: 'noopener' }, 'Abrir la mesa completa')));
// La canción sigue avanzando mientras se usa: ni los toques ni las teclas de aquí le llegan
for (const type of ['click', 'keydown']) panel.addEventListener(type, (ev) => { if (ev.key !== 'Escape') ev.stopPropagation(); });

const rows = new Map(); // id -> actualizar(estado)
let painted = '';

function setAll(isMuted) {
    for (const id of chosen()) mixer.setMuted(id, isMuted);
}

/** Botón de volumen: un toque, un paso; manteniéndolo sigue, pero de una pulsación larga no pasa de 0 dB. */
function stepButton(id, direction, label) {
    const button = h('button', { type: 'button', class: 'mesa-paso', 'aria-label': `${label}: ${mixer.nameOf(id)}` }, direction > 0 ? '+' : '−');
    let timer = null;
    const stop = () => clearTimeout(timer);
    button.addEventListener('pointerdown', (ev) => {
        if (ev.button) return;
        stop();
        mixer.step(id, direction, true);
        const again = () => {
            if (mixer.step(id, direction, false)) timer = setTimeout(again, 110);
        };
        timer = setTimeout(again, 450);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'contextmenu']) button.addEventListener(type, stop);
    button.addEventListener('contextmenu', (ev) => ev.preventDefault());
    button.addEventListener('click', (ev) => { if (ev.detail === 0) mixer.step(id, direction, true); }); // con el teclado
    return button;
}

function buildRow(id) {
    const name = h('span', { class: 'mesa-nombre' });
    const note = h('small');
    const mute = h('button', { type: 'button', class: 'mesa-silencio', onclick: () => {
        const state = mixer.get(id);
        if (state) mixer.setMuted(id, !state.isMuted);
    } });
    const level = h('output', { class: 'mesa-nivel' });
    const hasLevel = mixer.get(id)?.level !== null;
    rows.set(id, (state) => {
        name.textContent = mixer.nameOf(id);
        mute.disabled = !state;
        if (!state) {
            mute.textContent = '—';
            return;
        }
        mute.dataset.state = isSilent(state) ? 'muted' : 'live';
        mute.setAttribute('aria-pressed', String(state.isMuted));
        mute.textContent = isSilent(state) ? 'En silencio' : 'Sonando';
        note.textContent = state.byGroup ? 'Lo silencia un grupo de la mesa' : '';
        if (hasLevel) level.textContent = state.db === -Infinity ? '−∞ dB' : `${state.db > 0 ? '+' : ''}${state.db.toFixed(1).replace('-', '−').replace('.', ',')} dB`;
    });
    return h('li', {}, h('div', { class: 'mesa-canal' }, name, note), mute,
        hasLevel && h('div', { class: 'mesa-volumen' }, stepButton(id, -1, 'Bajar'), level, stepButton(id, 1, 'Subir')));
}

function buildChannels() {
    const ids = chosen();
    rows.clear();
    if (ids.length === 0) {
        body.replaceChildren(h('p', { class: 'mesa-aviso' }, 'Elige qué canales de la mesa quieres tener a mano.'),
            h('button', { type: 'button', class: 'mesa-principal', onclick: () => { isChoosing = true; paint(true); } }, 'Elegir canales'));
        return;
    }
    body.replaceChildren(
        h('div', { class: 'mesa-todos' },
            h('button', { type: 'button', 'data-state': 'live', onclick: () => setAll(false) }, 'Activar todos'),
            h('button', { type: 'button', 'data-state': 'muted', onclick: () => setAll(true) }, 'Silenciar todos')),
        h('ul', {}, ...ids.map(buildRow)));
}

function buildChooser() {
    const ids = new Set(chosen());
    body.replaceChildren(h('p', { class: 'mesa-aviso' }, 'Marca solo los tuyos: «Activar todos» y «Silenciar todos» afectan a los que marques.'),
        h('ul', { class: 'mesa-lista' }, ...mixer.list().map(({ id, name }) => {
            const box = h('input', { type: 'checkbox', checked: ids.has(id) });
            box.addEventListener('change', () => {
                if (box.checked) ids.add(id);
                else ids.delete(id);
                const order = mixer.list().map((c) => c.id);
                saveSettings({ channels: [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b)) });
                paintButtons();
            });
            return h('li', {}, h('label', {}, box, h('span', {}, name)));
        })));
}

/** Pinta el panel. Solo se rehace si cambia lo que enseña; con los valores basta con actualizar las filas. */
function paint(isForced = false) {
    paintButtons();
    if (panel.classList.contains('hidden')) return;
    const state = problem ? 'problem' : mixer?.getStatus() || 'connecting';
    status.textContent = { open: 'Conectada', connecting: 'Conectando…', error: 'Sin conexión' }[state] || '';
    status.dataset.state = state;
    chooseButton.textContent = isChoosing ? 'Hecho' : 'Elegir canales';
    chooseButton.classList.toggle('hidden', state !== 'open');
    const view = state === 'open' ? (isChoosing ? `lista ${mixer.list().length}` : `canales ${chosen().join()}`) : `${state} ${problem}`;
    if (isForced || view !== painted) {
        painted = view;
        if (state !== 'open') {
            rows.clear();
            body.replaceChildren(h('p', { class: 'mesa-aviso' }, problem || (state === 'error'
                ? `No se encuentra la mesa en ${host}. Comprueba que estás en la wifi de la mesa. Se sigue intentando.`
                : 'Buscando la mesa. Si el navegador pregunta si puede acceder a otros dispositivos de tu red, acepta.')));
        } else if (isChoosing) buildChooser();
        else buildChannels();
    }
    for (const [id, update] of rows) update(mixer.get(id));
}

async function connect() {
    if (mixer) return;
    const permission = await permissionState();
    if (mixer) return;
    problem = {
        denied: 'El navegador tiene bloqueado el acceso a tu red local. Actívalo en los ajustes de esta web: pulsa el icono a la izquierda de la dirección y busca «Red local».',
        unsupported: 'Este navegador no deja que una web se conecte a la mesa. Funciona en Chrome y en Edge actualizados, en Android y en ordenador.',
    }[permission] || '';
    if (!problem) mixer = createMixer(host, () => paint());
    paint();
}

function togglePanel(isOpen = panel.classList.contains('hidden')) {
    panel.classList.toggle('hidden', !isOpen);
    isChoosing = false;
    painted = '';
    if (isOpen) connect();
    paint();
}

// ---------------------------------------------------------------- puesta en marcha

export function addMixerButton(topbar, before) {
    topbar.insertBefore(topButton, before);
    document.body.append(floatButton, panel);
    paintButtons();
    // Al bajar por la canción la barra desaparece: entonces el botón flota abajo
    new IntersectionObserver(([entry]) => floatButton.classList.toggle('hidden', entry.isIntersecting)).observe(topButton);
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') togglePanel(false); });
    // Con la mesa ya conocida se conecta sola, para que el botón diga si se está en silencio; el permiso no se pide aquí
    const start = async () => { if (readSettings().isKnown && await permissionState() === 'granted') connect(); };
    start();
    // Con la pantalla apagada o en otra aplicación no se queda conectado
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            mixer?.close();
            mixer = null;
            paint();
        } else if (panel.classList.contains('hidden')) start();
        else connect();
    });
}
