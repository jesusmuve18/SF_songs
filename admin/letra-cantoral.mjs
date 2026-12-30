/**
 * Tamaño y columnas de las canciones de un cantoral, y los versos que van seguidos en una línea. Lo usan el generador, el
 * servidor y el editor: no puede depender ni de Node ni del navegador.
 *
 * Lo elegido (estructura-cantoral.mjs) es { size, cols }: los puntos de la letra de los versos, que arrastran a todo lo
 * demás de la canción (acordes, título, espacios), y una o dos columnas. En el .tex va al abrir las columnas; lo de
 * siempre se escribe como antes, sin \letracancion.
 */
export const USUAL_LOOK = { size: 8.7, cols: 2 };
export const SONG_SIZE = { min: 6, max: 24 };
const COLUMN_MM = { 1: 129, 2: 61.5 }; // ancho de la columna
export const columnWidth = (cols) => COLUMN_MM[cols] * 72.27 / 25.4; // en puntos

const USUAL_COLUMNS = '\\begin{multicols*}{2}\\fontsize{8.7}{9.9}\\selectfont';
const LOOK_RE = /\\begin\{multicols\*?\}\{([12])\}(?:\\letracancion\{([0-9.]+)\})?/;
const SIZE_RE = /^\\letracancion\{([0-9.]+)\}/;
const LOOK_TAG = '% [sf:look]';

/** Tamaño válido, con un decimal, o null. */
export function cleanSongSize(value) {
    const size = Number.parseFloat(value);
    return Number.isFinite(size) ? Math.min(SONG_SIZE.max, Math.max(SONG_SIZE.min, Math.round(size * 10) / 10)) : null;
}
export const cleanCols = (value) => ([1, 2].includes(Number(value)) ? Number(value) : null);
export const isSameLook = (a, b) => a.size === b.size && a.cols === b.cols;

/** Abre las columnas de unas canciones. */
export const openColumns = (look = USUAL_LOOK) => (isSameLook(look, USUAL_LOOK) ? USUAL_COLUMNS : `\\begin{multicols*}{${look.cols}}\\letracancion{${look.size}}`);
/** Lo que va entre dos canciones de distinto aspecto, o null. Si cambian las columnas, se pasa de página. */
export function lookLine(from, to) {
    if (isSameLook(from, to)) return null;
    return `${from.cols === to.cols ? `\\letracancion{${to.size}}` : `\\end{multicols*}\\clearpage${openColumns(to)}`} ${LOOK_TAG}`;
}
export const isLookLine = (line) => String(line).trim().endsWith(LOOK_TAG);
/** El aspecto que empieza en una línea, { size, cols }, o null si no lo cambia. `current`, el que había. */
export function readLook(line, current = USUAL_LOOK) {
    const m = line.match(LOOK_RE);
    if (m) return { size: Number(m[2]) || USUAL_LOOK.size, cols: Number(m[1]) };
    const size = isLookLine(line) && line.match(SIZE_RE);
    return size ? { size: Number(size[1]), cols: current.cols } : null;
}
/** Con qué nombre se guarda la medida de una línea; con el aspecto de siempre, su propio texto. */
export const measureKey = (line, look) => (isSameLook(look, USUAL_LOOK) ? line : `${look.cols}x${look.size}|${line}`);

// ---------------------------------------------------------------- LaTeX

