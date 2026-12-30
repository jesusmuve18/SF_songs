/**
 * Lo que en el panel hace admin/server.js, hecho en el propio navegador para la página pública (cantorales.html).
 * Los cantorales abiertos están en memoria y nada sale del ordenador de quien la usa. Las canciones, los diagramas
 * y las medidas son archivos que publica la web: data/cantoral-db.json, cantoral-salmos.json, chords.json
 * y cantoral-medidas.json.
 *
 * request(ruta, cuerpo) atiende las mismas rutas que /api/cantoral-editor/ y devuelve lo mismo.
 */
import { slugify } from '../javascript/modules/textos.mjs';
import { normalizeBook, ownImages } from './estructura-cantoral.mjs';
import { documentEntries, listAssets, mergeChords, portableTex, readEntries, readLooseTex } from './formato-cantoral.mjs';
import { composeBook, lineKey } from './generador-cantoral.mjs';
import { MEASURED_FIXED, MEASURED_PREFIXES, cleanOptions, extractLayoutFromTex, refreshLyrics, restructure } from './maquetacion-cantoral.mjs';
import { isZip, readZip, writeZip } from './zip-web.mjs';

const MAX_DOC_BYTES = 300 * 1024 * 1024;
const FONTS = ['fuentes/DMSans.ttf', 'fuentes/OFL.txt'];
const NO_IMAGE = 'data:,'; // dirección que falla siempre: el editor avisa de que falta la imagen

const docs = new Map();   // id -> { tex, files: Map(nombre -> bytes), urls: Map(nombre -> dirección) }
const covers = new Map(); // portadas propias recién elegidas: nombre -> bytes

// ---------------------------------------------------------------- archivos de la web

const siteUrl = (path) => new URL(`../${path}`, import.meta.url);
const cached = new Map();

/** Pide un archivo de la web una sola vez por visita. Si falla, la próxima vez lo vuelve a intentar. */
function fromSite(path, read) {
    if (!cached.has(path)) {
        const loading = fetch(siteUrl(path), { cache: 'no-cache' }).then((res) => {
            if (!res.ok) throw new Error('No se han podido leer los datos de la web. Comprueba la conexión y recarga la página.');
            return read(res);
        });
        loading.catch(() => cached.delete(path));
        cached.set(path, loading);
    }
    return cached.get(path);
}

const readJson = (path) => fromSite(path, (res) => res.json());
const readText = (path) => fromSite(path, (res) => res.text());
const readBytes = (path) => fromSite(path, async (res) => new Uint8Array(await res.arrayBuffer()));

/** Canciones y salmos por secciones, y las portadas de los discos. */
const readLibrary = async () => {
    const [songs, psalms] = await Promise.all([readJson('data/cantoral-db.json'), readJson('data/cantoral-salmos.json')]);
    const sections = songs.sections.map((section) => ({ ...section, cover: Object.hasOwn(songs.covers, section.id) ? `generador_cantoral/portadas/${songs.covers[section.id]}` : '' }));
    return { ...songs, sections: [...sections, ...psalms.sections] };
};
const readChords = () => readJson('data/chords.json');

// ---------------------------------------------------------------- cantorales abiertos

function getDoc(id) {
    const doc = docs.get(id);
    if (!doc) throw new Error('El editor ya no tiene abierto este cantoral. Vuelve a abrir el archivo.');
    return doc;
}

const missingAssets = (doc, tex) => listAssets(tex).filter((file) => !doc.files.has(file));

/** Añade al documento las portadas de la web que use y no traiga. */
async function addSiteCovers(doc, tex) {
    const { covers: byDisc } = await readLibrary();
    const known = new Set([...Object.values(byDisc), 'logo_portada.png'].map((file) => `portadas/${file}`));
    await Promise.all(missingAssets(doc, tex).filter((file) => known.has(file)).map(async (file) => {
        doc.files.set(file, await readBytes(`generador_cantoral/${file}`));
    }));
}

