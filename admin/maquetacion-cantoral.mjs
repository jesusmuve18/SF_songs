/**
 * Lo que hace falta para leer un cantoral (.tex) y cambiarlo sin perder su maquetación: canciones, ajustes,
 * cambios de estructura y actualización de letras. Lo usan el servidor del panel y la página pública
 * (admin/servidor-web.mjs), que solo se distinguen en cómo componen el texto (`compose`).
 */
import { makeSlug } from '../javascript/modules/textos.mjs';
import { APART, GLUE, IMAGE_RE, USUAL_LOOK, cleanIndexTitle, findIndexes, isIndexId, isLookLine, isPageEnd, measureKey, normalizeBook, parsePageStart, parseTextLine, readBook, readLook, readOptions, separateVerses, withoutTags } from './estructura-cantoral.mjs';

const OTHER_DESIGN = 'Este cantoral se hizo con el generador genérico, que ya no existe: se puede maquetar y compilar, pero para cambiar sus canciones hay que crear uno nuevo.';

// Líneas cuya altura mide LuaLaTeX
export const MEASURED_PREFIXES = ['\\cancion{', '\\lc{', '\\lt{', '\\soloacordes{', '\\comentario{'];
export const MEASURED_FIXED = ['\\estrofa', '\\fincancion', '\\par\\vspace*{1.05em}'];

/** Lo que hay que medir de un cantoral: Map(nombre de la medida -> { line, look }). */
export function measuredLines(tex) {
    const found = new Map();
    const add = (line, look) => found.set(measureKey(line, look), { line, look });
    const addFixed = (look) => MEASURED_FIXED.forEach((line) => add(line, look));
    let look = USUAL_LOOK;
    addFixed(look);
    for (const raw of tex.slice(tex.indexOf('\\begin{document}')).split('\n')) {
        const line = raw.trim();
        const next = readLook(line, look);
        if (next) addFixed(look = next);
        else if (MEASURED_PREFIXES.some((prefix) => line.startsWith(prefix))) add(line, look);
    }
    return found;
}

/** El estilo en blanco y negro (admin/estilo-bn.mjs) no cambia ninguna medida: sin él se aprovecha lo ya medido a color. */
export const withoutBnStyle = (tex) => tex.replace(/^% \[sf:bn\]\n[\s\S]*?^% \[sf:bn-end\]\n/m, '');

