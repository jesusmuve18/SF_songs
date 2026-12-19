import { getDb } from './db_client.js';

const GH_OWNER = 'jesusmuve18';
const GH_REPO = 'SF_songs';
const GH_BRANCH = 'main';
const MAX_LINE_LEN = 39;

const NOTES_EU_SHARP = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
const NOTE_TO_PC = {
    do: 0, 'do#': 1, reb: 1, re: 2, 're#': 3, mib: 3, mi: 4, fa: 5, 'fa#': 6,
    solb: 6, sol: 7, 'sol#': 8, lab: 8, la: 9, 'la#': 10, sib: 10, si: 11,
    c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5, 'f#': 6,
    gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11,
};
const SINGLE_CHORD_RE = /^([dD]o|[rR]e|[mM]i|[fF]a|[sS]ol|[lL]a|[sS]i|[A-G])(#|b)?((?:M|m|maj|min|dim|aug|sus|add|[0-9]|[+\-])*)?$/;
const RESERVED_RE = /^(?:Intro:|Final:|Estribillo:|Puente:|\*+|1ª:?|2ª:?|1º:?|2º:?|vez:?|-|\/|\(|\)|\[|\]|x[0-9]+|[0-9]+x)$/i;

const BLOCK_TAGS = {
    Estribillo: { close: 'FinEstribillo', allowChildren: [] },
    Puente: { close: 'FinPuente', allowChildren: [] },
    Fijo: { close: 'FinFijo', allowChildren: ['Estribillo', 'Puente', 'Comentario'] },
    Comentario: { close: 'FinComentario', allowChildren: [] },
};
const CLOSE_TO_OPEN = Object.fromEntries(Object.entries(BLOCK_TAGS).map(([k, v]) => [v.close, k]));

const state = {
    token: (localStorage.getItem('sf_gh_token') || '').trim(),
    sections: [],
    defaultTags: [],
    songs: [],
    editing: null, // { section, id, path, sha }
    selectedTags: new Set(),
    activeVersion: 'full',
    fullContent: '',
    reducedContent: '',
    chordVariants: {},
    dirty: false,
};

const el = {
    noToken: document.getElementById('me-no-token'),
    app: document.getElementById('me-app'),
    btnNew: document.getElementById('me-btn-new'),
    search: document.getElementById('me-search'),
    secFilter: document.getElementById('me-section-filter'),
    listCount: document.getElementById('me-list-count'),
    songList: document.getElementById('me-song-list'),
    modePill: document.getElementById('me-mode-pill'),
    btnDelete: document.getElementById('me-btn-delete'),
    title: document.getElementById('me-title'),
    author: document.getElementById('me-author'),
    section: document.getElementById('me-section'),
    tone: document.getElementById('me-tone'),
    capo: document.getElementById('me-capo'),
    baseTranspose: document.getElementById('me-base-transpose'),
    order: document.getElementById('me-order'),
    verDefaults: document.getElementById('me-version-defaults'),
    defWeb: document.getElementById('me-default-web'),
    defCantoral: document.getElementById('me-default-cantoral'),
    tagsChips: document.getElementById('me-tags-chips'),
    verFull: document.getElementById('me-ver-full'),
    verReduced: document.getElementById('me-ver-reduced'),
    reducedDot: document.getElementById('me-reduced-dot'),
    copyReduced: document.getElementById('me-copy-reduced'),
    clearReduced: document.getElementById('me-clear-reduced'),
    content: document.getElementById('me-content'),
    validation: document.getElementById('me-validation'),
    prevTitle: document.getElementById('me-prev-title'),
    prevAuthor: document.getElementById('me-prev-author'),
    prevBody: document.getElementById('me-prev-body'),
    btnSave: document.getElementById('me-btn-save'),
    toast: document.getElementById('me-toast'),
};

let toastTimer = null;
function showToast(msg, type = 'ok') {
    el.toast.textContent = msg;
    el.toast.className = `me-toast ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 4200);
}

function slugify(str) {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function makeSlug(title, author) {
    const t = slugify(title) || 'cancion';
    const a = slugify(author);
    return a ? `${t}_${a}` : t;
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

function switchTab(tabId) {
    document.querySelectorAll('.me-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
    document.querySelectorAll('.me-pane').forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${tabId}`));
    if (tabId === 'preview') renderPreview();
}

