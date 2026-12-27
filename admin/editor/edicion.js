'use strict';

// Inserta y borra saltos y líneas en blanco

function updateToolbar() {
    const hasSel = state.selectedLineIdx >= 0 && state.selectedLineIdx < state.lines.length;
    el.btnInsBlank.disabled = !hasSel;
    el.btnInsColbreak.disabled = !hasSel;
    el.btnInsPagebreak.disabled = !hasSel;
    el.btnInsImage.disabled = !hasSel;
    el.btnInsText.disabled = !hasSel;
    const selImage = hasSel ? parseImageLine(state.lines[state.selectedLineIdx]) : null;
    updateImagePanel(selImage);
    const blankHeight = hasSel ? parseBlankHeight(state.lines[state.selectedLineIdx]) : null;
    updateBlankPanel(blankHeight);
    const selText = hasSel ? structure.parseTextLine(state.lines[state.selectedLineIdx]) : null;
    updateTextPanel(selText);
    updateSongPanel(hasSel && !selImage && !selText && blankHeight === null ? selectedSlug() : '');
    el.btnMoveUp.disabled = !hasSel || findMoveTarget(state.selectedLineIdx, -1) === null;
    el.btnMoveDown.disabled = !hasSel || findMoveTarget(state.selectedLineIdx, 1) === null;
    el.btnUndo.disabled = state.undoStack.length === 0;
    el.btnRedo.disabled = state.redoStack.length === 0;

    if (!hasSel) {
        el.btnDelMarker.classList.add('hidden');
        el.selectionHint.textContent = state.currentFile ? 'Selecciona una línea para insertar' : '';
        return;
    }

    const raw = state.lines[state.selectedLineIdx] || '';
    const markerType = getManualMarkerType(raw);
    el.btnDelMarker.classList.toggle('hidden', !isRemovableLine(raw));

    let preview = '';
    if (selImage) {
        preview = `Imagen ${selImage.file}`;
    } else if (selText) {
        preview = `Texto ${selText.text.trim().replace(/\s+/g, ' ').slice(0, 34)}`;
    } else if (markerType) {
        preview = MARKERS[markerType].label;
    } else if (raw.trim().startsWith('\\cancion{')) {
        const a = readMacroArgs(raw.trim(), '\\cancion', 5);
        preview = a ? (a.length === 5 ? `${unescapeTex(a[1])}. ${unescapeTex(a[2])}` : `${unescapeTex(a[0])}. ${unescapeTex(a[1])}`) : 'Título';
    } else if (raw.trim().startsWith('\\lc{')) {
        preview = parseLcContent(raw.trim().slice(4, -1)).plainText || 'Línea con acordes';
    } else if (raw.trim().startsWith('\\lt{')) {
        preview = unescapeTex(raw.trim().slice(4, -1).replace(/\\text(?:bf|it)\{([^}]*)\}/g, '$1'));
    } else if (raw.trim() === '\\estrofa') {
        preview = 'Separación de estrofa';
    } else if (raw.trim() === '\\fincancion') {
        preview = 'Espacio de fin de canción';
    } else {
        preview = raw.trim().slice(0, 42);
    }

    const pg = state.lineToPage[state.selectedLineIdx];
    el.selectionHint.textContent = `Pág. ${pg || '?'} · ${preview}`;
}

