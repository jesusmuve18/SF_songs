#!/usr/bin/env node
'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { buildDb, processSongBody, loadSectionsConfig, slugify, makeSlug, validateMarkup, isMarkupTagLine } = require('../scripts/build-db.js');
const { buildSalmosDb } = require('../scripts/build-salmos-db.js');

const PORT = Number(process.env.PORT) || 3456;
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_SONGS_DIR = path.join(ROOT_DIR, 'data', 'songs');
const DATA_SALMOS_DIR = path.join(ROOT_DIR, 'data', 'salmos');
const SALMOS_DB_FILE = path.join(ROOT_DIR, 'data', 'salmos-db.json');
const CANTORAL_DIR = path.join(ROOT_DIR, 'generador_cantoral');
const CANTORAL_SCRIPT = path.join(CANTORAL_DIR, 'cantoral.py');
const CANTORAL_TEX = path.join(CANTORAL_DIR, 'cantoral.tex');
const CANTORAL_PDF = path.join(CANTORAL_DIR, 'cantoral.pdf');
const CANTORAL_OFICIAL_SCRIPT = path.join(CANTORAL_DIR, 'cantoral_oficial.py');
const CANTORAL_OFICIAL_TEX = path.join(CANTORAL_DIR, 'cantoral_oficial.tex');
const CANTORAL_OFICIAL_PDF = path.join(CANTORAL_DIR, 'cantoral_oficial.pdf');
const CANTORAL_IMAGES_DIR = path.join(CANTORAL_DIR, 'imagenes');
const MAX_IMAGE_BYTES = 60 * 1024 * 1024;
const IMAGE_MARKER_RE = /% \[sf:image:([A-Za-z0-9_-]+\.(?:png|jpe?g))\|([0-9.]+)\|([0-9.]+)\|([01])(?:\|([0-9.]+),([0-9.]+),([0-9.]+),([0-9.]+))?(\|2col)?\]/;
const OFFICIAL_POOL_IDS = ['general', 'oracion'];
const OFFICIAL_ALBUM_IDS = ['dios-mio-y-todas-mis-cosas', 'que-noche-tan-grande', 'te-llena-de-vida'];
const MAX_LINE_LENGTH = 39;
process.env.SF_NODE = process.execPath; // cantoral_oficial.py llama a Node para las hojas de acordes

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

