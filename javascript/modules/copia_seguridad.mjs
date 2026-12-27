/**
 * Copia de seguridad de lo que cada uno guarda en su navegador: sesiones y ajustes. Se descarga como un archivo y se
 * recupera en el mismo dispositivo o en otro. El token de administrador no va nunca en ella.
 */
import { cleanHost } from './mesa.mjs';
import { nombreLibre, validarYNormalizarSesion } from './sesiones_datos.mjs';

const TIPO = 'sf-songs-copia';
const MAX_BYTES = 5 * 1024 * 1024;
const ICONOS = ['default', 'coral', 'gold', 'peach', 'blue'];

function leer(clave, porDefecto) {
    try {
        return JSON.parse(localStorage.getItem(clave)) ?? porDefecto;
    } catch {
        return porDefecto;
    }
}

const guardar = (clave, valor) => localStorage.setItem(clave, JSON.stringify(valor));
const esObjeto = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const cancionValida = (item) => validarYNormalizarSesion(['x', item])?.[1];

/** Las sesiones que se pueden leer, sin las canciones estropeadas. */
const sesionesValidas = (lista) => (Array.isArray(lista) ? lista : [])
    .filter((s) => Array.isArray(s) && typeof s[0] === 'string' && s[0].trim())
    .map(([titulo, ...canciones]) => [titulo.trim(), ...canciones.map(cancionValida).filter(Boolean)]);

/** Contenido del archivo. */
export function crearCopia(fecha = new Date()) {
    return {
        tipo: TIPO,
        version: 1,
        fecha: fecha.toISOString(),
        sesiones: sesionesValidas(leer('sesiones', [])),
        iconos: leer('sesion_iconos', {}),
        recientes: leer('recientes', []),
        velocidades: leer('scrollSpeeds', {}),
        mesa: leer('mesaSonido', null),
        tema: localStorage.getItem('theme'),
        notacion: leer('notation', null),
        colorAcordes: localStorage.getItem('chordColor'),
    };
}

/** Lee el archivo y comprueba que es una copia. Lo de dentro se revisa al recuperarla. */
export async function abrirCopia(archivo) {
    if (archivo.size > MAX_BYTES) throw new Error('El archivo es demasiado grande para ser una copia.');
    let datos = null;
    try {
        datos = JSON.parse(await archivo.text());
    } catch { /* se dice abajo */ }
    if (datos?.tipo !== TIPO || !Array.isArray(datos.sesiones)) throw new Error('Este archivo no es una copia de seguridad de la web.');
    if (datos.version !== 1) throw new Error('La copia es de una versión más nueva de la web. Recarga la página y prueba otra vez.');
    return datos;
}

/**
 * Junta la copia con lo que hay. No borra ninguna sesión: las iguales no se repiten, y si una se llama igual pero es
 * distinta se añade con otro nombre. Los ajustes quedan como en la copia. Devuelve { nuevas, repetidas }.
 */
export function recuperarCopia(copia) {
    const sesiones = leer('sesiones', []);
    const iconos = leer('sesion_iconos', {});
    let nuevas = 0;
    let repetidas = 0;
    for (const sesion of sesionesValidas(copia.sesiones)) {
        const [titulo, ...canciones] = sesion;
        // También si se recuperó antes con un número detrás
        const esIgual = (otra) => {
            const [suTitulo, ...suyas] = sesionesValidas([otra])[0] || [];
            return suTitulo?.replace(/ \(\d+\)$/, '') === titulo.replace(/ \(\d+\)$/, '') && JSON.stringify(suyas) === JSON.stringify(canciones);
        };
        if (sesiones.some(esIgual)) {
            repetidas++;
            continue;
        }
        sesion[0] = nombreLibre(titulo, sesiones);
        if (esObjeto(copia.iconos) && Object.hasOwn(copia.iconos, titulo) && ICONOS.includes(copia.iconos[titulo])) iconos[sesion[0]] = copia.iconos[titulo];
        sesiones.push(sesion);
        nuevas++;
    }
    guardar('sesiones', sesiones); // lo primero: si no cabe, falla aquí y no cambia nada más
    guardar('sesion_iconos', iconos);

    if (leer('recientes', []).length === 0 && Array.isArray(copia.recientes)) guardar('recientes', copia.recientes.map(cancionValida).filter(Boolean).slice(0, 8));
    if (esObjeto(copia.velocidades)) {
        const buenas = Object.entries(copia.velocidades).filter(([, v]) => Number.isInteger(v) && v >= 1 && v <= 100);
        guardar('scrollSpeeds', { ...leer('scrollSpeeds', {}), ...Object.fromEntries(buenas) });
    }
    if (esObjeto(copia.mesa) && cleanHost(copia.mesa.host ?? '')) {
        const { host, channels, isKnown, isOn } = copia.mesa;
        guardar('mesaSonido', {
            host: cleanHost(host),
            channels: (Array.isArray(channels) ? channels : []).filter((id) => typeof id === 'string' && /^[a-z]{1,2}\.\d{1,2}$/.test(id)),
            isKnown: isKnown === true,
            isOn: isOn !== false,
        });
    }
    if (['auto', 'light', 'dark'].includes(copia.tema)) localStorage.setItem('theme', copia.tema);
    if (Array.isArray(copia.notacion) && ['europe', 'american'].includes(copia.notacion[0])) guardar('notation', [copia.notacion[0], 'auto']);
    if (typeof copia.colorAcordes === 'string' && /^#[0-9a-f]{6}$/i.test(copia.colorAcordes)) localStorage.setItem('chordColor', copia.colorAcordes);
    else if (copia.colorAcordes === null) localStorage.removeItem('chordColor');
    return { nuevas, repetidas };
}
