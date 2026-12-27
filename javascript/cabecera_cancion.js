import './modules/practica.mjs'; // el primero: cambia dónde se guardan los datos
import { linkLogo, NAV_ICONS, paintNav } from './modules/cabecera.mjs';
import { openAddToSession } from './modules/anadir_a_sesion.mjs';
import { currentAdjustments } from './modules/sesion_en_curso.mjs';
import { showPrompt } from './modal.js';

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

    // Barra de navegación (en las páginas de canción solo se ve en escritorio)
    const nav = document.querySelector('#cabecera nav');
    if (nav) {
        nav.classList.add('song-nav');
        paintNav(nav);
    }
    linkLogo();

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
                window.location.href = session === null ? './indice.html' : `./sesiones.html#sesion=${session}`;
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
                    openAddToSession(getCurrentItemPayload, (name) => showToast(`Añadido a «${name}»`));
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
