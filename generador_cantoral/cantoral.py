#!/usr/bin/env python3
"""
Generador del Cantoral del Grupo San Francisco de Granada.

Lee las canciones (.dat) de la carpeta data/songs del proyecto SF_songs
y genera un cantoral en A5 a dos columnas, con los acordes en color encima
de la letra, numeración continua, índice alfabético e índice por secciones.

Uso:
    python3 cantoral.py RUTA/SF_songs-main [--salida cantoral.tex]
    lualatex cantoral.tex   (dos veces)

Opciones:
    --demo          sustituye la letra por texto de relleno (para pruebas de diseño)
    --sin-otras     no incluye la sección "Otras"
    --titulo TEXTO  título de la portada
    --edicion TEXTO texto bajo el título (p. ej. "Edición 2027")
"""
import argparse
import json
import os
import re
import sys
import unicodedata

# ---------------------------------------------------------------- utilidades

def decode_name(s):
    """'Qu#U00e9_noche' -> 'Qué noche'"""
    s = re.sub(r'#U([0-9a-fA-F]{4})', lambda m: chr(int(m.group(1), 16)), s)
    return s.replace('_', ' ').strip()


def sort_key(title):
    t = unicodedata.normalize('NFD', title)
    t = ''.join(c for c in t if unicodedata.category(c) != 'Mn')
    t = re.sub(r'^[^A-Za-z0-9]+', '', t)
    return t.lower()


TEX_ESC = {
    '\\': r'\textbackslash{}', '&': r'\&', '%': r'\%', '$': r'\$', '#': r'\#',
    '_': r'\_', '{': r'\{', '}': r'\}', '~': r'\textasciitilde{}',
    '^': r'\textasciicircum{}',
}


def esc(s):
    return ''.join(TEX_ESC.get(c, c) for c in s)


# ---------------------------------------------------------------- acordes

ROOT = r'(?:Do|Re|Mi|Fa|Sol|La|Si|do|re|mi|fa|sol|la|si|[A-G])'
CHORD_QUAL = r'(?:m|maj|min|dim|aug|sus|add|M|º|°|\+|-|b|#|\d)*'
SINGLE_CHORD = ROOT + r'[#b]?' + CHORD_QUAL
CHORD_RE = re.compile(
    r'^\(?' + SINGLE_CHORD + r'(?:/' + SINGLE_CHORD + r')?\)?[,.]?$'
)
# palabras que también son acordes; solas no bastan para decidir
AMBIGUOUS = {'la', 'mi', 'si', 'sol', 're', 'do', 'fa', 'A', 'E', 'La', 'Mi',
             'Si', 'Sol', 'Re', 'Do', 'Fa'}
EXTRA_TOKENS = re.compile(
    r'^(\(?x\s?\d+\)?|\(bis\)|\(\*+\)|\*+|[-|/:]+|x\d+|\(?(?:1ª|2ª|1º|2º|vez):?\)?|dim\d*)$',
    re.I,
)
LABEL_RE = re.compile(r'^(Intro|Final|Puente|Solo|Interludio|Outro|Fin)\s*:', re.I)


def is_chord(tok):
    return bool(CHORD_RE.match(tok))


def is_chord_line(line):
    body = LABEL_RE.sub('', line).strip()
    toks = body.split()
    if not toks:
        return False
    chords = [t for t in toks if not EXTRA_TOKENS.match(t)]
    if not chords or not all(is_chord(t) for t in chords):
        return False
    if LABEL_RE.match(line.strip()):
        return True
    # Si todas son palabras ambiguas ("la mi", "Sol") exigimos que la línea
    # tenga mucho espacio, como las líneas de acordes reales.
    if all(t in AMBIGUOUS for t in chords):
        caps = {'La', 'Mi', 'Si', 'Sol', 'Re', 'Do', 'Fa'}
        return (len(chords) == 1 or re.search(r'\S\s{2,}\S', line) is not None
                or all(t in caps for t in chords))
    return True


# ---------------------------------------------------------------- transposición

