#!/usr/bin/env python3
"""
Lectura de las canciones (data/songs/**/*.json) y su traducción a LaTeX: acordes, letra y marcas.
Lo usa cantoral_oficial.py, que es quien compone los cantorales.
"""
import json
import re
import unicodedata

# ---------------------------------------------------------------- utilidades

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
