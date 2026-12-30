/**
 * Hojas de acordes del final de un cantoral.
 *
 * Lo usan el editor de cantorales, el panel de selección y el generador. Los diagramas los dibuja siempre renderChordSvg(): para el PDF, su SVG se traduce a TikZ.
 *
 * Configuración: { v: ['M', 'm', ...], x: ['G_B|G_B_1', ...] }
 *   v = variaciones, las mismas para las 12 notas · x = acordes sueltos («clave|id del diagrama»)
 * Y, solo si no es lo habitual (cleanConfig()):
 *   s = tamaño de los diagramas (1, el de siempre) · c = 2: las notas van en dos columnas
 *   b = { Re: 'p' | 'c' }: salto de página o de columna antes de esa nota · g = { Re: 5 }: espacio encima, en mm
 * Las claves de `b` y `g` son una fila: «Re», la primera de esa nota, o «Re.1», la siguiente.
 * Su título, su cabecera, su color y su pie son los de `sheets` en la estructura del cantoral (cleanSheets()).
 */
import { fretWindow, primaryFirst, renderChordSvg } from '../javascript/modules/chord_svg.mjs';
import { bannerTex } from './cabeceras.mjs';
import { INDEXES, blockStyleTex, cleanSheets, findIndexes, isPageEnd, parsePageStart, readBook } from './estructura-cantoral.mjs';

export const DEFAULT_CONFIG = { v: ['M', 'm', '7'], x: [] };
export const SHEET_SIZE = { min: 0.6, max: 2.4, step: 0.1 };
export const SHEET_GAP_MAX = 120; // mm

// Cada nota como aparece en data/chords.json -> [nombre en las canciones, nombre alternativo]
const ROOTS = {
    Do: ['Do'], Reb: ['Do#', 'Reb'], Re: ['Re'], Mib: ['Re#', 'Mib'], Mi: ['Mi'], Fa: ['Fa'],
    Solb: ['Fa#', 'Solb'], Sol: ['Sol'], Lab: ['Sol#', 'Lab'], La: ['La'], Sib: ['Sib', 'La#'], Si: ['Si'],
};
const VARIATION_ORDER = ['M', 'm', '7', 'm7', 'maj7', 'sus2', 'sus4', '6', 'm6', '9', 'm9', 'add9', 'dim', 'dim7', 'aug'];

// Medidas en mm (caja de texto del A5: 129 × 182)
const TEXT_W = 129;
const TEXT_H = 182;
const BANNER_GAP = 5; // el hueco entre la cabecera ilustrada y la primera fila
const BANNER_H = 33; // lo que baja la primera fila una cabecera ilustrada
const SHRINKS = [1, 0.95, 0.9, 0.85];
const COLUMN_GAP = 6; // entre dos columnas
const LABEL_W = 13;
const MAX_CELL_W = 23;
const DRAWN = 0.8; // parte del ancho de un diagrama que está dibujada; el resto es margen y puede juntarse
const NAME_H = 4.6;
const PT = 25.4 / 72.27;

const isMinor = (variation) => variation.startsWith('m') && !variation.startsWith('maj');

/** Nombre como se escribe en las canciones: menores en minúscula («lam7», «Re/Fa#»). */
export function chordName(entry) {
    const root = (ROOTS[entry.base] || [entry.base])[0];
    const variation = entry.variation === 'M' ? '' : entry.variation;
    const bass = entry.bass ? `/${(ROOTS[entry.bass] || [entry.bass])[0]}` : '';
    return `${isMinor(variation) ? root.toLowerCase() : root}${variation}${bass}`;
}

/** Nombre de una nota («Reb» → «Do#»), como sale en las hojas. */
export const noteName = (root) => (ROOTS[root] || [root])[0];

