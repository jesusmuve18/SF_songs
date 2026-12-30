/**
 * Reconocer, transponer y escribir acordes. Es el único sitio donde se decide qué es un acorde: lo usan la web, los
 * editores, el generador de cantorales y los programas que generan las bases de datos, así que no puede depender ni
 * de Node ni del navegador.
 */
import { isMinorVariation, mod12, NOTES_AMERICAN_NEUTRAL, NOTES_AMERICAN_SHARP, NOTES_EUROPE_NEUTRAL, spellNoteForKey } from './tonalidades.mjs';

export const VARIATION = '(?:M|m|maj|min|dim|aug|sus|add|[0-9]|[+-])';
const CHORD_RE = new RegExp(`^([dD]o|[rR]e|[mM]i|[fF]a|[sS]ol|[lL]a|[sS]i|[A-G])(#|b)?(${VARIATION}*)$`);

/** Lo que puede acompañar a los acordes sin serlo. */
const RESERVED_RE = /^(?:Intro:|Final:|Estribillo:|Puente:|\*+|[12][ªº]:?|vez:?|-|\/|x[0-9]+|[0-9]+x)$/i;

const PITCH = {
    do: 0, 'do#': 1, reb: 1, re: 2, 're#': 3, mib: 3, mi: 4, fa: 5, 'fa#': 6,
    solb: 6, sol: 7, 'sol#': 8, lab: 8, la: 9, 'la#': 10, sib: 10, si: 11,
    c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5, 'f#': 6,
    gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11,
};

/** «Sol#m7» -> { root, accidental, variation, pitch: 0 (Do) … 11 (Si) }, o null si no es un acorde. */
export function parseChord(text) {
    const match = String(text).match(CHORD_RE);
    if (!match) return null;
    const [, root, accidental = '', variation] = match;
    const pitch = PITCH[(root + accidental).toLowerCase()];
    return pitch === undefined ? null : { root, accidental, variation, pitch };
}

/**
 * Separa un acorde de lo que lo envuelve: paréntesis, corchetes y etiquetas HTML antiguas. `chords` son sus acordes
 * (dos si lleva bajo: Do/Mi), o null si no lo es.
 */
export function splitChordToken(token) {
    const [, tagsBefore, before, rest] = token.match(/^((?:<[^>]+>)*)([(\[]*)(.*)$/);
    const [, core, after, tagsAfter] = rest.match(/^(.*?)([)\],]*)((?:<[^>]+>)*)$/);
    const parts = core.split('/').map(parseChord);
    const chords = parts.length <= 2 && parts.every(Boolean) ? parts : null;
    return { tagsBefore, before, core, after, tagsAfter, chords, isReserved: !core || RESERVED_RE.test(core) };
}

/** Una línea es de acordes si todo lo que lleva son acordes o palabras reservadas. */
export function isChordLine(line) {
    const trimmed = String(line || '').trim();
    if (!trimmed || trimmed.includes('&nbsp;')) return false;
    const tokens = trimmed.split(/\s+/).map(splitChordToken);
    return tokens.every((t) => t.chords || t.isReserved) && tokens.some((t) => t.chords);
}

/** Acorde como se guarda en las bases de datos: en americano, con sostenidos y la variación separada («C# m7»). */
export function canonicalChord({ pitch, variation }, semitones = 0) {
    const note = NOTES_AMERICAN_SHARP[mod12(pitch + semitones)];
    return variation ? `${note} ${variation}` : note;
}

/** Tono escrito a mano en la ficha de una canción o un salmo, o '' si no se entiende. */
export function canonicalTone(text, semitones = 0) {
    const chord = parseChord(String(text || '').trim());
    return chord ? canonicalChord(chord, semitones) : '';
}

/** Cambia de tono un acorde escrito, respetando su notación y sus minúsculas. */
export function transposeChord(text, semitones) {
    const chord = parseChord(text);
    if (!chord) return text;
    const isLatin = chord.root.length > 1;
    const names = isLatin ? NOTES_EUROPE_NEUTRAL : NOTES_AMERICAN_NEUTRAL;
    const note = names[mod12(chord.pitch + semitones)];
    return (isLatin && chord.root[0] === chord.root[0].toLowerCase() ? note.toLowerCase() : note) + chord.variation;
}

