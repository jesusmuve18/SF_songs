#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const SONGS_DIR = path.join(ROOT_DIR, 'songs');
const ROOT_HTML_FILES = [
    'index.html',
    'indice.html',
    'sesiones.html',
    'acordes.html',
    'config.html',
    'about.html',
];

const NO_CACHE_META = [
    '    <meta name="google" content="notranslate">',
    '    <meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate">',
    '    <meta http-equiv="Pragma" content="no-cache">',
    '    <meta http-equiv="Expires" content="0">',
].join('\n');

function processHtmlFile(filePath, version) {
    let html = fs.readFileSync(filePath, 'utf8');

    // 1. Asegurar lang="es" y translate="no" para que Chrome no ofrezca traducir
    html = html.replace(/<html\b[^>]*>/i, '<html lang="es" translate="no">');

    // 2. Añadir meta notranslate y anti-caché si faltan
    if (!html.includes('http-equiv="Cache-Control"')) {
        html = html.replace(
            /(<meta\s+name="viewport"[^>]*>)/i,
            `$1\n${NO_CACHE_META}`
        );
    } else if (!html.includes('content="notranslate"')) {
        html = html.replace(
            /(<meta\s+name="viewport"[^>]*>)/i,
            `$1\n    <meta name="google" content="notranslate">`
        );
    }

    // 3. Actualizar ?v=... en todos los CSS y en JS independientes (evitando duplicar módulos ES con imports cruzados)
    html = html.replace(
        /(href|src)=["']((?:\.\.?\/)?(?:styles|javascript)\/[^"'?]+\.(?:css|m?js))(?:\?v=[^"']*)?["']/g,
        (match, attr, assetPath) => {
            const isCrossImportedModule =
                assetPath.endsWith('.mjs') ||
                assetPath.endsWith('/indice.js') ||
                assetPath.endsWith('/buscador_new.js');
            if (isCrossImportedModule) {
                return `${attr}="${assetPath}"`;
            }
            return `${attr}="${assetPath}?v=${version}"`;
        }
    );

    fs.writeFileSync(filePath, html, 'utf8');
}

function bumpCache(version = String(Math.floor(Date.now() / 1000))) {
    let updatedRoot = 0;
    let updatedSongs = 0;

    for (const file of ROOT_HTML_FILES) {
        const filePath = path.join(ROOT_DIR, file);
        if (!fs.existsSync(filePath)) continue;
        processHtmlFile(filePath, version);
        updatedRoot++;
    }

    if (fs.existsSync(SONGS_DIR)) {
        const songFiles = fs.readdirSync(SONGS_DIR).filter((f) => f.endsWith('.html'));
        for (const file of songFiles) {
            processHtmlFile(path.join(SONGS_DIR, file), version);
            updatedSongs++;
        }
    }

    return { updatedRoot, updatedSongs, version };
}

if (require.main === module) {
    const res = bumpCache();
    console.log(`Actualizados ${res.updatedRoot} HTML principales y ${res.updatedSongs} canciones (?v=${res.version}, lang="es", notranslate).`);
}

module.exports = { bumpCache };
