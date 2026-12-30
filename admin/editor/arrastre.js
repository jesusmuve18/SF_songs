'use strict';

// Arrastrar y soltar saltos, líneas en blanco e imágenes

const DRAG_THRESHOLD_PX = 5;
const DRAG_FLIP_MS = 550;   // Tiempo sobre una flecha lateral para pasar de página
let drag = null;            // { item, startX, startY, active, x, y, target, ghost, dropLine, flipTimer }
let suppressClick = false;  // El click que sigue a un arrastre no debe seleccionar nada

function startDrag(ev, item) {
    if (ev.button !== 0 || state.crop || ev.target.closest('.wy-m-del, .wy-move')) return;
    drag = { item, startX: ev.clientX, startY: ev.clientY, active: false, target: null };
}

/** Última línea colocada antes de una columna dada (para poder soltar en una columna vacía). */
function lastLineBefore(pageNum, col) {
    const { free } = state.pages[pageNum - 1];
    for (let p = pageNum; p >= 1; p--) {
        const page = state.pages[p - 1];
        if (page.free !== free) return free ? free.line : -1; // no pasar de una página añadida a las de al lado
        if (page.kind !== 'songs') return -1;
        for (let c = p === pageNum ? col - 1 : 1; c >= 0; c--) {
            const items = page.cols[c];
            if (items.length) return items[items.length - 1].lineIdx;
        }
        if (page.banner || page.sectionTitle) return -1; // no salir del apartado
    }
    return -1;
}

/** Índice donde insertar para quedar encima de una línea. */
function indexBefore(line) {
    return slotBefore(state.lines, line);
}

/**
 * Hueco al que va un elemento al subirlo (dir = -1) o bajarlo (dir = 1) un puesto, o null si no puede.
 * Se saltan las líneas que no se ven (marcas internas, espacios descartados al empezar columna, fin de canción).
 */
function findMoveTarget(from, dir) {
    if (!isMovableLine(state.lines[from])) return null;
    for (let i = from + dir; i >= 0 && i < state.lines.length; i += dir) {
        const t = state.lines[i].trim();
        if (structure.isPageEnd(t) || !getManualMarkerType(t) && /^\\(?:begin|end|cabecera|clearpage)/.test(t)) return null; // límite de la sección
        if (state.lineToPage[i] === undefined || isSongEnd(t)) continue;
        if (dir === -1) return indexBefore(i);
        // Tras la última línea de una canción, seguir hasta después de su cierre
        return isSongEnd(state.lines[i + 1]) ? i + 2 : i + 1;
    }
    return null;
}

/** Mueve lo elegido un puesto: un elemento, una página añadida o una marca de las hojas de acordes. */
function moveChosen(dir, sameStep = false) {
    if (state.sheetKey && state.sheetMark) moveSheetMark(dir);
    else if (selectedFreePage()) movePage(dir, sameStep);
    else moveSelected(dir, sameStep);
}
function canMoveChosen(dir) {
    if (state.sheetKey && state.sheetMark) return sheetMarkTarget(dir) !== null;
    if (state.selectedLineIdx < 0 || isMultiple()) return false;
    return selectedFreePage() ? canMovePage(dir) : findMoveTarget(state.selectedLineIdx, dir) !== null;
}

function isMovableLine(line) {
    return getManualMarkerType(line) !== null;
}

/** sameStep: sigue el movimiento anterior (tecla mantenida) y se deshace junto con él. */
function moveSelected(dir, sameStep = false) {
    const to = findMoveTarget(state.selectedLineIdx, dir);
    if (to !== null) moveLine(state.selectedLineIdx, to, sameStep);
}

