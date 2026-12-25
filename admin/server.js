#!/usr/bin/env node
'use strict';

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { buildDb, processSongBody, loadSectionsConfig, slugify, makeSlug, validateMarkup, isMarkupTagLine } = require('../scripts/build-db.js');
const { buildSalmosDb } = require('../scripts/build-salmos-db.js');
const docs = require('./cantoral-docs.js');
const loadStructure = () => import('./estructura-cantoral.mjs'); // compartido con el navegador

const PORT = Number(process.env.PORT) || 3456;
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_SONGS_DIR = path.join(ROOT_DIR, 'data', 'songs');
const DATA_SALMOS_DIR = path.join(ROOT_DIR, 'data', 'salmos');
const SALMOS_DB_FILE = path.join(ROOT_DIR, 'data', 'salmos-db.json');
const CANTORAL_DIR = path.join(ROOT_DIR, 'generador_cantoral');
const CANTORAL_OFICIAL_SCRIPT = path.join(CANTORAL_DIR, 'cantoral_oficial.py');
const MAX_DOC_BYTES = 300 * 1024 * 1024;
const MAX_IMAGE_BYTES = 60 * 1024 * 1024;
const IMAGE_MARKER_RE = /% \[sf:image:([A-Za-z0-9_-]+\.(?:png|jpe?g))\|([0-9.]+)\|([0-9.]+)\|([01])(?:\|([0-9.]+),([0-9.]+),([0-9.]+),([0-9.]+))?(\|2col)?\]/;
const MAX_LINE_LENGTH = 39;
const OTHER_DESIGN = 'Este cantoral se hizo con el generador genérico, que ya no existe: se puede maquetar y compilar, pero para cambiar sus canciones hay que crear uno nuevo.';
process.env.SF_NODE = process.execPath; // cantoral_oficial.py llama a Node para las hojas de acordes
process.env.PYTHONDONTWRITEBYTECODE = '1'; // sin __pycache__ en generador_cantoral/
process.env.PYTHONUTF8 = '1';

const SHARED_MODULES = ['/hojas-acordes.mjs', '/estilo-bn.mjs', '/selector-acordes.mjs', '/estructura-cantoral.mjs', '/compositor-cantoral.mjs', '/tutorial-cantoral.mjs', '/tutorial-escenas.mjs'];

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.txt': 'text/plain; charset=utf-8',
    '.tex': 'text/plain; charset=utf-8',
    '.pdf': 'application/pdf',
    '.ttf': 'font/ttf',
    '.ico': 'image/x-icon',
};

let latestPreviewHtml = '<!DOCTYPE html><html><body style="font-family:sans-serif;padding:2rem;color:#666;">Empieza a escribir una canción para ver la vista previa aquí.</body></html>';

function sendJson(res, statusCode, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
    });
    res.end(body);
}

async function readJsonBody(req) {
    // Se junta en bytes: convertir a texto cada trozo por separado estropea las letras partidas (tildes, ñ)
    const raw = (await readRawBody(req, 20 * 1024 * 1024)).toString('utf8');
    try {
        return raw ? JSON.parse(raw) : {};
    } catch {
        throw new Error('JSON inválido');
    }
}

function readRawBody(req, maxBytes) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size > maxBytes) {
                reject(new Error(`El archivo supera los ${Math.round(maxBytes / (1024 * 1024))} MB`));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => resolve(Buffer.concat(chunks)));
        req.on('error', reject);
    });
}

/**
 * Guarda una imagen en la carpeta imagenes/ del documento y devuelve su nombre definitivo.
 * Nunca sobrescribe: si el nombre está ocupado por otra imagen distinta, añade un sufijo.
 */
function storeCantoralImage(docPath, rawName, data) {
    const imagesDir = path.join(docPath, 'imagenes');
    const isPng = data.length > 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isJpg = data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
    if (!isPng && !isJpg) throw new Error('El archivo no es una imagen PNG o JPG válida.');
    const ext = isPng ? '.png' : '.jpg';
    const stem = slugify(path.basename(rawName).replace(/\.[^.]*$/, '')).slice(0, 80) || 'imagen';
    fs.mkdirSync(imagesDir, { recursive: true });
    for (let n = 1; ; n++) {
        const file = `${stem}${n === 1 ? '' : `-${n}`}${ext}`;
        const full = path.join(imagesDir, file);
        if (!fs.existsSync(full)) {
            fs.writeFileSync(full, data);
            return file;
        }
        if (fs.readFileSync(full).equals(data)) return file;
    }
}

function visibleLength(line) {
    const withoutTags = line.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ');
    return Array.from(withoutTags).length;
}

