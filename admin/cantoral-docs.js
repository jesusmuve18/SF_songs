'use strict';

// Cantorales como documentos independientes (.cgsf; el formato está en formato-cantoral.mjs). El PDF va aparte.
// Mientras se usa, cada documento está desempaquetado en su propia carpeta de trabajo, fuera del proyecto.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeZip, readZip, isZip } = require('./cantoral-zip.js');

const ROOT_DIR = path.resolve(__dirname, '..');
const GENERATOR_DIR = path.join(ROOT_DIR, 'generador_cantoral');
const CHORDS_FILE = path.join(ROOT_DIR, 'data', 'chords.json');
const KEEP_DAYS = 30;

let format = null; // formato-cantoral.mjs, compartido con el navegador; el servidor espera a `ready`
let structure = null; // estructura-cantoral.mjs, también compartido
const ready = Promise.all([import('./formato-cantoral.mjs'), import('./estructura-cantoral.mjs')]).then((modules) => { [format, structure] = modules; });

const CACHE_DIR = path.join(
    process.env.XDG_CACHE_HOME || (process.platform === 'win32' && process.env.LOCALAPPDATA) || path.join(os.homedir(), '.cache'),
    'sf_songs_cantorales'
);
const DOCS_DIR = path.join(CACHE_DIR, 'abiertos');
const COVERS_DIR = path.join(CACHE_DIR, 'portadas'); // portadas propias recién elegidas
const TRUSTED_FILE = path.join(CACHE_DIR, 'de-confianza.json');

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

/** Archivos de la portada y las cabeceras recién elegidas, para meterlos en un cantoral nuevo. */
function readCoverFiles(book) {
    const files = new Map();
    const own = [...(book.cover ? [book.cover.file, format.coverView(book.cover.file)] : []), ...structure.ownImages(book)];
    for (const name of new Set(own)) {
        const full = path.join(COVERS_DIR, name);
        if (fs.existsSync(full)) files.set(`portadas/${name}`, fs.readFileSync(full));
    }
    return files;
}

/** Añade a un cantoral abierto las imágenes recién elegidas, si no las tenía ya. */
function addCovers(dir, book) {
    for (const [name, data] of readCoverFiles(book)) {
        const to = path.join(dir, name);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        if (!fs.existsSync(to)) fs.writeFileSync(to, data);
    }
}

const missingAssets = (dir, tex) => format.listAssets(tex).filter((file) => !fs.existsSync(path.join(dir, file)));

/**
 * Deja un .tex sin rutas de ningún ordenador: fuentes, portadas e imágenes pasan a rutas relativas y
 * se copian a la carpeta del documento desde el generador (sin tocar las que el documento ya traiga).
 */
