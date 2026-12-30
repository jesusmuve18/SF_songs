'use strict';

// Buscar una canción, botones, teclas y arranque. Va el último porque usa todo lo anterior

// BUSCAR E IR A UNA CANCIÓN (Ctrl+K)

function renderJumpResults() {
    const q = searchable(el.jumpSearch.value.trim());
    const matches = state.songs.filter((s) => {
        if (!q) return true;
        return searchable(s.title).includes(q) || searchable(s.num).includes(q) || searchable(s.author).includes(q);
    }).slice(0, 60);

    el.jumpResults.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (const s of matches) {
        const li = document.createElement('li');
        li.className = 'song-item';
        li.innerHTML = `
            <div class="song-item-title"></div>
            <div class="song-item-meta">
                <span class="song-item-author"></span>
                <span class="song-item-tag"></span>
            </div>
        `;
        li.querySelector('.song-item-title').textContent = `${s.num}. ${s.title}`; // el título puede venir de un archivo ajeno
        li.querySelector('.song-item-author').textContent = s.author || s.section;
        li.querySelector('.song-item-tag').textContent = `Pág. ${s.pageNum}`;
        li.addEventListener('click', () => {
            el.jumpModal.classList.add('hidden');
            if (onJumpPick) {
                onJumpPick(s);
                return;
            }
            state.selectedLineIdx = s.lineIdx;
            goToPage(s.pageNum);
            updateToolbar();
        });
        frag.appendChild(li);
    }
    el.jumpResults.appendChild(frag);
}

let onJumpPick = null; // qué hacer con la canción; si no, se va a ella

function openJumpModal(onPick = null) {
    onJumpPick = onPick;
    el.jumpTitle.textContent = onPick ? 'Referencia a una canción' : 'Ir a canción';
    el.jumpModal.classList.remove('hidden');
    el.jumpSearch.value = '';
    renderJumpResults();
    setTimeout(() => el.jumpSearch.focus(), 20);
}

// EVENTOS

el.btnTutorial.addEventListener('click', async () => {
    try {
        const { openTutorial } = await import('../tutorial-cantoral.mjs');
        if (!state.isSaving && !practice) await openTutorial(practiceEditor);
    } catch {
        showToast(`No se ha podido abrir el tutorial. ${RESTART_HINT}`, 'error');
    }
});
el.btnNew.addEventListener('click', () => openComposer({ isNew: true }));
el.btnEmptyNew.addEventListener('click', () => openComposer({ isNew: true }));
el.btnOpenFile.addEventListener('click', pickDocument);
el.btnEmptyOpenFile.addEventListener('click', pickDocument);
el.inputLocalFile.addEventListener('change', async () => {
    const file = el.inputLocalFile.files[0];
    if (!file) return;
    try {
        await openDocument(file);
    } catch (err) {
        showToast(err.message, 'error');
    }
});

el.btnPosAfter.addEventListener('click', () => {
    state.insertPos = 'after';
    showInsertPos();
    renderSpread();
});

el.btnPosBefore.addEventListener('click', () => {
    state.insertPos = 'before';
    showInsertPos();
    renderSpread();
});