NOTES_ES_SHARP = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si']
NOTES_ES_LOWER = ['do', 'do#', 're', 're#', 'mi', 'fa', 'fa#', 'sol', 'sol#', 'la', 'la#', 'si']
NOTES_EN_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
NOTE_TO_SEMI = {
    'do': 0, 'do#': 1, 'reb': 1, 're': 2, 're#': 3, 'mib': 3,
    'mi': 4, 'fa': 5, 'fa#': 6, 'solb': 6, 'sol': 7, 'sol#': 8,
    'lab': 8, 'la': 9, 'la#': 10, 'sib': 10, 'si': 11,
    'c': 0, 'c#': 1, 'db': 1, 'd': 2, 'd#': 3, 'eb': 3,
    'e': 4, 'f': 5, 'f#': 6, 'gb': 6, 'g': 7, 'g#': 8,
    'ab': 8, 'a': 9, 'a#': 10, 'bb': 10, 'b': 11,
}
CHORD_PART_RE = re.compile(r'^(\(?)(Do|Re|Mi|Fa|Sol|La|Si|do|re|mi|fa|sol|la|si|[A-G])([#b]?)(.*)$')


def transpose_root(root, acc, shift):
    key = (root + acc).lower()
    if key not in NOTE_TO_SEMI:
        return root + acc
    idx = (NOTE_TO_SEMI[key] + shift) % 12
    if len(root) == 1 and root.isupper():
        return NOTES_EN_SHARP[idx]
    if root[0].islower():
        return NOTES_ES_LOWER[idx]
    return NOTES_ES_SHARP[idx]


def transpose_chord_token(tok, shift):
    if not shift:
        return tok
    if '/' in tok:
        parts = tok.split('/', 1)
        return transpose_chord_token(parts[0], shift) + '/' + transpose_chord_token(parts[1], shift)
    m = CHORD_PART_RE.match(tok)
    if not m:
        return tok
    pre, root, acc, rest = m.groups()
    return pre + transpose_root(root, acc, shift) + rest


def transpose_chord_line(line, shift):
    if not shift:
        return line
    return re.sub(r'\S+', lambda m: transpose_chord_token(m.group(0), shift) if is_chord(m.group(0)) else m.group(0), line)


# ---------------------------------------------------------------- lectura .json / .dat

TAG_RE = re.compile(r'<[^>]+>')


