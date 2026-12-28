'use strict';

// Dibuja las dos páginas que se ven

function renderStyledSpans(container, segs) {
    for (const s of segs) {
        const sp = document.createElement('span');
        sp.className = s.cls;
        sp.textContent = s.text;
        container.appendChild(sp);
    }
}

// Imágenes ya cargadas que se reaprovechan al redibujar, para que no parpadeen
let imagePool = [];

function poolImage(src) {
    const i = imagePool.findIndex((img) => img.getAttribute('src') === src);
    if (i !== -1) {
        const [reused] = imagePool.splice(i, 1);
        reused.style.cssText = '';
        reused.className = '';
        return reused;
    }
    const img = document.createElement('img');
    img.setAttribute('src', src);
    img.draggable = false;
    return img;
}

/** Alto máximo, en px, de un verso (con acordes y sin ellos) que ocupa un solo renglón. */
const ONE_LINE_MAX = { lc: 27, lt: 18 };
/** Lo que un encabezado puede pasar de su alto medido, en px, sin que le sobre un renglón. */
const HEADING_SLACK = 12;

function renderSongItem(item) {
    const div = document.createElement('div');
    div.className = 'wy-item';
    div.dataset.line = String(item.lineIdx);

    div.style.top = `${((item.y || 0) + (item.kind in TEXT_BASELINE && state.metrics
        ? (item.kind === 'cancion' ? TITLE_BASELINE : item.base) - TEXT_BASELINE[item.kind] : 0)).toFixed(2)}px`;
    if (item.boxH) {
        div.style.height = `${item.boxH.toFixed(2)}px`;
        div.style.minHeight = '0';
        // Lo que en LaTeX cabe justo en un renglón no debe partirse aquí por una décima de píxel
        if (state.metrics?.lines[state.lines[item.lineIdx]] && item.boxH < ONE_LINE_MAX[item.kind]) div.style.whiteSpace = 'pre';
    }

    if (item.lineIdx !== state.selectedLineIdx && selectedLines().includes(item.lineIdx)) div.classList.add('selected');
    if (item.lineIdx === state.selectedLineIdx) {
        div.classList.add('selected', state.insertPos === 'before' ? 'pos-before' : 'pos-after');
    }

    if (['marker', 'image', 'text'].includes(item.kind)) {
        div.classList.add('wy-draggable');
        div.addEventListener('pointerdown', (ev) => startDrag(ev, item));
        if (item.lineIdx === state.selectedLineIdx && !state.crop && !isMultiple()) div.appendChild(buildMoveButtons());
    }

    div.addEventListener('click', (ev) => {
        if (ev.target.closest('.wy-m-del')) return;
        ev.stopPropagation();
        if ((ev.ctrlKey || ev.metaKey) && canJoin(item.lineIdx) && !state.crop) {
            toggleSelected(item.lineIdx);
            return;
        }
        state.alsoSelected = [];
        state.selectedLineIdx = item.lineIdx;
        // Doble clic (no «dblclick»: el primer clic ya ha vuelto a dibujar la página)
        if (item.kind === 'image' && ev.detail === 2) {
            startCrop();
            return;
        }
        renderSpread();
        updateToolbar();
        if (item.kind === 'text' && ev.detail === 2) el.textContent.focus();
    });

    if (item.kind === 'marker') {
        const cfg = MARKERS[item.marker];
        div.classList.add('wy-marker', cfg.cls);
        if (!state.showMarkers) div.classList.add('wy-marker-hidden');

        const lbl = document.createElement('span');
        lbl.textContent = cfg.label;
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'wy-m-del';
        del.title = 'Quitar';
        del.textContent = '×';
        del.addEventListener('click', (ev) => {
            ev.stopPropagation();
            removeLineAt(item.lineIdx);
        });
        div.appendChild(lbl);
        div.appendChild(del);
        return div;
    }

    if (item.kind === 'text') {
        const { text, h } = item.block;
        div.classList.add('wy-text');
        const body = document.createElement('div');
        body.className = 'wy-text-body';
        styleTextBody(body, item.block);
        renderText(body, text.trimEnd());
        if (!text.trim() && state.showMarkers) {
            body.classList.add('is-empty');
            body.textContent = 'Texto';
        }
        div.classList.toggle('is-overflowing', state.showMarkers && textFitHeight(item.block, columnWidthAt(item.lineIdx)) > h + 0.05);
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'wy-m-del';
        del.title = 'Quitar texto';
        del.textContent = '×';
        del.addEventListener('click', (ev) => {
            ev.stopPropagation();
            removeLineAt(item.lineIdx);
        });
        div.append(body, del);
        return div;
    }

    if (item.kind === 'image') {
        const { file, w, h } = item.image;
        const crop = item.image.crop || NO_CROP;
        const full = fullImageSize(item.image);
        div.classList.add('wy-image');
        if (item.image.wide) {
            div.style.left = `${(((IMG_MAX_WIDE_MM - w) * item.image.x - item.col * COL_STEP_MM) * PX_PER_MM).toFixed(2)}px`;
            div.style.right = 'auto';
            div.style.width = `${(w * PX_PER_MM).toFixed(2)}px`;
            div.classList.toggle('is-overlapping', state.overlaps.has(item.lineIdx));
        }
        const view = document.createElement('div');
        view.className = 'wy-image-view';
        view.style.width = `${(w * PX_PER_MM).toFixed(2)}px`;
        view.style.height = `${(h * PX_PER_MM).toFixed(2)}px`;
        if (!item.image.wide && item.image.x !== 0.5) {
            div.style.justifyContent = 'flex-start';
            view.style.marginLeft = `calc((100% - ${view.style.width}) * ${item.image.x})`;
        }
        const img = poolImage(imageAssetUrl(file));
        img.alt = file;
        img.style.width = `${(full.w * PX_PER_MM).toFixed(2)}px`;
        img.style.height = `${(full.h * PX_PER_MM).toFixed(2)}px`;
        img.style.left = `${(-crop.l * full.w * PX_PER_MM).toFixed(2)}px`;
        img.style.top = `${(-crop.t * full.h * PX_PER_MM).toFixed(2)}px`;
        img.onload = () => {
            state.imageRatios[file] = img.naturalHeight / img.naturalWidth;
            if (state.selectedLineIdx === item.lineIdx) updateToolbar();
        };
        img.onerror = () => {
            div.classList.add('is-missing');
            view.replaceWith(`Falta la imagen ${file}`);
        };
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'wy-m-del';
        del.title = 'Quitar imagen';
        del.textContent = '×';
        del.addEventListener('click', (ev) => {
            ev.stopPropagation();
            removeLineAt(item.lineIdx);
        });
        view.appendChild(img);
        div.appendChild(view);
        div.appendChild(del);
        if (state.crop && state.crop.lineIdx === item.lineIdx) {
            div.classList.add('is-cropping');
            view.appendChild(buildCropOverlay(item.image));
        }
        return div;
    }

    if (item.kind === 'cancion') {
        div.classList.add('wy-cancion');
        const grid = document.createElement('div');
        grid.className = 'wy-cancion-grid';

        const numSpan = document.createElement('span');
        numSpan.className = 'wy-cancion-num';
        numSpan.textContent = `${item.num}.`;

        const rightCol = document.createElement('div');
        rightCol.className = 'wy-cancion-right';

        const titleSpan = document.createElement('div');
        titleSpan.className = 'wy-cancion-title';
        titleSpan.textContent = item.title;
        rightCol.appendChild(titleSpan);

        if (item.author || item.capo) {
            const meta = document.createElement('div');
            meta.className = 'wy-cancion-meta';
            const au = document.createElement('span');
            au.className = 'wy-cancion-author';
            au.textContent = item.author || '';
            const ca = document.createElement('span');
            ca.className = 'wy-cancion-capo';
            ca.textContent = item.capo || '';
            meta.appendChild(au);
            meta.appendChild(ca);
            rightCol.appendChild(meta);
        } else {
            div.classList.add('wy-cancion-no-author');
        }

        grid.appendChild(numSpan);
        grid.appendChild(rightCol);
        div.appendChild(grid);
        return div;
    }

    if (item.kind === 'lc' || (item.kind === 'soloacordes' && item.parsed)) {
        div.classList.add('wy-lc');
        if (item.kind === 'soloacordes') div.classList.add('wy-over');
        if (item.parsed.bold) div.classList.add('is-bold');
        if (item.parsed.italic) div.classList.add('is-italic');

        for (const p of item.parsed.parts) {
            if (p.type === 'pre') {
                const sp = document.createElement('span');
                sp.className = 'wy-pre';
                sp.textContent = p.text;
                div.appendChild(sp);
            } else {
                const wrap = document.createElement('span');
                wrap.className = 'wy-ch-anchor';
                const ch = document.createElement('span');
                ch.className = 'wy-ch-float';
                renderStyledSpans(ch, p.chordSegs);
                const ly = document.createElement('span');
                ly.className = 'wy-ch-lyric';
                ly.textContent = p.lyric || '\u00A0';
                wrap.appendChild(ch);
                wrap.appendChild(ly);
                div.appendChild(wrap);
            }
        }
        return div;
    }

    if (item.kind === 'lt') {
        div.classList.add('wy-lt');
        if (item.bold) div.classList.add('is-bold');
        if (item.italic) div.classList.add('is-italic');
        div.textContent = item.text || '\u00A0';
        return div;
    }

    if (item.kind === 'soloacordes') {
        div.classList.add('wy-solo');
        renderStyledSpans(div, item.segs);
        return div;
    }

    if (item.kind === 'comentario') {
        div.classList.add('wy-comment');
        div.textContent = item.text;
        return div;
    }

    if (item.kind === 'estrofa') {
        div.classList.add('wy-estrofa');
        return div;
    }

    if (item.kind === 'fincancion') {
        div.classList.add('wy-fincancion');
        return div;
    }

    return div;
}

