import { mountSongBrowser, songHref } from './search_engine.js';
import { getDb, extractSongId } from './db_client.js';
import { showAlert, showConfirm, showPrompt } from './modal.js';
import { cleanAdjustments, describeAdjustments, sessionHref } from './modules/sesion_en_curso.mjs';

// MODELO
const INICIAL = JSON.stringify([]);
const TITULO = `<h2>Sesiones</h2>`;
const ADD_SESION = `<img src="images/add.svg" id="add-sesion-icon">`;
const REMOVE = `images/bin.svg`;
const ID_REMOVE_SONG = `remove-song-icon`;
const ICONO_VOLVER = `<svg id="pagina-principal" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>`;

const oculto = 'hidden';

localStorage.setItem('sesiones', localStorage.getItem('sesiones') || INICIAL);

let sesiones = JSON.parse(localStorage.getItem('sesiones'));

function guardarSesiones() {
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
    const id = extractSongId(href);
    if (!id || id.includes('..') || id.includes('/') || id.includes('\\')) return null;
    return id;
}

async function cargarMapaCanciones() {
    const map = new Map();
    try {
        const db = await getDb('.');
        if (db && Array.isArray(db.songs)) {
            for (const s of db.songs) {
                if (s && s.id) {
                    map.set(s.id, { title: s.title || '', author: s.author || '' });
                }
            }
        }
    } catch {
        // Si no hay conexión, usamos fallback desde el slug
    }
    return map;
}

