/**
 * Los dibujos de las cabeceras ilustradas con escenas: paisajes, palomas y plantas. Los estilos que los llevan están en
 * estilos-cabecera.mjs, que explica cómo es una capa. Todo va en mm y en los tonos del apartado. Sin Node ni DOM.
 *
 * Las capas con `when: 'image'` dejan sitio a la imagen, que va a la derecha desde los 107 mm.
 */
import { SWALLOW, dove, leaf, moon, stalk, star, tau } from './figuras.mjs';
import { box, circle, move, readPath, round, smooth } from './trazos.mjs';

const [W, H] = [148, 38];
const BAND = box(0, 0, W, H);
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));

// ---------------------------------------------------------------- tonos

/** El color del apartado aclarado: queda un `part` por ciento. En blanco y negro, su gris igual de claro. */
const pale = (part) => ({ color: 'section', bn: 'section', mix: [[part, 'white']] });
/** Oscurecido: de 0, el del apartado, a 100, casi negro. Desde 60 tira además a azul marino. */
const deep = (part) => ({ color: 'section', bn: 'section', mix: [[100 - Math.min(part, 80), 'shade'], ...(part > 60 ? [[round(100 - (part - 60) * 1.2), 'navy']] : [])] });
const SECTION = { color: 'section', bn: 'section' };
const WHITE = { color: 'white', bn: 'white' };
const NAVY = { color: 'navy', bn: 'black' };
/** Un tono de noche: oscuro y tirando a azul marino. En blanco y negro, claro, que el cielo ahí va en blanco. */
const dusk = (part, bnPart) => ({ color: 'shade', bn: 'section', mix: [[part, 'navy']], bnMix: [[bnPart, 'white']] });

const only = (when, ...layers) => layers.flat().map((layer) => ({ ...layer, when }));
const inImage = (...layers) => only('image', ...layers);
const inPlain = (...layers) => only('plain', ...layers);

// ---------------------------------------------------------------- piezas

/** Las lomas de un paisaje: [altura, relieve, fase]. */
const ridgeAt = ([top, height, phase], x) => {
    const i = x * 9 / W;
    return top + height * (Math.sin(i * 1.15 + phase) * 0.6 + Math.sin(i * 2.3 + phase * 2.1) * 0.4);
};
const ridge = (hill) => [...smooth(times(10, (i) => [i * W / 9, ridgeAt(hill, i * W / 9)])), ['L', [W, H]], ['L', [0, H]], ['Z']];
const swallows = (...list) => list.flatMap((at) => move(SWALLOW, ...at));
const stars = (...list) => list.flatMap(([x, y, r]) => star(x, y, r));

