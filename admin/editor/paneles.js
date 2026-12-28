'use strict';

// Tamaño de los paneles laterales: el ancho, igual en todos, se arrastra por el borde izquierdo; en el del texto, el de
// abajo da más sitio para escribir. Se recuerda en este navegador

const PANEL_SIZE_KEY = 'sf_cantoral_paneles';
const PANEL_SIZES = {
    width: { min: 190, max: () => Math.min(640, el.stage.clientWidth - 80), property: '--panel-w' },
    text: { min: 60, max: () => el.stage.clientHeight * 0.7, property: '--panel-text-h' },
};
const panelSize = { width: null, text: null }; // null: el de siempre

/** Pone un tamaño (px), sin pasarse; con null, el de siempre. */
function setPanelSize(name, size) {
    const { min, max, property } = PANEL_SIZES[name];
    panelSize[name] = Number.isFinite(size) ? Math.round(Math.max(min, Math.min(max(), size))) : null;
    if (panelSize[name] === null) el.stage.style.removeProperty(property);
    else el.stage.style.setProperty(property, `${panelSize[name]}px`);
}

function savePanelSizes() {
    if (practice) return; // en el tutorial no se tocan los del visitante
    try {
        localStorage.setItem(PANEL_SIZE_KEY, JSON.stringify(panelSize));
    } catch {
        // sin sitio o sin permiso, solo dura hasta cerrar
    }
}

/** Borde de un panel que cambia un tamaño al arrastrarlo o con las flechas; con doble clic vuelve al de siempre. */
function addPanelEdge(panel, name, { className, label, keys, sizeAt, sizeNow }) {
    const edge = document.createElement('div');
    edge.className = `wy-panel-edge ${className}`;
    edge.tabIndex = 0;
    edge.title = `${label} (doble clic: el de siempre)`;
    edge.setAttribute('role', 'separator');
    edge.setAttribute('aria-label', label);
    edge.setAttribute('aria-orientation', name === 'width' ? 'vertical' : 'horizontal');
    edge.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        const grip = sizeNow() - sizeAt(ev); // distancia del puntero al borde
        const start = sizeAt(ev);
        const drag = new AbortController();
        const { signal } = drag;
        edge.classList.add('is-dragging');
        // Un clic sin mover no cambia nada
        document.addEventListener('pointermove', (move) => { if (sizeAt(move) !== start || panelSize[name]) setPanelSize(name, sizeAt(move) + grip); }, { signal });
        for (const type of ['pointerup', 'pointercancel']) {
            document.addEventListener(type, () => {
                drag.abort();
                edge.classList.remove('is-dragging');
                savePanelSizes();
            }, { signal });
        }
    });
    edge.addEventListener('dblclick', () => {
        setPanelSize(name, null);
        savePanelSizes();
    });
    edge.addEventListener('keydown', (ev) => {
        const step = { [keys[0]]: 16, [keys[1]]: -16 }[ev.key];
        if (!step) return;
        ev.preventDefault();
        ev.stopPropagation(); // que no pase de página ni mueva lo elegido
        setPanelSize(name, sizeNow() + step);
        savePanelSizes();
    });
    panel.append(edge);
}

for (const panel of document.querySelectorAll('.wy-img-panel')) {
    addPanelEdge(panel, 'width', {
        className: 'is-left', label: 'Cambiar el ancho del panel', keys: ['ArrowLeft', 'ArrowRight'],
        sizeAt: (ev) => -ev.clientX, sizeNow: () => panel.offsetWidth,
    });
}
addPanelEdge(el.textPanel, 'text', {
    className: 'is-bottom', label: 'Cambiar el alto del campo', keys: ['ArrowDown', 'ArrowUp'],
    sizeAt: (ev) => ev.clientY, sizeNow: () => el.textContent.offsetHeight,
});

/** Pone los tamaños guardados. */
function loadPanelSizes() {
    let saved = null;
    try {
        saved = JSON.parse(localStorage.getItem(PANEL_SIZE_KEY));
    } catch {
        // lo guardado no vale: los de siempre
    }
    for (const name of Object.keys(PANEL_SIZES)) setPanelSize(name, saved?.[name]);
}
loadPanelSizes();
// En una ventana más pequeña no pueden taparlo todo
window.addEventListener('resize', () => { for (const name of Object.keys(PANEL_SIZES)) if (panelSize[name]) setPanelSize(name, panelSize[name]); });
