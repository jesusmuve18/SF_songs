#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { buildCantoralesPage } = require('./build-cantorales-page.js');
const { buildSw } = require('./build-sw.js');

const ROOT_DIR = path.resolve(__dirname, '..');
const ROOT_HTML_FILES = [
    'index.html',
    'indice.html',
    'sesiones.html',
    'acordes.html',
    'config.html',
    'about.html',
    'cancion.html',
];

const NO_CACHE_META = [
    '    <meta name="google" content="notranslate">',
    '    <meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate">',
    '    <meta http-equiv="Pragma" content="no-cache">',
    '    <meta http-equiv="Expires" content="0">',
].join('\n');

function processHtmlFile(filePath, version) {
    let html = fs.readFileSync(filePath, 'utf8');

    html = html.replace(/<html\b[^>]*>/i, '<html lang="es" translate="no">');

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

    // Actualizar ?v=... en CSS y en JS independientes (evitando duplicar módulos ES con imports cruzados)
    html = html.replace(
        /(href|src)=["']((?:\.\.?\/)?(?:styles|javascript)\/[^"'?]+\.(?:css|m?js))(?:\?v=[^"']*)?["']/g,
        (match, attr, assetPath) => {
            const isCrossImportedModule =
                assetPath.endsWith('.mjs') ||
                assetPath.endsWith('/db_client.js') ||
                assetPath.endsWith('/search_engine.js');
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

    for (const file of ROOT_HTML_FILES) {
        const filePath = path.join(ROOT_DIR, file);
        if (!fs.existsSync(filePath)) continue;
        processHtmlFile(filePath, version);
        updatedRoot++;
    }

    buildCantoralesPage(version);
    updatedRoot++;
    buildSw();

    return { updatedRoot, version };
}

if (require.main === module) {
    const res = bumpCache();
    console.log(`Actualizados ${res.updatedRoot} archivos HTML (?v=${res.version}, lang="es", notranslate).`);
}

module.exports = { bumpCache };
