/** El archivo JSON de una canción. Lo escriben igual el panel (admin/server.js) y el editor del móvil. */
import { findProblems } from './marcas.mjs';

const clean = (text) => String(text || '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
const list = (value) => (Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : []);

/** Qué impide guardar una letra, o '' si está bien. */
export function lyricsError(content, name = '') {
    const { errors } = findProblems(content);
    return errors.length === 0 ? '' : `${name ? `${name}. ` : ''}${errors.slice(0, 6).map((e) => `L${e.line}: ${e.message}`).join(' ')}`;
}

/**
 * Los nombres que ha tenido una canción. Su nombre de archivo sale del título y el autor, y está en las sesiones
 * guardadas, los enlaces compartidos y los cantorales: con los anteriores se la sigue encontrando.
 */
export const aliasesAfter = (aliases, previousId, id) => [...new Set([...list(aliases), ...(previousId ? [previousId] : [])])].filter((alias) => alias !== id);

/** Campos del formulario -> contenido del archivo. */
export function buildSongFile(fields) {
    const reduced = clean(fields.reducedContent) || null;
    const hasOrder = fields.order !== '' && fields.order != null && Number.isFinite(Number(fields.order));
    const variants = Object.fromEntries(Object.entries(fields.chordVariants || {})
        .filter(([key, value]) => key.trim() && typeof value === 'string' && value.trim())
        .map(([key, value]) => [key.trim(), value.trim()]));
    const aliases = list(fields.aliases);
    return {
        title: String(fields.title || '').trim(),
        author: String(fields.author || '').trim(),
        tone: String(fields.tone || '').trim(),
        capo: Number(fields.capo) || 0,
        baseTranspose: Number(fields.baseTranspose) || 0,
        order: hasOrder ? Number(fields.order) : null,
        tags: list(fields.tags),
        content: clean(fields.content),
        reducedContent: reduced,
        ...(reduced ? {
            defaultWebVersion: fields.defaultWebVersion === 'reduced' ? 'reduced' : 'full',
            defaultCantoralVersion: fields.defaultCantoralVersion === 'full' ? 'full' : 'reduced',
        } : {}),
        ...(Object.keys(variants).length > 0 ? { chordVariants: variants } : {}),
        ...(aliases.length > 0 ? { aliases } : {}),
    };
}

export const toJson = (data) => `${JSON.stringify(data, null, 2)}\n`;
