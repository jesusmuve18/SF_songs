/** Pone las barras del móvil (la de la hora y la de abajo) del color de fondo de la página, también al cambiar de tema. */
const meta = document.querySelector('meta[name="theme-color"]');

function paint() {
    if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#ffffff';
}

paint();
window.addEventListener('load', paint); // por si los estilos llegan después
new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
