'use strict';

// Referencias a canciones dentro de los bloques de texto: sale su número, «(Or. 12)», y se corrige solo al cambiar el
// cantoral (songRef() y relabelRefs() en estructura-cantoral.mjs). Al escribir se ven entre llaves: {Or. 12}

/** Canciones del cantoral a las que se puede hacer referencia: Map id -> { uid, label, title }. */
function refTargets() {
    const { blocks } = structure.readBook(state.lines);
    const prefixes = structure.indexPrefixes(blocks);
    const prefixOf = new Map(blocks.flatMap((block, i) => block.songs.map((slug) => [slug, prefixes[i]])));
    const slugs = blocks.flatMap((block) => block.songs); // en el mismo orden que state.songs
    return new Map(state.songs.slice(0, slugs.length).map(({ uid, num, title }, i) => {
        const prefix = prefixOf.get(slugs[i]);
        return [slugs[i], { uid, label: prefix ? `${prefix} ${num}` : num, title }];
    }));
}

const shownRef = ({ slug, label }) => `{${label || slug}}`;

/** El texto de un bloque tal como se escribe en el panel. */
const showRefs = (text) => text.replace(structure.REF_RE, (_, slug, uid, label) => shownRef({ slug, label }));

/** Lo contrario: lo escrito en el panel, con las referencias que ya tenía el bloque y las que se puedan reconocer. */
function readRefs(value, before) {
    if (!value.includes('{')) return value;
    const known = new Map([...refTargets()].reverse().map(([slug, song]) => [`{${song.label}}`, structure.songRef({ slug, ...song })]));
    for (const [ref, slug, , label] of before.matchAll(structure.REF_RE)) known.set(shownRef({ slug, label }), ref);
    return value.replace(/\{[^{}]+\}/g, (shown) => known.get(shown) || shown);
}

/** Pone un texto en un elemento de la página, con sus referencias en negrita. */
function renderText(node, text) {
    node.replaceChildren(...structure.textParts(text).map((part) => {
        if (part.text !== undefined) return part.text;
        const ref = document.createElement('span');
        ref.className = 'wy-ref';
        ref.textContent = `(${part.label})`;
        return ref;
    }));
}

const plainText = (text) => structure.textParts(text).map((part) => part.text ?? `(${part.label})`).join('');

/** Busca una canción y la escribe donde está el cursor: el título, que se puede cambiar, y su número. */
function askRef(isFromKey = false) {
    const line = state.selectedLineIdx;
    if (!structure.parseTextLine(state.lines[line])) return;
    const field = el.textContent;
    const [from, to] = [field.selectionStart - (isFromKey ? 1 : 0), field.selectionEnd]; // la @ con la que se ha pedido se quita
    openJumpModal((song) => {
        if (state.selectedLineIdx !== line) return;
        const target = refTargets().get(songSlugAt(song.lineIdx));
        field.focus();
        if (!target) return;
        field.setRangeText(`${song.title} {${target.label}}`, from, to, 'end');
        field.dispatchEvent(new Event('input'));
    });
}

/** Id de la canción cuyo título está en una línea. */
const songSlugAt = (line) => state.lines[line - 1]?.match(/^% \[sf:song:([^\]]+)\]/)?.[1];

/** Un número más largo puede necesitar otro renglón: el bloque crece para que quepa. */
function growRefTexts() {
    state.lines.forEach((line, i) => {
        const block = line.includes('{song:') ? structure.parseTextLine(line) : null;
        if (!block) return;
        const fit = Math.min(TEXT_MAX_MM, textFitHeight(block, columnWidthAt(i)));
        if (fit > block.h + 0.05) state.lines[i] = structure.buildTextLine({ ...block, h: fit });
    });
}

el.btnTextRef.addEventListener('click', () => askRef());
