/**
 * Portadas del grupo. Para añadir una basta con ponerla en COVER_STYLES: con eso sale en «Portada y textos», con su
 * miniatura, en la página 1 del editor (los dos) y en el PDF. Las pinta portadas.mjs.
 *
 *   id      letras y guiones. Se guarda en los cantorales: no se cambia nunca
 *   name    cómo se llama en la ventana
 *   layers  dibujos del fondo, del de más abajo al de más arriba:
 *             path     trazado en mm desde la esquina de arriba a la izquierda (la página mide 148 × 210): [orden, ...puntos]
 *                      con órdenes M, L, C y Z, como en SVG. En trazos.mjs y figuras.mjs hay dibujos hechos (circle(), leaf(),
 *                      moon()…) y readPath() lee un trazado de SVG
 *             color    '#RRGGBB', o 'navy', 'blue', 'coral', 'peach', 'gold', 'gray', 'white' o 'black'
 *             bn       el que lleva en blanco y negro. Sin él, el gris de su color; con null, ahí no sale. Un dibujo sin
 *                      color y con bn sale solo en blanco y negro
 *             tint     cuánto del color, de 1 a 100: el resto es blanco
 *             opacity  de 0 a 1
 *             line     grosor en mm, si es una línea; sin él, es un relleno
 *             isRound  la línea acaba redondeada
 *             clip     trazado del que no se sale
 *   text    x y width: sitio del título, en mm; align: 'left', 'center' o 'right'; `bottom`: altura de la última línea del
 *           título, que crece hacia arriba; title: { sizes, color, bn }. `sizes` va de mayor a menor: [letras que caben,
 *           cuerpo, interlineado], y vale el primero en que entre el título
 *   foot    { x, y, color, bn, align }: «Grupo San Francisco» y, debajo, «Granada». `y` es la altura de la primera línea
 *
 * «Rayos», la primera, lleva el texto de otra manera: el título en mayúsculas (`caps`) que crece hacia abajo desde
 * `baseline`, con `sub` y `city` detrás, { size, gap, track, color, bn }, y el logo en un círculo, { x, y, width, radius }.
 */
import { SWALLOW, dove, leaf, moon, stalk, star, tau } from './figuras.mjs';
import { arc, box, circle, move, polar, polygon, readPath, round, smooth } from './trazos.mjs';
import { FLIGHT_LINES, HALO, RINGS } from './trazos-portada.mjs';

const [W, H] = [148, 210];
const NAVY = '#1B2B3F';
const BLUE = '#AEC4DB';
const STEEL = '#4F7596';
const CORAL = '#DE7A4E';
const BRICK = '#C9623B';
const PEACH = '#F2B476';
const GOLD = '#EBCF86';
const CREAM = '#F7F3EA';
const WHITE = '#FFFFFF';

const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const page = (color, bn) => ({ path: box(0, 0, W, H), color, ...(bn ? { bn } : {}) });

// ---------------------------------------------------------------- texto

/** Tamaños del título: `first`, el de uno muy corto («Cantoral»); `second`, el del que ya necesita dos líneas. */
const sizes = (first = 68, second = 34) => [[8, first, first], [10, Math.min(54, first), Math.min(54, first)], [13, 44, 46], [32, second, second + 2], [48, 25, 27], [80, 20, 22], [Infinity, 16, 18]];
const title = (bottom, { color = NAVY, first, second } = {}) => ({ x: 13, width: 124, align: 'left', bottom, title: { sizes: sizes(first, second), color } });

// ---------------------------------------------------------------- figuras

const WINGS = [['peach', PEACH, '#A3A3A3'], ['gold', GOLD, '#DADADA'], ['coral', CORAL, '#757575']]; // en blanco y negro, que no se confundan con el azul
const wings = (x, y, scale, colors = WINGS) => colors.map(([part, color, bn]) => ({ path: move(dove[part], x, y, scale), color, bn }));
/** La paloma del logo, en un cuadro de 136,8 mm por la escala. */
const doveLayers = (x, y, scale, colors) => [
    { path: move(dove.white, x, y, scale), color: WHITE },
    ...wings(x, y, scale, colors),
    { path: move(dove.eye, x, y, scale), color: '#8BA0B8' },
];

/** El logo, pequeño, delante de la firma, que empieza en SIGNED. */
const SEAL = 7.4;
const SIGNED = 13 + 2 * SEAL + 3.6;
const seal = (y) => [{ path: circle(13 + SEAL, y + 1.5, SEAL), color: BLUE }, ...doveLayers(13 + SEAL * 0.06, y + 1.5 - SEAL * 0.94, SEAL * 0.94 / 68.4)];

// ---------------------------------------------------------------- Rayos

