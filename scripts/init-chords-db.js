#!/usr/bin/env node
'use strict';

/**
 * Genera data/chords.json con una biblioteca completa de acordes de guitarra
 * (todas las tonalidades × variaciones habituales + múltiples posiciones/variantes).
 */

const fs = require('fs');
const path = require('path');

const OUT_FILE = path.resolve(__dirname, '..', 'data', 'chords.json');

const ROOTS_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const ROOTS_EU = ['Do', 'Reb', 'Re', 'Mib', 'Mi', 'Fa', 'Solb', 'Sol', 'Lab', 'La', 'Sib', 'Si'];

// Plantillas móviles (desplazables por traste) basadas en formas E y A
// Cada plantilla: { notes, fingers, barres, baseFretRoot } (baseFretRoot = semitono de la forma al aire: E=4, A=9)
const E_SHAPES = {
    M:    { notes: [0, 2, 2, 1, 0, 0], fingers: [1, 3, 4, 2, 1, 1], barre: { from: 1, to: 6 } },
    m:    { notes: [0, 2, 2, 0, 0, 0], fingers: [1, 3, 4, 1, 1, 1], barre: { from: 1, to: 6 } },
    '7':  { notes: [0, 2, 0, 1, 0, 0], fingers: [1, 3, 1, 2, 1, 1], barre: { from: 1, to: 6 } },
    m7:   { notes: [0, 2, 0, 0, 0, 0], fingers: [1, 3, 1, 1, 1, 1], barre: { from: 1, to: 6 } },
    maj7: { notes: [0, 2, 1, 1, 0, 0], fingers: [1, 4, 2, 3, 1, 1], barre: { from: 1, to: 6 } },
    sus4: { notes: [0, 2, 2, 2, 0, 0], fingers: [1, 2, 3, 4, 1, 1], barre: { from: 1, to: 6 } },
    '6':  { notes: [0, 2, 2, 1, 2, 0], fingers: [1, 2, 3, 1, 4, 1], barre: { from: 1, to: 6 } },
};

const A_SHAPES = {
    M:    { notes: ['X', 0, 2, 2, 2, 0], fingers: ['X', 1, 2, 3, 4, 1], barre: { from: 1, to: 5 } },
    m:    { notes: ['X', 0, 2, 2, 1, 0], fingers: ['X', 1, 3, 4, 2, 1], barre: { from: 1, to: 5 } },
    '7':  { notes: ['X', 0, 2, 0, 2, 0], fingers: ['X', 1, 3, 1, 4, 1], barre: { from: 1, to: 5 } },
    m7:   { notes: ['X', 0, 2, 0, 1, 0], fingers: ['X', 1, 3, 1, 2, 1], barre: { from: 1, to: 5 } },
    maj7: { notes: ['X', 0, 2, 1, 2, 0], fingers: ['X', 1, 3, 2, 4, 1], barre: { from: 1, to: 5 } },
    sus2: { notes: ['X', 0, 2, 2, 0, 0], fingers: ['X', 1, 3, 4, 1, 1], barre: { from: 1, to: 5 } },
    sus4: { notes: ['X', 0, 2, 2, 3, 0], fingers: ['X', 1, 2, 3, 4, 1], barre: { from: 1, to: 5 } },
    '9':  { notes: ['X', 2, 1, 2, 2, 2], fingers: ['X', 2, 1, 3, 3, 3], barre: { from: 1, to: 3 }, fretOffset: -2 },
    dim:  { notes: ['X', 0, 1, 2, 1, 'X'], fingers: ['X', 1, 2, 4, 3, 'X'], barre: null },
    dim7: { notes: ['X', 0, 1, 2, 1, 2], fingers: ['X', 1, 2, 4, 3, 4], barre: null },
    aug:  { notes: ['X', 0, 3, 2, 2, 1], fingers: ['X', 1, 4, 2, 3, 1], barre: null },
};

