/**
 * Hace que la web funcione sin conexión, sin instalar nada: el navegador ejecuta este programa entre las páginas y
 * la red. En la primera visita guarda la web entera, y desde entonces la sirve al momento desde el dispositivo.
 *
 *  - Las páginas, sus estilos y sus programas (ARCHIVOS) se guardan en bloque: o se cambian todos o ninguno, para no
 *    mezclar versiones. Al navegar se comprueba por detrás si han cambiado, y lo nuevo se ve en la página siguiente.
 *  - Las canciones, los salmos y los acordes (DATOS) se comprueban cada vez que una página los pide. Si hay cambios se
 *    guardan y se avisa a esa página (javascript/modules/sin_conexion.mjs).
 *  - Los editores (SOLO_EN_LINEA) no se guardan nunca: van siempre a la red.
 *
 * Si algo saliera mal: poner ACTIVO = false y publicar. Cada navegador borrará lo guardado y dejará de usar esto.
 */
'use strict';

const ACTIVO = true;

const PAGINAS = ['index.html', 'indice.html', 'cancion.html', 'sesiones.html', 'acordes.html', 'config.html', 'about.html', 'salmos.html', 'salmo.html', 'tutorial.html'];
const SOLO_EN_LINEA = ['cantorales.html', 'editar.html', 'editar-salmos.html'];
const DATOS = ['data/db.json', 'data/salmos-db.json', 'data/chords.json'];

// Lo escribe scripts/build-sw.js, que lo llama bump-cache.js al publicar
/* <lista> */
const ARCHIVOS = [
    'about.html',
    'acordes.html',
    'cancion.html',
    'config.html',
    'images/add.svg',
    'images/design/icons/logo_left.svg',
    'images/design/icons/logo_right.svg',
    'images/design/icons/logo_up.svg',
    'images/design/icons/paloma_blue.svg',
    'images/design/icons/paloma_coral.svg',
    'images/design/icons/paloma_default.svg',
    'images/design/icons/paloma_gold.svg',
    'images/design/icons/paloma_peach.svg',
    'images/icono-180.png',
    'images/icono-192.png',
    'images/icono-512.png',
    'images/logo_sf.png',
    'images/pause_2.svg',
    'images/play_2.svg',
    'index.html',
    'indice.html',
    'javascript/acordes_diccionario.js',
    'javascript/cabecera_cancion.js',
    'javascript/cabecera_paginas.js',
    'javascript/cancion_page.js',
    'javascript/configuracion.js',
    'javascript/db_client.js',
    'javascript/indice.js',
    'javascript/inicio.js',
    'javascript/modal.js',
    'javascript/modules/ajuste_velocidad_tactil.mjs',
    'javascript/modules/ajustes.mjs',
    'javascript/modules/anadir_a_sesion.mjs',
    'javascript/modules/cabecera.mjs',
    'javascript/modules/cancion.mjs',
    'javascript/modules/celebraciones.mjs',
    'javascript/modules/chord_svg.mjs',
    'javascript/modules/color_barra.mjs',
    'javascript/modules/copia_seguridad.mjs',
    'javascript/modules/demostracion.mjs',
    'javascript/modules/desplegable.mjs',
    'javascript/modules/exportar_acorde.mjs',
    'javascript/modules/gestos.mjs',
    'javascript/modules/grabaciones.mjs',
    'javascript/modules/hueco_camara.mjs',
    'javascript/modules/lista_salmos.mjs',
    'javascript/modules/liturgia.mjs',
    'javascript/modules/mastil.mjs',
    'javascript/modules/mesa.mjs',
    'javascript/modules/mesa_panel.mjs',
    'javascript/modules/palomas.mjs',
    'javascript/modules/pintar_cancion.mjs',
    'javascript/modules/pintar_salmo.mjs',
    'javascript/modules/practica.mjs',
    'javascript/modules/salmo_html.mjs',
    'javascript/modules/scroll.mjs',
    'javascript/modules/sesion_en_curso.mjs',
    'javascript/modules/sesiones_datos.mjs',
    'javascript/modules/sin_conexion.mjs',
    'javascript/modules/textos.mjs',
    'javascript/modules/tonalidades.mjs',
    'javascript/modules/tools.mjs',
    'javascript/modules/tutorial_pasos.mjs',
    'javascript/salmo_page.js',
    'javascript/salmos.js',
    'javascript/search_engine.js',
    'javascript/sesiones.js',
    'javascript/tutorial.js',
    'manifest.webmanifest',
    'salmo.html',
    'salmos.html',
    'sesiones.html',
    'styles/about.css',
    'styles/acordes.css',
    'styles/ajustes.css',
    'styles/buscador.css',
    'styles/cabecera.css',
    'styles/cancion.css',
    'styles/configuracion.css',
    'styles/demostracion.css',
    'styles/exportar_acorde.css',
    'styles/general.css',
    'styles/indice.css',
    'styles/inicio.css',
    'styles/salmos.css',
    'styles/sesiones.css',
    'styles/tutorial.css',
    'tutorial.html',
];
const LETRAS = [
    'https://fonts.googleapis.com/css2?family=Fragment+Mono:ital@0;1&display=swap',
    'https://fonts.googleapis.com/css?family=Open%20Sans:400,600,700',
];
/* </lista> */