el.btnInsBlank.addEventListener('click', () => insertElement('blank'));
el.btnInsColbreak.addEventListener('click', () => insertElement('colbreak'));
el.btnInsPagebreak.addEventListener('click', () => insertElement('pagebreak'));
el.btnInsText.addEventListener('click', () => insertElement('text'));
el.textMargins.addEventListener('input', (ev) => {
    const input = ev.target;
    if (sizingWith !== input) {
        sizingWith = input;
        sizingUndoSaved = false;
    }
    if (input.value !== '' && input.validity.valid) updateSelectedText({ [input.dataset.side]: parseFloat(input.value) });
});
el.textMargins.addEventListener('change', (ev) => {
    const value = parseFloat(ev.target.value) || 0;
    if (sizingWith === ev.target) sizingWith = null;
    updateSelectedText({ [ev.target.dataset.side]: value });
});
el.btnLinkImages.addEventListener('click', () => linkImageFolder());
el.inputImageFolder.addEventListener('change', () => {
    const files = Array.from(el.inputImageFolder.files || []);
    if (files.length === 0) return;
    const name = (files[0].webkitRelativePath || '').split('/')[0] || 'carpeta';
    setImageFolder({ files, name });
    showToast(`Carpeta "${name}" enlazada.`, 'ok');
    if (openModalAfterLink) openImageModal();
});
el.btnInsImage.addEventListener('click', openImageModal);
el.btnCloseImage.addEventListener('click', closeImageModal);
el.btnCancelRepeat.addEventListener('click', () => answerRepeat?.(false));
el.btnApplyRepeat.addEventListener('click', () => answerRepeat?.(true));
el.repeatModal.addEventListener('click', (ev) => {
    if (ev.target === el.repeatModal) answerRepeat?.(false);
});
el.imageSearch.addEventListener('input', renderImageBrowser);
el.btnInsertImage.addEventListener('click', () => insertImage(chosenImage));
el.imageModal.addEventListener('keydown', (ev) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[ev.key];
    if (step && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.shiftKey) {
        ev.preventDefault();
        const next = shownImages[shownImages.findIndex((s) => s.image === chosenImage) + step];
        if (next) chooseImage(next.image);
        // El foco no se queda en otra miniatura: Intro inserta siempre la que se ve en grande
        if (ev.target.closest('.wy-image-card')) el.imageSearch.focus();
        return;
    }
    if (ev.key !== 'Enter' || ev.repeat) return;
    const card = ev.target.closest('.wy-image-card');
    if (ev.target.closest('button') && (!card || card.classList.contains('is-folder'))) return; // el botón hace lo suyo
    ev.preventDefault();
    const focused = card && shownImages.find((s) => s.card === card);
    if (focused || chosenImage) insertImage(focused ? focused.image : chosenImage);
    else if (el.imageSearch.value.trim()) el.imageFolders.querySelector('.wy-image-card')?.click(); // solo hay carpetas
});
el.imageModal.addEventListener('click', (ev) => {
    if (ev.target === el.imageModal) closeImageModal();
});
el.imgWidth.addEventListener('change', () => updateSelectedImage({ w: parseFloat(el.imgWidth.value) }));
el.imgHeight.addEventListener('change', () => updateSelectedImage({ h: parseFloat(el.imgHeight.value) }));
el.imgLeft.addEventListener('change', () => updateSelectedImage({ left: parseFloat(el.imgLeft.value) }));
el.imgAlign.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button');
    if (!btn) return;
    customAlignLine = btn.dataset.x ? -1 : state.selectedLineIdx;
    if (btn.dataset.x) updateSelectedImage({ x: Number(btn.dataset.x) });
    else updateToolbar();
});
el.imgLayer.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button');
    if (btn) updateSelectedImage({ layer: btn.dataset.layer });
});
for (const btn of document.querySelectorAll('[data-act="remove-selected"]')) btn.addEventListener('click', removeSelected);
const zoomToWidth = (percent) => {
    const image = parseImageLine(state.lines[state.selectedLineIdx]);
    return image ? (percent / 100) * Math.min(maxImageWidth(image), IMG_MAX_H_MM / visibleRatio(image)) : NaN;
};
for (const [range, apply] of [
    [el.imgWidthRange, (v) => updateSelectedImage({ w: v })],
    [el.imgHeightRange, (v) => updateSelectedImage({ h: v })],
    [el.imgZoomRange, (v) => updateSelectedImage({ w: zoomToWidth(v) })],
    [el.imgLeftRange, (v) => updateSelectedImage({ left: v })],
    [el.blankHeightRange, updateSelectedBlank],
    [el.textHeightRange, (v) => updateSelectedText({ h: v })],
    [el.textSizeRange, (v) => setTextStyle({ size: v })],
]) {
    let frame = 0;
    range.addEventListener('input', () => {
        if (sizingWith !== range) {
            sizingWith = range;
            sizingUndoSaved = false;
        }
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => apply(parseFloat(range.value)));
    });
    range.addEventListener('change', () => {
        cancelAnimationFrame(frame);
        apply(parseFloat(range.value));
        sizingWith = null;
        updateToolbar();
    });
}
function clearSelection() {
    customAlignLine = -1;
    state.alsoSelected = [];
    state.selectedLineIdx = -1;
    state.sheetKey = '';
    renderSpread();
    updateToolbar();
}

