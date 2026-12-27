'use strict';

// Panel de la canción seleccionada

// Versión, tono y cejilla se guardan en la estructura del cantoral (estructura-cantoral.mjs) y la canción se vuelve a
// componer; dónde empieza y las marcas son líneas del documento, como las que se insertan a mano.

const SONG_FOLD_KEY = 'sf_cantoral_panel_cancion';
let songPanel = null; // { slug, song }: la canción del panel; song es su ficha en la biblioteca, si se ha encontrado
let isChangingSong = false;
let librarySongs = []; // las de la última vez, para pintar el panel sin esperar

/** Líneas de una canción: { mark, title, end }, y prevEnd, el final de la anterior (null si abre su apartado). */
function songRange(slug) {
    const mark = state.lines.indexOf(`% [sf:song:${slug}]`);
    const title = state.lines.findIndex((line, i) => i > mark && line.startsWith('\\cancion{'));
    const end = state.lines.findIndex((line, i) => i > title && isSongEnd(line));
    if (mark === -1 || title === -1 || end === -1) return null;
    let prevEnd = mark - 1;
    while (prevEnd >= 0 && !isSongEnd(state.lines[prevEnd]) && !/^% \[sf:block:|^\\begin\{document\}|^\\cabecera/.test(state.lines[prevEnd])) prevEnd--;
    return { mark, title, end, prevEnd: isSongEnd(state.lines[prevEnd]) ? prevEnd : null };
}

const isBreak = (line) => ['colbreak', 'pagebreak'].includes(getManualMarkerType(line));
/** Saltos, líneas en blanco y huecos quitados dentro de una canción; las imágenes no cuentan. */
const isSongTweak = (line) => isBreak(line) || getManualMarkerType(line) === 'blank' || Object.values(REMOVED_SPACE).includes(line.trim());

async function updateSongPanel(slug) {
    const range = slug ? songRange(slug) : null;
    el.songPanel.classList.toggle('hidden', !range);
    el.viewport.parentElement.classList.toggle('has-song-panel', Boolean(range));
    if (!range) {
        songPanel = null;
        return;
    }
    if (songPanel?.slug !== slug) {
        const panel = { slug, song: librarySongs.find((song) => song.slug === slug) };
        songPanel = panel;
        editorApi('library').then(({ sections }) => {
            librarySongs = sections.flatMap((s) => s.songs);
            panel.song = librarySongs.find((song) => song.slug === slug) || null;
        }).catch(() => { panel.song ||= null; }).then(() => { if (songPanel === panel) renderSongPanel(); });
    }
    renderSongPanel();
}

function renderSongPanel() {
    const { slug, song } = songPanel;
    const range = songRange(slug);
    if (!range) return;
    const args = readMacroArgs(state.lines[range.title], '\\cancion', 5) || [];
    el.songName.textContent = `${unescapeTex(args[1] || '')}. ${unescapeTex(args[2] || '')}`;
    el.songName.title = el.songName.textContent;

    const book = structure.readBook(state.lines);
    const version = song ? structure.songVersion(book, song) : null;
    el.songVersionField.classList.toggle('hidden', !version);
    for (const btn of el.songVersionField.querySelectorAll('[data-version]')) {
        btn.classList.toggle('active', btn.dataset.version === version);
        btn.setAttribute('aria-pressed', String(btn.dataset.version === version));
    }
    const tone = book.tones[slug] || 0;
    const capo = song ? book.capos[slug] ?? song.capo : 0;
    const chord = state.lines.slice(range.title, range.end).join('\n').match(/\{\\chordfont ([^{}]+)\}/);
    el.songTone.textContent = tone > 0 ? `+${tone}` : String(tone).replace('-', '−');
    el.songFirstChord.textContent = chord ? `Primer acorde: ${unescapeTex(chord[1])}` : '';
    el.songCapo.textContent = capo ? `Traste ${capo}` : 'Sin';
    el.songCapoField.querySelector('[data-capo="-1"]').disabled = capo === 0;
    el.songCapoField.querySelector('[data-capo="1"]').disabled = capo === 11;
    for (const node of [el.songToneField, el.songCapoField]) node.classList.toggle('hidden', !song);
    el.btnResetSong.classList.toggle('hidden', !song || (!tone && book.capos[slug] === undefined && !book.versions[slug]));
    el.songMissing.classList.toggle('hidden', song !== null);
    el.songMissing.textContent = `Ya no está en ${isWeb ? 'la web' : 'este ordenador'}: no se puede cambiar su versión ni su tono.`;

    el.songStartField.classList.toggle('hidden', range.prevEnd === null); // la primera de un apartado ya estrena página
    const start = structure.withoutPages(state.lines.slice((range.prevEnd ?? range.mark) + 1, range.mark)).map(getManualMarkerType).find((type) => ['colbreak', 'pagebreak'].includes(type));
    el.songStart.value = start || 'flow';
    const tweaks = structure.withoutPages(state.lines.slice(range.mark, range.end + 1)).filter(isSongTweak).length;
    el.btnCleanSong.classList.toggle('hidden', tweaks === 0);
    el.btnCleanSong.querySelector('.btn-label').textContent = `Quitar ${tweaks === 1 ? 'su ajuste' : `sus ${tweaks} ajustes`}`;
    el.btnCleanSong.title = 'Quita los saltos y las líneas en blanco de dentro de la canción y recupera los huecos. Las imágenes se quedan';
}

/** Vuelve a marcar el título de una canción después de rehacer el documento. */
function selectSong(slug) {
    const range = songRange(slug);
    if (!range) return;
    state.selectedLineIdx = range.title;
    renderSpread();
    updateToolbar();
    showLine(range.title);
}

/** Cambia la estructura del cantoral con edit(book) y rehace el documento. Devuelve true si ha salido bien. */
async function changeBook(edit) {
    if (isChangingSong || state.isSaving) return false;
    isChangingSong = true;
    el.songPanel.classList.add('is-busy');
    const turn = practiceTurn;
    const { docId } = state;
    const isStale = () => turn !== practiceTurn || docId !== state.docId;
    try {
        const before = state.lines.join('\n');
        const book = structure.readBook(state.lines);
        edit(book);
        const { content } = await editorApi('restructure', { id: docId, content: upgradeLegacyLayoutTex(before), book });
        if (isStale()) return false;
        const lines = await prepareContent(content);
        if (isStale() || state.lines.join('\n') !== before) return false; // se ha tocado algo mientras tanto
        adoptLines(lines);
        return true;
    } catch (err) {
        if (!isStale()) showToast(err.message, 'error');
        return false;
    } finally {
        isChangingSong = false;
        el.songPanel.classList.remove('is-busy');
    }
}

async function changeSong(edit) {
    if (!songPanel?.song) return;
    const { slug, song } = songPanel;
    if (await changeBook((book) => edit(book, song))) selectSong(slug);
}

el.songVersionField.addEventListener('click', (ev) => {
    const wanted = ev.target.closest('[data-version]')?.dataset.version;
    if (!wanted || ev.target.closest('.active')) return;
    changeSong((book, song) => {
        delete book.versions[song.slug];
        if (structure.songVersion(book, song) !== wanted) book.versions[song.slug] = wanted;
    });
});
el.songToneField.addEventListener('click', (ev) => {
    const step = Number(ev.target.closest('[data-tone]')?.dataset.tone);
    if (step) changeSong((book, { slug }) => { book.tones[slug] = ((book.tones[slug] || 0) + step) % 12; }); // tras 11 vuelve al original
});
el.songCapoField.addEventListener('click', (ev) => {
    const step = Number(ev.target.closest('[data-capo]')?.dataset.capo);
    if (!step) return;
    changeSong((book, { slug, capo }) => {
        const next = (book.capos[slug] ?? capo) + step;
        if (next === capo) delete book.capos[slug];
        else book.capos[slug] = next;
    });
});
el.btnResetSong.addEventListener('click', () => changeSong((book, { slug }) => {
    for (const map of [book.versions, book.tones, book.capos]) delete map[slug];
}));
el.songStart.addEventListener('change', () => {
    const { slug } = songPanel;
    const { prevEnd, mark } = songRange(slug);
    pushUndo();
    const gap = state.lines.slice(prevEnd + 1, mark);
    const isFree = freePageMask(gap);
    const between = gap.filter((line, i) => isFree[i] || !isBreak(line));
    if (el.songStart.value !== 'flow') {
        // Detrás de lo que cuelgue de la canción anterior (imágenes, líneas en blanco, páginas añadidas)
        const at = between.findLastIndex((line) => getManualMarkerType(line) || structure.isPageEnd(line)) + 1;
        between.splice(at, 0, buildMarkerLine(el.songStart.value, prevEnd + 1));
    }
    state.lines.splice(prevEnd + 1, mark - prevEnd - 1, ...between);
    setDirty(true);
    repaginate(true);
    selectSong(slug);
});
el.btnCleanSong.addEventListener('click', () => {
    const { slug } = songPanel;
    const { mark, end } = songRange(slug);
    const original = Object.fromEntries(Object.entries(REMOVED_SPACE).map(([line, removed]) => [removed, line]));
    pushUndo();
    const range = state.lines.slice(mark, end + 1);
    const isFree = freePageMask(range);
    const lines = range.filter((line, i) => isFree[i] || !isSongTweak(line) || original[line.trim()]).map((line) => original[line.trim()] || line);
    state.lines.splice(mark, end - mark + 1, ...lines);
    setDirty(true);
    repaginate(true);
    selectSong(slug);
});
el.btnFindSong.addEventListener('click', () => openComposer());
el.btnRemoveSong.addEventListener('click', async () => {
    const { slug } = songPanel;
    const name = el.songName.textContent;
    const isRemoved = await changeBook((book) => {
        const block = book.blocks.find((b) => b.songs.includes(slug));
        block.songs = block.songs.filter((s) => s !== slug);
        if (block.sections.length > 0) block.skip.push(slug); // que «Actualizar letras» no la proponga como nueva
    });
    if (isRemoved) showToast(`«${name}» ya no está en el cantoral. Puedes deshacerlo con Ctrl+Z.`, 'ok');
});

function foldSongPanel(isFolded) {
    el.songFields.classList.toggle('hidden', isFolded);
    el.btnFoldSong.classList.toggle('is-open', !isFolded);
    el.btnFoldSong.setAttribute('aria-expanded', String(!isFolded));
    el.btnFoldSong.title = isFolded ? 'Ver los ajustes de la canción' : 'Plegar el panel';
}
// En una ventana estrecha taparía la página: empieza plegado
foldSongPanel((localStorage.getItem(SONG_FOLD_KEY) ?? String(window.innerWidth < 1200)) === 'true');
el.btnFoldSong.addEventListener('click', () => {
    const isFolded = !el.songFields.classList.contains('hidden');
    foldSongPanel(isFolded);
    localStorage.setItem(SONG_FOLD_KEY, String(isFolded));
});

/** Las marcas se activan desde el menú Ver, el botón del ojo o la tecla M; los tres van a la vez. */
function setShowMarkers(show) {
    state.showMarkers = show;
    el.chkShowMarkers.checked = show;
    el.btnMarkers.setAttribute('aria-pressed', String(show));
    el.btnMarkers.firstElementChild.className = `ico ${show ? 'i-eye' : 'i-eye-off'}`;
    el.btnMarkers.title = `${show ? 'Ocultar' : 'Mostrar'} marcas de edición (M)`;
    if (state.docId) renderSpread();
}

el.chkShowMarkers.addEventListener('change', () => setShowMarkers(el.chkShowMarkers.checked));
el.btnMarkers.addEventListener('click', () => setShowMarkers(!state.showMarkers));
