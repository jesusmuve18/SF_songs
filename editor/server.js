#!/usr/bin/env node
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync, execFile } = require('child_process');

const PORT = Number(process.env.PORT) || 3456;
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_SONGS_DIR = path.join(ROOT_DIR, 'data', 'songs');
const OTHER_SONGS_DIR = path.join(ROOT_DIR, 'data', 'other_songs');
const OUT_HTML_DIR = path.join(ROOT_DIR, 'songs');
const CPP_OUT_DIR = path.join(ROOT_DIR, 'cpp', 'out');
const CPP_PROCESS = path.join(ROOT_DIR, 'cpp', 'process');
const CPP_PLANTILLA = path.join(ROOT_DIR, 'cpp', 'hacer_plantilla');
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
        if (line.includes('id="cejilla-original"') || line.includes('id=cejilla-original')) {
            return;
        }
        const len = visibleLength(line);
        if (len > MAX_LINE_LENGTH) {
            violations.push({ line: idx + 1, length: len });
        }
    });
    return violations;
}

function parseFilename(filename) {
    const base = filename.replace(/\.dat$/i, '');
    const dashIndex = base.indexOf('-');
    if (dashIndex !== -1) {
        return {
            base,
            title: base.slice(0, dashIndex).replace(/_/g, ' '),
            author: base.slice(dashIndex + 1).replace(/_/g, ' '),
        };
    }
    return {
        base,
        title: base.replace(/_/g, ' '),
        author: '',
    };
}

function buildFilename(title, author) {
    const cleanTitle = title.trim().replace(/\s+/g, '_').replace(/[/\\]/g, '');
    const cleanAuthor = (author || '').trim().replace(/\s+/g, '_').replace(/[/\\]/g, '');
    if (!cleanTitle) {
        throw new Error('El título es obligatorio.');
    }
    const base = cleanAuthor ? `${cleanTitle}-${cleanAuthor}` : cleanTitle;
    return { base, filename: `${base}.dat` };
}

function getSectionDir(section) {
    if (section === 'other_songs') {
        return OTHER_SONGS_DIR;
    }
    const safeSection = path.basename(section);
    const full = path.join(DATA_SONGS_DIR, safeSection);
    if (!full.startsWith(DATA_SONGS_DIR + path.sep)) {
        throw new Error('Sección no válida');
    }
    return full;
}

