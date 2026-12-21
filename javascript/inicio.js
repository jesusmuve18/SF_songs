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
                        <span class="home-badge">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
                        </span>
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
