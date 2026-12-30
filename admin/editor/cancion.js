'use strict';

// Panel de la canción seleccionada

// Lo que se elige se guarda en la estructura del cantoral (estructura-cantoral.mjs) y la canción se vuelve a componer; las
// marcas y las uniones de los versos son líneas del documento, como lo que se inserta a mano.

const SONG_FOLD_KEY = 'sf_cantoral_panel_cancion';
let songPanel = null; // { slug, song }: la canción del panel; song es su ficha en la biblioteca, si se ha encontrado
let isChangingSong = false;
let pendingSize = null; // { slug, size, docId, turn, timer }: el tamaño elegido con los botones, mientras se siguen pulsando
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
    const hasChords = structure.hasChords(book, slug);
    setSwitch(el.songChordsField, hasChords);
    setSwitch(el.songVersionField, version === 'full');
    el.songVersionRow.classList.toggle('hidden', !version);
    const look = structure.songLook(book, slug);
    Object.assign(el.songSize, structure.SONG_SIZE);
    showSize(pendingSize?.slug === slug ? pendingSize.size : look.size);
    setSwitch(el.songColsField, look.cols === 2);
    setSwitch(el.songJoinField, Boolean(look.join));
    el.songJoinHelp.classList.toggle('hidden', !look.join || state.lines.slice(range.title, range.end).some((line) => structure.isJoined(line)));
    el.songMusic.classList.toggle('hidden', !song);
    const chosen = state.lines[state.selectedLineIdx];
    el.verseField.classList.toggle('hidden', !isVerse(chosen));
    el.btnJoinVerse.disabled = previousVerse(state.selectedLineIdx) === null;
    el.btnSplitVerse.disabled = !structure.isJoined(chosen);
    const tone = book.tones[slug] || 0;
    const capo = song ? book.capos[slug] ?? song.capo : 0;
    const chord = state.lines.slice(range.title, range.end).join('\n').match(/\{\\chordfont ([^{}]+)\}/);
    el.songTone.textContent = tone > 0 ? `+${tone}` : String(tone).replace('-', '−');
    el.songFirstChord.textContent = chord ? unescapeTex(chord[1]) : '';
    el.songFirstChord.title = 'Primer acorde';
    el.songCapo.textContent = capo ? `${capo}.º` : 'Sin';
    el.songCapoField.querySelector('[data-capo="-1"]').disabled = capo === 0;
    el.songCapoField.querySelector('[data-capo="1"]').disabled = capo === 11;
    el.songToneRow.classList.toggle('hidden', !song || !hasChords);
    el.btnResetSong.classList.toggle('hidden', !book.songLooks[slug] && !hasOwnJoints(range) && (!song || (!tone && book.capos[slug] === undefined && !book.versions[slug] && book.songChords[slug] === undefined)));
    el.songMissing.classList.toggle('hidden', song !== null);
    el.songMissing.textContent = `Ya no está en ${isWeb ? 'la web' : 'este ordenador'}: no se pueden cambiar su versión, su tono ni sus acordes.`;

    const tweaks = structure.withoutPages(state.lines.slice(range.mark, range.end + 1)).filter(isSongTweak).length;
    el.btnCleanSong.classList.toggle('hidden', tweaks === 0);
    el.btnCleanSong.querySelector('.btn-label').textContent = tweaks;
    el.btnCleanSong.title = `Quitar ${tweaks === 1 ? 'su ajuste' : `sus ${tweaks} ajustes`}: los saltos y las líneas en blanco de dentro de la canción, y los huecos quitados. Las imágenes se quedan`;
}

/** Mueve un interruptor (.ts en base.css): apagado o a la izquierda, encendido o a la derecha. */
function setSwitch(button, isOn) {
    button.classList.toggle('is-right', isOn);
    button.setAttribute('aria-checked', String(isOn));
}
/** Lo cambia al pulsarlo, sin esperar a que se rehaga la canción. Devuelve cómo queda. */
function flipSwitch(button) {
    const isOn = !button.classList.contains('is-right');
    setSwitch(button, isOn);
    return isOn;
}

