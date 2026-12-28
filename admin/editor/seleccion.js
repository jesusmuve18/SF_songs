'use strict';

// Elegir varios elementos con Ctrl, y copiar, cortar y pegar

/** Líneas elegidas, en su orden. Con varias, state.selectedLineIdx es la última que se ha pulsado. */
function selectedLines() {
    const main = state.selectedLineIdx;
    if (main < 0) return [];
    return state.alsoSelected.includes(main) ? state.alsoSelected.slice().sort((a, b) => a - b) : [main];
}
const isMultiple = () => selectedLines().length > 1;

/** Con Ctrl solo se juntan elementos insertados: ni versos ni páginas añadidas. */
const canJoin = (line) => isMovableLine(state.lines[line]);

/** Añade o quita un elemento de los elegidos. */
function toggleSelected(line) {
    const lines = selectedLines().filter(canJoin);
    state.alsoSelected = lines.includes(line) ? lines.filter((l) => l !== line) : [...lines, line];
    state.selectedLineIdx = state.alsoSelected.at(-1) ?? -1;
    renderSpread();
    updateToolbar();
}

function updateMultiPanel() {
    const count = selectedLines().length;
    el.multiPanel.classList.toggle('hidden', count < 2);
    el.multiCount.textContent = `${count} elementos`;
    const canCopy = Boolean(selectedFreePage()) || selectedLines().some(canJoin);
    el.btnCopy.disabled = !canCopy;
    el.btnCut.disabled = !canCopy;
    el.btnPaste.disabled = !state.clip;
}

/**
 * Lo copiado: { items: [{ line, width }], page, docId, files, text }. `page`: es una página añadida entera; `files`, sus
 * imágenes, por si se pega en otro cantoral; `text`, lo que se deja en el portapapeles, para saber si luego se copia otra cosa.
 */
function readSelection() {
    const free = selectedFreePage();
    const from = free ? state.lines.slice(free.start + 1, free.end).map((_, i) => free.start + 1 + i) : selectedLines();
    const items = from.filter(canJoin).map((at) => ({ line: state.lines[at], width: columnWidthAt(at) }));
    if (!free && items.length === 0) return null;
    const files = new Map(items.map(({ line }) => parseImageLine(line)?.file).filter(Boolean)
        .map((file) => [file, fetch(imageAssetUrl(file)).then((res) => (res.ok ? res.blob() : null)).catch(() => null)]));
    const texts = items.map(({ line }) => structure.parseTextLine(line)).filter(Boolean).map(({ text }) => plainText(text));
    return { items, page: free && { isClean: free.isClean, isSingle: free.isSingle }, docId: state.docId, files, text: texts.join('\n\n').trim() || 'Copiado del cantoral' };
}

/** Copia lo elegido. `data` es el portapapeles, si se ha pedido con el teclado. */
function copySelected(data = null) {
    const clip = readSelection();
    if (!clip) return false;
    state.clip = clip;
    if (data) data.setData('text/plain', clip.text);
    else (navigator.clipboard?.writeText(clip.text) || Promise.reject(new Error())).catch(() => { clip.text = null; });
    updateMultiPanel();
    showToast(`${clip.page ? 'Página copiada' : clip.items.length === 1 ? 'Copiado' : `${clip.items.length} elementos copiados`}. Pega con Ctrl+V.`, 'ok');
    return true;
}

function cutSelected(data = null) {
    if (copySelected(data)) removeSelected();
}

function removeSelected() {
    const lines = selectedLines().filter((line) => isRemovableLine(state.lines[line]));
    if (lines.length < 2) {
        if (lines.length === 1) removeLineAt(lines[0]);
        return;
    }
    pushUndo();
    for (const line of lines.reverse()) state.lines.splice(line, 1);
    state.selectedLineIdx = -1;
    setDirty(true);
    repaginate(true);
}

/** Dónde va una página pegada: junto a la añadida en la que se está o a la línea elegida; si no, tras lo que se ve. */
function pageSlot() {
    const page = selectedFreePage() || (state.selectedLineIdx >= 0 && freePageAround(state.selectedLineIdx));
    if (page) return { at: state.insertPos === 'before' ? page.start : page.end + 1, isInline: page.isInline };
    return pageSpots().at(-1).slot;
}

