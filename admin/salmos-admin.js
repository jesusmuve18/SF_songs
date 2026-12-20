'use strict';

const NOTES_EU_SHARP = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
const NOTE_TO_PC = {
    do: 0, 'do#': 1, reb: 1, re: 2, 're#': 3, mib: 3, mi: 4, fa: 5, 'fa#': 6,
    solb: 6, sol: 7, 'sol#': 8, lab: 8, la: 9, 'la#': 10, sib: 10, si: 11,
    c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5, 'f#': 6,
    gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11,
};
const SINGLE_CHORD_RE = /^([dD]o|[rR]e|[mM]i|[fF]a|[sS]ol|[lL]a|[sS]i|[A-G])(#|b)?((?:M|m|maj|min|dim|aug|sus|add|[0-9]|[+\-])*)?$/;
const RESERVED_RE = /^(?:Intro:|Final:|Estribillo:|Puente:|\*+|1ª:?|2ª:?|1º:?|2º:?|vez:?|-|\/|\(|\)|\[|\]|x[0-9]+|[0-9]+x)$/i;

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

function norm(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function isChordLine(line) {
    const tr = String(line || '').trim();
    if (!tr) return false;
    let hasChord = false;
    for (const raw of tr.split(/\s+/)) {
        const core = raw.replace(/^[(\[]+|[)\],]+$/g, '');
        if (!core || RESERVED_RE.test(core)) continue;
        if (core.includes('/')) {
            const p = core.split('/');
            if (p.length === 2 && SINGLE_CHORD_RE.test(p[0]) && SINGLE_CHORD_RE.test(p[1])) {
                hasChord = true;
                continue;
            }
            return false;
        }
        if (SINGLE_CHORD_RE.test(core)) { hasChord = true; continue; }
        return false;
    }
    return hasChord;
}

function transposeText(text, delta) {
    return String(text || '').replace(/\r\n/g, '\n').split('\n').map((ln) => {
        if (!isChordLine(ln)) return ln;
        return ln.replace(/\S+/g, (tok) => {
            const lead = (tok.match(/^[(\[]+/) || [''])[0];
            const trail = (tok.match(/[)\],]+$/) || [''])[0];
            const core = tok.slice(lead.length, tok.length - trail.length);
            const shiftPart = (p) => {
                const m = p.match(SINGLE_CHORD_RE);
                if (!m) return p;
                const pc = NOTE_TO_PC[(m[1] + (m[2] || '')).toLowerCase()];
                if (pc === undefined) return p;
                let note = NOTES_EU_SHARP[(pc + delta + 120) % 12];
                const v = m[3] || '';
                if (v.startsWith('m') && !v.startsWith('maj')) note = note.toLowerCase();
                return note + v;
            };
            const out = core.includes('/') ? core.split('/').map(shiftPart).join('/') : shiftPart(core);
            return lead + out + trail;
        });
    }).join('\n');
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

function formatBlockPreview(text) {
    return String(text || '').replace(/\r\n/g, '\n').split('\n').map((ln) => {
        if (isChordLine(ln)) return `<b>${escapeHtml(ln)}</b>`;
        return escapeHtml(ln);
    }).join('\n');
}

function renderPreview() {
    const num = el.numero.value.trim();
    const ciclo = el.ciclo.value;
    const tiempo = el.tiempo.value;
    const dia = el.dia.value.trim();
    el.prevMeta.textContent = `Salmo ${num || '—'} · ${ciclo}`;

    const salmodiaHtml = formatBlockPreview(el.salmodia.value);
    const salmoHtml = formatBlockPreview(el.salmo.value);

    el.preview.innerHTML =
        `<div style="font-family:system-ui,sans-serif;margin-bottom:10px;">` +
        `<div style="font-size:16px;font-weight:700;">${escapeHtml(el.titulo.value.trim() || 'Sin título')}</div>` +
        `<div style="font-size:12px;color:#98989d;margin-top:2px;">Salmo ${escapeHtml(num || '—')} · ${escapeHtml(tiempo)} · ${escapeHtml(dia)} · Ciclo ${escapeHtml(ciclo)}${Number(el.capo.value) > 0 ? ` · Cejilla t.${el.capo.value}` : ''}</div>` +
        `</div>` +
        (salmodiaHtml.trim() ? `<div class="sa-preview-salmodia">${salmodiaHtml}</div>` : '') +
        `<div>${salmoHtml}</div>`;
}

function renderList() {
    const q = norm(el.search.value.trim());
    const ft = el.filterTiempo.value;
    const fc = el.filterCiclo.value;
    const fch = el.filterChords.value;

    const filtered = state.salmos.filter((s) => {
        if (ft && s.tiempo !== ft) return false;
        if (fc && s.ciclo !== fc) return false;
        if (fch === 'yes' && !s.hasChords) return false;
        if (fch === 'no' && s.hasChords) return false;
        if (!q) return true;
        return norm(s.titulo).includes(q)
            || norm(s.dia).includes(q)
            || norm(s.numero).includes(q)
            || norm(s.tiempo).includes(q);
    });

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
el.trDown.addEventListener('click', () => {
    el.salmodia.value = transposeText(el.salmodia.value, -1);
    el.salmo.value = transposeText(el.salmo.value, -1);
    renderPreview();
});
el.trUp.addEventListener('click', () => {
    el.salmodia.value = transposeText(el.salmodia.value, 1);
    el.salmo.value = transposeText(el.salmo.value, 1);
    renderPreview();
});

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

