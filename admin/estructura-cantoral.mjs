/**
 * Estructura de un cantoral: los apartados de que consta, qué secciones sigue cada uno, y la portada.
 *
 * Va dentro del propio .tex, en comentarios que escribe generador-cantoral.mjs: `% [sf:book:{…}]` tras
 * \begin{document} y `% [sf:block:{…}]` delante de cada apartado. Las canciones no se repiten ahí: son las que
 * hay detrás de cada apartado (`% [sf:song:slug]`). Lo usan el servidor y el navegador.
 *
 * Apartado: { name, sections, sort, disc, skip, prefix, songs }
 *   sections  secciones que sigue enteras: al actualizar letras se pregunta por sus canciones nuevas
 *   sort      'alpha' | 'order' (el orden del disco, o el del año litúrgico en los salmos) | 'manual' (el de `songs`)
 *   disc      disco con portada y numeración propias
 *   prefix    abreviatura escrita a mano para los índices; vacía, la de indexPrefixes()
 *   skip      canciones de esas secciones que no se quieren, para no volver a preguntar
 */

// Secciones del apartado sin título en los cantorales anteriores a las marcas de estructura
const OLD_POOL = ['general', 'oracion'];

const BOOK_RE = /^% \[sf:book:(\{.*\})\]$/;
const BLOCK_RE = /^% \[sf:block:(\{.*\})\]$/;
/**
 * Los índices que puede llevar. En el .tex van detrás de `% [sf:index:id]`; `title` es el título que tienen si no se
 * elige otro y hay varios (si es el único, «Índice»), y sirve para reconocerlos en los que no traen la marca. `page` es su nombre en sectionPages del editor,
 * y `sheets` dice si apunta también las hojas de acordes.
 */
export const INDEXES = {
    titulo: { title: 'Índice por orden alfabético', page: 'index', sheets: true },
    orden: { title: 'Índice por orden de aparición', page: 'orderIndex', sheets: true },
    primeras: { title: 'Índice de comienzo de canción', page: 'firstLines', sheets: false },
};
const ONLY_INDEX_TITLE = 'Índice'; // el del único índice; antes, siempre el del alfabético
export const MAX_INDEX_TITLE = 36; // más no cabe en una línea

/** Título de un índice cuando no se ha escrito ninguno. */
export const autoIndexTitle = (id, indices) => (indices.length === 1 ? ONLY_INDEX_TITLE : INDEXES[id].title);

/** Índices de un cantoral, en su orden: [{ id, title, at }]. `at` es la línea de su cabecera. */
export function findIndexes(lines) {
    return lines.flatMap((raw, at) => {
        const title = raw.trim().match(/^\\cabeceraindice\{([^{}]*)\}/)?.[1];
        if (title === undefined) return [];
        const tagged = lines[at - 1]?.trim().match(/^% \[sf:index:(\w+)\]$/)?.[1];
        const id = Object.hasOwn(INDEXES, tagged) ? tagged : title === ONLY_INDEX_TITLE ? 'titulo' : Object.keys(INDEXES).find((key) => INDEXES[key].title === title);
        return id ? [{ id, title, at }] : [];
    });
}
const RESERVED_NAMES = ['índice', ...Object.values(INDEXES).map(({ title }) => title.toLowerCase()), 'acordes de guitarra']; // ya son títulos de otras páginas
const LOWER_WORDS = new Set(('a al ante bajo con contra de del desde en entre hacia hasta para por según sin sobre tras el la los las '
    + 'un una unos unas y e o u ni mi mis tu tus su sus tan que').split(' '));

export const MAX_NAME = 40; // más no cabe en una línea

/** Clave para ordenar títulos: sin tildes, mayúsculas ni signos al principio. */
export const sortKey = (title) => String(title).normalize('NFD').replace(/\p{Mn}/gu, '').replace(/^[^A-Za-z0-9]+/, '').toLowerCase();

