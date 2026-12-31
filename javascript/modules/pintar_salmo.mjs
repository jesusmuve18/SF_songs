/** Pinta un salmo en la página. Lo usa salmo.html al abrirse y sesion_en_curso.mjs al pasar de una canción a otra. */
import { cancion } from './cancion.mjs';
import { psalmSubtitle, psalmsByEvent } from './celebraciones.mjs';
import { clearRecordings, showRecordings } from './grabaciones.mjs';
import { applySession, withoutSaving } from './sesion_en_curso.mjs';
import { psalmBodyHtml } from './salmo_html.mjs';

let currentSalmo = null;
let lastMeasuredCols = 0;

function measureMaxCols(container) {
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;font-family:inherit;font-size:inherit;';
    probe.textContent = '0123456789';
    container.appendChild(probe);
    const charW = probe.getBoundingClientRect().width / 10 || 8.5;
    container.removeChild(probe);
    const availW = container.clientWidth || (window.innerWidth - 40);
    return Math.max(26, Math.floor((availW - 4) / charW));
}

function hideSongLoader() {
    const cuerpo = document.getElementById('cuerpo');
    const loader = document.getElementById('song-loader');
    if (cuerpo) cuerpo.classList.remove('is-loading');
    if (loader) loader.classList.add('hidden');
}

function renderSalmo(salmo, preserveAdjustments = false) {
    hideSongLoader();
    currentSalmo = salmo;
    document.title = `Salmo ${salmo.numero || ''} — ${salmo.titulo} — Grupo San Francisco`;

    const titleEl = document.getElementById('title');
    const artistEl = document.getElementById('artist');
    const toneEl = document.getElementById('original-tone');
    const infoEl = document.getElementById('info');
    const bodyEl = document.getElementById('song-body');

    if (titleEl) titleEl.textContent = salmo.titulo;
    if (artistEl) artistEl.textContent = psalmSubtitle(salmo);

    if (infoEl) {
        infoEl.classList.toggle('hidden', !salmo.hasChords);
        if (!preserveAdjustments) showRecordings(salmo.audio, infoEl); // al girar el móvil sigue sonando
    }
    document.getElementById('version-toggle')?.classList.add('hidden'); // los salmos solo tienen una

    const prevTone = preserveAdjustments ? cancion.getTone() : null;
    const prevCapo = preserveAdjustments ? cancion.getCapo() : null;

    if (toneEl) {
        toneEl.removeAttribute('acorde');
        toneEl.innerHTML = salmo.tone || '';
    }

    if (bodyEl) {
        const maxCols = measureMaxCols(bodyEl);
        lastMeasuredCols = maxCols;
        bodyEl.innerHTML = psalmBodyHtml(salmo, maxCols);
    }

    cancion.setChordVariants({});
    withoutSaving(() => {
        cancion.initialize();
        if (preserveAdjustments && prevTone !== null && prevCapo !== null) {
            cancion.setCapo(prevCapo);
            cancion.setTone(prevTone);
        }
    });
    if (!preserveAdjustments) applySession({ capo: salmo.capo || 0, version: 'full', getVersion: () => 'full', setVersion() {} });
}

function renderMessage(title, text = '') {
    hideSongLoader();
    currentSalmo = null;
    clearRecordings();
    document.title = 'Grupo San Francisco';
    document.getElementById('title').textContent = title;
    document.getElementById('artist').textContent = '';
    document.getElementById('info').classList.add('hidden');
    document.getElementById('song-body').textContent = text;
}

let dbPromise = null;

/** Uno por cada celebración: la dirección dice cuál es. */
function getSalmos() {
    dbPromise ??= fetch(`./data/salmos-db.json?t=${Date.now()}`, { cache: 'no-store' }).then((res) => {
        if (!res.ok) throw new Error('No se pudo cargar la base de datos de salmos');
        return res.json();
    }).then(({ salmos = [] }) => psalmsByEvent(salmos)).catch((err) => {
        dbPromise = null; // para poder intentarlo otra vez
        throw err;
    });
    return dbPromise;
}

/** Deja listo el salmo y devuelve la función que lo pinta, para hacerlo todo de una vez. */
export async function prepare(id) {
    try {
        const salmos = await getSalmos();
        const found = salmos.find((s) => s.id === id) || salmos.find((s) => s.aliases?.includes(id));
        return () => {
            if (found) renderSalmo(found);
            else renderMessage('Salmo no encontrado', `No se ha encontrado ningún salmo con identificador "${id}".`);
        };
    } catch (err) {
        return () => renderMessage('Error al cargar el salmo', err.message);
    }
}

const urlId = () => new URLSearchParams(window.location.search).get('id');

/** El salmo de la dirección, al abrir la página. */
export async function openFromUrl() {
    const id = urlId();
    if (!id) {
        renderMessage('Salmo no especificado');
        return;
    }
    const paint = await prepare(id);
    if (urlId() === id) paint(); // si no, ya se ha pasado a otra de la sesión
}

document.addEventListener('sf-cancion', () => { // se va a pintar otra cosa
    currentSalmo = null;
    clearRecordings();
});

let resizeTimer = null;
window.addEventListener('resize', () => {
    if (!currentSalmo) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
        const bodyEl = document.getElementById('song-body');
        if (!bodyEl) return;
        const nextCols = measureMaxCols(bodyEl);
        if (Math.abs(nextCols - lastMeasuredCols) >= 2) {
            renderSalmo(currentSalmo, true);
        }
    }, 120);
});