/** Un ciprés en dos tonos: entero y su mitad en sombra. */
const cypress = (x, y, h) => {
    const w = h * 0.13;
    const side = (s) => `C${x + s * w * 0.7} ${y - h * 0.7} ${x + s * w * 1.5} ${y - h * 0.3} ${x + s * w * 0.75} ${y - h * 0.06}`;
    return [
        [...move(readPath(`M${x} ${y - h}${side(1)}Q${x} ${y} ${x - w * 0.75} ${y - h * 0.06}C${x - w * 1.5} ${y - h * 0.3} ${x - w * 0.7} ${y - h * 0.7} ${x} ${y - h}Z`), 0, 0), ...box(round(x - 0.18), round(y - h * 0.1), 0.36, round(h * 0.1 + 0.6))],
        move(readPath(`M${x} ${y - h}${side(1)}Q${x + w * 0.4} ${y - h * 0.02} ${x} ${y - h * 0.015}Z`), 0, 0),
    ];
};
const cypresses = (hill, light, dark, ...list) => {
    const trees = list.map(([x, h]) => cypress(x, ridgeAt(hill, x) + 0.5, h));
    return [{ path: trees.flatMap(([whole]) => whole), ...light }, { path: trees.flatMap(([, half]) => half), ...dark }];
};
const ellipse = (cx, cy, rx, ry) => circle(0, 0, 100).map(([order, ...points]) => [order, ...points.map(([x, y]) => [round(cx + x * rx / 100), round(cy + y * ry / 100)])]);
/** Árboles de copa redonda. */
const trees = (hill, light, dark, ...list) => {
    const parts = list.map(([x, h]) => {
        const y = ridgeAt(hill, x) + 0.3;
        const [first, second, ...rest] = [[-0.22, -0.55, 0.2], [0.2, -0.6, 0.22], [0, -0.78, 0.22], [-0.05, -0.5, 0.18]].map(([a, b, r]) => ellipse(x + a * h, y + b * h, r * h * 1.15, r * h * 0.82));
        return { trunk: move(readPath(`M${x - h * 0.035} ${y + 0.4}L${x - h * 0.02} ${y - h * 0.5}L${x + h * 0.04} ${y - h * 0.5}L${x + h * 0.035} ${y + 0.4}Z`), 0, 0), top: [first, ...rest].flat(), side: second };
    });
    return [{ path: parts.flatMap(({ side }) => side), ...light }, { path: parts.flatMap(({ trunk, top }) => [...trunk, ...top]), ...dark }];
};
const fir = (x, y, h) => {
    const [right, left] = [[], []];
    for (let i = 1; i <= 5; i++) {
        const [w, at] = [h * 0.21 * i / 5 + h * 0.03, y - h + h * 0.9 * i / 5];
        right.push([x + w, at], [x + w * 0.5, at - h * 0.025]);
        left.unshift([x - w * 0.5, at - h * 0.025], [x - w, at]);
    }
    const t = h * 0.025;
    return [[x, y - h], ...right, [x + t, y - h * 0.12], [x + t, y + 1], [x - t, y + 1], [x - t, y - h * 0.12], ...left].map((p, i) => [i ? 'L' : 'M', p.map(round)]).concat([['Z']]);
};
const firs = (hill, ...list) => list.flatMap(([x, h]) => fir(x, ridgeAt(hill, x) + 0.4, h));

/** Una ermita vista en esquina: la fachada, la nave que se aleja y la torre. */
const chapel = (x, y, scale) => {
    const put = (d) => move(readPath(d), x, y, scale);
    return [
        { path: put('M8.6 -10V-16.6H12.6V-10Z'), ...WHITE },
        { path: put('M9.8 -11.6V-14C9.8 -15.1 11.4 -15.1 11.4 -14V-11.6Z'), ...NAVY },
        { path: put('M7.9 -16.3L10.6 -19.3L13.3 -16.3ZM10.35 -22V-19H10.85V-22ZM9.6 -21.3H11.6V-20.8H9.6Z'), ...deep(62) },
        { path: put('M6 1V-6H17V1Z'), ...pale(28) },
        { path: put('M-6 1V-6.2L0 -10.4L6 -6.2V1Z'), ...WHITE },
        { path: put('M0 -11.2H11.4L18.4 -5.6H7.2Z'), ...deep(48) },
        { path: put('M-7.4 -5.4L0 -11.2L7.4 -5.4L6.7 -4.6L0 -9.8L-6.7 -4.6Z'), ...deep(72) },
        { path: [...put('M-1.7 1V-2.3C-1.7 -4.6 1.7 -4.6 1.7 -2.3V1Z'), ...circle(x, y - 6.4 * scale, 1.05 * scale), ...put('M9 -1.4V-3.1H10V-1.4ZM13 -1.4V-3.1H14V-1.4Z')], ...NAVY },
    ];
};

/** La paloma del logo: tono del cuerpo, de las tres piezas del ala y del ojo. */
const bird = (at, [body, peach, gold, coral, eye]) => [['white', body], ['peach', peach], ['gold', gold], ['coral', coral], ['eye', eye]]
    .map(([part, tone]) => ({ path: move(dove[part], ...at), clip: BAND, ...tone }));
const BRIGHT = [WHITE, pale(55), pale(35), deep(35), deep(65)];
const sky = (part = 40, bnPart = 25) => ({ path: BAND, ...pale(part), bnMix: [[bnPart, 'white']] });

