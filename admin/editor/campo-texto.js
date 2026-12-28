'use strict';

// El campo donde se escribe un bloque de texto. Las referencias a canciones y los enlaces se ven como fichas, que se
// borran o se copian enteras, y cada parte con su letra. `el.textContent.value` es el texto tal como se guarda, con todas sus
// marcas; las posiciones se cuentan sobre fieldText(), que no lleva las de aspecto

const RAW_TYPE = 'application/x-sf-texto'; // para copiar fichas de un bloque a otro
let fieldAt = [0, 0]; // última selección, en letras de fieldText()
let fieldPast = []; // para Ctrl+Z dentro del campo: { value, at }
let fieldFuture = [];
let isTypingOn = false; // las letras seguidas se deshacen juntas, y el recorrido de un deslizador también

const readField = (node) => Array.from(node.childNodes, (child) => (
    child.nodeType === Node.TEXT_NODE ? child.data : child.dataset?.raw ?? readField(child))).join('');
const fieldText = () => readField(el.textContent);

/** Lo que hay en el campo, en tramos del mismo aspecto: [{ text, key }]. */
const fieldRuns = () => Array.from(el.textContent.childNodes, (child) => (
    child.nodeType === Node.TEXT_NODE ? { text: child.data, key: '' } : { text: child.dataset.raw ?? readField(child), key: child.dataset.style || '' }));

function sliceRuns(runs, from, to = Infinity) {
    let at = 0;
    return runs.map(({ text, key }) => {
        const part = text.slice(Math.max(0, from - at), Math.max(0, to - at));
        at += text.length;
        return { text: part, key };
    }).filter(({ text }) => text);
}

const fieldSlice = (from, to) => structure.joinRuns(sliceRuns(fieldRuns(), from, to));

function buildChip(token) {
    const chip = document.createElement('span');
    const isMissing = token.slug ? !token.label : !token.href;
    chip.className = `wy-chip ${token.slug ? 'is-song' : 'is-link'}${isMissing ? ' is-missing' : ''}`;
    chip.contentEditable = 'false';
    chip.dataset.raw = token.raw;
    const icon = document.createElement('i');
    icon.className = `ico ${token.slug ? 'i-music' : 'i-link'}`;
    icon.setAttribute('aria-hidden', 'true');
    const title = token.slug && (refTargets().get(token.slug)?.title || token.slug);
    chip.append(icon, token.name || title || token.label);
    if (token.slug) chip.title = `${isMissing ? 'Esta canción no está en el cantoral: su número no sale' : `«${title}». Se lee: ${plainText(token.raw)}`}\nPulsa para cambiarla`;
    else chip.title = isMissing ? 'La dirección no vale. Pulsa para cambiarla' : `${structure.shownAddress(token.href)}\nPulsa para cambiarlo`;
    return chip;
}

function drawField(value) {
    // El <br> del final no cuenta: hace falta para que el cursor pueda ir a un último renglón vacío o detrás de una ficha
    el.textContent.replaceChildren(...structure.textRuns(value).flatMap(({ text, key, style }) => {
        const nodes = structure.textTokens(text).map((token) => token.text ?? buildChip(token));
        if (!key) return nodes;
        const run = document.createElement('span');
        run.dataset.style = key;
        run.append(...nodes);
        const { size, ...rest } = style;
        styleRun(run, rest);
        const block = size && structure.parseTextLine(state.lines[state.selectedLineIdx]);
        if (block) run.style.fontSize = `${Math.min(1.8, Math.max(0.7, size / block.size)).toFixed(2)}em`; // para distinguirla basta con una idea
        return run;
    }), document.createElement('br'));
    el.textContent.classList.toggle('is-empty', !value);
}

/** Letras que hay antes de un punto del campo. */
function fieldOffset(node, offset) {
    const range = document.createRange();
    range.setStart(el.textContent, 0);
    range.setEnd(node, offset);
    return readField(range.cloneContents()).length;
}

/** Dónde está el cursor o lo elegido: [desde, hasta]. Si se está en otro sitio, lo último que hubo. */
function fieldSelection() {
    const selection = getSelection();
    const range = selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    if (range && el.textContent.contains(range.startContainer) && el.textContent.contains(range.endContainer)) {
        fieldAt = [fieldOffset(range.startContainer, range.startOffset), fieldOffset(range.endContainer, range.endOffset)];
    }
    const { length } = fieldText();
    return fieldAt.map((at) => Math.min(at, length));
}

/** Punto del campo ([nodo, posición]) que tiene delante esas letras. */
function fieldPoint(at) {
    const field = el.textContent;
    let left = at;
    for (const child of Array.from(field.childNodes).flatMap((node) => (node.dataset?.style ? Array.from(node.childNodes) : node))) {
        const isText = child.nodeType === Node.TEXT_NODE;
        const { length } = isText ? child.data : child.dataset.raw || '';
        if (isText && left <= length) return [child, left];
        if (left < Math.max(1, length)) return [child.parentNode, Array.from(child.parentNode.childNodes).indexOf(child)];
        left -= length;
    }
    return [field, Math.max(0, field.childNodes.length - 1)];
}

