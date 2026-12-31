#!/usr/bin/env node
'use strict';

/**
 * Trae de Salmosapp (https://github.com/maclecay/Salmosapp) lo que haya cambiado desde la última vez. Lo usan el botón
 * «Traer de maclecay» del editor de salmos (admin/server.js) y, desde la terminal:
 *
 *   node scripts/actualizar-salmos.js             enseña qué hay nuevo
 *   node scripts/actualizar-salmos.js --aplicar   y lo guarda en data/salmos/
 *
 * data/salmos-origen.json recuerda cómo estaba allí cada salmo la última vez. Solo se toca lo que haya cambiado respecto a
 * eso: la salmodia o las estrofas cambiadas sustituyen enteras a las de aquí, también si aquí se habían editado, y lo demás
 * se queda como está. Las líneas largas llegan sin partir.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { isChordLine } = require('../javascript/modules/acordes.mjs');
const { celebrationLabel, psalmEventId, psalmsByEvent, readCelebrations } = require('../javascript/modules/celebraciones.mjs');
const { toJson } = require('../javascript/modules/ficha_cancion.mjs');
const { buildPsalmFile, usesId } = require('../javascript/modules/salmos_comun.mjs');
const { plain } = require('../javascript/modules/textos.mjs');
const { buildSalmosDb } = require('./build-salmos-db.js');

const ROOT_DIR = path.resolve(__dirname, '..');
const SALMOS_DIR = path.join(ROOT_DIR, 'data', 'salmos');
const BASE_FILE = path.join(ROOT_DIR, 'data', 'salmos-origen.json');
const SOURCE_URL = 'https://raw.githubusercontent.com/maclecay/Salmosapp/main/salmos.db';
const MAX_BYTES = 30 * 1024 * 1024;

const hash = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);

// ---------------------------------------------------------------- de su base de datos a nuestro formato

/** Quita de una línea de acordes la cejilla (C-1, C2, C-2La), que devuelve aparte, y separa los que van pegados. */
function cleanChordLine(line) {
    let capo = 0;
    const text = String(line || '').replace(/\bC-?(\d+)([A-Za-zÁÉÍÓÚÜÑáéíóúüñ#]*)/g, (_, number, rest) => {
        capo ||= Number(number) || 0;
        return rest;
    }).replace(/\bFaDo\b/g, 'Fa Do').replace(/\bLaSi\b/g, 'La Si').trimEnd();
    return { text, capo };
}

/** `notas`: las líneas de acordes, una por cada línea de letra, en un JSON o en texto. */
function readChordLines(notas) {
    let text = String(notas || '').trim();
    try {
        const list = JSON.parse(text);
        text = Array.isArray(list) ? list.join('') : '';
    } catch { /* es texto */ }
    return ['', 'Faltan notas'].includes(text.trim()) ? [] : text.split('\n');
}

/** <<Comillas>> -> "comillas", con los acordes de encima en su sitio. */
function fixQuotes(chords, lyrics) {
    let [top, text] = [chords, lyrics];
    for (let i; (i = text.search(/<<|>>/)) >= 0;) {
        text = `${text.slice(0, i)}"${text.slice(i + 2)}`;
        const gap = [i + 1, i].find((at) => top[at] === ' ');
        if (gap !== undefined) top = top.slice(0, gap) + top.slice(gap + 1);
    }
    return [top, text.trimEnd()];
}

function readDay(tiempo, dia) {
    const day = String(dia || '').trim();
    if (/san jos[eé]/i.test(day)) return { tiempo: 'Propio de los Santos', dia: day };
    if (/corpus christi/i.test(day)) return { tiempo: 'Tiempo Ordinario', dia: day };
    if (/^Domingo 1Sant[ií]sima Trinidad$/i.test(day)) return { tiempo, dia: 'Santísima Trinidad' };
    if (/^Domingo Pentecostes$/i.test(day)) return { tiempo, dia: 'Domingo de Pentecostés' };
    return { tiempo, dia: day };
}

const recordingsOf = (audio) => String(audio || '').split('\n').map((line) => line.trim()).filter(Boolean);

/** Una fila de la tabla `salmos` -> { key, event, numero, titulo, capo, audio, salmodia, salmo }. */
function readRow(row) {
    const [event] = readCelebrations({ celebraciones: [{ ...readDay(row.tiempo, row.dia), ciclos: [String(row.ciclo || 'A')] }] });
    if (event.ciclos.length === 0) event.ciclos = ['A'];
    const lines = (text) => String(text || '').replace(/\r\n?/g, '\n').split('\n');
    const chords = readChordLines(row.notas);
    let capo = 0;
    const join = (lyrics, from) => lyrics.map((lyric, i) => {
        const clean = cleanChordLine(chords[from + i]);
        capo ||= clean.capo;
        return fixQuotes(clean.text, lyric.trimEnd()).filter((line, part) => part === 1 || line.trim()).join('\n');
    }).join('\n').trimEnd();
    const [response, verses] = [lines(row.salmodia), lines(row.salmo)];
    const [salmodia, salmo] = [join(response, 0), join(verses, response.length)];
    const numero = String(row.numero ?? '').trim();
    const first = response.map((line) => line.trim()).find(Boolean)?.replace(/[.,;:\s]+$/, '');
    return {
        key: String(Number(row.id)), event, numero, capo, salmodia, salmo,
        titulo: first || (numero ? `Salmo ${numero} — ${event.dia}` : event.dia),
        audio: recordingsOf(row.audio).join('\n'),
    };
}

/** El contenido de salmos.db -> sus salmos. */
function readSource(bytes) {
    const { DatabaseSync } = require('node:sqlite'); // aquí y no arriba: avisa de que es experimental
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-salmos-'));
    try {
        const file = path.join(dir, 'salmos.db');
        fs.writeFileSync(file, bytes);
        const db = new DatabaseSync(file, { readOnly: true });
        try {
            return db.prepare('SELECT id, ciclo, tiempo, dia, numero, audio, salmodia, salmo, notas FROM salmos ORDER BY id').all().map(readRow);
        } finally {
            db.close();
        }
    } catch (err) {
        throw new Error(`No se entiende la base de datos de maclecay; puede que haya cambiado de formato (${err.message}).`);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

async function download() {
    let res;
    try {
        res = await fetch(SOURCE_URL, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
    } catch {
        throw new Error('No se ha podido descargar la base de datos de maclecay. ¿Hay internet?');
    }
    if (!res.ok) throw new Error(`No se ha podido descargar la base de datos de maclecay (error ${res.status} de GitHub).`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > MAX_BYTES) throw new Error('La base de datos de maclecay es demasiado grande.');
    return { version: hash(bytes), rows: readSource(bytes) };
}

// ---------------------------------------------------------------- qué hay que cambiar

const whenOf = ({ tiempo, dia, ciclos }) => `${tiempo}|${dia}|${ciclos[0] || ''}`;

/** Lo que se recuerda de cada salmo suyo. `id` es la dirección que le tocaría. */
const signature = (row) => ({
    id: psalmEventId(row.numero, row.event), cuando: whenOf(row.event), numero: row.numero, capo: row.capo, audio: row.audio,
    salmodia: hash(row.salmodia), salmo: hash(row.salmo),
});
const buildBase = (rows) => Object.fromEntries(rows.map((row) => [row.key, signature(row)]));

const driveId = (line) => (line.includes('|') ? line.split('|')[0] : '');

/** Las palabras y los acordes de un texto, sin contar la puntuación ni cómo se parten las líneas. */
const essence = ({ salmodia, salmo }) => {
    const lines = `${salmodia}\n${salmo}`.split('\n');
    const words = (list) => list.join(' ').split(/\s+/).filter(Boolean).join(' ');
    return `${plain(words(lines.filter((l) => !isChordLine(l)))).replace(/[^a-z0-9ñ ]/g, '')}\n${words(lines.filter(isChordLine))}`;
};

/**
 * Compara sus salmos (`rows`) con cómo estaban la última vez (`base`) y dice cómo quedan los nuestros (`psalms`), sin
 * escribir nada: { write: [salmo], remove: [id], base, changes, notes }.
 */
function planUpdate(rows, psalms, base) {
    const events = psalmsByEvent(psalms.map((psalm) => ({ ...psalm, celebraciones: readCelebrations(psalm) })));
    const byId = new Map(psalms.map((psalm) => [psalm.id, psalm]));
    const usedDrive = new Set(rows.flatMap((row) => recordingsOf(row.audio).map(driveId)).filter(Boolean));
    const [changes, notes, fresh] = [[], [], []];
    const rowOf = new Map(); // celebración nuestra -> { row, before, isLyrics… }

    const findEvent = (key, before) => {
        const mine = events.filter((e) => String(e.legacyId) === key);
        return [...mine, ...events.filter(usesId(before.id))].find((e) => whenOf(e.celebraciones[0]) === before.cuando && !rowOf.has(e))
            || mine.find((e) => e.id === e.source && !rowOf.has(e)) || events.find((e) => usesId(before.id)(e) && !rowOf.has(e));
    };
    // Primero los que ya se conocían, para que uno nuevo no ocupe su sitio
    for (const row of [...rows.filter((r) => base[r.key]), ...rows.filter((r) => !base[r.key])]) {
        const [before, now] = [base[row.key], signature(row)];
        const event = findEvent(row.key, before || now);
        const has = (field) => before?.[field] !== now[field];
        const diff = { salmodia: has('salmodia'), salmo: has('salmo'), numero: has('numero'), cuando: has('cuando'), capo: has('capo'), audio: has('audio') };
        if (event) rowOf.set(event, { row, before, diff });
        else if (!before) fresh.push(row);
        else if (Object.values(diff).some(Boolean)) notes.push(`maclecay ha cambiado «${row.titulo}» (${celebrationLabel(row.event)}), pero aquí ya no está.`);
    }
    for (const [key, before] of Object.entries(base)) {
        if (rows.some((row) => row.key === key)) continue;
        const event = findEvent(key, before);
        if (event) notes.push(`maclecay ha borrado «${event.titulo}» (${celebrationLabel(event.celebraciones[0])}). Aquí se queda.`);
    }

    const taken = new Set([...psalms.flatMap(({ id, aliases = [] }) => [id, ...aliases]), ...events.map(({ id }) => id)]);
    const freeId = (numero, event, own = []) => {
        const wanted = psalmEventId(numero, event);
        let id = wanted;
        for (let n = 2; taken.has(id) && !own.includes(id); n++) id = `${wanted}-${n}`;
        taken.add(id);
        return id;
    };
    const [write, remove] = [[], []];

    for (const psalm of psalms) {
        const own = events.filter((event) => event.source === psalm.id);
        if (!own.some((event) => Object.values(rowOf.get(event)?.diff || {}).some(Boolean))) continue;
        const main = own.find((event) => event.id === psalm.id);
        // Cómo queda en cada celebración. Las que no están en su base siguen a la principal
        const results = own.map((event) => {
            const { row, diff = {} } = rowOf.get(event) || {};
            const source = rowOf.get(rowOf.has(event) ? event : main) || { diff: {} };
            const pick = (field) => (source.diff[field] ? source.row[field] : psalm[field]);
            return {
                event, row, diff, numero: String(pick('numero') || ''), capo: Number(pick('capo')) || 0, salmodia: pick('salmodia') || '', salmo: pick('salmo') || '',
                titulo: source.diff.salmodia ? source.row.titulo : psalm.titulo,
                celebration: diff.cuando ? row.event : event.celebraciones[0], isNewText: Boolean(source.diff.salmodia || source.diff.salmo),
            };
        });
        // Un archivo por cada texto distinto: el de la celebración principal conserva el suyo
        const groups = new Map();
        for (const result of [...results].sort((a, b) => (b.event === main) - (a.event === main))) {
            const key = [essence(result), result.numero, result.capo].join('\n');
            groups.set(key, [...(groups.get(key) || []), result]);
        }
        const hisRecordings = results.flatMap(({ event }) => {
            const { row, before } = rowOf.get(event) || {};
            return row ? [...recordingsOf(row.audio), ...recordingsOf(before?.audio)] : [];
        });
        const known = new Set(hisRecordings.map((line) => driveId(line) || line));
        for (const group of groups.values()) {
            const text = group.find((r) => r.isNewText) || group[0];
            const isMain = group.some(({ event }) => event === main);
            const [head] = group;

            let audio = recordingsOf(psalm.audio);
            if (groups.size > 1 || group.some(({ diff }) => diff.audio)) {
                const his = group.flatMap(({ row }) => recordingsOf(row?.audio));
                const extra = audio.filter((line) => !known.has(driveId(line) || line)); // las puestas aquí
                // Si quita una y no pone otra, la de aquí se queda, salvo que ahora sea la de otro salmo
                const lost = his.some(driveId) ? [] : audio.filter((line) => driveId(line) && !extra.includes(line) && !usedDrive.has(driveId(line))
                    && group.some(({ event }) => recordingsOf(rowOf.get(event)?.before?.audio).some((old) => driveId(old) === driveId(line))));
                if (lost.length > 0) notes.push(`maclecay ha quitado la grabación de «${text.titulo}» (${celebrationLabel(head.celebration)}). Aquí se queda.`);
                audio = [...new Map([...his, ...extra, ...lost].map((line) => [driveId(line) || line, line])).values()];
                if (audio.some(driveId)) audio = audio.filter(driveId);
            }

            const base0 = isMain ? psalm.id : head.event.id;
            const isRenamed = head.numero !== String(psalm.numero || '') || head.diff.cuando;
            const id = isRenamed ? freeId(head.numero, head.celebration, group.flatMap(({ event }) => [event.id, ...(event.aliases || [])])) : base0;
            // Las direcciones de antes van con su celebración
            const before = group.flatMap(({ event }) => [event.id, ...(event.aliases || [])]);
            const aliases = [...new Set([...before, base0])].filter((alias) => alias !== id
                && (alias === base0 || (psalm.aliases || []).includes(alias) || isRenamed || group.some(({ event, diff }) => event.id === alias && diff.cuando)));
            const file = buildPsalmFile(id, {
                ...psalm, celebraciones: group.map((r) => r.celebration), numero: head.numero, titulo: text.titulo, capo: head.capo, salmodia: text.salmodia, salmo: text.salmo,
            }, { baseTranspose: psalm.baseTranspose, legacyId: isMain ? psalm.legacyId : Number(head.row?.key) || null, aliases, audio: audio.join('\n') });
            const isSplit = groups.size > 1 && !isMain;
            const is = (field) => group.some(({ diff }) => diff[field]);
            const change = {
                id, titulo: file.titulo, cuando: file.celebraciones.map(celebrationLabel).join(' / '),
                isSplit, isLyrics: group.some((r) => r.diff.salmodia || r.diff.salmo),
                numero: head.numero === String(psalm.numero || '') ? null : [psalm.numero, head.numero],
                isDay: is('cuando'), isCapo: head.capo !== (Number(psalm.capo) || 0),
                isAudio: file.audio !== recordingsOf(psalm.audio).join('\n') && !isSplit,
                before: [psalm.salmodia, psalm.salmo], after: [file.salmodia, file.salmo],
            };
            if (id === base0 && !isSplit && toJson(file) === toJson(psalm)) continue; // ya estaba así
            write.push(file);
            if (isMain && id !== psalm.id) remove.push(psalm.id);
            changes.push(change);
        }
    }

    for (const row of fresh) {
        const id = freeId(row.numero, row.event);
        write.push(buildPsalmFile(id, { ...row, celebraciones: [row.event] }, { legacyId: Number(row.key), audio: row.audio }));
        changes.unshift({ id, titulo: row.titulo, cuando: celebrationLabel(row.event), isNew: true, before: ['', ''], after: [row.salmodia, row.salmo] });
    }
    return { write, remove: remove.filter((id) => byId.has(id)), base: buildBase(rows), changes, notes };
}

// ---------------------------------------------------------------- con los archivos de verdad

const readPsalms = () => fs.readdirSync(SALMOS_DIR).filter((file) => file.endsWith('.json')).sort()
    .map((file) => ({ ...JSON.parse(fs.readFileSync(path.join(SALMOS_DIR, file), 'utf8')), id: file.replace(/\.json$/, '') }));

function readBase() {
    try {
        return JSON.parse(fs.readFileSync(BASE_FILE, 'utf8')).salmos;
    } catch {
        throw new Error('Falta data/salmos-origen.json, que dice cómo estaban los salmos de maclecay la última vez.');
    }
}

let latest = null; // lo último que se descargó, para aplicar justo lo que se ha enseñado

/** Qué cambiaría ahora mismo: { version, changes, notes }. Cada nota sale una vez: al aplicar, se da por leída. */
async function checkUpdate() {
    latest = await download();
    const { changes, notes } = planUpdate(latest.rows, readPsalms(), readBase());
    return { version: latest.version, changes, notes };
}

/** Guarda los cambios de la versión que se enseñó y rehace la base de datos de los salmos. */
async function applyUpdate(version) {
    if (latest?.version !== version) latest = await download();
    if (latest.version !== version) throw new Error('maclecay ha publicado más cambios mientras tanto. Vuelve a mirar qué hay nuevo.');
    const { write, remove, base, changes } = planUpdate(latest.rows, readPsalms(), readBase());
    for (const psalm of write) fs.writeFileSync(path.join(SALMOS_DIR, `${psalm.id}.json`), toJson(psalm), 'utf8');
    for (const id of remove) fs.unlinkSync(path.join(SALMOS_DIR, `${id}.json`));
    writeBase(base);
    buildSalmosDb();
    return { count: changes.length, renamed: Object.fromEntries(write.flatMap(({ id, aliases = [] }) => aliases.filter((a) => remove.includes(a)).map((a) => [a, id]))) };
}

/** Un salmo por línea, para que en GitHub se vea cuál cambia. */
const writeBase = (base) => fs.writeFileSync(BASE_FILE, `{"salmos":{\n${Object.entries(base).map(([key, value]) => `"${key}":${JSON.stringify(value)}`).join(',\n')}\n}}\n`, 'utf8');

async function main() {
    const { version, changes, notes } = await checkUpdate();
    for (const c of changes) {
        const what = [c.isNew && 'nuevo', c.isSplit && 'separado', c.isLyrics && 'letra', c.numero && `número ${c.numero.join(' → ')}`, c.isDay && 'día', c.isCapo && 'cejilla', c.isAudio && 'grabación'];
        console.log(`- ${c.titulo} (${c.cuando}): ${what.filter(Boolean).join(', ')}`);
    }
    for (const note of notes) console.log(`* ${note}`);
    if (changes.length === 0) console.log('No hay salmos que cambiar.');
    if (!process.argv.includes('--aplicar')) {
        if (changes.length > 0) console.log(`\n${changes.length} por actualizar. Para guardarlos: node scripts/actualizar-salmos.js --aplicar`);
        return;
    }
    await applyUpdate(version);
    console.log(`\nGuardado: ${changes.length} salmos.`);
}

if (require.main === module) {
    main().catch((err) => {
        console.error(err.message);
        process.exitCode = 1;
    });
}

module.exports = { applyUpdate, buildBase, checkUpdate, planUpdate, readSource, writeBase };
