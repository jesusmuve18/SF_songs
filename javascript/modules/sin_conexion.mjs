/**
 * Pone en marcha sw.js, que guarda la web en el dispositivo para usarla sin conexión, y avisa cuando hay canciones
 * nuevas. Solo en la web publicada: en local taparía los cambios que se están haciendo. Para probarlo en local, abrir
 * cualquier página con ?sin-conexion=probar, y con ?sin-conexion=quitar para dejarlo como estaba.
 */
const TEST_KEY = 'sinConexionPrueba';
const wanted = new URLSearchParams(location.search).get('sin-conexion');
if (wanted === 'probar') localStorage.setItem(TEST_KEY, '1');
if (wanted === 'quitar') localStorage.removeItem(TEST_KEY);

export const isSupported = 'serviceWorker' in navigator && 'caches' in window;
export const isEnabled = isSupported && (location.hostname.endsWith('.github.io') || localStorage.getItem(TEST_KEY) === '1');

/** Pregunta algo a sw.js: 'estado' o 'comprobar'. */
export async function ask(what) {
    const { active } = await navigator.serviceWorker.ready;
    return new Promise((done) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = (ev) => done(ev.data);
        active.postMessage(what, [port2]);
    });
}

function showNews() {
    if (document.getElementById('aviso-novedades')) return;
    const box = document.createElement('div');
    box.id = 'aviso-novedades';
    box.setAttribute('role', 'status');
    const text = document.createElement('span');
    text.textContent = 'Hay cambios en las canciones.';
    const see = document.createElement('button');
    see.type = 'button';
    see.textContent = 'Actualizar';
    see.addEventListener('click', () => location.reload());
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Cerrar');
    close.addEventListener('click', () => box.remove());
    box.append(text, see, close);
    // Sin esto, pulsarlo detendría el desplazamiento automático de la canción
    box.addEventListener('click', (ev) => ev.stopPropagation());
    document.body.append(box);
    setTimeout(() => box.remove(), 12000);
}

async function start() {
    if (!isEnabled) {
        if (wanted !== 'quitar' || !isSupported) return;
        for (const registration of await navigator.serviceWorker.getRegistrations()) await registration.unregister();
        for (const name of await caches.keys()) if (name.startsWith('sf-')) await caches.delete(name);
        return;
    }
    navigator.serviceWorker.addEventListener('message', (ev) => { if (ev.data?.tipo === 'datos-nuevos') showNews(); });
    await navigator.serviceWorker.register(new URL('../../sw.js', import.meta.url));
    // Que el navegador no lo borre si le falta espacio. Firefox lo preguntaría en una ventana: ahí no se pide
    if (navigator.userAgentData) await navigator.storage?.persist?.();
}

if (document.readyState === 'complete') start().catch(() => {});
else window.addEventListener('load', () => start().catch(() => {}), { once: true });
