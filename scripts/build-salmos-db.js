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

const ROOT_DIR = path.resolve(__dirname, '..');
const SALMOS_DIR = path.join(ROOT_DIR, 'data', 'salmos');
const OUT_FILE = path.join(ROOT_DIR, 'data', 'salmos-db.json');

const NOTES_CANONICAL = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_TO_NUM = {
    do: 0, 'do#': 1, reb: 1, re: 2, 're#': 3, mib: 3, mi: 4, fa: 5, 'fa#': 6,
    solb: 6, sol: 7, 'sol#': 8, lab: 8, la: 9, 'la#': 10, sib: 10, si: 11,
    c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5, 'f#': 6,
    gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11,
};
const SINGLE_CHORD_RE = /^([dD]o|[rR]e|[mM]i|[fF]a|[sS]ol|[lL]a|[sS]i|[A-G])(#|b)?((?:M|m|maj|min|dim|aug|sus|add|[0-9]|[+\-])*)?$/;
const RESERVED_RE = /^(?:Intro:|Final:|Estribillo:|Puente:|\*+|1ª:?|2ª:?|1º:?|2º:?|vez:?|-|\/|\(|\)|\[|\]|x[0-9]+|[0-9]+x)$/i;

const TIEMPO_ORDER = [
    'Adviento',
    'Navidad',
    'Cuaresma',
    'Semana Santa',
    'Pascua',
    'Tiempo Ordinario',
    'Propio de los Santos',
];

function parseSingleChord(str) {
    const m = str.match(SINGLE_CHORD_RE);
    if (!m) return null;
    const [, root, acc = '', variation = ''] = m;
    const num = NOTE_TO_NUM[(root + acc).toLowerCase()];
    if (num === undefined) return null;
    return { num, variation };
}

function isChordLine(line) {
    const trimmed = String(line || '').trim();
    if (!trimmed) return false;
    let hasChord = false;
    for (const raw of trimmed.split(/\s+/)) {
        const core = raw.replace(/^[(\[]+|[)\],]+$/g, '');
        if (!core || RESERVED_RE.test(core)) continue;
        if (core.includes('/')) {
            const parts = core.split('/');
            if (parts.length === 2 && parseSingleChord(parts[0]) && parseSingleChord(parts[1])) {
                hasChord = true;
                continue;
            }
            return false;
        }
        if (parseSingleChord(core)) {
            hasChord = true;
            continue;
        }
        return false;
    }
    return hasChord;
}

function canonicalizeChordToken(tok, shift) {
    const lead = (tok.match(/^[(\[]+/) || [''])[0];
    const trail = (tok.match(/[)\],]+$/) || [''])[0];
    const core = tok.slice(lead.length, tok.length - trail.length);
    if (!core || RESERVED_RE.test(core)) {
        return { kind: 'reserved', raw: tok };
    }
    const fmt = (c) => {
        const note = NOTES_CANONICAL[(c.num + shift + 120) % 12];
        return c.variation ? `${note} ${c.variation}` : note;
    };
    if (core.includes('/')) {
        const [p1, p2] = core.split('/');
        const c1 = parseSingleChord(p1);
        const c2 = parseSingleChord(p2);
        if (c1 && c2) {
            return {
                kind: 'slash',
                lead,
                trail,
                a1: fmt({ num: c1.num, variation: `${c1.variation}/` }),
                a2: fmt(c2),
                firstTone: fmt(c1),
            };
        }
    }
    const c = parseSingleChord(core);
    if (c) {
        const a = fmt(c);
        return { kind: 'chord', lead, trail, a, firstTone: a };
    }
    return { kind: 'reserved', raw: tok };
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

        const mTc = trimmed.match(/^\[CambioTono\{([+-]?\d+)\}\]$/);
        if (mTc) {
            pairs.push({ toneChange: parseInt(mTc[1], 10) });
            i++;
            continue;
        }
        if (/^\[(?:Estribillo|FinEstribillo|Puente|FinPuente|Fijo|FinFijo|Comentario|FinComentario|Acordes|NoAcordes)\]$/.test(trimmed)) {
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
            const re = /\S+/g;
            let m;
            while ((m = re.exec(ln)) !== null) {
                const parsed = canonicalizeChordToken(m[0], shift);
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

function parseManualTone(toneStr, shift = 0) {
    const clean = String(toneStr || '').trim();
    if (!clean) return '';
    const c = parseSingleChord(clean);
    if (!c) return '';
    const note = NOTES_CANONICAL[(c.num + shift + 120) % 12];
    return c.variation ? `${note} ${c.variation}` : note;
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

        const tone = parseManualTone(data.tone, shift) || salmodiaRes.firstTone || salmoRes.firstTone || '';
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

module.exports = { buildSalmosDb, parseInterleavedToPairs };

