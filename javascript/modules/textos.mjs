/** Funciones de texto que comparten la web, el panel y los programas que generan las bases de datos. */

/** Sin tildes y en minúsculas, para buscar y comparar. */
export const plain = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const slugify = (text) => plain(text).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Identificador de una canción: el nombre de su archivo y lo que sale en su dirección. */
export function makeSlug(title, author) {
    const name = slugify(title) || 'cancion';
    const by = slugify(author);
    return by ? `${name}_${by}` : name;
}

export const escapeHtml = (text) => String(text ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
