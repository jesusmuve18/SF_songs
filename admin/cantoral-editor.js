'use strict';

// El mismo editor sirve para el panel, donde le responde admin/server.js, y para la página pública (cantorales.html),
// donde todo se hace en el navegador. Las direcciones son relativas porque en cada sitio cuelga de una raíz distinta
const isWeb = document.documentElement.hasAttribute('data-web');
const BASE = new URL('../', document.currentScript.src).href; // en el panel, la raíz del servidor
let web = null; // módulo admin/servidor-web.mjs
const webReady = isWeb ? import('./servidor-web.mjs').then((module) => { web = module; }) : null;

const MARKERS = {
    blank: { tag: '% [sf:blank]', label: 'Línea en blanco', cls: 'wy-m-blank' },
    colbreak: { tag: '% [sf:colbreak]', label: 'Salto de columna', cls: 'wy-m-col' },
    pagebreak: { tag: '% [sf:pagebreak]', label: 'Salto de página', cls: 'wy-m-page' },
};

// Dimensiones lógicas A5 (148mm × 210mm = 419.53pt × 595.28pt -> 559.4 × 793.7 px a 96dpi)
const A5_W = 559.4;
const A5_H = 793.7;
const COL_USABLE_H = 695;          // 183mm (518.74pt = 691.65px) + \maxdepth (~3.3px) exacto de LuaLaTeX
const COL_USABLE_H_BANNER = 567;   // Descontando el banner de disco (36mm) + hueco
const SECTION_TITLE_H = 93.9;      // Lo que baja las columnas un título de apartado (\cabeceraseccion)
const COL_USABLE_H_INDEX = 693.4;  // Columnas de los índices
const INDEX_TITLE_H = 77;          // Lo que baja las columnas el título de un índice, en su primera página

// Alturas exactas en px calibradas contra pdftotext -bbox del PDF de LuaLaTeX
const H_LC = 23.81;        // 17.86pt exactos por línea con acordes
const H_LT = 15.08;        // 11.31pt exactos por línea sin acordes
const H_SOLO = 18.4;       // 13.8pt por línea solo acordes
const H_COMMENT = 15.08;
const H_ESTROFA = 12.33;   // 9.25pt exactos de separación entre estrofas
const H_FINCANCION = 9.0;  // 6.75pt tras \fincancion
const H_CANCION_TOP = 20.5; // \vspace{1.55em} (descartado al principio de columna como en TeX)

// Imágenes insertadas: tamaños en mm, los mismos que van al .tex
const PX_PER_MM = A5_W / 148;
const PX_PER_TEXPT = 96 / 72.27;   // LuaLaTeX mide en puntos TeX
const IMG_GAP_MM = 1.2;            // Margen por encima y por debajo (\kern en la línea LaTeX)
const OVER_LYRIC = '\\sobreletra{';
const CHORD_ROW_TAG = '% [sf:chordrow:';
const BLANK_DEFAULT_MM = 3.21;     // 1.05em, lo mismo que la separación entre estrofas
const BLANK_MIN_MM = 0.5;
const BLANK_MAX_MM = 175;          // más no cabe en una columna
const IMG_MIN_MM = 3;
const IMG_MAX_W_MM = 61.5;         // Ancho exacto de columna
const IMG_MAX_WIDE_MM = 129;       // Las dos columnas y el hueco entre ellas
const COL_STEP_MM = 67.5;          // Distancia entre el inicio de una columna y el de la otra
// Imagen a dos columnas: reserva su alto en su columna y se extiende sobre la otra. TeX mira al componer la
// página en qué columna ha caído. Deben coincidir con los de generador-cantoral.mjs
const WIDE_BEFORE = String.raw`\latelua{pdf.print("origin","q 1 0 0 1 "..(pdf.getpos()>tex.dimen.paperwidth/2 and -191.339 or 0).." 0 cm ")}\hbox to0pt{\hbox to129mm{\hss`;
const WIDE_AFTER = String.raw`\hss}\hss}\latelua{pdf.print("origin","Q ")}\hss`;
const IMG_MAX_H_MM = 180;          // 183 mm de columna menos los márgenes
// Del borde superior del cuerpo de página a la línea base de cada fila del índice colocada arriba del todo
const INDEX_BASELINE = { letter: 49 + 14.2, subsec: 49 + 11.4, entry: 49 + 12.37, albumEntry: 49 + 12.37 };
// Filas del índice tal como las coloca LuaLaTeX: alto, espacio de arriba que se pierde al empezar columna y
// línea base si es la primera de la página. Son las que da measureIndex() en el servidor
const INDEX_ROW = {
    letter: { h: 35, gap: 12.85, base: 62.97 },
    subsec: { h: 37.57, gap: 9.26, base: 60.61 },
    entry: { h: 17.4, gap: 3.45, base: 61.22 },
    albumEntry: { h: 17.93, gap: 3.98, base: 61.22 },
};
const INDEX_LINE_H = 13.95;        // Cada renglón de más de una entrada
const INDEX_LETTER_SLACK = 310;    // \needspace: hasta este hueco, TeX prefiere cortar la columna delante de una letra
const TEX_MAXDEPTH_PX = 3.3;       // Parte de COL_USABLE_H que solo pueden ocupar los descendentes
const IMAGE_RE = /% \[sf:image:([A-Za-z0-9_-]+\.(?:png|jpe?g))\|([0-9.]+)\|([0-9.]+)\|([01])(?:\|([0-9.]+),([0-9.]+),([0-9.]+),([0-9.]+))?(\|2col)?\]/;
const FOLDER_IMAGE_RE = /\.(?:png|jpe?g|webp|gif|bmp|avif)$/i;

// Distancia (px) del borde superior a la línea base que da el CSS a cada tipo de línea; se compensa
// al dibujar para que la línea base caiga donde la pone TeX
const TEXT_BASELINE = { lc: 20.8, lt: 10.34, soloacordes: 12.3, comentario: 10, cancion: 10.05 };
const TITLE_BASELINE = 9.6;

const el = {
    btnLinkImages: document.getElementById('btn-link-images'),
    inputImageFolder: document.getElementById('input-image-folder'),
    btnInsImage: document.getElementById('btn-ins-image'),
    imgPanel: document.getElementById('img-panel'),
    imgWidth: document.getElementById('img-width'),
    imgHeight: document.getElementById('img-height'),
    imgLock: document.getElementById('img-lock'),
    imgSizeFields: document.getElementById('img-size-fields'),
    imgCropActions: document.getElementById('img-crop-actions'),
    btnWide: document.getElementById('btn-wide'),
    imgOverlap: document.getElementById('img-overlap'),
    btnCrop: document.getElementById('btn-crop'),
    btnUncrop: document.getElementById('btn-uncrop'),
    btnCropOk: document.getElementById('btn-crop-ok'),
    btnCropCancel: document.getElementById('btn-crop-cancel'),
    btnMoveUp: document.getElementById('btn-move-up'),
    btnMoveDown: document.getElementById('btn-move-down'),
    zoomRange: document.getElementById('zoom-range'),
    imgName: document.getElementById('img-name'),
    imgWidthRange: document.getElementById('img-width-range'),
    imgHeightRange: document.getElementById('img-height-range'),
    btnCloseImgPanel: document.getElementById('btn-close-img-panel'),
    menubar: document.getElementById('menubar'),
    imageModal: document.getElementById('image-modal'),
    imageGrid: document.getElementById('image-grid'),
    imageFolders: document.getElementById('image-folders'),
    imageBrowser: document.getElementById('image-browser'),
    imageCrumbs: document.getElementById('image-crumbs'),
    imageSearch: document.getElementById('image-search'),
    imagePreview: document.getElementById('image-preview'),
    imagePreviewEmpty: document.getElementById('image-preview-empty'),
    imagePreviewName: document.getElementById('image-preview-name'),
    btnInsertImage: document.getElementById('btn-insert-image'),
    imageEmpty: document.getElementById('image-empty'),
    imagePreviewUsed: document.getElementById('image-preview-used'),
    repeatModal: document.getElementById('repeat-modal'),
    repeatImage: document.getElementById('repeat-image'),
    repeatText: document.getElementById('repeat-text'),
    btnCancelRepeat: document.getElementById('btn-cancel-repeat'),
    btnApplyRepeat: document.getElementById('btn-apply-repeat'),
    blankPanel: document.getElementById('blank-panel'),
    blankHeight: document.getElementById('blank-height'),
    blankHeightRange: document.getElementById('blank-height-range'),
    btnCloseBlankPanel: document.getElementById('btn-close-blank-panel'),
    songPanel: document.getElementById('song-panel'),
    songName: document.getElementById('song-name'),
    btnFoldSong: document.getElementById('btn-fold-song'),
    songFields: document.getElementById('song-fields'),
    btnCloseSongPanel: document.getElementById('btn-close-song-panel'),
    songVersionField: document.getElementById('song-version-field'),
    songToneField: document.getElementById('song-tone-field'),
    songTone: document.getElementById('song-tone'),
    songFirstChord: document.getElementById('song-first-chord'),
    songCapoField: document.getElementById('song-capo-field'),
    songCapo: document.getElementById('song-capo'),
    btnResetSong: document.getElementById('btn-reset-song'),
    songStartField: document.getElementById('song-start-field'),
    songStart: document.getElementById('song-start'),
    songMissing: document.getElementById('song-missing'),
    btnCleanSong: document.getElementById('btn-clean-song'),
    btnFindSong: document.getElementById('btn-find-song'),
    btnRemoveSong: document.getElementById('btn-remove-song'),
    imgZoomField: document.getElementById('img-zoom-field'),
    imgZoomRange: document.getElementById('img-zoom-range'),
    imgZoomValue: document.getElementById('img-zoom-value'),
    btnCloseImage: document.getElementById('btn-close-image'),
    btnTutorial: document.getElementById('btn-tutorial'),
    btnNew: document.getElementById('btn-new'),
    btnEmptyNew: document.getElementById('btn-empty-new'),
    btnSongs: document.getElementById('btn-songs'),
    btnCover: document.getElementById('btn-cover'),
    composerModal: document.getElementById('composer-modal'),
    composerTitle: document.getElementById('composer-title'),
    composer: document.getElementById('composer'),
    composerCount: document.getElementById('composer-count'),
    btnCloseComposer: document.getElementById('btn-close-composer'),
    btnCancelComposer: document.getElementById('btn-cancel-composer'),
    btnApplyComposer: document.getElementById('btn-apply-composer'),
    lyricsModal: document.getElementById('lyrics-modal'),
    lyricsBody: document.getElementById('lyrics-body'),
    btnCloseLyrics: document.getElementById('btn-close-lyrics'),
    btnCancelLyrics: document.getElementById('btn-cancel-lyrics'),
    btnApplyLyrics: document.getElementById('btn-apply-lyrics'),
    btnOpenFile: document.getElementById('btn-open-file'),
    btnEmptyOpenFile: document.getElementById('btn-empty-open-file'),
    inputLocalFile: document.getElementById('input-local-file'),
    emptyState: document.getElementById('wy-empty-state'),
    recent: document.getElementById('wy-recent'),
    recentList: document.getElementById('wy-recent-list'),
    fileName: document.getElementById('file-name'),
    dirtyPill: document.getElementById('dirty-pill'),
    btnJumpSong: document.getElementById('btn-jump-song'),
    btnUndo: document.getElementById('btn-undo'),
    btnRedo: document.getElementById('btn-redo'),
    btnRefreshLyrics: document.getElementById('btn-refresh-lyrics'),
    btnSaveTex: document.getElementById('btn-save-tex'),
    btnSaveAs: document.getElementById('btn-save-as'),
    btnSaveCompile: document.getElementById('btn-save-compile'),
    btnOpenPdf: document.getElementById('btn-open-pdf'),
    btnPosAfter: document.getElementById('btn-pos-after'),
    btnPosBefore: document.getElementById('btn-pos-before'),
    btnInsBlank: document.getElementById('btn-ins-blank'),
    btnInsColbreak: document.getElementById('btn-ins-colbreak'),
    btnInsPagebreak: document.getElementById('btn-ins-pagebreak'),
    btnDelMarker: document.getElementById('btn-del-marker'),
    selectionHint: document.getElementById('wy-selection-hint'),
    chkShowMarkers: document.getElementById('chk-show-markers'),
    btnMarkers: document.getElementById('btn-markers'),
    chkBn: document.getElementById('chk-bn'),
    btnBn: document.getElementById('btn-bn'),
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
    btnChordSheets: document.getElementById('btn-chord-sheets'),
    chordsModal: document.getElementById('chords-modal'),
    chordsPicker: document.getElementById('chords-picker'),
    btnCloseChords: document.getElementById('btn-close-chords'),
    btnRemoveChords: document.getElementById('btn-remove-chords'),
    btnCancelChords: document.getElementById('btn-cancel-chords'),
    btnApplyChords: document.getElementById('btn-apply-chords'),
    toast: document.getElementById('toast'),
    // Solo en la página pública
    printModal: document.getElementById('print-modal'),
    printWarning: document.getElementById('print-warning'),
    btnPrint: document.getElementById('btn-print'),
    btnCancelPrint: document.getElementById('btn-cancel-print'),
    btnClosePrint: document.getElementById('btn-close-print'),
};

const state = {
    docId: '',            // carpeta de trabajo del documento en el servidor
    currentFile: '',
    fileHandle: null,     // archivo .cgsf del disco en el que se guarda (null: aún no se ha elegido)
    lines: [],
    pages: [],            // Array de páginas A5 paginadas en memoria
    texts: { titulo: 'Cantoral', edicion: '', presentacion: '' }, // los de la portada y la presentación
    cover: null,          // portada propia: { file, fill }
    songs: [],            // [{ uid, num, title, author, section, pageNum, lineIdx }]
    sectionPages: {},     // { cover, index, firstLines, songs, albums, chords }
    lineToMulticol: {},   // lineIdx -> \begin{multicols}... activo en esa línea
    lineToPage: {},       // lineIdx -> pageNum (1-based)
    chordColor: '#C0392B',
    spreadIndex: 0,       // 0 => (-, 1), 1 => (2, 3), 2 => (4, 5)...
    selectedLineIdx: -1,
    insertPos: 'after',   // 'after' | 'before'
    showMarkers: true,
    isBn: false,          // cantoral en blanco y negro (bloque [sf:bn] del preámbulo)
    zoomMode: 'fit',      // 'fit' | 'manual'
    zoomScale: 1,
    dirty: false,
    metrics: null,        // medidas exactas de LuaLaTeX: { page, lines: línea -> nodos }
    undoStack: [],
    redoStack: [],
    hasLualatex: true,
    isSaving: false,
    imageDirHandle: null, // Carpeta enlazada con showDirectoryPicker (se recuerda entre visitas)
    imageFolderName: '',
    imagePath: '',        // subcarpeta abierta en el selector de imágenes
    imageFiles: null,     // Carpeta enlazada con <input webkitdirectory> (solo esta sesión)
    overlaps: new Map(),  // imágenes a dos columnas que pisan contenido: línea -> página
    imageRatios: {},      // archivo -> alto/ancho original
    crop: null,           // recorte en curso: { lineIdx, rect: { l, t, r, b } }
};

let toastTimer = null;