const ENTRE_COMPROBACIONES = 5 * 60 * 1000;
const RAIZ = new URL('./', self.location.href);
const url = (ruta) => new URL(ruta, RAIZ).href;

// ---------------------------------------------------------------- lo guardado

const CACHE_DATOS = 'sf-datos';
const CACHE_EXTRA = 'sf-extra';   // tipos de letra e imágenes que van saliendo
const CACHE_ESTADO = 'sf-estado';

/** { web: nombre del bloque en uso, comprobado, actualizado } */
async function leerEstado() {
    const res = await (await caches.open(CACHE_ESTADO)).match(url('estado'));
    return res ? res.json() : {};
}

async function guardarEstado(cambios) {
    const estado = { ...await leerEstado(), ...cambios };
    await (await caches.open(CACHE_ESTADO)).put(url('estado'), new Response(JSON.stringify(estado)));
    return estado;
}

/**
 * Pide un archivo preguntando siempre al servidor; si no ha cambiado, no se vuelve a descargar.
 * Se lee entero: al pedir muchos a la vez, los que se quedan a medias ocupan las conexiones que necesitan los demás.
 */
async function pedir(ruta) {
    const res = await fetch(url(ruta), { cache: 'no-cache' });
    if (!res.ok || res.redirected) throw new Error(`No se ha podido descargar ${ruta}`);
    return new Response(await res.blob(), { status: res.status, headers: res.headers });
}