def parse_song(path, incluir_comentarios=False, usar_reducida=True):
    """Devuelve dict con cejilla y lista de bloques.
    Cada línea: ('pair', chordline, lyric, bold, italic) | ('chords', text, bold, italic)
                (si debajo hay más acordes y luego letra, 'chords' añade (chordline, lyric) para alinearlos con ella)
                | ('text', lyric, bold, italic) | ('comment', text) | ('blank',)"""
    capo = None
    base_transpose = 0
    if path.endswith('.json'):
        with open(path, encoding='utf-8') as f:
            data = json.load(f)
        reduced = data.get('reducedContent')
        default_cantoral_ver = data.get('defaultCantoralVersion') or 'reduced'
        if usar_reducida and default_cantoral_ver != 'full' and isinstance(reduced, str) and reduced.strip():
            raw = reduced.replace('\t', '    ')
        else:
            raw = str(data.get('content', '')).replace('\t', '    ')
        capo = data.get('capo') or None
        base_transpose = int(data.get('baseTranspose') or 0)
    else:
        raw = open(path, encoding='utf-8', errors='replace').read().replace('\t', '    ')
        m = re.search(r'<span id="?cejilla-original"?>\s*(\d+)\s*</span>', raw)
        if m:
            capo = int(m.group(1))
            raw = raw.replace(m.group(0), '')
    raw = re.sub(r'<div class="hidden">.*?</div>', '', raw, flags=re.S)

    # Cada elemento: (text, bold, italic, is_comment, force_mode)
    # force_mode: None | 'chords' | 'lyrics'
    lines = []
    bold = False
    italic = False
    in_comment = False
    next_mode = None

    for ln in raw.replace('\r\n', '\n').split('\n'):
        stripped = ln.strip()
        if stripped == '[Estribillo]':
            bold = True
            next_mode = None
            continue
        if stripped == '[FinEstribillo]':
            bold = False
            next_mode = None
            continue
        if stripped == '[Puente]':
            italic = True
            next_mode = None
            continue
        if stripped == '[FinPuente]':
            italic = False
            next_mode = None
            continue
        if stripped == '[Comentario]':
            in_comment = True
            next_mode = None
            continue
        if stripped == '[FinComentario]':
            in_comment = False
            next_mode = None
            continue
        if stripped in ('[Fijo]', '[FinFijo]'):
            next_mode = None
            continue
        if stripped == '[Acordes]':
            next_mode = 'chords'
            continue
        if stripped == '[NoAcordes]':
            next_mode = 'lyrics'
            continue
        if re.match(r'^\[CambioTono\{[+-]?\d+\}\]$', stripped):
            next_mode = None
            continue

        mode = next_mode
        next_mode = None

        if in_comment:
            if incluir_comentarios and stripped:
                lines.append((stripped, False, True, True, 'lyrics'))
            continue

        # compatibilidad con etiquetas HTML antiguas si quedara alguna
        b_here = bold
        if '<strong>' in ln:
            bold = True
            b_here = True
        if '</strong>' in ln:
            bold = False
        ln = ln.replace('<strong>', '').replace('</strong>', '')
        ln = TAG_RE.sub('', ln).rstrip()
        lines.append((ln, b_here, italic, False, mode))

    def line_is_chords(entry):
        ln, _, _, is_comm, mode = entry
        if is_comm:
            return False
        if mode == 'chords':
            return True
        if mode == 'lyrics':
            return False
        return is_chord_line(ln)

    out = []
    i = 0
    while i < len(lines):
        entry = lines[i]
        ln, b, it, is_comm, mode = entry
        if is_comm:
            out.append(('comment', ln))
            i += 1
            continue
        if not ln.strip():
            if out and out[-1][0] != 'blank':
                out.append(('blank',))
            i += 1
            continue
        if line_is_chords(entry):
            chord_ln = transpose_chord_line(ln, base_transpose)
            nxt = lines[i + 1] if i + 1 < len(lines) else None
            if (nxt is not None and not nxt[3] and nxt[0].strip()
                    and not line_is_chords(nxt) and not LABEL_RE.match(ln.strip())):
                out.append(('pair', chord_ln, nxt[0], b or nxt[1], it or nxt[2]))
                i += 2
                continue
            # Varias líneas de acordes sobre la misma letra: todas se alinean con ella
            j = i + 1
            while j < len(lines) and lines[j][0].strip() and line_is_chords(lines[j]):
                j += 1
            over = lines[j] if j > i + 1 and j < len(lines) else None
            # «Mi - Mi6 (**)» es una secuencia para tocar seguida, no acordes colocados sobre sílabas
            secuencia = LABEL_RE.match(ln.strip()) or re.search(r'(^|\s)[-|]+(\s|$)', ln)
            if over and not over[3] and over[0].strip() and not secuencia:
                out.append(('chords', chord_ln.strip(), b or over[1], it or over[2], (chord_ln, over[0])))
            else:
                out.append(('chords', chord_ln.strip(), b, it))
        else:
            out.append(('text', ln, b, it))
        i += 1
    while out and out[0][0] == 'blank':
        out.pop(0)
    while out and out[-1][0] == 'blank':
        out.pop()
    return {'capo': capo, 'lines': out}


# ---------------------------------------------------------------- modo demo

FILL = 'lalalalala'


def mask(text):
    """Sustituye la letra por sílabas 'la' conservando longitudes y signos."""
    # los acordes escritos dentro de la letra (p. ej. "La7/Sol") se respetan
    return re.sub(r'\S+', lambda m: m.group() if (is_chord(m.group()) and m.group() not in AMBIGUOUS)
                  else _mask(m.group()), text)


def _mask(text):
    res = []
    k = 0
    for c in text:
        if c.isalpha():
            ch = FILL[k % 2]
            res.append(ch.upper() if c.isupper() else ch)
            k += 1
        else:
            res.append(c)
            k = 0
    return ''.join(res)


# ---------------------------------------------------------------- LaTeX