/** Añade al documento la portada y las imágenes de cabecera recién elegidas. */
function addOwnCovers(doc, book) {
    for (const file of [book.cover?.file, ...ownImages(book)]) {
        if (covers.has(file)) doc.files.set(`portadas/${file}`, covers.get(file));
    }
}

async function createDoc(rawTex, files, book = null) {
    const id = crypto.randomUUID();
    const doc = { tex: portableTex(rawTex), files, urls: new Map() };
    if (book) addOwnCovers(doc, book);
    await addSiteCovers(doc, doc.tex);
    docs.set(id, doc);
    return { id, content: doc.tex, missing: missingAssets(doc, doc.tex) };
}

const docChords = async (doc) => {
    let own = null;
    try {
        own = JSON.parse(new TextDecoder().decode(doc.files.get('acordes.json')));
    } catch { /* no trae diagramas */ }
    return mergeChords(await readChords(), own);
};

/** Compositor para un cantoral (o para uno nuevo, sin `doc`): sus portadas y diagramas tienen prioridad. */
const composeFor = (doc) => async ({ book, options, layout, docSongs, previous, sheets }) => {
    const [{ sections, covers: byDisc }, chords, preamble] = await Promise.all([
        readLibrary(), doc ? docChords(doc) : readChords(),
        readText('generador_cantoral/plantillas/preambulo.tex'),
    ]);
    if (doc) addOwnCovers(doc, book);
    const own = (section) => ['.jpg', '.jpeg', '.png'].map((ext) => `portadas/${section}${ext}`).find((file) => doc?.files.has(file));
    const { tex, applied } = composeBook({
        book, options, layout, docSongs, previous, sheets,
        library: Object.fromEntries(sections.flatMap((s) => s.songs.map((song) => [song.slug, song]))),
        diagrams: chords.chords,
        templates: { preamble },
        findCover: (section) => own(section) || (Object.hasOwn(byDisc, section) ? `portadas/${byDisc[section]}` : null),
    });
    if (doc) await addSiteCovers(doc, tex);
    return { tex, message: applied > 0 ? `${applied} ajustes de maquetación reaplicados` : '' };
};

/** Dirección para mostrar una imagen o una portada de un cantoral abierto. */
export function assetUrl(id, file) {
    const doc = docs.get(id);
    const data = doc?.files.get(file);
    if (!data) return NO_IMAGE;
    if (!doc.urls.has(file)) doc.urls.set(file, URL.createObjectURL(new Blob([data], { type: file.endsWith('.png') ? 'image/png' : 'image/jpeg' })));
    return doc.urls.get(file);
}

const setFile = (doc, file, data) => {
    URL.revokeObjectURL(doc.urls.get(file));
    doc.urls.delete(file);
    doc.files.set(file, data);
};

/** Olvida un cantoral que ya no está en pantalla. */
export function closeDoc(id) {
    for (const url of docs.get(id)?.urls.values() || []) URL.revokeObjectURL(url);
    docs.delete(id);
}

/** El .cgsf de un cantoral, tal como se guardó por última vez con «save». */
export async function packDoc(id) {
    const doc = getDoc(id);
    // La licencia se renueva: en los documentos de antes, el aviso era el de otra letra
    if (doc.tex.includes('{DMSans.ttf}')) for (const file of FONTS) if (!doc.files.has(file) || file.endsWith('OFL.txt')) doc.files.set(file, await readBytes(`generador_cantoral/${file}`));
    return writeZip(documentEntries({
        tex: doc.tex,
        layout: extractLayoutFromTex(doc.tex),
        chords: await docChords(doc),
        fonts: [...doc.files.keys()].filter((name) => name.startsWith('fuentes/')),
        getFile: (name) => doc.files.get(name) || null,
    }));
}

// ---------------------------------------------------------------- imágenes

