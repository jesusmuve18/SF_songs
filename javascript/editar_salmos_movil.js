import { transposeText } from './modules/acordes.mjs';
import { confirmDelete, confirmDiscard, createTabs, createToast, listItem, paintPills } from './modules/editor_movil.mjs';
import { celebrationLabel, psalmSubtitle, readCelebrations } from './modules/celebraciones.mjs';
import { createCelebrationsEditor } from './modules/editor_celebraciones.mjs';
import { createPsalmMarks, createVerseSplitter } from './modules/editor_letra.mjs';
import { deleteFile, getToken, readJson, writeText } from './modules/github.mjs';
import { buildPsalmFile, filterPsalms, hasChords, newPsalmId, psalmError, psalmHtml, usesId } from './modules/salmos_comun.mjs';
import { toJson } from './modules/ficha_cancion.mjs';

const state = {
    salmos: [],
    cicloFilter: '',
    editing: null, // { id, path, sha, data }: data, como está guardado
    dirty: false,
};

const el = {
    noToken: document.getElementById('ms-no-token'),
    app: document.getElementById('ms-app'),
    btnNew: document.getElementById('ms-btn-new'),
    search: document.getElementById('ms-search'),
    cicloPills: document.getElementById('ms-ciclo-pills'),
    filterTiempo: document.getElementById('ms-filter-tiempo'),
    filterChords: document.getElementById('ms-filter-chords'),
    listCount: document.getElementById('ms-list-count'),
    list: document.getElementById('ms-list'),
    modePill: document.getElementById('ms-mode-pill'),
    btnDelete: document.getElementById('ms-btn-delete'),
    titulo: document.getElementById('ms-titulo'),
    numero: document.getElementById('ms-numero'),
    tone: document.getElementById('ms-tone'),
    capo: document.getElementById('ms-capo'),
    salmodia: document.getElementById('ms-salmodia'),
    salmo: document.getElementById('ms-salmo'),
    trDown: document.getElementById('ms-tr-down'),
    trUp: document.getElementById('ms-tr-up'),
    prevTitle: document.getElementById('ms-prev-title'),
    prevMeta: document.getElementById('ms-prev-meta'),
    prevBody: document.getElementById('ms-prev-body'),
    btnSave: document.getElementById('ms-btn-save'),
    toast: document.getElementById('ms-toast'),
};

const showToast = createToast(el.toast);
const switchTab = createTabs(renderPreview);

const celebrations = createCelebrationsEditor(document.getElementById('ms-celebraciones'), {
    inputClass: 'me-input',
    selectClass: 'me-select',
    onChange: () => { state.dirty = true; },
});

const paintLyrics = createPsalmMarks({
    fields: [el.salmodia, el.salmo].map((textarea) => ({ textarea, warning: document.getElementById(`${textarea.id}-aviso`) })),
    buttons: document.querySelectorAll('[data-notation]'),
    onNotation: changeLyrics,
});

function changeLyrics() {
    state.dirty = true;
    paintLyrics();
}

function renderPreview() {
    el.prevTitle.textContent = el.titulo.value.trim() || 'Sin título';
    el.prevMeta.textContent = psalmSubtitle({ numero: el.numero.value.trim(), celebraciones: readCelebrations({ celebraciones: celebrations.get() }) });

    const salmodiaHtml = psalmHtml(el.salmodia.value.trim());
    const salmoHtml = psalmHtml(el.salmo.value);

    el.prevBody.innerHTML =
        (salmodiaHtml ? `<div class="me-prev-salmodia">${salmodiaHtml}</div>` : '') +
        `<div>${salmoHtml || ''}</div>`;
}

function renderCicloPills() {
    paintPills(el.cicloPills, [{ id: '', name: 'Todos' }, ...['A', 'B', 'C'].map((id) => ({ id, name: `Ciclo ${id}` }))], state.cicloFilter, (id) => {
        state.cicloFilter = id;
        renderCicloPills();
        renderList();
    });
}

function renderList() {
    const list = filterPsalms(state.salmos, { query: el.search.value, tiempo: el.filterTiempo.value, ciclo: state.cicloFilter, chords: el.filterChords.value });
    el.listCount.textContent = `${list.length} de ${state.salmos.length} salmos`;
    el.list.replaceChildren(...list.map((s) => listItem({
        number: s.numero || '—',
        title: s.titulo,
        details: [s.celebraciones.map(celebrationLabel).join(' / '), { className: `me-badge-chords${s.hasChords ? ' has' : ''}`, text: s.hasChords ? 'Acordes' : 'Letra' }],
        isActive: state.editing?.id === s.id,
        hasErrors: s.hasErrors,
        onOpen: () => loadSalmoFromGithub(s),
    })));
}

async function setModeNew() {
    if (state.dirty && !await confirmDiscard('¿Crear un salmo nuevo')) return;
    state.editing = null;
    state.dirty = false;
    el.modePill.textContent = 'Nuevo salmo';
    el.btnDelete.classList.add('hidden');
    el.titulo.value = '';
    celebrations.set([]);
    el.numero.value = '';
    el.tone.value = '';
    el.capo.value = '0';
    el.salmodia.value = '';
    el.salmo.value = '';
    paintLyrics();
    renderList();
    switchTab('meta');
}

