import './modules/practica.mjs'; // el primero: cambia dónde se guardan los datos
import { linkLogo, paintNav } from './modules/cabecera.mjs';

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

    paintNav(nav);
    linkLogo();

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
