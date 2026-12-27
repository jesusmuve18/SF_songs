/** Lo que comparten los editores de salmos del panel (admin/salmos-admin.js) y del móvil (editar_salmos_movil.js). */
import { isChordLine } from './acordes.mjs';
import { escapeHtml, plain } from './textos.mjs';

/** Vista previa: los acordes en su color y el resto tal cual. */
export const psalmHtml = (text) => String(text || '').replace(/\r\n/g, '\n').split('\n')
    .map((line) => (isChordLine(line) ? `<b>${escapeHtml(line)}</b>` : escapeHtml(line))).join('\n');

export const hasChords = (...texts) => texts.join('\n').split('\n').some(isChordLine);

/** chords: 'yes', 'no' o ''. Los filtros vacíos no filtran. */
export function filterPsalms(psalms, { query, tiempo, ciclo, chords }) {
    const words = plain(query.trim());
    return psalms.filter((s) => (!tiempo || s.tiempo === tiempo)
        && (!ciclo || s.ciclo === ciclo)
        && (!chords || (chords === 'yes') === Boolean(s.hasChords))
        && (!words || [s.titulo, s.dia, s.tiempo, s.numero].some((text) => plain(text).includes(words))));
}
