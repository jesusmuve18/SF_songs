// MODELO
const INICIAL = JSON.stringify([]);
const TITULO = `<h2>Sesiones</h2>`;
const ADD_SESION = `<img src="images/add.svg" id="add-sesion-icon">`;
const EDIT = `images/edit.svg`;
const ID_EDIT = `edit-sesion-icon`;
const ID_EDIT_TITLE = `edit-title-icon`;
const REMOVE = `images/bin.svg`;
const ID_REMOVE_SESION = `remove-sesion-icon`;
const ID_REMOVE_SONG = `remove-song-icon`;
const ADD_SONG = `images/add.svg`;
const ID_ADD_SONG = `add-song-icon`;
const SAVE_SESION = `images/save.svg`;
const ID_SAVE_SESION = `save-sesion-icon`;
const ICONO_VOLVER = `<svg id="pagina-principal" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>`;
const ACCEPT = `images/accept.svg`
const ID_ACCEPT = `accept-icon`
const CANCEL = `images/cancel.svg`
const ID_CANCEL = `cancel-icon`

const SELECTED_STYLE='selected';
const NOT_SELECTED_STYLE='not-selected';



let visible='visible-list-item';
let oculto='hidden';

localStorage.setItem('sesiones', localStorage.getItem('sesiones') || INICIAL);
// localStorage.setItem('sesiones', INICIAL);

let sesiones = JSON.parse(localStorage.getItem('sesiones'));
let titulo_sesion;


function guardarSesiones(){
    localStorage.setItem('sesiones', JSON.stringify(sesiones));
}

