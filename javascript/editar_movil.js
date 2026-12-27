import { findSong, getDb } from './db_client.js';
import { showPrompt } from './modal.js';
import { transposeText } from './modules/acordes.mjs';
import { createLyricsMarks, createNotationButtons, createVerseSplitter, insertLineAbove, wrapSelection } from './modules/editor_letra.mjs';
import { confirmDelete, confirmDiscard, createTabs, createToast, listItem, paintPills } from './modules/editor_movil.mjs';
import { aliasesAfter, buildSongFile, lyricsError, toJson } from './modules/ficha_cancion.mjs';
import { deleteFile, getToken, readJson, writeText } from './modules/github.mjs';
import { renderSongMarkup } from './modules/marcas.mjs';
import { escapeHtml, makeSlug, plain } from './modules/textos.mjs';

const state = {
    sections: [],
    defaultTags: [],
    songs: [],
    sectionFilter: '',
    editing: null,
    selectedTags: new Set(),
    activeVersion: 'full',
    fullContent: '',
    reducedContent: '',
    chordVariants: {},
    aliases: [],
    dirty: false,
};

const el = {
    noToken: document.getElementById('me-no-token'),
    app: document.getElementById('me-app'),
    btnNew: document.getElementById('me-btn-new'),
    search: document.getElementById('me-search'),
    secPills: document.getElementById('me-section-pills'),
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
    verSwitch: document.getElementById('me-ver-switch'),
    reducedDot: document.getElementById('me-reduced-dot'),
    copyReduced: document.getElementById('me-copy-reduced'),
    clearReduced: document.getElementById('me-clear-reduced'),
    content: document.getElementById('me-content'),
    notationBtns: document.querySelectorAll('[data-notation]'),
    validation: document.getElementById('me-validation'),
    prevTitle: document.getElementById('me-prev-title'),
    prevAuthor: document.getElementById('me-prev-author'),
    prevBody: document.getElementById('me-prev-body'),
    btnSave: document.getElementById('me-btn-save'),
    toast: document.getElementById('me-toast'),
};

const showToast = createToast(el.toast);
const switchTab = createTabs(renderPreview);

function syncActiveToState() {
    if (state.activeVersion === 'reduced') state.reducedContent = el.content.value;
    else state.fullContent = el.content.value;
}

function syncVersionUI() {
    const isRed = state.activeVersion === 'reduced';
    const hasRed = Boolean((isRed ? el.content.value : state.reducedContent).trim());
    if (el.verSwitch) {
        el.verSwitch.classList.toggle('is-right', isRed);
        el.verSwitch.setAttribute('aria-checked', String(isRed));
    }
    el.reducedDot.classList.toggle('hidden', !hasRed);
    el.copyReduced.classList.toggle('hidden', !isRed);
    el.clearReduced.classList.toggle('hidden', !(isRed && hasRed));
    el.verDefaults.classList.toggle('hidden', !hasRed);
}

const paintLyrics = createLyricsMarks({ textarea: el.content });
const paintNotation = createNotationButtons(el.notationBtns, {
    getTexts: () => {
        syncActiveToState();
        return [state.fullContent, state.reducedContent];
    },
    setTexts: (texts) => {
        [state.fullContent, state.reducedContent] = texts;
        el.content.value = state.activeVersion === 'reduced' ? state.reducedContent : state.fullContent;
        contentChanged();
    },
});

/** Repinta las líneas que están mal y sus motivos. */
function updateValidationUI() {
    const { message } = paintLyrics();
    el.validation.textContent = message;
    el.validation.classList.toggle('hidden', !message);
    paintNotation(el.content.value);
}

function contentChanged() {
    state.dirty = true;
    syncActiveToState();
    syncVersionUI();
    updateValidationUI();
}

