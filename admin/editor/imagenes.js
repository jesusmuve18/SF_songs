'use strict';

// Imágenes: carpeta enlazada, inserción, tamaño y recorte

function clampNum(v, min, max) {
    return Math.max(min, Math.min(max, v));
}

/** Ajusta un ancho a los límites de la columna conservando la proporción (ratio = alto/ancho). */
function fitImageSize(w, ratio, limitW = IMG_MAX_W_MM) {
    const maxW = Math.min(limitW, IMG_MAX_H_MM / ratio);
    const minW = Math.min(maxW, Math.max(IMG_MIN_MM, IMG_MIN_MM / ratio));
    const width = clampNum(w, minW, maxW);
    return { w: width, h: clampNum(width * ratio, 0.01, IMG_MAX_H_MM) };
}

let customAlignLine = -1;   // imagen cuyo sitio se está eligiendo a mano, aunque ahora coincida con un lado o el centro
let sizingWith = null;      // deslizador que se está arrastrando
let sizingUndoSaved = false; // todo el arrastre cuenta como un solo paso de Deshacer

function updateSelectedImage(change) {
    const idx = state.selectedLineIdx;
    const cur = parseImageLine(state.lines[idx]);
    if (!cur) return;
    const lock = change.lock ?? cur.lock;
    const ratio = visibleRatio(cur);
    const limitW = maxImageWidth(cur);
    let size = { w: cur.w, h: cur.h };

    if (Number.isFinite(change.w) && change.w > 0) {
        size = lock ? fitImageSize(change.w, ratio, limitW) : { w: clampNum(change.w, IMG_MIN_MM, limitW), h: cur.h };
    } else if (Number.isFinite(change.h) && change.h > 0) {
        size = lock ? fitImageSize(change.h / ratio, ratio, limitW) : { w: cur.w, h: clampNum(change.h, IMG_MIN_MM, IMG_MAX_H_MM) };
    } else if (change.lock) {
        size = fitImageSize(cur.w, ratio, limitW); // al volver a bloquear se recupera la proporción original
    }

    const room = limitW - cur.w;
    const x = change.x ?? (Number.isFinite(change.left) && room > 0 ? clampNum(change.left / room, 0, 1) : cur.x);

    const line = buildImageLine({ ...cur, ...size, lock, x, layer: change.layer ?? cur.layer });
    if (line === state.lines[idx]) {
        updateToolbar(); // devolver a los campos el valor válido
        return;
    }
    replaceWhileSizing(idx, line);
}

/** Pasa la imagen de una a dos columnas o al revés, conservando su proporción. */
function toggleWide() {
    const idx = state.selectedLineIdx;
    const cur = parseImageLine(state.lines[idx]);
    if (!cur) return;
    let scale = Math.min(1, IMG_MAX_W_MM / cur.w);
    if (!cur.wide) {
        // Crecer todo lo posible sin que deje de caber en el hueco libre de su columna
        const page = state.pages[state.lineToPage[idx] - 1];
        const items = page.cols.find((col) => col.some((it) => it.lineIdx === idx));
        const end = Math.max(...items.map((it) => it.y + (it.boxH || 0)));
        const freeMm = (page.colHeight - end) / PX_PER_MM;
        scale = Math.max(1, Math.min(IMG_MAX_WIDE_MM / cur.w, (cur.h + freeMm - 0.1) / cur.h, IMG_MAX_H_MM / cur.h));
    }
    pushUndo();
    state.lines[idx] = buildImageLine({ ...cur, w: cur.w * scale, h: cur.h * scale, wide: !cur.wide });
    setDirty(true);
    repaginate(true);
    showLine(idx);
}

/** Cambia una línea; mientras se arrastra un deslizador, todo cuenta como un solo paso de Deshacer. */
function replaceWhileSizing(idx, line) {
    if (!sizingWith || !sizingUndoSaved) pushUndo();
    sizingUndoSaved = Boolean(sizingWith);
    state.lines[idx] = line;
    setDirty(true);
    repaginate(true);
}

