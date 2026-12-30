#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { canonicalChord, canonicalTone, splitChordToken } = require('../javascript/modules/acordes.mjs');
const { lyricsError } = require('../javascript/modules/ficha_cancion.mjs');
const { renderSongMarkup } = require('../javascript/modules/marcas.mjs');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_SONGS_DIR = path.join(ROOT_DIR, 'data', 'songs');
const SECTIONS_FILE = path.join(ROOT_DIR, 'data', 'sections.json');
const OUT_DB_FILE = path.join(ROOT_DIR, 'data', 'db.json');
const OUT_CANTORAL_FILE = path.join(ROOT_DIR, 'data', 'cantoral-db.json');
const COVERS_DIR = path.join(ROOT_DIR, 'generador_cantoral', 'portadas');

/** Lo que acompaña a los acordes sale en gris, menos los paréntesis, que van en el color de la letra. */
const reservedHtml = (text) => text.replace(/([()])|([^()]+)/g, (_, paren, other) => (paren ? `<span class="chord-paren">${paren}</span>` : `<b id="reserved">${other}</b>`));

function chordLineHtml(line, semitones, isForced) {
    return line.replace(/\S+/g, (token) => {
        const { tagsBefore, before, core, after, tagsAfter, chords, isReserved } = splitChordToken(token);
        if (!chords && !isReserved) return isForced ? reservedHtml(token) : token;
        if (!chords) return tagsBefore + reservedHtml(before + core + after) + tagsAfter;
        const [main, bass] = chords;
        const html = bass
            ? `<b>${canonicalChord({ ...main, variation: `${main.variation}/` }, semitones)}</b><b>${canonicalChord(bass, semitones)}</b>`
            : `<b>${canonicalChord(main, semitones)}</b>`;
        return tagsBefore + reservedHtml(before) + html + reservedHtml(after) + tagsAfter;
    });
}

function firstTone(line, semitones) {
    for (const token of line.trim().split(/\s+/)) {
        const { chords } = splitChordToken(token);
        if (chords) return canonicalChord(chords[0], semitones);
    }
    return '';
}

/** Texto de una canción -> { html, lyrics, tone }. manualTone: el tono escrito en su ficha, si no es el del primer acorde. */
function processSongBody(body, semitones = 0, manualTone = '') {
    const song = renderSongMarkup(body, {
        formatChordLine: (line, isForced) => chordLineHtml(line, semitones, isForced),
        firstTone: (line) => firstTone(line, semitones),
    });
    return { ...song, tone: canonicalTone(manualTone, semitones) || song.tone };
}