function updateImagePanel(image) {
    el.imgPanel.classList.toggle('hidden', !image);
    if (!image) return;
    el.imgSizeFields.classList.toggle('hidden', Boolean(state.crop));
    el.imgCropActions.classList.toggle('hidden', !state.crop);
    el.btnUncrop.classList.toggle('hidden', !image.crop);
    const ratio = visibleRatio(image);
    const limitW = maxImageWidth(image);
    const maxW = image.lock ? Math.min(limitW, IMG_MAX_H_MM / ratio) : limitW;
    const maxH = image.lock ? Math.min(IMG_MAX_H_MM, limitW * ratio) : IMG_MAX_H_MM;
    el.imgName.textContent = image.file;
    el.imgName.title = image.file;
    el.imgWidth.value = String(image.w);
    el.imgHeight.value = String(image.h);
    el.imgWidthRange.max = maxW.toFixed(2);
    el.imgHeightRange.max = maxH.toFixed(2);
    // Mientras se arrastra un deslizador no se le cambia el valor: saltaría bajo el ratón
    if (sizingWith !== el.imgWidthRange) setRange(el.imgWidthRange, image.w);
    if (sizingWith !== el.imgHeightRange) setRange(el.imgHeightRange, image.h);
    // Con la proporción bloqueada basta un deslizador; al desbloquearla hay uno por dimensión
    const zoom = Math.round((image.w / maxW) * 100);
    if (sizingWith !== el.imgZoomRange) setRange(el.imgZoomRange, zoom);
    el.imgZoomValue.textContent = `${zoom} %`;
    el.imgZoomField.classList.toggle('hidden', !image.lock);
    el.imgWidthRange.classList.toggle('hidden', image.lock);
    el.imgHeightRange.classList.toggle('hidden', image.lock);
    el.imgWidth.max = String(limitW);
    el.btnWide.setAttribute('aria-pressed', String(image.wide));
    el.imgOverlap.classList.toggle('hidden', !state.overlaps.has(state.selectedLineIdx));
    el.imgLock.setAttribute('aria-pressed', String(image.lock));
    el.imgLock.title = image.lock ? 'Proporción bloqueada: pulsa para desbloquearla' : 'Proporción libre: pulsa para bloquearla';
    el.imgLock.firstElementChild.className = `ico ${image.lock ? 'i-lock' : 'i-unlock'}`;
}

function updateBlankPanel(height) {
    el.blankPanel.classList.toggle('hidden', height === null);
    if (height === null) return;
    el.blankHeight.value = String(height);
    if (sizingWith !== el.blankHeightRange) setRange(el.blankHeightRange, height);
}

function updateSelectedBlank(height) {
    const idx = state.selectedLineIdx;
    if (parseBlankHeight(state.lines[idx]) === null) return;
    const line = Number.isFinite(height)
        ? buildBlankLine(Number(clampNum(height, BLANK_MIN_MM, BLANK_MAX_MM).toFixed(2)))
        : state.lines[idx];
    if (line === state.lines[idx]) {
        updateToolbar(); // devolver al campo el valor válido
        return;
    }
    replaceWhileSizing(idx, line);
}

const textHeights = new Map(); // alto que pide cada texto ya medido

/** Da a un texto de la página el aspecto elegido. */
function styleTextBody(node, { size, bold, italic, align, color }) {
    const px = size * PX_PER_TEXPT;
    node.style.fontSize = `${px.toFixed(3)}px`;
    node.style.lineHeight = `${(px * structure.TEXT_LEADING).toFixed(3)}px`;
    node.style.fontWeight = bold ? '700' : '400';
    node.style.fontVariationSettings = `'opsz' ${Math.min(40, Math.max(9, size))}`; // LaTeX elige la variante óptica por el tamaño
    node.style.fontStyle = italic ? 'italic' : 'normal';
    node.style.textAlign = align;
    if (color) node.style.color = state.isBn ? `rgb(${Array(3).fill(Math.round(structure.textGray(color) * 255)).join(', ')})` : `#${color}`;
}

/** Alto (mm) que ocupa un texto en la columna. */
function textFitHeight(block) {
    const key = [block.size, block.bold, block.italic, block.text].join('|');
    const known = textHeights.get(key);
    if (known) return known;
    const probe = document.createElement('div');
    probe.className = 'wy-text-body wy-text-probe';
    probe.style.width = `${IMG_MAX_W_MM * PX_PER_MM}px`;
    styleTextBody(probe, block);
    probe.textContent = block.text.trimEnd() || ' ';
    document.body.append(probe);
    const rows = Math.max(1, Math.round(probe.getBoundingClientRect().height / parseFloat(probe.style.lineHeight)));
    probe.remove();
    const height = Math.ceil(rows * block.size * structure.TEXT_LEADING * PX_PER_TEXPT / PX_PER_MM * 100) / 100;
    if (document.fonts.check('400 11px DMSansPrint')) { // sin la letra cargada, la medida no vale para luego
        if (textHeights.size > 500) textHeights.clear();
        textHeights.set(key, height);
    }
    return height;
}

