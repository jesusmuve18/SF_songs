import { transposeText } from './modules/acordes.mjs';
import { confirmDelete, confirmDiscard, createTabs, createToast, listItem, paintPills } from './modules/editor_movil.mjs';
import { deleteFile, getToken, readJson, writeText } from './modules/github.mjs';
import { filterPsalms, hasChords, psalmHtml } from './modules/salmos_comun.mjs';
import { toJson } from './modules/ficha_cancion.mjs';
import { slugify } from './modules/textos.mjs';

const state = {
    salmos: [],
    cicloFilter: '',
    editing: null, // { id, path, sha, legacyId, baseTranspose, audio }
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
    tiempo: document.getElementById('ms-tiempo'),
    ciclo: document.getElementById('ms-ciclo'),
    dia: document.getElementById('ms-dia'),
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

function renderPreview() {
    el.prevTitle.textContent = el.titulo.value.trim() || 'Sin título';
    const num = el.numero.value.trim() || '—';
    el.prevMeta.textContent = `Salmo ${num} · ${el.tiempo.value} · ${el.dia.value.trim() || '—'} · Ciclo ${el.ciclo.value}`;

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
        details: [`${s.tiempo} · ${s.dia} · ${s.ciclo}`, { className: `me-badge-chords${s.hasChords ? ' has' : ''}`, text: s.hasChords ? 'Acordes' : 'Letra' }],
        isActive: state.editing?.id === s.id,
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
    el.tiempo.value = 'Tiempo Ordinario';
    el.ciclo.value = 'A';
    el.dia.value = '';
    el.numero.value = '';
    el.tone.value = '';
    el.capo.value = '0';
    el.salmodia.value = '';
    el.salmo.value = '';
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
            legacyId: json.legacyId || null,
            baseTranspose: Number(json.baseTranspose) || 0,
            audio: String(json.audio || ''),
        };
        el.modePill.textContent = `Salmo ${json.numero || ''}`.trim() || 'Editando';
        el.btnDelete.classList.remove('hidden');
        el.titulo.value = json.titulo || meta.titulo || '';
        el.tiempo.value = json.tiempo || 'Tiempo Ordinario';
        el.ciclo.value = json.ciclo || 'A';
        el.dia.value = json.dia || '';
        el.numero.value = json.numero || '';
        el.tone.value = json.tone || '';
        el.capo.value = String(json.capo || 0);
        el.salmodia.value = String(json.salmodia || '').replace(/\r\n/g, '\n');
        el.salmo.value = String(json.salmo || '').replace(/\r\n/g, '\n');
        state.dirty = false;
        renderList();
        switchTab('lyrics');
        showToast(`Salmo ${json.numero || ''} cargado.`, 'ok');
    } catch (err) {
        showToast(err.message, 'err');
    }
}

function generateNewSalmoId(numero, tiempo, dia, ciclo) {
    const existingIds = new Set(state.salmos.map((s) => s.id));
    const base = slugify(`salmo-${numero || 's'}-${tiempo}-${dia}-${ciclo}`) || `salmo-${Date.now()}`;
    let id = base;
    let n = 2;
    while (existingIds.has(id)) {
        id = `${base}-${n++}`;
    }
    return id;
}

// Eventos
el.btnNew.addEventListener('click', setModeNew);
el.search.addEventListener('input', renderList);
el.filterTiempo.addEventListener('change', renderList);
el.filterChords.addEventListener('change', renderList);

[el.titulo, el.tiempo, el.ciclo, el.dia, el.numero, el.tone, el.capo, el.salmodia, el.salmo].forEach((inp) => {
    inp.addEventListener('input', () => { state.dirty = true; });
});

for (const [button, semitones] of [[el.trDown, -1], [el.trUp, 1]]) {
    button.addEventListener('click', () => {
        for (const field of [el.salmodia, el.salmo]) field.value = transposeText(field.value, semitones).text;
        state.dirty = true;
    });
}

el.btnSave.addEventListener('click', async () => {
    const titulo = el.titulo.value.trim();
    const tiempo = el.tiempo.value.trim();
    const dia = el.dia.value.trim();
    const ciclo = el.ciclo.value.trim().toUpperCase() || 'A';
    const numero = el.numero.value.trim();

    if (!titulo) { showToast('El título / antífona es obligatorio.', 'err'); switchTab('meta'); return; }
    if (!tiempo || !dia) { showToast('El tiempo y el día son obligatorios.', 'err'); switchTab('meta'); return; }

    const id = state.editing ? state.editing.id : generateNewSalmoId(numero, tiempo, dia, ciclo);
    const filePath = `data/salmos/${id}.json`;

    const salmoObj = {
        id,
        legacyId: state.editing ? state.editing.legacyId : null,
        ciclo,
        tiempo,
        dia,
        numero,
        titulo,
        tone: el.tone.value.trim(),
        capo: Number(el.capo.value) || 0,
        baseTranspose: state.editing ? state.editing.baseTranspose : 0,
        audio: state.editing ? state.editing.audio : '',
        salmodia: el.salmodia.value.replace(/\r\n/g, '\n').replace(/\s+$/, ''),
        salmo: el.salmo.value.replace(/\r\n/g, '\n').replace(/\s+$/, ''),
    };

    el.btnSave.disabled = true;
    el.btnSave.textContent = 'Guardando...';
    try {
        const message = `${state.editing ? 'Editar' : 'Añadir'} salmo (móvil): Salmo ${numero || ''} ${titulo}`.trim();
        const sha = await writeText(filePath, toJson(salmoObj), message, state.editing?.sha);
        state.editing = {
            id,
            path: filePath,
            sha,
            legacyId: salmoObj.legacyId,
            baseTranspose: salmoObj.baseTranspose,
            audio: salmoObj.audio,
        };
        state.dirty = false;
        el.modePill.textContent = `Salmo ${numero || ''}`.trim() || 'Editando';
        el.btnDelete.classList.remove('hidden');

        // Actualizar lista local en memoria
        const idx = state.salmos.findIndex((s) => s.id === id);
        const summary = { id, ciclo, tiempo, dia, numero, titulo, hasChords: hasChords(salmoObj.salmodia, salmoObj.salmo) };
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

