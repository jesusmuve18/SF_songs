#!/usr/bin/env node
// Comprueba que el generador del navegador (admin/generador-cantoral.mjs) da el mismo .tex que cantoral_oficial.py.
//   node scripts/check-generator.mjs [cantoral.tex]     con un .tex, prueba también sus ajustes de maquetación
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { composeBook } from '../admin/generador-cantoral.mjs';
import { normalizeBook, officialBlocks, readBook, sectionBlock } from '../admin/estructura-cantoral.mjs';
import { cleanOptions, extractLayoutFromTex } from '../admin/maquetacion-cantoral.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const { sections, covers } = JSON.parse(read('data/cantoral-db.json'));
const library = Object.fromEntries(sections.flatMap((s) => s.songs.map((song) => [song.slug, song])));
const { chords: diagrams } = JSON.parse(read('data/chords.json'));
const templates = { preamble: read('generador_cantoral/plantillas/preambulo.tex'), cover: read('generador_cantoral/plantillas/portada.tex') };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-comparar-'));

function withPython({ book, options, layout, sheets }) {
    const write = (name, data) => {
        fs.writeFileSync(path.join(tmp, name), JSON.stringify(data));
        return path.join(tmp, name);
    };
    const out = path.join(tmp, 'cantoral.tex');
    execFileSync('python3', [
        path.join(ROOT, 'generador_cantoral', 'cantoral_oficial.py'), ROOT, '--salida', out, '--estructura', write('book.json', book),
        ...(layout ? ['--layout', write('layout.json', layout)] : []), ...(sheets === undefined ? [] : ['--acordes', JSON.stringify(sheets)]),
        '--color-acordes', options.color, `--titulo=${options.titulo}`, `--edicion=${options.edicion}`, `--presentacion=${options.presentacion}`,
        ...(options.indice ? [] : ['--sin-indice']), ...(options.primeras ? ['--primeras-frases'] : []), ...(options.demo ? ['--demo'] : []),
    ], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONUTF8: '1' } });
    return fs.readFileSync(out, 'utf8')
        .replace(/Path=[^\]\n]*?fuentes\/(?=\s*,)/g, 'Path=fuentes/')
        .replace(/\{(?:[A-Za-z]:)?\/[^{}]*\/([^{}/]+\.(?:png|jpe?g))\}/gi, '{portadas/$1}');
}

const official = { blocks: officialBlocks(sections) };
const cases = {
    'edición oficial, con índice de comienzo de canción': { book: official, options: { primeras: true }, sheets: { v: ['M', 'm', '7'], x: ['G_B|G_B_1'] } },
    'sin comentarios, índice ni uñeros': {
        book: { ...official, comments: false, thumbs: false },
        options: { titulo: 'Un título largo & raro_100% {x} ~^\\', presentacion: 'Uno\n\ndos', edicion: '', indice: false, primeras: true, color: '#1a2b3c' },
    },
    'por secciones, a mano, con portada propia': {
        book: { cover: { file: 'cubierta-0123456789ab.png', fill: false }, blocks: sections.map((s) => ({ ...sectionBlock(s), sort: 'manual', songs: s.songs.map((x) => x.slug).reverse() })) },
    },
    'versión de prueba': { book: official, options: { demo: true, primeras: true } },
};
if (process.argv[2]) {
    const tex = fs.readFileSync(process.argv[2], 'utf8');
    cases['con la maquetación indicada'] = { book: readBook(tex.split('\n')), options: { primeras: true }, layout: extractLayoutFromTex(tex) };
}

let failed = 0;
for (const [name, { book, options, layout, sheets }] of Object.entries(cases)) {
    const input = { book: normalizeBook(book), options: cleanOptions({ edicion: 'Edición 2027', ...options }), layout, sheets };
    const expected = withPython(input).split('\n');
    const findCover = (section) => (covers[section] ? `portadas/${covers[section]}` : null);
    const actual = composeBook({ ...input, library, diagrams, templates, findCover }).tex.split('\n');
    const at = expected.findIndex((line, i) => line !== actual[i]);
    const isSame = at === -1 && expected.length === actual.length;
    console.log(`${isSame ? 'igual   ' : 'DISTINTO'} ${name} (${expected.length} líneas)`);
    if (isSame) continue;
    failed++;
    console.log(`  línea ${at + 1}\n  Python:     ${expected[at]}\n  navegador:  ${actual[at]}`);
}
fs.rmSync(tmp, { recursive: true, force: true });
process.exitCode = failed ? 1 : 0;