// ============================================================================
// RECORTAR (no destructivo: solo se guarda el encuadre, la imagen queda intacta)
// ============================================================================

const CROP_HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

function startCrop() {
    const image = parseImageLine(state.lines[state.selectedLineIdx]);
    if (!image) return;
    document.activeElement?.blur();
    state.crop = { lineIdx: state.selectedLineIdx, rect: { ...(image.crop || NO_CROP) } };
    renderSpread();
    updateToolbar();
}

function endCrop() {
    state.crop = null;
    renderSpread();
    updateToolbar();
}

/** Cambia el encuadre manteniendo la escala: recortar encoge el hueco, no deforma ni amplía la imagen. */
function setCrop(rect) {
    const idx = state.selectedLineIdx;
    const cur = parseImageLine(state.lines[idx]);
    const full = fullImageSize(cur);
    const c = Object.fromEntries(Object.entries(rect).map(([k, v]) => [k, Number(v.toFixed(4))]));
    const w = full.w * (1 - c.l - c.r);
    const h = full.h * (1 - c.t - c.b);
    // Al ampliar el encuadre puede no caber en la columna: se reduce todo por igual
    const fit = Math.min(1, maxImageWidth(cur) / w, IMG_MAX_H_MM / h);
    const crop = c.l || c.t || c.r || c.b ? c : null;
    const line = buildImageLine({ ...cur, w: w * fit, h: h * fit, crop });
    state.crop = null;
    if (line === state.lines[idx]) {
        endCrop();
        return;
    }
    pushUndo();
    state.lines[idx] = line;
    setDirty(true);
    repaginate(true);
    showLine(idx);
}

function applyCrop() {
    if (state.crop) setCrop(state.crop.rect);
}

/** Imagen completa atenuada, con la parte que se conserva a plena luz y tiradores en sus bordes. */
function buildCropOverlay(image) {
    const base = image.crop || NO_CROP;
    const full = fullImageSize(image);
    const W = full.w * PX_PER_MM;
    const H = full.h * PX_PER_MM;
    const { rect } = state.crop;

    const root = document.createElement('div');
    root.className = 'wy-crop';
    Object.assign(root.style, { width: `${W}px`, height: `${H}px`, left: `${-base.l * W}px`, top: `${-base.t * H}px` });
    const dim = poolImage(imageAssetUrl(image.file));
    dim.className = 'wy-crop-dim';
    const lit = poolImage(imageAssetUrl(image.file));
    const frame = document.createElement('div');
    frame.className = 'wy-crop-frame';
    root.append(dim, lit, frame);
    for (const pos of CROP_HANDLES) {
        const handle = document.createElement('span');
        handle.className = `wy-crop-handle is-${pos}`;
        handle.dataset.pos = pos;
        frame.appendChild(handle);
    }

    const paint = () => {
        const inset = [rect.t, rect.r, rect.b, rect.l].map((v) => `${v * 100}%`);
        lit.style.clipPath = `inset(${inset.join(' ')})`;
        [frame.style.top, frame.style.right, frame.style.bottom, frame.style.left] = inset;
    };
    paint();

    frame.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        const pos = ev.target.dataset.pos || 'move';
        const from = { ...rect };
        const minX = Math.min(1 - from.l - from.r, IMG_MIN_MM / full.w);
        const minY = Math.min(1 - from.t - from.b, IMG_MIN_MM / full.h);
        const onMove = (e) => {
            const dx = (e.clientX - ev.clientX) / state.zoomScale / W;
            const dy = (e.clientY - ev.clientY) / state.zoomScale / H;
            if (pos === 'move') {
                const mx = clampNum(dx, -from.l, from.r);
                const my = clampNum(dy, -from.t, from.b);
                Object.assign(rect, { l: from.l + mx, r: from.r - mx, t: from.t + my, b: from.b - my });
            } else {
                if (pos.includes('w')) rect.l = clampNum(from.l + dx, 0, 1 - from.r - minX);
                if (pos.includes('e')) rect.r = clampNum(from.r - dx, 0, 1 - from.l - minX);
                if (pos.includes('n')) rect.t = clampNum(from.t + dy, 0, 1 - from.b - minY);
                if (pos.includes('s')) rect.b = clampNum(from.b - dy, 0, 1 - from.t - minY);
            }
            paint();
        };
        const onEnd = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onEnd);
            window.removeEventListener('pointercancel', onEnd);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onEnd);
        window.addEventListener('pointercancel', onEnd);
    });
    root.addEventListener('click', (ev) => ev.stopPropagation());
    return root;
}

