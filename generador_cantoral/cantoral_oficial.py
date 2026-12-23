#!/usr/bin/env python3
r"""
Generador del Cantoral Oficial del Grupo San Francisco de Granada.

Diseño limpio estilo SF_songs (A5 a dos columnas, doble cara):
- Bolsa única alfabética de General + Oración, numerada correlativamente,
  con índice de uñero azul en el canto exterior (A-Z).
- Discos (Dios mío y todas mis cosas, Qué noche tan grande, Te llena de vida)
  en secciones separadas respetando el orden definido en cada canción.
- Excluye Hakuna, Otras y secciones ocultas (Test).
- Índice alfabético limpio estilo SF_songs (badges circulares con barra
  horizontal, "N. Título" y número de página real a la derecha).
- Encabezado de canción "N. Título" con el autor alineado exactamente al título
  y "(Cejilla t.X)" en negro normal pegado al margen derecho.
- Estribillos en negrita sin barra lateral ni sangría extra.
- Color de acordes configurable (rojo por defecto).
"""
import argparse
import json
import os
import re
import unicodedata
import subprocess
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from cantoral import (
    LABEL_RE,
    chord_tex,
    esc,
    mask,
    parse_song,
    solo_chords_tex,
    sort_key,
    wrap_style,
)

POOL_SECTION_IDS = ['general', 'oracion']
ALBUM_SECTION_IDS = [
    'dios-mio-y-todas-mis-cosas',
    'que-noche-tan-grande',
    'te-llena-de-vida',
]


def sanitize_hex_color(raw, default='C0392B'):
    s = str(raw or '').strip().lstrip('#').upper()
    return s if re.fullmatch(r'[0-9A-F]{6}', s) else default


def render_pair_official(chordline, lyric, bold, italic, demo):
    if demo:
        lyric = mask(lyric)
    pos = [(m.start(), m.group()) for m in re.finditer(r'\S+', chordline)]
    lead = len(lyric) - len(lyric.lstrip())
    lyric = lyric.lstrip()
    pos = [(max(0, p - lead), c) for p, c in pos]
    parts = []
    first = pos[0][0]
    if first > 0:
        parts.append(r'\chpre{%s}' % esc(lyric[:first]))
    for idx, (p, c) in enumerate(pos):
        end = pos[idx + 1][0] if idx + 1 < len(pos) else None
        seg = lyric[p:end] if p < len(lyric) else ''
        parts.append(r'\ch{%s}{%s}' % (chord_tex(c), esc(seg)))
    body = wrap_style(''.join(parts), bold, italic)
    return r'\lc{%s}' % body


LOWER_ES_WORDS = {
    'a', 'al', 'ante', 'bajo', 'con', 'contra', 'de', 'del', 'desde', 'en',
    'entre', 'hacia', 'hasta', 'para', 'por', 'según', 'sin', 'sobre', 'tras',
    'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas',
    'y', 'e', 'o', 'u', 'ni', 'mi', 'mis', 'tu', 'tus', 'su', 'sus', 'tan', 'que',
}


def title_case_es(text):
    words = str(text or '').split()
    out = []
    for i, w in enumerate(words):
        m = re.match(r'^([^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]*)(.*)$', w)
        pre, rest = m.group(1), m.group(2)
        lw = rest.lower()
        core = re.sub(r'[^a-záéíóúüñ]+$', '', lw)
        if i == 0 or core not in LOWER_ES_WORDS:
            out.append(pre + (lw[:1].upper() + lw[1:] if lw else ''))
        else:
            out.append(pre + lw)
    return ' '.join(out)


LAYOUT_OP_TEX = {
    'blank': r'\par\vspace*{1.05em} % [sf:blank]',
    'colbreak': r'\columnbreak % [sf:colbreak]',
    'pagebreak': r'\end{multicols*}\clearpage\begin{multicols*}{2}\fontsize{8.7}{9.9}\selectfont % [sf:pagebreak]',
}


def normalize_hint(text):
    s = unicodedata.normalize('NFD', str(text or '').lower())
    s = ''.join(ch for ch in s if unicodedata.category(ch) != 'Mn')
    s = re.sub(r'[^a-z0-9]+', ' ', s).strip()
    return s[-28:] if len(s) > 28 else s


# Imagen a dos columnas (129 mm): reserva su alto en la columna donde está y se extiende sobre la otra.
# Al componer la página se mira en qué columna ha caído; si es la derecha, se desplaza 67,5 mm (191.339 bp) a la izquierda.
# Deben coincidir con WIDE_BEFORE y WIDE_AFTER de admin/cantoral-editor.js
WIDE_BEFORE = (
    r'\latelua{pdf.print("origin","q 1 0 0 1 "..(pdf.getpos()>tex.dimen.paperwidth/2 and -191.339 or 0).." 0 cm ")}'
    r'\hbox to0pt{\hbox to129mm{\hss'
)
WIDE_AFTER = r'\hss}\hss}\latelua{pdf.print("origin","Q ")}\hss'


def image_op_tex(op):
    """Línea LaTeX de una imagen insertada. Debe coincidir con buildImageLine() de admin/cantoral-editor.js."""
    name = str(op.get('file', ''))
    if op.get('type') != 'image' or not re.fullmatch(r'[A-Za-z0-9_-]+\.(?:png|jpe?g)', name):
        return None
    try:
        w, h = float(op['w']), float(op['h'])
    except (KeyError, TypeError, ValueError):
        return None
    lock = 0 if op.get('lock') is False else 1
    graphic = r'\includegraphics[width=%.2fmm,height=%.2fmm]{imagenes/%s}' % (w, h, name)
    crop_tag = ''
    crop = op.get('crop')
    if crop:
        try:
            left, top, right, bottom = (float(v) for v in crop)
        except (TypeError, ValueError):
            return None
        if min(left, top, right, bottom) < 0 or left + right >= 1 or top + bottom >= 1:
            return None
        # w y h son lo que se ve; la imagen completa va detrás de un recorte
        full_w, full_h = w / (1 - left - right), h / (1 - top - bottom)
        graphic = (
            r'\begin{tikzpicture}\clip(0,0)rectangle(%.2fmm,%.2fmm);'
            r'\node[anchor=south west,inner sep=0pt,outer sep=0pt]at(%.2fmm,%.2fmm)'
            r'{\includegraphics[width=%.2fmm,height=%.2fmm]{imagenes/%s}};\end{tikzpicture}'
        ) % (w, h, 0 - left * full_w, 0 - bottom * full_h, full_w, full_h, name)
        crop_tag = '|%.4f,%.4f,%.4f,%.4f' % (left, top, right, bottom)
    before, after, wide_tag = r'\hss', r'\hss', ''
    if op.get('wide'):
        before, after, wide_tag = WIDE_BEFORE, WIDE_AFTER, '|2col'
    return (
        r'\par\nointerlineskip\noindent\vbox{\kern1.2mm\hbox to\linewidth{' + before + graphic + after
        + r'}\kern1.2mm}\par % [sf:image:' + '%s|%.2f|%.2f|%d%s%s]' % (name, w, h, lock, crop_tag, wide_tag)
    )