/** Flechas que aparecen sobre el elemento seleccionado. */
function buildMoveButtons(canMove = (dir) => findMoveTarget(state.selectedLineIdx, dir) !== null, move = moveSelected) {
    const box = document.createElement('div');
    box.className = 'wy-move';
    for (const [dir, icon, label] of [[-1, '↑', 'Subir (↑)'], [1, '↓', 'Bajar (↓)']]) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = icon;
        btn.title = label;
        btn.setAttribute('aria-label', label);
        btn.disabled = !canMove(dir);
        btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            move(dir);
        });
        box.appendChild(btn);
    }
    box.addEventListener('click', (ev) => ev.stopPropagation());
    return box;
}

/** Traduce la posición del ratón a un hueco entre líneas: { index, col, y } (y en px de página). */
function findDropTarget(x, y) {
    const pageEl = [el.pageLeft, el.pageRight].find((p) => {
        const r = p.getBoundingClientRect();
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
    const view = el.viewport.getBoundingClientRect();
    if (!pageEl || x < view.left || x > view.right || y < view.top || y > view.bottom) return null;
    const pageNum = state.spreadIndex * 2 + (pageEl === el.pageRight ? 1 : 0);
    const page = state.pages[pageNum - 1];
    if (!page || page.kind !== 'songs') return null;

    const colEls = Array.from(pageEl.querySelectorAll('.wy-col'));
    const c = colEls[1] && x >= (colEls[0].getBoundingClientRect().right + colEls[1].getBoundingClientRect().left) / 2 ? 1 : 0;
    const localY = (y - colEls[c].getBoundingClientRect().top) / state.zoomScale;
    const boxes = Array.from(colEls[c].querySelectorAll(':scope > .wy-item'), (node) => ({
        line: Number(node.dataset.line), top: node.offsetTop, bottom: node.offsetTop + node.offsetHeight,
    }));
    const next = boxes.find((b) => localY < (b.top + b.bottom) / 2);
    if (next) return { index: indexBefore(next.line), colEl: colEls[c], y: next.top };
    if (boxes.length) {
        const last = boxes[boxes.length - 1];
        return { index: last.line + 1, colEl: colEls[c], y: last.bottom };
    }
    const prevLine = lastLineBefore(pageNum, c);
    return prevLine === -1 ? null : { index: prevLine + 1, colEl: colEls[c], y: 0 };
}

function updateDropLine() {
    drag.target = findDropTarget(drag.x, drag.y);
    if (!drag.target) {
        drag.dropLine.remove();
        return;
    }
    drag.target.colEl.parentElement.parentElement.appendChild(drag.dropLine);
    drag.dropLine.style.left = `${drag.target.colEl.offsetLeft}px`;
    drag.dropLine.style.width = `${drag.target.colEl.offsetWidth}px`;
    drag.dropLine.style.top = `${drag.target.colEl.offsetTop + drag.target.y - 1.5}px`;
}

function updateDragFlip() {
    const over = [[el.btnPrevSpread, prevSpread], [el.btnNextSpread, nextSpread]].find(([btn]) => {
        const r = btn.getBoundingClientRect();
        return !btn.disabled && drag.x >= r.left && drag.x <= r.right && drag.y >= r.top && drag.y <= r.bottom;
    });
    if (!over) {
        clearInterval(drag.flipTimer);
        drag.flipTimer = null;
    } else if (!drag.flipTimer) {
        drag.flipTimer = setInterval(() => {
            over[1]();
            updateDropLine();
        }, DRAG_FLIP_MS);
    }
}

function endDrag() {
    if (!drag) return;
    clearInterval(drag.flipTimer);
    if (drag.ghost) drag.ghost.remove();
    if (drag.dropLine) drag.dropLine.remove();
    document.body.classList.remove('wy-dragging');
    drag = null;
}

function moveLine(from, to, sameStep = false) {
    if (to === from || to === from + 1) return; // se ha soltado donde estaba
    if (!sameStep) pushUndo();
    const type = getManualMarkerType(state.lines[from]);
    const line = ['colbreak', 'pagebreak'].includes(type) ? buildMarkerLine(type, to) : fitToColumn(state.lines[from], columnWidthAt(from), columnWidthAt(to)); // según dónde caiga
    state.lines.splice(from, 1);
    const at = to > from ? to - 1 : to;
    state.lines.splice(at, 0, line);
    state.selectedLineIdx = at;
    setDirty(true);
    repaginate(true);
    showLine(at);
}

/** Cambia de página solo si la línea ha quedado fuera de las dos que se ven. */
function showLine(lineIdx) {
    const page = state.lineToPage[lineIdx];
    if (page && Math.floor(page / 2) !== state.spreadIndex) goToPage(page);
}

window.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    drag.x = ev.clientX;
    drag.y = ev.clientY;
    if (!drag.active) {
        if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < DRAG_THRESHOLD_PX) return;
        drag.active = true;
        document.body.classList.add('wy-dragging');
        drag.dropLine = document.createElement('div');
        drag.dropLine.className = 'wy-drop-line';
        drag.ghost = document.createElement('div');
        drag.ghost.className = 'wy-drag-ghost';
        if (drag.item.kind === 'image') {
            const img = document.createElement('img');
            img.src = imageAssetUrl(drag.item.image.file);
            drag.ghost.appendChild(img);
        } else {
            drag.ghost.textContent = drag.item.kind === 'text' ? plainText(drag.item.block.text).trim().slice(0, 40) || 'Texto' : MARKERS[drag.item.marker].label;
        }
        document.body.appendChild(drag.ghost);
    }
    drag.ghost.style.transform = `translate(${drag.x + 14}px, ${drag.y + 10}px)`;
    updateDropLine();
    updateDragFlip();
});

