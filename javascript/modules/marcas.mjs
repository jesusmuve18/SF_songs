/**
 * Lenguaje de marcas de las canciones ([Estribillo]…[FinEstribillo], [CambioTono{+2}]…). Para añadir o cambiar una
 * marca basta con BLOCK_TAGS o LINE_DIRECTIVES. Lo usan los editores y los programas que generan las bases de datos.
 */
import { isChordLine, splitChordToken } from './acordes.mjs';

export const MAX_LINE_LENGTH = 39;

export const BLOCK_TAGS = {
    Estribillo: { close: 'FinEstribillo', className: 'bloque-estribillo', allowChildren: [], extractLyrics: true },
    Puente: { close: 'FinPuente', className: 'bloque-puente', allowChildren: [], extractLyrics: true },
    Fijo: { close: 'FinFijo', className: 'bloque-fijo', allowChildren: ['Estribillo', 'Puente', 'Comentario'], extractLyrics: true },
    Comentario: { close: 'FinComentario', className: 'bloque-comentario', allowChildren: [], extractLyrics: false },
};

export const LINE_DIRECTIVES = {
    Acordes: { mode: 'force-chords' },
    NoAcordes: { mode: 'force-lyrics' },
};

const CLOSE_TO_OPEN = Object.fromEntries(Object.entries(BLOCK_TAGS).map(([name, { close }]) => [close, name]));
const splitLines = (text) => String(text || '').replace(/\r\n/g, '\n').split('\n');

/** Qué marca es una línea, o null si es letra o acordes. */
export function parseMarkupLine(line) {
    const tone = line.match(/^\s*\[CambioTono(?:\{([^}]*)\})?\]\s*$/);
    if (tone) {
        if (/^[+-]?\d+$/.test(tone[1] || '')) return { kind: 'toneChange', name: 'CambioTono', delta: parseInt(tone[1], 10) };
        return { kind: 'invalid', name: 'CambioTono', message: 'a [CambioTono{N}] le falta un número entero de semitonos, como [CambioTono{+2}] o [CambioTono{-1}].' };
    }
    const name = line.match(/^\s*\[([A-Za-z]+)\]\s*$/)?.[1];
    if (!name) return null;
    if (Object.hasOwn(BLOCK_TAGS, name)) return { kind: 'open', name, cfg: BLOCK_TAGS[name] };
    if (Object.hasOwn(CLOSE_TO_OPEN, name)) return { kind: 'close', name, openName: CLOSE_TO_OPEN[name] };
    if (Object.hasOwn(LINE_DIRECTIVES, name)) return { kind: 'directive', name, cfg: LINE_DIRECTIVES[name] };
    return null;
}

export const isMarkupTagLine = (line) => parseMarkupLine(line) !== null;

/** Lo que ocupa una línea en pantalla. */
export const visibleLength = (line) => Array.from(line.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ')).length;

// ---------------------------------------------------------------- comprobaciones. Todas devuelven [{ line, message }]

/** Marcas mal cerradas o mal anidadas. */
export function validateMarkup(content) {
    const stack = [];
    const errors = [];
    splitLines(content).forEach((text, i) => {
        const tag = parseMarkupLine(text);
        const line = i + 1;
        const top = stack.at(-1);
        if (tag?.kind === 'invalid') errors.push({ line, message: tag.message });
        else if (tag?.kind === 'open') {
            if (top && !top.cfg.allowChildren.includes(tag.name)) errors.push({ line, message: `[${tag.name}] no puede ir dentro de [${top.name}].` });
            else stack.push({ name: tag.name, line, cfg: tag.cfg });
        } else if (tag?.kind === 'close') {
            if (!top) errors.push({ line, message: `[${tag.name}] sin su [${tag.openName}] antes.` });
            else if (top.name !== tag.openName) errors.push({ line, message: `[${tag.name}] cierra otra marca: la abierta es [${top.name}] (línea ${top.line}).` });
            else stack.pop();
        }
    });
    for (const { name, line, cfg } of stack) errors.push({ line, message: `[${name}] no tiene su cierre [${cfg.close}].` });
    return errors;
}

/** Líneas que no caben. */
export function findLongLines(content) {
    return splitLines(content).flatMap((text, i) => {
        const length = isMarkupTagLine(text) ? 0 : visibleLength(text);
        return length > MAX_LINE_LENGTH ? [{ line: i + 1, length, message: `tiene ${length} caracteres: sobran ${length - MAX_LINE_LENGTH}.` }] : [];
    });
}

/** Lo que no impide guardar, pero seguramente no es lo que se quería escribir. */
export function findSuspiciousLines(content) {
    const lines = splitLines(content);
    return lines.flatMap((text, i) => {
        const line = i + 1;
        const name = text.match(/^\s*\[([A-Za-zÀ-ÿ]{4,}[^\]]*)\]?\s*$/)?.[1];
        if (name && !isMarkupTagLine(text)) return [{ line, message: `«[${name}]» no es ninguna marca: saldrá escrita en la canción.` }];
        if (parseMarkupLine(lines[i - 1] || '')?.kind === 'directive' || isChordLine(text)) return [];
        // Casi todo acordes, separados como acordes, y algo que no lo es: la línea entera se toma por letra
        const tokens = text.trim().split(/\s+/);
        const wrong = tokens.filter((token) => {
            const { chords, isReserved } = splitChordToken(token);
            return !chords && !isReserved;
        });
        if (tokens.length - wrong.length <= wrong.length || !/\S\s{3,}\S/.test(text)) return [];
        return [{ line, message: `parece de acordes, pero «${wrong.join(' ')}» no lo es: saldrá como letra.` }];
    });
}