function capitalizar(texto) {
    const t = String(texto || '').trim();
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

function reconstruirCancionDesdeBase(base, songsById = null) {
    if (typeof base !== 'string') return null;
    const limpia = base.trim().replace(/\.html$/i, '');
    if (!limpia || limpia.includes('..') || limpia.includes('/') || limpia.includes('\\')) return null;

    const real = songsById && songsById.get(limpia);
    if (real) {
        return {
            titulo: real.title,
            autor: real.author || '',
            href: `./cancion.html?id=${encodeURIComponent(limpia)}`,
        };
    }

    // Fallback si no está en db.json: los slugs modernos usan "titulo-en-kebab_autor-en-kebab"
    const sep = limpia.indexOf('_');
    const titulo = capitalizar((sep >= 0 ? limpia.slice(0, sep) : limpia).replace(/-/g, ' '));
    const autor = capitalizar((sep >= 0 ? limpia.slice(sep + 1) : '').replace(/[-_]/g, ' '));
    return {
        titulo,
        autor,
        href: `./cancion.html?id=${encodeURIComponent(limpia)}`,
    };
}

function hidratarSesionesDesdeDb(songsById) {
    if (!songsById || songsById.size === 0 || !Array.isArray(sesiones)) return false;
    let changed = false;
    for (const sesion of sesiones) {
        if (!Array.isArray(sesion)) continue;
        for (let i = 1; i < sesion.length; i++) {
            const item = sesion[i];
            if (!item || typeof item !== 'object' || !item.href) continue;
            const id = extraerBaseCancion(item.href);
            if (!id) continue;
            const real = songsById.get(id);
            if (!real) continue;
            const nextTitle = real.title;
            const nextAuthor = real.author || '';
            if (item.titulo !== nextTitle || (item.autor || '') !== nextAuthor) {
                item.titulo = nextTitle;
                item.autor = nextAuthor;
                changed = true;
            }
        }
    }
    if (changed) guardarSesiones();
    return changed;
}

function validarYNormalizarSesion(cruda, songsById = null) {
    if (!Array.isArray(cruda) || typeof cruda[0] !== 'string') return null;
    const tituloSesion = cruda[0].trim();
    if (!tituloSesion) return null;

    const resultado = [tituloSesion];

    for (const item of cruda.slice(1)) {
        if (typeof item === 'string') {
            const cancion = reconstruirCancionDesdeBase(item, songsById);
            if (!cancion) return null;
            resultado.push(cancion);
        } else if (item && typeof item === 'object' && typeof item.titulo === 'string' && typeof item.href === 'string') {
            const salmoMatch = item.href.match(/salmo\.html\?id=([^&#]+)/i);
            if (salmoMatch) {
                let sid = salmoMatch[1];
                try { sid = decodeURIComponent(sid); } catch { /* noop */ }
                if (!sid || sid.includes('..') || sid.includes('/') || sid.includes('\\')) return null;
                resultado.push({
                    titulo: item.titulo.trim(),
                    autor: typeof item.autor === 'string' ? item.autor.trim() : '',
                    href: `./salmo.html?id=${encodeURIComponent(sid)}`,
                });
            } else {
                const base = extraerBaseCancion(item.href);
                if (!base) return null;
                const real = songsById && songsById.get(base);
                resultado.push({
                    titulo: real ? real.title : item.titulo.trim(),
                    autor: real ? (real.author || '') : (typeof item.autor === 'string' ? item.autor.trim() : ''),
                    href: `./cancion.html?id=${encodeURIComponent(base)}`,
                });
            }
        } else {
            return null;
        }
        const ajustes = cleanAdjustments(item.ajustes);
        if (ajustes) resultado.at(-1).ajustes = ajustes;
    }

    return resultado;
}

function generarEnlaceSesion(id) {
    const sesion = sesiones[id];
    if (!sesion) return null;

    const compacta = [sesion[0]];
    for (let i = 1; i < sesion.length; i++) {
        const base = extraerBaseCancion(sesion[i].href);
        const ajustes = cleanAdjustments(sesion[i].ajustes);
        if (base && !ajustes) {
            compacta.push(base);
        } else {
            compacta.push({
                titulo: sesion[i].titulo || '',
                autor: sesion[i].autor || '',
                href: sesion[i].href || '',
                ...(ajustes ? { ajustes } : {}),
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
            await showAlert({
                title: 'Enlace copiado',
                message: `El enlace de la sesión "${nombre}" se ha copiado al portapapeles.`,
            });
            return;
        } catch {
            // Fallback al modal con enlace seleccionable
        }
    }

    await showPrompt({
        title: 'Compartir sesión',
        message: `Copia este enlace para compartir "${nombre}":`,
        defaultValue: enlace,
        confirmText: 'Cerrar',
        readOnly: true,
    });
}

async function importarSesionDesdeEnlace(songsById = null) {
    const PREFIJO = '#importar=';
    if (!location.hash.startsWith(PREFIJO)) return;
    const rawHash = location.hash.slice(PREFIJO.length);
    history.replaceState(null, '', location.pathname);

    try {
        const mapa = songsById || await cargarMapaCanciones();
        const datos = JSON.parse(decodeURIComponent(rawHash));
        const nueva = validarYNormalizarSesion(datos, mapa);
        if (!nueva) throw new Error('formato');

        const idx = sesiones.findIndex(s => s[0] === nueva[0]);
        if (idx >= 0) {
            const sustituir = await showConfirm({
                title: 'Sesión duplicada',
                message: `Ya tienes una sesión llamada "${nueva[0]}".\n¿Quieres sustituirla o guardarla como copia?`,
                confirmText: 'Sustituir',
                cancelText: 'Guardar como copia',
            });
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
        indexContr();
        await showAlert({
            title: 'Sesión añadida',
            message: `La sesión "${nueva[0]}" se ha añadido a tus sesiones.`,
        });
    } catch {
        await showAlert({
            title: 'Enlace no válido',
            message: 'El enlace de la sesión está dañado o no es válido.',
        });
    }
}

// ICONOS DE PALOMA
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

// AJUSTES DE CADA CANCIÓN (sesion_en_curso.mjs)
function autorView({ autor, ajustes }) {
    const resumen = describeAdjustments(ajustes);
    return `<span id="author">${escaparHtml(autor || '')}${autor && resumen ? ' · ' : ''}${resumen ? `<span class="cancion-ajustes">${escaparHtml(resumen)}</span>` : ''}</span>`;
}

const cuantasCanciones = (sesion) => (sesion.length === 2 ? '1 canción' : `${Math.max(0, sesion.length - 1)} canciones`);

// VISTAS
function indexView(sesiones) {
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

        res += `<li id="entrada-sesion" data-my-id="${i}" data-title="${escaparHtml(String(s[0]).toLowerCase())}">
              <span class="sesion-dove-badge" style="background-color: ${pal.bg};" data-my-id="${i}"><img src="${pal.icon}" alt="" data-my-id="${i}"></span>
              <span class="sesion-item-info" data-my-id="${i}">
                  <span id="entrada-sesion-titulo" data-my-id="${i}">${escaparHtml(s[0])}</span>
                  <span class="sesion-item-count" data-my-id="${i}">${cuantasCanciones(s)}</span>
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

function addSongView(id) {
    return `<div class="add-song-header">
        <h3>Añadir canción</h3>
        <button type="button" id="cancelar-add-cancion" data-my-id="${id}">Cancelar</button>
    </div>
    <div class="search-pill-wrap">
        <input type="search" id="barra-busqueda-canciones-sesion" placeholder="Buscar canciones..." autocomplete="off">
        <svg class="search-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7.5"/><line x1="20.5" y1="20.5" x2="16.5" y2="16.5"/></svg>
    </div>
    <div id="lista-canciones-add"></div>`;
}

const LAPIZ = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16.8 3.7a2.4 2.4 0 0 1 3.5 3.5L8 19.5l-4.7 1.2L4.5 16z"/><line x1="14.3" y1="6.3" x2="17.7" y2="9.7"/></svg>`;

/** Cabecera de una sesión: su paloma, el título y los botones. Al editarla, cada cosa cambia sin moverse del sitio. */
function cabeceraSesionView(id, isEditing) {
    const titulo = escaparHtml(sesiones[id][0]);
    const clave = obtenerClaveIconoSesion(sesiones[id][0]);
    const { bg, icon } = DOVE_ICONS[clave];
    const paloma = `class="sesion-dove-badge" style="background-color: ${bg};"`;
    const foto = isEditing
        ? `<button type="button" id="cambiar-icono" ${paloma} title="Cambiar la imagen" aria-label="Cambiar la imagen" aria-expanded="false"><img src="${icon}" alt="">${LAPIZ}</button>
        <div class="icon-picker-options hidden">
            ${Object.entries(DOVE_ICONS).map(([key, info]) =>
                `<button type="button" class="icon-picker-btn ${key === clave ? 'selected' : ''}" data-my-sesion="${id}" data-icon-key="${key}" title="${info.label}" style="background-color: ${info.bg};"><img src="${info.icon}" alt="${info.label}"></button>`
            ).join('')}
        </div>`
        : `<span ${paloma}><img src="${icon}" alt=""></span>`;
    const h2 = isEditing
        ? `<h2 id="titulo-sesion" contenteditable="true" role="textbox" aria-label="Título de la sesión" title="Cambiar el título" spellcheck="false" enterkeyhint="done" data-my-id="${id}">${titulo}</h2>`
        : `<h2>${titulo}</h2>`;
    const empezar = sesiones[id].length > 1 ? `<a class="empezar-sesion" href="${escaparHtml(sessionHref(sesiones[id][1].href, id, 1))}" title="Tocar la sesión" aria-label="Tocar la sesión desde el principio"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.6v12.8a1 1 0 0 0 1.53.85l10.2-6.4a1 1 0 0 0 0-1.7L9.53 4.75A1 1 0 0 0 8 5.6z"/></svg></a>` : '';
    const botones = isEditing
        ? `<button id="add-cancion" data-my-id="${id}" title="Añadir canción" aria-label="Añadir canción"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.5v15M4.5 12h15"/></svg></button>
        <button id="guardar-sesion" data-my-id="${id}" title="Guardar" aria-label="Guardar y terminar de editar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/></svg></button>`
        : `<button id="editar-sesion" data-my-id="${id}" title="Editar la sesión" aria-label="Editar la sesión">${LAPIZ}</button>
        <button id="compartir-sesion" data-my-id="${id}" title="Compartir sesión" aria-label="Compartir sesión"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg></button>
        ${empezar}`;
    return `<div class="sesion-portada${isEditing ? ' es-edicion' : ''}">
        ${foto}
        <div>
            ${h2}
            <span class="sesion-item-count">${cuantasCanciones(sesiones[id])}</span>
        </div>
    </div>
    <div class="acciones-sesion">
        ${botones}
    </div>`;
}

function cancionSesionView(id, i, isEditing) {
    const cancion = sesiones[id][i];
    const numero = `<span id="list-number">${i}</span>`;
    const info = `<span id="song-title">${escaparHtml(cancion.titulo)}</span> ${autorView(cancion)}`;
    if (!isEditing) return `<li id="lista-canciones">${numero}<a id="info-cancion" href="${escaparHtml(sessionHref(cancion.href, id, i))}">${info}</a></li>`;
    return `<li id="lista-canciones" class="cancion-editable" data-my-sesion="${id}" data-my-id="${i}"><span class="drag-handle" title="Arrastrar para reordenar" aria-label="Arrastrar">⋮⋮</span>${numero}<span id="info-cancion">${info}</span> <button id="eliminar-cancion" data-my-sesion="${id}" data-my-id="${i}" title="Quitar canción" aria-label="Quitar canción"><img src="${REMOVE}" alt="" id="${ID_REMOVE_SONG}" data-my-sesion="${id}" data-my-id="${i}"></button></li>`;
}

function sesionView(id, isEditing = false) {
    const canciones = sesiones[id].slice(1).map((_, i) => cancionSesionView(id, i + 1, isEditing)).join('');
    const vacia = `<p class="sesiones-vacio">No hay canciones aún. Pulsa ${isEditing ? '+' : 'el lápiz'} para añadir.</p>`;
    return `${cabeceraSesionView(id, isEditing)}<ol${isEditing ? ' id="lista-canciones-edit"' : ''}>${canciones || vacia}</ol>`;
}

// DRAG & DROP CON TRANSICIÓN FLIP SUAVE
function activarDragAndDrop(sesionId) {
    const lista = document.getElementById('lista-canciones-edit');
    if (!lista) return;

    let draggedLi = null;
    let lastClientY = 0;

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
        const handle = e.target.closest('.drag-handle, #list-number');
        if (!handle) return;
        const li = handle.closest('li.cancion-editable');
        if (!li) return;

        e.preventDefault();
        draggedLi = li;
        lastClientY = e.clientY;
        draggedLi.dataset.dragOffset = '0';
        draggedLi.style.transition = 'none';
        draggedLi.classList.add('dragging');
        draggedLi.style.transform = 'translateY(0) scale(1.02)';

        document.addEventListener('pointermove', onPointerMove, { passive: false });
        document.addEventListener('pointerup', onPointerUp);
        document.addEventListener('pointercancel', onPointerUp);
    });
}

// CONTROLADORES
let alVolver = indexContr; // lo que hace la flecha de volver en la pantalla que se está viendo

/** Deja en la dirección la sesión abierta: al volver de una canción sale la misma lista. */
function recordarVista(hash = '') {
    history.replaceState(null, '', location.pathname + hash);
}

function indexContr() {
    if (!location.hash.startsWith('#importar=')) recordarVista();
    document.getElementById("titulo").innerHTML = TITULO + `<button id="nueva-sesion">${ADD_SESION}</button>`;
    document.getElementById("main").innerHTML = indexView(sesiones);
    document.getElementById("boton-volver-pagina-principal").innerHTML = "";
}

/** Lo común a las pantallas de una sesión. */
function pintarSesion(html, volver, titulo = '') {
    document.getElementById("titulo").innerHTML = titulo;
    document.getElementById("main").innerHTML = html;
    document.getElementById("boton-volver-pagina-principal").innerHTML = ICONO_VOLVER;
    alVolver = volver;
}

async function newSesionContr() {
    const titulo = await showPrompt({
        title: 'Nueva sesión',
        placeholder: 'Ej. Eucaristía domingo',
        confirmText: 'Crear',
        required: true,
    });

    if (titulo) {
        sesiones.push([titulo]);
        guardarSesiones();
        indexContr();
    }
}

function editSesionContr(id) {
    recordarVista(`#sesion=${id}`);
    pintarSesion(sesionView(id, true), () => loadSesionContr(id));
    activarDragAndDrop(id);
    activarTituloEditable(id);
}

/** El título se cambia escribiendo encima. Se guarda al salir de él o con Intro; con Escape se deja como estaba. */
function activarTituloEditable(id) {
    const titulo = document.getElementById('titulo-sesion');
    titulo.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') titulo.textContent = sesiones[id][0];
        if (ev.key === 'Enter' || ev.key === 'Escape') {
            ev.preventDefault();
            titulo.blur();
        }
    });
    // Solo texto: ni saltos de línea ni formato pegado de otro sitio
    titulo.addEventListener('beforeinput', (ev) => {
        if (/^(?:insertParagraph|insertLineBreak|format)/.test(ev.inputType)) ev.preventDefault();
    });
    titulo.addEventListener('paste', (ev) => {
        ev.preventDefault();
        document.execCommand('insertText', false, ev.clipboardData.getData('text/plain').replace(/\s+/g, ' '));
    });
    titulo.addEventListener('drop', (ev) => ev.preventDefault());
    titulo.addEventListener('blur', () => {
        renombrarSesion(id, titulo.textContent.replace(/\s+/g, ' ').trim());
        titulo.textContent = sesiones[id][0];
        titulo.scrollTop = 0;
        pintarIcono(id); // sin una imagen elegida, depende del título
    });
}

function renombrarSesion(id, nuevo) {
    const anterior = sesiones[id][0];
    if (!nuevo || nuevo === anterior) return;
    const iconos = cargarIconosSesiones();
    if (iconos[anterior]) {
        iconos[nuevo] = iconos[anterior];
        delete iconos[anterior];
        guardarIconosSesiones(iconos);
    }
    sesiones[id][0] = nuevo;
    guardarSesiones();
}

function pintarIcono(id) {
    const clave = obtenerClaveIconoSesion(sesiones[id][0]);
    const foto = document.getElementById('cambiar-icono');
    foto.style.backgroundColor = DOVE_ICONS[clave].bg;
    foto.querySelector('img').src = DOVE_ICONS[clave].icon;
    document.querySelectorAll('.icon-picker-btn').forEach((b) => b.classList.toggle('selected', b.dataset.iconKey === clave));
}

function mostrarIconos(isOpen) {
    const foto = document.getElementById('cambiar-icono');
    if (!foto) return;
    foto.setAttribute('aria-expanded', String(isOpen));
    document.querySelector('.icon-picker-options').classList.toggle(oculto, !isOpen);
}

async function deleteSesionContr(id) {
    const ok = await showConfirm({
        title: 'Eliminar sesión',
        message: `¿Seguro que quieres eliminar la sesión "${sesiones[id][0]}"?\nEsta acción no se puede deshacer.`,
        confirmText: 'Borrar',
        danger: true,
    });
    if (ok) {
        const iconos = cargarIconosSesiones();
        delete iconos[sesiones[id][0]];
        guardarIconosSesiones(iconos);

        sesiones.splice(id, 1);
        guardarSesiones();
        indexContr();
    }
}

async function addSongContr(id) {
    pintarSesion(addSongView(id), () => editSesionContr(id), `<h2>${escaparHtml(sesiones[id][0])}</h2>`);

    await mountSongBrowser({
        container: document.getElementById('lista-canciones-add'),
        searchInput: document.getElementById('barra-busqueda-canciones-sesion'),
        onSelectSong(song) {
            sesiones[id].push({
                titulo: song.title,
                autor: song.author || '',
                href: songHref(song),
            });
            guardarSesiones();
            editSesionContr(id);
        },
    });
}

async function removeSongContr(sesion, id) {
    const ok = await showConfirm({
        title: 'Quitar canción',
        message: `¿Seguro que quieres quitar "${sesiones[sesion][id].titulo}" de la sesión "${sesiones[sesion][0]}"?`,
        confirmText: 'Quitar',
        danger: true,
    });
    if (ok) {
        sesiones[sesion].splice(id, 1);
        guardarSesiones();
        editSesionContr(sesion);
    }
}

function loadSesionContr(id) {
    recordarVista(`#sesion=${id}`);
    pintarSesion(sesionView(id), indexContr);

    document.querySelectorAll("#lista-canciones").forEach(entrada => {
        entrada.addEventListener('click', () => {
            const link = entrada.querySelector('a');
            if (link) window.open(link.href, "_self");
        });
    });
}

function cerrarMenusSesion() {
    document.querySelectorAll('.sesion-dropdown').forEach((menu) => menu.classList.add(oculto));
}

// EVENTOS
document.addEventListener('click', ev => {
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

    const foto = ev.target.closest('#cambiar-icono');
    mostrarIconos(Boolean(foto) && foto.getAttribute('aria-expanded') !== 'true');

    if      (ev.target.matches('#nueva-sesion, #nueva-sesion *')) newSesionContr();
    else if (ev.target.matches('#pagina-principal, #pagina-principal *')) alVolver();
    else if (ev.target.closest('.icon-picker-btn')) {
        const btn = ev.target.closest('.icon-picker-btn');
        const sesionId = Number(btn.dataset.mySesion);
        const iconKey = btn.dataset.iconKey;
        if (sesiones[sesionId] && DOVE_ICONS[iconKey]) {
            const iconos = cargarIconosSesiones();
            iconos[sesiones[sesionId][0]] = iconKey;
            guardarIconosSesiones(iconos);
            pintarIcono(sesionId);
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
    else if (ev.target.matches("#add-cancion, #add-cancion *")) addSongContr(ev.target.closest("#add-cancion").dataset.myId);
    else if (ev.target.matches("#cancelar-add-cancion, #cancelar-add-cancion *")) editSesionContr(ev.target.dataset.myId);
    else if (ev.target.matches("#eliminar-cancion, #eliminar-cancion *")) removeSongContr(ev.target.dataset.mySesion, ev.target.dataset.myId);
    else if (ev.target.closest("#entrada-sesion")) loadSesionContr(ev.target.closest("#entrada-sesion").dataset.myId);
    else if (ev.target.matches("#guardar-sesion, #guardar-sesion *")) loadSesionContr(ev.target.closest("#guardar-sesion").dataset.myId);
});

document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') mostrarIconos(false); });

document.addEventListener('input', ev => {
    if (ev.target.matches("#buscar-sesiones")) {
        const q = ev.target.value.trim().toLowerCase();
        document.querySelectorAll('#lista-sesiones-ul li').forEach((li) => {
            const title = li.dataset.title || '';
            li.classList.toggle(oculto, q !== '' && !title.includes(q));
        });
    }
});

document.addEventListener('DOMContentLoaded', async () => {
    const matchAbrir = location.hash.match(/^#(?:abrir|sesion)=(\d+)$/);
    if (matchAbrir) {
        const idx = Number(matchAbrir[1]);
        if (sesiones[idx]) {
            loadSesionContr(idx);
            const mapa = await cargarMapaCanciones();
            if (hidratarSesionesDesdeDb(mapa)) loadSesionContr(idx);
            return;
        }
    }
    indexContr();
    const mapa = await cargarMapaCanciones();
    if (hidratarSesionesDesdeDb(mapa) && !location.hash.startsWith('#importar=')) {
        indexContr();
    }
    await importarSesionDesdeEnlace(mapa);
});

// Al volver de una canción, el navegador puede recuperar esta página tal como estaba: los ajustes de la sesión han
// podido cambiar mientras tanto
window.addEventListener('pageshow', (ev) => {
    if (!ev.persisted) return;
    sesiones = JSON.parse(localStorage.getItem('sesiones'));
    const abierta = location.hash.match(/^#sesion=(\d+)$/);
    if (abierta && sesiones[abierta[1]]) loadSesionContr(Number(abierta[1]));
    else indexContr();
});
