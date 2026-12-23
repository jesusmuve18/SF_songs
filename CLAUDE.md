# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

SF_songs is the songbook of the Grupo San Francisco (Granada): songs and psalms with chords, published as a static site on GitHub Pages (https://jesusmuve18.github.io/SF_songs/), plus a local admin panel and a LaTeX generator for the printed songbook ("cantoral"). UI text, comments and commit messages are in Spanish.

It is plain HTML/CSS/ES modules, dependency-free Node scripts and standard-library Python. There is no `package.json`, bundler, linter or test suite.

`README.md` is largely outdated: it describes `.dat` songs, `scripts/generate.sh`, `python/` and `cpp/`, none of which exist any more. `generador_cantoral/LEEME.txt` also mentions `.dat` files and XeLaTeX; songs are now JSON and the admin server compiles with LuaLaTeX. `apuntes.txt` holds the owner's TODO list.

## Commands

```bash
node scripts/build-db.js             # data/songs/**/*.json + data/sections.json -> data/db.json
node scripts/build-salmos-db.js      # data/salmos/*.json -> data/salmos-db.json
node scripts/bump-cache.js           # rewrites ?v=... on CSS/JS links in the root HTML pages
node admin/server.js                 # admin panel on http://localhost:3456 (override with PORT)
./admin/start.sh                     # same, but first runs git pull --rebase --autostash and opens a browser
python3 -m http.server               # serves the public site (pages use fetch and ES modules, so file:// fails)
```

Printed songbook (needs `lualatex`; run it twice so indexes and links resolve):

```bash
cd generador_cantoral
python3 cantoral_oficial.py .. --salida cantoral_oficial.tex --layout cantoral_oficial.layout.json
lualatex -interaction=nonstopmode -halt-on-error cantoral_oficial.tex
```

To check markup or rendering changes, use `data/songs/test/prueba-marcas.json`. The `test` section is hidden from the index, but its songs are still built and open at `cancion.html?id=prueba-marcas`.

## Data flow

The individual JSON files are the source of truth; `data/db.json` and `data/salmos-db.json` are generated but committed, because the site reads them directly. Never edit them by hand.

There are three ways content changes:

1. **Local admin panel** (`admin/server.js`): writes the JSON file and rebuilds the database in-process. Its publish action (`/api/git/push`) runs `bump-cache`, `git add -A`, commit, pull with rebase, and push, so it publishes everything in the working tree.
2. **Mobile editors** (`editar.html`, `editar-salmos.html`): commit source JSON straight to `main` through the GitHub contents API, with a token kept in `localStorage` (`sf_gh_token`). They do not touch the generated databases.
3. **Direct edits**: run the matching build script afterwards.

`.github/workflows/build-db.yml` rebuilds both databases when song, section or psalm sources are pushed to `main`, and commits the result with `[skip-db]`, which prevents the job from running again. The remote can therefore be ahead of a local clone.

The database `version` is a hash of the content, so rebuilding unchanged sources should produce no diff. Keep the builds deterministic.

## Songs

- A song lives at `data/songs/<section>/<slug>.json`, where the slug is `titulo-en-kebab_autor-en-kebab` (`makeSlug`). The filename is the song's public id, used in `cancion.html?id=`, saved sessions, recents and the cantoral `.layout.json` files. Changing title or author in an editor renames the file and changes that id.
- `data/sections.json` defines section order, names, `sort` (`alpha`, or `order` to use each song's `order` field) and `hidden`. Folders not listed there are appended automatically.
- Lines are limited to 39 visible characters. The editors enforce this; the build script does not.
- `content` is monospaced text with chord lines above lyric lines. A line counts as chords only if every token is a chord or a reserved word. `[Acordes]` and `[NoAcordes]` force the interpretation of the next line.
- Block tags are `[Estribillo]`, `[Puente]`, `[Fijo]` and `[Comentario]`, each closed by `[Fin…]`; only `Fijo` can contain other blocks. `[CambioTono{+2}]` changes key mid-song.
- `reducedContent` is an optional short version. `defaultWebVersion` and `defaultCantoralVersion` choose which version the website and the printed book use.

**Chord and markup parsing is duplicated.** `scripts/markup.js` and `scripts/build-db.js` are the reference, but a change to tags, chord syntax or reserved words also has to be considered in `admin/app.js`, `javascript/editar_movil.js` and `generador_cantoral/cantoral.py`. Psalms have their own chord parsers in `scripts/build-salmos-db.js`, `admin/salmos-admin.js` and `javascript/editar_salmos_movil.js`.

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

- `cantoral.py` generates a configurable book by section and also provides the song parser. `cantoral_oficial.py` imports from it and produces the official edition: General and Oración merged alphabetically, followed by the albums.
- The admin's cantoral editor works on a `.tex` file and, on save, extracts manual layout (breaks, blanks, images, removed verse gaps and end-of-song gaps) into `<name>.layout.json`, keyed by song slug. "Refresh lyrics" regenerates the `.tex` from the song JSON plus that layout, so other hand edits to the `.tex` are lost.
- Images inserted in the editor are copied into `generador_cantoral/imagenes/` and written as one `.tex` line tagged `% [sf:image:file|w|h|lock]`, plus an optional `|l,t,r,b` crop (fractions of the original; `w`/`h` are then the visible size, and the file itself is never cropped) and an optional `|2col` for images spanning both columns (they reserve height only in their own column; `findOverlaps()` flags the ones covering the other column). `buildImageLine()` in `admin/cantoral-editor.js` and `image_op_tex()` in `cantoral_oficial.py` must emit the same line. Blanks work the same way (`buildBlankLine()` / `op_tex()`): `% [sf:blank]` has the default height and `% [sf:blank:mm]` a custom one.
- Layout edits are re-anchored to changed lyrics by `find_edit_target()` (Python), using the neighbouring-line context stored by `annotateEditsContext()` (`admin/server.js`).
- Optional chord sheets at the end of the book come from `admin/hojas-acordes.mjs`, shared by the browser (editor and `admin/selector-acordes.mjs`, the picker) and Python (`cantoral_oficial.py` runs `scripts/hojas-acordes.mjs` with Node). It lays out diagrams from `data/chords.json` in mm and translates the SVG of `renderChordSvg()` to TikZ, so new SVG element types there need support in `diagramToTikz()`. The block sits before `\end{document}` between `% [sf:chords:{config}]` and `% [sf:chords-end]`; each row carries its own data in `% [sf:chordrow:…]`, which is what the editor draws. The config is saved as `chords` in the `.layout.json`; `--acordes` overrides it (`null` = none).
- The editor's page view reproduces TeX column breaking (`breakIntoColumns`) from real line measurements made by LuaLaTeX (`/api/cantoral-editor/metrics`). Pixel constants are only a fallback until those arrive.
- `cantoral_oficial_editado*` files contain manual layout work. Do not overwrite them with generator output.
