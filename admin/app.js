'use strict';

const MAX_LINE_LEN = 39;

const state = {
    sections: [],
    defaultTags: [],
    selectedTags: new Set(),
    songs: [],
    editing: null, // { section, filename, base } or null for new song
    activeVersion: 'full', // 'full' | 'reduced'
    fullContent: '',
    reducedContent: '',
    chordsDb: {},          // key -> { base, variation, bass?, diagrams: [...] }
    chordVariants: {},     // key -> diagramId
    savedSnapshot: '',     // snapshot JSON del último estado guardado/cargado
    lastActionSummary: '',
    previewTimer: null,
    limitToastTimer: null,
};

// DOM elements
const el = {
    songSearch: document.getElementById('song-search'),
    sectionFilter: document.getElementById('section-filter'),
    songCount: document.getElementById('song-count'),
    songList: document.getElementById('song-list'),

    modePill: document.getElementById('mode-pill'),
    editingFilename: document.getElementById('editing-filename'),
    inputTitle: document.getElementById('input-title'),
    inputAuthor: document.getElementById('input-author'),
    inputSection: document.getElementById('input-section'),
    inputTone: document.getElementById('input-tone'),
    inputCapo: document.getElementById('input-capo'),
    inputBaseTranspose: document.getElementById('input-base-transpose'),
    inputOrder: document.getElementById('input-order'),
    tagsChips: document.getElementById('tags-chips'),
    inputCustomTag: document.getElementById('input-custom-tag'),
    btnAddTag: document.getElementById('btn-add-tag'),
    inputContent: document.getElementById('input-content'),
    btnVerFull: document.getElementById('btn-ver-full'),
    btnVerReduced: document.getElementById('btn-ver-reduced'),
    reducedBadge: document.getElementById('reduced-badge'),
    btnCopyToReduced: document.getElementById('btn-copy-to-reduced'),
    btnClearReduced: document.getElementById('btn-clear-reduced'),
    versionDefaultsSection: document.getElementById('version-defaults-section'),
    inputDefaultWeb: document.getElementById('input-default-web'),
    inputDefaultCantoral: document.getElementById('input-default-cantoral'),
    chordVariantsSection: document.getElementById('chord-variants-section'),
    chordVariantsList: document.getElementById('chord-variants-list'),
    lineNumbers: document.getElementById('line-numbers'),
    lineCounter: document.getElementById('line-counter'),
    limitWarning: document.getElementById('limit-warning'),
    lineMarks: document.getElementById('line-marks'),
    notationBtns: document.querySelectorAll('[data-notation]'),
    ruler39: document.querySelector('.ruler-39'),

    btnNewSong: document.getElementById('btn-new-song'),
    btnClear: document.getElementById('btn-clear'),
    btnDelete: document.getElementById('btn-delete'),
    btnSave: document.getElementById('btn-save'),
    btnTransposeDown: document.getElementById('btn-transpose-down'),
    btnTransposeUp: document.getElementById('btn-transpose-up'),
    btnRegenerateAll: document.getElementById('btn-regenerate-all'),

    btnViewMobile: document.getElementById('btn-view-mobile'),
    btnViewDesktop: document.getElementById('btn-view-desktop'),
    btnRefreshPreview: document.getElementById('btn-refresh-preview'),
    btnOpenSong: document.getElementById('btn-open-song'),
    previewFrameWrap: document.getElementById('preview-frame-wrap'),
    previewFrame: document.getElementById('preview-frame'),

    btnOpenGit: document.getElementById('btn-open-git'),
    gitBadge: document.getElementById('git-badge'),
    gitModal: document.getElementById('git-modal'),
    btnCloseGit: document.getElementById('btn-close-git'),
    btnCancelGit: document.getElementById('btn-cancel-git'),
    btnConfirmPush: document.getElementById('btn-confirm-push'),
    gitBranch: document.getElementById('git-branch'),
    gitCount: document.getElementById('git-count'),
    gitFilesList: document.getElementById('git-files-list'),
    gitCommitMsg: document.getElementById('git-commit-msg'),
    gitOutput: document.getElementById('git-output'),

    toastContainer: document.getElementById('toast-container'),
};

function normalizeStr(s) {
    return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function visibleLength(line) {
    const withoutTags = line.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ');
    return Array.from(withoutTags).length;
}

// Reglas declarativas de marcas (espejo de scripts/markup.js)
const BLOCK_TAGS = {
    Estribillo: { close: 'FinEstribillo', allowSelfNesting: false, allowChildren: [] },
    Puente:     { close: 'FinPuente',     allowSelfNesting: false, allowChildren: [] },
    Fijo:       { close: 'FinFijo',       allowSelfNesting: false, allowChildren: ['Estribillo', 'Puente', 'Comentario'] },
    Comentario: { close: 'FinComentario', allowSelfNesting: false, allowChildren: [] },
};
const LINE_DIRECTIVES = new Set(['Acordes', 'NoAcordes']);
const CLOSE_TO_OPEN = Object.fromEntries(Object.entries(BLOCK_TAGS).map(([k, v]) => [v.close, k]));

function parseMarkupTagLine(line) {
    if (/^\s*\[CambioTono\{[+-]?\d+\}\]\s*$/.test(line)) {
        return { kind: 'toneChange', name: 'CambioTono' };
    }
    if (/^\s*\[CambioTono(?:\{[^}]*\})?\]\s*$/.test(line)) {
        return { kind: 'invalid', name: 'CambioTono', message: 'formato inválido en [CambioTono{N}] (usa semitonos enteros, ej. [CambioTono{+2}]).' };
    }
    const m = line.match(/^\s*\[([A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9_-]+)\]\s*$/);
    if (!m) return null;
    const name = m[1];
    if (BLOCK_TAGS[name]) return { kind: 'open', name, cfg: BLOCK_TAGS[name] };
    if (CLOSE_TO_OPEN[name]) return { kind: 'close', name, openName: CLOSE_TO_OPEN[name], cfg: BLOCK_TAGS[CLOSE_TO_OPEN[name]] };
    if (LINE_DIRECTIVES.has(name)) return { kind: 'directive', name };
    return null;
}

function validateMarkupClient(text) {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const stack = [];
    const errors = [];
    lines.forEach((line, i) => {
        const tag = parseMarkupTagLine(line);
        if (!tag) return;
        const ln = i + 1;
        if (tag.kind === 'invalid') {
            errors.push(`L${ln}: ${tag.message}`);
            return;
        }
        if (tag.kind === 'toneChange') return;
        if (tag.kind === 'open') {
            if (stack.length > 0) {
                const parent = stack[stack.length - 1];
                if (parent.name === tag.name && !tag.cfg.allowSelfNesting) {
                    errors.push(`L${ln}: [${tag.name}] no se puede anidar consigo mismo.`);
                    return;
                }
                if (!parent.cfg.allowChildren.includes(tag.name)) {
                    errors.push(`L${ln}: [${tag.name}] no puede ir dentro de [${parent.name}].`);
                    return;
                }
            }
            stack.push({ name: tag.name, line: ln, cfg: tag.cfg });
        } else if (tag.kind === 'close') {
            if (stack.length === 0) {
                errors.push(`L${ln}: [${tag.name}] sin apertura [${tag.openName}].`);
                return;
            }
            const top = stack[stack.length - 1];
            if (top.name !== tag.openName) {
                errors.push(`L${ln}: se encontró [${tag.name}] pero estaba abierto [${top.name}] (L${top.line}).`);
                return;
            }
            stack.pop();
        }
    });
    stack.forEach((u) => errors.push(`L${u.line}: falta cierre [${u.cfg.close}].`));
    return errors;
}

