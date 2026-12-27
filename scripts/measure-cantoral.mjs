#!/usr/bin/env node
// Mide con LuaLaTeX las líneas de las canciones y los salmos para la página pública de cantorales: data/cantoral-medidas.json.
// Solo mide las que han cambiado desde la última vez. El panel lo ejecuta al publicar.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { composeBook, lineKey, linesToMeasure } from '../admin/generador-cantoral.mjs';
import { normalizeBook } from '../admin/estructura-cantoral.mjs';
import { MEASURED_FIXED, cleanOptions } from '../admin/maquetacion-cantoral.mjs';
import medidas from '../admin/medidas-tex.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_FILE = path.join(ROOT, 'data', 'cantoral-medidas.json');

export async function measureCantoral() {
    const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
    const songs = ['data/cantoral-db.json', 'data/cantoral-salmos.json'].flatMap((file) => JSON.parse(read(file)).sections).flatMap((s) => s.songs);
    const templates = { preamble: read('generador_cantoral/plantillas/preambulo.tex'), cover: '' };
    const { tex } = composeBook({
        book: normalizeBook({ blocks: [{ songs: [songs[0].slug] }] }), options: cleanOptions(), library: { [songs[0].slug]: songs[0] }, findCover: () => null, templates,
    });
    const preamble = tex.slice(0, tex.indexOf('\\begin{document}'));
    const design = crypto.createHash('sha256').update(preamble).digest('hex').slice(0, 12);

    let old = { design: '' };
    try {
        old = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
    } catch { /* primera vez */ }
    if (old.design !== design) old = { design, page: null, shapes: [], lines: {} };

    const wanted = new Map([...MEASURED_FIXED, ...songs.flatMap(linesToMeasure)].map((line) => [lineKey(line), line]));
    const nodes = new Map(Object.entries(old.lines).filter(([key]) => wanted.has(key)).map(([key, shape]) => [key, old.shapes[shape]]));
    const pending = [...wanted].filter(([key]) => !nodes.has(key));
    let { page } = old;
    if (pending.length > 0) {
        const measured = await medidas.measureLines(preamble, pending.map(([, line]) => line), path.join(ROOT, 'generador_cantoral', 'fuentes'));
        page = measured.page;
        pending.forEach(([key], i) => nodes.set(key, measured.nodes[i]));
    }
    const shapes = [...new Set(nodes.values())].sort();
    const indexOf = new Map(shapes.map((shape, i) => [shape, i]));
    const lines = Object.fromEntries([...nodes].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, shape]) => [key, indexOf.get(shape)]));
    fs.writeFileSync(OUT_FILE, JSON.stringify({ design, page, shapes, lines }), 'utf8');
    return { total: nodes.size, measured: pending.length };
}

if (process.argv[1] === import.meta.filename) {
    const { total, measured } = await measureCantoral();
    console.log(`Medidas de ${total} líneas (${measured} nuevas).`);
}