/** Va al final del preámbulo: cambia órdenes que ya están definidas, y solo desde que se usa \letracancion. */
export const LOOK_TEX = String.raw`% ---------- otro tamaño de letra u otras columnas en las canciones (\letracancion{puntos}, detrás de abrir las columnas)
\usepackage{etoolbox}
\makeatletter
% multicol no deja usar una sola columna, porque su bucle cuenta siempre con dos por lo menos
\newcommand{\sf@cols}[2]{\count@#1\relax\loop\ifnum\count@<\doublecol@number#2\advance\count@\tw@\repeat}
\patchcmd{\multicols}{\ifnum\col@number<\tw@}{\ifnum\col@number=\@ne\let\process@cols\sf@cols\fi\ifnum\col@number<\@ne}{}{}
% y un salto de columna pasa entonces a la página siguiente
\expandafter\patchcmd\csname\string\columnbreak\endcsname{\ifnum\col@number<\tw@}{\ifnum\col@number<\@ne}{}{}
\newcommand{\sfnota}{\footnotesize}
\newcommand{\sfrenglon}{}
\newcommand{\sfmargen}{}
\patchcmd{\cancion}{\hangafter=1}{\hangafter=1\sfmargen}{}{}
\patchcmd{\cancion}{\footnotesize}{\sfnota}{}{}
\patchcmd{\cancion}{\footnotesize}{\sfnota}{}{}
\patchcmd{\comentario}{\footnotesize}{\sfnota}{}{}
\patchcmd{\lc}{\hangafter=1}{\hangafter=1\sfrenglon}{}{}
\patchcmd{\lt}{\hangafter=1}{\hangafter=1\sfrenglon}{}{}
\newcommand{\sfpt}[2]{\strip@pt\dimexpr#1pt*#2/870\relax}
\newcommand{\letracancion}[1]{%
  \edef\sfacorde{{\sfpt{#1}{830}}{\sfpt{#1}{950}}}%
  \edef\sftitulo{{\sfpt{#1}{1020}}{\sfpt{#1}{1200}}}%
  \edef\sfpie{{\sfpt{#1}{800}}{\sfpt{#1}{950}}}%
  \def\chordfont{\normalfont\fontseries{b}\selectfont\expandafter\fontsize\sfacorde\selectfont\color{acorde}}%
  \def\reservedfont{\normalfont\fontseries{sb}\selectfont\expandafter\fontsize\sfacorde\selectfont\color{gris}}%
  \def\parenfont{\normalfont\expandafter\fontsize\sfacorde\selectfont\color{ink}}%
  \def\songtitlefont{\fontseries{eb}\selectfont\expandafter\fontsize\sftitulo\selectfont\color{navy}}%
  \let\songnumfont\songtitlefont
  \setlength{\chordh}{\sfpt{#1}{900}pt}%
  \def\sfnota{\expandafter\fontsize\sfpie\selectfont}%
  \def\sfmargen{\rightskip0pt plus1fil\relax}%
  \def\sfrenglon{\rightskip0pt plus1fil\parfillskip0pt\spaceskip\fontdimen2\font\relax}%
  \interlinepenalty10000 % un verso partido no se reparte entre dos columnas
  \fontsize{#1}{\sfpt{#1}{990}}\selectfont}
% imagen detrás del texto: no ocupa sitio, y lo que viene después se pinta encima
\newcommand{\sfdetras}[1]{\vbox to0pt{\kern1.2mm\hbox{#1}\vss}}
% imagen delante: se apunta su sitio y, al sacar la página, su caja pasa al final para pintarse la última
\newattribute\sfcapa
\chardef\sfcapanum\allocationnumber
\directlua{
  local capa = luatexbase.registernumber("sfcapa")
  local sitios = {}
  function sfaqui() local x, y = pdf.getpos() table.insert(sitios, {x, y}) end
  function sfponer()
    local x, y = pdf.getpos()
    local sitio = table.remove(sitios, 1) or {x, y}
    sfx = sitio[1]
    pdf.print("origin", "q 1 0 0 1 " .. (sitio[1] - x) / 65781.76 .. " " .. (sitio[2] - y) / 65781.76 .. " cm ")
  end
  local function buscar(caja, sueltas)
    local n = caja.head
    while n do
      local sigue = n.next
      if n.id == node.id("hlist") or n.id == node.id("vlist") then
        if node.has_attribute(n, capa) then
          caja.head = node.remove(caja.head, n)
          n.prev = nil n.next = nil
          table.insert(sueltas, n)
        else buscar(n, sueltas) end
      end
      n = sigue
    end
  end
  function sfsubir()
    local pagina, sueltas = tex.box[\number\ShipoutBox], {}
    if pagina then buscar(pagina, sueltas) end
    for _, n in ipairs(sueltas) do pagina.head = node.insert_after(pagina.head, node.tail(pagina.head), n) end
  end}
\AddToHook{shipout/before}{\directlua{sfsubir()}}
\newcommand{\sfdelante}[1]{\latelua{sfaqui()}\hbox attr\sfcapanum=1 to0pt{\latelua{sfponer()}\hbox to0pt{\sfdetras{#1}\hss}\latelua{pdf.print("origin","Q ")}\hss}}
\makeatother`;