function escaparHtml(texto) {
    return String(texto)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function extraerBaseCancion(href) {
    if (typeof href !== 'string') return null;
    const limpia = href.trim();
    const match = limpia.match(/(?:^|\/)songs\/([^/?#]+)\.html$/i);
    if (!match) return null;
    try {
        const base = decodeURIComponent(match[1]);
        if (!base || base.includes('..') || base.includes('/') || base.includes('\\')) return null;
        return base;
    } catch {
        return null;
    }
}

function reconstruirCancionDesdeBase(base) {
    if (typeof base !== 'string') return null;
    const limpia = base.trim().replace(/\.html$/i, '');
    if (!limpia || limpia.includes('..') || limpia.includes('/') || limpia.includes('\\')) return null;
    const guion = limpia.indexOf('-');
    const titulo = (guion >= 0 ? limpia.slice(0, guion) : limpia).replace(/_/g, ' ');
    const autor = (guion >= 0 ? limpia.slice(guion + 1) : '').replace(/_/g, ' ');
    return {
        titulo: escaparHtml(titulo),
        autor: escaparHtml(autor),
        href: `./songs/${encodeURI(limpia)}.html`,
    };
}

function validarYNormalizarSesion(cruda) {
    if (!Array.isArray(cruda) || typeof cruda[0] !== 'string') return null;
    const tituloSesion = cruda[0].trim();
    if (!tituloSesion) return null;

    const resultado = [escaparHtml(tituloSesion)];

    for (const item of cruda.slice(1)) {
        if (typeof item === 'string') {
            const cancion = reconstruirCancionDesdeBase(item);
            if (!cancion) return null;
            resultado.push(cancion);
        } else if (item && typeof item === 'object' && typeof item.titulo === 'string' && typeof item.href === 'string') {
            const base = extraerBaseCancion(item.href);
            if (!base) return null;
            resultado.push({
                titulo: escaparHtml(item.titulo.trim()),
                autor: escaparHtml(typeof item.autor === 'string' ? item.autor.trim() : ''),
                href: `./songs/${encodeURI(base)}.html`,
            });
        } else {
            return null;
        }
    }

    return resultado;
}

function generarEnlaceSesion(id) {
    const sesion = sesiones[id];
    if (!sesion) return null;

    const compacta = [sesion[0]];
    for (let i = 1; i < sesion.length; i++) {
        const base = extraerBaseCancion(sesion[i].href);
        if (base) {
            compacta.push(base);
        } else {
            compacta.push({
                titulo: sesion[i].titulo || '',
                autor: sesion[i].autor || '',
                href: sesion[i].href || '',
            });
        }
    }

    const baseUrl = `${location.origin}${location.pathname}`;
    return `${baseUrl}#importar=${encodeURIComponent(JSON.stringify(compacta))}`;
}

async function compartirSesionContr(id) {
    const enlace = generarEnlaceSesion(id);
    if (!enlace) return;
    const nombre = sesiones[id][0];

    if (navigator.share) {
        try {
            await navigator.share({
                title: `Sesión: ${nombre}`,
                text: `Te comparto la sesión "${nombre}" de SF_songs`,
                url: enlace,
            });
            return;
        } catch (err) {
            if (err && err.name === 'AbortError') return;
        }
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
            await navigator.clipboard.writeText(enlace);
            alert(`Enlace de la sesión "${nombre}" copiado al portapapeles`);
            return;
        } catch {
            // Fallback al prompt
        }
    }

    window.prompt(`Copia este enlace para compartir la sesión "${nombre}":`, enlace);
}

(function importarSesionDesdeEnlace() {
    const PREFIJO = '#importar=';
    if (!location.hash.startsWith(PREFIJO)) return;
    try {
        const datos = JSON.parse(decodeURIComponent(location.hash.slice(PREFIJO.length)));
        const nueva = validarYNormalizarSesion(datos);
        if (!nueva) throw new Error('formato');

        const idx = sesiones.findIndex(s => s[0] === nueva[0]);
        if (idx >= 0) {
            const sustituir = window.confirm(
                `Ya tienes una sesión llamada "${nueva[0]}".\n\n¿Quieres sustituirla? (Pulsa Cancelar para guardarla como copia)`
            );
            if (sustituir) {
                sesiones[idx] = nueva;
            } else {
                let copia = 2;
                let nombreCopia = `${nueva[0]} (${copia})`;
                while (sesiones.some(s => s[0] === nombreCopia)) {
                    copia++;
                    nombreCopia = `${nueva[0]} (${copia})`;
                }
                nueva[0] = nombreCopia;
                sesiones.push(nueva);
            }
        } else {
            sesiones.push(nueva);
        }

        guardarSesiones();
        alert(`Sesión "${nueva[0]}" añadida a tus sesiones`);
    } catch {
        alert('El enlace de la sesión no es válido');
    }
    history.replaceState(null, '', location.pathname);
})();

async function loadIndex(filename) {
    let text;
    try {
        const response = await fetch(`${filename}?t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) {
            throw new Error('Error al cargar el archivo');
        }
        text = await response.text();

    } catch (error) {
        text = 'Error al cargar el archivo: ' + error.message;
    }

    return text;
}

let lyricsMapSesion = null;
let lyricsCacheSesion = new Map();
let itemMetaCacheSesion = new WeakMap();
let selectedSeccionAdd = null;
let currentAddSesionId = null;

function normalizeSearchText(str) {
    return (str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function boundedEditDistance(a, b, maxDist) {
    const la = a.length;
    const lb = b.length;
    if (Math.abs(la - lb) > maxDist) return maxDist + 1;
    if (a === b) return 0;
    if (maxDist === 0) return 1;

    let prevPrev = new Array(lb + 1);
    let prev = new Array(lb + 1);
    let curr = new Array(lb + 1);
    for (let j = 0; j <= lb; j++) prev[j] = j;

    for (let i = 1; i <= la; i++) {
        curr[0] = i;
        let rowMin = curr[0];
        const ca = a.charCodeAt(i - 1);
        for (let j = 1; j <= lb; j++) {
            const cb = b.charCodeAt(j - 1);
            const cost = ca === cb ? 0 : 1;
            let val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
            if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === cb) {
                val = Math.min(val, prevPrev[j - 2] + 1);
            }
            curr[j] = val;
            if (val < rowMin) rowMin = val;
        }
        if (rowMin > maxDist) return maxDist + 1;
        const tmp = prevPrev;
        prevPrev = prev;
        prev = curr;
        curr = tmp;
    }
    return prev[lb];
}

function allowedEdits(tokenLen) {
    if (tokenLen <= 3) return 0;
    if (tokenLen <= 6) return 1;
    return 2;
}

function tokenMatchDistance(token, fullNorm, words, isLastToken) {
    if (!token) return 0;
    if (fullNorm.includes(token)) return 0;

    const maxDist = allowedEdits(token.length);
    if (maxDist === 0) return -1;

    let best = maxDist + 1;
    for (let i = 0; i < words.length; i++) {
        const w = words[i];
        if (w.length < 2) continue;
        const d = boundedEditDistance(token, w, maxDist);
        if (d < best) best = d;
        if (best === 1) return 1;
        if (isLastToken && w.length > token.length) {
            const dp = boundedEditDistance(token, w.slice(0, token.length), maxDist);
            if (dp < best) best = dp;
            if (best === 1) return 1;
        }
    }
    return best <= maxDist ? best : -1;
}

function matchTokens(tokens, fullNorm, words) {
    if (!fullNorm) return -1;
    let totalDist = 0;
    for (let i = 0; i < tokens.length; i++) {
        const d = tokenMatchDistance(tokens[i], fullNorm, words, i === tokens.length - 1);
        if (d < 0) return -1;
        totalDist += d;
    }
    return totalDist;
}

function getSongBaseFromHref(href) {
    const file = (href || '').split('/').pop() || '';
    return decodeURIComponent(file.replace(/\.html$/i, ''));
}

function getAddItemMeta(li) {
    let meta = itemMetaCacheSesion.get(li);
    if (meta) return meta;

    const link = li.querySelector('a');
    const href = link ? link.getAttribute('href') || '' : '';
    const numEl = li.querySelector('#list-number');
    const titleEl = li.querySelector('#song-title');
    const authorEl = li.querySelector('#author');
    const number = numEl ? numEl.textContent.trim() : '';
    const title = titleEl ? titleEl.textContent.trim() : '';
    const author = authorEl ? authorEl.textContent.trim() : '';

    const titleNorm = normalizeSearchText(title);
    const authorNorm = normalizeSearchText(author);
    const combinedNorm = normalizeSearchText(`${title} ${author}`);

    meta = {
        base: getSongBaseFromHref(href),
        href,
        number,
        title,
        author,
        titleNorm,
        titleWords: titleNorm ? titleNorm.split(' ') : [],
        authorNorm,
        authorWords: authorNorm ? authorNorm.split(' ') : [],
        combinedNorm,
        combinedWords: combinedNorm ? combinedNorm.split(' ') : [],
    };
    itemMetaCacheSesion.set(li, meta);
    return meta;
}

function getLyricsEntrySesion(base) {
    if (!lyricsMapSesion || !base || !lyricsMapSesion[base]) return null;
    let entry = lyricsCacheSesion.get(base);
    if (entry) return entry;

    const raw = lyricsMapSesion[base];
    const rawLines = raw.split('\n');
    const norm = normalizeSearchText(raw);
    entry = { rawLines, norm };
    lyricsCacheSesion.set(base, entry);
    return entry;
}

function findLyricsSnippetSesion(lyricsEntry, queryNorm) {
    if (!lyricsEntry || !lyricsEntry.rawLines.length) return '';
    for (let i = 0; i < lyricsEntry.rawLines.length; i++) {
        const line = lyricsEntry.rawLines[i];
        if (normalizeSearchText(line).includes(queryNorm)) return line;
    }
    for (let i = 0; i < lyricsEntry.rawLines.length - 1; i++) {
        const pair = `${lyricsEntry.rawLines[i]} ${lyricsEntry.rawLines[i + 1]}`;
        if (normalizeSearchText(pair).includes(queryNorm)) return pair;
    }
    return '';
}

function scoreSongSesion(meta, queryNorm, tokens, allowLyricsSearch) {
    if (meta.titleNorm === queryNorm) return { score: 1000, snippet: '' };
    if (meta.titleNorm.startsWith(queryNorm)) {
        const nextChar = meta.titleNorm.charAt(queryNorm.length);
        const wordBonus = nextChar === ' ' ? 40 : 0;
        const lenPenalty = Math.min(30, meta.titleNorm.length * 0.5);
        return { score: 860 + wordBonus - lenPenalty, snippet: '' };
    }
    if (meta.titleWords.includes(queryNorm)) {
        return { score: 780 - Math.min(30, meta.titleNorm.length * 0.5), snippet: '' };
    }
    if (meta.titleNorm.includes(queryNorm)) {
        return { score: 720 - Math.min(30, meta.titleNorm.length * 0.5), snippet: '' };
    }

    const titleDist = matchTokens(tokens, meta.titleNorm, meta.titleWords);
    if (titleDist === 0) return { score: 650 - Math.min(30, meta.titleNorm.length * 0.5), snippet: '' };
    if (titleDist > 0) return { score: 540 - titleDist * 40, snippet: '' };

    if (meta.authorNorm === queryNorm) return { score: 480, snippet: '' };
    if (meta.authorNorm.includes(queryNorm)) return { score: 440, snippet: '' };

    const combinedDist = matchTokens(tokens, meta.combinedNorm, meta.combinedWords);
    if (combinedDist === 0) return { score: 400, snippet: '' };
    if (combinedDist > 0) return { score: 340 - combinedDist * 30, snippet: '' };

    if (allowLyricsSearch) {
        const lyricsEntry = getLyricsEntrySesion(meta.base);
        if (lyricsEntry && lyricsEntry.norm.includes(queryNorm)) {
            return { score: 220, snippet: findLyricsSnippetSesion(lyricsEntry, queryNorm) };
        }
    }
    return null;
}

async function ensureLyricsLoadedSesion() {
    if (lyricsMapSesion) return;
    try {
        const res = await fetch(`./songs/0-lyrics.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        lyricsMapSesion = await res.json();
        lyricsCacheSesion.clear();
        const input = document.getElementById('barra-busqueda-canciones-sesion');
        if (input && input.value.trim() !== '') {
            busqueda(input.value);
        }
    } catch {
        // Si no existe 0-lyrics.json, sigue buscando por título y autor
    }
}

function getSesionSearchResultsContainer() {
    const container = document.getElementById('lista-canciones-add');
    if (!container) return null;
    let resDiv = document.getElementById('resultados-busqueda-sesion');
    if (!resDiv) {
        resDiv = document.createElement('div');
        resDiv.id = 'resultados-busqueda-sesion';
        resDiv.className = oculto;
        resDiv.innerHTML = '<ol></ol><p id="resultados-busqueda-sesion-vacio" class="sesiones-vacio hidden">No se han encontrado resultados</p>';
        container.appendChild(resDiv);
    }
    return resDiv;
}

function busqueda(w) {
    const container = document.getElementById('lista-canciones-add');
    if (!container) return;

    const enlaces = container.querySelector('#enlaces');
    const sections = container.querySelectorAll('.seccion-indice');
    const resultsDiv = getSesionSearchResultsContainer();
    const queryNorm = normalizeSearchText(w);

    if (!queryNorm) {
        if (enlaces) enlaces.classList.remove(oculto);
        if (resultsDiv) resultsDiv.classList.add(oculto);
        sections.forEach((sec) => {
            const show = !selectedSeccionAdd || selectedSeccionAdd.innerHTML === sec.id || selectedSeccionAdd.innerHTML === 'Todas';
            sec.classList.toggle(oculto, !show);
            sec.querySelectorAll('li').forEach((li) => {
                li.classList.remove(oculto);
                li.classList.add(visible);
            });
        });
        return;
    }

    if (enlaces) enlaces.classList.add(oculto);

    const tokens = queryNorm.split(' ');
    const allowLyricsSearch = queryNorm.length >= 3;
    const matches = [];

    sections.forEach((sec) => {
        const secAllowed = !selectedSeccionAdd || selectedSeccionAdd.innerHTML === sec.id || selectedSeccionAdd.innerHTML === 'Todas';
        sec.classList.add(oculto);
        if (!secAllowed) return;

        sec.querySelectorAll('li').forEach((li) => {
            const meta = getAddItemMeta(li);
            const res = scoreSongSesion(meta, queryNorm, tokens, allowLyricsSearch);
            if (res) matches.push({ meta, score: res.score, snippet: res.snippet });
        });
    });

    matches.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.meta.title.localeCompare(b.meta.title, 'es');
    });

    const ol = resultsDiv.querySelector('ol');
    const emptyMsg = resultsDiv.querySelector('#resultados-busqueda-sesion-vacio');
    ol.innerHTML = '';

    if (matches.length === 0) {
        emptyMsg.classList.remove(oculto);
    } else {
        emptyMsg.classList.add(oculto);
        const frag = document.createDocumentFragment();
        matches.forEach((m) => {
            const li = document.createElement('li');
            li.className = visible;
            li.dataset.myId = currentAddSesionId;

            const numSpan = document.createElement('span');
            numSpan.id = 'list-number';
            numSpan.textContent = m.meta.number;

            const a = document.createElement('a');
            a.href = m.meta.href;

            const titleSpan = document.createElement('span');
            titleSpan.id = 'song-title';
            titleSpan.dataset.myId = currentAddSesionId;
            titleSpan.textContent = m.meta.title;
            a.appendChild(titleSpan);

            const authorSpan = document.createElement('span');
            authorSpan.id = 'author';
            authorSpan.dataset.myId = currentAddSesionId;
            authorSpan.textContent = m.meta.author;
            a.appendChild(authorSpan);

            if (m.snippet) {
                const snippetSpan = document.createElement('span');
                snippetSpan.className = 'lyrics-match';
                snippetSpan.textContent = `«${m.snippet}»`;
                a.appendChild(snippetSpan);
            }

            li.appendChild(numSpan);
            li.appendChild(a);
            li.addEventListener('click', (ev) => {
                ev.preventDefault();
                updateSongContr(currentAddSesionId, li);
            });
            frag.appendChild(li);
        });
        ol.appendChild(frag);
    }

    resultsDiv.classList.remove(oculto);
}

// VISTAS

const DOVE_ICONS = {
    default: { bg: '#aec4db', icon: 'images/design/icons/paloma_default.svg', label: 'Normal' },
    coral:   { bg: '#e99469', icon: 'images/design/icons/paloma_coral.svg',   label: 'Rojo' },
    gold:    { bg: '#ecd189', icon: 'images/design/icons/paloma_gold.svg',    label: 'Amarillo' },
    peach:   { bg: '#f2b476', icon: 'images/design/icons/paloma_peach.svg',   label: 'Naranja' },
    blue:    { bg: '#aec4db', icon: 'images/design/icons/paloma_blue.svg',    label: 'Azul' },
};

function cargarIconosSesiones() {
    try {
        return JSON.parse(localStorage.getItem('sesion_iconos') || '{}') || {};
    } catch {
        return {};
    }
}

function guardarIconosSesiones(map) {
    localStorage.setItem('sesion_iconos', JSON.stringify(map));
}

function iconoPorDefectoParaTitulo(titulo) {
    const norm = String(titulo || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
    if (norm.startsWith('eucaristia')) return 'coral';
    if (norm.startsWith('oracion')) return 'gold';
    return 'default';
}

function obtenerClaveIconoSesion(titulo) {
    const map = cargarIconosSesiones();
    if (map[titulo] && DOVE_ICONS[map[titulo]]) {
        return map[titulo];
    }
    return iconoPorDefectoParaTitulo(titulo);
}

function obtenerIconoSesion(titulo) {
    return DOVE_ICONS[obtenerClaveIconoSesion(titulo)] || DOVE_ICONS.default;
}

function indexView(sesiones){
    let res = `<div class="search-pill-wrap">
        <input type="search" id="buscar-sesiones" placeholder="Buscar" autocomplete="off">
        <svg class="search-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7.5"/><line x1="20.5" y1="20.5" x2="16.5" y2="16.5"/></svg>
    </div>`;

    if (sesiones.length === 0) {
        return res + `<p class="sesiones-vacio">Todavía no tienes sesiones. Pulsa + para crear una.</p>`;
    }

    res += `<ul id="lista-sesiones-ul">`;
    let i = 0;

    sesiones.forEach(s => {
        const pal = obtenerIconoSesion(s[0]);
        const count = Math.max(0, s.length - 1);
        const countLabel = count === 1 ? '1 canción' : `${count} canciones`;

        res += `<li id="entrada-sesion" data-my-id="${i}" data-title="${String(s[0]).toLowerCase()}">
              <span class="sesion-dove-badge" style="background-color: ${pal.bg};" data-my-id="${i}"><img src="${pal.icon}" alt="" data-my-id="${i}"></span>
              <span class="sesion-item-info" data-my-id="${i}">
                  <span id="entrada-sesion-titulo" data-my-id="${i}">${s[0]}</span>
                  <span class="sesion-item-count" data-my-id="${i}">${countLabel}</span>
              </span>
              <div class="sesion-menu-wrap">
                  <button type="button" class="sesion-more-btn" data-my-id="${i}" title="Opciones" aria-label="Opciones">
                      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>
                  </button>
                  <div class="sesion-dropdown hidden">
                      <button type="button" id="editar-sesion" class="sesion-dropdown-item" data-my-id="${i}">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                          <span>Editar</span>
                      </button>
                      <button type="button" id="compartir-sesion" class="sesion-dropdown-item" data-my-id="${i}">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                          <span>Compartir</span>
                      </button>
                      <button type="button" id="eliminar-sesion" class="sesion-dropdown-item danger" data-my-id="${i}">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                          <span>Borrar</span>
                      </button>
                  </div>
              </div></li>`;
        i++;
    });

    res += `</ul>`;
    return res;
}

function editSesionView(id){
    const currentIconKey = obtenerClaveIconoSesion(sesiones[id][0]);

    let res = `<div class="edit-toolbar-sesion">
        <button id="add-cancion" data-my-id="${id}"><img src="${ADD_SONG}" data-my-id="${id}" id="${ID_ADD_SONG}"><span data-my-id="${id}">Añadir canción</span></button>
        <button id="guardar-sesion" data-my-id="${id}"><img src="${SAVE_SESION}" data-my-id="${id}" id="${ID_SAVE_SESION}"><span data-my-id="${id}">Listo</span></button>
    </div>`;

    res += `<div class="icon-picker-sesion">
        <span class="icon-picker-label">Icono:</span>
        <div class="icon-picker-options">
            ${Object.entries(DOVE_ICONS).map(([key, info]) =>
                `<button type="button" class="icon-picker-btn ${key === currentIconKey ? 'selected' : ''}" data-my-sesion="${id}" data-icon-key="${key}" title="${info.label}" style="background-color: ${info.bg};"><img src="${info.icon}" alt="${info.label}"></button>`
            ).join('')}
        </div>
    </div>`;

    res += `<ol id="lista-canciones-edit" data-my-sesion="${id}">`;

    for(let i=1; i<sesiones[id].length; i++) {
        res+=`<li id="lista-canciones" class="cancion-editable" data-my-sesion="${id}" data-my-id="${i}"><span class="drag-handle" title="Arrastrar para reordenar" aria-label="Arrastrar">⋮⋮</span><span id="list-number">${i}</span><span id="info-cancion"><span id="song-title">${sesiones[id][i].titulo}</span><span id="author">${sesiones[id][i].autor}</span></span> <button id="eliminar-cancion" data-my-sesion="${id}" data-my-id="${i}"><img src="${REMOVE}" id="${ID_REMOVE_SONG}" data-my-sesion="${id}" data-my-id="${i}"></button></li>`;
    }

    res += `</ol>`;
    
    return res;
}

function editTitleView(id) {
    return `<input type="text" id="titulo-sesion-input" value="${sesiones[id][0]}">
            <button id="actualizar-titulo-sesion" data-my-id="${id}"><img src="${ACCEPT}" id="${ID_ACCEPT}" data-my-id="${id}"</button>`;
}

function updateTitleView(id) {

    const tituloAnterior = sesiones[id][0];
    titulo_sesion = document.getElementById("titulo-sesion-input").value;

    if(titulo_sesion!="") {
        const iconos = cargarIconosSesiones();
        if (iconos[tituloAnterior] && tituloAnterior !== titulo_sesion) {
            iconos[titulo_sesion] = iconos[tituloAnterior];
            delete iconos[tituloAnterior];
            guardarIconosSesiones(iconos);
        }

        sesiones[id][0]=titulo_sesion;
        guardarSesiones();
    }

    return `<h2 id="titulo-sesion">${sesiones[id][0]}</h2>
            <button id="editar-titulo-sesion" data-my-id="${id}"><img src="${EDIT}" id="${ID_EDIT_TITLE}" data-my-id="${id}">`;
}

async function addSongView(id) {

    let res = `<div class="add-song-header">
        <h3>Añadir canción</h3>
        <button type="button" id="cancelar-add-cancion" data-my-id="${id}">Cancelar</button>
    </div>
    <div class="search-pill-wrap">
        <input type="search" id="barra-busqueda-canciones-sesion" placeholder="Buscar canciones..." autocomplete="off">
        <svg class="search-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7.5"/><line x1="20.5" y1="20.5" x2="16.5" y2="16.5"/></svg>
    </div>`;

    res += `<div id="lista-canciones-add">`;
    res += await loadIndex("./songs/0-data.txt");
    res += `</div>`;


    return res;
}

function loadSesionView(id){
    let res = `<div class="acciones-sesion">
        <button id="editar-sesion" data-my-id="${id}"><span id="editar-sesion-icon" data-my-id="${id}">Editar</span></button>
        <button id="compartir-sesion" data-my-id="${id}" title="Compartir sesión"><svg id="share-sesion-icon" data-my-id="${id}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg></button>
    </div>`;
    // res += `<button id="pagina-principal">Volver</button>`;

    res += `<ol>`;

    if(sesiones[id].length>1) {
        for(let i=1; i<sesiones[id].length; i++){
            res+=`<li id="lista-canciones"><span id="list-number">${i}</span><a id="info-cancion" href="${sesiones[id][i].href}"><span id="song-title">${sesiones[id][i].titulo}</span> <span id="author">${sesiones[id][i].autor}</span></a></li>`           
        }
    } else {
        res+= `<br>No hay canciones aún`;
    }

    res+=`</ol>`
    return res;
}

// CONTROLADORES

function indexContr() {
    document.getElementById("titulo").innerHTML = TITULO + `<button id="nueva-sesion">${ADD_SESION}</button>`;
    document.getElementById("main").innerHTML = indexView(sesiones);
    document.getElementById("boton-volver-pagina-principal").innerHTML = "";
}

function newSesionContr() {
    do {
        titulo_sesion = window.prompt(`Título para la nueva sesión: `);
    } while (titulo_sesion=="");

    if(titulo_sesion){
        sesiones.push([`${titulo_sesion}`]);
        guardarSesiones();
    }

    indexContr();
}

function activarDragAndDrop(sesionId) {
    const lista = document.getElementById('lista-canciones-edit');
    if (!lista) return;

    let draggedLi = null;
    let lastClientY = 0;
    let slotTopAtStart = 0;

    function actualizarNumeros() {
        const items = lista.querySelectorAll('li.cancion-editable');
        items.forEach((li, idx) => {
            const num = li.querySelector('#list-number');
            if (num) num.textContent = String(idx + 1);
        });
    }

    function animateSiblingsFlip(siblings, beforeRects) {
        siblings.forEach((sib) => {
            const oldTop = beforeRects.get(sib);
            if (oldTop === undefined) return;
            const newTop = sib.getBoundingClientRect().top;
            const deltaY = oldTop - newTop;
            if (Math.abs(deltaY) < 1) return;

            sib.style.transition = 'none';
            sib.style.transform = `translateY(${deltaY}px)`;
            // Forzar reflow para iniciar la transición suavemente
            sib.getBoundingClientRect();
            sib.style.transition = 'transform 180ms cubic-bezier(0.2, 0, 0, 1)';
            sib.style.transform = 'translateY(0)';
        });
    }

    function onPointerMove(e) {
        if (!draggedLi) return;
        e.preventDefault();

        const dy = e.clientY - lastClientY;
        const currentOffset = (parseFloat(draggedLi.dataset.dragOffset) || 0) + dy;
        lastClientY = e.clientY;
        draggedLi.dataset.dragOffset = String(currentOffset);
        draggedLi.style.transform = `translateY(${currentOffset}px) scale(1.02)`;

        const siblings = Array.from(lista.querySelectorAll('li.cancion-editable:not(.dragging)'));
        const draggedCenterY = draggedLi.getBoundingClientRect().top + draggedLi.offsetHeight / 2;

        let targetNode = null;
        for (const sib of siblings) {
            const rect = sib.getBoundingClientRect();
            const midY = rect.top + rect.height / 2;
            if (draggedCenterY < midY) {
                targetNode = sib;
                break;
            }
        }

        const needsMove = targetNode
            ? draggedLi.nextElementSibling !== targetNode
            : draggedLi.nextElementSibling !== null;

        if (needsMove) {
            const beforeRects = new Map();
            siblings.forEach((sib) => beforeRects.set(sib, sib.getBoundingClientRect().top));
            const oldSlotTop = draggedLi.getBoundingClientRect().top - currentOffset;

            if (targetNode) {
                lista.insertBefore(draggedLi, targetNode);
            } else {
                lista.appendChild(draggedLi);
            }

            const newSlotTop = draggedLi.getBoundingClientRect().top - currentOffset;
            const adjustedOffset = currentOffset - (newSlotTop - oldSlotTop);
            draggedLi.dataset.dragOffset = String(adjustedOffset);
            draggedLi.style.transform = `translateY(${adjustedOffset}px) scale(1.02)`;

            animateSiblingsFlip(siblings, beforeRects);
            actualizarNumeros();
        }
    }

    function onPointerUp() {
        if (!draggedLi) return;
        const li = draggedLi;
        draggedLi = null;

        document.removeEventListener('pointermove', onPointerMove);
        document.removeEventListener('pointerup', onPointerUp);
        document.removeEventListener('pointercancel', onPointerUp);

        li.style.transition = 'transform 160ms ease';
        li.style.transform = 'translateY(0) scale(1)';
        li.classList.remove('dragging');
        delete li.dataset.dragOffset;

        const ordenNuevo = [sesiones[sesionId][0]];
        const items = lista.querySelectorAll('li.cancion-editable');
        items.forEach((item) => {
            const oldIdx = Number(item.dataset.myId);
            if (sesiones[sesionId][oldIdx]) {
                ordenNuevo.push(sesiones[sesionId][oldIdx]);
            }
        });

        sesiones[sesionId] = ordenNuevo;
        guardarSesiones();

        setTimeout(() => {
            editSesionContr(sesionId);
        }, 165);
    }

    lista.addEventListener('pointerdown', (e) => {
        const handle = e.target.closest('.drag-handle');
        if (!handle) return;
        const li = handle.closest('li.cancion-editable');
        if (!li) return;

        e.preventDefault();
        draggedLi = li;
        lastClientY = e.clientY;
        slotTopAtStart = li.getBoundingClientRect().top;
        draggedLi.dataset.dragOffset = '0';
        draggedLi.style.transition = 'none';
        draggedLi.classList.add('dragging');
        draggedLi.style.transform = 'translateY(0) scale(1.02)';

        document.addEventListener('pointermove', onPointerMove, { passive: false });
        document.addEventListener('pointerup', onPointerUp);
        document.addEventListener('pointercancel', onPointerUp);
    });
}

function editSesionContr(id) {
    titulo_sesion=sesiones[id][0];

    document.getElementById("titulo").innerHTML = `<h2 id="titulo-sesion">${titulo_sesion}</h2>
                                                   <button id="editar-titulo-sesion" data-my-id="${id}"><img src="${EDIT}" id="${ID_EDIT_TITLE}" data-my-id="${id}"></button>`;

    document.getElementById("main").innerHTML = editSesionView(id);
    activarDragAndDrop(id);

    document.getElementById("boton-volver-pagina-principal").innerHTML = ICONO_VOLVER;
}

function editTitleContr(id) {
    document.getElementById("titulo").innerHTML = editTitleView(id);

    // Hago que el puntero se active automáticamente y se coloque al final de la entrada
    document.getElementById("titulo-sesion-input").focus();
    let longitud_entrada = document.getElementById("titulo-sesion-input").value.length;
    document.getElementById("titulo-sesion-input").setSelectionRange(longitud_entrada, longitud_entrada);
}

function updateTitleContr(id) {
    document.getElementById("titulo").innerHTML = updateTitleView(id);
}


function deleteSesionContr(id) {
    // console.log(`Se quiere eliminar la sesion ${id}`);
    if(window.confirm(`Está seguro de eliminar la sesión "${sesiones[id][0]}".\n\nAVISO: esta acción no se puede deshacer`)){
        const iconos = cargarIconosSesiones();
        delete iconos[sesiones[id][0]];
        guardarIconosSesiones(iconos);

        sesiones.splice(id,1);
        guardarSesiones();
        indexContr();
    }
}

async function addSongContr(id) {
    currentAddSesionId = id;
    ensureLyricsLoadedSesion();

    // Cargo el índice
    document.getElementById("main").innerHTML = await addSongView(id);


    // Formateo toda la lista
    let list = document.querySelectorAll("#lista-canciones-add li");

    list.forEach(li =>{
        li.dataset.myId = id; 
        li.querySelector("#song-title").dataset.myId = id;
        li.querySelector("#author").dataset.myId = id;
    })

    selectedSeccionAdd = null;

    let enlaces=document.querySelectorAll('#enlaces a');
    let secciones_indice=document.querySelectorAll('.seccion-indice');

    enlaces.forEach(enlace=>{

        // Al principio se selecciona 'Todas'
        if(enlace.innerHTML=='Todas'){
            enlace.classList.add(SELECTED_STYLE);
            selectedSeccionAdd=enlace;
        } else {
            enlace.classList.add(NOT_SELECTED_STYLE);
        }
        

        enlace.addEventListener('click', e=>{
            e.preventDefault();

            // Si el enlace no es el que había seleccionado
            if(enlace!=selectedSeccionAdd){

                // Cambio los estilo de la caja
                selectedSeccionAdd.classList.remove(SELECTED_STYLE);
                selectedSeccionAdd.classList.add(NOT_SELECTED_STYLE);

                enlace.classList.remove(NOT_SELECTED_STYLE);
                enlace.classList.add(SELECTED_STYLE);
                
                selectedSeccionAdd=enlace;

                if(enlace.innerHTML=="Todas"){
                    // Muestro todas las secciones
                    secciones_indice.forEach(seccion=>{
                        seccion.classList.remove(oculto);
                    })
                } else {
                    // Oculto todas las secciones que no sean esta
                    secciones_indice.forEach(seccion=>{
                        if(seccion.id!=enlace.innerHTML){
                            seccion.classList.add(oculto);
                        } else {
                            seccion.classList.remove(oculto);
                        }
                    })
                }

                const input = document.getElementById('barra-busqueda-canciones-sesion');
                if (input && input.value.trim() !== '') {
                    busqueda(input.value);
                }
            }

        })
    })
}

function updateSongContr(id, target) {

    let link =target.closest("a")??target.querySelector("a");

    console.log(link);

    let title = link.querySelector("#song-title").innerHTML;
    let author = link.querySelector("#author").innerHTML;
    let ref = link.href;

    sesiones[id].push({titulo:title, autor:author, href:ref});
    guardarSesiones();
    editSesionContr(id);
}

function removeSongContr(sesion, id) {

    console.log(sesion);

    if(window.confirm(`Está seguro de querer eliminar la canción "${sesiones[sesion][id].titulo}" de la sesión "${sesiones[sesion][0]}"?\nAVISO: Esta acción no se puede deshacer`)) {
        sesiones[sesion].splice(id, 1);
        guardarSesiones();

        editSesionContr(sesion);
    }    
}

function loadSesionContr(id) {
    document.getElementById("titulo").innerHTML = `<h2>${sesiones[id][0]}</h2>`
    document.getElementById("main").innerHTML = loadSesionView(id);

    let entradas = document.querySelectorAll("#lista-canciones");

    console.log(entradas.length)

    entradas.forEach(entrada => {
        entrada.addEventListener('click', ev => {
            let href = entrada.querySelector('a');
            window.open(href.href, "_self");
        })
    })

    document.getElementById("boton-volver-pagina-principal").innerHTML = ICONO_VOLVER;
}


function cerrarMenusSesion() {
    document.querySelectorAll('.sesion-dropdown').forEach((menu) => menu.classList.add(oculto));
}

// EVENTOS
document.addEventListener('click', ev=>{
    if (ev.target.closest('.sesion-more-btn')) {
        ev.stopPropagation();
        const wrap = ev.target.closest('.sesion-menu-wrap');
        const dropdown = wrap ? wrap.querySelector('.sesion-dropdown') : null;
        const estabaAbierto = dropdown && !dropdown.classList.contains(oculto);
        cerrarMenusSesion();
        if (dropdown && !estabaAbierto) dropdown.classList.remove(oculto);
        return;
    }

    if (!ev.target.closest('.sesion-dropdown')) {
        cerrarMenusSesion();
    }

    if      (ev.target.matches('#nueva-sesion, #nueva-sesion *')) newSesionContr();
    else if (ev.target.matches('#editar-titulo-sesion, #editar-titulo-sesion *')) editTitleContr(ev.target.dataset.myId);
    else if (ev.target.matches('#actualizar-titulo-sesion *, #actualizar-titulo-sesion')) updateTitleContr(ev.target.dataset.myId);
    else if (ev.target.matches('#pagina-principal, #pagina-principal *')) indexContr();
    else if (ev.target.closest('.icon-picker-btn')) {
        const btn = ev.target.closest('.icon-picker-btn');
        const sesionId = Number(btn.dataset.mySesion);
        const iconKey = btn.dataset.iconKey;
        if (sesiones[sesionId] && DOVE_ICONS[iconKey]) {
            const iconos = cargarIconosSesiones();
            iconos[sesiones[sesionId][0]] = iconKey;
            guardarIconosSesiones(iconos);
            document.querySelectorAll('.icon-picker-btn').forEach((b) => {
                b.classList.toggle('selected', b.dataset.iconKey === iconKey);
            });
        }
    }
    else if (ev.target.matches('#compartir-sesion, #compartir-sesion *')) {
        cerrarMenusSesion();
        compartirSesionContr(ev.target.closest('#compartir-sesion').dataset.myId);
    }
    else if (ev.target.matches('#editar-sesion, #editar-sesion *')) {
        cerrarMenusSesion();
        editSesionContr(ev.target.closest('#editar-sesion').dataset.myId);
    }
    else if (ev.target.matches('#eliminar-sesion, #eliminar-sesion *')) {
        cerrarMenusSesion();
        deleteSesionContr(ev.target.closest('#eliminar-sesion').dataset.myId);
    }
    else if (ev.target.matches("#add-cancion, #add-cancion *")) addSongContr(ev.target.dataset.myId);
    else if (ev.target.matches("#cancelar-add-cancion, #cancelar-add-cancion *")) editSesionContr(ev.target.dataset.myId);
    else if (ev.target.matches("#lista-canciones-add .seccion-indice *")) {
        ev.preventDefault();
        updateSongContr(ev.target.dataset.myId, ev.target);
    } else if (ev.target.matches("#eliminar-cancion, #eliminar-cancion *")) removeSongContr(ev.target.dataset.mySesion, ev.target.dataset.myId)
    else if (ev.target.closest("#entrada-sesion")) loadSesionContr(ev.target.closest("#entrada-sesion").dataset.myId);
    else if (ev.target.matches("#guardar-sesion, #guardar-sesion *")) loadSesionContr(ev.target.closest("#guardar-sesion").dataset.myId);
})

document.addEventListener('input', ev => {
    if (ev.target.matches("#barra-busqueda-canciones-sesion")){
        busqueda(ev.target.value);
    } else if (ev.target.matches("#buscar-sesiones")) {
        const q = ev.target.value.trim().toLowerCase();
        document.querySelectorAll('#lista-sesiones-ul li').forEach((li) => {
            const title = li.dataset.title || '';
            li.classList.toggle(oculto, q !== '' && !title.includes(q));
        });
    }
})

document.addEventListener('DOMContentLoaded', () => {
    const matchAbrir = location.hash.match(/^#abrir=(\d+)$/);
    if (matchAbrir) {
        const idx = Number(matchAbrir[1]);
        history.replaceState(null, '', location.pathname);
        if (sesiones[idx]) {
            loadSesionContr(idx);
            return;
        }
    }
    indexContr();
});