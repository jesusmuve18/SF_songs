#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { renderSongMarkup, validateMarkup, isMarkupTagLine, BLOCK_TAGS, LINE_DIRECTIVES } = require('./markup.js');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_SONGS_DIR = path.join(ROOT_DIR, 'data', 'songs');
const SECTIONS_FILE = path.join(ROOT_DIR, 'data', 'sections.json');
const OUT_DB_FILE = path.join(ROOT_DIR, 'data', 'db.json');
const OUT_CANTORAL_FILE = path.join(ROOT_DIR, 'data', 'cantoral-db.json');
const COVERS_DIR = path.join(ROOT_DIR, 'generador_cantoral', 'portadas');

const RESERVED_TOKENS = new Set([
    'Intro:', 'Final:', 'Estribillo:', 'Puente:',
    '**', '***', '****', '1ª', '1ª:', '2ª', '2ª:', '1º', '1º:', '2º', '2º:',
    'vez:', 'vez', '-', '/', 'x2', 'x3', 'x4',
]);

const NOTES_CANONICAL = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const NOTE_TO_NUM = {
    do: 0, 'do#': 1, reb: 1, re: 2, 're#': 3, mib: 3, mi: 4, fa: 5, 'fa#': 6,
    solb: 6, sol: 7, 'sol#': 8, lab: 8, la: 9, 'la#': 10, sib: 10, si: 11,
    c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5, 'f#': 6,
    gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11,
};

const SINGLE_CHORD_RE = /^([dD]o|[rR]e|[mM]i|[fF]a|[sS]ol|[lL]a|[sS]i|[A-G])(#|b)?((?:M|m|maj|min|dim|aug|sus|add|[0-9]|[+\-])*)?$/;

function slugify(str) {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

function makeSlug(title, author) {
    const t = slugify(title) || 'cancion';
    const a = slugify(author);
    return a ? `${t}_${a}` : t;
}

function parseSingleChordToNum(str) {
    const m = str.match(SINGLE_CHORD_RE);
    if (!m) return null;
    const [, root, acc = '', variation = ''] = m;
    const num = NOTE_TO_NUM[(root + acc).toLowerCase()];
    if (num === undefined) return null;
    return { num, variation };
}

function stripTokenWrappers(token) {
    let prefixTags = '';
    let suffixTags = '';
    let core = token;

    // Extraer etiquetas HTML al principio/final (p. ej. <strong>La o Si</strong>)
    const leadTag = core.match(/^(<\/?(?:strong|b|i|em|u|span[^>]*)>)+/i);
    if (leadTag) {
        prefixTags = leadTag[0];
        core = core.slice(prefixTags.length);
    }
    const trailTag = core.match(/(<\/?(?:strong|b|i|em|u|span[^>]*)>)+$/i);
    if (trailTag) {
        suffixTags = trailTag[0];
        core = core.slice(0, core.length - suffixTags.length);
    }

    // Extraer paréntesis / corchetes envolventes (p. ej. (Si), (1ª, Mi7))
    let prefixPunct = '';
    let suffixPunct = '';
    const leadP = core.match(/^([(\[])+/);
    if (leadP) {
        prefixPunct = leadP[0];
        core = core.slice(prefixPunct.length);
    }
    const trailP = core.match(/([)\],])+$/);
    if (trailP) {
        suffixPunct = trailP[0];
        core = core.slice(0, core.length - suffixPunct.length);
    }

    return { prefixTags, prefixPunct, core, suffixPunct, suffixTags };
}

function parseChordToken(token) {
    const { prefixTags, prefixPunct, core, suffixPunct, suffixTags } = stripTokenWrappers(token);
    if (!core) {
        return { kind: 'reserved', prefixTags, prefixPunct, core, suffixPunct, suffixTags };
    }
    if (
        RESERVED_TOKENS.has(core) ||
        /^\*+$/.test(core) ||
        /^x[0-9]+$/i.test(core) ||
        /^[0-9]+x$/i.test(core) ||
        /^[12][ªº]:?$/.test(core)
    ) {
        return { kind: 'reserved', prefixTags, prefixPunct, core, suffixPunct, suffixTags };
    }
    if (core.includes('/')) {
        const parts = core.split('/');
        if (parts.length === 2) {
            const c1 = parseSingleChordToNum(parts[0]);
            const c2 = parseSingleChordToNum(parts[1]);
            if (c1 && c2) return { kind: 'slash', c1, c2, prefixTags, prefixPunct, suffixPunct, suffixTags };
        }
        return null;
    }
    const c = parseSingleChordToNum(core);
    if (c) return { kind: 'chord', c, prefixTags, prefixPunct, suffixPunct, suffixTags };
    return null;
}

function isChordLine(line) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.includes('&nbsp;')) return false;
    const tokens = trimmed.split(/\s+/);
    let hasChord = false;
    for (const tok of tokens) {
        const parsed = parseChordToken(tok);
        if (!parsed) return false;
        if (parsed.kind === 'chord' || parsed.kind === 'slash') hasChord = true;
    }
    return hasChord;
}

