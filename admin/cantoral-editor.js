'use strict';

const MARKERS = {
    blank: { tag: '% [sf:blank]', label: 'Línea en blanco', cls: 'wy-m-blank' },
    colbreak: { tag: '% [sf:colbreak]', label: 'Salto de columna', cls: 'wy-m-col' },
    pagebreak: { tag: '% [sf:pagebreak]', label: 'Salto de página', cls: 'wy-m-page' },
};

// Dimensiones lógicas A5 (148mm × 210mm = 419.53pt × 595.28pt -> 559.4 × 793.7 px a 96dpi)
const A5_W = 559.4;
const A5_H = 793.7;
const COL_USABLE_H = 695;          // 183mm (518.74pt = 691.65px) + \maxdepth (~3.3px) exacto de LuaLaTeX
const COL_USABLE_H_BANNER = 582;   // Descontando el banner de disco (36mm) + hueco
const COL_USABLE_H_INDEX_1 = 588;  // Página 3 (primera del índice, con título "Índice")
const COL_USABLE_H_INDEX = 664;    // Páginas 4..10 del índice

// Alturas exactas en px calibradas contra pdftotext -bbox del PDF de LuaLaTeX
const H_LC = 23.81;        // 17.86pt exactos por línea con acordes
const H_LT = 15.08;        // 11.31pt exactos por línea sin acordes
const H_SOLO = 18.4;       // 13.8pt por línea solo acordes
const H_COMMENT = 15.08;
const H_ESTROFA = 12.33;   // 9.25pt exactos de separación entre estrofas
const H_FINCANCION = 9.0;  // 6.75pt tras \fincancion
const H_CANCION_TOP = 20.5; // \vspace{1.55em} (descartado al principio de columna como en TeX)

const el = {
    btnOpenFile: document.getElementById('btn-open-file'),
    btnEmptyOpenFile: document.getElementById('btn-empty-open-file'),
    inputLocalTex: document.getElementById('input-local-tex'),
    emptyState: document.getElementById('wy-empty-state'),
    currentFilePill: document.getElementById('current-file-pill'),
    editsPill: document.getElementById('ce-edits-pill'),
    dirtyPill: document.getElementById('dirty-pill'),
    btnJumpSong: document.getElementById('btn-jump-song'),
    btnUndo: document.getElementById('btn-undo'),
    btnRefreshLyrics: document.getElementById('btn-refresh-lyrics'),
    btnSaveTex: document.getElementById('btn-save-tex'),
    btnSaveAs: document.getElementById('btn-save-as'),
    btnSaveCompile: document.getElementById('btn-save-compile'),
    saveAsModal: document.getElementById('save-as-modal'),
    btnCloseSaveAs: document.getElementById('btn-close-save-as'),
    btnCancelSaveAs: document.getElementById('btn-cancel-save-as'),
    btnConfirmSaveAs: document.getElementById('btn-confirm-save-as'),
    saveAsName: document.getElementById('save-as-name'),
    saveAsHint: document.getElementById('save-as-hint'),
    saveAsCompile: document.getElementById('save-as-compile'),
    btnOpenPdf: document.getElementById('btn-open-pdf'),
    btnPosAfter: document.getElementById('btn-pos-after'),
    btnPosBefore: document.getElementById('btn-pos-before'),
    btnInsBlank: document.getElementById('btn-ins-blank'),
    btnInsColbreak: document.getElementById('btn-ins-colbreak'),
    btnInsPagebreak: document.getElementById('btn-ins-pagebreak'),
    btnDelMarker: document.getElementById('btn-del-marker'),
    selectionHint: document.getElementById('wy-selection-hint'),
    chkShowMarkers: document.getElementById('chk-show-markers'),
    btnZoomOut: document.getElementById('btn-zoom-out'),
    btnZoomFit: document.getElementById('btn-zoom-fit'),
    btnZoomIn: document.getElementById('btn-zoom-in'),
    stage: document.getElementById('wy-stage'),
    viewport: document.getElementById('wy-spread-viewport'),
    spreadSizer: document.getElementById('wy-spread-sizer'),
    spread: document.getElementById('wy-spread'),
    pageLeft: document.getElementById('page-left'),
    pageRight: document.getElementById('page-right'),
    btnPrevSpread: document.getElementById('btn-prev-spread'),
    btnNextSpread: document.getElementById('btn-next-spread'),
    btnPrevFoot: document.getElementById('btn-prev-spread-foot'),
    btnNextFoot: document.getElementById('btn-next-spread-foot'),
    inputPageJump: document.getElementById('input-page-jump'),
    spreadLabel: document.getElementById('wy-spread-label'),
    quickJumps: document.getElementById('wy-quick-jumps'),
    pdfOverlay: document.getElementById('pdf-overlay'),
    pdfOverlayText: document.getElementById('pdf-overlay-text'),
    btnShowLog: document.getElementById('btn-show-log'),
    logModal: document.getElementById('log-modal'),
    btnCloseLog: document.getElementById('btn-close-log'),
    logPre: document.getElementById('cantoral-log'),
    jumpModal: document.getElementById('jump-modal'),
    btnCloseJump: document.getElementById('btn-close-jump'),
    jumpSearch: document.getElementById('jump-search'),
    jumpResults: document.getElementById('jump-results'),
    toast: document.getElementById('toast'),
};

const state = {
    files: [],
    currentFile: '',
    fileHandle: null,     // FileSystemFileHandle cuando se abre con showOpenFilePicker
    lines: [],
    pages: [],            // Array de páginas A5 paginadas en memoria
    songs: [],            // [{ uid, num, title, author, section, pageNum, lineIdx }]
    sectionPages: {},     // { cover, index, songs, albums }
    lineToMulticol: {},   // lineIdx -> \begin{multicols}... activo en esa línea
    lineToPage: {},       // lineIdx -> pageNum (1-based)
    chordColor: '#C0392B',
    spreadIndex: 0,       // 0 => (-, 1), 1 => (2, 3), 2 => (4, 5)...
    selectedLineIdx: -1,
    insertPos: 'after',   // 'after' | 'before'
    showMarkers: true,
    zoomMode: 'fit',      // 'fit' | 'manual'
    zoomScale: 1,
    dirty: false,
    pdfMap: null,
    firstEditedLine: Infinity,
    undoStack: [],
    hasLualatex: true,
    isSaving: false,
};

let toastTimer = null;

