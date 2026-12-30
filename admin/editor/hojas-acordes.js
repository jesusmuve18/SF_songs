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
