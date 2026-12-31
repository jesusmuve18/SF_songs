/**
 * La barra «Ajustes» de las canciones y los salmos (#contenedor-tools): una fila con cómo está puesta la canción y, al
 * pulsar algo, su ajuste encima. En el móvil va abajo, para ver la letra; en pantallas grandes, bajo su botón.
 * Los botones − y + los atiende tools.mjs; Versión, pintar_cancion.mjs.
 */
import { showPrompt } from '../modal.js';
import { openAddToSession } from './anadir_a_sesion.mjs';
import { NAV_ICONS } from './cabecera.mjs';
import { cancion } from './cancion.mjs';
import { createNeck } from './mastil.mjs';
import { updateScroll } from './scroll.mjs';
import { currentAdjustments } from './sesion_en_curso.mjs';

const stroke = (body, width = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const MINUS = stroke('<path d="M5 12h14"/>');
const PLUS = stroke('<path d="M5 12h14M12 5v14"/>');
const SHARE = stroke('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/>');
const RESET = stroke('<path d="M4 5v5h5"/><path d="M4.6 10a8 8 0 1 1-.6 4"/>', 2.2);

const step = (id, label, icon) => `<button type="button" id="${id}" class="ajuste-paso" title="${label}" aria-label="${label}">${icon}</button>`;
const tab = (name, label) => `<button type="button" class="ajuste" data-ajuste="${name}" aria-expanded="false" aria-controls="ajuste-${name}"><small>${label}</small><b></b></button>`;

const box = document.getElementById('contenedor-tools');
box.setAttribute('role', 'region');
box.setAttribute('aria-label', 'Ajustes');
box.innerHTML = `
    <div id="ajuste-tono" class="ajuste-panel" hidden>
        <div class="ajuste-cabeza">${step('dim-tone', 'Bajar un semitono', MINUS)}<div aria-live="polite"><b></b><small></small></div>${step('inc-tone', 'Subir un semitono', PLUS)}</div>
        <div class="ajuste-tonos">${'<button type="button"></button>'.repeat(12)}</div>
    </div>
    <div id="ajuste-cejilla" class="ajuste-panel" hidden>
        <div class="ajuste-cabeza">${step('dim-capo', 'Bajar la cejilla un traste', MINUS)}<div aria-live="polite"><b></b><small></small></div>${step('inc-capo', 'Subir la cejilla un traste', PLUS)}</div>
        <div class="ajuste-mastil"></div>
    </div>
    <div id="ajuste-velocidad" class="ajuste-panel" hidden>
        <div class="ajuste-cabeza">${step('dim-velocidad', 'Más despacio', MINUS)}<input type="range" min="1" max="100" aria-label="Velocidad">${step('inc-velocidad', 'Más deprisa', PLUS)}</div>
    </div>
    <div id="ajuste-mas" class="ajuste-panel" hidden>
        <button type="button" data-action="add-session">${NAV_ICONS.addToSession}<span>Añadir a sesión</span></button>
        <button type="button" data-action="share">${SHARE}<span>Compartir</span></button>
        <button type="button" id="reestablecer">${RESET}<span>Restablecer</span></button>
    </div>
    <div class="ajuste-fila">
        ${tab('tono', 'Tono')}
        ${tab('cejilla', 'Cejilla')}
        ${tab('velocidad', 'Velocidad')}
        <button type="button" id="version-toggle" class="ajuste hidden" title="Cambiar de versión"><small>Versión</small><b></b></button>
        <button type="button" class="ajuste ajuste-puntos" data-ajuste="mas" aria-expanded="false" aria-controls="ajuste-mas" title="Más opciones" aria-label="Más opciones">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>
        </button>
    </div>`;

const find = (selector) => box.querySelector(selector);
const tabs = [...box.querySelectorAll('[data-ajuste]')];
const tones = [...box.querySelectorAll('.ajuste-tonos button')];
const speed = find('#ajuste-velocidad input');
const placeCapo = createNeck(find('.ajuste-mastil'));
let open = null; // el ajuste desplegado

const signed = (n) => `${n > 0 ? '+' : '−'}${Math.abs(n)}`;
const isShown = () => !box.classList.contains('hidden');

function paintTone(key) {
    const shift = cancion.getTone();
    const value = find('[data-ajuste="tono"] b');
    value.textContent = key.sounding;
    if (shift) value.append(Object.assign(document.createElement('i'), { textContent: `${signed(shift)} st` }));

    const [title, note] = find('#ajuste-tono .ajuste-cabeza div').children;
    title.textContent = key.sounding || (shift ? signed(shift) : 'Original');
    const change = `${Math.abs(shift)} ${Math.abs(shift) === 1 ? 'semitono' : 'semitonos'} ${shift > 0 ? 'más' : 'menos'}`;
    note.textContent = shift ? [change, key.original && `Original: ${key.original}`].filter(Boolean).join(' · ') : 'Tono original';
    find('.ajuste-tonos').hidden = key.options.length === 0;
    key.options.forEach(({ label, isCurrent, isOriginal }, i) => {
        tones[i].textContent = label;
        tones[i].classList.toggle('is-current', isCurrent);
        tones[i].classList.toggle('is-original', isOriginal);
        tones[i].setAttribute('aria-pressed', String(isCurrent));
    });
}

function paintCapo(key) {
    const capo = cancion.getCapo();
    find('[data-ajuste="cejilla"] b').textContent = capo || 'No';
    const [title, note] = find('#ajuste-cejilla .ajuste-cabeza div').children;
    title.textContent = capo ? `Traste ${capo}` : 'Sin cejilla';
    note.textContent = capo && key.sounding ? `Suena en ${key.sounding}, se toca en ${key.played}` : 'Toca el traste donde la pones';
    placeCapo(capo);
}

function paint() {
    const key = cancion.getKey();
    const hasChords = !document.getElementById('info').classList.contains('hidden'); // hay salmos que solo tienen letra
    for (const name of ['tono', 'cejilla']) find(`[data-ajuste="${name}"]`).classList.toggle('hidden', !hasChords);
    if (!hasChords && ['tono', 'cejilla'].includes(open)) toggle(null);
    paintTone(key);
    paintCapo(key);
    find('[data-ajuste="velocidad"] b').textContent = cancion.getSpeed();
    speed.value = cancion.getSpeed();
    speed.style.setProperty('--valor', `${(speed.value - 1) / 0.99}%`);
    find('#reestablecer').disabled = !cancion.isChanged();
}

// Una vez por fotograma: cambiar algo avisa varias veces, y quien escucha el clic después necesita el botón en su sitio
let pending = 0;
const paintSoon = () => { pending ||= requestAnimationFrame(() => { pending = 0; paint(); }); };
for (const type of ['sf-ajuste', 'sf-velocidad', 'sf-cancion']) document.addEventListener(type, paintSoon);

/** Despliega un ajuste, o ninguno. */
function toggle(name) {
    open = name;
    for (const button of tabs) button.setAttribute('aria-expanded', String(button.dataset.ajuste === name));
    for (const panel of box.querySelectorAll('.ajuste-panel')) panel.hidden = panel.id !== `ajuste-${name}`;
    if (name === 'cejilla') placeCapo(cancion.getCapo(), true);
}

/** Abre o cierra la barra; `name`, el ajuste que sale desplegado. */
export function toggleSettings(isOpen = !isShown(), name = null) {
    box.classList.toggle('hidden', !isOpen);
    document.getElementById('song-tools-btn')?.setAttribute('aria-expanded', String(isOpen));
    if (!isOpen) return;
    toggle(name);
    paint();
}

// El botón de play sube con ella (cancion.css)
new ResizeObserver(() => document.documentElement.style.setProperty('--ajustes-alto', `${box.offsetHeight}px`)).observe(box);

box.addEventListener('click', (ev) => {
    const button = ev.target.closest('button');
    const fret = ev.target.closest('[data-fret]');
    if (fret) cancion.setCapo(Number(fret.dataset.fret));
    else if (button?.dataset.ajuste) toggle(button.dataset.ajuste === open ? null : button.dataset.ajuste);
    else if (tones.includes(button)) cancion.setTone(cancion.getKey().options[tones.indexOf(button)].shift);
    else if (button?.dataset.action === 'share') share();
    else if (button?.dataset.action === 'add-session') {
        toggleSettings(false);
        openAddToSession(currentItem, (name) => showToast(`Añadido a «${name}»`));
    }
});

speed.addEventListener('input', () => {
    cancion.setSpeed(speed.value);
    updateScroll();
});

document.addEventListener('click', (ev) => {
    if (ev.target.closest('#song-tools-btn')) toggleSettings();
    // Ni el play ni los acordes la cierran: se mira cómo queda mientras se cambia
    else if (isShown() && !ev.target.closest('#contenedor-tools, #controls, #original-tone, #song-body b, #chord-popover')) toggleSettings(false);
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && isShown()) toggleSettings(false); });
document.addEventListener('sf-elegir-tono', (ev) => { // al tocar el tono de la canción
    ev.preventDefault();
    toggleSettings(true, 'tono');
});

