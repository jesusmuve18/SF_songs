#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const HTML_FILES = [
    'index.html',
    'indice.html',
    'sesiones.html',
    'acordes.html',
    'config.html',
    'about.html',
];

const NO_CACHE_META = [
    '    <meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate">',
    '    <meta http-equiv="Pragma" content="no-cache">',
    '    <meta http-equiv="Expires" content="0">',
].join('\n');

function bumpCache(version = String(Math.floor(Date.now() / 1000))) {
    let updated = 0;

    for (const file of HTML_FILES) {
        const filePath = path.join(ROOT_DIR, file);
        if (!fs.existsSync(filePath)) continue;

        let html = fs.readFileSync(filePath, 'utf8');

        // 1. Add no-cache meta tags if missing
        if (!html.includes('http-equiv="Cache-Control"')) {
            html = html.replace(
                /(<meta\s+name="viewport"[^>]*>)/i,
                `$1\n${NO_CACHE_META}`
            );
        }

        // 2. Bump ?v=... on local styles/*.css and javascript/*.js
        html = html.replace(
            /(href|src)=["']((?:\.\/)?(?:styles|javascript)\/[^"'?]+\.(?:css|js))(?:\?v=[^"']*)?["']/g,
            `$1="$2?v=${version}"`
        );

        fs.writeFileSync(filePath, html, 'utf8');
        updated++;
    }

    return { updated, version };
}

if (require.main === module) {
    const res = bumpCache();
    console.log(`Cache-busting actualizado (?v=${res.version}) en ${res.updated} archivos HTML.`);
}

module.exports = { bumpCache };

