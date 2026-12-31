import { transposeText } from '../javascript/modules/acordes.mjs';
import { celebrationLabel, CICLOS, readCelebrations } from '../javascript/modules/celebraciones.mjs';
import { createCelebrationsEditor } from '../javascript/modules/editor_celebraciones.mjs';
import { createPsalmMarks, createVerseSplitter, insertLineAbove, paintLineCounter } from '../javascript/modules/editor_letra.mjs';
import { filterPsalms, psalmError } from '../javascript/modules/salmos_comun.mjs';
import { initColumns } from './columnas.js';
import { createSourceUpdater } from './salmos-origen.mjs';
import { createPublisher } from './subir-github.mjs';

const state = {
    salmos: [],
    editingId: null,
    savedSnapshot: '',
    previewTimer: null,
    onlyErrors: false,
};

const el = {
    search: document.getElementById('sa-search'),
    filterTiempo: document.getElementById('sa-filter-tiempo'),
    filterCiclo: document.getElementById('sa-filter-ciclo'),
    filterChords: document.getElementById('sa-filter-chords'),
    count: document.getElementById('sa-count'),
    errors: document.getElementById('sa-errors'),
    list: document.getElementById('sa-list'),
    btnNew: document.getElementById('sa-btn-new'),
    btnSave: document.getElementById('sa-btn-save'),
    btnDelete: document.getElementById('sa-btn-delete'),
    btnOpenWeb: document.getElementById('btn-open-song'),
    trDown: document.getElementById('sa-tr-down'),
    trUp: document.getElementById('sa-tr-up'),
    modePill: document.getElementById('sa-mode-pill'),
    idLabel: document.getElementById('sa-id-label'),
    titulo: document.getElementById('sa-titulo'),
    numero: document.getElementById('sa-numero'),
    tone: document.getElementById('sa-tone'),
    capo: document.getElementById('sa-capo'),
    salmodia: document.getElementById('sa-salmodia'),
    salmo: document.getElementById('sa-salmo'),
    cambioTono: document.getElementById('sa-cambio-tono'),
    lineCounter: document.getElementById('sa-line-counter'),
    previewFrame: document.getElementById('preview-frame'),
    btnRefreshPreview: document.getElementById('btn-refresh-preview'),
    toastContainer: document.getElementById('toast-container'),
};

const celebrations = createCelebrationsEditor(document.getElementById('sa-celebraciones'), { onChange: () => refresh() });
const boxes = [el.salmodia, el.salmo];
let activeBox = el.salmodia; // el último en el que se ha escrito

const paintLyrics = createPsalmMarks({
    fields: boxes.map((textarea) => ({
        textarea,
        warning: document.getElementById(`${textarea.id}-aviso`),
        numbers: document.getElementById(`${textarea.id}-lineas`),
    })),
    buttons: document.querySelectorAll('[data-notation]'),
    onNotation: () => refresh(),
});

function showToast(msg, type = 'success', duration = 3800) {
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.textContent = msg;
    el.toastContainer.appendChild(t);
    setTimeout(() => t.remove(), duration);
}

const publisher = createPublisher({
    showToast,
    defaultMessage: 'Actualizar salmos',
    placeholder: 'Ej. Añadir salmo: Qué alegría cuando me dijeron',
});

createSourceUpdater({
    showToast,
    canApply: confirmDiscard,
    async onApplied({ count, renamed }) {
        if (count > 0) {
            publisher.setSummary('Traer los salmos de maclecay');
            showToast(count === 1 ? 'Se ha traído 1 salmo.' : `Se han traído ${count} salmos.`);
        }
        const current = renamed[state.editingId] || state.editingId;
        state.savedSnapshot = '';
        state.editingId = null;
        await Promise.all([fetchSalmosList(), publisher.refresh()]);
        if (current) await loadSalmo(current);
        else setModeNew();
    },
});

const getSnapshot = () => JSON.stringify(getFields());

function markClean() {
    state.savedSnapshot = getSnapshot();
}

function confirmDiscard() {
    if (!state.savedSnapshot || getSnapshot() === state.savedSnapshot) return true;
    return confirm('Tienes cambios sin guardar en este salmo. ¿Salir sin guardar?');
}