// ---------------------------------------------------------------- Sierra con la tau

const SIERRA = [[24, 3, 0.4], [29, 2.6, 2.3], [33, 2.2, 4.2], [36.5, 1.4, 6.1]];
export const sierra = [
    sky(),
    ...inPlain({ path: circle(118, 16, 11.5), ...WHITE }),
    { path: ridge(SIERRA[0]), ...pale(72) },
    ...inPlain({ path: tau(118, 18.5, 19), ...NAVY }),
    { path: ridge(SIERRA[1]), ...SECTION }, { path: ridge(SIERRA[2]), ...deep(32) }, { path: ridge(SIERRA[3]), ...deep(66) },
    ...inPlain({ path: swallows([92, 12, 0.075, 40], [98, 17, 0.055, 48], [86, 17, 0.045, 35]), ...NAVY }),
];

// ---------------------------------------------------------------- Vuelo y Paloma de cerca

/** La banda de color; en blanco y negro, clara, porque el texto va en negro. */
const band = { path: BAND, ...SECTION, bnMix: [[45, 'white']] };
/** De fondo, casi del color de la banda: el título pasa por encima. */
const QUIET = [pale(62), pale(75), pale(68), pale(90), deep(30)].map((tone, i) => ({ ...tone, bnMix: [[[18, 30, 24, 38, 90][i], 'white']] }));
export const flight = [band, ...inPlain(bird([84, -3.5, 0.42], BRIGHT)), ...inImage(bird([58, -2.2, 0.31], QUIET))];
export const closeUp = [band, ...inPlain(bird([62, -20, 0.72], BRIGHT)), ...inImage(bird([-4, -29, 0.86], QUIET))];

// ---------------------------------------------------------------- Sauce

const STRANDS = [[4, 17], [13, 12], [22, 20], [31, 14], [40, 19], [49, 11], [58, 17], [67, 13], [76, 20], [85, 15], [94, 22], [103, 17], [112, 27], [121, 20], [130, 33], [139, 24], [146, 30]];
const strands = STRANDS.map(([x, length], k) => {
    const at = (u) => [x + (k % 2 ? -1 : 1) * 1.1 * Math.sin(u * 2.6), -2 + u * length];
    const count = Math.round(length / 2.3);
    const leaves = times(count, (i) => {
        const u = (i + 1) / count;
        const size = 5.6 * (0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, u * 1.05)));
        return leaf(...at(u), i + 1 === count ? 90 : 90 + (i % 2 ? 1 : -1) * (30 + 6 * Math.sin((i + 1) * 1.7 + k)), size, size * 0.17);
    });
    return { stem: smooth([0, 0.33, 0.66, 1].map(at)), upper: leaves.flatMap(([half]) => half), lower: leaves.flatMap(([, half]) => half) };
});
export const willow = [[SECTION, deep(24)], [pale(60), pale(80)], [deep(50), deep(70)]].flatMap(([upper, lower], tone) => {
    const mine = strands.filter((_, k) => k % 3 === tone);
    return [
        { path: mine.flatMap(({ stem }) => stem), line: 0.3, ...lower },
        { path: mine.flatMap((strand) => strand.upper), ...upper }, { path: mine.flatMap((strand) => strand.lower), ...lower },
    ];
});

// ---------------------------------------------------------------- Asís

const ASSISI = [[23, 3, 0.9], [27, 2.4, 2.6], [31.5, 1.8, 4.4], [36, 1, 6.2]];
export const assisi = [
    sky(),
    ...inPlain({ path: circle(92, 13, 6.5), ...WHITE }),
    { path: ridge(ASSISI[0]), ...pale(70) }, { path: ridge(ASSISI[1]), ...SECTION },
    ...inPlain(chapel(111, ridgeAt(ASSISI[1], 114), 0.8), cypresses(ASSISI[1], NAVY, deep(100), [98.5, 9], [101.8, 12], [130.5, 13], [134, 10], [137.5, 7.5])),
    ...inImage(chapel(86, ridgeAt(ASSISI[1], 88) + 0.3, 0.33), cypresses(ASSISI[1], NAVY, deep(100), [95.5, 5.5], [98, 7], [100.5, 5])),
    ...cypresses(ASSISI[1], deep(78), deep(95), [6, 5], [9.2, 6.5], [12.2, 4.8]),
    { path: ridge(ASSISI[2]), ...deep(24) }, ...trees(ASSISI[2], deep(58), deep(82), [30, 6], [45, 5], [62, 6.5], [78, 5]), { path: ridge(ASSISI[3]), ...deep(60) },
];

