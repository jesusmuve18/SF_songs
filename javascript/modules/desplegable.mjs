/**
 * Desplegable con el estilo de la web, en lugar del <select> del sistema. Estilos: .desplegable, en styles/buscador.css.
 * Se maneja igual: clic, flechas, Inicio, Fin, Intro y Esc.
 */
let count = 0;

/** Convierte `box` (un <div>) en un desplegable. `onChange(i)` avisa de la opción elegida por quien lo usa. */
export function createDropdown(box, label, onChange) {
    const id = `desplegable-${++count}`;
    box.classList.add('desplegable');
    box.innerHTML = `<button type="button" class="desplegable-boton" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}"><span></span></button>
        <div class="desplegable-lista hidden" id="${id}" role="listbox"></div>`;
    const [button, list] = box.children;
    button.setAttribute('aria-label', label);
    list.setAttribute('aria-label', label);
    let selected = 0;
    let marked = 0; // la que se elegiría con Intro

    const isOpen = () => !list.classList.contains('hidden');
    function mark(i) {
        marked = Math.min(list.children.length - 1, Math.max(0, i));
        [...list.children].forEach((option, at) => option.classList.toggle('marcada', at === marked));
        button.setAttribute('aria-activedescendant', `${id}-${marked}`);
        list.children[marked]?.scrollIntoView({ block: 'nearest' });
    }
    function toggle(open) {
        list.classList.toggle('hidden', !open);
        button.setAttribute('aria-expanded', String(open));
        if (open) mark(selected);
        else button.removeAttribute('aria-activedescendant');
    }
    function select(i) {
        selected = i;
        button.firstElementChild.textContent = list.children[i]?.textContent ?? '';
        [...list.children].forEach((option, at) => option.setAttribute('aria-selected', String(at === i)));
    }
    function choose(i) {
        toggle(false);
        if (i === selected) return;
        select(i);
        onChange(i);
    }

    button.addEventListener('click', () => toggle(!isOpen()));
    list.addEventListener('pointerdown', (ev) => ev.preventDefault()); // el foco se queda en el botón
    list.addEventListener('click', (ev) => {
        const option = ev.target.closest('[role="option"]');
        if (option) choose([...list.children].indexOf(option));
    });
    list.addEventListener('pointermove', (ev) => {
        const at = [...list.children].indexOf(ev.target.closest('[role="option"]'));
        if (at !== -1 && at !== marked) mark(at);
    });
    button.addEventListener('keydown', (ev) => {
        const to = { ArrowDown: marked + 1, ArrowUp: marked - 1, Home: 0, End: list.children.length - 1 }[ev.key];
        if (to !== undefined) {
            if (isOpen()) mark(to);
            else toggle(true);
        } else if (isOpen() && (ev.key === 'Enter' || ev.key === ' ')) choose(marked);
        else if (isOpen() && ev.key === 'Escape') {
            ev.stopPropagation(); // cierra la lista, no la ventana en la que está
            toggle(false);
        } else return;
        ev.preventDefault();
    });
    button.addEventListener('blur', () => toggle(false));
    document.addEventListener('pointerdown', (ev) => { if (isOpen() && !box.contains(ev.target)) toggle(false); });

    return {
        /** Cambia las opciones y cuál está puesta, sin avisar. */
        setOptions(names, current) {
            toggle(false);
            list.replaceChildren(...names.map((name, i) => {
                const option = document.createElement('div');
                option.id = `${id}-${i}`;
                option.setAttribute('role', 'option');
                option.textContent = name;
                return option;
            }));
            select(current);
        },
    };
}
