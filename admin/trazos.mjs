/**
 * Dibujos de las portadas y las cabeceras ilustradas: figuras sueltas y cómo se pintan, en SVG para el editor y en TikZ
 * para el PDF. Un trazado es [orden, ...puntos] en mm, con las órdenes M, L, C y Z de SVG. Sin Node ni DOM.
 */
const PX = 25.4 / 96;
export const round = (n) => Number(n.toFixed(2));

// ---------------------------------------------------------------- figuras

const oval = (cx, cy) => { // cabeza de una nota: un óvalo inclinado
    const [a, b, k, t] = [4.6, 3.4, 0.5523, -22 * Math.PI / 180];
    const at = (x, y) => [cx + x * a * Math.cos(t) - y * b * Math.sin(t), cy + x * a * Math.sin(t) + y * b * Math.cos(t)];
    return [['M', at(1, 0)], ['C', at(1, k), at(k, 1), at(0, 1)], ['C', at(-k, 1), at(-1, k), at(-1, 0)], ['C', at(-1, -k), at(-k, -1), at(0, -1)], ['C', at(k, -1), at(1, -k), at(1, 0)], ['Z']];
};
export const box = (x, y, w, h) => [['M', [x, y]], ['L', [x + w, y]], ['L', [x + w, y + h]], ['L', [x, y + h]], ['Z']];
/** Un trazado de SVG, con las órdenes M, L, H, V, C, Q y Z en mayúscula. Una C puede llevar varias curvas seguidas. */
export function readPath(d) {
    const out = [];
    let [x, y] = [0, 0];
    for (const [, order, list] of d.matchAll(/([MLHVCQZ])([^MLHVCQZ]*)/g)) {
        const n = (list.match(/-?[\d.]+/g) || []).map(Number);
        const p = Array.from({ length: n.length >> 1 }, (_, i) => [n[i * 2], n[i * 2 + 1]]);
        if (order === 'H') out.push(['L', [n[0], y]]);
        else if (order === 'V') out.push(['L', [x, n[0]]]);
        else if (order === 'Q') out.push(['C', [x + (p[0][0] - x) * 2 / 3, y + (p[0][1] - y) * 2 / 3], [p[1][0] + (p[0][0] - p[1][0]) * 2 / 3, p[1][1] + (p[0][1] - p[1][1]) * 2 / 3], p[1]]);
        else if (order === 'C') for (let i = 0; i < p.length; i += 3) out.push(['C', ...p.slice(i, i + 3)]);
        else out.push([order, ...p]);
        [x, y] = out.at(-1).at(-1).length === 2 ? out.at(-1).at(-1) : [x, y];
    }
    return out;
}
export const NOTES = {
    quarter: [...oval(0, 0), ...box(3.2, -24, 1.4, 23)],
    eighth: [...oval(0, 0), ...box(3.2, -25, 1.4, 24), ...readPath('M3.2 -25L4.6 -25C5 -19 12 -17 9.5 -8C9.8 -14 6 -15 4.6 -16Z')],
    beamed: [...oval(0, 0), ...oval(17, -3), ...box(3.2, -24, 1.4, 23), ...box(20.2, -27, 1.4, 23), ...readPath('M3.2 -24L21.6 -27.5L21.6 -23L3.2 -19.5Z')],
};
// Clave de sol: contorno de la letra U+1D11E de Noto Music (SIL OFL), en milésimas de su cuerpo
export const CLEF = readPath('M314 -801C295 -872 282 -940 282 -1012C282 -1110 302 -1187 341 -1252C369 -1300 403 -1334 427 -1334C443 -1334 465 -1306 493 -1249C521 -1192 534 -1125 534 -1049C534 -907 474 -760 372 -666L407 -498C427 -501 440 -502 447 -502C569 -502 661 -388 661 -254C661 -151 608 -64 503 -25C506 -14 516 34 532 117C544 177 546 191 546 225C546 325 465 398 363 398C259 398 185 335 185 245C185 181 222 133 287 133C343 133 382 180 382 236C382 284 345 326 292 326L282 326C299 352 327 365 364 365C456 365 511 298 511 205C511 182 506 144 493 91C480 38 473 3 470 -12C447 -5 421 -2 390 -2C276 -2 158 -74 96 -184C36 -290 35 -422 91 -530C146 -635 233 -721 314 -801ZM341 -826C402 -858 494 -1015 494 -1106C494 -1154 481 -1184 445 -1184C381 -1184 321 -1055 321 -930C321 -887 332 -853 341 -826ZM398 -379C344 -367 294 -310 294 -248C294 -203 332 -151 365 -136C380 -129 390 -123 370 -117C294 -135 236 -207 236 -287C236 -373 294 -458 374 -490L345 -641C190 -516 120 -396 120 -277C120 -147 232 -31 380 -31C407 -31 433 -37 464 -45ZM495 -55C560 -83 593 -140 593 -227C593 -313 521 -383 429 -383Z');

