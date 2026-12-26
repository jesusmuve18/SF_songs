#!/usr/bin/env node
'use strict';

// Apunta en sw.js los archivos que necesitan las páginas públicas para funcionar sin conexión: sus estilos, sus
// programas (con lo que importan) y sus imágenes. Lo llama bump-cache.js al publicar.

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const SW_FILE = path.join(ROOT_DIR, 'sw.js');

function buildSw() {
    const sw = fs.readFileSync(SW_FILE, 'utf8');
    const pages = JSON.parse(sw.match(/const PAGINAS = (\[.*?\]);/)[1].replace(/'/g, '"'));
    const files = new Set();
    const fonts = new Set();
    const add = (file) => {
        const rel = path.posix.normalize(file);
        if (files.has(rel) || !fs.statSync(path.join(ROOT_DIR, rel), { throwIfNoEntry: false })?.isFile()) return;
        files.add(rel);
        if (!/\.(?:html|css|m?js|webmanifest)$/.test(rel)) return;
        const text = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
        const dir = path.posix.dirname(rel);
        for (const [, ref] of text.matchAll(/(?:src|href)=["']([^"'?#:$]+)/g)) if (!/\.html$/.test(ref)) add(ref);
        for (const [, ref] of text.matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) add(path.posix.join(dir, ref));
        for (const [ref] of text.matchAll(/images\/[\w./-]+\.(?:svg|png|jpg)/g)) add(ref);
        if (rel.endsWith('.css')) for (const [, ref] of text.matchAll(/url\(['"]?(?!https?:|data:)([^'")]+)/g)) add(path.posix.join(dir, ref));
        for (const [, ref] of text.matchAll(/(https:\/\/fonts\.googleapis\.com\/[^'"]+)/g)) fonts.add(new URL(ref).href);
    };
    pages.forEach(add);
    const list = (names) => `[\n${[...names].sort().map((name) => `    '${name}',\n`).join('')}]`;
    const out = sw.replace(/(\/\* <lista> \*\/\n)[\s\S]*?(\/\* <\/lista> \*\/)/, (_, start, end) => `${start}const ARCHIVOS = ${list(files)};\nconst LETRAS = ${list(fonts)};\n${end}`);
    if (out !== sw) fs.writeFileSync(SW_FILE, out, 'utf8');
    return files.size;
}

if (require.main === module) console.log(`sw.js: ${buildSw()} archivos para usar sin conexión.`);

module.exports = { buildSw };
