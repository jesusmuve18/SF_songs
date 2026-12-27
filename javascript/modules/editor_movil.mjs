/** Lo que comparten los dos editores del móvil (canciones y salmos): pestañas, avisos y descartar cambios. */
import { showConfirm } from '../modal.js';

export function createToast(node) {
    let timer = null;
    return (message, type = 'ok') => {
        node.textContent = message;
        node.className = `me-toast ${type}`;
        clearTimeout(timer);
        timer = setTimeout(() => node.classList.add('hidden'), 4200);
    };
}

/** Pestañas .me-tab[data-tab] y sus .me-pane. onPreview: al abrir la vista previa. */
export function createTabs(onPreview) {
    const show = (id) => {
        document.querySelectorAll('.me-tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.tab === id));
        document.querySelectorAll('.me-pane').forEach((pane) => pane.classList.toggle('hidden', pane.id !== `tab-${id}`));
        if (id === 'preview') onPreview();
    };
    document.querySelectorAll('.me-tab').forEach((tab) => tab.addEventListener('click', () => show(tab.dataset.tab)));
    return show;
}

export const confirmDiscard = (question) => showConfirm({ title: 'Cambios sin guardar', message: `${question} y descartar los cambios actuales?`, confirmText: 'Descartar', danger: true });
export const confirmDelete = (what, name) => showConfirm({ title: `Eliminar ${what}`, message: `¿Eliminar «${name}»?`, confirmText: 'Eliminar', danger: true });

/** Botones de filtro: options [{ id, name }]. */
export function paintPills(host, options, selected, onSelect) {
    host.replaceChildren(...options.map(({ id, name }) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `me-filter-pill${id === selected ? ' selected' : ''}`;
        button.setAttribute('aria-pressed', String(id === selected));
        button.textContent = name;
        button.addEventListener('click', () => onSelect(id));
        return button;
    }));
}

/** Una fila de la lista: número, título, línea de datos (textos o nodos) y si es la que se está editando. hasErrors: puntito rojo. */
export function listItem({ number, title, details, isActive, hasErrors, onOpen }) {
    const make = (tag, className, ...children) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        node.append(...children);
        return node;
    };
    const item = make('li', `me-song-item${isActive ? ' active' : ''}${hasErrors ? ' has-errors' : ''}`,
        make('span', 'me-item-num', String(number)),
        make('div', 'me-item-body', make('div', 'me-song-item-title', title),
            make('div', 'me-song-item-meta', ...details.map((detail) => (typeof detail === 'string' ? make('span', '', detail) : make('span', detail.className, detail.text))))));
    if (hasErrors) item.title = 'Tiene líneas por arreglar';
    item.addEventListener('click', onOpen);
    return item;
}
