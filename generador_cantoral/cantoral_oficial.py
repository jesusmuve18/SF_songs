#!/usr/bin/env python3
r"""
Generador de los cantorales del Grupo San Francisco de Granada.

Diseño limpio estilo SF_songs (A5 a dos columnas, doble cara). El libro se compone de apartados
(--estructura): cada uno reúne secciones enteras o canciones sueltas, en orden alfabético, en el del
disco o en uno elegido a mano. Sin --estructura sale el Cantoral Oficial:
- Bolsa única alfabética de General + Oración, numerada correlativamente, con índice de uñero azul en
  el canto exterior (A-Z).
- Discos en apartados propios, con su portada y el orden definido en cada canción.

Índice alfabético único con el número de página, y encabezado de canción "N. Título" con el autor
alineado al título y "(Cejilla t.X)" pegado al margen derecho.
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
    esc,
    mask,
    parse_song,
    render_chords,
    render_pair,
    sort_key,
    wrap_style,
)

# Estructura del Cantoral Oficial. Debe coincidir con OFFICIAL_BLOCKS de admin/estructura-cantoral.mjs
OFFICIAL_BOOK = {
    'blocks': [
        {'name': '', 'sections': ['general', 'oracion'], 'sort': 'alpha'},
        {'sections': ['dios-mio-y-todas-mis-cosas'], 'sort': 'order', 'disc': True},
        {'sections': ['que-noche-tan-grande'], 'sort': 'order', 'disc': True},
        {'sections': ['te-llena-de-vida'], 'sort': 'order', 'disc': True},
    ],
}


# Título de cada índice. Deben coincidir con los de admin/estructura-cantoral.mjs
INDEX_TITLE = 'Índice'
FIRST_LINES_TITLE = 'Índice de comienzo de canción'


def sanitize_hex_color(raw, default='C0392B'):
    s = str(raw or '').strip().lstrip('#').upper()
    return s if re.fullmatch(r'[0-9A-F]{6}', s) else default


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


def render_song_official(uid, display_num, title, author, song, demo, slug='', layout_entry=None, stats=None, doc_tex=None):
    o = []
    le = layout_entry if isinstance(layout_entry, dict) else {}
    applied = 0

    if le.get('beforeSong'):
        applied += emit_layout_ops(o, le['beforeSong'])

    if slug:
        o.append(f'% [sf:song:{slug}]')

    if doc_tex:  # el texto de la canción tal como está en el cantoral; solo cambia su número
        o.append(re.sub(r'^\\cancion\{[^{}]*\}\{[^{}]*\}', lambda _: r'\cancion{%d}{%s}' % (uid, esc(str(display_num))), doc_tex))
        stats['applied'] += doc_tex.count('% [sf:') + emit_layout_ops(o, le.get('afterSong'))
        return '\n'.join(o)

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
            tex_ln = render_pair(item[1], item[2], item[3], item[4], demo)
            hint = normalize_hint(item[2])
            e_idx = None
        elif kind == 'chords':
            tex_ln = render_chords(item, demo)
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


def read_template(name):
    """Trozos fijos de LaTeX, compartidos con el generador del navegador (admin/generador-cantoral.mjs)."""
    with open(os.path.join(SCRIPT_DIR, 'plantillas', name), encoding='utf-8') as f:
        return f.read()


def load_section_names(root):
    cfg_path = os.path.join(root, 'data', 'sections.json')
    names = {}
    if os.path.isfile(cfg_path):
        with open(cfg_path, encoding='utf-8') as f:
            for s in json.load(f).get('sections', []):
                names[s['id']] = s['name']
    return names


def read_library(songs_dir):
    """Canciones de este ordenador: { slug: {title, author, order, path, section} }."""
    library = {}
    for section in sorted(os.listdir(songs_dir)):
        folder = os.path.join(songs_dir, section)
        if not os.path.isdir(folder):
            continue
        for fn in sorted(os.listdir(folder)):
            if not fn.endswith('.json'):
                continue
            path = os.path.join(folder, fn)
            with open(path, encoding='utf-8') as f:
                data = json.load(f)
            slug = fn[:-5]
            library.setdefault(slug, {
                'slug': slug, 'section': section, 'path': path,
                'title': data.get('title', slug), 'author': data.get('author', ''), 'order': data.get('order'),
            })
    return library


def block_songs(block, library, doc_songs):
    """Canciones de un apartado, ya ordenadas. Sin lista propia lleva las secciones enteras."""
    slugs = block.get('songs')
    if slugs is None:
        slugs = [s['slug'] for sec in block.get('sections', []) for s in library.values() if s['section'] == sec]
    songs = []
    for slug in slugs:
        song = dict(library.get(slug) or {})
        if slug in doc_songs:  # se queda con el texto que ya tenía en el cantoral
            song = {'order': None, **song, 'slug': slug, **doc_songs[slug]}
        if song:
            songs.append(song)
    if block.get('sort') == 'alpha':
        songs.sort(key=lambda s: sort_key(s['title']))
    elif block.get('sort') == 'order':
        songs.sort(key=lambda s: (s['order'] is None, s['order'] or 0, sort_key(s['title'])))
    return songs


def first_letter(title):
    return sort_key(title)[:1].upper() or '#'


def find_cover(section, dirs):
    for folder in dirs:
        for ext in ('.jpg', '.jpeg', '.png'):
            path = os.path.join(folder, section + ext)
            if os.path.isfile(path):
                return path.replace(os.sep, '/')
    return None


def tag(name, data):
    return '%% [sf:%s:%s]' % (name, json.dumps(data, ensure_ascii=False, separators=(',', ':')))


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


def group_cover(root, titulo, demo):
    """Portada del grupo: geometría radial con la paleta SF_songs, el logotipo y el título."""
    o = []
    logo = os.path.join(root, 'images', 'logo_sf.png')
    o.append(read_template('portada.tex').rstrip('\n'))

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

    # Los títulos largos, más pequeños, para no pisar el adorno de abajo (igual en renderCoverPage() del editor)
    size = '{33}{37}' if len(titulo) <= 16 else '{24}{28}' if len(titulo) <= 36 else '{19}{23}'
    o.append(
        r'{\color{navy}\fontseries{eb}\selectfont\fontsize%s\selectfont'
        r'\addfontfeature{LetterSpace=10}\MakeUppercase{%s}\par}\vspace{3.5mm}' % (size, esc(titulo))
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
    return o


def first_line(song_tex):
    """Cómo empieza una canción, para el índice de comienzo de canción; '' si no tiene letra.

    Se lee de su LaTeX, y así vale también para las que conservan el texto que ya tenían en el cantoral.
    Debe coincidir con firstLine() de admin/generador-cantoral.mjs.
    """
    lines = song_tex.split('\n')
    # Lo que va antes de «Intro:» son notas para tocarla, no letra
    start = next((i for i, line in enumerate(lines) if line.startswith(r'\soloacordes{{\reservedfont Intro')), 0)
    phrase = ''
    for line in lines[start:]:
        if not line.startswith((r'\lc{', r'\lt{')):
            continue
        text = re.sub(r'\\ch\{(?:\\.|[^{}\\]|\{(?:\\.|[^{}\\])*\})*\}', '', line)  # los acordes
        text = re.sub(r'\\(?:lc|lt|chpre|textbf|textit)\{', '', text)
        text = re.sub(r'\\text(?:backslash|asciitilde|asciicircum)\{\}|\\([&%$#_{}])|[{}]', lambda m: m.group(1) or '', text)
        text = re.sub(r'\((?:\*+|bis|x ?\d+)\)|_+', '', text, flags=re.I)
        text = ' '.join(text.split())
        if not re.search(r'[^\W\d_]', text):
            continue
        phrase = f'{phrase} {text}'.strip()
        if len(phrase) >= FIRST_LINE_MIN:  # un verso muy corto no basta para reconocerla
            break
    if phrase.startswith('('):
        phrase = re.sub(r'[()]', '', phrase)
    phrase = re.sub(r'[\s,;.:…-]+$', '', phrase)
    if not phrase:
        return ''
    return phrase[0].upper() + phrase[1:] + ('' if phrase[-1] in '!?' else '...')


FIRST_LINE_MIN = 14


def index_tex(title, entries, tail):
    """Índice alfabético a dos columnas. entries: [(texto, canción)]."""
    o = [r'\cabeceraindice{%s}' % title, r'\setlength{\columnsep}{9mm}', r'\begin{multicols*}{2}\fontsize{8.2}{10.5}\selectfont']
    letter = None
    for text, song in sorted(entries, key=lambda e: sort_key(e[0])):
        L = first_letter(text)
        if L != letter:
            letter = L
            o.append(r'\letra{%s}' % esc(L))
        o.append(r'\entrada{%d}{%s}{%s}' % (song['uid'], esc(song['label']), esc(text)))
    return o + tail + [r'\end{multicols*}', r'\setlength{\columnsep}{6mm}']


def build_official(root, outfile, demo, titulo, edicion, fontdir,
                   presentacion='', incluir_indice=True, color_acordes='C0392B', layout_path='', acordes=None,
                   book=None, doc_songs=None, covers_dir='', primeras_frases=False):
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
    library = read_library(songs_dir)
    book = book or OFFICIAL_BOOK
    doc_songs = doc_songs or {}
    with_thumbs = book.get('thumbs', True)
    incluir_comentarios = book.get('comments', True)

    # Numeración: las canciones, seguidas de un apartado a otro; cada disco empieza en 1 (en el índice salen
    # como "D.1", "D.2"...). Cada canción lleva además un uid único para \label/\pageref sin colisiones.
    blocks = []
    uid = num = 0
    for block in book['blocks']:
        songs = block_songs(block, library, doc_songs)
        if not songs:
            continue
        disc = bool(block.get('disc'))
        name = block.get('name')
        if name is None:
            name = ' y '.join(sec_names.get(sec, sec) for sec in block['sections'])
            name = title_case_es(name) if disc else name
        for idx, song in enumerate(songs, start=1):
            uid += 1
            if disc:
                order = song['order'] if block.get('sort') == 'order' else None
                shown = int(order) if order is not None else idx
                song.update(uid=uid, num=str(shown), label='D.%d' % shown)
            else:
                num += 1
                song.update(uid=uid, num=str(num), label=str(num))
        blocks.append({**block, 'name': name, 'disc': disc, 'songs': songs,
                       'thumbs': with_thumbs and block.get('sort') == 'alpha'})

    all_songs = [song for block in blocks for song in block['songs']]
    if not all_songs:
        sys.exit('El cantoral no tiene ninguna canción.')

    for song in all_songs:
        slug = song['slug']
        seen_slugs.add(slug)
        parsed = None if song.get('tex') else parse_song(song['path'], incluir_comentarios=incluir_comentarios)
        song['body'] = render_song_official(
            song['uid'], song['num'], song['title'], song['author'], parsed, demo,
            slug=slug, layout_entry=layout_songs.get(slug), stats=layout_stats, doc_tex=song.get('tex'),
        )

    def thumb_positions(songs):
        """Altura (mm) de la pestaña de cada letra presente en el apartado."""
        letters = list(dict.fromkeys(first_letter(s['title']) for s in songs))
        top_y = 16.0
        bottom_y = 188.0  # A5 alto = 210mm, altura uñero = 7.2mm
        step_y = (bottom_y - top_y) / (len(letters) - 1) if len(letters) > 1 else 0.0
        return {L: round(top_y + idx * step_y, 2) for idx, L in enumerate(letters)}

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
        read_template('preambulo.tex')
        .replace('FONTSETUP', font_setup)
        .replace('CHORDCOLOR', chord_hex)
    )
    cover = book.get('cover')
    book_tag = {'thumbs': with_thumbs, 'comments': incluir_comentarios}
    if cover:
        book_tag.update(cover=cover, title=titulo)  # con portada propia, el título no sale en ninguna página
    o = [preamble, r'\begin{document}', tag('book', book_tag)]

    # ---------------- PORTADA ----------------
    if cover:
        size = r'width=148mm,height=210mm' + ('' if cover.get('fill') else ',keepaspectratio')
        o.append(r'\thispagestyle{empty}\begin{tikzpicture}[remember picture,overlay]'
                 r'\node[inner sep=0pt] at (current page.center) {\includegraphics[%s]{portadas/%s}};'
                 r'\end{tikzpicture}' % (size, cover['file']))
    else:
        o.extend(group_cover(root, titulo, demo))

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

    # ---------------- ÍNDICES: POR TÍTULO (BOLSA + DISCOS) Y POR PRIMERA FRASE ----------------
    if incluir_indice:
        tail = []
        parts = [b['name'] for b in blocks if b['name'] and not b['disc']] if len(blocks) > 1 else []
        discs = [b['name'] for b in blocks if b['disc']]
        for heading, names in (('Apartados', parts), ('Discos', discs)):
            if names:
                tail.append(r'\subseccionindice{%s}' % heading)
                tail.extend(r'\entradadisco{%s}{%s}' % (esc(name), esc(name)) for name in names)
        o.extend(index_tex(INDEX_TITLE, [(s['title'], s) for s in all_songs], tail + sheets['index']))
    if primeras_frases:
        phrases = [(first_line(s['body']), s) for s in all_songs]
        o.extend(index_tex(FIRST_LINES_TITLE, [(text, s) for text, s in phrases if text], []))

    # ---------------- APARTADOS ----------------
    cover_dirs = [d for d in (covers_dir, os.path.join(SCRIPT_DIR, 'portadas')) if d]
    untitled = 0
    for block in blocks:
        o.append(tag('block', {
            'name': block['name'], 'sections': block.get('sections', []), 'sort': block.get('sort', 'manual'),
            'disc': block['disc'], 'skip': block.get('skip', []),
        }))
        cover_path = find_cover(block['sections'][0], cover_dirs) if block['disc'] and block.get('sections') else None
        if cover_path:
            o.append(r'\cabeceradiscoimg{%s}{%s}' % (esc(block['name']), cover_path))
        elif block['name']:
            o.append(r'\cabeceraseccion{%s}' % esc(block['name']))
        else:
            untitled += 1
            o.append(r'\clearpage\renewcommand{\seccionactual}{}')
            o.append(r'\pdfbookmark[1]{Canciones}{secCanciones%s}' % (untitled if untitled > 1 else ''))

        letter_y = thumb_positions(block['songs']) if block['thumbs'] else {}
        letter = first_letter(block['songs'][0]['title'])
        if letter_y:
            o.append(r'\setthumb{%s}{%.2f}\thumbactivetrue' % (esc(letter), letter_y[letter]))
        o.append(r'\begin{multicols*}{2}\fontsize{8.7}{9.9}\selectfont')
        for song in block['songs']:
            L = first_letter(song['title'])
            if letter_y and L != letter:
                letter = L
                o.append(r'\setthumb{%s}{%.2f}' % (esc(L), letter_y[L]))
            o.append(song['body'])
        o.append(r'\end{multicols*}')
        if letter_y:
            o.append(r'\clearpage\thumbactivefalse')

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
    print('Generado %s con %d canciones en %d apartados (acordes #%s)%s.' % (outfile, len(all_songs), len(blocks), chord_hex, extra))


def read_json_file(path):
    if not path:
        return None
    with open(path, encoding='utf-8') as f:
        return json.load(f)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('raiz', help='carpeta SF_songs')
    ap.add_argument('--salida', default='cantoral_oficial.tex')
    ap.add_argument('--demo', action='store_true')
    ap.add_argument('--titulo', default='Cantoral')
    ap.add_argument('--edicion', default='Edición 2027')
    ap.add_argument('--presentacion', default='')
    ap.add_argument('--color-acordes', default='C0392B', help='Color hex de los acordes (ej. C0392B)')
    ap.add_argument('--sin-indice', action='store_true')
    ap.add_argument('--primeras-frases', action='store_true', help='Añade un índice con la primera frase de cada canción')
    ap.add_argument('--layout', default='', help='Ruta al archivo .layout.json con ajustes de maquetación')
    ap.add_argument('--acordes', default='', help='Hojas de acordes finales en JSON: {"v": ["M", "m"], "x": ["G_B|G_B_1"]}; null = ninguna')
    ap.add_argument('--estructura', default='', help='JSON con los apartados y la portada (ver OFFICIAL_BOOK); sin él, el Cantoral Oficial')
    ap.add_argument('--canciones-doc', default='', help='JSON { slug: {title, author, tex} } de canciones que conservan su texto')
    ap.add_argument('--portadas', default='', help='Carpeta con portadas de discos que tiene prioridad sobre la del generador')
    ap.add_argument('--fuentes', default=os.path.join(SCRIPT_DIR, 'fuentes'))
    a = ap.parse_args()
    build_official(
        a.raiz, a.salida, a.demo, a.titulo, a.edicion, a.fuentes,
        presentacion=a.presentacion,
        incluir_indice=not a.sin_indice,
        primeras_frases=a.primeras_frases,
        color_acordes=a.color_acordes,
        layout_path=a.layout,
        acordes=a.acordes,
        book=read_json_file(a.estructura),
        doc_songs=read_json_file(a.canciones_doc),
        covers_dir=a.portadas,
    )