function selectInField(from, to = from) {
    getSelection().setBaseAndExtent(...fieldPoint(from), ...fieldPoint(to));
    fieldAt = [from, to];
}

/** Guarda cómo está el campo antes de un cambio. */
function rememberField(isTypingNow = false) {
    if (!isTypingNow || isTypingNow !== isTypingOn) fieldPast.push({ value: el.textContent.value, at: fieldSelection() });
    if (fieldPast.length > 200) fieldPast.shift();
    fieldFuture = [];
    isTypingOn = isTypingNow;
}

const changedField = () => el.textContent.dispatchEvent(new Event('input', { bubbles: true }));

function setField(value, from, to = from) {
    drawField(value);
    selectInField(from, to);
    const row = getSelection().getRangeAt(0).getBoundingClientRect();
    const box = el.textContent.getBoundingClientRect();
    if (row.height > 0 && row.bottom > box.bottom) el.textContent.scrollTop += row.bottom - box.bottom + 6;
    else if (row.height === 0 && from === fieldText().length) el.textContent.scrollTop = el.textContent.scrollHeight;
    changedField();
}

/** Escribe en el campo en lugar de lo que hay entre dos puntos; sin decirlos, de lo elegido. */
function writeInField(text, from = fieldSelection()[0], to = fieldSelection()[1]) {
    const runs = fieldRuns();
    const [before, after] = [sliceRuns(runs, 0, from), sliceRuns(runs, to)];
    let added = structure.textRuns(structure.cleanText(text));
    if (added.every(({ key }) => !key)) { // sin aspecto propio, sigue con el que había
        const key = (from === to ? before.at(-1) || after[0] : sliceRuns(runs, from, to)[0])?.key || '';
        added = added.map((run) => ({ ...run, key }));
    }
    const join = (middle) => structure.joinRuns([...before, ...middle, ...after]);
    if (join(added).length > structure.TEXT_BLOCK_MAX) {
        const room = structure.TEXT_BLOCK_MAX - join([]).length - 60; // sitio para una marca de aspecto
        const [{ text: plain, key }] = added;
        added = added.length > 1 || structure.textTokens(plain).some((token) => token.text === undefined) || room <= 0 ? [] : [{ text: plain.slice(0, room), key }];
        showToast(`Un texto no puede pasar de ${structure.TEXT_BLOCK_MAX} letras.`, 'error');
        if (added.length === 0) return;
    }
    if (added.length === 0 && from === to) return;
    rememberField();
    setField(join(added), from + added.reduce((sum, run) => sum + run.text.length, 0));
}

/** Aspecto de lo elegido en el campo ({ size, bold, italic, color }), o null si no hay nada elegido. */
function chosenStyle(block) {
    const [from, to] = fieldSelection();
    if (from === to) return null;
    const styles = structure.textRuns(fieldSlice(from, to)).map(({ style }) => ({ ...block, ...style }));
    const { size, color } = styles[0];
    return { size, color, bold: styles.every((style) => style.bold), italic: styles.every((style) => style.italic) };
}

/** Cambia el aspecto de lo elegido. Lo que queda igual que en su bloque no se apunta. */
function styleInField(changes, block) {
    const [from, to] = fieldSelection();
    const runs = fieldRuns();
    const same = { ...block, color: block.color || el.textColor.dataset.base };
    const next = structure.textRuns(structure.joinRuns(sliceRuns(runs, from, to))).map(({ text, style }) => {
        const own = { ...style };
        for (const [name, value] of Object.entries(changes)) {
            if (value === undefined) continue;
            own[name] = name === 'color' ? value || el.textColor.dataset.base : value ?? block[name];
            if (own[name] === same[name]) delete own[name];
        }
        return { text, key: structure.runStyleKey(own) };
    });
    const value = structure.joinRuns([...sliceRuns(runs, 0, from), ...next, ...sliceRuns(runs, to)]);
    if (value === el.textContent.value) {
        showTextStyle();
        return;
    }
    if (value.length > structure.TEXT_BLOCK_MAX) {
        showToast(`Un texto no puede pasar de ${structure.TEXT_BLOCK_MAX} letras.`, 'error');
        return;
    }
    rememberField(sizingWith && sizingWith !== el.textContent ? sizingWith : false);
    drawField(value);
    if (document.activeElement === el.textContent) selectInField(from, to);
    else fieldAt = [from, to]; // sin robar el cursor al control que se está usando
    showChosen();
    changedField();
}

/** Lo elegido se sigue viendo aunque se esté usando otro control del panel. */
function showChosen() {
    if (typeof Highlight === 'undefined') return;
    CSS.highlights.delete('wy-chosen');
    const [from, to] = fieldAt;
    if (from === to || document.activeElement === el.textContent) return;
    const range = document.createRange();
    range.setStart(...fieldPoint(from));
    range.setEnd(...fieldPoint(to));
    CSS.highlights.set('wy-chosen', new Highlight(range));
}

