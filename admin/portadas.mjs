/**
 * Pinta las portadas del grupo, descritas en estilos-portada.mjs: el fondo y la firma en SVG para el editor (coverSvg()) y
 * todo en TikZ para el PDF (coverTex()). Sin Node ni DOM: lo usan el servidor y el navegador.
 */
import { cssColor, inkTex, layerSvg, layerTex, texColor } from './trazos.mjs';

export { COVER_STYLES, DEFAULT_COVER, coverStyle } from './estilos-portada.mjs';
export { cssColor, underBaseline } from './trazos.mjs';

const [PAGE_W, PAGE_H] = [148, 210];
// Ancho de un espacio, en partes del cuerpo: TeX no le suma la separación entre letras y el navegador sí. En los títulos
// en mayúsculas es uno; en los demás, el de DM Sans negrita según el cuerpo (opsz): [cuerpo, ancho]
const CAPS_SPACE = 0.269;
const SPACES = [[9, 0.24], [16, 0.235], [20, 0.235], [25, 0.232], [30, 0.221], [34, 0.213], [40, 0.2]];
function spaceWidth(size) {
    const i = SPACES.findIndex(([body]) => body >= size);
    if (i <= 0) return (i ? SPACES.at(-1) : SPACES[0])[1];
    const [[a, from], [b, to]] = [SPACES[i - 1], SPACES[i]];
    return from + (to - from) * (size - a) / (b - a);
}
const PT = 25.4 / 72.27;
const FOOT = { size: 11.1, skip: 5.6 }; // cuerpo de la firma y mm entre sus dos líneas
const FOOT_LINES = [['Grupo San Francisco', 600, 'sb'], ['Granada', 400, 'm']];

/** En una portada, el que no dice su color en blanco y negro lleva el gris del suyo. */
const withBn = (item) => ({ ...item, bn: item.bn === undefined ? item.color : item.bn });

/** El aspecto del título: `track` son las centésimas de cuerpo que se separan las letras. */
export const titleLook = ({ text }) => withBn({ ...text.title, ...(text.title.caps ? { track: 10, weight: 850, series: 'eb' } : { track: -3.75, weight: 700, series: 'b' }) });

/** El título como se escribe: en mayúsculas o sin que una línea acabe en «y», «a», «o»… `tie` es el espacio que no se parte. */
export const titleText = ({ text }, title, tie = '\u00A0') => (text.title.caps ? title.toUpperCase() : title.replace(/(?<=\s)([aeouy]) +/gi, `$1${tie}`));

/** Cuerpo e interlineado de un título, en puntos: el mayor en que entra, sin que se salga su palabra más larga. */
export function titleSize({ text }, title) {
    const longest = Math.max(...title.split(/\s+/).map((word) => word.length));
    const letter = (text.title.caps ? 0.8 : 0.58) * PT; // lo que ocupa una letra, por punto de cuerpo
    const { sizes } = text.title;
    const [, size, leading] = sizes.find(([max, body]) => title.length <= max && longest * letter * body <= text.width) || sizes.at(-1);
    return { size, leading };
}

/** Las líneas de debajo del título, si van detrás de él. */
export const coverLines = ({ text }) => [['GRUPO SAN FRANCISCO', 600, 'sb', text.sub], ['GRANADA', 400, '', text.city]].filter(([, , , look]) => look)
    .map(([content, weight, series, look]) => ({ content, weight, series, leading: look.size * 1.25, ...withBn(look) }));

const footSvg = ({ x, y, align, ...look }, isBn) => FOOT_LINES.map(([content, weight], i) => `<text x="${x}" y="${y + i * FOOT.skip}" font-size="${(FOOT.size * PT).toFixed(3)}" `
    + `font-weight="${weight}" text-anchor="${align === 'right' ? 'end' : 'start'}" style="fill:${cssColor(isBn ? withBn(look).bn : look.color, isBn)};font-variation-settings:'opsz' ${FOOT.size}">${content}</text>`).join('');

export const coverSvg = (style, isBn) => `<svg class="wy-cover-svg" viewBox="0 0 ${PAGE_W} ${PAGE_H}" aria-hidden="true">`
    + `${style.layers.map((layer) => layerSvg(withBn(layer), isBn)).join('')}${style.foot ? footSvg(style.foot, isBn) : ''}</svg>`;

