'use strict';

// Referencias a canciones dentro de los bloques de texto: sale su número, «(Or. 12)», y se corrige solo al cambiar el
// cantoral (songRef() y relabelRefs() en estructura-cantoral.mjs). Y enlaces a páginas y correos (textLink()). En el
// panel se ven como fichas (campo-texto.js)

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

/** Pone un texto en un elemento de la página, con sus referencias en negrita y sus enlaces. */
function renderText(node, text) {
    const span = (className, content) => {
        const el = document.createElement('span');
        el.className = className;
        el.append(...content);
        return el;
    };
    // Un guion delante de una cifra no parte el renglón («13,4-7»), como en LaTeX
    const words = (written) => written.split(/(-\d)/).filter(Boolean).map((piece) => (/^-\d$/.test(piece) ? span('wy-unbroken', [piece]) : piece));
    const build = (part) => {
        if (part.text !== undefined) return words(part.text);
        if (!part.href) return [span('wy-ref', [`(${part.label})`])];
        const link = span('wy-link', structure.linkWords(part.label).flatMap(({ text: word, pieces }) => (
            word ? words(word) : pieces.flatMap((piece) => [span('wy-unbroken', [piece]), document.createElement('wbr')]).slice(0, -1))));
        link.dataset.href = part.href;
        link.title = structure.shownAddress(part.href);
        return [link];
    };
    node.replaceChildren(...structure.textParts(text).flatMap((part) => {
        if (!part.style) return build(part);
        const run = span('wy-run', build(part));
        styleRun(run, part.style);
        return run;
    }));
}

const plainText = (text) => structure.textParts(text).map((part) => part.text ?? (part.href ? part.label : `(${part.label})`)).join('');

/** Busca una canción y la escribe donde está el cursor: el título y su número. */
function askRef(isFromKey = false) {
    const line = state.selectedLineIdx;
    if (!structure.parseTextLine(state.lines[line])) return;
    const [start, to] = fieldSelection();
    const from = isFromKey ? start - 1 : start; // la @ con la que se ha pedido se quita
    openJumpModal((song) => {
        if (state.selectedLineIdx !== line) return;
        const slug = songSlugAt(song.lineIdx);
        const target = refTargets().get(slug);
        el.textContent.focus();
        if (target) writeInField(structure.songRef({ slug, ...target, name: song.title }), from, to);
    });
}

let linkAsk = null; // { line, from, to } mientras se pregunta por un enlace; con `song` ({ slug, uid, label, title }), por una canción

/** Pregunta la dirección y el texto de un enlace: uno nuevo, con lo que haya elegido, o el que hay entre `from` y `to`. */
function askLink(token = null, [from, to] = fieldSelection()) {
    if (!structure.parseTextLine(state.lines[state.selectedLineIdx])) return;
    linkAsk = { line: state.selectedLineIdx, from, to };
    const chosen = plainText(fieldSlice(from, to)).replace(/\s+/g, ' ').trim();
    const own = token ? token.href : structure.linkAddress(chosen);
    el.linkAddress.value = own && structure.shownAddress(own);
    if (/^http:/.test(own)) el.linkAddress.value = own;
    el.linkLabel.value = token ? token.label : chosen;
    el.linkTitle.textContent = token ? 'Enlace' : 'Poner un enlace';
    el.btnRemoveLink.classList.toggle('hidden', !token);
    showLinkModal(el.linkAddress);
}

function showLinkModal(first) {
    const isSong = Boolean(linkAsk.song);
    el.linkAddressField.classList.toggle('hidden', isSong);
    el.linkSongField.classList.toggle('hidden', !isSong);
    el.btnRemoveLink.textContent = isSong ? 'Quitar número' : 'Quitar enlace';
    el.linkLabel.placeholder = isSong ? 'Si lo dejas vacío, solo el número' : 'Si lo dejas vacío, la dirección';
    el.linkError.classList.add('hidden');
    el.linkModal.classList.remove('hidden');
    setTimeout(() => first.focus(), 20);
}

/** Cambia la canción que hay entre `from` y `to` en el campo, o lo que se lee delante de su número. */
function askSongText({ slug, name }, [from, to]) {
    const line = state.selectedLineIdx;
    if (!structure.parseTextLine(state.lines[line])) return;
    const song = { slug, uid: '', label: '', title: slug, ...refTargets().get(slug) };
    linkAsk = { line, from, to, song };
    el.linkTitle.textContent = 'Canción';
    el.linkSong.textContent = song.title + (song.label && ` (${song.label})`);
    el.linkLabel.value = name;
    el.btnRemoveLink.classList.remove('hidden');
    showLinkModal(el.linkLabel);
}

