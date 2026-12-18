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
    sort_key,
    wrap_style,
)

POOL_SECTION_IDS = ['General', 'Oración']
ALBUM_SECTION_IDS = [
    'Dios_mío_y_todas_mis_cosas',
    'Qué_noche_tan_grande',
    'Te_llena_de_vida',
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


def render_song_official(num, title, author, song, demo):
    o = []
    capo_str = '(Cejilla t.%d)' % song['capo'] if song['capo'] else ''
    o.append(r'\cancion{%d}{%s}{%s}{%s}' % (
        num,
        esc(title),
        esc(author),
        esc(capo_str),
    ))
    for item in song['lines']:
        kind = item[0]
        if kind == 'blank':
            o.append(r'\estrofa')
        elif kind == 'comment':
            o.append(r'\comentario{%s}' % esc(item[1]))
        elif kind == 'pair':
            o.append(render_pair_official(item[1], item[2], item[3], item[4], demo))
        elif kind == 'chords':
            txt = item[1]
            m = LABEL_RE.match(txt)
            if m:
                o.append(r'\soloacordes{\textit{%s}%s}' % (esc(m.group(0)), esc(txt[m.end():])))
            else:
                o.append(r'\soloacordes{%s}' % r'\quad '.join(esc(t) for t in txt.split()))
        else:
            t = mask(item[1]) if demo else item[1]
            t = esc(t.strip())
            o.append(r'\lt{%s}' % wrap_style(t, item[2], item[3]))
    o.append(r'\fincancion')
    return '\n'.join(o)


PREAMBLE_OFFICIAL = r"""\documentclass[9pt,twoside]{extarticle}
\usepackage[a5paper,top=13mm,bottom=14mm,inner=12mm,outer=13mm,headsep=4mm,footskip=7mm,columnsep=7mm]{geometry}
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
\newcommand{\chordfont}{\normalfont\fontseries{sb}\selectfont\footnotesize\color{acorde}}
\newlength{\chordh}\setlength{\chordh}{1.08em}
\newdimen\lyricx
\newdimen\chordx
\newdimen\chshift
\newsavebox{\chbox}\newsavebox{\segbox}
\newcommand{\chpre}[1]{%
  \sbox{\segbox}{#1}\global\advance\lyricx by \wd\segbox#1}
\newcommand{\ch}[2]{%
  \sbox{\chbox}{\chordfont #1\hspace{0.35em}}%
  \ifdim\chordx>\lyricx
    \chshift=\dimexpr\chordx-\lyricx\relax
    \global\advance\chordx by \wd\chbox
  \else
    \chshift=0pt
    \global\chordx=\dimexpr\lyricx+\wd\chbox\relax
  \fi
  \rlap{\hspace*{\chshift}\raisebox{\chordh}{\chordfont #1}}%
  \sbox{\segbox}{#2}\global\advance\lyricx by \wd\segbox#2}
% línea con acordes
\newcommand{\lc}[1]{\par\hangindent=1em\hangafter=1\noindent\rule{0pt}{1.95em}\global\lyricx=0pt\global\chordx=0pt#1\par}
% línea sin acordes
\newcommand{\lt}[1]{\par\hangindent=1em\hangafter=1\noindent #1\par}
% línea solo de acordes (intro, final...)
\newcommand{\soloacordes}[1]{\par\noindent\rule{0pt}{1.3em}{\chordfont #1}\par}
% comentario editorial
\newcommand{\comentario}[1]{\par\noindent{\footnotesize\itshape\color{gris}#1}\par}
\newcommand{\estrofa}{\par\vspace{0.55em}}

% ---------- encabezado de canción: "N. Título" con autor pegado debajo (alineado al título) y "(Cejilla t.X)" en negro a la derecha
\newlength{\songnumw}
\newcommand{\songtitlefont}{\fontseries{b}\selectfont\normalsize\color{navy}}
\newcommand{\cancion}[4]{%
  \par\needspace{7\baselineskip}\vspace{0.95em}%
  \phantomsection\label{c#1}%
  \pdfbookmark[2]{#1. #2}{bm#1}%
  \settowidth{\songnumw}{\songtitlefont #1.~}%
  {\noindent\hangindent=\songnumw\hangafter=1\songtitlefont #1.~#2\par}%
  \if\relax\detokenize{#3#4}\relax\else
    \nointerlineskip\vspace{1.8pt}%
    {\noindent\hspace*{\songnumw}%
      \parbox[t]{\dimexpr\linewidth-\songnumw\relax}{%
        \footnotesize%
        \if\relax\detokenize{#3}\relax\else{\color{gris}\textit{#3}}\fi
        \if\relax\detokenize{#4}\relax\else\hfill\mbox{\normalfont\footnotesize\color{ink}#4}\fi
      }\par}%
  \fi
  \vspace{0.22em}}
\newcommand{\fincancion}{\par\vspace{0.45em}}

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

% ---------- índice de uñero (thumb index) en el canto exterior para la bolsa alfabética
\newif\ifthumbactive
\thumbactivefalse
\newcommand{\thumbletter}{}
\newcommand{\thumby}{18}
\newcommand{\setthumb}[2]{\gdef\thumbletter{#1}\gdef\thumby{#2}}

\newcommand{\drawthumbright}{%
  \ifthumbactive
    \begin{tikzpicture}[remember picture,overlay]
      \fill[sfblue] ([xshift=-8.2mm,yshift=-\thumby mm]current page.north east)
        [rounded corners=2.6pt] -- ([xshift=-8.2mm,yshift=-\thumby mm-7.2mm]current page.north east)
        [sharp corners] -- ([yshift=-\thumby mm-7.2mm]current page.north east)
        -- ([yshift=-\thumby mm]current page.north east) -- cycle;
      \node[text=navy,font=\fontseries{b}\selectfont\footnotesize]
        at ([xshift=-4.1mm,yshift=-\thumby mm-3.6mm]current page.north east) {\thumbletter};
    \end{tikzpicture}%
  \fi}

\newcommand{\drawthumbleft}{%
  \ifthumbactive
    \begin{tikzpicture}[remember picture,overlay]
      \fill[sfblue] ([yshift=-\thumby mm]current page.north west)
        -- ([yshift=-\thumby mm-7.2mm]current page.north west)
        [rounded corners=2.6pt] -- ([xshift=8.2mm,yshift=-\thumby mm-7.2mm]current page.north west)
        -- ([xshift=8.2mm,yshift=-\thumby mm]current page.north west)
        [sharp corners] -- cycle;
      \node[text=navy,font=\fontseries{b}\selectfont\footnotesize]
        at ([xshift=4.1mm,yshift=-\thumby mm-3.6mm]current page.north west) {\thumbletter};
    \end{tikzpicture}%
  \fi}

% ---------- cabecera y pie
\pagestyle{fancy}
\fancyhf{}
\renewcommand{\headrulewidth}{0pt}
\fancyhead[LE]{\drawthumbleft{\scriptsize\color{gris}\MakeUppercase{Cantoral}}}
\fancyhead[RO]{\drawthumbright{\scriptsize\color{gris}\MakeUppercase{\seccionactual}}}
\fancyfoot[C]{\footnotesize\color{navy}\thepage}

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
\setlength{\idxnumcolw}{6.8mm}
\setlength{\idxpagew}{8mm}
\newcommand{\entrada}[2]{%
  \par\nointerlineskip\vspace{2.6pt}\noindent\hyperref[c#1]{%
    \parbox[c]{\dimexpr\linewidth-\idxpagew\relax}{%
      \raggedright\hangindent=\idxnumcolw\hangafter=1%
      \strut\makebox[\idxnumcolw][r]{\color{ink}#1.\hspace{1.4mm}}{\color{ink}#2}\strut%
    }%
    \parbox[c]{\idxpagew}{%
      \raggedleft\fontseries{sb}\selectfont\color{numidx}\pageref{c#1}%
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


def build_official(root, outfile, demo, titulo, edicion, fontdir,
                   presentacion='', incluir_comentarios=False,
                   incluir_indice=True, color_acordes='C0392B'):
    root = os.path.abspath(root)
    fontdir = os.path.abspath(fontdir)
    chord_hex = sanitize_hex_color(color_acordes, default='C0392B')
    songs_dir = os.path.join(root, 'data', 'songs')
    if not os.path.isdir(songs_dir):
        sys.exit('No encuentro %s' % songs_dir)

    sec_names = load_section_names(root)

    # 1. Bolsa única alfabética: General + Oración
    pool_raw = []
    for sec_id in POOL_SECTION_IDS:
        pool_raw.extend(read_songs_from_dir(songs_dir, sec_id))
    pool_raw.sort(key=lambda x: sort_key(x[0]))

    # 2. Discos en secciones separadas con orden propio
    albums = []  # (album_name, [(title, author, order, path), ...])
    for sec_id in ALBUM_SECTION_IDS:
        items = read_songs_from_dir(songs_dir, sec_id)
        if not items:
            continue
        items.sort(key=lambda x: (0 if x[2] is not None else 1, x[2] if x[2] is not None else 0, sort_key(x[0])))
        albums.append((sec_names.get(sec_id, sec_id.replace('_', ' ')), items))

    # Numeración continua: primero bolsa alfabética (1..N), luego cada disco (N+1..)
    pool_entries = []  # (num, title, author, path)
    album_entries = []  # (album_name, [(num, title, author, path), ...])
    num = 0
    for t, a, _, p in pool_raw:
        num += 1
        pool_entries.append((num, t, a, p))

    for alb_name, items in albums:
        alb_list = []
        for t, a, _, p in items:
            num += 1
            alb_list.append((num, t, a, p))
        album_entries.append((alb_name, alb_list))

    all_entries = list(pool_entries)
    for _, alb_list in album_entries:
        all_entries.extend(alb_list)

    if not all_entries:
        sys.exit('No se encontraron canciones para el cantoral oficial.')

    # Calcular posiciones verticales (mm) de los uñeros según las letras presentes en la bolsa
    pool_letters = []
    for _, t, _, _ in pool_entries:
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
            r'FontFace={l}{n}{Font=DMSans.ttf,RawAxis={wght=300}}'
            r']'
        )
    else:
        font_setup = (
            r'\setmainfont{FiraSans}[Path=' + fontdir.replace(os.sep, '/') + r'/, Extension=.ttf, '
            r'UprightFont=*-Regular, BoldFont=*-Bold, ItalicFont=*-Italic, BoldItalicFont=*-BoldItalic, '
            r'FontFace={sb}{n}{*-SemiBold}, FontFace={l}{n}{*-Light}]'
        )

    preamble = (
        PREAMBLE_OFFICIAL
        .replace('FONTSETUP', font_setup)
        .replace('CHORDCOLOR', chord_hex)
    )
    o = [preamble, r'\begin{document}']
    logo = os.path.join(root, 'images', 'logo_sf.png')

    # ---------------- PORTADA (estilo moderno SF_songs) ----------------
    o.append(r"""\thispagestyle{empty}
\begin{tikzpicture}[remember picture,overlay]
  % Fondo limpio con franja superior azul y acentos geométricos SF_songs
  \fill[sfblue!22] (current page.north west) rectangle ([yshift=-68mm]current page.north east);
  \fill[sfblue] ([yshift=-68mm]current page.north west) rectangle ([yshift=-70.2mm]current page.north east);
  \fill[sfcoral] ([xshift=0mm,yshift=-70.2mm]current page.north west) rectangle ([xshift=48mm,yshift=-72mm]current page.north west);
  \fill[sfpeach] ([xshift=48mm,yshift=-70.2mm]current page.north west) rectangle ([xshift=96mm,yshift=-72mm]current page.north west);
  \fill[sfgold] ([xshift=96mm,yshift=-70.2mm]current page.north west) rectangle ([yshift=-72mm]current page.north east);
  % Detalle inferior minimalista
  \fill[sfblue!30] (current page.south west) rectangle ([yshift=14mm]current page.south east);
\end{tikzpicture}""")

    o.append(r'\vspace*{10mm}\begin{center}')
    if os.path.exists(logo):
        o.append(
            r'\begin{tikzpicture}'
            r'\node[fill=sfblue,rounded corners=14pt,inner sep=10pt]'
            r'{\includegraphics[width=32mm]{%s}};'
            r'\end{tikzpicture}\\[18mm]' % logo.replace(os.sep, '/')
        )
    else:
        o.append(r'\vspace*{34mm}')

    o.append(r'{\color{navy}\fontseries{b}\selectfont\fontsize{32}{36}\selectfont %s\par}\vspace{4mm}' % esc(titulo))
    o.append(r'{\color{ink}\Large Grupo San Francisco\par}\vspace{1.5mm}')
    o.append(r'{\color{gris}\normalsize Granada\par}\vspace{12mm}')
    if edicion:
        o.append(
            r'\begin{tikzpicture}'
            r'\node[draw=sfblue,line width=1.1pt,rounded corners=10pt,inner xsep=12pt,inner ysep=5pt,text=navy,font=\fontseries{sb}\selectfont\normalsize]{%s};'
            r'\end{tikzpicture}\par' % esc(edicion)
        )
    if demo:
        o.append(r'\vspace{6mm}\begin{center}\fcolorbox{acorde}{white}{\parbox{0.85\textwidth}{\centering\footnotesize '
                 r'\textbf{VERSIÓN DE PRUEBA DE DISEÑO.} La letra se ha sustituido por texto de relleno; '
                 r'títulos, autores, acordes, cejillas y estructura son los reales.}}\end{center}')
    o.append(r'\vfill{\footnotesize\color{navy} Camino de Ronda 65, 18004, Granada \quad$\cdot$\quad www.gruposanfrancisco.org\par}\vspace*{1mm}')
    o.append(r'\end{center}')

    # ---------------- PRESENTACIÓN ----------------
    pres_txt = presentacion.strip() if presentacion and presentacion.strip() else '¡Señor, hazme instrumento de tu Paz!'
    pres_tex = r'\\ '.join(esc(line) for line in pres_txt.splitlines())
    o.append(
        r'\clearpage\thispagestyle{empty}\vspace*{\fill}'
        r'{\centering\color{sfblue}\rule{18mm}{1.4pt}\par}\vspace{6mm}'
        r'{\centering\itshape\color{navy}\large %s\par}'
        r'\vspace{6mm}{\centering\color{sfblue}\rule{18mm}{1.4pt}\par}'
        r'\vspace*{\fill}' % pres_tex
    )

    # ---------------- ÍNDICE ALFABÉTICO UNIFICADO (BOLSA + DISCOS) ----------------
    if incluir_indice:
        o.append(r'\cabeceraindice{Índice}')
        o.append(r'\setlength{\columnsep}{9mm}')
        o.append(r'\begin{multicols}{2}\fontsize{8.2}{10.5}\selectfont')
        letter = None
        for n, t, _, _ in sorted(all_entries, key=lambda e: sort_key(e[1])):
            L = sort_key(t)[:1].upper() or '#'
            if L != letter:
                letter = L
                o.append(r'\letra{%s}' % esc(L))
            o.append(r'\entrada{%d}{%s}' % (n, esc(t)))
        o.append(r'\end{multicols}')
        o.append(r'\setlength{\columnsep}{7mm}')

    # ---------------- CANCIONES: BOLSA ÚNICA ALFABÉTICA (CON UÑERO AZUL) ----------------
    first_L = pool_letters[0] if pool_letters else 'A'
    o.append(r'\clearpage\renewcommand{\seccionactual}{Canciones}')
    o.append(r'\pdfbookmark[1]{Canciones}{secCanciones}')
    o.append(r'\setthumb{%s}{%.2f}\thumbactivetrue' % (esc(first_L), letter_y.get(first_L, top_y)))
    o.append(r'\begin{multicols}{2}\small')
    cur_L = first_L
    for n, t, a, p in pool_entries:
        L = sort_key(t)[:1].upper() or '#'
        if L != cur_L:
            cur_L = L
            o.append(r'\setthumb{%s}{%.2f}' % (esc(L), letter_y.get(L, top_y)))
        o.append(render_song_official(n, t, a, parse_song(p, incluir_comentarios=incluir_comentarios), demo))
    o.append(r'\end{multicols}')
    o.append(r'\clearpage\thumbactivefalse')

    # ---------------- DISCOS EN SECCIONES SEPARADAS (SIN UÑERO) ----------------
    for alb_name, alb_list in album_entries:
        o.append(r'\cabeceraseccion{%s}' % esc(alb_name))
        o.append(r'\begin{multicols}{2}\small')
        for n, t, a, p in alb_list:
            o.append(render_song_official(n, t, a, parse_song(p, incluir_comentarios=incluir_comentarios), demo))
        o.append(r'\end{multicols}')

    o.append(r'\end{document}')

    with open(outfile, 'w', encoding='utf-8') as f:
        f.write('\n'.join(o))
    print(
        'Generado Cantoral Oficial %s con %d canciones (%d en bolsa alfabética + %d en %d discos, acordes #%s).'
        % (outfile, len(all_entries), len(pool_entries), len(all_entries) - len(pool_entries), len(album_entries), chord_hex)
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
    ap.add_argument('--fuentes', default=os.path.join(SCRIPT_DIR, 'fuentes'))
    a = ap.parse_args()
    build_official(
        a.raiz, a.salida, a.demo, a.titulo, a.edicion, a.fuentes,
        presentacion=a.presentacion,
        incluir_comentarios=a.incluir_comentarios,
        incluir_indice=not a.sin_indice,
        color_acordes=a.color_acordes,
    )