def op_tex(op):
    if not isinstance(op, dict):
        return LAYOUT_OP_TEX.get(op)
    if op.get('type') == 'blank':
        # Línea en blanco con alto propio. Debe coincidir con buildBlankLine() de admin/cantoral-editor.js
        try:
            h = '%.2f' % float(op['h'])
        except (KeyError, TypeError, ValueError):
            return None
        return r'\par\vspace*{%smm} %% [sf:blank:%s]' % (h, h)
    return image_op_tex(op)


def emit_layout_ops(o, ops):
    count = 0
    for op in (ops or []):
        tex_line = op_tex(op)
        if tex_line:
            o.append(tex_line)
            count += 1
    return count


def context_hint(hints, i):
    """Huella de una línea vecina; las separaciones de estrofa cuentan todas igual (su número cambia al editar)."""
    if i < 0 or i >= len(hints):
        return '^' if i < 0 else '$'
    return re.sub(r'^estrofa \d+$', 'estrofa', hints[i])


def find_edit_target(ed, hints):
    """Índice de la línea tras la que va un ajuste, aunque la letra haya cambiado desde que se guardó.

    Puntúa cada línea por su texto y el de sus vecinas; en caso de empate (estribillos repetidos)
    conserva la misma repetición si sigue habiendo las mismas, y si no la más cercana a la posición original.
    """
    if not hints:
        return None
    want_hint = normalize_hint(ed.get('textHint', ''))
    want_idx = ed.get('afterIdx')
    if not isinstance(want_idx, int):
        want_idx = 0
    is_estrofa = re.fullmatch(r'estrofa \d+', want_hint) is not None
    has_context = 'prevHint' in ed and 'nextHint' in ed

    scores = []
    for i, h in enumerate(hints):
        score = 0
        if want_hint and h == want_hint:
            score += 1 if (is_estrofa and has_context) else 8
        if has_context and (not is_estrofa or h.startswith('estrofa ')):
            score += 3 if context_hint(hints, i - 1) == ed['prevHint'] else 0
            score += 3 if context_hint(hints, i + 1) == ed['nextHint'] else 0
        scores.append(score)

    best = max(scores)
    if best == 0:
        return max(0, min(want_idx, len(hints) - 1))
    candidates = [i for i, s in enumerate(scores) if s == best]
    same_hint = [i for i, h in enumerate(hints) if h == want_hint]
    same_ctx = [
        i for i in range(len(hints))
        if context_hint(hints, i - 1) == ed.get('prevHint') and context_hint(hints, i + 1) == ed.get('nextHint')
    ]
    for same, occ, total in (
        (same_hint, ed.get('occ'), ed.get('occTotal')),
        (same_ctx, ed.get('ctxOcc'), ed.get('ctxTotal')),
    ):
        if isinstance(occ, int) and total == len(same) and 0 <= occ < len(same) and same[occ] in candidates:
            return same[occ]
    return min(candidates, key=lambda i: abs(i - want_idx))


def render_song_official(uid, display_num, title, author, song, demo, slug='', layout_entry=None, stats=None):
    o = []
    le = layout_entry if isinstance(layout_entry, dict) else {}
    applied = 0

    if le.get('beforeSong'):
        applied += emit_layout_ops(o, le['beforeSong'])

    if slug:
        o.append(f'% [sf:song:{slug}]')

    capo_str = '(Cejilla t.%d)' % song['capo'] if song['capo'] else ''
    o.append(r'\cancion{%d}{%s}{%s}{%s}{%s}' % (
        uid,
        esc(str(display_num)),
        esc(title),
        esc(author),
        esc(capo_str),
    ))

    if le.get('afterTitle'):
        applied += emit_layout_ops(o, le['afterTitle'])

    # Precalcular líneas renderizables y sus huellas (textHint) para anclar ediciones internas con precisión
    rendered_items = []
    estrofa_counter = 0
    for item in song['lines']:
        kind = item[0]
        if kind == 'blank':
            tex_ln = r'\estrofa'
            hint = f'estrofa {estrofa_counter}'
            e_idx = estrofa_counter
            estrofa_counter += 1
        elif kind == 'comment':
            tex_ln = r'\comentario{%s}' % esc(item[1])
            hint = normalize_hint(item[1])
            e_idx = None
        elif kind == 'pair':
            tex_ln = render_pair_official(item[1], item[2], item[3], item[4], demo)
            hint = normalize_hint(item[2])
            e_idx = None
        elif kind == 'chords':
            tex_ln = r'\soloacordes{%s}' % solo_chords_tex(item[1])
            hint = normalize_hint(item[1])
            e_idx = None
        else:
            t = mask(item[1]) if demo else item[1]
            tex_ln = r'\lt{%s}' % wrap_style(esc(t.strip()), item[2], item[3])
            hint = normalize_hint(item[1])
            e_idx = None
        rendered_items.append((kind, tex_ln, hint, e_idx))

    removed_estrofas = set(le.get('removedEstrofas') or [])

    # Emparejar cada edición interna con la línea que le corresponde en la letra actual
    hints = [h for _, _, h, _ in rendered_items]
    edits_by_idx = {}
    for ed in (le.get('edits') or []):
        ops = ed.get('ops') or []
        if not ops:
            continue
        target_idx = find_edit_target(ed, hints)
        if target_idx is not None:
            edits_by_idx.setdefault(target_idx, []).extend(ops)

    for idx, (kind, tex_ln, _, e_idx) in enumerate(rendered_items):
        if kind == 'blank' and e_idx in removed_estrofas:
            o.append('% [sf:del-estrofa]')
            applied += 1
        else:
            o.append(tex_ln)
        if idx in edits_by_idx:
            applied += emit_layout_ops(o, edits_by_idx[idx])

    if le.get('removedSongEnd'):
        o.append(r'\par % [sf:del-fincancion]')
        applied += 1
    else:
        o.append(r'\fincancion')

    if le.get('afterSong'):
        applied += emit_layout_ops(o, le['afterSong'])

    if stats is not None:
        stats['applied'] += applied
    return '\n'.join(o)


