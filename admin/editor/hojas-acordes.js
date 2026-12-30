'use strict';

// Hojas de acordes al final del cantoral

let chordSheets = null; // módulo admin/hojas-acordes.mjs, que carga loadEditorStatus()
let chordPicker = null;

async function openChordsModal() {
    if (!state.currentFile) return;
    const turn = practiceTurn;
    try {
        const { createChordPicker } = await import('../selector-acordes.mjs');
        const current = chordSheets.readConfig(state.lines);
        chordPicker?.destroy();
        chordPicker = await createChordPicker(el.chordsPicker, {
            config: current,
            hasBanner: Boolean(structure.readBook(state.lines).sheets.banner),
            editUrl: isWeb ? '' : '/acordes-admin',
            onChange: ({ count }) => { el.btnApplyChords.disabled = count === 0; },
        });
        if (turn !== practiceTurn) {
            closeChordsModal();
            return;
        }
        el.btnRemoveChords.classList.toggle('hidden', !current);
        el.btnChordsHead.classList.toggle('hidden', !current);
        el.chordsModal.classList.remove('hidden');
    } catch {
        showToast(`No se han podido cargar los acordes. ${RESTART_HINT}`, 'error');
    }
}

function closeChordsModal() {
    el.chordsModal.classList.add('hidden');
    chordPicker?.destroy();
    chordPicker = null;
}

/** Cambia (o quita, con null) las hojas del final. Se deshace de una vez con Ctrl+Z. */
async function applyChordSheets(config) {
    const turn = practiceTurn;
    const { docId } = state;
    try {
        const before = state.lines.join('\n');
        const book = structure.readBook(state.lines);
        let lines;
        if (config && book.sheets.banner) { // la imagen de su cabecera la pone quien compone el cantoral
            el.btnApplyChords.disabled = true;
            const { content } = await editorApi('restructure', { id: docId, content: upgradeLegacyLayoutTex(before), book, chords: config });
            lines = await prepareContent(content);
            if (turn !== practiceTurn || docId !== state.docId || state.lines.join('\n') !== before) return;
        } else lines = chordSheets.replaceSheets(state.lines, config, config ? chordPicker.getChords() : null);
        closeChordsModal();
        pushUndo();
        state.lines = lines;
        state.selectedLineIdx = -1;
        setDirty(true);
        repaginate(true);
        if (config) goToPage(state.sectionPages.chords);
    } catch (err) {
        if (turn !== practiceTurn) return;
        el.btnApplyChords.disabled = false;
        showToast(err.message, 'error');
    }
}

el.btnChordSheets.addEventListener('click', openChordsModal);
el.btnCloseChords.addEventListener('click', closeChordsModal);
el.btnCancelChords.addEventListener('click', closeChordsModal);
el.btnChordsHead.addEventListener('click', () => {
    closeChordsModal();
    openComposer({ focusSheets: true });
});
el.btnRemoveChords.addEventListener('click', () => applyChordSheets(null));
el.btnApplyChords.addEventListener('click', () => applyChordSheets(chordPicker.getConfig()));
el.chordsModal.addEventListener('click', (ev) => {
    if (ev.target === el.chordsModal) closeChordsModal();
});

// ---------------------------------------------------------------------------
// Tamaño, columnas, saltos y espacios, eligiendo una nota en la página
// ---------------------------------------------------------------------------
let sheetChords = null; // los diagramas de este ordenador; se vuelven a pedir al volver a la ventana, por si han cambiado
window.addEventListener('focus', () => { sheetChords = null; });

const sheetKeys = () => state.pages.flatMap((page) => (page.kind === 'chords' ? page.rows.flatMap((row) => (row.z || []).map(([key]) => key)) : []));
const sheetPage = (key) => state.pages.findIndex((page) => page.kind === 'chords' && page.rows.some((row) => row.z?.some(([k]) => k === key))) + 1;
/** «Re», o «Re, fila 2» si es la siguiente fila de la misma nota. */
function sheetNoteName(key) {
    const [root, line] = key.split('.');
    return `${chordSheets.noteName(root)}${line ? `, fila ${Number(line) + 1}` : ''}`;
}

