import { showConfirm } from './modal.js';

const GH_OWNER = 'jesusmuve18';
const GH_REPO = 'SF_songs';
const GH_BRANCH = 'main';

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
    token: (localStorage.getItem('sf_gh_token') || '').trim(),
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

let toastTimer = null;
function showToast(msg, type = 'ok') {
    el.toast.textContent = msg;
    el.toast.className = `me-toast ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 4200);
}

function norm(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function slugify(str) {
    return norm(str).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function toBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
}

function fromBase64Utf8(b64) {
    const bin = atob(String(b64 || '').replace(/\s/g, ''));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
}

async function ghFetch(apiPath, opts = {}) {
    const res = await fetch(`https://api.github.com/repos/${GH_OWNER}/${GH_REPO}${apiPath}`, {
        ...opts,
        headers: {
            Authorization: `Bearer ${state.token}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
            ...(opts.headers || {}),
        },
    });
    const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `Error GitHub (${res.status})`);
    return data;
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

function formatBlockHtml(text) {
    return String(text || '').replace(/\r\n/g, '\n').split('\n').map((ln) => {
        if (isChordLine(ln)) return `<b>${escapeHtml(ln)}</b>`;
        return escapeHtml(ln);
    }).join('\n');
}

function switchTab(tabId) {
    document.querySelectorAll('.me-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
    document.querySelectorAll('.me-pane').forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${tabId}`));
    if (tabId === 'preview') renderPreview();
}

document.querySelectorAll('.me-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

function renderPreview() {
    el.prevTitle.textContent = el.titulo.value.trim() || 'Sin título';
    const num = el.numero.value.trim() || '—';
    el.prevMeta.textContent = `Salmo ${num} · ${el.tiempo.value} · ${el.dia.value.trim() || '—'} · Ciclo ${el.ciclo.value}`;

    const salmodiaHtml = formatBlockHtml(el.salmodia.value.trim());
    const salmoHtml = formatBlockHtml(el.salmo.value);

    el.prevBody.innerHTML =
        (salmodiaHtml ? `<div class="me-prev-salmodia">${salmodiaHtml}</div>` : '') +
        `<div>${salmoHtml || ''}</div>`;
}

function renderCicloPills() {
    el.cicloPills.innerHTML = '';
    const opts = [
        { id: '', label: 'Todos' },
        { id: 'A', label: 'Ciclo A' },
        { id: 'B', label: 'Ciclo B' },
        { id: 'C', label: 'Ciclo C' },
    ];
    for (const c of opts) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `me-filter-pill ${state.cicloFilter === c.id ? 'selected' : ''}`;
        btn.textContent = c.label;
        btn.addEventListener('click', () => {
            state.cicloFilter = c.id;
            renderCicloPills();
            renderList();
        });
        el.cicloPills.appendChild(btn);
    }
}

function renderList() {
    const q = norm(el.search.value.trim());
    const tiempo = el.filterTiempo.value;
    const ciclo = state.cicloFilter;
    const chords = el.filterChords.value;

    const filtered = state.salmos.filter((s) => {
        if (tiempo && s.tiempo !== tiempo) return false;
        if (ciclo && s.ciclo !== ciclo) return false;
        if (chords === 'yes' && !s.hasChords) return false;
        if (chords === 'no' && s.hasChords) return false;
        if (!q) return true;
        return (
            norm(s.titulo).includes(q) ||
            norm(s.dia).includes(q) ||
            norm(s.tiempo).includes(q) ||
            norm(s.numero).includes(q) ||
            norm(s.searchText || '').includes(q)
        );
    });

    el.listCount.textContent = `${filtered.length} de ${state.salmos.length} salmos`;
    el.list.innerHTML = '';

    const frag = document.createDocumentFragment();
    for (const s of filtered) {
        const li = document.createElement('li');
        li.className = `me-song-item ${state.editing && state.editing.id === s.id ? 'active' : ''}`;
        li.innerHTML = `
            <span class="me-item-num"></span>
            <div class="me-item-body">
                <div class="me-song-item-title"></div>
                <div class="me-song-item-meta">
                    <span></span>
                    <span class="me-badge-chords ${s.hasChords ? 'has' : ''}">${s.hasChords ? 'Acordes' : 'Letra'}</span>
                </div>
            </div>
        `;
        li.querySelector('.me-item-num').textContent = s.numero || '—';
        li.querySelector('.me-song-item-title').textContent = s.titulo;
        li.querySelector('.me-song-item-meta span').textContent = `${s.tiempo} · ${s.dia} · ${s.ciclo}`;
        li.addEventListener('click', () => loadSalmoFromGithub(s));
        frag.appendChild(li);
    }
    el.list.appendChild(frag);
}

