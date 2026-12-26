# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

SF_songs is the songbook of the Grupo San Francisco (Granada): songs and psalms with chords, published as a static site on GitHub Pages (https://jesusmuve18.github.io/SF_songs/), plus a local admin panel and a LaTeX generator for the printed songbook ("cantoral"). UI text, comments and commit messages are in Spanish.

It is plain HTML/CSS/ES modules, dependency-free Node scripts and standard-library Python. There is no `package.json`, bundler, linter or test suite.

`README.md` is largely outdated: it describes `.dat` songs, `scripts/generate.sh`, `python/` and `cpp/`, none of which exist any more. `apuntes.txt` holds the owner's TODO list.

## Commands

```bash
node scripts/build-db.js             # data/songs/**/*.json + data/sections.json -> data/db.json and data/cantoral-db.json
node scripts/build-salmos-db.js      # data/salmos/*.json -> data/salmos-db.json
node scripts/bump-cache.js           # rewrites ?v=... on CSS/JS links in the root HTML pages
node scripts/build-cantorales-page.js # admin/cantoral-editor.html -> cantorales.html (also run by bump-cache)
node scripts/measure-cantoral.mjs    # LuaLaTeX line measures -> data/cantoral-medidas.json (only measures new lines)
node scripts/check-generator.mjs     # Python and JS generators must write the same .tex; optional: a book's cantoral.tex
node admin/server.js                 # admin panel on http://localhost:3456 (override with PORT)
./admin/start.sh                     # same, but first runs git pull --rebase --autostash and opens a browser
python3 -m http.server               # serves the public site (pages use fetch and ES modules, so file:// fails)
```

Printed songbook without the panel (the output is git-ignored; needs `lualatex`; run it twice so indexes and links resolve):

```bash
cd generador_cantoral
python3 cantoral_oficial.py .. --salida cantoral_oficial.tex    # optional: --layout <file>.layout.json
lualatex -interaction=nonstopmode -halt-on-error cantoral_oficial.tex
```

To check markup or rendering changes, use `data/songs/test/prueba-marcas.json`. The `test` section is hidden from the index, but its songs are still built and open at `cancion.html?id=prueba-marcas`.

## Data flow

The individual JSON files are the source of truth; `data/db.json`, `data/salmos-db.json`, `data/cantoral-db.json`, `data/cantoral-medidas.json` and `cantorales.html` are generated but committed, because the site reads them directly. Never edit them by hand.

There are three ways content changes:

1. **Local admin panel** (`admin/server.js`): writes the JSON file and rebuilds the database in-process. Its publish action (`/api/git/push`) runs `bump-cache`, updates the cantoral measures if LuaLaTeX is installed, then `git add -A`, commit, pull with rebase, and push, so it publishes everything in the working tree.
2. **Mobile editors** (`editar.html`, `editar-salmos.html`): commit source JSON straight to `main` through the GitHub contents API, with a token kept in `localStorage` (`sf_gh_token`). They do not touch the generated databases.
3. **Direct edits**: run the matching build script afterwards.

`.github/workflows/build-db.yml` rebuilds the databases (not the measures, which need LuaLaTeX) when song, section or psalm sources are pushed to `main`, and commits the result with `[skip-db]`, which prevents the job from running again. The remote can therefore be ahead of a local clone.

The database `version` is a hash of the content, so rebuilding unchanged sources should produce no diff. Keep the builds deterministic.

## Songs

- A song lives at `data/songs/<section>/<slug>.json`, where the slug is `titulo-en-kebab_autor-en-kebab` (`makeSlug`). The filename is the song's public id, used in `cancion.html?id=`, saved sessions, recents and the cantoral layouts. Changing title or author in an editor renames the file and changes that id.
- `data/sections.json` defines section order, names, `sort` (`alpha`, or `order` to use each song's `order` field) and `hidden`. Folders not listed there are appended automatically.
- Lines are limited to 39 visible characters. The editors enforce this; the build script does not.
- `content` is monospaced text with chord lines above lyric lines. A line counts as chords only if every token is a chord or a reserved word. `[Acordes]` and `[NoAcordes]` force the interpretation of the next line.
- Block tags are `[Estribillo]`, `[Puente]`, `[Fijo]` and `[Comentario]`, each closed by `[Fin…]`; only `Fijo` can contain other blocks. `[CambioTono{+2}]` changes key mid-song.
- `reducedContent` is an optional short version. `defaultWebVersion` and `defaultCantoralVersion` choose which version the website and the printed book use.

**Chord and markup parsing is duplicated.** `scripts/markup.js` and `scripts/build-db.js` are the reference, but a change to tags, chord syntax or reserved words also has to be considered in `admin/app.js`, `javascript/editar_movil.js`, `generador_cantoral/cantoral.py` and `admin/generador-cantoral.mjs`. Psalms have their own chord parsers in `scripts/build-salmos-db.js`, `admin/salmos-admin.js` and `javascript/editar_salmos_movil.js`.

## Public site

- Each root HTML page loads its own script from `javascript/`; shared logic is in `javascript/modules/`. Song HTML is pre-rendered at build time into `db.json`, with chords stored in canonical American sharp notation inside `<b>` tags.
- `javascript/modules/cancion.mjs` is the singleton holding key, capo and speed. It rewrites those `<b>` tags in the browser for transposition and the user's notation, and is used by both song and psalm pages. Changing the HTML emitted by the build scripts can break it.
- `javascript/db_client.js` loads `db.json` (with a `sessionStorage` fallback) and normalises old `songs/<slug>.html` links. The psalm pages fetch `salmos-db.json` themselves.
- `javascript/modules/liturgia.mjs` computes the liturgical calendar for Spain and matches dates to psalms by cycle, season and day.
- Sessions, recents, theme and notation live only in `localStorage`; sessions are shared through a `#importar=` URL fragment.
- Chord diagrams are drawn by `javascript/modules/chord_svg.mjs` from `data/chords.json`, which is edited in the admin panel. `scripts/init-chords-db.js` regenerates that file from templates and would discard those edits.
- `bump-cache.js` works from a fixed list of pages (`ROOT_HTML_FILES`) that omits the psalm and editor pages. It deliberately leaves `.mjs` files, `db_client.js` and `search_engine.js` without `?v=`, because a second URL would load a duplicate module instance.

## Admin panel styles

All admin pages share `admin/style.css` (served as `/editor.css`). Icons are CSS masks defined there, used as `<i class="ico i-save" aria-hidden="true"></i>`; icon-only buttons add `btn-solo` and need a `title`. Buttons whose text changes from JS keep it in a `.btn-label` span so the icon survives.

## Cantoral (printed book)

### One editor, two hosts

`admin/cantoral-editor.js` runs in the panel (`/cantorales`, talking to `admin/server.js`) and in the public page `cantorales.html` (`<html data-web>`, `isWeb` in the code), where `editorApi()` calls `admin/servidor-web.mjs` instead: same routes and answers, everything in the visitor's browser, no server, no admin functions.

- **Every change to the songbook editor must work in both** (owner's rule): panel and public page, Python and JS generators.
- `cantorales.html` is generated from `admin/cantoral-editor.html`; never edit it. `<!-- solo panel -->…<!-- fin -->` is removed from it and `<!-- solo web … fin -->` is uncommented. Rebuild it after changing the HTML.
- All URLs in editor modules must be relative (`import('./x.mjs')`, `new URL('../…', import.meta.url)`): the site lives under `/SF_songs/`, the panel at the root.
- Shared by server and browser, so free of Node and DOM APIs: `maquetacion-cantoral.mjs` (layout extraction, restructure, refresh lyrics), `formato-cantoral.mjs` (contents of a `.cgsf`), `estructura-cantoral.mjs`, `generador-cantoral.mjs`. `server.js` loads them before listening.
- `admin/generador-cantoral.mjs` is a port of `cantoral.py` + `cantoral_oficial.py`; the panel still uses Python. Any change to one goes in the other: run `check-generator.mjs`. The fixed LaTeX (preamble, cover) is shared, in `generador_cantoral/plantillas/`.
- Without LuaLaTeX the page reads line measures from `data/cantoral-medidas.json`, keyed by `lineKey()`. Lines missing there are estimated, so page breaks near them may differ until the next publish from the panel. Its indexes (`index: null`) are laid out by `layoutIndex()`, which imitates how TeX breaks their columns; only titles that barely fit in a line can differ.
- The PDF is the browser's own print: `preparePrint()` lays out every page in `#wy-print`; the print rules are at the end of `admin/style.css`. Own covers can only be PNG/JPG there.
- Security: the page shares its origin with the mobile editors' GitHub token, and `.cgsf` files come from strangers. Document text must only reach the DOM through `textContent` or coerced numbers; the CSP in the generated page is the second barrier.
- Tutorial steps that differ on the public page carry a `web: {…}` variant in `tutorial-escenas.mjs`.

### Generator, documents and editor

- `cantoral_oficial.py` generates every songbook; `cantoral.py` is only the song parser it imports. Without `--estructura` it produces the official edition: General and Oración merged alphabetically, followed by the albums.
- The panel has a single page, `/cantorales` (`admin/cantoral-editor.html/.js`; the old routes redirect to it), with "Nuevo" and "Abrir". `admin/compositor-cantoral.mjs` is the window that chooses songs, blocks, cover and options, both for a new book (`POST create`) and for the open one (`POST restructure`, which keeps the text already in the document).
- The structure of a book travels in its `.tex` as comments: `% [sf:book:{…}]` after `\begin{document}` (thumbs, comments, own cover, title) and `% [sf:block:{name,sections,sort,disc,skip}]` before each block; the song list is the `% [sf:song:slug]` marks that follow. `admin/estructura-cantoral.mjs` (shared by server and browser) reads it, and deduces it for documents that predate the marks. `sections` are followed whole, so "Actualizar letras" asks about their new songs; the ones rejected go to `skip`. `OFFICIAL_BOOK` in Python and `officialBlocks()` must agree.
- An own cover is stored as `portadas/cubierta-<hash>.<pdf|png|jpg>`; a PDF also gets a `-vista.png` preview when the machine can render one.
- A songbook is a `.cgsf` document ("cantoral Grupo San Francisco"; the editor also opens the earlier `.cantoral` extension): a ZIP (`admin/cantoral-zip.js`) holding `cantoral.tex`, its layout, used images, covers, fonts and chord diagrams. The PDF is never stored in it: compiling downloads it as a separate file. It must never contain absolute paths, and `lualatex cantoral.tex` must work in the unzipped folder. `generador_cantoral/` holds only the generator: nothing the panel does may write there.
- `admin/cantoral-docs.js` unpacks each opened document into its own working folder (`<user cache>/sf_songs_cantorales/abiertos/<id>`, removed after 30 days unused); every `/api/cantoral-editor/*` endpoint works on that id. The browser writes the packed file to disk with the File System Access API, or downloads it where that is missing. `makePortable()` turns generator output and old loose `.tex` files into relative paths plus copied assets.
- Documents from other people are untrusted, because opening one runs LuaLaTeX. `trustKey()` asks once per unknown preamble or unusual body command; new commands emitted in the document body must be added to `BODY_COMMANDS`.
- The `.tex` is the source of truth; `cantoral.layout.json` is extracted from it on save, keyed by song slug (breaks, blanks, images, removed verse gaps and end-of-song gaps). "Refresh lyrics" regenerates the `.tex` from the local song JSON plus that layout, reading title, edition and other options back from the `.tex` (`readOptions()` in `admin/estructura-cantoral.mjs`), and shows the differences before applying. Other hand edits to the `.tex` are lost.
- Images inserted in the editor are copied into the document's `imagenes/` and written as one `.tex` line tagged `% [sf:image:file|w|h|lock]`, plus an optional `|l,t,r,b` crop (fractions of the original; `w`/`h` are then the visible size, and the file itself is never cropped) and an optional `|2col` for images spanning both columns (they reserve height only in their own column; `findOverlaps()` flags the ones covering the other column). `buildImageLine()` in `admin/cantoral-editor.js` and `image_op_tex()` in `cantoral_oficial.py` must emit the same line. Blanks work the same way (`buildBlankLine()` / `op_tex()`): `% [sf:blank]` has the default height and `% [sf:blank:mm]` a custom one.
- The image picker greys out images already placed on a page (`findUsedImages()`) and `insertImage()` asks before repeating one. They are matched by content; images converted on insertion (WebP, rotated photos) only by name.
- Layout edits are re-anchored to changed lyrics by `find_edit_target()` (Python), using the neighbouring-line context stored by `annotateEditsContext()` (`admin/server.js`).
- Optional chord sheets at the end of the book come from `admin/hojas-acordes.mjs`, shared by the browser (editor and `admin/selector-acordes.mjs`, the picker) and Python (`cantoral_oficial.py` runs `scripts/hojas-acordes.mjs` with Node). It lays out diagrams from `data/chords.json` in mm and translates the SVG of `renderChordSvg()` to TikZ, so new SVG element types there need support in `diagramToTikz()`. The block sits before `\end{document}` between `% [sf:chords:{config}]` and `% [sf:chords-end]`; each row carries its own data in `% [sf:chordrow:…]`, which is what the editor draws. The config is saved as `chords` in the layout; `--acordes` overrides it (`null` = none), and `SF_CHORDS` replaces `data/chords.json` (a document may carry diagrams this machine lacks).
- The editor's page view reproduces TeX column breaking (`breakIntoColumns`) from real line measurements made by LuaLaTeX (`/api/cantoral-editor/metrics`). Pixel constants are only a fallback until those arrive.
- `.a5-page` font sizes are the real LaTeX ones (pt × 96/72.27) and `font-optical-sizing: none` keeps DM Sans in the variant LaTeX uses; without it text comes out about 4 % narrower. `TEXT_BASELINE` maps each kind of line to its CSS baseline: recalibrate it if those sizes or paddings change.
- `SECTION_TITLE_H` in the editor and `.wy-section-heading` in the CSS reproduce `\cabeceraseccion`; the size steps of long cover titles are duplicated in `renderCoverPage()` and `cantoral_oficial.py`.
- There are two optional indexes, consecutive and with the same macros: by title (`indice`, which also lists parts, discs and chord sheets) and by first line (`primeras`, off by default). They are told apart by their title: `INDEX_TITLE` / `FIRST_LINES_TITLE` in `estructura-cantoral.mjs` and in Python. `first_line()` (Python) and `firstLine()` (JS) read the phrase from the song's rendered LaTeX, so it also works for songs that keep their own text.
- Index rows are placed from positions LuaLaTeX measures by compiling only the indexes (`measureIndex()` in `admin/server.js`, returned by `/metrics` as `index`); `INDEX_BASELINE` in `admin/cantoral-editor.js` maps each baseline to its CSS row, so changing font sizes or padding of `.wy-idx-*` means recalibrating it (and `INDEX_ROW`, used without LuaLaTeX, if the LaTeX of the index changes).
- Black-and-white mode is part of the document: a block between `% [sf:bn]` and `% [sf:bn-end]` at the end of the preamble (`admin/estilo-bn.mjs`) that redefines colours and ornaments, plus `portadas/*-bn.png` covers: line drawings from `images/portadas-bn/` when the album has one, otherwise derived from the colour cover in the browser. It must not change any measurement: the server strips it before measuring (`withoutBnStyle()`). The editor mirrors it with the `.a5-bn` rules in `admin/style.css`; new colours in the preamble need both.
- The editor's tutorial (`admin/tutorial-cantoral.mjs`, opened only by the `?` button) is a guided tour on the editor itself: each step in `admin/tutorial-escenas.mjs` lights up real elements by selector and its `play(t)` operates them with an animated cursor while a bubble beside the element says what is being done, or waits for the reader ("Pruébalo tú"). It runs on a small practice songbook: `practiceEditor` (`admin/cantoral-editor.js`) sets the open document aside and restores it on exit. While `practice` is set, saving, compiling, linking a folder and refreshing lyrics are simulated, and async editor actions compare `practiceTurn` before applying their result, so a step left halfway never touches the user's document; new async actions reachable from a step need the same check. When an editor feature changes, is added or is removed, or an id/class used as a target is renamed, update its step.
- A preamble fix has to reach existing documents too: add it to the generators and to `upgradeLegacyLayoutTex()` in `admin/cantoral-editor.js`, which runs on open and save.