const T1 = [52, 48];
const T2 = [17, 46];
const B1 = [98, 156];
const RAYS = [
    ['coral', [0, 14], T2, [0, 88]], ['navy', [0, 0], [17, 0], T2, [0, 14]], ['coral', [17, 0], [34, 0], T2], ['navy', [29, 13], T1, [25, 22]],
    ['peach', [34, 0], [52, 0], T1], ['navy', [52, 0], [62, 0], T1], ['coral', [62, 0], [88, 0], T1], ['blue', [88, 0], [102, 0], T1],
    ['navy', [86, 15], [148, 0], [148, 13]], ['pale', [102, 0], [148, 0], [86, 15]],
    ['navy', B1, [0, 174], [0, 179]], ['coral', B1, [0, 179], [0, 184]], ['navy', B1, [0, 184], [0, 202]], ['blue', B1, [16, 210], [52, 210]],
    ['peach', B1, [52, 210], [63, 210]], ['navy', B1, [63, 210], [94, 210]], ['navy', B1, [106, 210], [115, 210]],
    ['coral', B1, [132, 210], [148, 210], [148, 200]], ['navy', B1, [148, 200], [148, 188]], ['gold', B1, [148, 188], [148, 184]],
].map(([color, ...points]) => ({ path: polygon(...points), ...(color === 'pale' ? { color: 'blue', tint: 60 } : { color }) }));

// ---------------------------------------------------------------- Olivo

/** Una rama que cruza la página, con hojas a los dos lados. */
function oliveBranch() {
    const [a, b, c, d] = [[14, 222], [40, 150], [48, 92], [112, -14]];
    const at = (u) => [0, 1].map((k) => (1 - u) ** 3 * a[k] + 3 * (1 - u) ** 2 * u * b[k] + 3 * (1 - u) * u * u * c[k] + u ** 3 * d[k]);
    const slope = (u) => [0, 1].map((k) => (1 - u) ** 2 * (b[k] - a[k]) + 2 * (1 - u) * u * (c[k] - b[k]) + u * u * (d[k] - c[k]));
    const [pale, middle, dark] = [[], [], []];
    [0.16, 0.26, 0.36, 0.46, 0.56, 0.66, 0.76, 0.86, 0.96].forEach((u, i) => [-1, 1].forEach((side) => {
        const isRight = side > 0;
        const v = u + (isRight ? 0.05 : 0);
        const [dx, dy] = slope(v);
        const degrees = Math.atan2(dy, dx) * 180 / Math.PI + side * [44, 36, 48, 38, 45, 35, 42, 37, 30][(i + (isRight ? 4 : 0)) % 9];
        const length = [36, 45, 41, 48, 43, 46, 38, 40, 30][(i + (isRight ? 3 : 0)) % 9];
        const half = (w) => move(readPath(`M0 0C${length * 0.25} ${w * 1.5} ${length * 0.7} ${w * 1.3} ${length} 0Z`), ...at(v), 1, degrees);
        (isRight ? pale : middle).push(...half(-length * 0.115));
        (isRight ? middle : dark).push(...half(length * 0.115));
    }));
    return [
        { path: dark, color: '#8CA6C0', bn: '#6E6E6E' }, { path: middle, color: BLUE, bn: '#9A9A9A' }, { path: pale, color: '#DCE5EE', bn: '#C4C4C4' },
        { path: [['M', a], ['C', b, c, d]], color: CREAM, bn: 'black', line: 1 },
    ];
}

// ---------------------------------------------------------------- Sierra

const RIDGES = ['#F4C08C', '#EFA777', '#DE8264', '#A9667A', '#5F5674', '#33415C', NAVY].map((color, i) => {
    const [top, height, phase] = [84 + i * 14.5 + i * i * 0.35, 11 - i * 0.7, i * 1.9 + 0.4];
    const line = times(10, (k) => [k * W / 9, top + height * (Math.sin(k * 1.15 + phase) * 0.6 + Math.sin(k * 2.3 + phase * 2.1) * 0.4)]);
    return { path: [...smooth(line), ['L', [W, H]], ['L', [0, H]], ['Z']], color };
});

// ---------------------------------------------------------------- Sauce

/** Las ramas que caen: [x, largo, balanceo]. */
const willow = [[10, 118, 4], [32, 86, -4], [54, 150, 4], [75, 104, -4], [96, 132, 4], [117, 76, -4], [138, 122, 4]].flatMap(([x, length, sway], k) => {
    const at = (u) => [x + sway * Math.sin(u * 2.6), -6 + u * length];
    const count = Math.round(length / 6.4);
    const halves = times(count, (i) => {
        const u = (i + 1) / count;
        const size = 17 * (0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, u * 1.05)));
        return leaf(...at(u), i + 1 === count ? 90 : 90 + (i % 2 ? 1 : -1) * (30 + 6 * Math.sin((i + 1) * 1.7 + k)), size, size * 0.17);
    });
    const [stem, upper, lower] = k % 3 === 1 ? ['#6F93A8', '#8FAFC4', BLUE] : [NAVY, '#2C425C', NAVY];
    return [
        { path: smooth(times(8, (i) => at(i / 7))), color: stem, line: 0.6 },
        { path: halves.flatMap(([half]) => half), color: upper },
        { path: halves.flatMap(([, half]) => half), color: lower },
    ];
});

