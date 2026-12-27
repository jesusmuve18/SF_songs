/**
 * Las sesiones como datos, sin la página: [título, canción, canción…], y cada canción { titulo, autor, href, ajustes }.
 * Lo que llega de un enlace o de una copia de seguridad pasa por aquí antes de guardarse.
 */
import { extractSongId } from '../db_client.js';

/** Deja solo ajustes válidos: pueden venir de un enlace. Devuelve undefined si no queda ninguno. */
export function cleanAdjustments(raw) {
    if (!raw || typeof raw !== 'object') return undefined;
    const out = {};
    if (Number.isInteger(raw.tono) && raw.tono !== 0 && Math.abs(raw.tono) <= 12) out.tono = raw.tono;
    if (Number.isInteger(raw.cejilla) && raw.cejilla >= 0 && raw.cejilla <= 24) out.cejilla = raw.cejilla;
    if (['full', 'reduced'].includes(raw.version)) out.version = raw.version;
    return Object.keys(out).length > 0 ? out : undefined;
}

export function extraerBaseCancion(href) {
    const id = extractSongId(href);
    if (!id || id.includes('..') || id.includes('/') || id.includes('\\')) return null;
    return id;
}

function capitalizar(texto) {
    const t = String(texto || '').trim();
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

function reconstruirCancionDesdeBase(base, songsById = null) {
    if (typeof base !== 'string') return null;
    const limpia = base.trim().replace(/\.html$/i, '');
    if (!limpia || limpia.includes('..') || limpia.includes('/') || limpia.includes('\\')) return null;

    const real = songsById && songsById.get(limpia);
    if (real) {
        return {
            titulo: real.title,
            autor: real.author || '',
            href: `./cancion.html?id=${encodeURIComponent(limpia)}`,
        };
    }

    // Fallback si no está en db.json: los slugs modernos usan "titulo-en-kebab_autor-en-kebab"
    const sep = limpia.indexOf('_');
    const titulo = capitalizar((sep >= 0 ? limpia.slice(0, sep) : limpia).replace(/-/g, ' '));
    const autor = capitalizar((sep >= 0 ? limpia.slice(sep + 1) : '').replace(/[-_]/g, ' '));
    return {
        titulo,
        autor,
        href: `./cancion.html?id=${encodeURIComponent(limpia)}`,
    };
}

/** Una sesión que viene de fuera (un enlace o una copia), con solo lo que debe tener. null si no es válida. */
export function validarYNormalizarSesion(cruda, songsById = null) {
    if (!Array.isArray(cruda) || typeof cruda[0] !== 'string') return null;
    const tituloSesion = cruda[0].trim();
    if (!tituloSesion) return null;

    const resultado = [tituloSesion];

    for (const item of cruda.slice(1)) {
        if (typeof item === 'string') {
            const cancion = reconstruirCancionDesdeBase(item, songsById);
            if (!cancion) return null;
            resultado.push(cancion);
        } else if (item && typeof item === 'object' && typeof item.titulo === 'string' && typeof item.href === 'string') {
            const salmoMatch = item.href.match(/salmo\.html\?id=([^&#]+)/i);
            if (salmoMatch) {
                let sid = salmoMatch[1];
                try { sid = decodeURIComponent(sid); } catch { /* noop */ }
                if (!sid || sid.includes('..') || sid.includes('/') || sid.includes('\\')) return null;
                resultado.push({
                    titulo: item.titulo.trim(),
                    autor: typeof item.autor === 'string' ? item.autor.trim() : '',
                    href: `./salmo.html?id=${encodeURIComponent(sid)}`,
                });
            } else {
                const base = extraerBaseCancion(item.href);
                if (!base) return null;
                const real = songsById && songsById.get(base);
                resultado.push({
                    titulo: real ? real.title : item.titulo.trim(),
                    autor: real ? (real.author || '') : (typeof item.autor === 'string' ? item.autor.trim() : ''),
                    href: `./cancion.html?id=${encodeURIComponent(base)}`,
                });
            }
        } else {
            return null;
        }
        const ajustes = cleanAdjustments(item.ajustes);
        if (ajustes) resultado.at(-1).ajustes = ajustes;
    }

    return resultado;
}

/** El mismo título con un número detrás, si ya hay una sesión que se llama así. */
export function nombreLibre(titulo, sesiones) {
    let nombre = titulo;
    for (let n = 2; sesiones.some((s) => s[0] === nombre); n++) nombre = `${titulo} (${n})`;
    return nombre;
}