/** Raya donde había una línea en blanco de la canción, con un botón para recuperarla. */
function buildRemovedMark({ lineIdx, y }) {
    const mark = document.createElement('div');
    mark.className = 'wy-removed';
    mark.style.top = `${y.toFixed(2)}px`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = 'Línea en blanco borrada: pulsa para recuperarla';
    btn.setAttribute('aria-label', 'Recuperar la línea en blanco borrada');
    btn.innerHTML = '<i class="ico i-undo" aria-hidden="true"></i>';
    btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        restoreLineAt(lineIdx);
    });
    mark.appendChild(btn);
    return mark;
}

/** Portada (página 1). `cover` es la propia, { file }, con la dirección de su imagen en `url`; null, la del grupo. */
function renderCoverPage(container, { title, cover = null, url = null, logoUrl = `${BASE}images/logo_sf.png` }) {
    container.classList.add('a5-page', 'a5-cover');
    if (cover) {
        container.innerHTML = '';
        const view = document.createElement(url ? 'img' : 'p');
        view.className = url ? 'wy-cover-own' : 'wy-cover-missing';
        if (url) {
            view.src = url;
            view.alt = '';
            view.classList.toggle('is-whole', !cover.fill);
        } else {
            view.textContent = cover.file ? (isWeb ? 'Esta portada es un PDF que no se puede mostrar aquí. Cámbiala por una imagen.' : 'Portada propia en PDF. Este ordenador no puede mostrarla aquí, pero saldrá al compilar.') : 'Elige el archivo de la portada';
        }
        container.appendChild(view);
        return;
    }
    container.innerHTML = `
        <svg class="wy-cover-svg" viewBox="0 0 148 210" preserveAspectRatio="none" aria-hidden="true">
            <polygon points="0,14 17,46 0,88" fill="#E99469"/>
            <polygon points="0,0 17,0 17,46 0,14" fill="#1E2D3D"/>
            <polygon points="17,0 34,0 17,46" fill="#E99469"/>
            <polygon points="29,13 52,48 25,22" fill="#1E2D3D"/>
            <polygon points="34,0 52,0 52,48" fill="#F2B476"/>
            <polygon points="52,0 62,0 52,48" fill="#1E2D3D"/>
            <polygon points="62,0 88,0 52,48" fill="#E99469"/>
            <polygon points="88,0 102,0 52,48" fill="#AEC4DB"/>
            <polygon points="86,15 148,0 148,13" fill="#1E2D3D"/>
            <polygon points="102,0 148,0 86,15" fill="#CFDDED"/>
            <polygon points="98,156 0,174 0,179" fill="#1E2D3D"/>
            <polygon points="98,156 0,179 0,184" fill="#E99469"/>
            <polygon points="98,156 0,184 0,202" fill="#1E2D3D"/>
            <polygon points="98,156 16,210 52,210" fill="#AEC4DB"/>
            <polygon points="98,156 52,210 63,210" fill="#F2B476"/>
            <polygon points="98,156 63,210 94,210" fill="#1E2D3D"/>
            <polygon points="98,156 106,210 115,210" fill="#1E2D3D"/>
            <polygon points="98,156 132,210 148,210 148,200" fill="#E99469"/>
            <polygon points="98,156 148,200 148,188" fill="#1E2D3D"/>
            <polygon points="98,156 148,188 148,184" fill="#ECD189"/>
        </svg>
        <div class="wy-cover-inner">
            <div class="wy-cover-badge">
                <img alt="Logo SF">
            </div>
            <div class="wy-cover-title"></div>
            <div class="wy-cover-sub">GRUPO SAN FRANCISCO</div>
            <div class="wy-cover-city">GRANADA</div>
        </div>
    `;
    const logo = container.querySelector('.wy-cover-badge img');
    logo.onerror = () => {
        logo.onerror = null;
        logo.src = `${BASE}images/logo_sf.png`;
    };
    logo.src = logoUrl;
    const heading = container.querySelector('.wy-cover-title');
    heading.textContent = title.toUpperCase();
    if (title.length > 16) heading.classList.add(title.length <= 36 ? 'is-long' : 'is-longer'); // como en groupCover() de generador-cantoral.mjs
}