function showToast(msg, type = 'ok') {
    el.toast.textContent = msg;
    el.toast.className = `toast ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), type === 'error' ? 8000 : 4000);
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
    if (parseBlankHeight(t) !== null) return 'blank';
    if (t.includes(MARKERS.colbreak.tag)) return 'colbreak';
    if (t.includes(MARKERS.pagebreak.tag)) return 'pagebreak';
    if (IMAGE_RE.test(t)) return 'image';
    return null;
}

/** Alto en mm de una línea en blanco, o null si no lo es. */
function parseBlankHeight(line) {
    const t = String(line || '');
    if (t.includes(MARKERS.blank.tag)) return BLANK_DEFAULT_MM;
    const m = t.match(/% \[sf:blank:([0-9.]+)\]/);
    return m ? Number(m[1]) : null;
}

/** Línea LaTeX de un espacio en blanco. Debe coincidir con opTex() de generador-cantoral.mjs. */
function buildBlankLine(h = BLANK_DEFAULT_MM) {
    if (h === BLANK_DEFAULT_MM) return `\\par\\vspace*{1.05em} ${MARKERS.blank.tag}`;
    return `\\par\\vspace*{${h.toFixed(2)}mm} % [sf:blank:${h.toFixed(2)}]`;
}

function parseImageLine(line) {
    const m = String(line || '').match(IMAGE_RE);
    if (!m) return null;
    const crop = m[5] ? { l: Number(m[5]), t: Number(m[6]), r: Number(m[7]), b: Number(m[8]) } : null;
    return { file: m[1], w: Number(m[2]), h: Number(m[3]), lock: m[4] === '1', crop, wide: Boolean(m[9]) };
}

const NO_CROP = { l: 0, t: 0, r: 0, b: 0 };

/** Tamaño (mm) de la imagen entera cuando w × h es solo la parte visible. */
function fullImageSize({ w, h, crop }) {
    const c = crop || NO_CROP;
    return { w: w / (1 - c.l - c.r), h: h / (1 - c.t - c.b) };
}

/** Proporción alto/ancho de la parte visible, a partir de las dimensiones originales del archivo. */
function visibleRatio(image) {
    const original = state.imageRatios[image.file];
    const c = image.crop || NO_CROP;
    return original ? original * (1 - c.t - c.b) / (1 - c.l - c.r) : image.h / image.w;
}

// Debe coincidir con imageTex() de generador-cantoral.mjs
const maxImageWidth = (image) => (image.wide ? IMG_MAX_WIDE_MM : IMG_MAX_W_MM);

function buildImageLine({ file, w, h, lock, crop, wide }) {
    const ws = w.toFixed(2);
    const hs = h.toFixed(2);
    let graphic = `\\includegraphics[width=${ws}mm,height=${hs}mm]{imagenes/${file}}`;
    let cropTag = '';
    if (crop) {
        const full = fullImageSize({ w: Number(ws), h: Number(hs), crop });
        const mm = (v) => `${v.toFixed(2)}mm`;
        graphic = `\\begin{tikzpicture}\\clip(0,0)rectangle(${ws}mm,${hs}mm);`
            + `\\node[anchor=south west,inner sep=0pt,outer sep=0pt]at(${mm(0 - crop.l * full.w)},${mm(0 - crop.b * full.h)})`
            + `{\\includegraphics[width=${mm(full.w)},height=${mm(full.h)}]{imagenes/${file}}};\\end{tikzpicture}`;
        cropTag = `|${[crop.l, crop.t, crop.r, crop.b].map((v) => v.toFixed(4)).join(',')}`;
    }
    return `\\par\\nointerlineskip\\noindent\\vbox{\\kern${IMG_GAP_MM}mm\\hbox to\\linewidth{${wide ? WIDE_BEFORE : '\\hss'}${graphic}`
        + `${wide ? WIDE_AFTER : '\\hss'}}\\kern${IMG_GAP_MM}mm}\\par % [sf:image:${file}|${ws}|${hs}|${lock ? 1 : 0}${cropTag}${wide ? '|2col' : ''}]`;
}

/** Dirección de una imagen o portada del cantoral abierto: assetUrl('imagenes', 'foto.png'). */
function assetUrl(folder, file) {
    return web ? web.assetUrl(state.docId, `${folder}/${file}`) : `/api/cantoral-editor/doc/${state.docId}/${folder}/${encodeURIComponent(file)}`;
}

const imageAssetUrl = (file) => assetUrl('imagenes', file);

function isRemovableLine(line) {
    const t = String(line || '').trim();
    return Boolean(getManualMarkerType(t)) || t in REMOVED_SPACE;
}

// Espacios propios de la canción que se pueden quitar, y la marca invisible que queda en su lugar
// para que .layout.json lo recuerde
const REMOVED_SPACE = {
    '\\estrofa': '% [sf:del-estrofa]',
    '\\fincancion': '\\par % [sf:del-fincancion]',
};

/** Línea que cierra una canción, conserve o no su espacio final. */
function isSongEnd(line) {
    const t = String(line || '').trim();
    return t === '\\fincancion' || t === REMOVED_SPACE['\\fincancion'];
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

// Analizar las líneas es lo más caro de repaginar y casi todas se repiten entre una edición y la siguiente
function memoize(fn) {
    const cache = new Map();
    return (key) => {
        let v = cache.get(key);
        if (v === undefined) {
            v = fn(key);
            cache.set(key, v);
        }
        return v;
    };
}

const parseLcContent = memoize((rawBody) => {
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
});

// ============================================================================
// MOTOR DE PAGINACIÓN INSTANTÁNEA A5 A DOS COLUMNAS (<5 ms)
// ============================================================================

function estimateTitleLines(num, title) {
    const chars = `${num}. ${title}`.length;
    return Math.max(1, Math.ceil(chars / 29));
}

const parseMeasuredNodes = memoize((raw) => raw.split(' ').map((tok) => {
    const [a, b] = tok.slice(1).split(',').map(Number);
    if (tok[0] === 'b') return { t: 'b', h: a * PX_PER_TEXPT, d: b * PX_PER_TEXPT };
    if (tok[0] === 'p') return { t: 'p', p: a };
    return tok[0] === 'w' ? { t: 'w' } : { t: tok[0], w: a * PX_PER_TEXPT };
}));

/**
 * Nodos TeX de un elemento, en px: b=caja(alto,profundidad), g=glue, k=kern, p=penalti, w=otros.
 * Con medidas de LuaLaTeX son exactos; mientras llegan (o si no está instalado) se estiman.
 */
function itemNodes(item, line, metrics) {
    if (item.kind === 'image') return [{ t: 'g', w: 0 }, { t: 'b', h: item.height, d: 0 }];
    const key = item.kind === 'marker' ? '\\par\\vspace*{1.05em}' : line;
    const raw = metrics && metrics.lines[key];
    if (raw) {
        const nodes = parseMeasuredNodes(raw);
        if (item.kind !== 'marker' || item.blankMm === BLANK_DEFAULT_MM) return nodes;
        // Con otro alto los nodos son los mismos: solo cambia el espacio
        return nodes.map((n) => (n.t === 'g' && n.w > 0 ? { ...n, w: item.height } : n));
    }
    if (item.kind === 'marker') return [{ t: 'b', h: 0, d: 0 }, { t: 'p', p: 10000 }, { t: 'g', w: item.height }];
    if (item.kind === 'estrofa' || item.kind === 'fincancion') return [{ t: 'g', w: item.height }];
    const box = { t: 'b', h: item.height - TEX_MAXDEPTH_PX, d: TEX_MAXDEPTH_PX };
    if (item.kind === 'cancion') return [{ t: 'p', p: -100 }, { t: 'g', w: item.topGap }, box, { t: 'p', p: 10000 }];
    return [{ t: 'g', w: 0 }, box];
}

/**
 * Reparte en columnas los elementos situados entre dos saltos manuales, con las reglas de \vsplit de TeX:
 * solo se corta en puntos legales, la columna se llena todo lo posible y el espacio inicial se descarta.
 * `limitFor(n)` da el alto de la columna n-ésima. Devuelve [{ col, item, y, h, base }] y la última columna.
 */
function breakIntoColumns(entries, limitFor, topSkip, maxDepth) {
    const nodes = [];
    for (const { item, nodes: own } of entries) for (const n of own) nodes.push({ ...n, item });
    const placed = [];
    const placedItems = new Set();
    const isContent = (n) => n.t === 'b' || n.t === 'w';
    let lastContent = nodes.length - 1;
    while (lastContent >= 0 && !isContent(nodes[lastContent])) lastContent--;
    let col = 0;
    let start = 0;

    for (;;) {
        const limit = limitFor(col);
        const tops = new Map();   // elemento -> { y, h, base, at } en esta columna
        let y = 0;                // alto acumulado sin la profundidad de la última caja
        let depth = 0;
        let empty = true;
        let breakAt = -1;
        let i = start;
        for (; i < nodes.length; i++) {
            const n = nodes[i];
            if (empty && (n.t === 'g' || n.t === 'k' || n.t === 'p')) continue; // descartado al abrir columna
            const prev = nodes[i - 1];
            const legal = !empty && ((n.t === 'g' && (prev.t === 'b' || prev.t === 'w')) || (n.t === 'p' && n.p < 10000));
            if (legal) {
                if (y > limit + 0.01 && breakAt !== -1) break;
                breakAt = i;
                if (y > limit + 0.01) break;
            }
            if (n.t === 'b') {
                if (empty) y += Math.max(0, topSkip - n.h);
                else y += depth;
                const top = y;
                y += n.h;
                depth = n.d;
                if (depth > maxDepth) { y += depth - maxDepth; depth = maxDepth; }
                empty = false;
                const cur = tops.get(n.item);
                if (cur) cur.h = top + n.h + n.d - cur.y;
                else tops.set(n.item, { y: top, h: n.h + n.d, base: n.h, at: i });
            } else if (n.t === 'g' || n.t === 'k') {
                const cur = tops.get(n.item);
                const top = y + depth;
                y = top + n.w;
                depth = 0;
                if (cur && n.item.kind === 'marker') cur.h += n.w;
                else if (!cur && (n.item.kind === 'estrofa' || n.item.kind === 'fincancion') && n.w > 0) {
                    tops.set(n.item, { y: top, h: n.w, base: 0, at: i });
                }
            }
        }
        const finished = i >= nodes.length && (y <= limit + 0.01 || breakAt === -1);
        const end = finished ? nodes.length : breakAt;
        for (const [item, pos] of tops) {
            if (pos.at >= end) continue;
            // Una línea partida entre dos columnas se dibuja entera en la primera
            if (placedItems.has(item)) continue;
            placedItems.add(item);
            placed.push({ col, item, ...pos });
        }
        if (finished) return { placed, lastCol: col, endY: empty ? 0 : y + depth };
        start = end;
        if (start > lastContent) return { placed, lastCol: col, endY: y + depth };
        col++;
    }
}

const indexTitleLines = new Map(); // texto de una entrada del índice -> renglones que ocupa

/** Cuántos renglones ocupa cada entrada del índice, según los parte el navegador con la misma letra y ancho. */
function countIndexLines(items) {
    const pending = items.filter((it) => it.kind === 'entry' && !indexTitleLines.has(it.title));
    if (pending.length > 0) {
        const sheet = document.createElement('div');
        sheet.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden';
        const node = document.createElement('div');
        sheet.append(node);
        document.body.append(sheet);
        renderPageInto(node, { pageNum: 1, kind: 'index', cols: [pending.map((it) => ({ ...it, base: undefined })), []] }, true);
        node.querySelectorAll('.wy-idx-title').forEach((title, i) => {
            indexTitleLines.set(pending[i].title, Math.max(1, Math.round(title.offsetHeight / INDEX_LINE_H)));
        });
        sheet.remove();
    }
    return items.map((it) => (it.kind === 'entry' ? indexTitleLines.get(it.title) : 1));
}

/**
 * Reparte un índice en columnas como TeX, para cuando no hay medidas de LuaLaTeX: si el hueco que queda no es muy
 * grande, la columna se corta delante de la última letra que quepa. Devuelve [{ pageNum, col, base }].
 */
function layoutIndex(items, firstPage, canCount) {
    const lines = canCount ? countIndexLines(items) : items.map((it) => (it.kind === 'entry' && it.title.length > 26 ? 2 : 1));
    const placed = [];
    for (let column = 0; placed.length < items.length; column++) {
        const pageNum = firstPage + Math.floor(column / 2);
        const titleH = pageNum === firstPage ? INDEX_TITLE_H : 0;
        const limit = COL_USABLE_H_INDEX - titleH;
        const from = placed.length;
        let y = 0;
        let cut = 0;
        let i = from;
        for (; i < items.length; i++) {
            const row = INDEX_ROW[items[i].kind];
            const gap = i === from ? 0 : row.gap;
            if (i > from && ['letter', 'subsec'].includes(items[i].kind) && limit - y < INDEX_LETTER_SLACK) cut = i;
            const h = row.h - row.gap + gap + (lines[i] - 1) * INDEX_LINE_H;
            if (i > from && y + h > limit) break;
            placed.push({ pageNum, col: column % 2, base: row.base + titleH + y + gap });
            y += h;
        }
        if (i < items.length && cut) placed.length = cut;
    }
    return placed;
}

function paginateDocument(lines, metrics = null) {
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
    const sectionPages = { cover: 1, index: 0, firstLines: 0, songs: 0, albums: 0, chords: 0 };
    const songPageByUid = {};
    const sectionPageByName = {};
    let totalManual = 0;
    const removedLines = []; // espacios de la canción que se han borrado

    // Página 1: Portada
    pages.push({ pageNum: 1, kind: 'cover', title: coverTitle });
    // Página 2: Presentación
    pages.push({ pageNum: 2, kind: 'presentation' });

    // Localizar los índices (por título y por primera frase) y los bloques de canciones
    const indexItems = [];
    const indexes = []; // { title, start }: dónde empieza cada uno en indexItems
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
            const title = t.match(/^\\cabeceraindice\{([^{}]*)\}/)?.[1] || 'Índice';
            indexes.push({ title, start: indexItems.length });
            continue;
        }
        if (inIndex) {
            if (t.startsWith('\\letra{')) {
                const a = readMacroArgs(t, '\\letra', 1);
                if (a) indexItems.push({ src: t, kind: 'letter', letter: unescapeTex(a[0]) });
                continue;
            }
            if (t.startsWith('\\subseccionindice{')) {
                const a = readMacroArgs(t, '\\subseccionindice', 1);
                if (a) indexItems.push({ src: t, kind: 'subsec', title: unescapeTex(a[0]) });
                continue;
            }
            if (t.startsWith('\\entrada{')) {
                const a = readMacroArgs(t, '\\entrada', 3);
                if (a && a.length === 3) {
                    indexItems.push({ src: t, kind: 'entry', uid: a[0], label: unescapeTex(a[1]), title: unescapeTex(a[2]) });
                } else if (a && a.length === 2) {
                    indexItems.push({ src: t, kind: 'entry', uid: a[0], label: unescapeTex(a[0]), title: unescapeTex(a[1]) });
                }
                continue;
            }
            if (t.startsWith('\\entradadisco{')) {
                const a = readMacroArgs(t, '\\entradadisco', 2);
                if (a && a.length >= 2) {
                    indexItems.push({ src: t, kind: 'albumEntry', secKey: unescapeTex(a[0]), title: unescapeTex(a[1]) });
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

        // Hojas de acordes del final (admin/hojas-acordes.mjs)
        if (t.startsWith('\\clearpage\\thumbactivefalse\\renewcommand{\\seccionactual}')) {
            const mSec = t.match(/\\label\{sec:([^}]*)\}/);
            songStream.push({ kind: 'chordsStart', title: mSec ? unescapeTex(mSec[1]) : '' });
            continue;
        }
        if (t.endsWith('% [sf:chordpage]')) {
            songStream.push({ kind: 'chordsPage' });
            continue;
        }
        const chordRowAt = t.indexOf(CHORD_ROW_TAG);
        if (chordRowAt !== -1) {
            try {
                songStream.push({ kind: 'chordsRow', row: JSON.parse(t.slice(chordRowAt + CHORD_ROW_TAG.length, -1)) });
            } catch { /* fila estropeada a mano: no se dibuja, pero sigue en el documento */ }
            continue;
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
                    image: imgBase,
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
            const blankMm = parseBlankHeight(t);
            const height = blankMm === BLANK_DEFAULT_MM ? H_ESTROFA : blankMm * PX_PER_MM;
            songStream.push({ kind: 'marker', marker: 'blank', blankMm, lineIdx: i, height, thumbActive, thumbLetter, thumbY, section: currentSection });
            continue;
        }

        if (marker === 'image') {
            const image = parseImageLine(t);
            songStream.push({
                kind: 'image',
                lineIdx: i,
                image,
                height: (image.h + 2 * IMG_GAP_MM) * PX_PER_MM,
                thumbActive,
                thumbLetter,
                thumbY,
                section: currentSection,
            });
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
                section: currentSection,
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
                ...(body.startsWith(OVER_LYRIC)
                    ? { parsed: parseLcContent(body.slice(OVER_LYRIC.length, -1)) } // alineados con la letra de más abajo
                    : { segs: parseStyledTokens(body) }),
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
        if (Object.values(REMOVED_SPACE).includes(t)) {
            removedLines.push(i);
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

    // Las posiciones solo valen para las mismas entradas (las hojas de acordes añaden y quitan alguna)
    const measured = metrics && metrics.index;
    const isIndexStale = Boolean(measured) && (measured.lines.length !== indexItems.length || indexItems.some((it, i) => it.src !== measured.lines[i]));
    const indexAt = measured && !isIndexStale ? measured.positions : null;

    // 2. Paginar primero los índices (con la posición real de cada entrada cuando LuaLaTeX ya la ha medido)
    for (const [n, { title, start }] of indexes.entries()) {
        const end = indexes[n + 1]?.start ?? indexItems.length;
        if (start === end) continue;
        sectionPages[title === structure?.FIRST_LINES_TITLE ? 'firstLines' : 'index'] = pages.length + 1;
        let idxPage = {
            pageNum: pages.length + 1,
            kind: 'index',
            isFirstIndex: true,
            sectionHeader: title,
            cols: [[], []],
        };
        pages.push(idxPage);
        let col = 0;

        function nextIdxCol() {
            if (col === 0) {
                col = 1;
            } else {
                idxPage = {
                    pageNum: pages.length + 1,
                    kind: 'index',
                    isFirstIndex: false,
                    sectionHeader: title,
                    cols: [[], []],
                };
                pages.push(idxPage);
                col = 0;
            }
        }

        const placed = indexAt
            ? indexAt.slice(start, end).map(([pageNum, x, base]) => ({ pageNum, col: x * PX_PER_TEXPT > A5_W / 2 ? 1 : 0, base: base * PX_PER_TEXPT }))
            : layoutIndex(indexItems.slice(start, end), idxPage.pageNum, Boolean(metrics));
        placed.forEach(({ pageNum, col: targetCol, base }, i) => {
            while (idxPage.pageNum < pageNum || (idxPage.pageNum === pageNum && col < targetCol)) nextIdxCol();
            const it = indexItems[start + i];
            it.base = base;
            idxPage.cols[col].push(it);
        });
    }

    // 3. Paginar las canciones y discos
    const page = metrics ? metrics.page : null;
    const topSkip = page ? page.topSkip * PX_PER_TEXPT : 0;
    const maxDepth = page ? page.maxDepth * PX_PER_TEXPT : TEX_MAXDEPTH_PX;
    const fullH = page ? page.textHeight * PX_PER_TEXPT : COL_USABLE_H - TEX_MAXDEPTH_PX;
    let curPage = null;
    let col = 0;
    let maxH = fullH;
    let pending = [];
    let chordsTitle = '';

    const thumbOf = (it) => (it.thumbActive ? { letter: it.thumbLetter, y: it.thumbY } : null);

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
        maxH = opts.banner ? COL_USABLE_H_BANNER : opts.sectionTitle ? fullH - SECTION_TITLE_H : fullH;
        curPage.colHeight = maxH;
    }

    function nextSongCol(itemMeta) {
        if (curPage && col === 0) col = 1;
        else newSongPage({ sectionHeader: itemMeta.section || '', thumb: thumbOf(itemMeta) });
    }

    function ensureSongPage(item) {
        if (curPage) return;
        newSongPage({ sectionHeader: item.section || '', thumb: thumbOf(item) });
        if (!sectionPages.songs) sectionPages.songs = curPage.pageNum;
    }

    /** Coloca lo acumulado desde el último salto manual. Devuelve la altura a la que termina. */
    function flushPending() {
        if (pending.length === 0) return 0;
        const colsLeftHere = 2 - col;
        const firstLimit = maxH;
        const { placed, lastCol, endY } = breakIntoColumns(
            pending, (n) => (n < colsLeftHere ? firstLimit : fullH), topSkip, maxDepth
        );
        const meta = pending[pending.length - 1].item;
        pending = [];
        let at = 0;
        for (const { col: target, item, y, h, base } of placed) {
            while (at < target) { nextSongCol(item); at++; }
            Object.assign(item, { y, boxH: h, base, col });
            if (item.thumbActive) curPage.thumb = thumbOf(item);
            curPage.cols[col].push(item);
            lineToPage[item.lineIdx] = curPage.pageNum;
            if (item.kind === 'cancion') {
                songPageByUid[item.uid] = curPage.pageNum;
                songs.push({
                    uid: item.uid,
                    num: item.num,
                    title: item.title,
                    author: item.author,
                    section: item.section || 'Canciones',
                    pageNum: curPage.pageNum,
                    lineIdx: item.lineIdx,
                });
            }
        }
        while (at < lastCol) { nextSongCol(meta); at++; }
        return endY;
    }

    for (const item of songStream) {
        if (item.kind === 'startSongsPool') {
            flushPending();
            newSongPage({ sectionHeader: item.section });
            if (!sectionPages.songs) sectionPages.songs = curPage.pageNum;
            continue;
        }
        if (item.kind === 'albumBanner' || item.kind === 'sectionHeader') {
            flushPending();
            newSongPage({
                sectionHeader: item.title,
                banner: item.kind === 'albumBanner' ? { title: item.title, image: item.image } : null,
                sectionTitle: item.kind === 'sectionHeader' ? item.title : null,
            });
            sectionPageByName[item.title] = curPage.pageNum;
            if (item.kind === 'albumBanner') sectionPages.albums ||= curPage.pageNum;
            sectionPages.songs ||= curPage.pageNum;
            continue;
        }

        if (item.kind === 'chordsStart' || item.kind === 'chordsPage') {
            flushPending();
            chordsTitle = item.title ?? chordsTitle;
            pages.push({ pageNum: pages.length + 1, kind: 'chords', sectionHeader: chordsTitle, rows: [], cols: [[], []] });
            if (item.kind === 'chordsStart') {
                sectionPages.chords = pages.length;
                sectionPageByName[item.title] = pages.length;
            }
            continue;
        }
        if (item.kind === 'chordsRow') {
            pages[pages.length - 1].rows?.push(item.row);
            continue;
        }

        ensureSongPage(item);
        if (item.kind === 'marker' && item.marker !== 'blank') {
            // El marcador se muestra al final de lo que hay antes del salto
            item.y = flushPending();
            curPage.cols[col].push(item);
            lineToPage[item.lineIdx] = curPage.pageNum;
            if (item.marker === 'colbreak') nextSongCol(item);
            else newSongPage({ sectionHeader: item.section || '', thumb: thumbOf(item) });
            continue;
        }
        pending.push({ item, nodes: itemNodes(item, lines[item.lineIdx].trim(), metrics) });
    }
    flushPending();

    placeRemovedMarks(pages, removedLines);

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

    const indexText = isIndexStale ? indexItems.map((it) => it.src).join('\n') : null; // índice sin medir
    return { pages, songs, sectionPages, lineToMulticol, lineToPage, totalManual, chordColor, indexText };
}

/** Imágenes a dos columnas que pisan algo de la columna vecina: línea -> página. */
/**
 * Sitúa la marca de cada espacio borrado en la junta que ha quedado: page.removed = [{ lineIdx, col, y }].
 * No ocupa sitio ni cuenta como elemento de la columna, así que no altera el reparto.
 */
function placeRemovedMarks(pages, removedLines) {
    const placed = pages.filter((p) => p.kind === 'songs')
        .flatMap((page) => page.cols.flatMap((items, col) => items.map((item) => ({ page, col, item }))))
        .sort((a, b) => a.item.lineIdx - b.item.lineIdx);
    let n = 0;
    for (const lineIdx of removedLines) {
        while (n < placed.length && placed[n].item.lineIdx < lineIdx) n++;
        const prev = placed[n - 1];
        const next = placed[n];
        const afterBreak = !prev || (prev.item.kind === 'marker' && prev.item.marker !== 'blank');
        const at = afterBreak ? next : prev;
        if (!at) continue;
        const y = at.item.y + (afterBreak ? 0 : at.item.boxH || 0);
        (at.page.removed ||= []).push({ lineIdx, col: at.col, y });
    }
}

function findOverlaps(pages) {
    const found = new Map();
    const INVISIBLE = ['estrofa', 'fincancion', 'marker'];
    for (const page of pages) {
        if (page.kind !== 'songs') continue;
        page.cols.forEach((items, c) => {
            for (const it of items) {
                if (it.kind !== 'image' || !it.image.wide) continue;
                const top = it.y + IMG_GAP_MM * PX_PER_MM;
                const bottom = top + it.image.h * PX_PER_MM;
                const reach = it.image.w / 2 - (COL_STEP_MM - IMG_MAX_W_MM) / 2; // mm que entra en la otra columna
                const hit = page.cols[1 - c].some((other) => {
                    if (INVISIBLE.includes(other.kind)) return false;
                    // El texto se considera a todo el ancho; una imagen está centrada y deja margen
                    const margin = other.kind === 'image' && !other.image.wide ? (IMG_MAX_W_MM - other.image.w) / 2 : 0;
                    return reach > margin && other.y + 1 < bottom && other.y + other.boxH - 1 > top;
                });
                if (hit) found.set(it.lineIdx, page.pageNum);
            }
        });
    }
    return found;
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

// Imágenes ya cargadas que se reaprovechan al redibujar, para que no parpadeen
let imagePool = [];

function poolImage(src) {
    const i = imagePool.findIndex((img) => img.getAttribute('src') === src);
    if (i !== -1) {
        const [reused] = imagePool.splice(i, 1);
        reused.style.cssText = '';
        reused.className = '';
        return reused;
    }
    const img = document.createElement('img');
    img.setAttribute('src', src);
    img.draggable = false;
    return img;
}

/** Alto máximo, en px, de un verso (con acordes y sin ellos) que ocupa un solo renglón. */
const ONE_LINE_MAX = { lc: 27, lt: 18 };

function renderSongItem(item) {
    const div = document.createElement('div');
    div.className = 'wy-item';
    div.dataset.line = String(item.lineIdx);

    div.style.top = `${((item.y || 0) + (item.kind in TEXT_BASELINE && state.metrics
        ? (item.kind === 'cancion' ? TITLE_BASELINE : item.base) - TEXT_BASELINE[item.kind] : 0)).toFixed(2)}px`;
    if (item.boxH) {
        div.style.height = `${item.boxH.toFixed(2)}px`;
        div.style.minHeight = '0';
        // Lo que en LaTeX cabe justo en un renglón no debe partirse aquí por una décima de píxel
        if (state.metrics?.lines[state.lines[item.lineIdx]] && item.boxH < ONE_LINE_MAX[item.kind]) div.style.whiteSpace = 'pre';
    }

    if (item.lineIdx === state.selectedLineIdx) {
        div.classList.add('selected', state.insertPos === 'before' ? 'pos-before' : 'pos-after');
    }

    if (item.kind === 'marker' || item.kind === 'image') {
        div.classList.add('wy-draggable');
        div.addEventListener('pointerdown', (ev) => startDrag(ev, item));
        if (item.lineIdx === state.selectedLineIdx && !state.crop) div.appendChild(buildMoveButtons());
    }

    div.addEventListener('click', (ev) => {
        if (ev.target.closest('.wy-m-del')) return;
        ev.stopPropagation();
        state.selectedLineIdx = item.lineIdx;
        // Doble clic (no «dblclick»: el primer clic ya ha vuelto a dibujar la página)
        if (item.kind === 'image' && ev.detail === 2) {
            startCrop();
            return;
        }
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

    if (item.kind === 'image') {
        const { file, w, h } = item.image;
        const crop = item.image.crop || NO_CROP;
        const full = fullImageSize(item.image);
        div.classList.add('wy-image');
        if (item.image.wide) {
            div.style.left = `${(((IMG_MAX_WIDE_MM - w) / 2 - item.col * COL_STEP_MM) * PX_PER_MM).toFixed(2)}px`;
            div.style.right = 'auto';
            div.style.width = `${(w * PX_PER_MM).toFixed(2)}px`;
            div.classList.toggle('is-overlapping', state.overlaps.has(item.lineIdx));
        }
        const view = document.createElement('div');
        view.className = 'wy-image-view';
        view.style.width = `${(w * PX_PER_MM).toFixed(2)}px`;
        view.style.height = `${(h * PX_PER_MM).toFixed(2)}px`;
        const img = poolImage(imageAssetUrl(file));
        img.alt = file;
        img.style.width = `${(full.w * PX_PER_MM).toFixed(2)}px`;
        img.style.height = `${(full.h * PX_PER_MM).toFixed(2)}px`;
        img.style.left = `${(-crop.l * full.w * PX_PER_MM).toFixed(2)}px`;
        img.style.top = `${(-crop.t * full.h * PX_PER_MM).toFixed(2)}px`;
        img.onload = () => {
            state.imageRatios[file] = img.naturalHeight / img.naturalWidth;
            if (state.selectedLineIdx === item.lineIdx) updateToolbar();
        };
        img.onerror = () => {
            div.classList.add('is-missing');
            view.replaceWith(`Falta la imagen ${file}`);
        };
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'wy-m-del';
        del.title = 'Quitar imagen';
        del.textContent = '×';
        del.addEventListener('click', (ev) => {
            ev.stopPropagation();
            removeLineAt(item.lineIdx);
        });
        view.appendChild(img);
        div.appendChild(view);
        div.appendChild(del);
        if (state.crop && state.crop.lineIdx === item.lineIdx) {
            div.classList.add('is-cropping');
            view.appendChild(buildCropOverlay(item.image));
        }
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

    if (item.kind === 'lc' || (item.kind === 'soloacordes' && item.parsed)) {
        div.classList.add('wy-lc');
        if (item.kind === 'soloacordes') div.classList.add('wy-over');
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

/** Raya donde había una línea en blanco de la canción, con un botón para recuperarla. */
function buildRemovedMark({ lineIdx, y }) {
    const mark = document.createElement('div');
    mark.className = 'wy-removed';
    mark.style.top = `${y.toFixed(2)}px`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = 'Línea en blanco borrada: pulsa para recuperarla';
    btn.setAttribute('aria-label', 'Recuperar la línea en blanco borrada');
    btn.innerHTML = '<i class="ico i-undo" aria-hidden="true"></i>';
    btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        restoreLineAt(lineIdx);
    });
    mark.appendChild(btn);
    return mark;
}

/** Portada (página 1). `cover` es la propia, { file }, con la dirección de su imagen en `url`; null, la del grupo. */
function renderCoverPage(container, { title, cover = null, url = null, logoUrl = `${BASE}images/logo_sf.png` }) {
    container.classList.add('a5-page', 'a5-cover');
    if (cover) {
        container.innerHTML = '';
        const view = document.createElement(url ? 'img' : 'p');
        view.className = url ? 'wy-cover-own' : 'wy-cover-missing';
        if (url) {
            view.src = url;
            view.alt = '';
            view.classList.toggle('is-whole', !cover.fill);
        } else {
            view.textContent = cover.file ? (isWeb ? 'Esta portada es un PDF que no se puede mostrar aquí. Cámbiala por una imagen.' : 'Portada propia en PDF. Este ordenador no puede mostrarla aquí, pero saldrá al compilar.') : 'Elige el archivo de la portada';
        }
        container.appendChild(view);
        return;
    }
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
                <img alt="Logo SF">
            </div>
            <div class="wy-cover-title"></div>
            <div class="wy-cover-sub">GRUPO SAN FRANCISCO</div>
            <div class="wy-cover-city">GRANADA</div>
        </div>
    `;
    const logo = container.querySelector('.wy-cover-badge img');
    logo.onerror = () => {
        logo.onerror = null;
        logo.src = `${BASE}images/logo_sf.png`;
    };
    logo.src = logoUrl;
    const heading = container.querySelector('.wy-cover-title');
    heading.textContent = title.toUpperCase();
    if (title.length > 16) heading.classList.add(title.length <= 36 ? 'is-long' : 'is-longer'); // como en groupCover() de generador-cantoral.mjs
}