function makePortable(tex, dir) {
    const out = format.portableTex(tex);

    const copy = (from, rel) => {
        const to = path.join(dir, rel);
        if (fs.existsSync(to) || !fs.existsSync(from)) return;
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
    };
    const fontsDir = path.join(GENERATOR_DIR, 'fuentes');
    if (out.includes('{DMSans.ttf}')) { // si es de otra letra, el documento trae la suya
        fs.rmSync(path.join(dir, 'fuentes/OFL.txt'), { force: true }); // en los de antes, el aviso era el de otra letra
        for (const file of fs.readdirSync(fontsDir)) copy(path.join(fontsDir, file), `fuentes/${file}`);
    }
    for (const rel of format.listAssets(out)) {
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

/** Diagramas de este ordenador más los que solo tenga el documento (si se indica), para no perder hojas de acordes. */
const mergedChords = (dir) => format.mergeChords(readChords(CHORDS_FILE), dir ? readChords(path.join(dir, 'acordes.json')) : null);

/** Guarda el texto en la carpeta de trabajo. layout es la maquetación extraída de ese mismo texto. */
function writeDoc(dir, tex, layout) {
    fs.writeFileSync(path.join(dir, 'cantoral.tex'), tex, 'utf8');
    fs.writeFileSync(path.join(dir, 'cantoral.layout.json'), JSON.stringify(layout, null, 2) + '\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'acordes.json'), JSON.stringify(mergedChords(dir)), 'utf8');
}

/** Empaqueta la carpeta de trabajo; solo entran las imágenes que el cantoral usa. */
function packDoc(dir) {
    const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8');
    const fontsDir = path.join(dir, 'fuentes');
    return writeZip(format.documentEntries({
        tex: read('cantoral.tex'),
        layout: JSON.parse(read('cantoral.layout.json')),
        chords: JSON.parse(read('acordes.json')),
        fonts: fs.existsSync(fontsDir) ? fs.readdirSync(fontsDir).map((f) => `fuentes/${f}`) : [],
        getFile: (name) => (fs.existsSync(path.join(dir, name)) ? fs.readFileSync(path.join(dir, name)) : null),
    }));
}

/** Lee un .cgsf, o un .tex suelto de los de antes, sin escribir nada todavía. */
const parseDoc = (data) => (isZip(data) ? format.readEntries(readZip(data)) : format.readLooseTex(data));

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
    'Large MakeUppercase hyperref estiloapartado addfontfeature begin cabeceradiscoimg cabeceraindice cabeceraseccion cancion capo centering ch chbox chordfont '
    + 'chordx chpre chshift clearpage clip color columnbreak columnsep comentario coordinate draw end entrada entradadisco estrofa fill '
    + 'fincancion fontseries fontsize footnotesize hfill hspace idxnumcolw includegraphics itshape label large lc letra linewidth lt node noindent '
    + 'nointerlineskip par parenfont pdfbookmark phantomsection quad reservedfont rule seccion seccionactual selectfont setlength setthumb '
    + 'small sobreletra soloacordes subseccionindice textasciicircum textasciitilde textbackslash textbf textit textoletra '
    + 'textperiodcentered textwidth thispagestyle thumbactivefalse thumbactivetrue useasboundingbox vfill vspace fcolorbox parbox '
    + 'vbox hbox vss kern hsize normalfont lineskiplimit pretolerance rightskip leftskip parfillskip spaceskip fontdimen font frenchspacing exhyphenpenalty finalhyphendemerits doublehyphendemerits bfseries '
    + 'letracancion sfdelante sfdetras nobreak ifdefined sfimagen else fi relax hskip lineaindice allowbreak baselineskip lineskip mdseries upshape colorlet hyphenpenalty raggedright raggedleft ponercolor'
).split(' '));

const LOOK_RE = /\\begin\{multicols\*\}\{[12]\}\\letracancion\{[0-9.]+\}/; // columnas con otra letra

function trustKey(tex) {
    const pageLines = new Set();
    for (let kind = 0; kind < 8; kind++) {
        const page = { isInline: Boolean(kind & 1), isClean: Boolean(kind & 2), isSingle: Boolean(kind & 4) };
        for (const line of [...structure.pageEdges(page), ...Object.values(structure.pageBreaks(page))]) pageLines.add(line);
    }
    const at = tex.indexOf('\\begin{document}');
    const preamble = tex.slice(0, at)
        .replace(format.FONT_PATH_RE, 'Path=')
        .replace(/(\\definecolor\{acorde\}\{HTML\})\{[0-9A-Fa-f]{6}\}/, '$1');
    const strange = tex.slice(at + '\\begin{document}'.length).split('\n').filter((raw) => {
        if (pageLines.has(raw.trim().replace(LOOK_RE, () => structure.openColumns()))) return false; // las de las páginas añadidas, tal cual las escribe el editor
        const line = raw
            .replace(/\\renewcommand\{\\seccionactual\}\{[^\\{}]*\}/g, '')
            .replace(/\\\\/g, ' ')
            .replace(/\\href\{(?:https?:\/\/|mailto:)(?:[^\\{}]|\\[%&#])*\}/g, '') // un enlace a otra cosa (un archivo, un programa) sí se pregunta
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
    ready, CACHE_DIR, COVERS_DIR, readCoverFiles, addCovers, docDir, cleanOldDocs, missingAssets, makePortable, mergedChords, writeDoc, packDoc, parseDoc, createDoc, isTrusted, trust,
};