/** Presentación y datos de la edición (página 2). */
function renderPresentationPage(container, { edicion, presentacion }) {
    container.classList.add('a5-page', 'a5-presentation');
    container.innerHTML = `
        <div class="wy-pres-center">
            <div class="wy-pres-rule"></div>
            <div class="wy-pres-quote"></div>
            <div class="wy-pres-rule"></div>
        </div>
        <div class="wy-pres-footer">
            <strong></strong>
            <span>Grupo San Francisco · Camino de Ronda 65, 18004, Granada</span>
            <span>www.gruposanfrancisco.org</span>
        </div>
    `;
    container.querySelector('.wy-pres-quote').textContent = presentacion.trim() || '¡Señor, hazme instrumento de tu Paz!';
    container.querySelector('strong').textContent = edicion;
}

/**
 * TeX aprieta los espacios hasta un tercio para que un título entre en sus líneas; el navegador lo parte antes. Se
 * aprietan aquí también en los encabezados que ocupan más de lo que ha medido LuaLaTeX.
 */
function fitHeadings(root) {
    const isTall = (head) => head.firstChild.offsetHeight > head.clientHeight + HEADING_SLACK;
    for (const head of [...root.querySelectorAll('.wy-cancion[style*="height"]')].filter(isTall)) {
        for (let step = 2; step <= 13 && isTall(head); step++) {
            head.style.wordSpacing = `${-Math.min(step, 9) / 100}em`;
            head.style.letterSpacing = `${-Math.max(0, step - 9) / 200}em`; // y, si no basta, un pelo las letras
        }
        if (isTall(head)) head.style.wordSpacing = head.style.letterSpacing = '';
    }
}