el.btnCrop.addEventListener('click', startCrop);
el.btnWide.addEventListener('click', toggleWide);
el.btnUncrop.addEventListener('click', () => setCrop(NO_CROP));
el.btnCropOk.addEventListener('click', applyCrop);
el.btnCropCancel.addEventListener('click', endCrop);
el.btnMoveUp.addEventListener('click', () => moveChosen(-1));
el.btnMoveDown.addEventListener('click', () => moveChosen(1));
el.zoomRange.addEventListener('input', () => {
    const r = el.viewport.getBoundingClientRect(); // acercar hacia el centro de lo que se ve
    setManualZoom(Number(el.zoomRange.value) / 100, r.left + r.width / 2, r.top + r.height / 2);
});
el.btnCloseImgPanel.addEventListener('click', clearSelection);
el.btnCloseBlankPanel.addEventListener('click', clearSelection);
el.btnCloseTextPanel.addEventListener('click', clearSelection);
el.textContent.addEventListener('focus', () => { // todo lo que se escribe de una vez se deshace en un paso
    sizingWith = el.textContent;
    sizingUndoSaved = false;
});
el.textContent.addEventListener('input', (ev) => {
    updateSelectedText({ text: el.textContent.value });
    if (ev.data === '@') askRef(true);
});
el.textContent.addEventListener('blur', () => { if (sizingWith === el.textContent) sizingWith = null; });
el.textHeight.addEventListener('change', () => updateSelectedText({ h: parseFloat(el.textHeight.value) }));
el.btnFitText.addEventListener('click', () => updateSelectedText({ h: textFitHeight(structure.parseTextLine(state.lines[state.selectedLineIdx]), columnWidthAt(state.selectedLineIdx)) }));
el.textSize.addEventListener('change', () => setTextStyle({ size: parseFloat(el.textSize.value) || undefined }));
el.btnResetTextSize.addEventListener('click', () => setTextStyle({ size: null }));
// Los botones de la letra no quitan el cursor del texto: se ve qué se está cambiando
for (const box of [el.textStyle, el.textColors]) box.addEventListener('mousedown', (ev) => { if (document.activeElement === el.textContent) ev.preventDefault(); });
el.textStyle.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button');
    if (!btn) return;
    const { style, align } = btn.dataset;
    if (style) setTextStyle({ [style]: btn.getAttribute('aria-pressed') !== 'true' });
    else updateSelectedText({ align });
});
el.textColors.addEventListener('click', (ev) => {
    const swatch = ev.target.closest('button');
    if (swatch) setTextStyle({ color: swatch.dataset.color });
});
el.textColor.addEventListener('input', () => { // mientras se busca el color, todo es un solo paso de Deshacer
    if (sizingWith !== el.textColor) {
        sizingWith = el.textColor;
        sizingUndoSaved = false;
    }
    setTextStyle({ color: el.textColor.value.slice(1).toUpperCase() });
});
el.textColor.addEventListener('change', () => { sizingWith = null; });
import('../selector-color.mjs').then(({ attachColorPicker }) => attachColorPicker(el.textColor));

el.btnCloseSongPanel.addEventListener('click', clearSelection);
el.blankHeight.addEventListener('change', () => updateSelectedBlank(parseFloat(el.blankHeight.value)));
el.toast.addEventListener('click', () => el.toast.classList.add('hidden'));
el.imgLock.addEventListener('click', () => updateSelectedImage({ lock: el.imgLock.getAttribute('aria-pressed') !== 'true' }));
el.btnDelMarker.addEventListener('click', () => {
    if (state.sheetKey && state.sheetMark) removeSheetMark(state.sheetKey, state.sheetMark);
    removeSelected();
});

el.fileName.addEventListener('focus', () => el.fileName.select());
el.fileName.addEventListener('blur', applyFileName);
el.fileName.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== 'Escape') return;
    ev.stopPropagation();
    if (ev.key === 'Escape') showFileName(state.currentFile);
    el.fileName.blur();
});

el.btnUndo.addEventListener('click', undo);
el.btnRedo.addEventListener('click', redo);
el.btnRefreshLyrics.addEventListener('click', refreshLyricsKeepingLayout);
el.btnSaveTex.addEventListener('click', () => saveDocument());
el.btnSaveAs.addEventListener('click', () => saveDocument(true));
el.btnSaveCompile.addEventListener('click', isWeb ? preparePrint : compileDocument);
if (isWeb) {
    el.btnPrint.addEventListener('click', openPrintDialog);
    el.btnCancelPrint.addEventListener('click', closePrint);
    el.btnClosePrint.addEventListener('click', closePrint);
}

