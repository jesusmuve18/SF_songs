/**
 * Cantoral en blanco y negro.
 *
 * El modo vive en el propio .tex: unas líneas al final del preámbulo que redefinen colores y adornos. Quitarlas
 * devuelve el cantoral a color. No pueden cambiar ninguna medida: el reparto en páginas es el mismo en los dos
 * modos, y el servidor mide las líneas sin este bloque (withoutBnStyle() en server.js).
 */
const START = '% [sf:bn]';
const END = '% [sf:bn-end]';

const STYLE = String.raw`% Cantoral en blanco y negro: para volver a color, borrar hasta la línea [sf:bn-end]
\definecolor{navy}{HTML}{000000}
\definecolor{ink}{HTML}{000000}
\definecolor{numidx}{HTML}{000000}
\definecolor{acorde}{HTML}{757575}
\definecolor{titulo}{HTML}{000000}
\definecolor{linea}{HTML}{000000}
% Los de la portada del libro, tal como quedan al quitarles el color
\definecolor{sfblue}{HTML}{C1C1C1}
\definecolor{sfcoral}{HTML}{A9A9A9}
\definecolor{sfpeach}{HTML}{BFBFBF}
\definecolor{sfgold}{HTML}{D1D1D1}
\definecolor{sfpestana}{HTML}{ABABAB}
\definecolor{fondo}{HTML}{FFFFFF}
\definecolor{gris}{HTML}{4D4D4D}
\definecolor{sfblanco}{rgb}{1,1,1}
\color{ink}
% Imágenes: la versión preparada, si la tiene (las portadas); si no, en escala de grises
\let\sfimagen\includegraphics
\newsavebox{\sfimagencaja}
\renewcommand{\includegraphics}[2][]{%
  \ifcsname sfbn:#2\endcsname
    \edef\sfimagenbn{\csname sfbn:#2\endcsname}\sfimagen[#1]{\sfimagenbn}%
  \else
    \sbox{\sfimagencaja}{\sfimagen[#1]{#2}}\leavevmode\usebox{\sfimagencaja}%
    \llap{\begin{tikzpicture}[blend mode=saturation]
      \useasboundingbox (0,0) rectangle (\wd\sfimagencaja,\ht\sfimagencaja);
      \fill[fill=sfblanco] (-0.5pt,-0.5pt) rectangle ([shift={(0.5pt,0.5pt)}]\wd\sfimagencaja,\ht\sfimagencaja);
    \end{tikzpicture}}%
  \fi}
\ifdefined\cabeceradiscoimg
% Índice: letra en un círculo con borde
\renewcommand{\letra}[1]{%
  \par\needspace{5\baselineskip}\vspace{0.85em}%
  \noindent\begin{tikzpicture}
    \useasboundingbox (0,-2.8mm) rectangle (\linewidth,2.8mm);
    \node[circle,draw=black,line width=0.8pt,text=black,font=\fontseries{b}\selectfont\footnotesize,minimum size=5.6mm,inner sep=0pt] (c) at (2.8mm,0) {#1};
    \draw[black,line width=0.6pt] (8.2mm,0) -- (\linewidth,0);
  \end{tikzpicture}\par\vspace{0.3em}}
% Pestañas de las letras: grises, para que se vean desde el canto
\let\sfpestanader\drawthumbright
\let\sfpestanaizq\drawthumbleft
\renewcommand{\drawthumbright}{{\colorlet{sfblue}{sfpestana}\sfpestanader}}
\renewcommand{\drawthumbleft}{{\colorlet{sfblue}{sfpestana}\sfpestanaizq}}
% Cabeceras en banda: sin color, con una raya que las separa de las canciones
\renewcommand{\cabeceradiscoimg}[3][Disco \textperiodcentered\ Grupo San Francisco]{%
  \clearpage
  \thispagestyle{discostart}%
  \renewcommand{\seccionactual}{#2}%
  \pdfbookmark[1]{#2}{sec#2}%
  \phantomsection\label{sec:#2}%
  \if\relax\detokenize{#3}\relax\def\sfbandax{15.5mm}\def\sfbandaw{119mm}\else\def\sfbandax{48.5mm}\def\sfbandaw{86mm}\fi%
  \begin{tikzpicture}[remember picture,overlay]
    \if\relax\detokenize{#3}\relax\else
    \begin{scope}
      \clip[rounded corners=3.5pt] ([xshift=15.5mm,yshift=-4mm]current page.north west)
        rectangle ([xshift=43.5mm,yshift=-32mm]current page.north west);
      \node[anchor=center,inner sep=0pt] at ([xshift=29.5mm,yshift=-18mm]current page.north west)
        {\includegraphics[width=28mm,height=28mm,keepaspectratio]{#3}};
    \end{scope}
    \draw[black,line width=0.8pt,rounded corners=3.5pt] ([xshift=15.5mm,yshift=-4mm]current page.north west)
      rectangle ([xshift=43.5mm,yshift=-32mm]current page.north west);
    \fi
    \draw[black,line width=0.8pt] ([xshift=15.5mm,yshift=-36mm]current page.north west)
      -- ([xshift=-15.5mm,yshift=-36mm]current page.north east);
    \node[anchor=west,align=left,text width=\sfbandaw,text=black]
      at ([xshift=\sfbandax,yshift=-18mm]current page.north west) {%
        \if\relax\detokenize{#1}\relax\else{\fontseries{sb}\selectfont\fontsize{7.5}{9}\selectfont\color{gris}\MakeUppercase{#1}\par}\vspace{1.2mm}\fi%
        {\fontseries{eb}\selectfont\fontsize{19}{22}\selectfont\color{black}#2\par}%
      };
  \end{tikzpicture}%
  \vspace*{25mm}}
\fi`.split('\n');

