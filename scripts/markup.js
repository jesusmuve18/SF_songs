'use strict';

/**
 * Registro declarativo del lenguaje de marcas de SF_songs.
 * Para añadir o modificar una marca en el futuro, basta con editar BLOCK_TAGS o LINE_DIRECTIVES.
 */
const BLOCK_TAGS = {
    Estribillo: {
        close: 'FinEstribillo',
        className: 'bloque-estribillo',
        allowSelfNesting: false,
        allowChildren: [],
        extractLyrics: true,
    },
    Puente: {
        close: 'FinPuente',
        className: 'bloque-puente',
        allowSelfNesting: false,
        allowChildren: [],
        extractLyrics: true,
    },
    Fijo: {
        close: 'FinFijo',
        className: 'bloque-fijo',
        allowSelfNesting: false,
        allowChildren: ['Estribillo', 'Puente', 'Comentario'],
        extractLyrics: true,
    },
    Comentario: {
        close: 'FinComentario',
        className: 'bloque-comentario',
        allowSelfNesting: false,
        allowChildren: [],
        extractLyrics: false,
    },
};

const LINE_DIRECTIVES = {
    Acordes: { mode: 'force-chords' },
    NoAcordes: { mode: 'force-lyrics' },
};

// Índice inverso de cierre -> apertura (ej. 'FinEstribillo' -> 'Estribillo')
const CLOSE_TO_OPEN = Object.fromEntries(
    Object.entries(BLOCK_TAGS).map(([openName, cfg]) => [cfg.close, openName])
);

const TAG_LINE_RE = /^\s*\[([A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9_-]+)\]\s*$/;
const CAMBIO_TONO_RE = /^\s*\[CambioTono\{([+-]?\d+)\}\]\s*$/;
const CAMBIO_TONO_ANY_RE = /^\s*\[CambioTono(?:\{([^}]*)\})?\]\s*$/;

function parseMarkupLine(line) {
    const mTone = line.match(CAMBIO_TONO_RE);
    if (mTone) {
        return { kind: 'toneChange', name: 'CambioTono', delta: parseInt(mTone[1], 10) };
    }
    const mToneBad = line.match(CAMBIO_TONO_ANY_RE);
    if (mToneBad) {
        return { kind: 'invalid', name: 'CambioTono', message: 'Formato inválido en [CambioTono{N}]: indica un número entero de semitonos (ej. [CambioTono{+2}] o [CambioTono{-1}]).' };
    }
    const m = line.match(TAG_LINE_RE);
    if (!m) return null;
    const name = m[1];
    if (BLOCK_TAGS[name]) return { kind: 'open', name, cfg: BLOCK_TAGS[name] };
    if (CLOSE_TO_OPEN[name]) {
        const openName = CLOSE_TO_OPEN[name];
        return { kind: 'close', name, openName, cfg: BLOCK_TAGS[openName] };
    }
    if (LINE_DIRECTIVES[name]) return { kind: 'directive', name, cfg: LINE_DIRECTIVES[name] };
    return null;
}

function isMarkupTagLine(line) {
    return parseMarkupLine(line) !== null;
}

/**
 * Valida reglas de cierre y anidamiento del lenguaje de marcas.
 * Devuelve un array de errores ({ line, message }); vacío si todo es válido.
 */
function validateMarkup(content) {
    const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
    const stack = [];
    const errors = [];

    for (let i = 0; i < lines.length; i++) {
        const tag = parseMarkupLine(lines[i]);
        if (!tag) continue;
        const lineNum = i + 1;

        if (tag.kind === 'invalid') {
            errors.push({ line: lineNum, message: tag.message });
            continue;
        }
        if (tag.kind === 'toneChange') {
            continue;
        }
        if (tag.kind === 'open') {
            if (stack.length > 0) {
                const parent = stack[stack.length - 1];
                if (parent.name === tag.name && !tag.cfg.allowSelfNesting) {
                    errors.push({ line: lineNum, message: `[${tag.name}] no se puede anidar dentro de otro [${tag.name}].` });
                    continue;
                }
                if (!parent.cfg.allowChildren.includes(tag.name)) {
                    errors.push({ line: lineNum, message: `[${tag.name}] no puede ir dentro de [${parent.name}].` });
                    continue;
                }
            }
            stack.push({ name: tag.name, line: lineNum, cfg: tag.cfg });
        } else if (tag.kind === 'close') {
            if (stack.length === 0) {
                errors.push({ line: lineNum, message: `[${tag.name}] sin apertura [${tag.openName}] previa.` });
                continue;
            }
            const top = stack[stack.length - 1];
            if (top.name !== tag.openName) {
                errors.push({
                    line: lineNum,
                    message: `Se encontró [${tag.name}] pero la última marca abierta era [${top.name}] (línea ${top.line}).`,
                });
                continue;
            }
            stack.pop();
        }
    }

    for (const unclosed of stack) {
        errors.push({
            line: unclosed.line,
            message: `[${unclosed.name}] (línea ${unclosed.line}) no tiene su cierre [${unclosed.cfg.close}].`,
        });
    }

    return errors;
}