def format_reserved_tex(text):
    """Paréntesis en color de letra (\\parenfont); el resto como palabra reservada gris (\\reservedfont)."""
    parts = []
    for m in re.finditer(r'([()])|([^()]+)', text):
        if m.group(1):
            parts.append(r'{\parenfont %s}' % esc(m.group(1)))
        else:
            parts.append(r'{\reservedfont %s}' % esc(m.group(2)))
    return ''.join(parts)


def chord_tex(tok):
    """Formatea un token de línea de acordes: acordes en \\chordfont, paréntesis en \\parenfont, resto en \\reservedfont."""
    m = re.match(r'^(\(*)([^()]*?)(\)*)$', tok)
    if not m:
        return format_reserved_tex(tok)
    pre, core, suf = m.groups()
    out = []
    if pre:
        out.append(r'{\parenfont %s}' % esc(pre))
    if core:
        if is_chord(core) and not EXTRA_TOKENS.match(core) and not LABEL_RE.match(core):
            out.append(r'{\chordfont %s}' % esc(core))
        else:
            out.append(format_reserved_tex(core))
    if suf:
        out.append(r'{\parenfont %s}' % esc(suf))
    return ''.join(out)


def solo_chords_tex(txt):
    return r'\quad '.join(chord_tex(t) for t in txt.split())


def wrap_style(body, bold, italic):
    if bold:
        body = r'\textbf{%s}' % body
    if italic:
        body = r'\textit{%s}' % body
    return body


def chords_over_lyric(chordline, lyric, bold, italic, demo):
    """Acordes de una línea anclados a la letra que tienen debajo."""
    if demo:
        lyric = mask(lyric)
    # posiciones de los acordes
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
    return wrap_style(''.join(parts), bold, italic)


def render_pair(chordline, lyric, bold, italic, demo):
    return r'\lc{%s}' % chords_over_lyric(chordline, lyric, bold, italic, demo)


def render_chords(item, demo):
    """Línea solo de acordes; si va encima de otra con letra, conserva la alineación con esa letra."""
    if len(item) > 4:
        chordline, lyric = item[4]
        return r'\soloacordes{\sobreletra{%s}}' % chords_over_lyric(chordline, lyric, item[2], item[3], demo)
    return r'\soloacordes{%s}' % solo_chords_tex(item[1])


def render_song(num, title, author, song, demo):
    o = []
    capo = r'\capo{%d}' % song['capo'] if song['capo'] else ''
    o.append(r'\cancion{%d}{%s}{%s}{%s}' % (num, esc(title.upper()), esc(author), capo))
    for item in song['lines']:
        kind = item[0]
        if kind == 'blank':
            o.append(r'\estrofa')
        elif kind == 'comment':
            o.append(r'\comentario{%s}' % esc(item[1]))
        elif kind == 'pair':
            o.append(render_pair(item[1], item[2], item[3], item[4], demo))
        elif kind == 'chords':
            o.append(render_chords(item, demo))
        else:
            t = mask(item[1]) if demo else item[1]
            t = esc(t.strip())
            o.append(r'\lt{%s}' % wrap_style(t, item[2], item[3]))
    o.append(r'\fincancion')
    return '\n'.join(o)


