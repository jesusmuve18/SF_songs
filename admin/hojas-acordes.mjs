/**
 * Hojas de acordes del final de un cantoral.
 *
 * Lo usan el editor de cantorales, el panel de selección y el generador. Los diagramas los dibuja siempre renderChordSvg(): para el PDF, su SVG se traduce a TikZ.
 *
 * Configuración: { v: ['M', 'm', ...], x: ['G_B|G_B_1', ...] }
 *   v = variaciones, las mismas para las 12 notas · x = acordes sueltos («clave|id del diagrama»)
 * Su título, su cabecera, su color y su pie son los de `sheets` en la estructura del cantoral (cleanSheets()).
 */
import { fretWindow, primaryFirst, renderChordSvg } from '../javascript/modules/chord_svg.mjs';
import { bannerTex } from './cabeceras.mjs';
import { INDEXES, blockStyleTex, cleanSheets, findIndexes, readBook } from './estructura-cantoral.mjs';

export const DEFAULT_CONFIG = { v: ['M', 'm', '7'], x: [] };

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
const LABEL_W = 13;
const MAX_CELL_W = 23;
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

/** Variaciones presentes en la base de datos, en orden de uso. */
export function listVariations(chords) {
    const found = new Set(Object.values(chords).filter((c) => !c.bass).map((c) => c.variation));
    const rank = (v) => (VARIATION_ORDER.includes(v) ? VARIATION_ORDER.indexOf(v) : VARIATION_ORDER.length);
    return [...found].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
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

/** Celdas de una fila: nombre y diagrama centrado en (cx, y). */
function placeCell(els, cell, cx, y, scale) {
    els.push(text(cx, y + 3.2, 8.5, 'acorde', cell.name));
    if (cell.label) els.push(text(cx, y + 5.6, 5.5, 'gris', cell.label));
    const top = y + NAME_H + (cell.label ? 2.2 : 0);
    const { notes, fingers, barres } = cell.diagram;
    // La rejilla (centro en x=69 del SVG) se alinea con el nombre
    els.push({ k: 'd', x: round(cx - 69 * scale), y: round(top - 7 * scale), s: round(scale * 1000) / 1000, n: notes, f: fingers, b: barres || [] });
}

function cellsHeight(cells, scale) {
    return Math.max(...cells.map((c) => NAME_H + (c.label ? 2.2 : 0) + (18 + fretWindow(c.diagram.notes).gridH) * scale)) + 3;
}

const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

/**
 * Compone las hojas. Devuelve { pages: [[fila, ...], ...], count, missing } donde fila = { h, els } y las
 * coordenadas de cada elemento son mm desde la esquina superior izquierda de su fila. Con cabecera ilustrada
 * (`look.banner`), la primera página deja su sitio; si no, empieza con una fila que lleva el título.
 */
export function layoutSheets(config, chords, look = cleanSheets()) {
    const full = placeSheets(config, chords, look, 1);
    if (!look.banner) return full;
    // Esa cabecera ocupa más que el título: si por ella hace falta otra página, los diagramas se encogen un poco
    const wanted = placeSheets(config, chords, { ...look, banner: null }, 1).pages.length;
    return SHRINKS.map((shrink) => placeSheets(config, chords, look, shrink)).find(({ pages }) => pages.length <= wanted) || full;
}

function placeSheets(config, chords, look, shrink) {
    const missing = [];
    const blocks = []; // conjuntos de filas que no deben separarse
    const variations = config.v || [];
    let count = 0;

    // Los acordes sueltos van en la fila de su nota, detrás de las variaciones: primero los que no llevan bajo
    const order = [...new Set([...listVariations(chords), ...Object.values(chords).map((c) => c.variation)])];
    const rank = ({ entry }) => (entry.bass ? 100 : 0) + order.indexOf(entry.variation);
    const extras = (config.x || []).map((ref) => findExtra(chords, variations, ref)).filter(Boolean)
        .sort((a, b) => rank(a) - rank(b));
    count += extras.length;

    if (variations.length > 0 || extras.length > 0) {
        const cols = extras.length > 0 && variations.length <= 6
            ? 6
            : Math.ceil(variations.length / Math.ceil(variations.length / 6));
        // Con una o dos variaciones caben varias notas en la misma fila
        const across = Math.max(1, Math.floor(TEXT_W / (LABEL_W + cols * MAX_CELL_W)));
        const blockW = TEXT_W / across;
        const cellW = across > 1 ? MAX_CELL_W : (TEXT_W - LABEL_W) / cols;
        const scale = Math.min(MAX_CELL_W, cellW) / 134 * shrink;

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

        for (const group of chunk(roots, across)) {
            const lines = Math.ceil(Math.max(...group.map(({ cells }) => cells.length)) / cols);
            blocks.push(Array.from({ length: lines }, (_, line) => {
                const els = [];
                const shown = [];
                group.forEach(({ root, cells }, g) => {
                    const x0 = g * blockW;
                    if (line === 0) {
                        els.push(text(x0, 12, 13, 'navy', ROOTS[root][0], 'l'));
                        if (ROOTS[root][1]) els.push(text(x0, 15.6, 7.5, 'gris', ROOTS[root][1], 'l'));
                    }
                    cells.slice(line * cols, (line + 1) * cols).forEach((cell, i) => {
                        if (!cell) return;
                        shown.push(cell);
                        placeCell(els, cell, x0 + LABEL_W + cellW * (i + 0.5), 0, scale);
                    });
                });
                return { h: shown.length ? round(cellsHeight(shown, scale)) : 0, els };
            }).filter((row) => row.els.length > 0).map((row) => ({ ...row, h: Math.max(row.h, 17) }))); // la etiqueta de la nota ocupa 16 mm
        }
    }

    if (blocks.length === 0) return { pages: [], count: 0, missing };

    const title = { h: 17, els: [text(0, 7.5, 20, 'navy', look.name, 'l'), { k: 'r', x: 0, y: 11, w: 26, h: 0.63, c: look.color ? 'apartado' : 'sfblue' }] };
    const pages = [look.banner ? [] : [title]];
    let used = look.banner ? BANNER_H : title.h;
    for (const block of blocks) {
        const height = block.reduce((sum, row) => sum + row.h, 0);
        if (used + height > TEXT_H && pages[pages.length - 1].length > (pages.length === 1 && !look.banner ? 1 : 0)) {
            pages.push([]);
            used = 0;
        }
        for (const row of block) {
            if (used + row.h > TEXT_H) { // bloque más alto que una página
                pages.push([]);
                used = 0;
            }
            pages[pages.length - 1].push(row);
            used += row.h;
        }
    }
    return { pages, count, missing };
}

// ---------------------------------------------------------------------------
// SVG (editor)
// ---------------------------------------------------------------------------
const CSS_COLORS = { navy: '#1E2D3D', acorde: 'var(--wy-chord, #C0392B)', gris: '#7A8694', sfblue: '#AEC4DB', apartado: 'var(--wy-section, #AEC4DB)' };
const escapeXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const diagramSvg = (el, colors) => renderChordSvg({ notes: el.n, fingers: el.f, barres: el.b }, colors);

/** SVG de una fila, con 1 unidad = 1 mm. */
export function rowToSvg({ h: rowH, els }) {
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
    return `<svg xmlns="http://www.w3.org/2000/svg" class="wy-chord-row" viewBox="0 0 ${TEXT_W} ${Number(rowH) || 0}">${body}</svg>`;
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
        `% [sf:chords:${JSON.stringify({ v: config.v || [], x: config.x || [] })}]`,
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
export const upgradeRows = (tex) => tex.replace(/^.*% \[sf:chordrow:(\{.*\})\]$/gm, (line, json) => {
    try {
        const row = JSON.parse(json);
        const diagrams = row.els.filter((el) => el.k === 'd');
        if (diagrams.length === 0) return line;
        const h = Math.max(17, ...diagrams.map((el) => el.y + (25 + fretWindow(el.n).gridH) * el.s + 3)); // como cellsHeight()
        return rowToTex(Math.abs(h - row.h) < 0.05 ? row : { ...row, h: round(h) });
    } catch {
        return line; // fila estropeada a mano
    }
});

/** Configuración guardada en un documento, o null si no tiene hojas de acordes. */
export function readConfig(lines) {
    for (let i = lines.length - 1; i >= 0; i--) {
        const m = lines[i].trim().match(CONFIG_RE);
        if (m) return JSON.parse(m[1]);
    }
    return null;
}

/** Devuelve las líneas del documento con las hojas añadidas, cambiadas o (config = null) quitadas. No sirve si llevan cabecera ilustrada, por su imagen. */
export function replaceSheets(lines, config, chords) {
    const start = lines.findIndex((l) => CONFIG_RE.test(l.trim()));
    const end = lines.findIndex((l) => l.trim() === END_LINE);
    const out = lines.filter((l, i) => !(start !== -1 && i >= start && i <= end) && !l.includes(INDEX_TAG));
    if (!config) return out;
    const { block, index } = sheetsToTex(config, chords, readBook(out).sheets);
    const docEnd = out.findLastIndex((l) => l.trim() === '\\end{document}');
    if (docEnd === -1) throw new Error('El documento no tiene \\end{document}.');
    out.splice(docEnd, 0, ...block);
    for (const { at } of findIndexes(out).filter(({ id }) => INDEXES[id]?.sheets).reverse()) { // de atrás adelante: `at` no se mueve
        const idxEnd = out.findIndex((l, i) => i > at && /^\\end\{multicols\*?\}$/.test(l.trim()));
        if (idxEnd !== -1) out.splice(idxEnd, 0, ...index);
    }
    return out;
}
