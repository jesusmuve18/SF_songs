/**
 * El cuadro donde se escribe una letra con acordes, en los editores de canciones y de salmos del panel y del móvil:
 * líneas que están mal en rojo, línea de los 39 caracteres, notación de los acordes y marcas. Estilos: editor_letra.css.
 */
import { createNotationSwitch, detectNotation } from './acordes.mjs';
import { findProblems, isMarkupTagLine, MAX_LINE_LENGTH, splitVerse, visibleLength } from './marcas.mjs';

const make = (className) => Object.assign(document.createElement('div'), { className });

/** textarea: dentro de un .letra-caja. numbers: columna para los números de línea, si la hay. */
export function createLyricsMarks({ textarea, numbers = null }) {
    const marks = make('letra-marcas');
    const ruler = make('letra-limite');
    marks.setAttribute('aria-hidden', 'true');
    ruler.setAttribute('aria-hidden', 'true');
    textarea.before(marks);
    textarea.after(ruler);

    function sync() {
        const { scrollTop, scrollLeft } = textarea;
        if (numbers) numbers.scrollTop = scrollTop;
        ruler.style.transform = `translateX(${-scrollLeft}px)`;
        marks.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
    }
    textarea.addEventListener('scroll', sync);

    function markLine(text, line) {
        const mark = make('letra-mal');
        mark.style.setProperty('--fila', line - 1);
        const extra = isMarkupTagLine(text) ? 0 : visibleLength(text) - MAX_LINE_LENGTH;
        if (extra > 0) { // lo que sobra, más marcado
            const excess = document.createElement('span');
            excess.style.left = `${Array.from(text).length - extra}ch`;
            excess.style.width = `${extra}ch`;
            mark.append(excess);
        }
        return mark;
    }

    /** Revisa el texto, lo pinta y devuelve { errors, warnings, message }. */
    return function paint() {
        const { value } = textarea;
        const lines = value.replace(/\r\n/g, '\n').split('\n');
        const { errors, warnings } = findProblems(value);
        const byLine = new Map();
        for (const { line, message } of [...errors, ...warnings]) byLine.set(line, [...(byLine.get(line) || []), message]);
        marks.replaceChildren(...[...byLine.keys()].map((line) => markLine(lines[line - 1], line)));
        numbers?.replaceChildren(...lines.map((_, i) => {
            const number = document.createElement('div');
            number.textContent = i + 1;
            if (byLine.has(i + 1)) {
                number.className = 'is-wrong';
                number.title = byLine.get(i + 1).join('\n');
            }
            return number;
        }));
        sync();
        const say = (list, max) => list.slice(0, max).map((p) => `L${p.line} ${p.message}`).join('\n') + (list.length > max ? `\n… y ${list.length - max} más.` : '');
        const message = [errors.length > 0 && say(errors, 5), warnings.length > 0 && `Revisa (se puede guardar):\n${say(warnings, 3)}`].filter(Boolean).join('\n');
        return { errors, warnings, message };
    };
}

/** «Línea 3: 27 / 39», de la línea del cursor. */
export function paintLineCounter(counter, { value, selectionStart }) {
    const line = value.slice(0, selectionStart || 0).split('\n').length;
    const length = visibleLength(value.split('\n')[line - 1] || '');
    counter.textContent = `Línea ${line}: ${length} / ${MAX_LINE_LENGTH}`;
    counter.classList.toggle('over', length > MAX_LINE_LENGTH);
    counter.classList.toggle('near', length <= MAX_LINE_LENGTH && length >= MAX_LINE_LENGTH - 4);
}

/** Botones [data-notation="latin|american"] que reescriben los acordes. Devuelve la función que enciende el que toca. */
export function createNotationButtons(buttons, { getTexts, setTexts }) {
    const change = createNotationSwitch();
    for (const button of buttons) {
        button.addEventListener('click', () => {
            const before = getTexts();
            const after = change(before, button.dataset.notation);
            if (after.some((text, i) => text !== before[i])) setTexts(after);
        });
    }
    return (text) => {
        const notation = detectNotation(text);
        for (const button of buttons) {
            button.classList.toggle('active', button.dataset.notation === notation);
            button.setAttribute('aria-pressed', String(button.dataset.notation === notation));
        }
    };
}

/**
 * Los dos cuadros de un salmo. fields: [{ textarea, warning, numbers }], con el sitio donde se dice lo que está mal en
 * cada uno. onNotation() se llama al reescribir los acordes. Devuelve la función que los repinta y dice si están bien.
 */
export function createPsalmMarks({ fields, buttons, onNotation }) {
    const boxes = fields.map(({ textarea, warning, numbers }) => ({ textarea, warning, paint: createLyricsMarks({ textarea, numbers }) }));
    const getTexts = () => boxes.map(({ textarea }) => textarea.value);
    const paintNotation = createNotationButtons(buttons, {
        getTexts,
        setTexts: (texts) => {
            boxes.forEach(({ textarea }, i) => { textarea.value = texts[i]; });
            onNotation();
        },
    });
    return () => {
        let isRight = true;
        for (const { warning, paint } of boxes) {
            const { errors, message } = paint();
            isRight &&= errors.length === 0;
            warning.textContent = message;
            warning.classList.toggle('hidden', !message);
        }
        paintNotation(getTexts().join('\n'));
        return isRight;
    };
}

/** Ctrl+Enter, o el botón, parte la línea del cursor con los acordes que tiene encima. Con varios cuadros, en el último usado. */
export function createVerseSplitter(button, textareas) {
    let active = textareas[0];
    const split = () => {
        const { from, to, text, cursor } = splitVerse(active.value, active.selectionStart);
        active.focus({ preventScroll: true });
        active.setSelectionRange(from, to);
        // Está anticuado, pero es lo único que permite deshacerlo con Ctrl+Z
        const isDone = document.activeElement === active && document.execCommand('insertText', false, text);
        if (!isDone) active.setRangeText(text, from, to);
        active.setSelectionRange(cursor, cursor);
        active.dispatchEvent(new Event('input', { bubbles: true }));
    };
    button.addEventListener('click', split);
    for (const textarea of textareas) {
        textarea.addEventListener('focus', () => { active = textarea; });
        textarea.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.isComposing) return;
            e.preventDefault();
            active = textarea;
            split();
        });
    }
}

const lineStart = (text, at) => text.lastIndexOf('\n', at - 1) + 1;

/** Envuelve en una marca las líneas enteras de la selección. */
export function wrapSelection(textarea, open, close) {
    const { value, selectionStart, selectionEnd } = textarea;
    const from = lineStart(value, selectionStart);
    const next = value.indexOf('\n', selectionEnd);
    const to = next === -1 ? value.length : next;
    textarea.setRangeText(`[${open}]\n${value.slice(from, to)}\n[${close}]`, from, to);
    textarea.focus();
    textarea.setSelectionRange(from + open.length + 3, to + open.length + 3);
}

/** Pone una marca en su propia línea, encima de la del cursor. */
export function insertLineAbove(textarea, name) {
    const { value, selectionStart } = textarea;
    const from = lineStart(value, selectionStart);
    textarea.setRangeText(`[${name}]\n`, from, from);
    textarea.focus();
    textarea.setSelectionRange(selectionStart + name.length + 3, selectionStart + name.length + 3);
}