function getFields() {
    return {
        titulo: el.titulo.value.trim(),
        celebraciones: celebrations.get(),
        numero: el.numero.value.trim(),
        tone: el.tone.value.trim(),
        capo: Number(el.capo.value) || 0,
        salmodia: el.salmodia.value,
        salmo: el.salmo.value,
    };
}

/** Marcas y contador al momento; la vista previa, un poco después. */
function refresh() {
    el.btnSave.disabled = !paintLyrics();
    paintLineCounter(el.lineCounter, activeBox);
    clearTimeout(state.previewTimer);
    state.previewTimer = setTimeout(updatePreview, 300);
}

async function updatePreview() {
    try {
        const res = await fetch('/api/salmo/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(getFields()) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        el.previewFrame.src = data.previewUrl;
    } catch (err) {
        console.error('Error en vista previa:', err);
    }
}

function renderList() {
    const errors = state.salmos.filter((s) => s.hasErrors).length;
    state.onlyErrors &&= errors > 0;
    el.errors.classList.toggle('hidden', errors === 0);
    el.errors.textContent = `${errors} por arreglar`;
    el.errors.setAttribute('aria-pressed', String(state.onlyErrors));
    const filtered = filterPsalms(state.salmos, { query: el.search.value, tiempo: el.filterTiempo.value, ciclo: el.filterCiclo.value, chords: el.filterChords.value })
        .filter((s) => !state.onlyErrors || s.hasErrors);
    el.count.textContent = `${filtered.length} de ${state.salmos.length} salmos`;
    el.list.innerHTML = '';

    const frag = document.createDocumentFragment();
    for (const s of filtered) {
        const li = document.createElement('li');
        li.className = `song-item ${state.editingId === s.id ? 'active' : ''}`;
        li.innerHTML = `
            <div class="song-item-title"></div>
            <div class="song-item-meta">
                <span class="song-item-author"></span>
                <span class="song-item-tag">${CICLOS.filter((c) => s.celebraciones.some(({ ciclos }) => ciclos.includes(c))).join(' ')}${s.hasChords ? '' : ' · sin ac.'}</span>
            </div>
        `;
        li.querySelector('.song-item-title').textContent = s.titulo;
        li.querySelector('.song-item-author').textContent = `Salmo ${s.numero || '—'} · ${s.celebraciones.map(({ dia }) => dia).join(', ')}`;
        li.classList.toggle('has-errors', s.hasErrors);
        li.title = [...s.celebraciones.map(celebrationLabel), ...(s.hasErrors ? ['Tiene líneas por arreglar'] : [])].join('\n');
        li.addEventListener('click', () => loadSalmo(s.id));
        frag.appendChild(li);
    }
    el.list.appendChild(frag);
}

function setModeNew() {
    if (!confirmDiscard()) return;
    state.editingId = null;
    el.modePill.textContent = 'Nuevo';
    el.modePill.className = 'pill pill-new';
    el.idLabel.textContent = '';
    el.btnDelete.classList.add('hidden');
    el.btnOpenWeb.classList.add('hidden');

    el.titulo.value = '';
    celebrations.set([]);
    el.numero.value = '';
    el.tone.value = '';
    el.capo.value = '0';
    el.salmodia.value = '';
    el.salmo.value = '';
    renderList();
    refresh();
    markClean();
}

async function loadSalmo(id) {
    if (state.editingId === id) return;
    if (!confirmDiscard()) return;
    try {
        const res = await fetch(`/api/salmo?id=${encodeURIComponent(id)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error cargando salmo');
        state.editingId = data.id;
        el.modePill.textContent = 'Editando';
        el.modePill.className = 'pill pill-edit';
        el.idLabel.textContent = data.id;
        el.btnDelete.classList.remove('hidden');
        el.btnOpenWeb.href = `/salmo.html?id=${encodeURIComponent(data.id)}`;
        el.btnOpenWeb.classList.remove('hidden');

        el.titulo.value = data.titulo || '';
        celebrations.set(readCelebrations(data));
        el.numero.value = data.numero || '';
        el.tone.value = data.tone || '';
        el.capo.value = String(data.capo || 0);
        el.salmodia.value = data.salmodia || '';
        el.salmo.value = data.salmo || '';
        renderList();
        refresh();
        markClean();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function saveSalmo() {
    const payload = { originalId: state.editingId, ...getFields() };
    const wasEditing = Boolean(state.editingId);
    const problem = psalmError(payload);
    if (problem) {
        showToast(problem, 'warn');
        return;
    }
    el.btnSave.disabled = true;
    try {
        const res = await fetch('/api/salmo/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error guardando salmo');
        state.editingId = data.id;
        el.modePill.textContent = 'Editando';
        el.modePill.className = 'pill pill-edit';
        el.idLabel.textContent = data.id;
        el.btnDelete.classList.remove('hidden');
        el.btnOpenWeb.href = data.url;
        el.btnOpenWeb.classList.remove('hidden');
        markClean();
        publisher.setSummary(`${wasEditing ? 'Editar' : 'Añadir'} salmo: ${payload.titulo}`);
        showToast(data.message);
        await Promise.all([fetchSalmosList(), publisher.refresh()]);
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        el.btnSave.disabled = !paintLyrics(); // se ha podido seguir escribiendo
    }
}

async function deleteSalmo() {
    if (!state.editingId) return;
    if (!confirm(`¿Seguro que quieres eliminar el salmo "${el.titulo.value || state.editingId}"?`)) return;
    try {
        const res = await fetch('/api/salmo', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: state.editingId }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error eliminando salmo');
        publisher.setSummary(`Eliminar salmo: ${el.titulo.value || state.editingId}`);
        showToast(data.message);
        state.savedSnapshot = '';
        await Promise.all([fetchSalmosList(), publisher.refresh()]);
        setModeNew();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function fetchSalmosList() {
    const res = await fetch('/api/salmos');
    const data = await res.json();
    state.salmos = data.salmos || [];
    renderList();
}

// Eventos
[el.search, el.filterTiempo, el.filterCiclo, el.filterChords].forEach((c) => {
    c.addEventListener('input', renderList);
    c.addEventListener('change', renderList);
});
[el.titulo, el.numero, el.tone, el.capo, el.salmodia, el.salmo].forEach((c) => {
    c.addEventListener('input', refresh);
    c.addEventListener('change', refresh);
});
for (const box of boxes) {
    for (const type of ['focus', 'keyup', 'click']) {
        box.addEventListener(type, () => {
            activeBox = box;
            paintLineCounter(el.lineCounter, box);
        });
    }
}
createVerseSplitter(document.getElementById('sa-split'), boxes);
el.errors.addEventListener('click', () => {
    state.onlyErrors = !state.onlyErrors;
    renderList();
});
el.btnRefreshPreview.addEventListener('click', updatePreview);
el.cambioTono.addEventListener('click', () => {
    const steps = prompt('¿Cuántos semitonos cambia el tono a partir de esta línea? (ej. +2, +1, -2):', '+2')?.trim();
    if (steps === undefined) return;
    if (!/^[+-]?\d+$/.test(steps)) {
        showToast('Introduce un número entero de semitonos (ej. +2 o -1).', 'warn');
        return;
    }
    insertLineAbove(activeBox, `CambioTono{${steps}}`);
    refresh();
});
el.btnNew.addEventListener('click', setModeNew);
el.btnSave.addEventListener('click', saveSalmo);
el.btnDelete.addEventListener('click', deleteSalmo);
for (const [button, semitones] of [[el.trDown, -1], [el.trUp, 1]]) {
    button.addEventListener('click', () => {
        for (const field of [el.salmodia, el.salmo]) field.value = transposeText(field.value, semitones).text;
        refresh();
    });
}

document.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') {
        ev.preventDefault();
        if (!el.btnSave.disabled) saveSalmo();
    }
});

window.addEventListener('beforeunload', (e) => {
    if (state.savedSnapshot && getSnapshot() !== state.savedSnapshot) {
        e.preventDefault();
        e.returnValue = '';
    }
});

(async function init() {
    initColumns();
    try {
        await Promise.all([fetchSalmosList(), publisher.refresh()]);
        if (state.salmos.length > 0) await loadSalmo(state.salmos[0].id);
        else setModeNew();
    } catch (err) {
        showToast(err.message, 'error');
    }
})();