function unescapeTexSimple(s) {
    return String(s || '')
        .replace(/\\textbackslash\{\}/g, '\\')
        .replace(/\\textasciitilde\{\}/g, '~')
        .replace(/\\textasciicircum\{\}/g, '^')
        .replace(/\\([&%$#_{}])/g, '$1')
        .replace(/~/g, ' ');
}

function readBalancedBracesSimple(str, startPos) {
    if (str[startPos] !== '{') return null;
    let depth = 0;
    let i = startPos;
    while (i < str.length) {
        const ch = str[i];
        if (ch === '\\' && i + 1 < str.length) { i += 2; continue; }
        if (ch === '{') depth++;
        else if (ch === '}') {
            depth--;
            if (depth === 0) return { value: str.slice(startPos + 1, i), end: i + 1 };
        }
        i++;
    }
    return null;
}

export function readMacroArgsSimple(str, prefix, maxArgs) {
    if (!str.startsWith(prefix)) return null;
    let pos = prefix.length;
    const args = [];
    for (let k = 0; k < maxArgs; k++) {
        const r = readBalancedBracesSimple(str, pos);
        if (!r) break;
        args.push(r.value);
        pos = r.end;
    }
    return args;
}

export function normalizeLayoutHint(text) {
    const s = String(text || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    return s.length > 28 ? s.slice(-28) : s;
}

/** Acordes de una línea \\ch{acorde}{letra}…, separados por espacios. */
function extractChordsFromLc(body) {
    const out = [];
    for (let i = body.indexOf('\\ch{'); i !== -1; i = body.indexOf('\\ch{', i)) {
        const chord = readBalancedBracesSimple(body, i + 3);
        if (!chord) break;
        out.push(chord.value);
        i = chord.end;
    }
    return out.join(' ');
}

function extractPlainLyricFromLc(rawBody) {
    let body = String(rawBody || '');
    if (body.startsWith('\\textbf{') && body.endsWith('}')) body = body.slice(8, -1);
    if (body.startsWith('\\textit{') && body.endsWith('}')) body = body.slice(8, -1);
    let out = '';
    let i = 0;
    while (i < body.length) {
        if (body.startsWith('\\chpre{', i)) {
            const b = readBalancedBracesSimple(body, i + 6);
            if (b) { out += unescapeTexSimple(b.value); i = b.end; continue; }
        }
        if (body.startsWith('\\ch{', i)) {
            const b1 = readBalancedBracesSimple(body, i + 3);
            if (b1) {
                const b2 = readBalancedBracesSimple(body, b1.end);
                if (b2) { out += unescapeTexSimple(b2.value); i = b2.end; continue; }
            }
        }
        out += body[i];
        i++;
    }
    return out;
}

/**
 * Añade a cada ajuste interno las líneas vecinas y qué repetición de la línea es, para que
 * findEditTarget() (generador-cantoral.mjs) lo recoloque bien aunque cambie la letra.
 */
function annotateEditsContext(edits, hints) {
    const ctx = (i) => {
        if (i < 0) return '^';
        if (i >= hints.length) return '$';
        return hints[i].replace(/^estrofa \d+$/, 'estrofa');
    };
    for (const ed of edits) {
        const same = hints.reduce((acc, h, i) => (h === ed.textHint ? acc.concat(i) : acc), []);
        ed.prevHint = ctx(ed.afterIdx - 1);
        ed.nextHint = ctx(ed.afterIdx + 1);
        ed.occ = same.indexOf(ed.afterIdx);
        ed.occTotal = same.length;
        const sameCtx = hints.reduce((acc, h, i) => (ctx(i - 1) === ed.prevHint && ctx(i + 1) === ed.nextHint ? acc.concat(i) : acc), []);
        ed.ctxOcc = sameCtx.indexOf(ed.afterIdx);
        ed.ctxTotal = sameCtx.length;
    }
}

/** Títulos de las canciones cuya letra, acordes o cejilla son distintos en `after`. */
function changedSongs(before, after) {
    const text = (song) => {
        const lines = separateVerses(song.tex.split('\n'));
        const capo = (readMacroArgsSimple(lines[0], '\\cancion', 5) || [])[4];
        return [capo, ...lines.filter((l) => !l.startsWith('\\cancion{') && MEASURED_PREFIXES.some((p) => l.startsWith(p)))].join('\n');
    };
    const old = readDocSongs(before);
    return Object.entries(readDocSongs(after))
        .filter(([slug, song]) => old[slug] && text(old[slug]) !== text(song))
        .map(([, song]) => song.title);
}

/** Una imagen insertada, tal como se guarda en la maquetación; null si la línea no lo es. */
export function readImageOp(line) {
    const m = line.match(IMAGE_RE);
    return m && {
        type: 'image',
        file: m[1],
        w: Number(m[2]),
        h: Number(m[3]),
        lock: m[4] === '1',
        ...(m[5] ? { crop: m.slice(5, 9).map(Number) } : {}), // izquierda, arriba, derecha, abajo (0..1)
        ...(m[9] ? { wide: true } : {}), // ocupa las dos columnas
        ...(m[10] ? { x: Number(m[10]) } : {}), // sin ella, centrada
        ...(m[11] ? { layer: m[11] } : {}), // delante o detrás del texto
    };
}

export function extractLayoutFromTex(texContent) {
    const lines = separateVerses(String(texContent || '').replace(/\r\n/g, '\n').split('\n'));
    const songs = {};

    const ensureEntry = (slug) => {
        if (!songs[slug]) songs[slug] = {};
        return songs[slug];
    };

    const getMarkerOp = (t) => {
        if (t === GLUE) return 'glue';
        if (t === APART) return 'apart';
        if (t.includes('% [sf:blank]')) return 'blank';
        const mBlank = t.match(/% \[sf:blank:([0-9.]+)\]/); // alto elegido a mano, en mm
        if (mBlank) return { type: 'blank', h: Number(mBlank[1]) };
        if (t.includes('% [sf:colbreak]')) return 'colbreak';
        if (t.includes('% [sf:pagebreak]')) return 'pagebreak';
        const text = parseTextLine(t);
        if (text) return { type: 'text', ...text };
        return readImageOp(t);
    };

    let pendingSlug = null;
    let currentSlug = null;
    let lastFinishedSlug = null;
    let inSong = false;
    let contentIdx = -1;
    let estrofaIdx = 0;
    let lastHint = '';
    let pendingBeforeSongOps = [];
    let songHints = [];

    // Páginas añadidas. Las que van entre dos partes del libro se recuerdan por la que tienen detrás
    const pages = [];
    let openPage = null; // { op, isInline }: la que se está leyendo
    let loosePages = [];
    const parts = []; // en su orden, por si luego falta la que iba detrás de una página
    let headings = 0;
    const hasBlockTags = lines.some((line) => line.startsWith('% [sf:block:'));
    const indexAt = new Map(findIndexes(lines).map(({ id, at }) => [at, id]));
    const partName = (t, at) => {
        if (t.startsWith('\\clearpage\\thispagestyle{empty}\\vspace*{\\fill}')) return 'presentacion';
        if (indexAt.has(at)) return `indice:${indexAt.get(at)}`;
        const block = t.match(/^% \[sf:block:(\{.*\})\]$/);
        if (block) return `apartado:${JSON.parse(block[1]).key || `#${headings}`}`;
        if (/^\\cabecera(?:seccion|discoimg)[[{]|^\\clearpage\\renewcommand\{\\seccionactual\}/.test(t)) return hasBlockTags ? null : `apartado:#${headings}`;
        if (t.startsWith('% [sf:chords:')) return 'acordes';
        return t === '\\end{document}' ? 'final' : null;
    };

    for (const [at, rawLine] of lines.entries()) {
        const t = rawLine.trim();
        if (!t) continue;

        const start = parsePageStart(t);
        if (start) {
            openPage = { op: { type: 'page', isClean: start.isClean, isSingle: start.isSingle, ops: [] }, isInline: start.isInline };
            continue;
        }
        if (openPage && !isPageEnd(t)) {
            const inside = getMarkerOp(t);
            if (inside) openPage.op.ops.push(inside);
            continue;
        }
        if (openPage && !openPage.isInline) {
            loosePages.push(openPage.op);
            openPage = null;
            continue;
        }
        const part = partName(t, at);
        if (part) {
            parts.push(part);
            pages.push(...loosePages.map((page) => ({ ...page, before: part })));
            loosePages = [];
        }

        const mSong = t.match(/^%\s*\[sf:song:([^\]]+)\]/);
        if (mSong) {
            pendingSlug = mSong[1].trim();
            continue;
        }

        if (t.startsWith('\\cancion{')) {
            const args = readMacroArgsSimple(t, '\\cancion', 5);
            let slug = pendingSlug;
            if (!slug && args) {
                const title = args.length === 5 ? unescapeTexSimple(args[2]) : unescapeTexSimple(args[1]);
                const author = args.length === 5 ? unescapeTexSimple(args[3]) : unescapeTexSimple(args[2]);
                slug = makeSlug(title, author);
            }
            pendingSlug = null;
            currentSlug = slug || null;
            inSong = Boolean(currentSlug);
            contentIdx = -1;
            estrofaIdx = 0;
            lastHint = '';
            songHints = [];

            if (currentSlug && pendingBeforeSongOps.length > 0) {
                const e = ensureEntry(currentSlug);
                e.beforeSong = (e.beforeSong || []).concat(pendingBeforeSongOps);
                pendingBeforeSongOps = [];
            }
            continue;
        }

        const endRemoved = t === '\\par % [sf:del-fincancion]'; // canción sin el espacio del final
        if (t === '\\fincancion' || endRemoved) {
            if (endRemoved && currentSlug) ensureEntry(currentSlug).removedSongEnd = true;
            if (currentSlug && songs[currentSlug] && songs[currentSlug].edits) {
                annotateEditsContext(songs[currentSlug].edits, songHints);
            }
            lastFinishedSlug = currentSlug;
            currentSlug = null;
            inSong = false;
            contentIdx = -1;
            continue;
        }

        if (t.startsWith('\\cabeceradiscoimg') || t.startsWith('\\cabeceraseccion{') || t.startsWith('\\clearpage\\renewcommand{\\seccionactual}')) {
            lastFinishedSlug = null;
            currentSlug = null;
            inSong = false;
            pendingBeforeSongOps = [];
            headings++;
            continue;
        }

        if (isLookLine(t)) { // lo que sigue tiene ya las columnas de la canción siguiente, y va con ella
            lastFinishedSlug = null;
            continue;
        }

        const op = openPage ? openPage.op : getMarkerOp(t); // si había una página abierta, esta línea la cierra
        openPage = null;
        if (op) {
            if (inSong && currentSlug) {
                const e = ensureEntry(currentSlug);
                if (contentIdx < 0) {
                    e.afterTitle = (e.afterTitle || []).concat([op]);
                } else {
                    if (!e.edits) e.edits = [];
                    const prev = e.edits[e.edits.length - 1];
                    if (prev && prev.afterIdx === contentIdx && prev.textHint === lastHint) {
                        prev.ops.push(op);
                    } else {
                        e.edits.push({ afterIdx: contentIdx, textHint: lastHint, ops: [op] });
                    }
                }
            } else if (lastFinishedSlug) {
                const e = ensureEntry(lastFinishedSlug);
                e.afterSong = (e.afterSong || []).concat([op]);
            } else {
                pendingBeforeSongOps.push(op);
            }
            continue;
        }

        if (inSong && currentSlug) {
            if (t === '% [sf:del-estrofa]') {
                contentIdx++;
                const e = ensureEntry(currentSlug);
                if (!e.removedEstrofas) e.removedEstrofas = [];
                e.removedEstrofas.push(estrofaIdx);
                lastHint = `estrofa ${estrofaIdx}`;
                estrofaIdx++;
                songHints[contentIdx] = lastHint;
                continue;
            }
            if (t === '\\estrofa') {
                contentIdx++;
                lastHint = `estrofa ${estrofaIdx}`;
                estrofaIdx++;
                songHints[contentIdx] = lastHint;
                continue;
            }
            if (t.startsWith('\\lc{')) {
                contentIdx++;
                lastHint = normalizeLayoutHint(extractPlainLyricFromLc(t.slice(4, -1)));
                songHints[contentIdx] = lastHint;
                continue;
            }
            if (t.startsWith('\\lt{')) {
                contentIdx++;
                const body = t.slice(4, -1).replace(/\\text(?:bf|it)\{([^}]*)\}/g, '$1');
                lastHint = normalizeLayoutHint(unescapeTexSimple(body));
                songHints[contentIdx] = lastHint;
                continue;
            }
            if (t.startsWith('\\comentario{')) {
                contentIdx++;
                lastHint = normalizeLayoutHint(unescapeTexSimple(t.slice(12, -1)));
                songHints[contentIdx] = lastHint;
                continue;
            }
            if (t.startsWith('\\soloacordes{')) {
                contentIdx++;
                // Sobre una letra (\\sobreletra) solo cuentan los acordes
                let body = t.slice(13, -1);
                if (body.startsWith('\\sobreletra{')) body = extractChordsFromLc(body);
                const stripped = body.replace(/\\quad\b/g, ' ').replace(/\{\\(?:chord|reserved|paren)font\s+/g, '').replace(/[{}]/g, '');
                lastHint = normalizeLayoutHint(unescapeTexSimple(stripped));
                songHints[contentIdx] = lastHint;
                continue;
            }
        }
    }

    // Hojas de acordes del final (admin/hojas-acordes.mjs)
    const mChords = lines.map((l) => l.trim().match(/^% \[sf:chords:(\{.*\})\]$/)).find(Boolean);
    return { version: 1, updatedAt: new Date().toISOString(), songs, ...(pages.length > 0 ? { pages, parts } : {}), ...(mChords ? { chords: JSON.parse(mChords[1]) } : {}) };
}

/** Las páginas añadidas entre canciones van con la de delante; las de una que se quita pasan a la anterior que siga (o a la siguiente). */
function keepPages(layout, oldBook, book) {
    const kept = new Set(book.blocks.flatMap((block) => block.songs));
    const add = (slug, side, pages) => {
        const own = layout.songs[slug] ||= {};
        own[side] = side === 'afterSong' ? [...(own[side] || []), ...pages] : [...pages, ...(own[side] || [])];
    };
    let last = null;
    let waiting = [];
    for (const slug of oldBook.blocks.flatMap((block) => block.songs)) {
        if (kept.has(slug)) {
            if (waiting.length > 0) add(slug, 'beforeSong', waiting);
            waiting = [];
            last = slug;
            continue;
        }
        const { beforeSong = [], afterTitle = [], edits = [], afterSong = [] } = layout.songs[slug] || {};
        const pages = [...beforeSong, ...afterTitle, ...edits.flatMap(({ ops }) => ops), ...afterSong].filter((op) => op?.type === 'page');
        if (last) add(last, 'afterSong', pages);
        else waiting.push(...pages);
    }
    return layout;
}

/** Canciones tal como están en un cantoral: { slug: { title, author, tex } }. */
function readDocSongs(tex) {
    const songs = {};
    let slug = null;
    let song = null;
    for (const raw of tex.slice(tex.indexOf('\\begin{document}')).split('\n')) {
        const line = raw.trim();
        const mark = line.match(/^% \[sf:song:([^\]]+)\]/);
        if (mark) {
            slug = mark[1];
        } else if (line.startsWith('\\cancion{')) {
            const [, , title = '', author = ''] = readMacroArgsSimple(line, '\\cancion', 5) || [];
            song = slug ? { title: unescapeTexSimple(title), author: unescapeTexSimple(author), lines: [line] } : null;
        } else if (song) {
            song.lines.push(line);
            if (line === '\\fincancion' || line === '\\par % [sf:del-fincancion]') {
                songs[slug] = { title: song.title, author: song.author, tex: song.lines.join('\n') };
                slug = song = null;
            }
        }
    }
    return songs;
}

/** Texto en una línea para la portada y los títulos. */
const oneLine = (value, max = 200) => String(value ?? '').replace(/[\x00-\x1f\u2028\u2029]+/g, ' ').trim().slice(0, max);

/** Opciones de un cantoral tal como llegan del navegador. */
export const cleanOptions = (o = {}) => ({
    titulo: oneLine(o.titulo) || 'Cantoral',
    edicion: oneLine(o.edicion),
    presentacion: String(o.presentacion ?? '').slice(0, 4000),
    color: /^#?[0-9A-Fa-f]{6}$/.test(o.color) ? o.color.replace('#', '') : 'C0392B',
    indices: [...new Set(Array.isArray(o.indices) ? o.indices : ['titulo'])].filter(isIndexId).slice(0, 40),
    titulosIndices: Object.fromEntries(Object.keys(o.titulosIndices || {}).filter(isIndexId).map((id) => [id, cleanIndexTitle(o.titulosIndices[id])]).filter(([, title]) => title)),
    demo: Boolean(o.demo),
});


const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };

/**
 * Cambia los apartados, las canciones o la portada. Las canciones que siguen no tocan su letra, salvo que
 * cambien de versión, de tono o de cejilla.
 * sheets: las hojas de acordes, si cambian (hojas-acordes.mjs); null las quita.
 * compose({ book, options, layout, docSongs, previous, sheets }) devuelve { tex, message }; así, también en refreshLyrics().
 */
export async function restructure({ content, book: wanted, options, sheets, compose }) {
    const tex = String(content || '').replace(/\r\n/g, '\n');
    const current = readOptions(tex);
    if (!current) fail(OTHER_DESIGN);
    const book = normalizeBook(wanted || {});
    if (book.blocks.length === 0) fail('El cantoral se quedaría sin canciones.');
    const previous = readBook(tex.split('\n'));
    const result = await compose({
        book,
        options: cleanOptions({ ...current, ...options }),
        layout: keepPages(extractLayoutFromTex(tex), previous, book),
        docSongs: readDocSongs(tex),
        previous,
        sheets,
    });
    return { content: result.tex, message: result.message };
}

/** Pone su nombre actual a las canciones del cantoral que han cambiado de título o de autor desde que se hizo. */
function renameSongs(tex, sections) {
    const songs = sections.flatMap((section) => section.songs);
    const current = new Set(songs.map((song) => song.slug));
    const isInBook = (slug) => tex.includes(`% [sf:song:${slug}]`);
    const renamed = new Map(songs.flatMap((song) => (song.aliases || [])
        .filter((alias) => !current.has(alias) && isInBook(alias) && !isInBook(song.slug)).map((alias) => [alias, song.slug])));
    if (renamed.size === 0) return tex;
    return tex.split('\n').map((line) => {
        if (/^% \[sf:(?:book|block):/.test(line)) return line.replace(/"([^"\\]+)"/g, (text, slug) => (renamed.has(slug) ? `"${renamed.get(slug)}"` : text));
        if (line.includes('{song:') && parseTextLine(line)) return line.replace(/(\{song:)([\w-]+)(?=:)/g, (text, start, slug) => start + (renamed.get(slug) || slug));
        return line.replace(/^(% \[sf:song:)([^\]]+)(\])/, (text, start, slug, end) => start + (renamed.get(slug) || slug) + end);
    }).join('\n');
}

/**
 * Propone el cantoral con las letras actuales; no guarda nada hasta que el editor lo acepte.
 * La primera vez informa de las canciones nuevas en las secciones que sigue (`fresh`) y de las que ya no
 * están (`missing`), sin tocarlas; con `decisions` hace lo que se haya elegido.
 * sections: biblioteca de canciones; known: slugs de todas las que existen, también en secciones ocultas.
 */
export async function refreshLyrics({ content, decisions, sections, known, compose }) {
    const currentTex = renameSongs(String(content || '').replace(/\r\n/g, '\n'), sections);
    const options = readOptions(currentTex);
    if (!options) fail(OTHER_DESIGN);

    const book = readBook(currentTex.split('\n'));
    const docSongs = readDocSongs(currentTex);
    const layout = extractLayoutFromTex(currentTex);
    const included = new Set(book.blocks.flatMap((b) => b.songs));
    const fresh = [];
    for (const section of sections) {
        const index = book.blocks.findIndex((b) => b.sections.includes(section.id));
        if (index === -1) continue;
        for (const { slug, title, author } of section.songs) {
            if (!included.has(slug) && !book.blocks[index].skip.includes(slug)) {
                fresh.push({ slug, title, author, section: section.name, block: index });
            }
        }
    }
    const missing = [...included].filter((slug) => !known.has(slug)).map((slug) => ({
        slug,
        title: docSongs[slug]?.title || slug,
        author: docSongs[slug]?.author || '',
        hasLayout: Boolean(layout.songs[slug]),
    }));

    if (decisions) {
        const { add = [], drop = [] } = decisions;
        for (const { slug, block } of fresh) book.blocks[block][add.includes(slug) ? 'songs' : 'skip'].push(slug);
        for (const block of book.blocks) block.songs = block.songs.filter((slug) => !drop.includes(slug));
    }
    const kept = Object.fromEntries(missing.filter(({ slug }) => docSongs[slug]).map(({ slug }) => [slug, docSongs[slug]]));
    const next = normalizeBook(book);
    const { tex, message } = await compose({ book: next, options, layout: keepPages(layout, readBook(currentTex.split('\n')), next), docSongs: kept });
    return {
        content: tex,
        message,
        fresh,
        missing,
        changed: changedSongs(currentTex, tex),
        isSame: withoutTags(tex) === withoutTags(currentTex),
    };
}