PREAMBLE_OFFICIAL = r"""\documentclass[9pt,twoside]{extarticle}
\usepackage[a5paper,top=13mm,bottom=14mm,inner=10mm,outer=9mm,headsep=4mm,footskip=7mm,columnsep=6mm]{geometry}
\usepackage{fontspec}
FONTSETUP
\hyphenpenalty=10000\exhyphenpenalty=10000
\usepackage{xcolor}
\usepackage{multicol}
\usepackage{needspace}
\usepackage{fancyhdr}
\usepackage{graphicx}
\usepackage{tikz}
\usepackage[hidelinks,bookmarksnumbered]{hyperref}

% Paleta SF_songs (estilo moderno basado en la app)
\definecolor{navy}{HTML}{1E2D3D}
\definecolor{ink}{HTML}{263038}
\definecolor{gris}{HTML}{7A8694}
\definecolor{numidx}{HTML}{3A4B5C}
\definecolor{linea}{HTML}{C6D6E6}
\definecolor{sfblue}{HTML}{AEC4DB}
\definecolor{sfcoral}{HTML}{E99469}
\definecolor{sfpeach}{HTML}{F2B476}
\definecolor{sfgold}{HTML}{ECD189}
\definecolor{acorde}{HTML}{CHORDCOLOR}

\color{ink}
\setlength{\parindent}{0pt}
\setlength{\parskip}{0pt}
\setlength{\columnseprule}{0pt}
\raggedcolumns
\setlength{\emergencystretch}{3em}

% ---------- acordes y letra (letra continua; si dos acordes chocan, el siguiente se desplaza a la derecha)
\newcommand{\chordfont}{\normalfont\fontseries{b}\selectfont\fontsize{8.3}{9.5}\selectfont\color{acorde}}
\newcommand{\reservedfont}{\normalfont\fontseries{sb}\selectfont\fontsize{8.3}{9.5}\selectfont\color{gris}}
\newcommand{\parenfont}{\normalfont\fontsize{8.3}{9.5}\selectfont\color{ink}}
\newlength{\chordh}\setlength{\chordh}{1.00em}
\newdimen\lyricx
\newdimen\chordx
\newdimen\chshift
\newsavebox{\chbox}\newsavebox{\segbox}
\newcommand{\chpre}[1]{%
  \sbox{\segbox}{#1}\global\advance\lyricx by \wd\segbox#1}
\newcommand{\ch}[2]{%
  \sbox{\chbox}{#1\hspace{0.35em}}%
  \ifdim\chordx>\lyricx
    \chshift=\dimexpr\chordx-\lyricx\relax
    \global\advance\chordx by \wd\chbox
  \else
    \chshift=0pt
    \global\chordx=\dimexpr\lyricx+\wd\chbox\relax
  \fi
  \rlap{\hspace*{\chshift}\raisebox{\chordh}{#1}}%
  \sbox{\segbox}{#2}\global\advance\lyricx by \wd\segbox#2}
% línea con acordes (interlineado 100% uniforme independiente de descendentes/acentos)
\newcommand{\lc}[1]{\par\nointerlineskip\hangindent=1em\hangafter=1\noindent\rule[-0.30em]{0pt}{2.06em}\global\lyricx=0pt\global\chordx=0pt#1\par}
% línea sin acordes
\newcommand{\lt}[1]{\par\nointerlineskip\hangindent=1em\hangafter=1\noindent\rule[-0.28em]{0pt}{1.02em}#1\par}
% línea solo de acordes (intro, final...)
\newcommand{\soloacordes}[1]{\par\nointerlineskip\noindent\rule[-0.25em]{0pt}{1.35em}#1\par}
% comentario editorial
\newcommand{\comentario}[1]{\par\nointerlineskip\noindent\rule[-0.25em]{0pt}{1.05em}{\footnotesize\itshape\color{gris}#1}\par}
\newcommand{\estrofa}{\par\vspace{1.05em}}

% ---------- encabezado de canción: número alineado con la letra, título ExtraBold y autor alineado al inicio del título
% Args: #1=uid único (label/bookmark), #2=número visible, #3=título, #4=autor, #5=cejilla
\newlength{\songnumw}
\newcommand{\songtitlefont}{\fontseries{eb}\selectfont\fontsize{10.2}{12}\selectfont\color{navy}}
\newcommand{\songnumfont}{\fontseries{eb}\selectfont\fontsize{10.2}{12}\selectfont\color{navy}}
\newcommand{\cancion}[5]{%
  \par\penalty-100\vspace{1.55em}%
  \phantomsection\label{c#1}%
  \pdfbookmark[2]{#2. #3}{bm#1}%
  \settowidth{\songnumw}{\songnumfont #2.\hspace{1.2mm}}%
  \vbox{%
    {\noindent\hangindent=\songnumw\hangafter=1{\songnumfont #2.\hspace{1.2mm}}{\songtitlefont #3}\par}%
    \if\relax\detokenize{#4#5}\relax\else
      \nointerlineskip\vspace{1.8pt}%
      {\noindent\hspace*{\songnumw}%
        \parbox[t]{\dimexpr\linewidth-\songnumw\relax}{%
          \footnotesize%
          \if\relax\detokenize{#4}\relax\else{\color{gris}\textit{#4}}\fi
          \if\relax\detokenize{#5}\relax\else\hfill\mbox{\normalfont\footnotesize\color{ink}#5}\fi
        }\par}%
    \fi}%
  \nobreak\vskip 0.58em\nobreak}
\newcommand{\fincancion}{\par\vspace{0.75em}}

% ---------- secciones (Índice y Discos)
\newcommand{\seccionactual}{}
\newcommand{\cabeceraindice}[1]{%
  \clearpage
  \renewcommand{\seccionactual}{#1}%
  \pdfbookmark[1]{#1}{sec#1}%
  \phantomsection\label{sec:#1}%
  \vspace*{1mm}%
  {\noindent\color{navy}\fontseries{b}\selectfont\huge #1\par}%
  \vspace{5mm}}

\newcommand{\cabeceraseccion}[1]{%
  \clearpage
  \renewcommand{\seccionactual}{#1}%
  \pdfbookmark[1]{#1}{sec#1}%
  \phantomsection\label{sec:#1}%
  \vspace*{1mm}%
  {\noindent\color{navy}\fontseries{b}\selectfont\LARGE #1\par}%
  \vspace{2mm}%
  {\noindent\color{sfblue}\rule{26mm}{1.8pt}\par}%
  \vspace{5mm}}

\newcommand{\cabeceradiscoimg}[2]{%
  \clearpage
  \thispagestyle{discostart}%
  \renewcommand{\seccionactual}{#1}%
  \pdfbookmark[1]{#1}{sec#1}%
  \phantomsection\label{sec:#1}%
  \begin{tikzpicture}[remember picture,overlay]
    % Banner azul SF liso a ancho completo
    \fill[sfblue] (current page.north west) rectangle ([yshift=-36mm]current page.north east);
    % Portada cuadrada completa a la izquierda (ocupando casi todo el alto del banner)
    \begin{scope}
      \clip[rounded corners=3.5pt] ([xshift=15.5mm,yshift=-4mm]current page.north west)
        rectangle ([xshift=43.5mm,yshift=-32mm]current page.north west);
      \node[anchor=center,inner sep=0pt] at ([xshift=29.5mm,yshift=-18mm]current page.north west)
        {\includegraphics[width=28mm,height=28mm,keepaspectratio]{#2}};
    \end{scope}
    \draw[white,line width=0.8pt,rounded corners=3.5pt] ([xshift=15.5mm,yshift=-4mm]current page.north west)
      rectangle ([xshift=43.5mm,yshift=-32mm]current page.north west);
    % Título del disco a la derecha de la portada
    \node[anchor=west,align=left,text width=86mm,text=navy]
      at ([xshift=48.5mm,yshift=-18mm]current page.north west) {%
        {\fontseries{sb}\selectfont\fontsize{7.5}{9}\selectfont\color{navy!70}\MakeUppercase{Disco \textperiodcentered\ Grupo San Francisco}\par}\vspace{1.2mm}%
        {\fontseries{eb}\selectfont\fontsize{19}{22}\selectfont\color{navy}#1\par}%
      };
  \end{tikzpicture}%
  \vspace*{25mm}}

% ---------- índice de uñero (thumb index) en el canto exterior para la bolsa alfabética
\newif\ifthumbactive
\thumbactivefalse
\newcommand{\thumbletter}{}
\newcommand{\thumby}{18}
\newcommand{\setthumb}[2]{\gdef\thumbletter{#1}\gdef\thumby{#2}}

\newcommand{\drawthumbright}{%
  \ifthumbactive
    \begin{tikzpicture}[remember picture,overlay]
      \fill[sfblue] ([xshift=-5.6mm,yshift=-\thumby mm]current page.north east)
        [rounded corners=2.2pt] -- ([xshift=-5.6mm,yshift=-\thumby mm-7.0mm]current page.north east)
        [sharp corners] -- ([yshift=-\thumby mm-7.0mm]current page.north east)
        -- ([yshift=-\thumby mm]current page.north east) -- cycle;
      \node[text=navy,font=\fontseries{b}\selectfont\scriptsize]
        at ([xshift=-2.8mm,yshift=-\thumby mm-3.5mm]current page.north east) {\thumbletter};
    \end{tikzpicture}%
  \fi}

\newcommand{\drawthumbleft}{%
  \ifthumbactive
    \begin{tikzpicture}[remember picture,overlay]
      \fill[sfblue] ([yshift=-\thumby mm]current page.north west)
        -- ([yshift=-\thumby mm-7.0mm]current page.north west)
        [rounded corners=2.2pt] -- ([xshift=5.6mm,yshift=-\thumby mm-7.0mm]current page.north west)
        -- ([xshift=5.6mm,yshift=-\thumby mm]current page.north west)
        [sharp corners] -- cycle;
      \node[text=navy,font=\fontseries{b}\selectfont\scriptsize]
        at ([xshift=2.8mm,yshift=-\thumby mm-3.5mm]current page.north west) {\thumbletter};
    \end{tikzpicture}%
  \fi}

% ---------- cabecera y pie
\pagestyle{fancy}
\fancyhf{}
\renewcommand{\headrulewidth}{0pt}
\fancyhead[LE]{\drawthumbleft{\scriptsize\color{gris}Cantoral Grupo San Francisco Granada}}
\fancyhead[RO]{\drawthumbright{\scriptsize\color{gris}\seccionactual}}
\fancyfoot[C]{\footnotesize\color{navy}\thepage}

\fancypagestyle{discostart}{%
  \fancyhf{}%
  \renewcommand{\headrulewidth}{0pt}%
  \fancyfoot[C]{\footnotesize\color{navy}\thepage}%
}

% ---------- índice estilo SF_songs (badge circular azul + barra horizontal + "N. Título ... pág")
\newcommand{\letra}[1]{%
  \par\needspace{5\baselineskip}\vspace{0.85em}%
  \noindent\begin{tikzpicture}
    \node[circle,fill=sfblue,text=navy,font=\fontseries{b}\selectfont\footnotesize,minimum size=5.6mm,inner sep=0pt] (c) at (2.8mm,0) {#1};
    \draw[linea,line width=0.9pt] (8.2mm,0) -- (\linewidth,0);
  \end{tikzpicture}\par\vspace{0.3em}}

\newcommand{\subseccionindice}[1]{%
  \par\needspace{5\baselineskip}\vspace{0.85em}%
  {\noindent\color{navy}\fontseries{b}\selectfont\small #1\par}%
  \vspace{0.18em}{\noindent\color{linea}\rule{\linewidth}{0.85pt}\par}\vspace{0.3em}}

\newlength{\idxnumcolw}
\newlength{\idxpagew}
\setlength{\idxnumcolw}{8.5mm}
\setlength{\idxpagew}{8mm}
\newcommand{\entrada}[3]{%
  \par\nointerlineskip\vspace{2.6pt}\noindent\hyperref[c#1]{%
    \parbox[c]{\dimexpr\linewidth-\idxpagew\relax}{%
      \raggedright\hangindent=\idxnumcolw\hangafter=1%
      \strut\makebox[\idxnumcolw][r]{\color{ink}#2.\hspace{1.4mm}}{\color{ink}#3}\strut%
    }%
    \parbox[c]{\idxpagew}{%
      \raggedleft\fontseries{sb}\selectfont\color{numidx}\pageref{c#1}%
    }%
  }\par}

\newcommand{\entradadisco}[2]{%
  \par\nointerlineskip\vspace{3pt}\noindent\hyperref[sec:#1]{%
    \parbox[c]{\dimexpr\linewidth-\idxpagew\relax}{%
      \raggedright\strut{\fontseries{sb}\selectfont\color{navy}#2}\strut%
    }%
    \parbox[c]{\idxpagew}{%
      \raggedleft\fontseries{sb}\selectfont\color{numidx}\pageref{sec:#1}%
    }%
  }\par}
"""