function undoInField(from, to) {
    const step = from.pop();
    if (!step) return;
    to.push({ value: el.textContent.value, at: fieldSelection() });
    isTypingOn = false;
    setField(step.value, ...step.at);
}

/** Lo que se borra con una tecla: lo elegido, la ficha de al lado o lo que diga el navegador (una letra, una palabra…). */
function deletedRange(ev) {
    const [from, to] = fieldSelection();
    if (from !== to) return [from, to];
    let at = 0;
    for (const { raw, text } of structure.textTokens(fieldText())) {
        if (text === undefined && ev.inputType.endsWith('Backward') && at + raw.length === from) return [at, from];
        if (text === undefined && ev.inputType.endsWith('Forward') && at === from) return [at, at + raw.length];
        at += raw.length;
    }
    const range = ev.getTargetRanges()[0];
    if (range && !range.collapsed) return [fieldOffset(range.startContainer, range.startOffset), fieldOffset(range.endContainer, range.endOffset)];
    return ev.inputType.endsWith('Forward') ? [from, Math.min(fieldText().length, from + 1)] : [Math.max(0, from - 1), from];
}

Object.defineProperty(el.textContent, 'value', {
    get: () => structure.joinRuns(fieldRuns()),
    set(value) {
        drawField(value);
        const { length } = fieldText();
        fieldAt = [length, length];
        if (document.activeElement === el.textContent) selectInField(length);
        showChosen();
        [fieldPast, fieldFuture, isTypingOn] = [[], [], false];
    },
});
el.textContent.append(document.createElement('br')); // vacío; `structure` aún no se ha cargado
el.textContent.classList.add('is-empty');

// Las letras las pone el navegador; lo demás (borrar, partir renglones, corregir…) se hace sobre `value`
el.textContent.addEventListener('beforeinput', (ev) => {
    const type = ev.inputType;
    if (ev.isComposing || type.includes('Composition')) {
        rememberField(true);
        return;
    }
    const [from, to] = fieldSelection();
    if (type === 'insertText' && from === to && el.textContent.value.length < structure.TEXT_BLOCK_MAX) {
        if (ev.data === ' ') isTypingOn = false;
        rememberField(true);
        return;
    }
    ev.preventDefault();
    if (type === 'insertParagraph' || type === 'insertLineBreak') writeInField('\n');
    else if (type.startsWith('insert')) {
        const text = ev.data ?? ev.dataTransfer?.getData('text/plain') ?? '';
        const range = ['insertReplacementText', 'insertFromDrop'].includes(type) && ev.getTargetRanges()[0];
        if (range) writeInField(text, fieldOffset(range.startContainer, range.startOffset), fieldOffset(range.endContainer, range.endOffset));
        else writeInField(text);
        if (text === '@') askRef(true); // en lugar de algo elegido
    } else if (type.startsWith('delete')) writeInField('', ...deletedRange(ev));
});
el.textContent.addEventListener('input', () => {
    const field = el.textContent;
    if (field.lastChild?.nodeName !== 'BR') field.append(document.createElement('br'));
    field.classList.toggle('is-empty', !field.value);
});
el.textContent.addEventListener('keydown', (ev) => {
    const key = ev.key.toLowerCase();
    if (!(ev.ctrlKey || ev.metaKey) || !['z', 'y'].includes(key)) return;
    ev.preventDefault();
    if (key === 'y' || ev.shiftKey) undoInField(fieldFuture, fieldPast);
    else undoInField(fieldPast, fieldFuture);
});
document.addEventListener('selectionchange', () => {
    if (document.activeElement !== el.textContent) return;
    showTextStyle();
});
for (const type of ['focus', 'blur']) el.textContent.addEventListener(type, showChosen);

for (const type of ['copy', 'cut']) {
    el.textContent.addEventListener(type, (ev) => {
        const [from, to] = fieldSelection();
        ev.preventDefault();
        if (from === to) return;
        const raw = fieldSlice(from, to);
        ev.clipboardData.setData('text/plain', plainText(raw));
        ev.clipboardData.setData(RAW_TYPE, raw);
        if (type === 'cut') writeInField('', from, to);
    });
}
el.textContent.addEventListener('paste', (ev) => {
    ev.preventDefault();
    const raw = ev.clipboardData.getData(RAW_TYPE);
    const targets = refTargets();
    const own = raw.replace(structure.REF_RE, (_, slug, uid, label, name) => structure.songRef({ slug, ...targets.get(slug), name })); // puede venir de otro cantoral
    writeInField(own || ev.clipboardData.getData('text/plain'));
});
el.textContent.addEventListener('dragstart', (ev) => ev.preventDefault());

el.textContent.addEventListener('click', (ev) => {
    const chip = ev.target.closest('.wy-chip');
    if (!chip) return;
    const from = fieldOffset(chip.parentNode, Array.from(chip.parentNode.childNodes).indexOf(chip));
    const range = [from, from + chip.dataset.raw.length];
    selectInField(...range);
    const [token] = structure.textTokens(chip.dataset.raw);
    if (token.slug) askSongText(token, range);
    else askLink(token, range);
});