function updateTextPanel(block) {
    el.textPanel.classList.toggle('hidden', !block);
    if (!block) return;
    if (el.textContent.value !== block.text) el.textContent.value = block.text;
    el.textHeight.value = String(block.h);
    if (sizingWith !== el.textHeightRange) setRange(el.textHeightRange, block.h);
    el.textSize.value = String(block.size);
    el.btnResetTextSize.classList.toggle('hidden', block.size === structure.TEXT_BLOCK_STYLE.size);
    if (sizingWith !== el.textSizeRange) setRange(el.textSizeRange, block.size);
    for (const btn of el.textStyle.children) {
        const { style, align } = btn.dataset;
        btn.setAttribute('aria-pressed', String(style ? block[style] : block.align === align));
    }
    for (const swatch of el.textColors.children) swatch.classList.toggle('active', swatch.dataset.color === block.color);
    if (sizingWith !== el.textColor) el.textColor.value = `#${(block.color || el.textColor.dataset.base).toLowerCase()}`;
    const fit = textFitHeight(block);
    el.textWarning.classList.toggle('hidden', fit <= block.h + 0.05);
    el.btnFitText.classList.toggle('hidden', Math.abs(fit - block.h) < 0.05 || fit > TEXT_MAX_MM);
}

/**
 * Cambia el texto, el alto o el aspecto del bloque elegido. El alto crece con lo que ocupa el texto y, si iba justo,
 * también mengua.
 */
function updateSelectedText({ h, ...changes }) {
    const idx = state.selectedLineIdx;
    const cur = structure.parseTextLine(state.lines[idx]);
    if (!cur) return;
    const next = structure.parseTextLine(structure.buildTextLine({ ...cur, ...changes })); // con los valores ya revisados
    const [before, fit] = [textFitHeight(cur), textFitHeight(next)];
    if (fit !== before) next.h = Math.min(TEXT_MAX_MM, Math.abs(cur.h - before) < 0.05 ? fit : Math.max(cur.h, fit));
    if (Number.isFinite(h)) next.h = clampNum(h, TEXT_MIN_MM, TEXT_MAX_MM);
    const line = structure.buildTextLine(next);
    if (line === state.lines[idx]) updateToolbar(); // devolver al campo el valor válido
    else replaceWhileSizing(idx, line);
}

/** Pinta el tramo recorrido de un deslizador (el CSS lo lee de --fill). */
function paintRange(range) {
    const min = Number(range.min);
    range.style.setProperty('--fill', String((Number(range.value) - min) / (Number(range.max) - min)));
}

function setRange(range, value) {
    range.value = String(value);
    paintRange(range);
}

function setDirty(flag) {
    state.dirty = flag;
    el.dirtyPill.classList.toggle('hidden', !flag);
}

function snapshot() {
    return {
        lines: state.lines.slice(),
        selectedLineIdx: state.selectedLineIdx,
        spreadIndex: state.spreadIndex,
    };
}

function pushUndo() {
    state.undoStack.push(snapshot());
    if (state.undoStack.length > 60) state.undoStack.shift();
    state.redoStack = []; // un cambio nuevo descarta lo que se podía rehacer
}

/** Textos y portada del cantoral: están al principio del documento. */
function readTexts() {
    const head = state.lines.slice(0, state.lines.indexOf('\\begin{document}') + 260);
    state.texts = structure.readOptions(head.join('\n')) || { titulo: 'Cantoral', edicion: '', presentacion: '' };
    state.cover = structure.readCover(head);
}

