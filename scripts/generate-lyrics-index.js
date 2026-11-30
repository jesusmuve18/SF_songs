#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_SONGS_DIR = path.join(ROOT_DIR, 'data', 'songs');
const OUT_FILE = path.join(ROOT_DIR, 'songs', '0-lyrics.json');

// Matches European and American chords (including slash chords like Sol/Si or C/G) plus reserved tokens
const SINGLE_CHORD = '(?:[dD]o|[rR]e|[mM]i|[fF]a|[sS]ol|[lL]a|[sS]i|[A-G])(?:#|b)?(?:M|m|maj|min|dim|aug|sus|add|[0-9]|[+\\-])*';
const CHORD_TOKEN_RE = new RegExp(
    `^(?:${SINGLE_CHORD}(?:\\/${SINGLE_CHORD})?|Intro:|Final:|Estribillo:|Puente:|\\*+|1ª:?|2ª:?|1º:?|2º:?|vez:?|-|\\/|\\(|\\)|\\[|\\]|x[0-9]+|[0-9]+x)$`
);

function isChordLine(line) {
    const trimmed = line.trim();
    if (!trimmed) return false;
    // If line contains &nbsp; it's explicitly marked as lyrics (per README)
    if (trimmed.includes('&nbsp;')) return false;
    const tokens = trimmed.split(/\s+/);
    let hasChord = false;
    for (const tok of tokens) {
        if (!CHORD_TOKEN_RE.test(tok)) {
            return false;
        }
        if (/^(?:[dD]o|[rR]e|[mM]i|[fF]a|[sS]ol|[lL]a|[sS]i|[A-G])/.test(tok)) {
            hasChord = true;
        }
    }
    return hasChord;
}

function extractLyrics(raw) {
    const withoutCapo = raw
        .replace(/\r\n/g, '\n')
        .replace(/<span\s+id=["']?cejilla-original["']?\s*>[\s\S]*?<\/span>/gi, '');

    const lines = withoutCapo.split('\n');
    const lyricLines = [];

    for (const line of lines) {
        if (isChordLine(line)) continue;
        const cleaned = line
            .replace(/<[^>]*>/g, '')
            .replace(/&nbsp;/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        if (cleaned) {
            lyricLines.push(cleaned);
        }
    }

    return lyricLines.join('\n');
}

function main() {
    if (!fs.existsSync(DATA_SONGS_DIR)) {
        console.error(`No se encuentra ${DATA_SONGS_DIR}`);
        process.exit(1);
    }

    const index = {};
    let count = 0;

    const sections = fs.readdirSync(DATA_SONGS_DIR, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort();

    for (const sec of sections) {
        const secDir = path.join(DATA_SONGS_DIR, sec);
        const files = fs.readdirSync(secDir, { withFileTypes: true })
            .filter((f) => f.isFile() && f.name.endsWith('.dat'))
            .map((f) => f.name)
            .sort();

        for (const file of files) {
            const base = file.replace(/\.dat$/i, '');
            const raw = fs.readFileSync(path.join(secDir, file), 'utf8');
            index[base] = extractLyrics(raw);
            count++;
        }
    }

    fs.writeFileSync(OUT_FILE, JSON.stringify(index), 'utf8');
    const sizeKb = (fs.statSync(OUT_FILE).size / 1024).toFixed(1);
    console.log(`Índice de letras generado: ${count} canciones (${sizeKb} KB) en songs/0-lyrics.json`);
}

main();

