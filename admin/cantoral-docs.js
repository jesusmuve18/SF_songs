'use strict';

// Cantorales como documentos independientes (.cgsf): un ZIP con el .tex, su maquetación, las imágenes,
// las portadas, las fuentes y los diagramas de acordes, todo con rutas relativas. El PDF va aparte.
// Mientras se usa, cada documento está desempaquetado en su propia carpeta de trabajo, fuera del proyecto.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeZip, readZip, isZip } = require('./cantoral-zip.js');

const ROOT_DIR = path.resolve(__dirname, '..');
const GENERATOR_DIR = path.join(ROOT_DIR, 'generador_cantoral');
const CHORDS_FILE = path.join(ROOT_DIR, 'data', 'chords.json');
const FORMAT = 'sf-cantoral';
const FORMAT_VERSION = 1;
const KEEP_DAYS = 30;

const CACHE_DIR = path.join(
    process.env.XDG_CACHE_HOME || (process.platform === 'win32' && process.env.LOCALAPPDATA) || path.join(os.homedir(), '.cache'),
    'sf_songs_cantorales'
);
const DOCS_DIR = path.join(CACHE_DIR, 'abiertos');
const COVERS_DIR = path.join(CACHE_DIR, 'portadas'); // portadas propias recién elegidas
const TRUSTED_FILE = path.join(CACHE_DIR, 'de-confianza.json');

// Lo único que se saca de un .cgsf; cualquier otra cosa que contenga se ignora
const ENTRY_RE = /^(?:cantoral\.(?:json|tex)|acordes\.json|(?:imagenes|portadas)\/[^\\/:*?"<>|\x00-\x1f]+\.(?:png|jpe?g)|portadas\/cubierta-[0-9a-f]+\.pdf|fuentes\/[A-Za-z0-9_.-]+\.(?:ttf|otf|txt))$/i;
const ASSET_RE = /\{((?:imagenes|portadas)\/[^{}\\/]+\.(?:png|jpe?g)|portadas\/cubierta-[0-9a-f]+\.pdf)\}/gi;
const FONT_PATH_RE = /Path=[^\]\n]*?fuentes\/(?=\s*,)/g;

const README = `CANTORAL - Grupo San Francisco (Granada)

Este archivo es un ZIP con todo lo necesario para editar y compilar el cantoral.

- Para editarlo: abre el .cgsf con el Editor de cantorales de SF_songs
  (https://github.com/jesusmuve18/SF_songs): node admin/server.js
- Para compilarlo sin el editor: descomprímelo y ejecuta dos veces, dentro de la carpeta,
  lualatex cantoral.tex
`;

function docDir(id) {
    const dir = /^[0-9a-f-]{36}$/.test(String(id)) ? path.join(DOCS_DIR, id) : '';
    if (!dir || !fs.existsSync(path.join(dir, 'cantoral.tex'))) {
        throw new Error('El editor ya no tiene abierto este cantoral. Vuelve a abrir el archivo.');
    }
    return dir;
}

/** Borra las carpetas de trabajo y las portadas sueltas que llevan un mes sin usarse. */
function cleanOldDocs() {
    const limit = Date.now() - KEEP_DAYS * 24 * 3600 * 1000;
    for (const [folder, pattern] of [[DOCS_DIR, /^[0-9a-f-]{36}$/], [COVERS_DIR, /^cubierta-/]]) {
        for (const name of fs.existsSync(folder) ? fs.readdirSync(folder) : []) {
            const full = path.join(folder, name);
            try {
                if (pattern.test(name) && fs.statSync(full).mtimeMs < limit) fs.rmSync(full, { recursive: true, force: true });
            } catch { /* se intentará la próxima vez */ }
        }
    }
}

/** Imagen con la que se ve en pantalla una portada propia: un PDF lleva al lado su primera página en PNG. */
const coverView = (file) => file.replace(/\.pdf$/, '-vista.png');

/** Archivos de una portada recién elegida, para meterlos en un cantoral nuevo. */
function readCoverFiles(cover) {
    const files = new Map();
    for (const name of cover ? new Set([cover.file, coverView(cover.file)]) : []) {
        const full = path.join(COVERS_DIR, name);
        if (fs.existsSync(full)) files.set(`portadas/${name}`, fs.readFileSync(full));
    }
    return files;
}

/** Añade a un cantoral abierto la portada recién elegida, si no la tenía ya. */
function addCover(dir, cover) {
    for (const [name, data] of readCoverFiles(cover)) {
        const to = path.join(dir, name);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        if (!fs.existsSync(to)) fs.writeFileSync(to, data);
    }
}

const listAssets = (tex) => Array.from(new Set(Array.from(tex.matchAll(ASSET_RE), (m) => m[1])));
const missingAssets = (dir, tex) => listAssets(tex).filter((file) => !fs.existsSync(path.join(dir, file)));

/**
 * Deja un .tex sin rutas de ningún ordenador: fuentes, portadas e imágenes pasan a rutas relativas y
 * se copian a la carpeta del documento desde el generador (sin tocar las que el documento ya traiga).
 */
function makePortable(tex, dir) {
    const out = tex
        .replace(FONT_PATH_RE, 'Path=fuentes/')
        .replace(/\{(?:[A-Za-z]:)?\/[^{}]*\/([^{}/]+\.(?:png|jpe?g))\}/gi, '{portadas/$1}');

    const copy = (from, rel) => {
        const to = path.join(dir, rel);
        if (fs.existsSync(to) || !fs.existsSync(from)) return;
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
    };
    const fontsDir = path.join(GENERATOR_DIR, 'fuentes');
    const family = out.includes('{DMSans.ttf}') ? 'DMSans' : 'FiraSans';
    for (const file of fs.readdirSync(fontsDir)) {
        if (file.startsWith(family) || file === 'OFL.txt') copy(path.join(fontsDir, file), `fuentes/${file}`);
    }
    for (const rel of listAssets(out)) {
        copy(path.join(GENERATOR_DIR, rel), rel);
        copy(path.join(ROOT_DIR, 'images', path.basename(rel)), rel);
    }
    return out;
}

const readChords = (file) => {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
        return { chords: {} };
    }
};