function checkLineLengths(content) {
    const lines = content.replace(/\r\n/g, '\n').split('\n');
    const violations = [];
    lines.forEach((line, idx) => {
        if (isMarkupTagLine(line)) return;
        const len = visibleLength(line);
        if (len > MAX_LINE_LENGTH) {
            violations.push({ line: idx + 1, length: len });
        }
    });
    return violations;
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function getSectionDir(section) {
    const safeSection = path.basename(section);
    const full = path.join(DATA_SONGS_DIR, safeSection);
    if (!full.startsWith(DATA_SONGS_DIR + path.sep)) {
        throw new Error('Sección no válida');
    }
    return full;
}

function listSections() {
    const { defaultTags, sections } = loadSectionsConfig();
    const result = sections.map((s) => ({
        id: s.id,
        label: s.name,
        sort: s.sort,
        isTest: !!s.hidden,
    }));
    return { defaultTags, sections: result };
}

function listSongs() {
    const { sections } = listSections();
    const songs = [];

    for (const sec of sections) {
        const dir = getSectionDir(sec.id);
        if (!fs.existsSync(dir)) continue;
        const files = fs.readdirSync(dir, { withFileTypes: true })
            .filter((f) => f.isFile() && f.name.endsWith('.json'))
            .map((f) => f.name);

        const secItems = files.map((filename) => {
            const base = filename.replace(/\.json$/i, '');
            const data = JSON.parse(fs.readFileSync(path.join(dir, filename), 'utf8'));
            return {
                section: sec.id,
                sectionLabel: sec.label,
                isTest: sec.isTest,
                filename,
                base,
                title: data.title || base,
                author: data.author || '',
                order: data.order !== null && data.order !== undefined ? data.order : null,
                tags: Array.isArray(data.tags) ? data.tags : [],
            };
        });

        if (sec.sort === 'order') {
            secItems.sort((a, b) => {
                if (a.order !== null && b.order !== null && a.order !== b.order) return a.order - b.order;
                if (a.order !== null && b.order === null) return -1;
                if (a.order === null && b.order !== null) return 1;
                return a.title.localeCompare(b.title, 'es');
            });
        } else {
            secItems.sort((a, b) => a.title.localeCompare(b.title, 'es'));
        }

        songs.push(...secItems);
    }
    return songs;
}

function renderPreviewHtml({ title, author, tone: manualTone, capo, baseTranspose, tags, content }) {
    const safeTitle = (title || 'Vista previa').trim();
    const safeAuthor = (author || '').trim();
    const shift = Number(baseTranspose) || 0;
    const { html, tone } = processSongBody((content || '').replace(/\r\n/g, '\n'), shift, manualTone || '');
    const cleanCapo = String(capo || '').trim();
    const bodyHtml = cleanCapo && cleanCapo !== '0'
        ? `${html}<span id="cejilla-original">${escapeHtml(cleanCapo)}</span>`
        : html;

    return `<!DOCTYPE html>
<html lang="es" translate="no">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(safeTitle)}</title>
    <link href='https://fonts.googleapis.com/css?family=Open Sans:400,600,700' rel='stylesheet'>
    <link rel="stylesheet" href="/styles/general.css">
    <link rel="stylesheet" href="/styles/cabecera.css">
    <link rel="stylesheet" href="/styles/cancion.css">
    <script type="module" src="/javascript/modules/cancion.mjs"></script>
    <style>
        #cabecera nav, #song-topbar, #controls { display: none !important; }
        #cuerpo { padding: 18px 18px 40px 18px !important; }
        * { scrollbar-width: thin; scrollbar-color: rgba(174, 196, 219, 0.35) transparent; }
        *::-webkit-scrollbar { width: 6px; height: 6px; }
        *::-webkit-scrollbar-track { background: transparent; }
        *::-webkit-scrollbar-thumb { background: rgba(174, 196, 219, 0.3); border-radius: 999px; }
        *::-webkit-scrollbar-thumb:hover { background: rgba(174, 196, 219, 0.6); }
    </style>
</head>
<body>
    <div id="cuerpo">
        <div id="notation">europe sharp</div>
        <div id="title">${escapeHtml(safeTitle)}</div>
        <div id="artist">${escapeHtml(safeAuthor)}</div>
        <div id="info">
            <div id="tone">
                <div><b>Tono: </b><span id="original-tone" title="Seleccionar tono">${tone}</span></div>
                <div><b>Cejilla: </b><span id="capo">no</span></div>
                <div id="traspose-row" class="hidden"><b>Transpuesta: </b><span id="traspose">no</span></div>
            </div>
        </div>
        <div id="song-body" class="texto-principal">${bodyHtml}</div>
    </div>
</body>
</html>`;
}

function runGit(args) {
    return new Promise((resolve, reject) => {
        execFile('git', args, {
            cwd: ROOT_DIR,
            maxBuffer: 10 * 1024 * 1024,
        }, (err, stdout, stderr) => {
            if (err) {
                reject(new Error((stderr || stdout || err.message).trim()));
            } else {
                resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
            }
        });
    });
}

function runExec(cmd, args, cwd, timeout = 120000, env = process.env) {
    return new Promise((resolve, reject) => {
        execFile(cmd, args, {
            cwd,
            timeout,
            env,
            maxBuffer: 20 * 1024 * 1024,
        }, (err, stdout, stderr) => {
            if (err) {
                const detail = ((stdout || '') + '\n' + (stderr || '')).trim();
                const e = new Error(detail ? detail.split('\n').slice(-12).join('\n') : err.message);
                e.fullLog = detail;
                reject(e);
            } else {
                resolve({ stdout: stdout || '', stderr: stderr || '' });
            }
        });
    });
}

let cachedHasLualatex = null;
async function checkHasLualatex() {
    if (cachedHasLualatex !== null) return cachedHasLualatex;
    try {
        await runExec('lualatex', ['--version'], CANTORAL_DIR, 5000);
        cachedHasLualatex = true;
    } catch {
        cachedHasLualatex = false;
    }
    return cachedHasLualatex;
}

/** Ejecuta un script de Python; en Windows el programa suele llamarse python en vez de python3. */
async function runPython(args, timeout, extraEnv = {}) {
    const env = { ...process.env, ...extraEnv };
    for (const cmd of ['python3', 'python']) {
        try {
            await runExec(cmd, ['-c', 'import sys; sys.exit(sys.version_info[0] != 3)'], CANTORAL_DIR, 10000);
        } catch {
            continue;
        }
        return runExec(cmd, args, CANTORAL_DIR, timeout, env);
    }
    throw new Error('Hace falta Python 3 para generar el cantoral o actualizar las letras.');
}

/** Compila cantoral.tex (2 pasadas) en su carpeta. El PDF anterior solo se sustituye si todo va bien. */
async function compileCantoral(dir) {
    const logs = [];
    try {
        for (let pass = 1; pass <= 2; pass++) {
            const res = await runExec(
                'lualatex',
                ['-interaction=nonstopmode', '-halt-on-error', '-jobname=compilado', 'cantoral.tex'],
                dir,
                180000
            );
            logs.push(`--- LuaLaTeX (pasada ${pass}/2) ---\n${(res.stdout || '').split('\n').slice(-18).join('\n')}`);
        }
        fs.renameSync(path.join(dir, 'compilado.pdf'), path.join(dir, 'cantoral.pdf'));
    } finally {
        for (const ext of ['.aux', '.log', '.out', '.toc', '.pdf']) fs.rmSync(path.join(dir, `compilado${ext}`), { force: true });
    }
    return logs;
}

function fileInfo(filePath) {
    if (!fs.existsSync(filePath)) return { exists: false };
    const st = fs.statSync(filePath);
    return { exists: true, sizeMb: (st.size / (1024 * 1024)).toFixed(2), mtime: st.mtimeMs };
}

function sendCantoral(res, dir) {
    if (!fs.existsSync(path.join(dir, 'cantoral.tex'))) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Todavía no se ha generado el cantoral.');
    }
    const data = docs.packDoc(dir);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': data.length, 'Cache-Control': 'no-store' });
    return res.end(data);
}

// ---------------------------------------------------------------------------
// MEDICIÓN EXACTA DE LÍNEAS CON LUALATEX
// El editor reparte las columnas con las alturas reales que da TeX a cada línea. Se miden todas de
// una vez (unos 10 s para el cantoral entero) y se guardan en memoria: después solo se miden las nuevas.
// ---------------------------------------------------------------------------
const MEASURED_PREFIXES = ['\\cancion{', '\\lc{', '\\lt{', '\\soloacordes{', '\\comentario{'];
const MEASURED_FIXED = ['\\estrofa', '\\fincancion', '\\par\\vspace*{1.05em}'];
let texMetrics = { preamble: null, page: null, lines: new Map() };

// Vuelca los nodos TeX de cada línea: b=caja(alto,profundidad) g=glue k=kern p=penalti w=otros
const MEASURE_SETUP = String.raw`\begin{document}
\directlua{
 local f=io.open("medidas.txt","w")
 local pt=function(x) return string.format("\csstring\%.4f",x/65536) end
 f:write(pt(tex.dimen.textheight)," ",pt(tex.skip.topskip.width)," ",pt(tex.dimen.maxdepth),"\string\n")
 function sfmedir()
  local o={}
  local n=tex.box[0].list.next
  while n do
   local t=node.type(n.id)
   local s="w"
   if t=="hlist" or t=="vlist" or t=="rule" then s="b"..pt(n.height)..","..pt(n.depth)
   elseif t=="glue" then s="g"..pt(n.width)
   elseif t=="kern" then s="k"..pt(n.kern)
   elseif t=="penalty" then s="p"..n.penalty end
   o[\csstring\#o+1]=s
   n=n.next
  end
  f:write(table.concat(o," "),"\string\n")
 end
 function sfcerrar() f:close() end}
\newcommand{\sfmedir}[1]{\setbox0\vbox{\hsize61.5mm\linewidth\hsize\columnwidth\hsize\hrule height0pt\prevdepth2.5pt\relax#1\par}\directlua{sfmedir()}}
\fontsize{8.7}{9.9}\selectfont`;

// Índice: cada entrada anota, al componerse la página, dónde ha quedado (página, x e y desde abajo, en sp)
/** El estilo en blanco y negro (admin/estilo-bn.mjs) no cambia ninguna medida: sin él se aprovecha lo ya medido a color. */
const withoutBnStyle = (tex) => tex.replace(/^% \[sf:bn\]\n[\s\S]*?^% \[sf:bn-end\]\n/m, '');

