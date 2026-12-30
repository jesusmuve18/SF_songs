'use strict';

// Ventana para elegir canciones y portada

const CHORDS_KEY = 'sf_hojas_acordes'; // la última selección de acordes, para el siguiente cantoral
const NEW_BOOK = { comments: true, cover: null, blocks: [], version: 'usual', versions: {} };
const BANNER_IMAGE_PX = 900; // de sobra para sus 31 mm
let composer = null;        // compositor abierto
let composerIsNew = false;

/** Slug de la canción a la que pertenece la línea seleccionada. */
function selectedSlug() {
    for (let i = state.selectedLineIdx; i >= 0; i--) {
        const m = state.lines[i].match(/^% \[sf:song:([^\]]+)\]/);
        if (m) return m[1];
    }
    return '';
}

/** Sube la portada elegida: { file, fill, url, notes }. Las imágenes pasan antes por prepareImage(). */
async function uploadCover(file) {
    const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
    const image = isPdf ? null : await prepareImage(file);
    const data = await editorApi('cover', isPdf ? file : image.blob);
    const notes = [];
    if (data.size?.pages > 1) notes.push(`El PDF tiene ${data.size.pages} páginas: solo se usa la primera.`);
    if (!data.fill) notes.push('No tiene la proporción de un A5: se verá entera, con márgenes blancos.');
    if (image && image.width < 1200) notes.push('La imagen es pequeña y puede salir borrosa al imprimir.');
    if (!data.view) notes.push('Este ordenador no puede mostrarla aquí, pero saldrá al compilar.');
    return { file: data.file, fill: data.fill, url: data.url || (data.view && `/api/cantoral-editor/cover/${data.view}`), notes };
}