document.querySelectorAll('.me-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

function syncActiveToState() {
    if (state.activeVersion === 'reduced') state.reducedContent = el.content.value;
    else state.fullContent = el.content.value;
}

function syncVersionUI() {
    const isRed = state.activeVersion === 'reduced';
    const hasRed = Boolean((isRed ? el.content.value : state.reducedContent).trim());
    el.verFull.classList.toggle('active', !isRed);
    el.verReduced.classList.toggle('active', isRed);
    el.reducedDot.classList.toggle('hidden', !hasRed);
    el.copyReduced.classList.toggle('hidden', !isRed);
    el.clearReduced.classList.toggle('hidden', !(isRed && hasRed));
    el.verDefaults.classList.toggle('hidden', !hasRed);
}

function parseTag(line) {
    if (/^\s*\[CambioTono\{[+-]?\d+\}\]\s*$/.test(line)) return { kind: 'toneChange' };
    if (/^\s*\[CambioTono(?:\{[^}]*\})?\]\s*$/.test(line)) return { kind: 'invalid', msg: 'Formato inválido en [CambioTono{N}]' };
    const m = line.match(/^\s*\[([A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9_-]+)\]\s*$/);
    if (!m) return null;
    const n = m[1];
    if (BLOCK_TAGS[n]) return { kind: 'open', name: n, cfg: BLOCK_TAGS[n] };
    if (CLOSE_TO_OPEN[n]) return { kind: 'close', name: n, openName: CLOSE_TO_OPEN[n] };
    if (n === 'Acordes' || n === 'NoAcordes') return { kind: 'dir', name: n };
    return null;
}

function validateText(text) {
    const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    const errs = [];
    const stack = [];
    lines.forEach((ln, idx) => {
        const t = parseTag(ln);
        if (t) {
            if (t.kind === 'invalid') errs.push(`L${idx + 1}: ${t.msg}`);
            else if (t.kind === 'open') {
                if (stack.length > 0 && !stack[stack.length - 1].cfg.allowChildren.includes(t.name)) {
                    errs.push(`L${idx + 1}: [${t.name}] no puede ir dentro de [${stack[stack.length - 1].name}].`);
                } else stack.push({ name: t.name, line: idx + 1, cfg: t.cfg });
            } else if (t.kind === 'close') {
                if (!stack.length || stack[stack.length - 1].name !== t.openName) {
                    errs.push(`L${idx + 1}: cierre [${t.name}] no coincide.`);
                } else stack.pop();
            }
            return;
        }
        const len = Array.from(ln.replace(/<[^>]*>/g, '')).length;
        if (len > MAX_LINE_LEN) errs.push(`L${idx + 1}: ${len}/${MAX_LINE_LEN} caracteres.`);
    });
    stack.forEach((u) => errs.push(`L${u.line}: falta cierre [${u.cfg.close}].`));
    return errs;
}

function updateValidationUI() {
    const errs = validateText(el.content.value);
    if (errs.length > 0) {
        el.validation.classList.remove('hidden');
        el.validation.innerHTML = errs.slice(0, 6).join('<br>');
    } else {
        el.validation.classList.add('hidden');
        el.validation.innerHTML = '';
    }
}

