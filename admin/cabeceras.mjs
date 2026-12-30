/**
 * Pinta las cabeceras ilustradas de los apartados, descritas en estilos-cabecera.mjs: el fondo en SVG para el editor
 * (headSvg()) y todo en TikZ para el PDF (headsTex()). Sin Node ni DOM: lo usan el servidor y el navegador.
 */
import { DEFAULT_HEAD, HEAD_STYLES } from './estilos-cabecera.mjs';
import { DISC_TEXT } from './estructura-cantoral.mjs';
import { SHADE_LUA, cssInk, inkTex, layerSvg, layerTex, round, texInk, underBaseline } from './trazos.mjs';

export { DEFAULT_HEAD, HEAD_STYLES, headStyle } from './estilos-cabecera.mjs';
export { cssColor, shadeOf, underBaseline } from './trazos.mjs';

const PAGE_W = 148;
const PAGE_MARGINS = { inner: 10, outer: 9 };
const SHADOW = [0, 1, 2, 3, 4, 5].map((i) => i * 0.35); // cuadros cada vez más grandes y casi transparentes
const [SHADOW_DOWN, SHADOW_OPACITY] = [0.9, 0.035];

/** Dónde van el texto y la imagen, en mm. */
export function headSpots({ image, margins, room = PAGE_W }, isOdd, hasImage) {
    const { inner, outer } = PAGE_MARGINS;
    const { left, right } = margins || (isOdd ? { left: inner, right: outer } : { left: outer, right: inner });
    if (!hasImage) return { left, imageLeft: 0, width: Math.min(room, round(PAGE_W - right - left)) };
    if (image.side === 'left') {
        const textLeft = left + image.size + image.gap;
        return { left: textLeft, imageLeft: left, width: round(PAGE_W - right - textLeft) };
    }
    const imageLeft = round(PAGE_W - right - image.size);
    return { left, imageLeft, width: round(imageLeft - image.gap - left) };
}

/** El texto de una cabecera, que puede tener otro sitio con imagen. */
export const headText = ({ text }, hasImage) => ({ ...text, ...(hasImage ? text.withImage : {}) });

// ---------------------------------------------------------------- editor

/** Los colores propios del texto, { title, eyebrow }, si los tiene; los demás los pone la hoja de estilos. */
export function textColors({ ink, soft, isOnSection }, isBn) {
    if (isOnSection) return isBn ? { eyebrow: '#262626' } : {}; // el 85 % de textTex()
    return isBn ? {} : { title: ink && cssInk(...ink), eyebrow: soft && cssInk(...soft) };
}

/** El fondo de una cabecera, con la sombra de su imagen. */
export function headSvg(style, isOdd, hasImage, isBn) {
    const layers = style.layers.filter(({ when }) => !when || (when === 'image') === hasImage).map((layer) => layerSvg(layer, isBn));
    if (hasImage && style.image.shadow && !isBn) {
        const { top, size, radius } = style.image;
        const { imageLeft } = headSpots(style, isOdd, true);
        layers.push(...SHADOW.map((grow) => `<rect x="${round(imageLeft - grow)}" y="${round(top + SHADOW_DOWN - grow)}" width="${round(size + 2 * grow)}" height="${round(size + 2 * grow)}" rx="${round(radius + grow)}" fill-opacity="${SHADOW_OPACITY}"/>`));
    }
    return `<svg viewBox="0 0 ${PAGE_W} 40" aria-hidden="true">${layers.join('')}</svg>`;
}

// ---------------------------------------------------------------- PDF

const EMPTY = (arg) => `\\if\\relax\\detokenize{${arg}}\\relax`;
const lines = (...list) => list.flat().filter(Boolean).join('\n');

/** Un dibujo del fondo, que puede salir solo con imagen o solo sin ella. */
function headLayerTex({ when, ...layer }) {
    const tex = layerTex(layer);
    if (!when) return tex;
    return when === 'image' ? `${EMPTY('#3')}\\else\n${tex}\n\\fi` : `${EMPTY('#3')}\n${tex}\n\\fi`;
}