function getLineViolations(text) {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const violations = [];
    lines.forEach((line, idx) => {
        if (parseMarkupTagLine(line)) return;
        const len = visibleLength(line);
        if (len > MAX_LINE_LEN) {
            violations.push({ line: idx + 1, length: len });
        }
    });
    return violations;
}

function showToast(message, type = 'info', duration = 3500) {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    el.toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), duration);
}

function notifyLimitBlocked(lineNum) {
    if (state.limitToastTimer) return;
    showToast(`Límite máximo de ${MAX_LINE_LEN} caracteres alcanzado en la línea ${lineNum}. Pulsa Enter para bajar de línea.`, 'warn', 2600);
    state.limitToastTimer = setTimeout(() => {
        state.limitToastTimer = null;
    }, 1800);
}

async function api(url, options = {}) {
    const res = await fetch(url, {
        headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
        ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw Object.assign(new Error(data.error || `Error HTTP ${res.status}`), { report: data.report });
    }
    return data;
}

// --- 39-CHARACTER LIMIT ENFORCEMENT & EDITOR UI ---

/**
 * Pinta en rojo las líneas que están mal, con el motivo al pasar por su número. De las largas se marca más lo que sobra.
 * problems: Map de número de línea a motivos.
 */
function paintLineProblems(lines, problems) {
    el.lineNumbers.replaceChildren(...lines.map((_, i) => {
        const number = document.createElement('div');
        number.textContent = i + 1;
        if (problems.has(i + 1)) {
            number.className = 'is-wrong';
            number.title = problems.get(i + 1).join('\n');
        }
        return number;
    }));
    el.lineMarks.replaceChildren(...[...problems.keys()].map((n) => {
        const mark = document.createElement('div');
        mark.className = 'line-mark';
        mark.style.setProperty('--line', n - 1);
        const extra = parseMarkupTagLine(lines[n - 1]) ? 0 : visibleLength(lines[n - 1]) - MAX_LINE_LEN;
        if (extra > 0) {
            const excess = document.createElement('span');
            excess.style.left = `${Array.from(lines[n - 1]).length - extra}ch`;
            excess.style.width = `${extra}ch`;
            mark.append(excess);
        }
        return mark;
    }));
    syncEditorScroll();
}

function syncEditorScroll() {
    const { scrollTop, scrollLeft } = el.inputContent;
    el.lineNumbers.scrollTop = scrollTop;
    el.ruler39.style.transform = `translateX(${-scrollLeft}px)`;
    el.lineMarks.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
}

/** Líneas que no impiden guardar, pero que seguramente no son lo que se quería escribir. */
function getSuspiciousLines(lines) {
    const found = [];
    lines.forEach((line, i) => {
        const name = line.match(/^\s*\[([A-Za-zÀ-ÿ]{4,}[^\]]*)\]?\s*$/)?.[1];
        if (name && !parseMarkupTagLine(line)) found.push({ line: i + 1, message: `«[${name}]» no es ninguna marca: saldrá escrita en la canción.` });
        if (['[Acordes]', '[NoAcordes]'].includes((lines[i - 1] || '').trim()) || isChordLineText(line)) return;
        // Casi todo acordes, separados como acordes, y algo que no lo es: la línea entera se toma por letra
        const tokens = line.trim().split(/\s+/).map((token) => ({ token, ...splitChordToken(token) }));
        const wrong = tokens.filter((t) => !t.isChord && !t.isReserved);
        if (tokens.length - wrong.length > wrong.length && /\S\s{3,}\S/.test(line)) {
            found.push({ line: i + 1, message: `parece de acordes, pero «${wrong.map((t) => t.token).join(' ')}» no lo es: saldrá como letra.` });
        }
    });
    return found;
}

function updateEditorMetrics() {
    const text = el.inputContent.value.replace(/\r\n/g, '\n');
    const lines = text.split('\n');

    // Current cursor line
    const cursorPos = el.inputContent.selectionStart || 0;
    const beforeCursor = text.slice(0, cursorPos);
    const currentLineIdx = beforeCursor.split('\n').length - 1;
    const currentLineText = lines[currentLineIdx] || '';
    const currentLen = visibleLength(currentLineText);

    el.lineCounter.textContent = `Línea ${currentLineIdx + 1}: ${currentLen} / ${MAX_LINE_LEN}`;
    el.lineCounter.classList.remove('near', 'over');
    if (currentLen > MAX_LINE_LEN) {
        el.lineCounter.classList.add('over');
    } else if (currentLen >= MAX_LINE_LEN - 4) {
        el.lineCounter.classList.add('near');
    }

    // Violations & markup check
    const violations = getLineViolations(text);
    const markupErrors = validateMarkupClient(text);
    const messages = [];

    if (violations.length > 0) {
        const detail = violations.slice(0, 6).map((v) => `L${v.line} (${v.length} car.)`).join(', ');
        const extra = violations.length > 6 ? ` y ${violations.length - 6} más` : '';
        messages.push(`Límite de ${MAX_LINE_LEN} car. superado: ${detail}${extra}.`);
    }
    if (markupErrors.length > 0) {
        messages.push(`Marcas: ${markupErrors.slice(0, 3).join(' · ')}`);
    }

    el.btnSave.disabled = messages.length > 0;
    const suspicious = getSuspiciousLines(lines);
    if (suspicious.length > 0) {
        messages.push(`Revisa: ${suspicious.slice(0, 3).map((s) => `L${s.line} ${s.message}`).join(' · ')}`);
    }
    el.limitWarning.textContent = messages.join('  |  ');
    el.limitWarning.classList.toggle('hidden', messages.length === 0);

    const problems = new Map();
    const addProblem = (line, message) => problems.set(line, [...(problems.get(line) || []), message]);
    for (const v of violations) addProblem(v.line, `Tiene ${v.length} caracteres: sobran ${v.length - MAX_LINE_LEN}.`);
    for (const error of markupErrors) addProblem(Number(error.match(/^L(\d+)/)[1]), error.replace(/^L\d+: /, ''));
    for (const s of suspicious) addProblem(s.line, s.message);
    paintLineProblems(lines, problems);

    const notation = detectNotation(text);
    for (const btn of el.notationBtns) {
        btn.classList.toggle('active', btn.dataset.notation === notation);
        btn.setAttribute('aria-pressed', String(btn.dataset.notation === notation));
    }
}