PREAMBLE = r"""\documentclass[9pt]{extarticle}
\usepackage[a5paper,top=13mm,bottom=14mm,inner=12mm,outer=10mm,headsep=4mm,footskip=7mm,columnsep=6mm]{geometry}
\usepackage{fontspec}
\setmainfont{FiraSans}[Path=FONTDIR/, Extension=.ttf, UprightFont=*-Regular, BoldFont=*-Bold, ItalicFont=*-Italic, BoldItalicFont=*-BoldItalic, FontFace={sb}{n}{*-SemiBold}, FontFace={l}{n}{*-Light}]
\hyphenpenalty=10000\exhyphenpenalty=10000
\usepackage{xcolor}
\usepackage{multicol}
\usepackage{needspace}
\usepackage{fancyhdr}
\usepackage{graphicx}
\usepackage{tikz}
\usepackage[hidelinks,bookmarksnumbered]{hyperref}

\definecolor{acorde}{HTML}{C0392B}
\definecolor{titulo}{HTML}{A0281C}
\definecolor{gris}{HTML}{7A7A7A}
\definecolor{fondo}{HTML}{F3E9DC}

\setlength{\parindent}{0pt}
\setlength{\parskip}{0pt}
\setlength{\columnseprule}{0.3pt}
\def\columnseprulecolor{\color{gris!40}}
\raggedcolumns
% Si un bloque termina con un salto de columna, multicol reparte mal lo anterior: tras el salto se pone algo vacío
\makeatletter
\AddToHook{env/multicols*/end}{\par\ifdim\pagegoal=\maxdimen\ifvoid\colbreak@box\else\null\fi\fi}
\makeatother
\setlength{\emergencystretch}{3em}

% ---------- acordes
\newcommand{\chordfont}{\normalfont\fontseries{b}\selectfont\footnotesize\color{acorde}}
\newcommand{\reservedfont}{\normalfont\fontseries{sb}\selectfont\footnotesize\color{gris}}
\newcommand{\parenfont}{\normalfont\footnotesize\color{black}}
\newlength{\chordh}\setlength{\chordh}{0.90em}
\newdimen\lyricx
\newdimen\chordx
\newdimen\chshift
\newsavebox{\chbox}\newsavebox{\segbox}
\newcommand{\textoletra}[1]{#1}
\newcommand{\chpre}[1]{%
  \sbox{\segbox}{#1}\global\advance\lyricx by \wd\segbox\textoletra{#1}}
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
  \sbox{\segbox}{#2}\global\advance\lyricx by \wd\segbox\textoletra{#2}}
% línea con acordes
\newcommand{\lc}[1]{\par\hangindent=1.2em\hangafter=1\noindent\rule{0pt}{2.10em}\global\lyricx=0pt\global\chordx=0pt#1\par}
% línea sin acordes
\newcommand{\lt}[1]{\par\hangindent=1.2em\hangafter=1\noindent #1\par}
% línea solo de acordes (intro, final...)
\newcommand{\soloacordes}[1]{\par\noindent\rule{0pt}{1.35em}#1\par}
% acordes anclados a la letra de más abajo, que aquí solo ocupa su ancho
\newcommand{\sobreletra}[1]{\rlap{\let\textoletra\hphantom\chordh=0pt\global\lyricx=0pt\global\chordx=0pt#1}}
% comentario editorial
\newcommand{\comentario}[1]{\par\noindent{\footnotesize\itshape\color{gris} #1}\par}
\newcommand{\estrofa}{\par\vspace{1.15em}}

% ---------- canciones
\newcommand{\capo}[1]{\hfill{\scriptsize\color{gris}Cejilla #1}}
\newcommand{\cancion}[4]{%
  \par\penalty-100\vspace{0.9em}%
  \phantomsection\label{c#1}%
  \pdfbookmark[2]{#1. #2}{bm#1}%
  \vbox{%
    {\noindent\color{titulo}\fontseries{b}\selectfont\small #1.~#2\par}%
    \ifx&#3&\else{\noindent\footnotesize\itshape\color{gris}(#3)\par}\fi
    \ifx&#4&\else{\noindent #4\par}\fi}%
  \nobreak\vskip 0.15em\nobreak}
\newcommand{\fincancion}{\par\vspace{0.4em}{\centering\color{gris!50}\rule{2.2em}{0.4pt}\par}}

% ---------- secciones
\newcommand{\seccionactual}{}
\newcommand{\seccion}[1]{%
  \clearpage
  \renewcommand{\seccionactual}{#1}%
  \pdfbookmark[1]{#1}{sec#1}%
  \phantomsection\label{sec:#1}%
  \begin{tikzpicture}[remember picture,overlay]
    \fill[fondo] (current page.north west) rectangle ([yshift=-30mm]current page.north east);
  \end{tikzpicture}%
  \vspace*{2mm}{\centering\color{titulo}\fontseries{b}\selectfont\LARGE #1\par}\vspace{9mm}}

% ---------- cabecera y pie
\pagestyle{fancy}
\fancyhf{}
\renewcommand{\headrulewidth}{0pt}
\fancyhead[LE]{\scriptsize\color{gris}\MakeUppercase{Cantoral}}
\fancyhead[RO]{\scriptsize\color{gris}\MakeUppercase{\seccionactual}}
\fancyfoot[C]{\small\thepage}

% ---------- índices
\newcommand{\entrada}[2]{\par\noindent\hangindent=1em\hyperref[c#2]{#1\leaders\hbox to 0.6em{\hss.\hss}\hfill\mbox{#2}}\par}
\newcommand{\letra}[1]{\par\vspace{0.5em}{\noindent\color{titulo}\fontseries{b}\selectfont #1\par}\vspace{0.1em}}
"""


