'use strict';

// Reparte las líneas en columnas y páginas, igual que LuaLaTeX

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

/** Renglones de un texto de ese cuerpo (en puntos) en un ancho, llenando cada uno antes de pasar al siguiente: dónde empieza cada uno. */
function rowStarts(text, { size, isBold = false, width, hang = 0 }) {
    const measure = (from, to) => structure.textWidth(text.slice(from, to), size, isBold);
    const starts = [0];
    for (const word of text.matchAll(/[^ ]+/g)) {
        const room = width - (starts.length > 1 ? hang : 0);
        if (word.index > starts.at(-1) && measure(starts.at(-1), word.index + word[0].length) > room) starts.push(word.index);
    }
    return starts;
}

// Cajas del primer renglón de un verso (con acordes y sin ellos) y de un comentario: alto y profundidad en puntos, con la letra de siempre
const FIRST_ROW = { lc: [15.312, 2.61], lt: [6.438, 2.436], comentario: [6.96, 2.175] };

/** Nodos TeX de un verso o de un comentario sin medir, a partir del ancho de sus letras. */
function verseNodes(item, look) {
    const k = look.size / structure.USUAL_LOOK.size;
    const text = item.parsed?.plainText ?? item.text;
    const isVerse = item.kind !== 'comentario';
    const starts = rowStarts(text, {
        size: isVerse ? look.size : 8 * k, isBold: item.parsed?.bold ?? item.bold, width: structure.columnWidth(look.cols), hang: isVerse ? look.size : 0,
    });
    const chordsAt = [];
    let at = 0;
    for (const part of item.parsed?.parts || []) {
        if (part.type === 'ch') chordsAt.push(at);
        at += part.type === 'ch' ? part.lyric.length : part.text.length;
    }
    const px = (points) => points * PX_PER_TEXPT;
    const [height, depth] = FIRST_ROW[item.kind];
    const nodes = [{ t: 'g', w: 0 }, { t: 'b', h: px(height * k), d: px(depth * k) }];
    let lastDepth = depth * k;
    for (let row = 1; row < starts.length; row++) {
        const end = starts[row + 1] ?? Infinity;
        const hasChords = chordsAt.some((pos) => pos >= starts[row] && pos < end);
        const own = [(hasChords ? 14.81 : 6.3) * k, (/[gjpqy]/.test(text.slice(starts[row], end)) ? 1.9 : 0.1) * k];
        nodes.push({ t: 'p', p: 10000 }, { t: 'g', w: px(Math.max(1, 9.9 * k - lastDepth - own[0])) }, { t: 'b', h: px(own[0]), d: px(own[1]) });
        [, lastDepth] = own;
    }
    return nodes;
}

const TITLE_LEADING = 12; // puntos entre los renglones de un título
function titleRows(item, look) {
    const size = 10.2 * look.size / structure.USUAL_LOOK.size;
    const width = (text) => structure.textWidth(text, size, true) * 1.03; // es más gruesa que la negrita
    return rowStarts(item.title, { size: size * 1.03, isBold: true, width: structure.columnWidth(look.cols) - width(`${item.num}.`) - 3.4 }).length;
}

/**
 * Nodos de una línea que LuaLaTeX no ha medido con este tamaño y estas columnas. Si se conoce su medida con lo de siempre
 * y ocupa los mismos renglones, es la misma a escala; en la página pública salen todas de ahí.
 */
function scaledNodes(item, line, look, metrics) {
    if (item.kind in FIRST_ROW) return verseNodes(item, look);
    const usual = structure.USUAL_LOOK;
    const k = look.size / usual.size;
    const known = metrics?.lines[line];
    const rows = item.kind === 'cancion' ? titleRows(item, look) : 1;
    const nodes = known ? parseMeasuredNodes(known) : estimateNodes({ ...item, height: item.kind === 'cancion' ? rows * 14.9 + (item.author || item.capo ? 15.2 : 7.8) : item.height });
    const extra = known && item.kind === 'cancion' ? (rows - titleRows(item, usual)) * TITLE_LEADING * PX_PER_TEXPT : 0;
    return nodes.map((n) => {
        if (n.t === 'b') return { t: 'b', h: (n.h + extra) * k, d: n.d * k };
        return 'w' in n ? { ...n, w: n.w * k } : n;
    });
}

