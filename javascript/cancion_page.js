import { getDb, getCachedDbSync } from './db_client.js';
import { cancion } from './modules/cancion.mjs';

let currentSongData = null;
let currentVersion = 'full';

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
        toggleEl.querySelectorAll('button[data-version]').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.version === currentVersion);
        });
    }

    cancion.initialize();
}

function renderSong(song) {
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
        toggleEl.querySelectorAll('button[data-version]').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (btn.dataset.version !== currentVersion) {
                    applySongVersion(btn.dataset.version);
                }
            });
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
        document.getElementById('title').textContent = 'Canción no especificada';
        return;
    }

    // Pintado instantáneo si ya está en caché de sesión
    const cached = getCachedDbSync();
    let renderedFromCache = false;
    if (cached && Array.isArray(cached.songs)) {
        const found = cached.songs.find((s) => s.id === id);
        if (found) {
            renderSong(found);
            renderedFromCache = true;
        }
    }

    try {
        const db = await getDb('.');
        const song = db.songs.find((s) => s.id === id);
        if (!song) {
            document.getElementById('title').textContent = 'Canción no encontrada';
            document.getElementById('song-body').textContent = `No se ha encontrado ninguna canción con identificador "${id}".`;
            return;
        }
        if (!renderedFromCache) {
            renderSong(song);
        }
    } catch (err) {
        if (!renderedFromCache) {
            document.getElementById('title').textContent = 'Error al cargar la canción';
            document.getElementById('song-body').textContent = err.message;
        }
    }
}

document.addEventListener('DOMContentLoaded', initSongPage);