// ---------------------------------------------------------------- Cántico de las criaturas

const FLAME = readPath('M0 0C-15 0 -23 -10 -22 -22C-21 -33 -12 -38 -9 -49C-8 -53 -8 -56 -9 -60C2 -56 9 -47 10 -37C13 -40 14.5 -43 14.5 -47C20 -40 23 -31 22 -21C21 -9 14 0 0 0Z');

/** Los rayos del sol: uno largo y uno corto. */
const sunRays = (x, y, r, isShort) => times(8, (i) => i * 45 + (isShort ? 22.5 : 0)).flatMap((a) => [['M', polar(x, y, r * 1.36, a).map(round)], ['L', polar(x, y, r * (isShort ? 1.62 : 1.95), a).map(round)]]);
/** Una racha de viento, que se enrosca hacia arriba o hacia abajo. */
const gust = (x, y, length, r, isUp) => [['M', [x, y]], ['L', [x + length, y]], ...(isUp ? arc(x + length, y - r, r, 90, -180) : arc(x + length, y + r, r, -90, 180))];
/** El agua, de lado a lado de su cuadro. */
const ripple = (x, y, width, length, height) => times(Math.ceil(width / length * 2) + 3, (i) => x + (i - 2) * length / 2)
    .flatMap((left, i) => [...(i ? [] : [['M', [left, y]]]), ...readPath(`M${left} ${y}Q${left + length / 4} ${y + (i % 2 ? height : -height)} ${left + length / 2} ${y}`).slice(1)])
    .map(([order, ...points]) => [order, ...points.map((p) => p.map(round))]);

const CELLS = { sun: [0, 0, 86, 58], moon: [86, 0, 62, 58], wind: [0, 58, 56, 50], water: [56, 58, 92, 50], fire: [0, 108, 62, 50], earth: [62, 108, 86, 50] };
/** Un cuadro con su dibujo, que no se sale de él. */
const cell = (name, color, ...drawings) => [{ path: box(...CELLS[name]), color }, ...drawings.map((drawing) => ({ clip: box(...CELLS[name]), ...drawing }))];
const flowers = [[105, 160, 46, CORAL], [83, 161, 33, CREAM], [127, 161, 33, CREAM]].map(([x, y, h, color]) => ({ ...stalk(x, y, h), h, color }));
const canticle = [
    ...cell('sun', GOLD, { path: circle(43, 29, 12.8), color: CORAL }, { path: sunRays(43, 29, 12.8), color: CORAL, line: 2.56, isRound: true }, { path: sunRays(43, 29, 12.8, true), color: '#E9946A', line: 2.56, isRound: true }),
    ...cell('moon', NAVY, { path: moon(114, 29, 17), color: CREAM }, { path: [...star(133, 16, 5), ...star(137, 37, 3.2), ...star(97, 49, 2.6)], color: GOLD }),
    ...cell('wind', BLUE, { path: [...gust(9, 79, 28, 6.2, true), ...gust(9, 86.5, 37, 5.2), ...gust(9, 94, 18, 3.6)], color: WHITE, line: 3.4, isRound: true }),
    ...cell('water', STEEL, ...[CREAM, BLUE].map((color, k) => ({ path: times(5, (i) => i).filter((i) => i % 2 === k).flatMap((i) => ripple(56 - (i % 2) * 11.5, 66.5 + i * 8.6, 104, 23, 8)), color, line: 3.4, isRound: true }))),
    ...cell('fire', CORAL, ...[[1, GOLD], [0.66, '#EE9A5C'], [0.34, CREAM]].map(([size, color]) => ({ path: move(FLAME, 31, 152, size * 39 / 60), color }))),
    ...cell('earth', PEACH,
        ...flowers.map(({ stem, h }) => ({ path: stem, color: NAVY, line: round(h * 0.055), isRound: true })),
        { path: flowers.flatMap(({ leaves }) => leaves), color: NAVY },
        ...flowers.map(({ flower, color }) => ({ path: flower, color }))),
];

// ---------------------------------------------------------------- las portadas

const CIRCLE = circle(88, 88, 50);
const LEAVING = [-5, 10, 1.06]; // la paloma que sale del círculo