window.addEventListener('pointerup', () => {
    if (!drag) return;
    const { active, target, item } = drag;
    endDrag();
    if (!active) return;
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
    if (target) moveLine(item.lineIdx, target.index);
});
window.addEventListener('pointercancel', endDrag);
window.addEventListener('blur', endDrag);
window.addEventListener('click', (ev) => {
    if (!suppressClick) return;
    suppressClick = false;
    ev.stopPropagation();
    ev.preventDefault();
}, true);

function removeLineAt(lineIdx) {
    if (lineIdx < 0 || lineIdx >= state.lines.length) return;
    const mark = REMOVED_SPACE[state.lines[lineIdx].trim()];
    pushUndo();
    if (mark) {
        state.lines[lineIdx] = mark;
        if (state.selectedLineIdx === lineIdx) state.selectedLineIdx = -1;
    } else {
        // Una página añadida se quita entera
        const last = structure.parsePageStart(state.lines[lineIdx]) ? freePageAround(lineIdx + 1).end : lineIdx;
        const count = last - lineIdx + 1;
        state.lines.splice(lineIdx, count);
        if (state.selectedLineIdx > last) state.selectedLineIdx -= count;
        else if (state.selectedLineIdx >= lineIdx) state.selectedLineIdx = -1;
    }
    setDirty(true);
    repaginate(true);
}

/** Devuelve a la canción un espacio borrado. */
function restoreLineAt(lineIdx) {
    const original = Object.keys(REMOVED_SPACE).find((line) => REMOVED_SPACE[line] === state.lines[lineIdx].trim());
    if (!original) return;
    pushUndo();
    state.lines[lineIdx] = original;
    setDirty(true);
    repaginate(true);
}

/** Saca el último estado de una pila y guarda el actual en la otra. */
function restoreFrom(source, target) {
    if (source.length === 0) return;
    target.push(snapshot());
    const saved = source.pop();
    state.lines = saved.lines;
    state.alsoSelected = [];
    state.selectedLineIdx = saved.selectedLineIdx;
    state.spreadIndex = saved.spreadIndex;
    setDirty(true);
    repaginate(true);
}

function undo() {
    restoreFrom(state.undoStack, state.redoStack);
}

function redo() {
    restoreFrom(state.redoStack, state.undoStack);
}
