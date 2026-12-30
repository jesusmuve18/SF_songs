'use strict';

// Editor de cantorales, primera parte: medidas, estado, elementos de la página y lectura del .tex.
// Los archivos de admin/editor/ se cargan en el orden de cantoral-editor.html y comparten las variables globales

// El mismo editor sirve para el panel, donde le responde admin/server.js, y para la página pública (cantorales.html),
// donde todo se hace en el navegador. Las direcciones son relativas porque en cada sitio cuelga de una raíz distinta
const isWeb = document.documentElement.hasAttribute('data-web');
const BASE = new URL('../../', document.currentScript.src).href; // en el panel, la raíz del servidor
let web = null; // módulo admin/servidor-web.mjs
const webReady = isWeb ? import('../servidor-web.mjs').then((module) => { web = module; }) : null;

const MARKERS = {
    blank: { tag: '% [sf:blank]', label: 'Línea en blanco', cls: 'wy-m-blank' },
    colbreak: { tag: '% [sf:colbreak]', label: 'Salto de columna', cls: 'wy-m-col' },
    pagebreak: { tag: '% [sf:pagebreak]', label: 'Salto de página', cls: 'wy-m-page' },
};

// Dimensiones lógicas A5 (148mm × 210mm = 419.53pt × 595.28pt -> 559.4 × 793.7 px a 96dpi)
const A5_W = 559.4;
const A5_H = 793.7;
const COL_USABLE_H = 695;          // 183mm (518.74pt = 691.65px) + \maxdepth (~3.3px) exacto de LuaLaTeX
const COL_USABLE_H_BANNER = 567;   // Descontando la cabecera ilustrada (40mm) + hueco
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
const MM_PER_TEXPT = 25.4 / 72.27;
const IMG_GAP_MM = 1.2;            // Margen por encima y por debajo (\kern en la línea LaTeX)
const OVER_LYRIC = '\\sobreletra{';
const CHORD_ROW_TAG = '% [sf:chordrow:';
const BLANK_DEFAULT_MM = 3.21;     // 1.05em, lo mismo que la separación entre estrofas
const BLANK_MIN_MM = 0.5;
const BLANK_MAX_MM = 175;          // más no cabe en una columna
const TEXT_MIN_MM = 1;             // Bloques de texto
const TEXT_MAX_MM = 175;
const IMG_MIN_MM = 3;
const IMG_MAX_W_MM = 61.5;         // Ancho exacto de columna
const IMG_MAX_WIDE_MM = 129;       // Las dos columnas y el hueco entre ellas
const COL_STEP_MM = 67.5;          // Distancia entre el inicio de una columna y el de la otra
const IMG_MAX_H_MM = 180;          // 183 mm de columna menos los márgenes
// Del borde superior del cuerpo de página a la línea base de cada fila del índice colocada arriba del todo
const INDEX_BASELINE = { letter: 49 + 14.2, subsec: 49 + 11.4, entry: 49 + 12.37, albumEntry: 49 + 12.37 };
// Filas del índice tal como las coloca LuaLaTeX: alto, espacio de arriba que se pierde al empezar columna y
// línea base si es la primera de la página. Son las que da measureIndex() en el servidor
const INDEX_ROW = {
    letter: { h: 35, gap: 12.85, base: 62.97 },
    subsec: { h: 45.81, gap: 25.11, base: 61.09 },
    entry: { h: 17.4, gap: 3.45, base: 61.22 },
    albumEntry: { h: 17.93, gap: 3.98, base: 61.22 },
};
const INDEX_NUM_MM = 8.5;         // Columna de los números, si el índice no dice otra
const INDEX_LINE_H = 13.95;        // Cada renglón de más de una entrada
const INDEX_LETTER_SLACK = 310;    // \needspace: hasta este hueco, TeX prefiere cortar la columna delante de una letra
const TEX_MAXDEPTH_PX = 3.3;       // Parte de COL_USABLE_H que solo pueden ocupar los descendentes
const FOLDER_IMAGE_RE = /\.(?:png|jpe?g|webp|gif|bmp|avif)$/i;

// Distancia (px) del borde superior a la línea base que da el CSS a cada tipo de línea; se compensa
// al dibujar para que la línea base caiga donde la pone TeX
const TEXT_BASELINE = { lc: 20.8, lt: 10.34, soloacordes: 12.3, comentario: 10, cancion: 10.05 };
const TITLE_BASELINE = 9.6;
const WRAPPED_BASELINE = { lc: 21.85, lt: 10.52, comentario: 10.52 }; // si se parten en varios renglones

