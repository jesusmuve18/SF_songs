// Botón «Traer de maclecay» del editor de salmos y su ventana: enseña lo que ha cambiado en su base de datos y lo guarda.
// Qué se trae y cómo se une a lo de aquí está en scripts/actualizar-salmos.js.
import { isChordLine } from '../javascript/modules/acordes.mjs';
import { plain } from '../javascript/modules/textos.mjs';

const DIALOG = `
    <div class="modal so-modal">
        <div class="modal-header">
            <h3 id="so-title">Traer los salmos de maclecay</h3>
            <button type="button" class="btn-icon" data-so="close" aria-label="Cerrar">&times;</button>
        </div>
        <div class="modal-body" aria-live="polite"></div>
        <div class="modal-footer">
            <button type="button" class="btn btn-ghost" data-so="close">Cancelar</button>
            <button type="button" class="btn btn-success" data-so="apply"><i class="ico i-download" aria-hidden="true"></i><span class="btn-label">Traer</span></button>
        </div>
    </div>`;

function make(tag, className = '', text = '') {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

/** Trozos de un texto: { text, word }. Solo cuentan las palabras de la letra; los acordes no tienen `word`. */
const pieces = (text) => text.split('\n').flatMap((line, i) => [
    ...(i ? [{ text: '\n' }] : []),
    ...(isChordLine(line) ? [{ text: line, isChord: true }] : line.split(/(\s+)/).filter(Boolean).map((part) => ({ text: part, word: plain(part).replace(/[^a-z0-9ñ]/g, '') }))),
]);

/** Los dos textos, con las palabras que solo están en uno marcadas. */
function compare(before, after) {
    const sides = [pieces(before), pieces(after)];
    const [a, b] = sides.map((side) => side.filter(({ word }) => word));
    const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i--) {
        for (let j = b.length - 1; j >= 0; j--) table[i][j] = a[i].word === b[j].word ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
    for (let i = 0, j = 0; i < a.length && j < b.length;) {
        if (a[i].word === b[j].word) a[i++].isSame = b[j++].isSame = true;
        else if (table[i + 1][j] >= table[i][j + 1]) i++;
        else j++;
    }
    return sides.map((side) => {
        const pre = make('pre');
        for (const { text, word, isSame, isChord } of side) pre.append(word && !isSame ? make('mark', '', text) : isChord ? make('b', '', text) : text);
        return pre;
    });
}

const SEPARATOR = '\n\n';

function changeItem(change) {
    const tags = [
        change.isNew && 'Nuevo', change.isLyrics && 'Letra', change.numero && `Nº ${change.numero.map((n) => n || '—').join(' → ')}`, change.isDay && 'Día',
        change.isCapo && 'Cejilla', change.isAudio && 'Grabación', change.isSplit && 'Pasa a ser otro salmo',
    ].filter(Boolean);
    const hasText = change.isNew || change.isLyrics || change.isSplit;
    const item = make(hasText ? 'details' : 'div', 'so-item');
    const head = make(hasText ? 'summary' : 'div', 'so-head');
    const name = make('span', 'so-name');
    name.append(make('strong', '', change.titulo), make('small', '', change.cuando));
    head.append(name, ...tags.map((tag) => make('span', `so-tag${tag === 'Nuevo' ? ' is-new' : ''}`, tag)));
    item.append(head);
    if (hasText) {
        item.addEventListener('toggle', () => { // la comparación, al abrirlo
            if (!item.open || item.querySelector('.so-texts')) return;
            const texts = make('div', 'so-texts');
            const [before, after] = [change.before, change.after].map((parts) => parts.filter(Boolean).join(SEPARATOR));
            const [mine, his] = compare(before, after);
            const column = (title, text) => {
                const box = make('div');
                box.append(make('h4', '', title), text);
                return box;
            };
            if (change.isNew) {
                const text = make('pre', '', after);
                texts.append(column('De maclecay', text));
            } else texts.append(column('Ahora', mine), column('Como quedará', his));
            item.append(texts);
        });
    }
    return item;
}

/** onApplied({ count, renamed }): se han guardado los cambios. canApply(): si se puede perder lo que hay a medio escribir. */
export function createSourceUpdater({ showToast, canApply, onApplied }) {
    const button = make('button', 'btn btn-ghost btn-sm');
    button.type = 'button';
    button.id = 'btn-origen';
    button.title = 'Ver qué salmos ha añadido o cambiado maclecay en Salmosapp y traerlos';
    button.innerHTML = '<i class="ico i-download" aria-hidden="true"></i>Traer de maclecay';
    document.querySelector('.topbar-actions').prepend(button);

    const modal = make('div', 'modal-backdrop hidden');
    modal.id = 'so-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'so-title');
    modal.innerHTML = DIALOG;
    document.body.append(modal);
    const body = modal.querySelector('.modal-body');
    const apply = modal.querySelector('[data-so="apply"]');
    const setLabel = (text) => { apply.querySelector('.btn-label').textContent = text; };

    let version = '';
    let isSaving = false;
    let turn = 0; // para no pintar lo que llega con la ventana ya cerrada

    async function request(options) {
        const res = await fetch('/api/salmos/origen', options);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Error HTTP ${res.status}`);
        return data;
    }

    function close() {
        if (isSaving) return;
        turn++;
        modal.classList.add('hidden');
        button.focus();
    }

    async function open() {
        const mine = ++turn;
        apply.classList.add('hidden');
        body.replaceChildren(make('p', 'so-text', 'Mirando qué hay nuevo en Salmosapp…'));
        modal.classList.remove('hidden');
        modal.querySelector('[data-so="close"]').focus();
        try {
            const data = await request();
            if (mine !== turn) return;
            version = data.version;
            paint(data);
        } catch (err) {
            if (mine === turn) body.replaceChildren(make('p', 'so-text', err.message));
        }
    }

    function paint({ changes, notes }) {
        const count = changes.length;
        const text = count === 0 ? 'No hay cambios que traer: tus salmos están al día.'
            : 'La letra que ha cambiado sustituye entera a la tuya, sin partir las líneas largas. Lo demás no se toca.';
        const list = make('div', 'so-list');
        list.append(...changes.map(changeItem));
        const extra = make('ul', 'so-notes');
        extra.append(...notes.map((note) => make('li', '', note)));
        body.replaceChildren(make('p', 'so-text', text), ...(count ? [list] : []), ...(notes.length ? [extra] : []));
        setLabel(count === 0 ? 'Entendido' : count === 1 ? 'Traer 1 salmo' : `Traer ${count} salmos`);
        apply.classList.toggle('hidden', count === 0 && notes.length === 0);
        apply.disabled = false;
    }

    async function save() {
        if (isSaving || !canApply()) return;
        isSaving = true;
        apply.disabled = true;
        try {
            const result = await request({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version }) });
            isSaving = false;
            close();
            await onApplied(result);
        } catch (err) {
            isSaving = false;
            apply.disabled = false;
            showToast(err.message, 'error', 6000);
        }
    }

    button.addEventListener('click', open);
    apply.addEventListener('click', save);
    modal.addEventListener('click', (ev) => {
        if (ev.target === modal || ev.target.closest('[data-so="close"]')) close();
    });
    modal.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') close();
    });
}