def load_section_names(root):
    cfg_path = os.path.join(root, 'data', 'sections.json')
    names = {}
    if os.path.isfile(cfg_path):
        with open(cfg_path, encoding='utf-8') as f:
            for s in json.load(f).get('sections', []):
                names[s['id']] = s['name']
    return names


def read_songs_from_dir(songs_dir, sec_id):
    p = os.path.join(songs_dir, sec_id)
    if not os.path.isdir(p):
        return []
    items = []
    for fn in sorted(os.listdir(p)):
        if not fn.endswith('.json'):
            continue
        full = os.path.join(p, fn)
        with open(full, encoding='utf-8') as f:
            data = json.load(f)
        title = data.get('title', fn[:-5])
        author = data.get('author', '')
        order = data.get('order')
        items.append((title, author, order, full))
    return items


def chord_sheets(root, config):
    """Hojas de acordes del final: {'block': [...], 'index': [...]}. Las compone scripts/hojas-acordes.mjs,
    que comparte código con el editor de cantorales y dibuja los diagramas de data/chords.json."""
    if not config:
        return {'block': [], 'index': []}
    script = os.path.join(root, 'scripts', 'hojas-acordes.mjs')
    try:
        res = subprocess.run([os.environ.get('SF_NODE', 'node'), script, json.dumps(config)],
                             capture_output=True, text=True, encoding='utf-8', timeout=30)
    except (OSError, subprocess.TimeoutExpired) as exc:
        sys.exit(f'No se han podido crear las hojas de acordes: {exc}')
    if res.returncode != 0:
        sys.exit(f'No se han podido crear las hojas de acordes: {res.stderr.strip()}')
    return json.loads(res.stdout)