/** Presentación y datos de la edición (página 2). */
function renderPresentationPage(container, { edicion, presentacion }) {
    container.classList.add('a5-page', 'a5-presentation');
    container.innerHTML = `
        <div class="wy-pres-center">
            <div class="wy-pres-rule"></div>
            <div class="wy-pres-quote"></div>
            <div class="wy-pres-rule"></div>
        </div>
        <div class="wy-pres-footer">
            <strong></strong>
            <span>Grupo San Francisco · Camino de Ronda 65, 18004, Granada</span>
            <span>www.gruposanfrancisco.org</span>
        </div>
    `;
    container.querySelector('.wy-pres-quote').textContent = presentacion.trim() || '¡Señor, hazme instrumento de tu Paz!';
    container.querySelector('strong').textContent = edicion;
}

/** Dirección de la imagen con la que se ve una portada propia del cantoral abierto. */
function ownCoverUrl(cover) {
    return cover ? assetUrl('portadas', cover.file.replace(/\.pdf$/, '-vista.png')) : null;
}

function renderPageInto(container, page, isOdd) {
    container.innerHTML = '';
    container.className = `a5-page ${isOdd ? 'a5-odd' : 'a5-even'}`;
    if (!page) {
        container.classList.add('a5-blank-slot');
        return;
    }

    container.classList.toggle('a5-bn', state.isBn);
    container.style.setProperty('--wy-chord', state.isBn ? '#757575' : state.chordColor);

    if (page.kind === 'cover') {
        renderCoverPage(container, {
            title: state.texts.titulo,
            cover: state.cover,
            url: ownCoverUrl(state.cover),
            logoUrl: assetUrl('portadas', `logo_portada${state.isBn ? '-bn' : ''}.png`),
        });
        // Sin programa que dibuje el PDF no hay imagen: se dice en vez de dejar la página rota
        const view = container.querySelector('.wy-cover-own');
        if (view) view.onerror = () => renderCoverPage(container, { title: '', cover: state.cover });
        return;
    }

    if (page.kind === 'presentation') {
        renderPresentationPage(container, state.texts);
        return;
    }

    // Banner de disco (sin cabecera superior)
    if (page.banner) {
        const banner = document.createElement('div');
        banner.className = 'wy-album-banner';
        banner.innerHTML = `
            <div class="wy-album-text">
                <div class="wy-album-eyebrow">DISCO · GRUPO SAN FRANCISCO</div>
                <div class="wy-album-title"></div>
            </div>
        `;
        const cover = poolImage(assetUrl('portadas', state.isBn ? bnName(page.banner.image) : page.banner.image));
        cover.className = 'wy-album-cover';
        cover.alt = '';
        banner.prepend(cover);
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

    if (page.kind === 'chords') {
        // El módulo se carga al arrancar; si aún no ha llegado, la página se vuelve a pintar entonces
        body.innerHTML = chordSheets ? page.rows.map(chordSheets.rowToSvg).join('') : '';
    }

    if (page.kind === 'index' && page.isFirstIndex) {
        const h = document.createElement('div');
        h.className = 'wy-index-heading';
        h.textContent = page.sectionHeader;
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
            const place = (row, it) => {
                if (it.base !== undefined) row.style.top = `${(it.base - INDEX_BASELINE[it.kind]).toFixed(2)}px`;
                colEl.appendChild(row);
            };
            for (const it of items) {
                if (it.kind === 'letter') {
                    const row = document.createElement('div');
                    row.className = 'wy-idx-letter';
                    row.innerHTML = `<span class="wy-idx-circle"></span><span class="wy-idx-rule"></span>`;
                    row.querySelector('.wy-idx-circle').textContent = it.letter;
                    place(row, it);
                } else if (it.kind === 'subsec') {
                    const row = document.createElement('div');
                    row.className = 'wy-idx-subsec';
                    row.textContent = it.title;
                    place(row, it);
                } else if (it.kind === 'entry') {
                    const row = document.createElement('div');
                    row.className = 'wy-idx-entry';
                    row.innerHTML = `<span class="wy-idx-num"></span><span class="wy-idx-title"></span><span class="wy-idx-pg"></span>`;
                    row.querySelector('.wy-idx-num').textContent = `${it.label}.`;
                    row.querySelector('.wy-idx-title').textContent = it.title;
                    row.querySelector('.wy-idx-pg').textContent = String(it.pageNum);
                    row.dataset.page = String(it.pageNum);
                    row.addEventListener('click', () => {
                        if (typeof it.pageNum === 'number') goToPage(it.pageNum);
                    });
                    place(row, it);
                } else if (it.kind === 'albumEntry') {
                    const row = document.createElement('div');
                    row.className = 'wy-idx-entry wy-idx-album';
                    row.innerHTML = `<span class="wy-idx-title"></span><span class="wy-idx-pg"></span>`;
                    row.querySelector('.wy-idx-title').textContent = it.title;
                    row.querySelector('.wy-idx-pg').textContent = String(it.pageNum);
                    row.dataset.page = String(it.pageNum);
                    row.addEventListener('click', () => {
                        if (typeof it.pageNum === 'number') goToPage(it.pageNum);
                    });
                    place(row, it);
                }
            }
        } else {
            for (const it of items) {
                colEl.appendChild(renderSongItem(it));
            }
        }

        if (page.removed && state.showMarkers) {
            for (const mark of page.removed) if (mark.col === c) colEl.appendChild(buildRemovedMark(mark));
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

    imagePool = Array.from(el.spread.querySelectorAll('.wy-image img, .wy-album-cover'));
    renderPageInto(el.pageLeft, leftPage, false);
    renderPageInto(el.pageRight, rightPage, true);
    imagePool = [];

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
    el.btnNextSpread.disabled = atEnd;

    applyZoom();
    resolveChordCollisions();
}

function resolveChordCollisions(root = el.spread, scale = state.zoomScale || 1) {
    // Replica exacta del algoritmo \chordx de LaTeX: si dos acordes se solapan, desplaza el siguiente a la derecha
    const minGapPx = 3.8;
    const lcs = root.querySelectorAll('.wy-lc');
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
    el.btnZoomFit.textContent = `${Math.round(s * 100)} %`;
    setRange(el.zoomRange, Math.round(s * 100));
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
    state.zoomScale = Math.max(0.35, Math.min(2.4, newScale));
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
    el.btnInsImage.disabled = !hasSel;
    const selImage = hasSel ? parseImageLine(state.lines[state.selectedLineIdx]) : null;
    updateImagePanel(selImage);
    const blankHeight = hasSel ? parseBlankHeight(state.lines[state.selectedLineIdx]) : null;
    updateBlankPanel(blankHeight);
    updateSongPanel(hasSel && !selImage && blankHeight === null ? selectedSlug() : '');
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
    for (const key of ['index', 'firstLines', 'albums', 'chords']) el.quickJumps.querySelector(`[data-jump="${key}"]`).classList.toggle('hidden', !res.sectionPages[key]);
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
    if (type === 'colbreak') return `\\columnbreak ${MARKERS.colbreak.tag}`;
    return `${endMc}\\clearpage${mc} ${MARKERS.pagebreak.tag}`;
}

function insertElement(type) {
    if (state.selectedLineIdx < 0) return;
    const latexLine = buildMarkerLine(type, state.selectedLineIdx);

    pushUndo();
    const insertAt = state.insertPos === 'before' ? state.selectedLineIdx : state.selectedLineIdx + 1;
    state.lines.splice(insertAt, 0, latexLine);
    if (type === 'blank') state.selectedLineIdx = insertAt; // abre su panel para ajustar el alto
    else if (state.insertPos === 'before') state.selectedLineIdx = insertAt + 1;
    setDirty(true);
    repaginate(true);
    if (type === 'blank') showLine(insertAt);
}

// ============================================================================
// IMÁGENES: CARPETA ENLAZADA, INSERCIÓN Y TAMAÑO
// ============================================================================

function clampNum(v, min, max) {
    return Math.max(min, Math.min(max, v));
}

/** Ajusta un ancho a los límites de la columna conservando la proporción (ratio = alto/ancho). */
function fitImageSize(w, ratio, limitW = IMG_MAX_W_MM) {
    const maxW = Math.min(limitW, IMG_MAX_H_MM / ratio);
    const minW = Math.min(maxW, Math.max(IMG_MIN_MM, IMG_MIN_MM / ratio));
    const width = clampNum(w, minW, maxW);
    return { w: width, h: clampNum(width * ratio, 0.01, IMG_MAX_H_MM) };
}

let sizingWith = null;      // deslizador que se está arrastrando
let sizingUndoSaved = false; // todo el arrastre cuenta como un solo paso de Deshacer

function updateSelectedImage(change) {
    const idx = state.selectedLineIdx;
    const cur = parseImageLine(state.lines[idx]);
    if (!cur) return;
    const lock = change.lock ?? cur.lock;
    const ratio = visibleRatio(cur);
    const limitW = maxImageWidth(cur);
    let size = { w: cur.w, h: cur.h };

    if (Number.isFinite(change.w) && change.w > 0) {
        size = lock ? fitImageSize(change.w, ratio, limitW) : { w: clampNum(change.w, IMG_MIN_MM, limitW), h: cur.h };
    } else if (Number.isFinite(change.h) && change.h > 0) {
        size = lock ? fitImageSize(change.h / ratio, ratio, limitW) : { w: cur.w, h: clampNum(change.h, IMG_MIN_MM, IMG_MAX_H_MM) };
    } else if (change.lock) {
        size = fitImageSize(cur.w, ratio, limitW); // al volver a bloquear se recupera la proporción original
    }

    const line = buildImageLine({ ...cur, ...size, lock });
    if (line === state.lines[idx]) {
        updateToolbar(); // devolver a los campos el valor válido
        return;
    }
    replaceWhileSizing(idx, line);
}

/** Pasa la imagen de una a dos columnas o al revés, conservando su proporción. */
function toggleWide() {
    const idx = state.selectedLineIdx;
    const cur = parseImageLine(state.lines[idx]);
    if (!cur) return;
    let scale = Math.min(1, IMG_MAX_W_MM / cur.w);
    if (!cur.wide) {
        // Crecer todo lo posible sin que deje de caber en el hueco libre de su columna
        const page = state.pages[state.lineToPage[idx] - 1];
        const items = page.cols.find((col) => col.some((it) => it.lineIdx === idx));
        const end = Math.max(...items.map((it) => it.y + (it.boxH || 0)));
        const freeMm = (page.colHeight - end) / PX_PER_MM;
        scale = Math.max(1, Math.min(IMG_MAX_WIDE_MM / cur.w, (cur.h + freeMm - 0.1) / cur.h, IMG_MAX_H_MM / cur.h));
    }
    pushUndo();
    state.lines[idx] = buildImageLine({ ...cur, w: cur.w * scale, h: cur.h * scale, wide: !cur.wide });
    setDirty(true);
    repaginate(true);
    showLine(idx);
}

/** Cambia una línea; mientras se arrastra un deslizador, todo cuenta como un solo paso de Deshacer. */
function replaceWhileSizing(idx, line) {
    if (!sizingWith || !sizingUndoSaved) pushUndo();
    sizingUndoSaved = Boolean(sizingWith);
    state.lines[idx] = line;
    setDirty(true);
    repaginate(true);
}

// ============================================================================
// RECORTAR (no destructivo: solo se guarda el encuadre, la imagen queda intacta)
// ============================================================================

const CROP_HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

function startCrop() {
    const image = parseImageLine(state.lines[state.selectedLineIdx]);
    if (!image) return;
    document.activeElement?.blur();
    state.crop = { lineIdx: state.selectedLineIdx, rect: { ...(image.crop || NO_CROP) } };
    renderSpread();
    updateToolbar();
}

function endCrop() {
    state.crop = null;
    renderSpread();
    updateToolbar();
}

/** Cambia el encuadre manteniendo la escala: recortar encoge el hueco, no deforma ni amplía la imagen. */
function setCrop(rect) {
    const idx = state.selectedLineIdx;
    const cur = parseImageLine(state.lines[idx]);
    const full = fullImageSize(cur);
    const c = Object.fromEntries(Object.entries(rect).map(([k, v]) => [k, Number(v.toFixed(4))]));
    const w = full.w * (1 - c.l - c.r);
    const h = full.h * (1 - c.t - c.b);
    // Al ampliar el encuadre puede no caber en la columna: se reduce todo por igual
    const fit = Math.min(1, maxImageWidth(cur) / w, IMG_MAX_H_MM / h);
    const crop = c.l || c.t || c.r || c.b ? c : null;
    const line = buildImageLine({ ...cur, w: w * fit, h: h * fit, crop });
    state.crop = null;
    if (line === state.lines[idx]) {
        endCrop();
        return;
    }
    pushUndo();
    state.lines[idx] = line;
    setDirty(true);
    repaginate(true);
    showLine(idx);
}

function applyCrop() {
    if (state.crop) setCrop(state.crop.rect);
}

/** Imagen completa atenuada, con la parte que se conserva a plena luz y tiradores en sus bordes. */
function buildCropOverlay(image) {
    const base = image.crop || NO_CROP;
    const full = fullImageSize(image);
    const W = full.w * PX_PER_MM;
    const H = full.h * PX_PER_MM;
    const { rect } = state.crop;

    const root = document.createElement('div');
    root.className = 'wy-crop';
    Object.assign(root.style, { width: `${W}px`, height: `${H}px`, left: `${-base.l * W}px`, top: `${-base.t * H}px` });
    const dim = poolImage(imageAssetUrl(image.file));
    dim.className = 'wy-crop-dim';
    const lit = poolImage(imageAssetUrl(image.file));
    const frame = document.createElement('div');
    frame.className = 'wy-crop-frame';
    root.append(dim, lit, frame);
    for (const pos of CROP_HANDLES) {
        const handle = document.createElement('span');
        handle.className = `wy-crop-handle is-${pos}`;
        handle.dataset.pos = pos;
        frame.appendChild(handle);
    }

    const paint = () => {
        const inset = [rect.t, rect.r, rect.b, rect.l].map((v) => `${v * 100}%`);
        lit.style.clipPath = `inset(${inset.join(' ')})`;
        [frame.style.top, frame.style.right, frame.style.bottom, frame.style.left] = inset;
    };
    paint();

    frame.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        const pos = ev.target.dataset.pos || 'move';
        const from = { ...rect };
        const minX = Math.min(1 - from.l - from.r, IMG_MIN_MM / full.w);
        const minY = Math.min(1 - from.t - from.b, IMG_MIN_MM / full.h);
        const onMove = (e) => {
            const dx = (e.clientX - ev.clientX) / state.zoomScale / W;
            const dy = (e.clientY - ev.clientY) / state.zoomScale / H;
            if (pos === 'move') {
                const mx = clampNum(dx, -from.l, from.r);
                const my = clampNum(dy, -from.t, from.b);
                Object.assign(rect, { l: from.l + mx, r: from.r - mx, t: from.t + my, b: from.b - my });
            } else {
                if (pos.includes('w')) rect.l = clampNum(from.l + dx, 0, 1 - from.r - minX);
                if (pos.includes('e')) rect.r = clampNum(from.r - dx, 0, 1 - from.l - minX);
                if (pos.includes('n')) rect.t = clampNum(from.t + dy, 0, 1 - from.b - minY);
                if (pos.includes('s')) rect.b = clampNum(from.b - dy, 0, 1 - from.t - minY);
            }
            paint();
        };
        const onEnd = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onEnd);
            window.removeEventListener('pointercancel', onEnd);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onEnd);
        window.addEventListener('pointercancel', onEnd);
    });
    root.addEventListener('click', (ev) => ev.stopPropagation());
    return root;
}