/** Qué hay elegido en las hojas, para la barra de abajo. */
function sheetsHint() {
    const { sheetKey: key, sheetMark: mark } = state;
    if (!mark) return `Pág. ${sheetPage(key)} · Acordes de ${sheetNoteName(key)}`;
    const type = mark === 'g' ? 'blank' : chordSheets.readConfig(state.lines).b[key] === 'c' ? 'colbreak' : 'pagebreak';
    return `${MARKERS[type].label} antes de ${sheetNoteName(key)}`;
}

function selectSheetNote(ev) {
    const key = ev.target.closest('.wy-sheet-zone')?.dataset.key;
    if (!key) return;
    ev.stopPropagation();
    chooseInSheets(key);
}

function chooseInSheets(key, mark = '') {
    state.selectedLineIdx = -1;
    state.alsoSelected = [];
    state.sheetKey = key;
    state.sheetMark = mark;
    renderSpread();
    updateToolbar();
}

/** Los saltos y las líneas en blanco de una página de las hojas, como los de las canciones: el salto, al final de lo que lleva delante. */
function buildSheetMarks(page, { b: breaks = {}, g: gaps = {} }) {
    const keys = sheetKeys();
    const marks = [];
    const add = (key, type, marker, { x, w }, y, h) => {
        const div = document.createElement('div');
        fillMarker(div, marker, () => removeSheetMark(key, type));
        div.classList.add('wy-sheet-mark');
        div.dataset.key = key;
        div.dataset.mark = type;
        const isChosen = state.sheetKey === key && state.sheetMark === type;
        div.classList.toggle('is-selected', isChosen);
        Object.assign(div.style, { left: `${x * PX_PER_MM}px`, width: `${w * PX_PER_MM}px`, top: `${y}px`, ...(h ? { height: `${h}px` } : {}) });
        if (isChosen) div.append(buildMoveButtons((dir) => sheetMarkTarget(dir) !== null, moveSheetMark));
        div.addEventListener('click', (ev) => {
            ev.stopPropagation();
            chooseInSheets(key, type);
        });
        marks.push(div);
    };
    let top = 0;
    for (const row of page.rows) {
        for (const note of chordSheets.rowNotes(row)) {
            const gap = Math.min(note.y, gaps[note.key] || 0);
            if (gap) add(note.key, 'g', 'blank', note, top + (note.y - gap) * PX_PER_MM, gap * PX_PER_MM);
            const next = keys[keys.indexOf(note.key) + 1];
            if (breaks[next]) add(next, 'b', breaks[next] === 'c' ? 'colbreak' : 'pagebreak', note, top + (note.y + note.h) * PX_PER_MM);
        }
        top += (Number(row.h) || 0) * PX_PER_MM;
    }
    return marks;
}

/** Nota a la que pasa la marca elegida al subirla o bajarla, o null. */
function sheetMarkTarget(dir) {
    const taken = chordSheets.readConfig(state.lines)[state.sheetMark] || {};
    const keys = sheetKeys();
    for (let i = keys.indexOf(state.sheetKey) + dir; i >= (state.sheetMark === 'b' ? 1 : 0) && i < keys.length; i += dir) if (!taken[keys[i]]) return keys[i];
    return null;
}

function moveSheetMark(dir) {
    const { sheetKey: from, sheetMark: type } = state;
    const to = sheetMarkTarget(dir);
    if (!to) return;
    state.sheetKey = to;
    changeSheets((config) => {
        config[type][to] = config[type][from];
        delete config[type][from];
    });
}

function removeSheetMark(key, type) {
    state.selectedLineIdx = -1;
    state.sheetKey = key;
    state.sheetMark = '';
    changeSheets((config) => { delete config[type][key]; });
}

/** Enseña el panel si hay una nota elegida. Devuelve la configuración de las hojas, o null. */
function updateSheetsPanel() {
    const config = state.sheetKey ? chordSheets?.readConfig(state.lines) : null;
    if (!config) state.sheetKey = '';
    el.sheetsPanel.classList.toggle('hidden', !config);
    if (!config) return null;
    const key = state.sheetKey;
    const { s: size = 1, c: columns = 1, g = {} } = config;
    if (state.sheetMark && !config[state.sheetMark]?.[key]) state.sheetMark = '';
    el.sheetsSize.textContent = `${Math.round(size * 100)} %`;
    el.sheetsSizeField.querySelector('[data-size="-1"]').disabled = size <= chordSheets.SHEET_SIZE.min;
    el.sheetsSizeField.querySelector('[data-size="1"]').disabled = size >= chordSheets.SHEET_SIZE.max;
    setSwitch(el.sheetsColsField, columns === 2);
    el.sheetsGapGroup.classList.toggle('hidden', state.sheetMark !== 'g');
    el.sheetsNote.textContent = `Línea en blanco antes de ${sheetNoteName(key)}`;
    el.sheetsGap.value = g[key] || 0;
    el.btnSheetsReset.disabled = size === 1 && columns === 1 && !config.b && !config.g;
    return config;
}