function shiftNote(num, baseTranspose) {
    return (num + baseTranspose + 120) % 12;
}

function formatNoteTag(num, variation, baseTranspose) {
    const noteName = NOTES_CANONICAL[shiftNote(num, baseTranspose)];
    return variation ? `${noteName} ${variation}` : noteName;
}

function formatReservedTextToHtml(text) {
    // Los paréntesis salen en el color normal de la letra; el resto como palabra reservada (gris)
    return String(text || '').replace(/([()])|([^()]+)/g, (_, paren, other) => {
        if (paren) return `<span class="chord-paren">${paren}</span>`;
        return `<b id="reserved">${other}</b>`;
    });
}

function formatChordLineToHtml(line, baseTranspose = 0, forceMode = false) {
    return line.replace(/\S+/g, (tok) => {
        const parsed = parseChordToken(tok);
        if (!parsed) {
            // En modo [Acordes], todo lo que no sea acorde (salvo paréntesis) se trata como palabra reservada
            return forceMode ? formatReservedTextToHtml(tok) : tok;
        }
        const pre = parsed.prefixTags + (parsed.prefixPunct ? formatReservedTextToHtml(parsed.prefixPunct) : '');
        const suf = (parsed.suffixPunct ? formatReservedTextToHtml(parsed.suffixPunct) : '') + parsed.suffixTags;

        if (parsed.kind === 'reserved') {
            return `${parsed.prefixTags}${formatReservedTextToHtml(parsed.prefixPunct + parsed.core + parsed.suffixPunct)}${parsed.suffixTags}`;
        }
        if (parsed.kind === 'slash') {
            const first = formatNoteTag(parsed.c1.num, `${parsed.c1.variation}/`, baseTranspose);
            const second = formatNoteTag(parsed.c2.num, parsed.c2.variation, baseTranspose);
            return `${pre}<b>${first}</b><b>${second}</b>${suf}`;
        }
        return `${pre}<b>${formatNoteTag(parsed.c.num, parsed.c.variation, baseTranspose)}</b>${suf}`;
    });
}

function extractFirstToneFromLine(line, shift) {
    for (const tok of line.trim().split(/\s+/)) {
        const parsed = parseChordToken(tok);
        if (parsed && parsed.kind === 'chord') {
            return {
                originalTone: formatNoteTag(parsed.c.num, parsed.c.variation, 0),
                firstTone: formatNoteTag(parsed.c.num, parsed.c.variation, shift),
            };
        }
        if (parsed && parsed.kind === 'slash') {
            return {
                originalTone: formatNoteTag(parsed.c1.num, parsed.c1.variation, 0),
                firstTone: formatNoteTag(parsed.c1.num, parsed.c1.variation, shift),
            };
        }
    }
    return null;
}

function parseManualTone(toneStr, baseTranspose = 0) {
    const clean = String(toneStr || '').trim();
    if (!clean) return '';
    const parsed = parseSingleChordToNum(clean);
    if (!parsed) return '';
    return formatNoteTag(parsed.num, parsed.variation, Number(baseTranspose) || 0);
}

function processSongBody(body, baseTranspose = 0, manualTone = '') {
    const res = renderSongMarkup(body, {
        baseTranspose,
        isChordLine,
        formatChordLine: formatChordLineToHtml,
        extractFirstTone: extractFirstToneFromLine,
    });
    const customTone = parseManualTone(manualTone, baseTranspose);
    if (customTone) {
        res.tone = customTone;
    }
    return res;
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
        text: String(data.content || ''),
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

module.exports = {
    buildDb,
    cantoralSong,
    processSongBody,
    loadSectionsConfig,
    slugify,
    makeSlug,
    validateMarkup,
    isMarkupTagLine,
    BLOCK_TAGS,
    LINE_DIRECTIVES,
};
