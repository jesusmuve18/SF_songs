'use strict';

// Abrir, guardar, compilar, imprimir y cantorales recientes

function updatePdfLink(pdfInfo) {
    if (pdfInfo && pdfInfo.exists && state.currentFile) {
        el.btnOpenPdf.href = `/api/cantoral-editor/pdf?id=${state.docId}&t=${Date.now()}`;
        el.btnOpenPdf.classList.remove('hidden');
    } else {
        el.btnOpenPdf.classList.add('hidden');
    }
}

function setDocumentLoadedUI(loaded) {
    if (el.emptyState) el.emptyState.classList.toggle('hidden', loaded);
    el.viewport.classList.toggle('hidden', !loaded);
    el.btnPrevSpread.classList.toggle('hidden', !loaded);
    el.btnNextSpread.classList.toggle('hidden', !loaded);
    el.fileName.classList.toggle('hidden', !loaded);
    el.btnJumpSong.disabled = !loaded;
    el.btnRefreshLyrics.disabled = !loaded;
    el.btnChordSheets.disabled = !loaded;
    el.btnSongs.disabled = !loaded;
    el.btnInsPage.disabled = !loaded;
    el.btnCover.disabled = !loaded;
    el.btnBn.disabled = !loaded;
    el.chkBn.disabled = !loaded;
    el.btnSaveTex.disabled = !loaded;
    el.btnSaveAs.disabled = !loaded;
    el.btnSaveCompile.disabled = !loaded || !state.hasLualatex;
}

// ============================================================================
// ANIMACIÓN DE CARGA
// ============================================================================
let loads = 0; // cargas a la vez: abrir un archivo incluye medirlo
let focusBefore = null;

const isLoading = () => loads > 0;

/** Tapa el editor y no deja usarlo hasta que se llame a la función que devuelve. En el tutorial no sale. */
function startLoading(text) {
    if (practice) return () => {};
    if (loads++ === 0) {
        focusBefore = document.activeElement;
        for (const node of document.body.children) if (node !== el.loading && node !== el.toast) node.inert = true;
        el.loading.classList.remove('is-done');
    }
    el.loadingText.textContent = text;
    let isDone = false;
    return () => {
        if (isDone) return;
        isDone = true;
        if (--loads > 0) return;
        for (const node of document.body.children) node.inert = false;
        el.loading.classList.remove('is-start');
        el.loading.classList.add('is-done');
        if (document.activeElement === document.body) focusBefore?.focus({ preventScroll: true });
    };
}

/** Espera algo que no es imprescindible, pero no más de ms. */
const waitAtMost = (promise, ms) => Promise.race([Promise.resolve(promise).catch(() => {}), new Promise((done) => setTimeout(done, ms))]);

const PICKER_TYPES = [{ description: 'Cantoral', accept: { 'application/x-sf-cantoral': ['.cgsf'] } }];
const RESTART_HINT = isWeb ? 'Comprueba la conexión y recarga la página.' : 'Reinicia el panel (admin/start.sh) y recarga la página.';

