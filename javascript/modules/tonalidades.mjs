/**
 * Biblioteca musical de tonalidades (Círculo de quintas).
 * Determina para cada tonalidad (tónica 0..11 + modo mayor/menor)
 * si las alteraciones deben escribirse con sostenidos (#) o bemoles (b),
 * o con ortografía neutra en Do mayor / La menor.
 */

export const NOTES_EUROPE_SHARP = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
export const NOTES_EUROPE_FLAT = ['Do', 'Reb', 'Re', 'Mib', 'Mi', 'Fa', 'Solb', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
export const NOTES_EUROPE_NEUTRAL = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'Sib', 'Si'];

export const NOTES_AMERICAN_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const NOTES_AMERICAN_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const NOTES_AMERICAN_NEUTRAL = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

// Tonalidades mayores por clase de altura (0=Do .. 11=Si)
// sharp: Sol(7), Re(2), La(9), Mi(4), Si(11), Fa#(6)
// flat:  Fa(5), Sib(10), Mib(3), Lab(8), Reb(1)
// neutral: Do(0)
const MAJOR_PREFERENCE = {
    0: 'neutral', // Do mayor
    1: 'flat',    // Reb mayor (5b)
    2: 'sharp',   // Re mayor (2#)
    3: 'flat',    // Mib mayor (3b)
    4: 'sharp',   // Mi mayor (4#)
    5: 'flat',    // Fa mayor (1b)
    6: 'sharp',   // Fa# mayor (6#)
    7: 'sharp',   // Sol mayor (1#)
    8: 'flat',    // Lab mayor (4b)
    9: 'sharp',   // La mayor (3#)
    10: 'flat',   // Sib mayor (2b)
    11: 'sharp',  // Si mayor (5#)
};

// Tonalidades menores (relativas exactas del círculo de quintas)
// sharp: mim(4), sim(11), fa#m(6), do#m(1), sol#m(8)
// flat:  rem(2), solm(7), dom(0), fam(5), sibm(10), mibm(3)
// neutral: lam(9)
const MINOR_PREFERENCE = {
    0: 'flat',    // Do menor (3b)
    1: 'sharp',   // Do# menor (4#)
    2: 'flat',    // Re menor (1b)
    3: 'flat',    // Mib menor (6b)
    4: 'sharp',   // Mi menor (1#)
    5: 'flat',    // Fa menor (4b)
    6: 'sharp',   // Fa# menor (3#)
    7: 'flat',    // Sol menor (2b)
    8: 'sharp',   // Sol# menor (5#)
    9: 'neutral', // La menor (0)
    10: 'flat',   // Sib menor (5b)
    11: 'sharp',  // Si menor (2#)
};

export function mod12(n) {
    return ((n % 12) + 12) % 12;
}

export function getKeyPreference(tonicPitchClass, isMinor = false) {
    const pc = mod12(tonicPitchClass);
    return isMinor ? (MINOR_PREFERENCE[pc] || 'neutral') : (MAJOR_PREFERENCE[pc] || 'neutral');
}

export function isMinorVariation(variation) {
    if (!variation) return false;
    return variation[0] === 'm' && !(variation.length > 1 && variation[1] === 'a');
}

export function spellNoteForKey(notePitchClass, keyTonicPitchClass, keyIsMinor = false, system = 'europe') {
    const pc = mod12(notePitchClass);
    const pref = getKeyPreference(keyTonicPitchClass, keyIsMinor);
    if (system === 'american') {
        if (pref === 'sharp') return NOTES_AMERICAN_SHARP[pc];
        if (pref === 'flat') return NOTES_AMERICAN_FLAT[pc];
        return NOTES_AMERICAN_NEUTRAL[pc];
    }
    if (pref === 'sharp') return NOTES_EUROPE_SHARP[pc];
    if (pref === 'flat') return NOTES_EUROPE_FLAT[pc];
    return NOTES_EUROPE_NEUTRAL[pc];
}

