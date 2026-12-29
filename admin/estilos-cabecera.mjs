/**
 * Estilos de la cabecera de un apartado. Para añadir uno basta con ponerlo en HEAD_STYLES: con eso sale en el selector
 * de «Canciones», con su miniatura, en las páginas del editor (los dos) y en el PDF. Lo pinta cabeceras.mjs.
 *
 *   id       letras y guiones. Se guarda en los cantorales: no se cambia nunca
 *   name     cómo se llama en el selector
 *   layers   dibujos del fondo, del de más abajo al de más arriba:
 *              path     trazado en mm desde la esquina de arriba a la izquierda de la página (148 mm de ancho; la cabecera
 *                       ocupa unos 40 de alto): [orden, ...puntos] con órdenes M, L, C y Z, como en SVG. readPath() lee
 *                       el de un SVG y place() lo pasa de píxeles (559,4 de ancho) a mm
 *              color    'section' (el del apartado), 'shade' (su tono oscuro), 'white', 'black' o 'navy'. Sin él, solo sale en
 *                       blanco y negro
 *              bn       el que lleva en blanco y negro ('section' y 'shade' son ahí sus grises). Sin él, ahí no sale
 *              tint     cuánto del color, de 1 a 100: el resto es blanco
 *              mix      mezclas, una detrás de otra: [cuánto queda, de 1 a 100, con qué color]. bnMix, las de blanco y negro
 *              opacity  de 0 a 1
 *              line     grosor en mm, si es una línea; sin él, es un relleno
 *              isRound  la línea acaba redondeada; clip, el trazado del que no se sale
 *              when     'image' o 'plain': solo con imagen, o solo sin ella
 *   image    { side: 'left' | 'right', top, size, radius, zoom, gap, shadow, line: { width, color, bn } } en mm. `gap` es lo
 *            que la separa del título y `line`, la raya que la rodea
 *   margins  { left, right } en mm. Sin ellos, los de las canciones, que cambian de lado con la página
 *   room     mm que puede ocupar el título sin imagen, para que no pise el dibujo. Sin él, todo el ancho
 *   text     cuerpos en puntos, y su sitio de una de estas dos formas:
 *              - eyebrow, title y longTitle (el título que no cabe en un renglón) con su `baseline`, en mm
 *              - `middle`, en mm: texto pequeño y título, centrados a esa altura y con `gap` mm entre los dos
 *            withImage: lo que cambia cuando hay imagen. ink y soft: color del título y del texto pequeño, [color, mezclas]
 *            isOnSection: va encima del color del apartado, así que en los oscuros se escribe en blanco
 */
import { assisi, closeUp, flight, flowers, granada, nativity, night, sierra, willow } from './escenas-cabecera.mjs';
import { CLEF, NOTES, box, heightAt, place } from './trazos.mjs';

const PAGE = 559.4;
const curve = (y0, c1, c2, y1) => [['M', [0, y0]], ['C', c1, c2, [PAGE, y1]]];
const under = (path) => [...path, ['L', [PAGE, 0]], ['L', [0, 0]], ['Z']];
const LIGHT_WAVE = place(under(curve(96, [230, 24], [420, 118], 62)), 0, 0);
const WAVE = place(under(curve(76, [210, 8], [400, 104], 44)), 0, 0);

// Pentagrama: cinco líneas con la forma de la ola
const STAFF = [42, [210, -26], [400, 70], 10];
const STAFF_GAP = 6;
const LINES = [0, 1, 2, 3, 4].map((i) => place(curve(...STAFF), 0, i * STAFF_GAP));

const staffAt = (x) => heightAt(STAFF, x, PAGE); // altura de su línea de arriba en un punto de la página
const note = ([kind, x, step]) => place(NOTES[kind], x, staffAt(x) + step * STAFF_GAP / 2, 0.86);
const MUSIC = [
    ...place(CLEF, 34 - 355 * 0.0385, staffAt(34) + 23, 0.0385),
    ...[['quarter', 88, 6], ['quarter', 122, 4], ['beamed', 160, 3], ['eighth', 214, 5], ['quarter', 252, 2], ['beamed', 290, 4], ['eighth', 346, 3], ['quarter', 384, 5]].flatMap(note),
];
const MUSIC_END = [['beamed', 424, 2], ['eighth', 480, 4], ['quarter', 522, 1]].flatMap(note); // donde iría la imagen

