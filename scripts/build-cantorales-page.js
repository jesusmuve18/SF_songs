#!/usr/bin/env node
'use strict';

// Genera cantorales.html, la página pública para hacer cantorales, a partir de la del panel
// (admin/cantoral-editor.html): es el mismo editor sin nada de administración. Lo llama bump-cache.js al publicar.

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT_DIR, 'admin', 'cantoral-editor.html');
const OUT_FILE = path.join(ROOT_DIR, 'cantorales.html');

// Los cantorales que se abren pueden ser de cualquiera: solo se ejecutan los programas de esta web
const POLICY = [
    "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:", "font-src 'self'",
    "connect-src 'self' blob:", "base-uri 'none'", "form-action 'none'",
].join('; ');

const DESCRIPTION = 'Haz tu propio cantoral con las canciones y los acordes del Grupo San Francisco.';
const SITE = 'https://jesusmuve18.github.io/SF_songs/';
const SHARE = [ // lo que se ve al compartir el enlace
    ['name="description"', DESCRIPTION], ['property="og:type"', 'website'], ['property="og:site_name"', 'Grupo San Francisco'],
    ['property="og:title"', 'Cantorales'], ['property="og:description"', DESCRIPTION],
    ['property="og:url"', `${SITE}cantorales.html`], ['property="og:image"', `${SITE}images/icono-512.png`],
].map(([key, value]) => `    <meta ${key} content="${value}">\n`).join('');

function buildCantoralesPage(version) {
    const html = fs.readFileSync(SOURCE, 'utf8')
        .replace(/^<!-- De este archivo[\s\S]*?-->\n/m, '<!-- Generado por scripts/build-cantorales-page.js: los cambios se hacen en admin/cantoral-editor.html -->\n')
        .replace(/^[ \t]*<!-- solo panel -->\n[\s\S]*?<!-- fin -->\n/gm, '')
        .replace(/^[ \t]*<!-- solo web\n([\s\S]*?)^[ \t]*fin -->\n/gm, '$1')
        .replace('<html lang="es">', '<html lang="es" translate="no" data-web>')
        .replace(/(<meta name="viewport"[^>]*>)/, `$1\n    <meta http-equiv="Content-Security-Policy" content="${POLICY}">\n`
            + SHARE
            + '    <meta name="google" content="notranslate">')
        .replace('<title>Cantorales — SF_songs</title>', '<title>Cantorales — Grupo San Francisco</title>')
        .replaceAll('"/images/', '"./images/')
        .replace(/"\/((?:estilos|editor)\/[\w-]+\.(?:css|js))"/g, `"./admin/$1?v=${version}"`);
    const leftover = html.match(/solo (?:panel|web)|(?:href|src)="\/[^"]*"/);
    if (leftover) throw new Error(`cantorales.html no ha quedado bien: ${leftover[0]}`);
    fs.writeFileSync(OUT_FILE, html, 'utf8');
}

if (require.main === module) buildCantoralesPage(String(Math.floor(Date.now() / 1000)));

module.exports = { buildCantoralesPage };