// Pulsar fuera del recorte lo aplica, como en Word
document.addEventListener('pointerdown', (ev) => {
    if (!state.crop || ev.target.closest('.wy-crop, #img-crop-actions, .wy-zoom')) return;
    const onPage = Boolean(ev.target.closest('#wy-spread-viewport'));
    applyCrop();
    if (onPage) {
        // Ese clic solo termina el recorte: no selecciona otra línea
        ev.stopPropagation();
        ev.preventDefault();
        suppressClick = true;
        window.addEventListener('pointerup', () => setTimeout(() => { suppressClick = false; }, 0), { once: true });
    }
}, true);

// El navegador permite guardar en IndexedDB el acceso a carpetas y archivos: la de imágenes y los cantorales recientes
function handleStore(mode, action) {
    return new Promise((resolve, reject) => {
        const open = indexedDB.open('sf-cantoral-editor', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('handles');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const tx = open.result.transaction('handles', mode);
            const rq = action(tx.objectStore('handles'));
            tx.oncomplete = () => { open.result.close(); resolve(rq.result); };
            tx.onerror = () => { open.result.close(); reject(tx.error); };
        };
    });
}

function setImageFolder({ handle = null, files = null, name }) {
    state.imageDirHandle = handle;
    state.imageFiles = files;
    state.imageFolderName = name;
    state.imagePath = '';
    el.btnLinkImages.textContent = `Carpeta de imágenes: ${name}…`;
    el.btnLinkImages.title = 'Cambiar la carpeta enlazada';
}

let openModalAfterLink = false;

/** thenInsert: abrir después el selector de imágenes (cuando se pulsa Imagen sin carpeta enlazada). */
async function linkImageFolder(thenInsert = false) {
    if (practice) {
        linkPracticeFolder();
        showToast(`Carpeta "${state.imageFolderName}" enlazada.`, 'ok');
        return;
    }
    openModalAfterLink = thenInsert;
    if (typeof window.showDirectoryPicker !== 'function') {
        el.inputImageFolder.value = '';
        el.inputImageFolder.click();
        return;
    }
    try {
        const handle = await window.showDirectoryPicker({ id: 'sf-imagenes', mode: 'read' });
        setImageFolder({ handle, name: handle.name });
        showToast(`Carpeta "${handle.name}" enlazada.`, 'ok');
        await handleStore('readwrite', (st) => st.put(handle, 'images')).catch(() => {});
        if (thenInsert) await openImageModal();
    } catch (err) {
        if (err && err.name !== 'AbortError') showToast(err.message || 'No se pudo abrir la carpeta', 'error');
    }
}

async function restoreImageFolder() {
    if (typeof window.showDirectoryPicker !== 'function') return;
    try {
        const handle = await handleStore('readonly', (st) => st.get('images'));
        if (handle && !state.imageDirHandle) setImageFolder({ handle, name: handle.name });
    } catch { /* sin carpeta recordada */ }
}

/** Lista las imágenes de la carpeta enlazada y sus subcarpetas: [{ path, getFile }] */
async function listFolderImages() {
    const out = [];
    if (state.imageFiles) {
        for (const f of state.imageFiles) {
            const path = (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name;
            if (FOLDER_IMAGE_RE.test(f.name)) out.push({ path, getFile: async () => f });
        }
    } else {
        const walk = async (dir, prefix, depth) => {
            for await (const entry of dir.values()) {
                if (entry.name.startsWith('.')) continue;
                if (entry.kind === 'directory') {
                    if (depth < 8) await walk(entry, `${prefix}${entry.name}/`, depth + 1);
                } else if (FOLDER_IMAGE_RE.test(entry.name)) {
                    out.push({ path: prefix + entry.name, getFile: () => entry.getFile() });
                }
            }
        };
        await walk(state.imageDirHandle, '', 0);
    }
    return out;
}

const folderOf = (path) => path.split('/').slice(0, -1).join('/');
const baseName = (path) => path.split('/').pop();
const byName = (a, b) => baseName(a).localeCompare(baseName(b), 'es', { numeric: true });
const searchable = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

let imageModalUrls = [];
let imageModalToken = 0;
let folderImages = [];   // contenido de la carpeta enlazada mientras el selector está abierto
let imageFolders = [];   // rutas de las subcarpetas que contienen imágenes
let thumbObserver = null;
let shownImages = [];    // las que se ven ahora, en orden: [{ image, card }]
let chosenImage = null;  // la que está en la vista previa
let usedCheck = Promise.resolve(); // termina cuando se sabe qué imágenes de la carpeta están ya en el cantoral
let answerRepeat = null; // resuelve el aviso de imagen repetida

/** Imágenes que hay ahora en las páginas del cantoral: archivo -> páginas en las que sale. */
function placedImages() {
    const placed = new Map();
    state.lines.forEach((line, i) => {
        const image = parseImageLine(line);
        if (!image) return;
        const pages = placed.get(image.file) || new Set();
        placed.set(image.file, pages.add(state.lineToPage[i]));
    });
    return placed;
}

/**
 * Apunta en image.usedIn las páginas de las imágenes de la carpeta que ya están en el cantoral. Se comparan por su
 * contenido, así que da igual que se hayan renombrado. Las que hubo que convertir al insertarlas (WebP, fotos
 * giradas…) ya no son iguales al original: esas se reconocen por el nombre.
 */
async function findUsedImages(images) {
    const token = imageModalToken;
    const placed = await Promise.all(Array.from(placedImages(), async ([file, pages]) => {
        const data = await fetch(imageAssetUrl(file)).then((res) => (res.ok ? res.arrayBuffer() : null)).catch(() => null);
        return { stem: file.replace(/(?:-\d+)?\.[a-z]+$/, ''), pages: [...pages].filter(Boolean), data: data && new Uint8Array(data) };
    }));
    if (placed.length === 0) return;
    const stemOf = (path) => searchable(baseName(path).replace(/\.[^.]*$/, '')).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const isSame = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    await Promise.all(images.map(async (image) => {
        const file = await image.getFile().catch(() => null);
        if (!file) return;
        const named = placed.find((p) => p.stem === stemOf(image.path));
        const equals = placed.filter((p) => p.data?.length === file.size);
        if (!named && equals.length === 0) return;
        const buffer = await file.arrayBuffer().catch(() => null);
        if (!buffer || token !== imageModalToken) return;
        const data = new Uint8Array(buffer);
        const isPng = data[0] === 0x89 && data[1] === 0x50;
        const isJpg = data[0] === 0xff && data[1] === 0xd8;
        const isConverted = !isPng && !(isJpg && jpegOrientation(buffer) === 1); // igual que en prepareImage()
        image.usedIn = (equals.find((p) => isSame(p.data, data)) || (isConverted ? named : null))?.pages || null;
    }));
    if (token !== imageModalToken) return;
    shownImages.forEach(markUsed);
    showUsedNote();
}

const pagesText = (pages) => (pages.length === 0 ? '' : pages.length === 1 ? `en la página ${pages[0]}` : `en las páginas ${pages.slice(0, -1).join(', ')} y ${pages.at(-1)}`);

/** Pone en gris la miniatura de una imagen que ya está en el cantoral. */
function markUsed({ image, card }) {
    if (!image.usedIn || card.classList.contains('is-used')) return;
    card.classList.add('is-used');
    card.title = `${image.path} · Ya está en el cantoral, ${pagesText(image.usedIn)}`;
    const note = document.createElement('small');
    note.textContent = 'Ya insertada';
    card.append(note);
}

function showUsedNote() {
    el.imagePreviewUsed.textContent = chosenImage?.usedIn ? `Ya está en el cantoral, ${pagesText(chosenImage.usedIn)}.` : '';
}

/** Avisa de que la imagen ya está en el cantoral. Devuelve true si se quiere insertar otra vez. */
async function confirmRepeat(image) {
    el.repeatText.textContent = `«${baseName(image.path)}» ya está ${pagesText(image.usedIn)}.`;
    el.repeatImage.src = await folderImageUrl(image) || '';
    el.repeatModal.classList.remove('hidden');
    el.btnCancelRepeat.focus();
    const accepted = await new Promise((done) => { answerRepeat = done; });
    answerRepeat = null;
    el.repeatModal.classList.add('hidden');
    if (!accepted && !el.imageModal.classList.contains('hidden')) el.imageSearch.focus();
    return accepted;
}

function closeImageModal() {
    imageModalToken++;
    answerRepeat?.(false);
    el.imageModal.classList.add('hidden');
    thumbObserver?.disconnect();
    el.imageFolders.innerHTML = '';
    el.imageGrid.innerHTML = '';
    imageModalUrls.forEach((u) => URL.revokeObjectURL(u));
    imageModalUrls = [];
    folderImages = [];
    shownImages = [];
    chooseImage(null);
}

async function openImageModal() {
    if (state.selectedLineIdx < 0) return;
    if (!state.imageDirHandle && !state.imageFiles) {
        await linkImageFolder(true);
        return;
    }
    try {
        if (state.imageDirHandle) {
            // Tras recargar la página, el navegador vuelve a pedir permiso para leer la carpeta
            const perm = await state.imageDirHandle.requestPermission({ mode: 'read' });
            if (perm !== 'granted') {
                showToast('Sin permiso para leer la carpeta de imágenes.', 'error');
                return;
            }
        }
        closeImageModal();
        const token = imageModalToken;
        const images = await listFolderImages();
        if (token !== imageModalToken) return;
        if (images.length === 0) {
            showToast('La carpeta enlazada no contiene imágenes.', 'error');
            return;
        }
        folderImages = images;
        const folders = new Set();
        for (const { path } of images) {
            for (let dir = folderOf(path); dir; dir = folderOf(dir)) folders.add(dir);
        }
        imageFolders = [...folders];
        if (!folders.has(state.imagePath)) state.imagePath = ''; // se recuerda la última carpeta abierta
        el.imageSearch.value = '';
        el.imageModal.classList.remove('hidden');
        renderImageBrowser();
        usedCheck = findUsedImages(images).catch(() => {}); // sin esto solo se pierde el aviso
        el.imageSearch.focus();
    } catch (err) {
        closeImageModal();
        showToast(err.name === 'NotFoundError'
            ? 'No se encuentra la carpeta enlazada. Vuelve a enlazarla.'
            : (err.message || 'No se pudo leer la carpeta'), 'error');
    }
}

function openImageFolder(path) {
    state.imagePath = path;
    el.imageSearch.value = '';
    renderImageBrowser();
    el.imageSearch.focus();
}

/** Muestra la carpeta actual o, si hay algo escrito, lo que coincide en toda la carpeta enlazada. */
function renderImageBrowser() {
    const terms = searchable(el.imageSearch.value).split(/\s+/).filter(Boolean);
    const isShown = terms.length
        ? (path) => { const name = searchable(baseName(path)); return terms.every((t) => name.includes(t)); }
        : (path) => folderOf(path) === state.imagePath;
    const folders = imageFolders.filter(isShown).sort(byName);
    const images = folderImages.filter((image) => isShown(image.path)).sort((a, b) => byName(a.path, b.path));

    renderImageCrumbs(terms.length > 0);
    el.imageFolders.replaceChildren(...folders.map((path) => {
        const icon = document.createElement('i');
        icon.className = 'ico i-open';
        const card = buildImageCard(path, icon, terms.length > 0);
        card.classList.add('is-folder');
        card.addEventListener('click', () => openImageFolder(path));
        return card;
    }));

    // Las miniaturas se cargan solo cuando van a verse
    thumbObserver?.disconnect();
    const pending = new Map();
    shownImages = [];
    thumbObserver = new IntersectionObserver((entries, observer) => {
        for (const { target, isIntersecting } of entries) {
            if (!isIntersecting) continue;
            observer.unobserve(target);
            loadThumb(target, pending.get(target));
        }
    }, { root: el.imageBrowser, rootMargin: '200px' });
    el.imageGrid.replaceChildren(...images.map((image) => {
        const thumb = document.createElement('img');
        thumb.alt = '';
        const card = buildImageCard(image.path, thumb, terms.length > 0);
        card.addEventListener('click', () => chooseImage(image));
        card.addEventListener('dblclick', () => insertImage(image));
        pending.set(thumb, image);
        shownImages.push({ image, card });
        markUsed({ image, card });
        return card;
    }));
    for (const thumb of pending.keys()) thumbObserver.observe(thumb);

    el.imageEmpty.classList.toggle('hidden', folders.length + images.length > 0);
    el.imageBrowser.scrollTop = 0;
    chooseImage(images.includes(chosenImage) ? chosenImage : images[0]);
}

/** Dirección para mostrar una imagen de la carpeta enlazada; null si no se puede leer o ya se ha cerrado el selector. */
async function folderImageUrl(image) {
    if (!image.url) {
        const token = imageModalToken;
        const file = await image.getFile().catch(() => null);
        if (!file || token !== imageModalToken) return null;
        image.url = URL.createObjectURL(file);
        imageModalUrls.push(image.url);
    }
    return image.url;
}

async function loadThumb(thumb, image) {
    const url = await folderImageUrl(image);
    if (url) thumb.src = url;
}

/** Marca una imagen y la enseña en grande; no la inserta. */
async function chooseImage(image) {
    chosenImage = image || null;
    for (const shown of shownImages) {
        const isChosen = shown.image === chosenImage;
        shown.card.classList.toggle('is-selected', isChosen);
        shown.card.setAttribute('aria-pressed', String(isChosen));
        if (isChosen) shown.card.scrollIntoView({ block: 'nearest' });
    }
    const showMessage = (text) => {
        el.imagePreview.classList.add('hidden');
        el.imagePreviewEmpty.textContent = text;
        el.imagePreviewEmpty.classList.remove('hidden');
    };
    el.btnInsertImage.disabled = !chosenImage;
    showUsedNote();
    el.imagePreviewName.textContent = chosenImage ? baseName(chosenImage.path) : '';
    if (!chosenImage) {
        showMessage('Ninguna imagen seleccionada.');
        return;
    }
    const url = await folderImageUrl(chosenImage);
    if (image !== chosenImage) return; // ya se ha pasado a otra
    el.imagePreview.onload = () => {
        el.imagePreviewName.textContent = `${baseName(image.path)} · ${el.imagePreview.naturalWidth} × ${el.imagePreview.naturalHeight} px`;
    };
    el.imagePreview.onerror = () => showMessage('No se puede mostrar esta imagen.');
    if (!url) {
        showMessage('No se puede leer esta imagen.');
        return;
    }
    el.imagePreviewEmpty.classList.add('hidden');
    el.imagePreview.classList.remove('hidden');
    el.imagePreview.src = url;
}

function buildImageCard(path, picture, showFolder) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'wy-image-card';
    card.title = path;
    const name = document.createElement('span');
    name.textContent = baseName(path);
    card.append(picture, name);
    if (showFolder && folderOf(path)) {
        const where = document.createElement('small');
        where.textContent = folderOf(path);
        name.appendChild(where);
    }
    return card;
}

