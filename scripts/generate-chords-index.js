#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const CHORDS_DIR = path.join(ROOT_DIR, 'images', 'svg_chords');
const OUT_FILE = path.join(CHORDS_DIR, 'chords.json');

const files = fs.readdirSync(CHORDS_DIR)
    .filter((f) => f.endsWith('.svg'))
    .map((f) => f.replace(/\.svg$/i, ''))
    .sort((a, b) => a.localeCompare(b));

fs.writeFileSync(OUT_FILE, JSON.stringify(files), 'utf8');
console.log(`Índice de acordes generado: ${files.length} acordes en images/svg_chords/chords.json`);