function loadSectionsConfig() {
    let config = { defaultTags: [], sections: [] };
    if (fs.existsSync(SECTIONS_FILE)) {
        config = JSON.parse(fs.readFileSync(SECTIONS_FILE, 'utf8'));
    }

    const diskDirs = fs.readdirSync(DATA_SONGS_DIR, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort((a, b) => a.localeCompare(b, 'es'));

    const diskSet = new Set(diskDirs);
    const seen = new Set();
    const orderedSections = [];

    for (const sec of config.sections) {
        if (diskSet.has(sec.id)) {
            orderedSections.push(sec);
            seen.add(sec.id);
        }
    }

    for (const dir of diskDirs) {
        if (seen.has(dir)) continue;
        const name = dir.replace(/_/g, ' ');
        orderedSections.push({ id: dir, name, sort: 'alpha' });
    }

    return { defaultTags: config.defaultTags || [], sections: orderedSections };
}

/** Lo que necesita la página pública de cantorales: el texto de cada canción en la versión que va al libro impreso. */
function writeCantoralDb(sections) {
    const covers = {};
    for (const { id } of sections) {
        const ext = ['.jpg', '.jpeg', '.png'].find((e) => fs.existsSync(path.join(COVERS_DIR, id + e)));
        if (ext) covers[id] = id + ext;
    }
    fs.writeFileSync(OUT_CANTORAL_FILE, JSON.stringify({ sections, covers }), 'utf8');
}

function cantoralSong(slug, data) {
    const reduced = typeof data.reducedContent === 'string' && data.reducedContent.trim() ? data.reducedContent : null;
    return {
        slug,
        title: data.title || slug,
        author: data.author || '',
        order: data.order ?? null,
        capo: Number(data.capo) || 0,
        transpose: Number(data.baseTranspose) || 0,
        ...(data.tone ? { tone: String(data.tone).trim() } : {}),
        text: String(data.content || ''),
        ...(data.aliases?.length > 0 ? { aliases: data.aliases } : {}), // los nombres que tuvo antes
        // Si tiene versión corta: su texto y cuál de las dos se imprime cuando no se elige otra
        ...(reduced ? { short: reduced, usual: data.defaultCantoralVersion === 'full' ? 'full' : 'short' } : {}),
    };
}

function buildDb() {
    const t0 = Date.now();
    const { defaultTags, sections } = loadSectionsConfig();

    const activeSections = [];
    const cantoralSections = [];
    const allSongs = [];
    const usedTags = new Set();

    for (const sec of sections) {
        const secDir = path.join(DATA_SONGS_DIR, sec.id);
        if (!fs.existsSync(secDir)) continue;

        const files = fs.readdirSync(secDir, { withFileTypes: true })
            .filter((f) => f.isFile() && f.name.endsWith('.json'))
            .map((f) => f.name);

        if (files.length === 0) continue;

        const cantoralSongs = new Map();
        const secSongs = files.map((filename) => {
            const id = filename.replace(/\.json$/i, '');
            const data = JSON.parse(fs.readFileSync(path.join(secDir, filename), 'utf8'));
            const baseTranspose = Number(data.baseTranspose) || 0;
            const { html, lyrics, tone } = processSongBody(data.content || '', baseTranspose, data.tone || '');
            const reducedRaw = typeof data.reducedContent === 'string' && data.reducedContent.trim()
                ? data.reducedContent
                : null;
            const reducedHtml = reducedRaw
                ? processSongBody(reducedRaw, baseTranspose, data.tone || '').html
                : null;

            cantoralSongs.set(id, cantoralSong(id, data));

            const tags = Array.isArray(data.tags) ? data.tags : [];
            if (!sec.hidden) {
                tags.forEach((t) => usedTags.add(t));
            }

            return {
                id,
                section: sec.id,
                sectionName: sec.name,
                hidden: Boolean(sec.hidden),
                title: data.title || id,
                author: data.author || '',
                capo: Number(data.capo) || 0,
                baseTranspose,
                order: data.order !== null && data.order !== undefined && data.order !== '' ? Number(data.order) : null,
                tags,
                tone,
                lyrics,
                html,
                reducedHtml,
                defaultWebVersion: (data.defaultWebVersion === 'reduced' && reducedHtml) ? 'reduced' : 'full',
                chordVariants: (data.chordVariants && typeof data.chordVariants === 'object') ? data.chordVariants : {},
                ...(data.aliases?.length > 0 ? { aliases: data.aliases } : {}),
                ...(lyricsError(data.content) || lyricsError(data.reducedContent) ? { hasErrors: true } : {}), // el puntito rojo de los editores
            };
        });

        if (sec.sort === 'order') {
            secSongs.sort((a, b) => {
                const aHas = a.order !== null;
                const bHas = b.order !== null;
                if (aHas && bHas && a.order !== b.order) return a.order - b.order;
                if (aHas && !bHas) return -1;
                if (!aHas && bHas) return 1;
                return a.title.localeCompare(b.title, 'es');
            });
        } else {
            secSongs.sort((a, b) => a.title.localeCompare(b.title, 'es'));
        }

        secSongs.forEach((song, idx) => {
            song.number = idx + 1;
            allSongs.push(song);
        });

        if (!sec.hidden) {
            activeSections.push({
                id: sec.id,
                name: sec.name,
                sort: sec.sort,
                count: secSongs.length,
            });
            cantoralSections.push({ id: sec.id, name: sec.name, sort: sec.sort, songs: secSongs.map(({ id }) => cantoralSongs.get(id)) });
        }
    }

    const payload = {
        defaultTags,
        tags: Array.from(usedTags).sort((a, b) => a.localeCompare(b, 'es')),
        sections: activeSections,
        songs: allSongs,
    };
    const version = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 12);
    const db = { version, ...payload };

    fs.mkdirSync(path.dirname(OUT_DB_FILE), { recursive: true });
    fs.writeFileSync(OUT_DB_FILE, JSON.stringify(db), 'utf8');
    writeCantoralDb(cantoralSections);

    const elapsed = Date.now() - t0;
    const sizeKb = (fs.statSync(OUT_DB_FILE).size / 1024).toFixed(1);
    return { count: allSongs.length, sections: activeSections.length, sizeKb, elapsed, version: db.version };
}

if (require.main === module) {
    const res = buildDb();
    console.log(`Base de datos compilada: ${res.count} canciones en ${res.sections} secciones activas (${res.sizeKb} KB) en ${res.elapsed} ms.`);
}

module.exports = { buildDb, cantoralSong, processSongBody, loadSectionsConfig };