// Posiciones abiertas y variantes favoritas hechas a mano (siempre primeras / principales)
const OPEN_CHORDS = {
    C: [
        { label: 'Abierto', notes: ['X', 3, 2, 0, 1, 0], fingers: ['X', 3, 2, 'X', 1, 'X'], barres: [] },
        { label: 'Con bajo Sol', notes: [3, 3, 2, 0, 1, 0], fingers: [3, 4, 2, 'X', 1, 'X'], barres: [] },
    ],
    Cmaj7: [
        { label: 'Abierto', notes: ['X', 3, 2, 0, 0, 0], fingers: ['X', 3, 2, 'X', 'X', 'X'], barres: [] },
    ],
    C7: [
        { label: 'Abierto', notes: ['X', 3, 2, 3, 1, 0], fingers: ['X', 3, 2, 4, 1, 'X'], barres: [] },
    ],
    Cadd9: [
        { label: 'Abierto', notes: ['X', 3, 2, 0, 3, 3], fingers: ['X', 2, 1, 'X', 3, 4], barres: [] },
        { label: 'Abierto (1ª al aire)', notes: ['X', 3, 2, 0, 3, 0], fingers: ['X', 2, 1, 'X', 3, 'X'], barres: [] },
    ],
    C9: [
        { label: 'Abierto (add9)', notes: ['X', 3, 2, 0, 3, 3], fingers: ['X', 2, 1, 'X', 3, 4], barres: [] },
    ],
    D: [
        { label: 'Abierto', notes: ['X', 'X', 0, 2, 3, 2], fingers: ['X', 'X', 'X', 1, 3, 2], barres: [] },
    ],
    Dm: [
        { label: 'Abierto', notes: ['X', 'X', 0, 2, 3, 1], fingers: ['X', 'X', 'X', 2, 3, 1], barres: [] },
    ],
    D7: [
        { label: 'Abierto', notes: ['X', 'X', 0, 2, 1, 2], fingers: ['X', 'X', 'X', 2, 1, 3], barres: [] },
    ],
    Dm7: [
        { label: 'Abierto', notes: ['X', 'X', 0, 2, 1, 1], fingers: ['X', 'X', 'X', 2, 1, 1], barres: [{ fret: 1, from: 1, to: 2 }] },
    ],
    Dmaj7: [
        { label: 'Abierto', notes: ['X', 'X', 0, 2, 2, 2], fingers: ['X', 'X', 'X', 1, 1, 1], barres: [{ fret: 2, from: 1, to: 3 }] },
    ],
    Dsus2: [
        { label: 'Abierto', notes: ['X', 'X', 0, 2, 3, 0], fingers: ['X', 'X', 'X', 1, 3, 'X'], barres: [] },
    ],
    Dsus4: [
        { label: 'Abierto', notes: ['X', 'X', 0, 2, 3, 3], fingers: ['X', 'X', 'X', 1, 3, 4], barres: [] },
    ],
    E: [
        { label: 'Abierto', notes: [0, 2, 2, 1, 0, 0], fingers: ['X', 2, 3, 1, 'X', 'X'], barres: [] },
    ],
    Em: [
        { label: 'Abierto', notes: [0, 2, 2, 0, 0, 0], fingers: ['X', 2, 3, 'X', 'X', 'X'], barres: [] },
        { label: 'Em7', notes: [0, 2, 2, 0, 3, 3], fingers: ['X', 1, 2, 'X', 3, 4], barres: [] },
    ],
    E7: [
        { label: 'Abierto', notes: [0, 2, 0, 1, 0, 0], fingers: ['X', 2, 'X', 1, 'X', 'X'], barres: [] },
        { label: '4 dedos', notes: [0, 2, 2, 1, 3, 0], fingers: ['X', 2, 3, 1, 4, 'X'], barres: [] },
    ],
    Em7: [
        { label: 'Abierto (2 dedos)', notes: [0, 2, 0, 0, 0, 0], fingers: ['X', 2, 'X', 'X', 'X', 'X'], barres: [] },
        { label: 'Abierto (4 dedos)', notes: [0, 2, 2, 0, 3, 3], fingers: ['X', 1, 2, 'X', 3, 4], barres: [] },
    ],
    Emaj7: [
        { label: 'Abierto', notes: [0, 2, 1, 1, 0, 0], fingers: ['X', 3, 1, 2, 'X', 'X'], barres: [] },
    ],
    Esus4: [
        { label: 'Abierto', notes: [0, 2, 2, 2, 0, 0], fingers: ['X', 2, 3, 4, 'X', 'X'], barres: [] },
    ],
    F: [
        { label: 'Cejilla completa', notes: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1], barres: [{ fret: 1, from: 1, to: 6 }] },
        { label: 'Media cejilla', notes: ['X', 'X', 3, 2, 1, 1], fingers: ['X', 'X', 3, 2, 1, 1], barres: [{ fret: 1, from: 1, to: 2 }] },
    ],
    Fmaj7: [
        { label: 'Abierto', notes: ['X', 'X', 3, 2, 1, 0], fingers: ['X', 'X', 3, 2, 1, 'X'], barres: [] },
        { label: 'Con bajo Do', notes: ['X', 3, 3, 2, 1, 0], fingers: ['X', 3, 4, 2, 1, 'X'], barres: [] },
    ],
    G: [
        { label: 'Abierto (3 dedos)', notes: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 'X', 'X', 'X', 3], barres: [] },
        { label: 'Abierto (4 dedos)', notes: [3, 2, 0, 0, 3, 3], fingers: [2, 1, 'X', 'X', 3, 4], barres: [] },
    ],
    G7: [
        { label: 'Abierto', notes: [3, 2, 0, 0, 0, 1], fingers: [3, 2, 'X', 'X', 'X', 1], barres: [] },
    ],
    Gmaj7: [
        { label: 'Abierto', notes: [3, 2, 0, 0, 0, 2], fingers: [3, 1, 'X', 'X', 'X', 2], barres: [] },
    ],
    Gsus4: [
        { label: 'Abierto', notes: [3, 3, 0, 0, 1, 3], fingers: [2, 3, 'X', 'X', 1, 4], barres: [] },
    ],
    A: [
        { label: 'Abierto', notes: ['X', 0, 2, 2, 2, 0], fingers: ['X', 'X', 1, 2, 3, 'X'], barres: [] },
    ],
    Am: [
        { label: 'Abierto', notes: ['X', 0, 2, 2, 1, 0], fingers: ['X', 'X', 2, 3, 1, 'X'], barres: [] },
    ],
    A7: [
        { label: 'Abierto', notes: ['X', 0, 2, 0, 2, 0], fingers: ['X', 'X', 2, 'X', 3, 'X'], barres: [] },
    ],
    Am7: [
        { label: 'Abierto', notes: ['X', 0, 2, 0, 1, 0], fingers: ['X', 'X', 2, 'X', 1, 'X'], barres: [] },
    ],
    Amaj7: [
        { label: 'Abierto', notes: ['X', 0, 2, 1, 2, 0], fingers: ['X', 'X', 2, 1, 3, 'X'], barres: [] },
    ],
    Asus2: [
        { label: 'Abierto', notes: ['X', 0, 2, 2, 0, 0], fingers: ['X', 'X', 2, 3, 'X', 'X'], barres: [] },
    ],
    Asus4: [
        { label: 'Abierto', notes: ['X', 0, 2, 2, 3, 0], fingers: ['X', 'X', 1, 2, 3, 'X'], barres: [] },
    ],
    B7: [
        { label: 'Abierto', notes: ['X', 2, 1, 2, 0, 2], fingers: ['X', 2, 1, 3, 'X', 4], barres: [] },
    ],
    // Acordes con bajo habituales
    'G_B': [
        { label: 'Sol/Si', notes: ['X', 2, 0, 0, 3, 3], fingers: ['X', 1, 'X', 'X', 3, 4], barres: [] },
        { label: 'Sol/Si (simple)', notes: ['X', 2, 0, 0, 0, 3], fingers: ['X', 1, 'X', 'X', 'X', 3], barres: [] },
    ],
    'D_Gb': [
        { label: 'Re/Fa#', notes: [2, 0, 0, 2, 3, 2], fingers: [1, 'X', 'X', 2, 4, 3], barres: [] },
    ],
    'C_G': [
        { label: 'Do/Sol', notes: [3, 3, 2, 0, 1, 0], fingers: [3, 4, 2, 'X', 1, 'X'], barres: [] },
    ],
    'C_E': [
        { label: 'Do/Mi', notes: [0, 3, 2, 0, 1, 0], fingers: ['X', 3, 2, 'X', 1, 'X'], barres: [] },
    ],
    'Am_G': [
        { label: 'lam/Sol', notes: [3, 0, 2, 2, 1, 0], fingers: [3, 'X', 2, 4, 1, 'X'], barres: [] },
    ],
    'F_C': [
        { label: 'Fa/Do', notes: ['X', 3, 3, 2, 1, 1], fingers: ['X', 3, 4, 2, 1, 1], barres: [{ fret: 1, from: 1, to: 2 }] },
    ],
    'A_Db': [
        { label: 'La/Do#', notes: ['X', 4, 2, 2, 2, 0], fingers: ['X', 4, 1, 1, 1, 'X'], barres: [{ fret: 2, from: 2, to: 4 }] },
    ],
    'E_Ab': [
        { label: 'Mi/Sol#', notes: [4, 2, 2, 1, 0, 0], fingers: [4, 2, 3, 1, 'X', 'X'], barres: [] },
    ],
};

