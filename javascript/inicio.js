import { NAV_ICONS } from './modules/cabecera.mjs';
import { normalizeSongHref } from './db_client.js';

document.addEventListener('DOMContentLoaded', () => {
    try {
        const recientes = JSON.parse(localStorage.getItem('recientes') || '[]');
        const ul = document.getElementById('lista-recientes');
        const empty = document.getElementById('recientes-vacio');

        if (Array.isArray(recientes) && recientes.length > 0 && ul) {
            if (empty) empty.classList.add('hidden');
            ul.innerHTML = '';
            recientes.slice(0, 6).forEach((song) => {
                const li = document.createElement('li');
                li.className = 'home-item';
                li.innerHTML = `
                    <a href="">
                        <span class="home-badge">${NAV_ICONS.songs}</span>
                        <span class="home-item-info">
                            <span class="home-item-title"></span>
                            <span class="home-item-sub"></span>
                        </span>
                    </a>
                `;
                li.querySelector('a').href = normalizeSongHref(song.href);
                li.querySelector('.home-item-title').textContent = song.titulo || 'Canción';
                li.querySelector('.home-item-sub').textContent = song.autor || '';
                ul.appendChild(li);
            });
        }
    } catch {
        // Ignorar
    }
});