const INDEX_SETUP = String.raw`\begin{document}
\directlua{sfindice=io.open("indice.txt","w")}
\newcommand{\sfpos}{\latelua{local x,y=pdf.getpos() sfindice:write(tex.count[0]," ",x," ",y,"\string\n")}}
\setcounter{page}{3}`;
const INDEX_ENTRIES = [['\\letra', 1, 0], ['\\subseccionindice', 1, 0], ['\\entradadisco', 2, 1], ['\\entrada', 3, 1]]; // orden, argumentos, cuál se ve
let indexMetrics = { source: null, result: null };

/** Posición real de cada entrada del índice: { lines, positions: [[página, x, y]] } en puntos TeX, con y desde arriba. */
async function measureIndex(fullTex, docPath) {
    const tex = withoutBnStyle(fullTex);
    const docStart = tex.indexOf('\\begin{document}');
    const start = tex.indexOf('\n\\cabeceraindice{', docStart);
    const end = tex.indexOf('\n\\end{multicols', start);
    if (docStart === -1 || start === -1 || end === -1) return null;
    const block = tex.slice(start + 1, tex.indexOf('}', end) + 1);
    const source = tex.slice(0, docStart) + block;
    if (indexMetrics.source === source) return indexMetrics.result;

    const lines = [];
    const marked = block.split('\n').map((raw) => {
        const line = raw.trim();
        const entry = INDEX_ENTRIES.find(([name]) => line.startsWith(`${name}{`));
        const args = entry && readMacroArgsSimple(line, entry[0], entry[1]);
        if (!args || args.length !== entry[1]) return raw;
        lines.push(line);
        return entry[0] + args.map((arg, i) => `{${i === entry[2] ? '\\sfpos ' : ''}${arg}}`).join('');
    });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-medidas-'));
    let result = null;
    try {
        fs.symlinkSync(path.join(docPath, 'fuentes'), path.join(dir, 'fuentes'), 'junction');
        fs.writeFileSync(path.join(dir, 'indice.tex'), [
            tex.slice(0, docStart) + INDEX_SETUP, ...marked, '\\clearpage\\directlua{sfindice:close()}\\end{document}',
        ].join('\n'), 'utf8');
        await runExec('lualatex', ['-interaction=nonstopmode', '-halt-on-error', 'indice.tex'], dir, 120000);
        const pageHeight = (210 / 25.4) * 72.27;
        const positions = fs.readFileSync(path.join(dir, 'indice.txt'), 'utf8').trim().split('\n').map((row) => {
            const [page, x, y] = row.split(' ').map(Number);
            return [page, x / 65536, pageHeight - y / 65536];
        });
        if (positions.length === lines.length) result = { lines, positions };
    } catch { /* el editor usa entonces alturas aproximadas para el índice */ } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
    indexMetrics = { source, result };
    return result;
}