/** Dirección de la imagen con la que se ve una portada propia del cantoral abierto. */
function ownCoverUrl(cover) {
    return cover ? assetUrl('portadas', cover.file.replace(/\.pdf$/, '-vista.png')) : null;
}

/** Color de un apartado, o su gris en blanco y negro. */
function blockColor({ color, gray }) {
    return state.isBn ? `rgb(${Array(3).fill(Math.round(gray * 255)).join(', ')})` : color;
}

/** Si encima de su color hay que escribir en blanco: el límite de \ponercolor en el preámbulo. */
const isDark = ({ gray }) => gray < 0.55;

function renderPageInto(container, page, isOdd) {
    container.innerHTML = '';
    container.className = `a5-page ${isOdd ? 'a5-odd' : 'a5-even'}`;
    container.onclick = null;
    if (!page) {
        container.classList.add('a5-blank-slot');
        return;
    }

    container.classList.toggle('a5-bn', state.isBn);
    container.style.setProperty('--wy-chord', state.isBn ? '#757575' : state.chordColor);

    container.style.removeProperty('--wy-section');
    if (page.style) container.style.setProperty('--wy-section', blockColor(page.style));

    if (page.kind === 'cover') {
        renderCoverPage(container, {
            title: state.texts.titulo,
            cover: state.cover,
            url: ownCoverUrl(state.cover),
            logoUrl: assetUrl('portadas', `logo_portada${state.isBn ? '-bn' : ''}.png`),
        });
        // Sin programa que dibuje el PDF no hay imagen: se dice en vez de dejar la página rota
        const view = container.querySelector('.wy-cover-own');
        if (view) view.onerror = () => renderCoverPage(container, { title: '', cover: state.cover });
        return;
    }

    if (page.kind === 'presentation') {
        renderPresentationPage(container, state.texts);
        return;
    }

    // Cabecera en banda (sin cabecera superior)
    if (page.banner) {
        const banner = document.createElement('div');
        banner.className = `wy-album-banner${page.style && isDark(page.style) ? ' is-dark' : ''}`;
        banner.innerHTML = `
            <div class="wy-album-text">
                <div class="wy-album-eyebrow"></div>
                <div class="wy-album-title"></div>
            </div>
        `;
        const { image, text } = page.banner;
        if (image) {
            const cover = poolImage(assetUrl('portadas', state.isBn ? bnName(image) : image));
            cover.className = 'wy-album-cover';
            cover.alt = '';
            banner.prepend(cover);
        }
        banner.classList.toggle('is-plain', !image);
        const eyebrow = banner.querySelector('.wy-album-eyebrow');
        eyebrow.textContent = text.toUpperCase();
        eyebrow.classList.toggle('hidden', !text);
        banner.querySelector('.wy-album-title').textContent = page.banner.title;
        container.appendChild(banner);
    } else if (!page.free?.isClean) {
        // Cabecera normal
        const hdr = document.createElement('div');
        hdr.className = 'wy-page-header';
        hdr.textContent = isOdd ? (page.sectionHeader || '') : 'Cantoral Grupo San Francisco Granada';
        container.appendChild(hdr);
    }

    // Uñero azul en el canto exterior
    if (page.thumb && !page.banner) { // la página de la banda no lleva pestaña
        const tab = document.createElement('div');
        tab.className = `wy-thumb ${isOdd ? 'wy-thumb-right' : 'wy-thumb-left'}`;
        tab.style.top = `${(page.thumb.y / 210) * 100}%`;
        tab.textContent = page.thumb.letter;
        if (page.style) {
            tab.style.background = blockColor(page.style);
            if (isDark(page.style)) tab.style.color = '#fff';
        }
        container.appendChild(tab);
    }

    // Franja del apartado al pie
    if (page.style?.band) {
        const band = document.createElement('div');
        band.className = 'wy-band';
        band.style.background = blockColor(page.style);
        container.appendChild(band);
    }

    // Cuerpo de página
    const body = document.createElement('div');
    body.className = 'wy-page-body' + (page.banner ? ' has-banner' : '');

    if (page.kind === 'chords') {
        // El módulo se carga al arrancar; si aún no ha llegado, la página se vuelve a pintar entonces
        body.innerHTML = chordSheets ? page.rows.map(chordSheets.rowToSvg).join('') : '';
    }

    if (page.kind === 'index' && page.isFirstIndex) {
        const h = document.createElement('div');
        h.className = 'wy-index-heading';
        h.textContent = page.sectionHeader;
        body.appendChild(h);
    } else if (page.sectionTitle) {
        const h = document.createElement('div');
        h.className = 'wy-section-heading';
        h.textContent = page.sectionTitle;
        body.appendChild(h);
    }

    const colsWrap = document.createElement('div');
    colsWrap.className = 'wy-cols' + (page.kind === 'index' ? ' wy-cols-index' : page.free?.isSingle ? ' is-single' : '');

    for (let c = 0; c < (page.free?.isSingle ? 1 : 2); c++) {
        const colEl = document.createElement('div');
        colEl.className = 'wy-col';
        const items = page.cols[c] || [];

        if (page.kind === 'index') {
            const place = (row, it) => {
                if (it.base !== undefined) row.style.top = `${(it.base - INDEX_BASELINE[it.kind]).toFixed(2)}px`;
                colEl.appendChild(row);
            };
            for (const it of items) {
                if (it.kind === 'letter') {
                    const row = document.createElement('div');
                    row.className = 'wy-idx-letter';
                    row.innerHTML = `<span class="wy-idx-circle"></span><span class="wy-idx-rule"></span>`;
                    row.querySelector('.wy-idx-circle').textContent = it.letter;
                    place(row, it);
                } else if (it.kind === 'subsec') {
                    const row = document.createElement('div');
                    row.className = 'wy-idx-subsec';
                    row.textContent = it.title;
                    if (it.color && !state.isBn) row.style.borderColor = it.color;
                    place(row, it);
                } else if (it.kind === 'entry') {
                    const row = document.createElement('div');
                    row.className = 'wy-idx-entry';
                    row.innerHTML = `<span class="wy-idx-num"></span><span class="wy-idx-title"></span><span class="wy-idx-pg"></span>`;
                    row.querySelector('.wy-idx-num').textContent = it.label;
                    row.querySelector('.wy-idx-num').style.minWidth = `${(it.numMm * PX_PER_MM).toFixed(2)}px`;
                    row.querySelector('.wy-idx-title').textContent = it.title;
                    row.querySelector('.wy-idx-pg').textContent = String(it.pageNum);
                    row.dataset.page = String(it.pageNum);
                    row.addEventListener('click', () => {
                        if (typeof it.pageNum === 'number') goToPage(it.pageNum);
                    });
                    place(row, it);
                } else if (it.kind === 'albumEntry') {
                    const row = document.createElement('div');
                    row.className = 'wy-idx-entry wy-idx-album';
                    row.innerHTML = `<span class="wy-idx-title"></span><span class="wy-idx-pg"></span>`;
                    row.querySelector('.wy-idx-title').textContent = it.title;
                    row.querySelector('.wy-idx-pg').textContent = String(it.pageNum);
                    row.dataset.page = String(it.pageNum);
                    row.addEventListener('click', () => {
                        if (typeof it.pageNum === 'number') goToPage(it.pageNum);
                    });
                    place(row, it);
                }
            }
        } else {
            for (const it of items) {
                colEl.appendChild(renderSongItem(it));
            }
        }

        if (page.removed && state.showMarkers) {
            for (const mark of page.removed) if (mark.col === c) colEl.appendChild(buildRemovedMark(mark));
        }

        colsWrap.appendChild(colEl);
    }

    body.appendChild(colsWrap);
    container.appendChild(body);

    if (page.free) {
        container.onclick = () => selectFreePage(page.free.line);
        if (state.showMarkers) markFreePage(container, page);
        if (page.free.isClean) return;
    }

    // Pie con número de página
    const ftr = document.createElement('div');
    ftr.className = 'wy-page-footer';
    ftr.textContent = String(page.pageNum);
    container.appendChild(ftr);
}