/** Todo junto: errors impide guardar, warnings no. */
export function findProblems(content) {
    const byLine = (a, b) => a.line - b.line;
    return {
        errors: [...findLongLines(content), ...validateMarkup(content)].sort(byLine),
        warnings: findSuspiciousLines(content),
    };
}

// ---------------------------------------------------------------- partir un verso

/** Los acordes de una línea que empiezan desde start (y antes de end), recolocados como si la línea empezase en origin. */
function moveChords(line, start, end, origin) {
    let out = '';
    for (const { 0: token, index } of line.matchAll(/\S+/g)) {
        if (index < start || index >= end) continue;
        out = out.padEnd(Math.max(index - origin, out && out.length + 1)) + token;
    }
    return out;
}

/**
 * Parte en dos la línea que contiene la posición at, y con ella la de acordes que tenga encima: cada acorde se queda con
 * su trozo de letra. También vale con at en la línea de acordes. Devuelve qué trozo del texto cambia, por cuál, y dónde
 * queda el cursor: { from, to, text, cursor }.
 */
export function splitVerse(content, at) {
    const lines = content.split('\n');
    const isChords = (i) => {
        const forced = parseMarkupLine(lines[i - 1] || '')?.cfg?.mode;
        return i >= 0 && !isMarkupTagLine(lines[i]) && (forced ? forced === 'force-chords' : isChordLine(lines[i]));
    };
    let row = content.slice(0, at).split('\n').length - 1;
    const column = at - (content.lastIndexOf('\n', at - 1) + 1);
    const isLyrics = (i) => i < lines.length && lines[i].trim() !== '' && !isMarkupTagLine(lines[i]) && !isChords(i);
    if (isChords(row) && isLyrics(row + 1)) row++;
    if (!isLyrics(row) || !isChords(row - 1)) return { from: at, to: at, text: '\n', cursor: at + 1 };

    const [chords, lyrics] = [lines[row - 1], lines[row]];
    const rest = lyrics.slice(column).trimStart();
    const origin = rest ? lyrics.length - rest.length : column;
    const [before, after] = [moveChords(chords, 0, column, 0), moveChords(chords, column, Infinity, origin)];
    const directive = parseMarkupLine(lines[row - 2] || '')?.kind === 'directive' ? [lines[row - 2]] : []; // [Acordes]
    const head = [...(before ? [before] : []), lyrics.slice(0, column).trimEnd(), ...(after ? [...directive, after] : [])].join('\n');
    const from = lines.slice(0, row - 1).join('\n').length + (row > 1 ? 1 : 0);
    return { from, to: from + chords.length + 1 + lyrics.length, text: `${head}\n${rest}`, cursor: from + head.length + 1 };
}

// ---------------------------------------------------------------- canción a HTML

/**
 * Canción escrita con marcas -> { html, lyrics, tone }. Los <div> de los bloques no añaden saltos de línea.
 * formatChordLine(line, isForced) devuelve el HTML de una línea de acordes; firstTone(line), el primero que tenga.
 */
export function renderSongMarkup(body, { formatChordLine, firstTone }) {
    const root = { children: [] };
    const stack = [root];
    const lyrics = [];
    let tone = '';
    let mode = null; // el de [Acordes] o [NoAcordes], para la línea siguiente

    for (const line of splitLines(body)) {
        const tag = parseMarkupLine(line);
        const parent = stack.at(-1);
        if (tag?.kind === 'invalid') continue;
        if (tag?.kind === 'toneChange') {
            parent.children.push({ type: 'toneChange', delta: tag.delta });
            continue;
        }
        const lineMode = mode;
        mode = tag?.kind === 'directive' ? tag.cfg.mode : null;
        if (tag?.kind === 'open' && (parent === root || parent.cfg.allowChildren.includes(tag.name))) {
            const block = { type: 'block', name: tag.name, cfg: tag.cfg, children: [] };
            parent.children.push(block);
            stack.push(block);
        } else if (tag?.kind === 'close' && parent.name === tag.openName) stack.pop();
        if (tag) continue;

        const isForced = lineMode === 'force-chords';
        if (isForced || (lineMode !== 'force-lyrics' && isChordLine(line))) {
            tone ||= firstTone(line);
            parent.children.push({ type: 'line', html: formatChordLine(line, isForced) });
            continue;
        }
        parent.children.push({ type: 'line', html: line });
        const clean = line.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
        if (clean && stack.every((block) => block === root || block.cfg.extractLyrics)) lyrics.push(clean);
    }
    return { html: serialize(root.children), lyrics: lyrics.join('\n'), tone };
}

function serialize(children) {
    let out = '';
    let previous = null; // lo último que no es un cambio de tono
    children.forEach((child, i) => {
        if (child.type === 'toneChange') {
            out += `<span class="cambio-tono" data-delta="${child.delta}"></span>`;
            return;
        }
        if (child.type === 'block') out += `<div class="${child.cfg.className}">${serialize(child.children)}</div>`;
        else {
            if (previous?.type === 'line') out += '\n'; // tras un bloque no hace falta: su <div> ya baja de línea
            out += child.html;
            // Con white-space: pre, una línea vacía justo antes de un <div> necesita su propio salto para verse
            if (child.html === '' && children[i + 1]?.type === 'block') out += '\n';
        }
        previous = child;
    });
    return out;
}
