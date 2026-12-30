#!/usr/bin/env node
'use strict';

/**
 * Compila todos los archivos data/salmos/*.json en data/salmos-db.json, y en data/cantoral-salmos.json para los cantorales.
 * Empareja automáticamente líneas de acordes con líneas de letra para permitir
 * ajuste dinámico en pantallas estrechas (versículos largos) sin descuadrar acordes.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { canonicalChord, canonicalTone, isChordLine, splitChordToken } = require('../javascript/modules/acordes.mjs');
const { CICLOS, TIEMPOS, comparePsalms, psalmSubtitle, readCelebrations } = require('../javascript/modules/celebraciones.mjs');
const { parseMarkupLine } = require('../javascript/modules/marcas.mjs');
const { psalmError } = require('../javascript/modules/salmos_comun.mjs');
const { slugify } = require('../javascript/modules/textos.mjs');

const ROOT_DIR = path.resolve(__dirname, '..');
const SALMOS_DIR = path.join(ROOT_DIR, 'data', 'salmos');
const OUT_FILE = path.join(ROOT_DIR, 'data', 'salmos-db.json');
const OUT_CANTORAL_FILE = path.join(ROOT_DIR, 'data', 'cantoral-salmos.json');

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

/** Un salmo como va en salmos-db.json. */
function compileSalmo(data, id) {
    const shift = Number(data.baseTranspose) || 0;
    const salmodia = parseInterleavedToPairs(data.salmodia || '', shift);
    const salmo = parseInterleavedToPairs(data.salmo || '', shift);
    return {
        id,
        legacyId: data.legacyId || null,
        ...(data.aliases?.length > 0 ? { aliases: data.aliases } : {}),
        celebraciones: readCelebrations(data),
        numero: String(data.numero || '').trim(),
        titulo: String(data.titulo || id).trim(),
        capo: Number(data.capo) || 0,
        baseTranspose: shift,
        tone: canonicalTone(data.tone, shift) || salmodia.firstTone || salmo.firstTone || '',
        hasChords: salmodia.hasChords || salmo.hasChords,
        ...(psalmError(data) ? { hasErrors: true } : {}), // el puntito rojo de los editores
        audio: String(data.audio || '').trim(),
        salmodiaPairs: salmodia.pairs,
        salmoPairs: salmo.pairs,
        lyrics: [salmodia.plainLyrics, salmo.plainLyrics].filter(Boolean).join('\n'),
    };
}

const readPsalmFiles = () => fs.readdirSync(SALMOS_DIR).filter((f) => f.endsWith('.json')).sort()
    .map((file) => ({ id: file.replace(/\.json$/i, ''), data: JSON.parse(fs.readFileSync(path.join(SALMOS_DIR, file), 'utf8')) }));

const SECTION_NAMES = { 'Tiempo Ordinario': 'Salmos del Tiempo Ordinario', 'Propio de los Santos': 'Salmos de los Santos' };

/**
 * Los salmos como canciones de un cantoral (cantoralSong() de build-db.js), en una sección por tiempo litúrgico y en
 * el orden del año. El que se canta en varios tiempos va en el primero. Los que no tienen letra no salen.
 */
function cantoralPsalmSections(files = readPsalmFiles()) {
    const sections = new Map();
    files.map(({ id, data }) => ({ id, data, celebraciones: readCelebrations(data) }))
        .filter(({ data }) => String(data.salmodia || '').trim() || String(data.salmo || '').trim())
        .sort(comparePsalms)
        .forEach(({ id, data, celebraciones }, order) => {
            const { tiempo } = celebraciones[0];
            if (!sections.has(tiempo)) {
                sections.set(tiempo, { id: `salmos-${slugify(tiempo)}`, name: SECTION_NAMES[tiempo] || `Salmos de ${tiempo}`, sort: 'order', isPsalms: true, songs: [] });
            }
            const response = String(data.salmodia || '').trim() ? `[Estribillo]\n${data.salmodia}\n[FinEstribillo]\n\n` : '';
            sections.get(tiempo).songs.push({
                slug: id,
                title: String(data.titulo || id).trim(),
                author: psalmSubtitle({ numero: data.numero, celebraciones }), // sale debajo del título
                order,
                capo: Number(data.capo) || 0,
                transpose: Number(data.baseTranspose) || 0,
                ...(data.tone ? { tone: String(data.tone).trim() } : {}),
                text: response + String(data.salmo || ''),
                isPsalm: true,
                ...(data.aliases?.length > 0 ? { aliases: data.aliases } : {}),
            });
        });
    return [...sections.values()];
}

function buildSalmosDb() {
    const t0 = Date.now();
    if (!fs.existsSync(SALMOS_DIR)) {
        fs.mkdirSync(SALMOS_DIR, { recursive: true });
    }
    const files = readPsalmFiles();
    const salmos = files.map(({ id, data }) => compileSalmo(data, id)).sort(comparePsalms);

    const celebrations = salmos.flatMap((s) => s.celebraciones);
    const tiempos = [...new Set([...TIEMPOS, ...celebrations.map((c) => c.tiempo)])].filter((t) => celebrations.some((c) => c.tiempo === t));
    const ciclos = CICLOS.filter((c) => celebrations.some(({ ciclos: own }) => own.includes(c)));

    const payload = {
        tiempos,
        ciclos,
        salmos,
    };
    const version = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 12);
    const db = { version, ...payload };

    fs.writeFileSync(OUT_FILE, JSON.stringify(db), 'utf8');
    fs.writeFileSync(OUT_CANTORAL_FILE, JSON.stringify({ sections: cantoralPsalmSections(files) }), 'utf8');
    const elapsed = Date.now() - t0;
    const sizeKb = (fs.statSync(OUT_FILE).size / 1024).toFixed(1);
    return { count: salmos.length, sizeKb, elapsed, version: db.version };
}

if (require.main === module) {
    const res = buildSalmosDb();
    console.log(`Base de datos de salmos compilada: ${res.count} salmos (${res.sizeKb} KB) en ${res.elapsed} ms.`);
}

module.exports = { buildSalmosDb, cantoralPsalmSections, compileSalmo };