def build_official(root, outfile, demo, titulo, edicion, fontdir,
                   presentacion='', incluir_comentarios=True,
                   incluir_indice=True, color_acordes='C0392B', layout_path='', acordes=None):
    root = os.path.abspath(root)
    fontdir = os.path.abspath(fontdir)
    chord_hex = sanitize_hex_color(color_acordes, default='C0392B')
    songs_dir = os.path.join(root, 'data', 'songs')

    # Cargar capa de maquetación (.layout.json) si existe
    layout_songs = {}
    layout_chords = None
    resolved_layout = layout_path
    if not resolved_layout:
        cand = os.path.splitext(outfile)[0] + '.layout.json'
        if os.path.isfile(cand):
            resolved_layout = cand
    if resolved_layout and os.path.isfile(resolved_layout):
        try:
            with open(resolved_layout, encoding='utf-8') as lf:
                layout = json.load(lf)
            layout_songs = layout.get('songs', {})
            layout_chords = layout.get('chords')
        except Exception as exc:
            print(f'Aviso: no se pudo leer {resolved_layout}: {exc}')
    layout_stats = {'applied': 0}
    seen_slugs = set()
    if not os.path.isdir(songs_dir):
        sys.exit('No encuentro %s' % songs_dir)

    # Hojas de acordes: las pedidas (acordes = JSON, 'null' para ninguna) o, si no se dice nada, las de la maquetación
    sheets = chord_sheets(root, json.loads(acordes) if acordes else layout_chords)

    sec_names = load_section_names(root)

    # 1. Bolsa única alfabética: General + Oración
    pool_raw = []
    for sec_id in POOL_SECTION_IDS:
        pool_raw.extend(read_songs_from_dir(songs_dir, sec_id))
    pool_raw.sort(key=lambda x: sort_key(x[0]))

    # 2. Discos en secciones separadas con orden propio
    albums = []  # (sec_id, album_name, [(title, author, order, path), ...])
    for sec_id in ALBUM_SECTION_IDS:
        items = read_songs_from_dir(songs_dir, sec_id)
        if not items:
            continue
        items.sort(key=lambda x: (0 if x[2] is not None else 1, x[2] if x[2] is not None else 0, sort_key(x[0])))
        albums.append((sec_id, sec_names.get(sec_id, sec_id.replace('_', ' ')), items))

    # Numeración: bolsa alfabética 1..N; cada disco se resetea desde 1 (en el índice salen como "D.1", "D.2"...).
    # Cada canción lleva además un uid único (1..total) para \label/\pageref sin colisiones.
    pool_entries = []   # (uid, display_num, idx_label, title, author, path)
    album_entries = []  # (sec_id, album_name_titlecase, [(uid, display_num, idx_label, title, author, path), ...])
    uid = 0
    for idx_p, (t, a, _, p) in enumerate(pool_raw, start=1):
        uid += 1
        pool_entries.append((uid, str(idx_p), str(idx_p), t, a, p))

    for sec_id, alb_name, items in albums:
        alb_title = title_case_es(alb_name)
        alb_list = []
        for idx_a, (t, a, order, p) in enumerate(items, start=1):
            uid += 1
            display_num = int(order) if order is not None else idx_a
            alb_list.append((uid, str(display_num), 'D.%d' % display_num, t, a, p))
        album_entries.append((sec_id, alb_title, alb_list))

    all_entries = list(pool_entries)
    for _, _, alb_list in album_entries:
        all_entries.extend(alb_list)

    if not all_entries:
        sys.exit('No se encontraron canciones para el cantoral oficial.')

    # Calcular posiciones verticales (mm) de los uñeros según las letras presentes en la bolsa
    pool_letters = []
    for _, _, _, t, _, _ in pool_entries:
        L = sort_key(t)[:1].upper() or '#'
        if L not in pool_letters:
            pool_letters.append(L)

    top_y = 16.0
    bottom_y = 188.0  # A5 alto = 210mm, altura uñero = 7.2mm
    step_y = (bottom_y - top_y) / max(1, len(pool_letters) - 1) if len(pool_letters) > 1 else 0.0
    letter_y = {L: round(top_y + idx * step_y, 2) for idx, L in enumerate(pool_letters)}

    # Tipografía: DM Sans (idéntica a la referencia) si está disponible, con respaldo a FiraSans
    dm_sans_path = os.path.join(fontdir, 'DMSans.ttf')
    if os.path.isfile(dm_sans_path):
        dm_dir = fontdir.replace(os.sep, '/') + '/'
        font_setup = (
            r'\setmainfont{DMSans.ttf}['
            r'Path=' + dm_dir + r', '
            r'Renderer=HarfBuzz, '
            r'UprightFont=DMSans.ttf, '
            r'BoldFont=DMSans.ttf, '
            r'ItalicFont=DMSans.ttf, '
            r'BoldItalicFont=DMSans.ttf, '
            r'UprightFeatures={RawAxis={wght=400}}, '
            r'BoldFeatures={RawAxis={wght=700}}, '
            r'ItalicFeatures={RawAxis={wght=400},FakeSlant=0.16}, '
            r'BoldItalicFeatures={RawAxis={wght=700},FakeSlant=0.16}, '
            r'FontFace={sb}{n}{Font=DMSans.ttf,RawAxis={wght=600}}, '
            r'FontFace={eb}{n}{Font=DMSans.ttf,RawAxis={wght=850}}, '
            r'FontFace={l}{n}{Font=DMSans.ttf,RawAxis={wght=300}}'
            r']'
        )
    else:
        font_setup = (
            r'\setmainfont{FiraSans}[Path=' + fontdir.replace(os.sep, '/') + r'/, Extension=.ttf, '
            r'UprightFont=*-Regular, BoldFont=*-Bold, ItalicFont=*-Italic, BoldItalicFont=*-BoldItalic, '
            r'FontFace={sb}{n}{*-SemiBold}, FontFace={eb}{n}{*-Bold}, FontFace={l}{n}{*-Light}]'
        )

    preamble = (
        PREAMBLE_OFFICIAL
        .replace('FONTSETUP', font_setup)
        .replace('CHORDCOLOR', chord_hex)
    )
    o = [preamble, r'\begin{document}']
    logo = os.path.join(root, 'images', 'logo_sf.png')

    # ---------------- PORTADA (geometría radial estilo referencia con paleta SF_songs) ----------------
    o.append(r"""\thispagestyle{empty}
\begin{tikzpicture}[remember picture,overlay]
  % Fondo blanco limpio
  \fill[white] (current page.south west) rectangle (current page.north east);

  % --- ABANICO GEOMÉTRICO SUPERIOR ---
  % Vértice principal superior-izquierda: (52mm, -48mm)
  \coordinate (T1) at ([xshift=52mm,yshift=-48mm]current page.north west);
  % Vértice secundario lateral izquierdo: (17mm, -46mm)
  \coordinate (T2) at ([xshift=17mm,yshift=-46mm]current page.north west);

  % Gran cuña lateral izquierda bajando por el borde
  \fill[sfcoral]
    ([xshift=0mm,yshift=-14mm]current page.north west)
    -- (T2)
    -- ([xshift=0mm,yshift=-88mm]current page.north west) -- cycle;

  % Triángulos superiores desde T2
  \fill[navy]
    (current page.north west)
    -- ([xshift=17mm,yshift=0mm]current page.north west)
    -- (T2)
    -- ([xshift=0mm,yshift=-14mm]current page.north west) -- cycle;

  \fill[sfcoral]
    ([xshift=17mm,yshift=0mm]current page.north west)
    -- ([xshift=34mm,yshift=0mm]current page.north west)
    -- (T2) -- cycle;

  % Rayos superiores convergiendo en T1
  \fill[navy]
    ([xshift=29mm,yshift=-13mm]current page.north west)
    -- (T1)
    -- ([xshift=25mm,yshift=-22mm]current page.north west) -- cycle;

  \fill[sfpeach]
    ([xshift=34mm,yshift=0mm]current page.north west)
    -- ([xshift=52mm,yshift=0mm]current page.north west)
    -- (T1) -- cycle;

  \fill[navy]
    ([xshift=52mm,yshift=0mm]current page.north west)
    -- ([xshift=62mm,yshift=0mm]current page.north west)
    -- (T1) -- cycle;

  \fill[sfcoral]
    ([xshift=62mm,yshift=0mm]current page.north west)
    -- ([xshift=88mm,yshift=0mm]current page.north west)
    -- (T1) -- cycle;

  \fill[sfblue]
    ([xshift=88mm,yshift=0mm]current page.north west)
    -- ([xshift=102mm,yshift=0mm]current page.north west)
    -- (T1) -- cycle;

  % Cuña aguda superior derecha
  \fill[navy]
    ([xshift=86mm,yshift=-15mm]current page.north west)
    -- ([xshift=148mm,yshift=0mm]current page.north west)
    -- ([xshift=148mm,yshift=-13mm]current page.north west) -- cycle;

  \fill[sfblue!60]
    ([xshift=102mm,yshift=0mm]current page.north west)
    -- ([xshift=148mm,yshift=0mm]current page.north west)
    -- ([xshift=86mm,yshift=-15mm]current page.north west) -- cycle;

  % --- RAYOS RADIALES INFERIORES ---
  % Vértice inferior descentrado a la derecha: (98mm, 54mm) desde south west
  \coordinate (B1) at ([xshift=98mm,yshift=54mm]current page.south west);

  \fill[navy]
    (B1) -- ([xshift=0mm,yshift=36mm]current page.south west)
    -- ([xshift=0mm,yshift=31mm]current page.south west) -- cycle;

  \fill[sfcoral]
    (B1) -- ([xshift=0mm,yshift=31mm]current page.south west)
    -- ([xshift=0mm,yshift=26mm]current page.south west) -- cycle;

  \fill[navy]
    (B1) -- ([xshift=0mm,yshift=26mm]current page.south west)
    -- ([xshift=0mm,yshift=8mm]current page.south west) -- cycle;

  % Hueco blanco entre y=8mm y y=0mm / x=16mm
  \fill[sfblue]
    (B1) -- ([xshift=16mm,yshift=0mm]current page.south west)
    -- ([xshift=52mm,yshift=0mm]current page.south west) -- cycle;

  \fill[sfpeach]
    (B1) -- ([xshift=52mm,yshift=0mm]current page.south west)
    -- ([xshift=63mm,yshift=0mm]current page.south west) -- cycle;

  \fill[navy]
    (B1) -- ([xshift=63mm,yshift=0mm]current page.south west)
    -- ([xshift=94mm,yshift=0mm]current page.south west) -- cycle;

  % Hueco blanco entre x=94mm y x=106mm
  \fill[navy]
    (B1) -- ([xshift=106mm,yshift=0mm]current page.south west)
    -- ([xshift=115mm,yshift=0mm]current page.south west) -- cycle;

  % Hueco blanco entre x=115mm y x=132mm
  \fill[sfcoral]
    (B1) -- ([xshift=132mm,yshift=0mm]current page.south west)
    -- ([xshift=148mm,yshift=0mm]current page.south west)
    -- ([xshift=148mm,yshift=10mm]current page.south west) -- cycle;

  \fill[navy]
    (B1) -- ([xshift=148mm,yshift=10mm]current page.south west)
    -- ([xshift=148mm,yshift=22mm]current page.south west) -- cycle;

  \fill[sfgold]
    (B1) -- ([xshift=148mm,yshift=22mm]current page.south west)
    -- ([xshift=148mm,yshift=26mm]current page.south west) -- cycle;
\end{tikzpicture}""")

    cover_logo = os.path.join(SCRIPT_DIR, 'portadas', 'logo_portada.png')
    if not os.path.exists(cover_logo):
        cover_logo = logo

    o.append(r'\vspace*{42mm}\begin{center}')
    if os.path.exists(cover_logo):
        o.append(
            r'\begin{tikzpicture}'
            r'\fill[sfblue] (0,0) circle (23mm);'
            r'\begin{scope}\clip (0,0) circle (22.5mm);'
            r'\node[anchor=center,inner sep=0pt] at (0,0) {\includegraphics[width=34mm]{%s}};'
            r'\end{scope}'
            r'\end{tikzpicture}\\[8mm]' % cover_logo.replace(os.sep, '/')
        )
    else:
        o.append(r'\vspace*{44mm}')

    o.append(
        r'{\color{navy}\fontseries{eb}\selectfont\fontsize{33}{37}\selectfont'
        r'\addfontfeature{LetterSpace=10}\MakeUppercase{%s}\par}\vspace{3.5mm}' % esc(titulo)
    )
    o.append(
        r'{\color{navy}\fontseries{sb}\selectfont\fontsize{11}{14}\selectfont'
        r'\addfontfeature{LetterSpace=14}GRUPO SAN FRANCISCO\par}\vspace{1.8mm}'
    )
    o.append(
        r'{\color{gris}\fontsize{9.5}{12}\selectfont'
        r'\addfontfeature{LetterSpace=26}GRANADA\par}'
    )
    if demo:
        o.append(r'\vspace{8mm}\begin{center}\fcolorbox{acorde}{white}{\parbox{0.82\textwidth}{\centering\footnotesize '
                 r'\textbf{VERSIÓN DE PRUEBA DE DISEÑO.} La letra se ha sustituido por texto de relleno; '
                 r'títulos, autores, acordes, cejillas y estructura son los reales.}}\end{center}')
    o.append(r'\end{center}')

    # ---------------- PÁGINA 2: PRESENTACIÓN Y DATOS DE EDICIÓN ----------------
    pres_txt = presentacion.strip() if presentacion and presentacion.strip() else '¡Señor, hazme instrumento de tu Paz!'
    pres_tex = r'\\ '.join(esc(line) for line in pres_txt.splitlines())
    edicion_tex = (
        r'{\fontseries{sb}\selectfont\color{navy}%s\par}\vspace{1.5mm}' % esc(edicion)
        if edicion else ''
    )
    o.append(
        r'\clearpage\thispagestyle{empty}'
        r'\vspace*{\fill}'
        r'{\centering\color{sfblue}\rule{18mm}{1.4pt}\par}\vspace{6mm}'
        r'{\centering\itshape\color{navy}\large %s\par}'
        r'\vspace{6mm}{\centering\color{sfblue}\rule{18mm}{1.4pt}\par}'
        r'\vspace*{\fill}'
        r'\begin{center}'
        r'%s'
        r'{\footnotesize\color{gris}Grupo San Francisco \textperiodcentered\ Camino de Ronda 65, 18004, Granada\\'
        r'www.gruposanfrancisco.org\par}'
        r'\end{center}\vspace*{4mm}' % (pres_tex, edicion_tex)
    )

    # ---------------- ÍNDICE ALFABÉTICO UNIFICADO (BOLSA + DISCOS) ----------------
    if incluir_indice:
        o.append(r'\cabeceraindice{Índice}')
        o.append(r'\setlength{\columnsep}{9mm}')
        o.append(r'\begin{multicols}{2}\fontsize{8.2}{10.5}\selectfont')
        letter = None
        for u, _, idx_lbl, t, _, _ in sorted(all_entries, key=lambda e: sort_key(e[3])):
            L = sort_key(t)[:1].upper() or '#'
            if L != letter:
                letter = L
                o.append(r'\letra{%s}' % esc(L))
            o.append(r'\entrada{%d}{%s}{%s}' % (u, esc(idx_lbl), esc(t)))
        if album_entries:
            o.append(r'\subseccionindice{Discos}')
            for _, alb_name, _ in album_entries:
                o.append(r'\entradadisco{%s}{%s}' % (esc(alb_name), esc(alb_name)))
        o.extend(sheets['index'])
        o.append(r'\end{multicols}')
        o.append(r'\setlength{\columnsep}{6mm}')

    # ---------------- CANCIONES: BOLSA ÚNICA ALFABÉTICA (CON UÑERO AZUL) ----------------
    first_L = pool_letters[0] if pool_letters else 'A'
    o.append(r'\clearpage\renewcommand{\seccionactual}{}')
    o.append(r'\pdfbookmark[1]{Canciones}{secCanciones}')
    o.append(r'\setthumb{%s}{%.2f}\thumbactivetrue' % (esc(first_L), letter_y.get(first_L, top_y)))
    o.append(r'\begin{multicols*}{2}\fontsize{8.7}{9.9}\selectfont')
    cur_L = first_L
    for u, n, _, t, a, p in pool_entries:
        L = sort_key(t)[:1].upper() or '#'
        if L != cur_L:
            cur_L = L
            o.append(r'\setthumb{%s}{%.2f}' % (esc(L), letter_y.get(L, top_y)))
        slug = os.path.splitext(os.path.basename(p))[0]
        seen_slugs.add(slug)
        o.append(render_song_official(
            u, n, t, a, parse_song(p, incluir_comentarios=incluir_comentarios), demo,
            slug=slug, layout_entry=layout_songs.get(slug), stats=layout_stats,
        ))
    o.append(r'\end{multicols*}')
    o.append(r'\clearpage\thumbactivefalse')

    # ---------------- DISCOS EN SECCIONES SEPARADAS (SIN UÑERO) ----------------
    covers_dir = os.path.join(SCRIPT_DIR, 'portadas')
    for sec_id, alb_name, alb_list in album_entries:
        cover_path = None
        for ext in ('.jpg', '.jpeg', '.png'):
            cand = os.path.join(covers_dir, sec_id + ext)
            if os.path.isfile(cand):
                cover_path = cand.replace(os.sep, '/')
                break
        if cover_path:
            o.append(r'\cabeceradiscoimg{%s}{%s}' % (esc(alb_name), cover_path))
        else:
            o.append(r'\cabeceraseccion{%s}' % esc(alb_name))
        o.append(r'\begin{multicols*}{2}\fontsize{8.7}{9.9}\selectfont')
        for u, n, _, t, a, p in alb_list:
            slug = os.path.splitext(os.path.basename(p))[0]
            seen_slugs.add(slug)
            o.append(render_song_official(
                u, n, t, a, parse_song(p, incluir_comentarios=incluir_comentarios), demo,
                slug=slug, layout_entry=layout_songs.get(slug), stats=layout_stats,
            ))
        o.append(r'\end{multicols*}')

    o.extend(sheets['block'])
    o.append(r'\end{document}')

    with open(outfile, 'w', encoding='utf-8') as f:
        f.write('\n'.join(o))
    extra = ''
    if layout_stats['applied'] > 0:
        extra = f' · {layout_stats["applied"]} ajustes de maquetación reaplicados'
    orphans = [s for s in layout_songs.keys() if s not in seen_slugs]
    if orphans:
        shown = ', '.join(orphans[:4]) + ('…' if len(orphans) > 4 else '')
        extra += f' · AVISO: ajustes no aplicados de {len(orphans)} canciones que ya no existen o han cambiado de título/autor ({shown})'
    print(
        'Generado Cantoral Oficial %s con %d canciones (%d en bolsa alfabética + %d en %d discos, acordes #%s)%s.'
        % (outfile, len(all_entries), len(pool_entries), len(all_entries) - len(pool_entries), len(album_entries), chord_hex, extra)
    )


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('raiz', help='carpeta SF_songs')
    ap.add_argument('--salida', default='cantoral_oficial.tex')
    ap.add_argument('--demo', action='store_true')
    ap.add_argument('--titulo', default='Cantoral')
    ap.add_argument('--edicion', default='Edición 2027')
    ap.add_argument('--presentacion', default='')
    ap.add_argument('--color-acordes', default='C0392B', help='Color hex de los acordes (ej. C0392B)')
    ap.add_argument('--incluir-comentarios', action='store_true')
    ap.add_argument('--sin-indice', action='store_true')
    ap.add_argument('--layout', default='', help='Ruta al archivo .layout.json con ajustes de maquetación')
    ap.add_argument('--acordes', default='', help='Hojas de acordes finales en JSON: {"v": ["M", "m"], "x": ["G_B|G_B_1"]}; null = ninguna')
    ap.add_argument('--fuentes', default=os.path.join(SCRIPT_DIR, 'fuentes'))
    a = ap.parse_args()
    build_official(
        a.raiz, a.salida, a.demo, a.titulo, a.edicion, a.fuentes,
        presentacion=a.presentacion,
        incluir_comentarios=True,
        incluir_indice=not a.sin_indice,
        color_acordes=a.color_acordes,
        layout_path=a.layout,
        acordes=a.acordes,
    )