/**
 * Nodos TeX de un elemento, en px: b=caja(alto,profundidad), g=glue, k=kern, p=penalti, w=otros.
 * Con medidas de LuaLaTeX son exactos; mientras llegan (o si no está instalado) se estiman.
 */
function itemNodes(item, line, look, metrics) {
    // Delante o detrás del texto no ocupa sitio, y no se separa de la línea de encima
    if (item.image?.layer) return [{ t: 'p', p: 10000 }, { t: 'g', w: 0 }, { t: 'b', h: 0, d: 0 }];
    if (item.kind === 'image' || item.kind === 'text') return [{ t: 'g', w: 0 }, { t: 'b', h: item.height, d: 0 }];
    const key = item.kind === 'marker' ? '\\par\\vspace*{1.05em}' : line;
    const isUsual = structure.isSameLook(look, structure.USUAL_LOOK);
    const raw = metrics && metrics.lines[structure.measureKey(key, look)];
    if (raw) {
        const nodes = parseMeasuredNodes(raw);
        if (item.kind !== 'marker' || item.blankMm === BLANK_DEFAULT_MM) return nodes;
        // Con otro alto los nodos son los mismos: solo cambia el espacio
        return nodes.map((n) => (n.t === 'g' && n.w > 0 ? { ...n, w: item.height } : n));
    }
    if (item.kind === 'marker' && !isUsual) return itemNodes({ ...item, height: item.blankMm === BLANK_DEFAULT_MM ? item.height * look.size / structure.USUAL_LOOK.size : item.height }, line, structure.USUAL_LOOK, null);
    if (item.kind in FIRST_ROW || !isUsual) return scaledNodes(item, key, look, metrics);
    return estimateNodes(item);
}

