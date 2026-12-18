import { mountSongBrowser } from './search_engine.js';

document.addEventListener('DOMContentLoaded', () => {
    const qParam = new URLSearchParams(window.location.search).get('q') || '';
    mountSongBrowser({
        container: document.getElementById('indice'),
        searchInput: document.getElementById('buscador'),
        emptyEl: document.getElementById('indice-vacio'),
        initialQuery: qParam,
    });
});
