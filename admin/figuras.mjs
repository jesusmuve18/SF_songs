/**
 * Dibujos que se repiten en las portadas y en las cabeceras ilustradas, en mm. Sin Node ni DOM.
 */
import { arc, move, readPath, round } from './trazos.mjs';
import { DOVE } from './trazos-portada.mjs';

/** La paloma del logo, por piezas: white, peach, gold, coral y eye. */
export const dove = Object.fromEntries(Object.entries(DOVE).map(([part, d]) => [part, readPath(d)]));

const TAU = readPath('M17 25C35 31.5 54 33.5 74 33.5C94 33.5 113 31.5 131 25C127.5 39 127.5 53 131 67C113 60.5 97 60 88.5 66C86.5 98 89 128 97.5 156C82 152.5 66 152.5 50.5 156C59 128 61.5 98 59.5 66C51 60 35 60.5 17 67C20.5 53 20.5 39 17 25Z');
export const tau = (cx, cy, height) => move(TAU, cx - 74 * height / 131, cy - 90.5 * height / 131, height / 131);

/** Una hoja apuntada, en dos mitades: la de arriba y la de abajo de su nervio. */
export const leaf = (x, y, degrees, length, width) => [-width, width].map((w) => move(readPath(`M0 0C${length * 0.22} ${w} ${length * 0.68} ${w * 0.95} ${length} 0Q${length * 0.5} ${-width * 0.07} 0 0Z`), x, y, 1, degrees));

/** Una golondrina, de 114 mm de ala a ala. */
export const SWALLOW = readPath('M0 -25C2.6 -24.4 4.2 -21.5 4.6 -17.5C15 -27 37 -22 57 14C41 1.5 22 -3.5 6.2 1.5C5.8 8 4.7 13 3.6 17.5C6 28 11 39 18.5 50C10 43 3.5 35 0 26.5C-3.5 35 -10 43 -18.5 50C-11 39 -6 28 -3.6 17.5C-4.7 13 -5.8 8 -6.2 1.5C-22 -3.5 -41 1.5 -57 14C-37 -22 -15 -27 -4.6 -17.5C-4.2 -21.5 -2.6 -24.4 0 -25Z');

const TULIP = readPath('M0 0C-13 -1 -15 -12 -13 -23C-9 -20 -7 -18 -5.5 -15C-4 -20 -2 -24 0 -27C2 -24 4 -20 5.5 -15C7 -18 9 -20 13 -23C15 -12 13 -1 0 0Z');

export const star = (x, y, r) => move(readPath('M0 -1Q0.14 -0.14 1 0Q0.14 0.14 0 1Q-0.14 0.14 -1 0Q-0.14 -0.14 0 -1Z'), x, y, r);
export const moon = (x, y, r) => move([['M', [6, -19.1]], ...arc(0, 0, 20, -72.6, -287.4), ...arc(6, 0, 19.1, 90, 270), ['Z']], x, y, r / 20, -24);

/** Una flor, por piezas: tallo (es una línea), hojas y flor. */
export const stalk = (x, y, h) => ({
    stem: [['M', [x, y]], ['L', [x, round(y - h * 0.62)]]],
    leaves: [[0.12, 0.4], [0.32, 0.3]].flatMap(([up, size]) => [-34, -146].flatMap((degrees) => leaf(x, y - h * up, degrees, h * size, h * size * 0.26).flat())),
    flower: move(TULIP, x, y - h * 0.6, h / 60),
});
