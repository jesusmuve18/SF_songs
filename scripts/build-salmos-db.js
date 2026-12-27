#!/usr/bin/env node
'use strict';

/**
 * Compila todos los archivos data/salmos/*.json en data/salmos-db.json.
 * Empareja automáticamente líneas de acordes con líneas de letra para permitir
 * ajuste dinámico en pantallas estrechas (versículos largos) sin descuadrar acordes.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { canonicalChord, canonicalTone, isChordLine, splitChordToken } = require('../javascript/modules/acordes.mjs');
const { parseMarkupLine } = require('../javascript/modules/marcas.mjs');

const ROOT_DIR = path.resolve(__dirname, '..');
const SALMOS_DIR = path.join(ROOT_DIR, 'data', 'salmos');
const OUT_FILE = path.join(ROOT_DIR, 'data', 'salmos-db.json');

const TIEMPO_ORDER = [
    'Adviento',
    'Navidad',
    'Cuaresma',
    'Semana Santa',
    'Pascua',
    'Tiempo Ordinario',
    'Propio de los Santos',
];

/** Acorde de un salmo: { kind, lead, trail, a | a1 y a2 }, que es lo que pinta pintar_salmo.mjs. */
function readChordToken(token, semitones) {
    const { before: lead, after: trail, chords } = splitChordToken(token);
    if (!chords) return { kind: 'reserved', raw: token };
    const [main, bass] = chords;
    const firstTone = canonicalChord(main, semitones);
    if (!bass) return { kind: 'chord', lead, trail, a: firstTone, firstTone };
    return { kind: 'slash', lead, trail, a1: canonicalChord({ ...main, variation: `${main.variation}/` }, semitones), a2: canonicalChord(bass, semitones), firstTone };
}

/**
 * Convierte texto intercalado (línea de acordes opcional sobre cada línea de letra)
 * en un array de pares { c: [{ pos, ... }], t: string } o { blank: true } o { toneChange: delta }.
 */
function parseInterleavedToPairs(text, shift = 0) {
    const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    const pairs = [];
    const plainLyrics = [];
    let firstTone = '';
    let hasChords = false;
    let i = 0;

    while (i < lines.length) {
        const ln = lines[i];
        const trimmed = ln.trim();

        const tag = parseMarkupLine(ln);
        if (tag) {
            if (tag.kind === 'toneChange') pairs.push({ toneChange: tag.delta });
            i++;
            continue;
        }

        if (!trimmed) {
            pairs.push({ blank: true });
            i++;
            continue;
        }

        if (isChordLine(ln)) {
            hasChords = true;
            const chords = [];
            for (const m of ln.matchAll(/\S+/g)) {
                const parsed = readChordToken(m[0], shift);
                if (!firstTone && parsed.firstTone) firstTone = parsed.firstTone;
                chords.push({ pos: m.index, len: m[0].length, ...parsed });
            }
            // Emparejar con la siguiente línea si es letra (no vacía y no otra línea de acordes)
            if (i + 1 < lines.length && lines[i + 1].trim() !== '' && !isChordLine(lines[i + 1])) {
                const lyric = lines[i + 1];
                pairs.push({ c: chords, t: lyric });
                plainLyrics.push(lyric.trim());
                i += 2;
            } else {
                pairs.push({ c: chords, t: '' });
                i++;
            }
        } else {
            pairs.push({ c: [], t: ln });
            plainLyrics.push(trimmed);
            i++;
        }
    }

    return { pairs, plainLyrics: plainLyrics.join('\n'), firstTone, hasChords };
}

function buildSalmosDb() {
    const t0 = Date.now();
    if (!fs.existsSync(SALMOS_DIR)) {
        fs.mkdirSync(SALMOS_DIR, { recursive: true });
    }
    const files = fs.readdirSync(SALMOS_DIR).filter((f) => f.endsWith('.json')).sort();
    const salmos = [];
    const tiemposSet = new Set();
    const ciclosSet = new Set();

    for (const file of files) {
        const data = JSON.parse(fs.readFileSync(path.join(SALMOS_DIR, file), 'utf8'));
        const id = file.replace(/\.json$/i, '');
        const shift = Number(data.baseTranspose) || 0;

        const salmodiaRes = parseInterleavedToPairs(data.salmodia || '', shift);
        const salmoRes = parseInterleavedToPairs(data.salmo || '', shift);

        const tone = canonicalTone(data.tone, shift) || salmodiaRes.firstTone || salmoRes.firstTone || '';
        const hasChords = salmodiaRes.hasChords || salmoRes.hasChords;
        const tiempo = String(data.tiempo || 'Tiempo Ordinario').trim();
        const ciclo = String(data.ciclo || 'A').trim().toUpperCase();

        tiemposSet.add(tiempo);
        ciclosSet.add(ciclo);

        salmos.push({
            id,
            legacyId: data.legacyId || null,
            ciclo,
            tiempo,
            dia: String(data.dia || '').trim(),
            numero: String(data.numero || '').trim(),
            titulo: String(data.titulo || id).trim(),
            capo: Number(data.capo) || 0,
            baseTranspose: shift,
            tone,
            hasChords,
            audio: String(data.audio || '').trim(),
            salmodiaPairs: salmodiaRes.pairs,
            salmoPairs: salmoRes.pairs,
            lyrics: [salmodiaRes.plainLyrics, salmoRes.plainLyrics].filter(Boolean).join('\n'),
        });
    }

    // Orden litúrgico: Tiempo -> Ciclo -> Día (con orden natural de números de domingo)
    const tiempoRank = (t) => {
        const idx = TIEMPO_ORDER.indexOf(t);
        return idx === -1 ? 99 : idx;
    };
    const diaNum = (d) => {
        const m = String(d || '').match(/(\d+)/);
        return m ? parseInt(m[1], 10) : 999;
    };

    salmos.sort((a, b) => {
        const tr = tiempoRank(a.tiempo) - tiempoRank(b.tiempo);
        if (tr !== 0) return tr;
        if (a.ciclo !== b.ciclo) return a.ciclo.localeCompare(b.ciclo);
        const dn = diaNum(a.dia) - diaNum(b.dia);
        if (dn !== 0) return dn;
        return a.dia.localeCompare(b.dia, 'es');
    });

    const tiempos = Array.from(tiemposSet).sort((a, b) => tiempoRank(a) - tiempoRank(b));
    const ciclos = Array.from(ciclosSet).sort();

    const payload = {
        tiempos,
        ciclos,
        salmos,
    };
    const version = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 12);
    const db = { version, ...payload };

    fs.writeFileSync(OUT_FILE, JSON.stringify(db), 'utf8');
    const elapsed = Date.now() - t0;
    const sizeKb = (fs.statSync(OUT_FILE).size / 1024).toFixed(1);
    return { count: salmos.length, sizeKb, elapsed, version: db.version };
}

if (require.main === module) {
    const res = buildSalmosDb();
    console.log(`Base de datos de salmos compilada: ${res.count} salmos (${res.sizeKb} KB) en ${res.elapsed} ms.`);
}

module.exports = { buildSalmosDb };