// Pulsar fuera del recorte lo aplica, como en Word
document.addEventListener('pointerdown', (ev) => {
    if (!state.crop || ev.target.closest('.wy-crop, #img-crop-actions, .wy-zoom')) return;
    const onPage = Boolean(ev.target.closest('#wy-spread-viewport'));
    applyCrop();
    if (onPage) {
        // Ese clic solo termina el recorte: no selecciona otra línea
        ev.stopPropagation();
        ev.preventDefault();
        suppressClick = true;
        window.addEventListener('pointerup', () => setTimeout(() => { suppressClick = false; }, 0), { once: true });
    }
}, true);

// El navegador permite guardar en IndexedDB el acceso a carpetas y archivos: la de imágenes y los cantorales recientes
function handleStore(mode, action) {
    return new Promise((resolve, reject) => {
        const open = indexedDB.open('sf-cantoral-editor', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('handles');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const tx = open.result.transaction('handles', mode);
            const rq = action(tx.objectStore('handles'));
            tx.oncomplete = () => { open.result.close(); resolve(rq.result); };
            tx.onerror = () => { open.result.close(); reject(tx.error); };
        };
    });
}

function setImageFolder({ handle = null, files = null, name }) {
    state.imageDirHandle = handle;
    state.imageFiles = files;
    state.imageFolderName = name;
    state.imagePath = '';
    el.btnLinkImages.textContent = `Carpeta de imágenes: ${name}…`;
    el.btnLinkImages.title = 'Cambiar la carpeta enlazada';
}

let openModalAfterLink = false;

/** thenInsert: abrir después el selector de imágenes (cuando se pulsa Imagen sin carpeta enlazada). */
async function linkImageFolder(thenInsert = false) {
    if (practice) {
        linkPracticeFolder();
        showToast(`Carpeta "${state.imageFolderName}" enlazada.`, 'ok');
        return;
    }
    openModalAfterLink = thenInsert;
    if (typeof window.showDirectoryPicker !== 'function') {
        el.inputImageFolder.value = '';
        el.inputImageFolder.click();
        return;
    }
    try {
        const handle = await window.showDirectoryPicker({ id: 'sf-imagenes', mode: 'read' });
        setImageFolder({ handle, name: handle.name });
        showToast(`Carpeta "${handle.name}" enlazada.`, 'ok');
        await handleStore('readwrite', (st) => st.put(handle, 'images')).catch(() => {});
        if (thenInsert) await openImageModal();
    } catch (err) {
        if (err && err.name !== 'AbortError') showToast(err.message || 'No se pudo abrir la carpeta', 'error');
    }
}

async function restoreImageFolder() {
    if (typeof window.showDirectoryPicker !== 'function') return;
    try {
        const handle = await handleStore('readonly', (st) => st.get('images'));
        if (handle && !state.imageDirHandle) setImageFolder({ handle, name: handle.name });
    } catch { /* sin carpeta recordada */ }
}

