/**
 * Botón del micrófono en las canciones y su panel: silenciar y mover el volumen de los canales elegidos en la mesa de
 * sonido (mesa.mjs) sin salir de la canción. Solo aparece si se ha puesto la dirección de la mesa en Configuración.
 */
import { createMixer, isOnMobileData, permissionState, readSettings, saveSettings } from './mesa.mjs';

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

/** Lo que se ve en el panel: lo elegido o, si no se ha elegido nada, los grupos que use la mesa. */
const chosen = () => {
    const { channels } = readSettings();
    return channels.length > 0 ? channels : mixer?.usedGroups() || [];
};
const isSilent = (state) => state.isMuted || state.silencers.length > 0;

// ---------------------------------------------------------------- botón

const HOLD_MS = 450;

/** Un toque silencia o activa todo lo elegido; manteniéndolo pulsado (o con el botón derecho) se abre el panel. */
function makeButton() {
    let timer = null;
    let wasHeld = false;
    const button = h('button', { id: 'mesa-boton', type: 'button', class: 'mesa-boton', onclick: () => {
        if (!wasHeld) toggleAll();
        wasHeld = false;
    } });
    button.addEventListener('pointerdown', (ev) => {
        if (ev.button) return;
        wasHeld = false;
        timer = setTimeout(() => {
            wasHeld = true;
            togglePanel();
            navigator.vibrate?.(40);
        }, HOLD_MS);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(type, () => clearTimeout(timer));
    button.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        if (ev.pointerType !== 'touch' && ev.pointerType !== 'pen') togglePanel(); // con el dedo ya lo abre el temporizador
    });
    // Intro mantenido repite la pulsación: silenciaría y activaría sin parar
    button.addEventListener('keydown', (ev) => { if (ev.repeat) ev.preventDefault(); });
    return button;
}

/** Si hay algo sonando, silencia todo; si no, lo activa. Sin conexión abre el panel, que explica qué pasa. */
function toggleAll() {
    const states = mixer?.getStatus() === 'open' ? chosen().map((id) => mixer.get(id)).filter(Boolean) : [];
    if (states.length === 0) {
        togglePanel(true);
        return;
    }
    setAll(states.some((state) => !isSilent(state)));
    navigator.vibrate?.(40);
}

const micButton = makeButton();

function paintButton() {
    const states = mixer?.getStatus() === 'open' ? chosen().map((id) => mixer.get(id)).filter(Boolean) : [];
    const live = states.filter((s) => !isSilent(s)).length;
    const [kind, label] = states.length === 0 ? ['off', 'Mesa de sonido: sin conexión']
        : live === 0 ? ['muted', 'Mesa de sonido: en silencio'] : ['live', `Mesa de sonido: ${live} de ${states.length} sonando`];
    if (micButton.dataset.state !== kind) micButton.innerHTML = svg(kind === 'muted' ? MIC + SLASH : MIC);
    micButton.dataset.state = kind;
    micButton.title = states.length === 0 ? label : `${label}. Pulsa para ${live ? 'silenciar' : 'activar'}; mantén pulsado para ver el panel`;
    micButton.setAttribute('aria-label', label);
}

// ---------------------------------------------------------------- panel

const status = h('span', { class: 'mesa-estado', role: 'status' });
const body = h('div', { class: 'mesa-cuerpo' });
const chooseButton = h('button', { type: 'button', class: 'mesa-enlace', onclick: () => { isChoosing = !isChoosing; paint(true); } });
const panel = h('section', { id: 'mesa-panel', class: 'hidden', role: 'dialog', 'aria-label': 'Mesa de sonido' },
    h('header', {}, h('strong', {}, 'Mesa de sonido'), status, h('button', { type: 'button', class: 'mesa-cerrar', 'aria-label': 'Cerrar', onclick: () => togglePanel(false) }, '×')),
    body,
    h('footer', {}, chooseButton, h('a', { class: 'mesa-enlace', href: `http://${host}/phone.html`, target: 'mesa', rel: 'noopener' }, 'Abrir la mesa completa')));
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

const isGroup = (id) => /^(?:mg|v|s)\./.test(id);
const names = (ids) => ids.map((id) => mixer.nameOf(id)).join(', ');

/** Un grupo: el botón es toda la fila, para acertar sin mirar. */
function buildGroup(id) {
    const name = h('strong');
    const members = h('small');
    const state = h('span', { class: 'mesa-grupo-estado' });
    const button = h('button', { type: 'button', class: 'mesa-grupo', onclick: () => {
        const now = mixer.get(id);
        if (now) mixer.setMuted(id, !now.isMuted);
    } }, h('span', { class: 'mesa-canal' }, name, members), state);
    const leftNote = h('span');
    const left = h('div', { class: 'mesa-pendientes hidden' }, leftNote, h('button', { type: 'button', class: 'mesa-enlace', onclick: () => {
        for (const one of mixer.mutedMembers(id)) mixer.setMuted(one, false);
    } }, 'Activarlos'));
    rows.set(id, (now) => {
        name.textContent = mixer.nameOf(id);
        members.textContent = names(mixer.members(id));
        button.disabled = !now;
        const isMuted = !now || now.isMuted;
        button.dataset.state = isMuted ? 'muted' : 'live';
        button.setAttribute('aria-pressed', String(isMuted));
        state.textContent = isMuted ? 'En silencio' : 'Sonando';
        const still = isMuted ? [] : mixer.mutedMembers(id);
        left.classList.toggle('hidden', still.length === 0);
        leftNote.textContent = `Siguen en silencio por su cuenta: ${names(still)}.`;
    });
    return h('li', { class: 'mesa-fila-grupo' }, button, left);
}