function showToast(msg, type = 'ok') {
    el.toast.textContent = msg;
    el.toast.className = `toast ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 4000);
}

// ============================================================================
// UTILIDADES DE PARSEO LATEX
// ============================================================================

function unescapeTex(s) {
    return String(s || '')
        .replace(/\\textbackslash\{\}/g, '\\')
        .replace(/\\textasciitilde\{\}/g, '~')
        .replace(/\\textasciicircum\{\}/g, '^')
        .replace(/\\([&%$#_{}])/g, '$1')
        .replace(/~/g, ' ');
}

function readBalancedBraces(str, startPos) {
    if (str[startPos] !== '{') return null;
    let depth = 0;
    let i = startPos;
    while (i < str.length) {
        const ch = str[i];
        if (ch === '\\' && i + 1 < str.length) {
            i += 2;
            continue;
        }
        if (ch === '{') depth++;
        else if (ch === '}') {
            depth--;
            if (depth === 0) return { value: str.slice(startPos + 1, i), end: i + 1 };
        }
        i++;
    }
    return null;
}

function readMacroArgs(str, macroPrefix, maxArgs) {
    if (!str.startsWith(macroPrefix)) return null;
    let pos = macroPrefix.length;
    const args = [];
    for (let k = 0; k < maxArgs; k++) {
        const res = readBalancedBraces(str, pos);
        if (!res) break;
        args.push(res.value);
        pos = res.end;
    }
    return args;
}

function getManualMarkerType(line) {
    const t = String(line || '').trim();
    if (t.includes(MARKERS.blank.tag)) return 'blank';
    if (t.includes(MARKERS.colbreak.tag)) return 'colbreak';
    if (t.includes(MARKERS.pagebreak.tag)) return 'pagebreak';
    return null;
}

function isRemovableLine(line) {
    const t = String(line || '').trim();
    return Boolean(getManualMarkerType(t)) || t === '\\estrofa';
}

function parseStyledTokens(raw) {
    // Convierte {\chordfont Do}, {\reservedfont Intro:}, {\parenfont (} en segmentos HTML con clases
    const segs = [];
    let i = 0;
    while (i < raw.length) {
        if (raw[i] === '{') {
            const grp = readBalancedBraces(raw, i);
            if (grp) {
                const v = grp.value;
                if (v.startsWith('\\chordfont ')) {
                    segs.push({ cls: 'wy-ch', text: unescapeTex(v.slice(11)) });
                } else if (v.startsWith('\\reservedfont ')) {
                    segs.push({ cls: 'wy-res', text: unescapeTex(v.slice(14)) });
                } else if (v.startsWith('\\parenfont ')) {
                    segs.push({ cls: 'wy-par', text: unescapeTex(v.slice(11)) });
                } else {
                    segs.push({ cls: 'wy-ch', text: unescapeTex(v) });
                }
                i = grp.end;
                continue;
            }
        }
        if (raw.startsWith('\\quad', i)) {
            segs.push({ cls: 'wy-sp', text: '   ' });
            i += 5;
            if (raw[i] === ' ') i++;
            continue;
        }
        // texto plano hasta el siguiente { o \quad
        let j = i + 1;
        while (j < raw.length && raw[j] !== '{' && !raw.startsWith('\\quad', j)) j++;
        const chunk = unescapeTex(raw.slice(i, j));
        if (chunk) segs.push({ cls: 'wy-ch', text: chunk });
        i = j;
    }
    return segs;
}

function parseLcContent(rawBody) {
    let body = rawBody;
    let bold = false;
    let italic = false;
    if (body.startsWith('\\textbf{') && body.endsWith('}')) {
        bold = true;
        body = body.slice(8, -1);
    }
    if (body.startsWith('\\textit{') && body.endsWith('}')) {
        italic = true;
        body = body.slice(8, -1);
    }

    const parts = []; // [{ type:'pre', text } | { type:'ch', chordSegs, lyric }]
    let plainText = '';
    let i = 0;
    while (i < body.length) {
        if (body.startsWith('\\ch{', i)) {
            const a1 = readBalancedBraces(body, i + 3);
            const a2 = a1 ? readBalancedBraces(body, a1.end) : null;
            if (a1 && a2) {
                const ly = unescapeTex(a2.value);
                parts.push({ type: 'ch', chordSegs: parseStyledTokens(a1.value), lyric: ly });
                plainText += ly;
                i = a2.end;
                continue;
            }
        }
        if (body.startsWith('\\chpre{', i)) {
            const a1 = readBalancedBraces(body, i + 6);
            if (a1) {
                const tx = unescapeTex(a1.value);
                parts.push({ type: 'pre', text: tx });
                plainText += tx;
                i = a1.end;
                continue;
            }
        }
        let j = i + 1;
        while (j < body.length && !body.startsWith('\\ch{', j) && !body.startsWith('\\chpre{', j)) j++;
        const tx = unescapeTex(body.slice(i, j));
        parts.push({ type: 'pre', text: tx });
        plainText += tx;
        i = j;
    }
    return { parts, bold, italic, plainText: plainText.trim() };
}

// ============================================================================
// MOTOR DE PAGINACIÓN INSTANTÁNEA A5 A DOS COLUMNAS (<5 ms)
// ============================================================================

function estimateTitleLines(num, title) {
    const chars = `${num}. ${title}`.length;
    return Math.max(1, Math.ceil(chars / 29));
}

function paginateDocument(lines, pdfMap = null, firstEditedLine = Infinity) {
    // 1. Detectar color de acordes en el preámbulo
    let chordColor = '#C0392B';
    let coverTitle = 'CANTORAL';
    for (let i = 0; i < Math.min(lines.length, 260); i++) {
        const m = lines[i].match(/\\definecolor\{acorde\}\{HTML\}\{([0-9A-Fa-f]{6})\}/);
        if (m) chordColor = '#' + m[1];
    }

    const pages = [];
    const songs = [];
    const lineToMulticol = {};
    const lineToPage = {};
    const sectionPages = { cover: 1, index: 3, songs: 0, albums: 0 };
    const songPageByUid = {};
    const sectionPageByName = {};
    let totalManual = 0;

    // Página 1: Portada
    pages.push({ pageNum: 1, kind: 'cover', title: coverTitle });
    // Página 2: Presentación
    pages.push({ pageNum: 2, kind: 'presentation' });

    // Localizar el bloque del índice y los bloques de canciones
    const indexItems = [];
    let inIndex = false;
    let currentSection = '';
    let currentMulticol = '\\begin{multicols*}{2}\\fontsize{8.7}{9.9}\\selectfont';
    let thumbActive = false;
    let thumbLetter = 'A';
    let thumbY = 16;

    // Primero recopilamos los elementos del índice y luego paginamos las canciones
    // para conocer los números de página reales y rellenar el índice en vivo
    const songStream = []; // eventos ordenados para paginar canciones

    for (let i = 0; i < lines.length; i++) {
        const t = lines[i].trim();
        const marker = getManualMarkerType(t);
        if (marker) totalManual++;
        lineToMulticol[i] = currentMulticol;

        if (t.startsWith('\\cabeceraindice{') || t.startsWith('\\seccion{Índice')) {
            inIndex = true;
            continue;
        }
        if (inIndex) {
            if (t.startsWith('\\letra{')) {
                const a = readMacroArgs(t, '\\letra', 1);
                if (a) indexItems.push({ kind: 'letter', letter: unescapeTex(a[0]) });
                continue;
            }
            if (t.startsWith('\\subseccionindice{')) {
                const a = readMacroArgs(t, '\\subseccionindice', 1);
                if (a) indexItems.push({ kind: 'subsec', title: unescapeTex(a[0]) });
                continue;
            }
            if (t.startsWith('\\entrada{')) {
                const a = readMacroArgs(t, '\\entrada', 3);
                if (a && a.length === 3) {
                    indexItems.push({ kind: 'entry', uid: a[0], label: unescapeTex(a[1]), title: unescapeTex(a[2]) });
                } else if (a && a.length === 2) {
                    indexItems.push({ kind: 'entry', uid: a[0], label: unescapeTex(a[0]), title: unescapeTex(a[1]) });
                }
                continue;
            }
            if (t.startsWith('\\entradadisco{')) {
                const a = readMacroArgs(t, '\\entradadisco', 2);
                if (a && a.length >= 2) {
                    indexItems.push({ kind: 'albumEntry', secKey: unescapeTex(a[0]), title: unescapeTex(a[1]) });
                }
                continue;
            }
            if (t.startsWith('\\clearpage\\renewcommand{\\seccionactual}') || t.startsWith('\\cabeceraseccion{') || t.startsWith('\\cabeceradiscoimg{') || t.startsWith('\\seccion{')) {
                inIndex = false;
                // no hacemos continue para procesar esta línea como inicio de canciones
            } else {
                continue;
            }
        }

        if (t.startsWith('\\begin{multicols}') || t.startsWith('\\begin{multicols*}')) {
            currentMulticol = t;
            lineToMulticol[i] = currentMulticol;
            continue;
        }
        if (t.includes('\\thumbactivetrue')) {
            thumbActive = true;
        }
        if (t.includes('\\thumbactivefalse')) {
            thumbActive = false;
        }
        const mThumb = t.match(/\\setthumb\{([^}]+)\}\{([0-9.]+)\}/);
        if (mThumb) {
            thumbLetter = unescapeTex(mThumb[1]);
            thumbY = parseFloat(mThumb[2]) || 16;
        }

        if (t.startsWith('\\cabeceradiscoimg{')) {
            const a = readMacroArgs(t, '\\cabeceradiscoimg', 2);
            if (a && a.length >= 2) {
                currentSection = unescapeTex(a[0]);
                thumbActive = false;
                const imgBase = a[1].split('/').pop();
                songStream.push({
                    kind: 'albumBanner',
                    title: currentSection,
                    imgUrl: `/api/cantoral-editor/assets/portadas/${encodeURIComponent(imgBase)}`,
                });
            }
            continue;
        }
        if (t.startsWith('\\cabeceraseccion{') || (t.startsWith('\\seccion{') && !t.includes('Índice'))) {
            const pfx = t.startsWith('\\cabeceraseccion{') ? '\\cabeceraseccion' : '\\seccion';
            const a = readMacroArgs(t, pfx, 1);
            if (a) {
                currentSection = unescapeTex(a[0]);
                thumbActive = false;
                songStream.push({ kind: 'sectionHeader', title: currentSection });
            }
            continue;
        }
        if (t.startsWith('\\clearpage\\renewcommand{\\seccionactual}')) {
            const mSec = t.match(/\\renewcommand\{\\seccionactual\}\{([^}]*)\}/);
            currentSection = mSec ? unescapeTex(mSec[1]) : '';
            songStream.push({ kind: 'startSongsPool', section: currentSection });
            continue;
        }

        if (marker === 'pagebreak') {
            songStream.push({ kind: 'marker', marker: 'pagebreak', lineIdx: i, thumbActive, thumbLetter, thumbY, section: currentSection });
            continue;
        }
        if (marker === 'colbreak') {
            songStream.push({ kind: 'marker', marker: 'colbreak', lineIdx: i, thumbActive, thumbLetter, thumbY, section: currentSection });
            continue;
        }
        if (marker === 'blank') {
            songStream.push({ kind: 'marker', marker: 'blank', lineIdx: i, height: H_ESTROFA, thumbActive, thumbLetter, thumbY, section: currentSection });
            continue;
        }

        if (t.startsWith('\\cancion{')) {
            const a = readMacroArgs(t, '\\cancion', 5);
            let uid = '', num = '', title = '', author = '', capo = '';
            if (a && a.length === 5) {
                [uid, num, title, author, capo] = a.map(unescapeTex);
            } else if (a && a.length >= 4) {
                [num, title, author, capo] = a.map(unescapeTex);
                uid = num;
            }
            const tLines = estimateTitleLines(num, title);
            const bodyH = tLines * 14.9 + (author || capo ? 15.2 : 7.8);
            songStream.push({
                kind: 'cancion',
                lineIdx: i,
                uid,
                num,
                title,
                author,
                capo,
                section: currentSection || 'Canciones',
                height: bodyH,
                topGap: H_CANCION_TOP,
                thumbActive,
                thumbLetter,
                thumbY,
            });
            continue;
        }
        if (t.startsWith('\\lc{')) {
            const parsed = parseLcContent(t.slice(4, -1));
            const wrapLimit = parsed.bold ? 40 : 43;
            const extraWraps = Math.max(0, Math.ceil(parsed.plainText.length / wrapLimit) - 1);
            songStream.push({
                kind: 'lc',
                lineIdx: i,
                parsed,
                height: H_LC + extraWraps * 13.5,
                thumbActive,
                thumbLetter,
                thumbY,
                section: currentSection,
            });
            continue;
        }
        if (t.startsWith('\\lt{')) {
            let body = t.slice(4, -1);
            let bold = false, italic = false;
            if (body.startsWith('\\textbf{') && body.endsWith('}')) { bold = true; body = body.slice(8, -1); }
            if (body.startsWith('\\textit{') && body.endsWith('}')) { italic = true; body = body.slice(8, -1); }
            const cleanTxt = unescapeTex(body);
            const wrapLimit = bold ? 36 : 39;
            const extraWraps = Math.max(0, Math.ceil(cleanTxt.length / wrapLimit) - 1);
            songStream.push({
                kind: 'lt',
                lineIdx: i,
                text: cleanTxt,
                bold,
                italic,
                height: H_LT + extraWraps * 13.5,
                thumbActive,
                thumbLetter,
                thumbY,
                section: currentSection,
            });
            continue;
        }
        if (t.startsWith('\\soloacordes{')) {
            const body = t.slice(13, -1);
            songStream.push({
                kind: 'soloacordes',
                lineIdx: i,
                segs: parseStyledTokens(body),
                height: H_SOLO,
                thumbActive,
                thumbLetter,
                thumbY,
                section: currentSection,
            });
            continue;
        }
        if (t.startsWith('\\comentario{')) {
            songStream.push({
                kind: 'comentario',
                lineIdx: i,
                text: unescapeTex(t.slice(12, -1)),
                height: H_COMMENT,
                thumbActive,
                thumbLetter,
                thumbY,
                section: currentSection,
            });
            continue;
        }
        if (t === '\\estrofa') {
            songStream.push({
                kind: 'estrofa',
                lineIdx: i,
                height: H_ESTROFA,
                thumbActive,
                thumbLetter,
                thumbY,
                section: currentSection,
            });
            continue;
        }
        if (t === '\\fincancion') {
            songStream.push({
                kind: 'fincancion',
                lineIdx: i,
                height: H_FINCANCION,
                thumbActive,
                thumbLetter,
                thumbY,
                section: currentSection,
            });
        }
    }

    // 2. Paginar el Índice primero (anclado 1:1 al PDF real si existe pdfMap)
    if (indexItems.length > 0) {
        sectionPages.index = pages.length + 1;
        let idxPage = {
            pageNum: pages.length + 1,
            kind: 'index',
            isFirstIndex: true,
            sectionHeader: 'Índice',
            cols: [[], []],
        };
        pages.push(idxPage);
        let col = 0;
        let y = 0;
        let maxH = COL_USABLE_H_INDEX_1;

        function nextIdxCol() {
            if (col === 0) {
                col = 1;
                y = 0;
            } else {
                idxPage = {
                    pageNum: pages.length + 1,
                    kind: 'index',
                    isFirstIndex: false,
                    sectionHeader: 'Índice',
                    cols: [[], []],
                };
                pages.push(idxPage);
                col = 0;
                y = 0;
                maxH = COL_USABLE_H_INDEX;
            }
        }

        function jumpIdxTo(targetPage, targetCol) {
            while (idxPage.pageNum < targetPage || (idxPage.pageNum === targetPage && col < targetCol)) {
                nextIdxCol();
            }
        }

        const idxAnchors = pdfMap && pdfMap.indexAnchors ? pdfMap.indexAnchors : null;

        for (let idx = 0; idx < indexItems.length; idx++) {
            const it = indexItems[idx];

            // Si hay ancla exacta del PDF para esta entrada (o para la entrada justo tras \letra), la seguimos 1:1
            if (idxAnchors) {
                let anchor = null;
                if (it.kind === 'entry') {
                    const key = `${it.label}|${it.title.slice(0, 14).toLowerCase()}`;
                    anchor = idxAnchors[key] || null;
                } else if (it.kind === 'letter' && idx + 1 < indexItems.length && indexItems[idx + 1].kind === 'entry') {
                    const nxt = indexItems[idx + 1];
                    const key = `${nxt.label}|${nxt.title.slice(0, 14).toLowerCase()}`;
                    anchor = idxAnchors[key] || null;
                }
                if (anchor && (anchor.page > idxPage.pageNum || (anchor.page === idxPage.pageNum && anchor.col > col))) {
                    jumpIdxTo(anchor.page, anchor.col);
                }
            } else {
                let h = 17.4;
                if (it.kind === 'letter') h = 32;
                else if (it.kind === 'subsec') h = 30;
                else if (it.kind === 'entry' && it.title.length > 26) h = 31.4;
                else if (it.kind === 'albumEntry') h = 18.5;

                if (it.kind === 'letter' && y + 86 > maxH) nextIdxCol();
                else if (y + h > maxH) nextIdxCol();
                y += h;
            }

            idxPage.cols[col].push(it);
        }
    }

    // 3. Paginar las canciones y discos
    let curPage = null;
    let col = 0;
    let y = 0;
    let maxH = COL_USABLE_H;

    function newSongPage(opts = {}) {
        curPage = {
            pageNum: pages.length + 1,
            kind: 'songs',
            sectionHeader: opts.sectionHeader ?? '',
            banner: opts.banner || null,
            sectionTitle: opts.sectionTitle || null,
            thumb: opts.thumb || null,
            cols: [[], []],
        };
        pages.push(curPage);
        col = 0;
        y = 0;
        maxH = opts.banner ? COL_USABLE_H_BANNER : opts.sectionTitle ? COL_USABLE_H_INDEX : COL_USABLE_H;
    }

    function nextSongCol(itemMeta) {
        if (!curPage) {
            newSongPage({
                sectionHeader: itemMeta.section || '',
                thumb: itemMeta.thumbActive ? { letter: itemMeta.thumbLetter, y: itemMeta.thumbY } : null,
            });
            return;
        }
        if (col === 0) {
            col = 1;
            y = 0;
        } else {
            newSongPage({
                sectionHeader: itemMeta.section || '',
                thumb: itemMeta.thumbActive ? { letter: itemMeta.thumbLetter, y: itemMeta.thumbY } : null,
            });
        }
    }

    for (const item of songStream) {
        if (item.kind === 'startSongsPool') {
            newSongPage({ sectionHeader: item.section, thumb: { letter: 'A', y: 16 } });
            if (!sectionPages.songs) sectionPages.songs = curPage.pageNum;
            continue;
        }
        if (item.kind === 'albumBanner') {
            newSongPage({
                sectionHeader: item.title,
                banner: { title: item.title, imgUrl: item.imgUrl },
                thumb: null,
            });
            sectionPageByName[item.title] = curPage.pageNum;
            if (!sectionPages.albums) sectionPages.albums = curPage.pageNum;
            continue;
        }
        if (item.kind === 'sectionHeader') {
            newSongPage({
                sectionHeader: item.title,
                sectionTitle: item.title,
                thumb: null,
            });
            sectionPageByName[item.title] = curPage.pageNum;
            if (!sectionPages.albums) sectionPages.albums = curPage.pageNum;
            continue;
        }

        if (!curPage) {
            newSongPage({
                sectionHeader: item.section || '',
                thumb: item.thumbActive ? { letter: item.thumbLetter, y: item.thumbY } : null,
            });
            if (!sectionPages.songs) sectionPages.songs = curPage.pageNum;
        }

        if (item.kind === 'marker' && item.marker === 'pagebreak') {
            // Mostrar el marcador al final de la columna actual y saltar a página nueva
            curPage.cols[col].push(item);
            lineToPage[item.lineIdx] = curPage.pageNum;
            newSongPage({
                sectionHeader: item.section || '',
                thumb: item.thumbActive ? { letter: item.thumbLetter, y: item.thumbY } : null,
            });
            continue;
        }

        if (item.kind === 'marker' && item.marker === 'colbreak') {
            curPage.cols[col].push(item);
            lineToPage[item.lineIdx] = curPage.pageNum;
            nextSongCol(item);
            continue;
        }

        // Anclaje exacto al PDF compilado para todas las canciones anteriores al primer cambio sin guardar
        const songAnchors = pdfMap && pdfMap.songAnchors ? pdfMap.songAnchors : null;
        let anchoredHere = false;
        if (item.kind === 'cancion' && songAnchors && item.lineIdx < firstEditedLine) {
            const key = `${item.num}|${item.title.slice(0, 14).toLowerCase()}`;
            const anchor = songAnchors[key];
            if (anchor) {
                while (curPage.pageNum < anchor.page || (curPage.pageNum === anchor.page && col < anchor.col)) {
                    nextSongCol(item);
                }
                if (curPage.pageNum === anchor.page && col === anchor.col) {
                    anchoredHere = true;
                }
            }
        }

        // \vbox + \nobreak en \cancion mantiene unidos título + autor + 1ª línea de letra
        const topGap = item.kind === 'cancion' && y > 0 ? (item.topGap || 0) : 0;
        const neededH = item.kind === 'cancion' ? (topGap + item.height + H_LC) : item.height;
        if (!anchoredHere && y > 0 && y + neededH > maxH) {
            nextSongCol(item);
        }

        // En TeX, \vspace (sin *) al principio de una columna (\fincancion y \estrofa) se descarta automáticamente.
        // Así las canciones/estrofas que abren columna o página siempre quedan alineadas arriba del todo.
        if (y === 0 && (item.kind === 'fincancion' || item.kind === 'estrofa')) {
            lineToPage[item.lineIdx] = curPage.pageNum;
            continue;
        }

        const effectiveTopGap = item.kind === 'cancion' && y > 0 ? (item.topGap || 0) : 0;
        if (item.thumbActive) {
            curPage.thumb = { letter: item.thumbLetter, y: item.thumbY };
        }

        curPage.cols[col].push(item);
        lineToPage[item.lineIdx] = curPage.pageNum;
        y += effectiveTopGap + item.height;

        if (item.kind === 'cancion') {
            songPageByUid[item.uid] = curPage.pageNum;
            songs.push({
                uid: item.uid,
                num: item.num,
                title: item.title,
                author: item.author,
                section: item.section,
                pageNum: curPage.pageNum,
                lineIdx: item.lineIdx,
            });
        }
    }

    // 4. Rellenar páginas calculadas en los ítems del índice
    for (const p of pages) {
        if (p.kind !== 'index') continue;
        for (const c of p.cols) {
            for (const it of c) {
                if (it.kind === 'entry') it.pageNum = songPageByUid[it.uid] || '—';
                else if (it.kind === 'albumEntry') it.pageNum = sectionPageByName[it.secKey] || '—';
            }
        }
    }

    return { pages, songs, sectionPages, lineToMulticol, lineToPage, totalManual, chordColor };
}

// ============================================================================
// RENDERIZADO DE LAS 2 PÁGINAS VISIBLES (PAR IZQUIERDA · IMPAR DERECHA)
// ============================================================================

function renderStyledSpans(container, segs) {
    for (const s of segs) {
        const sp = document.createElement('span');
        sp.className = s.cls;
        sp.textContent = s.text;
        container.appendChild(sp);
    }
}

function renderSongItem(item) {
    const div = document.createElement('div');
    div.className = 'wy-item';
    div.dataset.line = String(item.lineIdx);

    if (item.lineIdx === state.selectedLineIdx) {
        div.classList.add('selected', state.insertPos === 'before' ? 'pos-before' : 'pos-after');
    }

    div.addEventListener('click', (ev) => {
        if (ev.target.closest('.wy-m-del')) return;
        ev.stopPropagation();
        state.selectedLineIdx = item.lineIdx;
        renderSpread();
        updateToolbar();
    });

    if (item.kind === 'marker') {
        const cfg = MARKERS[item.marker];
        div.classList.add('wy-marker', cfg.cls);
        if (!state.showMarkers) div.classList.add('wy-marker-hidden');

        const lbl = document.createElement('span');
        lbl.textContent = cfg.label;
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'wy-m-del';
        del.title = 'Quitar';
        del.textContent = '×';
        del.addEventListener('click', (ev) => {
            ev.stopPropagation();
            removeLineAt(item.lineIdx);
        });
        div.appendChild(lbl);
        div.appendChild(del);
        return div;
    }

    if (item.kind === 'cancion') {
        div.classList.add('wy-cancion');
        const grid = document.createElement('div');
        grid.className = 'wy-cancion-grid';

        const numSpan = document.createElement('span');
        numSpan.className = 'wy-cancion-num';
        numSpan.textContent = `${item.num}.`;

        const rightCol = document.createElement('div');
        rightCol.className = 'wy-cancion-right';

        const titleSpan = document.createElement('div');
        titleSpan.className = 'wy-cancion-title';
        titleSpan.textContent = item.title;
        rightCol.appendChild(titleSpan);

        if (item.author || item.capo) {
            const meta = document.createElement('div');
            meta.className = 'wy-cancion-meta';
            const au = document.createElement('span');
            au.className = 'wy-cancion-author';
            au.textContent = item.author || '';
            const ca = document.createElement('span');
            ca.className = 'wy-cancion-capo';
            ca.textContent = item.capo || '';
            meta.appendChild(au);
            meta.appendChild(ca);
            rightCol.appendChild(meta);
        } else {
            div.classList.add('wy-cancion-no-author');
        }

        grid.appendChild(numSpan);
        grid.appendChild(rightCol);
        div.appendChild(grid);
        return div;
    }

    if (item.kind === 'lc') {
        div.classList.add('wy-lc');
        if (item.parsed.bold) div.classList.add('is-bold');
        if (item.parsed.italic) div.classList.add('is-italic');

        for (const p of item.parsed.parts) {
            if (p.type === 'pre') {
                const sp = document.createElement('span');
                sp.className = 'wy-pre';
                sp.textContent = p.text;
                div.appendChild(sp);
            } else {
                const wrap = document.createElement('span');
                wrap.className = 'wy-ch-anchor';
                const ch = document.createElement('span');
                ch.className = 'wy-ch-float';
                renderStyledSpans(ch, p.chordSegs);
                const ly = document.createElement('span');
                ly.className = 'wy-ch-lyric';
                ly.textContent = p.lyric || '\u00A0';
                wrap.appendChild(ch);
                wrap.appendChild(ly);
                div.appendChild(wrap);
            }
        }
        return div;
    }

    if (item.kind === 'lt') {
        div.classList.add('wy-lt');
        if (item.bold) div.classList.add('is-bold');
        if (item.italic) div.classList.add('is-italic');
        div.textContent = item.text || '\u00A0';
        return div;
    }

    if (item.kind === 'soloacordes') {
        div.classList.add('wy-solo');
        renderStyledSpans(div, item.segs);
        return div;
    }

    if (item.kind === 'comentario') {
        div.classList.add('wy-comment');
        div.textContent = item.text;
        return div;
    }

    if (item.kind === 'estrofa') {
        div.classList.add('wy-estrofa');
        return div;
    }

    if (item.kind === 'fincancion') {
        div.classList.add('wy-fincancion');
        return div;
    }

    return div;
}

function renderPageInto(container, page, isOdd) {
    container.innerHTML = '';
    container.className = `a5-page ${isOdd ? 'a5-odd' : 'a5-even'}`;
    if (!page) {
        container.classList.add('a5-blank-slot');
        return;
    }

    container.style.setProperty('--wy-chord', state.chordColor);

    if (page.kind === 'cover') {
        container.classList.add('a5-cover');
        container.innerHTML = `
            <svg class="wy-cover-svg" viewBox="0 0 148 210" preserveAspectRatio="none" aria-hidden="true">
                <polygon points="0,14 17,46 0,88" fill="#E99469"/>
                <polygon points="0,0 17,0 17,46 0,14" fill="#1E2D3D"/>
                <polygon points="17,0 34,0 17,46" fill="#E99469"/>
                <polygon points="29,13 52,48 25,22" fill="#1E2D3D"/>
                <polygon points="34,0 52,0 52,48" fill="#F2B476"/>
                <polygon points="52,0 62,0 52,48" fill="#1E2D3D"/>
                <polygon points="62,0 88,0 52,48" fill="#E99469"/>
                <polygon points="88,0 102,0 52,48" fill="#AEC4DB"/>
                <polygon points="86,15 148,0 148,13" fill="#1E2D3D"/>
                <polygon points="102,0 148,0 86,15" fill="#CFDDED"/>
                <polygon points="98,156 0,174 0,179" fill="#1E2D3D"/>
                <polygon points="98,156 0,179 0,184" fill="#E99469"/>
                <polygon points="98,156 0,184 0,202" fill="#1E2D3D"/>
                <polygon points="98,156 16,210 52,210" fill="#AEC4DB"/>
                <polygon points="98,156 52,210 63,210" fill="#F2B476"/>
                <polygon points="98,156 63,210 94,210" fill="#1E2D3D"/>
                <polygon points="98,156 106,210 115,210" fill="#1E2D3D"/>
                <polygon points="98,156 132,210 148,210 148,200" fill="#E99469"/>
                <polygon points="98,156 148,200 148,188" fill="#1E2D3D"/>
                <polygon points="98,156 148,188 148,184" fill="#ECD189"/>
            </svg>
            <div class="wy-cover-inner">
                <div class="wy-cover-badge">
                    <img src="/api/cantoral-editor/assets/portadas/logo_portada.png" alt="Logo SF" onerror="this.src='/images/logo_sf.png'">
                </div>
                <div class="wy-cover-title">CANTORAL</div>
                <div class="wy-cover-sub">GRUPO SAN FRANCISCO</div>
                <div class="wy-cover-city">GRANADA</div>
            </div>
        `;
        return;
    }

    if (page.kind === 'presentation') {
        container.classList.add('a5-presentation');
        container.innerHTML = `
            <div class="wy-pres-center">
                <div class="wy-pres-rule"></div>
                <div class="wy-pres-quote">¡Señor, hazme instrumento de tu Paz!</div>
                <div class="wy-pres-rule"></div>
            </div>
            <div class="wy-pres-footer">
                <strong>Edición 2027</strong>
                <span>Grupo San Francisco · Camino de Ronda 65, 18004, Granada</span>
                <span>www.gruposanfrancisco.org</span>
            </div>
        `;
        return;
    }

    // Banner de disco (sin cabecera superior)
    if (page.banner) {
        const banner = document.createElement('div');
        banner.className = 'wy-album-banner';
        banner.innerHTML = `
            <img class="wy-album-cover" src="${page.banner.imgUrl}" alt="">
            <div class="wy-album-text">
                <div class="wy-album-eyebrow">DISCO · GRUPO SAN FRANCISCO</div>
                <div class="wy-album-title"></div>
            </div>
        `;
        banner.querySelector('.wy-album-title').textContent = page.banner.title;
        container.appendChild(banner);
    } else {
        // Cabecera normal
        const hdr = document.createElement('div');
        hdr.className = 'wy-page-header';
        hdr.textContent = isOdd ? (page.sectionHeader || '') : 'Cantoral Grupo San Francisco Granada';
        container.appendChild(hdr);
    }

    // Uñero azul en el canto exterior
    if (page.thumb) {
        const tab = document.createElement('div');
        tab.className = `wy-thumb ${isOdd ? 'wy-thumb-right' : 'wy-thumb-left'}`;
        tab.style.top = `${(page.thumb.y / 210) * 100}%`;
        tab.textContent = page.thumb.letter;
        container.appendChild(tab);
    }

    // Cuerpo de página
    const body = document.createElement('div');
    body.className = 'wy-page-body' + (page.banner ? ' has-banner' : '');

    if (page.kind === 'index' && page.isFirstIndex) {
        const h = document.createElement('div');
        h.className = 'wy-index-heading';
        h.textContent = 'Índice';
        body.appendChild(h);
    } else if (page.sectionTitle) {
        const h = document.createElement('div');
        h.className = 'wy-section-heading';
        h.textContent = page.sectionTitle;
        body.appendChild(h);
    }

    const colsWrap = document.createElement('div');
    colsWrap.className = 'wy-cols' + (page.kind === 'index' ? ' wy-cols-index' : '');

    for (let c = 0; c < 2; c++) {
        const colEl = document.createElement('div');
        colEl.className = 'wy-col';
        const items = page.cols[c] || [];

        if (page.kind === 'index') {
            for (const it of items) {
                if (it.kind === 'letter') {
                    const row = document.createElement('div');
                    row.className = 'wy-idx-letter';
                    row.innerHTML = `<span class="wy-idx-circle"></span><span class="wy-idx-rule"></span>`;
                    row.querySelector('.wy-idx-circle').textContent = it.letter;
                    colEl.appendChild(row);
                } else if (it.kind === 'subsec') {
                    const row = document.createElement('div');
                    row.className = 'wy-idx-subsec';
                    row.textContent = it.title;
                    colEl.appendChild(row);
                } else if (it.kind === 'entry') {
                    const row = document.createElement('div');
                    row.className = 'wy-idx-entry';
                    row.innerHTML = `<span class="wy-idx-num"></span><span class="wy-idx-title"></span><span class="wy-idx-pg"></span>`;
                    row.querySelector('.wy-idx-num').textContent = `${it.label}.`;
                    row.querySelector('.wy-idx-title').textContent = it.title;
                    row.querySelector('.wy-idx-pg').textContent = String(it.pageNum);
                    row.addEventListener('click', () => {
                        if (typeof it.pageNum === 'number') goToPage(it.pageNum);
                    });
                    colEl.appendChild(row);
                } else if (it.kind === 'albumEntry') {
                    const row = document.createElement('div');
                    row.className = 'wy-idx-entry wy-idx-album';
                    row.innerHTML = `<span class="wy-idx-title"></span><span class="wy-idx-pg"></span>`;
                    row.querySelector('.wy-idx-title').textContent = it.title;
                    row.querySelector('.wy-idx-pg').textContent = String(it.pageNum);
                    row.addEventListener('click', () => {
                        if (typeof it.pageNum === 'number') goToPage(it.pageNum);
                    });
                    colEl.appendChild(row);
                }
            }
        } else {
            for (const it of items) {
                colEl.appendChild(renderSongItem(it));
            }
        }

        colsWrap.appendChild(colEl);
    }

    body.appendChild(colsWrap);
    container.appendChild(body);

    // Pie con número de página
    const ftr = document.createElement('div');
    ftr.className = 'wy-page-footer';
    ftr.textContent = String(page.pageNum);
    container.appendChild(ftr);
}

function getMaxSpreadIndex() {
    return Math.floor(state.pages.length / 2);
}

function renderSpread() {
    const maxSpread = getMaxSpreadIndex();
    state.spreadIndex = Math.max(0, Math.min(maxSpread, state.spreadIndex));

    const leftPageNum = state.spreadIndex === 0 ? null : state.spreadIndex * 2;
    const rightPageNum = state.spreadIndex === 0 ? 1 : state.spreadIndex * 2 + 1;

    const leftPage = leftPageNum && leftPageNum <= state.pages.length ? state.pages[leftPageNum - 1] : null;
    const rightPage = rightPageNum && rightPageNum <= state.pages.length ? state.pages[rightPageNum - 1] : null;

    renderPageInto(el.pageLeft, leftPage, false);
    renderPageInto(el.pageRight, rightPage, true);

    const activeNum = leftPage ? leftPage.pageNum : (rightPage ? rightPage.pageNum : 1);
    el.inputPageJump.value = String(activeNum);
    el.inputPageJump.max = String(Math.max(1, state.pages.length));
    if (leftPage && rightPage) {
        el.spreadLabel.textContent = `– ${rightPage.pageNum} de ${state.pages.length}`;
    } else {
        el.spreadLabel.textContent = `de ${state.pages.length}`;
    }

    const atStart = state.spreadIndex <= 0;
    const atEnd = state.spreadIndex >= maxSpread;
    el.btnPrevSpread.disabled = atStart;
    el.btnPrevFoot.disabled = atStart;
    el.btnNextSpread.disabled = atEnd;
    el.btnNextFoot.disabled = atEnd;

    applyZoom();
    resolveChordCollisions();
}

function resolveChordCollisions() {
    // Replica exacta del algoritmo \chordx de LaTeX: si dos acordes se solapan, desplaza el siguiente a la derecha
    const scale = state.zoomScale || 1;
    const minGapPx = 3.8;
    const lcs = el.spread.querySelectorAll('.wy-lc');
    for (const lc of lcs) {
        const floats = lc.querySelectorAll('.wy-ch-float');
        if (floats.length < 2) continue;
        let prevRight = -Infinity;
        for (const f of floats) {
            f.style.transform = '';
            const r = f.getBoundingClientRect();
            const leftLogical = r.left / scale;
            const widthLogical = r.width / scale;
            if (leftLogical < prevRight + minGapPx) {
                const shift = (prevRight + minGapPx) - leftLogical;
                f.style.transform = `translateX(${shift.toFixed(2)}px)`;
                prevRight = leftLogical + shift + widthLogical;
            } else {
                prevRight = leftLogical + widthLogical;
            }
        }
    }
}

function applyZoom(anchorClientX = null, anchorClientY = null) {
    const vw = el.viewport.clientWidth;
    const vh = el.viewport.clientHeight;
    if (!vw || !vh) return;
    const spreadW = A5_W * 2 + 4;
    const spreadH = A5_H;
    const prevScale = state.zoomScale || 1;

    if (state.zoomMode === 'fit') {
        const scale = Math.min((vw - 116) / spreadW, (vh - 36) / spreadH);
        state.zoomScale = Math.max(0.35, Math.min(1.4, scale));
    }

    const s = state.zoomScale;
    let relX = 0.5;
    let relY = 0.5;
    if (anchorClientX !== null && anchorClientY !== null && el.spreadSizer) {
        const sizerRect = el.spreadSizer.getBoundingClientRect();
        if (sizerRect.width > 0 && sizerRect.height > 0) {
            relX = (anchorClientX - sizerRect.left) / sizerRect.width;
            relY = (anchorClientY - sizerRect.top) / sizerRect.height;
        }
    }

    if (el.spreadSizer) {
        el.spreadSizer.style.width = `${(spreadW * s).toFixed(1)}px`;
        el.spreadSizer.style.height = `${(spreadH * s).toFixed(1)}px`;
    }
    el.spread.style.width = `${spreadW}px`;
    el.spread.style.height = `${spreadH}px`;
    el.spread.style.transform = `scale(${s.toFixed(4)})`;

    if (anchorClientX !== null && anchorClientY !== null && s !== prevScale && el.spreadSizer) {
        const vpRect = el.viewport.getBoundingClientRect();
        const sizerRect = el.spreadSizer.getBoundingClientRect();
        const targetX = (el.viewport.scrollLeft + (sizerRect.left - vpRect.left)) + relX * (spreadW * s) - (anchorClientX - vpRect.left);
        const targetY = (el.viewport.scrollTop + (sizerRect.top - vpRect.top)) + relY * (spreadH * s) - (anchorClientY - vpRect.top);
        el.viewport.scrollLeft = Math.max(0, targetX);
        el.viewport.scrollTop = Math.max(0, targetY);
    }
}

function setManualZoom(newScale, anchorClientX = null, anchorClientY = null) {
    state.zoomMode = 'manual';
    state.zoomScale = Math.max(0.4, Math.min(2.4, newScale));
    applyZoom(anchorClientX, anchorClientY);
}

function goToPage(pageNum) {
    const clamped = Math.max(1, Math.min(state.pages.length, Number(pageNum) || 1));
    state.spreadIndex = Math.floor(clamped / 2);
    renderSpread();
}

// ============================================================================
// EDICIÓN INSTANTÁNEA (LÍNEA EN BLANCO / SALTO DE COLUMNA / SALTO DE PÁGINA)
// ============================================================================

function updateToolbar() {
    const hasSel = state.selectedLineIdx >= 0 && state.selectedLineIdx < state.lines.length;
    el.btnInsBlank.disabled = !hasSel;
    el.btnInsColbreak.disabled = !hasSel;
    el.btnInsPagebreak.disabled = !hasSel;
    el.btnUndo.disabled = state.undoStack.length === 0;

    if (!hasSel) {
        el.btnDelMarker.classList.add('hidden');
        el.selectionHint.textContent = 'Haz clic en cualquier línea de la página para seleccionarla';
        return;
    }

    const raw = state.lines[state.selectedLineIdx] || '';
    const markerType = getManualMarkerType(raw);
    el.btnDelMarker.classList.toggle('hidden', !isRemovableLine(raw));

    let preview = '';
    if (markerType) {
        preview = `[${MARKERS[markerType].label}]`;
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
        preview = 'Fin de la canción';
    } else {
        preview = raw.trim().slice(0, 42);
    }

    const pg = state.lineToPage[state.selectedLineIdx];
    el.selectionHint.textContent = `Pág. ${pg || '?'} · "${preview.slice(0, 48)}${preview.length > 48 ? '…' : ''}"`;
}

function setDirty(flag) {
    state.dirty = flag;
    el.dirtyPill.classList.toggle('hidden', !flag);
}

function pushUndo() {
    state.undoStack.push({
        lines: state.lines.slice(),
        selectedLineIdx: state.selectedLineIdx,
        spreadIndex: state.spreadIndex,
    });
    if (state.undoStack.length > 60) state.undoStack.shift();
}

function repaginate(keepSpread = true) {
    const res = paginateDocument(state.lines, state.pdfMap, state.firstEditedLine);
    state.pages = res.pages;
    state.songs = res.songs;
    state.sectionPages = res.sectionPages;
    state.lineToMulticol = res.lineToMulticol;
    state.lineToPage = res.lineToPage;
    state.chordColor = res.chordColor;
    el.editsPill.textContent = `${res.totalManual} ajuste${res.totalManual === 1 ? '' : 's'}`;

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
}

function insertElement(type) {
    if (state.selectedLineIdx < 0) return;
    const mc = state.lineToMulticol[state.selectedLineIdx] || '\\begin{multicols*}{2}\\fontsize{8.7}{9.9}\\selectfont';
    const endMc = mc.includes('\\begin{multicols*}') ? '\\end{multicols*}' : '\\end{multicols}';
    let latexLine = '';
    if (type === 'blank') latexLine = `\\par\\vspace*{1.05em} ${MARKERS.blank.tag}`;
    else if (type === 'colbreak') latexLine = `\\columnbreak ${MARKERS.colbreak.tag}`;
    else if (type === 'pagebreak') latexLine = `${endMc}\\clearpage${mc} ${MARKERS.pagebreak.tag}`;
    if (!latexLine) return;

    pushUndo();
    const insertAt = state.insertPos === 'before' ? state.selectedLineIdx : state.selectedLineIdx + 1;
    state.lines.splice(insertAt, 0, latexLine);
    state.firstEditedLine = Math.min(state.firstEditedLine, insertAt);
    if (state.insertPos === 'before') {
        state.selectedLineIdx = insertAt + 1;
    }
    setDirty(true);
    repaginate(true);
}

function removeLineAt(lineIdx) {
    if (lineIdx < 0 || lineIdx >= state.lines.length) return;
    pushUndo();
    const isEstrofa = state.lines[lineIdx].trim() === '\\estrofa';
    if (isEstrofa) {
        // Dejar marca invisible para que .layout.json recuerde qué separación de estrofa se eliminó
        state.lines[lineIdx] = '% [sf:del-estrofa]';
        if (state.selectedLineIdx === lineIdx) state.selectedLineIdx = -1;
    } else {
        state.lines.splice(lineIdx, 1);
        if (state.selectedLineIdx === lineIdx) state.selectedLineIdx = -1;
        else if (state.selectedLineIdx > lineIdx) state.selectedLineIdx--;
    }
    state.firstEditedLine = Math.min(state.firstEditedLine, lineIdx);
    setDirty(true);
    repaginate(true);
}

function undo() {
    if (state.undoStack.length === 0) return;
    const prev = state.undoStack.pop();
    state.lines = prev.lines;
    state.selectedLineIdx = prev.selectedLineIdx;
    state.spreadIndex = prev.spreadIndex;
    setDirty(true);
    repaginate(true);
}

// ============================================================================
// CARGA, GUARDADO Y COMPILACIÓN PDF
// ============================================================================

function updatePdfLink(pdfInfo) {
    if (pdfInfo && pdfInfo.exists && state.currentFile) {
        el.btnOpenPdf.href = `/api/cantoral-editor/pdf?name=${encodeURIComponent(state.currentFile)}&t=${Date.now()}`;
        el.btnOpenPdf.classList.remove('hidden');
    } else {
        el.btnOpenPdf.classList.add('hidden');
    }
}

function setDocumentLoadedUI(loaded) {
    if (el.emptyState) el.emptyState.classList.toggle('hidden', loaded);
    el.viewport.classList.toggle('hidden', !loaded);
    el.btnPrevSpread.classList.toggle('hidden', !loaded);
    el.btnNextSpread.classList.toggle('hidden', !loaded);
    el.currentFilePill.classList.toggle('hidden', !loaded);
    el.editsPill.classList.toggle('hidden', !loaded);
    el.btnJumpSong.disabled = !loaded;
    el.btnRefreshLyrics.disabled = !loaded;
    el.btnSaveTex.disabled = !loaded;
    el.btnSaveAs.disabled = !loaded;
    el.btnSaveCompile.disabled = !loaded || !state.hasLualatex;
}

async function openLoadedTexContent(filename, text, fileHandle = null) {
    state.currentFile = filename;
    state.fileHandle = fileHandle;
    state.lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    state.pdfMap = null;
    state.firstEditedLine = Infinity;
    state.selectedLineIdx = -1;
    state.undoStack = [];
    setDirty(false);
    el.currentFilePill.textContent = filename;
    setDocumentLoadedUI(true);
    updatePdfLink({ exists: false });

    // Si el archivo también existe en generador_cantoral/, obtener su pdfMap y enlace PDF
    try {
        const res = await fetch(`/api/cantoral-editor/file?name=${encodeURIComponent(filename)}`);
        if (res.ok) {
            const data = await res.json();
            if (data.content && data.content.replace(/\r\n/g, '\n') === state.lines.join('\n')) {
                state.pdfMap = data.pdfMap || null;
            }
            updatePdfLink(data.pdf);
        }
    } catch { /* archivo externo a generador_cantoral/ */ }

    repaginate(false);
}

async function triggerLocalFilePicker() {
    if (state.currentFile && state.dirty) {
        if (!confirm('Tienes cambios sin guardar en el documento actual. ¿Abrir otro archivo igualmente?')) return;
    }

    if (typeof window.showOpenFilePicker === 'function') {
        try {
            const [handle] = await window.showOpenFilePicker({
                multiple: false,
                types: [{ description: 'Documento LaTeX (.tex)', accept: { 'application/x-tex': ['.tex'], 'text/plain': ['.tex'] } }],
            });
            if (!handle) return;
            const file = await handle.getFile();
            const text = await file.text();
            await openLoadedTexContent(file.name, text, handle);
            return;
        } catch (err) {
            if (err && err.name === 'AbortError') return;
            // Fallback al input[type=file]
        }
    }

    el.inputLocalTex.value = '';
    el.inputLocalTex.click();
}

async function refreshFilesList() {
    try {
        const res = await fetch('/api/cantoral-editor/files');
        const data = await res.json();
        if (res.ok) {
            state.files = data.files || [];
            state.hasLualatex = !!data.hasLualatex;
            if (!state.hasLualatex) {
                el.btnSaveCompile.disabled = true;
                el.btnSaveCompile.title = 'lualatex no está instalado en este equipo';
            }
        }
    } catch { /* silencioso */ }
    return state.files;
}

async function loadFilesList() {
    setDocumentLoadedUI(false);
    await refreshFilesList();
}

function upgradeLegacyLayoutTex(tex) {
    let out = tex;
    // 1. Sustituir el antiguo \needspace{7\baselineskip} en \cancion (que en multicols provoca saltos prematuros)
    const oldCancion = [
        '\\newcommand{\\cancion}[5]{%',
        '  \\par\\needspace{7\\baselineskip}\\vspace{1.55em}%',
        '  \\phantomsection\\label{c#1}%',
        '  \\pdfbookmark[2]{#2. #3}{bm#1}%',
        '  \\settowidth{\\songnumw}{\\songnumfont #2.\\hspace{1.2mm}}%',
        '  {\\noindent\\hangindent=\\songnumw\\hangafter=1{\\songnumfont #2.\\hspace{1.2mm}}{\\songtitlefont #3}\\par}%',
        '  \\if\\relax\\detokenize{#4#5}\\relax',
        '    \\vspace{0.58em}%',
        '  \\else',
        '    \\nointerlineskip\\vspace{1.8pt}%',
        '    {\\noindent\\hspace*{\\songnumw}%',
        '      \\parbox[t]{\\dimexpr\\linewidth-\\songnumw\\relax}{%',
        '        \\footnotesize%',
        '        \\if\\relax\\detokenize{#4}\\relax\\else{\\color{gris}\\textit{#4}}\\fi',
        '        \\if\\relax\\detokenize{#5}\\relax\\else\\hfill\\mbox{\\normalfont\\footnotesize\\color{ink}#5}\\fi',
        '      }\\par}%',
        '    \\vspace{0.58em}%',
        '  \\fi}',
    ].join('\n');
    const newCancion = [
        '\\newcommand{\\cancion}[5]{%',
        '  \\par\\penalty-100\\vspace{1.55em}%',
        '  \\phantomsection\\label{c#1}%',
        '  \\pdfbookmark[2]{#2. #3}{bm#1}%',
        '  \\settowidth{\\songnumw}{\\songnumfont #2.\\hspace{1.2mm}}%',
        '  \\vbox{%',
        '    {\\noindent\\hangindent=\\songnumw\\hangafter=1{\\songnumfont #2.\\hspace{1.2mm}}{\\songtitlefont #3}\\par}%',
        '    \\if\\relax\\detokenize{#4#5}\\relax\\else',
        '      \\nointerlineskip\\vspace{1.8pt}%',
        '      {\\noindent\\hspace*{\\songnumw}%',
        '        \\parbox[t]{\\dimexpr\\linewidth-\\songnumw\\relax}{%',
        '          \\footnotesize%',
        '          \\if\\relax\\detokenize{#4}\\relax\\else{\\color{gris}\\textit{#4}}\\fi',
        '          \\if\\relax\\detokenize{#5}\\relax\\else\\hfill\\mbox{\\normalfont\\footnotesize\\color{ink}#5}\\fi',
        '        }\\par}%',
        '    \\fi}%',
        '  \\nobreak\\vskip 0.58em\\nobreak}',
    ].join('\n');
    if (out.includes(oldCancion)) {
        out = out.replace(oldCancion, newCancion);
    }
    // 2. En los bloques de canciones (a partir de la primera \cancion), usar multicols* para que [sf:pagebreak] no rebalancee columnas
    const firstSongPos = out.indexOf('\\cancion{');
    if (firstSongPos !== -1) {
        const songMcStart = out.lastIndexOf('\\begin{multicols}{2}', firstSongPos);
        if (songMcStart !== -1) {
            const before = out.slice(0, songMcStart);
            const after = out.slice(songMcStart)
                .replace(/\\begin\{multicols\}\{2\}/g, '\\begin{multicols*}{2}')
                .replace(/\\end\{multicols\}/g, '\\end{multicols*}');
            out = before + after;
        }
    }
    // 3. Sustituir \estrofa % [sf:blank] por \par\vspace*{1.05em} % [sf:blank] para que TeX no descarte el espacio al principio de una columna/página
    out = out.replace(/^\\estrofa(\s+% \[sf:blank\])$/gm, '\\par\\vspace*{1.05em}$1');
    // 4. Actualizar márgenes antiguos (inner=13mm,outer=13mm,columnsep=8mm) para que quepan líneas de 39 caracteres sin partirse
    out = out.replace(
        'inner=13mm,outer=13mm,headsep=4mm,footskip=7mm,columnsep=8mm',
        'inner=10mm,outer=9mm,headsep=4mm,footskip=7mm,columnsep=6mm'
    );
    out = out.replace(/\\setlength\{\\columnsep\}\{8mm\}/g, '\\setlength{\\columnsep}{6mm}');
    return out;
}

async function saveFile(compilePdf, targetFilename = null) {
    const filename = targetFilename || state.currentFile;
    if (state.isSaving || !filename) return false;
    state.isSaving = true;
    el.btnSaveTex.disabled = true;
    el.btnSaveAs.disabled = true;
    el.btnSaveCompile.disabled = true;

    if (compilePdf) {
        el.pdfOverlayText.textContent = `Compilando ${filename} con LuaLaTeX...`;
        el.pdfOverlay.classList.remove('hidden');
    }

    try {
        const upgraded = upgradeLegacyLayoutTex(state.lines.join('\n'));
        state.lines = upgraded.split('\n');

        // Si se abrió con showOpenFilePicker y no estamos haciendo Guardar como…, escribir también en el archivo original del disco
        if (!targetFilename && state.fileHandle && typeof state.fileHandle.createWritable === 'function') {
            try {
                const writable = await state.fileHandle.createWritable();
                await writable.write(upgraded);
                await writable.close();
            } catch { /* si el usuario denegó permiso de escritura local, seguimos guardando en servidor */ }
        }
        if (targetFilename) {
            state.fileHandle = null;
        }

        const res = await fetch('/api/cantoral-editor/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: filename,
                content: upgraded,
                compilePdf,
            }),
        });
        const data = await res.json();
        if (data.log) {
            el.logPre.textContent = data.log;
            el.btnShowLog.classList.remove('hidden');
        }
        if (!res.ok) {
            if (compilePdf) el.logModal.classList.remove('hidden');
            throw new Error(data.error || 'Error al guardar');
        }
        const switchedFile = filename !== state.currentFile;
        state.currentFile = data.name;
        el.currentFilePill.textContent = data.name;
        setDirty(false);
        if (switchedFile) {
            await refreshFilesList();
        }
        if (compilePdf && data.pdfMap) {
            state.pdfMap = data.pdfMap;
            state.firstEditedLine = Infinity;
            repaginate(true);
        }
        updatePdfLink(data.pdf);
        showToast(data.message || 'Guardado correctamente.', 'ok');
        return true;
    } catch (err) {
        showToast(err.message, 'error');
        return false;
    } finally {
        state.isSaving = false;
        el.btnSaveTex.disabled = false;
        el.btnSaveAs.disabled = false;
        el.btnSaveCompile.disabled = !state.hasLualatex;
        el.pdfOverlay.classList.add('hidden');
    }
}

function normalizeTexFilename(raw) {
    let name = String(raw || '').trim();
    if (!name) return '';
    name = name.replace(/\.tex$/i, '');
    name = name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '');
    return name ? `${name}.tex` : '';
}

function openSaveAsModal() {
    if (!state.currentFile) return;
    const stem = state.currentFile.replace(/\.tex$/i, '');
    el.saveAsName.value = `${stem}_editado.tex`;
    el.saveAsCompile.checked = false;
    el.saveAsCompile.disabled = !state.hasLualatex;
    updateSaveAsHint();
    el.saveAsModal.classList.remove('hidden');
    setTimeout(() => {
        el.saveAsName.focus();
        el.saveAsName.select();
    }, 20);
}

function updateSaveAsHint() {
    const normalized = normalizeTexFilename(el.saveAsName.value);
    if (!normalized) {
        el.saveAsHint.textContent = 'Escribe un nombre válido (letras, números, guiones o guion bajo).';
        el.btnConfirmSaveAs.disabled = true;
        return;
    }
    el.btnConfirmSaveAs.disabled = false;
    const exists = state.files.some((f) => f.name === normalized);
    el.saveAsHint.textContent = exists
        ? `Aviso: "${normalized}" ya existe y se sobrescribirá.`
        : `Se creará generador_cantoral/${normalized}`;
}

// ============================================================================
// MODAL BUSCAR E IR A CANCIÓN (Ctrl+K)
// ============================================================================

function normStr(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function renderJumpResults() {
    const q = normStr(el.jumpSearch.value.trim());
    const matches = state.songs.filter((s) => {
        if (!q) return true;
        return normStr(s.title).includes(q) || normStr(s.num).includes(q) || normStr(s.author).includes(q);
    }).slice(0, 60);

    el.jumpResults.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (const s of matches) {
        const li = document.createElement('li');
        li.className = 'song-item';
        li.innerHTML = `
            <div class="song-item-title">${s.num}. ${s.title}</div>
            <div class="song-item-meta">
                <span class="song-item-author">${s.author || s.section}</span>
                <span class="song-item-tag">Pág. ${s.pageNum}</span>
            </div>
        `;
        li.addEventListener('click', () => {
            el.jumpModal.classList.add('hidden');
            state.selectedLineIdx = s.lineIdx;
            goToPage(s.pageNum);
            updateToolbar();
        });
        frag.appendChild(li);
    }
    el.jumpResults.appendChild(frag);
}

function openJumpModal() {
    el.jumpModal.classList.remove('hidden');
    el.jumpSearch.value = '';
    renderJumpResults();
    setTimeout(() => el.jumpSearch.focus(), 20);
}

// ============================================================================
// EVENTOS
// ============================================================================

el.btnOpenFile.addEventListener('click', triggerLocalFilePicker);
if (el.btnEmptyOpenFile) el.btnEmptyOpenFile.addEventListener('click', triggerLocalFilePicker);
el.inputLocalTex.addEventListener('change', async () => {
    const file = el.inputLocalTex.files && el.inputLocalTex.files[0];
    if (!file) return;
    try {
        const text = await file.text();
        await openLoadedTexContent(file.name, text, null);
    } catch (err) {
        showToast(err.message || 'Error leyendo el archivo', 'error');
    }
});

el.btnPosAfter.addEventListener('click', () => {
    state.insertPos = 'after';
    el.btnPosAfter.classList.add('active');
    el.btnPosBefore.classList.remove('active');
    renderSpread();
});

el.btnPosBefore.addEventListener('click', () => {
    state.insertPos = 'before';
    el.btnPosBefore.classList.add('active');
    el.btnPosAfter.classList.remove('active');
    renderSpread();
});

el.btnInsBlank.addEventListener('click', () => insertElement('blank'));
el.btnInsColbreak.addEventListener('click', () => insertElement('colbreak'));
el.btnInsPagebreak.addEventListener('click', () => insertElement('pagebreak'));
el.btnDelMarker.addEventListener('click', () => {
    if (state.selectedLineIdx >= 0 && isRemovableLine(state.lines[state.selectedLineIdx])) {
        removeLineAt(state.selectedLineIdx);
    }
});

el.chkShowMarkers.addEventListener('change', () => {
    state.showMarkers = el.chkShowMarkers.checked;
    renderSpread();
});

el.btnZoomFit.addEventListener('click', () => { state.zoomMode = 'fit'; applyZoom(); });
el.btnZoomIn.addEventListener('click', () => setManualZoom(state.zoomScale + 0.14));
el.btnZoomOut.addEventListener('click', () => setManualZoom(state.zoomScale - 0.14));

// Zoom del documento con Ctrl + rueda del ratón (sin hacer zoom de la página del navegador)
window.addEventListener('wheel', (ev) => {
    if (!(ev.ctrlKey || ev.metaKey)) return;
    ev.preventDefault();
    const factor = ev.deltaY < 0 ? 1.1 : 1 / 1.1;
    setManualZoom(state.zoomScale * factor, ev.clientX, ev.clientY);
}, { passive: false });

function prevSpread() {
    if (state.spreadIndex > 0) {
        state.spreadIndex--;
        renderSpread();
    }
}
function nextSpread() {
    if (state.spreadIndex < getMaxSpreadIndex()) {
        state.spreadIndex++;
        renderSpread();
    }
}

el.btnPrevSpread.addEventListener('click', prevSpread);
el.btnNextSpread.addEventListener('click', nextSpread);
el.btnPrevFoot.addEventListener('click', prevSpread);
el.btnNextFoot.addEventListener('click', nextSpread);

el.inputPageJump.addEventListener('change', () => goToPage(el.inputPageJump.value));
el.inputPageJump.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') goToPage(el.inputPageJump.value);
});

el.quickJumps.querySelectorAll('.wy-jump-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
        const key = btn.dataset.jump;
        const p = state.sectionPages[key];
        if (p) goToPage(p);
    });
});

async function refreshLyricsKeepingLayout() {
    if (state.isSaving || !state.currentFile) return;
    if (!confirm('Se regenerarán las letras desde data/songs/ conservando todos tus saltos de línea, columna, página y estrofas eliminadas. ¿Continuar?')) {
        return;
    }
    state.isSaving = true;
    if (el.btnRefreshLyrics) el.btnRefreshLyrics.disabled = true;
    el.btnSaveTex.disabled = true;
    el.btnSaveAs.disabled = true;
    el.btnSaveCompile.disabled = true;

    try {
        const upgraded = upgradeLegacyLayoutTex(state.lines.join('\n'));
        const res = await fetch('/api/cantoral-editor/refresh-lyrics', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: state.currentFile, content: upgraded }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error actualizando letras');

        state.lines = String(data.content || '').replace(/\r\n/g, '\n').split('\n');
        state.pdfMap = null;
        state.firstEditedLine = 0;
        state.selectedLineIdx = -1;
        state.undoStack = [];
        setDirty(false);
        repaginate(true);
        showToast(data.message || 'Letras actualizadas conservando tu maquetación.', 'ok');
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        state.isSaving = false;
        if (el.btnRefreshLyrics) el.btnRefreshLyrics.disabled = false;
        el.btnSaveTex.disabled = false;
        el.btnSaveAs.disabled = false;
        el.btnSaveCompile.disabled = !state.hasLualatex;
    }
}

el.btnUndo.addEventListener('click', undo);
if (el.btnRefreshLyrics) el.btnRefreshLyrics.addEventListener('click', refreshLyricsKeepingLayout);
el.btnSaveTex.addEventListener('click', () => saveFile(false));
el.btnSaveAs.addEventListener('click', openSaveAsModal);
el.btnSaveCompile.addEventListener('click', () => saveFile(true));

el.saveAsName.addEventListener('input', updateSaveAsHint);
el.saveAsName.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !el.btnConfirmSaveAs.disabled) el.btnConfirmSaveAs.click();
});
el.btnCloseSaveAs.addEventListener('click', () => el.saveAsModal.classList.add('hidden'));
el.btnCancelSaveAs.addEventListener('click', () => el.saveAsModal.classList.add('hidden'));
el.saveAsModal.addEventListener('click', (ev) => {
    if (ev.target === el.saveAsModal) el.saveAsModal.classList.add('hidden');
});
el.btnConfirmSaveAs.addEventListener('click', async () => {
    const normalized = normalizeTexFilename(el.saveAsName.value);
    if (!normalized) return;
    const compilePdf = el.saveAsCompile.checked;
    el.saveAsModal.classList.add('hidden');
    await saveFile(compilePdf, normalized);
});

el.btnJumpSong.addEventListener('click', openJumpModal);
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
        state.selectedLineIdx = -1;
        renderSpread();
        updateToolbar();
    }
});

window.addEventListener('resize', applyZoom);

document.addEventListener('keydown', (ev) => {
    const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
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
        saveFile(false);
        return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        openJumpModal();
        return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !inInput) {
        ev.preventDefault();
        undo();
        return;
    }
    if (ev.key === 'Escape') {
        el.jumpModal.classList.add('hidden');
        el.logModal.classList.add('hidden');
        el.saveAsModal.classList.add('hidden');
        return;
    }
    if (inInput) return;
    if (ev.key === 'ArrowLeft') { ev.preventDefault(); prevSpread(); }
    else if (ev.key === 'ArrowRight') { ev.preventDefault(); nextSpread(); }
    else if (ev.key.toLowerCase() === 'b' && state.selectedLineIdx >= 0) { ev.preventDefault(); insertElement('blank'); }
    else if (ev.key.toLowerCase() === 'c' && state.selectedLineIdx >= 0) { ev.preventDefault(); insertElement('colbreak'); }
    else if (ev.key.toLowerCase() === 'p' && state.selectedLineIdx >= 0) { ev.preventDefault(); insertElement('pagebreak'); }
    else if ((ev.key === 'Delete' || ev.key === 'Backspace') && state.selectedLineIdx >= 0 && isRemovableLine(state.lines[state.selectedLineIdx])) {
        ev.preventDefault();
        removeLineAt(state.selectedLineIdx);
    }
});

loadFilesList();