/** Lista las imágenes de la carpeta enlazada y sus subcarpetas: [{ path, getFile }] */
async function listFolderImages() {
    const out = [];
    if (state.imageFiles) {
        for (const f of state.imageFiles) {
            const path = (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name;
            if (FOLDER_IMAGE_RE.test(f.name)) out.push({ path, getFile: async () => f });
        }
    } else {
        const walk = async (dir, prefix, depth) => {
            for await (const entry of dir.values()) {
                if (entry.name.startsWith('.')) continue;
                if (entry.kind === 'directory') {
                    if (depth < 8) await walk(entry, `${prefix}${entry.name}/`, depth + 1);
                } else if (FOLDER_IMAGE_RE.test(entry.name)) {
                    out.push({ path: prefix + entry.name, getFile: () => entry.getFile() });
                }
            }
        };
        await walk(state.imageDirHandle, '', 0);
    }
    return out;
}

const folderOf = (path) => path.split('/').slice(0, -1).join('/');
const baseName = (path) => path.split('/').pop();
const byName = (a, b) => baseName(a).localeCompare(baseName(b), 'es', { numeric: true });
const searchable = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

let imageModalUrls = [];
let imageModalToken = 0;
let folderImages = [];   // contenido de la carpeta enlazada mientras el selector está abierto
let imageFolders = [];   // rutas de las subcarpetas que contienen imágenes
let thumbObserver = null;
let shownImages = [];    // las que se ven ahora, en orden: [{ image, card }]
let chosenImage = null;  // la que está en la vista previa
let usedCheck = Promise.resolve(); // termina cuando se sabe qué imágenes de la carpeta están ya en el cantoral
let answerRepeat = null; // resuelve el aviso de imagen repetida

/** Imágenes que hay ahora en las páginas del cantoral: archivo -> páginas en las que sale. */
function placedImages() {
    const placed = new Map();
    state.lines.forEach((line, i) => {
        const image = parseImageLine(line);
        if (!image) return;
        const pages = placed.get(image.file) || new Set();
        placed.set(image.file, pages.add(state.lineToPage[i]));
    });
    return placed;
}

/**
 * Apunta en image.usedIn las páginas de las imágenes de la carpeta que ya están en el cantoral. Se comparan por su
 * contenido, así que da igual que se hayan renombrado. Las que hubo que convertir al insertarlas (WebP, fotos
 * giradas…) ya no son iguales al original: esas se reconocen por el nombre.
 */
async function findUsedImages(images) {
    const token = imageModalToken;
    const placed = await Promise.all(Array.from(placedImages(), async ([file, pages]) => {
        const data = await fetch(imageAssetUrl(file)).then((res) => (res.ok ? res.arrayBuffer() : null)).catch(() => null);
        return { stem: file.replace(/(?:-\d+)?\.[a-z]+$/, ''), pages: [...pages].filter(Boolean), data: data && new Uint8Array(data) };
    }));
    if (placed.length === 0) return;
    const stemOf = (path) => searchable(baseName(path).replace(/\.[^.]*$/, '')).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const isSame = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    await Promise.all(images.map(async (image) => {
        const file = await image.getFile().catch(() => null);
        if (!file) return;
        const named = placed.find((p) => p.stem === stemOf(image.path));
        const equals = placed.filter((p) => p.data?.length === file.size);
        if (!named && equals.length === 0) return;
        const buffer = await file.arrayBuffer().catch(() => null);
        if (!buffer || token !== imageModalToken) return;
        const data = new Uint8Array(buffer);
        const isPng = data[0] === 0x89 && data[1] === 0x50;
        const isJpg = data[0] === 0xff && data[1] === 0xd8;
        const isConverted = !isPng && !(isJpg && jpegOrientation(buffer) === 1); // igual que en prepareImage()
        image.usedIn = (equals.find((p) => isSame(p.data, data)) || (isConverted ? named : null))?.pages || null;
    }));
    if (token !== imageModalToken) return;
    shownImages.forEach(markUsed);
    showUsedNote();
}

const pagesText = (pages) => (pages.length === 0 ? '' : pages.length === 1 ? `en la página ${pages[0]}` : `en las páginas ${pages.slice(0, -1).join(', ')} y ${pages.at(-1)}`);

/** Pone en gris la miniatura de una imagen que ya está en el cantoral. */
function markUsed({ image, card }) {
    if (!image.usedIn || card.classList.contains('is-used')) return;
    card.classList.add('is-used');
    card.title = `${image.path} · Ya está en el cantoral, ${pagesText(image.usedIn)}`;
    const note = document.createElement('small');
    note.textContent = 'Ya insertada';
    card.append(note);
}

function showUsedNote() {
    el.imagePreviewUsed.textContent = chosenImage?.usedIn ? `Ya está en el cantoral, ${pagesText(chosenImage.usedIn)}.` : '';
}

/** Avisa de que la imagen ya está en el cantoral. Devuelve true si se quiere insertar otra vez. */
async function confirmRepeat(image) {
    el.repeatText.textContent = `«${baseName(image.path)}» ya está ${pagesText(image.usedIn)}.`;
    el.repeatImage.src = await folderImageUrl(image) || '';
    el.repeatModal.classList.remove('hidden');
    el.btnCancelRepeat.focus();
    const accepted = await new Promise((done) => { answerRepeat = done; });
    answerRepeat = null;
    el.repeatModal.classList.add('hidden');
    if (!accepted && !el.imageModal.classList.contains('hidden')) el.imageSearch.focus();
    return accepted;
}

function closeImageModal() {
    imageModalToken++;
    answerRepeat?.(false);
    el.imageModal.classList.add('hidden');
    thumbObserver?.disconnect();
    el.imageFolders.innerHTML = '';
    el.imageGrid.innerHTML = '';
    imageModalUrls.forEach((u) => URL.revokeObjectURL(u));
    imageModalUrls = [];
    folderImages = [];
    shownImages = [];
    chooseImage(null);
}

async function openImageModal() {
    if (state.selectedLineIdx < 0) return;
    if (!state.imageDirHandle && !state.imageFiles) {
        await linkImageFolder(true);
        return;
    }
    try {
        if (state.imageDirHandle) {
            // Tras recargar la página, el navegador vuelve a pedir permiso para leer la carpeta
            const perm = await state.imageDirHandle.requestPermission({ mode: 'read' });
            if (perm !== 'granted') {
                showToast('Sin permiso para leer la carpeta de imágenes.', 'error');
                return;
            }
        }
        closeImageModal();
        const token = imageModalToken;
        const images = await listFolderImages();
        if (token !== imageModalToken) return;
        if (images.length === 0) {
            showToast('La carpeta enlazada no contiene imágenes.', 'error');
            return;
        }
        folderImages = images;
        const folders = new Set();
        for (const { path } of images) {
            for (let dir = folderOf(path); dir; dir = folderOf(dir)) folders.add(dir);
        }
        imageFolders = [...folders];
        if (!folders.has(state.imagePath)) state.imagePath = ''; // se recuerda la última carpeta abierta
        el.imageSearch.value = '';
        el.imageModal.classList.remove('hidden');
        renderImageBrowser();
        usedCheck = findUsedImages(images).catch(() => {}); // sin esto solo se pierde el aviso
        el.imageSearch.focus();
    } catch (err) {
        closeImageModal();
        showToast(err.name === 'NotFoundError'
            ? 'No se encuentra la carpeta enlazada. Vuelve a enlazarla.'
            : (err.message || 'No se pudo leer la carpeta'), 'error');
    }
}

function openImageFolder(path) {
    state.imagePath = path;
    el.imageSearch.value = '';
    renderImageBrowser();
    el.imageSearch.focus();
}

/** Muestra la carpeta actual o, si hay algo escrito, lo que coincide en toda la carpeta enlazada. */
function renderImageBrowser() {
    const terms = searchable(el.imageSearch.value).split(/\s+/).filter(Boolean);
    const isShown = terms.length
        ? (path) => { const name = searchable(baseName(path)); return terms.every((t) => name.includes(t)); }
        : (path) => folderOf(path) === state.imagePath;
    const folders = imageFolders.filter(isShown).sort(byName);
    const images = folderImages.filter((image) => isShown(image.path)).sort((a, b) => byName(a.path, b.path));

    renderImageCrumbs(terms.length > 0);
    el.imageFolders.replaceChildren(...folders.map((path) => {
        const icon = document.createElement('i');
        icon.className = 'ico i-open';
        const card = buildImageCard(path, icon, terms.length > 0);
        card.classList.add('is-folder');
        card.addEventListener('click', () => openImageFolder(path));
        return card;
    }));

    // Las miniaturas se cargan solo cuando van a verse
    thumbObserver?.disconnect();
    const pending = new Map();
    shownImages = [];
    thumbObserver = new IntersectionObserver((entries, observer) => {
        for (const { target, isIntersecting } of entries) {
            if (!isIntersecting) continue;
            observer.unobserve(target);
            loadThumb(target, pending.get(target));
        }
    }, { root: el.imageBrowser, rootMargin: '200px' });
    el.imageGrid.replaceChildren(...images.map((image) => {
        const thumb = document.createElement('img');
        thumb.alt = '';
        const card = buildImageCard(image.path, thumb, terms.length > 0);
        card.addEventListener('click', () => chooseImage(image));
        card.addEventListener('dblclick', () => insertImage(image));
        pending.set(thumb, image);
        shownImages.push({ image, card });
        markUsed({ image, card });
        return card;
    }));
    for (const thumb of pending.keys()) thumbObserver.observe(thumb);

    el.imageEmpty.classList.toggle('hidden', folders.length + images.length > 0);
    el.imageBrowser.scrollTop = 0;
    chooseImage(images.includes(chosenImage) ? chosenImage : images[0]);
}

/** Dirección para mostrar una imagen de la carpeta enlazada; null si no se puede leer o ya se ha cerrado el selector. */
async function folderImageUrl(image) {
    if (!image.url) {
        const token = imageModalToken;
        const file = await image.getFile().catch(() => null);
        if (!file || token !== imageModalToken) return null;
        image.url = URL.createObjectURL(file);
        imageModalUrls.push(image.url);
    }
    return image.url;
}

async function loadThumb(thumb, image) {
    const url = await folderImageUrl(image);
    if (url) thumb.src = url;
}

/** Marca una imagen y la enseña en grande; no la inserta. */
async function chooseImage(image) {
    chosenImage = image || null;
    for (const shown of shownImages) {
        const isChosen = shown.image === chosenImage;
        shown.card.classList.toggle('is-selected', isChosen);
        shown.card.setAttribute('aria-pressed', String(isChosen));
        if (isChosen) shown.card.scrollIntoView({ block: 'nearest' });
    }
    const showMessage = (text) => {
        el.imagePreview.classList.add('hidden');
        el.imagePreviewEmpty.textContent = text;
        el.imagePreviewEmpty.classList.remove('hidden');
    };
    el.btnInsertImage.disabled = !chosenImage;
    showUsedNote();
    el.imagePreviewName.textContent = chosenImage ? baseName(chosenImage.path) : '';
    if (!chosenImage) {
        showMessage('Ninguna imagen seleccionada.');
        return;
    }
    const url = await folderImageUrl(chosenImage);
    if (image !== chosenImage) return; // ya se ha pasado a otra
    el.imagePreview.onload = () => {
        el.imagePreviewName.textContent = `${baseName(image.path)} · ${el.imagePreview.naturalWidth} × ${el.imagePreview.naturalHeight} px`;
    };
    el.imagePreview.onerror = () => showMessage('No se puede mostrar esta imagen.');
    if (!url) {
        showMessage('No se puede leer esta imagen.');
        return;
    }
    el.imagePreviewEmpty.classList.add('hidden');
    el.imagePreview.classList.remove('hidden');
    el.imagePreview.src = url;
}

function buildImageCard(path, picture, showFolder) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'wy-image-card';
    card.title = path;
    const name = document.createElement('span');
    name.textContent = baseName(path);
    card.append(picture, name);
    if (showFolder && folderOf(path)) {
        const where = document.createElement('small');
        where.textContent = folderOf(path);
        name.appendChild(where);
    }
    return card;
}