function selectFreePage(line) {
    state.selectedLineIdx = line;
    renderSpread();
    updateToolbar();
}

/** Etiqueta de una página añadida y, si no tiene nada, qué hacer con ella. */
function markFreePage(container, page) {
    const isSelected = state.selectedLineIdx === page.free.line;
    container.classList.toggle('is-free-selected', isSelected);
    if (state.lineToPage[page.free.line] === page.pageNum) {
        const label = document.createElement('div');
        label.className = 'wy-free-label';
        label.textContent = 'Página añadida';
        const del = document.createElement('button');
        del.type = 'button';
        del.title = 'Quitar la página, con lo que tenga';
        del.setAttribute('aria-label', del.title);
        del.textContent = '×';
        del.addEventListener('click', (ev) => {
            ev.stopPropagation();
            removeLineAt(page.free.line);
        });
        label.append(del);
        container.append(label);
    }
    if (page.cols.flat().length > 0) return;
    const hint = document.createElement('div');
    hint.className = 'wy-free-hint';
    hint.textContent = isSelected ? 'Inserta aquí textos, imágenes, líneas en blanco o saltos' : 'Pulsa en la página para añadirle algo';
    container.append(hint);
}

function getMaxSpreadIndex() {
    return Math.floor(state.pages.length / 2);
}