const firma = (res) => (res.headers.get('etag') || res.headers.get('last-modified') || res.headers.get('content-length') || '').replace(/^W\//, '').replace(/-gzip(?="?$)/, '');

/**
 * ¿Es el mismo archivo? GitHub cambia la firma de todos en cada publicación, aunque no se hayan tocado: si difiere, se
 * compara el contenido. Una copia más antigua que la guardada (un servidor que aún no se ha enterado) no es novedad.
 */
async function esElMismo(guardado, res) {
    if (!guardado) return false;
    if (firma(res) && firma(res) === firma(guardado)) return true;
    const fecha = (r) => Date.parse(r.headers.get('last-modified')) || 0;
    if (fecha(res) && fecha(res) < fecha(guardado)) return true;
    const [a, b] = await Promise.all([guardado, res].map(async (r) => new Uint8Array(await r.clone().arrayBuffer())));
    return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

let actualizando = null;

/** Comprueba el bloque de páginas y lo sustituye si algo ha cambiado. Devuelve true si había novedades. */
function actualizarWeb() {
    actualizando ||= (async () => {
        const { web } = await leerEstado();
        const anterior = web && await caches.has(web) ? await caches.open(web) : null;
        const nuevos = await Promise.all(ARCHIVOS.map(pedir));
        const guardados = anterior ? await Promise.all(ARCHIVOS.map((ruta) => anterior.match(url(ruta)))) : [];
        const esIgual = anterior && (await Promise.all(nuevos.map((res, i) => esElMismo(guardados[i], res)))).every(Boolean);
        const ahora = Date.now();
        if (esIgual) {
            await guardarEstado({ comprobado: ahora });
            return false;
        }
        const nombre = `sf-web-${ahora}`;
        const cache = await caches.open(nombre);
        await Promise.all(nuevos.map((res, i) => cache.put(url(ARCHIVOS[i]), res)));
        await guardarEstado({ web: nombre, comprobado: ahora, actualizado: ahora });
        for (const otro of await caches.keys()) if (otro.startsWith('sf-web-') && otro !== nombre) await caches.delete(otro);
        return true;
    })().finally(() => { actualizando = null; });
    return actualizando;
}

/** Comprueba un archivo de datos. Devuelve { res, esNuevo }. */
async function actualizarDatos(ruta) {
    const cache = await caches.open(CACHE_DATOS);
    const [guardado, res] = await Promise.all([cache.match(url(ruta)), pedir(ruta)]);
    const esIgual = await esElMismo(guardado, res);
    if (!esIgual) await cache.put(url(ruta), res.clone());
    return { res, esNuevo: Boolean(guardado) && !esIgual };
}

/** Tipos de letra de Google: la hoja de estilo y los archivos con letras latinas. */
async function guardarLetras() {
    const cache = await caches.open(CACHE_EXTRA);
    await Promise.all(LETRAS.map(async (hoja) => {
        const res = await fetch(hoja);
        const css = await res.clone().text();
        const latinas = css.split(/(?=\/\* [\w-]+ \*\/)/).filter((bloque) => /^\/\* latin(-ext)? \*\//.test(bloque));
        const archivos = latinas.flatMap((bloque) => Array.from(bloque.matchAll(/url\((https:[^)]+)\)/g), (m) => m[1]));
        await Promise.all(archivos.map(async (archivo) => { if (!await cache.match(archivo)) await cache.add(archivo); }));
        await cache.put(hoja, res);
    }));
}

// ---------------------------------------------------------------- vida del programa

self.addEventListener('install', (ev) => {
    self.skipWaiting();
    if (ACTIVO) ev.waitUntil(Promise.all([actualizarWeb(), ...DATOS.map(actualizarDatos), guardarLetras().catch(() => {})]));
});

self.addEventListener('activate', (ev) => {
    ev.waitUntil((async () => {
        if (ACTIVO) {
            await self.clients.claim();
            return;
        }
        for (const nombre of await caches.keys()) if (nombre.startsWith('sf-')) await caches.delete(nombre);
        await self.registration.unregister();
    })());
});

// ---------------------------------------------------------------- respuestas

const enWeb = async (ruta) => {
    const { web } = await leerEstado();
    return web ? (await caches.open(web)).match(url(ruta)) : undefined;
};

async function servirPagina(ev, ruta) {
    const guardada = await enWeb(ruta);
    if (!guardada) return fetch(ev.request);
    ev.waitUntil(leerEstado().then(({ comprobado = 0 }) => (Date.now() - comprobado > ENTRE_COMPROBACIONES ? actualizarWeb() : null)).catch(() => {}));
    return guardada;
}

async function servirDatos(ev, ruta) {
    const guardado = await (await caches.open(CACHE_DATOS)).match(url(ruta));
    const comprobacion = actualizarDatos(ruta);
    if (!guardado) return (await comprobacion).res;
    ev.waitUntil(comprobacion.then(async ({ esNuevo }) => {
        if (esNuevo) (await self.clients.get(ev.clientId))?.postMessage({ tipo: 'datos-nuevos' });
    }).catch(() => {})); // sin conexión: vale lo guardado
    return guardado;
}

async function servirExtra(ev) {
    const cache = await caches.open(CACHE_EXTRA);
    const guardado = await cache.match(ev.request);
    if (guardado) return guardado;
    const res = await fetch(ev.request);
    if (res.ok || res.type === 'opaque') ev.waitUntil(cache.put(ev.request, res.clone()));
    return res;
}

const rutaDe = (href) => new URL(href).pathname.slice(RAIZ.pathname.length) || 'index.html';

async function servirArchivo(ev, ruta) {
    const pagina = ev.clientId && await self.clients.get(ev.clientId);
    if (pagina && SOLO_EN_LINEA.includes(rutaDe(pagina.url))) return fetch(ev.request);
    if (DATOS.includes(ruta)) return servirDatos(ev, ruta);
    const guardado = await enWeb(ruta);
    if (guardado) return guardado;
    return ruta.startsWith('images/') ? servirExtra(ev) : fetch(ev.request);
}

const AVISO = `<!DOCTYPE html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sin conexión</title>
<body style="font:1.05rem/1.5 'Open Sans',system-ui,sans-serif;text-align:center;padding:18vh 24px;color-scheme:light dark"><h1 style="font-size:1.4rem">Sin conexión</h1>
<p>Esta página necesita internet. Las canciones y los salmos sí funcionan.</p><p><a href="./index.html">Ir al inicio</a></p></body></html>`;

self.addEventListener('fetch', (ev) => {
    const { request } = ev;
    if (!ACTIVO || request.method !== 'GET') return;
    const destino = new URL(request.url);
    if (['fonts.googleapis.com', 'fonts.gstatic.com'].includes(destino.hostname)) {
        ev.respondWith(servirExtra(ev));
        return;
    }
    if (destino.origin !== RAIZ.origin || !destino.pathname.startsWith(RAIZ.pathname)) return;
    const ruta = decodeURI(rutaDe(request.url));
    if (request.mode === 'navigate') {
        if (PAGINAS.includes(ruta)) ev.respondWith(servirPagina(ev, ruta));
        else if (SOLO_EN_LINEA.includes(ruta)) ev.respondWith(fetch(request).catch(() => new Response(AVISO, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
        return;
    }
    ev.respondWith(servirArchivo(ev, ruta));
});

// ---------------------------------------------------------------- mesa de sonido

// La conexión con la mesa (javascript/modules/mesa.mjs) va sin cifrar. Si la abre una página, Chrome la marca como no
// segura hasta que se cierra, y la aplicación instalada pierde la pantalla completa. Abierta desde aquí, no.
const mesas = new Map(); // id -> { socket, puerto, visto }

function abrirMesa({ id, host }, puerto) {
    const socket = new WebSocket(`ws://${host}`);
    const mesa = { socket, puerto, visto: Date.now() };
    mesas.set(id, mesa);
    let ultimoNivel = 0;
    const cerrar = () => {
        clearInterval(guardia);
        mesas.delete(id);
        socket.close();
        puerto.postMessage({ cerrada: true });
    };
    const guardia = setInterval(() => { if (Date.now() - mesa.visto > 15000) cerrar(); }, 5000); // la página ya no está
    socket.onopen = () => puerto.postMessage({ abierta: true });
    socket.onclose = cerrar;
    socket.onerror = cerrar;
    socket.onmessage = ({ data }) => {
        if (/^3:::(?:VU|RTA)/.test(data)) { // niveles: decenas por segundo. Basta uno para saber que sigue ahí
            if (Date.now() - ultimoNivel < 1000) return;
            ultimoNivel = Date.now();
        }
        puerto.postMessage({ datos: data });
    };
    puerto.onmessage = ({ data }) => {
        if (data.cerrar) cerrar();
        else if (socket.readyState === WebSocket.OPEN) socket.send(data.enviar);
    };
}

// Desde la página de configuración: 'estado', o 'comprobar' para buscar novedades ahora
self.addEventListener('message', (ev) => {
    if (ev.data?.tipo === 'mesa') {
        abrirMesa(ev.data, ev.ports[0]);
        return;
    }
    if (ev.data?.tipo === 'mesa-viva') { // recibirlo ya evita que el navegador duerma este programa
        const mesa = mesas.get(ev.data.id);
        if (mesa) {
            mesa.visto = Date.now();
            mesa.puerto.postMessage({ viva: true });
        }
        return;
    }
    const responder = async () => {
        if (ev.data === 'comprobar') {
            const [hayWeb, ...datos] = await Promise.all([actualizarWeb(), ...DATOS.map(actualizarDatos)]);
            return { hayNovedades: hayWeb || datos.some((d) => d.esNuevo), ...await leerEstado() };
        }
        return leerEstado();
    };
    ev.waitUntil(responder().catch((err) => ({ error: err.message })).then((data) => ev.ports[0]?.postMessage(data)));
});
