import './modules/color_barra.mjs';
import './modules/hueco_camara.mjs';
import './modules/sin_conexion.mjs';
// Aplicar tema y color de acordes guardados antes de pintar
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

const NAV_ICONS = {
    home: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.172 3 10.5V20a1 1 0 0 0 1 1h5.5v-6.5h5V21H20a1 1 0 0 0 1-1v-9.5l-9-7.328z"/></svg>`,
    search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7.5"/><line x1="20.5" y1="20.5" x2="16.5" y2="16.5"/></svg>`,
    list: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/></svg>`,
    chords: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="4" x2="20" y2="4" stroke-width="2.6"/><line x1="4.5" y1="9.5" x2="19.5" y2="9.5" stroke-width="1.3"/><line x1="4.5" y1="15" x2="19.5" y2="15" stroke-width="1.3"/><line x1="4.5" y1="20.5" x2="19.5" y2="20.5" stroke-width="1.3"/><line x1="4.5" y1="4" x2="4.5" y2="20.5" stroke-width="1.3"/><line x1="8.25" y1="4" x2="8.25" y2="20.5" stroke-width="1.3"/><line x1="12" y1="4" x2="12" y2="20.5" stroke-width="1.3"/><line x1="15.75" y1="4" x2="15.75" y2="20.5" stroke-width="1.3"/><line x1="19.5" y1="4" x2="19.5" y2="20.5" stroke-width="1.3"/><circle cx="15.75" cy="6.8" r="2.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12.2" r="2.1" fill="currentColor" stroke="none"/><circle cx="8.25" cy="17.7" r="2.1" fill="currentColor" stroke="none"/></svg>`,
    config: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
    about: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><line x1="12" y1="16" x2="12" y2="11.5"/><circle cx="12" cy="8" r="0.8" fill="currentColor"/></svg>`,
};

// Flecha de volver: su enlace es la página de la que cuelga esta (editores → Configuración → Inicio)
document.addEventListener('click', (ev) => {
    const back = ev.target.closest?.('a.page-back-btn');
    if (!back || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    ev.preventDefault();
    const from = document.referrer ? new URL(document.referrer) : null;
    const isEditor = /\/editar[\w-]*\.html$/;
    // Se retrocede de verdad: abrir otra vez la página anterior dejaría esta detrás, y se entraría en bucle.
    // Si se viene de un editor, lo de atrás es el editor: entonces se va a la página de la que cuelga
    const canGoBack = from?.origin === location.origin && history.length > 1 && from.pathname !== location.pathname
        && !(isEditor.test(from.pathname) && !isEditor.test(location.pathname));
    if (canGoBack) history.back();
    else location.replace(back.href);
});

document.addEventListener('DOMContentLoaded', () => {
    const nav = document.querySelector('#cabecera nav');
    if (!nav) return;

    const currentPage = (location.pathname.split('/').pop() || 'index.html').toLowerCase();

    const items = [
        { href: './index.html',   page: 'index.html',   label: 'Inicio',        icon: NAV_ICONS.home,   desktopOnly: false },
        { href: './indice.html',  page: 'indice.html',  label: 'Índice',        icon: NAV_ICONS.search, desktopOnly: false },
        { href: './sesiones.html',page: 'sesiones.html',label: 'Sesiones',      icon: NAV_ICONS.list,   desktopOnly: false },
        { href: './acordes.html', page: 'acordes.html', label: 'Acordes',       icon: NAV_ICONS.chords, desktopOnly: false },
        { href: './config.html',  page: 'config.html',  label: 'Configuración', icon: NAV_ICONS.config, desktopOnly: true },
        { href: './about.html',   page: 'about.html',   label: 'Acerca de',     icon: NAV_ICONS.about,  desktopOnly: true },
    ];

    nav.innerHTML = `<ul>${items.map((it) => {
        const active = currentPage === it.page || (currentPage === '' && it.page === 'index.html');
        const liClass = it.desktopOnly ? ' class="nav-desktop-only"' : '';
        return `<li${liClass}><a href="${it.href}" class="${active ? 'nav-active' : ''}" aria-label="${it.label}">${it.icon}<span class="nav-label">${it.label}</span></a></li>`;
    }).join('')}</ul>`;

    // En desktop, hacer clic en el logo lleva al inicio
    const logo = document.getElementById('logo');
    const brand = document.getElementById('grupo-sf');
    [logo, brand].forEach((el) => {
        if (el) {
            el.style.cursor = 'pointer';
            el.addEventListener('click', () => { window.location.href = './index.html'; });
        }
    });

    // Botón "X" personalizado para borrar en todas las barras .search-pill-wrap
    function ensureClearBtn(wrap) {
        if (!wrap) return null;
        let btn = wrap.querySelector('.search-clear-btn');
        if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'search-clear-btn hidden';
            btn.title = 'Borrar búsqueda';
            btn.setAttribute('aria-label', 'Borrar búsqueda');
            btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
            const icon = wrap.querySelector('.search-pill-icon');
            if (icon) {
                wrap.insertBefore(btn, icon);
            } else {
                wrap.appendChild(btn);
            }
        }
        return btn;
    }

    function syncClearBtn(input) {
        const wrap = input.closest('.search-pill-wrap');
        if (!wrap) return;
        const btn = ensureClearBtn(wrap);
        if (btn) {
            btn.classList.toggle('hidden', input.value.length === 0);
        }
    }

    document.querySelectorAll('.search-pill-wrap input').forEach(syncClearBtn);

    document.addEventListener('input', (e) => {
        if (e.target.matches('.search-pill-wrap input')) {
            syncClearBtn(e.target);
        }
    });

    document.addEventListener('click', (e) => {
        const clearBtn = e.target.closest('.search-clear-btn');
        if (!clearBtn) return;
        const wrap = clearBtn.closest('.search-pill-wrap');
        const input = wrap ? wrap.querySelector('input') : null;
        if (!input) return;
        input.value = '';
        clearBtn.classList.add('hidden');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
    });
});
