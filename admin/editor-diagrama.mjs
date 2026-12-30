/**
 * Editor gráfico de un diagrama de acorde, para el gestor de acordes: un mástil en el que se ponen los dedos con el ratón
 * y, al lado, los ajustes de lo seleccionado (dedo, cejilla, quitar). Cambia el diagrama que se le da ({ notes, fingers,
 * barres }, como en data/chords.json) y avisa con onChange. Las cuerdas van por su puesto en esas listas: 0 es la 6ª.
 */
import { normalizeBarres, normalizeFingers, normalizeNotes } from '../javascript/modules/chord_svg.mjs';

const ROWS = 6; // trastes a la vista: los que caben como mucho en un diagrama
const LAST_FRET = 24;
const [LEFT, TOP, GAP, FRET] = [34, 38, 34, 40];
const [WIDTH, HEIGHT] = [LEFT + GAP * 5 + 24, TOP + FRET * ROWS + 10];
const FINGERS = [['X', '–', 'Sin indicar'], [1, '1', 'Índice'], [2, '2', 'Medio'], [3, '3', 'Anular'], [4, '4', 'Meñique'], [5, '5', 'Pulgar']];
// La mano izquierda vista por la palma. Cada dedo: [número, contorno, base por la que se une a la mano, sitio del número].
// Los contornos van seguidos, del pulgar al meñique; entre uno y otro, WEBS, y PALM cierra la mano por abajo
const HAND = [
    [5, 'M50.5 191.9C33.9 175.8 22.1 164.4 3.1 146C-12.7 130.8 10.2 107 26 122.3L59.1 154.2', 'Q77.5 175.5 50.5 191.9', [17.4, 142.4]],
    [1, 'M82.5 122.1C74.6 92.4 68.9 71.1 59.8 37.1C54.3 16.6 85.2 8.3 90.7 28.9C99.8 62.9 105.5 84.1 113.5 113.9', 'Q101.4 130.6 82.5 122.1', [76.3, 42.4]],
    [2, 'M115 110.3C114.4 76.7 114 52.7 113.3 14.3C113 -7 145 -7.5 145.3 13.7C146 52.1 146.4 76.1 147 109.7', 'Q131.2 123 115 110.3', [129.4, 23.5]],
    [3, 'M148.2 114.2C153.5 84.6 157.2 63.4 163.2 29.5C166.9 8.6 198.4 14.1 194.7 35.1C188.7 69 185 90.1 179.8 119.8', 'Q161.7 129.8 148.2 114.2', [178.2, 41.7]],
    [4, 'M177.3 134.1C191.8 113.5 202.1 98.7 218.6 75.1C230.4 58.2 255.8 76 244 92.9C227.5 116.5 217.2 131.2 202.7 151.9', 'Q182.5 153.6 177.3 134.1', [229, 92.8]],
];
const WEBS = ['C71.3 166.0 86 160 82.5 122.1', 'C115 119.7 115.1 118.1 115 110.3', 'C147.1 115.7 146.9 121.9 148.2 114.2', 'C178.7 125.7 172.8 140.5 177.3 134.1'];
const PALM = 'C199 164 201 178 199 192C197 211 192 226 185 237C180 244 179 250 180 258L100 258C102 249 103 244 98 239C88 231 67 209 50.5 191.9Z';
const HAND_SHAPE = HAND.map(([, d], i) => (i === 0 ? d : d.replace(/^M\S+ [\d.]+?(?=[CL])/, '')) + (WEBS[i] ?? PALM)).join('');
const HELP = [
    'Pulsa en un traste para poner un dedo.',
    'Arrastra a lo largo de un traste para poner una cejilla, o elige sus puntos con Ctrl y actívala aquí. Puede haber varias.',
    'Pulsa encima de una cuerda para que suene al aire (○) o no suene (×).',
];

const SVG = 'http://www.w3.org/2000/svg';
function draw(name, attrs, ...children) {
    const node = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    node.append(...children);
    return node;
}
const icon = (name) => {
    const i = document.createElement('i');
    i.className = `ico i-${name}`;
    i.setAttribute('aria-hidden', 'true');
    return i;
};
const stringNumber = (s) => 6 - s;
const xOf = (s) => LEFT + s * GAP;