/** Pide algo al servidor y devuelve su respuesta; si falla, lanza el motivo (con el registro, si lo hay). */
async function editorApi(path, body) {
    if (isWeb) {
        await webReady;
        return web.request(path, body);
    }
    const res = await fetch(`/api/cantoral-editor/${path}`, body === undefined ? {} : {
        method: 'POST',
        headers: { 'Content-Type': body instanceof Blob ? 'application/octet-stream' : 'application/json' },
        body: body instanceof Blob ? body : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({ error: `El servidor no responde como se esperaba. ${RESTART_HINT}` }));
    if (!res.ok) throw Object.assign(new Error(data.error || 'Error del servidor'), { log: data.log });
    return data;
}

function confirmDiscard() {
    return !(state.docId && state.dirty) || confirm('Tienes cambios sin guardar en el documento actual. Se perderán. ¿Continuar?');
}

// Al cerrar, recargar o volver al panel. El texto del aviso lo pone el navegador
window.addEventListener('beforeunload', (ev) => {
    const doc = practice ? practice.kept : state; // lo del cantoral de prácticas no se pierde
    if (!(doc.docId && doc.dirty) && (practice || !composer?.isChanged())) return;
    ev.preventDefault();
    ev.returnValue = '';
});

/** Abre un .cgsf, o importa un .tex o un .cantoral (la extensión que tenía antes). handle: dónde guardar después, si el navegador lo permite. */
async function openDocument(file, handle = null) {
    const done = startLoading('Abriendo el cantoral…');
    try {
        await readDocument(file, handle);
    } finally {
        done();
    }
}

async function readDocument(file, handle) {
    let data = await editorApi('open', file);
    if (data.needsTrust) {
        const ok = confirm(`Es la primera vez que «${file.name}» se abre en este ordenador, o contiene órdenes de LaTeX que no son las habituales.\n\n`
            + 'Al abrirlo se ejecuta LuaLaTeX, que puede leer y escribir archivos. Continúa solo si te fías de quien te lo ha pasado.\n\n¿Abrirlo?');
        if (!ok) return;
        data = await editorApi('open?confiar=1', file);
    }
    const isOldExtension = /\.cantoral$/i.test(file.name);
    await loadDocument(data, {
        name: `${file.name.replace(/\.(cgsf|cantoral|tex|zip)$/i, '')}.cgsf`,
        handle: data.imported || isOldExtension ? null : handle,
        dirty: data.imported || isOldExtension,
    });
    rememberRecent(state.fileHandle);
    if (data.missing.length > 0) {
        showToast(`Al cantoral le faltan imágenes: ${data.missing.map((f) => f.split('/').pop()).join(', ')}.`, 'error');
    } else if (data.imported) {
        showToast('Archivo .tex importado. Guárdalo para crear el .cgsf con todo dentro.', 'ok');
    } else if (isOldExtension) {
        showToast('La extensión ahora es .cgsf. Guárdalo para crear el archivo nuevo; el .cantoral se queda como está.', 'ok');
    }
}

// ============================================================================
// RECIENTES
// ============================================================================
// El navegador guarda el permiso sobre cada archivo, no una copia: siempre se abre lo que haya en el disco. Solo se
// puede en Chrome y Edge; en los demás el editor no sabe de qué archivo viene un cantoral y la lista no sale.

const MAX_RECENT = 6;
let recentQueue = Promise.resolve(); // los cambios de la lista, de uno en uno

const readRecent = async () => await handleStore('readonly', (st) => st.get('recent')).catch(() => null) || [];

/** Cambia la lista con edit(lista sin ese archivo) y la vuelve a pintar. */
function changeRecent(handle, edit) {
    recentQueue = recentQueue.then(async () => {
        const list = await readRecent();
        const isSame = await Promise.all(list.map((item) => item.handle.isSameEntry(handle).catch(() => false)));
        const next = edit(list.filter((_, i) => !isSame[i])).slice(0, MAX_RECENT);
        await handleStore('readwrite', (st) => st.put(next, 'recent'));
        renderRecent(next);
    }).catch(() => {}); // sin lista se puede seguir trabajando
    return recentQueue;
}

/** Pone un archivo el primero de la lista, al abrirlo o guardarlo. */
function rememberRecent(handle) {
    if (handle && !practice) changeRecent(handle, (others) => [{ handle, at: Date.now() }, ...others]);
}

function recentDate(at) {
    const day = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const date = new Date(at);
    const days = Math.round((day(new Date()) - day(date)) / 86400000);
    if (days <= 1) return `${days <= 0 ? 'Hoy' : 'Ayer'}, ${date.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}`;
    return date.toLocaleDateString('es', { day: 'numeric', month: 'long', ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
}

function renderRecent(list) {
    el.recent.classList.toggle('hidden', list.length === 0);
    el.recentList.replaceChildren(...list.map(({ handle, at }) => {
        const name = handle.name.replace(/\.cgsf$/i, '');
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'wy-recent-open';
        open.title = `Abrir ${handle.name}`;
        const title = document.createElement('strong');
        title.textContent = name;
        const when = document.createElement('small');
        when.textContent = recentDate(at);
        open.append(title, when);
        open.addEventListener('click', () => openRecent(handle));
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn-icon';
        remove.textContent = '×';
        remove.title = 'Quitar de la lista. El archivo no se borra';
        remove.setAttribute('aria-label', `Quitar ${name} de la lista`);
        remove.addEventListener('click', () => changeRecent(handle, (others) => others));
        const row = document.createElement('li');
        row.append(open, remove);
        return row;
    }));
}

let isOpeningRecent = false;

async function openRecent(handle) {
    if (isOpeningRecent || !confirmDiscard()) return;
    isOpeningRecent = true;
    el.recentList.classList.add('is-busy');
    try {
        if (await handle.requestPermission({ mode: 'read' }) !== 'granted') throw new Error('Falta el permiso para leer el archivo. Vuelve a pulsarlo y acepta, o usa «Abrir».');
        await openDocument(await handle.getFile(), handle);
    } catch (err) {
        if (err.name === 'NotFoundError') {
            changeRecent(handle, (others) => others);
            showToast(`No se encuentra «${handle.name}»: se ha borrado, o ha cambiado de nombre o de carpeta. Ábrelo con «Abrir».`, 'error');
        } else showToast(err.message, 'error');
    } finally {
        isOpeningRecent = false;
        el.recentList.classList.remove('is-busy');
    }
}

/** Pone en pantalla un documento que el servidor ya tiene en su carpeta de trabajo, y espera a que se vea como es. */
async function loadDocument(data, info) {
    const done = startLoading('Abriendo el cantoral…');
    try {
        await showDocument(data, info);
        el.loadingText.textContent = 'Colocando las canciones en sus páginas…';
        while (isMeasuring) await measuring; // al repartir las páginas se puede pedir otra
        await waitAtMost(document.fonts.load('400 11px DMSansPrint'), 5000);
        await waitAtMost(Promise.allSettled([...el.spread.querySelectorAll('img')].map((img) => img.decode())), 3000);
    } finally {
        done();
    }
}

async function showDocument({ id, content }, { name, handle = null, dirty = false }) {
    web?.closeDoc(state.docId); // el que había, para no llenar la memoria
    state.docId = id;
    showFileName(name);
    state.fileHandle = handle;
    state.lines = await refreshBnStyle(upgradeLegacyLayoutTex(content).split('\n'));
    state.imageRatios = {};
    state.sheetKey = '';
    state.selectedLineIdx = -1;
    state.alsoSelected = [];
    state.undoStack = [];
    state.redoStack = [];
    setDirty(dirty);
    setDocumentLoadedUI(true);
    updatePdfLink(null);

    state.metrics = null;
    repaginate(false);
    adoptRefTitles();
    loadMetrics();
}

async function pickDocument() {
    if (practice || state.isSaving || !confirmDiscard()) return;
    if (typeof window.showOpenFilePicker !== 'function') {
        el.inputLocalFile.value = '';
        el.inputLocalFile.click();
        return;
    }
    try {
        const [handle] = await window.showOpenFilePicker({
            types: [{ description: 'Cantoral (.cgsf) o LaTeX (.tex)', accept: { 'application/x-sf-cantoral': ['.cgsf', '.cantoral'], 'text/x-tex': ['.tex'] } }],
        });
        await openDocument(await handle.getFile(), handle);
    } catch (err) {
        if (err.name !== 'AbortError') showToast(err.message, 'error');
    }
}

let structure = null; // módulo admin/estructura-cantoral.mjs
let headArt = null; // módulo admin/cabeceras.mjs
let coverArt = null; // módulo admin/portadas.mjs

async function loadEditorStatus() {
    setDocumentLoadedUI(false);
    const done = startLoading('Cargando el editor…');
    try {
        [headArt, coverArt, chordSheets, structure] = await Promise.all([
            import('../cabeceras.mjs'), import('../portadas.mjs'), import('../hojas-acordes.mjs'), import('../estructura-cantoral.mjs'),
        ]);
        state.hasLualatex = (await editorApi('status')).hasLualatex;
        if (!state.hasLualatex) el.btnSaveCompile.title = 'LuaLaTeX no está instalado en este ordenador';
    } catch {
        showToast(`${isWeb ? 'No se ha podido cargar el editor.' : 'El panel no está actualizado.'} ${RESTART_HINT}`, 'error');
    }
    if (typeof window.showOpenFilePicker === 'function') await waitAtMost(readRecent().then(renderRecent), 1500);
    done();
    document.fonts.load('400 11px DMSansPrint').catch(() => {}); // la de las páginas, para tenerla al abrir un cantoral
}

const MULTICOL_FIX = String.raw`\raggedcolumns
% Si un bloque termina con un salto de columna, multicol reparte mal lo anterior: tras el salto se pone algo vacío
\makeatletter
\AddToHook{env/multicols*/end}{\par\ifdim\pagegoal=\maxdimen\ifvoid\colbreak@box\else\null\fi\fi}
\makeatother
`;

const OLD_INDEX_HEADING = String.raw`\vspace{0.85em}%
  {\noindent\color{navy}\fontseries{b}\selectfont\small #1\par}%
  \vspace{0.18em}{\noindent\color{linea}\rule{\linewidth}{0.85pt}\par}\vspace{0.3em}}`;
const INDEX_HEADING = String.raw`\vspace{2.3em}%
  {\noindent\color{navy}\fontseries{b}\selectfont\small #1\strut\par}%
  \nointerlineskip\vspace{1.5pt}{\noindent\color{linea}\rule{\linewidth}{0.85pt}\par}\vspace{0.4em}}`;

const HEADING_START = String.raw`\newcommand{\subseccionindice}[1]{%`;
const HEADING_RULE = String.raw`\vspace{1.5pt}{\noindent\color{linea}\rule`;
const HEADING_COLOR = String.raw`% Color de la raya del siguiente rótulo del índice, el de su apartado; sin él, o en blanco y negro, el de siempre
\def\colorlinea{}
\newcommand{\lineaindice}[1]{\gdef\colorlinea{#1}}
\newcommand{\ponerlinea}{%
  \ifdefined\sfimagen\gdef\colorlinea{}\fi
  \ifx\colorlinea\empty\color{linea}\else
    \definecolor{lineaapartado}{HTML}{\colorlinea}\color{lineaapartado}\gdef\colorlinea{}\fi}
`;

const OLD_BAND_STYLE = String.raw`\newcommand{\estiloapartado}[3]{\gdef\colorapartado{#1}\gdef\grisapartado{#2}\gdef\franjaapartado{#3}}`;
const BAND_STYLE = String.raw`\newcommand{\medidasfranja}{0x2.5}
\newcommand{\estiloapartado}[4][0x2.5]{\gdef\medidasfranja{#1}\gdef\colorapartado{#2}\gdef\grisapartado{#3}\gdef\franjaapartado{#4}}`;
const OLD_BAND = String.raw`\newcommand{\drawband}{%
  \ifnum\franjaapartado=1{\ponercolor
    \begin{tikzpicture}[remember picture,overlay]
      \fill[apartado] (current page.south west) rectangle ([yshift=2.5mm]current page.south east);
    \end{tikzpicture}}%
  \fi}`;
const BAND = String.raw`\def\leerfranja#1x#2;{\def\anchofranja{#1}\def\altofranja{#2}}
\newcommand{\drawband}{%
  \ifnum\franjaapartado>0{\ponercolor\expandafter\leerfranja\medidasfranja;%
    \begin{tikzpicture}[remember picture,overlay]
      \ifnum\franjaapartado=1
        \fill[apartado] (current page.south west) rectangle ([yshift=\altofranja mm]current page.south east);
      \else\ifodd\value{page}
        \fill[apartado] (current page.south east) rectangle ([xshift=-\anchofranja mm,yshift=\altofranja mm]current page.south east);
      \else
        \fill[apartado] (current page.south west) rectangle ([xshift=\anchofranja mm,yshift=\altofranja mm]current page.south west);
      \fi\fi
    \end{tikzpicture}}%
  \fi}`;

/** Da a los rótulos de los índices la raya del color de su apartado, en los cantorales que no la tenían. */
function colorIndexHeadings(tex) {
    let out = tex;
    if (out.includes(HEADING_START) && out.includes(HEADING_RULE)) {
        out = out.replace(HEADING_START, () => HEADING_COLOR + HEADING_START).replace(HEADING_RULE, () => HEADING_RULE.replace('\\color{linea}', '\\ponerlinea'));
    }
    if (!out.includes('\\newcommand{\\lineaindice}')) return out;
    // Aparte de lo anterior: un panel sin reiniciar pudo poner el preámbulo nuevo y no los colores
    const lines = out.split('\n');
    const colors = new Map(structure.readBook(lines).blocks.map(({ name, color }) => [name || 'Canciones', color]));
    return lines.flatMap((line, i) => {
        if (lines[i - 1]?.startsWith('\\lineaindice{')) return [line];
        const title = line.match(/^\\subseccionindice\{(.*)\}$/)?.[1];
        return title === undefined ? [line] : [...structure.indexLineTex(colors.get(unescapeTex(title))), line];
    }).join('\n');
}

function upgradeLegacyLayoutTex(tex) {
    let out = tex;
    // 1. Sustituir el antiguo \needspace{7\baselineskip} en \cancion (que en multicols provoca saltos prematuros)
    const oldCancion = [
        '\\newcommand{\\cancion}[5]{%',
        '  \\par\\needspace{7\\baselineskip}\\vspace{1.55em}%',
        '  \\phantomsection\\label{c#1}%',
        '  \\pdfbookmark[2]{#2. #3}{bm#1}%',
        '  \\settowidth{\\songnumw}{\\songnumfont #2.\\hspace{1.2mm}}%',
        '  {\\noindent\\hangindent=\\songnumw\\hangafter=1{\\songnumfont #2.\\hspace{1.2mm}}{\\songtitlefont #3}\\par}%',
        '  \\if\\relax\\detokenize{#4#5}\\relax',
        '    \\vspace{0.58em}%',
        '  \\else',
        '    \\nointerlineskip\\vspace{1.8pt}%',
        '    {\\noindent\\hspace*{\\songnumw}%',
        '      \\parbox[t]{\\dimexpr\\linewidth-\\songnumw\\relax}{%',
        '        \\footnotesize%',
        '        \\if\\relax\\detokenize{#4}\\relax\\else{\\color{gris}\\textit{#4}}\\fi',
        '        \\if\\relax\\detokenize{#5}\\relax\\else\\hfill\\mbox{\\normalfont\\footnotesize\\color{ink}#5}\\fi',
        '      }\\par}%',
        '    \\vspace{0.58em}%',
        '  \\fi}',
    ].join('\n');
    const newCancion = [
        '\\newcommand{\\cancion}[5]{%',
        '  \\par\\penalty-100\\vspace{1.55em}%',
        '  \\phantomsection\\label{c#1}%',
        '  \\pdfbookmark[2]{#2. #3}{bm#1}%',
        '  \\settowidth{\\songnumw}{\\songnumfont #2.\\hspace{1.2mm}}%',
        '  \\vbox{%',
        '    {\\noindent\\hangindent=\\songnumw\\hangafter=1{\\songnumfont #2.\\hspace{1.2mm}}{\\songtitlefont #3}\\par}%',
        '    \\if\\relax\\detokenize{#4#5}\\relax\\else',
        '      \\nointerlineskip\\vspace{1.8pt}%',
        '      {\\noindent\\hspace*{\\songnumw}%',
        '        \\parbox[t]{\\dimexpr\\linewidth-\\songnumw\\relax}{%',
        '          \\footnotesize%',
        '          \\if\\relax\\detokenize{#4}\\relax\\else{\\color{gris}\\textit{#4}}\\fi',
        '          \\if\\relax\\detokenize{#5}\\relax\\else\\hfill\\mbox{\\normalfont\\footnotesize\\color{ink}#5}\\fi',
        '        }\\par}%',
        '    \\fi}%',
        '  \\nobreak\\vskip 0.58em\\nobreak}',
    ].join('\n');
    if (out.includes(oldCancion)) {
        out = out.replace(oldCancion, newCancion);
    }
    // 2. En los bloques de canciones (a partir de la primera \cancion), usar multicols* para que [sf:pagebreak] no rebalancee columnas
    const firstSongPos = out.indexOf('\\cancion{');
    if (firstSongPos !== -1) {
        const songMcStart = out.lastIndexOf('\\begin{multicols}{2}', firstSongPos);
        if (songMcStart !== -1) {
            const before = out.slice(0, songMcStart);
            const after = out.slice(songMcStart)
                .replace(/\\begin\{multicols\}\{2\}/g, '\\begin{multicols*}{2}')
                .replace(/\\end\{multicols\}/g, '\\end{multicols*}');
            out = before + after;
        }
    }
    // 3. Sustituir \estrofa % [sf:blank] por \par\vspace*{1.05em} % [sf:blank] para que TeX no descarte el espacio al principio de una columna/página
    out = out.replace(/^\\estrofa(\s+% \[sf:blank\])$/gm, '\\par\\vspace*{1.05em}$1');
    // 4. Actualizar márgenes antiguos (inner=13mm,outer=13mm,columnsep=8mm) para que quepan líneas de 39 caracteres sin partirse
    out = out.replace(
        'inner=13mm,outer=13mm,headsep=4mm,footskip=7mm,columnsep=8mm',
        'inner=10mm,outer=9mm,headsep=4mm,footskip=7mm,columnsep=6mm'
    );
    out = out.replace(/\\setlength\{\\columnsep\}\{8mm\}/g, '\\setlength{\\columnsep}{6mm}');
    // 5. Un salto de columna al final de un bloque descolocaba la última página (corregido también en plantillas/preambulo.tex)
    if (!out.includes('env/multicols*/end')) out = out.replace('\\raggedcolumns\n', () => MULTICOL_FIX);
    // 6. Los títulos de dentro de los índices se confundían con lo de arriba (corregido también en plantillas/preambulo.tex)
    out = colorIndexHeadings(out.replace(OLD_INDEX_HEADING, () => INDEX_HEADING));
    // 7. La banda inferior era el doble de alta
    out = out.replace('\\fill[apartado] (current page.south west) rectangle ([yshift=5mm]', '\\fill[apartado] (current page.south west) rectangle ([yshift=2.5mm]');
    // 8. Al pie solo podía ir una línea, siempre igual de alta
    if (out.includes(OLD_BAND_STYLE) && out.includes(OLD_BAND)) out = out.replace(OLD_BAND_STYLE, () => BAND_STYLE).replace(OLD_BAND, () => BAND);
    // Lo de arriba de cada página era más pequeño (corregido también en plantillas/preambulo.tex)
    out = out.replace(/(\\drawthumb(?:left|right)\{)\\scriptsize(?=\\color\{gris\})/g, (_, start) => `${start}\\fontsize{7.5}{9}\\selectfont`);
    // 9. Las cabeceras ilustradas, con los estilos de ahora
    out = headArt.upgradeHeads(out);
    // 10. Los acordes que caben en tres trastes se dibujaban en cuatro, o en tres más bajos
    out = chordSheets.upgradeRows(out);
    // 11. Todas las canciones llevaban la misma letra, en dos columnas
    return structure.upgradeLook(out);
}

/** Pregunta dónde guardar. null si se cancela; { handle: null } si el navegador solo permite descargar. */
async function askSaveTarget() {
    if (typeof window.showSaveFilePicker === 'function') {
        try {
            const handle = await window.showSaveFilePicker({
                suggestedName: state.currentFile,
                types: PICKER_TYPES,
                ...(state.fileHandle ? { startIn: state.fileHandle } : {}), // la misma carpeta
            });
            return { handle, name: handle.name };
        } catch (err) {
            if (err.name === 'AbortError') return null;
            throw err;
        }
    }
    const name = (prompt('Nombre del cantoral (se descargará):', state.currentFile) || '').trim();
    return name ? { handle: null, name: `${name.replace(/\.(cgsf|cantoral)$/i, '')}.cgsf` } : null;
}

/** Escribe el documento de la carpeta de trabajo en el .cgsf del usuario. */
async function writeArchive(target) {
    const blob = web ? await web.packDoc(state.docId) : await fetch(`/api/cantoral-editor/archivo?id=${state.docId}`).then((res) => {
        if (!res.ok) throw new Error('No se ha podido crear el archivo .cgsf.');
        return res.blob();
    });
    if (target.handle) {
        const writable = await target.handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return;
    }
    const url = URL.createObjectURL(blob);
    downloadUrl(url, target.name);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function downloadUrl(url, name) {
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
}

function setSaving(active) {
    state.isSaving = active;
    el.btnSaveTex.disabled = active;
    el.btnSaveAs.disabled = active;
    el.btnRefreshLyrics.disabled = active;
    el.btnSongs.disabled = active;
    el.btnInsPage.disabled = active;
    el.btnCover.disabled = active;
    el.btnSaveCompile.disabled = active || !state.hasLualatex;
}

/** Manda el texto a la carpeta de trabajo y devuelve lo que se ha mandado. */
async function syncDocument() {
    const content = upgradeLegacyLayoutTex(state.lines.join('\n'));
    state.lines = content.split('\n');
    await editorApi('save', { id: state.docId, content });
    return content;
}

/** Devuelve true si ha quedado guardado. */
async function saveDocument(saveAs = false) {
    if (state.isSaving || !state.docId) return false;
    if (practice) {
        setDirty(false);
        showToast(`${state.currentFile} guardado (es una demostración: no se crea ningún archivo).`, 'ok');
        return true;
    }
    setSaving(true);
    try {
        // Lo primero, los permisos: el navegador solo los concede justo después de la pulsación
        let target = { handle: state.fileHandle, name: state.currentFile };
        if (saveAs || !target.handle) target = await askSaveTarget();
        else if (await target.handle.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('No se ha guardado: falta el permiso para escribir en el archivo.');
        if (!target) return false;

        const content = await syncDocument();
        await writeArchive(target);
        state.fileHandle = target.handle;
        rememberRecent(target.handle);
        showFileName(target.name);
        if (state.lines.join('\n') === content) setDirty(false);
        const overlapPages = [...new Set(state.overlaps.values())];
        if (overlapPages.length > 0) showToast(`Guardado, pero hay imágenes que pisan contenido en la pág. ${overlapPages.join(', ')}.`, 'error');
        else showToast(target.handle ? `${target.name} guardado.` : `${target.name} descargado.`, 'ok');
        return true;
    } catch (err) {
        showToast(err.message, 'error');
        return false;
    } finally {
        setSaving(false);
    }
}

/** Nombre del documento; en la barra se ve sin la extensión. */
function showFileName(name) {
    state.currentFile = name;
    el.fileName.value = name.replace(/\.(cgsf|cantoral)$/i, '');
}

/** Aplica lo escrito en la barra: cambia el nombre del cantoral y, si ya está en el disco, el de su archivo. */
async function applyFileName() {
    const stem = el.fileName.value.replace(/\.(cgsf|cantoral)$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').replace(/^[\s.]+|[\s.]+$/g, '');
    const previous = state.currentFile;
    const oldHandle = state.fileHandle;
    const name = `${stem}.cgsf`;
    if (!stem || name === previous || state.isSaving) {
        showFileName(previous);
        return;
    }
    showFileName(name);
    if (!oldHandle) return; // aún no está en el disco: el nombre se usará al guardar

    // No se usa handle.move(): pisa sin avisar otro archivo que se llame igual. La ventana de guardar sí avisa.
    if (!await saveDocument(true)) {
        showFileName(previous);
        return;
    }
    if (typeof oldHandle.remove !== 'function' || await oldHandle.isSameEntry(state.fileHandle)) return;
    if (!confirm(`Guardado como «${state.currentFile}».\n\n¿Borrar el archivo anterior, «${previous}»?`)) return;
    try {
        await oldHandle.remove();
        changeRecent(oldHandle, (others) => others);
        showToast(`El cantoral ahora se llama ${state.currentFile}.`, 'ok');
    } catch {
        showToast(`No se ha podido borrar ${previous}: puedes borrarlo tú desde su carpeta.`, 'error');
    }
}

/**
 * Página pública: sin LuaLaTeX, el PDF lo hace el navegador al imprimir. Compone todas las páginas en una zona que
 * no se ve y, cuando están listas, enseña cómo guardarlas como PDF.
 */
async function preparePrint() {
    if (state.isSaving || !state.docId) return;
    if (state.crop) endCrop();
    setSaving(true);
    el.pdfOverlayText.textContent = `Preparando ${state.pages.length} páginas…`;
    el.pdfOverlay.classList.remove('hidden');
    const turn = practiceTurn;
    try {
        await new Promise((done) => { setTimeout(done, practice ? 900 : 30); }); // que se vea el aviso
        if (turn !== practiceTurn) return;
        closePrint();
        const sheet = document.createElement('div');
        sheet.id = 'wy-print';
        document.body.append(sheet);
        const { selectedLineIdx, showMarkers } = state;
        Object.assign(state, { selectedLineIdx: -1, showMarkers: false }); // en el papel no salen
        try {
            for (const page of state.pages) {
                const node = document.createElement('div');
                sheet.append(node);
                renderPageInto(node, page, page.pageNum % 2 === 1);
                node.id = `pagina-${page.pageNum}`;
            }
        } finally {
            Object.assign(state, { selectedLineIdx, showMarkers });
        }
        // Las entradas del índice, como enlaces: el PDF los conserva
        for (const row of sheet.querySelectorAll('.wy-idx-entry')) {
            const link = document.createElement('a');
            link.className = row.className;
            link.style.cssText = row.style.cssText;
            link.href = `#pagina-${row.dataset.page}`;
            link.append(...row.childNodes);
            row.replaceWith(link);
        }
        for (const text of sheet.querySelectorAll('.wy-link')) {
            const link = document.createElement('a');
            link.className = text.className;
            link.href = text.dataset.href;
            link.append(...text.childNodes);
            text.replaceWith(link);
        }
        await Promise.all([document.fonts.ready, ...Array.from(sheet.querySelectorAll('img'), (img) => img.decode().catch(() => {}))]);
        if (turn !== practiceTurn) return;
        resolveChordCollisions(sheet, 1);
        const pages = [...new Set(state.overlaps.values())];
        el.printWarning.textContent = pages.length > 0 ? `Hay imágenes que pisan contenido en la pág. ${pages.join(', ')}.` : '';
        el.printModal.classList.remove('hidden');
        el.btnPrint.focus();
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        if (turn === practiceTurn) setSaving(false);
        el.pdfOverlay.classList.add('hidden');
    }
}

function closePrint() {
    el.printModal?.classList.add('hidden');
    document.getElementById('wy-print')?.remove();
}

function openPrintDialog() {
    if (practice) {
        closePrint();
        showToast('Aquí se abriría la ventana de impresión (es una demostración).', 'ok');
        return;
    }
    const title = document.title;
    document.title = state.currentFile.replace(/\.cgsf$/i, ''); // el nombre que propone el navegador para el PDF
    window.addEventListener('afterprint', () => {
        document.title = title;
        closePrint();
    }, { once: true });
    window.print();
}

/** Compila el PDF y lo descarga aparte. Si el cantoral ya tiene archivo, antes lo guarda. */
async function compileDocument() {
    if (state.isSaving || !state.docId) return;
    setSaving(true);
    el.pdfOverlayText.textContent = 'Compilando el PDF con LuaLaTeX...';
    el.pdfOverlay.classList.remove('hidden');
    if (practice) {
        const turn = practiceTurn;
        await new Promise((done) => { setTimeout(done, 1800); });
        if (turn !== practiceTurn) return;
        setSaving(false);
        el.pdfOverlay.classList.add('hidden');
        el.btnOpenPdf.classList.remove('hidden');
        showToast(`${state.currentFile.replace(/\.cgsf$/i, '.pdf')} descargado (es una demostración: no se crea ningún archivo).`, 'ok');
        return;
    }
    try {
        const target = { handle: state.fileHandle, name: state.currentFile };
        if (target.handle && await target.handle.requestPermission({ mode: 'readwrite' }) !== 'granted') target.handle = null;
        const content = await syncDocument();
        if (target.handle) {
            await writeArchive(target);
            if (state.lines.join('\n') === content) setDirty(false);
        }
        const data = await editorApi('compile', { id: state.docId });
        el.logPre.textContent = data.log;
        el.btnShowLog.classList.remove('hidden');
        updatePdfLink(data.pdf);
        const pdfName = state.currentFile.replace(/\.cgsf$/i, '.pdf');
        downloadUrl(`/api/cantoral-editor/pdf?id=${state.docId}`, pdfName);
        showToast(`${pdfName} descargado (${data.seconds} s).${state.dirty ? ' El cantoral sigue sin guardar.' : ''}`, 'ok');
    } catch (err) {
        if (err.log) {
            el.logPre.textContent = err.log;
            el.btnShowLog.classList.remove('hidden');
            el.logModal.classList.remove('hidden');
        }
        showToast(err.message, 'error');
    } finally {
        setSaving(false);
        el.pdfOverlay.classList.add('hidden');
    }
}