// ---------------------------------------------------------------- Noche y Belén

const NIGHT = { path: BAND, color: 'navy' }; // en blanco y negro, sin cielo: gastaría mucha tinta
const HILLS = [[28, 2.6, 0.9], [31.5, 2, 2.6], [35.4, 1.2, 4.4]];
const [FAR, NEAR, FLOOR] = [dusk(38, 30), dusk(72, 55), { ...deep(48), bnMix: [[90, 'white']] }];
const STAR_TONE = { color: 'section', bn: 'section', mix: [[60, 'white']], bnMix: [[90, 'shade']] };
const nightLand = (...list) => [{ path: ridge(HILLS[0]), ...FAR }, { path: [...ridge(HILLS[1]), ...firs(HILLS[1], ...list)], ...NEAR }];
export const night = [
    NIGHT,
    { path: stars([8, 6, 1.2], [41, 5.5, 0.8], [74, 5, 1.6], [103, 4, 0.8], [143, 16, 0.9]), ...STAR_TONE },
    ...inPlain({ path: stars([24, 8, 0.9], [60, 7, 1.5], [52, 16, 0.7], [84, 13, 1.1], [96, 11, 1.1], [135, 8, 1.5]), ...STAR_TONE }, { path: moon(119, 14, 9), color: 'white', bn: 'section' }),
    ...nightLand([5, 8], [78, 9], [82, 6.5], [132, 10], [136, 7]),
    { path: ridge(HILLS[2]), ...FLOOR },
];
/** El portal: la cabaña, María, José y el pesebre. */
const stable = (x, y, scale) => {
    const put = (d) => move(readPath(d), x, y, scale);
    const dot = (cx, cy, r) => circle(x + cx * scale, y + cy * scale, r * scale);
    return [
        { path: put('M-10 1V-9L0 -15.5L10 -9V1Z'), ...SECTION },
        { path: put('M-8 1V-8L0 -13.2L8 -8V1Z'), ...pale(42) },
        { path: put('M-12.5 -7.3L0 -16.3L12.5 -7.3L11.5 -5.9L0 -14.1L-11.5 -5.9Z'), ...deep(60) },
        { path: dot(0, -3.6, 2.9), ...WHITE },
        { path: put('M-6.7 1C-6.8 -3 -6 -6.2 -4.3 -6.2C-2.9 -6.2 -2.2 -4 -2 1Z'), ...deep(48) },
        { path: put('M2.1 1C2.1 -4.5 2.9 -7.6 4.5 -7.6C6.1 -7.6 6.9 -4.5 6.9 1Z'), ...NAVY },
        { path: [...dot(-4.1, -6.5, 1.25), ...dot(4.4, -8, 1.3), ...dot(-0.7, -3.3, 0.75), ...put('M-2 -2.4H2L1.3 -0.4H1.4L1.9 1H1.4L0.9 -0.4H-0.9L-1.4 1H-1.9L-1.4 -0.4Z')], ...deep(88) },
    ];
};
const guide = (x, y, r) => ({ path: [...star(x, y, r), ...move(star(0, 0, 100), x, y, r * 0.0045, 45)], color: 'white', bn: 'section', bnMix: [[50, 'shade']] });
export const nativity = [
    NIGHT,
    ...inPlain({ path: stars([7, 5, 1.1], [20, 7, 0.9], [36, 5, 1], [47, 12, 0.8], [60, 6, 1.2], [72, 13, 0.9], [82, 5, 1.3], [95, 11, 0.9], [138, 7, 1.3], [143, 17, 0.8]), ...STAR_TONE }),
    ...inImage({ path: stars([82, 4.6, 1.2], [98, 6, 0.8], [143, 17, 0.8]), ...STAR_TONE }),
    ...nightLand([5, 7], [72, 8], [76, 5.5], [136, 9], [140, 6.5]),
    ...inPlain(stable(114, 34, 1), guide(114, 8.5, 5.5)), ...inImage(stable(95, 34.5, 0.55), guide(95, 20, 2.3)),
    { path: ridge(HILLS[2]), ...FLOOR },
];