def build(root, outfile, demo, sin_otras, titulo, edicion, fontdir,
          secciones=None, presentacion='', incluir_comentarios=False,
          sin_indice_alfabetico=False, sin_indice_secciones=False):
    root = os.path.abspath(root)
    fontdir = os.path.abspath(fontdir)
    songs_dir = os.path.join(root, 'data', 'songs')
    if not os.path.isdir(songs_dir):
        sys.exit('No encuentro %s' % songs_dir)

    sections_cfg_path = os.path.join(root, 'data', 'sections.json')
    sec_meta = []
    if os.path.isfile(sections_cfg_path):
        with open(sections_cfg_path, encoding='utf-8') as f:
            sec_meta = json.load(f).get('sections', [])

    disk_dirs = sorted(d for d in os.listdir(songs_dir) if os.path.isdir(os.path.join(songs_dir, d)))
    seen = set()
    hidden_ids = set()
    ordered_secs = []
    for s in sec_meta:
        if s.get('hidden'):
            hidden_ids.add(s['id'])
            seen.add(s['id'])
            continue
        if s['id'] in disk_dirs:
            ordered_secs.append((s['id'], s['name'], s.get('sort', 'alpha')))
            seen.add(s['id'])
    for d in disk_dirs:
        if d not in seen and d not in hidden_ids:
            ordered_secs.append((d, decode_name(d), 'alpha'))

    allowed_ids = None
    if secciones:
        allowed_ids = set(x.strip() for x in secciones.split(',') if x.strip())

    sections = []  # (nombre, sort_mode, [rutas])
    for d, name, sort_mode in ordered_secs:
        if allowed_ids is not None:
            if d not in allowed_ids:
                continue
        elif sin_otras and name.lower() == 'otras':
            continue
        p = os.path.join(songs_dir, d)
        files = sorted(f for f in os.listdir(p) if f.endswith('.json'))
        if files:
            sections.append((name, sort_mode, [os.path.join(p, f) for f in files]))

    if not sections:
        sys.exit('No hay ninguna canción en las secciones seleccionadas.')

    # numeración y ordenación
    entries = []  # (seccion, num, titulo, autor, ruta)
    num = 0
    for sname, sort_mode, paths in sections:
        items = []
        for p in paths:
            with open(p, encoding='utf-8') as f:
                data = json.load(f)
            t = data.get('title', os.path.basename(p)[:-5])
            a = data.get('author', '')
            order = data.get('order')
            items.append((t, a, order, p))
        if sort_mode == 'order':
            items.sort(key=lambda x: (0 if x[2] is not None else 1, x[2] if x[2] is not None else 0, sort_key(x[0])))
        else:
            items.sort(key=lambda x: sort_key(x[0]))
        for t, a, _, p in items:
            num += 1
            entries.append((sname, num, t, a, p))

    o = [PREAMBLE.replace('FONTDIR', fontdir.replace(os.sep, '/')), r'\begin{document}']
    logo = os.path.join(root, 'images', 'logo_sf.png')
    # portada
    o.append(r'\thispagestyle{empty}\begin{tikzpicture}[remember picture,overlay]'
             r'\fill[fondo] (current page.south west) rectangle (current page.north east);\end{tikzpicture}')
    o.append(r'\vspace*{18mm}\begin{center}')
    if os.path.exists(logo):
        o.append(r'\includegraphics[width=0.38\textwidth]{%s}\\[10mm]' % logo.replace(os.sep, '/'))
    o.append(r'{\color{titulo}\fontseries{b}\selectfont\fontsize{30}{34}\selectfont %s\par}\vspace{4mm}' % esc(titulo))
    o.append(r'{\Large Grupo de San Francisco\\[1mm] de Granada\par}\vspace{14mm}')
    o.append(r'{\large\color{gris} %s\par}' % esc(edicion))
    o.append(r'\vfill{\footnotesize\color{gris} Camino de Ronda 65, 18004, Granada\\ www.gruposanfrancisco.org\par}')
    o.append(r'\end{center}')
    if demo:
        o.append(r'\vspace{4mm}\begin{center}\fcolorbox{acorde}{white}{\parbox{0.85\textwidth}{\centering\footnotesize '
                 r'\textbf{VERSIÓN DE PRUEBA DE DISEÑO.} La letra se ha sustituido por texto de relleno; '
                 r'títulos, autores, acordes, cejillas y estructura son los reales.}}\end{center}')
    # presentación
    pres_txt = presentacion.strip() if presentacion and presentacion.strip() else '[Aquí irá el texto de presentación del nuevo cantoral.]'
    pres_tex = r'\\ '.join(esc(line) for line in pres_txt.splitlines())
    o.append(r'\clearpage\thispagestyle{empty}\vspace*{\fill}{\centering\itshape\color{titulo}\large ¡Señor, hazme instrumento de tu Paz!\par}'
             r'\vspace{8mm}{\centering\small\color{gris}%s\par}\vspace*{\fill}' % pres_tex)

    # índice alfabético
    if not sin_indice_alfabetico:
        o.append(r'\seccion{Índice alfabético}\renewcommand{\seccionactual}{Índice}')
        o.append(r'\begin{multicols}{2}\footnotesize')
        letter = None
        for e in sorted(entries, key=lambda e: sort_key(e[2])):
            L = sort_key(e[2])[:1].upper() or '#'
            if L != letter:
                letter = L
                o.append(r'\letra{%s}' % esc(L))
            o.append(r'\entrada{%s}{%d}' % (esc(e[2]), e[1]))
        o.append(r'\end{multicols}')

    # índice por secciones
    if not sin_indice_secciones:
        o.append(r'\seccion{Índice por secciones}\renewcommand{\seccionactual}{Índice}')
        o.append(r'\begin{multicols}{2}\footnotesize')
        for sname, _, _ in sections:
            o.append(r'\letra{%s}' % esc(sname))
            for e in entries:
                if e[0] == sname:
                    o.append(r'\entrada{%s}{%d}' % (esc(e[2]), e[1]))
        o.append(r'\end{multicols}')

    # canciones
    cur = None
    for sname, n, t, a, p in entries:
        if sname != cur:
            if cur is not None:
                o.append(r'\end{multicols*}')
            cur = sname
            o.append(r'\seccion{%s}' % esc(sname))
            o.append(r'\begin{multicols*}{2}\small')
        o.append(render_song(n, t, a, parse_song(p, incluir_comentarios=incluir_comentarios), demo))
    o.append(r'\end{multicols*}')
    o.append(r'\end{document}')

    with open(outfile, 'w', encoding='utf-8') as f:
        f.write('\n'.join(o))
    print('Generado %s con %d canciones en %d secciones.' % (outfile, len(entries), len(sections)))


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('raiz', help='carpeta SF_songs')
    ap.add_argument('--salida', default='cantoral.tex')
    ap.add_argument('--demo', action='store_true')
    ap.add_argument('--sin-otras', action='store_true')
    ap.add_argument('--secciones', default=None, help='IDs de secciones separados por coma')
    ap.add_argument('--titulo', default='Cantoral')
    ap.add_argument('--edicion', default='Edición 2027')
    ap.add_argument('--presentacion', default='')
    ap.add_argument('--incluir-comentarios', action='store_true')
    ap.add_argument('--sin-indice-alfabetico', action='store_true')
    ap.add_argument('--sin-indice-secciones', action='store_true')
    ap.add_argument('--fuentes', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fuentes'))
    a = ap.parse_args()
    build(
        a.raiz, a.salida, a.demo, a.sin_otras, a.titulo, a.edicion, a.fuentes,
        secciones=a.secciones,
        presentacion=a.presentacion,
        incluir_comentarios=a.incluir_comentarios,
        sin_indice_alfabetico=a.sin_indice_alfabetico,
        sin_indice_secciones=a.sin_indice_secciones,
    )