function renderSpread() {
    const maxSpread = getMaxSpreadIndex();
    state.spreadIndex = Math.max(0, Math.min(maxSpread, state.spreadIndex));

    const leftPageNum = state.spreadIndex === 0 ? null : state.spreadIndex * 2;
    const rightPageNum = state.spreadIndex === 0 ? 1 : state.spreadIndex * 2 + 1;

    const leftPage = leftPageNum && leftPageNum <= state.pages.length ? state.pages[leftPageNum - 1] : null;
    const rightPage = rightPageNum && rightPageNum <= state.pages.length ? state.pages[rightPageNum - 1] : null;

    imagePool = Array.from(el.spread.querySelectorAll('.wy-image img, .wy-album-cover'));
    renderPageInto(el.pageLeft, leftPage, false);
    renderPageInto(el.pageRight, rightPage, true);
    imagePool = [];

    const activeNum = leftPage ? leftPage.pageNum : (rightPage ? rightPage.pageNum : 1);
    el.inputPageJump.value = String(activeNum);
    el.inputPageJump.max = String(Math.max(1, state.pages.length));
    if (leftPage && rightPage) {
        el.spreadLabel.textContent = `– ${rightPage.pageNum} de ${state.pages.length}`;
    } else {
        el.spreadLabel.textContent = `de ${state.pages.length}`;
    }

    const atStart = state.spreadIndex <= 0;
    const atEnd = state.spreadIndex >= maxSpread;
    el.btnPrevSpread.disabled = atStart;
    el.btnNextSpread.disabled = atEnd;

    applyZoom();
    resolveChordCollisions();
}

