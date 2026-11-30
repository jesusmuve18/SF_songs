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

function busqueda(w) {

    // console.log(w);

    const enlaces = document.querySelector('#enlaces');
        
    // Ocultar los enlaces iniciales al empezar a buscar
    if(w.toLowerCase() == ""){
        enlaces.classList.remove(oculto);
    } else {
        enlaces.classList.add(oculto);
    }

    // Seleccionar el índice
    const container = document.getElementById('lista-canciones-add');

    // Seleccionar todos los <li> dentro del contenedor
    const listItems = container.querySelectorAll('li');

    // Recorrer los elementos <li> y extraer los detalles
    listItems.forEach(li => {
        const titleElement = li.querySelector('#song-title');

        const authorElement = li.querySelector('#author');
        const title = titleElement ? titleElement.textContent.trim() : 'Título no encontrado';
        const author = authorElement ? authorElement.textContent.trim() : 'Autor no encontrado';

        // console.log(`${title}, ${author}`);

        if(title.toLowerCase().includes(w.toLowerCase()) 
            || author.toLowerCase().includes(w.toLowerCase())
            || (`${title.toLowerCase()} ${author.toLowerCase()}`).includes(w.toLowerCase())) {
            li.classList.remove(oculto);
            li.classList.add(visible);
        } else {
            li.classList.remove(visible);
            li.classList.add(oculto);
        }
    });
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
              <button id="editar-sesion" data-my-id="${i}" title="Editar"><img src="${EDIT}" id="${ID_EDIT}" data-my-id="${i}"></button>
              <button id="eliminar-sesion" data-my-id="${i}" title="Eliminar"><img src="${REMOVE}" id="${ID_REMOVE_SESION}" data-my-id="${i}"></button></li>`;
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

    let res = `<div class="add-song-bar">
        <div class="search-pill-wrap">
            <input type="search" id="barra-busqueda-canciones-sesion" placeholder="Buscar canciones..." autocomplete="off">
            <svg class="search-pill-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7.5"/><line x1="20.5" y1="20.5" x2="16.5" y2="16.5"/></svg>
        </div>
        <button id="cancelar-add-cancion" data-my-id="${id}" title="Cancelar"><img src="${CANCEL}" data-my-id="${id}" id="${ID_CANCEL}"></button>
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

    function actualizarNumeros() {
        const items = lista.querySelectorAll('li.cancion-editable');
        items.forEach((li, idx) => {
            const num = li.querySelector('#list-number');
            if (num) num.textContent = String(idx + 1);
        });
    }

    function onPointerMove(e) {
        if (!draggedLi) return;
        e.preventDefault();

        const siblings = Array.from(lista.querySelectorAll('li.cancion-editable:not(.dragging)'));
        let inserted = false;

        for (const sib of siblings) {
            const rect = sib.getBoundingClientRect();
            const midY = rect.top + rect.height / 2;
            if (e.clientY < midY) {
                lista.insertBefore(draggedLi, sib);
                inserted = true;
                break;
            }
        }
        if (!inserted) {
            lista.appendChild(draggedLi);
        }
        actualizarNumeros();
    }

    function onPointerUp() {
        if (!draggedLi) return;
        draggedLi.classList.remove('dragging');
        draggedLi = null;

        document.removeEventListener('pointermove', onPointerMove);
        document.removeEventListener('pointerup', onPointerUp);
        document.removeEventListener('pointercancel', onPointerUp);

        const ordenNuevo = [sesiones[sesionId][0]];
        const items = lista.querySelectorAll('li.cancion-editable');
        items.forEach((li) => {
            const oldIdx = Number(li.dataset.myId);
            if (sesiones[sesionId][oldIdx]) {
                ordenNuevo.push(sesiones[sesionId][oldIdx]);
            }
        });

        sesiones[sesionId] = ordenNuevo;
        guardarSesiones();
        editSesionContr(sesionId);
    }

    lista.addEventListener('pointerdown', (e) => {
        const handle = e.target.closest('.drag-handle');
        if (!handle) return;
        const li = handle.closest('li.cancion-editable');
        if (!li) return;

        e.preventDefault();
        draggedLi = li;
        draggedLi.classList.add('dragging');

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
    // console.log("click");

    // Cargo el índice
    document.getElementById("main").innerHTML = await addSongView(id);


    // Formateo toda la lista
    let list = document.querySelectorAll("#lista-canciones-add li");

    list.forEach(li =>{
        li.dataset.myId = id; 
        li.querySelector("#song-title").dataset.myId = id;
        li.querySelector("#author").dataset.myId = id;
    })

    let selected;

    let enlaces=document.querySelectorAll('#enlaces a');
    let secciones_indice=document.querySelectorAll('.seccion-indice');

    enlaces.forEach(enlace=>{

        // console.log("Accediendo a enlaces");

        // Al principio se selecciona 'Todas'
        if(enlace.innerHTML=='Todas'){
            enlace.classList.add(SELECTED_STYLE);
            selected=enlace;
        } else {
            // console.log(enlace.innerHTML);
            enlace.classList.add(NOT_SELECTED_STYLE);
        }
        

        enlace.addEventListener('click', e=>{
            e.preventDefault();

            // Si el enlace no es el que había seleccionado
            if(enlace!=selected){

                // Cambio los estilo de la caja
                selected.classList.remove(SELECTED_STYLE);
                selected.classList.add(NOT_SELECTED_STYLE);

                enlace.classList.remove(NOT_SELECTED_STYLE);
                enlace.classList.add(SELECTED_STYLE);
                
                selected=enlace;

                if(enlace.innerHTML=="Todas"){
                    // Muestro todas las secciones
                    secciones_indice.forEach(seccion=>{
                        seccion.classList.remove(oculto);
                    })
                } else {
                    // Oculto todas las secciones que no sean esta
                    secciones_indice.forEach(seccion=>{
                        if(seccion.id!=enlace.innerHTML){
                            console.log(`ocultando ${seccion.id}`);
                            seccion.classList.add(oculto);
                        } else {
                            console.log(`mostrando ${seccion.id}`);
                            seccion.classList.remove(oculto);
                        }
                    })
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


// EVENTOS
document.addEventListener('click', ev=>{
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
    else if (ev.target.matches('#compartir-sesion, #compartir-sesion *')) compartirSesionContr(ev.target.closest('#compartir-sesion').dataset.myId);
    else if (ev.target.matches('#editar-sesion, #editar-sesion *')) editSesionContr(ev.target.dataset.myId);
    else if (ev.target.matches('#eliminar-sesion, #eliminar-sesion *'))  deleteSesionContr(ev.target.dataset.myId);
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