import './modules/practica.mjs'; // el primero: cambia dónde se guardan los datos
import { linkLogo, NAV_ICONS, paintNav } from './modules/cabecera.mjs';
import './modules/ajustes.mjs';

document.addEventListener('DOMContentLoaded', () => {
    // Barra de navegación (en las páginas de canción solo se ve en escritorio)
    const nav = document.querySelector('#cabecera nav');
    if (nav) {
        nav.classList.add('song-nav');
        paintNav(nav);
    }
    linkLogo();

    // Barra superior de canción: flecha volver + título + ajustes en la misma línea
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
                window.location.href = session === null ? (/salmo\.html$/.test(location.pathname) ? './salmos.html' : './indice.html') : `./sesiones.html#sesion=${session}`;
            }
        });

        const toolsBtn = document.createElement('button');
        toolsBtn.id = 'song-tools-btn';
        toolsBtn.setAttribute('aria-expanded', 'false');
        toolsBtn.type = 'button';
        toolsBtn.title = 'Ajustes (tono, cejilla, velocidad)';
        toolsBtn.setAttribute('aria-label', 'Ajustes');
        toolsBtn.innerHTML = NAV_ICONS.tools;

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
});