/** Ruta de la carpeta actual; cada tramo lleva a esa carpeta. */
function renderImageCrumbs(isSearch) {
    const parts = state.imagePath && !isSearch ? state.imagePath.split('/') : [];
    const crumbs = [[state.imageFolderName, ''], ...parts.map((name, i) => [name, parts.slice(0, i + 1).join('/')])];
    el.imageCrumbs.replaceChildren(...crumbs.map(([name, path], i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = name;
        btn.disabled = i === crumbs.length - 1 && !isSearch;
        btn.addEventListener('click', () => openImageFolder(path));
        return btn;
    }));
}

/** Orientación EXIF de un JPG (1 = normal). LuaLaTeX la ignora, así que las fotos giradas hay que enderezarlas. */
function jpegOrientation(buf) {
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return 1;
    let p = 2;
    while (p + 4 <= v.byteLength && v.getUint8(p) === 0xff) {
        const marker = v.getUint16(p);
        const size = v.getUint16(p + 2);
        if (marker === 0xffe1 && p + 18 <= v.byteLength && v.getUint32(p + 4) === 0x45786966) {
            const tiff = p + 10;
            const le = v.getUint16(tiff) === 0x4949;
            const ifd = tiff + v.getUint32(tiff + 4, le);
            if (ifd + 2 > v.byteLength) return 1;
            const n = v.getUint16(ifd, le);
            for (let i = 0; i < n && ifd + 14 + i * 12 <= v.byteLength; i++) {
                const e = ifd + 2 + i * 12;
                if (v.getUint16(e, le) === 0x0112) return v.getUint16(e + 8, le) || 1;
            }
        }
        if (marker === 0xffda) break;
        p += 2 + size;
    }
    return 1;
}

/** Devuelve la imagen lista para LaTeX (PNG/JPG sin giro EXIF) y sus dimensiones en px. */
async function prepareImage(file) {
    const bmp = await createImageBitmap(file).catch(() => {
        throw new Error(`No se puede leer la imagen "${file.name}".`);
    });
    const { width, height } = bmp;
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    const isPng = head[0] === 0x89 && head[1] === 0x50;
    const isJpg = head[0] === 0xff && head[1] === 0xd8;
    let blob = file;
    if (!isPng && !(isJpg && jpegOrientation(await file.arrayBuffer()) === 1)) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(bmp, 0, 0);
        blob = await new Promise((resolve) => canvas.toBlob(resolve, isJpg ? 'image/jpeg' : 'image/png', 0.95));
        if (!blob) throw new Error(`No se puede convertir la imagen "${file.name}".`);
    }
    bmp.close();
    return { blob, width, height };
}

let isInsertingImage = false;

async function insertImage(image) {
    if (isInsertingImage) return;
    isInsertingImage = true;
    const turn = practiceTurn;
    const token = imageModalToken;
    try {
        await usedCheck;
        if (image.usedIn && token === imageModalToken && !await confirmRepeat(image)) return;
        if (token !== imageModalToken) return; // se ha cerrado el selector mientras tanto
        const { blob, width, height } = await prepareImage(await image.getFile());
        const data = await editorApi(`image?id=${state.docId}&name=${encodeURIComponent(image.path.split('/').pop())}`, blob);
        if (turn !== practiceTurn) return;
        closeImageModal();
        if (state.selectedLineIdx < 0) return;

        const ratio = height / width;
        state.imageRatios[data.file] = ratio;
        // Tamaño inicial: a 150 ppp como mínimo, sin salirse de la columna
        const size = fitImageSize((width / 150) * 25.4, ratio);
        pushUndo();
        const insertAt = state.insertPos === 'before' ? state.selectedLineIdx : state.selectedLineIdx + 1;
        state.lines.splice(insertAt, 0, buildImageLine({ file: data.file, ...size, lock: true }));
        state.selectedLineIdx = insertAt;
        setDirty(true);
        repaginate(true);
        // Si no cabe en la columna, la imagen pasa a la siguiente: ir a la página donde ha quedado
        showLine(insertAt);
    } catch (err) {
        showToast(err.message || 'No se pudo insertar la imagen', 'error');
    } finally {
        isInsertingImage = false;
    }
}

// ============================================================================
// ARRASTRAR Y SOLTAR SALTOS, LÍNEAS EN BLANCO E IMÁGENES
// ============================================================================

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
    for (let p = pageNum; p >= 1; p--) {
        const page = state.pages[p - 1];
        if (page.kind !== 'songs') return -1;
        for (let c = p === pageNum ? col - 1 : 1; c >= 0; c--) {
            const items = page.cols[c];
            if (items.length) return items[items.length - 1].lineIdx;
        }
        if (page.banner || page.sectionTitle) return -1; // no salir del disco
    }
    return -1;
}

