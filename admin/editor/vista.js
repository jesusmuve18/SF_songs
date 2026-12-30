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

/** Amplía una línea de una canción, con la variante de cada letra que LaTeX elige por su tamaño (opsz). */
function resizeItem(div, size, k) {
    div.classList.add('is-resized');
    div.style.zoom = k.toFixed(4);
    for (const [name, points] of Object.entries({ verse: size, chord: 8.3 * k, title: 10.2 * k, small: 8 * k })) {
        div.style.setProperty(`--opsz-${name}`, String(Math.min(40, Math.max(9, points)).toFixed(2)));
    }
}

/** Lo que un encabezado puede pasar de su alto medido, en px, sin que le sobre un renglón. */
const HEADING_SLACK = 12;

/** Lo que hace más alto un renglón con acordes, cuando el verso se parte en varios. */
function addStrut(node) {
    const strut = document.createElement('i');
    strut.className = 'wy-strut';
    node.append(strut);
}

/** Escribe un trozo de letra, con una marca donde se unen dos versos. */
function addVerse(node, text) {
    text.split(JOINT).forEach((piece, i) => {
        if (i > 0) {
            const joint = document.createElement('span');
            joint.className = 'wy-joint';
            node.append(joint);
        }
        node.append(piece);
    });
}

/** La imagen que va detrás del texto (o su botón de quitar o mover), si se ha pulsado en ella y no en la letra que tiene encima. */
function imageBehind(div, { clientX: x, clientY: y }) {
    const node = document.elementsFromPoint(x, y).find((n) => n.closest('.wy-image.is-back'));
    if (!node) return null;
    const button = node.closest('button');
    if (button) return button;
    const range = document.createRange();
    range.selectNodeContents(div);
    return Array.from(range.getClientRects()).some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) ? null : node.closest('.wy-image');
}

/** En el verso elegido, el botón que lo une con el de encima. */
function buildJoinButton(lineIdx) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'wy-join-up';
    button.title = 'Unir con el verso de encima (J)';
    button.setAttribute('aria-label', button.title);
    button.innerHTML = '<i class="ico i-join" aria-hidden="true"></i>';
    button.addEventListener('click', (ev) => {
        ev.stopPropagation();
        joinWithPrevious(lineIdx);
    });
    return button;
}

/** En las uniones de una línea, el botón que las separa. */
function addJointButtons(div, lineIdx) {
    div.querySelectorAll('.wy-joint').forEach((joint, n) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.title = 'Separar los versos';
        button.setAttribute('aria-label', button.title);
        button.innerHTML = '<i class="ico i-split" aria-hidden="true"></i>';
        button.addEventListener('click', (ev) => {
            ev.stopPropagation();
            separateLine(lineIdx, n);
        });
        joint.classList.add('is-marked');
        joint.append(button);
    });
}

/** Un verso con acordes partido en varios renglones: solo se parte entre palabras, aunque un acorde caiga en medio de una. */
function renderWrappedVerse(div, parts) {
    addStrut(div);
    let word = null;
    for (const part of parts) {
        if (!word) div.append(word = document.createElement('span'));
        if (part.type === 'ch') {
            word.classList.add('wy-word');
            const anchor = document.createElement('span');
            anchor.className = 'wy-ch-anchor';
            addStrut(anchor);
            const chord = document.createElement('span');
            chord.className = 'wy-ch-float';
            renderStyledSpans(chord, part.chordSegs);
            anchor.append(chord);
            word.append(anchor);
        }
        const [first, ...rest] = (part.type === 'ch' ? part.lyric : part.text).split(' ');
        addVerse(word, first);
        for (const text of rest) {
            word = document.createElement('span');
            addVerse(word, text);
            div.append(' ', word);
        }
    }
}

/** Pinta en un elemento la marca de un salto o de una línea en blanco, con su botón de quitar. */
function fillMarker(div, marker, remove) {
    div.classList.add('wy-marker', MARKERS[marker].cls);
    if (!state.showMarkers) div.classList.add('wy-marker-hidden');
    const label = document.createElement('span');
    label.textContent = MARKERS[marker].label;
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'wy-m-del';
    del.title = 'Quitar';
    del.textContent = '×';
    del.addEventListener('click', (ev) => {
        ev.stopPropagation();
        remove();
    });
    div.append(label, del);
}

