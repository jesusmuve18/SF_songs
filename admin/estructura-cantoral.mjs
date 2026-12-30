/**
 * Estructura de un cantoral: los apartados de que consta, qué secciones sigue cada uno, y la portada.
 *
 * Va dentro del propio .tex, en comentarios que escribe generador-cantoral.mjs: `% [sf:book:{…}]` tras
 * \begin{document} y `% [sf:block:{…}]` delante de cada apartado. Las canciones no se repiten ahí: son las que
 * hay detrás de cada apartado (`% [sf:song:slug]`). Lo usan el servidor y el navegador.
 *
 * Apartado: { key, name, sections, sort, banner, tracks, skip, prefix, color, thumbs, band, continued, chords, songs }
 *   key       su nombre interno, que no cambia: lo usan los índices de apartados
 *   sections  secciones que sigue enteras: al actualizar letras se pregunta por sus canciones nuevas
 *   sort      'alpha' | 'order' (el de su sección: las pistas de un disco, el año litúrgico en los salmos) | 'manual' (el de `songs`)
 *   banner    cabecera ilustrada: { image, text, style }, o null si es un título con su línea. `image` es la sección
 *             de la que toma la portada, una imagen propia (`cubierta-….png`) o nada; `text`, lo que va encima del título;
 *             `style`, uno de estilos-cabecera.mjs (el primero no se escribe)
 *   tracks    en el orden de su sección, cada canción lleva su número de pista
 *   prefix    abreviatura escrita a mano para los índices; vacía, la de indexPrefixes()
 *   color     el del apartado (HTML, sin #); vacío, el azul de siempre
 *   thumbs    pestañas con la letra en el canto (solo se ven en orden alfabético)
 *   band      lo que llevan sus páginas al pie, de su color (cleanBand()); null, nada
 *   continued sigue la numeración del apartado anterior
 *   chords    si sus canciones llevan acordes (true) o solo la letra (false); null, lo que diga el libro
 *   size,cols tamaño de su letra, en puntos, y columnas (letra-cantoral.mjs); null, los del libro
 *   skip      canciones de esas secciones que no se quieren, para no volver a preguntar
 * Del libro, además: `chords`, si las canciones llevan acordes; `songChords`, lo elegido canción a canción (hasChords()); y
 * `size` y `cols`, como en los apartados; `songLooks`, lo de cada canción ({ size, cols, join }, solo lo que cambia; `join`,
 * dos versos en cada línea); y `sheets`, el aspecto de las hojas de acordes del final ({ name, banner, color, band }, como en un apartado).
 */
import { DEFAULT_HEAD, headStyle } from './estilos-cabecera.mjs';
import { coverStyle } from './estilos-portada.mjs';
import { USUAL_LOOK, cleanCols, cleanSongSize, openColumns } from './letra-cantoral.mjs';

export * from './letra-cantoral.mjs';

// Secciones del apartado sin título en los cantorales anteriores a las marcas de estructura
const OLD_POOL = ['general', 'oracion'];

const BOOK_RE = /^% \[sf:book:(\{.*\})\]$/;
const BLOCK_RE = /^% \[sf:block:(\{.*\})\]$/;
/**
 * Un índice es un orden y unos apartados. En qué orden van las canciones:
 *   alpha  por el título, todas juntas y con sus iniciales
 *   order  tal como van en el libro, cada apartado con su rótulo
 *   split  cada apartado con su rótulo y, dentro, por el título
 *   first  por su primera frase, todas juntas
 */
export const INDEX_ORDERS = ['alpha', 'order', 'split', 'first'];
/**
 * Los del libro entero. En el .tex van detrás de `% [sf:index:id]`; `title` es el título que tienen si no se elige otro
 * y hay varios (si es el único, «Índice»), y sirve para reconocerlos en los que no traen la marca. `page` es su nombre en
 * sectionPages del editor (sin él, sale en el menú «Ir a» con su título), y `sheets` dice si apunta también las hojas de acordes.
 */
export const INDEXES = {
    titulo: { order: 'alpha', title: 'Índice por orden alfabético', page: 'index', sheets: true },
    orden: { order: 'order', title: 'Índice por orden de aparición', page: 'orderIndex', sheets: true },
    apartados: { order: 'split', title: 'Índice por apartados', sheets: true },
    primeras: { order: 'first', title: 'Índice de comienzo de canción', page: 'firstLines', sheets: false },
};
/** Los de algunos apartados: `apartado:<key>:<orden>`, o con varios, `apartado:<key>+<key>:<orden>`. */
const BLOCK_INDEX_RE = /^apartado:(\w{1,12}(?:\+\w{1,12})*):(alpha|order|split|first)$/;
/** `keys`: los apartados, en el orden del libro; null, el libro entero. */
export const indexId = (keys, order) => (keys ? `apartado:${keys.join('+')}:${order}` : Object.keys(INDEXES).find((id) => INDEXES[id].order === order));
/** { keys, order } de un índice; al revés que indexId(). */
export function parseIndex(id) {
    if (Object.hasOwn(INDEXES, id)) return { keys: null, order: INDEXES[id].order };
    const m = String(id).match(BLOCK_INDEX_RE);
    return m && { keys: [...new Set(m[1].split('+'))], order: m[2] };
}
/** El mismo índice sin los apartados que ya no están y con los demás en el orden del libro; null si no queda ninguno. */
export function currentIndexId(id, blocks) {
    const { keys: all, order } = parseIndex(id);
    if (!all) return id;
    const keys = blocks.map((b) => b.key).filter((key) => all.includes(key));
    if (keys.length === 0) return null;
    return indexId(keys, order === 'split' && keys.length === 1 ? 'alpha' : order); // con uno solo no hay nada que separar
}
export const isIndexId = (id) => Boolean(parseIndex(id));
export const DISC_TEXT = 'Disco · Grupo San Francisco'; // lo que llevan los discos encima del título
export const DEFAULT_COLOR = 'AEC4DB'; // sfblue

