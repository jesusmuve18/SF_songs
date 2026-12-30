'use strict';

// Páginas añadidas: en blanco, en cualquier sitio del cantoral, para poner textos e imágenes (pageEdges() en
// estructura-cantoral.mjs dice con qué líneas se escriben)

/** Página añadida que rodea al hueco de delante de una línea: { start, end, isInline, isClean, isSingle }, o null. */
function freePageAround(at) {
    for (let i = at - 1; i >= 0; i--) {
        const line = state.lines[i];
        if (structure.isPageEnd(line) || line.startsWith('\\cancion{')) return null;
        const page = structure.parsePageStart(line);
        if (page) return { start: i, end: state.lines.findIndex((l, n) => n > i && structure.isPageEnd(l)), ...page };
    }
    return null;
}

/** La página añadida seleccionada, o null. */
const selectedFreePage = () => (structure?.parsePageStart(state.lines[state.selectedLineIdx] || '') ? freePageAround(state.selectedLineIdx + 1) : null);

/** Tamaño y columnas de las canciones de ese sitio (letra-cantoral.mjs). */
const lookAt = (at) => structure.readLook(state.lineToMulticol[at - 1] || '') || structure.USUAL_LOOK;
/** Si en el hueco de delante de una línea hay una sola columna, en una página añadida o entre las canciones. */
function isSingleAt(at) {
    const page = freePageAround(at);
    return page ? page.isSingle : lookAt(at).cols === 1;
}
/** Ancho (mm) de la columna en la que está el hueco de delante de una línea. */
const columnWidthAt = (at) => (isSingleAt(at) ? IMG_MAX_WIDE_MM : IMG_MAX_W_MM);

/**
 * Un texto o una imagen que pasa a una columna de otro ancho. Con `isFilling`, la imagen que llenaba la suya llena
 * también la nueva; si no, solo encoge cuando no cabe.
 */
function fitToColumn(line, oldWidth, width, isFilling = false) {
    if (oldWidth === width) return line;
    const text = structure.parseTextLine(line);
    if (text) return structure.buildTextLine(fitText(text, text, oldWidth, width));
    const image = parseImageLine(line);
    if (!image || (image.wide && width === IMG_MAX_W_MM)) return line;
    const wasFull = image.w > (image.wide ? IMG_MAX_WIDE_MM : oldWidth) - 0.5;
    const scale = Math.min(isFilling && wasFull ? Infinity : 1, width / image.w, IMG_MAX_H_MM / image.h);
    return buildImageLine({ ...image, w: image.w * scale, h: image.h * scale, wide: false });
}

/** Qué líneas son de una página añadida, con las que la abren y la cierran. */
function freePageMask(lines) {
    let isInside = false;
    return lines.map((line) => {
        if (structure.parsePageStart(line)) isInside = true;
        const isFree = isInside;
        if (structure.isPageEnd(line)) isInside = false;
        return isFree;
    });
}

/** Sitios donde se puede añadir una página, según lo que se está viendo: [{ label, slot }], con slot null si ahí no cabe. */
function pageSpots() {
    const [left, right] = [state.pages[state.spreadIndex * 2 - 1], state.pages[state.spreadIndex * 2]];
    const last = right || left;
    const end = { at: state.lines.lastIndexOf('\\end{document}'), isInline: false };
    const spots = [];
    if (left) spots.push({ label: `Antes de la ${left.pageNum}`, slot: left.slot });
    if (left && right) spots.push({ label: `Entre la ${left.pageNum} y la ${right.pageNum}`, slot: right.slot });
    spots.push({ label: last.kind === 'cover' ? 'Después de la portada' : `Después de la ${last.pageNum}`, slot: last.pageNum === state.pages.length ? end : state.pages[last.pageNum].slot });

    const line = state.selectedLineIdx;
    if (state.lineToPage[line] && !selectedFreePage() && !freePageAround(line)) {
        const isBefore = state.insertPos === 'before';
        const at = isBefore ? indexBefore(line) : isSongEnd(state.lines[line + 1]) ? line + 2 : line + 1;
        spots.push({ label: `${isBefore ? 'Encima' : 'Debajo'} de la línea elegida`, slot: { at, isInline: true } });
    }
    return spots;
}

function insertPage({ at, isInline }) {
    pushUndo();
    state.lines.splice(at, 0, ...structure.pageEdges({ isInline, isClean: false, look: lookAt(at) }));
    state.selectedLineIdx = at; // elegida, lo que se inserte va dentro
    setDirty(true);
    repaginate(true);
    showLine(at);
}

function openPageMenu(isOpen) {
    el.pageMenu.classList.toggle('hidden', !isOpen);
    el.btnInsPage.setAttribute('aria-expanded', String(isOpen));
    if (!isOpen) return;
    el.pageMenu.replaceChildren(...pageSpots().map(({ label, slot }) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'menuitem');
        btn.textContent = label;
        btn.disabled = !slot;
        if (!slot) btn.title = 'Aquí no se puede partir';
        btn.addEventListener('click', () => {
            openPageMenu(false);
            insertPage(slot);
        });
        return btn;
    }));
    el.pageMenu.querySelector('button:enabled')?.focus();
}

function updatePagePanel(page) {
    el.pagePanel.classList.toggle('hidden', !page);
    if (!page) return;
    el.chkPageHeader.checked = !page.isClean;
    for (const btn of el.pageColumns.children) {
        const isActive = (btn.dataset.columns === '1') === page.isSingle;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', String(isActive));
    }
}

el.btnInsPage.addEventListener('click', () => openPageMenu(el.pageMenu.classList.contains('hidden')));
document.addEventListener('pointerdown', (ev) => {
    if (!ev.target.closest('.wy-ins-page')) openPageMenu(false);
});
el.pageMenu.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey) return;
    const items = [...el.pageMenu.querySelectorAll('button:enabled')];
    const step = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
    if (ev.key !== 'Tab') ev.stopPropagation(); // que las teclas no lleguen a los atajos del documento
    if (step) {
        ev.preventDefault();
        items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
    } else if (ev.key === 'Escape' || ev.key === 'Tab') {
        openPageMenu(false);
        el.btnInsPage.focus();
    }
});
/** Cambia la página seleccionada: { isClean, isSingle }. Al pasar a una columna, los saltos de columna sobran. */
function changeFreePage(changes) {
    const page = selectedFreePage();
    if (!page) return;
    const next = { ...page, ...changes };
    const [oldWidth, width] = [page, next].map(({ isSingle }) => (isSingle ? IMG_MAX_WIDE_MM : IMG_MAX_W_MM));
    const [start, end] = structure.pageEdges({ ...next, look: lookAt(page.start) });
    const inside = state.lines.slice(page.start + 1, page.end)
        .filter((line) => !next.isSingle || getManualMarkerType(line) !== 'colbreak')
        .map((line) => (getManualMarkerType(line) === 'pagebreak' ? structure.pageBreaks(next).pagebreak : fitToColumn(line, oldWidth, width, true)));
    pushUndo();
    state.lines.splice(page.start, page.end - page.start + 1, start, ...inside, end);
    setDirty(true);
    repaginate(true);
}

el.chkPageHeader.addEventListener('change', () => changeFreePage({ isClean: !el.chkPageHeader.checked }));
el.pageColumns.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button:not(.active)');
    if (btn) changeFreePage({ isSingle: btn.dataset.columns === '1' });
});
el.btnRemovePage.addEventListener('click', () => removeLineAt(state.selectedLineIdx));
el.btnClosePagePanel.addEventListener('click', () => clearSelection());
