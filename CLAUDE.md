# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

SF_songs is the songbook of the Grupo San Francisco (Granada): songs and psalms with chords, published as a static site on GitHub Pages (https://jesusmuve18.github.io/SF_songs/), plus a local admin panel and a LaTeX generator for the printed songbook ("cantoral"). UI text, comments and commit messages are in Spanish.

It is plain HTML/CSS/ES modules and dependency-free Node scripts. There is no `package.json`, bundler or linter. `scripts/comprobar.mjs` is the only test: run it after any change.

`README.md` (Spanish) explains the project to people. `apuntes.txt` holds the owner's TODO list: do not edit it. Licences: code is MIT (`LICENSE`); `LICENCIA-CANCIONES.md` covers the songs (CC BY-NC-SA 4.0 only for those by the Grupo San Francisco). The white labels on the home page cards are the owner's choice, despite their low contrast. Node 22 is required: CommonJS scripts `require()` the shared `.mjs` modules.

## Commands

```bash
node scripts/build-db.js             # data/songs/**/*.json + data/sections.json -> data/db.json and data/cantoral-db.json
node scripts/build-salmos-db.js      # data/salmos/*.json -> data/salmos-db.json
node scripts/bump-cache.js           # rewrites ?v=... on CSS/JS links in the root HTML pages
node scripts/build-cantorales-page.js # admin/cantoral-editor.html -> cantorales.html (also run by bump-cache)
node scripts/build-sw.js             # rewrites the file list in sw.js (also run by bump-cache)
node scripts/measure-cantoral.mjs    # LuaLaTeX line measures -> data/cantoral-medidas.json (only measures new lines)
node scripts/comprobar.mjs           # checks everything in headless Chrome, on a temporary copy (~20 s; --rapido: no browser; --solo=word: checks whose name has that word)
node admin/server.js                 # admin panel on http://localhost:3456 (override with PORT)
./admin/start.sh                     # same, but first runs git pull --rebase --autostash and opens a browser
python3 -m http.server               # serves the public site (pages use fetch and ES modules, so file:// fails)
```

To check markup or rendering changes, use `data/songs/test/prueba-marcas.json`. The `test` section is hidden from the index, but its songs are still built and open at `cancion.html?id=prueba-marcas`.

## Data flow

The individual JSON files are the source of truth; `data/db.json`, `data/salmos-db.json`, `data/cantoral-db.json`, `data/cantoral-medidas.json` and `cantorales.html` are generated but committed, because the site reads them directly. Never edit them by hand.

There are three ways content changes:

1. **Local admin panel** (`admin/server.js`): writes the JSON file and rebuilds the database in-process. Its publish action (`/api/git/push`) runs `bump-cache`, updates the cantoral measures if LuaLaTeX is installed, runs `comprobar.mjs` (if something fails it answers 409 with the report and uploads nothing, unless `force`), then `git add -A`, commit, pull with rebase, and push, so it publishes everything in the working tree.
2. **Mobile editors** (`editar.html`, `editar-salmos.html`): commit source JSON straight to `main` through the GitHub contents API, with a token kept in `localStorage` (`sf_gh_token`). They do not touch the generated databases.
3. **Direct edits**: run the matching build script afterwards.

`.github/workflows/build-db.yml` rebuilds the databases (not the measures, which need LuaLaTeX) when song, section or psalm sources are pushed to `main`, and commits the result with `[skip-db]`, which prevents the job from running again. The remote can therefore be ahead of a local clone.

`.github/workflows/comprobar.yml` runs `comprobar.mjs --ci` on every push to `main`; it only warns, it does not stop GitHub Pages. `--ci` accepts databases that are out of date, because the mobile editors leave them so.

The database `version` is a hash of the content, so rebuilding unchanged sources should produce no diff. Keep the builds deterministic.

## Songs

- A song lives at `data/songs/<section>/<slug>.json`, where the slug is `titulo-en-kebab_autor-en-kebab` (`makeSlug`). The filename is the song's public id, used in `cancion.html?id=`, saved sessions, recents and the cantoral layouts. Changing title or author in an editor renames the file and changes that id; the old one is kept in the song's `aliases`, which `findSong()` (`db_client.js`), the sessions and `renameSongs()` (`maquetacion-cantoral.mjs`) resolve. When deleting a duplicate song, add its id to the `aliases` of the one that stays.
- `data/sections.json` defines section order, names, `sort` (`alpha`, or `order` to use each song's `order` field) and `hidden`. Folders not listed there are appended automatically.
- Lines are limited to 39 visible characters. The editors let you type or paste longer lines, mark them in red and refuse to save; the build script does not check. The same holds for psalms (`psalmError()` in `salmos_comun.mjs`), although most existing ones still have longer lines: they cannot be saved until those are cut (owner's decision).
- `content` is monospaced text with chord lines above lyric lines. A line counts as chords only if every token is a chord or a reserved word. `[Acordes]` and `[NoAcordes]` force the interpretation of the next line.
- A psalm (`data/salmos/*.json`) is stored once, with every day it is sung in `celebraciones` (`[{ tiempo, dia, ciclos: ['A', 'B'] }]`, read through `readCelebrations()` in `javascript/modules/celebraciones.mjs`). The site lists it once per day. Its `aliases` are the ids of the psalms merged into it. `audio` holds `id|name` recordings, one per line; nothing shows them yet. Its file is always written by `buildPsalmFile()` (`salmos_comun.mjs`).
- Block tags are `[Estribillo]`, `[Puente]`, `[Fijo]` and `[Comentario]`, each closed by `[Fin…]`; only `Fijo` can contain other blocks. `[CambioTono{+2}]` changes key mid-song.
- `reducedContent` is an optional short version. `defaultWebVersion` and `defaultCantoralVersion` choose which version the website and the printed book use.

**Chord and markup parsing lives in one place**, shared by the site, the panel, the build scripts and the songbook generator, so these modules must stay free of Node and DOM APIs: `javascript/modules/acordes.mjs` (chords, transposing, notation), `marcas.mjs` (tags, line limit, validation, rendering), `textos.mjs` (accents, slugs, escaping), `ficha_cancion.mjs` (the JSON of a song) and `salmos_comun.mjs`. Never write another chord parser. The panel and mobile editors also share `editor_letra.mjs` (red lines, 39-character ruler, notation buttons, Ctrl+Enter or "Partir línea" to split a line together with its chords: `splitVerse()` in `marcas.mjs`; `styles/editor_letra.css`), for songs and psalms, and the two mobile editors `github.mjs` and `editor_movil.mjs`.

## Public site

- Each root HTML page loads its own script from `javascript/`; shared logic is in `javascript/modules/`. `cabecera.mjs` (theme, navigation) is common to `cabecera_paginas.js` and `cabecera_cancion.js`. Search boxes, filters and pills are in `styles/buscador.css`.
- `404.html` is served by GitHub Pages at any missing address, so it has `<base href="/SF_songs/">` and looks unstyled when opened locally.
- Song HTML is pre-rendered at build time into `db.json`, with chords stored in canonical American sharp notation inside `<b>` tags.
- `javascript/modules/cancion.mjs` is the singleton holding key, capo and speed. It rewrites those `<b>` tags in the browser for transposition and the user's notation, and is used by both song and psalm pages. Changing the HTML emitted by the build scripts can break it.
- `sw.js` is a service worker that makes the public pages work offline. Pages, styles, scripts and images are stored as one block, replaced whole when any of them changes (it compares ETags in the background and, when they differ, the contents: GitHub Pages changes every ETag on each deploy); songs, psalms and chords are served from the device and checked on every request, and the page shows a notice if they changed. The editors (`SOLO_EN_LINEA`) always go to the network. A new public page has to be added to `PAGINAS`; the rest of the list is written by `scripts/build-sw.js`.
- `javascript/modules/sin_conexion.mjs` registers it only on `github.io`, because locally it would hide the changes being made. To test it locally open any page with `?sin-conexion=probar`, and `?sin-conexion=quitar` to undo it. Emergency switch: publish `sw.js` with `ACTIVO = false`.
- `javascript/modules/hueco_camara.mjs` remembers the camera cutout insets of the full-screen app: some phones report 0 after turning the screen off and on. Use `max(env(safe-area-inset-top), var(--hueco-top, 0px))` instead of `env()` alone.
- `javascript/modules/scroll.mjs` (automatic scrolling) moves the page by whole pixels and `#cuerpo` by the remaining fraction with a `transform`: without it, slow speeds look jerky. It yields to any manual scrolling and resumes when the page settles; while it moves the page, `<html>` has `is-autoscrolling`. Speeds are kept per song in `localStorage` (`scrollSpeeds`).
- `javascript/modules/mesa.mjs` talks to a Soundcraft Ui mixer on the local network over its websocket (`3:::SETD^i.0.mute^1`), and `mesa_panel.mjs` is the microphone button (tap: mute or unmute everything chosen; hold or right click: open the panel) and the panel on song pages. Only loaded when an address is saved (`mesaSonido` in `localStorage`). An https page may open `ws://` only to a private IP and with Chrome's local network permission; Safari and Firefox block it. Even a failed attempt from a page makes Chrome mark the site as not secure (and the installed app loses full screen), so the socket is opened by `sw.js` and the permission is requested with `fetch`; never open it from the page on https. `isOn: false` hides the button and keeps the address. `node scripts/mesa-simulada.mjs` serves the site next to a simulated mixer to try it without one. It has been tested against simulations only: keys come from the real state dumps of `fmalcher/soundcraft-ui` (`reference-states/`), but what `forceunmute` and a muted VCA do is inferred. With nothing chosen the panel shows the mute groups that have channels (or VCAs, or subgroups).
- `javascript/db_client.js` loads `db.json` (with a `sessionStorage` fallback) and normalises old `songs/<slug>.html` links. The psalm pages fetch `salmos-db.json` themselves.
- `javascript/modules/liturgia.mjs` computes the liturgical calendar for Spain and matches dates to psalms by cycle, season and day.
- `javascript/modules/sesion_en_curso.mjs` plays a session from start to end: a song opened with `&sesion=N&pos=M` gets the strip to move between songs, and its `ajustes` (key, capo, version) are applied and saved back to the session on every `sf-ajuste` event of `cancion.mjs`. Changes made by the page itself must go inside `withoutSaving()`. Moving between songs does not load a page: `goTo()` swaps the content (`prepare(id)` of `pintar_cancion.mjs` / `pintar_salmo.mjs` returns the function that paints it), rewrites the address with `history.replaceState`, so "back" returns to the session, and fires `sf-cancion`. Song and psalm pages must therefore keep the same markup, and no script may read the id from the URL only once.
- Sessions, recents, theme and notation live only in `localStorage`; sessions are shared through a `#importar=` URL fragment.
- `javascript/modules/copia_seguridad.mjs` saves and recovers those data as a file (Configuración). A new `localStorage` key worth keeping has to be added there; `sf_gh_token` must never be. `sesiones_datos.mjs` validates sessions that come from outside (links and backups).
- Chord diagrams are drawn by `javascript/modules/chord_svg.mjs` from `data/chords.json`, which is edited in the admin panel.
- `bump-cache.js` covers every root HTML page. It deliberately leaves `.mjs` files, `db_client.js` and `search_engine.js` without `?v=`, because a second URL would load a duplicate module instance.

## Categories

`/categorias` (`admin/categorias.html/.js`) goes through the songs one by one to choose their `tags` with buttons or keys. `POST /api/song/tags` writes only that field. Which categories a song has is the owner's decision: the dashed outline is just a hint, never saved by itself.

## Admin panel styles

The song and psalm editors share the same four-column layout (`cancion.css`, `admin/columnas.js`, same ids and stored widths) and the publish button with its dialog (`createPublisher()` in `admin/subir-github.mjs`); both previews come from `previewPage()` in `server.js`, and psalm HTML from `javascript/modules/salmo_html.mjs`, shared with the public page. The panel follows the system theme, never the one chosen on the site.

Styles are in `admin/estilos/`: `base.css` goes first on every admin page, then the ones of that page. The server serves any `.css`, `.js` or `.mjs` under `admin/` from the root (`/estilos/base.css`, `/app.js`); the HTML pages are listed in `PANEL_PAGES`. Icons are CSS masks defined there, used as `<i class="ico i-save" aria-hidden="true"></i>`; icon-only buttons add `btn-solo` and need a `title`. Buttons whose text changes from JS keep it in a `.btn-label` span so the icon survives.

The server only answers requests addressed to localhost and refuses those started by other sites (`isOwnRequest()`), since any page open in the browser could otherwise give it orders. New endpoints are covered because the check comes first.

## Cantoral (printed book)

### One editor, two hosts

The editor is `admin/editor/*.js`: classic scripts that share global variables and load in the order of `cantoral-editor.html` (`nucleo.js` first, `eventos.js` last). Code that runs on load may only use what earlier files define; listeners that need later functions go in `eventos.js`. It runs in the panel (`/cantorales`, talking to `admin/server.js`) and in the public page `cantorales.html` (`<html data-web>`, `isWeb` in the code), where `editorApi()` calls `admin/servidor-web.mjs` instead: same routes and answers, everything in the visitor's browser, no server, no admin functions.

- **Every change to the songbook editor must work in both** (owner's rule): panel and public page.
- `cantorales.html` is generated from `admin/cantoral-editor.html`; never edit it. `<!-- solo panel -->…<!-- fin -->` is removed from it and `<!-- solo web … fin -->` is uncommented. Rebuild it after changing the HTML.
- All URLs in editor modules must be relative (`import('./x.mjs')`, `new URL('../…', import.meta.url)`): the site lives under `/SF_songs/`, the panel at the root.
- Shared by server and browser, so free of Node and DOM APIs: `maquetacion-cantoral.mjs` (layout extraction, restructure, refresh lyrics), `formato-cantoral.mjs` (contents of a `.cgsf`), `estructura-cantoral.mjs`, `generador-cantoral.mjs`. `server.js` loads them before listening.
- `admin/generador-cantoral.mjs` (`composeBook()`) is the only generator, for both. Each host gives it the songs, chord diagrams, covers and templates: `composeCantoral()` in `server.js` reads `data/songs/` (hidden sections too), `composeFor()` in `servidor-web.mjs` reads `data/cantoral-db.json`. The fixed LaTeX (preamble, cover) is in `generador_cantoral/plantillas/`. There is no command-line generator and no test: when changing it, compare the `.tex` of a few books before and after.
- Without LuaLaTeX the page reads line measures from `data/cantoral-medidas.json`, keyed by `lineKey()`. Lines missing there are estimated, so page breaks near them may differ until the next publish from the panel. Its indexes (`index: null`) are laid out by `layoutIndex()`, which imitates how TeX breaks their columns; only titles that barely fit in a line can differ.
- The PDF is the browser's own print: `preparePrint()` lays out every page in `#wy-print`; the print rules are at the end of `admin/estilos/cantoral-pagina.css`. Own covers can only be PNG/JPG there.
- Security: the page shares its origin with the mobile editors' GitHub token, and `.cgsf` files come from strangers. Document text must only reach the DOM through `textContent` or coerced numbers; the CSP in the generated page is the second barrier.
- Tutorial steps that differ on the public page carry a `web: {…}` variant in `tutorial-escenas.mjs`.

### Generator, documents and editor

- There is no "official" edition in the code: it is an ordinary songbook (General and Oración merged alphabetically, plus the albums).
- Songs with a short version (`short` in `cantoral-db.json`) carry `usual`, the one printed by default. A book chooses with `version` (`usual` or `full`) and `versions` (song by song); `tones` (semitones) and `capos` also override single songs. All in `% [sf:book:…]`; `songSettings()` tells whether a song has to be rendered again, because `restructure` keeps the text of the songs already in the book.
- Selecting any line of a song opens its panel (`updateSongPanel()`): version, key and capo go through `restructure`; where it starts and its marks are plain line edits.
- The panel has a single page, `/cantorales` (`admin/cantoral-editor.html`; the old routes redirect to it), with "Nuevo" and "Abrir". `admin/compositor-cantoral.mjs` is the window that chooses songs, blocks, cover and options, both for a new book (`POST create`) and for the open one (`POST restructure`, which keeps the text already in the document).
- The structure of a book travels in its `.tex` as comments: `% [sf:book:{…}]` after `\begin{document}` (thumbs, comments, own cover, title, versions) and `% [sf:block:{name,sections,sort,disc,skip}]` before each block; the song list is the `% [sf:song:slug]` marks that follow. `admin/estructura-cantoral.mjs` (shared by server and browser) reads it, and deduces it for documents that predate the marks. `sections` are followed whole, so "Actualizar letras" asks about their new songs; the ones rejected go to `skip`.
- An own cover is stored as `portadas/cubierta-<hash>.<pdf|png|jpg>`; a PDF also gets a `-vista.png` preview when the machine can render one.
- A songbook is a `.cgsf` document ("cantoral Grupo San Francisco"; the editor also opens the earlier `.cantoral` extension): a ZIP (`admin/cantoral-zip.js`) holding `cantoral.tex`, its layout, used images, covers, fonts and chord diagrams. The PDF is never stored in it: compiling downloads it as a separate file. It must never contain absolute paths, and `lualatex cantoral.tex` must work in the unzipped folder. `generador_cantoral/` holds only the generator's templates, fonts and covers: nothing the panel does may write there.
- `admin/cantoral-docs.js` unpacks each opened document into its own working folder (`<user cache>/sf_songs_cantorales/abiertos/<id>`, removed after 30 days unused); every `/api/cantoral-editor/*` endpoint works on that id. The browser writes the packed file to disk with the File System Access API, or downloads it where that is missing. `makePortable()` turns generator output and old loose `.tex` files into relative paths plus copied assets.
- Documents from other people are untrusted, because opening one runs LuaLaTeX. `trustKey()` asks once per unknown preamble or unusual body command; new commands emitted in the document body must be added to `BODY_COMMANDS`.
- The `.tex` is the source of truth; `cantoral.layout.json` is extracted from it on save, keyed by song slug (breaks, blanks, images, removed verse gaps and end-of-song gaps). "Refresh lyrics" regenerates the `.tex` from the local song JSON plus that layout, reading title, edition and other options back from the `.tex` (`readOptions()` in `admin/estructura-cantoral.mjs`), and shows the differences before applying. Other hand edits to the `.tex` are lost.
- Images inserted in the editor are copied into the document's `imagenes/` and written as one `.tex` line tagged `% [sf:image:file|w|h|lock]`, plus an optional `|l,t,r,b` crop (fractions of the original; `w`/`h` are then the visible size, and the file itself is never cropped) and an optional `|2col` for images spanning both columns (they reserve height only in their own column; `findOverlaps()` flags the ones covering the other column). `buildImageLine()` in `admin/editor/` and `imageTex()` in `generador-cantoral.mjs` must emit the same line. Blanks work the same way (`buildBlankLine()` / `opTex()`): `% [sf:blank]` has the default height and `% [sf:blank:mm]` a custom one.
- The start screen lists recent songbooks (`changeRecent()`): file handles kept in IndexedDB next to the image folder's, never copies, so it only exists where the File System Access API does.
- The image picker greys out images already placed on a page (`findUsedImages()`) and `insertImage()` asks before repeating one. They are matched by content; images converted on insertion (WebP, rotated photos) only by name.
- Layout edits are re-anchored to changed lyrics by `findEditTarget()` (`generador-cantoral.mjs`), using the neighbouring-line context stored by `annotateEditsContext()` (`maquetacion-cantoral.mjs`).
- Optional chord sheets at the end of the book come from `admin/hojas-acordes.mjs`, shared by the editor, the picker (`admin/selector-acordes.mjs`) and the generator. It lays out diagrams from `data/chords.json` in mm and translates the SVG of `renderChordSvg()` to TikZ, so new SVG element types there need support in `diagramToTikz()`. The block sits before `\end{document}` between `% [sf:chords:{config}]` and `% [sf:chords-end]`; each row carries its own data in `% [sf:chordrow:…]`, which is what the editor draws. The config is saved as `chords` in the layout; `sheets` in `composeBook()` overrides it (`null` = none). A document may carry diagrams this machine lacks: `mergeChords()`.
- The editor's page view reproduces TeX column breaking (`breakIntoColumns`) from real line measurements made by LuaLaTeX (`/api/cantoral-editor/metrics`). Pixel constants are only a fallback until those arrive.
- `.a5-page` font sizes are the real LaTeX ones (pt × 96/72.27) and `font-optical-sizing: none` keeps DM Sans in the variant LaTeX uses; without it text comes out about 4 % narrower. `TEXT_BASELINE` maps each kind of line to its CSS baseline: recalibrate it if those sizes or paddings change.
- `SECTION_TITLE_H` in the editor and `.wy-section-heading` in the CSS reproduce `\cabeceraseccion`; the size steps of long cover titles are duplicated in `renderCoverPage()` and `groupCover()`.
- There are two optional indexes, consecutive and with the same macros: by title (`indice`, which also lists parts, discs and chord sheets) and by first line (`primeras`, off by default). They are told apart by their title: `INDEX_TITLE` / `FIRST_LINES_TITLE` in `estructura-cantoral.mjs`. `firstLine()` reads the phrase from the song's rendered LaTeX, so it also works for songs that keep their own text.
- Index rows are placed from positions LuaLaTeX measures by compiling only the indexes (`measureIndex()` in `admin/server.js`, returned by `/metrics` as `index`); `INDEX_BASELINE` in `admin/editor/nucleo.js` maps each baseline to its CSS row, so changing font sizes or padding of `.wy-idx-*` means recalibrating it (and `INDEX_ROW`, used without LuaLaTeX, if the LaTeX of the index changes).
- Black-and-white mode is part of the document: a block between `% [sf:bn]` and `% [sf:bn-end]` at the end of the preamble (`admin/estilo-bn.mjs`) that redefines colours and ornaments, plus `portadas/*-bn.png` covers: line drawings from `images/portadas-bn/` when the album has one, otherwise derived from the colour cover in the browser. It must not change any measurement: the server strips it before measuring (`withoutBnStyle()`). The editor mirrors it with the `.a5-bn` rules in `admin/estilos/cantoral-pagina.css`; new colours in the preamble need both.
- The editor's tutorial (`admin/tutorial-cantoral.mjs`, opened only by the `?` button) is a guided tour on the editor itself: each step in `admin/tutorial-escenas.mjs` lights up real elements by selector and its `play(t)` operates them with an animated cursor while a bubble beside the element says what is being done, or waits for the reader ("Pruébalo tú"). It runs on a small practice songbook: `practiceEditor` (`admin/editor/practicas.js`) sets the open document aside and restores it on exit. While `practice` is set, saving, compiling, linking a folder and refreshing lyrics are simulated, and async editor actions compare `practiceTurn` before applying their result, so a step left halfway never touches the user's document; new async actions reachable from a step need the same check. When an editor feature changes, is added or is removed, or an id/class used as a target is renamed, update its step.
- A preamble fix has to reach existing documents too: add it to `plantillas/preambulo.tex` and to `upgradeLegacyLayoutTex()` in `admin/editor/`, which runs on open and save.