// ---------------------------------------------------------------- compartir y añadir a una sesión

function showToast(text) {
    let toast = document.getElementById('sf-song-toast');
    if (!toast) {
        toast = Object.assign(document.createElement('div'), { id: 'sf-song-toast', className: 'sf-song-toast' });
        toast.setAttribute('role', 'status');
        document.body.append(toast);
    }
    toast.textContent = text;
    toast.classList.remove('hidden');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.add('hidden'), 3200);
}

/** Lo que está abierto, como se guarda en una sesión: tal como está puesto ahora. */
function currentItem() {
    const text = (id) => (document.getElementById(id)?.textContent || '').trim();
    const page = /salmo\.html$/i.test(location.pathname) ? 'salmo.html' : 'cancion.html';
    const id = new URLSearchParams(location.search).get('id') || '';
    const ajustes = currentAdjustments();
    return { titulo: text('title') || document.title, autor: text('artist'), href: `./${page}?id=${encodeURIComponent(id)}`, ...(ajustes ? { ajustes } : {}) };
}

async function share() {
    const { titulo, href } = currentItem();
    const url = new URL(href, location.href).href; // sin la sesión, que es de este dispositivo
    toggleSettings(false);
    if (navigator.share) {
        try {
            await navigator.share({ title: titulo, url });
            return;
        } catch (err) {
            if (err?.name === 'AbortError') return;
        }
    }
    try {
        await navigator.clipboard.writeText(url);
        showToast('Enlace copiado al portapapeles');
    } catch {
        await showPrompt({ title: 'Compartir', message: 'Copia este enlace:', defaultValue: url, confirmText: 'Cerrar', readOnly: true });
    }
}