/** Sube la imagen de la cabecera de un apartado, recortada en cuadrado: { file, url }. */
async function uploadBannerImage(file) {
    const { blob } = await prepareImage(file);
    const bmp = await createImageBitmap(blob);
    const side = Math.min(bmp.width, bmp.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.min(side, BANNER_IMAGE_PX);
    canvas.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const type = blob.type === 'image/jpeg' ? blob.type : 'image/png';
    const square = await new Promise((done) => canvas.toBlob(done, type, 0.92));
    const { file: name } = await editorApi('cover', square);
    return { file: name, url: URL.createObjectURL(square) };
}

async function openComposer({ isNew = false, tab = 'songs', focusSheets = false } = {}) {
    if (state.isSaving || composer || (!isNew && !state.docId)) return;
    const turn = practiceTurn;
    try {
        const options = isNew
            ? { titulo: 'Cantoral', edicion: `Edición ${new Date().getFullYear() + (new Date().getMonth() >= 8 ? 1 : 0)}`, presentacion: '', color: 'C0392B', indices: ['titulo'] }
            : structure.readOptions(state.lines.join('\n'));
        if (!options) {
            showToast('Este cantoral se hizo con el generador genérico de antes: se puede maquetar y compilar, pero para cambiar sus canciones hay que crear uno nuevo.', 'error');
            return;
        }
        const [{ createComposer }, { createChordPicker }, { sections }] = await Promise.all([
            import('../compositor-cantoral.mjs'), import('../selector-acordes.mjs'), editorApi('library'),
        ]);
        const book = isNew ? NEW_BOOK : structure.readBook(state.lines);
        const docSongs = {};
        if (!isNew) {
            const slugs = book.blocks.flatMap((b) => b.songs); // en el mismo orden que state.songs
            state.songs.forEach((s, i) => { if (slugs[i]) docSongs[slugs[i]] = { title: s.title, author: s.author }; });
        }
        const canDraw = (url) => new Promise((done) => {
            const img = new Image();
            img.onload = () => done(url);
            img.onerror = () => done(null);
            img.src = url;
        });
        let savedChords = null;
        try {
            savedChords = JSON.parse(localStorage.getItem(CHORDS_KEY))?.config || null;
        } catch { /* sin selección guardada */ }

        const coverUrl = book.cover ? await canDraw(ownCoverUrl(book.cover)) : null;
        if (turn !== practiceTurn) return;
        composerIsNew = isNew;
        el.composerTitle.textContent = isNew ? 'Nuevo cantoral' : 'Canciones y portada';
        el.btnApplyComposer.textContent = isNew ? 'Crear cantoral' : 'Aplicar';
        el.composerModal.classList.remove('hidden');
        composer = createComposer(el.composer, {
            library: sections,
            book,
            options,
            docSongs,
            isNew,
            hasSheets: !isNew && state.sectionPages.chords > 0,
            focusSheets,
            tab,
            focusSlug: isNew || focusSheets ? '' : selectedSlug(),
            coverUrl,
            uploadCover,
            uploadBannerImage,
            buildHeadThumb,
            ownImageUrl: (image) => assetUrl('portadas', image),
            createChordPicker: (root, opts) => createChordPicker(root, { editUrl: isWeb ? '' : '/acordes-admin', ...opts }),
            onlyImages: isWeb,
            chords: savedChords,
            paint: { cover: renderCoverPage, text: renderPresentationPage },
            onChange: ({ songs, psalms, blocks }) => {
                const counts = [songs && `${songs} ${songs === 1 ? 'canción' : 'canciones'}`, psalms && `${psalms} ${psalms === 1 ? 'salmo' : 'salmos'}`].filter(Boolean);
                el.composerCount.textContent = counts.length === 0 ? 'Ninguna canción' : `${counts.join(' y ')} en ${blocks} ${blocks === 1 ? 'apartado' : 'apartados'}`;
                el.btnApplyComposer.disabled = counts.length === 0;
            },
            onError: (msg) => showToast(msg, 'error'),
        });
    } catch (err) {
        el.composerModal.classList.add('hidden');
        showToast(err.message, 'error');
    }
}

function closeComposer(ask = false) {
    if (!composer || state.isSaving) return;
    if (ask && composer.isChanged() && !confirm('¿Descartar lo que has cambiado en esta ventana?')) return;
    composer.destroy();
    composer = null;
    el.composerModal.classList.add('hidden');
}

/** Sustituye el contenido del cantoral abierto por el que ha compuesto el servidor. Se deshace de una vez. */
function adoptLines(lines) {
    pushUndo();
    const texts = new Set(textsInPlace().map(({ key }) => key));
    state.lines = lines;
    state.selectedLineIdx = -1;
    setDirty(true);
    repaginate(true);
    if (growTexts(texts)) repaginate(true);
    loadMetrics();
}

/** El texto que llega del servidor, con el modo blanco y negro si el cantoral lo tiene. */
async function prepareContent(content) {
    const lines = upgradeLegacyLayoutTex(content).split('\n');
    if (!state.isBn) return lines;
    await saveBnCovers(lines);
    return bnStyle.setBn(lines, true);
}

async function applyComposer() {
    if (!composer || state.isSaving) return;
    if (composer.lacksCover()) {
        composer.showTab('cover');
        showToast('Elige el archivo de la portada, o usa la del grupo.', 'error');
        return;
    }
    if (!composerIsNew && !composer.isChanged()) {
        closeComposer();
        return;
    }
    if (composerIsNew && !confirmDiscard()) return;
    const result = composer.getResult();
    const turn = practiceTurn;
    setSaving(true);
    el.btnApplyComposer.disabled = true;
    const done = composerIsNew ? startLoading('Creando el cantoral…') : null;
    try {
        if (composerIsNew) {
            const data = await editorApi('create', result);
            if (turn !== practiceTurn) return;
            if (result.chords) localStorage.setItem(CHORDS_KEY, JSON.stringify({ config: { ...result.chords, b: undefined, g: undefined } }));
            const stem = (result.options.titulo || 'Cantoral').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').replace(/^[\s.]+|[\s.]+$/g, '') || 'Cantoral';
            await loadDocument(data, { name: `${stem}.cgsf`, dirty: true });
            goToPage(1);
            showToast(`Cantoral creado con ${state.songs.length} ${state.songs.length === 1 ? 'canción' : 'canciones'}. Falta guardarlo.`, 'ok');
        } else {
            const content = upgradeLegacyLayoutTex(state.lines.join('\n'));
            const data = await editorApi('restructure', { id: state.docId, content, ...result });
            if (turn !== practiceTurn) return;
            const coverChanged = JSON.stringify(result.book.cover) !== JSON.stringify(state.cover) || result.book.coverStyle !== state.coverStyle || result.options.titulo !== state.texts.titulo;
            const lines = await prepareContent(data.content);
            if (turn !== practiceTurn) return;
            adoptLines(lines);
            if (coverChanged) goToPage(1);
            showToast('Cambios aplicados. Falta guardar.', 'ok');
        }
        setSaving(false);
        closeComposer();
    } catch (err) {
        if (turn === practiceTurn) showToast(err.message, 'error');
    } finally {
        if (turn === practiceTurn) setSaving(false);
        el.btnApplyComposer.disabled = false;
        done?.();
    }
}

el.btnSongs.addEventListener('click', () => openComposer());
el.btnCover.addEventListener('click', () => openComposer({ tab: 'cover' }));
el.btnCloseComposer.addEventListener('click', () => closeComposer(true));
el.btnCancelComposer.addEventListener('click', () => closeComposer(true));
el.btnApplyComposer.addEventListener('click', applyComposer);