async function measureTexLines(fullTex, docPath) {
    const tex = withoutBnStyle(fullTex);
    const docStart = tex.indexOf('\\begin{document}');
    if (docStart === -1) throw new Error('El documento no tiene \\begin{document}.');
    const preamble = tex.slice(0, docStart);
    const wanted = new Set(MEASURED_FIXED);
    for (const raw of tex.slice(docStart).split('\n')) {
        const line = raw.trim();
        if (MEASURED_PREFIXES.some((p) => line.startsWith(p))) wanted.add(line);
    }
    const cache = texMetrics.preamble === preamble ? texMetrics : { preamble, page: null, lines: new Map() };
    const pending = Array.from(wanted).filter((l) => !cache.lines.has(l));

    if (pending.length > 0) {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-medidas-'));
        try {
            fs.symlinkSync(path.join(docPath, 'fuentes'), path.join(dir, 'fuentes'), 'junction');
            fs.writeFileSync(path.join(dir, 'medir.tex'), [
                preamble + MEASURE_SETUP,
                ...pending.map((l) => `\\sfmedir{${l}}`),
                '\\directlua{sfcerrar()}\\end{document}',
            ].join('\n'), 'utf8');
            await runExec('lualatex', ['-interaction=nonstopmode', '-halt-on-error', 'medir.tex'], dir, 120000);
            const out = fs.readFileSync(path.join(dir, 'medidas.txt'), 'utf8').trimEnd().split('\n');
            if (out.length !== pending.length + 1) throw new Error('Medición incompleta.');
            const [textHeight, topSkip, maxDepth] = out[0].split(' ').map(Number);
            cache.page = { textHeight, topSkip, maxDepth };
            pending.forEach((l, i) => cache.lines.set(l, out[i + 1]));
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    }
    texMetrics = cache;
    return { page: cache.page, lines: Object.fromEntries(Array.from(wanted, (l) => [l, cache.lines.get(l)])) };
}

/** Canciones de este ordenador por secciones, para componer cantorales. */
function cantoralLibrary() {
    const { sections } = loadSectionsConfig();
    const songs = listSongs();
    return sections.filter((s) => !s.hidden).map(({ id, name, sort }) => ({
        id,
        name,
        sort,
        songs: songs.filter((s) => s.section === id).map(({ base, title, author, order }) => ({ slug: base, title, author, order })),
    })).filter((s) => s.songs.length > 0);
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
const cleanOptions = (o = {}) => ({
    titulo: oneLine(o.titulo) || 'Cantoral',
    edicion: oneLine(o.edicion),
    presentacion: String(o.presentacion ?? '').slice(0, 4000),
    color: /^#?[0-9A-Fa-f]{6}$/.test(o.color) ? o.color.replace('#', '') : 'C0392B',
    indice: o.indice !== false,
    demo: Boolean(o.demo),
});

/**
 * Compone el .tex de un cantoral. `dir` es la carpeta del documento, si ya existe: sus portadas y diagramas
 * tienen prioridad. `docSongs` son las canciones que conservan el texto que ya tenían.
 */
async function composeCantoral({ dir = null, book, options, layout = null, docSongs = {}, chords }) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-cantoral-'));
    try {
        const write = (name, data) => {
            const file = path.join(tmp, name);
            fs.writeFileSync(file, JSON.stringify(data), 'utf8');
            return file;
        };
        const texFile = path.join(tmp, 'cantoral.tex');
        const pyArgs = [
            CANTORAL_OFICIAL_SCRIPT, ROOT_DIR,
            '--salida', texFile,
            '--estructura', write('estructura.json', book),
            '--canciones-doc', write('canciones.json', docSongs),
            '--color-acordes', options.color,
            `--titulo=${options.titulo}`,
            `--edicion=${options.edicion}`,
            `--presentacion=${options.presentacion}`,
        ];
        if (layout) {
            // Los ajustes de una canción que se quita se van con ella
            const inBook = new Set(book.blocks.flatMap((b) => b.songs));
            const songs = Object.fromEntries(Object.entries(layout.songs).filter(([slug]) => inBook.has(slug)));
            pyArgs.push('--layout', write('layout.json', { ...layout, songs }));
        }
        if (dir) pyArgs.push('--portadas', path.join(dir, 'portadas'));
        if (chords !== undefined) pyArgs.push('--acordes', JSON.stringify(chords));
        if (!options.indice) pyArgs.push('--sin-indice');
        if (options.demo) pyArgs.push('--demo');
        const env = dir ? { SF_CHORDS: write('acordes.json', docs.mergedChords(dir)) } : {};
        const { stdout } = await runPython(pyArgs, 120000, env);
        return { tex: fs.readFileSync(texFile, 'utf8').replace(/\r\n/g, '\n'), message: (stdout || '').trim() };
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
}

/** Tamaño (mm) y número de páginas de una portada, vistos por LuaLaTeX; null si no está instalado. */
async function measureCover(file) {
    if (!await checkHasLualatex()) return null;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-portada-'));
    try {
        const name = `portada${path.extname(file)}`;
        fs.copyFileSync(file, path.join(tmp, name));
        fs.writeFileSync(path.join(tmp, 'medir.tex'), String.raw`\directlua{local i=img.scan{filename="${name}"} local f=io.open("medida.txt","w") f:write(i.width/65536," ",i.height/65536," ",i.pages or 1) f:close()}\csname @@end\endcsname`, 'utf8');
        await runExec('lualatex', ['-interaction=nonstopmode', '-halt-on-error', 'medir.tex'], tmp, 60000);
        const [w, h, pages] = fs.readFileSync(path.join(tmp, 'medida.txt'), 'utf8').split(' ').map(Number);
        const mm = (pt) => Math.round((pt / 72.27) * 254) / 10;
        return { w: mm(w), h: mm(h), pages };
    } catch {
        throw new Error('No se puede usar ese archivo como portada: está dañado o protegido con contraseña.');
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
}

/** Imagen de la primera página de un PDF, para verla en pantalla. Sin ninguno de estos programas no hay vista. */
async function renderPdfCover(file, png) {
    const attempts = [
        ['pdftoppm', ['-png', '-singlefile', '-f', '1', '-r', '200', file, png.replace(/\.png$/, '')]],
        ...['gs', 'gswin64c'].map((cmd) => [cmd, ['-dSAFER', '-dBATCH', '-dNOPAUSE', '-dLastPage=1', '-sDEVICE=png16m', '-r200', `-sOutputFile=${png}`, file]]),
        ['mutool', ['draw', '-r', '200', '-o', png, file, '1']],
    ];
    for (const [cmd, args] of attempts) {
        try {
            await runExec(cmd, args, path.dirname(file), 60000);
            if (fs.existsSync(png)) return true;
        } catch { /* se prueba con el siguiente */ }
    }
    return false;
}

/** Guarda una portada elegida por el usuario, a la espera de que la use un cantoral. */
async function storeCover(data) {
    const magic = data.subarray(0, 1024).toString('latin1');
    const ext = magic.includes('%PDF-') ? 'pdf' : magic.startsWith('\x89PNG') ? 'png' : magic.startsWith('\xff\xd8\xff') ? 'jpg' : null;
    if (!ext) throw new Error('La portada tiene que ser un PDF o una imagen PNG o JPG.');
    const file = `cubierta-${crypto.createHash('sha256').update(data).digest('hex').slice(0, 12)}.${ext}`;
    const full = path.join(docs.COVERS_DIR, file);
    fs.mkdirSync(docs.COVERS_DIR, { recursive: true });
    fs.writeFileSync(full, data);
    try {
        const size = await measureCover(full);
        const view = docs.coverView(file);
        const hasView = ext !== 'pdf' || await renderPdfCover(full, path.join(docs.COVERS_DIR, view));
        // Casi A5 (o A4, que tiene la misma proporción): se ajusta al borde para que no quede un hilo blanco
        const fill = !size || Math.abs((size.h / size.w) / (210 / 148) - 1) < 0.02;
        return { file, fill, size, view: hasView ? view : null };
    } catch (err) {
        fs.rmSync(full, { force: true });
        throw err;
    }
}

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

function readMacroArgsSimple(str, prefix, maxArgs) {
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

function normalizeLayoutHint(text) {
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
 * find_edit_target() (cantoral_oficial.py) lo recoloque bien aunque cambie la letra.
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
        const lines = song.tex.split('\n');
        const capo = (readMacroArgsSimple(lines[0], '\\cancion', 5) || [])[4];
        return [capo, ...lines.filter((l) => !l.startsWith('\\cancion{') && MEASURED_PREFIXES.some((p) => l.startsWith(p)))].join('\n');
    };
    const old = readDocSongs(before);
    return Object.entries(readDocSongs(after))
        .filter(([slug, song]) => old[slug] && text(old[slug]) !== text(song))
        .map(([, song]) => song.title);
}

function extractLayoutFromTex(texContent) {
    const lines = String(texContent || '').replace(/\r\n/g, '\n').split('\n');
    const songs = {};

    const ensureEntry = (slug) => {
        if (!songs[slug]) songs[slug] = {};
        return songs[slug];
    };

    const getMarkerOp = (t) => {
        if (t.includes('% [sf:blank]')) return 'blank';
        const mBlank = t.match(/% \[sf:blank:([0-9.]+)\]/); // alto elegido a mano, en mm
        if (mBlank) return { type: 'blank', h: Number(mBlank[1]) };
        if (t.includes('% [sf:colbreak]')) return 'colbreak';
        if (t.includes('% [sf:pagebreak]')) return 'pagebreak';
        const mImg = t.match(IMAGE_MARKER_RE);
        if (mImg) {
            return {
                type: 'image',
                file: mImg[1],
                w: Number(mImg[2]),
                h: Number(mImg[3]),
                lock: mImg[4] === '1',
                ...(mImg[5] ? { crop: mImg.slice(5, 9).map(Number) } : {}), // izquierda, arriba, derecha, abajo (0..1)
                ...(mImg[9] ? { wide: true } : {}), // ocupa las dos columnas
            };
        }
        return null;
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

    for (const rawLine of lines) {
        const t = rawLine.trim();
        if (!t) continue;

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

        if (t.startsWith('\\cabeceradiscoimg{') || t.startsWith('\\cabeceraseccion{') || t.startsWith('\\clearpage\\renewcommand{\\seccionactual}')) {
            lastFinishedSlug = null;
            currentSlug = null;
            inSong = false;
            pendingBeforeSongOps = [];
            continue;
        }

        const op = getMarkerOp(t);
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
    return { version: 1, updatedAt: new Date().toISOString(), songs, ...(mChords ? { chords: JSON.parse(mChords[1]) } : {}) };
}

function serveStaticFile(res, filePath) {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Archivo no encontrado');
        return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
    });
    fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url, `http://${req.headers.host}`);
    const pathname = decodeURIComponent(urlObj.pathname);

    try {
        if (pathname === '/api/sections' && req.method === 'GET') {
            return sendJson(res, 200, listSections());
        }

        if (pathname === '/api/songs' && req.method === 'GET') {
            return sendJson(res, 200, { songs: listSongs() });
        }

        if (pathname === '/api/song' && req.method === 'GET') {
            const section = urlObj.searchParams.get('section') || '';
            const filename = path.basename(urlObj.searchParams.get('filename') || '');
            const filePath = path.join(getSectionDir(section), filename);
            if (!fs.existsSync(filePath)) {
                return sendJson(res, 404, { error: 'Canción no encontrada' });
            }
            const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            const base = filename.replace(/\.json$/i, '');
            const content = String(data.content || '').replace(/\r\n/g, '\n');
            const reducedContent = typeof data.reducedContent === 'string' && data.reducedContent.trim()
                ? data.reducedContent.replace(/\r\n/g, '\n')
                : null;
            return sendJson(res, 200, {
                section,
                filename,
                base,
                title: data.title || base,
                author: data.author || '',
                tone: data.tone || '',
                capo: data.capo ? String(data.capo) : '',
                baseTranspose: Number(data.baseTranspose) || 0,
                order: data.order !== null && data.order !== undefined ? String(data.order) : '',
                tags: Array.isArray(data.tags) ? data.tags : [],
                content,
                reducedContent,
                defaultWebVersion: data.defaultWebVersion === 'reduced' ? 'reduced' : 'full',
                defaultCantoralVersion: data.defaultCantoralVersion === 'full' ? 'full' : 'reduced',
                chordVariants: (data.chordVariants && typeof data.chordVariants === 'object') ? data.chordVariants : {},
                violations: checkLineLengths(content),
            });
        }

        if (pathname === '/api/preview' && req.method === 'POST') {
            const body = await readJsonBody(req);
            latestPreviewHtml = renderPreviewHtml(body);
            return sendJson(res, 200, { ok: true, previewUrl: `/__preview__.html?t=${Date.now()}` });
        }

        if (pathname === '/__preview__.html' && req.method === 'GET') {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(latestPreviewHtml);
            return;
        }

        if (pathname === '/api/save' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const { title, author, tone, section, capo, baseTranspose, order, tags, content, reducedContent, defaultWebVersion, defaultCantoralVersion, chordVariants, originalSection, originalFilename } = body;

            if (!title || !title.trim()) {
                return sendJson(res, 400, { error: 'El título es obligatorio.' });
            }
            if (!section) {
                return sendJson(res, 400, { error: 'Debes seleccionar una sección.' });
            }
            if (!content || !content.trim()) {
                return sendJson(res, 400, { error: 'La letra de la canción no puede estar vacía.' });
            }

            const violations = checkLineLengths(content);
            if (violations.length > 0) {
                const linesStr = violations.map((v) => `L${v.line} (${v.length})`).join(', ');
                return sendJson(res, 400, {
                    error: `Hay líneas que superan los ${MAX_LINE_LENGTH} caracteres: ${linesStr}`,
                    violations,
                });
            }

            const markupErrors = validateMarkup(content);
            if (markupErrors.length > 0) {
                const errStr = markupErrors.map((e) => `L${e.line}: ${e.message}`).join(' | ');
                return sendJson(res, 400, {
                    error: `Error en las marcas: ${errStr}`,
                    markupErrors,
                });
            }

            const targetDir = getSectionDir(section);
            if (!fs.existsSync(targetDir)) {
                return sendJson(res, 400, { error: `La sección "${section}" no existe.` });
            }

            // Regenerar siempre el slug normalizado a partir del título y autor actuales
            const base = makeSlug(title, author);
            const filename = `${base}.json`;
            const targetPath = path.join(targetDir, filename);

            const isRenaming = originalFilename && originalSection &&
                (originalFilename !== filename || originalSection !== section);

            if ((!originalFilename || isRenaming) && fs.existsSync(targetPath)) {
                return sendJson(res, 409, {
                    error: `Ya existe una canción con archivo "${filename}" en esta sección.`,
                });
            }

            const cleanReduced = typeof reducedContent === 'string' && reducedContent.trim()
                ? reducedContent.replace(/\r\n/g, '\n').replace(/\s+$/, '')
                : null;

            if (cleanReduced) {
                const redViolations = checkLineLengths(cleanReduced);
                if (redViolations.length > 0) {
                    const linesStr = redViolations.map((v) => `L${v.line} (${v.length})`).join(', ');
                    return sendJson(res, 400, {
                        error: `Versión reducida: hay líneas que superan los ${MAX_LINE_LENGTH} caracteres: ${linesStr}`,
                        violations: redViolations,
                    });
                }
                const redMarkupErrors = validateMarkup(cleanReduced);
                if (redMarkupErrors.length > 0) {
                    const errStr = redMarkupErrors.map((e) => `L${e.line}: ${e.message}`).join(' | ');
                    return sendJson(res, 400, {
                        error: `Versión reducida (marcas): ${errStr}`,
                        markupErrors: redMarkupErrors,
                    });
                }
            }

            const cleanVariants = {};
            if (chordVariants && typeof chordVariants === 'object') {
                for (const [k, v] of Object.entries(chordVariants)) {
                    if (k && typeof v === 'string' && v.trim()) cleanVariants[k.trim()] = v.trim();
                }
            }

            const songObj = {
                title: title.trim(),
                author: (author || '').trim(),
                tone: (tone || '').trim(),
                capo: Number(capo) || 0,
                baseTranspose: Number(baseTranspose) || 0,
                order: order !== '' && order !== null && order !== undefined && !Number.isNaN(Number(order)) ? Number(order) : null,
                tags: Array.isArray(tags) ? tags.map((t) => String(t).trim()).filter(Boolean) : [],
                content: content.replace(/\r\n/g, '\n').replace(/\s+$/, ''),
                reducedContent: cleanReduced,
                ...(cleanReduced ? {
                    defaultWebVersion: defaultWebVersion === 'reduced' ? 'reduced' : 'full',
                    defaultCantoralVersion: defaultCantoralVersion === 'full' ? 'full' : 'reduced',
                } : {}),
                ...(Object.keys(cleanVariants).length > 0 ? { chordVariants: cleanVariants } : {}),
            };

            fs.writeFileSync(targetPath, JSON.stringify(songObj, null, 2) + '\n', 'utf8');

            // Si cambió el slug o la sección, borrar el archivo anterior
            if (isRenaming) {
                const oldPath = path.join(getSectionDir(originalSection), path.basename(originalFilename));
                if (fs.existsSync(oldPath) && oldPath !== targetPath) {
                    fs.unlinkSync(oldPath);
                }
            }

            const buildInfo = buildDb();
            const htmlUrl = `/cancion.html?id=${encodeURIComponent(base)}`;

            return sendJson(res, 200, {
                ok: true,
                section,
                filename,
                base,
                title: songObj.title,
                author: songObj.author,
                htmlUrl,
                message: `Canción guardada y base de datos actualizada en ${buildInfo.elapsed} ms.`,
            });
        }

        if (pathname === '/api/song' && req.method === 'DELETE') {
            const body = await readJsonBody(req);
            const section = body.section || '';
            const filename = path.basename(body.filename || '');
            const filePath = path.join(getSectionDir(section), filename);

            if (!fs.existsSync(filePath)) {
                return sendJson(res, 404, { error: 'La canción no existe.' });
            }

            fs.unlinkSync(filePath);
            buildDb();
            return sendJson(res, 200, { ok: true, message: 'Canción eliminada y base de datos actualizada.' });
        }

        if (pathname === '/api/regenerate-all' && req.method === 'POST') {
            const info = buildDb();
            return sendJson(res, 200, {
                ok: true,
                output: `Base de datos recompilada: ${info.count} canciones en ${info.sections} secciones (${info.sizeKb} KB, ${info.elapsed} ms).`,
            });
        }

        if (pathname === '/api/git/status' && req.method === 'GET') {
            const [{ stdout: status }, { stdout: branch }] = await Promise.all([
                runGit(['status', '--short']),
                runGit(['branch', '--show-current']),
            ]);
            const files = status ? status.split('\n').filter(Boolean) : [];
            return sendJson(res, 200, { branch, count: files.length, files });
        }

        if (pathname === '/api/git/push' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const message = (body.message || '').trim() || 'Actualizar canciones desde el panel';

            const { stdout: status } = await runGit(['status', '--short']);
            if (!status) {
                return sendJson(res, 200, { ok: true, message: 'No hay cambios pendientes para subir.' });
            }

            const { bumpCache } = require(path.join(ROOT_DIR, 'scripts', 'bump-cache.js'));
            bumpCache();

            await runGit(['add', '-A']);
            const commitRes = await runGit(['commit', '-m', message]);
            try { await runGit(['pull', '--rebase', '--autostash']); } catch { /* continuar si no aplica */ }
            const pushRes = await runGit(['push']);

            return sendJson(res, 200, {
                ok: true,
                message: 'Cambios subidos correctamente a GitHub.',
                output: [commitRes.stdout, pushRes.stdout, pushRes.stderr].filter(Boolean).join('\n'),
            });
        }

        if (pathname === '/api/admin/summary' && req.method === 'GET') {
            const sections = cantoralLibrary();
            const songCount = sections.reduce((acc, s) => acc + s.songs.length, 0);
            let git = { count: 0 };
            try {
                const { stdout: status } = await runGit(['status', '--short']);
                git = { count: status ? status.split('\n').filter(Boolean).length : 0 };
            } catch {
                // ignorar si no es repo git
            }
            return sendJson(res, 200, {
                songCount,
                sectionCount: sections.length,
                git,
            });
        }

        if (pathname === '/api/cantoral-editor/status' && req.method === 'GET') {
            return sendJson(res, 200, { hasLualatex: await checkHasLualatex() });
        }

        // Abre un .cgsf (o importa un .tex suelto) en una carpeta de trabajo propia
        if (pathname === '/api/cantoral-editor/open' && req.method === 'POST') {
            let parsed;
            try {
                parsed = docs.parseDoc(await readRawBody(req, MAX_DOC_BYTES));
            } catch (err) {
                return sendJson(res, 400, { error: err.message });
            }
            if (!docs.isTrusted(parsed.tex)) {
                if (urlObj.searchParams.get('confiar') !== '1') return sendJson(res, 200, { needsTrust: true });
                docs.trust(parsed.tex);
            }
            const doc = docs.createDoc(parsed, extractLayoutFromTex);
            return sendJson(res, 200, {
                id: doc.id,
                content: doc.tex,
                imported: parsed.imported,
                missing: docs.missingAssets(doc.dir, doc.tex),
            });
        }

        // Guarda el texto en la carpeta de trabajo; el archivo .cgsf se pide después con /archivo
        if (pathname === '/api/cantoral-editor/save' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const dir = docs.docDir(body.id);
            if (typeof body.content !== 'string' || !body.content.includes('\\begin{document}')) {
                return sendJson(res, 400, { error: 'Contenido LaTeX no válido.' });
            }
            const tex = body.content.replace(/\r\n/g, '\n');
            docs.writeDoc(dir, tex, extractLayoutFromTex(tex));
            docs.trust(tex);
            return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/cantoral-editor/compile' && req.method === 'POST') {
            const dir = docs.docDir((await readJsonBody(req)).id);
            const missing = docs.missingAssets(dir, fs.readFileSync(path.join(dir, 'cantoral.tex'), 'utf8'));
            if (missing.length > 0) {
                return sendJson(res, 400, { error: `Al cantoral le faltan imágenes (${missing.map((f) => path.basename(f)).join(', ')}). Quítalas o vuelve a insertarlas.` });
            }
            const t0 = Date.now();
            let logs;
            try {
                logs = await compileCantoral(dir);
            } catch (err) {
                return sendJson(res, 500, { error: 'LuaLaTeX no ha podido compilar el PDF.', log: err.fullLog || err.message });
            }
            const pdfPath = path.join(dir, 'cantoral.pdf');
            return sendJson(res, 200, {
                ok: true,
                seconds: Math.round((Date.now() - t0) / 1000),
                log: logs.join('\n\n'),
                pdf: fileInfo(pdfPath),
            });
        }

        if (pathname === '/api/cantoral-editor/archivo' && req.method === 'GET') {
            return sendCantoral(res, docs.docDir(urlObj.searchParams.get('id')));
        }

        if (pathname === '/api/cantoral-editor/library' && req.method === 'GET') {
            return sendJson(res, 200, { sections: cantoralLibrary() });
        }

        // Portada propia: se sube antes de crear el cantoral o de aplicar los cambios
        if (pathname === '/api/cantoral-editor/cover' && req.method === 'POST') {
            try {
                return sendJson(res, 200, await storeCover(await readRawBody(req, MAX_IMAGE_BYTES)));
            } catch (err) {
                return sendJson(res, 400, { error: err.message });
            }
        }
        const coverFile = pathname.match(/^\/api\/cantoral-editor\/cover\/(cubierta-[0-9a-f]+(?:-vista)?\.(?:png|jpg))$/);
        if (coverFile && req.method === 'GET') {
            return serveStaticFile(res, path.join(docs.COVERS_DIR, coverFile[1]));
        }

        // Cantoral nuevo, con la estructura elegida en «Nuevo»
        if (pathname === '/api/cantoral-editor/create' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const { normalizeBook } = await loadStructure();
            const book = normalizeBook(body.book || {});
            if (book.blocks.length === 0) return sendJson(res, 400, { error: 'Añade al menos una canción.' });
            const { tex } = await composeCantoral({ book, options: cleanOptions(body.options), chords: body.chords || null });
            const doc = docs.createDoc({ tex, files: docs.readCoverFiles(book.cover) }, extractLayoutFromTex);
            docs.trust(doc.tex); // lo acaba de hacer este ordenador
            return sendJson(res, 200, { id: doc.id, content: doc.tex, missing: docs.missingAssets(doc.dir, doc.tex) });
        }

        // Cambia los apartados, las canciones o la portada. Las canciones que siguen no tocan su letra; no guarda nada
        if (pathname === '/api/cantoral-editor/restructure' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const dir = docs.docDir(body.id);
            const currentTex = String(body.content || '').replace(/\r\n/g, '\n');
            const { normalizeBook, readOptions } = await loadStructure();
            const current = readOptions(currentTex);
            if (!current) return sendJson(res, 400, { error: OTHER_DESIGN });
            const book = normalizeBook(body.book || {});
            if (book.blocks.length === 0) return sendJson(res, 400, { error: 'El cantoral se quedaría sin canciones.' });
            docs.addCover(dir, book.cover);
            const { tex, message } = await composeCantoral({
                dir,
                book,
                options: cleanOptions({ ...current, ...body.options }),
                layout: extractLayoutFromTex(currentTex),
                docSongs: readDocSongs(currentTex),
            });
            return sendJson(res, 200, { content: docs.makePortable(tex, dir), message });
        }

        /*
         * Propone el cantoral con las letras de data/songs/; no guarda nada hasta que el editor lo acepte.
         * La primera vez informa de las canciones nuevas en las secciones que sigue (`fresh`) y de las que ya no
         * están en este ordenador (`missing`), sin tocarlas; con `decisions` hace lo que se haya elegido.
         */
        if (pathname === '/api/cantoral-editor/refresh-lyrics' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const dir = docs.docDir(body.id);
            const currentTex = String(body.content || '').replace(/\r\n/g, '\n');
            const { normalizeBook, readOptions, readBook, withoutTags } = await loadStructure();
            const options = readOptions(currentTex);
            if (!options) return sendJson(res, 400, { error: OTHER_DESIGN });

            const book = readBook(currentTex.split('\n'));
            const library = cantoralLibrary();
            const local = new Set(listSongs().map((s) => s.base));
            const docSongs = readDocSongs(currentTex);
            const layout = extractLayoutFromTex(currentTex);
            const included = new Set(book.blocks.flatMap((b) => b.songs));
            const fresh = [];
            for (const section of library) {
                const index = book.blocks.findIndex((b) => b.sections.includes(section.id));
                if (index === -1) continue;
                for (const { slug, title, author } of section.songs) {
                    if (!included.has(slug) && !book.blocks[index].skip.includes(slug)) {
                        fresh.push({ slug, title, author, section: section.name, block: index });
                    }
                }
            }
            const missing = [...included].filter((slug) => !local.has(slug)).map((slug) => ({
                slug,
                title: docSongs[slug]?.title || slug,
                author: docSongs[slug]?.author || '',
                hasLayout: Boolean(layout.songs[slug]),
            }));

            const { add = [], drop = [] } = body.decisions || {};
            if (body.decisions) {
                for (const { slug, block } of fresh) book.blocks[block][add.includes(slug) ? 'songs' : 'skip'].push(slug);
                for (const block of book.blocks) block.songs = block.songs.filter((slug) => !drop.includes(slug));
            }
            const kept = Object.fromEntries(missing.filter(({ slug }) => docSongs[slug]).map(({ slug }) => [slug, docSongs[slug]]));
            const { tex, message } = await composeCantoral({ dir, book: normalizeBook(book), options, layout, docSongs: kept });
            const content = docs.makePortable(tex, dir);
            return sendJson(res, 200, {
                content,
                message,
                fresh,
                missing,
                changed: changedSongs(currentTex, content),
                isSame: withoutTags(content) === withoutTags(currentTex),
            });
        }

        if (pathname === '/api/cantoral-editor/pdf' && req.method === 'GET') {
            return serveStaticFile(res, path.join(docs.docDir(urlObj.searchParams.get('id')), 'cantoral.pdf'));
        }

        if (pathname === '/api/cantoral-editor/metrics' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const dir = docs.docDir(body.id);
            const tex = String(body.content || '').replace(/\r\n/g, '\n');
            const [metrics, index] = await Promise.all([measureTexLines(tex, dir), measureIndex(tex, dir)]);
            return sendJson(res, 200, { ...metrics, index });
        }

        if (pathname === '/api/cantoral-editor/image' && req.method === 'POST') {
            const dir = docs.docDir(urlObj.searchParams.get('id'));
            const data = await readRawBody(req, MAX_IMAGE_BYTES);
            return sendJson(res, 200, { ok: true, file: storeCantoralImage(dir, urlObj.searchParams.get('name') || '', data) });
        }

        // Versión en blanco y negro de una portada, hecha por el editor: portadas/<nombre>-bn.png
        if (pathname === '/api/cantoral-editor/cover-bn' && req.method === 'POST') {
            const dir = docs.docDir(urlObj.searchParams.get('id'));
            const name = urlObj.searchParams.get('name') || '';
            const data = await readRawBody(req, MAX_IMAGE_BYTES);
            if (!/^[^\\/:*?"<>|\x00-\x1f]+-bn\.png$/.test(name) || data.subarray(0, 4).toString('latin1') !== '\x89PNG') {
                return sendJson(res, 400, { error: 'Portada no válida.' });
            }
            fs.mkdirSync(path.join(dir, 'portadas'), { recursive: true });
            fs.writeFileSync(path.join(dir, 'portadas', name), data);
            return sendJson(res, 200, { ok: true });
        }

        // Imágenes y portadas del documento abierto: /api/cantoral-editor/doc/<id>/imagenes/<archivo>
        const docAsset = pathname.match(/^\/api\/cantoral-editor\/doc\/([0-9a-f-]+)\/((?:imagenes|portadas)\/[^/\\]+)$/);
        if (docAsset && req.method === 'GET') {
            return serveStaticFile(res, path.join(docs.docDir(docAsset[1]), docAsset[2]));
        }

        // Tipografía del editor
        if (pathname.startsWith('/api/cantoral-editor/assets/') && req.method === 'GET') {
            const rel = decodeURIComponent(pathname.slice('/api/cantoral-editor/assets/'.length));
            const resolved = path.resolve(CANTORAL_DIR, rel);
            if (resolved.startsWith(CANTORAL_DIR + path.sep)) {
                return serveStaticFile(res, resolved);
            }
        }

        // --- API EDITOR DE SALMOS (data/salmos/*.json + data/salmos-db.json) ---
        if (pathname === '/api/salmos' && req.method === 'GET') {
            if (!fs.existsSync(SALMOS_DB_FILE)) {
                buildSalmosDb();
            }
            const db = JSON.parse(fs.readFileSync(SALMOS_DB_FILE, 'utf8'));
            return sendJson(res, 200, {
                tiempos: db.tiempos || [],
                ciclos: db.ciclos || [],
                salmos: (db.salmos || []).map((s) => ({
                    id: s.id,
                    ciclo: s.ciclo,
                    tiempo: s.tiempo,
                    dia: s.dia,
                    numero: s.numero,
                    titulo: s.titulo,
                    hasChords: s.hasChords,
                    capo: s.capo,
                    tone: s.tone,
                })),
            });
        }

        if (pathname === '/api/salmo' && req.method === 'GET') {
            const id = path.basename(urlObj.searchParams.get('id') || '').replace(/\.json$/i, '');
            if (!id) return sendJson(res, 400, { error: 'ID de salmo requerido.' });
            const filePath = path.join(DATA_SALMOS_DIR, `${id}.json`);
            if (!fs.existsSync(filePath)) return sendJson(res, 404, { error: 'Salmo no encontrado.' });
            const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            return sendJson(res, 200, { ...data, id });
        }

        if (pathname === '/api/salmo/save' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const {
                originalId, ciclo, tiempo, dia, numero, titulo, tone, capo, baseTranspose, audio, salmodia, salmo,
            } = body;
            if (!String(titulo || '').trim()) {
                return sendJson(res, 400, { error: 'El título / antífona es obligatorio.' });
            }
            if (!String(tiempo || '').trim() || !String(dia || '').trim()) {
                return sendJson(res, 400, { error: 'El tiempo y el día litúrgico son obligatorios.' });
            }

            fs.mkdirSync(DATA_SALMOS_DIR, { recursive: true });
            const cleanCiclo = String(ciclo || 'A').trim().toUpperCase();
            const cleanTiempo = String(tiempo).trim();
            const cleanDia = String(dia).trim();
            const cleanNum = String(numero || '').trim();

            let id = originalId ? path.basename(String(originalId)).replace(/\.json$/i, '') : '';
            if (!id) {
                const base = slugify(`salmo-${cleanNum || 's'}-${cleanTiempo}-${cleanDia}-${cleanCiclo}`) || `salmo-${Date.now()}`;
                id = base;
                let n = 2;
                while (fs.existsSync(path.join(DATA_SALMOS_DIR, `${id}.json`))) {
                    id = `${base}-${n++}`;
                }
            }

            const targetPath = path.join(DATA_SALMOS_DIR, `${id}.json`);
            const existing = fs.existsSync(targetPath) ? JSON.parse(fs.readFileSync(targetPath, 'utf8')) : {};
            const obj = {
                id,
                legacyId: existing.legacyId || null,
                ciclo: cleanCiclo,
                tiempo: cleanTiempo,
                dia: cleanDia,
                numero: cleanNum,
                titulo: String(titulo).trim(),
                tone: String(tone || '').trim(),
                capo: Number(capo) || 0,
                baseTranspose: Number(baseTranspose) || 0,
                audio: String(audio || existing.audio || '').trim(),
                salmodia: String(salmodia || '').replace(/\r\n/g, '\n').replace(/\s+$/, ''),
                salmo: String(salmo || '').replace(/\r\n/g, '\n').replace(/\s+$/, ''),
            };

            fs.writeFileSync(targetPath, JSON.stringify(obj, null, 2) + '\n', 'utf8');
            const buildInfo = buildSalmosDb();
            return sendJson(res, 200, {
                ok: true,
                id,
                salmo: obj,
                url: `/salmo.html?id=${encodeURIComponent(id)}`,
                message: `Salmo guardado y salmos-db.json actualizado en ${buildInfo.elapsed} ms.`,
            });
        }

        if (pathname === '/api/salmo' && req.method === 'DELETE') {
            const body = await readJsonBody(req);
            const id = path.basename(String(body.id || '')).replace(/\.json$/i, '');
            const filePath = path.join(DATA_SALMOS_DIR, `${id}.json`);
            if (!id || !fs.existsSync(filePath)) {
                return sendJson(res, 404, { error: 'Salmo no encontrado.' });
            }
            fs.unlinkSync(filePath);
            buildSalmosDb();
            return sendJson(res, 200, { ok: true, message: `Salmo "${id}" eliminado.` });
        }

        // --- API GESTOR DE ACORDES (data/chords.json) ---
        if (pathname === '/api/chords' && req.method === 'GET') {
            const chordsPath = path.join(ROOT_DIR, 'data', 'chords.json');
            if (!fs.existsSync(chordsPath)) {
                return sendJson(res, 200, { version: 1, chords: {} });
            }
            const db = JSON.parse(fs.readFileSync(chordsPath, 'utf8'));
            return sendJson(res, 200, db);
        }

        if (pathname === '/api/chords/save' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const { key, originalKey, base, variation, bass, diagrams } = body;
            const cleanKey = String(key || '').trim();
            // Nota + variación + bajo opcional, con los nombres que usa la web (C, Db… B)
            const NOTE = '(?:C|Db|D|Eb|E|F|Gb|G|Ab|A|Bb|B)';
            if (!new RegExp(`^${NOTE}(?:m|maj|min|dim|aug|sus|add|[0-9]|[+-]|M)*(?:_${NOTE})?$`).test(cleanKey)) {
                return sendJson(res, 400, { error: 'Nombre de acorde no válido.' });
            }
            if (!Array.isArray(diagrams) || diagrams.length === 0) {
                return sendJson(res, 400, { error: 'El acorde debe tener al menos un diagrama.' });
            }

            const chordsPath = path.join(ROOT_DIR, 'data', 'chords.json');
            const db = fs.existsSync(chordsPath)
                ? JSON.parse(fs.readFileSync(chordsPath, 'utf8'))
                : { version: 1, chords: {} };
            if (!db.chords) db.chords = {};

            // No pisar otro acorde al crear uno o al cambiarle el nombre
            if (cleanKey !== originalKey && db.chords[cleanKey]) {
                return sendJson(res, 409, { error: 'Ese acorde ya está en la biblioteca.' });
            }

            // Garantizar exactamente un diagrama principal
            let hasPrimary = false;
            const normDiagrams = diagrams.map((d, idx) => {
                const isPrim = Boolean(d.primary) && !hasPrimary;
                if (isPrim) hasPrimary = true;
                return {
                    id: String(d.id || `${cleanKey}_${idx + 1}`).trim(),
                    label: String(d.label || `Posición ${idx + 1}`).trim(),
                    primary: isPrim,
                    notes: Array.isArray(d.notes) ? d.notes.slice(0, 6) : ['X', 'X', 'X', 'X', 'X', 'X'],
                    fingers: Array.isArray(d.fingers) ? d.fingers.slice(0, 6) : ['X', 'X', 'X', 'X', 'X', 'X'],
                    barres: Array.isArray(d.barres) ? d.barres : [],
                };
            });
            if (!hasPrimary && normDiagrams.length > 0) normDiagrams[0].primary = true;

            if (originalKey && originalKey !== cleanKey && db.chords[originalKey]) {
                delete db.chords[originalKey];
            }

            db.chords[cleanKey] = {
                base: String(base || '').trim(),
                variation: String(variation || 'M').trim(),
                ...(bass && String(bass).trim() ? { bass: String(bass).trim() } : {}),
                diagrams: normDiagrams,
            };
            db.version = Math.floor(Date.now() / 1000);

            fs.writeFileSync(chordsPath, JSON.stringify(db, null, 2) + '\n', 'utf8');
            return sendJson(res, 200, { ok: true, key: cleanKey, entry: db.chords[cleanKey], message: `Acorde "${cleanKey}" guardado correctamente.` });
        }

        if (pathname === '/api/chords' && req.method === 'DELETE') {
            const body = await readJsonBody(req);
            const cleanKey = String(body.key || '').trim();
            const chordsPath = path.join(ROOT_DIR, 'data', 'chords.json');
            if (!fs.existsSync(chordsPath)) return sendJson(res, 404, { error: 'No existe data/chords.json' });
            const db = JSON.parse(fs.readFileSync(chordsPath, 'utf8'));
            if (!db.chords || !db.chords[cleanKey]) {
                return sendJson(res, 404, { error: `Acorde "${cleanKey}" no encontrado.` });
            }
            delete db.chords[cleanKey];
            db.version = Math.floor(Date.now() / 1000);
            fs.writeFileSync(chordsPath, JSON.stringify(db, null, 2) + '\n', 'utf8');
            return sendJson(res, 200, { ok: true, message: `Acorde "${cleanKey}" eliminado.` });
        }

        if (pathname === '/' || pathname === '/admin') {
            return serveStaticFile(res, path.join(__dirname, 'admin.html'));
        }
        if (pathname === '/editor') {
            return serveStaticFile(res, path.join(__dirname, 'index.html'));
        }
        if (pathname === '/cantorales') {
            return serveStaticFile(res, path.join(__dirname, 'cantoral-editor.html'));
        }
        // Direcciones de las tres páginas de antes
        if (['/cantoral', '/cantoral-oficial', '/cantoral-editor'].includes(pathname)) {
            res.writeHead(302, { Location: '/cantorales' });
            return res.end();
        }
        if (pathname === '/acordes-admin') {
            return serveStaticFile(res, path.join(__dirname, 'acordes-admin.html'));
        }
        if (pathname === '/salmos-admin') {
            return serveStaticFile(res, path.join(__dirname, 'salmos-admin.html'));
        }
        if (pathname === '/editor.css') {
            return serveStaticFile(res, path.join(__dirname, 'style.css'));
        }
        if (pathname === '/editor.js') {
            return serveStaticFile(res, path.join(__dirname, 'app.js'));
        }
        if (pathname === '/cantoral-editor.js') {
            return serveStaticFile(res, path.join(__dirname, 'cantoral-editor.js'));
        }
        if (pathname === '/acordes-admin.js') {
            return serveStaticFile(res, path.join(__dirname, 'acordes-admin.js'));
        }
        if (pathname === '/salmos-admin.js') {
            return serveStaticFile(res, path.join(__dirname, 'salmos-admin.js'));
        }

        if (SHARED_MODULES.includes(pathname)) {
            return serveStaticFile(res, path.join(__dirname, pathname));
        }

        const allowedPrefixes = ['/styles/', '/javascript/', '/images/', '/data/'];
        const allowedRootPages = ['/index.html', '/cancion.html', '/indice.html', '/sesiones.html', '/acordes.html', '/config.html', '/about.html', '/editar.html', '/editar-salmos.html', '/salmos.html', '/salmo.html'];
        if (allowedPrefixes.some((p) => pathname.startsWith(p)) || allowedRootPages.includes(pathname)) {
            const resolved = path.resolve(ROOT_DIR, '.' + pathname);
            if (resolved.startsWith(ROOT_DIR + path.sep)) {
                return serveStaticFile(res, resolved);
            }
        }

        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Ruta no encontrada');
    } catch (err) {
        sendJson(res, 500, { error: err.message || 'Error interno del servidor' });
    }
});

docs.cleanOldDocs();
server.listen(PORT, '127.0.0.1', () => {
    console.log(`\n  Panel de Administración SF_songs activo en: http://localhost:${PORT}`);
    console.log(`    · Editor de canciones:    http://localhost:${PORT}/editor`);
    console.log(`    · Cantorales:             http://localhost:${PORT}/cantorales\n`);
});