/** Busca otra canción para la que se está cambiando; el texto se conserva si no era su título. */
function changeAskedSong() {
    const { line, from, to, song } = linkAsk;
    const written = el.linkLabel.value.trim();
    closeLink();
    openJumpModal((picked) => {
        const slug = songSlugAt(picked.lineIdx);
        if (state.selectedLineIdx !== line || !refTargets().has(slug)) return;
        askSongText({ slug, name: written === song.title ? picked.title : written }, [from, to]);
    });
}

function closeLink() {
    if (!linkAsk) return;
    linkAsk = null;
    el.linkModal.classList.add('hidden');
}

/** Escribe el enlace; con `isRemoved`, deja solo su texto. */
function applyLink(isRemoved = false) {
    if (!linkAsk) return;
    const { line, from, to, song } = linkAsk;
    const label = el.linkLabel.value;
    const address = structure.linkAddress(el.linkAddress.value);
    if (!isRemoved && !song && !address) {
        el.linkError.classList.remove('hidden');
        el.linkAddress.focus();
        return;
    }
    closeLink();
    if (state.selectedLineIdx !== line) return;
    el.textContent.focus();
    if (song && !isRemoved) writeInField(structure.songRef({ ...song, name: label }), from, to);
    else writeInField(isRemoved ? label : structure.textLink(address, label || el.linkAddress.value.trim()), from, to);
}

/** Id de la canción cuyo título está en una línea. */
const songSlugAt = (line) => state.lines[line - 1]?.match(/^% \[sf:song:([^\]]+)\]/)?.[1];

/** En los cantorales de antes el título iba escrito delante de la referencia: pasa a ser parte de ella. En la página no cambia nada. */
function adoptRefTitles() {
    if (!state.lines.some((line) => line.includes('{song:'))) return;
    const targets = refTargets();
    state.lines.forEach((line, i) => {
        const block = line.includes('{song:') ? structure.parseTextLine(line) : null;
        if (!block) return;
        const tokens = structure.textTokens(block.text);
        tokens.forEach((token, at) => {
            const title = token.slug && !token.name && targets.get(token.slug)?.title.replace(/[{}]/g, '');
            const before = tokens[at - 1];
            if (!title || !before?.text?.endsWith(`${title} `)) return;
            before.raw = before.raw.slice(0, -title.length - 1);
            token.raw = structure.songRef({ ...token, name: title });
        });
        const text = tokens.map(({ raw }) => raw).join('');
        if (text !== block.text) state.lines[i] = structure.buildTextLine({ ...block, text });
    });
}

/** Los textos que hay, cada uno con el ancho de su columna. */
const textsInPlace = () => state.lines.flatMap((line, at) => (structure.parseTextLine(line) ? [{ line, at, key: `${columnWidthAt(at)}|${line}` }] : []));

/**
 * Al rehacer el cantoral, los textos que ya no son como estaban (`before`: sus claves) crecen si no caben: los nombres y
 * números de las canciones pueden ser más largos, y la columna más estrecha. Devuelve si ha cambiado alguno.
 */
function growTexts(before) {
    let isChanged = false;
    for (const { line, at, key } of textsInPlace()) {
        if (before.has(key)) continue;
        const block = structure.parseTextLine(line);
        const fit = Math.min(TEXT_MAX_MM, textFitHeight(block, columnWidthAt(at)));
        if (fit <= block.h + 0.05) continue;
        state.lines[at] = structure.buildTextLine({ ...block, h: fit });
        isChanged = true;
    }
    return isChanged;
}

el.btnTextRef.addEventListener('click', () => askRef());
el.btnTextLink.addEventListener('click', () => askLink());
el.btnCloseLink.addEventListener('click', closeLink);
el.btnCancelLink.addEventListener('click', closeLink);
el.linkSong.addEventListener('click', changeAskedSong);
el.btnRemoveLink.addEventListener('click', () => applyLink(true));
el.linkAddress.addEventListener('input', () => el.linkError.classList.add('hidden'));
el.linkForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    applyLink();
});
el.linkModal.addEventListener('mousedown', (ev) => { if (ev.target === el.linkModal) closeLink(); });