/** `footer`: algo que va siempre al pie del panel. */
export function createDiagramEditor(root, onChange, footer = null) {
    root.innerHTML = `
        <div class="de-neck">
            <div class="wy-stepper de-start" role="group" aria-label="Primer traste que se ve">
                <button type="button" data-move="-1" title="Trastes anteriores" aria-label="Trastes anteriores"><i class="ico i-up" aria-hidden="true"></i></button>
                <output></output>
                <button type="button" data-move="1" title="Trastes siguientes" aria-label="Trastes siguientes"><i class="ico i-down" aria-hidden="true"></i></button>
            </div>
            <div class="de-board" tabindex="0" role="group" aria-label="Mástil. Con los números se elige el dedo de lo seleccionado, y con Supr se quita"></div>
        </div>
        <div class="de-panel">
            <strong class="de-title"></strong>
            <div class="de-help"></div>
            <div class="de-fields">
                <div class="de-row"><span>Dedo</span><div class="segmented" role="group" aria-label="Dedo"></div></div>
                <div class="de-hand"></div>
                <label class="de-row"><span>Cejilla</span><input type="checkbox" class="ts-onoff" role="switch"></label>
                <div class="de-row"><span></span><button type="button" class="btn-solo btn-tool btn-tool-danger" title="Quitar (Supr)" aria-label="Quitar"></button></div>
            </div>
        </div>`;
    const board = root.querySelector('.de-board');
    const range = root.querySelector('.de-start output');
    const title = root.querySelector('.de-title');
    const help = root.querySelector('.de-help');
    const fields = root.querySelector('.de-fields');
    const fingerBox = root.querySelector('.segmented');
    const barreBox = root.querySelector('.ts-onoff');
    const btnRemove = root.querySelector('.btn-tool-danger');
    btnRemove.append(icon('trash'));
    help.append(...HELP.map((text) => Object.assign(document.createElement('p'), { textContent: text })));
    fingerBox.append(...FINGERS.map(([value, text, name]) => {
        const btn = document.createElement('button');
        Object.assign(btn, { type: 'button', className: 'seg-btn', textContent: text, title: name });
        btn.setAttribute('aria-label', value === 'X' ? name : `${value}, ${name}`);
        btn.dataset.finger = value;
        return btn;
    }));

    // La misma elección, en un dibujo: una silueta y, encima, cada dedo
    const handBox = root.querySelector('.de-hand');
    handBox.append(draw('svg', { viewBox: '-6 -10 260 270', 'aria-hidden': 'true' },
        draw('path', { class: 'de-hand-shape', d: HAND_SHAPE }),
        ...HAND.map(([finger, d, base, [x, y]]) => {
            const name = draw('title', {});
            name.textContent = FINGERS.find(([value]) => value === finger)[2];
            return draw('g', { class: 'de-hand-finger', 'data-finger': finger }, name, draw('path', { d: `${d}${base}Z` }), draw('text', { x, y }, String(finger)));
        })));
    if (footer) root.querySelector('.de-panel').append(footer);

    let diagram = null;
    let start = 1; // el primer traste que se ve
    let selected = new Set(); // cuerdas elegidas, siempre pisadas
    let press = null; // { string, fret, to }: el ratón, desde que se pulsa hasta que se suelta

    const maxStart = LAST_FRET - ROWS + 1;
    const notes = () => normalizeNotes(diagram.notes);
    const fingers = () => normalizeFingers(diagram.fingers);
    const isPressed = (note) => typeof note === 'number' && note > 0;
    /** Cuerdas que suenan en el traste de una cejilla: bajo ella puede haber otras pisadas más arriba. */
    const barreStrings = (barre) => notes().flatMap((note, s) => (note === barre.fret && stringNumber(s) >= barre.from && stringNumber(s) <= barre.to ? [s] : []));
    const barreAt = (s) => normalizeBarres(diagram.barres).find((barre) => barreStrings(barre).includes(s));
    const chosenFret = () => {
        const frets = new Set([...selected].map((s) => notes()[s]));
        return frets.size === 1 ? [...frets][0] : null;
    };

    function commit() {
        // Las cejillas se acortan hasta las cuerdas de los extremos que sigan pisadas, en su traste o más arriba con otro dedo
        diagram.barres = normalizeBarres(diagram.barres).flatMap((barre) => {
            const strings = notes().flatMap((note, s) => (isPressed(note) && note >= barre.fret && stringNumber(s) >= barre.from && stringNumber(s) <= barre.to ? [stringNumber(s)] : []));
            return strings.length < 2 || barreStrings(barre).length === 0 ? [] : [{ fret: barre.fret, from: Math.min(...strings), to: Math.max(...strings) }];
        });
        selected = new Set([...selected].filter((s) => isPressed(notes()[s])));
        render();
        onChange();
    }

    function setNote(s, note) {
        diagram.notes[s] = note;
        if (!isPressed(note)) diagram.fingers[s] = 'X';
    }

    function setFinger(finger) {
        if (selected.size === 0) return;
        for (const s of selected) diagram.fingers[s] = finger;
        commit();
    }

    /** Pone una cejilla de la primera a la última de esas cuerdas; las que suenan en su traste pasan a tener el mismo dedo. */
    function addBarre(strings, fret) {
        const [from, to] = [stringNumber(Math.max(...strings)), stringNumber(Math.min(...strings))];
        const covered = notes().flatMap((note, s) => (note === fret && stringNumber(s) >= from && stringNumber(s) <= to ? [s] : []));
        const finger = covered.map((s) => fingers()[s]).find((f) => f !== 'X')
            ?? [1, 3, 4, 2].find((f) => !fingers().some((other, s) => other === f && !covered.includes(s))) ?? 1;
        for (const s of covered) diagram.fingers[s] = finger;
        diagram.barres = normalizeBarres(diagram.barres).filter((barre) => !(barre.fret === fret && barre.from <= to && barre.to >= from));
        diagram.barres.push({ fret, from, to });
        selected = new Set(covered);
    }

    function remove() {
        for (const s of selected) setNote(s, 'X');
        selected.clear();
        commit();
    }

    // ------------------------------------------------------------ mástil

    /** Cuerda y traste de un punto de la pantalla; traste 0, encima del mástil. */
    function cellAt(ev) {
        const box = board.firstElementChild.getBoundingClientRect();
        const [x, y] = [(ev.clientX - box.left) * WIDTH / box.width, (ev.clientY - box.top) * HEIGHT / box.height];
        const row = Math.floor((y - TOP) / FRET);
        return { string: Math.min(5, Math.max(0, Math.round((x - LEFT) / GAP))), fret: row < 0 ? 0 : start + Math.min(ROWS - 1, row) };
    }

    function tap({ string, fret }, isCtrl) {
        const note = notes()[string];
        const isAdding = isCtrl && (selected.size === 0 || chosenFret() === fret); // se eligen juntos los de un mismo traste
        if (fret === 0) {
            setNote(string, note === 0 ? 'X' : 0);
            selected.clear();
            commit();
            return;
        }
        if (note !== fret) {
            // La cejilla que pisaba esta cuerda se queda con las demás, con su dedo
            if (barreAt(string)) diagram.fingers[string] = 'X';
            setNote(string, fret);
            const over = barreAt(string); // vuelve a estar debajo de una cejilla
            if (over) diagram.fingers[string] = fingers()[barreStrings(over).find((s) => s !== string)] ?? 'X';
            if (!isAdding) selected.clear();
            selected.add(string);
            commit();
            return;
        }
        const barre = barreAt(string);
        const group = barre ? barreStrings(barre) : [string]; // una cejilla se elige entera
        const isChosen = group.every((s) => selected.has(s));
        if (!isAdding) selected = new Set(group);
        else for (const s of group) selected[isChosen ? 'delete' : 'add'](s);
        render();
    }

    /** Cejilla arrastrando: pisa las cuerdas por las que se pasa, menos las que ya suenan en un traste más alto. */
    function sweep({ string, to, fret }) {
        const [first, last] = [Math.min(string, to), Math.max(string, to)];
        let isPlaced = false;
        for (let s = first; s <= last; s++) {
            if (isPressed(notes()[s]) && notes()[s] > fret) continue;
            if (notes()[s] !== fret) diagram.fingers[s] = 'X';
            setNote(s, fret);
            isPlaced = true;
        }
        if (isPlaced) addBarre([first, last], fret);
        commit();
    }

    board.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        board.focus({ preventScroll: true });
        board.setPointerCapture(ev.pointerId);
        const cell = cellAt(ev);
        press = { ...cell, to: cell.string };
        render();
    });
    board.addEventListener('pointermove', (ev) => {
        if (!press || press.fret === 0) return;
        const { string } = cellAt(ev);
        if (string === press.to) return;
        press.to = string;
        render();
    });
    board.addEventListener('pointerup', (ev) => {
        if (!press) return;
        const done = press;
        press = null;
        if (done.to !== done.string) sweep(done);
        else tap(done, ev.ctrlKey || ev.metaKey || ev.shiftKey);
    });
    board.addEventListener('pointercancel', () => { press = null; render(); });
    root.addEventListener('keydown', (ev) => {
        if (ev.ctrlKey || ev.metaKey || ev.altKey || selected.size === 0) return;
        if (/^[0-5]$/.test(ev.key)) setFinger(ev.key === '0' ? 'X' : Number(ev.key));
        else if (ev.key === 'Delete' || ev.key === 'Backspace') remove();
        else if (ev.key === 'Escape') { selected.clear(); render(); }
        else return;
        ev.preventDefault();
    });
    root.querySelector('.de-start').addEventListener('click', (ev) => {
        const step = Number(ev.target.closest('[data-move]')?.dataset.move);
        if (!step) return;
        start = Math.min(maxStart, Math.max(1, start + step));
        render();
    });
    for (const box of [fingerBox, handBox]) {
        box.addEventListener('click', (ev) => {
            const value = ev.target.closest('[data-finger]')?.dataset.finger;
            if (value) setFinger(value === 'X' ? 'X' : Number(value));
        });
    }
    barreBox.addEventListener('change', () => {
        const fret = chosenFret();
        if (barreBox.checked) addBarre([...selected], fret);
        else diagram.barres = normalizeBarres(diagram.barres).filter((barre) => !barreStrings(barre).some((s) => selected.has(s)));
        commit();
    });
    btnRemove.addEventListener('click', remove);

    // ------------------------------------------------------------ dibujo

    const yOf = (fret) => TOP + (fret - start + 0.5) * FRET;
    const isVisible = (fret) => fret >= start && fret < start + ROWS;

    function renderBoard() {
        const svg = draw('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, 'aria-hidden': 'true' });
        for (let row = 0; row <= ROWS; row++) {
            const isNut = row === 0 && start === 1;
            const y = TOP + row * FRET;
            svg.append(draw('line', { x1: xOf(0), x2: xOf(5), y1: y, y2: y, class: isNut ? 'de-nut' : 'de-fret' }));
            if (row < ROWS) svg.append(draw('text', { x: LEFT - 20, y: y + FRET / 2 + 4, class: 'de-number' }, String(start + row)));
        }
        const now = notes();
        const hand = fingers();
        for (let s = 0; s < 6; s++) {
            const x = xOf(s);
            svg.append(draw('line', { x1: x, x2: x, y1: TOP, y2: TOP + ROWS * FRET, class: 'de-string', 'stroke-width': 2.4 - s * 0.24 }));
            const isOut = isPressed(now[s]) && !isVisible(now[s]);
            // Encima: no suena, al aire o, si pisa un traste que ahora no se ve, cuál es
            svg.append(draw('g', { class: 'de-top' },
                draw('rect', { x: x - GAP / 2, y: 0, width: GAP, height: TOP - 4, rx: 6 }),
                now[s] === 0 ? draw('circle', { cx: x, cy: TOP - 17, r: 7 })
                    : now[s] === 'X' ? draw('path', { d: `M${x - 6} ${TOP - 23}l12 12M${x + 6} ${TOP - 23}l-12 12` })
                        : isOut ? draw('text', { x, y: TOP - 13 }, `${now[s] < start ? '↑' : '↓'}${now[s]}`) : ''));
        }
        for (let row = 0; row < ROWS; row++) {
            for (let s = 0; s < 6; s++) {
                if (now[s] !== start + row) svg.append(draw('g', { class: 'de-cell' },
                    draw('rect', { x: xOf(s) - GAP / 2, y: TOP + row * FRET, width: GAP, height: FRET }),
                    draw('circle', { cx: xOf(s), cy: TOP + (row + 0.5) * FRET, r: 12 })));
            }
        }
        for (const barre of normalizeBarres(diagram.barres)) {
            if (isVisible(barre.fret)) svg.append(draw('rect', { x: xOf(6 - barre.to) - 12, y: yOf(barre.fret) - 12, width: (barre.to - barre.from) * GAP + 24, height: 24, rx: 12, class: 'de-barre' }));
        }
        now.forEach((note, s) => {
            if (!isPressed(note) || !isVisible(note)) return;
            svg.append(draw('g', { class: `de-dot${selected.has(s) ? ' is-chosen' : ''}` },
                draw('circle', { cx: xOf(s), cy: yOf(note), r: 12 }),
                draw('text', { x: xOf(s), y: yOf(note) + 5 }, hand[s] === 'X' ? '' : String(hand[s]))));
        });
        if (press && press.to !== press.string) {
            const [a, b] = [Math.min(press.string, press.to), Math.max(press.string, press.to)];
            svg.append(draw('rect', { x: xOf(a) - 14, y: yOf(press.fret) - 14, width: (b - a) * GAP + 28, height: 28, rx: 14, class: 'de-sweep' }));
        }
        board.replaceChildren(svg);
    }

    function renderPanel() {
        const chosen = [...selected].sort((a, b) => a - b);
        const fret = chosenFret();
        const barre = fret !== null && chosen.every((s) => barreAt(s)) && new Set(chosen.map((s) => barreAt(s).to)).size === 1;
        help.classList.toggle('hidden', chosen.length > 0);
        fields.classList.toggle('hidden', chosen.length === 0);
        title.textContent = chosen.length === 0 ? 'Cómo se usa'
            : `${chosen.length === 1 ? `${stringNumber(chosen[0])}ª cuerda` : `${chosen.length} cuerdas`}${fret === null ? '' : `, traste ${fret}`}`;
        const used = new Set(chosen.map((s) => String(fingers()[s])));
        for (const btn of fingerBox.children) btn.setAttribute('aria-pressed', String(used.size === 1 && used.has(btn.dataset.finger)));
        for (const part of handBox.querySelectorAll('[data-finger]')) part.classList.toggle('is-chosen', used.has(part.dataset.finger));
        barreBox.checked = barre;
        barreBox.disabled = !barre && (chosen.length < 2 || fret === null);
        barreBox.parentElement.title = barreBox.disabled ? 'Elige con Ctrl dos o más puntos del mismo traste' : 'Un solo dedo pisa todas estas cuerdas';
        range.textContent = `Trastes ${start} a ${start + ROWS - 1}`;
        root.querySelector('[data-move="-1"]').disabled = start === 1;
        root.querySelector('[data-move="1"]').disabled = start === maxStart;
    }

    function render() {
        renderBoard();
        renderPanel();
    }

    return {
        /** Enseña un diagrama, con sus dedos a la vista. */
        show(next) {
            if (next !== diagram) {
                selected.clear();
                press = null;
                const frets = normalizeNotes(next.notes).filter(isPressed);
                start = Math.max(...frets, 0) <= ROWS ? 1 : Math.min(maxStart, Math.min(...frets));
            }
            diagram = next;
            selected = new Set([...selected].filter((s) => isPressed(notes()[s])));
            render();
        },
    };
}