/** La ola, igual en todos los estilos que la llevan. */
const WAVES = [{ path: LIGHT_WAVE, color: 'section', tint: 45 }, { path: WAVE, color: 'section' }];
const WAVE_LOOK = {
    // Un poco ampliada, porque algunas portadas traen un filo oscuro
    image: { side: 'right', top: 4.2, size: 31.2, radius: 1.6, zoom: 1.045, gap: 3, shadow: true, line: { width: 0.21, bn: 'black' } },
    text: {
        eyebrow: { size: 6.5, leading: 8, baseline: 26.2 },
        title: { size: 19, leading: 22, baseline: 34.1 },
        longTitle: { size: 14.5, leading: 17, baseline: 32.5 },
    },
};

/** Las escenas: la imagen, siempre en el mismo sitio, y el título a la altura que deje libre el dibujo. */
const sceneText = (baseline) => ({
    eyebrow: { size: 6.5, leading: 8, baseline: baseline - 7.9 },
    title: { size: 19, leading: 22, baseline },
    longTitle: { size: 14.5, leading: 17, baseline: baseline - 1.6 },
});
const scene = (id, name, layers, baseline, { room, imageBaseline = baseline, ...look } = {}) => ({
    id, name, layers, ...(room ? { room } : {}),
    image: { ...WAVE_LOOK.image, top: 3.4 },
    text: { ...sceneText(baseline), soft: ['shade', [[80, 'section']]], ...look, ...(imageBaseline === baseline ? {} : { withImage: sceneText(imageBaseline) }) },
});
const ON_NIGHT = { ink: ['white', []], soft: ['section', [[50, 'white']]] };

export const HEAD_STYLES = [
    {
        id: 'notas',
        name: 'Ola con notas',
        layers: [
            ...WAVES,
            { path: LINES.flat(), color: 'white', bn: 'black', opacity: 0.55, line: 0.22 },
            { path: MUSIC, color: 'white', bn: 'black', opacity: 0.7 },
            { path: MUSIC_END, color: 'white', bn: 'black', opacity: 0.7, when: 'plain' },
        ],
        ...WAVE_LOOK,
    },
    {
        id: 'ola',
        name: 'Ola',
        layers: [...WAVES, { path: place(curve(76, [210, 8], [400, 104], 44), 0, 0), bn: 'black', line: 0.28 }],
        ...WAVE_LOOK,
    },
    {
        id: 'banda',
        name: 'Banda de color',
        layers: [{ path: box(0, 0, 148, 36), color: 'section' }, { path: [['M', [15.5, 36]], ['L', [132.5, 36]]], bn: 'black', line: 0.28 }],
        image: { side: 'left', top: 4, size: 28, radius: 1.23, zoom: 1, gap: 6.2, line: { width: 0.28, color: 'white', bn: 'black' } },
        margins: { left: 15.5, right: 12.3 },
        text: { middle: 18, gap: 1.2, eyebrow: { size: 7.5, leading: 9 }, title: { size: 19, leading: 22 }, isOnSection: true },
    },
    scene('sierra', 'Sierra con la tau', sierra, 18, { room: 72 }),
    scene('asis', 'Asís', assisi, 17, { room: 74 }),
    scene('granada', 'Granada', granada, 17, { room: 66, imageBaseline: 15 }),
    scene('noche', 'Noche', night, 21, { room: 96, ...ON_NIGHT }),
    scene('belen', 'Belén', nativity, 21, { room: 88, imageBaseline: 15, ...ON_NIGHT }),
    scene('vuelo', 'Vuelo', flight, 23, { room: 78, isOnSection: true }),
    scene('paloma', 'Paloma de cerca', closeUp, 23, { room: 62, isOnSection: true }),
    { ...scene('sauce', 'Sauce', willow, 34.1, { room: 108, soft: undefined }), image: WAVE_LOOK.image },
    scene('flores', 'Flores del campo', flowers, 20, { room: 62, imageBaseline: 17.5 }),
];

/** El de los discos y el de los cantorales que no dicen ninguno. */
export const DEFAULT_HEAD = HEAD_STYLES[0].id;
export const headStyle = (id) => HEAD_STYLES.find((style) => style.id === id) || HEAD_STYLES[0];