/** Lo que puede llevar al pie un apartado, con sus medidas en milímetros: [la de siempre, mínima, máxima]. Más altas taparían el número de página o la letra. */
export const BANDS = {
    line: { name: 'Línea', h: [2.5, 0.5, 6] },
    corner: { name: 'Cuadro en la esquina', w: [9, 2, 60], h: [9, 2, 13] },
};
/** { type, w, h } con medidas válidas, o null si no lleva nada. Antes solo había línea y se guardaba `true`. */
export function cleanBand(band) {
    const { type, ...sizes } = band === true ? { type: 'line' } : band || {};
    if (!Object.hasOwn(BANDS, type)) return null;
    const size = (key) => {
        const [usual, min, max] = BANDS[type][key];
        const value = Number.parseFloat(sizes[key]);
        return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value * 10) / 10)) : usual;
    };
    return { type, ...(BANDS[type].w ? { w: size('w') } : {}), h: size('h') };
}
const DEFAULT_GRAY = 0.671; // el del azul de siempre: sfpestana, en estilo-bn.mjs
/** Color de un apartado ('' es el de siempre), el gris que le toca en blanco y negro y lo que lleva al pie: la orden de LaTeX y su lectura. */
export function blockStyleTex(color, band) {
    const sizes = band && `${band.w || 0}x${band.h}`;
    return `\\estiloapartado${sizes && sizes !== '0x2.5' ? `[${sizes}]` : ''}{${color || DEFAULT_COLOR}}{${color ? textGray(color) : DEFAULT_GRAY}}{${band ? Object.keys(BANDS).indexOf(band.type) + 1 : 0}}`;
}
export function parseBlockStyle(line) {
    const m = line.match(/^\\clearpage\\estiloapartado(?:\[([0-9.]+)x([0-9.]+)\])?\{([0-9A-F]{6})\}\{([0-9.]+)\}\{([012])\}$/);
    return m && { color: `#${m[3]}`, gray: Number(m[4]), band: cleanBand({ type: Object.keys(BANDS)[m[5] - 1], w: m[1], h: m[2] }) };
}
const ONLY_INDEX_TITLE = 'Índice'; // el del único índice; antes, siempre el del alfabético
export const MAX_INDEX_TITLE = 36; // más no cabe en una línea
const TITLE_SUFFIX = { alpha: '', order: ' (en orden)', split: ' (por apartados)', first: ' (primera frase)' };

/** Título de un índice cuando no se ha escrito ninguno. */
export function autoIndexTitle(id, indices, blocks) {
    const own = parseIndex(id);
    if (!own.keys) return indices.length === 1 ? ONLY_INDEX_TITLE : INDEXES[id].title;
    const list = blocks.filter((b) => own.keys.includes(b.key));
    const names = list.map((b) => cleanName(b.name) || 'canciones');
    const isJoined = list.length > 1;
    const name = names.length ? new Intl.ListFormat('es').format(names) : 'canciones';
    // Si lleva varios de lo mismo, hay que distinguirlos
    const isRepeated = INDEX_ORDERS.slice(0, INDEX_ORDERS.indexOf(own.order)).some((order) => indices.includes(indexId(own.keys, order)));
    const suffix = isRepeated ? TITLE_SUFFIX[own.order] : '';
    const title = `Índice de ${name}${suffix}`;
    if (title.length <= MAX_INDEX_TITLE) return title;
    return isJoined ? `Índice de apartados${suffix}` : cleanIndexTitle(name);
}

/** Índices de un cantoral, en su orden: [{ id, title, at }]. `at` es la línea de su cabecera. */
export function findIndexes(lines) {
    return lines.flatMap((raw, at) => {
        const title = raw.trim().match(/^\\cabeceraindice\{([^{}]*)\}/)?.[1];
        if (title === undefined) return [];
        const tagged = lines[at - 1]?.trim().match(/^% \[sf:index:([\w:+]+)\]$/)?.[1];
        const id = tagged && isIndexId(tagged) ? tagged : title === ONLY_INDEX_TITLE ? 'titulo' : Object.keys(INDEXES).find((key) => INDEXES[key].title === title);
        return id ? [{ id, title, at }] : [];
    });
}
export const SHEETS_TITLE = 'Acordes de guitarra'; // el de las hojas de acordes, si no se escribe otro
const RESERVED_NAMES = ['índice', ...Object.values(INDEXES).map(({ title }) => title.toLowerCase()), SHEETS_TITLE.toLowerCase()]; // ya son títulos de otras páginas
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

/** Apartado con una sección entera. `section` viene de la biblioteca: { id, name, sort, cover, songs, isPsalms }. */
export function sectionBlock(section) {
    const isDisc = section.sort === 'order' && !section.isPsalms; // sale con el aspecto de un disco; luego se cambia lo que se quiera
    return {
        name: isDisc ? titleCase(section.name) : section.name,
        sections: [section.id],
        sort: section.sort === 'order' ? 'order' : 'alpha',
        banner: isDisc && section.cover ? { image: section.id, text: DISC_TEXT } : null,
        tracks: isDisc,
        skip: [],
        songs: section.songs.map((s) => s.slug),
    };
}

/**
 * Versión de una canción que sale en el cantoral: 'full' (larga), 'short' (corta), o null si solo tiene una.
 * `song.usual` es la que se imprime si no se elige otra. book.versions son las elegidas canción a canción.
 */
export const songVersion = (book, song) => (song?.usual ? book?.versions?.[song.slug] || (book?.version === 'full' ? 'full' : song.usual) : null);

/** Si una canción lleva acordes o solo la letra: lo elegido para ella, para su apartado o para todo el libro. */
export const hasChords = (book, slug) => book?.songChords?.[slug] ?? book?.blocks.find((b) => b.songs.includes(slug))?.chords ?? book?.chords !== false;

/** Tamaño de la letra y columnas de una canción, y si lleva dos versos en cada línea; manda lo más concreto. */
export function songLook(book, slug) {
    const own = book?.songLooks?.[slug];
    const block = book?.blocks.find((b) => b.songs.includes(slug));
    return { size: own?.size ?? block?.size ?? book?.size ?? USUAL_LOOK.size, cols: own?.cols ?? block?.cols ?? book?.cols ?? USUAL_LOOK.cols, join: Boolean(own?.join) };
}