/** Diagramas de este ordenador más los que solo tenga el documento, para no perder hojas de acordes. */
function mergedChords(dir) {
    const local = readChords(CHORDS_FILE);
    const own = readChords(path.join(dir, 'acordes.json'));
    return { ...local, chords: { ...own.chords, ...local.chords } };
}

/** Guarda el texto en la carpeta de trabajo. layout es la maquetación extraída de ese mismo texto. */
function writeDoc(dir, tex, layout) {
    fs.writeFileSync(path.join(dir, 'cantoral.tex'), tex, 'utf8');
    fs.writeFileSync(path.join(dir, 'cantoral.layout.json'), JSON.stringify(layout, null, 2) + '\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'acordes.json'), JSON.stringify(mergedChords(dir)), 'utf8');
}

/** Empaqueta la carpeta de trabajo; solo entran las imágenes que el cantoral usa. */
function packDoc(dir) {
    const tex = fs.readFileSync(path.join(dir, 'cantoral.tex'), 'utf8');
    const entries = [
        { name: 'cantoral.json', data: Buffer.from(JSON.stringify({ format: FORMAT, version: FORMAT_VERSION }, null, 2) + '\n') },
        { name: 'LEEME.txt', data: Buffer.from(README) },
    ];
    const fonts = fs.existsSync(path.join(dir, 'fuentes')) ? fs.readdirSync(path.join(dir, 'fuentes')).map((f) => `fuentes/${f}`) : [];
    const assets = new Set(listAssets(tex).flatMap((file) => [file, coverView(file)]));
    for (const name of ['cantoral.tex', 'cantoral.layout.json', 'acordes.json', ...fonts, ...assets]) {
        const full = path.join(dir, name);
        if (fs.existsSync(full)) entries.push({ name, data: fs.readFileSync(full) });
    }
    return writeZip(entries);
}

/** Lee un .cgsf, o un .tex suelto de los de antes, sin escribir nada todavía. */
function parseDoc(data) {
    if (!isZip(data)) {
        const tex = data.toString('utf8').replace(/\r\n/g, '\n');
        if (!tex.includes('\\begin{document}')) throw new Error('El archivo no es un cantoral (.cgsf o .tex).');
        return { tex, files: new Map(), imported: true };
    }
    const all = readZip(data);
    // Si alguien lo ha vuelto a comprimir, puede venir todo dentro de una carpeta
    const manifestName = Array.from(all.keys()).find((n) => /^(?:[^/]+\/)?cantoral\.json$/.test(n));
    let manifest = null;
    try {
        manifest = JSON.parse(all.get(manifestName).toString('utf8'));
    } catch { /* se comprueba debajo */ }
    if (!manifest || manifest.format !== FORMAT) throw new Error('El archivo no es un cantoral de SF_songs.');
    if (!(manifest.version <= FORMAT_VERSION)) throw new Error('Este cantoral se hizo con una versión más nueva del editor. Actualiza el proyecto para abrirlo.');
    const prefix = manifestName.slice(0, -'cantoral.json'.length);
    const files = new Map();
    for (const [name, content] of all) {
        if (name.startsWith(prefix) && ENTRY_RE.test(name.slice(prefix.length))) files.set(name.slice(prefix.length), content);
    }
    const texFile = files.get('cantoral.tex');
    if (!texFile) throw new Error('Al archivo le falta el texto del cantoral.');
    files.delete('cantoral.tex');
    return { tex: texFile.toString('utf8').replace(/\r\n/g, '\n'), files, imported: false };
}

function createDoc({ tex, files }, extractLayout) {
    const id = crypto.randomUUID();
    const dir = path.join(DOCS_DIR, id);
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, content] of files) {
        const full = path.join(dir, name);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, content);
    }
    const portable = makePortable(tex, dir);
    writeDoc(dir, portable, extractLayout(portable));
    return { id, dir, tex: portable };
}

