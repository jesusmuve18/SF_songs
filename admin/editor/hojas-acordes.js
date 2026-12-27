'use strict';

// Hojas de acordes al final del cantoral

let chordSheets = null; // módulo admin/hojas-acordes.mjs
let chordPicker = null;

import('../hojas-acordes.mjs').then((module) => {
    chordSheets = module;
    if (state.sectionPages.chords) renderSpread();
}).catch(() => { /* panel sin reiniciar: se avisa al abrir la ventana */ });

async function openChordsModal() {
    if (!state.currentFile) return;
    const turn = practiceTurn;
    try {
        if (!chordSheets) chordSheets = await import('../hojas-acordes.mjs');
        const { createChordPicker } = await import('../selector-acordes.mjs');
        const current = chordSheets.readConfig(state.lines);
        chordPicker?.destroy();
        chordPicker = await createChordPicker(el.chordsPicker, {
            config: current,
            editUrl: isWeb ? '' : '/acordes-admin',
            onChange: ({ count }) => { el.btnApplyChords.disabled = count === 0; },
        });
        if (turn !== practiceTurn) {
            closeChordsModal();
            return;
        }
        el.btnRemoveChords.classList.toggle('hidden', !current);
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
function applyChordSheets(config) {
    try {
        const lines = chordSheets.replaceSheets(state.lines, config, config ? chordPicker.getChords() : null);
        closeChordsModal();
        pushUndo();
        state.lines = lines;
        state.selectedLineIdx = -1;
        setDirty(true);
        repaginate(true);
        if (config) goToPage(state.sectionPages.chords);
    } catch (err) {
        showToast(err.message, 'error');
    }
}

el.btnChordSheets.addEventListener('click', openChordsModal);
el.btnCloseChords.addEventListener('click', closeChordsModal);
el.btnCancelChords.addEventListener('click', closeChordsModal);
el.btnRemoveChords.addEventListener('click', () => applyChordSheets(null));
el.btnApplyChords.addEventListener('click', () => applyChordSheets(chordPicker.getConfig()));
el.chordsModal.addEventListener('click', (ev) => {
    if (ev.target === el.chordsModal) closeChordsModal();
});