/** Ruta de la carpeta actual; cada tramo lleva a esa carpeta. */
function renderImageCrumbs(isSearch) {
    const parts = state.imagePath && !isSearch ? state.imagePath.split('/') : [];
    const crumbs = [[state.imageFolderName, ''], ...parts.map((name, i) => [name, parts.slice(0, i + 1).join('/')])];
    el.imageCrumbs.replaceChildren(...crumbs.map(([name, path], i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = name;
        btn.disabled = i === crumbs.length - 1 && !isSearch;
        btn.addEventListener('click', () => openImageFolder(path));
        return btn;
    }));
}

/** Orientación EXIF de un JPG (1 = normal). LuaLaTeX la ignora, así que las fotos giradas hay que enderezarlas. */
function jpegOrientation(buf) {
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return 1;
    let p = 2;
    while (p + 4 <= v.byteLength && v.getUint8(p) === 0xff) {
        const marker = v.getUint16(p);
        const size = v.getUint16(p + 2);
        if (marker === 0xffe1 && p + 18 <= v.byteLength && v.getUint32(p + 4) === 0x45786966) {
            const tiff = p + 10;
            const le = v.getUint16(tiff) === 0x4949;
            const ifd = tiff + v.getUint32(tiff + 4, le);
            if (ifd + 2 > v.byteLength) return 1;
            const n = v.getUint16(ifd, le);
            for (let i = 0; i < n && ifd + 14 + i * 12 <= v.byteLength; i++) {
                const e = ifd + 2 + i * 12;
                if (v.getUint16(e, le) === 0x0112) return v.getUint16(e + 8, le) || 1;
            }
        }
        if (marker === 0xffda) break;
        p += 2 + size;
    }
    return 1;
}

