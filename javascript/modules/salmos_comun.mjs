/** Lo que comparten los editores de salmos del panel (admin/salmos-admin.js, server.js) y del móvil (editar_salmos_movil.js). */
import { isChordLine } from './acordes.mjs';
import { celebrationsError, readCelebrations } from './celebraciones.mjs';
import { lyricsError } from './ficha_cancion.mjs';
import { escapeHtml, plain, slugify } from './textos.mjs';

/** Vista previa: los acordes en su color y el resto tal cual. */
export const psalmHtml = (text) => String(text || '').replace(/\r\n/g, '\n').split('\n')
    .map((line) => (isChordLine(line) ? `<b>${escapeHtml(line)}</b>` : escapeHtml(line))).join('\n');

export const hasChords = (...texts) => texts.join('\n').split('\n').some(isChordLine);

/** Qué impide guardar un salmo, o '' si está bien. */
export const psalmError = (psalm) => (String(psalm.titulo || '').trim() ? '' : 'El título / antífona es obligatorio.')
    || celebrationsError(readCelebrations(psalm)) || lyricsError(psalm.salmodia, 'Salmodia') || lyricsError(psalm.salmo, 'Salmo');

const clean = (text) => String(text || '').replace(/\r\n/g, '\n').replace(/\s+$/, '');

/** Campos del formulario -> contenido del archivo. existing: lo que ya había guardado, para no perder lo que no se edita. */
export function buildPsalmFile(id, fields, existing = {}) {
    return {
        id,
        legacyId: existing.legacyId || null,
        ...(existing.aliases?.length > 0 ? { aliases: existing.aliases } : {}), // los de los salmos que se unieron a este
        celebraciones: readCelebrations(fields),
        numero: String(fields.numero || '').trim(),
        titulo: String(fields.titulo || '').trim(),
        tone: String(fields.tone || '').trim(),
        capo: Number(fields.capo) || 0,
        baseTranspose: Number(existing.baseTranspose) || 0,
        audio: String(existing.audio || ''),
        salmodia: clean(fields.salmodia),
        salmo: clean(fields.salmo),
    };
}

/** Nombre de archivo de un salmo nuevo. isTaken(id): si ya lo usa otro, ahora o antes. */
export function newPsalmId(fields, isTaken) {
    const [{ tiempo, dia, ciclos }] = readCelebrations(fields);
    const base = slugify(`salmo-${String(fields.numero || '').trim() || 's'}-${tiempo}-${dia}-${ciclos[0]}`);
    let id = base;
    for (let n = 2; isTaken(id); n++) id = `${base}-${n}`;
    return id;
}

export const usesId = (id) => (psalm) => psalm.id === id || Boolean(psalm.aliases?.includes(id));

/** chords: 'yes', 'no' o ''. Los filtros vacíos no filtran. */
export function filterPsalms(psalms, { query, tiempo, ciclo, chords }) {
    const words = plain(query.trim());
    return psalms.filter((s) => s.celebraciones.some((c) => (!tiempo || c.tiempo === tiempo) && (!ciclo || c.ciclos.includes(ciclo)))
        && (!chords || (chords === 'yes') === Boolean(s.hasChords))
        && (!words || [s.titulo, s.numero, ...s.celebraciones.flatMap((c) => [c.dia, c.tiempo])].some((text) => plain(text).includes(words))));
}