/** Vuelve a componer las hojas con los cambios que haga `change(config)`; la nota elegida, si sigue, se queda a la vista. */
async function changeSheets(change) {
    const turn = practiceTurn;
    const { docId } = state;
    try {
        sheetChords ??= await (await import('../selector-acordes.mjs')).loadChords();
        if (turn !== practiceTurn || docId !== state.docId) return;
        const config = chordSheets.readConfig(state.lines);
        if (!config) return;
        config.b ??= {};
        config.g ??= {};
        change(config);
        const countIn = (all) => all.reduce((sum, line) => sum + (line.includes(CHORD_ROW_TAG) ? line.split('"k":"d"').length - 1 : 0), 0);
        const before = state.lines;
        let lines = chordSheets.replaceSheets(before, config, sheetChords);
        if (countIn(lines) < countIn(before)) { // el cantoral trae diagramas que aquí no hay: los pone quien lo compone
            const { content } = await editorApi('restructure', { id: docId, content: upgradeLegacyLayoutTex(before.join('\n')), book: structure.readBook(before), chords: chordSheets.cleanConfig(config) });
            lines = await prepareContent(content);
            if (turn !== practiceTurn || docId !== state.docId || state.lines !== before) return;
        }
        if (lines.join('\n') === before.join('\n')) {
            chooseInSheets(state.sheetKey, state.sheetMark);
            return;
        }
        pushUndo();
        state.lines = lines;
        setDirty(true);
        repaginate(true);
        const [root] = state.sheetKey.split('.');
        const keys = sheetKeys();
        if (!keys.includes(state.sheetKey)) state.sheetKey = keys.includes(root) ? root : '';
        if (state.sheetKey) goToPage(sheetPage(state.sheetKey));
        updateToolbar();
    } catch (err) {
        if (turn === practiceTurn) showToast(err.message || `No se han podido cambiar las hojas. ${RESTART_HINT}`, 'error');
    }
}

/** Botones y teclas de insertar: van delante de la nota elegida o de la siguiente, según «Encima» o «Debajo», o donde la marca elegida. */
function insertInSheets(type) {
    const { c: columns } = chordSheets.readConfig(state.lines);
    if (type === 'colbreak' && columns !== 2) return;
    const keys = sheetKeys();
    const at = keys.indexOf(state.sheetKey) + (state.insertPos === 'before' || state.sheetMark ? 0 : 1);
    const key = keys[at];
    if (!key || (at === 0 && type !== 'blank')) {
        showToast(key ? 'Es la primera nota: no hay nada delante.' : 'Es la última nota: no hay nada detrás.', 'error');
        return;
    }
    if (type === 'blank') { // queda elegida, para ajustar su alto
        state.sheetKey = key;
        state.sheetMark = 'g';
    }
    changeSheets((config) => {
        if (type === 'blank') config.g[key] = (config.g[key] || 0) + 5;
        else config.b[key] = type === 'colbreak' ? 'c' : 'p';
    });
}

el.sheetsSizeField.addEventListener('click', (ev) => {
    const step = Number(ev.target.closest('[data-size]')?.dataset.size);
    if (step) changeSheets((config) => { config.s = (config.s || 1) + step * chordSheets.SHEET_SIZE.step; });
});
el.sheetsColsField.addEventListener('click', () => {
    const columns = flipSwitch(el.sheetsColsField) ? 2 : 1;
    changeSheets((config) => { config.c = columns; });
});
el.sheetsGap.addEventListener('change', () => {
    const key = state.sheetKey;
    const gap = parseFloat(el.sheetsGap.value) || 0;
    changeSheets((config) => { config.g[key] = gap; });
});
el.btnSheetsReset.addEventListener('click', () => changeSheets((config) => {
    for (const name of ['s', 'c', 'b', 'g']) delete config[name];
}));
el.btnSheetsChords.addEventListener('click', openChordsModal);
el.btnCloseSheetsPanel.addEventListener('click', () => clearSelection());