/**
 * Renderiza el cuerpo con marcas a HTML (sin añadir saltos de línea extra) y extrae letra limpia + tono.
 */
function renderSongMarkup(body, { baseTranspose = 0, isChordLine, formatChordLine, extractFirstTone }) {
    const shift = Number(baseTranspose) || 0;
    const lines = String(body || '').replace(/\r\n/g, '\n').split('\n');

    // Árbol de nodos: { type: 'root' | 'block', name?, cfg?, children: Array<{type:'line', html} | block> }
    const root = { type: 'root', children: [] };
    const stack = [root];
    const lyricLines = [];
    let firstTone = '';
    let originalTone = '';
    let nextLineMode = null; // null | 'force-chords' | 'force-lyrics'

    function insideNonLyricBlock() {
        return stack.some((n) => n.type === 'block' && n.cfg.extractLyrics === false);
    }

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const tag = parseMarkupLine(line);

        if (tag) {
            if (tag.kind === 'invalid') {
                continue;
            }
            if (tag.kind === 'toneChange') {
                stack[stack.length - 1].children.push({ type: 'toneChange', delta: tag.delta });
                continue;
            }
            if (tag.kind === 'directive') {
                nextLineMode = tag.cfg.mode;
                continue;
            }
            if (tag.kind === 'invalid') {
            errors.push({ line: lineNum, message: tag.message });
            continue;
        }
        if (tag.kind === 'toneChange') {
            continue;
        }
        if (tag.kind === 'open') {
                const parent = stack[stack.length - 1];
                const allowed =
                    parent.type === 'root' ||
                    (parent.name === tag.name ? tag.cfg.allowSelfNesting : parent.cfg.allowChildren.includes(tag.name));
                if (allowed) {
                    const node = { type: 'block', name: tag.name, cfg: tag.cfg, children: [] };
                    parent.children.push(node);
                    stack.push(node);
                }
                nextLineMode = null;
                continue;
            }
            if (tag.kind === 'close') {
                const top = stack[stack.length - 1];
                if (top.type === 'block' && top.name === tag.openName) {
                    stack.pop();
                }
                nextLineMode = null;
                continue;
            }
        }

        const mode = nextLineMode;
        nextLineMode = null;

        let lineHtml;
        const treatAsChords = mode === 'force-chords' || (mode !== 'force-lyrics' && isChordLine(line));

        if (treatAsChords) {
            if (!firstTone) {
                const tones = extractFirstTone(line, shift);
                if (tones) {
                    originalTone = tones.originalTone;
                    firstTone = tones.firstTone;
                }
            }
            lineHtml = formatChordLine(line, shift, mode === 'force-chords');
        } else {
            lineHtml = line;
            if (!insideNonLyricBlock()) {
                const cleanLyric = line
                    .replace(/<[^>]*>/g, '')
                    .replace(/&nbsp;/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim();
                if (cleanLyric) lyricLines.push(cleanLyric);
            }
        }

        stack[stack.length - 1].children.push({ type: 'line', html: lineHtml });
    }

    // Serializar el árbol sin insertar saltos de línea extra alrededor de bloques <div>
    function serializeChildren(children) {
        let out = '';
        for (let i = 0; i < children.length; i++) {
            const child = children[i];
            const prev = i > 0 ? children[i - 1] : null;
            const next = i + 1 < children.length ? children[i + 1] : null;

            if (child.type === 'toneChange') {
                out += `<span class="cambio-tono" data-delta="${child.delta}"></span>`;
            } else if (child.type === 'line') {
                // Solo añadimos \n si venimos de otra línea (un <div> anterior ya rompe línea solo)
                let prevSig = null;
                for (let k = i - 1; k >= 0; k--) {
                    if (children[k].type !== 'toneChange') { prevSig = children[k]; break; }
                }
                if (prevSig && prevSig.type === 'line') {
                    out += '\n';
                }
                out += child.html;
                // En white-space: pre, una línea vacía justo antes de un <div> necesita su propio \n
                // para ocupar una línea visual (un único \n al final de la línea anterior no crea hueco).
                if (child.html === '' && next && next.type === 'block') {
                    out += '\n';
                }
            } else if (child.type === 'block') {
                out += `<div class="${child.cfg.className}">${serializeChildren(child.children)}</div>`;
            }
        }
        return out;
    }

    return {
        html: serializeChildren(root.children),
        lyrics: lyricLines.join('\n'),
        tone: firstTone,
        originalTone,
    };
}

module.exports = {
    BLOCK_TAGS,
    LINE_DIRECTIVES,
    parseMarkupLine,
    isMarkupTagLine,
    validateMarkup,
    renderSongMarkup,
};