function buildRow(id) {
    const name = h('span', { class: 'mesa-nombre' });
    const note = h('small');
    const mute = h('button', { type: 'button', class: 'mesa-silencio', onclick: () => {
        const state = mixer.get(id);
        if (state) mixer.setMuted(id, !state.isMuted);
    } });
    const level = h('output', { class: 'mesa-nivel' });
    rows.set(id, (state) => {
        name.textContent = mixer.nameOf(id);
        // Si lo calla un grupo, su propio botón no serviría de nada
        mute.disabled = !state || state.silencers.length > 0;
        if (!state) {
            mute.textContent = '—';
            return;
        }
        mute.dataset.state = isSilent(state) ? 'muted' : 'live';
        mute.setAttribute('aria-pressed', String(isSilent(state)));
        mute.textContent = isSilent(state) ? 'En silencio' : 'Sonando';
        note.textContent = state.silencers.length > 0 ? `Por el grupo «${names(state.silencers)}»` : '';
        level.textContent = state.db === -Infinity ? '−∞ dB' : `${state.db > 0 ? '+' : ''}${state.db.toFixed(1).replace('-', '−').replace('.', ',')} dB`;
    });
    return h('li', {}, h('div', { class: 'mesa-canal' }, name, note), mute,
        h('div', { class: 'mesa-volumen' }, stepButton(id, -1, 'Bajar'), level, stepButton(id, 1, 'Subir')));
}

function buildChannels() {
    const ids = chosen();
    rows.clear();
    if (ids.length === 0) {
        body.replaceChildren(h('p', { class: 'mesa-aviso' }, 'La mesa no tiene grupos con canales. Elige qué quieres tener a mano.'),
            h('button', { type: 'button', class: 'mesa-principal', onclick: () => { isChoosing = true; paint(true); } }, 'Elegir'));
        return;
    }
    body.replaceChildren(...[
        ids.length > 1 && h('div', { class: 'mesa-todos' },
            h('button', { type: 'button', 'data-state': 'live', onclick: () => setAll(false) }, 'Activar todo'),
            h('button', { type: 'button', 'data-state': 'muted', onclick: () => setAll(true) }, 'Silenciar todo')),
        h('ul', {}, ...ids.map((id) => (isGroup(id) ? buildGroup(id) : buildRow(id)))),
        h('p', { class: 'mesa-aviso mesa-truco' }, 'Para activar o silenciar todo esto de una vez, pulsa el micrófono de la canción. Mantenlo pulsado para volver aquí.'),
    ].filter(Boolean));
}

function buildChooser() {
    const ids = new Set(chosen());
    const order = mixer.sections().flatMap((section) => section.ids);
    body.replaceChildren(h('p', { class: 'mesa-aviso' }, 'Marca solo lo vuestro: «Activar todo» y «Silenciar todo» afectan a lo que marques.'),
        ...mixer.sections().flatMap((section) => [h('h4', {}, section.title), h('ul', { class: 'mesa-lista' }, ...section.ids.map((id) => {
            const box = h('input', { type: 'checkbox', checked: ids.has(id) });
            box.addEventListener('change', () => {
                if (box.checked) ids.add(id);
                else ids.delete(id);
                saveSettings({ channels: [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b)) });
                paintButton();
            });
            const members = mixer.members(id);
            return h('li', {}, h('label', {}, box, h('span', {}, mixer.nameOf(id), members.length > 0 && h('small', {}, names(members)))));
        }))]));
}

/** Pinta el panel. Solo se rehace si cambia lo que enseña; con los valores basta con actualizar las filas. */
function paint(isForced = false) {
    paintButton();
    if (panel.classList.contains('hidden')) return;
    const state = problem ? 'problem' : mixer?.getStatus() || 'connecting';
    status.textContent = { open: 'Conectada', connecting: 'Conectando…', error: 'Sin conexión' }[state] || '';
    status.dataset.state = state;
    chooseButton.textContent = isChoosing ? 'Hecho' : 'Elegir qué sale aquí';
    chooseButton.classList.toggle('hidden', state !== 'open');
    const view = state === 'open' ? (isChoosing ? `lista ${mixer.sections().flatMap((s) => s.ids).length}` : `canales ${chosen().join()}`) : `${state} ${problem}`;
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
    const permission = await permissionState(host);
    if (mixer) return;
    problem = {
        denied: 'El navegador tiene bloqueado el acceso a tu red local. Actívalo en los ajustes de esta web: pulsa el icono a la izquierda de la dirección y busca «Red local».',
        unsupported: 'Este navegador no deja que una web se conecte a la mesa. Funciona en Chrome y en Edge actualizados, en Android y en ordenador.',
    }[permission] || (isOnMobileData() ? 'Estás con datos móviles. Conéctate a la wifi de la mesa.' : '');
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
    topbar.insertBefore(micButton, before);
    document.body.append(panel);
    paintButton();
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') togglePanel(false); });
    // Con la mesa ya conocida se conecta sola, para que el botón diga si se está en silencio; el permiso no se pide aquí
    const start = async () => { if (readSettings().isKnown && !isOnMobileData() && await permissionState(host) === 'granted') connect(); };
    start();
    // Al cambiar de red: se conecta al llegar a la wifi de la mesa
    navigator.connection?.addEventListener?.('change', () => {
        if (panel.classList.contains('hidden')) start();
        else connect();
    });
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