/** Devuelve la imagen lista para LaTeX (PNG/JPG sin giro EXIF) y sus dimensiones en px. */
async function prepareImage(file) {
    const bmp = await createImageBitmap(file).catch(() => {
        throw new Error(`No se puede leer la imagen "${file.name}".`);
    });
    const { width, height } = bmp;
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    const isPng = head[0] === 0x89 && head[1] === 0x50;
    const isJpg = head[0] === 0xff && head[1] === 0xd8;
    let blob = file;
    if (!isPng && !(isJpg && jpegOrientation(await file.arrayBuffer()) === 1)) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(bmp, 0, 0);
        blob = await new Promise((resolve) => canvas.toBlob(resolve, isJpg ? 'image/jpeg' : 'image/png', 0.95));
        if (!blob) throw new Error(`No se puede convertir la imagen "${file.name}".`);
    }
    bmp.close();
    return { blob, width, height };
}

let isInsertingImage = false;

async function insertImage(image) {
    if (isInsertingImage) return;
    isInsertingImage = true;
    const turn = practiceTurn;
    const token = imageModalToken;
    try {
        await usedCheck;
        if (image.usedIn && token === imageModalToken && !await confirmRepeat(image)) return;
        if (token !== imageModalToken) return; // se ha cerrado el selector mientras tanto
        const { blob, width, height } = await prepareImage(await image.getFile());
        const data = await editorApi(`image?id=${state.docId}&name=${encodeURIComponent(image.path.split('/').pop())}`, blob);
        if (turn !== practiceTurn) return;
        closeImageModal();
        if (state.selectedLineIdx < 0) return;

        const ratio = height / width;
        state.imageRatios[data.file] = ratio;
        // Tamaño inicial: a 150 ppp como mínimo, sin salirse de la columna
        const insertAt = insertIndex();
        const size = fitImageSize((width / 150) * 25.4, ratio, columnWidthAt(insertAt));
        pushUndo();
        state.lines.splice(insertAt, 0, buildImageLine({ file: data.file, ...size, lock: true }));
        state.selectedLineIdx = insertAt;
        setDirty(true);
        repaginate(true);
        // Si no cabe en la columna, la imagen pasa a la siguiente: ir a la página donde ha quedado
        showLine(insertAt);
    } catch (err) {
        showToast(err.message || 'No se pudo insertar la imagen', 'error');
    } finally {
        isInsertingImage = false;
    }
}