el.inputContent.addEventListener('beforeinput', (e) => {
    // Allow deletions, undo/redo, and line breaks unconditionally
    const type = e.inputType || '';
    if (
        type.startsWith('delete') ||
        type === 'insertLineBreak' ||
        type === 'insertParagraph' ||
        type === 'historyUndo' ||
        type === 'historyRedo'
    ) {
        return;
    }

    const inserted = e.data != null
        ? e.data
        : (e.dataTransfer ? e.dataTransfer.getData('text/plain') : '');

    if (!inserted) return;

    const value = el.inputContent.value;
    const start = el.inputContent.selectionStart;
    const end = el.inputContent.selectionEnd;
    const nextValue = value.slice(0, start) + inserted + value.slice(end);

    const prevLines = value.replace(/\r\n/g, '\n').split('\n');
    const nextLines = nextValue.replace(/\r\n/g, '\n').split('\n');

    // Find affected line range
    const startLineIdx = value.slice(0, start).replace(/\r\n/g, '\n').split('\n').length - 1;
    const insertedLineCount = inserted.replace(/\r\n/g, '\n').split('\n').length;

    for (let i = startLineIdx; i < startLineIdx + insertedLineCount; i++) {
        const nextLen = visibleLength(nextLines[i] || '');
        const prevLen = i < prevLines.length ? visibleLength(prevLines[i]) : 0;
        // Block if line exceeds 39 AND the edit did not shorten an already-long legacy line
        if (nextLen > MAX_LINE_LEN && (insertedLineCount > 1 || nextLen >= prevLen)) {
            e.preventDefault();
            notifyLimitBlocked(i + 1);
            return;
        }
    }
});

el.inputContent.addEventListener('input', () => {
    updateEditorMetrics();
    schedulePreview();
});

el.inputContent.addEventListener('keyup', updateEditorMetrics);
el.inputContent.addEventListener('click', updateEditorMetrics);
el.inputContent.addEventListener('scroll', syncEditorScroll);

// Toolbar helpers: marcas de bloque y directivas de línea
function wrapSelectionWithBlock(openTag, closeTag) {
    const value = el.inputContent.value;
    const start = el.inputContent.selectionStart;
    const end = el.inputContent.selectionEnd;

    // Expandir a límites de línea completos para que las marcas siempre queden en su propia fila
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    let lineEnd = value.indexOf('\n', end);
    if (lineEnd === -1) lineEnd = value.length;

    const selectedBlock = value.slice(lineStart, lineEnd);
    const wrapped = `[${openTag}]\n${selectedBlock}\n[${closeTag}]`;
    el.inputContent.value = value.slice(0, lineStart) + wrapped + value.slice(lineEnd);
    el.inputContent.focus();
    const innerStart = lineStart + openTag.length + 3;
    el.inputContent.setSelectionRange(innerStart, innerStart + selectedBlock.length);
    updateEditorMetrics();
    schedulePreview();
}

function insertLineDirective(directive) {
    const value = el.inputContent.value;
    const start = el.inputContent.selectionStart;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const inserted = `[${directive}]\n`;
    el.inputContent.value = value.slice(0, lineStart) + inserted + value.slice(lineStart);
    el.inputContent.focus();
    const newPos = start + inserted.length;
    el.inputContent.setSelectionRange(newPos, newPos);
    updateEditorMetrics();
    schedulePreview();
}

document.querySelectorAll('.btn-block-tag').forEach((btn) => {
    btn.addEventListener('click', () => {
        wrapSelectionWithBlock(btn.dataset.open, btn.dataset.close);
    });
});

document.querySelectorAll('.btn-line-tag').forEach((btn) => {
    btn.addEventListener('click', () => {
        insertLineDirective(btn.dataset.directive);
    });
});

const btnCambioTono = document.getElementById('btn-cambio-tono');
if (btnCambioTono) {
    btnCambioTono.addEventListener('click', () => {
        const raw = prompt('¿Cuántos semitonos cambia el tono a partir de esta línea? (ej. +2, +1, -2):', '+2');
        if (raw === null) return;
        const trimmed = raw.trim();
        if (!/^[+-]?\d+$/.test(trimmed)) {
            showToast('Introduce un número entero de semitonos (ej. +2 o -1).', 'warn');
            return;
        }
        insertLineDirective(`CambioTono{${trimmed}}`);
    });
}

// --- ATAJOS DE TECLADO DEL EDITOR ---
document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();

    // Ctrl+S: Guardar y actualizar BD
    if (key === 's' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        if (!el.btnSave.disabled) el.btnSave.click();
        return;
    }

    // Atajos de marcas sobre el editor de letra
    const inOtherInput = document.activeElement
        && document.activeElement !== el.inputContent
        && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);
    if (inOtherInput) return;

    if (key === 'b' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        wrapSelectionWithBlock('Estribillo', 'FinEstribillo');
    } else if (key === 'i' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        wrapSelectionWithBlock('Puente', 'FinPuente');
    } else if (key === 'p' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        wrapSelectionWithBlock('Fijo', 'FinFijo');
    } else if (e.shiftKey && !e.altKey && (e.code === 'Digit7' || e.key === '7' || e.key === '/')) {
        e.preventDefault();
        wrapSelectionWithBlock('Comentario', 'FinComentario');
    }
});

// --- TRANSPOSICIÓN DEFINITIVA DE ACORDES ---

const NOTES_EU_STD = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'Sib', 'Si'];
const NOTES_AM_STD = ['C',  'C#',  'D',  'D#',  'E',  'F',  'F#',  'G',   'G#',   'A',  'Bb',  'B'];

const NOTE_TO_SEMITONE = {
    do: 0, 'do#': 1, reb: 1, re: 2, 're#': 3, mib: 3, mi: 4, fa: 5, 'fa#': 6,
    solb: 6, sol: 7, 'sol#': 8, lab: 8, la: 9, 'la#': 10, sib: 10, si: 11,
    c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5, 'f#': 6,
    gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11,
};

const SINGLE_CHORD_PARTS_RE = /^([dD]o|[rR]e|[mM]i|[fF]a|[sS]ol|[lL]a|[sS]i|[A-G])(#|b)?((?:M|m|maj|min|dim|aug|sus|add|[0-9]|[+-])*)$/;
const RESERVED_TOKEN_RE = /^(?:Intro:|Final:|Estribillo:|Puente:|\*+|[12][ªº]:?|vez:?|-|\/|x[0-9]+|[0-9]+x)$/i;

/** Separa un acorde de lo que lo envuelve: paréntesis, corchetes y etiquetas HTML. Igual que scripts/build-db.js. */
function splitChordToken(token) {
    const [, tagsBefore, before, rest] = token.match(/^((?:<[^>]+>)*)([(\[]*)(.*)$/);
    const [, core, after, tagsAfter] = rest.match(/^(.*?)([)\],]*)((?:<[^>]+>)*)$/);
    const parts = core.split('/');
    const isChord = parts.length <= 2 && parts.every((part) => SINGLE_CHORD_PARTS_RE.test(part));
    return { before: tagsBefore + before, core, after: after + tagsAfter, isChord, isReserved: !core || RESERVED_TOKEN_RE.test(core) };
}

function isChordLineText(line) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.includes('&nbsp;')) return false;
    const tokens = trimmed.split(/\s+/).map(splitChordToken);
    return tokens.every((t) => t.isChord || t.isReserved) && tokens.some((t) => t.isChord);
}