/** Lo que un cantoral cambia en una canción, para saber si hay que volver a componerla. tones: semitonos que sube. */
export function songSettings(book, song) {
    return JSON.stringify([songVersion(book, song), book?.tones?.[song.slug] || 0, book?.capos?.[song.slug] ?? song.capo, hasChords(book, song.slug)]);
}

/** Título de apartado válido: va a un \label de LaTeX, que no admite ciertos signos. */
export const cleanName = (name) => String(name || '').replace(/&/g, 'y').replace(/[\\{}%#$_^~\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
export const MAX_PREFIX = 8;
export const cleanPrefix = (prefix) => cleanName(prefix).slice(0, MAX_PREFIX).trim();
export const cleanIndexTitle = (title) => cleanName(title).slice(0, MAX_INDEX_TITLE).trim();

/**
 * Letras que distinguen en los índices las canciones de cada apartado, porque todos se numeran desde el 1: «Or.»,
 * «QNTG.»… Si se ha escrito una a mano (`prefix`), esa. De las otras, no llevan el apartado de General (o, si no está, el primero sin título) ni el libro de un solo apartado.
 */
export function indexPrefixes(all) {
    // Un apartado que sigue la numeración del anterior no la repite: lleva sus mismas letras
    const blocks = all.filter((b, i) => i === 0 || !b.continued);
    const heads = headPrefixes(blocks);
    let last = '';
    return all.map((b) => {
        last = blocks.includes(b) ? heads[blocks.indexOf(b)] : cleanPrefix(b.prefix) || last;
        return last;
    });
}

function headPrefixes(blocks) {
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

/**
 * Número de cada canción, por apartados: [[1, 2…], [1…]]. Con `tracks` y en el orden de su sección, el de cada pista (`order`).
 * `songs` de cada apartado son objetos { order }.
 */
export function numberSongs(blocks) {
    let last = 0;
    return blocks.map(({ songs, tracks, sort, continued }, b) => {
        const from = continued && b > 0 ? last : 0;
        let at = 0;
        const nums = songs.map((song) => {
            at = (tracks && sort === 'order' && song.order) || at + 1;
            return from + at;
        });
        last = Math.max(from, ...nums);
        return nums;
    });
}

const OWN_IMAGE_RE = /^cubierta-[0-9a-f]+\.(?:png|jpg)$/;
export const isOwnImage = (image) => OWN_IMAGE_RE.test(image);
/** Imágenes propias de las cabeceras de un cantoral, que viajan con él. */
export const ownImages = (book) => [...book.blocks, book.sheets].map((b) => b?.banner?.image).filter(isOwnImage);

function cleanBanner(banner) {
    const image = String(banner.image || '');
    const style = headStyle(banner.style).id;
    return { image: /^[\w-]+$/.test(image) || isOwnImage(image) ? image : '', text: cleanName(banner.text), ...(style === DEFAULT_HEAD ? {} : { style }) };
}

const cleanColor = (color) => (/^[0-9A-F]{6}$/.test(color) && color !== DEFAULT_COLOR ? color : '');

/** Un título que no esté en `names` (en minúsculas): si está, lleva un número detrás. */
function uniqueName(wanted, names) {
    let name = cleanName(wanted);
    for (let n = 2; name && names.has(name.toLowerCase()); n++) name = `${cleanName(wanted).slice(0, MAX_NAME - 4)} (${n})`;
    return name;
}

/** Aspecto de las hojas de acordes. `names`: los títulos que ya tiene el libro. */
export function cleanSheets(sheets, names = new Set()) {
    const wanted = cleanName(sheets?.name) || SHEETS_TITLE;
    return {
        name: wanted === SHEETS_TITLE ? wanted : uniqueName(wanted, names),
        banner: sheets?.banner ? cleanBanner(sheets.banner) : null,
        color: cleanColor(sheets?.color),
        band: cleanBand(sheets?.band),
    };
}

function cleanSongLooks(looks, songs) {
    return Object.fromEntries(Object.entries(looks || {}).filter(([slug]) => songs.has(slug)).map(([slug, look]) => {
        const [size, cols] = [cleanSongSize(look?.size), cleanCols(look?.cols)];
        return [slug, { ...(size ? { size } : {}), ...(cols ? { cols } : {}), ...(look?.join ? { join: true } : {}) }];
    }).filter(([, look]) => Object.keys(look).length > 0));
}

/** Deja una estructura lista para el generador: sin canciones repetidas, títulos únicos ni apartados vacíos. */
export function normalizeBook(book) {
    const seen = new Set();
    const names = new Set(RESERVED_NAMES);
    const keys = new Set();
    const strings = (list) => [...new Set((Array.isArray(list) ? list : []).map(String))];
    const blocks = (book.blocks || []).map((block) => {
        const songs = strings(block.songs).filter((slug) => !seen.has(slug) && seen.add(slug));
        const name = uniqueName(block.name, names);
        if (songs.length) names.add(name.toLowerCase());
        return {
            name,
            sections: strings(block.sections),
            sort: ['alpha', 'order'].includes(block.sort) ? block.sort : 'manual',
            banner: block.banner && name ? cleanBanner(block.banner) : null,
            tracks: Boolean(block.tracks),
            skip: strings(block.skip),
            prefix: cleanPrefix(block.prefix),
            key: /^\w{1,12}$/.test(block.key) && !keys.has(block.key) && keys.add(block.key) ? block.key : '',
            color: cleanColor(block.color),
            thumbs: block.thumbs ?? book.thumbs !== false, // antes se elegía para todo el libro
            band: cleanBand(block.band),
            continued: Boolean(block.continued),
            chords: typeof block.chords === 'boolean' ? block.chords : null,
            size: cleanSongSize(block.size),
            cols: cleanCols(block.cols),
            songs,
        };
    }).filter((block) => block.songs.length > 0);
    for (const block of blocks) {
        block.skip = block.skip.filter((slug) => !seen.has(slug));
        for (let n = 1; !block.key; n++) if (!keys.has(`a${n}`) && keys.add(`a${n}`)) block.key = `a${n}`;
    }
    const cover = book.cover && /^cubierta-[0-9a-f]+\.(?:pdf|png|jpg)$/.test(book.cover.file) ? { file: book.cover.file, fill: Boolean(book.cover.fill) } : null;
    const bySong = (map, isValid) => Object.fromEntries(Object.entries(map || {}).filter(([slug, v]) => seen.has(slug) && isValid(v)));
    return {
        comments: book.comments !== false, cover, coverStyle: coverStyle(book.coverStyle).id, blocks, version: book.version === 'full' ? 'full' : 'usual',
        versions: bySong(book.versions, (v) => ['full', 'short'].includes(v)),
        tones: bySong(book.tones, (n) => Number.isInteger(n) && n !== 0 && Math.abs(n) < 12),
        capos: bySong(book.capos, (n) => Number.isInteger(n) && n >= 0 && n < 12),
        chords: book.chords !== false,
        songChords: bySong(book.songChords, (v) => typeof v === 'boolean'),
        size: cleanSongSize(book.size) ?? USUAL_LOOK.size,
        cols: cleanCols(book.cols) ?? USUAL_LOOK.cols,
        songLooks: cleanSongLooks(book.songLooks, seen),
        sheets: cleanSheets(book.sheets, names),
    };
}

// ---------------------------------------------------------------- páginas añadidas

/**
 * Una página añadida va entre dos líneas: la que la abre (`% [sf:page]`, con `:clean` si no lleva cabecera ni número y
 * `:one` si es de una sola columna, `isSingle`) y la que la cierra. `isInline`: está en medio de las canciones de un apartado, y no entre dos partes del libro.
 * Mientras dura no salen las pestañas, la banda ni el nombre del apartado; la caja vacía hace que la página exista
 * aunque no tenga nada. `look`: el de las canciones de alrededor, que siguen detrás.
 */
const COLUMNS = openColumns();
const SINGLE = '\\begingroup\\fontsize{8.7}{9.9}\\selectfont';
const EMPTY_BOX = '\\par\\nointerlineskip\\hbox{}';
export function pageEdges({ isInline, isClean, isSingle, look }) {
    return [
        `${isInline ? '\\end{multicols*}' : ''}\\clearpage\\let\\sfpestanas\\ifthumbactive\\thumbactivefalse\\let\\sffranja\\franjaapartado\\gdef\\franjaapartado{0}`
            + `\\let\\sfseccion\\seccionactual\\def\\seccionactual{}${isClean ? '\\pagestyle{empty}' : ''}${isSingle ? SINGLE : COLUMNS} % [sf:page${isClean ? ':clean' : ''}${isSingle ? ':one' : ''}]`,
        `${EMPTY_BOX}${isSingle ? '\\clearpage\\endgroup' : '\\end{multicols*}\\clearpage'}\\let\\ifthumbactive\\sfpestanas\\global\\let\\franjaapartado\\sffranja\\let\\seccionactual\\sfseccion`
            + `${isClean ? '\\pagestyle{fancy}' : ''}${isInline ? openColumns(look) : ''} % [sf:page-end]`,
    ];
}
/** { isInline, isClean, isSingle } si la línea abre una página añadida; si no, null. */
export function parsePageStart(line) {
    const m = String(line).match(/% \[sf:page(:clean)?(:one)?\]$/);
    return m && { isInline: line.startsWith('\\end{multicols'), isClean: Boolean(m[1]), isSingle: Boolean(m[2]) };
}
export const isPageEnd = (line) => String(line).endsWith('% [sf:page-end]');
/**
 * Los saltos dentro de una página añadida: con la caja vacía valen también si no hay nada antes. Con una sola columna,
 * la siguiente es la de otra página.
 */
export function pageBreaks({ isSingle }) {
    if (isSingle) {
        const pagebreak = `${EMPTY_BOX}\\clearpage % [sf:pagebreak]`;
        return { colbreak: pagebreak, pagebreak };
    }
    return {
        colbreak: `${EMPTY_BOX}\\columnbreak % [sf:colbreak]`,
        pagebreak: `${EMPTY_BOX}\\end{multicols*}\\clearpage${COLUMNS} % [sf:pagebreak]`,
    };
}
/** Las líneas sin las páginas añadidas, con lo que lleven dentro. */
export function withoutPages(lines) {
    let isInside = false;
    return lines.filter((raw) => {
        const line = raw.trim();
        if (parsePageStart(line)) isInside = true;
        const isKept = !isInside;
        if (isPageEnd(line)) isInside = false;
        return isKept;
    });
}

// ---------------------------------------------------------------- imágenes

/**
 * Marca de una imagen insertada: archivo | ancho | alto | proporción bloqueada | recorte | dos columnas | sitio.
 * El sitio, `x`, reparte el hueco que deja a los lados: 0 a la izquierda, 0.5 (sin marca) en el centro y 1 a la derecha.
 */
export const IMAGE_RE = /% \[sf:image:([A-Za-z0-9_-]+\.(?:png|jpe?g))\|([0-9.]+)\|([0-9.]+)\|([01])(?:\|([0-9.]+),([0-9.]+),([0-9.]+),([0-9.]+))?(\|2col)?(?:\|x=([01]\.[0-9]{1,4}))?(?:\|(front|back))?\]/;
const FILL = '\\hss';
// Imagen a dos columnas: reserva su alto en su columna y se extiende sobre la otra. TeX mira al componer la página en
// qué columna ha caído
const WIDE_BEFORE = String.raw`\latelua{pdf.print("origin","q 1 0 0 1 "..(pdf.getpos()>tex.dimen.paperwidth/2 and -191.339 or 0).." 0 cm ")}\hbox to0pt{\hbox to129mm{`;
const WIDE_AFTER = String.raw`}\hss}\latelua{pdf.print("origin","Q ")}\hss`;

/** Lo que va a cada lado de una imagen en su línea LaTeX, y el final de su marca. */
function imageSides({ wide, x = 0.5, layer }) {
    const at = (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0.5).toFixed(4);
    const isCentered = at === '0.5000';
    const glue = (part) => (isCentered ? FILL : `\\hskip0pt plus${part}fil minus1fil`);
    const before = glue(at);
    const after = glue((1 - at).toFixed(4));
    // Delante del texto se pinta al final de la página, donde ya no se sabe en qué columna estaba: lo dice sfx
    const wideBefore = layer === 'front' ? WIDE_BEFORE.replace('pdf.getpos()', 'sfx') : WIDE_BEFORE;
    return { before: wide ? wideBefore + before : before, after: wide ? after + WIDE_AFTER : after, tag: `${wide ? '|2col' : ''}${isCentered ? '' : `|x=${at}`}${layer ? `|${layer}` : ''}` };
}

const LAYERS = { front: '\\sfdelante', back: '\\sfdetras' };
/** Con respecto al texto, una imagen lo divide ('') o no ocupa sitio y va delante ('front') o detrás ('back'). */
export const cleanLayer = (layer) => (Object.hasOwn(LAYERS, layer) ? layer : '');

/** Línea LaTeX de una imagen insertada. size: su ancho y su alto, y si guarda la proporción, tal como van en la marca. */
export function imageLine({ file, graphic, size, crop = '', wide, x, layer: wanted }) {
    const layer = cleanLayer(wanted);
    const { before, after, tag } = imageSides({ wide, x, layer });
    const line = `\\hbox to\\linewidth{${before}${graphic}${after}}`;
    // Las que no ocupan sitio van siempre con la línea de encima
    const body = layer ? `\\nobreak\\nointerlineskip\\noindent${LAYERS[layer]}{${line}}` : `\\nointerlineskip\\noindent\\vbox{\\kern1.2mm${line}\\kern1.2mm}`;
    return `\\par${body}\\par % [sf:image:${file}|${size}${crop}${tag}]`;
}

// ---------------------------------------------------------------- bloques de texto

const TEXT_BLOCK_RE = /% \[sf:text:([0-9.]+)((?:;[a-z]+(?:=[0-9A-F.]+)?)*)\|([^\]]*)\]/;
export const TEXT_BLOCK_MAX = 3000; // letras
/** Aspecto de un bloque recién puesto: el de los versos. Sin `color`, el de la letra. */
export const TEXT_BLOCK_STYLE = { size: 8.7, bold: false, italic: false, align: 'left', color: '', ml: 0, mr: 0, mt: 0, mb: 0 };
export const TEXT_MARGINS = ['ml', 'mr', 'mt', 'mb']; // izquierda, derecha, arriba y abajo, en mm
const TEXT_MARGIN_MAX = 100;
export const TEXT_ROOM = 11.5; // mm que tienen que quedar entre los márgenes de los lados
const TEXT_SIDES_MAX = 129 - TEXT_ROOM; // en una columna de media página, el editor pone menos
export const TEXT_SIZE = { min: 5, max: 40 }; // en puntos
export const TEXT_LEADING = 1.3; // separación entre renglones, en proporción al tamaño
const TEXT_ASCENT = 0.9908; // del borde de arriba a la primera línea base
const TEXT_ESC = {
    '\\': '\\textbackslash{}', '&': '\\&', '%': '\\%', $: '\\$', '#': '\\#', _: '\\_', '{': '\\{', '}': '\\}',
    '~': '\\textasciitilde{}', '^': '\\textasciicircum{}', '[': '{[}', // sin corchete suelto: no puede imitar una marca [sf:…]
};
// Márgenes que se estiran sin límite: todos los renglones le parecen igual de buenos a TeX, que entonces llena cada
// uno antes de pasar al siguiente. Así parte el texto donde lo parte el navegador
const TEXT_ALIGN = { left: { right: true }, center: { left: true, right: true }, right: { left: true } }; // el lado que se estira
const sideTex = (side, mm, isStretched) => (mm || isStretched ? `\\${side}skip${mm ? `${mm}mm` : '0pt'}${isStretched ? ' plus1fil' : ''}` : '');

function cleanMargins(block) {
    const margins = Object.fromEntries(TEXT_MARGINS.map((side) => [side, Math.round(Math.min(TEXT_MARGIN_MAX, Math.max(0, Number(block[side]) || 0)) * 10) / 10]));
    margins.mr = Math.min(margins.mr, Math.round((TEXT_SIDES_MAX - margins.ml) * 10) / 10);
    return margins;
}

const cleanSize = (size) => Math.round(Math.min(TEXT_SIZE.max, Math.max(TEXT_SIZE.min, Number(size) || TEXT_BLOCK_STYLE.size)) * 10) / 10;
const cleanTextStyle = (block) => ({
    ...cleanMargins(block),
    size: cleanSize(block.size),
    bold: Boolean(block.bold),
    italic: Boolean(block.italic),
    align: Object.hasOwn(TEXT_ALIGN, block.align) ? block.align : 'left',
    color: /^[0-9A-F]{6}$/.test(block.color) ? block.color : '',
});

/**
 * Una referencia a una canción dentro de un texto: `{song:<id>:<uid>:<número>|<lo que se lee delante>}`. El número es el del índice («Or. 12»), o
 * nada si la canción no está en el cantoral, y entonces no sale; composeBook() los pone al día.
 */
export const REF_RE = /\{song:([\w-]+):(\d*):([^{}|]*)(?:\|([^{}]*))?\}/g;
const cleanLabel = (text) => text.replace(/[{}|]/g, '').replace(/\s+/g, ' ').trim();
export const songRef = ({ slug, uid = '', label = '', name = '' }) => `{song:${slug}:${label ? uid : ''}:${label}${cleanLabel(name) && `|${cleanLabel(name)}`}}`;

/**
 * La dirección de una página o de un correo, completa y lista para un enlace, o '' si no vale. Los documentos pueden venir
 * de otras personas: solo salen http, https y mailto, y sin ningún signo que LaTeX pueda entender como una orden.
 */
export function linkAddress(written) {
    const text = String(written || '').trim();
    const mail = text.replace(/^mailto:/i, '');
    if (/^[\w.+-]+@[\w-]+(\.[\w-]+)*\.[a-z]{2,}$/i.test(mail)) return `mailto:${mail}`;
    const isWhole = /^https?:\/\//i.test(text);
    if (!isWhole && !/^[\p{L}\d-]+(\.[\p{L}\d-]+)*\.\p{L}{2,}(:\d+)?([/?#]|$)/u.test(text)) return '';
    if (text.length > 1000) return '';
    try {
        const url = new URL(isWhole ? text : `https://${text}`);
        if (url.username || url.password) return '';
        const href = url.href.replace(/[^\w\-.:/?#@!&()*+,;=%]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
        return /^https?:\/\/[\x21-\x7e]+$/.test(href) ? href : '';
    } catch {
        return '';
    }
}

/** Un enlace dentro de un texto: `{link:<dirección codificada>:<lo que se lee>}`. */
const LINK_RE = /\{link:([^{}:\s]+):([^{}]*)\}/g;
export const textLink = (address, label) => `{link:${encodeURIComponent(address)}:${label.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim() || shownAddress(address)}}`;
/** Una dirección como se suele escribir: sin `https://` ni `mailto:`. */
export const shownAddress = (address) => address.replace(/^(https?:\/\/|mailto:)/, '').replace(/^([^/]+)\/$/, '$1');

const readAddress = (code) => {
    try {
        return linkAddress(decodeURIComponent(code));
    } catch {
        return '';
    }
};

/**
 * Aspecto de una parte del texto, en lo que cambia respecto al de su bloque: `{style:bold;size=12;color=C0392B}` vale
 * hasta la marca siguiente, y `{style:}` vuelve al del bloque.
 */
const STYLE_RE = /\{style:([^{}]*)\}/;

function parseRunStyle(key) {
    const given = new Map(key.split(';').map((part) => part.split('=')));
    const style = {};
    for (const name of ['bold', 'italic']) if (given.has(name) || given.has(`no${name}`)) style[name] = given.has(name);
    if (Number(given.get('size')) > 0) style.size = cleanSize(given.get('size'));
    if (/^[0-9A-F]{6}$/.test(given.get('color'))) style.color = given.get('color');
    return style;
}

/** Lo contrario: un aspecto, siempre escrito igual. */
export const runStyleKey = ({ bold, italic, size, color }) => [
    bold !== undefined && (bold ? 'bold' : 'nobold'), italic !== undefined && (italic ? 'italic' : 'noitalic'), size && `size=${cleanSize(size)}`, color && `color=${color}`,
].filter(Boolean).join(';');

/** El texto en tramos del mismo aspecto: [{ text, key, style }]. `text` ya no lleva marcas de aspecto. */
export function textRuns(text) {
    const pieces = ['', ...text.split(new RegExp(STYLE_RE.source, 'g'))]; // aspecto, texto, aspecto, texto…
    const runs = [];
    for (let i = 0; i < pieces.length; i += 2) {
        const style = parseRunStyle(pieces[i]);
        if (pieces[i + 1]) runs.push({ text: pieces[i + 1], key: runStyleKey(style), style });
    }
    return runs;
}

/** El texto con sus marcas a partir de sus tramos ({ text, key }). */
export function joinRuns(runs) {
    let last = '';
    return runs.filter(({ text }) => text).map(({ text, key }) => {
        const mark = key === last ? '' : `{style:${key}}`;
        last = key;
        return mark + text;
    }).join('');
}

/** El texto en trozos, cada uno con lo que hay escrito (`raw`): { text }, { slug, uid, label, name } (canción) o { href, label } (enlace). */
export function textTokens(text) {
    const tokens = [];
    let from = 0;
    const add = (part) => { if (part.raw) tokens.push(part); };
    for (const m of text.matchAll(new RegExp(`${REF_RE.source}|${LINK_RE.source}`, 'g'))) {
        const before = text.slice(from, m.index);
        add({ raw: before, text: before });
        add(m[1] ? { raw: m[0], slug: m[1], uid: m[2], label: m[3], name: m[4] || '' } : { raw: m[0], href: readAddress(m[5]), label: m[6] });
        from = m.index + m[0].length;
    }
    add({ raw: text.slice(from), text: text.slice(from) });
    return tokens;
}

/**
 * Lo que sale en la página: { text }, { uid, label } (el número de una canción) o { href, label } (un enlace), con el
 * aspecto (`style`) de los que tienen uno propio.
 */
export const textParts = (text) => textRuns(text).flatMap(({ text: own, key, style }) => {
    const parts = partsOf(own);
    return key ? parts.map((part) => ({ ...part, style })) : parts;
});

function partsOf(text) {
    const tokens = textTokens(text);
    return tokens.flatMap((part, i) => {
        if (part.slug) return [{ text: part.name && part.label ? `${part.name} ` : part.name }, part.label ? part : { text: '' }];
        if (part.text === undefined) return part.href ? part : { text: part.label };
        const next = tokens[i + 1];
        return next?.slug && !next.label && !next.name ? { text: part.text.replace(/ $/, '') } : part; // sin número, tampoco el espacio que lo separaba
    }).filter((part) => part.text !== '');
}

/**
 * Lo que se lee en un enlace, en trozos: [{ text }]. Una dirección es una palabra larga, y solo se parte tras
 * uno de sus signos (`pieces`): así cae por el mismo sitio en la página y en el PDF.
 */
export const linkWords = (label) => label.split(/( )/).filter(Boolean).map((word) => (
    /[/@]|\..*\./.test(word) ? { pieces: word.match(/[^/@.?&=_-]*[/@.?&=_-]+|[^/@.?&=_-]+$/g) } : { text: word }));

/** La línea de un bloque de texto con los números al día. songs: Map id -> { uid, label } de las que hay en el cantoral. */
export function relabelRefs(line, songs) {
    const block = line.includes('{song:') ? parseTextLine(line) : null;
    return block ? buildTextLine({ ...block, text: block.text.replace(REF_RE, (_, slug, uid, label, name) => songRef({ slug, ...songs.get(slug), name })) }) : line;
}

/** Gris (0..1) con el que sale un color en un cantoral en blanco y negro. */
export const textGray = (hex) => Number([0.299, 0.587, 0.114].reduce((sum, w, i) => sum + w * parseInt(hex.slice(i * 2, i * 2 + 2), 16) / 255, 0).toFixed(3));

/** Línea que da a la raya del rótulo siguiente del índice el color de su apartado; sin color propio no hace falta. */
export const indexLineTex = (color) => (color ? [`\\lineaindice{${color}}`] : []);

/** Alto (mm), texto y aspecto de un bloque de texto, o null si la línea no lo es. */
export function parseTextLine(line) {
    const m = String(line || '').match(TEXT_BLOCK_RE);
    if (!(Number(m?.[1]) > 0)) return null;
    const given = Object.fromEntries(m[2].split(';').filter(Boolean).map((part) => part.split('=')));
    return {
        h: Number(m[1]),
        text: m[3].replace(/%([0-9A-F]{2})/g, (_, code) => String.fromCharCode(parseInt(code, 16))),
        ...cleanTextStyle({
            ...given, bold: 'bold' in given, italic: 'italic' in given,
            align: 'center' in given ? 'center' : 'right' in given ? 'right' : 'left',
        }),
    };
}

/** Un texto sin los signos que no puede llevar un bloque. */
export const cleanText = (text) => text.replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/\t/g, ' ').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, '');

const escText = (text) => text.replace(/[\\&%$#_{}~^[]/g, (c) => TEXT_ESC[c]).replace(/-(?=\d)/g, '\\hbox{-}'); // «13,4-7» no se parte por el guion

/** Puntal invisible con el alto de un renglón de ese tamaño, para que cada uno ocupe lo que pide su letra más grande. */
const strutTex = (size) => `\\rule[-${(size * (TEXT_LEADING - TEXT_ASCENT)).toFixed(2)}pt]{0pt}{${(size * TEXT_LEADING).toFixed(2)}pt}`;
/** Un puntal en cada palabra, o en cada parte de ella que pueda empezar renglón: con él, TeX ya no parte solo por el guion. */
const withStruts = (text, strut) => text.split(/( )/).map((word) => (word.trim() ? strut + escText(word).replace(/-(?=[^\d}-])/g, `-\\allowbreak ${strut}`) : word)).join('');
const colorTex = (color) => `\\ifdefined\\sfimagen\\color[gray]{${textGray(color)}}\\else\\color[HTML]{${color}}\\fi`; // \sfimagen solo existe en los cantorales en blanco y negro (estilo-bn.mjs)

/** Un renglón sin espacios de más, ni entre trozos de distinto aspecto. */
function trimParts(parts) {
    let isSpaced = true;
    const clean = parts.map((part) => {
        if (part.text === undefined) {
            isSpaced = false;
            return part;
        }
        const text = part.text.replace(/\s+/g, ' ').replace(isSpaced ? /^ / : /^$/, '');
        if (text) isSpaced = text.endsWith(' ');
        return { ...part, text };
    }).filter((part) => part.text !== '');
    const last = clean.at(-1);
    return last?.text ? [...clean.slice(0, -1), { ...last, text: last.text.trimEnd() }] : clean;
}

/** Texto LaTeX de un bloque que tiene partes con su propio aspecto. */
function styledBodyTex(text, block) {
    const lines = [[]];
    for (const part of textParts(text.trimEnd())) {
        if (part.text === undefined) lines.at(-1).push(part);
        else part.text.split('\n').forEach((piece, i) => {
            if (i > 0) lines.push([]);
            lines.at(-1).push({ ...part, text: piece });
        });
    }
    const isUneven = lines.flat().some(({ style }) => style?.size);
    const partTex = (part) => {
        const { size, bold, italic, color } = part.style || {};
        const strut = isUneven ? strutTex(Math.max(block.size, size || 0)) : '';
        const own = part.href ? linkTex(part, strut) : part.label ? strut + refTex(part) : isUneven ? withStruts(part.text, strut) : escText(part.text);
        if (!part.style) return own;
        const font = (size ? `\\fontsize{${size}}{${(size * TEXT_LEADING).toFixed(2)}}` : '')
            + (bold === undefined ? '' : bold ? '\\bfseries' : '\\mdseries') + (italic === undefined ? '' : italic ? '\\itshape' : '\\upshape');
        return `{${font}${font ? '\\selectfont\\spaceskip\\fontdimen2\\font\\relax' : ''}${color ? colorTex(color) : ''}{}${own}}`; // sin {}, TeX se comería un espacio al principio
    };
    const start = isUneven ? strutTex(block.size) : `\\rule{0pt}{${(block.size * TEXT_ASCENT).toFixed(2)}pt}`;
    return `${isUneven ? '\\baselineskip0pt\\lineskip0pt\\lineskiplimit0pt\\relax' : ''}${lines.map((parts) => `\\noindent${start}${trimParts(parts).map(partTex).join('')}`).join('\\par ')}`;
}

const refTex = ({ uid, label }) => `\\hyperref[c${uid}]{\\hbox{\\bfseries(${escText(label)})}}`;
const linkTex = ({ href, label }, strut = '') => `\\href{${href.replace(/[%&#]/g, '\\$&')}}{${linkWords(label)
    .map(({ text, pieces }) => (pieces ? pieces.map((piece) => `\\hbox{${strut}${escText(piece)}}`).join('\\allowbreak ') : strut ? withStruts(text, strut) : escText(text))).join('')}}`;

/**
 * Línea LaTeX de un bloque de texto: una caja del alto elegido, con el texto arriba, sin partir palabras ni cambiar
 * comillas o guiones. Lo que se escribió viaja en la marca, con los signos que confundirían a quien lee el .tex como
 * %XX; antes va su aspecto, solo lo que se haya cambiado: `;size=12;bold;center;color=C0392B`.
 */
export function buildTextLine({ h, text, ...style }) {
    if (!(h > 0) || typeof text !== 'string') return null;
    const { size, bold, italic, align, color, ...margins } = cleanTextStyle(style);
    const clean = cleanText(text).slice(0, TEXT_BLOCK_MAX);
    const tag = clean.replace(/[%[\]\\^\n]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
    const options = [
        size !== TEXT_BLOCK_STYLE.size && `size=${size}`, bold && 'bold', italic && 'italic', align !== 'left' && align, color && `color=${color}`,
        ...TEXT_MARGINS.map((side) => margins[side] && `${side}=${margins[side]}`),
    ].filter(Boolean).map((option) => `;${option}`).join('');
    const body = STYLE_RE.test(clean) ? styledBodyTex(clean, { size }) : clean.trimEnd().split('\n').map((line) => `\\noindent\\rule{0pt}{${(size * TEXT_ASCENT).toFixed(2)}pt}`
        + textParts(line.trim().replace(/\s+/g, ' ')).map((part) => (part.href ? linkTex(part) : part.label ? refTex(part) : escText(part.text))).join('')).join('\\par ');
    const paint = color ? colorTex(color) : '';
    return `\\par\\nointerlineskip\\noindent\\vbox to${h.toFixed(2)}mm{\\hsize\\linewidth\\normalfont\\fontsize{${size}}{${(size * TEXT_LEADING).toFixed(2)}}`
        + `${bold ? '\\bfseries' : ''}${italic ? '\\itshape' : ''}\\selectfont\\addfontfeature{Ligatures=TeXOff}${paint}`
        + `\\lineskiplimit-99pt\\pretolerance10000\\exhyphenpenalty0\\finalhyphendemerits0\\doublehyphendemerits0\\frenchspacing\\spaceskip\\fontdimen2\\font\\parfillskip0pt${sideTex('left', margins.ml, TEXT_ALIGN[align].left)}${sideTex('right', margins.mr, TEXT_ALIGN[align].right)}\\relax${margins.mt ? `\\kern${margins.mt}mm` : ''}${body}\\par\\vss}\\par % [sf:text:${h.toFixed(2)}${options}|${tag}]`;
}

const unescapeTex = (s) => s.replace(/\\(textbackslash|textasciitilde|textasciicircum)\{\}|\\([&%$#_{}])/g,
    (_, name, ch) => ch || { textbackslash: '\\', textasciitilde: '~', textasciicircum: '^' }[name]);

const readBookTag = (lines) => {
    const line = lines.slice(lines.indexOf('\\begin{document}')).find((l) => BOOK_RE.test(l));
    return line ? JSON.parse(line.match(BOOK_RE)[1]) : {};
};

/** Textos y opciones con los que se generó un cantoral, leídos de su propio texto; null si es de otro diseño. */
export function readOptions(tex) {
    if (!/\\(?:newcommand|NewDocumentCommand)\{\\cabeceradiscoimg\}/.test(tex)) return null;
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
    const lines = tex.slice(docStart).split('\n');
    const indexes = findIndexes(lines);
    const indices = indexes.map(({ id }) => id);
    const blocks = indices.some((id) => parseIndex(id).keys) ? readBook(lines).blocks : [];
    const tag = readBookTag(lines);
    return {
        titulo: tag.title || unescapeTex(argAfter('\\addfontfeature{LetterSpace=10}\\MakeUppercase{')) || 'Cantoral',
        edicion: unescapeTex(argAfter('\\begin{center}{\\fontseries{sb}\\selectfont\\color{navy}')),
        presentacion: argAfter('{\\centering\\itshape\\color{navy}\\large ').split('\\\\ ').map(unescapeTex).join('\n'),
        color: color ? color[1] : 'C0392B',
        indices, // en su orden
        titulosIndices: Object.fromEntries(indexes.filter(({ id, title }) => title !== autoIndexTitle(id, indices, blocks)).map(({ id, title }) => [id, title])),
        demo: tex.includes('VERSIÓN DE PRUEBA DE DISEÑO'),
    };
}

/** Los cantorales anteriores solo decían si un apartado era un disco, y eso decidía su cabecera y su numeración; al pie solo podían llevar una línea. */
const upgradeBlock = ({ disc, ...block }) => ({
    banner: disc && block.sections.length > 0 ? { image: block.sections[0], text: DISC_TEXT } : null, tracks: Boolean(disc), ...block, band: cleanBand(block.band),
});

/** Portada del cantoral: `cover`, la propia ({ file, fill }) o null; `coverStyle`, la del grupo que lleva si no la tiene. */
export function readCover(lines) {
    const { cover = null, coverStyle: style } = readBookTag(lines);
    return { cover, coverStyle: coverStyle(style).id };
}

/**
 * Estructura de un cantoral abierto. En los anteriores a las marcas se deduce de sus cabeceras: la bolsa
 * alfabética sigue a General y Oración, y cada disco a su sección.
 */
export function readBook(lines) {
    const { thumbs = true, comments = true, cover = null, coverStyle: style, version = 'usual', versions = {}, tones = {}, capos = {}, chords = true, songChords = {}, size = USUAL_LOOK.size, cols = USUAL_LOOK.cols, songLooks = {}, sheets } = readBookTag(lines);
    const blocks = [];
    let tagged = false;
    for (const raw of lines.slice(lines.indexOf('\\begin{document}'))) {
        const line = raw.trim();
        if (line.startsWith('% [sf:chords:')) break; // las hojas de acordes no son un apartado
        const tag = line.match(BLOCK_RE);
        const song = line.match(/^% \[sf:song:([^\]]+)\]/);
        if (tag) {
            tagged = true;
            blocks.push(upgradeBlock({ thumbs, ...JSON.parse(tag[1]), songs: [] }));
        } else if (song) {
            blocks[blocks.length - 1]?.songs.push(song[1]);
        } else if (!tagged) {
            const disc = line.match(/^\\cabeceradiscoimg\{(.*)\}\{portadas\/([^{}/]+)\.[a-z]+\}$/i);
            const plain = line.match(/^\\cabeceraseccion\{(.*)\}$/);
            const base = { sections: [], sort: 'manual', skip: [], thumbs, songs: [] };
            if (disc) blocks.push(upgradeBlock({ ...base, name: unescapeTex(disc[1]), sections: [disc[2]], sort: 'order', disc: true }));
            else if (plain) blocks.push({ ...base, name: unescapeTex(plain[1]) });
            else if (line.startsWith('\\clearpage\\renewcommand{\\seccionactual}{}')) blocks.push({ ...base, name: '', sections: OLD_POOL.slice(), sort: 'alpha' });
        }
    }
    return { comments, cover, coverStyle: coverStyle(style).id, blocks, version, versions, tones, capos, chords, songChords, size, cols, songLooks, sheets: cleanSheets(sheets) };
}

/** El texto sin las marcas de estructura, para saber si algo ha cambiado de verdad. */
export const withoutTags = (tex) => tex.replace(/^% \[sf:(?:book|block|index):.*\]\n/gm, '');
