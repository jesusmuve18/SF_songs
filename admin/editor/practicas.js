'use strict';

// CANTORAL DE PRÁCTICAS: el tutorial (admin/tutorial-cantoral.mjs) hace sus demostraciones en el propio editor con un
// cantoral pequeño. El que estuviera abierto se guarda aparte y vuelve igual al salir

const PRACTICE_NAME = 'Cantoral de prácticas.cgsf';
const PRACTICE_IMAGES = [
    ['images/Logo Tau sin fondo.png', 'Tau.png'],
    ['images/logo_sf.png', 'Logo del grupo.png'],
    ['images/portadas-bn/que-noche-tan-grande-bn.png', 'Dibujos/Qué noche tan grande.png'],
    ['images/portadas-bn/te-llena-de-vida-bn.png', 'Dibujos/Te llena de vida.png'],
];
let practice = null;     // mientras dura el tutorial: { kept, ui }
let practiceTurn = 0;    // cambia en cada paso: lo que quedara a medias del anterior ya no se aplica
let practiceBook = null; // promesa de { id, lines, metrics, images, image }; se hace una vez por visita

async function createPracticeBook() {
    const get = async (url) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error('No se ha podido preparar el tutorial.');
        return res;
    };
    const { sections } = await editorApi('library');
    const first = sections.find((s) => s.songs.length >= 6) || sections.find((s) => s.songs.length > 0);
    if (!first) throw new Error('El tutorial necesita alguna canción.');
    const disc = sections.find((s) => s !== first && s.sort === 'order' && s.songs.length > 0);
    const start = structure.sectionBlock({ ...first, songs: first.songs.slice(0, 10) });
    const book = { ...NEW_BOOK, blocks: [{ ...start, sections: [] }, ...(disc ? [structure.sectionBlock(disc)] : [])] };
    const [{ id, content }, images] = await Promise.all([
        editorApi('create', { book, options: { titulo: 'Cantoral', edicion: 'Edición de prácticas', presentacion: '', color: 'C0392B', indices: ['titulo'] } }),
        Promise.all(PRACTICE_IMAGES.map(async ([url, name]) => {
            const file = new File([await (await get(BASE + url)).blob()], name.split('/').pop(), { type: 'image/png' });
            Object.defineProperty(file, 'webkitRelativePath', { value: `Imágenes/${name}` });
            return file;
        })),
    ]);
    const { blob, width, height } = await prepareImage(images[2]);
    const image = await editorApi(`image?id=${id}&name=dibujo.png`, blob);
    const doc = { id, lines: upgradeLegacyLayoutTex(content).split('\n'), metrics: null, images, image: { file: image.file, ratio: height / width } };
    // Las medidas exactas tardan unos segundos: se usan desde el primer paso que empiece cuando hayan llegado
    if (state.hasLualatex) editorApi('metrics', { id, content: doc.lines.join('\n') }).then((metrics) => { doc.metrics = metrics; }).catch(() => {});
    return doc;
}

function linkPracticeFolder() {
    setImageFolder({ files: practice.doc.images, name: 'Imágenes' });
}

function closeWindows() {
    openMenu(null);
    openPageMenu(false);
    endDrag();
    closeImageModal();
    closeChordsModal();
    state.isSaving = false;
    closeComposer();
    answerLyrics?.(false);
    closePrint();
    closeLink();
    for (const node of [el.jumpModal, el.logModal, el.pdfOverlay, el.toast]) node.classList.add('hidden');
}

function showInsertPos() {
    el.btnPosAfter.classList.toggle('active', state.insertPos === 'after');
    el.btnPosBefore.classList.toggle('active', state.insertPos === 'before');
}

/** Lo que el tutorial puede hacer con el editor. */
const practiceEditor = {
    state,
    isWeb,
    openComposer,
    closeWindows,
    linkFolder: linkPracticeFolder,
    insert: insertElement,
    selectText(from, to) {
        el.textContent.focus();
        selectInField(from, to);
    },
    goToPage,

    /** Aparta el cantoral abierto y pone el de prácticas. */
    async start() {
        practiceBook ||= createPracticeBook().catch((err) => {
            practiceBook = null;
            throw err;
        });
        const doc = await practiceBook;
        if (state.crop) endCrop();
        closeWindows();
        practice = {
            doc,
            kept: { ...state },
            ui: {
                askedIndexText, wasMeasuring: isMeasuring,
                pdf: [el.btnOpenPdf.href, el.btnOpenPdf.classList.contains('hidden')],
                folder: [el.btnLinkImages.textContent, el.btnLinkImages.title],
                scroll: [el.viewport.scrollLeft, el.viewport.scrollTop],
            },
        };
        metricsRequest++; // si se estaba midiendo el otro, se vuelve a pedir al salir
    },

    /** Cantoral de prácticas recién abierto, por la primera página de canciones. */
    reset() {
        const { doc, ui } = practice;
        practiceTurn++;
        closeWindows();
        Object.assign(state, {
            docId: doc.id, fileHandle: null, lines: doc.lines.slice(), metrics: doc.metrics, imageRatios: { [doc.image.file]: doc.image.ratio },
            selectedLineIdx: -1, sheetKey: '', sheetMark: '', alsoSelected: [], clip: null, insertPos: 'after', undoStack: [], redoStack: [], crop: null, zoomMode: 'fit', hasLualatex: true,
            imageDirHandle: null, imageFiles: null, imageFolderName: '', imagePath: '',
        });
        [el.btnLinkImages.textContent] = ui.folder;
        showFileName(PRACTICE_NAME);
        setDirty(false);
        updatePdfLink(null);
        loadPanelSizes();
        setDocumentLoadedUI(true);
        showInsertPos();
        setShowMarkers(true);
        repaginate(true);
        goToPage(state.sectionPages.songs);
    },

    select(lineIdx) {
        state.alsoSelected = [];
        state.selectedLineIdx = lineIdx;
        renderSpread();
        updateToolbar();
    },

    /** Pone el dibujo de ejemplo debajo de una línea. */
    insertImage(lineIdx) {
        const { file, ratio } = practice.doc.image;
        state.lines.splice(lineIdx + 1, 0, buildImageLine({ file, ...fitImageSize(48, ratio), lock: true }));
        repaginate(true);
    },

    /** Vuelve a lo que había antes de empezar. */
    stop() {
        const { kept, ui } = practice;
        practiceTurn++;
        closeWindows();
        practice = null;
        Object.assign(state, kept);
        loadPanelSizes();
        [el.btnLinkImages.textContent, el.btnLinkImages.title] = ui.folder;
        askedIndexText = ui.askedIndexText;
        setDocumentLoadedUI(Boolean(state.docId));
        showFileName(state.currentFile);
        setDirty(state.dirty);
        showInsertPos();
        setShowMarkers(state.showMarkers);
        if (state.docId) repaginate(true);
        else {
            showBnState(false);
            updateToolbar();
        }
        [el.btnOpenPdf.href] = ui.pdf;
        el.btnOpenPdf.classList.toggle('hidden', ui.pdf[1]);
        [el.viewport.scrollLeft, el.viewport.scrollTop] = ui.scroll;
        if (ui.wasMeasuring) loadMetrics();
    },
};