/** Pone esas órdenes, tal como son ahora, en los cantorales anteriores. */
export function upgradeLook(tex) {
    const body = tex.indexOf('\n\\begin{document}');
    if (body === -1) return tex;
    let preamble = tex.slice(0, body);
    if (!preamble.includes(LOOK_TEX)) {
        const old = preamble.indexOf('% ---------- otro tamaño de letra');
        if (old !== -1) {
            const end = '\n\\makeatother';
            preamble = preamble.slice(0, old) + LOOK_TEX + preamble.slice(preamble.indexOf(end, old) + end.length);
        } else {
            const bn = preamble.indexOf('\n% [sf:bn]\n');
            const at = bn === -1 ? preamble.length : bn;
            preamble = `${preamble.slice(0, at)}\n${LOOK_TEX}${preamble.slice(at)}`;
        }
    }
    return preamble + tex.slice(body).split('\n').map(upgradeJoints).join('\n');
}

// ---------------------------------------------------------------- lo que ocupa un verso

// Letras de DM Sans según su ancho, en milésimas de su tamaño, a 9 puntos o menos (a más, son algo más estrechas)
const widths = (table) => new Map(Object.entries(table).flatMap(([width, chars]) => Array.from(chars, (c) => [c, Number(width)])));
const NORMAL = widths({
    163: "'", 194: ",", 208: ".·", 210: ":’‘", 223: "`", 226: "l", 236: ";", 238: "I|", 241: "i", 244: "j",
    264: "!¡", 269: " ", 313: "\"", 333: "[]", 342: "1", 361: "f", 367: "“”", 374: "()", 390: "r", 393: "/\\",
    406: "t", 433: "{}", 448: "º", 452: "«»", 477: "z", 485: "*", 489: "ª", 491: "x", 505: "k", 507: "J",
    509: "s", 531: "L", 538: "-7", 539: "F", 544: "v", 546: "?¿", 550: "+<=>~", 551: "a", 557: "y", 558: "Z",
    564: "T", 566: "e", 569: "E", 575: "g", 576: "…", 577: "cu", 578: "n", 581: "Y", 582: "h", 584: "P",
    586: "$S", 589: "2", 590: "K", 597: "o", 598: "3R", 604: "8X", 606: "5B", 614: "4", 621: "dq", 622: "bp",
    624: "69", 629: "^", 631: "_", 654: "U", 656: "0", 664: "D", 665: "A", 666: "–", 670: "V", 685: "H",
    695: "N", 709: "C", 738: "&", 746: "OQ", 762: "G", 776: "#", 788: "w", 824: "%", 825: "M", 870: "—",
    879: "m", 970: "W", 983: "@",
});
const BOLD = widths({
    205: "'", 240: " ", 254: "`", 255: "’‘", 264: ",", 270: ".·", 271: ":", 273: "l", 279: "ij", 283: "I|",
    295: ";", 328: "!¡", 393: "\"", 394: "f", 401: "1", 402: "[]", 409: "()", 431: "/\\", 432: "r", 452: "t",
    453: "“”", 476: "{}", 478: "º", 512: "z", 514: "«»", 521: "*", 523: "ª", 541: "s", 544: "7", 553: "J",
    565: "F", 567: "?L¿", 571: "x", 574: "-", 579: "+<=>k~", 586: "v", 591: "E", 595: "2", 596: "ag", 597: "Z",
    601: "e", 603: "T", 607: "y", 613: "c", 614: "$S", 615: "o", 618: "3", 623: "5P", 625: "nu", 630: "h",
    633: "8", 635: "6", 636: "9", 640: "RY", 645: "B", 650: "dq", 652: "bp", 660: "4", 664: "K", 674: "X",
    678: "0", 684: "U", 687: "D", 690: "^", 695: "–", 698: "_", 704: "…", 710: "V", 712: "A", 724: "H",
    732: "C", 740: "N", 758: "OQ", 785: "G", 791: "&", 826: "#", 849: "w", 875: "M", 916: "—", 934: "m",
    945: "%", 1023: "W", 1028: "@",
});