/** Un tamaño de letra en LaTeX, con su separación. */
const fontTex = (series, size, skip, track) => `${series ? `\\fontseries{${series}}\\selectfont` : ''}\\fontsize{${size}}{${skip}}\\selectfont`
    + `${track ? `\\addfontfeature{LetterSpace=${track}}\\spaceskip${((track > 0 ? CAPS_SPACE : spaceWidth(size)) + track / 100).toFixed(4)}em` : ''}`;
const NO_HYPHENS = '\\hyphenpenalty10000\\exhyphenpenalty10000';
const DEMO = '{\\vspace{8mm}\\centering\\fcolorbox{acorde}{white}{\\parbox{0.82\\textwidth}{\\centering\\footnotesize\\color{ink}'
    + '\\textbf{VERSIÓN DE PRUEBA DE DISEÑO.} La letra se ha sustituido por texto de relleno; '
    + 'títulos, autores, acordes, cejillas y estructura son los reales.}}\\par}';

/** El logo en su círculo y, debajo, todo el texto seguido. */
function stackedTex(style, title, { size, leading }, demo) {
    const { logo, text } = style;
    const inColor = ({ color, bn }) => (color === bn ? `\\color{${texColor(color)}}` : `\\ifdefined\\sfimagen\\color{${texColor(bn)}}\\else\\color{${texColor(color)}}\\fi `);
    const line = (look, bodySize, skip, content) => `{${fontTex(look.series, bodySize, skip, look.track)}\\noindent${inColor(look)}${content}\\par}`;
    const look = titleLook(style);
    return [
        `\\fill[sfblue](${logo.x},${logo.y})circle[radius=${logo.radius}mm];`,
        `\\begin{scope}\\clip(${logo.x},${logo.y})circle[radius=${logo.radius - 0.5}mm];`,
        `\\node[anchor=center,inner sep=0pt]at(${logo.x},${logo.y}){\\includegraphics[width=${logo.width}mm]{portadas/logo_portada.png}};`,
        '\\end{scope}',
        `\\node[anchor=base west,inner sep=0pt]at(${text.x},${text.baseline}){\\parbox[t]{${text.width}mm}{${NO_HYPHENS}\\centering`,
        line(look, size, leading, look.caps ? `\\MakeUppercase{${title}}` : title),
        ...coverLines(style).map((item) => line(item, item.size, `${item.gap}mm`, item.content)),
        ...(demo ? [DEMO] : []),
        '}};',
    ];
}

/** El título, que crece hacia arriba, y la firma, siempre en su sitio. El color va en el nodo: dentro movería la línea base. */
function fixedTex({ text, foot, ...style }, title, { size, leading }, demo) {
    const { color, bn, track, series } = titleLook({ text, ...style });
    const side = (align) => (align === 'right' ? 'east' : 'west');
    const mark = withBn(foot);
    return [
        ...inkTex(color, bn, (ink) => `\\node[anchor=base ${side(text.align)},inner sep=0pt,text=${ink}]at(${text.x + (text.align === 'right' ? text.width : 0)},${text.bottom})`
            + `{\\parbox[b]{${text.width}mm}{${NO_HYPHENS}${text.align === 'right' ? '\\raggedleft' : '\\raggedright'}${fontTex(series, size, leading, track)}\\noindent ${titleText({ text }, title, '~')}\\par}};`).split('\n'),
        ...inkTex(mark.color, mark.bn, (ink) => FOOT_LINES.map(([content, , weight], i) => `\\node[anchor=base ${side(foot.align)},inner sep=0pt,text=${ink}]at(${foot.x},${foot.y + i * FOOT.skip})`
            + `{${fontTex(weight, FOOT.size, FOOT.size)} ${content}};`).join('\n')).split('\n'),
        ...(demo ? [`\\node[anchor=south,inner sep=0pt]at(${PAGE_W / 2},${PAGE_H - 3}){\\parbox{${PAGE_W - 26}mm}{${DEMO}}};`] : []),
    ];
}

/** La portada en LaTeX. `title` llega ya escapado y `plain`, sin escapar, para medirlo. */
export function coverTex(style, { title, plain, demo }) {
    return [
        '\\thispagestyle{empty}',
        '\\begin{tikzpicture}[remember picture,overlay]',
        '\\begin{scope}[shift={(current page.north west)},x=1mm,y=-1mm]',
        ...style.layers.map((layer) => layerTex(withBn(layer))),
        ...(style.foot ? fixedTex : stackedTex)(style, title, titleSize(style, plain), demo),
        '\\end{scope}',
        '\\end{tikzpicture}',
    ].join('\n').split('\n');
}