function renderSongItem(item) {
    const div = document.createElement('div');
    div.className = 'wy-item';
    div.dataset.line = String(item.lineIdx);

    // Con otro tamaño de letra se dibuja como siempre y se amplía: las medidas de aquí dentro son las de antes de ampliar
    const k = item.kind in TEXT_BASELINE ? item.look.size / structure.USUAL_LOOK.size : 1;
    if (k !== 1) resizeItem(div, item.look.size, k);
    const isWrapped = item.kind in WRAPPED_BASELINE && item.rows > 1;
    const baseline = isWrapped ? WRAPPED_BASELINE[item.kind] : TEXT_BASELINE[item.kind];
    div.style.top = `${((item.y || 0) / k + (item.kind in TEXT_BASELINE && (state.metrics || isWrapped)
        ? (item.kind === 'cancion' ? TITLE_BASELINE : item.base / k) - baseline : 0)).toFixed(2)}px`;
    if (item.boxH) {
        div.style.height = `${(item.boxH / k).toFixed(2)}px`;
        div.style.minHeight = '0';
        // Lo que en LaTeX cabe justo en un renglón no debe partirse aquí por una décima de píxel
        if (item.rows === 1 && ['lc', 'lt'].includes(item.kind)) div.style.whiteSpace = 'pre';
    }

    div.classList.toggle('is-wrapped', isWrapped);

    if (item.lineIdx !== state.selectedLineIdx && selectedLines().includes(item.lineIdx)) div.classList.add('selected');
    if (item.lineIdx === state.selectedLineIdx) {
        div.classList.add('selected', state.insertPos === 'before' ? 'pos-before' : 'pos-after');
    }

    if (item.lineIdx === state.selectedLineIdx && state.showMarkers && previousVerse(item.lineIdx) !== null) div.append(buildJoinButton(item.lineIdx));

    if (['marker', 'image', 'text'].includes(item.kind)) {
        div.classList.add('wy-draggable');
        div.addEventListener('pointerdown', (ev) => startDrag(ev, item));
        if (item.lineIdx === state.selectedLineIdx && !state.crop && !isMultiple()) div.appendChild(buildMoveButtons());
    }
    if (item.kind !== 'image') { // una imagen de detrás se arrastra por donde no hay letra
        div.addEventListener('pointerdown', (ev) => {
            const behind = imageBehind(div, ev);
            if (behind?.matches('.wy-image')) behind.dispatchEvent(new PointerEvent('pointerdown', ev));
        });
        div.addEventListener('mousedown', (ev) => { if (imageBehind(div, ev)) ev.preventDefault(); }); // sin seleccionar el texto
    }

    div.addEventListener('click', (ev) => {
        if (ev.target.closest('.wy-m-del')) return;
        ev.stopPropagation();
        const behind = item.kind === 'image' ? null : imageBehind(div, ev);
        if (behind) {
            behind.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: ev.detail, ctrlKey: ev.ctrlKey, metaKey: ev.metaKey })); // el doble clic también
            return;
        }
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
        fillMarker(div, item.marker, () => removeLineAt(item.lineIdx));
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
        if (item.image.layer) {
            div.classList.add(`is-${item.image.layer}`);
            div.style.paddingTop = `${(IMG_GAP_MM * PX_PER_MM).toFixed(2)}px`;
        }
        if (item.image.wide) {
            div.style.left = `${(((IMG_MAX_WIDE_MM - w) * item.image.x - item.col * COL_STEP_MM) * PX_PER_MM).toFixed(2)}px`;
            div.style.right = 'auto';
            div.style.width = `${(w * PX_PER_MM).toFixed(2)}px`;
        }
        div.classList.toggle('is-overlapping', state.overlaps.has(item.lineIdx));
        const view = document.createElement('div');
        view.className = 'wy-image-view';
        view.style.width = `${(w * PX_PER_MM).toFixed(2)}px`;
        view.style.height = `${(h * PX_PER_MM).toFixed(2)}px`;
        if (item.image.layer && !item.image.wide) { // sin tapar el resto de la columna: debajo hay letra que elegir
            div.style.left = `${((columnWidthAt(item.lineIdx) - w) * item.image.x * PX_PER_MM).toFixed(2)}px`;
            div.style.right = 'auto';
        } else if (!item.image.wide && item.image.x !== 0.5) {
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

        if (isWrapped) {
            renderWrappedVerse(div, item.parsed.parts);
            if (state.showMarkers) addJointButtons(div, item.lineIdx);
            return div;
        }
        for (const p of item.parsed.parts) {
            if (p.type === 'pre') {
                const sp = document.createElement('span');
                sp.className = 'wy-pre';
                addVerse(sp, p.text);
                div.appendChild(sp);
            } else {
                const wrap = document.createElement('span');
                wrap.className = 'wy-ch-anchor';
                const ch = document.createElement('span');
                ch.className = 'wy-ch-float';
                renderStyledSpans(ch, p.chordSegs);
                const ly = document.createElement('span');
                ly.className = 'wy-ch-lyric';
                addVerse(ly, p.lyric || '\u00A0');
                wrap.appendChild(ch);
                wrap.appendChild(ly);
                div.appendChild(wrap);
            }
        }
        if (state.showMarkers) addJointButtons(div, item.lineIdx);
        return div;
    }

    if (item.kind === 'lt') {
        div.classList.add('wy-lt');
        if (item.bold) div.classList.add('is-bold');
        if (item.italic) div.classList.add('is-italic');
        addVerse(div, item.text || '\u00A0');
        if (state.showMarkers) addJointButtons(div, item.lineIdx);
        return div;
    }

    if (item.kind === 'soloacordes') {
        div.classList.add('wy-solo');
        renderStyledSpans(div, item.segs);
        return div;
    }

    if (item.kind === 'comentario') {
        div.classList.add('wy-comment');
        div.append(item.text);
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

/** Portada (página 1). `cover` es la propia, { file }, con la dirección de su imagen en `url`; null, la del grupo, con el diseño `style`. */
function renderCoverPage(container, { title, style: styleId, cover = null, url = null, logoUrl = `${BASE}generador_cantoral/portadas/logo_portada.png`, isBn = false }) {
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
    const style = coverArt.coverStyle(styleId);
    const { logo, text } = style;
    const mm = (n) => `${(n * PX_PER_MM).toFixed(2)}px`;
    container.innerHTML = coverArt.coverSvg(style, isBn); // solo números y dibujos propios
    if (logo) {
        const badge = document.createElement('div');
        badge.className = 'wy-cover-logo';
        Object.assign(badge.style, { left: mm(logo.x - logo.radius), top: mm(logo.y - logo.radius), width: mm(2 * logo.radius), height: mm(2 * logo.radius), background: coverArt.cssColor('blue', isBn) });
        const img = document.createElement('img');
        img.alt = '';
        img.style.width = mm(logo.width);
        img.onerror = () => {
            img.onerror = null;
            img.src = `${BASE}images/logo_sf.png`;
        };
        img.src = logoUrl;
        badge.append(img);
        container.append(badge);
    }

    // Las alturas del diseño son las de la línea base, como en el PDF; aquí mandan las cajas de los renglones
    const box = document.createElement('div');
    box.className = 'wy-cover-text';
    box.style.textAlign = text.align;
    let under = 0; // lo que sobra debajo de la línea base de encima, en mm
    const add = (className, content, { size, leading, weight, track = 0, gap = 0, color, bn }) => {
        const node = document.createElement('div');
        node.className = className;
        node.textContent = content;
        const below = coverArt.underBaseline(size, leading) * MM_PER_TEXPT;
        const above = leading * MM_PER_TEXPT - below;
        Object.assign(node.style, {
            fontSize: `${(size * PX_PER_TEXPT).toFixed(2)}px`, lineHeight: `${(leading * PX_PER_TEXPT).toFixed(2)}px`, fontWeight: weight,
            fontVariationSettings: `'opsz' ${Math.min(40, Math.max(9, size))}`, // LaTeX elige la variante óptica por el tamaño
            letterSpacing: `${track / 100}em`, paddingLeft: text.align === 'center' ? `${track / 100}em` : '', // el espacio que sobra tras la última letra, también delante para centrar
            marginTop: gap ? mm(gap - under - above) : '', color: coverArt.cssColor(isBn ? bn : color, isBn),
        });
        box.append(node);
        under = below;
        return above;
    };
    const look = coverArt.titleLook(style);
    const above = add('wy-cover-title', coverArt.titleText(style, title), { ...look, ...coverArt.titleSize(style, title) });
    for (const line of coverArt.coverLines(style)) add('wy-cover-line', line.content, line);
    Object.assign(box.style, { left: mm(text.x), width: mm(text.width), top: mm(text.bottom ? text.bottom + under : text.baseline - above) });
    if (text.bottom) box.style.transform = 'translateY(-100%)'; // el título crece hacia arriba
    container.append(box);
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

/** Pone en una página el color de su apartado y su tono oscuro, el de las cabeceras. Sin color, los de siempre. */
function setSection(page, color) {
    page.style.removeProperty('--wy-section');
    page.style.removeProperty('--wy-shade');
    if (!color) return;
    const hex = color.startsWith('#') ? color : `#${color.match(/\d+/g).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`;
    page.style.setProperty('--wy-section', color);
    if (headArt) page.style.setProperty('--wy-shade', headArt.shadeOf(hex));
}

/** Si encima de su color hay que escribir en blanco: el límite de \ponercolor en el preámbulo. */
const isDark = ({ gray }) => gray < 0.55;

let bannerProbe = null; // para saber si un título cabe en un renglón

/**
 * Cabecera ilustrada de un apartado, igual que en el PDF: su aspecto está en estilos-cabecera.mjs. `cover` es la imagen
 * (un <img>) e `isDarkColor`, si el color del apartado pide letra blanca.
 */
function buildBanner({ title, text, style: styleId }, { isOdd, cover = null, isDarkColor = false, isBn = false }) {
    const style = headArt.headStyle(styleId);
    const spots = headArt.headSpots(style, isOdd, Boolean(cover));
    const mm = (n) => `${(n * PX_PER_MM).toFixed(2)}px`;
    const banner = document.createElement('div');
    banner.className = `wy-album-banner${style.text.isOnSection && !isBn ? ' is-on-section' : ''}${isDarkColor ? ' is-dark' : ''}`;
    banner.innerHTML = headArt.headSvg(style, isOdd, Boolean(cover), isBn); // solo números y dibujos propios
    if (cover) {
        const { top, size, radius, zoom, line } = style.image;
        const frame = document.createElement('div');
        frame.className = 'wy-album-frame';
        Object.assign(frame.style, { left: mm(spots.imageLeft), top: mm(top), width: mm(size), height: mm(size), borderRadius: mm(radius) });
        cover.className = 'wy-album-cover';
        cover.alt = '';
        cover.style.transform = `scale(${zoom})`;
        frame.append(cover);
        const ink = line && headArt.cssColor(isBn ? line.bn : line.color);
        if (ink) { // la mitad de la raya cae por dentro, como en el PDF
            const rim = document.createElement('div');
            rim.className = 'wy-album-frame';
            Object.assign(rim.style, { ...Object.fromEntries(['left', 'top', 'width', 'height', 'borderRadius'].map((key) => [key, frame.style[key]])), outline: `${mm(line.width)} solid ${ink}`, outlineOffset: mm(-line.width / 2) });
            banner.append(frame, rim);
        } else banner.append(frame);
    }

    const look = headArt.headText(style, Boolean(cover));
    const { middle, gap, eyebrow, title: big, longTitle } = look;
    const colors = headArt.textColors(look, isBn);
    const build = (className, content, { size, leading }) => {
        const node = document.createElement('div');
        node.className = className;
        node.textContent = content;
        node.style.color = (className.includes('eyebrow') ? colors.eyebrow : colors.title) || '';
        Object.assign(node.style, { fontSize: `${(size * PX_PER_TEXPT).toFixed(3)}px`, lineHeight: `${(leading * PX_PER_TEXPT).toFixed(3)}px`, fontVariationSettings: `'opsz' ${Math.min(40, Math.max(9, size))}` });
        return node;
    };
    if (middle) {
        const extra = headArt.underBaseline(big.size, big.leading) - headArt.underBaseline(eyebrow.size, eyebrow.leading); // TeX separa las líneas base, no los renglones
        const box = document.createElement('div');
        box.className = 'wy-album-middle';
        Object.assign(box.style, { left: mm(spots.left), width: mm(spots.width), height: mm(middle * 2), gap: `${(gap * PX_PER_MM + extra * PX_PER_TEXPT).toFixed(2)}px` });
        if (text) box.append(build('wy-album-eyebrow', text.toUpperCase(), eyebrow));
        box.append(build('wy-album-title', title, big));
        banner.append(box);
        return banner;
    }
    const put = (node, { size, leading, baseline }) => {
        const above = (leading - headArt.underBaseline(size, leading)) * PX_PER_TEXPT;
        Object.assign(node.style, { left: mm(spots.left), top: `${(baseline * PX_PER_MM - above).toFixed(2)}px` });
        banner.append(node);
    };
    if (text) put(build('wy-album-eyebrow is-placed', text.toUpperCase(), eyebrow), eyebrow);
    const oneLine = build('wy-album-title is-placed', title, big);
    bannerProbe ||= document.body.appendChild(Object.assign(document.createElement('div'), { className: 'wy-text-probe' }));
    bannerProbe.replaceChildren(oneLine);
    const fits = oneLine.getBoundingClientRect().width <= spots.width * PX_PER_MM;
    bannerProbe.replaceChildren();
    if (fits) put(oneLine, big);
    else {
        const node = build('wy-album-title is-placed is-long', title, longTitle);
        node.style.width = mm(spots.width);
        put(node, longTitle);
    }
    return banner;
}

function sectionHeading(title) {
    const node = document.createElement('div');
    node.className = 'wy-section-heading';
    node.textContent = title;
    return node;
}

/** Miniatura de la cabecera de un apartado, a color. Sin `banner`, la del título con su línea. `width`, en píxeles. */
function buildHeadThumb({ title, banner, imageUrl, color }, width) {
    const page = document.createElement('div');
    page.className = 'a5-page a5-odd wy-head-thumb-page';
    page.style.transform = `scale(${width / A5_W})`;
    setSection(page, `#${color}`);
    if (banner) {
        let cover = null;
        if (banner.image) {
            cover = new Image();
            if (imageUrl) cover.src = imageUrl;
        }
        page.append(buildBanner({ ...banner, title }, { isOdd: true, cover, isDarkColor: isDark({ gray: structure.textGray(color) }) }));
    } else {
        const body = document.createElement('div');
        body.className = 'wy-page-body';
        body.append(sectionHeading(title));
        page.append(body);
    }
    const thumb = document.createElement('span');
    thumb.className = 'wy-head-thumb';
    Object.assign(thumb.style, { width: `${width}px`, height: `${(width * 40 / 148).toFixed(1)}px` });
    thumb.append(page);
    return thumb;
}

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

    setSection(container, page.style ? blockColor(page.style) : null);

    if (page.kind === 'cover') {
        renderCoverPage(container, {
            title: state.texts.titulo,
            style: state.coverStyle,
            isBn: state.isBn,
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

    // Cabecera ilustrada (sin cabecera superior)
    if (page.banner) {
        const { image } = page.banner;
        const cover = image ? poolImage(assetUrl('portadas', state.isBn ? bnName(image) : image)) : null;
        container.append(buildBanner(page.banner, { isOdd, cover, isDarkColor: Boolean(page.style && isDark(page.style)), isBn: state.isBn }));
    } else if (!page.free?.isClean) {
        // Cabecera normal
        const hdr = document.createElement('div');
        hdr.className = 'wy-page-header';
        hdr.textContent = isOdd ? (page.sectionHeader || '') : 'Cantoral Grupo San Francisco Granada';
        container.appendChild(hdr);
    }

    // Uñero azul en el canto exterior
    if (page.thumb && !page.banner) { // la página de la cabecera ilustrada no lleva pestaña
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

    // Línea o cuadro del apartado al pie, como \drawband
    if (page.style?.band) {
        const { type, w, h } = page.style.band;
        const band = document.createElement('div');
        band.className = 'wy-band';
        band.style.height = `${h * PX_PER_MM}px`;
        if (type === 'corner') Object.assign(band.style, { width: `${w * PX_PER_MM}px`, [isOdd ? 'left' : 'right']: 'auto' });
        band.style.background = blockColor(page.style);
        container.appendChild(band);
    }

    // Cuerpo de página
    const body = document.createElement('div');
    body.className = 'wy-page-body' + (page.banner ? ' has-banner' : '');

    if (page.kind === 'chords') {
        // El módulo se carga al arrancar; si aún no ha llegado, la página se vuelve a pintar entonces
        const isView = container === el.pageLeft || container === el.pageRight; // en el papel no hay nada que elegir
        const config = isView && chordSheets?.readConfig(state.lines);
        const chosen = state.sheetMark ? '' : state.sheetKey;
        body.innerHTML = chordSheets ? page.rows.map((row) => chordSheets.rowToSvg(row, config ? chordSheets.rowZones(row, chosen) : '')).join('') : '';
        if (config) {
            body.addEventListener('click', selectSheetNote);
            body.append(...buildSheetMarks(page, config));
        }
    }

    if (page.kind === 'index' && page.isFirstIndex) {
        const h = document.createElement('div');
        h.className = 'wy-index-heading';
        h.textContent = page.sectionHeader;
        body.appendChild(h);
    } else if (page.sectionTitle) {
        body.append(sectionHeading(page.sectionTitle));
    }

    const colsWrap = document.createElement('div');
    colsWrap.className = 'wy-cols' + (page.kind === 'index' ? ' wy-cols-index' : page.isSingle ? ' is-single' : '');

    for (let c = 0; c < (page.isSingle ? 1 : 2); c++) {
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
        const k = Number(lc.style.zoom) || 1;
        let prevRight = -Infinity;
        let prevTop = null;
        for (const f of floats) {
            f.style.transform = '';
            const r = f.getBoundingClientRect();
            if (prevTop !== null && r.top > prevTop + 2) prevRight = -Infinity; // otro renglón
            prevTop = r.top;
            const leftLogical = r.left / scale;
            const widthLogical = r.width / scale;
            if (leftLogical < prevRight + minGapPx * k) {
                const shift = (prevRight + minGapPx * k) - leftLogical;
                f.style.transform = `translateX(${(shift / k).toFixed(2)}px)`;
                prevRight = leftLogical + shift + widthLogical;
            } else {
                prevRight = leftLogical + widthLogical;
            }
        }
    }
}

function applyZoom(anchorClientX = null, anchorClientY = null) {
    el.viewport.classList.toggle('is-fitted', ['width', 'height'].includes(state.zoomMode));
    const { clientWidth: vw, clientHeight: vh } = el.viewport;
    if (!vw || !vh) return;
    const spreadW = A5_W * 2 + 4;
    const spreadH = A5_H;
    const prevScale = state.zoomScale || 1;

    const [byWidth, byHeight] = [(vw - 36) / spreadW, (vh - 36) / spreadH];
    if (state.zoomMode === 'fit') state.zoomScale = Math.max(0.35, Math.min(1.4, (vw - 116) / spreadW, byHeight));
    else if (state.zoomMode !== 'manual') state.zoomScale = Math.max(0.35, Math.min(2.4, state.zoomMode === 'width' ? byWidth : byHeight));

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

/** Ajusta las páginas al ancho ('width') o al alto ('height') de la ventana, y siguen así si cambia de tamaño. */
function fitZoom(mode) {
    const { left, top, width, height } = el.viewport.getBoundingClientRect();
    state.zoomMode = mode;
    applyZoom(left + width / 2, top + height / 2);
    applyZoom(left + width / 2, top + height / 2); // al crecer puede salir una barra de desplazamiento, que quita sitio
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
