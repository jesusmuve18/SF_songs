/**
 * Formato .cgsf: un ZIP con el .tex, su maquetación, las imágenes, las portadas, las fuentes y los diagramas de
 * acordes, todo con rutas relativas. Aquí está qué lleva dentro; lo usan el panel (admin/cantoral-docs.js, que lo
 * desempaqueta en carpetas) y la página pública (admin/servidor-web.mjs, que lo tiene en memoria).
 */
const FORMAT = 'sf-cantoral';
const FORMAT_VERSION = 1;

// Lo único que se saca de un .cgsf; cualquier otra cosa que contenga se ignora
const ENTRY_RE = /^(?:cantoral\.(?:json|tex)|acordes\.json|(?:imagenes|portadas)\/[^\\/:*?"<>|\x00-\x1f]+\.(?:png|jpe?g)|portadas\/cubierta-[0-9a-f]+\.pdf|fuentes\/[A-Za-z0-9_.-]+\.(?:ttf|otf|txt))$/i;
const ASSET_RE = /\{((?:imagenes|portadas)\/[^{}\\/]+\.(?:png|jpe?g)|portadas\/cubierta-[0-9a-f]+\.pdf)\}/gi;
export const FONT_PATH_RE = /Path=[^\]\n]*?fuentes\/(?=\s*,)/g;

const README = `CANTORAL - Grupo San Francisco (Granada)

Este archivo es un ZIP con todo lo necesario para editar y compilar el cantoral.

- Para editarlo: abre el .cgsf en https://jesusmuve18.github.io/SF_songs/cantorales.html
  o con el panel de SF_songs (https://github.com/jesusmuve18/SF_songs): node admin/server.js
- Para compilarlo sin el editor: descomprímelo y ejecuta dos veces, dentro de la carpeta,
  lualatex cantoral.tex
`;

const toText = (bytes) => new TextDecoder().decode(bytes);
const toBytes = (text) => new TextEncoder().encode(text);

/** Imagen con la que se ve en pantalla una portada propia: un PDF lleva al lado su primera página en PNG. */
export const coverView = (file) => file.replace(/\.pdf$/, '-vista.png');

/** Imágenes y portadas que usa un cantoral. */
export const listAssets = (tex) => Array.from(new Set(Array.from(tex.matchAll(ASSET_RE), (m) => m[1])));

/** Deja un .tex sin rutas de ningún ordenador. */
export const portableTex = (tex) => tex
    .replace(FONT_PATH_RE, 'Path=fuentes/')
    .replace(/\{(?:[A-Za-z]:)?\/[^{}]*\/([^{}/]+\.(?:png|jpe?g))\}/gi, '{portadas/$1}');

/** Diagramas propios (los de la web o los de este ordenador) más los que solo tenga el documento. */
export const mergeChords = (local, own) => ({ ...local, chords: { ...own?.chords, ...local.chords } });

/** Archivos de un .cgsf: [{ name, data }]. getFile(nombre) da los bytes de un archivo del documento, o null. */
export function documentEntries({ tex, layout, chords, fonts, getFile }) {
    const entries = [
        { name: 'cantoral.json', data: toBytes(JSON.stringify({ format: FORMAT, version: FORMAT_VERSION }, null, 2) + '\n') },
        { name: 'LEEME.txt', data: toBytes(README) },
        { name: 'cantoral.tex', data: toBytes(tex) },
        { name: 'cantoral.layout.json', data: toBytes(JSON.stringify(layout, null, 2) + '\n') },
        { name: 'acordes.json', data: toBytes(JSON.stringify(chords)) },
    ];
    const assets = new Set(listAssets(tex).flatMap((file) => [file, coverView(file)])); // solo las que usa
    for (const name of [...fonts, ...assets]) {
        const data = getFile(name);
        if (data) entries.push({ name, data });
    }
    return entries;
}

/** Contenido de un .cgsf ya descomprimido (Map nombre -> bytes): { tex, files, imported }. */
export function readEntries(all) {
    // Si alguien lo ha vuelto a comprimir, puede venir todo dentro de una carpeta
    const manifestName = Array.from(all.keys()).find((n) => /^(?:[^/]+\/)?cantoral\.json$/.test(n));
    let manifest = null;
    try {
        manifest = JSON.parse(toText(all.get(manifestName)));
    } catch { /* se comprueba debajo */ }
    if (!manifest || manifest.format !== FORMAT) throw new Error('El archivo no es un cantoral de SF_songs.');
    if (!(manifest.version <= FORMAT_VERSION)) throw new Error('Este cantoral se hizo con una versión más nueva del editor. Actualízalo para abrirlo.');
    const prefix = manifestName.slice(0, -'cantoral.json'.length);
    const files = new Map();
    for (const [name, content] of all) {
        if (name.startsWith(prefix) && ENTRY_RE.test(name.slice(prefix.length))) files.set(name.slice(prefix.length), content);
    }
    const texFile = files.get('cantoral.tex');
    if (!texFile) throw new Error('Al archivo le falta el texto del cantoral.');
    files.delete('cantoral.tex');
    return { tex: toText(texFile).replace(/\r\n/g, '\n'), files, imported: false };
}

/** Un .tex suelto, de los de antes del .cgsf. */
export function readLooseTex(bytes) {
    const tex = toText(bytes).replace(/\r\n/g, '\n');
    if (!tex.includes('\\begin{document}')) throw new Error('El archivo no es un cantoral (.cgsf o .tex).');
    return { tex, files: new Map(), imported: true };
}