// ---------------------------------------------------------------- Flores del campo

const daisy = (x, y, h, r) => ({
    stem: smooth([[x, y], [x + 0.6, y - h * 0.5], [x, y - h]]),
    leaves: [...leaf(x, y - h * 0.3, -40, h * 0.3, h * 0.06), ...leaf(x, y - h * 0.42, -140, h * 0.27, h * 0.055)].flat(),
    petals: times(11, (i) => move(ellipse(r * 0.66, 0, r * 0.4, r * 0.17), x, y - h, 1, i * 360 / 11)).flat(),
    heart: circle(x, y - h, r * 0.3),
});
const bellflower = (x, y, h) => ({
    stem: smooth([[x, y], [x + 0.2, y - h * 0.6], [x + 1.6, y - h * 0.93], [x + 4, y - h]]),
    bells: [[4, 1], [2.2, 0.93], [0.6, 0.72]].flatMap(([dx, up]) => move(readPath('M0 0C-1.8 0.4 -1.7 2.5 -2.2 3.6L-1.1 3.1L0 3.9L1.1 3.1L2.2 3.6C1.7 2.5 1.8 0.4 0 0Z'), x + dx, y - h * up)),
});
const meadow = ({ tulips, daisies, bells }) => {
    const t = tulips.map(([x, h, tone]) => ({ ...stalk(x, H, h), h, tone }));
    const d = daisies.map(([x, h, r]) => daisy(x, H, h, r));
    const b = bells.map(([x, h]) => bellflower(x, H, h));
    return [
        { path: [...d, ...b].flatMap(({ stem }) => stem), line: 0.5, ...deep(85) }, { path: d.flatMap(({ leaves }) => leaves), ...deep(65) }, { path: b.flatMap((flower) => flower.bells), ...deep(34) },
        ...t.map(({ stem, h }) => ({ path: stem, line: round(h * 0.055), ...deep(85) })), { path: t.flatMap(({ leaves }) => leaves), ...deep(85) }, ...t.map(({ flower, tone }) => ({ path: flower, ...tone })),
        { path: d.flatMap(({ petals }) => petals), ...WHITE }, { path: d.flatMap(({ heart }) => heart), ...deep(38) },
    ];
};
export const flowers = [
    sky(),
    ...inPlain(meadow({ tulips: [[84, 17, SECTION], [111, 26, deep(30)], [128, 19, WHITE]], daisies: [[76, 12, 3.6], [102, 22, 5.2], [136, 26, 4.6]], bells: [[91, 18], [118, 24], [142, 16]] })),
    ...inImage(meadow({ tulips: [[78, 12, SECTION], [101, 14, deep(30)]], daisies: [[86, 10.5, 3]], bells: [[91.5, 11.5]] })),
    { path: [3, 9, 14, 20, 26, 31, 37, 43, 49, 54, 60, 66, 71].flatMap((x, i) => leaf(x, 38, -90 + 9 * Math.sin(i * 2.3), 5 + 2 * Math.sin(i * 1.9), 0.7).flat()), ...deep(10) },
    { path: ridge([36.8, 0.6, 2]), ...deep(60) },
];

// ---------------------------------------------------------------- Granada

