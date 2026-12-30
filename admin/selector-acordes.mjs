/** Selector de las hojas de acordes: lo comparten la ventana de cantoral nuevo y la de hojas de acordes del editor. */
import { DEFAULT_CONFIG, chordName, isCovered, layoutSheets, listDiagrams, listVariations } from './hojas-acordes.mjs';
import { cleanSheets } from './estructura-cantoral.mjs';
import { renderChordSvg } from '../javascript/modules/chord_svg.mjs';

const VARIATION_LABELS = { M: 'Mayores', m: 'Menores' };

const TEMPLATE = `
    <div class="field">
        <span class="chp-label">Variaciones, para las 12 notas</span>
        <div class="tags-chips" data-ref="variations"></div>
    </div>
    <div class="field">
        <span class="chp-label">Acordes sueltos</span>
        <div class="tags-chips chp-extras" data-ref="extras"></div>
        <input type="search" data-ref="search" placeholder="Buscar: Sol/Si, Do, lam7…" aria-label="Buscar un acorde para añadirlo" autocomplete="off">
        <div class="chp-grid" data-ref="grid"></div>
        <a target="_blank" class="chp-link" data-ref="edit">Crear o editar acordes</a>
    </div>
    <div class="chp-summary" data-ref="summary" role="status"></div>`;

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\s]/g, '');

async function loadChords() {
    const res = await fetch(new URL('../data/chords.json', import.meta.url), { cache: 'no-cache' });
    if (!res.ok) throw new Error('No se han podido leer los acordes');
    return (await res.json()).chords;
}

/**
 * Pinta el selector en `root`. editUrl: página donde se editan los diagramas, si la hay. hasBanner: si llevan cabecera ilustrada, que ocupa más que el título. onChange recibe { count } en cada cambio y también al empezar.
 * Devuelve { getConfig, getChords, destroy }.
 */
export async function createChordPicker(root, { config, editUrl = '', hasBanner = false, onChange = () => {} } = {}) {
    let chords = await loadChords();
    const { v, x } = config || DEFAULT_CONFIG;
    const variations = new Set(v);
    const extras = new Set(x);
    root.innerHTML = TEMPLATE;
    const ref = Object.fromEntries([...root.querySelectorAll('[data-ref]')].map((node) => [node.dataset.ref, node]));
    if (editUrl) ref.edit.href = editUrl;
    else ref.edit.remove();

    const getConfig = () => ({ v: listVariations(chords).filter((name) => variations.has(name)), x: [...extras] });

    function chip(text, selected, title, onClick) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `tag-chip-btn${selected ? ' selected' : ''}`;
        btn.textContent = text;
        btn.title = title;
        btn.addEventListener('click', onClick);
        return btn;
    }

    function toggle(set, value) {
        if (!set.delete(value)) set.add(value);
        render();
    }

    function renderGrid(all) {
        const query = plain(ref.search.value);
        const found = all.filter(({ entry, diagram, name }) => !isCovered(entry, diagram, [...variations])
            && (plain(name).startsWith(query) || plain(`${entry.base}${name.slice(chordName({ base: entry.base, variation: 'M' }).length)}`).startsWith(query)));
        ref.grid.replaceChildren(...found.map(({ ref: id, name, label, diagram }) => {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = `chp-card${extras.has(id) ? ' selected' : ''}`;
            card.setAttribute('aria-pressed', String(extras.has(id)));
            card.innerHTML = `<strong></strong><small></small>${renderChordSvg(diagram)}`;
            card.querySelector('strong').textContent = name;
            card.querySelector('small').textContent = label;
            card.title = [name, label].filter(Boolean).join(' · ');
            card.addEventListener('click', () => toggle(extras, id));
            return card;
        }));
        if (found.length === 0) ref.grid.textContent = 'Sin resultados.';
    }

    function render() {
        const all = listDiagrams(chords);
        const byRef = new Map(all.map((d) => [d.ref, d]));
        for (const id of [...extras]) if (!byRef.has(id)) extras.delete(id); // borrado de la biblioteca

        ref.variations.replaceChildren(...listVariations(chords).map((name) => {
            const btn = chip(VARIATION_LABELS[name] || name, variations.has(name), `Ejemplo: ${chordName({ base: 'Do', variation: name })}`, () => toggle(variations, name));
            btn.setAttribute('aria-pressed', String(variations.has(name)));
            return btn;
        }));
        ref.extras.replaceChildren(...[...extras].map((id) => {
            const { name, label } = byRef.get(id);
            return chip(`${[name, label].filter(Boolean).join(' · ')} ×`, true, 'Quitar', () => toggle(extras, id));
        }));

        const scroll = ref.grid.scrollTop;
        renderGrid(all);
        ref.grid.scrollTop = scroll;

        const { count, pages, missing } = layoutSheets(getConfig(), chords, { ...cleanSheets(), banner: hasBanner });
        ref.summary.textContent = count === 0
            ? 'Elige alguna variación o acorde.'
            : `${count} acorde${count === 1 ? '' : 's'} en ${pages.length} página${pages.length === 1 ? '' : 's'}.`
                + (missing.length ? ` Faltan en tu biblioteca: ${missing.join(', ')}.` : '');
        onChange({ count });
    }

    // Al volver de la pestaña de acordes se recogen los cambios
    async function reload() {
        try {
            chords = await loadChords();
            render();
        } catch { /* panel cerrado: se queda lo que había */ }
    }

    ref.search.addEventListener('input', () => {
        renderGrid(listDiagrams(chords));
        ref.grid.scrollTop = 0;
    });
    window.addEventListener('focus', reload);
    const picker = { getConfig, getChords: () => chords, destroy: () => window.removeEventListener('focus', reload) };
    render();
    return picker;
}
