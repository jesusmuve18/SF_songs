/**
 * Generador de cantorales: compone el .tex a partir de las canciones. Lo usan el panel (server.js) y la página
 * pública (servidor-web.mjs), así que no puede depender ni de Node ni del navegador: todo lo recibe composeBook().
 * El preámbulo está en generador_cantoral/plantillas/.
 */
import { findKey, isChordLine, mapChords, spellChord, splitChordToken } from '../javascript/modules/acordes.mjs';
import { bannerTex, headsTex } from './cabeceras.mjs';
import { APART, GLUE, LOOK_TEX, USUAL_LOOK, chordMarks, isSameLook, joinVerses, lookLine, openColumns, separateVerses } from './letra-cantoral.mjs';
import { DEFAULT_COVER, coverStyle, coverTex } from './portadas.mjs';
import { INDEXES, SHEETS_TITLE, autoIndexTitle, blockStyleTex, buildTextLine, currentIndexId, hasChords, imageLine, indexLineTex, indexPrefixes, isOwnImage, isPageEnd, numberSongs, pageBreaks, pageEdges, parseIndex, parsePageStart, parseTextLine, relabelRefs, songLook, songSettings, songVersion, sortKey, sortSongs, TEXT_ROOM } from './estructura-cantoral.mjs';
import { sheetsToTex } from './hojas-acordes.mjs';
import { normalizeLayoutHint as normalizeHint, readImageOp } from './maquetacion-cantoral.mjs';