const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
const isPng = (data) => data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47;
const isJpg = (data) => data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
const areEqual = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Guarda una imagen en imagenes/ y devuelve su nombre. Si está ocupado por otra distinta, añade un sufijo. */
function storeImage(doc, name, data) {
    if (!isPng(data) && !isJpg(data)) throw new Error('El archivo no es una imagen PNG o JPG válida.');
    const stem = slugify(name.replace(/\.[^.]*$/, '')).slice(0, 80) || 'imagen';
    for (let n = 1; ; n++) {
        const file = `${stem}${n === 1 ? '' : `-${n}`}${isPng(data) ? '.png' : '.jpg'}`;
        const current = doc.files.get(`imagenes/${file}`);
        if (!current) doc.files.set(`imagenes/${file}`, data);
        if (!current || areEqual(current, data)) return file;
    }
}

async function storeCover(blob) {
    const data = await bytesOf(blob);
    if (!isPng(data) && !isJpg(data)) throw new Error('La portada tiene que ser una imagen PNG o JPG. Si la tienes en PDF, expórtala antes como imagen.');
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    const file = `cubierta-${Array.from(hash.slice(0, 6), (b) => b.toString(16).padStart(2, '0')).join('')}.${isPng(data) ? 'png' : 'jpg'}`;
    const { width, height } = await createImageBitmap(blob);
    covers.set(file, data);
    // Casi A5: se ajusta al borde para que no quede un hilo blanco
    return { file, fill: Math.abs((height / width) / (210 / 148) - 1) < 0.02, view: file, url: URL.createObjectURL(blob) };
}

/** Medidas hechas de antemano para las líneas de este cantoral. Las que falten las estima el editor. */
async function readMetrics(tex) {
    const { page, shapes, lines: known } = await readJson('data/cantoral-medidas.json');
    const lines = {};
    const add = (line) => {
        const shape = shapes[known[lineKey(line)]];
        if (shape !== undefined) lines[line] = shape;
    };
    MEASURED_FIXED.forEach(add);
    for (const raw of tex.slice(tex.indexOf('\\begin{document}')).split('\n')) {
        const line = raw.trim();
        if (MEASURED_PREFIXES.some((prefix) => line.startsWith(prefix))) add(line);
    }
    return { page, lines, index: null };
}

// ---------------------------------------------------------------- rutas

const ROUTES = {
    status: async () => ({ hasLualatex: true }), // la página pública no compila, imprime; las medidas ya están hechas

    library: async () => ({ sections: (await readLibrary()).sections }),

    async open(_, file) {
        if (file.size > MAX_DOC_BYTES) throw new Error('El archivo es demasiado grande.');
        const data = await bytesOf(file);
        const { tex, files, imported } = isZip(data) ? readEntries(await readZip(data)) : readLooseTex(data);
        return { ...await createDoc(tex, files), imported };
    },

    async create(_, { book: wanted, options, chords }) {
        const book = normalizeBook(wanted || {});
        if (book.blocks.length === 0) throw new Error('Añade al menos una canción.');
        const { tex } = await composeFor(null)({ book, options: cleanOptions(options), sheets: chords || null });
        return createDoc(tex, new Map(), book);
    },

    restructure: (_, { id, content, book, options, chords }) => restructure({ content, book, options, sheets: chords, compose: composeFor(getDoc(id)) }),

    async 'refresh-lyrics'(_, { id, content, decisions }) {
        const { sections } = await readLibrary();
        const known = new Set(sections.flatMap((s) => s.songs.map((song) => song.slug)));
        return refreshLyrics({ content, decisions, sections, known, compose: composeFor(getDoc(id)) });
    },

    async save(_, { id, content }) {
        getDoc(id).tex = content.replace(/\r\n/g, '\n');
        return { ok: true };
    },

    metrics: (_, { content }) => readMetrics(content.replace(/\r\n/g, '\n')),

    image: async (params, blob) => ({ ok: true, file: storeImage(getDoc(params.get('id')), params.get('name') || '', await bytesOf(blob)) }),

    cover: (_, blob) => storeCover(blob),

    async 'cover-bn'(params, blob) {
        setFile(getDoc(params.get('id')), `portadas/${params.get('name')}`, await bytesOf(blob));
        return { ok: true };
    },
};

export async function request(path, body) {
    const { pathname, searchParams } = new URL(path, 'http://editor/');
    return ROUTES[pathname.slice(1)](searchParams, body);
}