function listSections() {
    const dirs = fs.readdirSync(DATA_SONGS_DIR, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort();

    const sections = dirs.map((folder) => {
        const dash = folder.indexOf('-');
        const label = (dash !== -1 ? folder.slice(dash + 1) : folder).replace(/_/g, ' ');
        return { id: folder, label, isTest: false };
    });

    if (fs.existsSync(OTHER_SONGS_DIR)) {
        sections.push({ id: 'other_songs', label: 'Pruebas (other_songs)', isTest: true });
    }
    return sections;
}

function listSongs() {
    const sections = listSections();
    const songs = [];

    for (const sec of sections) {
        const dir = getSectionDir(sec.id);
        if (!fs.existsSync(dir)) continue;
        const files = fs.readdirSync(dir, { withFileTypes: true })
            .filter((f) => f.isFile() && f.name.endsWith('.dat'))
            .map((f) => f.name)
            .sort((a, b) => a.replace(/_/g, ' ').localeCompare(b.replace(/_/g, ' '), 'es'));

        for (const filename of files) {
            const { base, title, author } = parseFilename(filename);
            songs.push({
                section: sec.id,
                sectionLabel: sec.label,
                isTest: sec.isTest,
                filename,
                base,
                title,
                author,
            });
        }
    }
    return songs;
}

function extractCapoAndContent(raw) {
    const normalized = raw.replace(/\r\n/g, '\n');
    const capoRegex = /\n?<span\s+id=["']?cejilla-original["']?\s*>\s*([^<]*?)\s*<\/span>\s*/gi;
    let capo = '';
    const cleaned = normalized.replace(capoRegex, (_, val) => {
        capo = val.trim();
        return '';
    });
    return { capo, content: cleaned.replace(/\n+$/, '') };
}

function composeDatContent(content, capo) {
    const cleanContent = (content || '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
    const cleanCapo = String(capo || '').trim();
    if (cleanCapo && cleanCapo !== '0') {
        return `${cleanContent}\n\n<span id="cejilla-original">${cleanCapo}</span>\n`;
    }
    return `${cleanContent}\n`;
}

function renderPreviewHtml(title, author, capo, content) {
    const safeTitle = (title || 'Vista previa').trim();
    const { base } = buildFilename(safeTitle, author || '');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-preview-'));
    const datPath = path.join(tmpDir, `${base}.dat`);
    const outPath = path.join(tmpDir, `${base}.out`);

    try {
        fs.writeFileSync(datPath, composeDatContent(content || '', capo), 'utf8');
        const processed = execFileSync(CPP_PROCESS, [datPath], {
            cwd: ROOT_DIR,
            encoding: 'utf8',
            maxBuffer: 10 * 1024 * 1024,
        });
        fs.writeFileSync(outPath, processed, 'utf8');
        const html = execFileSync(CPP_PLANTILLA, [outPath], {
            cwd: ROOT_DIR,
            encoding: 'utf8',
            maxBuffer: 10 * 1024 * 1024,
        });
        return html;
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

function runScript(scriptRelPath, args = []) {
    return new Promise((resolve, reject) => {
        execFile('bash', [path.join(ROOT_DIR, scriptRelPath), ...args], {
            cwd: ROOT_DIR,
            maxBuffer: 10 * 1024 * 1024,
        }, (err, stdout, stderr) => {
            if (err) {
                reject(new Error(stderr || stdout || err.message));
            } else {
                resolve({ stdout, stderr });
            }
        });
    });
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
        // --- API routes ---
        if (pathname === '/api/sections' && req.method === 'GET') {
            return sendJson(res, 200, { sections: listSections() });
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
            const raw = fs.readFileSync(filePath, 'utf8');
            const { capo, content } = extractCapoAndContent(raw);
            const { base, title, author } = parseFilename(filename);
            return sendJson(res, 200, {
                section,
                filename,
                base,
                title,
                author,
                capo,
                content,
                violations: checkLineLengths(content),
            });
        }

        if (pathname === '/api/preview' && req.method === 'POST') {
            const body = await readJsonBody(req);
            latestPreviewHtml = renderPreviewHtml(body.title, body.author, body.capo, body.content);
            return sendJson(res, 200, { ok: true, previewUrl: `/songs/__preview__.html?t=${Date.now()}` });
        }

        if (pathname === '/songs/__preview__.html' && req.method === 'GET') {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(latestPreviewHtml);
            return;
        }

        if (pathname === '/api/save' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const { title, author, section, capo, content, originalSection, originalFilename } = body;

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

            const targetDir = getSectionDir(section);
            if (!fs.existsSync(targetDir)) {
                return sendJson(res, 400, { error: `La sección "${section}" no existe.` });
            }

            const { base, filename } = buildFilename(title, author);
            const targetPath = path.join(targetDir, filename);

            // If editing and filename or section changed, clean up old files
            const isRenaming = originalFilename && originalSection &&
                (originalFilename !== filename || originalSection !== section);

            if (!originalFilename && fs.existsSync(targetPath)) {
                return sendJson(res, 409, {
                    error: `Ya existe una canción llamada "${filename}" en esta sección. Búscala en la lista izquierda para editarla.`,
                });
            }

            fs.writeFileSync(targetPath, composeDatContent(content, capo), 'utf8');

            if (isRenaming) {
                const oldPath = path.join(getSectionDir(originalSection), path.basename(originalFilename));
                if (fs.existsSync(oldPath) && oldPath !== targetPath) {
                    fs.unlinkSync(oldPath);
                }
                const oldBase = path.basename(originalFilename, '.dat');
                if (oldBase !== base && originalSection !== 'other_songs') {
                    const oldHtml = path.join(OUT_HTML_DIR, `${oldBase}.html`);
                    const oldOut = path.join(CPP_OUT_DIR, `${oldBase}.out`);
                    if (fs.existsSync(oldHtml)) fs.unlinkSync(oldHtml);
                    if (fs.existsSync(oldOut)) fs.unlinkSync(oldOut);
                }
            }

            let htmlUrl = null;
            if (section !== 'other_songs') {
                const relDatPath = './' + path.relative(ROOT_DIR, targetPath);
                await runScript('scripts/generate.sh', [relDatPath]);
                await runScript('scripts/generate-index.sh');
                htmlUrl = `/songs/${base}.html`;
            }

            return sendJson(res, 200, {
                ok: true,
                section,
                filename,
                base,
                title: title.trim(),
                author: (author || '').trim(),
                htmlUrl,
                message: section === 'other_songs'
                    ? 'Guardado en data/other_songs (solo pruebas, no se añade al índice público).'
                    : 'Canción guardada, HTML generado e índice actualizado.',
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
                const base = path.basename(filename, '.dat');
                const htmlPath = path.join(OUT_HTML_DIR, `${base}.html`);
                const outPath = path.join(CPP_OUT_DIR, `${base}.out`);
                if (fs.existsSync(htmlPath)) fs.unlinkSync(htmlPath);
                if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
                await runScript('scripts/generate-index.sh');
            }
            return sendJson(res, 200, { ok: true, message: 'Canción eliminada y el índice ha sido actualizado.' });
        }

        if (pathname === '/api/regenerate-all' && req.method === 'POST') {
            const result = await runScript('scripts/generate-all.sh');
            return sendJson(res, 200, { ok: true, output: result.stdout.trim() });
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

            // Actualizar versión de caché (?v=...) en los HTML antes de publicar en GitHub Pages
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

        // --- Static files ---
        if (pathname === '/' || pathname === '/index.html') {
            return serveStaticFile(res, path.join(__dirname, 'index.html'));
        }
        if (pathname === '/editor.css') {
            return serveStaticFile(res, path.join(__dirname, 'style.css'));
        }
        if (pathname === '/editor.js') {
            return serveStaticFile(res, path.join(__dirname, 'app.js'));
        }

        // Serve project assets for live preview iframe (/styles, /javascript, /images, /songs)
        const allowedPrefixes = ['/styles/', '/javascript/', '/images/', '/songs/'];
        if (allowedPrefixes.some((p) => pathname.startsWith(p))) {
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