export const COVER_STYLES = [
    {
        id: 'rayos',
        name: 'Rayos',
        layers: RAYS,
        logo: { x: 74.5, y: 83.5, width: 34, radius: 23 },
        text: {
            x: 10, width: 129, align: 'center', baseline: 127.7,
            title: { sizes: [[16, 33, 37], [36, 24, 28], [Infinity, 17.5, 22]], color: 'navy', caps: true },
            sub: { size: 11, gap: 8.4, track: 14, color: 'navy' }, city: { size: 9.5, gap: 5.8, track: 26, color: 'gray' },
        },
    },
    {
        id: 'vuelo',
        name: 'Vuelo',
        layers: [page(BLUE), ...doveLayers(-42, 37.5, 1.5)],
        text: title(29, { first: 57 }),
        foot: { x: 13.5, y: 39.5, color: NAVY },
    },
    {
        id: 'alas',
        name: 'Alas',
        layers: [page(CREAM), ...wings(-47, -80, 2.3, [['peach', '#EBA863'], ['gold', '#E3C16E'], ['coral', '#D76C3F']])],
        text: title(171),
        foot: { x: 13.6, y: 186, color: NAVY },
    },
    {
        id: 'olivo',
        name: 'Olivo',
        layers: [page(NAVY, 'white'), ...oliveBranch()],
        text: { x: 73, width: 62, align: 'right', bottom: 176, title: { sizes: [[8, 38, 40], [30, 24, 26], [55, 19, 21], [Infinity, 15, 17]], color: CREAM, bn: 'black' } },
        foot: { x: 135, y: 186.5, align: 'right', color: CREAM, bn: 'black' },
    },
    {
        id: 'paloma',
        name: 'Paloma',
        layers: [{ path: circle(74, 80, 56), color: BLUE }, ...doveLayers(17, 31, 0.8)],
        text: title(176),
        foot: { x: 13.6, y: 188, color: NAVY },
    },
    {
        id: 'contraluz',
        name: 'Contraluz',
        layers: [
            { path: move(dove.white, ...LEAVING), color: BLUE }, { path: CIRCLE, color: BLUE },
            { path: move(dove.white, ...LEAVING), color: WHITE, clip: CIRCLE }, ...doveLayers(...LEAVING).slice(1),
        ],
        text: title(181),
        foot: { x: 13.6, y: 192.5, color: NAVY },
    },
    {
        id: 'cielo',
        name: 'Cielo',
        layers: [{ path: readPath('M148 0V118C122 150 84 154 50 142C24 133 14 112 26 88C42 56 66 30 92 0Z'), color: BLUE }, ...doveLayers(26, 14, 0.93)],
        text: title(182),
        foot: { x: 13.6, y: 193.5, color: NAVY },
    },
    {
        id: 'ondas',
        name: 'Ondas',
        layers: [
            ...FLIGHT_LINES.map(([color, line, d]) => ({ path: readPath(d), color: { blue: BLUE, peach: PEACH, coral: '#E9946A' }[color], line })),
            { path: readPath(HALO), color: BLUE }, ...doveLayers(20, 22, 0.8), { path: box(0, 157, W, 53), color: WHITE },
        ],
        text: title(181, { second: 30 }),
        foot: { x: 13.6, y: 192.5, color: NAVY },
    },
    {
        id: 'sierra',
        name: 'Sierra',
        layers: [
            page('#F9DDB4'), { path: circle(98, 72, 27), color: CREAM }, RIDGES[0], { path: tau(98, 78, 46), color: NAVY }, ...RIDGES.slice(1),
            { path: [[46, 62, 0.17, 40], [57, 71, 0.12, 48], [35, 73, 0.1, 35]].flatMap((at) => move(SWALLOW, ...at)), color: NAVY }, ...seal(189),
        ],
        text: title(33),
        foot: { x: SIGNED, y: 189, color: CREAM },
    },
    {
        id: 'sauce',
        name: 'Sauce',
        layers: [page(CREAM), ...willow],
        text: title(181),
        foot: { x: 13.6, y: 191.5, color: NAVY },
    },
    {
        id: 'cantico',
        name: 'Cántico',
        layers: [page(CREAM), ...canticle, ...seal(191.5)],
        text: title(181, { first: 60, second: 28 }),
        foot: { x: SIGNED, y: 191.5, color: NAVY },
    },
    {
        id: 'anillos',
        name: 'Anillos',
        layers: [
            page(BRICK), ...RINGS.map(([line, d]) => ({ path: readPath(d), color: CREAM, line })), { path: tau(74, 72.2, 48.5), color: CREAM },
            { path: box(0, 152, W, 58), color: CREAM }, ...seal(187.5),
        ],
        text: title(176, { second: 28 }),
        foot: { x: SIGNED, y: 187.5, color: NAVY },
    },
];

/** La de los cantorales que no dicen ninguna. */
export const DEFAULT_COVER = COVER_STYLES[0].id;
export const coverStyle = (id) => COVER_STYLES.find((style) => style.id === id) || COVER_STYLES[0];
