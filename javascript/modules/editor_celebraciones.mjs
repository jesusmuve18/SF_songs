/** Cuándo se canta un salmo, en los editores del panel y del móvil: días y ciclos. Estilos: editor_celebraciones.css. */
import { CICLOS, TIEMPOS } from './celebraciones.mjs';

const make = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
};

/** inputClass y selectClass: los de la página. Devuelve { set(celebraciones), get() }. */
export function createCelebrationsEditor(host, { inputClass = '', selectClass = '', onChange }) {
    const rows = make('div', { className: 'celebraciones' });
    const add = make('button', { type: 'button', className: 'celebracion-nueva', textContent: '+ Otro día', title: 'Añadir otro día en el que se canta este salmo' });
    host.replaceChildren(rows, add);

    const paintRemove = () => rows.classList.toggle('is-single', rows.children.length < 2);

    function addRow({ tiempo = 'Tiempo Ordinario', dia = '', ciclos = [] } = {}) {
        const names = TIEMPOS.includes(tiempo) ? TIEMPOS : [...TIEMPOS, tiempo];
        const select = make('select', { className: selectClass, ariaLabel: 'Tiempo litúrgico' }, ...names.map((name) => make('option', { value: name, textContent: name })));
        select.value = tiempo;
        const day = make('input', { type: 'text', className: inputClass, value: dia, placeholder: 'Ej. Domingo 1', autocomplete: 'off', ariaLabel: 'Día o celebración' });
        const cycles = CICLOS.map((ciclo) => {
            const button = make('button', { type: 'button', textContent: ciclo, value: ciclo, title: `Ciclo ${ciclo}`, ariaPressed: String(ciclos.includes(ciclo)) });
            button.addEventListener('click', () => {
                button.ariaPressed = String(button.ariaPressed !== 'true');
                onChange();
            });
            return button;
        });
        const remove = make('button', { type: 'button', className: 'celebracion-quitar', textContent: '×', title: 'Quitar este día', ariaLabel: 'Quitar este día' });
        const row = make('div', { className: 'celebracion' }, select, remove, day, make('div', { className: 'celebracion-ciclos', role: 'group', ariaLabel: 'Ciclos' }, ...cycles));
        row.read = () => ({ tiempo: select.value, dia: day.value.trim(), ciclos: cycles.filter((b) => b.ariaPressed === 'true').map((b) => b.value) });
        remove.addEventListener('click', () => {
            row.remove();
            paintRemove();
            onChange();
        });
        for (const field of [select, day]) field.addEventListener('input', onChange);
        rows.append(row);
        paintRemove();
        return day;
    }

    add.addEventListener('click', () => {
        addRow().focus();
        onChange();
    });
    function set(celebrations) {
        rows.replaceChildren();
        (celebrations.length > 0 ? celebrations : [{ ciclos: ['A'] }]).forEach(addRow);
    }
    set([]);
    return { set, get: () => [...rows.children].map((row) => row.read()) };
}