async function loadSalmoFromGithub(meta) {
    if (state.dirty && !await confirmDiscard('¿Abrir otro salmo')) return;
    const filePath = `data/salmos/${meta.id}.json`;
    showToast('Cargando...');
    try {
        const { data: json, sha } = await readJson(filePath);
        state.editing = {
            id: meta.id,
            path: filePath,
            sha,
            data: json,
        };
        el.modePill.textContent = `Salmo ${json.numero || ''}`.trim() || 'Editando';
        el.btnDelete.classList.remove('hidden');
        el.titulo.value = json.titulo || meta.titulo || '';
        celebrations.set(readCelebrations(json));
        el.numero.value = json.numero || '';
        el.tone.value = json.tone || '';
        el.capo.value = String(json.capo || 0);
        el.salmodia.value = String(json.salmodia || '').replace(/\r\n/g, '\n');
        el.salmo.value = String(json.salmo || '').replace(/\r\n/g, '\n');
        paintLyrics();
        state.dirty = false;
        renderList();
        switchTab('lyrics');
        showToast(`Salmo ${json.numero || ''} cargado.`, 'ok');
    } catch (err) {
        showToast(err.message, 'err');
    }
}

// Eventos
el.btnNew.addEventListener('click', setModeNew);
el.search.addEventListener('input', renderList);
el.filterTiempo.addEventListener('change', renderList);
el.filterChords.addEventListener('change', renderList);

[el.titulo, el.numero, el.tone, el.capo].forEach((inp) => {
    inp.addEventListener('input', () => { state.dirty = true; });
});
[el.salmodia, el.salmo].forEach((inp) => inp.addEventListener('input', changeLyrics));
createVerseSplitter(document.getElementById('ms-split'), [el.salmodia, el.salmo]);

for (const [button, semitones] of [[el.trDown, -1], [el.trUp, 1]]) {
    button.addEventListener('click', () => {
        for (const field of [el.salmodia, el.salmo]) field.value = transposeText(field.value, semitones).text;
        changeLyrics();
    });
}

el.btnSave.addEventListener('click', async () => {
    const fields = {
        celebraciones: celebrations.get(),
        numero: el.numero.value,
        titulo: el.titulo.value,
        tone: el.tone.value,
        capo: el.capo.value,
        salmodia: el.salmodia.value,
        salmo: el.salmo.value,
    };
    const problem = psalmError(fields);
    if (problem) {
        showToast(problem, 'err');
        switchTab(psalmError({ ...fields, salmodia: '', salmo: '' }) ? 'meta' : 'lyrics');
        return;
    }

    const id = state.editing ? state.editing.id : newPsalmId(fields, (name) => state.salmos.some(usesId(name)));
    const filePath = `data/salmos/${id}.json`;
    const salmoObj = buildPsalmFile(id, fields, state.editing?.data);
    const { numero, titulo, celebraciones } = salmoObj;

    el.btnSave.disabled = true;
    el.btnSave.textContent = 'Guardando...';
    try {
        const message = `${state.editing ? 'Editar' : 'Añadir'} salmo (móvil): Salmo ${numero || ''} ${titulo}`.trim();
        const sha = await writeText(filePath, toJson(salmoObj), message, state.editing?.sha);
        state.editing = {
            id,
            path: filePath,
            sha,
            data: salmoObj,
        };
        state.dirty = false;
        el.modePill.textContent = `Salmo ${numero || ''}`.trim() || 'Editando';
        el.btnDelete.classList.remove('hidden');

        // Actualizar lista local en memoria
        const idx = state.salmos.findIndex((s) => s.id === id);
        const summary = { id, celebraciones, numero, titulo, hasChords: hasChords(salmoObj.salmodia, salmoObj.salmo), hasErrors: false };
        if (idx >= 0) state.salmos[idx] = { ...state.salmos[idx], ...summary };
        else state.salmos.unshift(summary);
        renderList();

        showToast('Guardado. En ~1 min se actualizará la web.', 'ok');
    } catch (err) {
        showToast(err.message, 'err');
    } finally {
        el.btnSave.disabled = false;
        el.btnSave.textContent = 'Guardar';
    }
});

el.btnDelete.addEventListener('click', async () => {
    if (!state.editing || !state.editing.sha) return;
    const name = el.titulo.value || state.editing.id;
    if (!await confirmDelete('salmo', name)) return;

    try {
        await deleteFile(state.editing.path, `Eliminar salmo (móvil): ${name}`, state.editing.sha);
        state.salmos = state.salmos.filter((s) => s.id !== state.editing.id);
        state.dirty = false;
        showToast('Salmo eliminado.', 'ok');
        await setModeNew();
    } catch (err) {
        showToast(err.message, 'err');
    }
});

async function init() {
    if (!getToken()) {
        el.noToken.classList.remove('hidden');
        el.btnNew.classList.add('hidden');
        return;
    }
    el.app.classList.remove('hidden');
    renderCicloPills();

    try {
        const res = await fetch(`./data/salmos-db.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error('No se pudo cargar la base de datos de salmos');
        const db = await res.json();
        state.salmos = db.salmos || [];
        renderList();
    } catch (err) {
        showToast(err.message, 'err');
    }
}

init();