const compareKeys = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Mayúsculas de los títulos de disco: todas las palabras salvo las menores. */
function titleCase(text) {
    return String(text).split(/\s+/).map((word, i) => {
        const [, pre, rest] = word.match(/^([^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]*)(.*)$/);
        const lower = rest.toLowerCase();
        const isMinor = i > 0 && LOWER_WORDS.has(lower.replace(/[^a-záéíóúüñ]+$/, ''));
        return pre + (isMinor ? lower : lower.charAt(0).toUpperCase() + lower.slice(1));
    }).join(' ');
}

/** Ordena canciones ({ title, order }) como lo hará el generador. */
export function sortSongs(songs, sort) {
    if (sort === 'manual') return songs;
    const byTitle = (a, b) => compareKeys(sortKey(a.title), sortKey(b.title));
    if (sort === 'alpha') return songs.slice().sort(byTitle);
    return songs.slice().sort((a, b) => (a.order == null) - (b.order == null) || (a.order ?? 0) - (b.order ?? 0) || byTitle(a, b));
}

/** Apartado con una sección entera. `section` viene de la biblioteca: { id, name, sort, songs, isPsalms }. */
export function sectionBlock(section) {
    const disc = section.sort === 'order' && !section.isPsalms;
    return {
        name: disc ? titleCase(section.name) : section.name,
        sections: [section.id],
        sort: section.sort === 'order' ? 'order' : 'alpha',
        disc,
        skip: [],
        songs: section.songs.map((s) => s.slug),
    };
}

/**
 * Versión de una canción que sale en el cantoral: 'full' (larga), 'short' (corta), o null si solo tiene una.
 * `song.usual` es la que se imprime si no se elige otra. book.versions son las elegidas canción a canción.
 */
export const songVersion = (book, song) => (song?.usual ? book?.versions?.[song.slug] || (book?.version === 'full' ? 'full' : song.usual) : null);

/** Lo que un cantoral cambia en una canción, para saber si hay que volver a componerla. tones: semitonos que sube. */
export const songSettings = (book, song) => JSON.stringify([songVersion(book, song), book?.tones?.[song.slug] || 0, book?.capos?.[song.slug] ?? song.capo]);

