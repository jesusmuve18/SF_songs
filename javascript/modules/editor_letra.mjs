/**
 * El cuadro donde se escribe una letra con acordes, en el panel (admin/app.js) y en el móvil (editar_movil.js): líneas
 * que están mal en rojo, línea de los 39 caracteres, notación de los acordes y marcas. Sus estilos: editor_letra.css.
 */
import { createNotationSwitch, detectNotation } from './acordes.mjs';
import { findProblems, isMarkupTagLine, MAX_LINE_LENGTH, visibleLength } from './marcas.mjs';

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
