import { normalizeSongHref } from './db_client.js';

const DOVE_ICONS = {
    default: { bg: '#aec4db', icon: './images/design/icons/paloma_default.svg' },
    coral:   { bg: '#e99469', icon: './images/design/icons/paloma_coral.svg' },
    gold:    { bg: '#ecd189', icon: './images/design/icons/paloma_gold.svg' },
    peach:   { bg: '#f2b476', icon: './images/design/icons/paloma_peach.svg' },
    blue:    { bg: '#aec4db', icon: './images/design/icons/paloma_blue.svg' },
};

function obtenerIconoSesion(titulo) {
    try {
        const map = JSON.parse(localStorage.getItem('sesion_iconos') || '{}') || {};
        if (map[titulo] && DOVE_ICONS[map[titulo]]) {
            return DOVE_ICONS[map[titulo]];
        }
    } catch {
        // Ignorar
    }
    const norm = String(titulo || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
    if (norm.startsWith('eucaristia')) return DOVE_ICONS.coral;
    if (norm.startsWith('oracion')) return DOVE_ICONS.gold;
    return DOVE_ICONS.default;
}

document.addEventListener('DOMContentLoaded', () => {
    // 1. Canciones recientes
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

    // 2. Sesiones guardadas
    try {
        const sesiones = JSON.parse(localStorage.getItem('sesiones') || '[]');
        const bloque = document.getElementById('bloque-sesiones');
        const ul = document.getElementById('lista-sesiones-inicio');

        if (Array.isArray(sesiones) && sesiones.length > 0 && bloque && ul) {
            ul.innerHTML = '';
            sesiones.forEach((s, idx) => {
                if (!Array.isArray(s) || !s[0]) return;
                const style = obtenerIconoSesion(s[0]);
                const numCanciones = Math.max(0, s.length - 1);
                const sub = numCanciones === 1 ? '1 canción' : `${numCanciones} canciones`;

                const li = document.createElement('li');
                li.className = 'home-item';
                li.innerHTML = `
                    <a href="./sesiones.html#abrir=${idx}">
                        <span class="home-badge" style="background-color: ${style.bg};">
                            <img src="${style.icon}" alt="">
                        </span>
                        <span class="home-item-info">
                            <span class="home-item-title"></span>
                            <span class="home-item-sub"></span>
                        </span>
                    </a>
                `;
                li.querySelector('.home-item-title').textContent = s[0];
                li.querySelector('.home-item-sub').textContent = sub;
                ul.appendChild(li);
            });
            bloque.classList.remove('hidden');
        }
    } catch {
        // Ignorar
    }
});