const TEX_ESC = {
    '\\': '\\textbackslash{}', '&': '\\&', '%': '\\%', $: '\\$', '#': '\\#', _: '\\_', '{': '\\{', '}': '\\}',
    '~': '\\textasciitilde{}', '^': '\\textasciicircum{}',
};
const esc = (s) => String(s).replace(/[\\&%$#_{}~^]/g, (c) => TEX_ESC[c]);
const words = (s) => s.trim().split(/\s+/).filter(Boolean);

// ---------------------------------------------------------------- acordes

// «Final:», «Intro:»… al principio: los acordes que siguen son para tocarlos seguidos, no van sobre la letra
const LABEL_RE = /^(Intro|Final|Puente|Solo|Interludio|Outro|Fin)\s*:/i;
const isChord = (token) => Boolean(splitChordToken(token).chords);
/**
 * Acordes de una línea como los escribe la web: subidos `shift` y, si el tono ya no es el de la ficha, con sus sostenidos
 * o bemoles. `modulation`: lo que suman los [CambioTono] de antes, cuyos acordes ya están escritos en el tono nuevo.
 */
function chordsInKey(line, key, shift, modulation) {
    if (!key || !(shift || modulation)) return line;
    const now = { ...key, pitch: key.pitch + shift + modulation };
    return mapChords(line, (chord) => spellChord(chord, shift, now));
}

// ---------------------------------------------------------------- lectura de una canción

/**
 * song: { text, tone, capo, transpose } de data/cantoral-db.json; text ya es el de la versión elegida. Devuelve sus líneas:
 *   { kind: 'pair', chords, lyric, bold, italic } | { kind: 'chords', text, bold, italic, over? } | { kind: 'text', text, bold, italic }
 *   | { kind: 'comment', text } | { kind: 'blank' }
 * `over` ({ chords, lyric }) alinea una línea solo de acordes con la letra de más abajo.
 */
function parseSong(song, withComments) {
    const raw = song.text.replace(/\t/g, '    ').replace(/<div class="hidden">[\s\S]*?<\/div>/g, '');
    const lines = [];
    let bold = false;
    let italic = false;
    let inComment = false;
    let nextMode = null;
    let modulation = 0;
    const key = findKey(song.text, song.tone);
    const TAGS = {
        '[Estribillo]': () => { bold = true; }, '[FinEstribillo]': () => { bold = false; },
        '[Puente]': () => { italic = true; }, '[FinPuente]': () => { italic = false; },
        '[Comentario]': () => { inComment = true; }, '[FinComentario]': () => { inComment = false; },
        '[Fijo]': () => {}, '[FinFijo]': () => {},
    };
    for (let line of raw.replace(/\r\n/g, '\n').split('\n')) {
        const stripped = line.trim();
        if (Object.hasOwn(TAGS, stripped)) {
            TAGS[stripped]();
            nextMode = null;
            continue;
        }
        if (stripped === '[Acordes]' || stripped === '[NoAcordes]') {
            nextMode = stripped === '[Acordes]' ? 'chords' : 'lyrics';
            continue;
        }
        const change = stripped.match(/^\[CambioTono\{([+-]?\d+)\}\]$/);
        if (change) {
            modulation += Number(change[1]);
            nextMode = null;
            continue;
        }
        const mode = nextMode;
        nextMode = null;
        if (inComment) {
            if (withComments && stripped) lines.push({ text: stripped, isComment: true });
            continue;
        }
        if (line.includes('<strong>')) bold = true; // etiquetas HTML antiguas, si quedara alguna
        const isBold = bold;
        if (line.includes('</strong>')) bold = false;
        line = line.replace(/<\/?strong>/g, '').replace(/<[^>]+>/g, '').trimEnd();
        lines.push({ text: line, bold: isBold, italic, isComment: false, mode, modulation });
    }

    const areChords = (l) => !l.isComment && (l.mode ? l.mode === 'chords' : isChordLine(l.text));
    const out = [];
    for (let i = 0; i < lines.length; i++) {
        const { text, bold: b, italic: it, isComment } = lines[i];
        if (isComment) {
            out.push({ kind: 'comment', text });
        } else if (!text.trim()) {
            if (out.length > 0 && out[out.length - 1].kind !== 'blank') out.push({ kind: 'blank' });
        } else if (!areChords(lines[i])) {
            out.push({ kind: 'text', text, bold: b, italic: it });
        } else {
            const chords = chordsInKey(text, key, song.transpose, lines[i].modulation);
            const isLabel = LABEL_RE.test(text.trim());
            const next = lines[i + 1];
            if (next && !next.isComment && next.text.trim() && !areChords(next) && !isLabel) {
                out.push({ kind: 'pair', chords, lyric: next.text, bold: b || next.bold, italic: it || next.italic });
                i++;
                continue;
            }
            // Varias líneas de acordes sobre la misma letra: todas se alinean con ella
            let j = i + 1;
            while (j < lines.length && lines[j].text.trim() && areChords(lines[j])) j++;
            const over = j > i + 1 ? lines[j] : null;
            // «Mi - Mi6 (**)» es una secuencia para tocar seguida, no acordes colocados sobre sílabas
            const isSequence = isLabel || /(^|\s)[-|]+(\s|$)/.test(text);
            if (over && !over.isComment && over.text.trim() && !isSequence) {
                out.push({ kind: 'chords', text: chords.trim(), bold: b || over.bold, italic: it || over.italic, over: { chords, lyric: over.text } });
            } else {
                out.push({ kind: 'chords', text: chords.trim(), bold: b, italic: it });
            }
        }
    }
    while (out[0]?.kind === 'blank') out.shift();
    while (out[out.length - 1]?.kind === 'blank') out.pop();
    return out;
}

// «(**)», «(x2)»: cuántas veces se canta. A veces está escrito al final de la línea de acordes, no de la letra
const REPEAT_RE = /\s*\((?:\*+|x ?\d+|\d+ ?x|bis)\)\s*$/i;

/** Deja solo la letra: sin acordes, ni los espacios y rayas con que se separaban las sílabas para que cupieran. */
function withoutChords(lines) {
    const out = [];
    for (const line of lines) {
        if (line.kind === 'chords') continue;
        if (line.kind === 'blank' && (out.length === 0 || out.at(-1).kind === 'blank')) continue;
        if (line.kind === 'pair' || line.kind === 'text') {
            const text = (line.lyric ?? line.text).replace(/_+/g, '').replace(/\s+/g, ' ').trim();
            const repeat = REPEAT_RE.test(text) ? '' : line.chords?.match(REPEAT_RE)?.[0].trim();
            if (text) out.push({ kind: 'text', text: repeat ? `${text} ${repeat}` : text, bold: line.bold, italic: line.italic });
        } else out.push(line);
    }
    while (out.at(-1)?.kind === 'blank') out.pop();
    return out;
}

/** Versión de prueba: la letra se sustituye por sílabas «la», con las mismas longitudes y signos. */
const mask = (text) => text.replace(/\S+/g, (word) => {
    if (isChord(word) && !/^(?:do|re|mi|fa|sol|la|si|a|e)$/i.test(word)) return word; // esas también son palabras
    let k = 0;
    return Array.from(word, (c) => {
        if (!/\p{L}/u.test(c)) {
            k = 0;
            return c;
        }
        const fill = 'la'[k++ % 2];
        return /\p{Lu}/u.test(c) ? fill.toUpperCase() : fill;
    }).join('');
});

// ---------------------------------------------------------------- LaTeX de una canción

const reservedTex = (text) => text.replace(/[()]|[^()]+/g, (part) => (/[()]/.test(part) ? `{\\parenfont ${esc(part)}}` : `{\\reservedfont ${esc(part)}}`));

function chordTex(token) {
    const m = token.match(/^(\(*)([^()]*?)(\)*)$/);
    if (!m) return reservedTex(token);
    const [, pre, core, post] = m;
    const paren = (s) => (s ? `{\\parenfont ${esc(s)}}` : '');
    return paren(pre) + (isChord(core) ? `{\\chordfont ${esc(core)}}` : reservedTex(core)) + paren(post);
}

function wrapStyle(body, { bold, italic }) {
    const inner = bold ? `\\textbf{${body}}` : body;
    return italic ? `\\textit{${inner}}` : inner;
}

/** Acordes de una línea anclados a la letra que tienen debajo. */
function chordsOverLyric(chords, lyric, style, demo) {
    const { text, marks: at } = chordMarks(chords, demo ? mask(lyric) : lyric);
    const cut = (from, to) => esc(text.slice(from, to).join(''));
    const before = at[0].pos > 0 ? `\\chpre{${cut(0, at[0].pos)}}` : '';
    return wrapStyle(before + at.map(({ chord, pos }, i) => `\\ch{${chordTex(chord)}}{${cut(pos, at[i + 1]?.pos)}}`).join(''), style);
}

function lineTex(line, demo) {
    if (line.kind === 'comment') return `\\comentario{${esc(line.text)}}`;
    if (line.kind === 'pair') return `\\lc{${chordsOverLyric(line.chords, line.lyric, line, demo)}}`;
    if (line.kind === 'chords') {
        return line.over
            ? `\\soloacordes{\\sobreletra{${chordsOverLyric(line.over.chords, line.over.lyric, line, demo)}}}`
            : `\\soloacordes{${words(line.text).map(chordTex).join('\\quad ')}}`;
    }
    return `\\lt{${wrapStyle(esc((demo ? mask(line.text) : line.text).trim()), line)}}`;
}

// ---------------------------------------------------------------- ajustes de maquetación

const COLUMN_MM = 61.5; // media página
const LAYOUT_OP_TEX = {
    blank: '\\par\\vspace*{1.05em} % [sf:blank]',
    colbreak: '\\columnbreak % [sf:colbreak]',
    glue: GLUE,
    apart: APART,
};
const pagebreakTex = (look) => `\\end{multicols*}\\clearpage${openColumns(look)} % [sf:pagebreak]`;

/** Una imagen o un texto que venían de una columna más ancha, para que quepan en esta. */
function fitOp(op, { cols }) {
    if (cols === 1) return op;
    if (op?.type === 'image' && !op.wide && op.w > COLUMN_MM) return { ...op, w: COLUMN_MM, h: op.h * COLUMN_MM / op.w };
    const [sides, room] = [op?.ml + op?.mr, COLUMN_MM - TEXT_ROOM];
    return op?.type === 'text' && sides > room ? { ...op, ml: op.ml * room / sides, mr: op.mr * room / sides } : op;
}

/** Línea LaTeX de una imagen insertada. Debe coincidir con buildImageLine() del editor. */
function imageTex({ file, w, h, lock, crop, wide, x, layer }) {
    if (!/^[A-Za-z0-9_-]+\.(?:png|jpe?g)$/.test(file) || !(w > 0) || !(h > 0)) return null;
    const mm = (v) => `${v.toFixed(2)}mm`;
    let graphic = `\\includegraphics[width=${mm(w)},height=${mm(h)}]{imagenes/${file}}`;
    let cropTag = '';
    if (crop) {
        const [left, top, right, bottom] = crop;
        if (Math.min(...crop) < 0 || left + right >= 1 || top + bottom >= 1) return null;
        const fullW = w / (1 - left - right);
        const fullH = h / (1 - top - bottom);
        graphic = `\\begin{tikzpicture}\\clip(0,0)rectangle(${mm(w)},${mm(h)});`
            + `\\node[anchor=south west,inner sep=0pt,outer sep=0pt]at(${mm(0 - left * fullW)},${mm(0 - bottom * fullH)})`
            + `{\\includegraphics[width=${mm(fullW)},height=${mm(fullH)}]{imagenes/${file}}};\\end{tikzpicture}`;
        cropTag = `|${crop.map((v) => v.toFixed(4)).join(',')}`;
    }
    return imageLine({ file, graphic, size: `${w.toFixed(2)}|${h.toFixed(2)}|${lock === false ? 0 : 1}`, crop: cropTag, wide, x, layer });
}

/** Una página añadida, con lo que lleva dentro. */
function pageTex({ isClean, isSingle, ops }, isInline, look) {
    const [start, end] = pageEdges({ isInline, isClean, isSingle, look });
    const breaks = pageBreaks({ isSingle });
    const own = { ...USUAL_LOOK, cols: isSingle ? 1 : 2 }; // sus columnas, no las de las canciones: de ellas depende cuánto cabe
    return [start, ...ops.map((op) => breaks[op] || opTex(op, own)).filter(Boolean), end].join('\n');
}

function opTex(own, look = USUAL_LOOK) {
    if (own?.type === 'page') return pageTex(own, true, look);
    if (own === 'pagebreak') return pagebreakTex(look);
    const op = fitOp(own, look);
    if (typeof op === 'string') return LAYOUT_OP_TEX[op] || null;
    if (op?.type === 'blank') return Number.isFinite(op.h) ? `\\par\\vspace*{${op.h.toFixed(2)}mm} % [sf:blank:${op.h.toFixed(2)}]` : null;
    if (op?.type === 'text') return buildTextLine(op);
    return op?.type === 'image' ? imageTex(op) : null;
}

/** El texto que una canción ya tenía, con otro tamaño o en otras columnas: cambian las líneas que las vuelven a abrir. */
function relook(tex, look) {
    let page = null;
    return tex.split('\n').map((line) => {
        const start = parsePageStart(line);
        if (start) page = start;
        if (page) {
            if (!isPageEnd(line)) return line;
            const end = pageEdges({ ...page, look })[1];
            page = null;
            return end;
        }
        if (line.endsWith('% [sf:pagebreak]')) return pagebreakTex(look);
        const op = readImageOp(line) || (line.includes('% [sf:text:') && { type: 'text', ...parseTextLine(line) });
        const fitted = op && fitOp(op, look);
        return fitted && fitted !== op ? opTex(fitted, look) : line;
    }).join('\n');
}

/** Huella de una línea vecina; las separaciones de estrofa cuentan todas igual (su número cambia al editar). */
const contextHint = (hints, i) => (i < 0 ? '^' : i >= hints.length ? '$' : hints[i].replace(/^estrofa \d+$/, 'estrofa'));

/** Índice de la línea tras la que va un ajuste, aunque la letra haya cambiado. */
function findEditTarget(edit, hints) {
    if (hints.length === 0) return null;
    const wantHint = normalizeHint(edit.textHint);
    const wantIdx = Number.isInteger(edit.afterIdx) ? edit.afterIdx : 0;
    const isStanza = /^estrofa \d+$/.test(wantHint);
    const hasContext = 'prevHint' in edit && 'nextHint' in edit;
    const fitsBefore = (i) => contextHint(hints, i - 1) === edit.prevHint;
    const fitsAfter = (i) => contextHint(hints, i + 1) === edit.nextHint;
    const scores = hints.map((hint, i) => {
        let score = 0;
        if (wantHint && hint === wantHint) score += isStanza && hasContext ? 1 : 8;
        if (hasContext && (!isStanza || hint.startsWith('estrofa '))) score += (fitsBefore(i) ? 3 : 0) + (fitsAfter(i) ? 3 : 0);
        return score;
    });
    const best = Math.max(...scores);
    if (best === 0) return Math.max(0, Math.min(wantIdx, hints.length - 1));
    const all = hints.map((_, i) => i);
    const candidates = all.filter((i) => scores[i] === best);
    for (const [same, occ, total] of [
        [all.filter((i) => hints[i] === wantHint), edit.occ, edit.occTotal],
        [all.filter((i) => fitsBefore(i) && fitsAfter(i)), edit.ctxOcc, edit.ctxTotal],
    ]) {
        if (Number.isInteger(occ) && total === same.length && occ >= 0 && occ < same.length && candidates.includes(same[occ])) return same[occ];
    }
    return candidates.reduce((a, b) => (Math.abs(b - wantIdx) < Math.abs(a - wantIdx) ? b : a));
}

/** Líneas de una canción con sus ajustes. Devuelve también cuántos se han aplicado. */
function renderSong(song, { layout = {}, withComments, demo }) {
    const { look } = song;
    const out = [];
    let applied = 0;
    const addOps = (ops) => {
        for (const line of (ops || []).map((op) => opTex(op, look))) {
            if (!line) continue;
            out.push(line);
            applied++;
        }
    };
    addOps(layout.beforeSong);
    out.push(`% [sf:song:${song.slug}]`);

    if (song.tex) { // el texto de la canción tal como está en el cantoral; solo cambia su número
        const own = (song.isRelooked ? relook(song.tex, look) : song.tex).replace(/^\\cancion\{[^{}]*\}\{[^{}]*\}/, () => `\\cancion{${song.uid}}{${esc(song.num)}}`);
        out.push(...joinVerses(own.split('\n'), look));
        applied += song.tex.split('% [sf:').length - 1;
        addOps(layout.afterSong);
        return { lines: out, applied };
    }

    const capo = song.capo && !song.isBare ? `(Cejilla t.${song.capo})` : '';
    out.push(`\\cancion{${song.uid}}{${esc(song.num)}}{${esc(song.title)}}{${esc(song.author)}}{${esc(capo)}}`);
    addOps(layout.afterTitle);

    let stanzas = 0;
    const parsed = parseSong(song, withComments);
    const verses = song.isBare ? withoutChords(parsed) : parsed;
    const items = verses.map((line) => {
        if (line.kind === 'blank') return { tex: '\\estrofa', hint: `estrofa ${stanzas}`, stanza: stanzas++ };
        return { tex: lineTex(line, demo), hint: normalizeHint(line.lyric ?? line.text) };
    });
    const hints = items.map((item) => item.hint);
    const edits = new Map();
    for (const edit of layout.edits || []) {
        const target = edit.ops?.length ? findEditTarget(edit, hints) : null;
        if (target !== null) edits.set(target, [...(edits.get(target) || []), ...edit.ops]);
    }
    const removed = new Set(layout.removedEstrofas || []);
    const start = out.length;
    items.forEach(({ tex, stanza }, i) => {
        if (removed.has(stanza)) applied++;
        out.push(removed.has(stanza) ? '% [sf:del-estrofa]' : tex);
        addOps(edits.get(i));
    });
    out.push(...joinVerses(out.splice(start).flatMap((line) => line.split('\n')), look));
    if (layout.removedSongEnd) applied++;
    out.push(layout.removedSongEnd ? '\\par % [sf:del-fincancion]' : '\\fincancion');
    addOps(layout.afterSong);
    return { lines: out, applied };
}

// ---------------------------------------------------------------- el libro

const firstLetter = (title) => sortKey(title).charAt(0).toUpperCase() || '#';
const tag = (name, data) => `% [sf:${name}:${JSON.stringify(data)}]`;

const FIRST_LINE_MIN = 14;

/** Cómo empieza una canción, leído de su LaTeX; '' si no tiene letra. */
function firstLine(songLines) {
    const lines = separateVerses(songLines.join('\n').split('\n'));
    // Lo que va antes de «Intro:» son notas para tocarla, no letra
    const start = Math.max(0, lines.findIndex((line) => line.startsWith('\\soloacordes{{\\reservedfont Intro')));
    let phrase = '';
    for (const line of lines.slice(start)) {
        if (!line.startsWith('\\lc{') && !line.startsWith('\\lt{')) continue;
        const text = words(line
            .replace(/\\ch\{(?:\\.|[^{}\\]|\{(?:\\.|[^{}\\])*\})*\}/g, '') // los acordes
            .replace(/\\(?:lc|lt|chpre|textbf|textit)\{/g, '')
            .replace(/\\text(?:backslash|asciitilde|asciicircum)\{\}|\\([&%$#_{}])|[{}]/g, (_, char) => char || '')
            .replace(/\((?:\*+|bis|x ?\d+)\)|_+/gi, '')).join(' ');
        if (!/\p{L}/u.test(text)) continue;
        phrase = `${phrase} ${text}`.trim();
        if (phrase.length >= FIRST_LINE_MIN) break; // un verso muy corto no basta para reconocerla
    }
    if (phrase.startsWith('(')) phrase = phrase.replace(/[()]/g, '');
    phrase = phrase.replace(/[\s,;.:…-]+$/, '');
    return phrase && phrase[0].toUpperCase() + phrase.slice(1) + (/[!?]$/.test(phrase) ? '' : '...');
}

// Ancho de cada letra de DM Sans en milésimas de su tamaño, para la columna de números de los índices
const LETTER_WIDTHS = {
    A: 665, B: 606, C: 709, D: 664, E: 569, F: 539, G: 762, H: 685, I: 238, J: 507, K: 590, L: 531, M: 825, N: 695, O: 746, P: 584, Q: 746, R: 598, S: 586, T: 564, U: 654, V: 670, W: 970, X: 604, Y: 581, Z: 558,
    f: 361, i: 241, j: 244, l: 226, m: 879, r: 390, t: 406, w: 788, 1: 342, '.': 208, ' ': 269,
};
const INDEX_NUM_W = 8.5;      // mm; la de \idxnumcolw en el preámbulo
const INDEX_NUM_MAX_W = 13;
const labelWidth = (label) => Array.from(label).reduce((sum, c) => sum + (LETTER_WIDTHS[c] || 620), 0) / 1000 * 8.2 * (25.4 / 72.27) + 1.6;
const numColumnTex = (width) => `\\setlength{\\idxnumcolw}{${width.toFixed(2)}mm}`;

const entryTex = (song, title) => `\\entrada{${song.uid}}{${esc(song.label)}}{${esc(title)}}`;

/** Filas de un índice alfabético, con sus letras. entries: [{ title, song }]. */
function alphabeticRows(entries) {
    // Los números más anchos que la columna se salen de ella: así no aprietan los títulos de las demás canciones
    const width = Math.max(INDEX_NUM_W, ...entries.map(({ song }) => labelWidth(song.label)).filter((w) => w <= INDEX_NUM_MAX_W));
    const out = [numColumnTex(width)];
    let letter = null;
    for (const { title: text, song } of sortSongs(entries, 'alpha')) {
        const first = firstLetter(text);
        if (first !== letter) out.push(`\\letra{${esc(first)}}`);
        letter = first;
        out.push(entryTex(song, text));
    }
    return out;
}

/** Filas de un índice: { keys, order } de parseIndex(). */
function indexRows({ keys, order }, all) {
    const blocks = keys ? all.filter((b) => keys.includes(b.key)) : all;
    const isGrouped = order === 'order' || order === 'split';
    // Las letras que distinguen los apartados sobran si solo hay uno o si cada cual lleva su rótulo
    const own = (song) => (keys && (isGrouped || blocks.length === 1) ? { ...song, label: `${song.num}.` } : song);
    if (isGrouped) {
        return blocks.flatMap(({ name, color, songs }, i) => {
            // En el libro entero, un apartado sin título solo necesita rótulo si va detrás de otro
            const hasHeading = keys ? blocks.length > 1 : name || i > 0;
            const list = sortSongs(songs.map(own), order === 'split' ? 'alpha' : 'manual');
            return [
                ...(hasHeading ? [...indexLineTex(color), `\\subseccionindice{${esc(name || 'Canciones')}}`] : []),
                numColumnTex(Math.max(INDEX_NUM_W, ...list.map((song) => labelWidth(song.label)))),
                ...list.map((song) => entryTex(song, song.title)),
            ];
        });
    }
    const songs = blocks.flatMap((b) => b.songs).map(own);
    if (order === 'first') return alphabeticRows(songs.map((song) => ({ title: firstLine(song.body), song })).filter((e) => e.title));
    const out = alphabeticRows(songs.map((song) => ({ title: song.title, song })));
    if (keys) return out;
    const parts = blocks.length > 1 ? blocks.filter((b) => b.name) : [];
    if (parts.length > 0) out.push('\\subseccionindice{Apartados}', ...parts.map(({ name }) => `\\entradadisco{${esc(name)}}{${esc(name)}}`));
    return out;
}

/** Un índice a dos columnas. */
function indexTex(id, title, blocks, sheetRows) {
    return [
        `% [sf:index:${id}]`, `\\cabeceraindice{${title}}`, '\\setlength{\\columnsep}{9mm}', '\\begin{multicols*}{2}\\fontsize{8.2}{10.5}\\selectfont',
        ...indexRows(parseIndex(id), blocks), ...(INDEXES[id]?.sheets ? sheetRows : []), '\\end{multicols*}', '\\setlength{\\columnsep}{6mm}',
    ];
}

const FONT_SETUP = '\\setmainfont{DMSans.ttf}[Path=fuentes/, Renderer=HarfBuzz, UprightFont=DMSans.ttf, BoldFont=DMSans.ttf, '
    + 'ItalicFont=DMSans.ttf, BoldItalicFont=DMSans.ttf, UprightFeatures={RawAxis={wght=400}}, BoldFeatures={RawAxis={wght=700}}, '
    + 'ItalicFeatures={RawAxis={wght=400},FakeSlant=0.16}, BoldItalicFeatures={RawAxis={wght=700},FakeSlant=0.16}, '
    + 'FontFace={sb}{n}{Font=DMSans.ttf,RawAxis={wght=600}}, FontFace={eb}{n}{Font=DMSans.ttf,RawAxis={wght=850}}, '
    + 'FontFace={l}{n}{Font=DMSans.ttf,RawAxis={wght=300}}]';

/** Altura (mm) de la pestaña de cada letra presente en un apartado. */
function thumbPositions(songs) {
    const letters = [...new Set(songs.map((s) => firstLetter(s.title)))];
    const step = letters.length > 1 ? (188 - 16) / (letters.length - 1) : 0;
    return new Map(letters.map((letter, i) => [letter, (16 + i * step).toFixed(2)]));
}

/**
 * Compone un cantoral. book viene de normalizeBook() y options de cleanOptions().
 *   library    { slug: { title, author, order, text, short, usual, tone, capo, transpose } } (cantoralSong() de build-db.js; los
 *              salmos, de build-salmos-db.js)
 *   docSongs   { slug: { title, author, tex } }: canciones que conservan el texto que ya tenían
 *   previous   el cantoral antes de cambiarlo: las canciones que pasan a otra versión, tono o cejilla no
 *              conservan su texto (ni las que pierden o recuperan los acordes, o juntan sus versos)
 *   layout     ajustes de maquetación y páginas añadidas (extractLayoutFromTex)
 *   sheets     configuración de las hojas de acordes; si no se indica, la de la maquetación
 *   diagrams   diagramas de acordes
 *   findCover  sección -> ruta de su portada, o null
 *   templates  { preamble }: el archivo de generador_cantoral/plantillas/
 * Devuelve { tex, applied }: applied es el número de ajustes de maquetación conservados.
 */
export function composeBook({ book, options, library, docSongs = {}, previous = null, layout = null, sheets, diagrams, findCover, templates }) {
    let uid = 0;
    const isSwitched = (slug) => Boolean(previous && docSongs[slug] && library[slug]) && songSettings(previous, library[slug]) !== songSettings(book, library[slug]);
    const songOf = (slug) => {
        const song = library[slug];
        const own = song && {
            text: songVersion(book, song) === 'short' ? song.short : song.text,
            transpose: song.transpose + (book.tones[slug] || 0),
            capo: book.capos[slug] ?? song.capo,
            isBare: !hasChords(book, slug), // solo la letra
        };
        const look = songLook(book, slug);
        const isRelooked = Boolean(previous) && !isSameLook(songLook(previous, slug), look);
        return { order: null, ...song, ...own, ...(isSwitched(slug) ? {} : docSongs[slug]), slug, look, isRelooked };
    };
    const layoutOf = (slug) => {
        const own = layout?.songs[slug];
        const isOther = isSwitched(slug) && (songVersion(previous, library[slug]) !== songVersion(book, library[slug]) || hasChords(previous, slug) !== hasChords(book, slug));
        return own && isOther ? { ...own, removedEstrofas: [] } : own; // sus estrofas ya no son las mismas
    };
    const blocks = book.blocks.map((block) => {
        const songs = sortSongs(block.songs
            .filter((slug) => library[slug] || docSongs[slug]) // las que conservan su texto, con el título que tenían
            .map(songOf), block.sort);
        for (const song of songs) song.uid = ++uid;
        return { ...block, songs };
    }).filter((block) => block.songs.length > 0);
    numberSongs(blocks).forEach((nums, b) => nums.forEach((num, i) => { blocks[b].songs[i].num = String(num); }));
    indexPrefixes(blocks).forEach((prefix, i) => {
        for (const song of blocks[i].songs) song.label = prefix ? `${prefix} ${song.num}` : `${song.num}.`;
    });
    const allSongs = blocks.flatMap((block) => block.songs);
    if (allSongs.length === 0) throw new Error('El cantoral no tiene ninguna canción.');

    let applied = 0;
    for (const song of allSongs) {
        const rendered = renderSong(song, { layout: layoutOf(song.slug), withComments: book.comments, demo: options.demo });
        song.body = rendered.lines;
        applied += rendered.applied;
    }

    const config = sheets === undefined ? layout?.chords : sheets;
    const coverOf = ({ image }) => (!image ? '' : isOwnImage(image) ? `portadas/${image}` : findCover(image)); // null: esa sección ya no tiene portada
    const { sheets: look } = book;
    const chordPages = config ? sheetsToTex(config, diagrams, look, look.banner && coverOf(look.banner)) : { block: [], index: [] };
    const { cover } = book;
    const out = [
        templates.preamble.replace('FONTSETUP', () => FONT_SETUP).replace('CABECERASILUSTRADAS', headsTex).replace('LETRACANCIONES', () => LOOK_TEX).replace('CHORDCOLOR', options.color.toUpperCase()),
        '\\begin{document}',
        tag('book', {
            comments: book.comments,
            title: options.titulo,
            ...(cover ? { cover } : {}),
            ...(book.coverStyle === DEFAULT_COVER ? {} : { coverStyle: book.coverStyle }),
            ...(book.version === 'full' ? { version: 'full' } : {}),
            ...(book.chords ? {} : { chords: false }),
            ...(book.size === USUAL_LOOK.size ? {} : { size: book.size }),
            ...(book.cols === USUAL_LOOK.cols ? {} : { cols: book.cols }),
            ...(look.name === SHEETS_TITLE && !look.banner && !look.color && !look.band ? {} : { sheets: look }),
            ...Object.fromEntries(['versions', 'tones', 'capos', 'songChords', 'songLooks'].filter((key) => Object.keys(book[key]).length > 0).map((key) => [key, book[key]])),
        }),
    ];

    // Portada
    if (cover) {
        out.push('\\thispagestyle{empty}\\begin{tikzpicture}[remember picture,overlay]\\node[inner sep=0pt] at (current page.center) '
            + `{\\includegraphics[width=148mm,height=210mm${cover.fill ? '' : ',keepaspectratio'}]{portadas/${cover.file}}};\\end{tikzpicture}`);
    } else {
        out.push(...coverTex(coverStyle(book.coverStyle), { title: esc(options.titulo), plain: options.titulo, demo: options.demo }));
    }

    // Presentación y datos de la edición
    const quote = (options.presentacion.trim() || '¡Señor, hazme instrumento de tu Paz!').split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/).map(esc).join('\\\\ ');
    const edition = options.edicion ? `{\\fontseries{sb}\\selectfont\\color{navy}${esc(options.edicion)}\\par}\\vspace{1.5mm}` : '';
    out.push('\\clearpage\\thispagestyle{empty}\\vspace*{\\fill}{\\centering\\color{sfblue}\\rule{18mm}{1.4pt}\\par}\\vspace{6mm}'
        + `{\\centering\\itshape\\color{navy}\\large ${quote}\\par}\\vspace{6mm}{\\centering\\color{sfblue}\\rule{18mm}{1.4pt}\\par}`
        + `\\vspace*{\\fill}\\begin{center}${edition}{\\footnotesize\\color{gris}Grupo San Francisco \\textperiodcentered\\ `
        + 'Camino de Ronda 65, 18004, Granada\\\\www.gruposanfrancisco.org\\par}\\end{center}\\vspace*{4mm}');

    // Páginas añadidas entre dos partes del libro: cada una va delante de la parte que tenía detrás
    // Si esa parte ya no está, delante de la siguiente que siga
    const isPart = new Set([...options.indices.map((id) => `indice:${currentIndexId(id, blocks)}`), ...blocks.flatMap(({ key }, n) => [`apartado:${key}`, `apartado:#${n}`]), 'presentacion', 'acordes', 'final']);
    const partFor = (before) => {
        const parts = layout.parts || [];
        return isPart.has(before) || !parts.includes(before) ? before : parts.slice(parts.indexOf(before)).find((part) => isPart.has(part)) || before;
    };
    let loosePages = (layout?.pages || []).map((page) => ({ ...page, before: partFor(page.before) }));
    const addPages = (isHere) => {
        for (const page of loosePages.filter(isHere)) out.push(pageTex(page, false));
        applied += loosePages.filter(isHere).length;
        loosePages = loosePages.filter((page) => !isHere(page));
    };
    const presentation = out.pop();
    addPages(({ before }) => before === 'presentacion');
    out.push(presentation);

    const titles = new Map(); // índice -> título escrito a mano
    for (const id of options.indices) {
        const now = currentIndexId(id, blocks);
        if (now && !titles.has(now)) titles.set(now, options.titulosIndices[id]);
    }
    const indices = [...titles.keys()];
    for (const id of indices) {
        const title = titles.get(id) || autoIndexTitle(id, indices, blocks);
        addPages(({ before }) => before === `indice:${id}`);
        out.push(...indexTex(id, title, blocks, chordPages.index));
    }

    addPages(({ before }) => before.startsWith('indice:')); // las de índices que ya no están

    // Apartados
    let untitled = 0;
    for (const [n, block] of blocks.entries()) {
        const { key, name, sections, sort, banner, tracks, skip, prefix, color, band, continued, chords, size, cols, songs } = block;
        const hasThumbs = block.thumbs && sort === 'alpha';
        addPages(({ before }) => before === `apartado:${key}` || before === `apartado:#${n}`);
        out.push(tag('block', {
            key, name, sections, sort, skip, ...(banner ? { banner } : {}), ...(tracks ? { tracks } : {}), ...(prefix ? { prefix } : {}), ...(color ? { color } : {}),
            ...(block.thumbs ? {} : { thumbs: false }), ...(band ? { band } : {}), ...(continued ? { continued } : {}), ...(chords === null ? {} : { chords }), ...(size ? { size } : {}), ...(cols ? { cols } : {}),
        }));
        // En página nueva, porque el pie de la anterior aún es del otro apartado
        const hasStyle = band || color;
        if (hasStyle) out.push(`\\clearpage${blockStyleTex(color, band)}`);
        const image = banner && coverOf(banner);
        if (banner && image !== null) {
            out.push(bannerTex(block, image));
        } else if (name) {
            out.push(`\\cabeceraseccion{${esc(name)}}`);
        } else {
            untitled++;
            out.push('\\clearpage\\renewcommand{\\seccionactual}{}', `\\pdfbookmark[1]{Canciones}{secCanciones${untitled > 1 ? untitled : ''}}`);
        }
        const thumbs = hasThumbs ? thumbPositions(songs) : null;
        let letter = firstLetter(songs[0].title);
        if (thumbs) out.push(`\\setthumb{${esc(letter)}}{${thumbs.get(letter)}}\\thumbactivetrue`);
        let [{ look }] = songs;
        out.push(openColumns(look));
        for (const song of songs) {
            const change = lookLine(look, song.look);
            if (change) out.push(change);
            look = song.look;
            const first = firstLetter(song.title);
            const mark = song.body.findIndex((line) => line.startsWith('% [sf:song:'));
            out.push(...song.body.slice(0, mark));
            // Detrás de los saltos y páginas que lleve delante: la página que cierran es aún de la letra anterior
            if (thumbs && first !== letter) out.push(`\\setthumb{${esc(first)}}{${thumbs.get(first)}}`);
            letter = first;
            out.push(...song.body.slice(mark));
        }
        out.push('\\end{multicols*}');
        if (thumbs) out.push('\\clearpage\\thumbactivefalse');
        if (hasStyle) out.push(`\\clearpage${blockStyleTex('', null)}`);
    }
    addPages(({ before }) => before !== 'final');
    out.push(...chordPages.block);
    addPages(() => true);
    out.push('\\end{document}');
    // Los textos pueden nombrar canciones por su número, que quizá ya no es el mismo
    const numbered = new Map(allSongs.map((song) => [song.slug, { uid: song.uid, label: song.label.replace(/^(\d+)\.$/, '$1') }]));
    return { tex: out.join('\n').split('\n').map((line) => relabelRefs(line, numbered)).join('\n'), applied };
}

// ---------------------------------------------------------------- medidas de LuaLaTeX hechas de antemano

/**
 * data/cantoral-medidas.json trae la altura de cada línea de las canciones publicadas, porque en el navegador no hay
 * LuaLaTeX. Cada línea se busca por un resumen de su texto: si una canción cambia, solo sus líneas nuevas se
 * quedan sin medida (y el editor las estima) hasta que se vuelva a pasar scripts/measure-cantoral.mjs.
 */
export function lineKey(line) {
    // El alto de un encabezado no depende del número de la canción, sino de cuántas cifras tiene
    const text = line.replace(/^\\cancion\{[^{}]*\}\{([^{}]*)\}/, (_, num) => `\\cancion{0}{${'8'.repeat(num.length)}}`);
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        a = Math.imul(a ^ c, 2654435761);
        b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** Líneas que hay que medir de una canción: en sus dos versiones, con y sin acordes, y con números de una a tres cifras. */
export function linesToMeasure(song) {
    const capo = song.capo ? `(Cejilla t.${song.capo})` : '';
    const headings = (note) => ['8', '88', '888'].map((num) => `\\cancion{0}{${num}}{${esc(song.title)}}{${esc(song.author)}}{${esc(note)}}`);
    const texts = song.short ? [song.text, song.short] : [song.text];
    const lines = texts.flatMap((text) => {
        const parsed = parseSong({ ...song, text }, true);
        return [...parsed, ...withoutChords(parsed)];
    }).filter((l) => l.kind !== 'blank');
    return [...headings(capo), ...headings(''), ...lines.map((l) => lineTex(l, false))];
}
