import './modules/color_barra.mjs';
import './modules/hueco_camara.mjs';
import './modules/sin_conexion.mjs';
import { currentAdjustments } from './modules/sesion_en_curso.mjs';
import { showPrompt } from './modal.js';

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

    const BASE = location.pathname.includes('/songs/') ? '..' : '.';

    // Poblar barra de navegación (solo visible en escritorio en páginas de canción)
    const nav = document.querySelector('#cabecera nav');
    if (nav) {
        nav.classList.add('song-nav');
        const items = [
            { href: `${BASE}/index.html`,    label: 'Inicio',        icon: NAV_ICONS.home },
            { href: `${BASE}/indice.html`,   label: 'Índice',        icon: NAV_ICONS.search },
            { href: `${BASE}/sesiones.html`, label: 'Sesiones',      icon: NAV_ICONS.list },
            { href: `${BASE}/acordes.html`,  label: 'Acordes',       icon: NAV_ICONS.chords },
            { href: `${BASE}/config.html`,   label: 'Configuración', icon: NAV_ICONS.config },
            { href: `${BASE}/about.html`,    label: 'Acerca de',     icon: NAV_ICONS.about },
        ];
        nav.innerHTML = `<ul>${items.map((it) =>
            `<li><a href="${it.href}">${it.icon}<span class="nav-label">${it.label}</span></a></li>`
        ).join('')}</ul>`;
    }

    // En desktop, clic en logo lleva al inicio
    [document.getElementById('logo'), document.getElementById('grupo-sf')].forEach((el) => {
        if (el) {
            el.style.cursor = 'pointer';
            el.addEventListener('click', () => { window.location.href = `${BASE}/index.html`; });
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
                const session = new URLSearchParams(location.search).get('sesion');
                window.location.href = session === null ? `${BASE}/indice.html` : `${BASE}/sesiones.html#sesion=${session}`;
            }
        });

        const toolsBtn = document.createElement('button');
        toolsBtn.id = 'song-tools-btn';
        toolsBtn.type = 'button';
        toolsBtn.title = 'Herramientas (cejilla, tono, velocidad)';
        toolsBtn.setAttribute('aria-label', 'Herramientas');
        toolsBtn.innerHTML = NAV_ICONS.config;

        const heading = document.createElement('div');
        heading.id = 'song-heading';

        const artistEl = document.querySelector('#cuerpo #artist');

        titleEl.parentNode.insertBefore(topbar, titleEl);
        topbar.appendChild(backBtn);
        heading.appendChild(titleEl);
        if (artistEl) heading.appendChild(artistEl);
        topbar.appendChild(heading);
        topbar.appendChild(toolsBtn);

        // Botón de la mesa de sonido, si está puesta y visible en Configuración
        const mixer = JSON.parse(localStorage.getItem('mesaSonido') || 'null');
        if (mixer?.host && mixer.isOn !== false) import('./modules/mesa_panel.mjs').then(({ addMixerButton }) => addMixerButton(topbar, toolsBtn));
    }

    // Menú de 3 puntitos junto a "Herramientas" (Compartir + Añadir a sesión) — canciones y salmos
    if (menu_tools && !menu_tools.querySelector('.tools-header')) {
        const h2 = menu_tools.querySelector('h2');
        if (h2) {
            const header = document.createElement('div');
            header.className = 'tools-header';

            const wrap = document.createElement('div');
            wrap.className = 'tools-more-wrap';
            wrap.innerHTML = `
                <button type="button" class="tools-more-btn" aria-label="Más opciones" title="Más opciones">
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/>
                    </svg>
                </button>
                <div class="tools-dropdown hidden" role="menu">
                    <button type="button" class="tools-dropdown-item" data-action="share" role="menuitem">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
                            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
                        </svg>
                        <span>Compartir</span>
                    </button>
                    <button type="button" class="tools-dropdown-item" data-action="add-session" role="menuitem">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="14" y2="18"/>
                            <line x1="19" y1="15" x2="19" y2="21"/><line x1="16" y1="18" x2="22" y2="18"/>
                            <circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/>
                        </svg>
                        <span>Añadir a sesión</span>
                    </button>
                </div>
            `;

            h2.parentNode.insertBefore(header, h2);
            header.appendChild(h2);
            header.appendChild(wrap);

            const moreBtn = wrap.querySelector('.tools-more-btn');
            const dropdown = wrap.querySelector('.tools-dropdown');

            const showToast = (msg) => {
                let toast = document.getElementById('sf-song-toast');
                if (!toast) {
                    toast = document.createElement('div');
                    toast.id = 'sf-song-toast';
                    toast.className = 'sf-song-toast';
                    toast.setAttribute('role', 'status');
                    document.body.appendChild(toast);
                }
                toast.textContent = msg;
                toast.classList.remove('hidden');
                clearTimeout(toast._timer);
                toast._timer = setTimeout(() => toast.classList.add('hidden'), 3200);
            };

            const getCurrentItemPayload = () => {
                const titulo = (document.getElementById('title')?.textContent || document.title || '').trim();
                const autor = (document.getElementById('artist')?.textContent || '').trim();
                const isSalmo = location.pathname.toLowerCase().includes('salmo.html');
                const id = new URLSearchParams(location.search).get('id') || '';
                const href = isSalmo
                    ? `./salmo.html?id=${encodeURIComponent(id)}`
                    : (id ? `./cancion.html?id=${encodeURIComponent(id)}` : location.pathname + location.search);
                const ajustes = currentAdjustments(); // tal como está puesta ahora
                return { titulo, autor, href, ...(ajustes ? { ajustes } : {}) };
            };

            const DOVE_PALETTE = {
                default: { bg: '#aec4db', icon: `${BASE}/images/design/icons/paloma_default.svg` },
                coral:   { bg: '#e99469', icon: `${BASE}/images/design/icons/paloma_coral.svg` },
                gold:    { bg: '#ecd189', icon: `${BASE}/images/design/icons/paloma_gold.svg` },
                peach:   { bg: '#f2b476', icon: `${BASE}/images/design/icons/paloma_peach.svg` },
                blue:    { bg: '#aec4db', icon: `${BASE}/images/design/icons/paloma_blue.svg` },
            };

            const getSessionIcon = (sessionTitle) => {
                let map = {};
                try { map = JSON.parse(localStorage.getItem('sesion_iconos') || '{}') || {}; } catch { /* noop */ }
                if (map[sessionTitle] && DOVE_PALETTE[map[sessionTitle]]) return DOVE_PALETTE[map[sessionTitle]];
                const n = String(sessionTitle || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
                if (n.startsWith('eucaristia')) return DOVE_PALETTE.coral;
                if (n.startsWith('oracion')) return DOVE_PALETTE.gold;
                return DOVE_PALETTE.default;
            };

            const openAddToSessionModal = () => {
                let modal = document.getElementById('add-to-session-modal');
                if (!modal) {
                    modal = document.createElement('div');
                    modal.id = 'add-to-session-modal';
                    modal.className = 'adv-modal-backdrop hidden';
                    modal.setAttribute('role', 'dialog');
                    modal.setAttribute('aria-modal', 'true');
                    modal.setAttribute('aria-label', 'Añadir a sesión');
                    modal.innerHTML = `
                        <div class="adv-modal">
                            <div class="adv-modal-header">
                                <h3>Añadir a sesión</h3>
                                <button type="button" class="adv-modal-close" aria-label="Cerrar">&times;</button>
                            </div>
                            <div class="adv-modal-body">
                                <input type="search" class="add-session-search" placeholder="Buscar sesión..." autocomplete="off">
                                <ul class="add-session-list"></ul>
                                <div class="add-session-empty hidden"></div>
                            </div>
                            <div class="adv-modal-footer">
                                <button type="button" class="adv-btn-clear" data-action="new-session">+ Nueva sesión</button>
                                <button type="button" class="adv-btn-apply" data-action="close">Cerrar</button>
                            </div>
                        </div>
                    `;
                    document.body.appendChild(modal);

                    const close = () => modal.classList.add('hidden');
                    modal.querySelector('.adv-modal-close').addEventListener('click', close);
                    modal.querySelector('[data-action="close"]').addEventListener('click', close);
                    modal.addEventListener('click', (ev) => { if (ev.target === modal) close(); });
                    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') close(); });

                    modal.querySelector('[data-action="new-session"]').addEventListener('click', async () => {
                        close();
                        const name = await showPrompt({
                            title: 'Nueva sesión',
                            placeholder: 'Ej. Eucaristía domingo',
                            confirmText: 'Crear',
                            required: true,
                        });
                        if (!name || !name.trim()) return;
                        let list = [];
                        try { list = JSON.parse(localStorage.getItem('sesiones') || '[]'); } catch { list = []; }
                        if (!Array.isArray(list)) list = [];
                        const item = getCurrentItemPayload();
                        list.push([name.trim(), item]);
                        localStorage.setItem('sesiones', JSON.stringify(list));
                        showToast(`Añadido a «${name.trim()}»`);
                    });

                    modal.querySelector('.add-session-search').addEventListener('input', () => renderSessionList());
                }

                const searchInput = modal.querySelector('.add-session-search');
                const ul = modal.querySelector('.add-session-list');
                const emptyEl = modal.querySelector('.add-session-empty');

                const renderSessionList = () => {
                    let list = [];
                    try { list = JSON.parse(localStorage.getItem('sesiones') || '[]'); } catch { list = []; }
                    if (!Array.isArray(list)) list = [];

                    const q = (searchInput.value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
                    const matches = list
                        .map((s, idx) => ({ s, idx }))
                        .filter(({ s }) => Array.isArray(s) && typeof s[0] === 'string')
                        .filter(({ s }) => !q || s[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(q));

                    ul.innerHTML = '';
                    if (matches.length === 0) {
                        emptyEl.classList.remove('hidden');
                        emptyEl.textContent = list.length === 0
                            ? 'Todavía no tienes sesiones. Crea una con «+ Nueva sesión».'
                            : 'No se han encontrado sesiones con ese nombre.';
                        return;
                    }
                    emptyEl.classList.add('hidden');

                    const frag = document.createDocumentFragment();
                    for (const { s, idx } of matches) {
                        const li = document.createElement('li');
                        li.className = 'add-session-row';
                        const pal = getSessionIcon(s[0]);
                        const count = Math.max(0, s.length - 1);
                        li.innerHTML = `
                            <span class="add-session-dove" style="background-color:${pal.bg};"><img src="${pal.icon}" alt=""></span>
                            <div class="add-session-info">
                                <div class="add-session-name"></div>
                                <div class="add-session-count">${count === 1 ? '1 elemento' : `${count} elementos`}</div>
                            </div>
                        `;
                        li.querySelector('.add-session-name').textContent = s[0];
                        li.addEventListener('click', () => {
                            const payload = getCurrentItemPayload();
                            list[idx].push(payload);
                            localStorage.setItem('sesiones', JSON.stringify(list));
                            modal.classList.add('hidden');
                            showToast(`Añadido a «${s[0]}»`);
                        });
                        frag.appendChild(li);
                    }
                    ul.appendChild(frag);
                };

                searchInput.value = '';
                renderSessionList();
                modal.classList.remove('hidden');
                setTimeout(() => searchInput.focus(), 40);
            };

            moreBtn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                dropdown.classList.toggle('hidden');
            });

            dropdown.addEventListener('click', async (ev) => {
                const btn = ev.target.closest('.tools-dropdown-item');
                if (!btn) return;
                ev.stopPropagation();
                dropdown.classList.add('hidden');

                if (btn.dataset.action === 'share') {
                    const item = getCurrentItemPayload();
                    const url = new URL(item.href, location.href).href; // sin la sesión, que es de este dispositivo
                    toggleTools(false);
                    if (navigator.share) {
                        try {
                            await navigator.share({ title: item.titulo || document.title, url });
                            return;
                        } catch (err) {
                            if (err && err.name === 'AbortError') return;
                        }
                    }
                    try {
                        await navigator.clipboard.writeText(url);
                        showToast('Enlace copiado al portapapeles');
                    } catch {
                        await showPrompt({
                            title: 'Compartir',
                            message: 'Copia este enlace:',
                            defaultValue: url,
                            confirmText: 'Cerrar',
                            readOnly: true,
                        });
                    }
                } else if (btn.dataset.action === 'add-session') {
                    toggleTools(false);
                    openAddToSessionModal();
                }
            });

            document.addEventListener('click', (ev) => {
                if (!ev.target.closest('.tools-more-wrap')) {
                    dropdown.classList.add('hidden');
                }
            });
        }
    }
});
