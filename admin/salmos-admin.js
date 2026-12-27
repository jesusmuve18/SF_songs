import { transposeText } from '../javascript/modules/acordes.mjs';
import { filterPsalms, psalmHtml } from '../javascript/modules/salmos_comun.mjs';
import { escapeHtml } from '../javascript/modules/textos.mjs';

const state = {
    salmos: [],
    editingId: null,
    savedSnapshot: '',
};

const el = {
    search: document.getElementById('sa-search'),
    filterTiempo: document.getElementById('sa-filter-tiempo'),
    filterCiclo: document.getElementById('sa-filter-ciclo'),
    filterChords: document.getElementById('sa-filter-chords'),
    count: document.getElementById('sa-count'),
    list: document.getElementById('sa-list'),
    btnNew: document.getElementById('sa-btn-new'),
    btnSave: document.getElementById('sa-btn-save'),
    btnDelete: document.getElementById('sa-btn-delete'),
    btnOpenWeb: document.getElementById('sa-open-web'),
    trDown: document.getElementById('sa-tr-down'),
    trUp: document.getElementById('sa-tr-up'),
    modePill: document.getElementById('sa-mode-pill'),
    idLabel: document.getElementById('sa-id-label'),
    titulo: document.getElementById('sa-titulo'),
    tiempo: document.getElementById('sa-tiempo'),
    dia: document.getElementById('sa-dia'),
    ciclo: document.getElementById('sa-ciclo'),
    numero: document.getElementById('sa-numero'),
    tone: document.getElementById('sa-tone'),
    capo: document.getElementById('sa-capo'),
    salmodia: document.getElementById('sa-salmodia'),
    salmo: document.getElementById('sa-salmo'),
    preview: document.getElementById('sa-preview'),
    prevMeta: document.getElementById('sa-prev-meta'),
    toastContainer: document.getElementById('toast-container'),
};

function showToast(msg, type = 'ok') {
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.textContent = msg;
    el.toastContainer.appendChild(t);
    setTimeout(() => t.remove(), 3800);
}

function getSnapshot() {
    return JSON.stringify({
        titulo: el.titulo.value,
        tiempo: el.tiempo.value,
        dia: el.dia.value,
        ciclo: el.ciclo.value,
        numero: el.numero.value,
        tone: el.tone.value,
        capo: el.capo.value,
        salmodia: el.salmodia.value,
        salmo: el.salmo.value,
    });
}

function markClean() {
    state.savedSnapshot = getSnapshot();
}

function confirmDiscard() {
    if (!state.savedSnapshot || getSnapshot() === state.savedSnapshot) return true;
    return confirm('Tienes cambios sin guardar en este salmo. ¿Salir sin guardar?');
}

function renderPreview() {
    const num = el.numero.value.trim();
    const ciclo = el.ciclo.value;
    const tiempo = el.tiempo.value;
    const dia = el.dia.value.trim();
    el.prevMeta.textContent = `Salmo ${num || '—'} · ${ciclo}`;

    const salmodiaHtml = psalmHtml(el.salmodia.value);
    const salmoHtml = psalmHtml(el.salmo.value);

    el.preview.innerHTML =
        `<div style="font-family:system-ui,sans-serif;margin-bottom:10px;">` +
        `<div style="font-size:16px;font-weight:700;">${escapeHtml(el.titulo.value.trim() || 'Sin título')}</div>` +
        `<div style="font-size:12px;color:#98989d;margin-top:2px;">Salmo ${escapeHtml(num || '—')} · ${escapeHtml(tiempo)} · ${escapeHtml(dia)} · Ciclo ${escapeHtml(ciclo)}${Number(el.capo.value) > 0 ? ` · Cejilla t.${el.capo.value}` : ''}</div>` +
        `</div>` +
        (salmodiaHtml.trim() ? `<div class="sa-preview-salmodia">${salmodiaHtml}</div>` : '') +
        `<div>${salmoHtml}</div>`;
}