function readJsonBody(req) {
    return new Promise((resolve, reject) => {
        let raw = '';
        req.on('data', (chunk) => {
            raw += chunk;
            if (raw.length > 5 * 1024 * 1024) {
                reject(new Error('Cuerpo demasiado grande'));
                req.destroy();
            }
        });
        req.on('end', () => {
            try {
                resolve(raw ? JSON.parse(raw) : {});
            } catch {
                reject(new Error('JSON inválido'));
            }
        });
        req.on('error', reject);
    });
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
 * Guarda una imagen en generador_cantoral/imagenes/ y devuelve su nombre definitivo.
 * Nunca sobrescribe: si el nombre está ocupado por otra imagen distinta, añade un sufijo.
 */
function storeCantoralImage(rawName, data) {
    const isPng = data.length > 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isJpg = data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
    if (!isPng && !isJpg) throw new Error('El archivo no es una imagen PNG o JPG válida.');
    const ext = isPng ? '.png' : '.jpg';
    const stem = slugify(path.basename(rawName).replace(/\.[^.]*$/, '')).slice(0, 80) || 'imagen';
    fs.mkdirSync(CANTORAL_IMAGES_DIR, { recursive: true });
    for (let n = 1; ; n++) {
        const file = `${stem}${n === 1 ? '' : `-${n}`}${ext}`;
        const full = path.join(CANTORAL_IMAGES_DIR, file);
        if (!fs.existsSync(full)) {
            fs.writeFileSync(full, data);
            return file;
        }
        if (fs.readFileSync(full).equals(data)) return file;
    }
}

function findMissingCantoralImages(tex) {
    const missing = new Set();
    for (const line of tex.split('\n')) {
        const m = line.match(IMAGE_MARKER_RE);
        if (m && !fs.existsSync(path.join(CANTORAL_IMAGES_DIR, m[1]))) missing.add(m[1]);
    }
    return Array.from(missing);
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

function runExec(cmd, args, cwd, timeout = 120000) {
    return new Promise((resolve, reject) => {
        execFile(cmd, args, {
            cwd,
            timeout,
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

async function getCantoralStatus() {
    const { sections: cfgSections } = loadSectionsConfig();
    const sections = [];
    for (const s of cfgSections) {
        if (s.hidden) continue;
        const dir = path.join(DATA_SONGS_DIR, s.id);
        if (!fs.existsSync(dir)) continue;
        const count = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).length;
        if (count > 0) {
            sections.push({ id: s.id, name: s.name, count });
        }
    }

    const pdf = fs.existsSync(CANTORAL_PDF)
        ? (() => {
            const st = fs.statSync(CANTORAL_PDF);
            return { exists: true, sizeMb: (st.size / (1024 * 1024)).toFixed(2), mtime: st.mtimeMs };
        })()
        : { exists: false };

    const tex = fs.existsSync(CANTORAL_TEX)
        ? (() => {
            const st = fs.statSync(CANTORAL_TEX);
            return { exists: true, sizeKb: (st.size / 1024).toFixed(1), mtime: st.mtimeMs };
        })()
        : { exists: false };

    const hasLualatex = await checkHasLualatex();
    return { sections, pdf, tex, hasLualatex };
}

const pdfMapCache = new Map();

async function extractPdfMap(pdfPath) {
    if (!fs.existsSync(pdfPath)) return null;
    const st = fs.statSync(pdfPath);
    const cached = pdfMapCache.get(pdfPath);
    if (cached && cached.mtimeMs === st.mtimeMs) return cached.map;

    try {
        const { stdout: xml } = await runExec('pdftotext', ['-bbox', pdfPath, '-'], CANTORAL_DIR, 20000);
        const pagesRaw = xml.split('<page ');
        const totalPages = Math.max(0, pagesRaw.length - 1);
        const songAnchors = {};
        const indexAnchors = {};
        const wordRe = /<word xMin="([0-9.]+)" yMin="([0-9.]+)"[^>]*>([^<]+)<\/word>/g;

        function decodeXml(s) {
            return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
        }

        for (let p = 1; p <= totalPages; p++) {
            const chunk = pagesRaw[p];
            const byCol = [[], []];
            let m;
            wordRe.lastIndex = 0;
            while ((m = wordRe.exec(chunk)) !== null) {
                const x = parseFloat(m[1]);
                const y = parseFloat(m[2]);
                if (y < 30 || y > 560) continue;
                const w = decodeXml(m[3]);
                const c = x < 210 ? 0 : 1;
                const rows = byCol[c];
                if (!rows.length || Math.abs(y - rows[rows.length - 1].y) > 2.5) {
                    rows.push({ y, words: [w] });
                } else {
                    rows[rows.length - 1].words.push(w);
                }
            }

            const isIndexPage = p >= 3 && p <= 12 && chunk.includes('Índice') || (p >= 4 && p <= 10);
            for (let c = 0; c < 2; c++) {
                for (const row of byCol[c]) {
                    const line = row.words.join(' ').trim();
                    const mIdx = line.match(/^(D\.\d+|\d+)\.\s+(.+)$/);
                    if (mIdx) {
                        const lbl = mIdx[1];
                        const rest = mIdx[2].replace(/\s+\d+$/, '').trim();
                        const key = `${lbl}|${rest.slice(0, 14).toLowerCase()}`;
                        if (isIndexPage && p <= 10) {
                            if (!indexAnchors[key]) indexAnchors[key] = { page: p, col: c };
                        } else if (p >= 11) {
                            if (!songAnchors[key]) songAnchors[key] = { page: p, col: c };
                        }
                    }
                }
            }
        }

        const map = { totalPages, songAnchors, indexAnchors };
        pdfMapCache.set(pdfPath, { mtimeMs: st.mtimeMs, map });
        return map;
    } catch {
        return null;
    }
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

async function measureTexLines(tex) {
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

function resolveCantoralTexFile(name) {
    const base = path.basename(String(name || ''));
    if (!base || !base.endsWith('.tex') || base.includes('..')) {
        throw new Error('Nombre de archivo .tex no válido');
    }
    const full = path.join(CANTORAL_DIR, base);
    if (!full.startsWith(CANTORAL_DIR + path.sep)) {
        throw new Error('Ruta no permitida');
    }
    return { base, full, pdfPath: full.slice(0, -4) + '.pdf' };
}

function listCantoralTexFiles() {
    if (!fs.existsSync(CANTORAL_DIR)) return [];
    return fs.readdirSync(CANTORAL_DIR)
        .filter((f) => f.endsWith('.tex'))
        .sort((a, b) => {
            if (a === 'cantoral_oficial.tex') return -1;
            if (b === 'cantoral_oficial.tex') return 1;
            return a.localeCompare(b, 'es');
        })
        .map((name) => {
            const full = path.join(CANTORAL_DIR, name);
            const st = fs.statSync(full);
            const pdfPath = full.slice(0, -4) + '.pdf';
            const hasPdf = fs.existsSync(pdfPath);
            const pdfSt = hasPdf ? fs.statSync(pdfPath) : null;
            return {
                name,
                sizeKb: (st.size / 1024).toFixed(1),
                mtime: st.mtimeMs,
                pdf: hasPdf
                    ? { exists: true, sizeMb: (pdfSt.size / (1024 * 1024)).toFixed(2), mtime: pdfSt.mtimeMs }
                    : { exists: false },
            };
        });
}

async function getOfficialCantoralStatus() {
    const { sections: cfgSections } = loadSectionsConfig();
    const nameMap = Object.fromEntries(cfgSections.map((s) => [s.id, s.name]));

    let poolCount = 0;
    for (const id of OFFICIAL_POOL_IDS) {
        const dir = path.join(DATA_SONGS_DIR, id);
        if (fs.existsSync(dir)) {
            poolCount += fs.readdirSync(dir).filter((f) => f.endsWith('.json')).length;
        }
    }

    const albums = [];
    for (const id of OFFICIAL_ALBUM_IDS) {
        const dir = path.join(DATA_SONGS_DIR, id);
        if (!fs.existsSync(dir)) continue;
        const count = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).length;
        if (count > 0) albums.push({ id, name: nameMap[id] || id, count });
    }

    const pdf = fs.existsSync(CANTORAL_OFICIAL_PDF)
        ? (() => {
            const st = fs.statSync(CANTORAL_OFICIAL_PDF);
            return { exists: true, sizeMb: (st.size / (1024 * 1024)).toFixed(2), mtime: st.mtimeMs };
        })()
        : { exists: false };

    const tex = fs.existsSync(CANTORAL_OFICIAL_TEX)
        ? (() => {
            const st = fs.statSync(CANTORAL_OFICIAL_TEX);
            return { exists: true, sizeKb: (st.size / 1024).toFixed(1), mtime: st.mtimeMs };
        })()
        : { exists: false };

    const hasLualatex = await checkHasLualatex();
    return { poolCount, albums, pdf, tex, hasLualatex };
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
                const stripped = t.slice(13, -1).replace(/\{\\(?:chord|reserved|paren)font\s+/g, '').replace(/[{}]/g, '');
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
            const cantoralInfo = await getCantoralStatus();
            const songCount = cantoralInfo.sections.reduce((acc, s) => acc + s.count, 0);
            let git = { count: 0 };
            try {
                const { stdout: status } = await runGit(['status', '--short']);
                git = { count: status ? status.split('\n').filter(Boolean).length : 0 };
            } catch {
                // ignorar si no es repo git
            }
            return sendJson(res, 200, {
                songCount,
                sectionCount: cantoralInfo.sections.length,
                pdf: cantoralInfo.pdf,
                git,
            });
        }

        if (pathname === '/api/cantoral/status' && req.method === 'GET') {
            const info = await getCantoralStatus();
            return sendJson(res, 200, info);
        }

        if (pathname === '/api/cantoral/build' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const titulo = String(body.titulo || 'Cantoral').trim() || 'Cantoral';
            const edicion = String(body.edicion || '').trim();
            const presentacion = String(body.presentacion || '');
            const secciones = Array.isArray(body.secciones) ? body.secciones.map(String).filter(Boolean) : [];
            const compilePdf = body.compilePdf !== false;

            if (secciones.length === 0) {
                return sendJson(res, 400, { error: 'Debes seleccionar al menos una sección.' });
            }

            const pyArgs = [
                CANTORAL_SCRIPT,
                ROOT_DIR,
                '--salida', CANTORAL_TEX,
                '--titulo', titulo,
                '--edicion', edicion,
                '--secciones', secciones.join(','),
            ];
            if (presentacion.trim()) pyArgs.push('--presentacion', presentacion);
            if (body.incluirComentarios) pyArgs.push('--incluir-comentarios');
            if (body.demo) pyArgs.push('--demo');
            if (body.incluirIndiceAlfabetico === false) pyArgs.push('--sin-indice-alfabetico');
            if (body.incluirIndiceSecciones === false) pyArgs.push('--sin-indice-secciones');

            const logs = [];
            const t0 = Date.now();
            const pyRes = await runExec('python3', pyArgs, CANTORAL_DIR, 60000);
            logs.push(`$ python3 cantoral.py ...\n${pyRes.stdout || ''}${pyRes.stderr || ''}`.trim());

            if (compilePdf) {
                for (let pass = 1; pass <= 2; pass++) {
                    const texRes = await runExec(
                        'lualatex',
                        ['-interaction=nonstopmode', '-halt-on-error', 'cantoral.tex'],
                        CANTORAL_DIR,
                        180000
                    );
                    const tail = (texRes.stdout || '').split('\n').slice(-18).join('\n');
                    logs.push(`--- LuaLaTeX (pasada ${pass}/2) ---\n${tail}`);
                }
                for (const ext of ['.aux', '.log', '.out', '.toc']) {
                    const auxFile = path.join(CANTORAL_DIR, 'cantoral' + ext);
                    if (fs.existsSync(auxFile)) {
                        try { fs.unlinkSync(auxFile); } catch { /* noop */ }
                    }
                }
            }

            const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
            const status = await getCantoralStatus();
            return sendJson(res, 200, {
                ok: true,
                message: compilePdf
                    ? `Cantoral PDF generado correctamente en ${elapsedSec} s.`
                    : `Archivo cantoral.tex generado en ${elapsedSec} s.`,
                log: logs.join('\n\n'),
                pdf: status.pdf,
                tex: status.tex,
            });
        }

        if (pathname === '/api/cantoral/pdf' && req.method === 'GET') {
            if (!fs.existsSync(CANTORAL_PDF)) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                return res.end('cantoral.pdf no existe todavía');
            }
            return serveStaticFile(res, CANTORAL_PDF);
        }

        if (pathname === '/api/cantoral/tex' && req.method === 'GET') {
            if (!fs.existsSync(CANTORAL_TEX)) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                return res.end('cantoral.tex no existe todavía');
            }
            return serveStaticFile(res, CANTORAL_TEX);
        }

        if (pathname === '/api/cantoral-oficial/status' && req.method === 'GET') {
            const info = await getOfficialCantoralStatus();
            return sendJson(res, 200, info);
        }

        if (pathname === '/api/cantoral-oficial/build' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const titulo = String(body.titulo || 'Cantoral').trim() || 'Cantoral';
            const edicion = String(body.edicion || '').trim();
            const presentacion = String(body.presentacion || '');
            const compilePdf = body.compilePdf !== false;

            const pyArgs = [
                CANTORAL_OFICIAL_SCRIPT,
                ROOT_DIR,
                '--salida', CANTORAL_OFICIAL_TEX,
                '--titulo', titulo,
                '--edicion', edicion,
            ];
            if (body.colorAcordes) pyArgs.push('--color-acordes', String(body.colorAcordes));
            if (presentacion.trim()) pyArgs.push('--presentacion', presentacion);
            if (body.incluirComentarios) pyArgs.push('--incluir-comentarios');
            if (body.demo) pyArgs.push('--demo');
            if (body.incluirIndice === false) pyArgs.push('--sin-indice');
            pyArgs.push('--acordes', JSON.stringify(body.acordes || null));
            const defaultLayoutPath = path.join(CANTORAL_DIR, 'cantoral_oficial.layout.json');
            if (fs.existsSync(defaultLayoutPath)) {
                pyArgs.push('--layout', defaultLayoutPath);
            }

            const logs = [];
            const t0 = Date.now();
            const pyRes = await runExec('python3', pyArgs, CANTORAL_DIR, 60000);
            logs.push(`$ python3 cantoral_oficial.py ...\n${pyRes.stdout || ''}${pyRes.stderr || ''}`.trim());

            if (compilePdf) {
                for (let pass = 1; pass <= 2; pass++) {
                    const texRes = await runExec(
                        'lualatex',
                        ['-interaction=nonstopmode', '-halt-on-error', 'cantoral_oficial.tex'],
                        CANTORAL_DIR,
                        180000
                    );
                    const tail = (texRes.stdout || '').split('\n').slice(-18).join('\n');
                    logs.push(`--- LuaLaTeX (pasada ${pass}/2) ---\n${tail}`);
                }
                for (const ext of ['.aux', '.log', '.out', '.toc']) {
                    const auxFile = path.join(CANTORAL_DIR, 'cantoral_oficial' + ext);
                    if (fs.existsSync(auxFile)) {
                        try { fs.unlinkSync(auxFile); } catch { /* noop */ }
                    }
                }
            }

            const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
            const status = await getOfficialCantoralStatus();
            return sendJson(res, 200, {
                ok: true,
                message: compilePdf
                    ? `Cantoral Oficial PDF generado correctamente en ${elapsedSec} s.`
                    : `Archivo cantoral_oficial.tex generado en ${elapsedSec} s.`,
                log: logs.join('\n\n'),
                pdf: status.pdf,
                tex: status.tex,
            });
        }

        if (pathname === '/api/cantoral-oficial/pdf' && req.method === 'GET') {
            if (!fs.existsSync(CANTORAL_OFICIAL_PDF)) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                return res.end('cantoral_oficial.pdf no existe todavía');
            }
            return serveStaticFile(res, CANTORAL_OFICIAL_PDF);
        }

        if (pathname === '/api/cantoral-oficial/tex' && req.method === 'GET') {
            if (!fs.existsSync(CANTORAL_OFICIAL_TEX)) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                return res.end('cantoral_oficial.tex no existe todavía');
            }
            return serveStaticFile(res, CANTORAL_OFICIAL_TEX);
        }

        if (pathname === '/api/cantoral-editor/files' && req.method === 'GET') {
            const hasLualatex = await checkHasLualatex();
            return sendJson(res, 200, { files: listCantoralTexFiles(), hasLualatex, imageCrop: true, songEndRemoval: true, blankHeight: true, imageWide: true });
        }

        if (pathname === '/api/cantoral-editor/file' && req.method === 'GET') {
            const name = urlObj.searchParams.get('name') || '';
            const { base, full, pdfPath } = resolveCantoralTexFile(name);
            if (!fs.existsSync(full)) {
                return sendJson(res, 404, { error: `No existe el archivo ${base}` });
            }
            const content = fs.readFileSync(full, 'utf8');
            const hasPdf = fs.existsSync(pdfPath);
            const pdfSt = hasPdf ? fs.statSync(pdfPath) : null;
            const pdfMap = hasPdf ? await extractPdfMap(pdfPath) : null;
            return sendJson(res, 200, {
                name: base,
                content,
                pdfMap,
                pdf: hasPdf
                    ? { exists: true, sizeMb: (pdfSt.size / (1024 * 1024)).toFixed(2), mtime: pdfSt.mtimeMs }
                    : { exists: false },
            });
        }

        if (pathname === '/api/cantoral-editor/save' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const { base, full, pdfPath } = resolveCantoralTexFile(body.name || '');
            if (typeof body.content !== 'string') {
                return sendJson(res, 400, { error: 'Contenido LaTeX no válido.' });
            }
            const compilePdf = !!body.compilePdf;
            const missingImages = compilePdf ? findMissingCantoralImages(body.content) : [];
            if (missingImages.length > 0) {
                return sendJson(res, 400, {
                    error: `No se ha guardado ni compilado: faltan imágenes en generador_cantoral/imagenes/ (${missingImages.join(', ')}).`,
                });
            }
            fs.writeFileSync(full, body.content, 'utf8');

            // Guardar automáticamente la capa de maquetación (<stem>.layout.json)
            const stem = base.slice(0, -4);
            const layoutFile = path.join(CANTORAL_DIR, `${stem}.layout.json`);
            const layoutObj = extractLayoutFromTex(body.content);
            fs.writeFileSync(layoutFile, JSON.stringify(layoutObj, null, 2) + '\n', 'utf8');

            const logs = [];
            const t0 = Date.now();
            if (compilePdf) {
                for (let pass = 1; pass <= 2; pass++) {
                    const texRes = await runExec(
                        'lualatex',
                        ['-interaction=nonstopmode', '-halt-on-error', base],
                        CANTORAL_DIR,
                        180000
                    );
                    const tail = (texRes.stdout || '').split('\n').slice(-18).join('\n');
                    logs.push(`--- LuaLaTeX (pasada ${pass}/2) ---\n${tail}`);
                }
                for (const ext of ['.aux', '.log', '.out', '.toc']) {
                    const auxFile = path.join(CANTORAL_DIR, stem + ext);
                    if (fs.existsSync(auxFile)) {
                        try { fs.unlinkSync(auxFile); } catch { /* noop */ }
                    }
                }
            }

            const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
            const hasPdf = fs.existsSync(pdfPath);
            const pdfSt = hasPdf ? fs.statSync(pdfPath) : null;
            const pdfMap = (hasPdf && compilePdf) ? await extractPdfMap(pdfPath) : null;
            const layoutSongsCount = Object.keys(layoutObj.songs).length;
            return sendJson(res, 200, {
                ok: true,
                name: base,
                message: compilePdf
                    ? `${base} guardado (${layoutSongsCount} canciones en layout) y PDF compilado en ${elapsedSec} s.`
                    : `${base} y ${stem}.layout.json guardados correctamente.`,
                log: logs.join('\n\n'),
                pdfMap,
                pdf: hasPdf
                    ? { exists: true, sizeMb: (pdfSt.size / (1024 * 1024)).toFixed(2), mtime: pdfSt.mtimeMs }
                    : { exists: false },
            });
        }

        if (pathname === '/api/cantoral-editor/refresh-lyrics' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const { base, full, pdfPath } = resolveCantoralTexFile(body.name || '');
            const currentTex = typeof body.content === 'string'
                ? body.content
                : (fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '');
            const stem = base.slice(0, -4);
            const layoutFile = path.join(CANTORAL_DIR, `${stem}.layout.json`);
            const layoutObj = extractLayoutFromTex(currentTex);
            fs.writeFileSync(layoutFile, JSON.stringify(layoutObj, null, 2) + '\n', 'utf8');

            // Conservar color de acordes actual del .tex
            const mColor = currentTex.match(/\\definecolor\{acorde\}\{HTML\}\{([0-9A-Fa-f]{6})\}/);
            const chordHex = mColor ? mColor[1] : 'C0392B';

            const pyArgs = [
                CANTORAL_OFICIAL_SCRIPT,
                ROOT_DIR,
                '--salida', full,
                '--color-acordes', chordHex,
                '--layout', layoutFile,
            ];
            const pyRes = await runExec('python3', pyArgs, CANTORAL_DIR, 120000);
            const refreshedTex = fs.readFileSync(full, 'utf8');
            const hasPdf = fs.existsSync(pdfPath);
            const pdfSt = hasPdf ? fs.statSync(pdfPath) : null;
            return sendJson(res, 200, {
                ok: true,
                name: base,
                content: refreshedTex,
                log: (pyRes.stdout || '').trim(),
                message: (pyRes.stdout || '').trim() || 'Letras actualizadas conservando tu maquetación.',
                pdf: hasPdf
                    ? { exists: true, sizeMb: (pdfSt.size / (1024 * 1024)).toFixed(2), mtime: pdfSt.mtimeMs }
                    : { exists: false },
            });
        }

        if (pathname === '/api/cantoral-editor/pdf' && req.method === 'GET') {
            const name = urlObj.searchParams.get('name') || '';
            const { pdfPath } = resolveCantoralTexFile(name);
            if (!fs.existsSync(pdfPath)) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                return res.end('El PDF todavía no ha sido compilado.');
            }
            return serveStaticFile(res, pdfPath);
        }

        if (pathname === '/api/cantoral-editor/metrics' && req.method === 'POST') {
            const body = await readJsonBody(req);
            return sendJson(res, 200, await measureTexLines(String(body.content || '').replace(/\r\n/g, '\n')));
        }

        if (pathname === '/api/cantoral-editor/image' && req.method === 'POST') {
            const data = await readRawBody(req, MAX_IMAGE_BYTES);
            return sendJson(res, 200, { ok: true, file: storeCantoralImage(urlObj.searchParams.get('name') || '', data) });
        }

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
        if (pathname === '/cantoral') {
            return serveStaticFile(res, path.join(__dirname, 'cantoral.html'));
        }
        if (pathname === '/cantoral-oficial') {
            return serveStaticFile(res, path.join(__dirname, 'cantoral-oficial.html'));
        }
        if (pathname === '/cantoral-editor') {
            return serveStaticFile(res, path.join(__dirname, 'cantoral-editor.html'));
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
        if (pathname === '/cantoral.js') {
            return serveStaticFile(res, path.join(__dirname, 'cantoral.js'));
        }
        if (pathname === '/cantoral-oficial.js') {
            return serveStaticFile(res, path.join(__dirname, 'cantoral-oficial.js'));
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

        if (pathname === '/hojas-acordes.mjs' || pathname === '/selector-acordes.mjs') {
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

server.listen(PORT, '127.0.0.1', () => {
    console.log(`\n  Panel de Administración SF_songs activo en: http://localhost:${PORT}`);
    console.log(`    · Editor de canciones:    http://localhost:${PORT}/editor`);
    console.log(`    · Generador de cantoral:  http://localhost:${PORT}/cantoral\n`);
});