function isChordLine(line) {
    const tr = line.trim();
    if (!tr) return false;
    let hasChord = false;
    for (const raw of tr.split(/\s+/)) {
        const core = raw.replace(/^[(\[]+|[)\],]+$/g, '');
        if (!core || RESERVED_RE.test(core)) continue;
        if (core.includes('/')) {
            const parts = core.split('/');
            if (parts.length === 2 && SINGLE_CHORD_RE.test(parts[0]) && SINGLE_CHORD_RE.test(parts[1])) {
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

function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderPreview() {
    syncActiveToState();
    el.prevTitle.textContent = el.title.value.trim() || 'Sin título';
    el.prevAuthor.textContent = el.author.value.trim();
    const lines = el.content.value.replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let bold = false, italic = false, comment = false, mode = null;
    for (const ln of lines) {
        const t = parseTag(ln);
        if (t) {
            if (t.kind === 'dir') { mode = t.name; continue; }
            if (t.kind === 'open') {
                if (t.name === 'Estribillo') bold = true;
                if (t.name === 'Puente') italic = true;
                if (t.name === 'Comentario') comment = true;
            } else if (t.kind === 'close') {
                if (t.openName === 'Estribillo') bold = false;
                if (t.openName === 'Puente') italic = false;
                if (t.openName === 'Comentario') comment = false;
            }
            mode = null;
            continue;
        }
        const m = mode;
        mode = null;
        const asChords = m === 'Acordes' || (m !== 'NoAcordes' && isChordLine(ln));
        if (asChords) {
            out.push(`<b>${escapeHtml(ln)}</b>`);
        } else {
            let h = escapeHtml(ln);
            if (comment) h = `<span class="me-com">${h}</span>`;
            else {
                if (bold) h = `<span class="me-est">${h}</span>`;
                if (italic) h = `<span class="me-pue">${h}</span>`;
            }
            out.push(h);
        }
    }
    el.prevBody.innerHTML = out.join('\n');
}

function renderTagChips() {
    el.tagsChips.innerHTML = '';
    for (const tag of state.defaultTags) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `me-tag-chip ${state.selectedTags.has(tag) ? 'selected' : ''}`;
        b.textContent = tag;
        b.addEventListener('click', () => {
            if (state.selectedTags.has(tag)) state.selectedTags.delete(tag);
            else state.selectedTags.add(tag);
            state.dirty = true;
            renderTagChips();
        });
        el.tagsChips.appendChild(b);
    }
}

function renderSongList() {
    const q = el.search.value.trim().toLowerCase();
    const sec = el.secFilter.value;
    const list = state.songs.filter((s) => {
        if (sec && s.section !== sec) return false;
        if (!q) return true;
        return s.title.toLowerCase().includes(q) || (s.author || '').toLowerCase().includes(q);
    });
    el.listCount.textContent = `${list.length} de ${state.songs.length} canciones`;
    el.songList.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (const s of list) {
        const li = document.createElement('li');
        li.className = `me-song-item ${state.editing && state.editing.id === s.id ? 'active' : ''}`;
        li.innerHTML = `
            <div class="me-song-item-title"></div>
            <div class="me-song-item-meta">
                <span></span><span></span>
            </div>
        `;
        li.querySelector('.me-song-item-title').textContent = s.title;
        const spans = li.querySelectorAll('.me-song-item-meta span');
        spans[0].textContent = s.author || 'Sin autor';
        spans[1].textContent = s.sectionName || s.section;
        li.addEventListener('click', () => loadSongFromGithub(s));
        frag.appendChild(li);
    }
    el.songList.appendChild(frag);
}

function setModeNew() {
    if (state.dirty && !confirm('Tienes cambios sin guardar. ¿Crear nueva canción igualmente?')) return;
    state.editing = null;
    state.selectedTags.clear();
    state.activeVersion = 'full';
    state.fullContent = '';
    state.reducedContent = '';
    state.chordVariants = {};
    state.dirty = false;
    el.modePill.textContent = 'Nueva canción';
    el.btnDelete.classList.add('hidden');
    el.title.value = '';
    el.author.value = '';
    el.tone.value = '';
    el.capo.value = '0';
    el.baseTranspose.value = '0';
    el.order.value = '';
    el.defWeb.value = 'full';
    el.defCantoral.value = 'reduced';
    el.content.value = '';
    renderTagChips();
    syncVersionUI();
    updateValidationUI();
    switchTab('meta');
}

async function loadSongFromGithub(songMeta) {
    if (state.dirty && !confirm('Tienes cambios sin guardar. ¿Abrir otra canción igualmente?')) return;
    const filePath = `data/songs/${songMeta.section}/${songMeta.id}.json`;
    showToast('Cargando desde GitHub...');
    try {
        const res = await ghFetch(`/contents/${encodeURIComponent(filePath).replace(/%2F/g, '/')}?ref=${GH_BRANCH}`);
        const json = JSON.parse(fromBase64Utf8(res.content));
        state.editing = { section: songMeta.section, id: songMeta.id, path: filePath, sha: res.sha };
        el.modePill.textContent = 'Editando';
        el.btnDelete.classList.remove('hidden');
        el.title.value = json.title || songMeta.title;
        el.author.value = json.author || '';
        el.section.value = songMeta.section;
        el.tone.value = json.tone || '';
        el.capo.value = String(json.capo || 0);
        el.baseTranspose.value = String(json.baseTranspose || 0);
        el.order.value = json.order !== null && json.order !== undefined ? String(json.order) : '';
        el.defWeb.value = json.defaultWebVersion === 'reduced' ? 'reduced' : 'full';
        el.defCantoral.value = json.defaultCantoralVersion === 'full' ? 'full' : 'reduced';
        state.selectedTags = new Set(Array.isArray(json.tags) ? json.tags : []);
        state.fullContent = String(json.content || '').replace(/\r\n/g, '\n');
        state.reducedContent = typeof json.reducedContent === 'string' ? json.reducedContent.replace(/\r\n/g, '\n') : '';
        state.chordVariants = (json.chordVariants && typeof json.chordVariants === 'object') ? json.chordVariants : {};
        state.activeVersion = 'full';
        el.content.value = state.fullContent;
        state.dirty = false;
        renderTagChips();
        syncVersionUI();
        updateValidationUI();
        renderSongList();
        switchTab('lyrics');
        showToast(`"${json.title}" cargada.`, 'ok');
    } catch (err) {
        showToast(err.message, 'err');
    }
}

function transposeText(text, delta) {
    return text.replace(/\r\n/g, '\n').split('\n').map((ln) => {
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

// Eventos
el.btnNew.addEventListener('click', setModeNew);
el.search.addEventListener('input', renderSongList);
el.secFilter.addEventListener('change', renderSongList);
[el.title, el.author, el.section, el.tone, el.capo, el.baseTranspose, el.order, el.defWeb, el.defCantoral].forEach((inp) => {
    inp.addEventListener('input', () => { state.dirty = true; });
});
el.content.addEventListener('input', () => {
    state.dirty = true;
    syncActiveToState();
    syncVersionUI();
    updateValidationUI();
});

el.verFull.addEventListener('click', () => {
    if (state.activeVersion === 'full') return;
    syncActiveToState();
    state.activeVersion = 'full';
    el.content.value = state.fullContent;
    syncVersionUI();
    updateValidationUI();
});
el.verReduced.addEventListener('click', () => {
    if (state.activeVersion === 'reduced') return;
    syncActiveToState();
    state.activeVersion = 'reduced';
    el.content.value = state.reducedContent;
    syncVersionUI();
    updateValidationUI();
});
el.copyReduced.addEventListener('click', () => {
    if (state.activeVersion !== 'reduced') return;
    el.content.value = state.fullContent;
    state.reducedContent = state.fullContent;
    state.dirty = true;
    syncVersionUI();
    updateValidationUI();
});
el.clearReduced.addEventListener('click', () => {
    el.content.value = '';
    state.reducedContent = '';
    state.dirty = true;
    syncVersionUI();
    updateValidationUI();
});

document.querySelectorAll('.me-block-tag').forEach((b) => {
    b.addEventListener('click', () => {
        const s = el.content.selectionStart;
        const e = el.content.selectionEnd;
        const v = el.content.value;
        const sel = v.slice(s, e);
        const ins = `[${b.dataset.open}]\n${sel}\n[${b.dataset.close}]`;
        el.content.value = v.slice(0, s) + ins + v.slice(e);
        state.dirty = true;
        syncActiveToState();
        updateValidationUI();
    });
});
document.querySelectorAll('.me-line-tag').forEach((b) => {
    b.addEventListener('click', () => {
        const s = el.content.selectionStart;
        const v = el.content.value;
        const ls = v.lastIndexOf('\n', s - 1) + 1;
        el.content.value = v.slice(0, ls) + `[${b.dataset.dir}]\n` + v.slice(ls);
        state.dirty = true;
        syncActiveToState();
        updateValidationUI();
    });
});
document.getElementById('me-btn-cambio-tono').addEventListener('click', () => {
    const raw = prompt('Semitonos de cambio (ej. +2, -1):', '+2');
    if (raw === null || !/^[+-]?\d+$/.test(raw.trim())) return;
    const s = el.content.selectionStart;
    const v = el.content.value;
    const ls = v.lastIndexOf('\n', s - 1) + 1;
    el.content.value = v.slice(0, ls) + `[CambioTono{${raw.trim()}}]\n` + v.slice(ls);
    state.dirty = true;
    syncActiveToState();
    updateValidationUI();
});
document.getElementById('me-btn-tr-down').addEventListener('click', () => {
    el.content.value = transposeText(el.content.value, -1);
    state.dirty = true;
    syncActiveToState();
});
document.getElementById('me-btn-tr-up').addEventListener('click', () => {
    el.content.value = transposeText(el.content.value, 1);
    state.dirty = true;
    syncActiveToState();
});

el.btnSave.addEventListener('click', async () => {
    syncActiveToState();
    const title = el.title.value.trim();
    const author = el.author.value.trim();
    const section = el.section.value;
    if (!title) { showToast('El título es obligatorio.', 'err'); switchTab('meta'); return; }
    if (!state.fullContent.trim()) { showToast('La letra completa está vacía.', 'err'); switchTab('lyrics'); return; }

    const errsFull = validateText(state.fullContent);
    if (errsFull.length > 0) { showToast(errsFull[0], 'err'); switchTab('lyrics'); return; }
    const cleanReduced = state.reducedContent.trim() ? state.reducedContent.replace(/\r\n/g, '\n').replace(/\s+$/, '') : null;
    if (cleanReduced) {
        const errsRed = validateText(cleanReduced);
        if (errsRed.length > 0) { showToast(`Reducida: ${errsRed[0]}`, 'err'); return; }
    }

    const newSlug = makeSlug(title, author);
    const newPath = `data/songs/${section}/${newSlug}.json`;
    const isRename = state.editing && state.editing.path !== newPath;

    const songObj = {
        title,
        author,
        tone: el.tone.value.trim(),
        capo: Number(el.capo.value) || 0,
        baseTranspose: Number(el.baseTranspose.value) || 0,
        order: el.order.value.trim() !== '' ? Number(el.order.value) : null,
        tags: Array.from(state.selectedTags),
        content: state.fullContent.replace(/\r\n/g, '\n').replace(/\s+$/, ''),
        reducedContent: cleanReduced,
        ...(cleanReduced ? {
            defaultWebVersion: el.defWeb.value === 'reduced' ? 'reduced' : 'full',
            defaultCantoralVersion: el.defCantoral.value === 'full' ? 'full' : 'reduced',
        } : {}),
        ...(Object.keys(state.chordVariants).length > 0 ? { chordVariants: state.chordVariants } : {}),
    };

    el.btnSave.disabled = true;
    el.btnSave.textContent = 'Guardando en GitHub...';
    try {
        const putBody = {
            message: `${state.editing ? 'Editar' : 'Añadir'} canción (móvil): ${title}`,
            content: toBase64Utf8(JSON.stringify(songObj, null, 2) + '\n'),
            branch: GH_BRANCH,
        };
        if (state.editing && !isRename && state.editing.sha) {
            putBody.sha = state.editing.sha;
        }
        const putRes = await ghFetch(`/contents/${encodeURIComponent(newPath).replace(/%2F/g, '/')}`, {
            method: 'PUT',
            body: JSON.stringify(putBody),
        });
        if (isRename && state.editing.sha) {
            await ghFetch(`/contents/${encodeURIComponent(state.editing.path).replace(/%2F/g, '/')}`, {
                method: 'DELETE',
                body: JSON.stringify({
                    message: `Renombrar canción (móvil): ${state.editing.id} -> ${newSlug}`,
                    sha: state.editing.sha,
                    branch: GH_BRANCH,
                }),
            });
        }
        state.editing = { section, id: newSlug, path: newPath, sha: putRes.content.sha };
        state.dirty = false;
        el.modePill.textContent = 'Editando';
        el.btnDelete.classList.remove('hidden');
        showToast('Guardado en GitHub. En ~1 min se actualizará la web.', 'ok');
    } catch (err) {
        showToast(err.message, 'err');
    } finally {
        el.btnSave.disabled = false;
        el.btnSave.textContent = 'Guardar en GitHub';
    }
});

el.btnDelete.addEventListener('click', async () => {
    if (!state.editing || !state.editing.sha) return;
    if (!confirm(`¿Eliminar "${el.title.value || state.editing.id}" de GitHub?`)) return;
    try {
        await ghFetch(`/contents/${encodeURIComponent(state.editing.path).replace(/%2F/g, '/')}`, {
            method: 'DELETE',
            body: JSON.stringify({
                message: `Eliminar canción (móvil): ${el.title.value || state.editing.id}`,
                sha: state.editing.sha,
                branch: GH_BRANCH,
            }),
        });
        state.dirty = false;
        showToast('Canción eliminada en GitHub.', 'ok');
        setModeNew();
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

    try {
        const db = await getDb('.');
        state.sections = db.sections || [];
        state.defaultTags = db.defaultTags || [];
        state.songs = db.songs || [];

        el.secFilter.innerHTML = '<option value="">Todas las secciones</option>';
        el.section.innerHTML = '';
        for (const s of state.sections) {
            const o1 = document.createElement('option');
            o1.value = s.id; o1.textContent = s.name;
            el.secFilter.appendChild(o1);
            const o2 = document.createElement('option');
            o2.value = s.id; o2.textContent = s.name;
            el.section.appendChild(o2);
        }

        renderTagChips();
        renderSongList();
    } catch (err) {
        showToast(err.message, 'err');
    }
}

document.addEventListener('DOMContentLoaded', init);