/** Ancho de un texto en puntos. */
export function textWidth(text, size, isBold = false) {
    const table = isBold ? BOLD : NORMAL;
    const thousandths = Array.from(text.normalize('NFD')).reduce((sum, c) => sum + (/[\p{Mn}\p{Cf}]/u.test(c) ? 0 : table.get(c === '\u00a0' ? ' ' : c) ?? 620), 0);
    return thousandths * size / 1000;
}

// ---------------------------------------------------------------- versos seguidos en una línea

// Donde acaba un verso y sigue el siguiente hay un espacio, más los que pidan los acordes, y un grupo vacío de LaTeX, que
// no ocupa nada: {} si lo ha juntado la canción, {}{} si lo ha pedido el usuario y {}{}{} si además había un hueco en
// medio, que vuelve al separarlos. Los primeros cantorales con versos
// juntos llevaban solo cuatro espacios o más.
const JOINT_RE = / \u00a0*((?:\{\}){1,3})|\u00a0{4,}/;
export const isJoined = (line) => JOINT_RE.test(line);
/** Entre dos versos, que van seguidos (solo mientras se rehace una canción) o que no se junten aunque quepan. */
export const GLUE = '% [sf:glue]';
export const APART = '% [sf:apart]';
const GAP = '\\estrofa';
// De quién es una unión: el número de {} que lleva
const [PAIRED, OWN, OWN_GAP] = [1, 2, 3];
const CHORD_SIZE = 8.3 / 8.7; // la de los acordes, en proporción a la letra
const ROOM = 0.98; // con menos holgura, un redondeo partiría la línea

/** Dónde cae cada acorde sobre su letra: { text: [letras], marks: [{ chord, pos }] }. Cuenta caracteres, no unidades UTF-16. */
export function chordMarks(chords, lyric) {
    const text = Array.from(lyric.trimStart());
    const lead = Array.from(lyric).length - text.length;
    return { text, marks: Array.from(chords.matchAll(/\S+/g), (m) => ({ chord: m[0], pos: Math.max(0, Array.from(chords.slice(0, m.index)).length - lead) })) };
}

/** Un verso del .tex, { bold, italic, segs: [{ chord, tex }] }: su letra en trozos, cada uno con el acorde que lleva encima; o null. */
function readVerse(line) {
    const m = line.match(/^\\l([ct])\{(.*)\}$/);
    if (!m) return null;
    let [, kind, body] = m;
    const strip = (command) => {
        if (!body.startsWith(command) || !body.endsWith('}')) return false;
        body = body.slice(command.length, -1);
        return true;
    };
    const italic = strip('\\textit{');
    const bold = strip('\\textbf{');
    if (kind === 't') return { bold, italic, segs: [{ tex: body }] };
    const group = String.raw`\{((?:\\.|[^{}\\]|\{(?:\\.|[^{}\\]|\{\})*\})*)\}`; // con otro nivel de llaves dentro
    const piece = new RegExp(String.raw`\\ch${group}${group}|\\chpre${group}`, 'y');
    const segs = [];
    while (piece.lastIndex < body.length) {
        const found = piece.exec(body);
        if (!found) return null;
        segs.push(found[3] === undefined ? { chord: found[1], tex: found[2] } : { tex: found[3] });
    }
    return { bold, italic, segs };
}

