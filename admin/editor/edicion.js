'use strict';

// Inserta y borra saltos y líneas en blanco

function updateToolbar() {
    const hasSel = state.selectedLineIdx >= 0 && state.selectedLineIdx < state.lines.length;
    if (hasSel) state.sheetKey = '';
    const sheets = updateSheetsPanel();
    el.btnInsBlank.disabled = !hasSel && !sheets;
    el.btnInsColbreak.disabled = sheets ? sheets.c !== 2 : !hasSel || isSingleAt(insertIndex());
    el.btnInsPagebreak.disabled = !hasSel && !sheets;
    el.btnInsImage.disabled = !hasSel;
    el.btnInsText.disabled = !hasSel;
    const isSeveral = isMultiple(); // con varios, ninguno de los paneles de uno
    updateMultiPanel();
    const selImage = hasSel && !isSeveral ? parseImageLine(state.lines[state.selectedLineIdx]) : null;
    updateImagePanel(selImage);
    const blankHeight = hasSel && !isSeveral ? parseBlankHeight(state.lines[state.selectedLineIdx]) : null;
    updateBlankPanel(blankHeight);
    const selText = hasSel && !isSeveral ? structure.parseTextLine(state.lines[state.selectedLineIdx]) : null;
    updateTextPanel(selText);
    const selPage = selectedFreePage();
    updatePagePanel(selPage);
    updateSongPanel(hasSel && !isSeveral && !selImage && !selText && blankHeight === null && !selPage && !freePageAround(state.selectedLineIdx) ? selectedSlug() : '');
    for (const [btn, dir] of [[el.btnMoveUp, -1], [el.btnMoveDown, 1]]) btn.disabled = !canMoveChosen(dir);
    el.btnUndo.disabled = state.undoStack.length === 0;
    el.btnRedo.disabled = state.redoStack.length === 0;

    if (!hasSel) {
        el.btnDelMarker.classList.toggle('hidden', !(sheets && state.sheetMark));
        el.selectionHint.textContent = sheets ? sheetsHint() : state.currentFile ? 'Selecciona una línea para insertar' : '';
        return;
    }

    const raw = state.lines[state.selectedLineIdx] || '';
    const markerType = getManualMarkerType(raw);
    el.btnDelMarker.classList.toggle('hidden', !isRemovableLine(raw));

    let preview = '';
    if (isSeveral) {
        el.selectionHint.textContent = `${selectedLines().length} elementos seleccionados`;
        return;
    }
    if (selPage) {
        preview = 'Página añadida';
    } else if (selImage) {
        preview = `Imagen ${selImage.file}`;
    } else if (selText) {
        preview = `Texto ${plainText(selText.text).trim().replace(/\s+/g, ' ').slice(0, 34)}`;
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
    el.btnWide.classList.toggle('hidden', isSingleAt(state.selectedLineIdx)); // ya ocupa todo el ancho
    el.btnWide.setAttribute('aria-pressed', String(image.wide));
    const room = limitW - image.w; // hueco que se reparte a los lados
    const isStuck = room < 0.1;
    const isCustom = !isStuck && (![0, 0.5, 1].includes(image.x) || customAlignLine === state.selectedLineIdx);
    el.imgAlign.title = isStuck ? 'Ocupa todo el ancho: hazla más pequeña para poder moverla' : '';
    for (const btn of el.imgAlign.children) {
        btn.disabled = isStuck;
        btn.setAttribute('aria-pressed', String(btn.dataset.x ? !isCustom && Number(btn.dataset.x) === image.x : isCustom));
    }
    for (const btn of el.imgLayer.children) btn.setAttribute('aria-pressed', String(btn.dataset.layer === image.layer));
    el.imgLeftField.classList.toggle('hidden', !isCustom);
    el.imgLeft.value = (image.x * room).toFixed(1);
    el.imgLeft.max = el.imgLeftRange.max = Math.max(room, 0).toFixed(1);
    if (sizingWith !== el.imgLeftRange) setRange(el.imgLeftRange, image.x * room);
    el.imgOverlap.classList.toggle('hidden', !state.overlaps.has(state.selectedLineIdx));
    el.imgOverlap.textContent = image.layer ? 'Se sale por abajo de la página: súbela o hazla más pequeña.' : 'Pisa contenido de la otra columna. Hazla más pequeña o mueve ese contenido con un salto.';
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

/** Letra de un texto de la página, o de una parte: solo lo que se diga. */
function styleRun(node, { size, bold, italic, color }) {
    if (size) {
        const px = size * PX_PER_TEXPT;
        node.style.fontSize = `${px.toFixed(3)}px`;
        node.style.lineHeight = `${(px * structure.TEXT_LEADING).toFixed(3)}px`;
        node.style.fontVariationSettings = `'opsz' ${Math.min(40, Math.max(9, size))}`; // LaTeX elige la variante óptica por el tamaño
    }
    if (bold !== undefined) node.style.fontWeight = bold ? '700' : '400';
    if (italic !== undefined) node.style.fontStyle = italic ? 'italic' : 'normal';
    if (color) node.style.color = state.isBn ? `rgb(${Array(3).fill(Math.round(structure.textGray(color) * 255)).join(', ')})` : `#${color}`;
}

/** Da a un texto de la página el aspecto elegido. */
function styleTextBody(node, { align, ml, mr, mt, mb, ...style }) {
    styleRun(node, style);
    node.style.textAlign = align;
    node.style.padding = [mt, mr, mb, ml].map((mm) => `${(mm * PX_PER_MM).toFixed(2)}px`).join(' ');
}

/** Alto (mm) que ocupa un texto en una columna de ese ancho. */
function textFitHeight(block, width) {
    const key = [width, block.size, block.bold, block.italic, block.ml, block.mr, block.mt, block.mb, block.text].join('|');
    const known = textHeights.get(key);
    if (known) return known;
    const probe = document.createElement('div');
    probe.className = 'wy-text-body wy-text-probe';
    probe.style.width = `${width * PX_PER_MM}px`;
    styleTextBody(probe, { ...block, mt: 0, mb: 0 });
    renderText(probe, block.text.trimEnd() || ' ');
    document.body.append(probe);
    const row = parseFloat(probe.style.lineHeight);
    const seen = Math.max(row, probe.getBoundingClientRect().height);
    probe.remove();
    const isUneven = structure.textRuns(block.text).some(({ style }) => style.size); // los renglones no son todos iguales
    const height = Math.ceil(((isUneven ? seen : Math.round(seen / row) * row) / PX_PER_MM + block.mt + block.mb) * 100) / 100;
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
    const missing = [...block.text.matchAll(structure.REF_RE)].filter(([, , , label]) => !label).map(([, slug]) => slug);
    el.textRefWarning.classList.toggle('hidden', missing.length === 0);
    el.textRefWarning.textContent = `No ${missing.length === 1 ? 'está' : 'están'} en el cantoral, y su número no sale: ${missing.join(', ')}`;
    el.textHeight.value = String(block.h);
    if (sizingWith !== el.textHeightRange) setRange(el.textHeightRange, block.h);
    showTextStyle(block);
    const margins = structure.TEXT_MARGINS.map((side) => block[side]);
    const width = columnWidthAt(state.selectedLineIdx);
    for (const input of el.textMargins.querySelectorAll('input')) {
        if (['ml', 'mr'].includes(input.dataset.side)) input.max = String(Math.min(100, width - structure.TEXT_ROOM));
        if (sizingWith !== input) input.value = String(block[input.dataset.side]);
    }
    el.textMarginsNow.textContent = margins.some(Boolean) ? `${margins.map((mm) => String(mm).replace('.', ',')).join(' · ')} mm` : '';
    const fit = textFitHeight(block, width);
    el.textWarning.classList.toggle('hidden', fit <= block.h + 0.05);
    el.btnFitText.classList.toggle('hidden', Math.abs(fit - block.h) < 0.05 || fit > TEXT_MAX_MM);
}

/** Enseña en los botones el aspecto de lo elegido dentro del texto o, sin nada elegido, el del bloque. */
function showTextStyle(block = structure?.parseTextLine(state.lines[state.selectedLineIdx])) {
    if (!block) return;
    const chosen = chosenStyle(block);
    const { size, color, ...style } = { ...block, ...chosen };
    el.textScope.textContent = chosen ? 'Solo lo seleccionado' : 'Todo el texto';
    el.textScope.classList.toggle('is-part', Boolean(chosen));
    el.textSize.value = String(size);
    el.btnResetTextSize.classList.toggle('hidden', size === (chosen ? block.size : structure.TEXT_BLOCK_STYLE.size));
    el.btnResetTextSize.title = chosen ? 'Volver al tamaño del bloque' : 'Volver al tamaño de los versos';
    if (sizingWith !== el.textSizeRange) setRange(el.textSizeRange, size);
    for (const btn of el.textStyle.querySelectorAll('button')) {
        btn.setAttribute('aria-pressed', String(btn.dataset.style ? style[btn.dataset.style] : block.align === btn.dataset.align));
    }
    const { base } = el.textColor.dataset;
    for (const swatch of el.textColors.children) swatch.classList.toggle('active', (swatch.dataset.color || base) === (color || base));
    if (sizingWith !== el.textColor) el.textColor.value = `#${(color || base).toLowerCase()}`;
}

/** Cambia la letra (`size`, `bold`, `italic`, `color`) de lo elegido dentro del texto o, sin nada elegido, la del bloque. */
function setTextStyle(changes) {
    const block = structure.parseTextLine(state.lines[state.selectedLineIdx]);
    if (!block) return;
    if (chosenStyle(block)) styleInField(changes, block);
    else updateSelectedText(changes);
}

/**
 * Cambia el texto, el alto o el aspecto del bloque elegido. El alto crece con lo que ocupa el texto y, si iba justo,
 * también mengua.
 */
function updateSelectedText({ h, ...changes }) {
    const idx = state.selectedLineIdx;
    const cur = structure.parseTextLine(state.lines[idx]);
    if (!cur) return;
    const width = columnWidthAt(idx);
    const next = fitText(cur, { ...cur, ...changes }, width, width);
    if (Number.isFinite(h)) next.h = clampNum(h, TEXT_MIN_MM, TEXT_MAX_MM);
    const line = structure.buildTextLine(next);
    if (line === state.lines[idx]) updateToolbar(); // devolver al campo el valor válido
    else replaceWhileSizing(idx, line);
}

/** El texto `next` con sus valores revisados para una columna de `width` mm; `cur` es como estaba, en una de `oldWidth`. */
function fitText(cur, next, oldWidth, width) {
    const sides = width - structure.TEXT_ROOM;
    const ml = Math.min(next.ml, sides);
    const block = structure.parseTextLine(structure.buildTextLine({ ...next, ml, mr: Math.min(next.mr, sides - Math.max(0, ml)) }));
    const [before, fit] = [textFitHeight(cur, oldWidth), textFitHeight(block, width)];
    if (fit !== before) block.h = Math.min(TEXT_MAX_MM, Math.abs(cur.h - before) < 0.05 ? fit : Math.max(cur.h, fit));
    return block;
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
    state.alsoSelected = [];
    state.redoStack = []; // un cambio nuevo descarta lo que se podía rehacer
}

/** Textos y portada del cantoral: están al principio del documento. */
function readTexts() {
    const head = state.lines.slice(0, state.lines.indexOf('\\begin{document}') + 260);
    state.texts = structure.readOptions(head.join('\n')) || { titulo: 'Cantoral', edicion: '', presentacion: '' };
    Object.assign(state, structure.readCover(head)); // cover y coverStyle
}

function repaginate(keepSpread = true) {
    const res = paginateDocument(state.lines, state.metrics);
    state.pages = res.pages;
    state.songs = res.songs;
    state.sectionPages = res.sectionPages;
    for (const key of ['index', 'orderIndex', 'firstLines', 'chords']) el.quickJumps.querySelector(`[data-jump="${key}"]`).classList.toggle('hidden', !res.sectionPages[key]);
    showBlockJumps(res);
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
let measuring = null; // la última medición pedida, para esperarla

/** Pide a LuaLaTeX las medidas reales de las líneas y vuelve a repartir las columnas con ellas. */
function loadMetrics() {
    measuring = measureDocument();
    return measuring;
}

async function measureDocument() {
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

/** Línea LaTeX de un elemento que va delante de la línea `at`; el salto de página cierra y reabre las columnas de ese sitio. */
function buildMarkerLine(type, at) {
    const page = freePageAround(at);
    if (page && ['colbreak', 'pagebreak'].includes(type)) return structure.pageBreaks(page)[type];
    const mc = state.lineToMulticol[at - 1] || structure.openColumns();
    const endMc = mc.includes('\\begin{multicols*}') ? '\\end{multicols*}' : '\\end{multicols}';
    if (type === 'blank') return buildBlankLine();
    if (type === 'text') {
        const block = { ...structure.TEXT_BLOCK_STYLE, text: '' };
        return structure.buildTextLine({ ...block, h: textFitHeight(block, columnWidthAt(at)) });
    }
    if (type === 'colbreak') return `\\columnbreak ${MARKERS.colbreak.tag}`;
    return `${endMc}\\clearpage${mc} ${MARKERS.pagebreak.tag}`;
}

/** Dónde va lo que se inserta: junto a la línea elegida o, si es una página añadida, al final de ella. */
function insertIndex() {
    const page = selectedFreePage();
    if (page) return page.end;
    return state.insertPos === 'before' ? indexBefore(state.selectedLineIdx) : state.selectedLineIdx + 1;
}

function insertElement(type) {
    if (state.sheetKey) {
        insertInSheets(type);
        return;
    }
    if (state.selectedLineIdx < 0) return;
    const insertAt = insertIndex();
    if (type === 'colbreak' && isSingleAt(insertAt)) return;
    const latexLine = buildMarkerLine(type, insertAt);

    pushUndo();
    state.lines.splice(insertAt, 0, latexLine);
    const hasPanel = type === 'blank' || type === 'text';
    if (hasPanel) state.selectedLineIdx = insertAt; // abre su panel para ajustarlo
    else if (insertAt <= state.selectedLineIdx) state.selectedLineIdx++;
    setDirty(true);
    repaginate(true);
    if (hasPanel) showLine(insertAt);
    if (type === 'text') el.textContent.focus();
}
