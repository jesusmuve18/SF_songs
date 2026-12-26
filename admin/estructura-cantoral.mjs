/**
 * Estructura de un cantoral: los apartados de que consta, qué secciones sigue cada uno, y la portada.
 *
 * Va dentro del propio .tex, en comentarios que escribe cantoral_oficial.py: `% [sf:book:{…}]` tras
 * \begin{document} y `% [sf:block:{…}]` delante de cada apartado. Las canciones no se repiten ahí: son las que
 * hay detrás de cada apartado (`% [sf:song:slug]`). Lo usan el servidor y el navegador.
 *
 * Apartado: { name, sections, sort, disc, skip, songs }
 *   sections  secciones que sigue enteras: al actualizar letras se pregunta por sus canciones nuevas
 *   sort      'alpha' | 'order' (el orden del disco) | 'manual' (el de `songs`)
 *   disc      disco con portada y numeración propias
 *   skip      canciones de esas secciones que no se quieren, para no volver a preguntar
 */

// Deben coincidir con OFFICIAL_BOOK de generador_cantoral/cantoral_oficial.py
const OFFICIAL_POOL = ['general', 'oracion'];
const OFFICIAL_DISCS = ['dios-mio-y-todas-mis-cosas', 'que-noche-tan-grande', 'te-llena-de-vida'];

const BOOK_RE = /^% \[sf:book:(\{.*\})\]$/;
const BLOCK_RE = /^% \[sf:block:(\{.*\})\]$/;
// Título de cada índice. Deben coincidir con los de generador_cantoral/cantoral_oficial.py
export const INDEX_TITLE = 'Índice';
export const FIRST_LINES_TITLE = 'Índice de comienzo de canción';
const RESERVED_NAMES = [INDEX_TITLE.toLowerCase(), FIRST_LINES_TITLE.toLowerCase(), 'acordes de guitarra']; // ya son títulos de otras páginas
const LOWER_WORDS = new Set(('a al ante bajo con contra de del desde en entre hacia hasta para por según sin sobre tras el la los las '
    + 'un una unos unas y e o u ni mi mis tu tus su sus tan que').split(' '));

export const MAX_NAME = 40; // más no cabe en una línea

/** Mismo criterio que sort_key() de cantoral.py. */
export const sortKey = (title) => String(title).normalize('NFD').replace(/\p{Mn}/gu, '').replace(/^[^A-Za-z0-9]+/, '').toLowerCase();

const compareKeys = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Mayúsculas de los títulos de disco, como title_case_es() de cantoral_oficial.py. */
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

/** Apartado con una sección entera. `section` viene de la biblioteca: { id, name, sort, songs }. */
export function sectionBlock(section) {
    const disc = section.sort === 'order';
    return {
        name: disc ? titleCase(section.name) : section.name,
        sections: [section.id],
        sort: disc ? 'order' : 'alpha',
        disc,
        skip: [],
        songs: section.songs.map((s) => s.slug),
    };
}

/** Apartados del Cantoral Oficial: General y Oración juntas, y los discos. */
export function officialBlocks(sections) {
    const find = (ids) => ids.map((id) => sections.find((s) => s.id === id)).filter(Boolean);
    const pool = find(OFFICIAL_POOL);
    return [
        ...(pool.length ? [{
            name: '', sections: pool.map((s) => s.id), sort: 'alpha', disc: false, skip: [], songs: pool.flatMap((s) => s.songs.map((x) => x.slug)),
        }] : []),
        ...find(OFFICIAL_DISCS).map(sectionBlock),
    ];
}

/** Título de apartado válido: va a un \label de LaTeX, que no admite ciertos signos. */
export const cleanName = (name) => String(name || '').replace(/&/g, 'y').replace(/[\\{}%#$_^~\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);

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
            songs,
        };
    }).filter((block) => block.songs.length > 0);
    for (const block of blocks) block.skip = block.skip.filter((slug) => !seen.has(slug));
    const cover = book.cover && /^cubierta-[0-9a-f]+\.(?:pdf|png|jpg)$/.test(book.cover.file) ? { file: book.cover.file, fill: Boolean(book.cover.fill) } : null;
    return { thumbs: book.thumbs !== false, comments: book.comments !== false, cover, blocks };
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
    const tag = readBookTag(tex.slice(docStart, docStart + 4000).split('\n'));
    return {
        titulo: tag.title || unescapeTex(argAfter('\\addfontfeature{LetterSpace=10}\\MakeUppercase{')) || 'Cantoral',
        edicion: unescapeTex(argAfter('\\begin{center}{\\fontseries{sb}\\selectfont\\color{navy}')),
        presentacion: argAfter('{\\centering\\itshape\\color{navy}\\large ').split('\\\\ ').map(unescapeTex).join('\n'),
        color: color ? color[1] : 'C0392B',
        indice: tex.includes(`\n\\cabeceraindice{${INDEX_TITLE}}`),
        primeras: tex.includes(`\n\\cabeceraindice{${FIRST_LINES_TITLE}}`),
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
    const { thumbs = true, comments = true, cover = null } = readBookTag(lines);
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
            else if (line.startsWith('\\clearpage\\renewcommand{\\seccionactual}{}')) blocks.push({ ...base, name: '', sections: OFFICIAL_POOL.slice(), sort: 'alpha' });
        }
    }
    return { thumbs, comments, cover, blocks };
}

/** El texto sin las marcas de estructura, para saber si algo ha cambiado de verdad. */
export const withoutTags = (tex) => tex.replace(/^% \[sf:(?:book|block):.*\]\n/gm, '');