function resolveChordCollisions(root = el.spread, scale = state.zoomScale || 1) {
    fitHeadings(root);
    // Replica exacta del algoritmo \chordx de LaTeX: si dos acordes se solapan, desplaza el siguiente a la derecha
    const minGapPx = 3.8;
    const lcs = root.querySelectorAll('.wy-lc');
    for (const lc of lcs) {
        const floats = lc.querySelectorAll('.wy-ch-float');
        if (floats.length < 2) continue;
        let prevRight = -Infinity;
        for (const f of floats) {
            f.style.transform = '';
            const r = f.getBoundingClientRect();
            const leftLogical = r.left / scale;
            const widthLogical = r.width / scale;
            if (leftLogical < prevRight + minGapPx) {
                const shift = (prevRight + minGapPx) - leftLogical;
                f.style.transform = `translateX(${shift.toFixed(2)}px)`;
                prevRight = leftLogical + shift + widthLogical;
            } else {
                prevRight = leftLogical + widthLogical;
            }
        }
    }
}

function applyZoom(anchorClientX = null, anchorClientY = null) {
    const vw = el.viewport.clientWidth;
    const vh = el.viewport.clientHeight;
    if (!vw || !vh) return;
    const spreadW = A5_W * 2 + 4;
    const spreadH = A5_H;
    const prevScale = state.zoomScale || 1;

    if (state.zoomMode === 'fit') {
        const scale = Math.min((vw - 116) / spreadW, (vh - 36) / spreadH);
        state.zoomScale = Math.max(0.35, Math.min(1.4, scale));
    }

    const s = state.zoomScale;
    el.btnZoomFit.textContent = `${Math.round(s * 100)} %`;
    setRange(el.zoomRange, Math.round(s * 100));
    let relX = 0.5;
    let relY = 0.5;
    if (anchorClientX !== null && anchorClientY !== null && el.spreadSizer) {
        const sizerRect = el.spreadSizer.getBoundingClientRect();
        if (sizerRect.width > 0 && sizerRect.height > 0) {
            relX = (anchorClientX - sizerRect.left) / sizerRect.width;
            relY = (anchorClientY - sizerRect.top) / sizerRect.height;
        }
    }

    if (el.spreadSizer) {
        el.spreadSizer.style.width = `${(spreadW * s).toFixed(1)}px`;
        el.spreadSizer.style.height = `${(spreadH * s).toFixed(1)}px`;
    }
    el.spread.style.width = `${spreadW}px`;
    el.spread.style.height = `${spreadH}px`;
    el.spread.style.transform = `scale(${s.toFixed(4)})`;

    if (anchorClientX !== null && anchorClientY !== null && s !== prevScale && el.spreadSizer) {
        const vpRect = el.viewport.getBoundingClientRect();
        const sizerRect = el.spreadSizer.getBoundingClientRect();
        const targetX = (el.viewport.scrollLeft + (sizerRect.left - vpRect.left)) + relX * (spreadW * s) - (anchorClientX - vpRect.left);
        const targetY = (el.viewport.scrollTop + (sizerRect.top - vpRect.top)) + relY * (spreadH * s) - (anchorClientY - vpRect.top);
        el.viewport.scrollLeft = Math.max(0, targetX);
        el.viewport.scrollTop = Math.max(0, targetY);
    }
}

function setManualZoom(newScale, anchorClientX = null, anchorClientY = null) {
    state.zoomMode = 'manual';
    state.zoomScale = Math.max(0.35, Math.min(2.4, newScale));
    applyZoom(anchorClientX, anchorClientY);
}

function goToPage(pageNum) {
    const clamped = Math.max(1, Math.min(state.pages.length, Number(pageNum) || 1));
    state.spreadIndex = Math.floor(clamped / 2);
    renderSpread();
}