/** Cambia los acordes de una línea. Cada uno se queda en su columna, encima de su sílaba, mientras quepa. */
function mapChords(line, change) {
    let out = '';
    for (const { 0: token, index } of line.matchAll(/\S+/g)) {
        const { before, core, after, isChord } = splitChordToken(token);
        const column = out ? Math.max(index, out.length + 1) : index;
        out = out.padEnd(column) + before + (isChord ? core.split('/').map(change).join('/') : core) + after;
    }
    return out;
}

/** Aplica un cambio a las líneas de acordes, respetando [Acordes] y [NoAcordes]. */
function mapChordLines(text, change) {
    let count = 0;
    let directive = '';
    const lines = text.replace(/\r\n/g, '\n').split('\n').map((line) => {
        const forced = directive;
        directive = line.trim();
        if (forced === '[NoAcordes]' || !(forced === '[Acordes]' || isChordLineText(line))) return line;
        count++;
        return mapChords(line, change);
    });
    return { text: lines.join('\n'), count };
}

function transposeSingleChord(chordStr, semitones) {
    const [, root, acc = '', suffix] = chordStr.match(SINGLE_CHORD_PARTS_RE);
    const idx = NOTE_TO_SEMITONE[(root + acc).toLowerCase()];
    if (idx === undefined) return chordStr;

    const newIdx = (idx + semitones + 120) % 12;
    const isEuropean = root.length >= 2;
    let newRoot = isEuropean ? NOTES_EU_STD[newIdx] : NOTES_AM_STD[newIdx];
    if (isEuropean && root[0] === root[0].toLowerCase()) {
        newRoot = newRoot.toLowerCase();
    }
    return newRoot + suffix;
}

function transposeSongContent(semitones) {
    const { text, count } = mapChordLines(el.inputContent.value, (chord) => transposeSingleChord(chord, semitones));
    if (count === 0) {
        showToast('No se han detectado líneas de acordes para transponer.', 'warn');
        return;
    }

    el.inputContent.value = text;
    updateEditorMetrics();
    updatePreview();
    showToast(`Tono transpuesto ${semitones > 0 ? '+½' : '−½'} (${count} líneas de acordes). Recuerda pulsar «Guardar».`, 'info', 3000);
}

// --- NOTACIÓN DE LOS ACORDES: latina (Do, lam) o americana (C, Am) ---

const LETTER_TO_LATIN = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
const LATIN_TO_LETTER = Object.fromEntries(Object.entries(LETTER_TO_LATIN).map(([letter, latin]) => [latin.toLowerCase(), letter]));

function chordToNotation(chord, notation) {
    const [, root, acc = '', suffix] = chord.match(SINGLE_CHORD_PARTS_RE);
    const isLatin = root.length > 1;
    if (isLatin === (notation === 'latin')) return chord;
    if (isLatin) return LATIN_TO_LETTER[root.toLowerCase()] + acc + suffix;
    const latin = LETTER_TO_LATIN[root];
    return (/^m(?!aj)/.test(suffix) ? latin.toLowerCase() : latin) + acc + suffix; // los menores, en minúscula
}

/** 'latin', 'american', 'mixed' o '' si no hay acordes. */
function detectNotation(text) {
    const found = new Set();
    mapChordLines(text, (chord) => {
        found.add(chord.match(SINGLE_CHORD_PARTS_RE)[1].length > 1 ? 'latin' : 'american');
        return chord;
    });
    return found.size > 1 ? 'mixed' : [...found][0] || '';
}

/** Reescribe los acordes de las dos versiones de la letra. Volver atrás sin haber tocado nada deja el texto como estaba. */
let lastNotationChange = null;

function setNotation(notation) {
    syncActiveContentToState();
    const from = [state.fullContent, state.reducedContent];
    const isUndo = lastNotationChange?.previous === notation && lastNotationChange.to.every((text, i) => text === from[i]);
    const to = isUndo ? lastNotationChange.from : from.map((text) => mapChordLines(text, (chord) => chordToNotation(chord, notation)).text);
    if (to.every((text, i) => text === from[i])) return;
    lastNotationChange = { from, to, previous: detectNotation(from.join('\n')) };
    [state.fullContent, state.reducedContent] = to;
    const { scrollTop } = el.inputContent;
    el.inputContent.value = state.activeVersion === 'reduced' ? state.reducedContent : state.fullContent;
    el.inputContent.scrollTop = scrollTop;
    updateEditorMetrics();
    updatePreview();
}

for (const btn of el.notationBtns) btn.addEventListener('click', () => setNotation(btn.dataset.notation));

el.btnTransposeDown.addEventListener('click', () => transposeSongContent(-1));
el.btnTransposeUp.addEventListener('click', () => transposeSongContent(1));

// --- LIVE PREVIEW ---

function schedulePreview() {
    clearTimeout(state.previewTimer);
    state.previewTimer = setTimeout(updatePreview, 300);
}

async function updatePreview() {
    try {
        const res = await api('/api/preview', {
            method: 'POST',
            body: JSON.stringify({
                title: el.inputTitle.value || 'Vista previa',
                author: el.inputAuthor.value || '',
                tone: el.inputTone.value.trim(),
                capo: el.inputCapo.value || '',
                baseTranspose: Number(el.inputBaseTranspose.value) || 0,
                tags: Array.from(state.selectedTags),
                content: el.inputContent.value || '',
            }),
        });
        el.previewFrame.src = res.previewUrl;
    } catch (err) {
        console.error('Error en vista previa:', err);
    }
}

function renderTagChips() {
    const allTags = new Set([...state.defaultTags, ...state.selectedTags]);
    el.tagsChips.innerHTML = '';
    for (const tag of allTags) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `tag-chip-btn ${state.selectedTags.has(tag) ? 'selected' : ''}`;
        btn.textContent = tag;
        btn.addEventListener('click', () => {
            if (state.selectedTags.has(tag)) state.selectedTags.delete(tag);
            else state.selectedTags.add(tag);
            renderTagChips();
            schedulePreview();
        });
        el.tagsChips.appendChild(btn);
    }
}

function addCustomTag() {
    const val = el.inputCustomTag.value.trim();
    if (!val) return;
    state.selectedTags.add(val);
    el.inputCustomTag.value = '';
    renderTagChips();
    schedulePreview();
}

el.btnAddTag.addEventListener('click', addCustomTag);
el.inputCustomTag.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        addCustomTag();
    }
});

el.inputTitle.addEventListener('input', schedulePreview);
el.inputAuthor.addEventListener('input', schedulePreview);
el.inputTone.addEventListener('input', schedulePreview);
el.inputCapo.addEventListener('change', schedulePreview);
el.inputBaseTranspose.addEventListener('change', schedulePreview);
el.btnRefreshPreview.addEventListener('click', updatePreview);