function repaginate(keepSpread = true) {
    const res = paginateDocument(state.lines, state.metrics);
    state.pages = res.pages;
    state.songs = res.songs;
    state.sectionPages = res.sectionPages;
    for (const key of ['index', 'orderIndex', 'firstLines', 'albums', 'chords']) el.quickJumps.querySelector(`[data-jump="${key}"]`).classList.toggle('hidden', !res.sectionPages[key]);
    readTexts();
    state.lineToMulticol = res.lineToMulticol;
    state.lineToPage = res.lineToPage;
    state.overlaps = findOverlaps(res.pages);
    state.chordColor = res.chordColor;
    showBnState(state.lines.includes('% [sf:bn]'));
    el.fileName.title = `Cambiar el nombre · ${res.totalManual} ajuste${res.totalManual === 1 ? '' : 's'} de maquetación`;

    if (!keepSpread) {
        const urlPage = Number(new URLSearchParams(location.search).get('page'));
        if (urlPage >= 1 && urlPage <= state.pages.length) {
            goToPage(urlPage);
        } else {
            // Abrir por defecto en el inicio de las canciones (pág. 10-11) para empezar a editar rápido
            goToPage(state.sectionPages.songs || 1);
        }
    } else {
        renderSpread();
    }
    updateToolbar();
    const indexText = res.indexText;
    if (indexText !== null && indexText !== askedIndexText) {
        askedIndexText = indexText; // una vez por cada cambio, por si la medición falla
        loadMetrics();
    }
}

let askedIndexText = null;
let metricsRequest = 0;
let isMeasuring = false;

/** Pide a LuaLaTeX las medidas reales de las líneas y vuelve a repartir las columnas con ellas. */
async function loadMetrics() {
    const id = ++metricsRequest;
    if (!state.hasLualatex || practice) return; // las del cantoral de prácticas las pide startPractice()
    isMeasuring = true;
    try {
        const data = await editorApi('metrics', { id: state.docId, content: state.lines.join('\n') });
        await document.fonts.load('400 11px DMSansPrint').catch(() => {}); // para contar los renglones del índice
        if (id !== metricsRequest) return;
        const anchorLine = state.selectedLineIdx >= 0 ? state.selectedLineIdx : firstVisibleLine();
        // Se conservan las de antes: hacen falta si se deshace un cambio de canciones
        state.metrics = { ...data, lines: { ...state.metrics?.lines, ...data.lines } };
        repaginate(true);
        if (state.lineToPage[anchorLine]) goToPage(state.lineToPage[anchorLine]);
    } catch {
        if (id === metricsRequest) showToast(isWeb ? 'No se han podido leer las medidas de las canciones: el reparto en páginas es aproximado.' : 'No se han podido medir las líneas con LuaLaTeX: la vista es aproximada.', 'error');
    } finally {
        if (id === metricsRequest) isMeasuring = false;
    }
}

function firstVisibleLine() {
    const item = el.spread.querySelector('.wy-item');
    return item ? Number(item.dataset.line) : -1;
}

/** Línea LaTeX de un salto manual; el de página cierra y reabre el entorno de columnas activo en refLine. */
function buildMarkerLine(type, refLine) {
    const mc = state.lineToMulticol[refLine] || '\\begin{multicols*}{2}\\fontsize{8.7}{9.9}\\selectfont';
    const endMc = mc.includes('\\begin{multicols*}') ? '\\end{multicols*}' : '\\end{multicols}';
    if (type === 'blank') return buildBlankLine();
    if (type === 'text') {
        const block = { ...structure.TEXT_BLOCK_STYLE, text: '' };
        return structure.buildTextLine({ ...block, h: textFitHeight(block) });
    }
    if (type === 'colbreak') return `\\columnbreak ${MARKERS.colbreak.tag}`;
    return `${endMc}\\clearpage${mc} ${MARKERS.pagebreak.tag}`;
}

function insertElement(type) {
    if (state.selectedLineIdx < 0) return;
    const latexLine = buildMarkerLine(type, state.selectedLineIdx);

    pushUndo();
    const insertAt = state.insertPos === 'before' ? state.selectedLineIdx : state.selectedLineIdx + 1;
    state.lines.splice(insertAt, 0, latexLine);
    const hasPanel = type === 'blank' || type === 'text';
    if (hasPanel) state.selectedLineIdx = insertAt; // abre su panel para ajustarlo
    else if (state.insertPos === 'before') state.selectedLineIdx = insertAt + 1;
    setDirty(true);
    repaginate(true);
    if (hasPanel) showLine(insertAt);
    if (type === 'text') el.textContent.focus();
}