/** Variaciones presentes en la base de datos, en orden de uso. */
export function listVariations(chords) {
    const found = new Set(Object.values(chords).filter((c) => !c.bass).map((c) => c.variation));
    const rank = (v) => (VARIATION_ORDER.includes(v) ? VARIATION_ORDER.indexOf(v) : VARIATION_ORDER.length);
    return [...found].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

const KEY_RE = /^[A-Z][a-z]{1,3}(?:\.\d{1,2})?$/;

/** Una configuración con sus valores dentro de lo posible: puede venir de un cantoral ajeno. */
export function cleanConfig(config = {}) {
    const texts = (list) => (Array.isArray(list) ? list.filter((item) => typeof item === 'string') : []);
    const byKey = (map, clean) => {
        const pairs = Object.entries(map && typeof map === 'object' ? map : {}).map(([key, value]) => [key, clean(value)]).filter(([key, value]) => KEY_RE.test(key) && value);
        return pairs.length > 0 ? Object.fromEntries(pairs) : null;
    };
    const size = Math.round(Math.min(SHEET_SIZE.max, Math.max(SHEET_SIZE.min, Number(config.s) || 1)) * 100) / 100;
    const breaks = byKey(config.b, (value) => (value === 'p' || value === 'c' ? value : null));
    const gaps = byKey(config.g, (value) => Math.round(Math.min(SHEET_GAP_MAX, Math.max(0, Number(value) || 0)) * 2) / 2);
    return {
        v: texts(config.v), x: texts(config.x),
        ...(size === 1 ? {} : { s: size }), ...(config.c === 2 ? { c: 2 } : {}), ...(breaks ? { b: breaks } : {}), ...(gaps ? { g: gaps } : {}),
    };
}

const primaryOf = (entry) => entry.diagrams.find((d) => d.primary) || entry.diagrams[0];

/** ¿Sale ya este diagrama en la tabla de variaciones? (para no repetirlo como acorde suelto) */
export const isCovered = (entry, diagram, variations) => !entry.bass && variations.includes(entry.variation) && diagram === primaryOf(entry);

/** Etiqueta de una posición sin repetir el nombre del acorde: «Sol/Si (simple)» -> «simple». */
function shortLabel(entry, { label = '' }) {
    const name = chordName(entry);
    return label.startsWith(name) ? label.slice(name.length).trim().replace(/^\((.*)\)$/, '$1') : label;
}

/** Todas las posiciones que se pueden añadir sueltas: [{ ref, name, label, diagram, key }] */
export function listDiagrams(chords) {
    return Object.entries(chords).flatMap(([key, entry]) => primaryFirst(entry.diagrams).map((diagram) => ({
        ref: `${key}|${diagram.id}`, entry, name: chordName(entry), diagram,
        label: entry.diagrams.length > 1 ? shortLabel(entry, diagram) : '',
    })));
}

function findExtra(chords, variations, ref) {
    const [key, id] = ref.split('|');
    const entry = chords[key];
    if (!entry || !entry.diagrams.length) return null;
    const diagram = entry.diagrams.find((d) => d.id === id) || primaryOf(entry);
    if (isCovered(entry, diagram, variations)) return null;
    return { entry, name: chordName(entry), diagram, label: diagram === primaryOf(entry) ? '' : shortLabel(entry, diagram) };
}

const round = (v) => Number(v.toFixed(3));
const text = (x, y, size, color, t, anchor = 'm') => ({ k: 't', x: round(x), y: round(y), s: size, c: color, t, a: anchor });

/** Celdas de una fila: nombre y diagrama centrado en (cx, y). `grow` es lo que crecen los nombres. */
function placeCell(els, cell, cx, y, scale, grow) {
    els.push(text(cx, y + 3.2 * grow, round(8.5 * grow), 'acorde', cell.name));
    if (cell.label) els.push(text(cx, y + 5.6 * grow, round(5.5 * grow), 'gris', cell.label));
    const top = y + (NAME_H + (cell.label ? 2.2 : 0)) * grow;
    const { notes, fingers, barres } = cell.diagram;
    // La rejilla (centro en x=69 del SVG) se alinea con el nombre
    els.push({ k: 'd', x: round(cx - 69 * scale), y: round(top - 7 * scale), s: round(scale * 1000) / 1000, n: notes, f: fingers, b: barres || [] });
}

function cellsHeight(cells, scale, grow) {
    return Math.max(...cells.map((c) => (NAME_H + (c.label ? 2.2 : 0)) * grow + (18 + fretWindow(c.diagram.notes).gridH) * scale)) + 3;
}

const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

/**
 * Compone las hojas. Devuelve { pages: [[fila, ...], ...], count, missing } donde fila = { h, els, z } y las
 * coordenadas de cada elemento son mm desde la esquina superior izquierda de su fila. `z` es el sitio de cada nota,
 * [[clave, x, y, ancho, alto], ...], para elegirla en el editor. Con cabecera ilustrada (`look.banner`), la primera
 * página deja su sitio; si no, empieza con una fila que lleva el título. Con dos columnas, cada página es una sola fila.
 */
export function layoutSheets(wanted, chords, look = cleanSheets()) {
    const config = cleanConfig(wanted);
    const full = placeSheets(config, chords, look, 1);
    if (!look.banner || config.s) return full;
    // Esa cabecera ocupa más que el título: si por ella hace falta otra página, los diagramas se encogen un poco
    const usual = placeSheets(config, chords, { ...look, banner: null }, 1).pages.length;
    return SHRINKS.map((shrink) => placeSheets(config, chords, look, shrink)).find(({ pages }) => pages.length <= usual) || full;
}

/** Medidas de la rejilla: columnas de diagramas, notas por fila y tamaño. */
function gridOf({ v, s: size = 1, c: columns = 1 }, hasExtras) {
    const usualCols = hasExtras && v.length <= 6 ? 6 : Math.ceil(v.length / Math.ceil(v.length / 6));
    const columnW = columns === 2 ? (TEXT_W - COLUMN_GAP) / 2 : TEXT_W;
    const room = columnW - LABEL_W;
    const width = Math.min(room, Math.min(MAX_CELL_W, (TEXT_W - LABEL_W) / usualCols) * size);
    const fit = Math.max(1, Math.floor(room / (width * DRAWN) + 1e-6));
    // Más pequeños pueden caber más por fila; más grandes, solo los que quepan
    const cols = Math.min(fit, size < 1 ? Math.max(usualCols, Math.min(6, v.length)) : usualCols);
    // Con una o dos variaciones caben varias notas en la misma fila
    const across = columns === 2 ? 1 : Math.max(1, Math.floor(TEXT_W / (LABEL_W + cols * width) + 1e-6));
    return { columns, columnW, cols, across, blockW: columnW / across, cellW: across > 1 ? width : room / cols, width };
}

function placeSheets(config, chords, look, shrink) {
    const missing = [];
    const blocks = []; // conjuntos de filas que no deben separarse
    const { v: variations, b: breaks = {}, g: gaps = {} } = config;
    let count = 0;

    // Los acordes sueltos van en la fila de su nota, detrás de las variaciones: primero los que no llevan bajo
    const order = [...new Set([...listVariations(chords), ...Object.values(chords).map((c) => c.variation)])];
    const rank = ({ entry }) => (entry.bass ? 100 : 0) + order.indexOf(entry.variation);
    const extras = config.x.map((ref) => findExtra(chords, variations, ref)).filter(Boolean)
        .sort((a, b) => rank(a) - rank(b));
    count += extras.length;
    if (variations.length === 0 && extras.length === 0) return { pages: [], count: 0, missing };

    const { columns, columnW, cols, across, blockW, cellW, width } = gridOf(config, extras.length > 0);
    const scale = width / 134 * shrink;
    const grow = config.s > 1 ? 1 + (config.s - 1) / 2 : 1;

    const roots = Object.keys(ROOTS).map((root) => ({
        root,
        cells: [...variations.map((variation) => {
            const entry = Object.values(chords).find((c) => c.base === root && c.variation === variation && !c.bass);
            if (!entry || !entry.diagrams.length) {
                missing.push(chordName({ base: root, variation }));
                return null;
            }
            count++;
            return { name: chordName(entry), diagram: primaryOf(entry) };
        }), ...extras.filter(({ entry }) => entry.base === root)],
    })).filter(({ cells }) => cells.some(Boolean));

    // Una nota con salto o espacio delante empieza fila
    const groups = [];
    for (const item of roots) {
        const last = groups.at(-1);
        if (!last || last.length === across || breaks[item.root] || gaps[item.root]) groups.push([item]);
        else last.push(item);
    }

    for (const group of groups) {
        const lines = Math.ceil(Math.max(...group.map(({ cells }) => cells.length)) / cols);
        blocks.push(Array.from({ length: lines }, (_, line) => {
            const els = [];
            const shown = [];
            const keys = group.map(({ root }) => (line === 0 ? root : `${root}.${line}`));
            const top = Math.max(0, ...keys.map((key) => gaps[key] || 0));
            group.forEach(({ root, cells }, g) => {
                const x0 = g * blockW;
                if (line === 0) {
                    els.push(text(x0, top + 12, 13, 'navy', ROOTS[root][0], 'l'));
                    if (ROOTS[root][1]) els.push(text(x0, top + 15.6, 7.5, 'gris', ROOTS[root][1], 'l'));
                }
                cells.slice(line * cols, (line + 1) * cols).forEach((cell, i) => {
                    if (!cell) return;
                    shown.push(cell);
                    placeCell(els, cell, x0 + LABEL_W + cellW * (i + 0.5), top, scale, grow);
                });
            });
            const h = Math.max(shown.length ? round(cellsHeight(shown, scale, grow)) : 0, 17); // la etiqueta de la nota ocupa 16 mm
            return { h: round(top + h), els, z: keys.map((key, g) => [key, round(g * blockW), top, round(blockW), round(h)]) };
        }).filter((row) => row.els.length > 0));
    }

    const title = { h: 17, els: [text(0, 7.5, 20, 'navy', look.name, 'l'), { k: 'r', x: 0, y: 11, w: 26, h: 0.63, c: look.color ? 'apartado' : 'sfblue' }] };
    const pages = [[]]; // filas de cada columna, por páginas
    let top = look.banner ? BANNER_H : title.h; // lo que ocupa la cabecera de la primera página
    let used = top;
    let isEmpty = true;
    const nextColumn = (isNewPage = false) => {
        if (isNewPage || pages.at(-1).length === columns) {
            pages.push([[]]);
            top = 0;
        } else pages.at(-1).push([]);
        used = top;
        isEmpty = true;
    };
    pages[0].push([]);
    /** ¿Hay un salto delante de la fila? Con una sola columna, los de columna no cuentan. */
    const breakBefore = (row) => {
        const found = row.z.map(([key]) => breaks[key]);
        return found.includes('p') ? 'p' : columns === 2 && found.includes('c') ? 'c' : '';
    };
    const isPageEmpty = () => isEmpty && pages.at(-1).length === 1;
    for (const block of blocks) {
        block.forEach((row, i) => {
            const forced = breakBefore(row);
            const whole = i === 0 ? block.reduce((sum, { h }) => sum + h, 0) : row.h;
            // En dos columnas, una nota de varias filas se parte antes que dejar mucho hueco
            const height = columns === 2 && TEXT_H - used > TEXT_H / 5 ? row.h : whole;
            if (forced === 'p' ? !isPageEmpty() : forced === 'c' ? !isEmpty : !isEmpty && used + height > TEXT_H) nextColumn(forced === 'p');
            pages.at(-1).at(-1).push(row);
            used += row.h;
            isEmpty = false;
        });
    }
    const rows = pages.map((page) => (columns === 1 ? page[0] : [joinColumns(page, columnW)]));
    if (!look.banner) rows[0].unshift(title);
    return { pages: rows, count, missing };
}

/** Las columnas de una página en una sola fila. */
function joinColumns(columns, columnW) {
    const joined = { h: 0, els: [], z: [] };
    columns.forEach((rows, c) => {
        const dx = c * (columnW + COLUMN_GAP);
        let y = 0;
        for (const row of rows) {
            joined.els.push(...row.els.map((el) => ({ ...el, x: round(el.x + dx), y: round(el.y + y) })));
            joined.z.push(...row.z.map(([key, x, top, w, h]) => [key, round(x + dx), round(top + y), w, h]));
            y += row.h;
        }
        joined.h = Math.max(joined.h, round(y));
    });
    return joined;
}

// ---------------------------------------------------------------------------
// SVG (editor)
// ---------------------------------------------------------------------------
const CSS_COLORS = { navy: '#1E2D3D', acorde: 'var(--wy-chord, #C0392B)', gris: '#7A8694', sfblue: '#AEC4DB', apartado: 'var(--wy-section, #AEC4DB)' };
const escapeXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const diagramSvg = (el, colors) => renderChordSvg({ notes: el.n, fingers: el.f, barres: el.b }, colors);

/** El sitio (mm) de cada nota de una fila: [{ key, x, y, w, h }]. */
export const rowNotes = ({ z }) => (Array.isArray(z) ? z : []).filter(([key]) => KEY_RE.test(key)).map(([key, ...box]) => {
    const [x, y, w, h] = box.map((n) => Number(n) || 0);
    return { key, x, y, w, h };
});

/** Lo que el editor dibuja sobre una fila para poder elegir cada nota. */
export const rowZones = (row, selected) => rowNotes(row)
    .map(({ key, x, y, w, h }) => `<rect class="wy-sheet-zone${key === selected ? ' is-selected' : ''}" data-key="${key}" x="${x}" y="${y}" width="${w}" height="${h}" rx="1.2"/>`).join('');

/** SVG de una fila, con 1 unidad = 1 mm. `extra`: lo que el editor dibuja encima. */
export function rowToSvg({ h: rowH, els }, extra = '') {
    const body = els.map((raw) => {
        // Las filas salen del cantoral, que puede ser de otra persona: los números, solo números
        const el = { ...raw, ...Object.fromEntries(['x', 'y', 'w', 'h', 's'].map((key) => [key, Number(raw[key]) || 0])) };
        if (el.k === 't') {
            return `<text x="${el.x}" y="${el.y}" font-size="${round(el.s * PT)}" font-weight="700" fill="${CSS_COLORS[el.c]}"`
                + ` text-anchor="${el.a === 'm' ? 'middle' : 'start'}">${escapeXml(el.t)}</text>`;
        }
        if (el.k === 'r') return `<rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" fill="${CSS_COLORS[el.c]}"/>`;
        const svg = diagramSvg(el, { gridColor: '#263038', dotColor: '#1E2D3D', dotTextColor: '#FFFFFF', mutedColor: '#7A8694' });
        const [, w, h] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
        return svg.replace('<svg ', `<svg x="${el.x}" y="${el.y}" width="${round(w * el.s)}" height="${round(h * el.s)}" `);
    }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" class="wy-chord-row" viewBox="0 0 ${TEXT_W} ${Number(rowH) || 0}">${body}${extra}</svg>`;
}

// ---------------------------------------------------------------------------
// LATEX
// ---------------------------------------------------------------------------
const escapeTex = (s) => String(s).replace(/([#%&_$])/g, '\\$1');

/** Traduce a TikZ el SVG de un diagrama (solo líneas, rectángulos redondeados, círculos y textos). */
function diagramToTikz(el) {
    const svg = diagramSvg(el, { gridColor: 'ink', dotColor: 'navy', dotTextColor: 'white', mutedColor: 'gris' });
    const X = (v) => round(el.x + v * el.s);
    const Y = (v) => round(el.y + v * el.s);
    const L = (v) => round(v * el.s);
    const CAPS = { square: 'rect', round: 'round' };
    const out = [];
    for (const [, tag, rawAttrs, content] of svg.matchAll(/<(line|rect|circle|text)\s([^>]*?)\/?>(?:([^<]*)<\/text>)?/g)) {
        const a = Object.fromEntries([...rawAttrs.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
        const n = (name) => Number(a[name]);
        if (tag === 'line') {
            const cap = a['stroke-linecap'] ? `,line cap=${CAPS[a['stroke-linecap']]}` : '';
            out.push(`\\draw[${a.stroke},line width=${L(n('stroke-width'))}mm${cap}](${X(n('x1'))},${Y(n('y1'))})--(${X(n('x2'))},${Y(n('y2'))});`);
        } else if (tag === 'rect') {
            // Cejilla: extremos semicirculares, como una línea gruesa de puntas redondas
            const r = n('height') / 2;
            const cy = Y(n('y') + r);
            out.push(`\\draw[${a.fill},line width=${L(n('height'))}mm,line cap=round](${X(n('x') + r)},${cy})--(${X(n('x') + n('width') - r)},${cy});`);
        } else if (tag === 'circle') {
            const style = a.fill === 'none' ? `\\draw[${a.stroke},line width=${L(n('stroke-width'))}mm]` : `\\fill[${a.fill}]`;
            out.push(`${style}(${X(n('cx'))},${Y(n('cy'))})circle[radius=${L(n('r'))}mm];`);
        } else {
            const anchor = a['text-anchor'] === 'end' ? 'base east' : 'base';
            out.push(texNode(X(n('x')), Y(n('y')), L(n('font-size')) / PT, a.fill, content, anchor));
        }
    }
    return out.join('');
}

function texNode(x, y, size, color, content, anchor) {
    return `\\node[anchor=${anchor},inner sep=0pt,outer sep=0pt,text=${color}]at(${x},${y})`
        + `{\\fontsize{${round(size)}}{${round(size)}}\\fontseries{b}\\selectfont ${escapeTex(content)}};`;
}

function rowToTex(row) {
    const body = row.els.map((el) => {
        if (el.k === 't') return texNode(el.x, el.y, el.s, el.c, el.t, el.a === 'm' ? 'base' : 'base west');
        if (el.k === 'r') return `\\fill[${el.c}](${el.x},${el.y})rectangle(${round(el.x + el.w)},${round(el.y + el.h)});`;
        return diagramToTikz(el);
    }).join('');
    const color = row.els.some((el) => el.c === 'apartado') ? '\\ponercolor' : '';
    return `\\par\\nointerlineskip\\noindent${color}\\begin{tikzpicture}[x=1mm,y=-1mm]\\useasboundingbox(0,0)rectangle(${TEXT_W},${row.h});`
        + `${body}\\end{tikzpicture}\\par % [sf:chordrow:${JSON.stringify(row)}]`;
}

const CONFIG_RE = /^% \[sf:chords:(\{.*\})\]$/;
const END_LINE = '% [sf:chords-end]';
const INDEX_TAG = '% [sf:chords-index]';

/**
 * Líneas LaTeX: { block: antes de \end{document}, index: al final del índice }. Vacías si no hay acordes.
 * `image` es la ruta de la imagen de su cabecera, '' si no lleva o null si ya no está (sale el título con su línea).
 */
export function sheetsToTex(config, chords, sheets = cleanSheets(), image = null) {
    const look = image === null ? { ...sheets, banner: null } : sheets;
    const { name, color, band } = look;
    const hasStyle = Boolean(color || band);
    const { pages, count, missing } = layoutSheets(config, chords, look);
    if (pages.length === 0) return { block: [], index: [], count, missing };
    const block = [
        `% [sf:chords:${JSON.stringify(cleanConfig(config))}]`,
        ...(hasStyle ? [`\\clearpage${blockStyleTex(color, band)}`] : []),
        ...(look.banner ? [bannerTex(look, image), `\\vspace*{${BANNER_GAP}mm}`] : [
            `\\clearpage\\thumbactivefalse\\renewcommand{\\seccionactual}{${name}}\\pdfbookmark[1]{${name}}{secAcordes}\\phantomsection\\label{sec:${name}}`]),
    ];
    pages.forEach((rows, i) => {
        if (i > 0) block.push('\\clearpage % [sf:chordpage]');
        block.push(...rows.map(rowToTex));
    });
    if (hasStyle) block.push(`\\clearpage${blockStyleTex('', null)}`);
    block.push(END_LINE);
    const index = [`\\subseccionindice{Apéndice} ${INDEX_TAG}`, `\\entradadisco{${name}}{${name}} ${INDEX_TAG}`];
    return { block, index, count, missing };
}

/** Vuelve a dibujar las filas de un cantoral guardado, para que el PDF lleve los diagramas como se ven ahora. Los saltos de página no cambian. */
export function upgradeRows(tex) {
    let last = ['', 0]; // la última nota con su etiqueta y cuántas filas lleva
    return tex.replace(/^.*% \[sf:chordrow:(\{.*\})\]$/gm, (line, json) => {
        try {
            const row = JSON.parse(json);
            const diagrams = row.els.filter((el) => el.k === 'd');
            if (diagrams.length === 0) return line;
            const h = Math.max(17, ...diagrams.map((el) => el.y + (25 + fretWindow(el.n).gridH) * el.s + 3)); // como cellsHeight()
            if (Math.abs(h - row.h) >= 0.05) row.h = round(h);
            if (!row.z) {
                const labels = row.els.filter((el) => el.k === 't' && el.a === 'l' && el.s === 13);
                const keys = labels.map((el) => Object.keys(ROOTS).find((root) => ROOTS[root][0] === el.t));
                last = labels.length > 0 ? [keys[0], 0] : [last[0], last[1] + 1];
                row.z = labels.length > 0
                    ? labels.map((el, i) => [keys[i], el.x, 0, round(TEXT_W / labels.length), row.h])
                    : [[`${last[0]}.${last[1]}`, 0, 0, TEXT_W, row.h]];
            }
            return rowToTex(row);
        } catch {
            return line; // fila estropeada a mano
        }
    });
}

/** Configuración guardada en un documento, o null si no tiene hojas de acordes. */
export function readConfig(lines) {
    for (let i = lines.length - 1; i >= 0; i--) {
        const m = lines[i].trim().match(CONFIG_RE);
        if (m) return cleanConfig(JSON.parse(m[1]));
    }
    return null;
}

/**
 * Devuelve las líneas del documento con las hojas añadidas, cambiadas o (config = null) quitadas. Si llevan cabecera
 * ilustrada, su imagen es la que ya tenían: para añadirlas con ella hace falta quien componga el cantoral.
 */
export function replaceSheets(lines, config, chords) {
    const start = lines.findIndex((l) => CONFIG_RE.test(l.trim()));
    const end = lines.findIndex((l) => l.trim() === END_LINE);
    const out = lines.filter((l, i) => !(start !== -1 && i >= start && i <= end) && !l.includes(INDEX_TAG));
    if (!config) return out;
    const head = start === -1 ? null : lines.slice(start, end).map((l) => l.match(/^\\cabeceradiscoimg(?:\[\{.*?\}\])?\{[^{}]*\}\{([^{}]*)\}/)).find(Boolean);
    const { block, index } = sheetsToTex(config, chords, readBook(out).sheets, head ? head[1] : null);
    // Donde estaban o, si no había, al final; las páginas añadidas de detrás siguen detrás
    let at = start === -1 ? out.findLastIndex((l) => l.trim() === '\\end{document}') : lines.slice(0, start).filter((l) => !l.includes(INDEX_TAG)).length;
    if (at === -1) throw new Error('El documento no tiene \\end{document}.');
    while (start === -1 && isPageEnd(out[at - 1])) {
        const open = out.findLastIndex((l, i) => i < at && parsePageStart(l));
        if (open === -1 || parsePageStart(out[open]).isInline) break;
        at = open;
    }
    out.splice(at, 0, ...block);
    for (const { at } of findIndexes(out).filter(({ id }) => INDEXES[id]?.sheets).reverse()) { // de atrás adelante: `at` no se mueve
        const idxEnd = out.findIndex((l, i) => i > at && /^\\end\{multicols\*?\}$/.test(l.trim()));
        if (idxEnd !== -1) out.splice(idxEnd, 0, ...index);
    }
    return out;
}