el.btnViewMobile.addEventListener('click', () => {
    el.previewFrameWrap.classList.add('mobile');
    el.btnViewMobile.classList.add('active');
    el.btnViewDesktop.classList.remove('active');
});

el.btnViewDesktop.addEventListener('click', () => {
    el.previewFrameWrap.classList.remove('mobile');
    el.btnViewDesktop.classList.add('active');
    el.btnViewMobile.classList.remove('active');
});

// --- LIBRARY & MODE MANAGEMENT ---

function setModeNew() {
    state.editing = null;
    el.modePill.textContent = 'Nueva canción';
    el.modePill.className = 'pill pill-new';
    el.editingFilename.textContent = '';
    el.btnDelete.classList.add('hidden');
    el.btnOpenSong.classList.add('hidden');

    el.inputTitle.value = '';
    el.inputAuthor.value = '';
    el.inputTone.value = '';
    el.inputCapo.value = '';
    el.inputBaseTranspose.value = '0';
    el.inputOrder.value = '';
    state.selectedTags.clear();
    renderTagChips();
    state.fullContent = '';
    state.reducedContent = '';
    state.chordVariants = {};
    state.activeVersion = 'full';
    if (el.inputDefaultWeb) el.inputDefaultWeb.value = 'full';
    if (el.inputDefaultCantoral) el.inputDefaultCantoral.value = 'reduced';
    el.inputContent.value = '';
    syncVersionUI();
    renderChordVariantsSelector();
    if (state.sections.length > 0 && !el.inputSection.value) {
        el.inputSection.value = state.sections[0].id;
    }

    renderSongList();
    updateEditorMetrics();
    updatePreview();
    markClean();
    el.inputTitle.focus();
}