function transposeShape(shape, fret) {
    const notes = shape.notes.map((n) => (n === 'X' ? 'X' : n + fret));
    const fingers = shape.fingers.slice();
    const barres = shape.barre && fret > 0
        ? [{ fret, from: shape.barre.from, to: shape.barre.to }]
        : [];
    return { notes, fingers, barres };
}

function buildChordsDb() {
    const chords = {};

    function ensureChord(key, baseEu, variation, bassEu = '') {
        if (!chords[key]) {
            chords[key] = {
                base: baseEu,
                variation,
                ...(bassEu ? { bass: bassEu } : {}),
                diagrams: [],
            };
        }
        return chords[key];
    }

    function addDiagram(entry, diag) {
        // Evitar duplicados exactos de notas
        const sig = JSON.stringify(diag.notes);
        if (entry.diagrams.some((d) => JSON.stringify(d.notes) === sig)) return;
        const id = `${entry.key || 'd'}_${entry.diagrams.length + 1}`;
        entry.diagrams.push({
            id,
            label: diag.label || `Posición ${entry.diagrams.length + 1}`,
            primary: entry.diagrams.length === 0,
            notes: diag.notes,
            fingers: diag.fingers,
            barres: diag.barres || [],
        });
    }

    // 1. Generar todas las raíces × variaciones estándar
    const allVars = ['M', 'm', '7', 'm7', 'maj7', 'sus2', 'sus4', '6', '9', 'add9', 'dim', 'dim7', 'aug'];

    for (let r = 0; r < 12; r++) {
        const rootFlat = ROOTS_FLAT[r];
        const rootEu = ROOTS_EU[r];

        for (const v of allVars) {
            const key = v === 'M' ? rootFlat : `${rootFlat}${v}`;
            const entry = ensureChord(key, rootEu, v);
            entry.key = key;

            // Primero las abiertas hechas a mano si existen
            if (OPEN_CHORDS[key]) {
                for (const d of OPEN_CHORDS[key]) {
                    addDiagram(entry, d);
                }
            }

            // Forma tipo E (tónica en 6ª cuerda; Mi = 4)
            const fretE = (r - 4 + 12) % 12;
            if (E_SHAPES[v] && fretE > 0 && fretE <= 11) {
                const s = transposeShape(E_SHAPES[v], fretE);
                addDiagram(entry, { label: `Cejilla traste ${fretE}`, ...s });
            }

            // Forma tipo A (tónica en 5ª cuerda; La = 9)
            const fretA = (r - 9 + 12) % 12;
            if (A_SHAPES[v] && fretA > 0 && fretA <= 11) {
                const off = A_SHAPES[v].fretOffset || 0;
                if (fretA + off >= 1) {
                    const s = transposeShape(A_SHAPES[v], fretA);
                    addDiagram(entry, { label: `Cejilla traste ${fretA} (5ª)`, ...s });
                }
            }

            delete entry.key;
            if (entry.diagrams.length === 0) {
                delete chords[key];
            }
        }
    }

    // 2. Acordes con bajo (slash)
    for (const [key, list] of Object.entries(OPEN_CHORDS)) {
        if (!key.includes('_')) continue;
        const [mainPart, bassPart] = key.split('_');
        const rIdx = ROOTS_FLAT.findIndex((x) => mainPart.startsWith(x) && (mainPart.length === x.length || !'b#'.includes(mainPart[x.length])));
        const bIdx = ROOTS_FLAT.indexOf(bassPart);
        const rootEu = rIdx >= 0 ? ROOTS_EU[rIdx] : mainPart;
        const variation = rIdx >= 0 ? (mainPart.slice(ROOTS_FLAT[rIdx].length) || 'M') : 'M';
        const bassEu = bIdx >= 0 ? ROOTS_EU[bIdx] : bassPart;
        const entry = ensureChord(key, rootEu, variation, bassEu);
        entry.key = key;
        for (const d of list) addDiagram(entry, d);
        delete entry.key;
    }

    const db = { version: 1, chords };
    fs.writeFileSync(OUT_FILE, JSON.stringify(db, null, 2) + '\n', 'utf8');
    const totalDiags = Object.values(chords).reduce((s, c) => s + c.diagrams.length, 0);
    console.log(`Generado ${OUT_FILE}: ${Object.keys(chords).length} acordes, ${totalDiags} diagramas.`);
}

buildChordsDb();