/** Título de apartado válido: va a un \label de LaTeX, que no admite ciertos signos. */
export const cleanName = (name) => String(name || '').replace(/&/g, 'y').replace(/[\\{}%#$_^~\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
export const MAX_PREFIX = 8;
export const cleanPrefix = (prefix) => cleanName(prefix).slice(0, MAX_PREFIX).trim();
export const cleanIndexTitle = (title) => cleanName(title).slice(0, MAX_INDEX_TITLE).trim();

/**
 * Letras que distinguen en los índices las canciones de cada apartado, porque todos se numeran desde el 1: «Or.»,
 * «QNTG.»… Si se ha escrito una a mano (`prefix`), esa. De las otras, no llevan el apartado de General (o, si no está, el primero sin título) ni el libro de un solo apartado.
 */
export function indexPrefixes(blocks) {
    if (blocks.length < 2) return blocks.map((b) => cleanPrefix(b.prefix));
    const general = blocks.findIndex((b) => b.sections.includes('general') || sortKey(b.name) === 'general');
    const plain = general === -1 ? blocks.findIndex((b) => !b.name) : general;
    const withoutDot = (text) => text.replace(/\.$/, '').toLowerCase();
    const used = new Set(blocks.map((b) => withoutDot(cleanPrefix(b.prefix))));
    return blocks.map(({ name, prefix: own }, i) => {
        if (cleanPrefix(own)) return cleanPrefix(own);
        if (i === plain) return '';
        const words = (name || 'Canciones').normalize('NFD').replace(/\p{Mn}/gu, '').match(/[A-Za-z0-9]+/g) || ['Canciones'];
        const last = words.at(-1);
        const start = words.slice(0, -1).map((w) => w[0].toUpperCase()).join('') + last[0].toUpperCase();
        // Con una sola palabra, dos letras; y si ya las tiene otro apartado, alguna más
        let prefix = start + (words.length === 1 ? last.slice(1, 2).toLowerCase() : '');
        for (let n = words.length === 1 ? 3 : 2; used.has(prefix.toLowerCase()); n++) prefix = start + (n <= last.length ? last.slice(1, n).toLowerCase() : n);
        used.add(prefix.toLowerCase());
        return `${prefix}.`;
    });
}

/** Deja una estructura lista para el generador: sin canciones repetidas, títulos únicos ni apartados vacíos. */
export function normalizeBook(book) {
    const seen = new Set();
    const names = new Set(RESERVED_NAMES);
    const strings = (list) => [...new Set((Array.isArray(list) ? list : []).map(String))];
    const blocks = (book.blocks || []).map((block) => {
        const songs = strings(block.songs).filter((slug) => !seen.has(slug) && seen.add(slug));
        let name = cleanName(block.name);
        for (let n = 2; name && names.has(name.toLowerCase()); n++) name = `${cleanName(block.name).slice(0, MAX_NAME - 4)} (${n})`;
        if (songs.length) names.add(name.toLowerCase());
        return {
            name,
            sections: strings(block.sections),
            sort: ['alpha', 'order'].includes(block.sort) ? block.sort : 'manual',
            disc: Boolean(block.disc && name),
            skip: strings(block.skip),
            prefix: cleanPrefix(block.prefix),
            songs,
        };
    }).filter((block) => block.songs.length > 0);
    for (const block of blocks) block.skip = block.skip.filter((slug) => !seen.has(slug));
    const cover = book.cover && /^cubierta-[0-9a-f]+\.(?:pdf|png|jpg)$/.test(book.cover.file) ? { file: book.cover.file, fill: Boolean(book.cover.fill) } : null;
    const bySong = (map, isValid) => Object.fromEntries(Object.entries(map || {}).filter(([slug, v]) => seen.has(slug) && isValid(v)));
    return {
        thumbs: book.thumbs !== false, comments: book.comments !== false, cover, blocks, version: book.version === 'full' ? 'full' : 'usual',
        versions: bySong(book.versions, (v) => ['full', 'short'].includes(v)),
        tones: bySong(book.tones, (n) => Number.isInteger(n) && n !== 0 && Math.abs(n) < 12),
        capos: bySong(book.capos, (n) => Number.isInteger(n) && n >= 0 && n < 12),
    };
}

// ---------------------------------------------------------------- bloques de texto

const TEXT_BLOCK_RE = /% \[sf:text:([0-9.]+)((?:;[a-z]+(?:=[0-9A-F.]+)?)*)\|([^\]]*)\]/;
export const TEXT_BLOCK_MAX = 3000; // letras
/** Aspecto de un bloque recién puesto: el de los versos. Sin `color`, el de la letra. */
export const TEXT_BLOCK_STYLE = { size: 8.7, bold: false, italic: false, align: 'left', color: '' };
export const TEXT_SIZE = { min: 5, max: 40 }; // en puntos
export const TEXT_LEADING = 1.3; // separación entre renglones, en proporción al tamaño
const TEXT_ASCENT = 0.9908; // del borde de arriba a la primera línea base
const TEXT_ESC = {
    '\\': '\\textbackslash{}', '&': '\\&', '%': '\\%', $: '\\$', '#': '\\#', _: '\\_', '{': '\\{', '}': '\\}',
    '~': '\\textasciitilde{}', '^': '\\textasciicircum{}', '[': '{[}', // sin corchete suelto: no puede imitar una marca [sf:…]
};
// Márgenes que se estiran sin límite: todos los renglones le parecen igual de buenos a TeX, que entonces llena cada
// uno antes de pasar al siguiente. Así parte el texto donde lo parte el navegador
const TEXT_ALIGN = {
    left: '\\rightskip0pt plus1fil',
    center: '\\leftskip0pt plus1fil\\rightskip0pt plus1fil',
    right: '\\leftskip0pt plus1fil',
};

const cleanTextStyle = (block) => ({
    size: Math.round(Math.min(TEXT_SIZE.max, Math.max(TEXT_SIZE.min, Number(block.size) || TEXT_BLOCK_STYLE.size)) * 10) / 10,
    bold: Boolean(block.bold),
    italic: Boolean(block.italic),
    align: Object.hasOwn(TEXT_ALIGN, block.align) ? block.align : 'left',
    color: /^[0-9A-F]{6}$/.test(block.color) ? block.color : '',
});

/** Gris (0..1) con el que sale un color en un cantoral en blanco y negro. */
export const textGray = (hex) => Number([0.299, 0.587, 0.114].reduce((sum, w, i) => sum + w * parseInt(hex.slice(i * 2, i * 2 + 2), 16) / 255, 0).toFixed(3));

/** Alto (mm), texto y aspecto de un bloque de texto, o null si la línea no lo es. */
export function parseTextLine(line) {
    const m = String(line || '').match(TEXT_BLOCK_RE);
    if (!(Number(m?.[1]) > 0)) return null;
    const given = Object.fromEntries(m[2].split(';').filter(Boolean).map((part) => part.split('=')));
    return {
        h: Number(m[1]),
        text: m[3].replace(/%([0-9A-F]{2})/g, (_, code) => String.fromCharCode(parseInt(code, 16))),
        ...cleanTextStyle({
            size: given.size, bold: 'bold' in given, italic: 'italic' in given, color: given.color,
            align: 'center' in given ? 'center' : 'right' in given ? 'right' : 'left',
        }),
    };
}

/**
 * Línea LaTeX de un bloque de texto: una caja del alto elegido, con el texto arriba, sin partir palabras ni cambiar
 * comillas o guiones. Lo que se escribió viaja en la marca, con los signos que confundirían a quien lee el .tex como
 * %XX; antes va su aspecto, solo lo que se haya cambiado: `;size=12;bold;center;color=C0392B`.
 */
export function buildTextLine({ h, text, ...style }) {
    if (!(h > 0) || typeof text !== 'string') return null;
    const { size, bold, italic, align, color } = cleanTextStyle(style);
    const clean = text.replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/\t/g, ' ').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, '').slice(0, TEXT_BLOCK_MAX);
    const tag = clean.replace(/[%[\]\\^\n]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
    const options = [
        size !== TEXT_BLOCK_STYLE.size && `size=${size}`, bold && 'bold', italic && 'italic', align !== 'left' && align, color && `color=${color}`,
    ].filter(Boolean).map((option) => `;${option}`).join('');
    const body = clean.trimEnd().split('\n').map((line) => `\\noindent\\rule{0pt}{${(size * TEXT_ASCENT).toFixed(2)}pt}`
        + line.trim().replace(/\s+/g, ' ').replace(/[\\&%$#_{}~^[]/g, (c) => TEXT_ESC[c])
        .replace(/-(?=\d)/g, '\\hbox{-}')).join('\\par '); // «13,4-7» no se parte por el guion
    // \sfimagen solo existe en los cantorales en blanco y negro (estilo-bn.mjs)
    const paint = color ? `\\ifdefined\\sfimagen\\color[gray]{${textGray(color)}}\\else\\color[HTML]{${color}}\\fi` : '';
    return `\\par\\nointerlineskip\\noindent\\vbox to${h.toFixed(2)}mm{\\hsize\\linewidth\\normalfont\\fontsize{${size}}{${(size * TEXT_LEADING).toFixed(2)}}`
        + `${bold ? '\\bfseries' : ''}${italic ? '\\itshape' : ''}\\selectfont\\addfontfeature{Ligatures=TeXOff}${paint}`
        + `\\lineskiplimit-99pt\\pretolerance10000\\exhyphenpenalty0\\finalhyphendemerits0\\doublehyphendemerits0\\frenchspacing\\spaceskip\\fontdimen2\\font\\parfillskip0pt${TEXT_ALIGN[align]}\\relax${body}\\par\\vss}\\par % [sf:text:${h.toFixed(2)}${options}|${tag}]`;
}

const unescapeTex = (s) => s.replace(/\\(textbackslash|textasciitilde|textasciicircum)\{\}|\\([&%$#_{}])/g,
    (_, name, ch) => ch || { textbackslash: '\\', textasciitilde: '~', textasciicircum: '^' }[name]);

const readBookTag = (lines) => {
    const line = lines.slice(lines.indexOf('\\begin{document}')).find((l) => BOOK_RE.test(l));
    return line ? JSON.parse(line.match(BOOK_RE)[1]) : {};
};

/** Textos y opciones con los que se generó un cantoral, leídos de su propio texto; null si es de otro diseño. */
export function readOptions(tex) {
    if (!tex.includes('\\newcommand{\\cabeceradiscoimg}')) return null;
    const docStart = tex.indexOf('\\begin{document}');
    const argAfter = (marker) => {
        const at = tex.indexOf(marker, docStart);
        if (at === -1) return '';
        let depth = 0;
        for (let i = at + marker.length; i < tex.length; i++) {
            if (tex[i] === '\\') {
                if (depth === 0 && tex.startsWith('\\par}', i)) return tex.slice(at + marker.length, i);
                i++;
            } else if (tex[i] === '{') depth++;
            else if (tex[i] === '}' && --depth < 0) return tex.slice(at + marker.length, i);
        }
        return '';
    };
    const color = tex.match(/\\definecolor\{acorde\}\{HTML\}\{([0-9A-Fa-f]{6})\}/);
    const indexes = findIndexes(tex.slice(docStart).split('\n'));
    const indices = indexes.map(({ id }) => id);
    const tag = readBookTag(tex.slice(docStart, docStart + 4000).split('\n'));
    return {
        titulo: tag.title || unescapeTex(argAfter('\\addfontfeature{LetterSpace=10}\\MakeUppercase{')) || 'Cantoral',
        edicion: unescapeTex(argAfter('\\begin{center}{\\fontseries{sb}\\selectfont\\color{navy}')),
        presentacion: argAfter('{\\centering\\itshape\\color{navy}\\large ').split('\\\\ ').map(unescapeTex).join('\n'),
        color: color ? color[1] : 'C0392B',
        indices, // en su orden
        titulosIndices: Object.fromEntries(indexes.filter(({ id, title }) => title !== autoIndexTitle(id, indices)).map(({ id, title }) => [id, title])),
        demo: tex.includes('VERSIÓN DE PRUEBA DE DISEÑO'),
    };
}

/** Portada propia del cantoral: { file, fill }, o null si lleva la del grupo. */
export const readCover = (lines) => readBookTag(lines).cover || null;

/**
 * Estructura de un cantoral abierto. En los anteriores a las marcas se deduce de sus cabeceras: la bolsa
 * alfabética sigue a General y Oración, y cada disco a su sección.
 */
export function readBook(lines) {
    const { thumbs = true, comments = true, cover = null, version = 'usual', versions = {}, tones = {}, capos = {} } = readBookTag(lines);
    const blocks = [];
    let tagged = false;
    for (const raw of lines.slice(lines.indexOf('\\begin{document}'))) {
        const line = raw.trim();
        const tag = line.match(BLOCK_RE);
        const song = line.match(/^% \[sf:song:([^\]]+)\]/);
        if (tag) {
            tagged = true;
            blocks.push({ ...JSON.parse(tag[1]), songs: [] });
        } else if (song) {
            blocks[blocks.length - 1]?.songs.push(song[1]);
        } else if (!tagged) {
            const disc = line.match(/^\\cabeceradiscoimg\{(.*)\}\{portadas\/([^{}/]+)\.[a-z]+\}$/i);
            const plain = line.match(/^\\cabeceraseccion\{(.*)\}$/);
            const base = { sections: [], sort: 'manual', disc: false, skip: [], songs: [] };
            if (disc) blocks.push({ ...base, name: unescapeTex(disc[1]), sections: [disc[2]], sort: 'order', disc: true });
            else if (plain) blocks.push({ ...base, name: unescapeTex(plain[1]) });
            else if (line.startsWith('\\clearpage\\renewcommand{\\seccionactual}{}')) blocks.push({ ...base, name: '', sections: OLD_POOL.slice(), sort: 'alpha' });
        }
    }
    return { thumbs, comments, cover, blocks, version, versions, tones, capos };
}

/** El texto sin las marcas de estructura, para saber si algo ha cambiado de verdad. */
export const withoutTags = (tex) => tex.replace(/^% \[sf:(?:book|block|index):.*\]\n/gm, '');