function verseTex({ bold, italic, segs }) {
    const hasChords = segs.some(({ chord }) => chord !== undefined);
    let body = segs.map(({ chord, tex }) => (chord === undefined ? (hasChords && tex ? `\\chpre{${tex}}` : tex) : `\\ch{${chord}}{${tex}}`)).join('');
    if (bold) body = `\\textbf{${body}}`;
    if (italic) body = `\\textit{${body}}`;
    return `\\l${hasChords ? 'c' : 't'}{${body}}`;
}

const plainTex = (tex) => tex.replace(/\\(?:chord|reserved|paren)font /g, '').replace(/\\text(?:backslash|asciitilde|asciicircum)\{\}|\\([&%$#_{}])|[{}]/g, (_, char) => char || '');

/** Hasta dónde llegan, en puntos, una letra y sus acordes, que si chocan se apartan como en \ch. */
function reach({ segs, bold }, size) {
    let lyric = 0;
    let chords = 0;
    for (const { chord, tex } of segs) {
        if (chord !== undefined) chords = Math.max(chords, lyric) + textWidth(plainTex(chord), size * CHORD_SIZE, true) + size * 0.35;
        lyric += textWidth(plainTex(tex), size, bold);
    }
    return { lyric, chords };
}

const fits = (verse, { size, cols }) => {
    const { lyric, chords } = reach(verse, size);
    return Math.max(lyric, chords - size * 0.35) <= columnWidth(cols) * ROOM;
};

const areAlike = (a, b) => a.bold === b.bold && a.italic === b.italic;

/** Si una línea es de algo insertado entre los versos: imagen, texto, salto, página… */
const isInserted = (line) => /% \[sf:(?!del-)/.test(line);

/** Dos versos en uno, con un solo espacio en medio, o los que hagan falta para que los últimos acordes no pisen a los siguientes. */
function joinTwo(a, b, kind) {
    const { size } = USUAL_LOOK; // las proporciones son las mismas con cualquiera
    const end = reach(a, size);
    const [head] = b.segs;
    const lead = head.chord === undefined ? head.tex : '';
    const needed = b.segs.some(({ chord }) => chord !== undefined) ? (end.chords - end.lyric - textWidth(plainTex(lead), size, a.bold)) / textWidth(' ', size, a.bold) : 0;
    const joint = ` ${'\u00a0'.repeat(Math.max(0, Math.ceil(needed) - 1))}${'{}'.repeat(kind)}`;
    const last = a.segs.at(-1);
    return { ...a, segs: [...a.segs.slice(0, -1), { ...last, tex: last.tex + joint + lead }, ...b.segs.slice(head.chord === undefined ? 1 : 0)] };
}

/** Los versos de una línea: [{ verse, kind }]; kind, cómo está unido con el de delante. */
function splitVerse(verse) {
    const found = [{ verse: { ...verse, segs: [] }, kind: null }];
    for (const { chord, tex } of verse.segs) {
        let rest = tex;
        let own = chord;
        for (let m = rest.match(JOINT_RE); m; m = rest.match(JOINT_RE)) {
            found.at(-1).verse.segs.push({ chord: own, tex: rest.slice(0, m.index) });
            found.push({ verse: { ...verse, segs: [] }, kind: (m[1] || '{}').length / 2 });
            rest = rest.slice(m.index + m[0].length);
            own = undefined;
        }
        if (rest || own !== undefined) found.at(-1).verse.segs.push({ chord: own, tex: rest });
    }
    return found;
}

/** Los versos de splitVerse(), otra vez en una línea. */
const rejoin = ([first, ...rest]) => rest.reduce((all, { verse, kind }) => joinTwo(all, verse, kind), first.verse);

/** Las líneas de una canción con cada verso en la suya. Los que ha juntado el usuario quedan con GLUE en medio, detrás del hueco si lo había. */
export const separateVerses = (lines) => lines.flatMap((line) => {
    const verse = isJoined(line) ? readVerse(line.trim()) : null;
    return verse ? splitVerse(verse).flatMap(({ verse: one, kind }) => [...(kind === OWN_GAP ? [GAP] : []), ...(kind >= OWN ? [GLUE] : []), verseTex(one)]) : [line];
});

/**
 * Pone seguidos los versos de una canción: los que ha juntado el usuario (GLUE) y, con look.join, los demás de dos en dos
 * si caben en la columna y nadie ha dicho que no (APART). Los de estrofas distintas solo los junta el usuario, y nunca
 * los del estribillo con los demás, porque cambia la letra (negrita, cursiva).
 */
export function joinVerses(lines, look) {
    if (!look.join && !lines.some((line) => isJoined(line) || line === GLUE)) return lines;
    const out = [];
    let last = null; // la línea que se está llenando: { verse, order, count }
    let mark = null;
    let above = null; // la línea de antes de un hueco, mientras no se sabe si lo que sigue va unido a ella
    for (const line of separateVerses(lines)) {
        if (line === GLUE || line === APART) {
            mark = line;
            continue;
        }
        const verse = readVerse(line.trim());
        if (isInserted(line)) { // corta la línea, pero las parejas de después siguen siendo las mismas
            if (last && mark === APART) out.push(APART);
            out.push(line);
            [last, mark, above] = [last && { ...last, isCut: true }, null, null];
            continue;
        }
        if (!verse) {
            out.push(line);
            [last, mark, above] = [null, null, line === GAP ? last : null];
            continue;
        }
        if (mark === GLUE && above && areAlike(above.verse, verse)) {
            out.pop(); // el hueco
            last = { verse: joinTwo(above.verse, verse, OWN_GAP), order: 0, count: above.count + 1 };
            out[out.length - 1] = verseTex(last.verse);
            [mark, above] = [null, null];
            continue;
        }
        above = null;
        const follows = last !== null && areAlike(last.verse, verse);
        const order = follows ? last.order + 1 : 0; // las parejas son siempre las mismas: 1-2, 3-4…
        const isOwn = mark === GLUE;
        const joined = follows && !last.isCut && (isOwn || (look.join && mark !== APART && order % 2 === 1 && last.count === 1)) ? joinTwo(last.verse, verse, isOwn ? OWN : PAIRED) : null;
        if (joined && (isOwn || fits(joined, look))) {
            out[out.length - 1] = verseTex(joined);
            last = { verse: joined, order, count: last.count + 1 };
        } else {
            if (follows && mark === APART) out.push(APART);
            out.push(line);
            last = { verse, order, count: 1 };
        }
        mark = null;
    }
    return out;
}

/** Una línea seguida de otra, porque lo pide el usuario, con o sin un hueco entre ellas; null si no son versos de la misma letra. */
export function glueLines(a, b, hasGap = false) {
    const [first, second] = [a, b].map((line) => readVerse(line.trim()));
    if (!first || !second || !areAlike(first, second)) return null;
    // Toda la línea pasa a ser suya: si no, al rehacer la canción se desharían las parejas de dentro
    const own = [first, second].map((verse) => rejoin(splitVerse(verse).map((one) => ({ ...one, kind: Math.max(OWN, one.kind) }))));
    return verseTex(joinTwo(...own, hasGap ? OWN_GAP : OWN));
}

/** Corta una línea por su unión número `n`, contando desde 0: las líneas que quedan, con el hueco en medio si lo había. */
export function cutLine(line, n) {
    const verse = readVerse(line.trim());
    const verses = verse ? splitVerse(verse) : [];
    if (n < 0 || n + 1 >= verses.length) return null;
    return [verseTex(rejoin(verses.slice(0, n + 1))), ...(verses[n + 1].kind === OWN_GAP ? [GAP] : []), verseTex(rejoin(verses.slice(n + 1)))];
}

/** Las uniones de los primeros cantorales, que eran solo espacios, como las de ahora. */
const upgradeJoints = (line) => (/^\\l[ct]\{.*\u00a0{4}(?!\u00a0|\{\})/.test(line) && readVerse(line)
    ? verseTex(splitVerse(readVerse(line)).map(({ verse }) => verse).reduce((all, one) => joinTwo(all, one, PAIRED))) : line);