function renderList() {
    const filtered = filterPsalms(state.salmos, { query: el.search.value, tiempo: el.filterTiempo.value, ciclo: el.filterCiclo.value, chords: el.filterChords.value });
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
                <span class="song-item-tag">${s.ciclo}${s.hasChords ? '' : ' · sin ac.'}</span>
            </div>
        `;
        li.querySelector('.song-item-title').textContent = s.titulo;
        li.querySelector('.song-item-author').textContent = `Salmo ${s.numero || '—'} · ${s.dia}`;
        li.addEventListener('click', () => loadSalmo(s.id));
        frag.appendChild(li);
    }
    el.list.appendChild(frag);
}

function setModeNew() {
    if (!confirmDiscard()) return;
    state.editingId = null;
    el.modePill.textContent = 'Nuevo salmo';
    el.modePill.className = 'pill pill-new';
    el.idLabel.textContent = '';
    el.btnDelete.classList.add('hidden');
    el.btnOpenWeb.classList.add('hidden');

    el.titulo.value = '';
    el.tiempo.value = 'Tiempo Ordinario';
    el.dia.value = '';
    el.ciclo.value = 'A';
    el.numero.value = '';
    el.tone.value = '';
    el.capo.value = '0';
    el.salmodia.value = '';
    el.salmo.value = '';
    renderList();
    renderPreview();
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
        el.tiempo.value = data.tiempo || 'Tiempo Ordinario';
        el.dia.value = data.dia || '';
        el.ciclo.value = data.ciclo || 'A';
        el.numero.value = data.numero || '';
        el.tone.value = data.tone || '';
        el.capo.value = String(data.capo || 0);
        el.salmodia.value = data.salmodia || '';
        el.salmo.value = data.salmo || '';
        renderList();
        renderPreview();
        markClean();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function saveSalmo() {
    const payload = {
        originalId: state.editingId,
        titulo: el.titulo.value.trim(),
        tiempo: el.tiempo.value,
        dia: el.dia.value.trim(),
        ciclo: el.ciclo.value,
        numero: el.numero.value.trim(),
        tone: el.tone.value.trim(),
        capo: Number(el.capo.value) || 0,
        salmodia: el.salmodia.value,
        salmo: el.salmo.value,
    };
    if (!payload.titulo || !payload.dia) {
        showToast('Título y día litúrgico son obligatorios.', 'warn');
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
        showToast(data.message, 'ok');
        await fetchSalmosList();
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        el.btnSave.disabled = false;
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
        showToast(data.message, 'ok');
        state.savedSnapshot = '';
        await fetchSalmosList();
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
[el.titulo, el.tiempo, el.dia, el.ciclo, el.numero, el.tone, el.capo, el.salmodia, el.salmo].forEach((c) => {
    c.addEventListener('input', renderPreview);
    c.addEventListener('change', renderPreview);
});
el.btnNew.addEventListener('click', setModeNew);
el.btnSave.addEventListener('click', saveSalmo);
el.btnDelete.addEventListener('click', deleteSalmo);
for (const [button, semitones] of [[el.trDown, -1], [el.trUp, 1]]) {
    button.addEventListener('click', () => {
        for (const field of [el.salmodia, el.salmo]) field.value = transposeText(field.value, semitones).text;
        renderPreview();
    });
}

document.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') {
        ev.preventDefault();
        saveSalmo();
    }
});

window.addEventListener('beforeunload', (e) => {
    if (state.savedSnapshot && getSnapshot() !== state.savedSnapshot) {
        e.preventDefault();
        e.returnValue = '';
    }
});

(async function init() {
    try {
        await fetchSalmosList();
        if (state.salmos.length > 0) await loadSalmo(state.salmos[0].id);
        else setModeNew();
    } catch (err) {
        showToast(err.message, 'error');
    }
})();