function imageTex({ top, size, radius, zoom, shadow, line }) {
    return lines(
        `${EMPTY('#3')}\\else`,
        `\\begin{scope}[shift={(\\sfimagenx,${top})}]`,
        shadow && lines(
            '\\ifdefined\\sfimagen\\else',
            `\\foreach \\sfs in {${SHADOW.map(round).join(',')}} \\fill[black,opacity=${SHADOW_OPACITY},rounded corners={${radius}mm+\\sfs mm}] (-\\sfs,${SHADOW_DOWN}-\\sfs) rectangle (${size}+\\sfs,${round(size + SHADOW_DOWN)}+\\sfs);`,
            '\\fi',
        ),
        '\\begin{scope}',
        `\\clip[rounded corners=${radius}mm] (0,0) rectangle (${size},${size});`,
        `\\node[anchor=center,inner sep=0pt] at (${size / 2},${size / 2}) {\\includegraphics[width=${round(size * zoom)}mm,height=${round(size * zoom)}mm,keepaspectratio]{#3}};`,
        '\\end{scope}',
        line && inkTex(line.color, line.bn, (ink) => `\\draw[${ink},line width=${line.width}mm,rounded corners=${radius}mm] (0,0) rectangle (${size},${size});`),
        '\\end{scope}',
        '\\fi',
    );
}

function textTex({ middle, gap, eyebrow, title, longTitle, isOnSection, ink: own, soft: ownSoft }) {
    const [ink, soft] = isOnSection ? ['letraapartado', 'letraapartado!85'] : [own ? 'sftitulo' : 'navy', ownSoft ? 'sfsuave' : 'gris'];
    const font = (series, { size, leading }) => `\\fontseries{${series}}\\selectfont\\fontsize{${size}}{${leading}}\\selectfont`;
    const colors = lines(
        isOnSection && '\\ifdefined\\sfimagen\\colorlet{letraapartado}{black}\\fi',
        own && `\\ifdefined\\sfimagen\\colorlet{sftitulo}{black}\\else\\colorlet{sftitulo}{${texInk(...own)}}\\fi`,
        ownSoft && `\\ifdefined\\sfimagen\\colorlet{sfsuave}{gris}\\else\\colorlet{sfsuave}{${texInk(...ownSoft)}}\\fi`,
    );
    if (middle) {
        // Cada renglón ocupa lo mismo que en el navegador, tenga o no letras con rabo
        const rule = ({ size, leading }) => `\\rule[-${round(underBaseline(size, leading))}pt]{0pt}{${leading}pt}`;
        return lines(
            colors,
            `\\node[anchor=west,inner sep=0pt] at (\\sfizq,${middle}) {\\parbox{\\sfbandaw}{\\raggedright`,
            `  ${EMPTY('#1')}\\else{${font('sb', eyebrow)}\\color{${soft}}${rule(eyebrow)}\\MakeUppercase{#1}\\par}\\vspace{${gap}mm}\\fi%`,
            `  {${font('eb', title)}\\color{${ink}}${rule(title)}#2${rule(title)}\\par}}};`,
        );
    }
    const at = (baseline) => `\\node[anchor=base west,inner sep=0pt] at (\\sfizq,${baseline})`;
    return lines(
        colors,
        `${EMPTY('#1')}\\else`,
        `${at(eyebrow.baseline)} {${font('sb', eyebrow)}\\color{${soft}}\\MakeUppercase{#1}};`,
        '\\fi',
        '\\ifdim\\sftitulow>\\sfbandaw',
        `${at(longTitle.baseline)} {\\color{${ink}}\\parbox[t]{\\sfbandaw}{\\raggedright${font('eb', longTitle)}#2}};`,
        '\\else',
        `${at(title.baseline)} {${font('eb', title)}\\color{${ink}}#2};`,
        '\\fi',
    );
}

