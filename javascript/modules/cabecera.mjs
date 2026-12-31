/** Lo que comparten las cabeceras de todas las páginas: el tema elegido, el menú de navegación y el logo que lleva al inicio. */
import './color_barra.mjs';
import './hueco_camara.mjs';
import './sin_conexion.mjs';

// El tema y el color de los acordes se ponen antes de pintar nada
(function applySavedTheme() {
    const saved = localStorage.getItem('theme') || 'auto';
    if (saved === 'dark' || saved === 'light') {
        document.documentElement.setAttribute('data-theme', saved);
    } else {
        document.documentElement.removeAttribute('data-theme');
    }
    const savedChordColor = localStorage.getItem('chordColor');
    if (savedChordColor && /^#[0-9a-fA-F]{6}$/.test(savedChordColor)) {
        document.documentElement.style.setProperty('--chord', savedChordColor);
    }
})();

export const NAV_ICONS = {
    home: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.172 3 10.5V20a1 1 0 0 0 1 1h5.5v-6.5h5V21H20a1 1 0 0 0 1-1v-9.5l-9-7.328z"/></svg>`,
    songs: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 17.5v-12L20 3.5v12M8.5 9 20 7"/><ellipse cx="6" cy="17.8" rx="3" ry="2.6" transform="rotate(-18 6 17.8)" fill="currentColor" stroke="none"/><ellipse cx="17.5" cy="15.8" rx="3" ry="2.6" transform="rotate(-18 17.5 15.8)" fill="currentColor" stroke="none"/></svg>`,
    sessions: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5.5h18M3 11.5h8.5M3 17.5h8.5"/><path d="M15.5 11.3v8.4l6-4.2z" fill="currentColor"/></svg>`,
    psalms: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 18.8V5a2.5 2.5 0 0 1 2.5-2.5H19v18.8H7.5A2.5 2.5 0 0 1 5 18.8a2.5 2.5 0 0 1 2.5-2.5H19"/><path d="M12.2 5.6v7.6M9.7 8h5"/></svg>`,
    chords: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="4" x2="20" y2="4" stroke-width="2.6"/><line x1="4.5" y1="9.5" x2="19.5" y2="9.5" stroke-width="1.3"/><line x1="4.5" y1="15" x2="19.5" y2="15" stroke-width="1.3"/><line x1="4.5" y1="20.5" x2="19.5" y2="20.5" stroke-width="1.3"/><line x1="4.5" y1="4" x2="4.5" y2="20.5" stroke-width="1.3"/><line x1="8.25" y1="4" x2="8.25" y2="20.5" stroke-width="1.3"/><line x1="12" y1="4" x2="12" y2="20.5" stroke-width="1.3"/><line x1="15.75" y1="4" x2="15.75" y2="20.5" stroke-width="1.3"/><line x1="19.5" y1="4" x2="19.5" y2="20.5" stroke-width="1.3"/><circle cx="15.75" cy="6.8" r="2.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12.2" r="2.1" fill="currentColor" stroke="none"/><circle cx="8.25" cy="17.7" r="2.1" fill="currentColor" stroke="none"/></svg>`,
    config: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
    about: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><line x1="12" y1="16" x2="12" y2="11.5"/><circle cx="12" cy="8" r="0.8" fill="currentColor"/></svg>`,
    // Fuera del menú
    tools: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 3v7.7M4.5 15.3V21M12 3v2.7M12 10.3V21M19.5 3v9.7M19.5 17.3V21"/><circle cx="4.5" cy="13" r="2.3"/><circle cx="12" cy="8" r="2.3"/><circle cx="19.5" cy="15" r="2.3"/></svg>`,
    filter: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 4.5h17l-6.7 8v7l-3.6-2v-5z"/></svg>`,
    addToSession: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5.5h18M3 11.5h8.5M3 17.5h8.5M17.5 12v8M13.5 16h8"/></svg>`,
};

const PAGES = [
    { page: 'index.html', label: 'Inicio', icon: NAV_ICONS.home },
    { page: 'indice.html', label: 'Índice', icon: NAV_ICONS.songs },
    { page: 'salmos.html', label: 'Salmos', icon: NAV_ICONS.psalms },
    { page: 'sesiones.html', label: 'Sesiones', icon: NAV_ICONS.sessions },
    { page: 'acordes.html', label: 'Acordes', icon: NAV_ICONS.chords, isDesktopOnly: true }, // en el móvil se abre desde Inicio
    { page: 'config.html', label: 'Configuración', icon: NAV_ICONS.config, isDesktopOnly: true },
    { page: 'about.html', label: 'Acerca de', icon: NAV_ICONS.about, isDesktopOnly: true },
];

/** Rellena el menú de la página y marca en él la que está abierta. */
export function paintNav(nav) {
    const current = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    nav.innerHTML = `<ul>${PAGES.map(({ page, label, icon, isDesktopOnly }) => `<li${isDesktopOnly ? ' class="nav-desktop-only"' : ''}><a href="./${page}"${
        page === current ? ' class="nav-active" aria-current="page"' : ''} aria-label="${label}" title="${label}">${icon}<span class="nav-label">${label}</span></a></li>`).join('')}</ul>`;
}

/** En pantallas grandes, el logo y el nombre del grupo llevan al inicio. */
export function linkLogo() {
    for (const el of document.querySelectorAll('#logo, #grupo-sf')) {
        el.style.cursor = 'pointer';
        el.addEventListener('click', () => { location.href = './index.html'; });
    }
}