/** Índice donde insertar para quedar encima de una línea. */
function indexBefore(line) {
    // Encima de un título: también encima de la línea que identifica la canción
    return /^%\s*\[sf:song:/.test((state.lines[line - 1] || '').trim()) ? line - 1 : line;
}

/**
 * Hueco al que va un elemento al subirlo (dir = -1) o bajarlo (dir = 1) un puesto, o null si no puede.
 * Se saltan las líneas que no se ven (marcas internas, espacios descartados al empezar columna, fin de canción).
 */
function findMoveTarget(from, dir) {
    if (!isMovableLine(state.lines[from])) return null;
    for (let i = from + dir; i >= 0 && i < state.lines.length; i += dir) {
        const t = state.lines[i].trim();
        if (!getManualMarkerType(t) && /^\\(?:begin|end|cabecera|clearpage)/.test(t)) return null; // límite de la sección
        if (state.lineToPage[i] === undefined || isSongEnd(t)) continue;
        if (dir === -1) return indexBefore(i);
        // Tras la última línea de una canción, seguir hasta después de su cierre
        return isSongEnd(state.lines[i + 1]) ? i + 2 : i + 1;
    }
    return null;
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
function buildMoveButtons() {
    const box = document.createElement('div');
    box.className = 'wy-move';
    for (const [dir, icon, label] of [[-1, '↑', 'Subir (↑)'], [1, '↓', 'Bajar (↓)']]) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = icon;
        btn.title = label;
        btn.setAttribute('aria-label', label);
        btn.disabled = findMoveTarget(state.selectedLineIdx, dir) === null;
        btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            moveSelected(dir);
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
    const split = (colEls[0].getBoundingClientRect().right + colEls[1].getBoundingClientRect().left) / 2;
    const c = x < split ? 0 : 1;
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
    const line = type === 'pagebreak' ? buildMarkerLine('pagebreak', Math.min(to, state.lines.length - 1)) : state.lines[from];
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
            drag.ghost.textContent = MARKERS[drag.item.marker].label;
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
        state.lines.splice(lineIdx, 1);
        if (state.selectedLineIdx === lineIdx) state.selectedLineIdx = -1;
        else if (state.selectedLineIdx > lineIdx) state.selectedLineIdx--;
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

// ============================================================================
// CARGA, GUARDADO Y COMPILACIÓN PDF
// ============================================================================

function updatePdfLink(pdfInfo) {
    if (pdfInfo && pdfInfo.exists && state.currentFile) {
        el.btnOpenPdf.href = `/api/cantoral-editor/pdf?id=${state.docId}&t=${Date.now()}`;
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
    el.fileName.classList.toggle('hidden', !loaded);
    el.btnJumpSong.disabled = !loaded;
    el.btnRefreshLyrics.disabled = !loaded;
    el.btnChordSheets.disabled = !loaded;
    el.btnSongs.disabled = !loaded;
    el.btnCover.disabled = !loaded;
    el.btnBn.disabled = !loaded;
    el.chkBn.disabled = !loaded;
    el.btnSaveTex.disabled = !loaded;
    el.btnSaveAs.disabled = !loaded;
    el.btnSaveCompile.disabled = !loaded || !state.hasLualatex;
}

const PICKER_TYPES = [{ description: 'Cantoral', accept: { 'application/x-sf-cantoral': ['.cgsf'] } }];
const RESTART_HINT = isWeb ? 'Comprueba la conexión y recarga la página.' : 'Reinicia el panel (admin/start.sh) y recarga la página.';

/** Pide algo al servidor y devuelve su respuesta; si falla, lanza el motivo (con el registro, si lo hay). */
async function editorApi(path, body) {
    if (isWeb) {
        await webReady;
        return web.request(path, body);
    }
    const res = await fetch(`/api/cantoral-editor/${path}`, body === undefined ? {} : {
        method: 'POST',
        headers: { 'Content-Type': body instanceof Blob ? 'application/octet-stream' : 'application/json' },
        body: body instanceof Blob ? body : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({ error: `El servidor no responde como se esperaba. ${RESTART_HINT}` }));
    if (!res.ok) throw Object.assign(new Error(data.error || 'Error del servidor'), { log: data.log });
    return data;
}

function confirmDiscard() {
    return !(state.docId && state.dirty) || confirm('Tienes cambios sin guardar en el documento actual. Se perderán. ¿Continuar?');
}

// Al cerrar, recargar o volver al panel. El texto del aviso lo pone el navegador
window.addEventListener('beforeunload', (ev) => {
    const doc = practice ? practice.kept : state; // lo del cantoral de prácticas no se pierde
    if (!(doc.docId && doc.dirty) && (practice || !composer?.isChanged())) return;
    ev.preventDefault();
    ev.returnValue = '';
});

/** Abre un .cgsf, o importa un .tex o un .cantoral (la extensión que tenía antes). handle: dónde guardar después, si el navegador lo permite. */
async function openDocument(file, handle = null) {
    let data = await editorApi('open', file);
    if (data.needsTrust) {
        const ok = confirm(`Es la primera vez que «${file.name}» se abre en este ordenador, o contiene órdenes de LaTeX que no son las habituales.\n\n`
            + 'Al abrirlo se ejecuta LuaLaTeX, que puede leer y escribir archivos. Continúa solo si te fías de quien te lo ha pasado.\n\n¿Abrirlo?');
        if (!ok) return;
        data = await editorApi('open?confiar=1', file);
    }
    const isOldExtension = /\.cantoral$/i.test(file.name);
    await loadDocument(data, {
        name: `${file.name.replace(/\.(cgsf|cantoral|tex|zip)$/i, '')}.cgsf`,
        handle: data.imported || isOldExtension ? null : handle,
        dirty: data.imported || isOldExtension,
    });
    rememberRecent(state.fileHandle);
    if (data.missing.length > 0) {
        showToast(`Al cantoral le faltan imágenes: ${data.missing.map((f) => f.split('/').pop()).join(', ')}.`, 'error');
    } else if (data.imported) {
        showToast('Archivo .tex importado. Guárdalo para crear el .cgsf con todo dentro.', 'ok');
    } else if (isOldExtension) {
        showToast('La extensión ahora es .cgsf. Guárdalo para crear el archivo nuevo; el .cantoral se queda como está.', 'ok');
    }
}

/** Pone en pantalla un documento que el servidor ya tiene en su carpeta de trabajo. */
// ============================================================================
// RECIENTES
// ============================================================================
// El navegador guarda el permiso sobre cada archivo, no una copia: siempre se abre lo que haya en el disco. Solo se
// puede en Chrome y Edge; en los demás el editor no sabe de qué archivo viene un cantoral y la lista no sale.

const MAX_RECENT = 6;
let recentQueue = Promise.resolve(); // los cambios de la lista, de uno en uno

const readRecent = async () => await handleStore('readonly', (st) => st.get('recent')).catch(() => null) || [];

/** Cambia la lista con edit(lista sin ese archivo) y la vuelve a pintar. */
function changeRecent(handle, edit) {
    recentQueue = recentQueue.then(async () => {
        const list = await readRecent();
        const isSame = await Promise.all(list.map((item) => item.handle.isSameEntry(handle).catch(() => false)));
        const next = edit(list.filter((_, i) => !isSame[i])).slice(0, MAX_RECENT);
        await handleStore('readwrite', (st) => st.put(next, 'recent'));
        renderRecent(next);
    }).catch(() => {}); // sin lista se puede seguir trabajando
    return recentQueue;
}

/** Pone un archivo el primero de la lista, al abrirlo o guardarlo. */
function rememberRecent(handle) {
    if (handle && !practice) changeRecent(handle, (others) => [{ handle, at: Date.now() }, ...others]);
}

function recentDate(at) {
    const day = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const date = new Date(at);
    const days = Math.round((day(new Date()) - day(date)) / 86400000);
    if (days <= 1) return `${days <= 0 ? 'Hoy' : 'Ayer'}, ${date.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}`;
    return date.toLocaleDateString('es', { day: 'numeric', month: 'long', ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
}

function renderRecent(list) {
    el.recent.classList.toggle('hidden', list.length === 0);
    el.recentList.replaceChildren(...list.map(({ handle, at }) => {
        const name = handle.name.replace(/\.cgsf$/i, '');
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'wy-recent-open';
        open.title = `Abrir ${handle.name}`;
        const title = document.createElement('strong');
        title.textContent = name;
        const when = document.createElement('small');
        when.textContent = recentDate(at);
        open.append(title, when);
        open.addEventListener('click', () => openRecent(handle));
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn-icon';
        remove.textContent = '×';
        remove.title = 'Quitar de la lista. El archivo no se borra';
        remove.setAttribute('aria-label', `Quitar ${name} de la lista`);
        remove.addEventListener('click', () => changeRecent(handle, (others) => others));
        const row = document.createElement('li');
        row.append(open, remove);
        return row;
    }));
}

let isOpeningRecent = false;

async function openRecent(handle) {
    if (isOpeningRecent || !confirmDiscard()) return;
    isOpeningRecent = true;
    el.recentList.classList.add('is-busy');
    try {
        if (await handle.requestPermission({ mode: 'read' }) !== 'granted') throw new Error('Falta el permiso para leer el archivo. Vuelve a pulsarlo y acepta, o usa «Abrir».');
        await openDocument(await handle.getFile(), handle);
    } catch (err) {
        if (err.name === 'NotFoundError') {
            changeRecent(handle, (others) => others);
            showToast(`No se encuentra «${handle.name}»: se ha borrado, o ha cambiado de nombre o de carpeta. Ábrelo con «Abrir».`, 'error');
        } else showToast(err.message, 'error');
    } finally {
        isOpeningRecent = false;
        el.recentList.classList.remove('is-busy');
    }
}

async function loadDocument({ id, content }, { name, handle = null, dirty = false }) {
    web?.closeDoc(state.docId); // el que había, para no llenar la memoria
    state.docId = id;
    showFileName(name);
    state.fileHandle = handle;
    state.lines = await refreshBnStyle(upgradeLegacyLayoutTex(content).split('\n'));
    state.imageRatios = {};
    state.selectedLineIdx = -1;
    state.undoStack = [];
    state.redoStack = [];
    setDirty(dirty);
    setDocumentLoadedUI(true);
    updatePdfLink(null);

    state.metrics = null;
    repaginate(false);
    loadMetrics();
}

async function pickDocument() {
    if (practice || state.isSaving || !confirmDiscard()) return;
    if (typeof window.showOpenFilePicker !== 'function') {
        el.inputLocalFile.value = '';
        el.inputLocalFile.click();
        return;
    }
    try {
        const [handle] = await window.showOpenFilePicker({
            types: [{ description: 'Cantoral (.cgsf) o LaTeX (.tex)', accept: { 'application/x-sf-cantoral': ['.cgsf', '.cantoral'], 'text/x-tex': ['.tex'] } }],
        });
        await openDocument(await handle.getFile(), handle);
    } catch (err) {
        if (err.name !== 'AbortError') showToast(err.message, 'error');
    }
}

let structure = null; // módulo admin/estructura-cantoral.mjs

async function loadEditorStatus() {
    setDocumentLoadedUI(false);
    try {
        structure = await import('./estructura-cantoral.mjs');
        state.hasLualatex = (await editorApi('status')).hasLualatex;
        if (!state.hasLualatex) el.btnSaveCompile.title = 'LuaLaTeX no está instalado en este ordenador';
    } catch {
        showToast(`${isWeb ? 'No se ha podido cargar el editor.' : 'El panel no está actualizado.'} ${RESTART_HINT}`, 'error');
    }
}

const MULTICOL_FIX = String.raw`\raggedcolumns
% Si un bloque termina con un salto de columna, multicol reparte mal lo anterior: tras el salto se pone algo vacío
\makeatletter
\AddToHook{env/multicols*/end}{\par\ifdim\pagegoal=\maxdimen\ifvoid\colbreak@box\else\null\fi\fi}
\makeatother
`;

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
    // 5. Un salto de columna al final de un bloque descolocaba la última página (corregido también en plantillas/preambulo.tex)
    if (!out.includes('env/multicols*/end')) out = out.replace('\\raggedcolumns\n', () => MULTICOL_FIX);
    return out;
}

/** Pregunta dónde guardar. null si se cancela; { handle: null } si el navegador solo permite descargar. */
async function askSaveTarget() {
    if (typeof window.showSaveFilePicker === 'function') {
        try {
            const handle = await window.showSaveFilePicker({
                suggestedName: state.currentFile,
                types: PICKER_TYPES,
                ...(state.fileHandle ? { startIn: state.fileHandle } : {}), // la misma carpeta
            });
            return { handle, name: handle.name };
        } catch (err) {
            if (err.name === 'AbortError') return null;
            throw err;
        }
    }
    const name = (prompt('Nombre del cantoral (se descargará):', state.currentFile) || '').trim();
    return name ? { handle: null, name: `${name.replace(/\.(cgsf|cantoral)$/i, '')}.cgsf` } : null;
}

/** Escribe el documento de la carpeta de trabajo en el .cgsf del usuario. */
async function writeArchive(target) {
    const blob = web ? await web.packDoc(state.docId) : await fetch(`/api/cantoral-editor/archivo?id=${state.docId}`).then((res) => {
        if (!res.ok) throw new Error('No se ha podido crear el archivo .cgsf.');
        return res.blob();
    });
    if (target.handle) {
        const writable = await target.handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return;
    }
    const url = URL.createObjectURL(blob);
    downloadUrl(url, target.name);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function downloadUrl(url, name) {
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
}

function setSaving(active) {
    state.isSaving = active;
    el.btnSaveTex.disabled = active;
    el.btnSaveAs.disabled = active;
    el.btnRefreshLyrics.disabled = active;
    el.btnSongs.disabled = active;
    el.btnCover.disabled = active;
    el.btnSaveCompile.disabled = active || !state.hasLualatex;
}

/** Manda el texto a la carpeta de trabajo y devuelve lo que se ha mandado. */
async function syncDocument() {
    const content = upgradeLegacyLayoutTex(state.lines.join('\n'));
    state.lines = content.split('\n');
    await editorApi('save', { id: state.docId, content });
    return content;
}

/** Devuelve true si ha quedado guardado. */
async function saveDocument(saveAs = false) {
    if (state.isSaving || !state.docId) return false;
    if (practice) {
        setDirty(false);
        showToast(`${state.currentFile} guardado (es una demostración: no se crea ningún archivo).`, 'ok');
        return true;
    }
    setSaving(true);
    try {
        // Lo primero, los permisos: el navegador solo los concede justo después de la pulsación
        let target = { handle: state.fileHandle, name: state.currentFile };
        if (saveAs || !target.handle) target = await askSaveTarget();
        else if (await target.handle.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('No se ha guardado: falta el permiso para escribir en el archivo.');
        if (!target) return false;

        const content = await syncDocument();
        await writeArchive(target);
        state.fileHandle = target.handle;
        rememberRecent(target.handle);
        showFileName(target.name);
        if (state.lines.join('\n') === content) setDirty(false);
        const overlapPages = [...new Set(state.overlaps.values())];
        if (overlapPages.length > 0) showToast(`Guardado, pero hay imágenes que pisan contenido en la pág. ${overlapPages.join(', ')}.`, 'error');
        else showToast(target.handle ? `${target.name} guardado.` : `${target.name} descargado.`, 'ok');
        return true;
    } catch (err) {
        showToast(err.message, 'error');
        return false;
    } finally {
        setSaving(false);
    }
}

/** Nombre del documento; en la barra se ve sin la extensión. */
function showFileName(name) {
    state.currentFile = name;
    el.fileName.value = name.replace(/\.(cgsf|cantoral)$/i, '');
}

/** Aplica lo escrito en la barra: cambia el nombre del cantoral y, si ya está en el disco, el de su archivo. */
async function applyFileName() {
    const stem = el.fileName.value.replace(/\.(cgsf|cantoral)$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').replace(/^[\s.]+|[\s.]+$/g, '');
    const previous = state.currentFile;
    const oldHandle = state.fileHandle;
    const name = `${stem}.cgsf`;
    if (!stem || name === previous || state.isSaving) {
        showFileName(previous);
        return;
    }
    showFileName(name);
    if (!oldHandle) return; // aún no está en el disco: el nombre se usará al guardar

    // No se usa handle.move(): pisa sin avisar otro archivo que se llame igual. La ventana de guardar sí avisa.
    if (!await saveDocument(true)) {
        showFileName(previous);
        return;
    }
    if (typeof oldHandle.remove !== 'function' || await oldHandle.isSameEntry(state.fileHandle)) return;
    if (!confirm(`Guardado como «${state.currentFile}».\n\n¿Borrar el archivo anterior, «${previous}»?`)) return;
    try {
        await oldHandle.remove();
        changeRecent(oldHandle, (others) => others);
        showToast(`El cantoral ahora se llama ${state.currentFile}.`, 'ok');
    } catch {
        showToast(`No se ha podido borrar ${previous}: puedes borrarlo tú desde su carpeta.`, 'error');
    }
}

/**
 * Página pública: sin LuaLaTeX, el PDF lo hace el navegador al imprimir. Compone todas las páginas en una zona que
 * no se ve y, cuando están listas, enseña cómo guardarlas como PDF.
 */
async function preparePrint() {
    if (state.isSaving || !state.docId) return;
    if (state.crop) endCrop();
    setSaving(true);
    el.pdfOverlayText.textContent = `Preparando ${state.pages.length} páginas…`;
    el.pdfOverlay.classList.remove('hidden');
    const turn = practiceTurn;
    try {
        await new Promise((done) => { setTimeout(done, practice ? 900 : 30); }); // que se vea el aviso
        if (turn !== practiceTurn) return;
        closePrint();
        const sheet = document.createElement('div');
        sheet.id = 'wy-print';
        document.body.append(sheet);
        const { selectedLineIdx, showMarkers } = state;
        Object.assign(state, { selectedLineIdx: -1, showMarkers: false }); // en el papel no salen
        try {
            for (const page of state.pages) {
                const node = document.createElement('div');
                sheet.append(node);
                renderPageInto(node, page, page.pageNum % 2 === 1);
                node.id = `pagina-${page.pageNum}`;
            }
        } finally {
            Object.assign(state, { selectedLineIdx, showMarkers });
        }
        // Las entradas del índice, como enlaces: el PDF los conserva
        for (const row of sheet.querySelectorAll('.wy-idx-entry')) {
            const link = document.createElement('a');
            link.className = row.className;
            link.style.cssText = row.style.cssText;
            link.href = `#pagina-${row.dataset.page}`;
            link.append(...row.childNodes);
            row.replaceWith(link);
        }
        await Promise.all([document.fonts.ready, ...Array.from(sheet.querySelectorAll('img'), (img) => img.decode().catch(() => {}))]);
        if (turn !== practiceTurn) return;
        resolveChordCollisions(sheet, 1);
        const pages = [...new Set(state.overlaps.values())];
        el.printWarning.textContent = pages.length > 0 ? `Hay imágenes que pisan contenido en la pág. ${pages.join(', ')}.` : '';
        el.printModal.classList.remove('hidden');
        el.btnPrint.focus();
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        if (turn === practiceTurn) setSaving(false);
        el.pdfOverlay.classList.add('hidden');
    }
}

function closePrint() {
    el.printModal?.classList.add('hidden');
    document.getElementById('wy-print')?.remove();
}

function openPrintDialog() {
    if (practice) {
        closePrint();
        showToast('Aquí se abriría la ventana de impresión (es una demostración).', 'ok');
        return;
    }
    const title = document.title;
    document.title = state.currentFile.replace(/\.cgsf$/i, ''); // el nombre que propone el navegador para el PDF
    window.addEventListener('afterprint', () => {
        document.title = title;
        closePrint();
    }, { once: true });
    window.print();
}

/** Compila el PDF y lo descarga aparte. Si el cantoral ya tiene archivo, antes lo guarda. */
async function compileDocument() {
    if (state.isSaving || !state.docId) return;
    setSaving(true);
    el.pdfOverlayText.textContent = 'Compilando el PDF con LuaLaTeX...';
    el.pdfOverlay.classList.remove('hidden');
    if (practice) {
        const turn = practiceTurn;
        await new Promise((done) => { setTimeout(done, 1800); });
        if (turn !== practiceTurn) return;
        setSaving(false);
        el.pdfOverlay.classList.add('hidden');
        el.btnOpenPdf.classList.remove('hidden');
        showToast(`${state.currentFile.replace(/\.cgsf$/i, '.pdf')} descargado (es una demostración: no se crea ningún archivo).`, 'ok');
        return;
    }
    try {
        const target = { handle: state.fileHandle, name: state.currentFile };
        if (target.handle && await target.handle.requestPermission({ mode: 'readwrite' }) !== 'granted') target.handle = null;
        const content = await syncDocument();
        if (target.handle) {
            await writeArchive(target);
            if (state.lines.join('\n') === content) setDirty(false);
        }
        const data = await editorApi('compile', { id: state.docId });
        el.logPre.textContent = data.log;
        el.btnShowLog.classList.remove('hidden');
        updatePdfLink(data.pdf);
        const pdfName = state.currentFile.replace(/\.cgsf$/i, '.pdf');
        downloadUrl(`/api/cantoral-editor/pdf?id=${state.docId}`, pdfName);
        showToast(`${pdfName} descargado (${data.seconds} s).${state.dirty ? ' El cantoral sigue sin guardar.' : ''}`, 'ok');
    } catch (err) {
        if (err.log) {
            el.logPre.textContent = err.log;
            el.btnShowLog.classList.remove('hidden');
            el.logModal.classList.remove('hidden');
        }
        showToast(err.message, 'error');
    } finally {
        setSaving(false);
        el.pdfOverlay.classList.add('hidden');
    }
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

el.btnTutorial.addEventListener('click', async () => {
    try {
        const { openTutorial } = await import('./tutorial-cantoral.mjs');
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
const zoomToWidth = (percent) => {
    const image = parseImageLine(state.lines[state.selectedLineIdx]);
    return image ? (percent / 100) * Math.min(maxImageWidth(image), IMG_MAX_H_MM / visibleRatio(image)) : NaN;
};
for (const [range, apply] of [
    [el.imgWidthRange, (v) => updateSelectedImage({ w: v })],
    [el.imgHeightRange, (v) => updateSelectedImage({ h: v })],
    [el.imgZoomRange, (v) => updateSelectedImage({ w: zoomToWidth(v) })],
    [el.blankHeightRange, updateSelectedBlank],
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
    state.selectedLineIdx = -1;
    renderSpread();
    updateToolbar();
}

el.btnCrop.addEventListener('click', startCrop);
el.btnWide.addEventListener('click', toggleWide);
el.btnUncrop.addEventListener('click', () => setCrop(NO_CROP));
el.btnCropOk.addEventListener('click', applyCrop);
el.btnCropCancel.addEventListener('click', endCrop);
el.btnMoveUp.addEventListener('click', () => moveSelected(-1));
el.btnMoveDown.addEventListener('click', () => moveSelected(1));
el.zoomRange.addEventListener('input', () => {
    const r = el.viewport.getBoundingClientRect(); // acercar hacia el centro de lo que se ve
    setManualZoom(Number(el.zoomRange.value) / 100, r.left + r.width / 2, r.top + r.height / 2);
});
el.btnCloseImgPanel.addEventListener('click', clearSelection);
el.btnCloseBlankPanel.addEventListener('click', clearSelection);

// ============================================================================
// PANEL DE LA CANCIÓN
// ============================================================================
// Versión, tono y cejilla se guardan en la estructura del cantoral (estructura-cantoral.mjs) y la canción se vuelve a
// componer; dónde empieza y las marcas son líneas del documento, como las que se insertan a mano.

const SONG_FOLD_KEY = 'sf_cantoral_panel_cancion';
let songPanel = null; // { slug, song }: la canción del panel; song es su ficha en la biblioteca, si se ha encontrado
let isChangingSong = false;
let librarySongs = []; // las de la última vez, para pintar el panel sin esperar

/** Líneas de una canción: { mark, title, end }, y prevEnd, el final de la anterior (null si abre su apartado). */
function songRange(slug) {
    const mark = state.lines.indexOf(`% [sf:song:${slug}]`);
    const title = state.lines.findIndex((line, i) => i > mark && line.startsWith('\\cancion{'));
    const end = state.lines.findIndex((line, i) => i > title && isSongEnd(line));
    if (mark === -1 || title === -1 || end === -1) return null;
    let prevEnd = mark - 1;
    while (prevEnd >= 0 && !isSongEnd(state.lines[prevEnd]) && !/^% \[sf:block:|^\\begin\{document\}|^\\cabecera/.test(state.lines[prevEnd])) prevEnd--;
    return { mark, title, end, prevEnd: isSongEnd(state.lines[prevEnd]) ? prevEnd : null };
}

const isBreak = (line) => ['colbreak', 'pagebreak'].includes(getManualMarkerType(line));
/** Saltos, líneas en blanco y huecos quitados dentro de una canción; las imágenes no cuentan. */
const isSongTweak = (line) => isBreak(line) || getManualMarkerType(line) === 'blank' || Object.values(REMOVED_SPACE).includes(line.trim());

async function updateSongPanel(slug) {
    const range = slug ? songRange(slug) : null;
    el.songPanel.classList.toggle('hidden', !range);
    el.viewport.parentElement.classList.toggle('has-song-panel', Boolean(range));
    if (!range) {
        songPanel = null;
        return;
    }
    if (songPanel?.slug !== slug) {
        const panel = { slug, song: librarySongs.find((song) => song.slug === slug) };
        songPanel = panel;
        editorApi('library').then(({ sections }) => {
            librarySongs = sections.flatMap((s) => s.songs);
            panel.song = librarySongs.find((song) => song.slug === slug) || null;
        }).catch(() => { panel.song ||= null; }).then(() => { if (songPanel === panel) renderSongPanel(); });
    }
    renderSongPanel();
}

function renderSongPanel() {
    const { slug, song } = songPanel;
    const range = songRange(slug);
    if (!range) return;
    const args = readMacroArgs(state.lines[range.title], '\\cancion', 5) || [];
    el.songName.textContent = `${unescapeTex(args[1] || '')}. ${unescapeTex(args[2] || '')}`;
    el.songName.title = el.songName.textContent;

    const book = structure.readBook(state.lines);
    const version = song ? structure.songVersion(book, song) : null;
    el.songVersionField.classList.toggle('hidden', !version);
    for (const btn of el.songVersionField.querySelectorAll('[data-version]')) {
        btn.classList.toggle('active', btn.dataset.version === version);
        btn.setAttribute('aria-pressed', String(btn.dataset.version === version));
    }
    const tone = book.tones[slug] || 0;
    const capo = song ? book.capos[slug] ?? song.capo : 0;
    const chord = state.lines.slice(range.title, range.end).join('\n').match(/\{\\chordfont ([^{}]+)\}/);
    el.songTone.textContent = tone > 0 ? `+${tone}` : String(tone).replace('-', '−');
    el.songFirstChord.textContent = chord ? `Primer acorde: ${unescapeTex(chord[1])}` : '';
    el.songCapo.textContent = capo ? `Traste ${capo}` : 'Sin';
    el.songCapoField.querySelector('[data-capo="-1"]').disabled = capo === 0;
    el.songCapoField.querySelector('[data-capo="1"]').disabled = capo === 11;
    for (const node of [el.songToneField, el.songCapoField]) node.classList.toggle('hidden', !song);
    el.btnResetSong.classList.toggle('hidden', !song || (!tone && book.capos[slug] === undefined && !book.versions[slug]));
    el.songMissing.classList.toggle('hidden', song !== null);
    el.songMissing.textContent = `Ya no está en ${isWeb ? 'la web' : 'este ordenador'}: no se puede cambiar su versión ni su tono.`;

    el.songStartField.classList.toggle('hidden', range.prevEnd === null); // la primera de un apartado ya estrena página
    const start = state.lines.slice((range.prevEnd ?? range.mark) + 1, range.mark).map(getManualMarkerType).find((type) => ['colbreak', 'pagebreak'].includes(type));
    el.songStart.value = start || 'flow';
    const tweaks = state.lines.slice(range.mark, range.end + 1).filter(isSongTweak).length;
    el.btnCleanSong.classList.toggle('hidden', tweaks === 0);
    el.btnCleanSong.querySelector('.btn-label').textContent = `Quitar ${tweaks === 1 ? 'su ajuste' : `sus ${tweaks} ajustes`}`;
    el.btnCleanSong.title = 'Quita los saltos y las líneas en blanco de dentro de la canción y recupera los huecos. Las imágenes se quedan';
}

/** Vuelve a marcar el título de una canción después de rehacer el documento. */
function selectSong(slug) {
    const range = songRange(slug);
    if (!range) return;
    state.selectedLineIdx = range.title;
    renderSpread();
    updateToolbar();
    showLine(range.title);
}

/** Cambia la estructura del cantoral con edit(book) y rehace el documento. Devuelve true si ha salido bien. */
async function changeBook(edit) {
    if (isChangingSong || state.isSaving) return false;
    isChangingSong = true;
    el.songPanel.classList.add('is-busy');
    const turn = practiceTurn;
    const { docId } = state;
    const isStale = () => turn !== practiceTurn || docId !== state.docId;
    try {
        const before = state.lines.join('\n');
        const book = structure.readBook(state.lines);
        edit(book);
        const { content } = await editorApi('restructure', { id: docId, content: upgradeLegacyLayoutTex(before), book });
        if (isStale()) return false;
        const lines = await prepareContent(content);
        if (isStale() || state.lines.join('\n') !== before) return false; // se ha tocado algo mientras tanto
        adoptLines(lines);
        return true;
    } catch (err) {
        if (!isStale()) showToast(err.message, 'error');
        return false;
    } finally {
        isChangingSong = false;
        el.songPanel.classList.remove('is-busy');
    }
}

async function changeSong(edit) {
    if (!songPanel?.song) return;
    const { slug, song } = songPanel;
    if (await changeBook((book) => edit(book, song))) selectSong(slug);
}

el.songVersionField.addEventListener('click', (ev) => {
    const wanted = ev.target.closest('[data-version]')?.dataset.version;
    if (!wanted || ev.target.closest('.active')) return;
    changeSong((book, song) => {
        delete book.versions[song.slug];
        if (structure.songVersion(book, song) !== wanted) book.versions[song.slug] = wanted;
    });
});
el.songToneField.addEventListener('click', (ev) => {
    const step = Number(ev.target.closest('[data-tone]')?.dataset.tone);
    if (step) changeSong((book, { slug }) => { book.tones[slug] = ((book.tones[slug] || 0) + step) % 12; }); // tras 11 vuelve al original
});
el.songCapoField.addEventListener('click', (ev) => {
    const step = Number(ev.target.closest('[data-capo]')?.dataset.capo);
    if (!step) return;
    changeSong((book, { slug, capo }) => {
        const next = (book.capos[slug] ?? capo) + step;
        if (next === capo) delete book.capos[slug];
        else book.capos[slug] = next;
    });
});
el.btnResetSong.addEventListener('click', () => changeSong((book, { slug }) => {
    for (const map of [book.versions, book.tones, book.capos]) delete map[slug];
}));
el.songStart.addEventListener('change', () => {
    const { slug } = songPanel;
    const { prevEnd, mark } = songRange(slug);
    pushUndo();
    const between = state.lines.slice(prevEnd + 1, mark).filter((line) => !isBreak(line));
    if (el.songStart.value !== 'flow') {
        // Detrás de lo que cuelgue de la canción anterior (imágenes, líneas en blanco)
        const at = between.findLastIndex((line) => getManualMarkerType(line)) + 1;
        between.splice(at, 0, buildMarkerLine(el.songStart.value, prevEnd));
    }
    state.lines.splice(prevEnd + 1, mark - prevEnd - 1, ...between);
    setDirty(true);
    repaginate(true);
    selectSong(slug);
});
el.btnCleanSong.addEventListener('click', () => {
    const { slug } = songPanel;
    const { mark, end } = songRange(slug);
    const original = Object.fromEntries(Object.entries(REMOVED_SPACE).map(([line, removed]) => [removed, line]));
    pushUndo();
    const lines = state.lines.slice(mark, end + 1).filter((line) => !isSongTweak(line) || original[line.trim()]).map((line) => original[line.trim()] || line);
    state.lines.splice(mark, end - mark + 1, ...lines);
    setDirty(true);
    repaginate(true);
    selectSong(slug);
});
el.btnFindSong.addEventListener('click', () => openComposer());
el.btnRemoveSong.addEventListener('click', async () => {
    const { slug } = songPanel;
    const name = el.songName.textContent;
    const isRemoved = await changeBook((book) => {
        const block = book.blocks.find((b) => b.songs.includes(slug));
        block.songs = block.songs.filter((s) => s !== slug);
        if (block.sections.length > 0) block.skip.push(slug); // que «Actualizar letras» no la proponga como nueva
    });
    if (isRemoved) showToast(`«${name}» ya no está en el cantoral. Puedes deshacerlo con Ctrl+Z.`, 'ok');
});

function foldSongPanel(isFolded) {
    el.songFields.classList.toggle('hidden', isFolded);
    el.btnFoldSong.classList.toggle('is-open', !isFolded);
    el.btnFoldSong.setAttribute('aria-expanded', String(!isFolded));
    el.btnFoldSong.title = isFolded ? 'Ver los ajustes de la canción' : 'Plegar el panel';
}
// En una ventana estrecha taparía la página: empieza plegado
foldSongPanel((localStorage.getItem(SONG_FOLD_KEY) ?? String(window.innerWidth < 1200)) === 'true');
el.btnFoldSong.addEventListener('click', () => {
    const isFolded = !el.songFields.classList.contains('hidden');
    foldSongPanel(isFolded);
    localStorage.setItem(SONG_FOLD_KEY, String(isFolded));
});
el.btnCloseSongPanel.addEventListener('click', clearSelection);
el.blankHeight.addEventListener('change', () => updateSelectedBlank(parseFloat(el.blankHeight.value)));
el.toast.addEventListener('click', () => el.toast.classList.add('hidden'));
el.imgLock.addEventListener('click', () => updateSelectedImage({ lock: el.imgLock.getAttribute('aria-pressed') !== 'true' }));
el.btnDelMarker.addEventListener('click', () => {
    if (state.selectedLineIdx >= 0 && isRemovableLine(state.lines[state.selectedLineIdx])) {
        removeLineAt(state.selectedLineIdx);
    }
});

/** Las marcas se activan desde el menú Ver, el botón del ojo o la tecla M; los tres van a la vez. */
function setShowMarkers(show) {
    state.showMarkers = show;
    el.chkShowMarkers.checked = show;
    el.btnMarkers.setAttribute('aria-pressed', String(show));
    el.btnMarkers.firstElementChild.className = `ico ${show ? 'i-eye' : 'i-eye-off'}`;
    el.btnMarkers.title = `${show ? 'Ocultar' : 'Mostrar'} marcas de edición (M)`;
    if (state.docId) renderSpread();
}

el.chkShowMarkers.addEventListener('change', () => setShowMarkers(el.chkShowMarkers.checked));
el.btnMarkers.addEventListener('click', () => setShowMarkers(!state.showMarkers));

// ============================================================================
// BLANCO Y NEGRO: se guarda en el propio cantoral y vale para la vista y para el PDF (admin/estilo-bn.mjs)
// ============================================================================

let bnStyle = null; // módulo admin/estilo-bn.mjs

const bnName = (file) => file.replace(/\.[^.]*$/, '-bn.png');

function showBnState(isBn) {
    state.isBn = isBn;
    el.chkBn.checked = isBn;
    el.btnBn.setAttribute('aria-pressed', String(isBn));
    el.btnBn.title = isBn ? 'Volver a color' : 'Pasar a blanco y negro para imprimir';
}

/** Prepara las portadas en blanco y negro que usan esas líneas y las guarda en el cantoral. */
async function saveBnCovers(lines) {
    bnStyle ||= await import('./estilo-bn.mjs');
    const id = state.docId;
    await Promise.all(bnStyle.listCovers(lines).map(async (file) => {
        const name = file.split('/').pop();
        const png = await bnStyle.coverToBn(file, assetUrl('portadas', name));
        await editorApi(`cover-bn?id=${id}&name=${encodeURIComponent(bnStyle.bnName(name))}`, png);
    }));
}

/** Un cantoral guardado en blanco y negro recibe al abrirlo el estilo actual. */
async function refreshBnStyle(lines) {
    if (!lines.includes('% [sf:bn]')) return lines;
    try {
        await saveBnCovers(lines);
        return bnStyle.setBn(lines, true);
    } catch {
        return lines; // se queda con el que traía
    }
}

async function toggleBn() {
    if (state.isSaving || !state.docId) return;
    const wantBn = !state.isBn;
    const turn = practiceTurn;
    setSaving(true);
    try {
        if (wantBn) await saveBnCovers(state.lines);
        else bnStyle ||= await import('./estilo-bn.mjs');
        if (turn !== practiceTurn) return;
        const lines = bnStyle.setBn(state.lines, wantBn);
        pushUndo();
        // La selección apunta a una línea del cuerpo, que se desplaza con el preámbulo
        if (state.selectedLineIdx >= 0) state.selectedLineIdx += lines.length - state.lines.length;
        state.lines = lines;
        setDirty(true);
        repaginate(true);
    } catch (err) {
        if (turn !== practiceTurn) return;
        showBnState(state.isBn);
        showToast(`No se ha podido cambiar el modo: ${err.message}`, 'error');
    } finally {
        if (turn === practiceTurn) setSaving(false);
    }
}

el.chkBn.addEventListener('change', toggleBn);
el.btnBn.addEventListener('click', toggleBn);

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

el.inputPageJump.addEventListener('change', () => goToPage(el.inputPageJump.value));
el.inputPageJump.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') goToPage(el.inputPageJump.value);
});

el.quickJumps.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
        const key = btn.dataset.jump;
        const p = state.sectionPages[key];
        if (p) goToPage(p);
    });
});

// ============================================================================
// HOJAS DE ACORDES
// ============================================================================

let chordSheets = null; // módulo admin/hojas-acordes.mjs
let chordPicker = null;

import('./hojas-acordes.mjs').then((module) => {
    chordSheets = module;
    if (state.sectionPages.chords) renderSpread();
}).catch(() => { /* panel sin reiniciar: se avisa al abrir la ventana */ });

async function openChordsModal() {
    if (!state.currentFile) return;
    const turn = practiceTurn;
    try {
        if (!chordSheets) chordSheets = await import('./hojas-acordes.mjs');
        const { createChordPicker } = await import('./selector-acordes.mjs');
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

// ============================================================================
// COMPOSITOR: CANTORAL NUEVO, O CANCIONES Y PORTADA DEL ABIERTO (admin/compositor-cantoral.mjs)
// ============================================================================

const CHORDS_KEY = 'sf_hojas_acordes'; // la última selección de acordes, para el siguiente cantoral
const NEW_BOOK = { thumbs: true, comments: true, cover: null, blocks: [], version: 'usual', versions: {} };
let composer = null;        // compositor abierto
let composerIsNew = false;

/** Slug de la canción a la que pertenece la línea seleccionada. */
function selectedSlug() {
    for (let i = state.selectedLineIdx; i >= 0; i--) {
        const m = state.lines[i].match(/^% \[sf:song:([^\]]+)\]/);
        if (m) return m[1];
    }
    return '';
}

/** Sube la portada elegida: { file, fill, url, notes }. Las imágenes pasan antes por prepareImage(). */
async function uploadCover(file) {
    const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
    const image = isPdf ? null : await prepareImage(file);
    const data = await editorApi('cover', isPdf ? file : image.blob);
    const notes = [];
    if (data.size?.pages > 1) notes.push(`El PDF tiene ${data.size.pages} páginas: solo se usa la primera.`);
    if (!data.fill) notes.push('No tiene la proporción de un A5: se verá entera, con márgenes blancos.');
    if (image && image.width < 1200) notes.push('La imagen es pequeña y puede salir borrosa al imprimir.');
    if (!data.view) notes.push('Este ordenador no puede mostrarla aquí, pero saldrá al compilar.');
    return { file: data.file, fill: data.fill, url: data.url || (data.view && `/api/cantoral-editor/cover/${data.view}`), notes };
}

async function openComposer({ isNew = false, tab = 'songs' } = {}) {
    if (state.isSaving || composer || (!isNew && !state.docId)) return;
    const turn = practiceTurn;
    try {
        const options = isNew
            ? { titulo: 'Cantoral', edicion: `Edición ${new Date().getFullYear() + (new Date().getMonth() >= 8 ? 1 : 0)}`, presentacion: '', color: 'C0392B', indice: true, primeras: false }
            : structure.readOptions(state.lines.join('\n'));
        if (!options) {
            showToast('Este cantoral se hizo con el generador genérico de antes: se puede maquetar y compilar, pero para cambiar sus canciones hay que crear uno nuevo.', 'error');
            return;
        }
        const [{ createComposer }, { createChordPicker }, { sections }] = await Promise.all([
            import('./compositor-cantoral.mjs'), import('./selector-acordes.mjs'), editorApi('library'),
        ]);
        const book = isNew ? NEW_BOOK : structure.readBook(state.lines);
        const docSongs = {};
        if (!isNew) {
            const slugs = book.blocks.flatMap((b) => b.songs); // en el mismo orden que state.songs
            state.songs.forEach((s, i) => { if (slugs[i]) docSongs[slugs[i]] = { title: s.title, author: s.author }; });
        }
        const canDraw = (url) => new Promise((done) => {
            const img = new Image();
            img.onload = () => done(url);
            img.onerror = () => done(null);
            img.src = url;
        });
        let savedChords = null;
        try {
            savedChords = JSON.parse(localStorage.getItem(CHORDS_KEY))?.config || null;
        } catch { /* sin selección guardada */ }

        const coverUrl = book.cover ? await canDraw(ownCoverUrl(book.cover)) : null;
        if (turn !== practiceTurn) return;
        composerIsNew = isNew;
        el.composerTitle.textContent = isNew ? 'Nuevo cantoral' : 'Canciones y portada';
        el.btnApplyComposer.textContent = isNew ? 'Crear cantoral' : 'Aplicar';
        el.composerModal.classList.remove('hidden');
        composer = createComposer(el.composer, {
            library: sections,
            book,
            options,
            docSongs,
            isNew,
            tab,
            focusSlug: isNew ? '' : selectedSlug(),
            coverUrl,
            uploadCover,
            createChordPicker: (root, opts) => createChordPicker(root, { editUrl: isWeb ? '' : '/acordes-admin', ...opts }),
            onlyImages: isWeb,
            chords: savedChords,
            paint: { cover: renderCoverPage, text: renderPresentationPage },
            onChange: ({ count, blocks }) => {
                el.composerCount.textContent = count === 0 ? 'Ninguna canción' : `${count} ${count === 1 ? 'canción' : 'canciones'} en ${blocks} ${blocks === 1 ? 'apartado' : 'apartados'}`;
                el.btnApplyComposer.disabled = count === 0;
            },
            onError: (msg) => showToast(msg, 'error'),
        });
    } catch (err) {
        el.composerModal.classList.add('hidden');
        showToast(err.message, 'error');
    }
}

function closeComposer(ask = false) {
    if (!composer || state.isSaving) return;
    if (ask && composer.isChanged() && !confirm('¿Descartar lo que has cambiado en esta ventana?')) return;
    composer.destroy();
    composer = null;
    el.composerModal.classList.add('hidden');
}

/** Sustituye el contenido del cantoral abierto por el que ha compuesto el servidor. Se deshace de una vez. */
function adoptLines(lines) {
    pushUndo();
    state.lines = lines;
    state.selectedLineIdx = -1;
    setDirty(true);
    repaginate(true);
    loadMetrics();
}

/** El texto que llega del servidor, con el modo blanco y negro si el cantoral lo tiene. */
async function prepareContent(content) {
    const lines = upgradeLegacyLayoutTex(content).split('\n');
    if (!state.isBn) return lines;
    await saveBnCovers(lines);
    return bnStyle.setBn(lines, true);
}

async function applyComposer() {
    if (!composer || state.isSaving) return;
    if (composer.lacksCover()) {
        composer.showTab('cover');
        showToast('Elige el archivo de la portada, o usa la del grupo.', 'error');
        return;
    }
    if (!composerIsNew && !composer.isChanged()) {
        closeComposer();
        return;
    }
    if (composerIsNew && !confirmDiscard()) return;
    const result = composer.getResult();
    const turn = practiceTurn;
    setSaving(true);
    el.btnApplyComposer.disabled = true;
    try {
        if (composerIsNew) {
            const data = await editorApi('create', result);
            if (turn !== practiceTurn) return;
            if (result.chords) localStorage.setItem(CHORDS_KEY, JSON.stringify({ config: result.chords }));
            const stem = (result.options.titulo || 'Cantoral').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').replace(/^[\s.]+|[\s.]+$/g, '') || 'Cantoral';
            await loadDocument(data, { name: `${stem}.cgsf`, dirty: true });
            goToPage(1);
            showToast(`Cantoral creado con ${state.songs.length} ${state.songs.length === 1 ? 'canción' : 'canciones'}. Falta guardarlo.`, 'ok');
        } else {
            const content = upgradeLegacyLayoutTex(state.lines.join('\n'));
            const data = await editorApi('restructure', { id: state.docId, content, ...result });
            if (turn !== practiceTurn) return;
            const coverChanged = JSON.stringify(result.book.cover) !== JSON.stringify(state.cover) || result.options.titulo !== state.texts.titulo;
            const lines = await prepareContent(data.content);
            if (turn !== practiceTurn) return;
            adoptLines(lines);
            if (coverChanged) goToPage(1);
            showToast('Cambios aplicados. Falta guardar.', 'ok');
        }
        setSaving(false);
        closeComposer();
    } catch (err) {
        if (turn === practiceTurn) showToast(err.message, 'error');
    } finally {
        if (turn === practiceTurn) setSaving(false);
        el.btnApplyComposer.disabled = false;
    }
}

el.btnSongs.addEventListener('click', () => openComposer());
el.btnCover.addEventListener('click', () => openComposer({ tab: 'cover' }));
el.btnCloseComposer.addEventListener('click', () => closeComposer(true));
el.btnCancelComposer.addEventListener('click', () => closeComposer(true));
el.btnApplyComposer.addEventListener('click', applyComposer);

// ============================================================================
// ACTUALIZAR LETRAS
// ============================================================================

let answerLyrics = null; // resuelve la ventana abierta

/**
 * Enseña lo que cambiaría y pregunta por las canciones nuevas y por las que ya no están.
 * Devuelve { add, drop } con lo elegido, o null si se cancela.
 */
function askLyrics({ changed, fresh, missing }) {
    const group = (title, help, rows) => {
        const box = document.createElement('section');
        box.className = 'cb-lyrics-group';
        box.innerHTML = '<h4></h4><p></p><div></div>';
        box.querySelector('h4').textContent = title;
        box.querySelector('p').textContent = help;
        box.querySelector('div').append(...rows);
        return box;
    };
    const check = (name, song, detail) => {
        const row = document.createElement('label');
        row.className = 'check-row';
        row.innerHTML = '<input type="checkbox" checked><span></span><small></small>';
        row.firstChild.name = name;
        row.firstChild.value = song.slug;
        row.children[1].textContent = song.title;
        row.children[2].textContent = detail;
        return row;
    };
    const plain = (title) => Object.assign(document.createElement('div'), { className: 'cb-lyrics-row', textContent: title });
    const groups = [];
    if (fresh.length) groups.push(group(`Nuevas (${fresh.length})`, 'Marca las que quieras añadir. Por las demás no se volverá a preguntar; podrás añadirlas desde «Canciones».', fresh.map((s) => check('add', s, s.section))));
    if (missing.length) groups.push(group(`Ya no están en ${isWeb ? 'la web' : 'este ordenador'} (${missing.length})`, 'Se han borrado, o han cambiado de título o autor. Las que desmarques se quedan como están.', missing.map((s) => check('drop', s, s.hasLayout ? 'quitar, con sus ajustes' : 'quitar'))));
    if (changed.length) groups.push(group(`Cambian (${changed.length})`, 'Conservan tus saltos, espacios e imágenes.', changed.map(plain)));
    if (!groups.length) groups.push(group('Diseño', 'Las letras ya están al día, pero han cambiado los diagramas de acordes o algún detalle del diseño.', []));
    el.lyricsBody.replaceChildren(...groups);
    el.lyricsModal.classList.remove('hidden');
    el.btnApplyLyrics.focus();
    return new Promise((done) => {
        answerLyrics = (accepted) => {
            answerLyrics = null;
            el.lyricsModal.classList.add('hidden');
            const chosen = (name) => Array.from(el.lyricsBody.querySelectorAll(`[name="${name}"]:checked`), (box) => box.value);
            done(accepted ? { add: chosen('add'), drop: chosen('drop') } : null);
        };
    });
}

async function refreshLyricsKeepingLayout() {
    if (state.isSaving || !state.docId) return;
    if (practice) {
        const [first, second, third] = state.songs;
        const decisions = await askLyrics({
            changed: [first.title, second.title],
            fresh: [{ slug: 'nueva', title: 'Canción nueva de ejemplo', section: 'General' }],
            missing: [{ slug: 'borrada', title: third.title, hasLayout: true }],
        });
        if (decisions) showToast('Letras actualizadas · 3 ajustes conservados. Falta guardar.', 'ok');
        return;
    }
    setSaving(true);
    try {
        const content = upgradeLegacyLayoutTex(state.lines.join('\n'));
        let data = await editorApi('refresh-lyrics', { id: state.docId, content });
        const hasQuestions = data.fresh.length + data.missing.length > 0;
        // El estilo en blanco y negro no llega del servidor: no cuenta como cambio
        if (!hasQuestions && data.changed.length === 0 && (data.isSame || state.isBn)) {
            const lines = await prepareContent(data.content);
            if (data.isSame || structure.withoutTags(lines.join('\n')) === structure.withoutTags(content)) {
                showToast('Las letras ya estaban al día.', 'ok');
                return;
            }
        }
        const decisions = await askLyrics(data);
        if (!decisions) return;
        if (hasQuestions) data = await editorApi('refresh-lyrics', { id: state.docId, content, decisions });

        adoptLines(await prepareContent(data.content));
        const kept = data.message.match(/(\d+) ajustes de maquetación/);
        showToast(`Letras actualizadas${kept ? ` · ${kept[1]} ajustes conservados` : ''}. Falta guardar.`, 'ok');
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        setSaving(false);
    }
}

el.btnApplyLyrics.addEventListener('click', () => answerLyrics?.(true));
el.btnCancelLyrics.addEventListener('click', () => answerLyrics?.(false));
el.btnCloseLyrics.addEventListener('click', () => answerLyrics?.(false));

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
        clearSelection();
    }
});

for (const range of [el.zoomRange, el.imgWidthRange, el.imgHeightRange, el.imgZoomRange, el.blankHeightRange]) range.addEventListener('input', () => paintRange(range));

window.addEventListener('resize', () => applyZoom());

document.addEventListener('keydown', (ev) => {
    const active = document.activeElement;
    // Deslizadores y casillas no son campos de texto: Ctrl+Z, Supr o las teclas de insertar siguen valiendo
    const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(active?.tagName) && !['range', 'checkbox'].includes(active.type);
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
        else if (!ctrl || !['+', '=', '-', '0'].includes(ev.key)) return;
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
        if (drag) { endDrag(); return; }
        if (!document.querySelector('.modal-backdrop:not(.hidden)') && state.selectedLineIdx >= 0) clearSelection();
        el.jumpModal.classList.add('hidden');
        el.logModal.classList.add('hidden');
        closeImageModal();
        closeChordsModal();
        closePrint();
        return;
    }
    if (inInput || document.querySelector('.modal-backdrop:not(.hidden)')) return;
    if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && !ev.ctrlKey && !ev.metaKey && isMovableLine(state.lines[state.selectedLineIdx])) {
        ev.preventDefault(); // con un elemento seleccionado, las flechas lo mueven en vez de desplazar la vista
        moveSelected(ev.key === 'ArrowUp' ? -1 : 1, ev.repeat);
        return;
    }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return; // p. ej. Ctrl+C no debe insertar un salto de columna
    if (active?.type === 'range' && ev.key.startsWith('Arrow')) return;
    if (ev.key === 'ArrowLeft') { ev.preventDefault(); prevSpread(); }
    else if (ev.key === 'ArrowRight') { ev.preventDefault(); nextSpread(); }
    else if (ev.key.toLowerCase() === 'b' && state.selectedLineIdx >= 0) { ev.preventDefault(); insertElement('blank'); }
    else if (ev.key.toLowerCase() === 'c' && state.selectedLineIdx >= 0) { ev.preventDefault(); insertElement('colbreak'); }
    else if (ev.key.toLowerCase() === 'p' && state.selectedLineIdx >= 0) { ev.preventDefault(); insertElement('pagebreak'); }
    else if (ev.key.toLowerCase() === 'd') { ev.preventDefault(); el.btnPosAfter.click(); }
    else if (ev.key.toLowerCase() === 'e') { ev.preventDefault(); el.btnPosBefore.click(); }
    else if (ev.key.toLowerCase() === 'm') { ev.preventDefault(); if (!ev.repeat) el.btnMarkers.click(); }
    else if (ev.key.toLowerCase() === 'i' && state.selectedLineIdx >= 0) { ev.preventDefault(); openImageModal(); }
    else if ((ev.key === 'Delete' || ev.key === 'Backspace') && state.selectedLineIdx >= 0 && isRemovableLine(state.lines[state.selectedLineIdx])) {
        ev.preventDefault();
        removeLineAt(state.selectedLineIdx);
    }
});

// ============================================================================
// MENÚS DE LA CABECERA
// ============================================================================

const menus = Array.from(el.menubar.querySelectorAll('.mb-menu'), (root) => ({
    title: root.querySelector('.mb-title'),
    drop: root.querySelector('.mb-drop'),
}));

function openMenu(menu) {
    for (const m of menus) {
        const open = m === menu;
        m.drop.classList.toggle('hidden', !open);
        m.title.setAttribute('aria-expanded', String(open));
    }
    if (!menu) return;
    // Los elementos con data-proxy repiten un botón de la interfaz: copian su estado
    menu.drop.querySelectorAll('[data-proxy]').forEach((it) => {
        const target = document.getElementById(it.dataset.proxy);
        it.disabled = target.disabled || target.classList.contains('hidden');
    });
}

const currentMenu = () => menus.find((m) => !m.drop.classList.contains('hidden')) || null;

for (const menu of menus) {
    menu.title.addEventListener('click', () => openMenu(currentMenu() === menu ? null : menu));
    menu.title.addEventListener('pointerenter', () => {
        if (currentMenu() && currentMenu() !== menu) {
            openMenu(menu);
            menu.title.focus();
        }
    });
    menu.drop.addEventListener('click', (ev) => {
        const it = ev.target.closest('button, a');
        if (!it) return;
        openMenu(null);
        if (it.dataset.proxy) document.getElementById(it.dataset.proxy).click();
    });
}

document.addEventListener('pointerdown', (ev) => {
    if (!ev.target.closest('.mb-menu')) openMenu(null);
});

el.menubar.addEventListener('keydown', (ev) => {
    const menu = currentMenu();
    if (!menu || ev.ctrlKey || ev.metaKey) return;
    const items = Array.from(menu.drop.querySelectorAll('button, a, input')).filter((it) => !it.disabled && it.offsetParent);
    const at = items.indexOf(document.activeElement);
    const step = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
    const side = { ArrowRight: 1, ArrowLeft: -1 }[ev.key];
    ev.stopPropagation(); // que las teclas no lleguen a los atajos del documento
    if (step) {
        ev.preventDefault();
        items[at === -1 ? (step === 1 ? 0 : items.length - 1) : (at + step + items.length) % items.length]?.focus();
    } else if (side) {
        ev.preventDefault();
        const next = menus[(menus.indexOf(menu) + side + menus.length) % menus.length];
        openMenu(next);
        next.title.focus();
    } else if (ev.key === 'Escape') {
        openMenu(null);
        menu.title.focus();
    }
});

// ============================================================================
// CANTORAL DE PRÁCTICAS: el tutorial (admin/tutorial-cantoral.mjs) hace sus demostraciones en el propio editor con
// un cantoral pequeño. El que estuviera abierto se guarda aparte y vuelve igual al salir
// ============================================================================

const PRACTICE_NAME = 'Cantoral de prácticas.cgsf';
const PRACTICE_IMAGES = [
    ['images/Logo Tau sin fondo.png', 'Tau.png'],
    ['images/logo_sf.png', 'Logo del grupo.png'],
    ['images/portadas-bn/que-noche-tan-grande-bn.png', 'Dibujos/Qué noche tan grande.png'],
    ['images/portadas-bn/te-llena-de-vida-bn.png', 'Dibujos/Te llena de vida.png'],
];
let practice = null;     // mientras dura el tutorial: { kept, ui }
let practiceTurn = 0;    // cambia en cada paso: lo que quedara a medias del anterior ya no se aplica
let practiceBook = null; // promesa de { id, lines, metrics, images, image }; se hace una vez por visita

async function createPracticeBook() {
    const get = async (url) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error('No se ha podido preparar el tutorial.');
        return res;
    };
    const { sections } = await editorApi('library');
    const first = sections.find((s) => s.songs.length >= 6) || sections.find((s) => s.songs.length > 0);
    if (!first) throw new Error('El tutorial necesita alguna canción.');
    const disc = sections.find((s) => s !== first && s.sort === 'order' && s.songs.length > 0);
    const start = structure.sectionBlock({ ...first, songs: first.songs.slice(0, 10) });
    const book = { ...NEW_BOOK, blocks: [{ ...start, sections: [] }, ...(disc ? [structure.sectionBlock(disc)] : [])] };
    const [{ id, content }, images] = await Promise.all([
        editorApi('create', { book, options: { titulo: 'Cantoral', edicion: 'Edición de prácticas', presentacion: '', color: 'C0392B', indice: true } }),
        Promise.all(PRACTICE_IMAGES.map(async ([url, name]) => {
            const file = new File([await (await get(BASE + url)).blob()], name.split('/').pop(), { type: 'image/png' });
            Object.defineProperty(file, 'webkitRelativePath', { value: `Imágenes/${name}` });
            return file;
        })),
    ]);
    const { blob, width, height } = await prepareImage(images[2]);
    const image = await editorApi(`image?id=${id}&name=dibujo.png`, blob);
    const doc = { id, lines: upgradeLegacyLayoutTex(content).split('\n'), metrics: null, images, image: { file: image.file, ratio: height / width } };
    // Las medidas exactas tardan unos segundos: se usan desde el primer paso que empiece cuando hayan llegado
    if (state.hasLualatex) editorApi('metrics', { id, content: doc.lines.join('\n') }).then((metrics) => { doc.metrics = metrics; }).catch(() => {});
    return doc;
}

function linkPracticeFolder() {
    setImageFolder({ files: practice.doc.images, name: 'Imágenes' });
}

function closeWindows() {
    openMenu(null);
    endDrag();
    closeImageModal();
    closeChordsModal();
    state.isSaving = false;
    closeComposer();
    answerLyrics?.(false);
    closePrint();
    for (const node of [el.jumpModal, el.logModal, el.pdfOverlay, el.toast]) node.classList.add('hidden');
}

function showInsertPos() {
    el.btnPosAfter.classList.toggle('active', state.insertPos === 'after');
    el.btnPosBefore.classList.toggle('active', state.insertPos === 'before');
}

/** Lo que el tutorial puede hacer con el editor. */
const practiceEditor = {
    state,
    isWeb,
    openComposer,
    closeWindows,
    linkFolder: linkPracticeFolder,
    insert: insertElement,
    goToPage,

    /** Aparta el cantoral abierto y pone el de prácticas. */
    async start() {
        practiceBook ||= createPracticeBook().catch((err) => {
            practiceBook = null;
            throw err;
        });
        const doc = await practiceBook;
        if (state.crop) endCrop();
        closeWindows();
        practice = {
            doc,
            kept: { ...state },
            ui: {
                askedIndexText, wasMeasuring: isMeasuring,
                pdf: [el.btnOpenPdf.href, el.btnOpenPdf.classList.contains('hidden')],
                folder: [el.btnLinkImages.textContent, el.btnLinkImages.title],
                scroll: [el.viewport.scrollLeft, el.viewport.scrollTop],
            },
        };
        metricsRequest++; // si se estaba midiendo el otro, se vuelve a pedir al salir
    },

    /** Cantoral de prácticas recién abierto, por la primera página de canciones. */
    reset() {
        const { doc, ui } = practice;
        practiceTurn++;
        closeWindows();
        Object.assign(state, {
            docId: doc.id, fileHandle: null, lines: doc.lines.slice(), metrics: doc.metrics, imageRatios: { [doc.image.file]: doc.image.ratio },
            selectedLineIdx: -1, insertPos: 'after', undoStack: [], redoStack: [], crop: null, zoomMode: 'fit', hasLualatex: true,
            imageDirHandle: null, imageFiles: null, imageFolderName: '', imagePath: '',
        });
        [el.btnLinkImages.textContent] = ui.folder;
        showFileName(PRACTICE_NAME);
        setDirty(false);
        updatePdfLink(null);
        setDocumentLoadedUI(true);
        showInsertPos();
        setShowMarkers(true);
        repaginate(true);
        goToPage(state.sectionPages.songs);
    },

    select(lineIdx) {
        state.selectedLineIdx = lineIdx;
        renderSpread();
        updateToolbar();
    },

    /** Pone el dibujo de ejemplo debajo de una línea. */
    insertImage(lineIdx) {
        const { file, ratio } = practice.doc.image;
        state.lines.splice(lineIdx + 1, 0, buildImageLine({ file, ...fitImageSize(48, ratio), lock: true }));
        repaginate(true);
    },

    /** Vuelve a lo que había antes de empezar. */
    stop() {
        const { kept, ui } = practice;
        practiceTurn++;
        closeWindows();
        practice = null;
        Object.assign(state, kept);
        [el.btnLinkImages.textContent, el.btnLinkImages.title] = ui.folder;
        askedIndexText = ui.askedIndexText;
        setDocumentLoadedUI(Boolean(state.docId));
        showFileName(state.currentFile);
        setDirty(state.dirty);
        showInsertPos();
        setShowMarkers(state.showMarkers);
        if (state.docId) repaginate(true);
        else {
            showBnState(false);
            updateToolbar();
        }
        [el.btnOpenPdf.href] = ui.pdf;
        el.btnOpenPdf.classList.toggle('hidden', ui.pdf[1]);
        [el.viewport.scrollLeft, el.viewport.scrollTop] = ui.scroll;
        if (ui.wasMeasuring) loadMetrics();
    },
};

loadEditorStatus();
restoreImageFolder();
if (typeof window.showOpenFilePicker === 'function') readRecent().then(renderRecent);