const el = {
    btnLinkImages: document.getElementById('btn-link-images'),
    inputImageFolder: document.getElementById('input-image-folder'),
    btnInsImage: document.getElementById('btn-ins-image'),
    btnInsPage: document.getElementById('btn-ins-page'),
    pageMenu: document.getElementById('page-menu'),
    pagePanel: document.getElementById('page-panel'),
    sheetsPanel: document.getElementById('sheets-panel'),
    sheetsSizeField: document.getElementById('sheets-size-field'),
    sheetsSize: document.getElementById('sheets-size'),
    sheetsColsField: document.getElementById('sheets-cols-field'),
    sheetsNote: document.getElementById('sheets-note'),
    sheetsGapGroup: document.getElementById('sheets-gap-group'),
    sheetsGap: document.getElementById('sheets-gap'),
    btnSheetsChords: document.getElementById('btn-sheets-chords'),
    btnSheetsReset: document.getElementById('btn-sheets-reset'),
    btnCloseSheetsPanel: document.getElementById('btn-close-sheets-panel'),
    pageColumns: document.getElementById('page-columns'),
    chkPageHeader: document.getElementById('chk-page-header'),
    pagePlace: document.getElementById('page-place'),
    btnPageEarlier: document.getElementById('btn-page-earlier'),
    btnPageLater: document.getElementById('btn-page-later'),
    btnRemovePage: document.getElementById('btn-remove-page'),
    btnClosePagePanel: document.getElementById('btn-close-page-panel'),
    btnInsText: document.getElementById('btn-ins-text'),
    textPanel: document.getElementById('text-panel'),
    textContent: document.getElementById('text-content'),
    textHeight: document.getElementById('text-height'),
    textHeightRange: document.getElementById('text-height-range'),
    textScope: document.getElementById('text-scope'),
    textStyle: document.getElementById('text-style'),
    textSize: document.getElementById('text-size'),
    btnResetTextSize: document.getElementById('btn-reset-text-size'),
    textSizeRange: document.getElementById('text-size-range'),
    textColors: document.getElementById('text-colors'),
    textColor: document.getElementById('text-color'),
    btnTextRef: document.getElementById('btn-text-ref'),
    btnTextLink: document.getElementById('btn-text-link'),
    linkModal: document.getElementById('link-modal'),
    linkForm: document.getElementById('link-form'),
    linkTitle: document.getElementById('link-title'),
    linkAddress: document.getElementById('link-address'),
    linkAddressField: document.getElementById('link-address-field'),
    linkSongField: document.getElementById('link-song-field'),
    linkSong: document.getElementById('link-song'),
    linkLabel: document.getElementById('link-label'),
    linkError: document.getElementById('link-error'),
    btnCloseLink: document.getElementById('btn-close-link'),
    btnCancelLink: document.getElementById('btn-cancel-link'),
    btnRemoveLink: document.getElementById('btn-remove-link'),
    stage: document.getElementById('wy-stage'),
    textRefWarning: document.getElementById('text-ref-warning'),
    multiPanel: document.getElementById('multi-panel'),
    multiCount: document.getElementById('multi-count'),
    btnCopyMulti: document.getElementById('btn-copy-multi'),
    btnRemoveMulti: document.getElementById('btn-remove-multi'),
    btnCloseMulti: document.getElementById('btn-close-multi'),
    btnCopy: document.getElementById('btn-copy'),
    btnCut: document.getElementById('btn-cut'),
    btnPaste: document.getElementById('btn-paste'),
    jumpTitle: document.getElementById('jump-title'),
    textMargins: document.getElementById('text-margins'),
    textMarginsNow: document.getElementById('text-margins-now'),
    textWarning: document.getElementById('text-warning'),
    btnFitText: document.getElementById('btn-fit-text'),
    btnCloseTextPanel: document.getElementById('btn-close-text-panel'),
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
    songVersionRow: document.getElementById('song-version-row'),
    songToneRow: document.getElementById('song-tone-row'),
    songSizeField: document.getElementById('song-size-field'),
    songSize: document.getElementById('song-size'),
    songColsField: document.getElementById('song-cols-field'),
    songJoinHelp: document.getElementById('song-join-help'),
    songJoinField: document.getElementById('song-join-field'),
    songChordsField: document.getElementById('song-chords-field'),
    songToneField: document.getElementById('song-tone-field'),
    songTone: document.getElementById('song-tone'),
    songFirstChord: document.getElementById('song-first-chord'),
    songCapoField: document.getElementById('song-capo-field'),
    songCapo: document.getElementById('song-capo'),
    btnResetSong: document.getElementById('btn-reset-song'),
    songMusic: document.getElementById('song-music'),
    verseField: document.getElementById('verse-field'),
    btnJoinVerse: document.getElementById('btn-join-verse'),
    btnSplitVerse: document.getElementById('btn-split-verse'),
    songMissing: document.getElementById('song-missing'),
    btnCleanSong: document.getElementById('btn-clean-song'),
    btnFindSong: document.getElementById('btn-find-song'),
    btnRemoveSong: document.getElementById('btn-remove-song'),
    imgLayer: document.getElementById('img-layer'),
    imgAlign: document.getElementById('img-align'),
    imgLeftField: document.getElementById('img-left-field'),
    imgLeft: document.getElementById('img-left'),
    imgLeftRange: document.getElementById('img-left-range'),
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
    loading: document.getElementById('wy-loading'),
    loadingText: document.getElementById('wy-loading-text'),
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
    btnChordsHead: document.getElementById('btn-chords-head'),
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
    coverStyle: '',       // la del grupo, si no tiene propia (estilos-portada.mjs)
    songs: [],            // [{ uid, num, title, author, section, pageNum, lineIdx }]
    sectionPages: {},     // { cover, index, orderIndex, firstLines, songs, banner, chords }
    lineToMulticol: {},   // lineIdx -> \begin{multicols}... activo en esa línea
    lineToPage: {},       // lineIdx -> pageNum (1-based)
    chordColor: '#C0392B',
    spreadIndex: 0,       // 0 => (-, 1), 1 => (2, 3), 2 => (4, 5)...
    selectedLineIdx: -1,
    sheetKey: '',           // nota elegida en las hojas de acordes («Re», «Re.1»); entonces no hay línea elegida
    sheetMark: '',          // elegido lo que va delante de esa nota y no ella: 'b', su salto, o 'g', su línea en blanco
    alsoSelected: [],     // con varios elementos elegidos, todos ellos (selectedLines())
    clip: null,           // lo copiado (readSelection())
    insertPos: 'after',   // 'after' | 'before'
    showMarkers: true,
    isBn: false,          // cantoral en blanco y negro (bloque [sf:bn] del preámbulo)
    zoomMode: 'fit',      // 'fit' | 'width' | 'height' | 'manual'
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
    if (structure?.IMAGE_RE.test(t)) return 'image';
    if (structure?.parseTextLine(t)) return 'text';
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
    const m = structure && String(line || '').match(structure.IMAGE_RE);
    if (!m) return null;
    const crop = m[5] ? { l: Number(m[5]), t: Number(m[6]), r: Number(m[7]), b: Number(m[8]) } : null;
    return { file: m[1], w: Number(m[2]), h: Number(m[3]), lock: m[4] === '1', crop, wide: Boolean(m[9]), x: m[10] ? Number(m[10]) : 0.5, layer: m[11] || '' };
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

const maxImageWidth = (image, line = state.selectedLineIdx) => (image.wide ? IMG_MAX_WIDE_MM : columnWidthAt(line));

// Debe coincidir con imageTex() de generador-cantoral.mjs
function buildImageLine({ file, w, h, lock, crop, wide, x, layer }) {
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
    return structure.imageLine({ file, graphic, size: `${ws}|${hs}|${lock ? 1 : 0}`, crop: cropTag, wide, x, layer });
}

/** Dirección de una imagen o portada del cantoral abierto: assetUrl('imagenes', 'foto.png'). */
function assetUrl(folder, file) {
    return web ? web.assetUrl(state.docId, `${folder}/${file}`) : `/api/cantoral-editor/doc/${state.docId}/${folder}/${encodeURIComponent(file)}`;
}

const imageAssetUrl = (file) => assetUrl('imagenes', file);

function isRemovableLine(line) {
    const t = String(line || '').trim();
    return Boolean(getManualMarkerType(t)) || t in REMOVED_SPACE || Boolean(structure?.parsePageStart(t));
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

/** Donde se unen dos versos de una línea hay un grupo vacío de LaTeX: aquí, esta letra invisible. */
const JOINT = '\u2063';
const markJoints = (body) => body.replace(/( \u00a0*)(?:\{\}){1,3}/g, `$1${JOINT}`);

const parseLcContent = memoize((rawBody) => {
    let body = markJoints(rawBody);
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

/** Si en ese elemento se escribe. Deslizadores y casillas no cuentan: con ellos siguen valiendo los atajos. */
const isWritingField = (node) => Boolean(node?.isContentEditable)
    || (['INPUT', 'TEXTAREA', 'SELECT'].includes(node?.tagName) && !['range', 'checkbox'].includes(node.type));
