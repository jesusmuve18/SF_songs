#!/usr/bin/env node
'use strict';

/**
 * Importa salmos desde una base de datos SQLite de Salmosapp (salmos.db)
 * a archivos JSON editables individuales en data/salmos/<id>.json.
 *
 * Uso: node scripts/import-salmos.js <ruta/a/salmos.db>
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { slugify } = require('../javascript/modules/textos.mjs');

const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'data', 'salmos');
const dbPath = process.argv[2];

if (!dbPath || !fs.existsSync(dbPath)) {
    console.error('Uso: node scripts/import-salmos.js <ruta/a/salmos.db>');
    process.exit(1);
}

// Leer SQLite vía python3 (incluido en el sistema, evita dependencias nativas en Node)
const pyScript = `
import sqlite3, json, sys
conn = sqlite3.connect(sys.argv[1])
cur = conn.cursor()
cols = [d[0] for d in cur.execute("SELECT * FROM salmos LIMIT 1").description]
rows = [dict(zip(cols, r)) for r in cur.execute("SELECT * FROM salmos ORDER BY id")]
print(json.dumps(rows, ensure_ascii=False))
`;

const rawJson = execFileSync('python3', ['-c', pyScript, dbPath], {
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
});
const rows = JSON.parse(rawJson);

function cleanChordLine(line, capoOut) {
    let s = String(line || '');
    // Extraer indicadores de cejilla incrustados (C-1, C-2, C2, C-2La, C3lam)
    s = s.replace(/\bC-?(\d+)([A-Za-zÁÉÍÓÚÜÑáéíóúüñ#]*)/g, (_, num, rest) => {
        if (!capoOut.value) capoOut.value = parseInt(num, 10) || 0;
        return rest ? rest : '';
    });
    // Separar acordes pegados conocidos
    s = s.replace(/\bFaDo\b/g, 'Fa Do').replace(/\bLaSi\b/g, 'La Si');
    return s.replace(/\s+$/, '');
}

function parseNotasToLines(notasRaw) {
    if (!notasRaw) return [];
    const trimmed = String(notasRaw).trim();
    if (!trimmed || trimmed === 'Faltan notas') return [];
    try {
        const arr = JSON.parse(trimmed);
        if (!Array.isArray(arr)) return [];
        const joined = arr.join('');
        if (joined.trim() === 'Faltan notas' || joined.trim() === '') return [];
        return joined.split('\n');
    } catch {
        return trimmed.split('\n');
    }
}

function interleave(lyricLines, chordLines, capoOut) {
    const out = [];
    for (let i = 0; i < lyricLines.length; i++) {
        const lyric = String(lyricLines[i] || '').replace(/\s+$/, '');
        const rawChord = i < chordLines.length ? cleanChordLine(chordLines[i], capoOut) : '';
        if (rawChord.trim()) {
            out.push(rawChord);
        }
        out.push(lyric);
    }
    return out.join('\n').replace(/\s+$/, '');
}

function normalizeTiempoAndDia(tiempo, dia) {
    let t = String(tiempo || '').trim();
    let d = String(dia || '').trim();

    if (/san jos[eé]/i.test(d)) {
        t = 'Propio de los Santos';
    }
    if (/corpus christi/i.test(d)) {
        t = 'Tiempo Ordinario';
    }
    if (/^Domingo 1Sant[ií]sima Trinidad$/i.test(d)) {
        d = 'Santísima Trinidad';
    }
    if (/^Domingo Pentecostes$/i.test(d)) {
        d = 'Domingo de Pentecostés';
    }
    return { tiempo: t, dia: d };
}

function deriveTitle(salmodia, numero, dia) {
    const first = String(salmodia || '')
        .split('\n')
        .map((l) => l.trim())
        .find(Boolean);
    if (first) {
        return first.replace(/[.,;:\s]+$/, '');
    }
    return numero ? `Salmo ${numero} — ${dia}` : dia;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const usedSlugs = new Set();
let imported = 0;
let withChords = 0;

for (const row of rows) {
    const { tiempo, dia } = normalizeTiempoAndDia(row.tiempo, row.dia);
    const ciclo = String(row.ciclo || 'A').trim().toUpperCase();
    const numero = String(row.numero || '').trim();
    const audio = String(row.audio || '').trim();

    const salmodiaLyrics = String(row.salmodia || '').replace(/\r\n/g, '\n').split('\n');
    const salmoLyrics = String(row.salmo || '').replace(/\r\n/g, '\n').split('\n');
    const allChordLines = parseNotasToLines(row.notas);

    const capoOut = { value: 0 };
    const salmodiaChords = allChordLines.slice(0, salmodiaLyrics.length);
    const salmoChords = allChordLines.slice(salmodiaLyrics.length);

    const salmodiaText = interleave(salmodiaLyrics, salmodiaChords, capoOut);
    const salmoText = interleave(salmoLyrics, salmoChords, capoOut);

    const baseSlug = slugify(`salmo-${numero || 's'}-${tiempo}-${dia}-${ciclo}`) || `salmo-${row.id}`;
    let slug = baseSlug;
    let n = 2;
    while (usedSlugs.has(slug)) {
        slug = `${baseSlug}-${n++}`;
    }
    usedSlugs.add(slug);

    const obj = {
        id: slug,
        legacyId: row.id,
        celebraciones: [{ tiempo, dia, ciclos: [ciclo] }],
        numero,
        titulo: deriveTitle(row.salmodia, numero, dia),
        tone: '',
        capo: capoOut.value,
        baseTranspose: 0,
        audio,
        salmodia: salmodiaText,
        salmo: salmoText,
    };

    if (allChordLines.some((l) => l.trim() !== '')) withChords++;

    fs.writeFileSync(path.join(OUT_DIR, `${slug}.json`), JSON.stringify(obj, null, 2) + '\n', 'utf8');
    imported++;
}

console.log(`Importados ${imported} salmos en data/salmos/ (${withChords} con acordes, ${imported - withChords} solo letra).`);