function styleTex(style) {
    const spots = (hasImage) => {
        const [odd, even] = [true, false].map((isOdd) => headSpots(style, isOdd, hasImage));
        const def = ({ left, imageLeft }) => `\\def\\sfizq{${left}}\\def\\sfimagenx{${imageLeft}}`;
        return `\\def\\sfbandaw{${odd.width}mm}\\ifodd\\value{page}${def(odd)}\\else${def(even)}\\fi`;
    };
    const { size, leading } = style.text.title;
    return lines(
        `% ${style.name}`,
        `\\expandafter\\def\\csname sftitulo:${style.id}\\endcsname{\\fontseries{eb}\\fontsize{${size}}{${leading}}\\selectfont}`,
        `\\expandafter\\newcommand\\csname sfcabecera:${style.id}\\endcsname[3]{%`,
        `${EMPTY('#3')}${spots(false)}\\else${spots(true)}\\fi`,
        style.layers.map(headLayerTex),
        imageTex(style.image),
        style.text.withImage ? lines(EMPTY('#3'), textTex(headText(style, false)), '\\else', `${textTex(headText(style, true))}\\fi}`) : `${textTex(style.text)}}`,
    );
}

const START = '% Cabeceras ilustradas de los apartados (admin/cabeceras.mjs)';
const END = '% Fin de las cabeceras ilustradas';

/** La orden del preámbulo: \cabeceradiscoimg[texto pequeño]{título}{imagen, o nada}[estilo]. */
export const headsTex = () => lines(
    START,
    '\\newlength{\\sftitulow}',
    SHADE_LUA,
    HEAD_STYLES.map(styleTex),
    String.raw`\NewDocumentCommand{\cabeceradiscoimg}{O{Disco \textperiodcentered\ Grupo San Francisco}mmO{${DEFAULT_HEAD}}}{%
  \clearpage
  \thispagestyle{discostart}%
  \renewcommand{\seccionactual}{#2}%
  \pdfbookmark[1]{#2}{sec#2}%
  \phantomsection\label{sec:#2}%
  {\ponercolor\directlua{sfsombra("\ifdefined\sfimagen\grisapartado\else\colorapartado\fi")}%
  \ifcsname sfcabecera:#4\endcsname\def\sfestilo{#4}\else\def\sfestilo{${DEFAULT_HEAD}}\fi
  \settowidth{\sftitulow}{\csname sftitulo:\sfestilo\endcsname#2}% dentro del dibujo no se puede medir
  \begin{tikzpicture}[remember picture,overlay]
  \begin{scope}[shift={(current page.north west)},x=1mm,y=-1mm]
    \csname sfcabecera:\sfestilo\endcsname{#1}{#2}{#3}
  \end{scope}
  \end{tikzpicture}}%
  \vspace*{25mm}}`,
    END,
);

/** El estilo va detrás de la imagen, y solo si no es el de siempre. */
export const headStyleTex = (id) => (!id || id === DEFAULT_HEAD ? '' : `[${id}]`);
/** Las líneas que abren un apartado con cabecera ilustrada. `name` y el texto han pasado por cleanName(); `image`, la ruta de su imagen, o nada. */
export const bannerTex = ({ name, banner }, image) => `\\cabeceradiscoimg${banner.text === DISC_TEXT ? '' : `[{${banner.text}}]`}{${name}}{${image}}${headStyleTex(banner.style)}`;
export const readHeadStyle = (line) => line.match(/\}\[([\w-]+)\]\s*$/)?.[1] || DEFAULT_HEAD;

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const HEADS_RE = new RegExp(`${escapeRe(START)}[\\s\\S]*?${escapeRe(END)}`);
// Las de antes: una sola, la banda lisa o la primera ola
const OLD_HEAD = /(?:% (?:Cabecera ilustrada de un apartado|\[texto pequeño\]).*\n)?(?:\\newlength\{\\sftitulow\}\n)?\\newcommand\{\\cabeceradiscoimg\}[\s\S]*?\\vspace\*\{25mm\}\}/;

/** Pone las cabeceras de ahora en un documento que lleve otras. */
export const upgradeHeads = (tex) => tex.replace(HEADS_RE.test(tex) ? HEADS_RE : OLD_HEAD, () => headsTex());