// ---------------------------------------------------------------------------
// CONFIANZA. LuaLaTeX puede leer y escribir archivos, así que un cantoral manipulado podría hacer daño al
// compilarlo. Se avisa una vez cuando su preámbulo no es conocido o su texto usa órdenes que el generador no usa.
// ---------------------------------------------------------------------------
const BODY_COMMANDS = new Set((
    'Large MakeUppercase addfontfeature begin cabeceradiscoimg cabeceraindice cabeceraseccion cancion capo centering ch chbox chordfont '
    + 'chordx chpre chshift clearpage clip color columnbreak columnsep comentario coordinate draw end entrada entradadisco estrofa fill '
    + 'fincancion fontseries fontsize footnotesize hfill hspace includegraphics itshape label large lc letra linewidth lt node noindent '
    + 'nointerlineskip par parenfont pdfbookmark phantomsection quad reservedfont rule seccion seccionactual selectfont setlength setthumb '
    + 'small sobreletra soloacordes subseccionindice textasciicircum textasciitilde textbackslash textbf textit textoletra '
    + 'textperiodcentered textwidth thispagestyle thumbactivefalse thumbactivetrue useasboundingbox vfill vspace fcolorbox parbox'
).split(' '));

function trustKey(tex) {
    const at = tex.indexOf('\\begin{document}');
    const preamble = tex.slice(0, at)
        .replace(FONT_PATH_RE, 'Path=')
        .replace(/(\\definecolor\{acorde\}\{HTML\})\{[0-9A-Fa-f]{6}\}/, '$1');
    const strange = tex.slice(at + '\\begin{document}'.length).split('\n').filter((raw) => {
        const line = raw
            .replace(/\\renewcommand\{\\seccionactual\}\{[^\\{}]*\}/g, '')
            .replace(/\\\\/g, ' ')
            .replace(/\\(?:begin|end)\{(?:center|document|scope|tikzpicture|multicols\*?)\}/g, '');
        return line.includes('^^') || /\\(?:begin|end)(?![A-Za-z@])/.test(line)
            || Array.from(line.matchAll(/\\([A-Za-z@]+)/g)).some((m) => !BODY_COMMANDS.has(m[1]));
    });
    return crypto.createHash('sha256').update([preamble, ...strange].join('\n')).digest('hex');
}

const readTrusted = () => {
    try {
        return JSON.parse(fs.readFileSync(TRUSTED_FILE, 'utf8'));
    } catch {
        return [];
    }
};

const isTrusted = (tex) => readTrusted().includes(trustKey(tex));

function trust(tex) {
    const keys = readTrusted();
    const key = trustKey(tex);
    if (keys.includes(key)) return;
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(TRUSTED_FILE, JSON.stringify([...keys, key].slice(-500)), 'utf8');
}

module.exports = {
    CACHE_DIR, COVERS_DIR, coverView, readCoverFiles, addCover, docDir, cleanOldDocs, missingAssets, makePortable, mergedChords, writeDoc, packDoc, parseDoc, createDoc, isTrusted, trust,
};