function renderPreview() {
    syncActiveToState();
    el.prevTitle.textContent = el.title.value.trim() || 'Sin título';
    el.prevAuthor.textContent = el.author.value.trim();
    // Igual que en la web, pero con los acordes como se han escrito
    const { html } = renderSongMarkup(escapeHtml(el.content.value), { formatChordLine: (line) => `<b>${line}</b>`, firstTone: () => '' });
    el.prevBody.innerHTML = html;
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

function renderSectionPills() {
    paintPills(el.secPills, [{ id: '', name: 'Todas' }, ...state.sections], state.sectionFilter, (id) => {
        state.sectionFilter = id;
        renderSectionPills();
        renderSongList();
    });
}

function renderSongList() {
    const words = plain(el.search.value.trim());
    const list = state.songs.filter((s) => (!state.sectionFilter || s.section === state.sectionFilter)
        && (!words || plain(s.title).includes(words) || plain(s.author).includes(words)));
    el.listCount.textContent = `${list.length} de ${state.songs.length} canciones`;
    el.songList.replaceChildren(...list.map((s, i) => listItem({
        number: s.order || i + 1,
        title: s.title,
        details: [s.author || 'Sin autor', s.sectionName || s.section],
        isActive: state.editing?.id === s.id,
        hasErrors: s.hasErrors,
        onOpen: () => loadSongFromGithub(s),
    })));
}

async function setModeNew() {
    if (state.dirty && !await confirmDiscard('¿Crear una canción nueva')) return;
    state.editing = null;
    state.selectedTags.clear();
    state.activeVersion = 'full';
    state.fullContent = '';
    state.reducedContent = '';
    state.chordVariants = {};
    state.aliases = [];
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
    if (state.dirty && !await confirmDiscard('¿Abrir otra canción')) return;
    const filePath = `data/songs/${songMeta.section}/${songMeta.id}.json`;
    showToast('Cargando...');
    try {
        const { data: json, sha } = await readJson(filePath);
        state.editing = { section: songMeta.section, id: songMeta.id, path: filePath, sha };
        state.aliases = json.aliases || [];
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

// Eventos
el.btnNew.addEventListener('click', setModeNew);
el.search.addEventListener('input', renderSongList);
[el.title, el.author, el.section, el.tone, el.capo, el.baseTranspose, el.order, el.defWeb, el.defCantoral].forEach((inp) => {
    inp.addEventListener('input', () => { state.dirty = true; });
});
el.content.addEventListener('input', contentChanged);
createVerseSplitter(document.getElementById('me-btn-split'), [el.content]);

if (el.verSwitch) {
    el.verSwitch.addEventListener('click', () => {
        syncActiveToState();
        state.activeVersion = state.activeVersion === 'full' ? 'reduced' : 'full';
        el.content.value = state.activeVersion === 'reduced' ? state.reducedContent : state.fullContent;
        syncVersionUI();
        updateValidationUI();
    });
}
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

for (const button of document.querySelectorAll('.me-block-tag')) {
    button.addEventListener('click', () => {
        wrapSelection(el.content, button.dataset.open, button.dataset.close);
        contentChanged();
    });
}
for (const button of document.querySelectorAll('.me-line-tag')) {
    button.addEventListener('click', () => {
        insertLineAbove(el.content, button.dataset.dir);
        contentChanged();
    });
}
document.getElementById('me-btn-cambio-tono').addEventListener('click', async () => {
    const raw = await showPrompt({
        title: 'Cambio de tono',
        placeholder: 'Ej. +2, -1',
        defaultValue: '+2',
        confirmText: 'Insertar',
        required: true,
    });
    if (raw === null || !/^[+-]?\d+$/.test(raw.trim())) return;
    insertLineAbove(el.content, `CambioTono{${raw.trim()}}`);
    contentChanged();
});
for (const [id, semitones] of [['me-btn-tr-down', -1], ['me-btn-tr-up', 1]]) {
    document.getElementById(id).addEventListener('click', () => {
        el.content.value = transposeText(el.content.value, semitones).text;
        contentChanged();
    });
}

el.btnSave.addEventListener('click', async () => {
    syncActiveToState();
    const title = el.title.value.trim();
    const author = el.author.value.trim();
    const section = el.section.value;
    if (!title) { showToast('El título es obligatorio.', 'err'); switchTab('meta'); return; }
    if (!state.fullContent.trim()) { showToast('La letra completa está vacía.', 'err'); switchTab('lyrics'); return; }

    const problem = lyricsError(state.fullContent) || lyricsError(state.reducedContent, 'Versión reducida');
    if (problem) { showToast(problem, 'err'); switchTab('lyrics'); return; }

    const newSlug = makeSlug(title, author);
    const newPath = `data/songs/${section}/${newSlug}.json`;
    const isRename = state.editing && state.editing.path !== newPath;

    const other = findSong({ songs: state.songs }, newSlug);
    if (other?.id === newSlug && other.id !== state.editing?.id) { showToast('Ya hay otra canción con ese título y autor.', 'err'); switchTab('meta'); return; }

    const aliases = aliasesAfter(state.aliases, state.editing?.id, newSlug);
    const songObj = buildSongFile({
        title, author, aliases,
        tone: el.tone.value,
        capo: el.capo.value,
        baseTranspose: el.baseTranspose.value,
        order: el.order.value.trim(),
        tags: [...state.selectedTags],
        content: state.fullContent,
        reducedContent: state.reducedContent,
        defaultWebVersion: el.defWeb.value,
        defaultCantoralVersion: el.defCantoral.value,
        chordVariants: state.chordVariants,
    });

    el.btnSave.disabled = true;
    el.btnSave.textContent = 'Guardando...';
    try {
        const sha = await writeText(newPath, toJson(songObj), `${state.editing ? 'Editar' : 'Añadir'} canción (móvil): ${title}`, isRename ? undefined : state.editing?.sha);
        if (isRename) await deleteFile(state.editing.path, `Renombrar canción (móvil): ${state.editing.id} -> ${newSlug}`, state.editing.sha);
        state.editing = { section, id: newSlug, path: newPath, sha };
        const saved = state.songs.find((s) => s.id === newSlug);
        if (saved?.hasErrors) {
            saved.hasErrors = false; // con errores no se habría guardado
            renderSongList();
        }
        state.aliases = aliases;
        state.dirty = false;
        el.modePill.textContent = 'Editando';
        el.btnDelete.classList.remove('hidden');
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
    const name = el.title.value || state.editing.id;
    if (!await confirmDelete('canción', name)) return;
    try {
        await deleteFile(state.editing.path, `Eliminar canción (móvil): ${name}`, state.editing.sha);
        state.dirty = false;
        showToast('Canción eliminada.', 'ok');
        setModeNew();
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

    try {
        const db = await getDb('.');
        state.sections = db.sections || [];
        state.defaultTags = db.defaultTags || [];
        state.songs = db.songs || [];

        el.section.replaceChildren(...state.sections.map((s) => new Option(s.name, s.id)));

        renderSectionPills();
        renderTagChips();
        renderSongList();
    } catch (err) {
        showToast(err.message, 'err');
    }
}

init();