function showSize(size) {
    el.songSize.value = size;
    el.songSizeField.querySelector('[data-size="-0.5"]').disabled = size <= structure.SONG_SIZE.min;
    el.songSizeField.querySelector('[data-size="0.5"]').disabled = size >= structure.SONG_SIZE.max;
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

const isVerse = (line) => /^\\l[ct]\{/.test(line || '');
/** Si una línea es el hueco entre dos estrofas, conservado o quitado. */
const isGap = (line) => ['\\estrofa', REMOVED_SPACE['\\estrofa']].includes(line?.trim());
/** Línea del verso que va encima de otro, con o sin un hueco entre ellos, y con el que se puede unir; o null. */
function previousVerse(at) {
    const between = state.lines[at - 1];
    const prev = between === structure?.APART || isGap(between) ? at - 2 : at - 1;
    return isVerse(state.lines[at]) && isVerse(state.lines[prev]) && structure.glueLines(state.lines[prev], state.lines[at]) ? prev : null;
}
/** Si el usuario ha unido o separado algún verso de una canción. */
const hasOwnJoints = ({ title, end }) => state.lines.slice(title, end).some((line) => line === structure.APART || line.includes(' {}{}') || line.includes('\u00a0{}{}'));
/** Sus versos como estaban antes de unirlos o separarlos a mano. */
function withoutOwnJoints(lines, slug) {
    const { title, end } = songRange(slug);
    return [...lines.slice(0, title), ...structure.separateVerses(lines.slice(title, end)).filter((line) => ![structure.GLUE, structure.APART].includes(line)), ...lines.slice(end)];
}

/** Pone un verso seguido del de encima, en la misma línea. */
function joinWithPrevious(at = state.selectedLineIdx) {
    const prev = previousVerse(at);
    if (prev === null) return;
    pushUndo();
    state.lines.splice(prev, at - prev + 1, structure.glueLines(state.lines[prev], state.lines[at], isGap(state.lines[at - 1])));
    state.selectedLineIdx = prev;
    setDirty(true);
    repaginate(true);
}

/** Separa los versos de una línea por su unión número `n`; sin ella, por la última. */
function separateLine(at, n = structure.separateVerses([state.lines[at] || '']).filter(isVerse).length - 2) {
    const cut = isVerse(state.lines[at]) ? structure.cutLine(state.lines[at], n) : null;
    if (!cut) return;
    pushUndo();
    // Con los versos de dos en dos, una marca impide que se vuelvan a juntar solos
    const slug = Object.keys(structure.readBook(state.lines).songLooks).find((s) => { const range = songRange(s); return range && at > range.title && at < range.end; });
    const isPaired = Boolean(slug) && structure.songLook(structure.readBook(state.lines), slug).join;
    if (isPaired && cut.length === 2) cut.splice(1, 0, structure.APART);
    state.lines.splice(at, 1, ...cut);
    state.selectedLineIdx = at + cut.length - 1;
    setDirty(true);
    repaginate(true);
}

/**
 * Cambia la estructura del cantoral con edit(book) y rehace el documento. prepare(líneas): un cambio previo en su texto.
 * Devuelve true si ha salido bien.
 */
async function changeBook(edit, prepare = (lines) => lines) {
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
        const { content } = await editorApi('restructure', { id: docId, content: upgradeLegacyLayoutTex(prepare(state.lines).join('\n')), book });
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
    if (!songPanel?.song) return false;
    const { slug, song } = songPanel;
    const isDone = await changeBook((book) => edit(book, song));
    if (isDone) selectSong(slug);
    else if (songPanel) renderSongPanel(); // los interruptores ya se habían movido
    return isDone;
}

/** Cambia el tamaño, las columnas o los versos por línea ({ size }, { cols } o { join }); lo que coincide con lo de su apartado no se guarda. */
async function changeLook(change, slug = songPanel.slug) {
    const chosen = songPanel?.slug; // otra, si se ha cambiado de canción justo después de pulsar un botón
    const isDone = await changeBook((book) => {
        const own = { ...book.songLooks[slug], ...change };
        delete book.songLooks[slug];
        const usual = structure.songLook(book, slug);
        const kept = Object.entries(own).filter(([key, value]) => value !== usual[key]);
        if (kept.length > 0) book.songLooks[slug] = Object.fromEntries(kept);
    }, 'join' in change ? (lines) => withoutOwnJoints(lines, slug) : undefined);
    if (!isDone) {
        if (songPanel) renderSongPanel();
        return;
    }
    if (chosen) selectSong(chosen);
}

/** Aplica el tamaño elegido con los botones cuando se dejan de pulsar: rehacer la canción a cada paso los frenaría. */
function applyPendingSize() {
    if (isChangingSong || state.isSaving) {
        pendingSize.timer = setTimeout(applyPendingSize, 200);
        return;
    }
    const { slug, size, docId, turn } = pendingSize;
    pendingSize = null;
    if (docId === state.docId && turn === practiceTurn && songRange(slug)) changeLook({ size }, slug);
}

el.songVersionField.addEventListener('click', () => {
    const wanted = flipSwitch(el.songVersionField) ? 'full' : 'short';
    changeSong((book, song) => {
        delete book.versions[song.slug];
        if (structure.songVersion(book, song) !== wanted) book.versions[song.slug] = wanted;
    });
});
el.songChordsField.addEventListener('click', () => {
    const wanted = flipSwitch(el.songChordsField);
    changeSong((book, { slug }) => {
        delete book.songChords[slug];
        if (structure.hasChords(book, slug) !== wanted) book.songChords[slug] = wanted;
    });
});
el.songSize.addEventListener('change', () => {
    const { slug } = songPanel;
    const size = structure.cleanSongSize(el.songSize.value);
    if (pendingSize?.slug === slug && pendingSize.size === size) return;
    if (pendingSize) clearTimeout(pendingSize.timer);
    pendingSize = null;
    if (size && size !== structure.songLook(structure.readBook(state.lines), slug).size) changeLook({ size });
    else renderSongPanel();
});
// Sin quitar el cursor del número: si no, al salir de él se aplicaría y se perdería la pulsación
el.songSizeField.addEventListener('mousedown', (ev) => { if (ev.target.closest('button')) ev.preventDefault(); });
el.songSizeField.addEventListener('click', (ev) => {
    const step = Number(ev.target.closest('[data-size]')?.dataset.size);
    if (!step) return;
    const { slug } = songPanel;
    const size = structure.cleanSongSize((structure.cleanSongSize(el.songSize.value) ?? structure.songLook(structure.readBook(state.lines), slug).size) + step);
    if (pendingSize) clearTimeout(pendingSize.timer);
    pendingSize = { slug, size, docId: state.docId, turn: practiceTurn, timer: setTimeout(applyPendingSize, 350) };
    showSize(size);
});
el.songColsField.addEventListener('click', () => changeLook({ cols: flipSwitch(el.songColsField) ? 2 : 1 }));
el.songJoinField.addEventListener('click', () => changeLook({ join: flipSwitch(el.songJoinField) }));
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
el.btnResetSong.addEventListener('click', async () => {
    const { slug } = songPanel;
    const isDone = await changeBook((book) => {
        for (const map of [book.versions, book.tones, book.capos, book.songChords, book.songLooks]) delete map[slug];
    }, (lines) => withoutOwnJoints(lines, slug));
    if (isDone) selectSong(slug);
});
el.btnJoinVerse.addEventListener('click', () => joinWithPrevious());
el.btnSplitVerse.addEventListener('click', () => separateLine(state.selectedLineIdx));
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
