// Cliente compartido para cargar data/db.json de forma ultrarrápida y siempre actualizada
const STORAGE_KEY = 'sf_songs_db_cache_v1';
let memoryPromise = null;

export function normalizeSongHref(href) {
    if (!href) return './indice.html';
    if (href.includes('cancion.html?id=')) {
        const idx = href.indexOf('cancion.html?id=');
        return './' + href.slice(idx);
    }
    const m = String(href).match(/(?:^|\/)songs\/([^/?#]+)\.html$/i);
    if (m) {
        return `./cancion.html?id=${encodeURIComponent(decodeURIComponent(m[1]))}`;
    }
    return href;
}

export function extractSongId(hrefOrId) {
    if (!hrefOrId) return null;
    const str = String(hrefOrId).trim();
    const qMatch = str.match(/cancion\.html\?id=([^&#]+)/i);
    if (qMatch) {
        try { return decodeURIComponent(qMatch[1]); } catch { return qMatch[1]; }
    }
    const htmlMatch = str.match(/(?:^|\/)songs\/([^/?#]+)\.html$/i);
    if (htmlMatch) {
        try { return decodeURIComponent(htmlMatch[1]); } catch { return htmlMatch[1]; }
    }
    return null;
}

export function getDb(base = '.') {
    if (memoryPromise) return memoryPromise;

    memoryPromise = (async () => {
        try {
            const res = await fetch(`${base}/data/db.json?t=${Date.now()}`, { cache: 'no-store' });
            if (!res.ok) throw new Error('Error al cargar la base de datos de canciones');
            const db = await res.json();
            try {
                sessionStorage.setItem(STORAGE_KEY, JSON.stringify(db));
            } catch {
                // Ignorar si excede cuota de sessionStorage
            }
            return db;
        } catch (err) {
            // Fallback a caché de sesión si no hay conexión momentánea
            try {
                const cached = sessionStorage.getItem(STORAGE_KEY);
                if (cached) return JSON.parse(cached);
            } catch {
                // Ignorar
            }
            memoryPromise = null; // para poder intentarlo otra vez sin recargar
            throw err;
        }
    })();

    return memoryPromise;
}

export function getCachedDbSync() {
    try {
        const cached = sessionStorage.getItem(STORAGE_KEY);
        if (cached) return JSON.parse(cached);
    } catch {
        // Ignorar
    }
    return null;
}


/** Busca una canción por su identificador, también por los que tuvo antes de cambiar de título o de autor. */
export const findSong = (db, id) => db?.songs?.find((song) => song.id === id) || db?.songs?.find((song) => song.aliases?.includes(id));