/** Los nodos de un elemento a partir de su alto aproximado. */
function estimateNodes(item) {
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

const indexTitleLines = new Map(); // entrada del índice -> renglones que ocupa

/** Cuántos renglones ocupa cada entrada del índice, según los parte el navegador con la misma letra y ancho. */
function countIndexLines(items) {
    const key = (it) => `${it.numMm}|${it.label}|${it.title}`;
    const pending = items.filter((it) => it.kind === 'entry' && !indexTitleLines.has(key(it)));
    if (pending.length > 0) {
        const sheet = document.createElement('div');
        sheet.style.cssText = 'position:absolute;left:-10000px;top:0;visibility:hidden';
        const node = document.createElement('div');
        sheet.append(node);
        document.body.append(sheet);
        renderPageInto(node, { pageNum: 1, kind: 'index', cols: [pending.map((it) => ({ ...it, base: undefined })), []] }, true);
        node.querySelectorAll('.wy-idx-title').forEach((title, i) => {
            indexTitleLines.set(key(pending[i]), Math.max(1, Math.round(title.offsetHeight / INDEX_LINE_H)));
        });
        sheet.remove();
    }
    return items.map((it) => (it.kind === 'entry' ? indexTitleLines.get(key(it)) : 1));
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
    const blockIndexes = []; // índices sin entrada propia en «Ir a»: { title, pageNum }
    const sectionPages = { cover: 1, index: 0, orderIndex: 0, firstLines: 0, songs: 0, banner: 0, chords: 0 };
    const blockPages = []; // apartados con título: { title, pageNum }
    const songPageByUid = {};
    const sectionPageByName = {};
    let totalManual = 0;
    const removedLines = []; // espacios de la canción que se han borrado

    // Página 1: Portada
    pages.push({ pageNum: 1, kind: 'cover', title: coverTitle, slot: null });

    // Localizar los índices (INDEXES en estructura-cantoral.mjs) y los bloques de canciones
    const indexItems = [];
    const indexes = []; // { title, line, start }: dónde empieza cada uno en indexItems
    let inIndex = false;
    let headingColor = ''; // color de la raya del siguiente rótulo del índice
    let numMm = INDEX_NUM_MM;
    let look = structure.USUAL_LOOK; // tamaño y columnas de las canciones
    let currentSection = '';
    let currentMulticol = structure.openColumns();
    let thumbActive = false;
    let thumbLetter = 'A';
    let thumbY = 16;

    let blockTag = null; // línea de la marca del apartado que empieza
    let inSheets = false; // ya se ha llegado a las hojas de acordes del final
    let beforeFree = null; // lo que había al abrir una página añadida

    // Primero recopilamos los elementos del índice y luego paginamos las canciones
    // para conocer los números de página reales y rellenar el índice en vivo
    const songStream = []; // eventos ordenados para paginar canciones

    for (let i = 0; i < lines.length; i++) {
        const t = lines[i].trim();
        const marker = getManualMarkerType(t);
        if (marker) totalManual++;
        lineToMulticol[i] = currentMulticol;

        // Páginas añadidas: pueden estar entre dos partes del libro o en medio de las canciones
        const free = structure?.parsePageStart(t);
        if (free) {
            inIndex = false;
            beforeFree = { thumbActive, currentSection };
            thumbActive = false;
            currentSection = '';
            songStream.push({ kind: 'pageStart', free: { line: i, ...free } });
            continue;
        }
        if (beforeFree && structure.isPageEnd(t)) {
            ({ thumbActive, currentSection } = beforeFree);
            beforeFree = null;
            songStream.push({ kind: 'pageEnd' });
            continue;
        }
        if (t.startsWith('\\clearpage\\thispagestyle{empty}\\vspace*{\\fill}')) {
            songStream.push({ kind: 'presentation', at: i });
            continue;
        }
        if (t.startsWith('% [sf:block:') || t.startsWith('% [sf:chords:')) blockTag = i;
        if (t.startsWith('% [sf:chords:')) inSheets = true;

        if (t.startsWith('\\cabeceraindice{') || t.startsWith('\\seccion{Índice')) {
            inIndex = true;
            numMm = INDEX_NUM_MM;
            const title = t.match(/^\\cabeceraindice\{([^{}]*)\}/)?.[1] || 'Índice';
            songStream.push({ kind: 'index', n: indexes.length });
            indexes.push({ title, line: i, start: indexItems.length });
            continue;
        }
        if (inIndex) {
            const mNum = t.match(/^\\setlength\{\\idxnumcolw\}\{([0-9.]+)mm\}$/);
            if (mNum) numMm = Number(mNum[1]);
            if (t.startsWith('\\letra{')) {
                const a = readMacroArgs(t, '\\letra', 1);
                if (a) indexItems.push({ src: t, kind: 'letter', letter: unescapeTex(a[0]) });
                continue;
            }
            const mLine = t.match(/^\\lineaindice\{([0-9A-F]{6})\}$/);
            if (mLine) {
                headingColor = `#${mLine[1]}`;
                continue;
            }
            if (t.startsWith('\\subseccionindice{')) {
                const a = readMacroArgs(t, '\\subseccionindice', 1);
                if (a) indexItems.push({ src: t, kind: 'subsec', title: unescapeTex(a[0]), color: headingColor });
                headingColor = '';
                continue;
            }
            if (t.startsWith('\\entrada{')) {
                const a = readMacroArgs(t, '\\entrada', 3);
                if (a && a.length === 3) {
                    const label = unescapeTex(a[1]).replace(/^(?:D\.)?\d+$/, '$&.'); // el punto lo ponía antes el LaTeX
                    indexItems.push({ src: t, kind: 'entry', uid: a[0], label, numMm, title: unescapeTex(a[2]) });
                } else if (a && a.length === 2) {
                    indexItems.push({ src: t, kind: 'entry', uid: a[0], label: `${unescapeTex(a[0])}.`, numMm, title: unescapeTex(a[1]) });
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
            if (t.startsWith('\\clearpage\\renewcommand{\\seccionactual}') || t.startsWith('\\clearpage\\estiloapartado') || t.startsWith('\\cabeceraseccion{') || t.startsWith('\\cabeceradiscoimg') || t.startsWith('\\seccion{')) {
                inIndex = false;
                // no hacemos continue para procesar esta línea como inicio de canciones
            } else {
                continue;
            }
        }

        // Hojas de acordes del final (admin/hojas-acordes.mjs)
        if (t.startsWith('\\clearpage\\thumbactivefalse\\renewcommand{\\seccionactual}')) {
            const mSec = t.match(/\\label\{sec:([^}]*)\}/);
            songStream.push({ kind: 'chordsStart', at: blockTag ?? i, title: mSec ? unescapeTex(mSec[1]) : '' });
            blockTag = null;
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

        // Color y pie del apartado, delante de su cabecera; al acabar vuelven a los de siempre
        const style = structure.parseBlockStyle(t);
        if (style) {
            songStream.push({ kind: 'blockStyle', style });
            continue;
        }

        const isLookLine = structure.isLookLine(t);
        if (isLookLine || t.startsWith('\\begin{multicols}') || t.startsWith('\\begin{multicols*}')) {
            const next = structure.readLook(t, look) || structure.USUAL_LOOK;
            songStream.push({ kind: 'look', look: next, isNewPage: isLookLine && next.cols !== look.cols });
            look = next;
            currentMulticol = isLookLine ? structure.openColumns(next) : t;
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

        if (t.startsWith('\\cabeceradiscoimg')) {
            const [start, own] = t.match(/^\\cabeceradiscoimg(?:\[\{(.*?)\}\](?=\{))?/);
            const a = readMacroArgs(t, start, 2);
            if (a && a.length >= 2) {
                currentSection = unescapeTex(a[0]);
                thumbActive = false;
                const imgBase = a[1].split('/').pop();
                songStream.push({
                    kind: inSheets ? 'chordsStart' : 'albumBanner',
                    title: currentSection,
                    text: own === undefined ? structure.DISC_TEXT : unescapeTex(own),
                    image: imgBase,
                    style: headArt.readHeadStyle(t),
                    at: blockTag ?? i,
                });
                blockTag = null;
            }
            continue;
        }
        if (t.startsWith('\\cabeceraseccion{') || (t.startsWith('\\seccion{') && !t.includes('Índice'))) {
            const pfx = t.startsWith('\\cabeceraseccion{') ? '\\cabeceraseccion' : '\\seccion';
            const a = readMacroArgs(t, pfx, 1);
            if (a) {
                currentSection = unescapeTex(a[0]);
                thumbActive = false;
                songStream.push({ kind: 'sectionHeader', at: blockTag ?? i, title: currentSection });
                blockTag = null;
            }
            continue;
        }
        if (t.startsWith('\\clearpage\\renewcommand{\\seccionactual}')) {
            const mSec = t.match(/\\renewcommand\{\\seccionactual\}\{([^}]*)\}/);
            currentSection = mSec ? unescapeTex(mSec[1]) : '';
            songStream.push({ kind: 'startSongsPool', at: blockTag ?? i, section: currentSection });
            blockTag = null;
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

        if (marker === 'text') {
            const block = structure.parseTextLine(t);
            songStream.push({ kind: 'text', lineIdx: i, block, height: block.h * PX_PER_MM, thumbActive, thumbLetter, thumbY, section: currentSection });
            continue;
        }

        if (marker === 'image') {
            const image = parseImageLine(t);
            songStream.push({
                kind: 'image',
                lineIdx: i,
                image,
                height: image.layer ? 0 : (image.h + 2 * IMG_GAP_MM) * PX_PER_MM,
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
            songStream.push({
                kind: 'lc',
                lineIdx: i,
                parsed,
                height: H_LC,
                thumbActive,
                thumbLetter,
                thumbY,
                section: currentSection,
            });
            continue;
        }
        if (t.startsWith('\\lt{')) {
            let body = markJoints(t.slice(4, -1));
            let bold = false, italic = false;
            if (body.startsWith('\\textbf{') && body.endsWith('}')) { bold = true; body = body.slice(8, -1); }
            if (body.startsWith('\\textit{') && body.endsWith('}')) { italic = true; body = body.slice(8, -1); }
            const cleanTxt = unescapeTex(body);
            songStream.push({
                kind: 'lt',
                lineIdx: i,
                text: cleanTxt,
                bold,
                italic,
                height: H_LT,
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

    // 2. Los índices (con la posición real de cada entrada cuando LuaLaTeX ya la ha medido)
    const knownIndexes = structure?.findIndexes(lines) || [];
    function addIndex(n) {
        const { title, line, start } = indexes[n];
        const end = indexes[n + 1]?.start ?? indexItems.length;
        if (start === end) return;
        const id = knownIndexes.find(({ at }) => at === line)?.id;
        const page = id ? structure.INDEXES[id]?.page : 'index';
        if (page) sectionPages[page] = pages.length + 1;
        else blockIndexes.push({ title, pageNum: pages.length + 1 });
        let idxPage = {
            pageNum: pages.length + 1,
            kind: 'index',
            isFirstIndex: true,
            slot: { at: /^% \[sf:index:/.test(lines[line - 1]?.trim()) ? line - 1 : line, isInline: false },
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
                    slot: null,
                    sectionHeader: title,
                    cols: [[], []],
                };
                pages.push(idxPage);
                col = 0;
            }
        }

        // Se miden sin las páginas añadidas: cuenta la página dentro del índice
        const shift = indexAt ? idxPage.pageNum - indexAt[start][0] : 0;
        const placed = indexAt
            ? indexAt.slice(start, end).map(([pageNum, x, base]) => ({ pageNum: pageNum + shift, col: x * PX_PER_TEXPT > A5_W / 2 ? 1 : 0, base: base * PX_PER_TEXPT }))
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
    let blockStyle = null; // color y pie del apartado
    let freePage = null; // { line, isInline, isClean, isSingle }: la página añadida que se está llenando
    let styleBeforeFree = null;
    let songLook = structure.USUAL_LOOK;
    const isSingle = () => (freePage ? freePage.isSingle : songLook.cols === 1);

    const thumbOf = (it) => (it.thumbActive ? { letter: it.thumbLetter, y: it.thumbY } : null);

    function newSongPage(opts = {}) {
        curPage = {
            pageNum: pages.length + 1,
            kind: 'songs',
            sectionHeader: opts.sectionHeader ?? '',
            banner: opts.banner || null,
            sectionTitle: opts.sectionTitle || null,
            thumb: opts.thumb || null,
            style: blockStyle,
            free: freePage,
            isSingle: isSingle(),
            slot: opts.at === undefined ? undefined : { at: opts.at, isInline: Boolean(freePage?.isInline) },
            cols: [[], []],
        };
        pages.push(curPage);
        col = 0;
        maxH = opts.banner ? COL_USABLE_H_BANNER : opts.sectionTitle ? fullH - SECTION_TITLE_H : fullH;
        curPage.colHeight = maxH;
    }

    function nextSongCol(itemMeta) {
        if (curPage && col === 0 && !isSingle()) col = 1;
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
        const colsLeftHere = (isSingle() ? 1 : 2) - col;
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

    /** Si la página en curso en papel no llega a salir: solo tiene espacios, que al empezar página no cuentan. */
    const isPageEmpty = () => !curPage.free && !curPage.banner && !curPage.sectionTitle && curPage.cols.flat().every(({ kind }) => ['estrofa', 'fincancion'].includes(kind));
    function dropEmptyPage() {
        if (curPage && isPageEmpty()) pages.pop();
        curPage = null;
    }

    if (!songStream.some(({ kind }) => kind === 'presentation')) pages.push({ pageNum: 2, kind: 'presentation', slot: null });

    let isAfterFree = false; // tras una página añadida o un cambio de columnas, lo que quede puede no llegar a ocupar la siguiente
    for (const item of songStream) {
        if (item.kind === 'pageStart') {
            flushPending();
            dropEmptyPage();
            styleBeforeFree = blockStyle;
            blockStyle = null;
            freePage = item.free;
            newSongPage({ at: freePage.line });
            lineToPage[freePage.line] = curPage.pageNum;
            continue;
        }
        if (item.kind === 'pageEnd') {
            flushPending();
            freePage = null;
            blockStyle = styleBeforeFree;
            curPage = null;
            isAfterFree = true;
            continue;
        }
        if (isAfterFree && ['blockStyle', 'startSongsPool', 'albumBanner', 'sectionHeader', 'chordsStart'].includes(item.kind)) {
            flushPending();
            dropEmptyPage();
            isAfterFree = false;
        }
        if (item.kind === 'presentation') {
            pages.push({ pageNum: pages.length + 1, kind: 'presentation', slot: { at: item.at, isInline: false } });
            continue;
        }
        if (item.kind === 'index') {
            addIndex(item.n);
            continue;
        }

        if (item.kind === 'look') {
            if (item.isNewPage) {
                flushPending();
                dropEmptyPage();
                isAfterFree = true;
            }
            songLook = item.look;
            if (curPage) curPage.isSingle = isSingle(); // al empezar un apartado, su página ya está abierta
            continue;
        }
        if (item.kind === 'startSongsPool') {
            flushPending();
            newSongPage({ sectionHeader: item.section, at: item.at });
            if (!sectionPages.songs) sectionPages.songs = curPage.pageNum;
            continue;
        }
        if (item.kind === 'albumBanner' || item.kind === 'sectionHeader') {
            flushPending();
            newSongPage({
                sectionHeader: item.title,
                at: item.at,
                banner: item.kind === 'albumBanner' ? { title: item.title, text: item.text, image: item.image, style: item.style } : null,
                sectionTitle: item.kind === 'sectionHeader' ? item.title : null,
            });
            sectionPageByName[item.title] = curPage.pageNum;
            blockPages.push({ title: item.title, pageNum: curPage.pageNum });
            if (item.kind === 'albumBanner') sectionPages.banner ||= curPage.pageNum;
            sectionPages.songs ||= curPage.pageNum;
            continue;
        }

        if (item.kind === 'blockStyle') {
            flushPending();
            blockStyle = item.style;
            continue;
        }

        if (item.kind === 'chordsStart' || item.kind === 'chordsPage') {
            flushPending();
            chordsTitle = item.title ?? chordsTitle;
            pages.push({ pageNum: pages.length + 1, kind: 'chords', slot: item.at === undefined ? null : { at: item.at, isInline: false }, sectionHeader: chordsTitle, banner: item.style ? { title: item.title, text: item.text, image: item.image, style: item.style } : null, style: blockStyle, rows: [], cols: [[], []] });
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
            const isUseless = isAfterFree && isPageEmpty(); // justo tras una página añadida ya se empieza otra
            curPage.cols[col].push(item);
            lineToPage[item.lineIdx] = curPage.pageNum;
            if (isUseless) continue;
            if (item.marker === 'colbreak') nextSongCol(item);
            else newSongPage({ sectionHeader: item.section || '', thumb: thumbOf(item) });
            continue;
        }
        item.look = freePage ? structure.USUAL_LOOK : songLook;
        const nodes = itemNodes(item, lines[item.lineIdx].trim(), item.look, metrics);
        item.rows = nodes.filter((n) => n.t === 'b').length;
        pending.push({ item, nodes });
    }
    flushPending();
    if (isAfterFree) dropEmptyPage();

    placeRemovedMarks(pages, removedLines);
    for (const p of pages) {
        if (p.slot !== undefined) continue;
        const first = p.free ? null : p.cols.flat().reduce((min, { lineIdx }) => Math.min(min, lineIdx), Infinity);
        p.slot = first === null || first === Infinity ? null : { at: slotBefore(lines, first), isInline: true };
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

    const indexText = isIndexStale ? indexItems.map((it) => it.src).join('\n') : null; // índice sin medir
    return { pages, songs, sectionPages, blockIndexes, blockPages, lineToMulticol, lineToPage, totalManual, chordColor, indexText };
}

/** Hueco para quedar encima de una línea: si es el título de una canción, también encima de las que la identifican. */
function slotBefore(lines, index) {
    let at = index;
    while (/^(?:% \[sf:song:|\\setthumb)/.test(lines[at - 1]?.trim())) at--;
    return at;
}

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

/** Imágenes a dos columnas que pisan algo de la columna vecina: línea -> página. */
function findOverlaps(pages) {
    const found = new Map();
    const INVISIBLE = ['estrofa', 'fincancion', 'marker'];
    for (const page of pages) {
        if (page.kind !== 'songs') continue;
        page.cols.forEach((items, c) => {
            for (const it of items) {
                if (it.kind !== 'image' || (!it.image.wide && !it.image.layer)) continue;
                const top = it.y + IMG_GAP_MM * PX_PER_MM;
                const bottom = top + it.image.h * PX_PER_MM;
                if (it.image.layer) { // lo que tape es cosa de quien la ha puesto, pero no puede salirse de la página
                    if (bottom > page.colHeight + IMG_GAP_MM * PX_PER_MM) found.set(it.lineIdx, page.pageNum);
                    continue;
                }
                const left = (IMG_MAX_WIDE_MM - it.image.w) * it.image.x - (1 - c) * COL_STEP_MM; // mm desde el borde de la otra columna
                const hit = page.cols[1 - c].some((other) => {
                    if (INVISIBLE.includes(other.kind)) return false;
                    // El texto se considera a todo el ancho; una imagen puede dejar margen a los lados
                    const isNarrow = other.kind === 'image' && !other.image.wide;
                    const from = isNarrow ? (IMG_MAX_W_MM - other.image.w) * other.image.x : 0;
                    const to = isNarrow ? from + other.image.w : IMG_MAX_W_MM;
                    return left < to && left + it.image.w > from && other.y + 1 < bottom && other.y + other.boxH - 1 > top;
                });
                if (hit) found.set(it.lineIdx, page.pageNum);
            }
        });
    }
    return found;
}
