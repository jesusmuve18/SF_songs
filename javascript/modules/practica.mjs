/**
 * Dentro del tutorial (tutorial.js), la página usa unos datos de prácticas en vez de los del dispositivo: así nada de
 * lo que se enseña toca las sesiones ni los ajustes de quien lo mira. Se carga antes que cualquier otro módulo.
 */
if (window.name === 'sf-tutorial' && window.parent !== window) {
    Object.defineProperty(window, 'localStorage', { value: window.parent.sfPractica });
    // Sin dejar rastro en el historial: «atrás» sale del tutorial
    document.addEventListener('click', (ev) => {
        const link = ev.target.closest('a[href]') || ev.target.closest('li')?.querySelector('a[href]'); // en las listas vale toda la fila
        if (!link || link.getAttribute('href').startsWith('#') || link.closest('.lista-add')) return; // al añadir a una sesión no abren nada
        ev.preventDefault();
        ev.stopPropagation();
        location.replace(link.href);
    }, true);
}
