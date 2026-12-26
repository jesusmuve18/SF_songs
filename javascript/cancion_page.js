import { getDb, getCachedDbSync } from './db_client.js';
import { cancion } from './modules/cancion.mjs';

let currentSongData = null;
let currentVersion = 'full';

function hideSongLoader() {
    const cuerpo = document.getElementById('cuerpo');
    const loader = document.getElementById('song-loader');
    if (cuerpo) cuerpo.classList.remove('is-loading');
    if (loader) loader.classList.add('hidden');
}

function applySongVersion(version) {
    if (!currentSongData) return;
    const useReduced = version === 'reduced' && Boolean(currentSongData.reducedHtml);
    currentVersion = useReduced ? 'reduced' : 'full';

    const toneEl = document.getElementById('original-tone');
    const bodyEl = document.getElementById('song-body');
    const toggleEl = document.getElementById('version-toggle');

    if (toneEl) {
        toneEl.removeAttribute('acorde');
        toneEl.innerHTML = currentSongData.tone || '';
    }

    if (bodyEl) {
        let html = useReduced ? currentSongData.reducedHtml : (currentSongData.html || '');
        if (currentSongData.capo && currentSongData.capo > 0) {
            html += `<span id="cejilla-original">${currentSongData.capo}</span>`;
        }
        bodyEl.innerHTML = html;
    }

    const rowEl = document.getElementById('ajuste-version');
    if (rowEl) {
        rowEl.classList.toggle('hidden', !currentSongData.reducedHtml);
    }
    if (toggleEl) {
        const isRight = currentVersion === 'reduced';
        toggleEl.classList.toggle('is-right', isRight);
        toggleEl.setAttribute('aria-checked', String(isRight));
    }

    cancion.initialize();
}

function renderSong(song) {
    hideSongLoader();
    currentSongData = song;
    document.title = `${song.title} — Grupo San Francisco`;

    const titleEl = document.getElementById('title');
    const artistEl = document.getElementById('artist');
    const tagsEl = document.getElementById('song-tags');

    if (titleEl) titleEl.textContent = song.title;
    if (artistEl) artistEl.textContent = song.author || '';
    if (tagsEl) tagsEl.classList.add('hidden');

    const toggleEl = document.getElementById('version-toggle');
    if (toggleEl && !toggleEl.dataset.bound) {
        toggleEl.dataset.bound = '1';
        toggleEl.addEventListener('click', () => {
            applySongVersion(currentVersion === 'full' ? 'reduced' : 'full');
        });
    }

    cancion.setChordVariants(song.chordVariants || {});
    applySongVersion(song.defaultWebVersion || 'full');

    // Guardar en Recientes
    try {
        const entry = {
            titulo: song.title,
            autor: song.author || '',
            href: `./cancion.html?id=${encodeURIComponent(song.id)}`,
        };
        const list = JSON.parse(localStorage.getItem('recientes') || '[]');
        const filtered = Array.isArray(list)
            ? list.filter((s) => s && s.href !== entry.href && s.titulo !== entry.titulo)
            : [];
        filtered.unshift(entry);
        localStorage.setItem('recientes', JSON.stringify(filtered.slice(0, 8)));
    } catch {
        // Ignorar
    }
}

async function initSongPage() {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');

    if (!id) {
        hideSongLoader();
        document.getElementById('title').textContent = 'Canción no especificada';
        return;
    }

    // Pintado instantáneo si ya está en caché de sesión
    const cached = getCachedDbSync();
    let renderedFromCache = null;
    if (cached && Array.isArray(cached.songs)) {
        const found = cached.songs.find((s) => s.id === id);
        if (found) {
            renderSong(found);
            renderedFromCache = JSON.stringify(found);
        }
    }

    try {
        const db = await getDb('.');
        const song = db.songs.find((s) => s.id === id);
        if (!song) {
            hideSongLoader();
            document.getElementById('title').textContent = 'Canción no encontrada';
            document.getElementById('song-body').textContent = `No se ha encontrado ninguna canción con identificador "${id}".`;
            return;
        }
        if (renderedFromCache !== JSON.stringify(song)) { // también si ha cambiado desde la copia de la pestaña
            renderSong(song);
        }
    } catch (err) {
        if (!renderedFromCache) {
            hideSongLoader();
            document.getElementById('title').textContent = 'Error al cargar la canción';
            document.getElementById('song-body').textContent = err.message;
        }
    }
}

document.addEventListener('DOMContentLoaded', initSongPage);