/** Nombre de las imágenes copiadas en este cantoral: si vienen de otro, se añaden. */
async function bringImages({ docId, files }) {
    const names = new Map();
    if (docId === state.docId) return names;
    for (const [file, loading] of files) {
        const blob = await loading;
        if (!blob) throw new Error(`No se ha podido copiar la imagen ${file}.`);
        names.set(file, (await editorApi(`image?id=${state.docId}&name=${encodeURIComponent(file)}`, blob)).file);
    }
    return names;
}

let isPasting = false;

async function pasteClip() {
    const { clip, docId } = state;
    if (!clip || isPasting) return;
    if (!clip.page && state.selectedLineIdx < 0) {
        showToast('Selecciona antes la línea o la página donde quieres pegarlo.', 'error');
        return;
    }
    const turn = practiceTurn;
    isPasting = true;
    try {
        const names = await bringImages(clip);
        if (turn !== practiceTurn || docId !== state.docId || (!clip.page && state.selectedLineIdx < 0)) return;
        const before = state.insertPos === 'before';
        if (isMultiple()) state.selectedLineIdx = selectedLines().at(before ? 0 : -1);
        const slot = clip.page ? pageSlot() : { at: insertIndex() };
        if (!slot) {
            showToast('Aquí no se puede poner una página. Prueba en otra.', 'error');
            return;
        }
        const page = clip.page && { ...clip.page, isInline: slot.isInline };
        const targets = refTargets();
        const lines = clip.items.map(({ line, width }) => {
            const type = getManualMarkerType(line);
            if (type === 'colbreak' || type === 'pagebreak') return page ? structure.pageBreaks(page)[type] : buildMarkerLine(type, slot.at);
            const image = parseImageLine(line);
            const own = image && names.has(image.file) ? buildImageLine({ ...image, file: names.get(image.file) }) : line;
            return fitToColumn(structure.relabelRefs(own, targets), width, page ? width : columnWidthAt(slot.at));
        });
        const [start, end] = page ? structure.pageEdges(page) : [];
        putLines(slot.at, page ? [start, ...lines, end] : lines, Boolean(page));
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        isPasting = false;
    }
}

/** Inserta unas líneas y las deja elegidas. */
function putLines(at, lines, isPage = false) {
    pushUndo();
    state.lines.splice(at, 0, ...lines);
    state.selectedLineIdx = isPage ? at : at + lines.length - 1;
    state.alsoSelected = isPage ? [] : lines.map((_, i) => at + i);
    setDirty(true);
    repaginate(true);
    showLine(state.selectedLineIdx);
}

/** Un texto copiado de otro programa entra como bloque de texto. */
function pasteText(text) {
    if (state.selectedLineIdx < 0 || !text.trim()) return;
    if (isMultiple()) state.selectedLineIdx = selectedLines().at(-1);
    const at = insertIndex();
    const block = structure.parseTextLine(structure.buildTextLine({ ...structure.TEXT_BLOCK_STYLE, h: TEXT_MIN_MM, text: text.trim() }));
    putLines(at, [structure.buildTextLine({ ...block, h: Math.min(TEXT_MAX_MM, textFitHeight(block, columnWidthAt(at))) })]);
}

/** Si copiar y pegar son para el cantoral, y no para un campo o una ventana. */
function isForBook() {
    const active = document.activeElement;
    const inField = ['INPUT', 'TEXTAREA', 'SELECT'].includes(active?.tagName) && !['range', 'checkbox'].includes(active.type);
    return state.docId && !inField && !state.crop && !composer && !document.querySelector('.modal-backdrop:not(.hidden)');
}

document.addEventListener('copy', (ev) => {
    if (isForBook() && copySelected(ev.clipboardData)) ev.preventDefault();
});
document.addEventListener('cut', (ev) => {
    if (!isForBook() || !readSelection()) return;
    cutSelected(ev.clipboardData);
    ev.preventDefault();
});
document.addEventListener('paste', (ev) => {
    if (!isForBook()) return;
    ev.preventDefault();
    const text = ev.clipboardData.getData('text/plain');
    const isOwn = state.clip && (state.clip.text === null || state.clip.text === text.replace(/\r\n/g, '\n'));
    if (isOwn || !text) pasteClip();
    else pasteText(text);
});
el.btnCopy.addEventListener('click', () => copySelected());
el.btnCut.addEventListener('click', () => cutSelected());
el.btnPaste.addEventListener('click', () => pasteClip());
el.btnCopyMulti.addEventListener('click', () => copySelected());
el.btnRemoveMulti.addEventListener('click', removeSelected);
el.btnCloseMulti.addEventListener('click', () => clearSelection());