async function setModeNew() {
    if (state.dirty) {
        const ok = await showConfirm({
            title: 'Cambios sin guardar',
            message: '¿Crear un salmo nuevo y descartar los cambios actuales?',
            confirmText: 'Descartar',
            danger: true,
        });
        if (!ok) return;
    }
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
    if (state.dirty) {
        const ok = await showConfirm({
            title: 'Cambios sin guardar',
            message: '¿Abrir otro salmo y descartar los cambios actuales?',
            confirmText: 'Descartar',
            danger: true,
        });
        if (!ok) return;
    }
    const filePath = `data/salmos/${meta.id}.json`;
    showToast('Cargando...');
    try {
        const res = await ghFetch(`/contents/${encodeURIComponent(filePath).replace(/%2F/g, '/')}?ref=${GH_BRANCH}`);
        const json = JSON.parse(fromBase64Utf8(res.content));
        state.editing = {
            id: meta.id,
            path: filePath,
            sha: res.sha,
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

el.trDown.addEventListener('click', () => {
    el.salmodia.value = transposeText(el.salmodia.value, -1);
    el.salmo.value = transposeText(el.salmo.value, -1);
    state.dirty = true;
});

el.trUp.addEventListener('click', () => {
    el.salmodia.value = transposeText(el.salmodia.value, 1);
    el.salmo.value = transposeText(el.salmo.value, 1);
    state.dirty = true;
});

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
        const putBody = {
            message: `${state.editing ? 'Editar' : 'Añadir'} salmo (móvil): Salmo ${numero || ''} ${titulo}`.trim(),
            content: toBase64Utf8(JSON.stringify(salmoObj, null, 2) + '\n'),
            branch: GH_BRANCH,
        };
        if (state.editing && state.editing.sha) {
            putBody.sha = state.editing.sha;
        }
        const putRes = await ghFetch(`/contents/${encodeURIComponent(filePath).replace(/%2F/g, '/')}`, {
            method: 'PUT',
            body: JSON.stringify(putBody),
        });
        state.editing = {
            id,
            path: filePath,
            sha: putRes.content.sha,
            legacyId: salmoObj.legacyId,
            baseTranspose: salmoObj.baseTranspose,
            audio: salmoObj.audio,
        };
        state.dirty = false;
        el.modePill.textContent = `Salmo ${numero || ''}`.trim() || 'Editando';
        el.btnDelete.classList.remove('hidden');

        // Actualizar lista local en memoria
        const hasChords = (salmoObj.salmodia + '\n' + salmoObj.salmo).split('\n').some(isChordLine);
        const idx = state.salmos.findIndex((s) => s.id === id);
        const summary = { id, ciclo, tiempo, dia, numero, titulo, hasChords };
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
    const ok = await showConfirm({
        title: 'Eliminar salmo',
        message: `¿Eliminar «${el.titulo.value || state.editing.id}»?`,
        confirmText: 'Eliminar',
        danger: true,
    });
    if (!ok) return;

    try {
        await ghFetch(`/contents/${encodeURIComponent(state.editing.path).replace(/%2F/g, '/')}`, {
            method: 'DELETE',
            body: JSON.stringify({
                message: `Eliminar salmo (móvil): ${el.titulo.value || state.editing.id}`,
                sha: state.editing.sha,
                branch: GH_BRANCH,
            }),
        });
        state.salmos = state.salmos.filter((s) => s.id !== state.editing.id);
        state.dirty = false;
        showToast('Salmo eliminado.', 'ok');
        await setModeNew();
    } catch (err) {
        showToast(err.message, 'err');
    }
});

async function init() {
    if (!state.token) {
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

document.addEventListener('DOMContentLoaded', init);

