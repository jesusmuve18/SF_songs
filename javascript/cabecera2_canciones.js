// Aplicar tema guardado (auto | light | dark) antes de pintar
(function applySavedTheme() {
    const saved = localStorage.getItem('theme') || 'auto';
    if (saved === 'dark' || saved === 'light') {
        document.documentElement.setAttribute('data-theme', saved);
    } else {
        document.documentElement.removeAttribute('data-theme');
    }
})();

const NAV_ICONS = {
    home: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.172 3 10.5V20a1 1 0 0 0 1 1h5.5v-6.5h5V21H20a1 1 0 0 0 1-1v-9.5l-9-7.328z"/></svg>`,
    search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7.5"/><line x1="20.5" y1="20.5" x2="16.5" y2="16.5"/></svg>`,
    list: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/></svg>`,
    chords: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="4" x2="20" y2="4" stroke-width="2.6"/><line x1="4.5" y1="9.5" x2="19.5" y2="9.5" stroke-width="1.3"/><line x1="4.5" y1="15" x2="19.5" y2="15" stroke-width="1.3"/><line x1="4.5" y1="20.5" x2="19.5" y2="20.5" stroke-width="1.3"/><line x1="4.5" y1="4" x2="4.5" y2="20.5" stroke-width="1.3"/><line x1="8.25" y1="4" x2="8.25" y2="20.5" stroke-width="1.3"/><line x1="12" y1="4" x2="12" y2="20.5" stroke-width="1.3"/><line x1="15.75" y1="4" x2="15.75" y2="20.5" stroke-width="1.3"/><line x1="19.5" y1="4" x2="19.5" y2="20.5" stroke-width="1.3"/><circle cx="15.75" cy="6.8" r="2.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12.2" r="2.1" fill="currentColor" stroke="none"/><circle cx="8.25" cy="17.7" r="2.1" fill="currentColor" stroke="none"/></svg>`,
    config: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
    about: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><line x1="12" y1="16" x2="12" y2="11.5"/><circle cx="12" cy="8" r="0.8" fill="currentColor"/></svg>`,
};

let menu_tools = document.querySelector('#contenedor-tools');
let oculto = 'hidden';
let mostrandoTools = false;

function toggleTools(forceState) {
    if (!menu_tools) return;
    mostrandoTools = typeof forceState === 'boolean' ? forceState : !mostrandoTools;
    menu_tools.classList.toggle(oculto, !mostrandoTools);
}

document.addEventListener('click', (ev) => {
    if (ev.target.closest('#icono-tools') || ev.target.closest('#song-tools-btn')) {
        toggleTools();
        return;
    }
    if (mostrandoTools && !ev.target.closest('#contenedor-tools')) {
        toggleTools(false);
    }
});

document.addEventListener('DOMContentLoaded', () => {
    menu_tools = document.querySelector('#contenedor-tools');
    if (menu_tools) menu_tools.classList.add(oculto);

    // Ocultar buscador heredado de la plantilla
    const menuBuscar = document.querySelector('#cabecera #contenedor-buscador');
    if (menuBuscar) menuBuscar.classList.add(oculto);

    // Poblar barra de navegación (solo visible en escritorio en páginas de canción)
    const nav = document.querySelector('#cabecera nav');
    if (nav) {
        nav.classList.add('song-nav');
        const items = [
            { href: '../index.html',    label: 'Inicio',        icon: NAV_ICONS.home },
            { href: '../indice.html',   label: 'Índice',        icon: NAV_ICONS.search },
            { href: '../sesiones.html', label: 'Sesiones',      icon: NAV_ICONS.list },
            { href: '../acordes.html',  label: 'Acordes',       icon: NAV_ICONS.chords },
            { href: '../config.html',   label: 'Configuración', icon: NAV_ICONS.config },
            { href: '../about.html',    label: 'Acerca de',     icon: NAV_ICONS.about },
        ];
        nav.innerHTML = `<ul>${items.map((it) =>
            `<li><a href="${it.href}">${it.icon}<span class="nav-label">${it.label}</span></a></li>`
        ).join('')}</ul>`;
    }

    // En desktop, clic en logo lleva al inicio
    [document.getElementById('logo'), document.getElementById('grupo-sf')].forEach((el) => {
        if (el) {
            el.style.cursor = 'pointer';
            el.addEventListener('click', () => { window.location.href = '../index.html'; });
        }
    });

    // Barra superior de canción: flecha volver + título + engranaje en la misma línea
    const titleEl = document.querySelector('#cuerpo #title');
    if (titleEl && !document.getElementById('song-topbar')) {
        const topbar = document.createElement('div');
        topbar.id = 'song-topbar';

        const backBtn = document.createElement('button');
        backBtn.id = 'volver-cancion';
        backBtn.type = 'button';
        backBtn.title = 'Volver atrás';
        backBtn.setAttribute('aria-label', 'Volver atrás');
        backBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
        backBtn.addEventListener('click', () => {
            if (window.history.length > 1 && document.referrer) {
                window.history.back();
            } else {
                window.location.href = '../indice.html';
            }
        });

        const toolsBtn = document.createElement('button');
        toolsBtn.id = 'song-tools-btn';
        toolsBtn.type = 'button';
        toolsBtn.title = 'Herramientas (cejilla, tono, velocidad)';
        toolsBtn.setAttribute('aria-label', 'Herramientas');
        toolsBtn.innerHTML = NAV_ICONS.config;

        titleEl.parentNode.insertBefore(topbar, titleEl);
        topbar.appendChild(backBtn);
        topbar.appendChild(titleEl);
        topbar.appendChild(toolsBtn);
    }

    // Guardar esta canción en "Recientes" (localStorage) para mostrarla en Inicio
    try {
        const titleEl = document.querySelector('#cuerpo #title');
        const artistEl = document.querySelector('#cuerpo #artist');
        const filename = location.pathname.split('/').pop();
        if (titleEl && filename && filename !== '__preview__.html') {
            const entry = {
                titulo: titleEl.textContent.trim(),
                autor: artistEl ? artistEl.textContent.trim() : '',
                href: `./songs/${filename}`,
            };
            const list = JSON.parse(localStorage.getItem('recientes') || '[]');
            const filtered = Array.isArray(list) ? list.filter((s) => s && s.href !== entry.href) : [];
            filtered.unshift(entry);
            localStorage.setItem('recientes', JSON.stringify(filtered.slice(0, 8)));
        }
    } catch {
        // Ignorar si localStorage no está disponible
    }
});