/** Como transposeChord(), pero con los sostenidos o bemoles del tono en que queda. key: { pitch, isMinor }, ya cambiado. */
export function spellChord(text, semitones, key) {
    const chord = parseChord(text);
    if (!chord) return text;
    const isLatin = chord.root.length > 1;
    const note = spellNoteForKey(chord.pitch + semitones, key.pitch, key.isMinor, isLatin ? 'europe' : 'american');
    return (isLatin && chord.root[0] === chord.root[0].toLowerCase() ? note.toLowerCase() : note) + chord.variation;
}

/** Tono de una canción: el de su ficha o, sin él, el de su primer acorde. { pitch, isMinor }, o null si no tiene acordes. */
export function findKey(text, tone = '') {
    let chord = parseChord(String(tone || '').trim());
    if (!chord) mapChordLines(text, (name) => { chord ||= parseChord(name); return name; });
    return chord && { pitch: chord.pitch, isMinor: isMinorVariation(chord.variation) };
}

/** Cambia los acordes de una línea. Cada uno se queda en su columna, encima de su sílaba, mientras quepa. */
export function mapChords(line, change) {
    let out = '';
    for (const { 0: token, index } of line.matchAll(/\S+/g)) {
        const { tagsBefore, before, core, after, tagsAfter, chords } = splitChordToken(token);
        const column = out ? Math.max(index, out.length + 1) : index;
        out = out.padEnd(column) + tagsBefore + before + (chords ? core.split('/').map(change).join('/') : core) + after + tagsAfter;
    }
    return out;
}

/** Aplica un cambio a las líneas de acordes de un texto, respetando [Acordes] y [NoAcordes]. */
export function mapChordLines(text, change) {
    let count = 0;
    let directive = '';
    const lines = String(text || '').replace(/\r\n/g, '\n').split('\n').map((line) => {
        const forced = directive;
        directive = line.trim();
        if (forced === '[NoAcordes]' || !(forced === '[Acordes]' || isChordLine(line))) return line;
        count++;
        return mapChords(line, change);
    });
    return { text: lines.join('\n'), count };
}

export const transposeText = (text, semitones) => mapChordLines(text, (chord) => transposeChord(chord, semitones));

// ---------------------------------------------------------------- notación: latina (Do, lam) o americana (C, Am)

const LETTER_TO_LATIN = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
const LATIN_TO_LETTER = Object.fromEntries(Object.entries(LETTER_TO_LATIN).map(([letter, latin]) => [latin.toLowerCase(), letter]));

function chordToNotation(text, notation) {
    const chord = parseChord(text);
    if (!chord) return text;
    const { root, accidental, variation } = chord;
    const isLatin = root.length > 1;
    if (isLatin === (notation === 'latin')) return text;
    if (isLatin) return LATIN_TO_LETTER[root.toLowerCase()] + accidental + variation;
    const latin = LETTER_TO_LATIN[root];
    return (isMinorVariation(variation) ? latin.toLowerCase() : latin) + accidental + variation;
}

/** Reescribe los acordes de un texto en notación 'latin' o 'american'. */
export const textToNotation = (text, notation) => mapChordLines(text, (chord) => chordToNotation(chord, notation)).text;

/** 'latin', 'american', 'mixed' o '' si no hay acordes. */
export function detectNotation(text) {
    const found = new Set();
    mapChordLines(text, (chord) => {
        found.add(parseChord(chord).root.length > 1 ? 'latin' : 'american');
        return chord;
    });
    return found.size > 1 ? 'mixed' : [...found][0] || '';
}

/**
 * Botones para cambiar la notación de uno o varios textos a la vez. Volver atrás sin haber tocado nada los deja como
 * estaban: al pasar de «Do» a «C» y de vuelta no siempre caben los mismos espacios.
 */
export function createNotationSwitch() {
    let last = null;
    return (texts, notation) => {
        const isUndo = last?.previous === notation && last.to.length === texts.length && last.to.every((text, i) => text === texts[i]);
        const to = isUndo ? last.from : texts.map((text) => textToNotation(text, notation));
        if (to.some((text, i) => text !== texts[i])) last = { from: texts, to, previous: detectNotation(texts.join('\n')) };
        return to;
    };
}