async function loadSongForEdit(section, filename) {
    if (state.editing && state.editing.section === section && state.editing.filename === filename) {
        return;
    }
    if (!confirmDiscardIfDirty()) return;
    try {
        const song = await api(`/api/song?section=${encodeURIComponent(section)}&filename=${encodeURIComponent(filename)}`);
        state.editing = { section: song.section, filename: song.filename, base: song.base };

        el.modePill.textContent = 'Editando';
        el.modePill.className = 'pill pill-edit';
        el.editingFilename.textContent = `${song.section}/${song.filename}`;
        el.btnDelete.classList.remove('hidden');

        el.btnOpenSong.href = `/cancion.html?id=${encodeURIComponent(song.base)}`;
        el.btnOpenSong.classList.remove('hidden');

        el.inputTitle.value = song.title;
        el.inputAuthor.value = song.author;
        el.inputTone.value = song.tone || '';
        el.inputSection.value = song.section;
        el.inputCapo.value = song.capo || '';
        el.inputBaseTranspose.value = String(song.baseTranspose || 0);
        el.inputOrder.value = song.order || '';
        state.selectedTags = new Set(song.tags || []);
        renderTagChips();
        state.fullContent = song.content || '';
        state.reducedContent = song.reducedContent || '';
        if (el.inputDefaultWeb) el.inputDefaultWeb.value = song.defaultWebVersion === 'reduced' ? 'reduced' : 'full';
        if (el.inputDefaultCantoral) el.inputDefaultCantoral.value = song.defaultCantoralVersion === 'full' ? 'full' : 'reduced';
        state.chordVariants = (song.chordVariants && typeof song.chordVariants === 'object') ? { ...song.chordVariants } : {};
        state.activeVersion = 'full';
        el.inputContent.value = state.fullContent;
        syncVersionUI();
        renderChordVariantsSelector();

        renderSongList();
        updateEditorMetrics();
        updatePreview();
        markClean();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

function renderSongList() {
    const query = normalizeStr(el.songSearch.value.trim());
    const sectionFilter = el.sectionFilter.value;

    const filtered = state.songs.filter((s) => {
        if (sectionFilter && s.section !== sectionFilter) return false;
        if (!query) return true;
        return normalizeStr(s.title).includes(query) || normalizeStr(s.author).includes(query);
    });

    el.songCount.textContent = `${filtered.length} de ${state.songs.length} canciones`;
    el.songList.innerHTML = '';

    const frag = document.createDocumentFragment();
    for (const song of filtered) {
        const li = document.createElement('li');
        li.className = 'song-item';
        if (state.editing && state.editing.section === song.section && state.editing.filename === song.filename) {
            li.classList.add('active');
        }
        li.innerHTML = `
            <div class="song-item-title"></div>
            <div class="song-item-meta">
                <span class="song-item-author"></span>
                <span class="song-item-tag ${song.isTest ? 'test' : ''}"></span>
            </div>
        `;
        li.querySelector('.song-item-title').textContent = song.title;
        li.querySelector('.song-item-author').textContent = song.author || 'Sin autor';
        li.querySelector('.song-item-tag').textContent = song.sectionLabel;
        li.addEventListener('click', () => loadSongForEdit(song.section, song.filename));
        frag.appendChild(li);
    }
    el.songList.appendChild(frag);
}

el.songSearch.addEventListener('input', renderSongList);
el.sectionFilter.addEventListener('change', renderSongList);
el.btnNewSong.addEventListener('click', () => {
    if (!confirmDiscardIfDirty()) return;
    setModeNew();
});
/** Cambia el texto de un botón sin borrar su icono. */
function setButtonLabel(btn, text) {
    btn.querySelector('.btn-label').textContent = text;
}

el.btnClear.addEventListener('click', () => {
    if (!confirmDiscardIfDirty()) return;
    setModeNew();
});

// --- DETECCIÓN DE CAMBIOS SIN GUARDAR ---
function getFormSnapshot() {
    syncActiveContentToState();
    const sortedVariants = Object.keys(state.chordVariants || {})
        .sort()
        .reduce((acc, k) => { acc[k] = state.chordVariants[k]; return acc; }, {});
    return JSON.stringify({
        title: el.inputTitle.value,
        author: el.inputAuthor.value,
        tone: el.inputTone.value,
        section: el.inputSection.value,
        capo: el.inputCapo.value,
        baseTranspose: el.inputBaseTranspose.value,
        order: el.inputOrder.value,
        tags: Array.from(state.selectedTags).sort(),
        fullContent: state.fullContent,
        reducedContent: state.reducedContent,
        defaultWebVersion: el.inputDefaultWeb ? el.inputDefaultWeb.value : 'full',
        defaultCantoralVersion: el.inputDefaultCantoral ? el.inputDefaultCantoral.value : 'reduced',
        chordVariants: sortedVariants,
    });
}

function markClean() {
    state.savedSnapshot = getFormSnapshot();
}

function hasUnsavedChanges() {
    if (!state.savedSnapshot) return false;
    return getFormSnapshot() !== state.savedSnapshot;
}

function confirmDiscardIfDirty() {
    if (!hasUnsavedChanges()) return true;
    return confirm('Tienes cambios sin guardar en esta canción. ¿Seguro que quieres salir sin guardar?');
}

window.addEventListener('beforeunload', (e) => {
    if (!hasUnsavedChanges()) return;
    e.preventDefault();
    e.returnValue = '';
});

// --- VERSIONES COMPLETA / REDUCIDA ---
function syncActiveContentToState() {
    if (state.activeVersion === 'reduced') {
        state.reducedContent = el.inputContent.value;
    } else {
        state.fullContent = el.inputContent.value;
    }
}

function syncVersionUI() {
    const isReduced = state.activeVersion === 'reduced';
    const hasReduced = Boolean((isReduced ? el.inputContent.value : state.reducedContent).trim());
    if (el.btnVerFull) el.btnVerFull.classList.toggle('active', !isReduced);
    if (el.btnVerReduced) el.btnVerReduced.classList.toggle('active', isReduced);
    if (el.reducedBadge) el.reducedBadge.classList.toggle('hidden', !hasReduced);
    if (el.btnCopyToReduced) el.btnCopyToReduced.classList.toggle('hidden', !isReduced);
    if (el.btnClearReduced) el.btnClearReduced.classList.toggle('hidden', !(isReduced && hasReduced));
    if (el.versionDefaultsSection) el.versionDefaultsSection.classList.toggle('hidden', !hasReduced);
}

function switchLyricsVersion(target) {
    if (target === state.activeVersion) return;
    syncActiveContentToState();
    state.activeVersion = target === 'reduced' ? 'reduced' : 'full';
    el.inputContent.value = state.activeVersion === 'reduced' ? state.reducedContent : state.fullContent;
    syncVersionUI();
    updateEditorMetrics();
    updatePreview();
}

if (el.btnVerFull) el.btnVerFull.addEventListener('click', () => switchLyricsVersion('full'));
if (el.btnVerReduced) el.btnVerReduced.addEventListener('click', () => switchLyricsVersion('reduced'));
if (el.btnCopyToReduced) {
    el.btnCopyToReduced.addEventListener('click', () => {
        if (state.activeVersion !== 'reduced') return;
        if (el.inputContent.value.trim() && !confirm('¿Sobrescribir la versión reducida actual con la letra completa?')) return;
        el.inputContent.value = state.fullContent;
        state.reducedContent = state.fullContent;
        syncVersionUI();
        updateEditorMetrics();
        updatePreview();
    });
}
if (el.btnClearReduced) {
    el.btnClearReduced.addEventListener('click', () => {
        if (state.activeVersion !== 'reduced') return;
        el.inputContent.value = '';
        state.reducedContent = '';
        syncVersionUI();
        updateEditorMetrics();
        updatePreview();
    });
}
el.inputContent.addEventListener('input', () => {
    syncActiveContentToState();
    syncVersionUI();
    renderChordVariantsSelector();
});

const CHORD_FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const CHORD_NOTE_TO_PC = {
    do: 0, 'do#': 1, reb: 1, re: 2, 're#': 3, mib: 3, mi: 4, fa: 5, 'fa#': 6,
    solb: 6, sol: 7, 'sol#': 8, lab: 8, la: 9, 'la#': 10, sib: 10, si: 11,
    c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5, 'f#': 6,
    gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11,
};
const CHORD_TOKEN_RE = /^([dD]o|[rR]e|[mM]i|[fF]a|[sS]ol|[lL]a|[sS]i|[A-G])(#|b)?((?:M|m|maj|min|dim|aug|sus|add|[0-9]|[+\-])*)?$/;

function extractCanonicalChordKeys(text, baseTranspose = 0) {
    const found = new Set();
    const shift = Number(baseTranspose) || 0;
    const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    for (const line of lines) {
        if (!isChordLineText(line)) continue;
        for (const rawTok of line.trim().split(/\s+/)) {
            const tok = rawTok.replace(/^[(\[]+|[)\],]+$/g, '');
            if (!tok) continue;
            if (tok.includes('/')) {
                const [p1, p2] = tok.split('/');
                const m1 = p1.match(CHORD_TOKEN_RE);
                const m2 = p2 && p2.match(CHORD_TOKEN_RE);
                if (m1 && m2) {
                    const pc1 = CHORD_NOTE_TO_PC[(m1[1] + (m1[2] || '')).toLowerCase()];
                    const pc2 = CHORD_NOTE_TO_PC[(m2[1] + (m2[2] || '')).toLowerCase()];
                    if (pc1 !== undefined && pc2 !== undefined) {
                        const r1 = CHORD_FLAT_NAMES[(pc1 + shift + 120) % 12];
                        const r2 = CHORD_FLAT_NAMES[(pc2 + shift + 120) % 12];
                        const v1 = (m1[3] || '') === 'M' ? '' : (m1[3] || '');
                        found.add(`${r1}${v1}_${r2}`);
                    }
                }
            } else {
                const m = tok.match(CHORD_TOKEN_RE);
                if (m) {
                    const pc = CHORD_NOTE_TO_PC[(m[1] + (m[2] || '')).toLowerCase()];
                    if (pc !== undefined) {
                        const r = CHORD_FLAT_NAMES[(pc + shift + 120) % 12];
                        const v = (m[3] || '') === 'M' ? '' : (m[3] || '');
                        found.add(`${r}${v}`);
                    }
                }
            }
        }
    }
    return Array.from(found);
}

function renderChordVariantsSelector() {
    if (!el.chordVariantsSection || !el.chordVariantsList) return;
    const baseTranspose = Number(el.inputBaseTranspose.value) || 0;
    const keys = extractCanonicalChordKeys(state.fullContent + '\n' + state.reducedContent, baseTranspose);
    const multiKeys = keys.filter((k) => {
        const entry = state.chordsDb[k];
        return entry && Array.isArray(entry.diagrams) && entry.diagrams.length > 1;
    });

    if (multiKeys.length === 0) {
        el.chordVariantsSection.classList.add('hidden');
        el.chordVariantsList.innerHTML = '';
        return;
    }

    el.chordVariantsSection.classList.remove('hidden');
    el.chordVariantsList.innerHTML = '';
    for (const k of multiKeys) {
        const entry = state.chordsDb[k];
        const row = document.createElement('div');
        row.style.cssText = 'display:flex; align-items:center; justify-content:space-between; gap:6px; margin-bottom:6px;';
        const lbl = document.createElement('span');
        lbl.style.cssText = 'font-size:0.8rem; font-weight:700; min-width:52px;';
        const v = entry.variation === 'M' ? '' : (entry.variation || '');
        lbl.textContent = `${entry.base || k}${v}${entry.bass ? '/' + entry.bass : ''}`;

        const sel = document.createElement('select');
        sel.style.cssText = 'flex:1; padding:4px 6px; font-size:0.78rem;';
        const prim = entry.diagrams.find((d) => d.primary) || entry.diagrams[0];
        const optDef = document.createElement('option');
        optDef.value = '';
        optDef.textContent = `Por defecto (${prim.label || 'Principal'})`;
        sel.appendChild(optDef);

        for (const d of entry.diagrams) {
            const opt = document.createElement('option');
            opt.value = d.id;
            opt.textContent = `${d.label || d.id}${d.primary ? ' ★' : ''}`;
            sel.appendChild(opt);
        }
        sel.value = state.chordVariants[k] || '';
        sel.addEventListener('change', () => {
            if (sel.value) state.chordVariants[k] = sel.value;
            else delete state.chordVariants[k];
        });

        row.appendChild(lbl);
        row.appendChild(sel);
        el.chordVariantsList.appendChild(row);
    }
}

async function loadChordsDbForEditor() {
    try {
        const data = await api('/api/chords');
        state.chordsDb = data.chords || {};
        renderChordVariantsSelector();
    } catch { /* silencioso */ }
}

// --- SAVE, DELETE, REGENERATE ---

el.btnSave.addEventListener('click', async () => {
    syncActiveContentToState();
    const title = el.inputTitle.value.trim();
    const author = el.inputAuthor.value.trim();
    const tone = el.inputTone.value.trim();
    const section = el.inputSection.value;
    const capo = el.inputCapo.value;
    const baseTranspose = Number(el.inputBaseTranspose.value) || 0;
    const order = el.inputOrder.value.trim();
    const tags = Array.from(state.selectedTags);
    const content = state.fullContent;
    const reducedContent = state.reducedContent.trim() ? state.reducedContent : null;

    if (!title) {
        showToast('Escribe un título para la canción.', 'warn');
        el.inputTitle.focus();
        return;
    }
    if (!content.trim()) {
        showToast('La letra completa de la canción está vacía.', 'warn');
        switchLyricsVersion('full');
        el.inputContent.focus();
        return;
    }

    el.btnSave.disabled = true;
    setButtonLabel(el.btnSave, 'Guardando...');

    try {
        const wasEditing = Boolean(state.editing);
        const res = await api('/api/save', {
            method: 'POST',
            body: JSON.stringify({
                title,
                author,
                tone,
                section,
                capo,
                baseTranspose,
                order,
                tags,
                content,
                reducedContent,
                defaultWebVersion: el.inputDefaultWeb ? el.inputDefaultWeb.value : 'full',
                defaultCantoralVersion: el.inputDefaultCantoral ? el.inputDefaultCantoral.value : 'reduced',
                chordVariants: state.chordVariants,
                originalSection: state.editing ? state.editing.section : null,
                originalFilename: state.editing ? state.editing.filename : null,
            }),
        });

        state.editing = { section: res.section, filename: res.filename, base: res.base };
        state.lastActionSummary = `${wasEditing ? 'Editar' : 'Añadir'} canción: ${res.title}`;

        el.modePill.textContent = 'Editando';
        el.modePill.className = 'pill pill-edit';
        el.editingFilename.textContent = `${res.section}/${res.filename}`;
        el.btnDelete.classList.remove('hidden');

        if (res.htmlUrl) {
            el.btnOpenSong.href = res.htmlUrl;
            el.btnOpenSong.classList.remove('hidden');
        } else {
            el.btnOpenSong.classList.add('hidden');
        }

        showToast(res.message, 'success');
        markClean();
        await Promise.all([loadSongs(), loadChordsDbForEditor(), refreshGitBadge()]);
        updatePreview();
    } catch (err) {
        showToast(err.message, 'error', 5000);
    } finally {
        setButtonLabel(el.btnSave, 'Guardar');
        updateEditorMetrics();
    }
});

el.btnDelete.addEventListener('click', async () => {
    if (!state.editing) return;
    const { section, filename } = state.editing;
    if (!confirm(`¿Seguro que quieres eliminar "${filename}" de la sección "${section}"?\n\nEsta acción borrará el .dat y el .html generado.`)) {
        return;
    }

    try {
        const deletedTitle = el.inputTitle.value.trim() || filename;
        const res = await api('/api/song', {
            method: 'DELETE',
            body: JSON.stringify({ section, filename }),
        });
        state.lastActionSummary = `Eliminar canción: ${deletedTitle}`;
        showToast(res.message, 'success');
        await Promise.all([loadSongs(), loadChordsDbForEditor(), refreshGitBadge()]);
        setModeNew();
    } catch (err) {
        showToast(err.message, 'error', 5000);
    }
});

el.btnRegenerateAll.addEventListener('click', async () => {
    if (!confirm('¿Regenerar el HTML de todas las canciones e índice completo? Puede tardar unos segundos.')) {
        return;
    }
    el.btnRegenerateAll.disabled = true;
    setButtonLabel(el.btnRegenerateAll, 'Regenerando...');
    try {
        const res = await api('/api/regenerate-all', { method: 'POST' });
        showToast(res.output || 'Web regenerada correctamente.', 'success', 5000);
        await refreshGitBadge();
    } catch (err) {
        showToast(err.message, 'error', 5000);
    } finally {
        el.btnRegenerateAll.disabled = false;
        setButtonLabel(el.btnRegenerateAll, 'Regenerar web');
    }
});

// --- GITHUB SYNC MODAL ---

async function refreshGitBadge() {
    try {
        const data = await api('/api/git/status');
        if (data.count > 0) {
            el.gitBadge.textContent = data.count;
            el.gitBadge.classList.remove('hidden');
        } else {
            el.gitBadge.classList.add('hidden');
        }
        return data;
    } catch {
        return null;
    }
}

async function openGitModal() {
    el.gitOutput.classList.add('hidden');
    el.gitOutput.textContent = '';
    el.gitFilesList.textContent = 'Consultando estado de Git...';
    el.gitModal.classList.remove('hidden');

    const data = await refreshGitBadge();
    if (!data) {
        el.gitFilesList.textContent = 'No se pudo consultar Git.';
        el.btnConfirmPush.disabled = true;
        return;
    }

    el.gitBranch.textContent = data.branch || '(desconocida)';
    el.gitCount.textContent = data.count;
    el.gitFilesList.textContent = data.count > 0
        ? data.files.join('\n')
        : 'No hay cambios pendientes para subir.';

    el.btnConfirmPush.disabled = data.count === 0;
    if (!el.gitCommitMsg.value.trim()) {
        el.gitCommitMsg.value = state.lastActionSummary || 'Actualizar canciones';
    }
}

// Tras una comprobación fallida, el siguiente intento sube sin comprobar, salvo que se cierre la ventana
let mustForcePush = false;

function closeGitModal() {
    el.gitModal.classList.add('hidden');
    mustForcePush = false;
    if (!el.btnConfirmPush.disabled) setButtonLabel(el.btnConfirmPush, 'Confirmar y subir');
}

el.btnOpenGit.addEventListener('click', openGitModal);
el.btnCloseGit.addEventListener('click', closeGitModal);
el.btnCancelGit.addEventListener('click', closeGitModal);
el.gitModal.addEventListener('click', (e) => {
    if (e.target === el.gitModal) closeGitModal();
});

el.btnConfirmPush.addEventListener('click', async () => {
    const message = el.gitCommitMsg.value.trim() || 'Actualizar canciones';
    const force = mustForcePush;
    mustForcePush = false;
    el.btnConfirmPush.disabled = true;
    setButtonLabel(el.btnConfirmPush, force ? 'Subiendo a GitHub...' : 'Comprobando y subiendo...');
    el.gitOutput.classList.remove('hidden');
    el.gitOutput.textContent = force ? 'Subiendo a GitHub...' : 'Comprobando que todo funciona antes de subir. Tarda menos de un minuto...';

    try {
        const res = await api('/api/git/push', {
            method: 'POST',
            body: JSON.stringify({ message, force }),
        });
        el.gitOutput.textContent = res.output || res.message;
        showToast(res.message, 'success', 4500);
        el.gitCommitMsg.value = '';
        state.lastActionSummary = '';
        await refreshGitBadge();
    } catch (err) {
        mustForcePush = Boolean(err.report);
        el.gitOutput.textContent = err.report ? `${err.message}\n\n${err.report}` : `Error:\n${err.message}`;
        showToast(err.report ? err.message : 'Error al subir a GitHub. Revisa el detalle en la ventana.', 'error', 5000);
    } finally {
        setButtonLabel(el.btnConfirmPush, mustForcePush ? 'Subir igualmente' : 'Confirmar y subir');
        const data = await refreshGitBadge();
        el.btnConfirmPush.disabled = !data || data.count === 0;
    }
});

// --- INIT ---

async function loadSections() {
    const data = await api('/api/sections');
    state.sections = data.sections;
    state.defaultTags = data.defaultTags || [];
    renderTagChips();

    el.inputSection.innerHTML = '';
    el.sectionFilter.innerHTML = '<option value="">Todas las secciones</option>';

    for (const sec of state.sections) {
        const opt1 = document.createElement('option');
        opt1.value = sec.id;
        opt1.textContent = sec.label;
        el.inputSection.appendChild(opt1);

        const opt2 = document.createElement('option');
        opt2.value = sec.id;
        opt2.textContent = sec.label;
        el.sectionFilter.appendChild(opt2);
    }
}

async function loadSongs() {
    const data = await api('/api/songs');
    state.songs = data.songs;
    renderSongList();
}

const LAYOUT_STORAGE_KEY = 'sf_editor_layout_v1';
const LAYOUT_DEFAULTS = {
    sidebar: 248,
    meta: 272,
    preview: 400,
    sidebarCollapsed: false,
};
const LAYOUT_LIMITS = {
    sidebar: { min: 180, max: 460 },
    meta: { min: 210, max: 460 },
    preview: { min: 260, max: 720 },
    lyricsMin: 280,
};

function initResizableLayout() {
    const sidebar = document.getElementById('panel-sidebar');
    const meta = document.getElementById('panel-meta');
    const lyrics = document.getElementById('panel-lyrics');
    const preview = document.getElementById('panel-preview');
    const toggleBtn = document.getElementById('btn-toggle-sidebar');
    const splitter1 = document.getElementById('splitter-1');
    const splitter2 = document.getElementById('splitter-2');
    const splitter3 = document.getElementById('splitter-3');
    if (!sidebar || !meta || !lyrics || !preview) return;

    let layout = { ...LAYOUT_DEFAULTS };
    try {
        const saved = JSON.parse(localStorage.getItem(LAYOUT_STORAGE_KEY) || 'null');
        if (saved && typeof saved === 'object') {
            layout = { ...LAYOUT_DEFAULTS, ...saved };
        }
    } catch {
        // ignorar JSON corrupto
    }

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    function saveLayout() {
        try {
            localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
        } catch {
            // ignorar cuota
        }
    }

    function applyLayout() {
        sidebar.style.flexBasis = `${layout.sidebar}px`;
        meta.style.flexBasis = `${layout.meta}px`;
        preview.style.flexBasis = `${layout.preview}px`;

        sidebar.classList.toggle('collapsed', !!layout.sidebarCollapsed);
        if (splitter1) splitter1.classList.toggle('hidden', !!layout.sidebarCollapsed);
        if (toggleBtn) {
            toggleBtn.classList.toggle('active', !layout.sidebarCollapsed);
            toggleBtn.setAttribute('aria-pressed', String(!layout.sidebarCollapsed));
        }
    }

    if (toggleBtn) {
        toggleBtn.addEventListener('click', () => {
            layout.sidebarCollapsed = !layout.sidebarCollapsed;
            applyLayout();
            saveLayout();
        });
    }

    function bindSplitter(splitterEl, targetKey, direction) {
        if (!splitterEl) return;
        const targetMap = { sidebar, meta, preview };
        const targetEl = targetMap[targetKey];

        splitterEl.addEventListener('pointerdown', (ev) => {
            if (ev.button !== 0) return;
            ev.preventDefault();
            splitterEl.setPointerCapture(ev.pointerId);
            splitterEl.classList.add('dragging');
            document.body.classList.add('resizing-panels');

            const startX = ev.clientX;
            const startWidth = targetEl.getBoundingClientRect().width;
            const startLyricsWidth = lyrics.getBoundingClientRect().width;
            const limits = LAYOUT_LIMITS[targetKey];

            function onMove(moveEv) {
                const dx = (moveEv.clientX - startX) * direction;
                // No dejar que el editor de letra baje de su ancho mínimo
                const maxAllowedByLyrics = startWidth + (startLyricsWidth - LAYOUT_LIMITS.lyricsMin);
                const effectiveMax = Math.max(limits.min, Math.min(limits.max, maxAllowedByLyrics));
                layout[targetKey] = Math.round(clamp(startWidth + dx, limits.min, effectiveMax));
                targetEl.style.flexBasis = `${layout[targetKey]}px`;
            }

            function onUp() {
                splitterEl.classList.remove('dragging');
                document.body.classList.remove('resizing-panels');
                splitterEl.removeEventListener('pointermove', onMove);
                splitterEl.removeEventListener('pointerup', onUp);
                splitterEl.removeEventListener('pointercancel', onUp);
                saveLayout();
            }

            splitterEl.addEventListener('pointermove', onMove);
            splitterEl.addEventListener('pointerup', onUp);
            splitterEl.addEventListener('pointercancel', onUp);
        });

        splitterEl.addEventListener('dblclick', () => {
            layout[targetKey] = LAYOUT_DEFAULTS[targetKey];
            applyLayout();
            saveLayout();
        });
    }

    bindSplitter(splitter1, 'sidebar', 1);
    bindSplitter(splitter2, 'meta', 1);
    bindSplitter(splitter3, 'preview', -1);

    applyLayout();
}

async function init() {
    initResizableLayout();
    try {
        await loadSections();
        await Promise.all([loadSongs(), loadChordsDbForEditor(), refreshGitBadge()]);
        updateEditorMetrics();
        updatePreview();
        markClean();
    } catch (err) {
        showToast(`Error al iniciar el panel: ${err.message}`, 'error', 6000);
    }
}

init();