const MOUNTAINS = readPath('M-70 26L-30 23L0 24L10 20L18 21.5L30 15.5L38 18L52 10.5L60 13.5L72 6.5L82 10.5L90 8L104 14L114 12L128 18L138 16.5L160 20L210 24V46H-70Z');
const SNOW = readPath('M30 15.5L38 18L52 10.5L60 13.5L72 6.5L82 10.5L90 8L104 14L114 12L122 15.4L117 15.2L113 17L108 15.6L103 18L97 14.6L92 15.8L88 12.8L83 16.2L78 13.2L73 15.4L69 12.6L64 17.4L59 16L54 18.4L50 15.8L44 19L38 19.6Z');
/** Una torre o un lienzo de muralla, con sus almenas. */
const tower = (x, w, h) => {
    const count = Math.max(3, Math.round(w / 1.1) | 1);
    const step = w / count;
    return readPath(`M${x} 2V${-h}${times(count, (i) => (i % 2 ? `V${0.8 - h}H${x + (i + 1) * step}` : `V${-h}H${x + (i + 1) * step}`)).join('')}V2Z`);
};
const TOWERS = [[8, 7, 11], [29, 10.5, 16.5], [52.5, 7, 12.5], [71.5, 6, 9.5]].flatMap((at) => tower(...at));
const WALLS = [[0, 9, 7], [14, 16, 7.5], [38.5, 15, 8.5], [58.5, 14, 7]].flatMap((at) => tower(...at));
const WINDOWS = [[11.5, -6, 1], [32.5, -9.5, 1.1], [34.3, -9.5, 1.1], [36.1, -9.5, 1.1], [56, -7, 1.1], [74.5, -5, 0.9], [19, -3.5, 0.8], [22, -3.5, 0.8], [25, -3.5, 0.8], [43, -4.5, 0.8], [46, -4.5, 0.8], [49, -4.5, 0.8], [63, -3, 0.8], [67, -3, 0.8]]
    .flatMap(([x, y, k]) => readPath(`M${x - 0.45 * k} ${y}V${y - 1.1 * k}C${x - 0.45 * k} ${y - 1.7 * k} ${x + 0.45 * k} ${y - 1.7 * k} ${x + 0.45 * k} ${y - 1.1 * k}V${y}Z`));
const fortress = (...at) => [{ path: move(WALLS, ...at), ...deep(26) }, { path: move(TOWERS, ...at), ...deep(40) }, { path: move(WINDOWS, ...at), ...deep(90) }];
/** Encoge las montañas de alto más que de ancho. */
const range = (path, x, y, sx, sy) => path.map(([order, ...points]) => [order, ...points.map(([px, py]) => [round(x + px * sx), round(y + py * sy)])]);
const GROVE = [30.5, 0, 0];
const bushes = (rest) => times(30, (i) => i).filter((i) => i % 2 === rest).flatMap((i) => ellipse(i * 5.2 - 1, 32.3 + 0.7 * Math.sin(i * 2.1), 3.7 + 0.8 * Math.sin(i * 1.3), 2.3 + 0.6 * Math.sin(i * 3.1)));
export const granada = [
    sky(),
    ...inPlain({ path: range(MOUNTAINS, 20, 0, 1, 1), clip: BAND, ...pale(72) }, { path: range(SNOW, 20, 0, 1, 1), ...WHITE }),
    ...inImage({ path: range(MOUNTAINS, 38, 14.6, 0.55, 0.5), ...pale(72) }, { path: range(SNOW, 38, 14.6, 0.55, 0.5), ...WHITE }),
    { path: ridge([25.5, 2, 2.6]), ...SECTION },
    ...inPlain(fortress(70, 29, 1), cypresses(GROVE, deep(85), deep(100), [64, 8], [67, 11], [70, 7], [146, 9])),
    ...inImage(fortress(58, 28.5, 0.62), cypresses(GROVE, deep(85), deep(100), [54, 6], [56.5, 8], [99, 6.5], [102, 8])),
    { path: bushes(0), ...deep(66) }, { path: bushes(1), ...deep(58) }, { path: ridge([34, 0.6, 1]), ...deep(66) },
];