/** portadas/x.jpg -> portadas/x-bn.png */
export const bnName = (file) => file.replace(/\.[^.]*$/, '-bn.png');

export const isBn = (lines) => lines.includes(START);

/** Portadas que usa el cantoral: la del libro y las de las cabeceras. */
export const listCovers = (lines) => [...new Set(
    lines.slice(lines.indexOf('\\begin{document}')).flatMap((l) => [...l.matchAll(/\{(portadas\/[^{}\\/]+\.(?:png|jpe?g))\}/gi)].map((m) => m[1]))
)];

/** Devuelve las líneas del documento en blanco y negro o a color. */
export function setBn(lines, on) {
    const start = lines.indexOf(START);
    const end = lines.indexOf(END);
    const out = start === -1 || end < start ? lines.slice() : [...lines.slice(0, start), ...lines.slice(end + 1)];
    if (!on) return out;
    const at = out.indexOf('\\begin{document}');
    if (at === -1) throw new Error('El documento no tiene \\begin{document}.');
    const covers = listCovers(out).map((file) => `\\expandafter\\def\\csname sfbn:${file}\\endcsname{${bnName(file)}}`);
    out.splice(at, 0, START, ...STYLE, ...covers, END);
    return out;
}

/** Escala de grises, con los mismos pesos que usa el PDF. */
function toGray({ data, width, height }) {
    const gray = new Float32Array(width * height);
    for (let i = 0; i < gray.length; i++) gray[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
    return gray;
}

/** Media de cada píxel con sus vecinos a lo largo de las filas (step = 1) o de las columnas (step = ancho). */
function blurAxis(src, count, length, step, stride, radius) {
    const out = new Float32Array(src.length);
    for (let i = 0; i < count; i++) {
        const at = (k) => i * stride + Math.min(length - 1, Math.max(0, k)) * step;
        let sum = 0;
        for (let k = -radius; k <= radius; k++) sum += src[at(k)];
        for (let k = 0; k < length; k++) {
            out[at(k)] = sum / (2 * radius + 1);
            sum += src[at(k + radius + 1)] - src[at(k - radius)];
        }
    }
    return out;
}

/**
 * Convierte una portada en un dibujo a tinta: cada punto se compara con lo que tiene alrededor, así que los
 * fondos, claros u oscuros, quedan casi blancos y solo se marcan las formas.
 */
export function inkDrawing({ data, width, height }) {
    const gray = toGray({ data, width, height });
    const radius = Math.max(1, Math.round(width * 0.05));
    let around = gray;
    for (let pass = 0; pass < 3; pass++) {
        around = blurAxis(around, height, width, 1, width, radius);
        around = blurAxis(around, width, height, width, 1, radius);
    }
    const out = new ImageData(width, height);
    for (let i = 0; i < gray.length; i++) {
        const v = Math.min(1, gray[i] / Math.max(0.02, around[i]) / 0.95);
        out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = Math.round(255 * v ** 2);
        out.data[i * 4 + 3] = 255;
    }
    return out;
}

/**
 * PNG en blanco y negro de una portada. Los discos con dibujo propio, para colorear, lo tienen en
 * images/portadas-bn/; los demás se convierten solos. El logotipo del libro se queda en grises.
 */
export async function coverToBn(file, url) {
    const isLogo = /^portadas\/(logo_|cubierta-)/.test(file);
    if (!isLogo) {
        const drawing = await fetch(new URL(`../images/portadas-bn/${encodeURIComponent(bnName(file).split('/').pop())}`, import.meta.url));
        if (drawing.ok) return drawing.blob();
    }
    const res = await fetch(url);
    if (!res.ok) throw new Error(`No se ha podido leer ${file}.`);
    const bitmap = await createImageBitmap(await res.blob());
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    if (isLogo) toGray(pixels).forEach((v, i) => pixels.data.fill(Math.round(v * 255), i * 4, i * 4 + 3));
    ctx.putImageData(isLogo ? pixels : inkDrawing(pixels), 0, 0);
    return new Promise((done, fail) => {
        canvas.toBlob((png) => (png ? done(png) : fail(new Error(`No se ha podido convertir ${file}.`))), 'image/png');
    });
}