el.btnJumpSong.addEventListener('click', () => openJumpModal());
el.btnCloseJump.addEventListener('click', () => el.jumpModal.classList.add('hidden'));
el.jumpModal.addEventListener('click', (ev) => {
    if (ev.target === el.jumpModal) el.jumpModal.classList.add('hidden');
});
el.jumpSearch.addEventListener('input', renderJumpResults);

el.btnShowLog.addEventListener('click', () => el.logModal.classList.remove('hidden'));
el.btnCloseLog.addEventListener('click', () => el.logModal.classList.add('hidden'));
el.logModal.addEventListener('click', (ev) => {
    if (ev.target === el.logModal) el.logModal.classList.add('hidden');
});

// Deseleccionar al pulsar en el fondo del visor
el.viewport.addEventListener('click', (ev) => {
    if (ev.target === el.viewport || ev.target === el.spread) {
        clearSelection();
    }
});

for (const range of [el.zoomRange, el.imgWidthRange, el.imgHeightRange, el.imgZoomRange, el.blankHeightRange, el.textHeightRange, el.textSizeRange]) range.addEventListener('input', () => paintRange(range));

window.addEventListener('resize', () => applyZoom());

document.addEventListener('keydown', (ev) => {
    const active = document.activeElement;
    if (isLoading()) {
        if ((ev.ctrlKey || ev.metaKey) && ['s', 'k', 'p'].includes(ev.key.toLowerCase())) ev.preventDefault();
        return;
    }
    // Deslizadores y casillas no son campos de texto: Ctrl+Z, Supr o las teclas de insertar siguen valiendo
    const inInput = isWritingField(active);
    if (answerRepeat) { // el aviso va encima del selector de imágenes
        if (ev.key === 'Escape') answerRepeat(false);
        else if (ev.key === 'Tab') { // el foco no sale de sus dos botones
            ev.preventDefault();
            (active === el.btnCancelRepeat ? el.btnApplyRepeat : el.btnCancelRepeat).focus();
        } else if ((ev.ctrlKey || ev.metaKey) && ['s', 'k', 'p'].includes(ev.key.toLowerCase())) ev.preventDefault();
        return;
    }
    if (composer || answerLyrics) { // con estas ventanas abiertas no valen los atajos del documento
        if (ev.key === 'Escape') {
            if (composer) closeComposer(true);
            else answerLyrics(false);
        } else if ((ev.ctrlKey || ev.metaKey) && ['s', 'k'].includes(ev.key.toLowerCase())) ev.preventDefault();
        return;
    }
    if (state.crop) {
        // Durante el recorte solo valen Intro (aplicar), Esc o Ctrl+Z (cancelar), guardar y el zoom
        const ctrl = ev.ctrlKey || ev.metaKey;
        if (ev.key === 'Enter' && !active?.closest('#img-crop-actions')) { ev.preventDefault(); applyCrop(); return; }
        if (ev.key === 'Escape' || (ctrl && ev.key.toLowerCase() === 'z')) { ev.preventDefault(); endCrop(); return; }
        if (ctrl && ev.key.toLowerCase() === 's') applyCrop();
        else if (!(ctrl ? ['+', '=', '-', '0'] : ['f', 'w']).includes(ev.key.toLowerCase())) return;
    }
    if ((ev.ctrlKey || ev.metaKey) && (ev.key === '+' || ev.key === '=')) {
        ev.preventDefault();
        setManualZoom(state.zoomScale + 0.14);
        return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key === '-') {
        ev.preventDefault();
        setManualZoom(state.zoomScale - 0.14);
        return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key === '0') {
        ev.preventDefault();
        state.zoomMode = 'fit';
        applyZoom();
        return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') {
        ev.preventDefault();
        if (inInput) document.activeElement.blur(); // aplicar el tamaño de imagen que se esté escribiendo
        saveDocument();
        return;
    }
    if (isWeb && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'p' && state.docId) {
        ev.preventDefault(); // la página se imprime por hojas A5, no como se ve en pantalla
        if (!el.printModal.classList.contains('hidden')) openPrintDialog();
        else if (!document.querySelector('.modal-backdrop:not(.hidden)')) preparePrint();
        return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        if (linkAsk) return;
        openJumpModal();
        return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ['z', 'y'].includes(ev.key.toLowerCase()) && !inInput) {
        ev.preventDefault();
        if (ev.shiftKey || ev.key.toLowerCase() === 'y') redo();
        else undo();
        return;
    }
    if (ev.key === 'Escape') {
        if (linkAsk) { closeLink(); el.textContent.focus(); return; }
        if (drag) { endDrag(); return; }
        if (!document.querySelector('.modal-backdrop:not(.hidden)') && (state.selectedLineIdx >= 0 || state.sheetKey)) clearSelection();
        el.jumpModal.classList.add('hidden');
        el.logModal.classList.add('hidden');
        closeImageModal();
        closeChordsModal();
        closePrint();
        return;
    }
    if (inInput || document.querySelector('.modal-backdrop:not(.hidden)')) return;
    if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && !ev.ctrlKey && !ev.metaKey && !isMultiple() && (isMovableLine(state.lines[state.selectedLineIdx]) || selectedFreePage() || (state.sheetKey && state.sheetMark))) {
        ev.preventDefault(); // con un elemento seleccionado, las flechas lo mueven en vez de desplazar la vista
        moveChosen(ev.key === 'ArrowUp' ? -1 : 1, ev.repeat);
        return;
    }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return; // p. ej. Ctrl+C no debe insertar un salto de columna
    if (active?.type === 'range' && ev.key.startsWith('Arrow')) return;
    if (ev.key === 'ArrowLeft') { ev.preventDefault(); prevSpread(); }
    else if (ev.key === 'ArrowRight') { ev.preventDefault(); nextSpread(); }
    else if (ev.key.toLowerCase() === 'b' && (state.selectedLineIdx >= 0 || state.sheetKey)) { ev.preventDefault(); insertElement('blank'); }
    else if (ev.key.toLowerCase() === 'c' && (state.selectedLineIdx >= 0 || state.sheetKey)) { ev.preventDefault(); insertElement('colbreak'); }
    else if (ev.key.toLowerCase() === 'p' && (state.selectedLineIdx >= 0 || state.sheetKey)) { ev.preventDefault(); insertElement('pagebreak'); }
    else if (ev.key.toLowerCase() === 't' && state.selectedLineIdx >= 0) { ev.preventDefault(); insertElement('text'); }
    else if (ev.key.toLowerCase() === 'd') { ev.preventDefault(); el.btnPosAfter.click(); }
    else if (ev.key.toLowerCase() === 'e') { ev.preventDefault(); el.btnPosBefore.click(); }
    else if (ev.key.toLowerCase() === 'a') { ev.preventDefault(); if (!ev.repeat) el.btnSongs.click(); } // desactivado, no hace nada
    else if (ev.key.toLowerCase() === 'n') { ev.preventDefault(); if (!ev.repeat) el.btnInsPage.click(); }
    else if (ev.key.toLowerCase() === 'f') { ev.preventDefault(); fitZoom('height'); }
    else if (ev.key.toLowerCase() === 'w') { ev.preventDefault(); fitZoom('width'); }
    else if (ev.key.toLowerCase() === 'm') { ev.preventDefault(); if (!ev.repeat) el.btnMarkers.click(); }
    else if (ev.key.toLowerCase() === 'i' && state.selectedLineIdx >= 0) { ev.preventDefault(); openImageModal(); }
    else if (ev.key.toLowerCase() === 'j') { ev.preventDefault(); if (!ev.repeat) joinWithPrevious(); }
    else if (ev.key.toLowerCase() === 's') { ev.preventDefault(); if (!ev.repeat) separateLine(state.selectedLineIdx); }
    else if ((ev.key === 'Delete' || ev.key === 'Backspace') && state.sheetKey) { ev.preventDefault(); if (state.sheetMark) removeSheetMark(state.sheetKey, state.sheetMark); }
    else if ((ev.key === 'Delete' || ev.key === 'Backspace') && state.selectedLineIdx >= 0 && isRemovableLine(state.lines[state.selectedLineIdx])) {
        ev.preventDefault();
        removeSelected();
    }
});

loadEditorStatus();
restoreImageFolder();