/** Un dibujo ampliado y puesto en su sitio, ya en milímetros. */
export const place = (path, x, y, scale = 1) => path.map(([order, ...points]) => [order, ...points.map(([px, py]) => [round((x + px * scale) * PX), round((y + py * scale) * PX)])]);

/** Un círculo. */
export function circle(cx, cy, r) {
    const k = r * 0.5523;
    const p = (x, y) => [round(cx + x), round(cy + y)];
    return [['M', p(r, 0)], ['C', p(r, k), p(k, r), p(0, r)], ['C', p(-k, r), p(-r, k), p(-r, 0)], ['C', p(-r, -k), p(-k, -r), p(0, -r)], ['C', p(k, -r), p(r, -k), p(r, 0)], ['Z']];
}
/** Una figura de lados rectos. */
export const polygon = (...points) => [...points.map((p, i) => [i ? 'L' : 'M', p.map(round)]), ['Z']];

/** Un dibujo girado (en grados), ampliado y llevado a su sitio, en las mismas unidades. */
export function move(path, x, y, scale = 1, degrees = 0) {
    const [c, s] = [Math.cos(degrees * Math.PI / 180) * scale, Math.sin(degrees * Math.PI / 180) * scale];
    return path.map(([order, ...points]) => [order, ...points.map(([px, py]) => [round(x + px * c - py * s), round(y + px * s + py * c)])]);
}
/** El punto que está a una distancia y un ángulo de otro: 0 a la derecha, 90 abajo. */
export const polar = (cx, cy, r, degrees) => [cx + r * Math.cos(degrees * Math.PI / 180), cy + r * Math.sin(degrees * Math.PI / 180)];
/** Un arco que sigue el trazado desde el punto en que está. */
export function arc(cx, cy, r, from, to) {
    const count = Math.ceil(Math.abs(to - from) / 90);
    const step = (to - from) / count;
    const k = r * 4 / 3 * Math.tan(step * Math.PI / 720);
    return Array.from({ length: count }, (_, i) => {
        const [a, b] = [from + i * step, from + (i + 1) * step];
        const [p, q] = [polar(cx, cy, r, a), polar(cx, cy, r, b)];
        return ['C', polar(...p, k, a + 90), polar(...q, k, b - 90), q].map((v) => (v === 'C' ? v : v.map(round)));
    });
}
/** Una curva suave que pasa por unos puntos. */
export function smooth(points, isClosed = false) {
    const n = points.length;
    const at = (i) => (isClosed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
    const curves = Array.from({ length: isClosed ? n : n - 1 }, (_, i) => {
        const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        return ['C', ...[[b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], [c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6], c].map((p) => p.map(round))];
    });
    return [['M', points[0].map(round)], ...curves, ...(isClosed ? [['Z']] : [])];
}

/** Altura, en un punto x, de la curva que cruza la página: [altura al empezar, control, control, altura al acabar]. */
export function heightAt([y0, c1, c2, y1], x, width) {
    const bezier = (t, a, b, c, d) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d;
    let [low, high] = [0, 1];
    for (let i = 0; i < 40; i++) {
        const t = (low + high) / 2;
        if (bezier(t, 0, c1[0], c2[0], width) < x) low = t;
        else high = t;
    }
    return bezier(low, y0, c1[1], c2[1], y1);
}

// ---------------------------------------------------------------- colores

/**
 * El tono oscuro de un color (#RRGGBB), que en las cabeceras da la sombra del apartado: más oscuro y más vivo y, en los
 * cálidos, más rojo. SHADE_LUA hace la misma cuenta en el PDF: si cambia una, cambia la otra.
 */
export function shadeOf(hex) {
    const [r, g, b] = channels(hex).map((v) => v / 255);
    const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
    const [light, range] = [(max + min) / 2, max - min];
    let hue = !range ? 0 : max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
    if (hue < 7 / 6) hue -= 0.28;
    const dark = light * 0.5;
    const amp = !range ? 0 : Math.min(0.95, range / (1 - Math.abs(2 * light - 1)) * 1.9) * dark;
    const channel = (n) => {
        const k = (((n + hue * 2) % 12) + 12) % 12;
        return Math.round((dark - amp * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0');
    };
    return `#${channel(0)}${channel(8)}${channel(4)}`.toUpperCase();
}
/** La función de Lua que define «sombra» a partir de un color: 'RRGGBB' o un gris de 0 a 1. Sin %, que en LaTeX es un comentario. */
export const SHADE_LUA = String.raw`\directlua{
  function sfsombra(color)
    local gray=tonumber(color)
    local function part(i) return tonumber(string.sub(color,i,i+1),16)/255 end
    local r,g,b
    if string.len(color)==6 and not string.find(color,".",1,true) then r,g,b=part(1),part(3),part(5) else r,g,b=gray,gray,gray end
    local max,min=math.max(r,g,b),math.min(r,g,b)
    local light,range=(max+min)/2,max-min
    local hue=0
    if range>0 then
      if max==r then hue=(g-b)/range if hue<0 then hue=hue+6 end
      elseif max==g then hue=(b-r)/range+2 else hue=(r-g)/range+4 end
    end
    if hue<7/6 then hue=hue-0.28 end
    local dark=light*0.5
    local amp=0
    if range>0 then amp=math.min(0.95,range/(1-math.abs(2*light-1))*1.9)*dark end
    local function channel(n)
      local k=n+hue*2
      k=k-12*math.floor(k/12)
      return math.floor((dark-amp*math.max(-1,math.min(k-3,9-k,1)))*10000+0.5)/10000
    end
    tex.sprint(string.char(92).."definecolor{sombra}{rgb}{"..channel(0)..","..channel(8)..","..channel(4).."}")
  end}`;

const CSS_COLORS = { section: 'var(--wy-section, #AEC4DB)', shade: 'var(--wy-shade, #2E4C6B)', white: '#fff', black: '#000', navy: '#1E2D3D', blue: '#AEC4DB', coral: '#E99469', peach: '#F2B476', gold: '#ECD189', gray: '#7A8694' };
const CSS_GRAYS = { navy: '#000', blue: '#C1C1C1', coral: '#A9A9A9', peach: '#BFBFBF', gold: '#D1D1D1', gray: '#4D4D4D' }; // los de estilo-bn.mjs
const TEX_COLORS = { section: 'apartado', shade: 'sombra', white: 'white', black: 'black', navy: 'navy', blue: 'sfblue', coral: 'sfcoral', peach: 'sfpeach', gold: 'sfgold', gray: 'gris' };
const isHex = (color) => color?.startsWith('#');
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** El gris de un color propio (#RRGGBB): los más oscuros y los más claros se quedan en negro y en blanco. */
export function grayOf(hex) {
    const [r, g, b] = channels(hex);
    const light = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    return light < 55 ? '#000000' : light > 236 ? '#FFFFFF' : `#${light.toString(16).padStart(2, '0').repeat(3).toUpperCase()}`;
}
export const cssColor = (name, isBn = false) => (isHex(name) ? (isBn ? grayOf(name) : name) : (isBn && CSS_GRAYS[name]) || CSS_COLORS[name]);
/** En blanco y negro, el propio documento cambia los colores con nombre por sus grises. */
export function texColor(name) {
    if (!isHex(name)) return TEX_COLORS[name];
    const [red, green, blue] = channels(name);
    return red === green && green === blue ? { 0: 'black', 255: 'white' }[red] || `black!${round(100 - red / 2.55)}` : `rgb,255:red,${red};green,${green};blue,${blue}`;
}

/** Lo que queda de un renglón por debajo de su línea base: la letra (0,992 por encima y 0,31 por debajo) va centrada en él. */
export const underBaseline = (size, leading) => (leading - (0.992 - 0.31) * size) / 2;

// ---------------------------------------------------------------- SVG

const svgPath = (path) => path.map(([order, ...points]) => order + points.map((p) => p.join(' ')).join(' ')).join('');

/** Las mezclas de un color, una detrás de otra: [cuánto queda de él, de 1 a 100, y con qué se mezcla el resto]. */
const mixes = ({ tint, mix }) => [...(mix || []), ...(tint ? [[tint, 'white']] : [])];
export const cssInk = (name, steps, isBn) => steps.reduce((ink, [part, other]) => `color-mix(in srgb, ${ink} ${part}%, ${cssColor(other, isBn)})`, cssColor(name, isBn));
export const texInk = (name, steps) => [texColor(name), ...steps.map(([part, other]) => `${part}!${texColor(other)}`)].join('!');

let clips = 0; // cada recorte necesita un nombre distinto en la página

export function layerSvg({ path, color, bn, bnMix, opacity = 1, line, isRound, clip, ...look }, isBn) {
    const name = isBn ? bn : color;
    if (!name) return '';
    const ink = cssInk(name, isBn && bnMix ? bnMix : mixes(look), isBn);
    const paint = line ? `fill="none" stroke-width="${line}"${isRound ? ' stroke-linecap="round" stroke-linejoin="round"' : ''} style="stroke:${ink}"` : `style="fill:${ink}"`;
    const id = clip && `sf-recorte-${++clips}`;
    return `${clip ? `<clipPath id="${id}"><path d="${svgPath(clip)}"/></clipPath>` : ''}<path d="${svgPath(path)}"${clip ? ` clip-path="url(#${id})"` : ''}${opacity === 1 ? '' : ` opacity="${opacity}"`} ${paint}/>`;
}

// ---------------------------------------------------------------- TikZ

/** Un trazo en TikZ, en una sola línea. */
const tikzPath = (path) => path.map(([order, ...points]) => {
    const p = points.map((point) => `(${point.join(',')})`);
    return { M: p[0], L: `--${p[0]}`, C: `..controls${p[0]}and${p[1]}..${p[2]}`, Z: '--cycle' }[order];
}).join('');

/** Lo que pinta draw(color), con el color de cada modo. En blanco y negro existe \sfimagen (estilo-bn.mjs). */
export function inkTex(color, bn, draw) {
    if (!color) return `\\ifdefined\\sfimagen\n${draw(texColor(bn))}\n\\fi`;
    if (!bn) return `\\ifdefined\\sfimagen\\else\n${draw(texColor(color))}\n\\fi`;
    const gray = isHex(bn) ? grayOf(bn) : bn;
    if (color === gray) return draw(texColor(color));
    return `\\colorlet{sftinta}{${texColor(color)}}\\ifdefined\\sfimagen\\colorlet{sftinta}{${texColor(gray)}}\\fi\n${draw('sftinta')}`;
}

export function layerTex({ path, color, bn, bnMix, opacity = 1, line, isRound, clip, ...rest }) {
    const steps = mixes(rest);
    const look = `${isRound ? ',line cap=round,line join=round' : ''}${opacity === 1 ? '' : `,opacity=${opacity}`}`;
    const paint = (ink) => {
        const drawn = line ? `\\draw[${ink},line width=${line}mm${look}]${tikzPath(path)};` : `\\fill[${ink}${look}]${tikzPath(path)};`;
        return clip ? `\\begin{scope}\\clip${tikzPath(clip)};${drawn}\\end{scope}` : drawn;
    };
    if (bnMix && color && bn) return `\\colorlet{sftinta}{${texInk(color, steps)}}\\ifdefined\\sfimagen\\colorlet{sftinta}{${texInk(bn, bnMix)}}\\fi\n${paint('sftinta')}`;
    return inkTex(color, bn, (ink) => paint([ink, ...steps.map(([part, other]) => `${part}!${texColor(other)}`)].join('!')));
}
