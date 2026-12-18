#!/usr/bin/env node
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { buildDb, processSongBody, loadSectionsConfig, makeSlug, validateMarkup, isMarkupTagLine } = require('../scripts/build-db.js');

const PORT = Number(process.env.PORT) || 3456;
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_SONGS_DIR = path.join(ROOT_DIR, 'data', 'songs');
const OTHER_SONGS_DIR = path.join(ROOT_DIR, 'data', 'other_songs');
const MAX_LINE_LENGTH = 39;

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
    if (section === 'other_songs') return OTHER_SONGS_DIR;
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
        isTest: false,
    }));

    if (fs.existsSync(OTHER_SONGS_DIR)) {
        result.push({ id: 'other_songs', label: 'Pruebas (other_songs)', sort: 'alpha', isTest: true });
    }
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
    </style>
</head>
<body>
    <div id="cuerpo">
        <div id="notation">europe sharp</div>
        <div id="title">${escapeHtml(safeTitle)}</div>
        <div id="artist">${escapeHtml(safeAuthor)}</div>
        <div id="info">
            <div id="tone">
                <b>Tono: </b> <span id="original-tone">${tone}</span><br>
                <b>Cejilla: </b><span id="capo">no</span><br>
                <b>Transpuesta:</b> <span id="traspose">no</span>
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

function serveStaticFile(res, filePath) {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Archivo no encontrado');
        return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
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
            const { title, author, tone, section, capo, baseTranspose, order, tags, content, originalSection, originalFilename } = body;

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

            const songObj = {
                title: title.trim(),
                author: (author || '').trim(),
                tone: (tone || '').trim(),
                capo: Number(capo) || 0,
                baseTranspose: Number(baseTranspose) || 0,
                order: order !== '' && order !== null && order !== undefined && !Number.isNaN(Number(order)) ? Number(order) : null,
                tags: Array.isArray(tags) ? tags.map((t) => String(t).trim()).filter(Boolean) : [],
                content: content.replace(/\r\n/g, '\n').replace(/\s+$/, ''),
            };

            fs.writeFileSync(targetPath, JSON.stringify(songObj, null, 2) + '\n', 'utf8');

            // Si cambió el slug o la sección, borrar el archivo anterior
            if (isRenaming) {
                const oldPath = path.join(getSectionDir(originalSection), path.basename(originalFilename));
                if (fs.existsSync(oldPath) && oldPath !== targetPath) {
                    fs.unlinkSync(oldPath);
                }
            }

            let htmlUrl = null;
            let buildInfo = null;
            if (section !== 'other_songs') {
                buildInfo = buildDb();
                htmlUrl = `/cancion.html?id=${encodeURIComponent(base)}`;
            }

            return sendJson(res, 200, {
                ok: true,
                section,
                filename,
                base,
                title: songObj.title,
                author: songObj.author,
                htmlUrl,
                message: section === 'other_songs'
                    ? 'Guardado en data/other_songs (solo pruebas).'
                    : `Canción guardada y base de datos actualizada en ${buildInfo.elapsed} ms.`,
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
            if (section !== 'other_songs') {
                buildDb();
            }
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
            const pushRes = await runGit(['push']);

            return sendJson(res, 200, {
                ok: true,
                message: 'Cambios subidos correctamente a GitHub.',
                output: [commitRes.stdout, pushRes.stdout, pushRes.stderr].filter(Boolean).join('\n'),
            });
        }

        if (pathname === '/' || pathname === '/index.html') {
            return serveStaticFile(res, path.join(__dirname, 'index.html'));
        }
        if (pathname === '/editor.css') {
            return serveStaticFile(res, path.join(__dirname, 'style.css'));
        }
        if (pathname === '/editor.js') {
            return serveStaticFile(res, path.join(__dirname, 'app.js'));
        }

        const allowedPrefixes = ['/styles/', '/javascript/', '/images/', '/songs/'];
        const allowedRootPages = ['/cancion.html', '/indice.html', '/sesiones.html', '/acordes.html', '/config.html', '/about.html'];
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
    console.log(`\n  Panel de Canciones SF_songs activo en: http://localhost:${PORT}\n`);
});
