/**
 * Compositor de cantorales: elige canciones, apartados, portada y opciones. Es la misma ventana para crear un
 * cantoral y para cambiar el que está abierto. No habla con el servidor salvo a través de lo que se le pasa.
 */
import { COVER_STYLES, coverStyle } from './estilos-portada.mjs';
import {
    BANDS, DEFAULT_COLOR, DISC_TEXT, INDEX_ORDERS, MAX_INDEX_TITLE, MAX_NAME, MAX_PREFIX, SHEETS_TITLE, SONG_SIZE, USUAL_LOOK, autoIndexTitle, cleanBand, cleanCols, cleanName, cleanPrefix, cleanSheets, cleanSongSize, hasChords, indexId, indexPrefixes, isOwnImage, numberSongs, parseIndex, sectionBlock, songVersion, sortKey, sortSongs,
} from './estructura-cantoral.mjs';
import { DEFAULT_HEAD, HEAD_STYLES, headStyle } from './estilos-cabecera.mjs';
import { attachColorPicker } from './selector-color.mjs';
import { plain } from '../javascript/modules/textos.mjs';

const TABS = { songs: 'Canciones', cover: 'Portada y textos', indexes: 'Índices', options: 'Opciones' };
const SORTS = { alpha: 'Alfabético', order: 'El de su sección', manual: 'A mano' };
const COLORS = { C0392B: 'Rojo', C85A17: 'Naranja', '1E4D8C': 'Azul', '1B1B1B': 'Negro' };
// Los que propone el selector de color para los apartados; se puede elegir cualquier otro
const BLOCK_COLORS = {
    [DEFAULT_COLOR]: 'Azul claro', E99469: 'Coral', F2B476: 'Melocotón', ECD189: 'Dorado', A8C686: 'Verde', '7FB7A6': 'Turquesa',
    '5B8BB8': 'Azul', B79AC8: 'Morado', D98A9B: 'Rosa', C0392B: 'Rojo', '1E4D8C': 'Azul oscuro', '7A8694': 'Gris',
};
const LINE_HEAD = 'line'; // el título con su línea, sin cabecera ilustrada
const HEADS = { [LINE_HEAD]: 'Título con línea', ...Object.fromEntries(HEAD_STYLES.map(({ id, name }) => [id, name])) };
const HEAD_WIDTH = 220; // el de las miniaturas, en píxeles
const NEW_BLOCK = 'new';
let choices = 0; // para que las casillas de cada selector tengan su nombre
const SHEETS = 'sheets'; // la ficha de las hojas de acordes, que no es un apartado

const TEMPLATE = `
    <nav class="cb-tabs segmented" role="tablist">
        ${Object.entries(TABS).map(([id, name]) => `<button type="button" role="tab" class="seg-btn" data-tab="${id}">${name}</button>`).join('')}
    </nav>
    <section class="cb-songs-tab" data-panel="songs">
        <div class="cb-side">
            <input type="search" class="cb-input" data-ref="search" placeholder="Buscar canción, autor o salmo…" aria-label="Buscar canción, autor o salmo" autocomplete="off">
            <label class="cb-target">Añadir a <select data-ref="target"></select></label>
            <div class="cb-scroll" data-ref="library"></div>
        </div>
        <div class="cb-side">
            <div class="cb-scroll" data-ref="blocks"></div>
        </div>
    </section>
    <section class="cb-cover-tab" data-panel="cover">
        <div class="cb-form">
            <div class="cb-covers" role="radiogroup" aria-label="Portada" data-ref="covers"></div>
            <div class="cb-drop" data-ref="drop">
                <button type="button" class="btn btn-ghost btn-sm" data-ref="pick"><i class="ico i-upload" aria-hidden="true"></i><span class="btn-label">Elegir archivo</span></button>
                <span data-ref="coverName">o arrástralo aquí</span>
                <small data-ref="coverHelp">PDF de tamaño A5 vertical (148 × 210 mm): es lo que mejor se imprime. También vale una imagen PNG o JPG.</small>
                <small class="cb-warning" data-ref="coverNote" role="status"></small>
                <input type="file" class="hidden" data-ref="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*">
            </div>
            <div class="field" data-ref="titleField">
                <label for="cb-titulo">Título</label>
                <input type="text" id="cb-titulo" maxlength="60" autocomplete="off">
            </div>
            <div class="field">
                <label for="cb-edicion">Edición</label>
                <input type="text" id="cb-edicion" maxlength="120" autocomplete="off">
            </div>
            <div class="field">
                <label for="cb-presentacion">Texto de presentación</label>
                <textarea id="cb-presentacion" class="cb-input" rows="4" placeholder="¡Señor, hazme instrumento de tu Paz!"></textarea>
            </div>
        </div>
        <div class="cb-preview" aria-hidden="true">
            <div class="cb-page"><div data-ref="previewCover"></div></div>
            <div class="cb-page"><div data-ref="previewText"></div></div>
        </div>
    </section>
    <section class="cb-indexes-tab" data-panel="indexes">
        <p>Van al principio del libro, en este orden. El título en gris se pone solo; escribe encima si quieres otro.</p>
        <div data-ref="indexes"></div>
        <button type="button" class="btn btn-ghost btn-sm" data-ref="addIndex"><i class="ico i-plus" aria-hidden="true"></i>Añadir índice</button>
    </section>
    <section class="cb-options-tab" data-panel="options">
        <div class="cb-form">
            <h4 class="cb-group-title">Canciones</h4>
            <div class="field cb-option"><span>Versión</span>
                <div class="segmented" role="radiogroup" aria-label="Versión"><label class="seg-btn" title="La habitual de cada canción: la corta, en las que la tienen"><input type="radio" name="cb-version" value="usual">Corta, si la hay</label><label class="seg-btn" title="La larga, en las que tienen dos"><input type="radio" name="cb-version" value="full">Larga</label></div>
                <small data-ref="versionHelp"></small></div>
            <div class="field cb-option"><span>Contenido</span>
                <div class="segmented" role="radiogroup" aria-label="Contenido"><label class="seg-btn" title="Letra y acordes"><input type="radio" name="cb-chords" value="yes"><i class="ico i-music" aria-hidden="true"></i>Letra y acordes</label><label class="seg-btn" title="Sin acordes, cejilla, introducciones ni finales"><input type="radio" name="cb-chords" value="no"><i class="ico i-lyrics" aria-hidden="true"></i>Solo la letra</label></div>
                <small data-ref="chordsHelp"></small></div>
            <div class="field cb-option"><span>Tamaño</span>
                <div class="wy-stepper" role="group" aria-label="Tamaño de la letra" title="Con la letra crecen también los acordes, los títulos y los espacios. Lo habitual son 8,7 puntos">
                    <button type="button" data-step="-0.5" aria-label="Letra más pequeña"><i class="ico i-minus" aria-hidden="true"></i></button>
                    <label><input type="number" data-ref="songSize" step="0.5" aria-label="Tamaño de la letra, en puntos"> pt</label>
                    <button type="button" data-step="0.5" aria-label="Letra más grande"><i class="ico i-plus" aria-hidden="true"></i></button>
                </div></div>
            <div class="field cb-option"><span>Columnas</span>
                <div class="segmented" role="radiogroup" aria-label="Columnas"><label class="seg-btn" title="Caben los versos enteros hasta los 18 puntos, pero ocupa más páginas"><input type="radio" name="cb-cols" value="1"><i class="ico i-col1" aria-hidden="true"></i>Una</label><label class="seg-btn" title="Lo habitual. Con la letra más grande, los versos largos se parten"><input type="radio" name="cb-cols" value="2"><i class="ico i-col2" aria-hidden="true"></i>Dos</label></div>
                <small data-ref="lookHelp"></small></div>
            <label class="check-row"><input type="checkbox" class="ts-onoff" role="switch" data-ref="comments"> <span data-ref="commentsLabel">Comentarios de las canciones</span></label>
            <small class="cb-note">Un apartado puede ser distinto en sus opciones, y una canción, en su panel.</small>
        </div>
        <div class="cb-form">
            <h4 class="cb-group-title">Acordes</h4>
            <div class="field cb-option"><span>Color</span>
                <div class="color-picker-row">
                    <input type="color" data-ref="color" aria-label="Color de los acordes">
                    <div class="color-swatches" data-ref="swatches"></div>
                </div>
            </div>
            <div class="cb-form" data-ref="chordsBox">
            <label class="check-row"><input type="checkbox" class="ts-onoff" role="switch" data-ref="chordsOn"> <span>Hojas de acordes al final</span></label>
            <div data-ref="chords" class="hidden"></div>
            </div>
        </div>
    </section>`;

/** Crea un elemento: h('button.clase', { atributos }, hijos…). Los textos nunca se interpretan como HTML. */
function h(spec, props = {}, ...children) {
    const [tag, ...classes] = spec.split('.');
    const node = document.createElement(tag);
    if (classes.length) node.className = classes.join(' ');
    for (const [key, value] of Object.entries(props)) {
        if (value === false || value == null) continue;
        if (key === 'value') node.value = value;
        else node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...children.filter((c) => c != null && c !== false));
    return node;
}
const icon = (name) => h(`i.ico.i-${name}`, { 'aria-hidden': 'true' });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * Pinta el compositor en `root`.
 *   library       [{ id, name, sort, cover, isPsalms, songs: [{ slug, title, author, order, isPsalm }] }] de este ordenador
 *   book, options estructura y textos de partida (estructura-cantoral.mjs)
 *   docSongs      canciones del cantoral abierto, por si alguna no está en este ordenador: { slug: { title, author } }
 *   isNew         false al cambiar un cantoral abierto: los acordes de sus hojas se eligen en otra ventana
 *   hasSheets     si el cantoral abierto lleva hojas de acordes al final
 *   focusSheets   empieza enseñando su cabecera
 *   onlyImages    la portada propia no puede ser un PDF (en la página pública no hay con qué leerlo)
 *   uploadCover   async (File) -> { file, fill, url, notes }
 *   uploadBannerImage  async (File) -> { file, url }, la imagen de la cabecera de un apartado
 *   ownImageUrl   dirección de una imagen propia que ya está en el cantoral
 *   buildHeadThumb  ({ title, banner, imageUrl, color }, ancho) -> miniatura de una cabecera
 *   paint         { cover(node, { title, style, cover, url }), text(node, { edicion, presentacion }) }
 * Devuelve { getResult, isChanged, destroy }.
 */
export function createComposer(root, {
    library, book, options, docSongs = {}, isNew = true, hasSheets = false, focusSheets = false, tab = 'songs', focusSlug = '', coverUrl = null,
    onlyImages = false, uploadCover, uploadBannerImage, ownImageUrl, buildHeadThumb, paint, createChordPicker, chords = null, onChange = () => {}, onError = () => {},
}) {
    root.innerHTML = TEMPLATE;
    const ref = Object.fromEntries([...root.querySelectorAll('[data-ref]')].map((node) => [node.dataset.ref, node]));
    if (onlyImages) {
        ref.coverHelp.textContent = 'Imagen PNG o JPG con la forma de un A5 vertical (148 × 210 mm). Para que se imprima nítida, de unos 1750 × 2480 píxeles.';
        ref.file.accept = '.png,.jpg,.jpeg,.webp,image/*';
    }
    const field = { titulo: root.querySelector('#cb-titulo'), edicion: root.querySelector('#cb-edicion'), presentacion: root.querySelector('#cb-presentacion') };

    const songs = new Map(Object.entries(docSongs).map(([slug, s]) => [slug, { slug, order: null, section: null, ...s }]));
    for (const section of library) for (const song of section.songs) songs.set(song.slug, { ...song, section: section.id });
    const sectionById = new Map(library.map((s) => [s.id, s]));

    let nextId = 1;
    let headsOf = null; // apartado con la lista de cabeceras abierta
    const keys = new Set(book.blocks.map((b) => b.key)); // sin repetir ni los de apartados ya quitados
    function newKey() {
        let n = 1;
        while (keys.has(`a${n}`)) n++;
        keys.add(`a${n}`);
        return `a${n}`;
    }
    const withId = (block) => ({ thumbs: true, ...block, key: block.key || newKey(), id: `b${nextId++}`, open: false, options: false }); // open: se ven sus canciones; options: sus opciones
    let blocks = book.blocks.map(withId);
    let target = NEW_BLOCK;
    const openSections = new Set();
    let cover = book.cover ? { ...book.cover, url: coverUrl, name: 'Portada del cantoral', notes: [] } : null;
    let ownCover = Boolean(cover);
    let style = coverStyle(book.coverStyle).id; // la del grupo
    let version = book.version || 'usual';
    const versions = { ...book.versions }; // las elegidas canción a canción
    let bookChords = book.chords !== false; // false: solo la letra
    const songChords = { ...book.songChords }; // lo elegido canción a canción
    let songSize = book.size ?? USUAL_LOOK.size;
    let songCols = book.cols ?? USUAL_LOOK.cols;
    let songLooks = { ...book.songLooks }; // tamaño, columnas y versos por línea de algunas canciones: se eligen en su panel
    // Las hojas de acordes: se cambian como un apartado, pero no tienen canciones ni están en `blocks`
    const sheets = { ...cleanSheets(book.sheets), id: SHEETS, sections: [], songs: [], skip: [], options: focusSheets };
    const showsSheets = () => (isNew ? ref.chordsOn.checked : hasSheets);
    let chordPicker = null;
    let drag = null; // { slug } o { block }

    // -----------------------------------------------------------------------
    // CAMBIOS EN LA ESTRUCTURA
    // -----------------------------------------------------------------------
    const blockOf = (slug) => blocks.find((b) => b.songs.includes(slug));
    const blockById = (id) => (id === SHEETS ? sheets : blocks.find((b) => b.id === id));
    const withChords = (slug) => hasChords({ blocks, chords: bookChords, songChords }, slug);
    const areAllPsalms = (block) => block.songs.every((slug) => songs.get(slug)?.isPsalm);
    const countLabel = (block) => (areAllPsalms(block) ? plural(block.songs.length, 'salmo', 'salmos') : plural(block.songs.length, 'canción', 'canciones'));
    const isFollowed = (id) => blocks.some((b) => b.sections.includes(id));

    /** Si sus canciones tienen un orden propio: el año litúrgico, o las pistas de un solo disco (las demás van detrás). */
    function hasOwnOrder(block) {
        if (areAllPsalms(block)) return true;
        const list = block.songs.map((slug) => songs.get(slug) || {});
        return !list.some((s) => s.isPsalm) && new Set(list.filter((s) => s.order != null).map((s) => s.section)).size === 1;
    }

    function resort(block) {
        if (block.sort === 'order' && !hasOwnOrder(block)) block.sort = 'manual'; // nada se mueve de donde estaba
        const known = block.songs.map((slug) => songs.get(slug) || { slug, title: slug, author: '', order: null });
        block.songs = sortSongs(known, block.sort).map((s) => s.slug);
    }

    function append(block, slugs) {
        block.songs.push(...slugs);
        for (const b of blocks) b.skip = b.skip.filter((slug) => !slugs.includes(slug));
        resort(block);
    }

    function dropEmpty() {
        blocks = blocks.filter((b) => b.songs.length > 0);
        if (target !== NEW_BLOCK && !blockById(target)) target = NEW_BLOCK;
    }

    function addSection(id) {
        const section = sectionById.get(id);
        const rest = section.songs.map((s) => s.slug).filter((slug) => !blockOf(slug));
        let block = blocks.find((b) => b.sections.includes(id)) || blockById(target);
        if (!block) {
            block = withId({ ...sectionBlock(section), songs: [] });
            blocks.push(block);
        } else if (!block.sections.includes(id)) {
            block.sections.push(id);
        }
        append(block, rest);
    }

    function removeSongs(slugs) {
        const out = new Set(slugs);
        for (const block of blocks) {
            const gone = block.songs.filter((slug) => out.has(slug));
            block.songs = block.songs.filter((slug) => !out.has(slug));
            block.skip.push(...gone.filter((slug) => block.sections.includes(songs.get(slug)?.section)));
        }
        dropEmpty();
    }

    function removeSection(id) {
        for (const block of blocks) block.sections = block.sections.filter((s) => s !== id);
        removeSongs(sectionById.get(id).songs.map((s) => s.slug));
    }

    function addSong(slug) {
        let block = blockById(target);
        if (!block) {
            const { isPsalm } = songs.get(slug);
            block = withId({ name: isPsalm ? 'Salmos' : blocks.length ? 'Selección' : '', sections: [], sort: isPsalm ? 'order' : 'alpha', skip: [], songs: [] });
            block.open = true;
            blocks.push(block);
            target = block.id; // las siguientes, al mismo apartado
        }
        append(block, [slug]);
    }

    /** Une un apartado con el de encima. */
    function merge(block) {
        const upper = blocks[blocks.indexOf(block) - 1];
        const isDefaultName = (b) => b.sections.length === 1 && cleanName(b.name) === cleanName(sectionById.get(b.sections[0])?.name);
        const isOnlyPsalms = areAllPsalms(upper) && areAllPsalms(block);
        if (isDefaultName(upper) && isDefaultName(block)) upper.name = isOnlyPsalms ? 'Salmos' : cleanName(`${upper.name} y ${block.name}`);
        upper.sections = [...new Set([...upper.sections, ...block.sections])];
        upper.skip.push(...block.skip);
        upper.options ||= block.options; // a la vista queda «Separar por secciones»
        upper.songs.push(...block.songs);
        resort(upper);
        blocks.splice(blocks.indexOf(block), 1);
        if (target === block.id) target = upper.id;
    }

    /** Las secciones con las que se puede separar un apartado; las canciones sueltas cuentan como una más. */
    function partsOf(block) {
        const parts = block.sections.map((id) => ({ id, songs: block.songs.filter((slug) => songs.get(slug)?.section === id) })).filter((p) => p.songs.length);
        const loose = block.songs.filter((slug) => !block.sections.includes(songs.get(slug)?.section));
        return loose.length ? [...parts, { id: null, songs: loose }] : parts;
    }

    function split(block) {
        const parts = partsOf(block).map(({ id, songs: slugs }) => {
            const base = id && sectionById.has(id)
                ? sectionBlock(sectionById.get(id))
                : { name: 'Selección', sections: [], sort: 'alpha' };
            Object.assign(base, { chords: block.chords, size: block.size, cols: block.cols });
            if (!id && areAllPsalms({ songs: slugs })) Object.assign(base, { name: 'Salmos', sort: 'order' });
            const skip = block.skip.filter((slug) => songs.get(slug)?.section === id);
            const part = withId({ ...base, skip, songs: slugs });
            if (block.sort === 'manual' && !part.tracks) part.sort = 'manual'; // conserva el orden puesto a mano
            resort(part);
            return part;
        });
        // El primero sigue siendo el que era para los índices y la numeración
        const { key, color, thumbs, band, continued, options: showsOptions } = block;
        Object.assign(parts[0], { key, color, thumbs, band, continued, options: showsOptions, banner: block.banner || parts[0].banner });
        blocks.splice(blocks.indexOf(block), 1, ...parts);
        if (target === block.id) target = NEW_BLOCK;
    }

    /** La sección de la que son todas las canciones de un apartado, si es una sola. */
    const onlySection = (block) => {
        const ids = new Set(block.songs.map((slug) => songs.get(slug)?.section));
        return ids.size === 1 ? sectionById.get([...ids][0]) : null;
    };
    const defaultName = (block) => (block === sheets ? SHEETS_TITLE : sectionById.has(block.sections[0]) ? sectionBlock(sectionById.get(block.sections[0])).name : 'Apartado');

    function setHead(block, id) {
        const section = onlySection(block);
        const { style, ...content } = block.banner || { image: section?.cover ? section.id : '', text: section?.cover ? DISC_TEXT : '' };
        block.banner = id === LINE_HEAD ? null : { ...content, ...(id === DEFAULT_HEAD ? {} : { style: id }) };
        if (block.banner && !cleanName(block.name)) block.name = defaultName(block); // esta cabecera no puede ir sin título
    }

    function moveBlock(block, to) {
        const from = blocks.indexOf(block);
        if (to < 0 || to > blocks.length || to === from) return;
        blocks.splice(from, 1);
        blocks.splice(to > from ? to - 1 : to, 0, block);
    }

    /** Lleva una canción delante de `before` (o al final). Colocarla dentro de su apartado pasa el orden a «A mano». */
    function moveSong(slug, block, before) {
        const from = blockOf(slug);
        if (before === slug) return;
        if (from === block) block.sort = 'manual';
        from.songs = from.songs.filter((s) => s !== slug);
        if (from !== block && from.sections.includes(songs.get(slug)?.section)) from.skip.push(slug);
        block.skip = block.skip.filter((s) => s !== slug);
        const at = before ? block.songs.indexOf(before) : -1;
        block.songs.splice(at === -1 ? block.songs.length : at, 0, slug);
        if (from !== block && block.sort !== 'manual') resort(block);
        dropEmpty();
    }

    // -----------------------------------------------------------------------
    // PINTAR
    // -----------------------------------------------------------------------
    const songText = (song) => h(`span.cb-song-text${song.isPsalm ? '.is-psalm' : ''}`, {}, h('span', {}, song.title), song.author ? h('small', {}, song.author) : null);
    const blockLabel = (block, i) => cleanName(block.name) || (i === 0 ? 'Principio (sin título)' : `Apartado ${i + 1} (sin título)`);

    function renderLibrary() {
        const query = sortKey(ref.search.value.trim());
        const songRow = (song) => {
            const isIn = Boolean(blockOf(song.slug));
            return h(`button.cb-pick${isIn ? '.is-in' : ''}`, {
                type: 'button', 'data-act': 'toggle-song', 'data-slug': song.slug, 'aria-pressed': String(isIn), title: isIn ? 'Quitar del cantoral' : 'Añadir al cantoral',
            }, songText(song), icon(isIn ? 'check' : 'plus'));
        };
        if (query) {
            const words = plain(ref.search.value).split(/\s+/).filter(Boolean);
            const found = library.flatMap((s) => s.songs).filter((s) => words.every((w) => plain(`${s.title} ${s.author}`).includes(w)));
            ref.library.replaceChildren(...found.slice(0, 200).map(songRow));
            if (found.length === 0) ref.library.append(h('p.cb-empty', {}, 'Sin resultados.'));
            return;
        }
        const sectionBox = (section) => {
            const inside = section.songs.filter((s) => blockOf(s.slug)).length;
            const isOpen = openSections.has(section.id);
            const isWhole = inside === section.songs.length && isFollowed(section.id);
            return h('div.cb-section', {},
                h('div.cb-section-head', {},
                    h(`button.cb-fold${isOpen ? '.is-open' : ''}`, { type: 'button', 'data-act': 'fold-section', 'data-id': section.id, 'aria-expanded': String(isOpen) },
                        icon('chevron'), h('strong', {}, section.name),
                        h('small', {}, inside && !isWhole ? `${inside} de ${section.songs.length}` : String(section.songs.length))),
                    isWhole
                        ? h('button.btn-tool', { type: 'button', 'data-act': 'remove-section', 'data-id': section.id, title: `Quitar del cantoral ${section.isPsalms ? 'todos sus salmos' : 'todas sus canciones'}` }, icon('check'), 'Entera')
                        : h('button.btn-tool', { type: 'button', 'data-act': 'add-section', 'data-id': section.id, title: section.isPsalms ? 'Añadir todos sus salmos. Al actualizar letras se preguntará por los nuevos' : 'Añadir todas sus canciones. Al actualizar letras se preguntará por las nuevas' }, icon('plus'), 'Entera')),
                isOpen ? h('div.cb-picks', {}, ...section.songs.map(songRow)) : null);
        };
        const psalms = library.filter((s) => s.isPsalms);
        ref.library.replaceChildren(
            h('div', {}, ...library.filter((s) => !s.isPsalms).map(sectionBox)),
            ...(psalms.length ? [h('div.cb-psalms', {}, h('h4', {}, 'Salmos'), ...psalms.map(sectionBox))] : []));
    }

    function renderTarget() {
        ref.target.replaceChildren(
            h('option', { value: NEW_BLOCK }, 'Un apartado nuevo'),
            ...blocks.map((b, i) => h('option', { value: b.id }, blockLabel(b, i))));
        ref.target.value = target;
    }

    /** Botón que cambia entre la versión corta y la larga; solo en las canciones que tienen las dos. */
    function versionButton(song) {
        const now = songVersion({ version, versions }, song);
        if (!now) return null;
        const [name, other] = now === 'short' ? ['Corta', 'larga'] : ['Larga', 'corta'];
        return h(`button.cb-version${now === 'full' ? '.is-full' : ''}`, {
            type: 'button', 'data-act': 'version', title: `Lleva la versión ${name.toLowerCase()}. Pulsa para poner la ${other}`, 'aria-label': `Versión ${name.toLowerCase()}: cambiar a la ${other}`,
        }, name);
    }

    /** Botón que quita o pone los acordes de una canción. Las que ya no están en este ordenador no se pueden cambiar. */
    function chordsButton({ slug, section }) {
        if (!section) return null;
        const isOn = withChords(slug);
        const title = isOn ? 'Lleva acordes. Pulsa para dejar solo la letra' : 'Lleva solo la letra. Pulsa para poner los acordes';
        return h(`button.cb-chords${isOn ? '' : '.is-off'}`, { type: 'button', 'data-act': 'chords', title, 'aria-label': title }, isOn ? icon('music') : 'Solo letra');
    }

    /** La abreviatura que lleva cada apartado si no se escribe otra. */
    const autoPrefixes = () => blocks.map((block, i) => indexPrefixes(blocks.map((b) => (b === block ? { ...b, prefix: '' } : b)))[i] || 'Ninguna');
    const refreshPrefixes = () => {
        const auto = autoPrefixes();
        ref.blocks.querySelectorAll('.cb-prefix').forEach((input, i) => { input.placeholder = auto[i]; });
    };

    const headOf = (block) => (block.banner ? headStyle(block.banner.style).id : LINE_HEAD);
    const newImages = new Map(); // las recién elegidas: nombre -> dirección

    function headThumb(block, id, width) {
        const draft = { ...block };
        setHead(draft, id);
        const image = draft.banner?.image;
        const imageUrl = !image ? '' : isOwnImage(image) ? newImages.get(image) || ownImageUrl(image) : sectionById.get(image)?.cover;
        return buildHeadThumb({ title: draft.name || 'Sin título', banner: draft.banner, imageUrl, color: block.color || DEFAULT_COLOR }, width);
    }

    /** Selector de la cabecera: un botón con la de ahora en pequeño y, al pulsarlo, la lista con todas. */
    function headField(block) {
        const now = headOf(block);
        return h('div.cb-head', {}, h('span', {}, 'Cabecera'),
            h('div.cb-head-box', {},
                h('button.cb-head-button', { type: 'button', 'data-act': 'heads', 'aria-expanded': String(headsOf === block.id), 'aria-label': `Cabecera: ${HEADS[now]}` },
                    headThumb(block, now, HEAD_WIDTH), h('span', {}, HEADS[now], icon('chevron'))),
                headsOf === block.id && h('div.cb-head-list', { role: 'group', 'aria-label': 'Estilos de cabecera' }, ...Object.entries(HEADS).map(([id, name]) => (
                    h('button.cb-head-option', { type: 'button', 'data-act': 'head', 'data-id': id, 'aria-pressed': String(id === now) }, headThumb(block, id, HEAD_WIDTH), h('span', {}, name)))))));
    }

    /** La miniatura del botón, cuando cambia lo que sale en ella. */
    function refreshHead(block) {
        ref.blocks.querySelector(`[data-block="${block.id}"] .cb-head-button .wy-head-thumb`)?.replaceWith(headThumb(block, headOf(block), HEAD_WIDTH));
    }

    function closeHeads(focus = false) {
        const id = headsOf;
        headsOf = null;
        const box = ref.blocks.querySelector(`[data-block="${id}"] .cb-head-box`);
        box?.querySelector('.cb-head-list')?.remove();
        box?.querySelector('.cb-head-button').setAttribute('aria-expanded', 'false');
        if (focus) box?.querySelector('.cb-head-button').focus({ preventScroll: true });
    }

    /** Imagen y texto de una cabecera ilustrada. */
    function bannerFields(block) {
        const { image, text } = block.banner;
        const covers = library.filter((s) => s.cover).map((s) => [s.id, `Portada de ${s.name}`]);
        const isOther = image && !covers.some(([id]) => id === image);
        const options = [['', 'Sin imagen'], ...covers, ...(isOther ? [[image, isOwnImage(image) ? 'Imagen propia' : 'Portada del disco']] : [])];
        return [
            h('label', {}, h('span', {}, 'Imagen'), h('select', { 'data-act': 'banner-image' },
                ...options.map(([id, name]) => h('option', { value: id, selected: id === image }, name)))),
            h('button.btn-tool.cb-banner-upload', { type: 'button', 'data-act': 'upload-image', title: 'PNG o JPG. Se recorta en cuadrado' }, icon('image'), 'Elegir un archivo'),
            h('label', { title: 'Va encima del título, en pequeño. Vacío, no sale' }, h('span', {}, 'Texto pequeño'),
                h('input.cb-banner-text', { type: 'text', value: text, maxlength: MAX_NAME, placeholder: 'Sin texto', autocomplete: 'off' })),
        ];
    }

    /** Lo que llevan sus páginas al pie y, a su lado, sus medidas. */
    /** Selector de una ficha: options, [valor, texto o icono, qué hace]. */
    function choice(label, act, value, options, title) {
        const name = `cb-${act}-${choices++}`;
        return h('div.cb-field', { title }, h('span', {}, label), h('div.segmented', { role: 'radiogroup', 'aria-label': label },
            ...options.map(([id, content, help]) => h('label.seg-btn', { title: help },
                h('input', { type: 'radio', name, 'data-act': act, value: id, checked: id === value, 'aria-label': help }), content))));
    }

    function bandField({ band }) {
        const size = (key, name, image) => {
            const [, min, max] = BANDS[band.type][key];
            const title = `${name}: de ${min} a ${max} mm`.replace('.', ',');
            return h('span.cb-size', { title }, icon(image), h('input', { type: 'number', 'data-band': key, value: band[key], min, max, step: 0.5, 'aria-label': title }));
        };
        return h('div.cb-band', {},
            choice('Pie de página', 'band', band?.type ?? '', [['', 'Nada'], ['line', 'Línea'], ['corner', 'Cuadro', BANDS.corner.name]], 'Del color del apartado y hasta el borde de la hoja'),
            band && h('div.cb-sizes', {}, band.w && size('w', 'Ancho', 'width'), size('h', 'Alto', 'height'), 'mm'));
    }

    function colorInput(block, title) {
        const color = h('input.cb-block-color', { type: 'color', value: `#${(block.color || DEFAULT_COLOR).toLowerCase()}`, title, 'aria-label': title.split(':')[0] });
        attachColorPicker(color, BLOCK_COLORS);
        return color;
    }
    const nameField = (block, label, placeholder, summary) => h('div.cb-block-title', {},
        h('input.cb-name', { type: 'text', value: block.name, maxlength: MAX_NAME, placeholder, 'aria-label': label, autocomplete: 'off' }),
        h('small', { title: summary }, summary));
    const optionsButton = (block, title) => h(`button.btn-tool.cb-more${block.options ? '.is-open' : ''}`, { type: 'button', 'data-act': 'options', 'aria-expanded': String(block.options), title }, icon('sliders'), 'Opciones');
    const bandLabel = ({ band }) => band && `Pie: ${BANDS[band.type].name.toLowerCase()}`;

    /** Ficha de las hojas de acordes: solo su aspecto. */
    function renderSheets() {
        const summary = ['Al final del libro', HEADS[headOf(sheets)], bandLabel(sheets)].filter(Boolean).join(' · ');
        return h('article.cb-block.cb-sheets', { 'data-block': SHEETS },
            h('header.cb-block-head', {},
                colorInput(sheets, 'Color de las hojas de acordes: el de su título y su pie'),
                nameField(sheets, 'Título de las hojas de acordes', SHEETS_TITLE, summary),
                optionsButton(sheets, 'Cabecera y pie')),
            sheets.options && h('div.cb-block-options', {},
                group('Título', headField(sheets), ...(sheets.banner ? bannerFields(sheets) : [])), group('Página', bandField(sheets))));
    }

    /** Si sus canciones llevan acordes, o lo que se haya elegido para todo el libro. */
    const chordsField = ({ chords: own = null }) => choice('Acordes', 'block-chords', own === null ? '' : own ? 'yes' : 'no', [
        ['', 'Como el libro', bookChords ? 'Como el libro: con acordes' : 'Como el libro: solo la letra'], ['yes', icon('music'), 'Letra y acordes'], ['no', icon('lyrics'), 'Solo la letra'],
    ], 'Vale para todas sus canciones, menos las que se cambien una a una');

    const written = (size) => String(size).replace('.', ',');
    const COLS = { 1: 'Una', 2: 'Dos' };
    /** Tamaño de la letra y columnas de un apartado; sin elegir, los del libro. */
    const lookFields = ({ size = null, cols = null }) => [
        h('div.cb-field', { title: 'Tamaño en puntos. Con la letra crecen también los acordes, los títulos y los espacios' }, h('span', {}, 'Tamaño'),
            h('div.cb-size-own', {},
                h('div.wy-stepper', { role: 'group', 'aria-label': 'Tamaño de la letra' },
                    h('button', { type: 'button', 'data-step': -0.5, 'aria-label': 'Letra más pequeña' }, icon('minus')),
                    h('label', {}, h('input', { type: 'number', 'data-act': 'block-size', value: size ?? '', min: SONG_SIZE.min, max: SONG_SIZE.max, step: 0.5, placeholder: written(songSize), 'data-base': songSize, 'aria-label': 'Tamaño de la letra, en puntos' }), ' pt'),
                    h('button', { type: 'button', 'data-step': 0.5, 'aria-label': 'Letra más grande' }, icon('plus'))),
                h('small', {}, 'Como el libro'),
                h('button.btn-solo.btn-tool', { type: 'button', 'data-act': 'usual-size', title: 'Como el libro', 'aria-label': 'Como el libro' }, icon('undo')))),
        choice('Columnas', 'block-cols', String(cols ?? ''), [
            ['', 'Como el libro', `Como el libro: ${COLS[songCols].toLowerCase()}`], ['1', icon('col1'), 'Una columna'], ['2', icon('col2'), 'Dos columnas'],
        ]),
    ];

    const group = (name, ...fields) => h('div.cb-block-fields', { role: 'group', 'aria-label': name }, h('h4.cb-group-title', {}, name), ...fields);

    function renderBlock(block, index, autoPrefix, nums) {
        const button = (act, name, title, disabled = false) => h('button.btn-solo.btn-tool', { type: 'button', 'data-act': act, title, 'aria-label': title, disabled }, icon(name));
        const local = (slug) => songs.get(slug) || { slug, title: slug, author: '' };
        const check = (act, text, title) => h('label.check-row', { title }, h('input.ts-onoff', { type: 'checkbox', role: 'switch', 'data-act': act, checked: Boolean(block[act]) }), h('span', {}, text));
        const hasThumbs = block.sort === 'alpha' && block.thumbs;
        const canSplit = partsOf(block).length > 1;
        const summary = [countLabel(block), SORTS[block.sort], block.banner && HEADS[headOf(block)], hasThumbs && 'Pestañas', bandLabel(block), typeof block.chords === 'boolean' && (block.chords ? 'Con acordes' : 'Solo la letra'), block.size && `Letra de ${written(block.size)}`, block.cols && `${COLS[block.cols]} ${block.cols === 1 ? 'columna' : 'columnas'}`, index > 0 && block.continued && 'Continua'].filter(Boolean).join(' · ');
        return h(`article.cb-block${block.id === target ? '.is-target' : ''}`, { 'data-block': block.id },
            h('header.cb-block-head', {},
                h('span.cb-grip', { draggable: 'true', title: 'Arrastra para cambiar el orden de los apartados' }, icon('grip')),
                h(`button.cb-fold${block.open ? '.is-open' : ''}`, { type: 'button', 'data-act': 'fold', 'aria-expanded': String(block.open), title: block.open ? 'Ocultar canciones' : 'Ver canciones', 'aria-label': 'Canciones' }, icon('chevron')),
                colorInput(block, 'Color del apartado: el de su título, sus pestañas y su pie'),
                nameField(block, 'Título del apartado', block.banner ? 'Título del apartado' : 'Sin título en el libro', summary),
                optionsButton(block, 'Cabecera, orden, abreviatura, acordes, letra, columnas, pie, pestañas y numeración'),
                button('up', 'up', 'Subir apartado', index === 0),
                button('down', 'down', 'Bajar apartado', index === blocks.length - 1),
                button('remove', 'trash', 'Quitar apartado')),
            block.options && h('div.cb-block-options', {},
                group('Título', headField(block), ...(block.banner ? bannerFields(block) : []),
                    h('label', { title: 'Va delante del número de sus canciones en los índices. Vacía, se usa la que se ve en gris' }, h('span', {}, 'Abreviatura'),
                        h('input.cb-prefix', { type: 'text', value: block.prefix || '', maxlength: MAX_PREFIX, placeholder: autoPrefix, autocomplete: 'off', spellcheck: 'false' }))),
                group('Canciones',
                    h('label', { title: 'El de su sección es el de las pistas, en un disco, y el del año litúrgico, en los salmos' }, h('span', {}, 'Orden'), h('select', { 'data-act': 'sort' },
                        ...Object.keys(SORTS).filter((id) => id !== 'order' || block.sort === 'order' || hasOwnOrder(block)).map((id) => h('option', { value: id, selected: id === block.sort }, SORTS[id])))),
                    block.sort === 'order' && !areAllPsalms(block) && check('tracks', 'Números de pista', 'Cada canción lleva el número que tiene en su disco, aunque falte alguna'),
                    index > 0 && check('continued', 'Numeración continua', 'La primera canción lleva el número siguiente a la última del apartado anterior'),
                    chordsField(block),
                    ...lookFields(block)),
                group('Página',
                    bandField(block),
                    block.sort === 'alpha' && check('thumbs', 'Pestañas alfabéticas', 'La letra de cada página, en una pestaña en su canto y del color del apartado')),
                block.sections.length > 0 && h('div.cb-chips', {}, h('span', {}, block.sections.length > 1 ? 'Secciones enteras' : 'Sección entera'),
                    ...block.sections.map((id) => h('span.cb-chip', { title: 'Al actualizar letras se preguntará por las canciones nuevas de esta sección' },
                        sectionById.get(id)?.name || id,
                        h('button', { type: 'button', 'data-act': 'unfollow', 'data-id': id, title: 'Dejar sus canciones, pero no preguntar por las nuevas', 'aria-label': 'Dejar de seguir la sección' }, '×')))),
                (index > 0 || canSplit) && h('div.cb-block-actions', {},
                    index > 0 && h('button.btn-tool', { type: 'button', 'data-act': 'merge' }, 'Unir con el de arriba'),
                    canSplit && h('button.btn-tool', { type: 'button', 'data-act': 'split' }, 'Separar por secciones'))),
            block.open && h('ol.cb-rows', {}, ...block.songs.map((slug, i) => h(`li.cb-row${slug === focusSlug ? '.is-focus' : ''}`, { draggable: 'true', tabindex: '0', 'data-slug': slug, title: 'Arrastra para moverla (Alt + ↑ ↓)' },
                icon('grip'), h('span.cb-num', {}, `${nums[i]}.`), songText(local(slug)),
                versionButton(local(slug)), chordsButton(local(slug)),
                h('button', { type: 'button', 'data-act': 'remove-song', title: 'Quitar canción', 'aria-label': 'Quitar canción' }, '×')))));
    }

    function renderBlocks() {
        const top = ref.blocks.scrollTop;
        if (blocks.length === 0) {
            ref.blocks.replaceChildren(h('div.cb-start', {},
                h('p', {}, 'Añade secciones enteras o canciones sueltas desde la izquierda, o empieza con todas:'),
                h('div', {},
                    h('button.btn.btn-ghost.btn-sm', { type: 'button', 'data-act': 'all' }, 'Todas las canciones'))));
            return;
        }
        const prefixes = autoPrefixes();
        const nums = numberSongs(blocks.map((b) => ({ ...b, songs: b.songs.map((slug) => songs.get(slug) || {}) })));
        ref.blocks.replaceChildren(...blocks.map((block, i) => renderBlock(block, i, prefixes[i], nums[i])), ...(showsSheets() ? [renderSheets()] : []));
        ref.blocks.scrollTop = top;
    }

    function renderVersions() {
        const both = blocks.flatMap((b) => b.songs).map((slug) => songs.get(slug)).filter((song) => song?.usual);
        const own = both.filter((song) => versions[song.slug]);
        for (const radio of root.querySelectorAll('[name="cb-version"]')) radio.checked = radio.value === version;
        ref.versionHelp.replaceChildren(
            both.length === 0 ? 'Ninguna canción del cantoral tiene dos versiones.' : `${plural(both.length, 'canción tiene', 'canciones tienen')} las dos.`,
            ...(own.length ? [` Hay ${plural(own.length, 'elegida', 'elegidas')} a mano. `, h('button.link-btn', { type: 'button', 'data-act': 'same-version' }, 'Que sigan a las demás')] : []));
    }

    function renderChords() {
        for (const radio of root.querySelectorAll('[name="cb-chords"]')) radio.checked = radio.value === (bookChords ? 'yes' : 'no');
        const inBook = new Set(blocks.flatMap((b) => b.songs));
        const own = Object.keys(songChords).filter((slug) => inBook.has(slug)).length;
        const ownBlocks = blocks.filter((b) => typeof b.chords === 'boolean').length;
        const apart = [ownBlocks && plural(ownBlocks, 'apartado', 'apartados'), own && plural(own, 'canción', 'canciones')].filter(Boolean).join(' y ');
        ref.chordsHelp.replaceChildren(
            ...(apart ? [`Distinto en ${apart}. `, h('button.link-btn', { type: 'button', 'data-act': 'same-chords' }, 'Que sigan a las demás')] : []));
    }

    function renderLook() {
        ref.songSize.value = songSize;
        for (const radio of root.querySelectorAll('[name="cb-cols"]')) radio.checked = Number(radio.value) === songCols;
        const inBook = new Set(blocks.flatMap((b) => b.songs));
        const own = Object.entries(songLooks).filter(([slug, look]) => inBook.has(slug) && (look.size || look.cols)).length;
        const ownBlocks = blocks.filter((b) => b.size || b.cols).length;
        const apart = [ownBlocks && plural(ownBlocks, 'apartado', 'apartados'), own && plural(own, 'canción', 'canciones')].filter(Boolean).join(' y ');
        ref.lookHelp.replaceChildren(
            ...(apart ? [`Distinto en ${apart}. `, h('button.link-btn', { type: 'button', 'data-act': 'same-look' }, 'Que sigan a las demás')] : []));
    }

    function report() {
        const all = blocks.flatMap((b) => b.songs);
        const psalms = all.filter((slug) => songs.get(slug)?.isPsalm).length;
        onChange({ songs: all.length - psalms, psalms, blocks: blocks.length });
    }

    function render() {
        const top = ref.library.scrollTop;
        renderTarget();
        renderLibrary();
        ref.library.scrollTop = top;
        renderBlocks();
        renderVersions();
        renderChords();
        renderLook();
        renderIndexes();
        report();
    }

    // -----------------------------------------------------------------------
    // CANCIONES: EVENTOS
    // -----------------------------------------------------------------------
    ref.library.addEventListener('click', (ev) => {
        const { act, id, slug } = ev.target.closest('[data-act]')?.dataset || {};
        if (act === 'fold-section') { if (!openSections.delete(id)) openSections.add(id); }
        else if (act === 'add-section') addSection(id);
        else if (act === 'remove-section') removeSection(id);
        else if (act === 'toggle-song') { if (blockOf(slug)) removeSongs([slug]); else addSong(slug); }
        else return;
        render();
        const same = slug ? `[data-slug="${CSS.escape(slug)}"]` : `[data-id="${CSS.escape(id)}"]`;
        ref.library.querySelector(same)?.focus({ preventScroll: true });
    });
    ref.search.addEventListener('input', () => {
        renderLibrary();
        ref.library.scrollTop = 0;
    });
    ref.target.addEventListener('change', () => {
        target = ref.target.value;
        renderBlocks();
    });

    const blockAt = (node) => blockById(node.closest('[data-block]')?.dataset.block);

    ref.blocks.addEventListener('click', (ev) => {
        const button = ev.target.closest('button[data-act]');
        if (!button) return;
        const { act, id } = button.dataset;
        const block = blockAt(button);
        const index = blocks.indexOf(block);
        if (act === 'heads') {
            headsOf = headsOf === block.id ? null : block.id;
            renderBlocks();
            const inBlock = (sel) => ref.blocks.querySelector(`[data-block="${block.id}"] ${sel}`);
            inBlock('.cb-head-list')?.scrollIntoView({ block: 'nearest' });
            inBlock(headsOf ? '.cb-head-option[aria-pressed="true"]' : '.cb-head-button').focus({ preventScroll: true, focusVisible: ev.detail === 0 });
            return;
        }
        if (act === 'head') {
            setHead(block, id);
            headsOf = null;
            render(); // el título puede haber dejado de estar vacío
            ref.blocks.querySelector(`[data-block="${block.id}"] .cb-head-button`).focus({ preventScroll: true, focusVisible: ev.detail === 0 });
            return;
        }
        if (act === 'upload-image') {
            pickImage(block);
            return;
        }
        if (act === 'all') for (const s of library.filter((x) => !x.isPsalms)) addSection(s.id);
        else if (act === 'fold') block.open = !block.open;
        else if (act === 'options') block.options = !block.options;
        else if (act === 'up') moveBlock(block, index - 1);
        else if (act === 'down') moveBlock(block, index + 2);
        else if (act === 'remove') { blocks.splice(index, 1); dropEmpty(); }
        else if (act === 'merge') merge(block);
        else if (act === 'split') split(block);
        else if (act === 'usual-size') block.size = null;
        else if (act === 'unfollow') block.sections = block.sections.filter((s) => s !== id);
        else if (act === 'version') {
            const song = songs.get(button.closest('[data-slug]').dataset.slug);
            const next = songVersion({ version, versions }, song) === 'short' ? 'full' : 'short';
            delete versions[song.slug];
            if (songVersion({ version, versions }, song) !== next) versions[song.slug] = next;
        } else if (act === 'chords') {
            const { slug } = button.closest('[data-slug]').dataset;
            const next = !withChords(slug);
            delete songChords[slug];
            if (withChords(slug) !== next) songChords[slug] = next;
        } else if (act === 'remove-song') removeSongs([button.closest('[data-slug]').dataset.slug]);
        render();
        const row = act === 'version' || act === 'chords' ? `.cb-row[data-slug="${CSS.escape(button.closest('[data-slug]').dataset.slug)}"] ` : '';
        if (block) ref.blocks.querySelector(`[data-block="${block.id}"] ${row}[data-act="${act}"]`)?.focus({ preventScroll: true });
    });
    const imageInput = h('input', { type: 'file', accept: '.png,.jpg,.jpeg,.webp,image/*' });
    let imageBlock = null; // apartado para el que se está eligiendo una imagen
    function pickImage(block) {
        imageBlock = block;
        imageInput.value = '';
        imageInput.click();
    }
    imageInput.addEventListener('change', async () => {
        const block = imageBlock;
        const [file] = imageInput.files;
        if (!file) return;
        try {
            const { file: image, url } = await uploadBannerImage(file);
            newImages.set(image, url);
            if (!block.banner) return; // se ha quitado la cabecera mientras se subía
            block.banner.image = image;
            renderBlocks();
        } catch (err) {
            onError(err.message);
        }
    });

    ref.blocks.addEventListener('input', (ev) => {
        if (ev.target.matches('.cb-banner-text')) blockAt(ev.target).banner.text = ev.target.value;
        if (ev.target.matches('.cb-prefix')) {
            blockAt(ev.target).prefix = ev.target.value;
            refreshPrefixes();
        }
        if (ev.target.matches('.cb-block-color')) blockAt(ev.target).color = ev.target.value.slice(1).toUpperCase();
        if (ev.target.matches('.cb-name')) blockAt(ev.target).name = ev.target.value;
        if (ev.target.matches('.cb-name, .cb-banner-text, .cb-block-color')) refreshHead(blockAt(ev.target));
        if (!ev.target.matches('.cb-name')) return;
        renderTarget();
    });
    /** Tras volver a pintar una ficha, deja el cursor en lo que se ha cambiado y lo desliza desde donde estaba. */
    function slideFrom(block, act, before) {
        const node = (extra) => ref.blocks.querySelector(`[data-block="${block.id}"] [data-act="${act}"]${extra}`);
        if (before === undefined) {
            const box = node('');
            box.checked = !box.checked;
            void box.offsetWidth;
            box.checked = !box.checked;
            box.focus({ preventScroll: true });
            return;
        }
        const chosen = node(':checked');
        const group = chosen.closest('.segmented');
        group.style.setProperty('--at', before);
        void group.offsetWidth;
        group.style.removeProperty('--at');
        chosen.focus({ preventScroll: true });
    }

    ref.blocks.addEventListener('change', (ev) => {
        const block = blockAt(ev.target);
        const { act } = ev.target.dataset;
        const before = ev.target.type === 'radio' ? [...ev.target.closest('.segmented').children].findIndex((option) => option.firstElementChild.defaultChecked) : undefined;
        if (ev.target.matches('.cb-name')) {
            block.name = cleanName(ev.target.value);
            if ((block.banner || block === sheets) && !block.name) block.name = defaultName(block);
            ev.target.value = block.name; // sin volver a pintar: puede que se esté pulsando otro botón
            refreshPrefixes();
            renderTarget();
            renderIndexes();
        } else if (ev.target.matches('.cb-prefix')) {
            block.prefix = cleanPrefix(ev.target.value);
            ev.target.value = block.prefix;
        } else if (ev.target.matches('.cb-banner-text')) {
            block.banner.text = cleanName(ev.target.value);
            ev.target.value = block.banner.text;
        } else if (ev.target.matches('[data-act="banner-image"]')) {
            block.banner.image = ev.target.value;
            refreshHead(block);
        } else if (ev.target.matches('[data-act="block-chords"]')) {
            block.chords = { yes: true, no: false }[ev.target.value] ?? null;
            render();
            slideFrom(block, act, before);
        } else if (ev.target.matches('[data-act="block-size"], [data-act="block-cols"]')) {
            const isSize = ev.target.type === 'number';
            block[isSize ? 'size' : 'cols'] = (isSize ? cleanSongSize : cleanCols)(ev.target.value);
            if (isSize) { // sin volver a pintar: puede que se esté pulsando otro botón
                ev.target.value = block.size ?? '';
                renderLook();
                return;
            }
            render();
            slideFrom(block, act, before);
        } else if (ev.target.matches('[data-act="band"]')) {
            block.band = cleanBand({ type: ev.target.value });
            renderBlocks();
            slideFrom(block, act, before);
        } else if (ev.target.matches('[data-band]')) {
            const { band: key } = ev.target.dataset;
            block.band = cleanBand({ ...block.band, [key]: ev.target.value });
            ev.target.value = block.band[key];
        } else if (ev.target.type === 'checkbox') {
            block[act] = ev.target.checked;
            renderBlocks(); // cambian el resumen y, con la numeración continua, los números y las abreviaturas
            slideFrom(block, act);
        } else if (ev.target.matches('[data-act="sort"]')) {
            block.sort = ev.target.value;
            resort(block);
            if (block.sort === 'manual') block.open = true;
            render();
            ref.blocks.querySelector(`[data-block="${block.id}"] [data-act="sort"]`).focus({ preventScroll: true });
        }
    });
    // La lista de cabeceras se cierra con Esc (sin cerrar la ventana), y al pulsar o irse a otra cosa
    ref.blocks.addEventListener('keydown', (ev) => {
        if (!headsOf || !ev.target.closest('.cb-head-box')) return;
        if (ev.key === 'Escape') closeHeads(true);
        else if (/^Arrow/.test(ev.key) && ev.target.matches('.cb-head-option')) {
            const options = [...ref.blocks.querySelectorAll('.cb-head-option')];
            const at = options.indexOf(ev.target) + (['ArrowUp', 'ArrowLeft'].includes(ev.key) ? -1 : 1);
            options[at]?.focus();
        } else return;
        ev.preventDefault();
        ev.stopPropagation();
    });
    root.addEventListener('pointerdown', (ev) => { if (headsOf && !ev.target.closest('.cb-head-box')) closeHeads(); });
    ref.blocks.addEventListener('focusout', (ev) => {
        if (headsOf && ev.relatedTarget && !ev.relatedTarget.closest('.cb-head-box')) closeHeads();
    });

    ref.blocks.addEventListener('keydown', (ev) => {
        const row = ev.target.closest('.cb-row');
        if (!row || ev.target !== row) return;
        const { slug } = row.dataset;
        const block = blockAt(row);
        const at = block.songs.indexOf(slug);
        if (ev.key === 'Delete' || ev.key === 'Backspace') {
            const next = block.songs[at + 1] || block.songs[at - 1];
            removeSongs([slug]);
            render();
            focusRow(next);
        } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
            const step = ev.key === 'ArrowUp' ? -1 : 1;
            const other = block.songs[at + step];
            if (ev.altKey && other) {
                moveSong(slug, block, step === -1 ? other : block.songs[at + 2]);
                render();
                focusRow(slug);
            } else focusRow(other);
        } else return;
        ev.preventDefault();
        ev.stopPropagation();
    });
    const focusRow = (slug) => slug && ref.blocks.querySelector(`.cb-row[data-slug="${CSS.escape(slug)}"]`)?.focus();

    // Arrastrar canciones (también a otro apartado) y apartados enteros
    const clearDropMarks = () => ref.blocks.querySelectorAll('.is-over, .is-over-after').forEach((n) => n.classList.remove('is-over', 'is-over-after'));

    /** Sitio donde caería lo que se arrastra: { node, isAfter }. */
    function dropPlace(ev) {
        const card = ev.target.closest?.('[data-block]:not(.cb-sheets)');
        if (!drag || !card) return null;
        const node = (drag.slug && ev.target.closest('.cb-row')) || card;
        const box = node.getBoundingClientRect();
        return { node, card, isAfter: ev.clientY > box.top + box.height / 2 };
    }
    ref.blocks.addEventListener('dragstart', (ev) => {
        const row = ev.target.closest?.('.cb-row');
        const grip = ev.target.closest?.('.cb-grip');
        if (!row && !grip) { ev.preventDefault(); return; }
        drag = row ? { slug: row.dataset.slug } : { block: blockAt(grip) };
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', row ? row.dataset.slug : drag.block.name);
        if (grip) ev.dataTransfer.setDragImage(grip.closest('.cb-block-head'), 12, 12);
    });
    ref.blocks.addEventListener('dragover', (ev) => {
        const place = dropPlace(ev);
        if (!place) return;
        ev.preventDefault();
        clearDropMarks();
        place.node.classList.add(place.isAfter ? 'is-over-after' : 'is-over');
    });
    ref.blocks.addEventListener('drop', (ev) => {
        const place = dropPlace(ev);
        if (!place) return;
        ev.preventDefault();
        const block = blockById(place.card.dataset.block);
        if (drag.block) moveBlock(drag.block, blocks.indexOf(block) + (place.isAfter ? 1 : 0));
        else {
            const over = place.node.dataset.slug;
            const isSameBlock = blockOf(drag.slug) === block;
            if (over) moveSong(drag.slug, block, place.isAfter ? block.songs[block.songs.indexOf(over) + 1] : over);
            else if (!isSameBlock) moveSong(drag.slug, block, null);
        }
        drag = null;
        render();
    });
    ref.blocks.addEventListener('dragend', () => {
        drag = null;
        clearDropMarks();
    });

    // -----------------------------------------------------------------------
    // PORTADA Y TEXTOS
    // -----------------------------------------------------------------------
    const activeCover = () => (ownCover && cover ? { file: cover.file, fill: cover.fill } : null);

    function renderCover() {
        const title = field.titulo.value.trim() || 'Cantoral';
        for (const tile of ref.covers.children) {
            const { value } = tile.firstChild;
            tile.firstChild.checked = value === (ownCover ? 'own' : style);
            const page = tile.querySelector('.cb-cover-page');
            if (value !== 'own') paint.cover(page, { title, style: value });
            else if (cover?.url) paint.cover(page, { title, cover, url: cover.url });
        }
        ref.drop.classList.toggle('hidden', !ownCover);
        ref.titleField.classList.toggle('hidden', ownCover);
        ref.coverName.textContent = cover ? cover.name : 'o arrástralo aquí';
        ref.pick.querySelector('.btn-label').textContent = cover ? 'Cambiar archivo' : 'Elegir archivo';
        ref.coverNote.textContent = cover ? cover.notes.join(' ') : '';
        paint.cover(ref.previewCover, { title, style, cover: ownCover ? cover || {} : null, url: cover?.url });
        paint.text(ref.previewText, { edicion: field.edicion.value.trim(), presentacion: field.presentacion.value });
    }

    async function chooseCover(file) {
        if (!file) return;
        ref.pick.disabled = true;
        ref.coverName.textContent = 'Preparando la portada…';
        try {
            cover = { ...await uploadCover(file), name: file.name };
            ownCover = true;
        } catch (err) {
            onError(err.message);
        } finally {
            ref.pick.disabled = false;
            renderCover();
        }
    }

    // Una miniatura por diseño y, al final, la propia
    ref.covers.append(...[...COVER_STYLES, { id: 'own', name: 'Portada propia' }].map(({ id, name }) => h('label.cb-cover', {},
        h('input', { type: 'radio', name: 'cb-cover', value: id }),
        h('span.cb-cover-thumb', { 'aria-hidden': 'true' }, h('span.cb-cover-page', {}, id === 'own' && icon('upload'))),
        h('span', {}, name))));
    ref.covers.addEventListener('change', (ev) => {
        ownCover = ev.target.value === 'own';
        if (!ownCover) style = ev.target.value;
        renderCover();
    });
    ref.pick.addEventListener('click', () => {
        ref.file.value = '';
        ref.file.click();
    });
    ref.file.addEventListener('change', () => chooseCover(ref.file.files[0]));
    ref.drop.addEventListener('dragover', (ev) => {
        ev.preventDefault();
        ref.drop.classList.add('is-over');
    });
    ref.drop.addEventListener('dragleave', () => ref.drop.classList.remove('is-over'));
    ref.drop.addEventListener('drop', (ev) => {
        ev.preventDefault();
        ref.drop.classList.remove('is-over');
        chooseCover(ev.dataTransfer.files[0]);
    });
    for (const [key, input] of Object.entries(field)) {
        input.value = options[key] || '';
        input.addEventListener('input', renderCover);
    }

    // -----------------------------------------------------------------------
    // OPCIONES
    // -----------------------------------------------------------------------
    function setColor(hex) {
        ref.color.value = `#${hex}`.toLowerCase();
        for (const swatch of ref.swatches.children) swatch.classList.toggle('active', swatch.dataset.color === hex.toUpperCase());
    }
    ref.swatches.append(...Object.entries(COLORS).map(([hex, name]) => {
        const swatch = h('button.color-swatch', { type: 'button', 'data-color': hex, title: name, 'aria-label': name, style: `background:#${hex}` });
        swatch.addEventListener('click', () => setColor(hex));
        return swatch;
    }));
    ref.color.addEventListener('input', () => setColor(ref.color.value.slice(1)));
    attachColorPicker(ref.color);
    setColor(options.color);
    root.querySelectorAll('[name="cb-version"]').forEach((radio) => radio.addEventListener('change', () => {
        version = radio.value;
        render();
    }));
    ref.versionHelp.addEventListener('click', (ev) => {
        if (!ev.target.closest('[data-act="same-version"]')) return;
        for (const slug of Object.keys(versions)) delete versions[slug];
        render();
    });

    root.querySelectorAll('[name="cb-chords"]').forEach((radio) => radio.addEventListener('change', () => {
        bookChords = radio.value === 'yes';
        render();
    }));
    Object.assign(ref.songSize, { min: SONG_SIZE.min, max: SONG_SIZE.max });
    ref.songSize.addEventListener('change', () => {
        songSize = cleanSongSize(ref.songSize.value) ?? USUAL_LOOK.size;
        render();
    });
    for (const radio of root.querySelectorAll('[name="cb-cols"]')) radio.addEventListener('change', () => {
        songCols = cleanCols(radio.value);
        render();
    });
    ref.lookHelp.addEventListener('click', (ev) => {
        if (!ev.target.closest('[data-act="same-look"]')) return;
        songLooks = Object.fromEntries(Object.entries(songLooks).filter(([, { join }]) => join).map(([slug]) => [slug, { join: true }]));
        for (const block of blocks) Object.assign(block, { size: null, cols: null });
        render();
    });
    ref.chordsHelp.addEventListener('click', (ev) => {
        if (!ev.target.closest('[data-act="same-chords"]')) return;
        for (const slug of Object.keys(songChords)) delete songChords[slug];
        for (const block of blocks) block.chords = null;
        render();
    });

    // -----------------------------------------------------------------------
    // ÍNDICES
    // -----------------------------------------------------------------------
    // keys: sus apartados, o null si es del libro entero
    let indexes = options.indices.map((id) => ({ id: `i${nextId++}`, ...parseIndex(id), title: options.titulosIndices?.[id] || '' }));

    /** Lo que de verdad lleva un índice: con todos los apartados es el del libro entero, y con uno solo no hay nada que separar. */
    function scopeOf({ keys, order }) {
        const own = blocks.map((b) => b.key).filter((key) => !keys || keys.includes(key));
        const isWhole = !keys || own.length === blocks.length;
        return { keys: isWhole ? null : own, order: order === 'split' && own.length === 1 ? 'alpha' : order, isSingle: own.length === 1 };
    }
    const finalId = (index) => {
        const { keys, order } = scopeOf(index);
        return indexId(keys, order);
    };
    const orderName = (order, isSingle) => ({
        alpha: 'Alfabético', order: isSingle ? 'De aparición' : 'De aparición, por apartados', split: 'Alfabético, por apartados', first: 'Por la primera frase',
    })[order];

    function renderIndexes() {
        indexes = indexes.filter(({ keys }) => !keys || blocks.some((b) => keys.includes(b.key))); // fuera los de apartados que ya no están
        const ids = indexes.map(finalId);
        const button = (act, name, title, disabled) => h('button.btn-solo.btn-tool', { type: 'button', 'data-act': act, title, 'aria-label': title, disabled }, icon(name));
        const chip = (key, text, isOn) => h(`button.tag-chip-btn${isOn ? '.selected' : ''}`, { type: 'button', 'data-act': 'scope', 'data-key': key, 'aria-pressed': String(isOn) }, text);
        ref.indexes.replaceChildren(...indexes.map((index, i) => {
            const { keys, order, isSingle } = scopeOf(index);
            return h('article.cb-block', { 'data-index': index.id },
                h('header.cb-block-head', {},
                    h('input.cb-name', { type: 'text', value: index.title, maxlength: MAX_INDEX_TITLE, placeholder: autoIndexTitle(ids[i], ids, blocks), 'aria-label': 'Título del índice', autocomplete: 'off' }),
                    button('up', 'up', 'Subir índice', i === 0),
                    button('down', 'down', 'Bajar índice', i === indexes.length - 1),
                    button('remove', 'trash', 'Quitar índice')),
                h('div.cb-index-fields', {},
                    h('span', {}, 'Canciones'),
                    h('div', { role: 'group', 'aria-label': 'Canciones del índice' }, chip('', 'Todo el libro', !keys),
                        ...(blocks.length > 1 ? blocks.map((b, n) => chip(b.key, blockLabel(b, n), Boolean(keys?.includes(b.key)))) : [])),
                    h('span', {}, 'Orden'),
                    h('select', { 'aria-label': 'Orden del índice' }, ...INDEX_ORDERS.filter((x) => x !== 'split' || !isSingle).map((x) => h('option', { value: x, selected: x === order }, orderName(x, isSingle))))),
                ids.indexOf(ids[i]) < i && h('small.cb-warning', {}, 'Es igual que otro de arriba: solo saldrá una vez.'));
        }));
        if (indexes.length === 0) ref.indexes.append(h('p.cb-empty', {}, 'El libro no lleva ningún índice.'));
    }
    const indexAt = (node) => indexes.findIndex(({ id }) => id === node.closest('[data-index]').dataset.index);
    const focusIndex = (id, sel) => ref.indexes.querySelector(`[data-index="${id}"] ${sel}`)?.focus();
    ref.indexes.addEventListener('input', (ev) => {
        if (ev.target.matches('.cb-name')) indexes[indexAt(ev.target)].title = ev.target.value;
    });
    ref.indexes.addEventListener('change', (ev) => {
        if (!ev.target.matches('select')) return;
        const index = indexes[indexAt(ev.target)];
        index.order = ev.target.value;
        renderIndexes();
        focusIndex(index.id, 'select');
    });
    ref.indexes.addEventListener('click', (ev) => {
        const button = ev.target.closest('button');
        if (!button) return;
        const { act, key } = button.dataset;
        const at = indexAt(button);
        const index = indexes[at];
        if (act === 'scope') {
            // Desde «Todo el libro», pulsar un apartado deja solo ese; sin ninguno, vuelve a ser del libro entero
            const now = scopeOf(index).keys || [];
            const keys = now.includes(key) ? now.filter((k) => k !== key) : [...now, key];
            index.keys = key && keys.length ? keys : null;
        } else {
            indexes.splice(at, 1);
            if (act !== 'remove') indexes.splice(at + (act === 'up' ? -1 : 1), 0, index);
        }
        renderIndexes();
        if (act === 'scope') focusIndex(index.id, `[data-key="${key}"]`);
        else if (act === 'remove') ref.addIndex.focus();
        else focusIndex(index.id, indexes[act === 'up' ? 0 : indexes.length - 1] === index ? 'header button:not(:disabled)' : `[data-act="${act}"]`);
    });
    ref.addIndex.addEventListener('click', () => {
        const ids = indexes.map(finalId);
        const index = { id: `i${nextId++}`, keys: null, order: INDEX_ORDERS.find((order) => !ids.includes(finalId({ keys: null, order }))) || 'alpha', title: '' };
        indexes.push(index);
        renderIndexes();
        ref.addIndex.scrollIntoView({ block: 'nearest' });
        focusIndex(index.id, '[data-act="scope"]');
    });

    ref.comments.checked = book.comments;
    if (!isNew) ref.commentsLabel.textContent += ' (se nota al actualizar letras)';

    async function toggleChords() {
        if (ref.chordsOn.checked && !chordPicker) {
            ref.chordsOn.disabled = true;
            try {
                chordPicker = await createChordPicker(ref.chords, { config: chords || undefined });
            } catch {
                ref.chordsOn.checked = false;
                onError('No se han podido cargar los acordes.');
            } finally {
                ref.chordsOn.disabled = false;
            }
        }
        ref.chords.classList.toggle('hidden', !ref.chordsOn.checked);
        renderBlocks();
    }
    ref.chordsBox.classList.toggle('hidden', !isNew);
    ref.chordsOn.addEventListener('change', toggleChords);

    // -----------------------------------------------------------------------
    function showTab(id) {
        for (const btn of root.querySelectorAll('[data-tab]')) {
            btn.classList.toggle('active', btn.dataset.tab === id);
            btn.setAttribute('aria-selected', String(btn.dataset.tab === id));
        }
        for (const panel of root.querySelectorAll('[data-panel]')) panel.classList.toggle('hidden', panel.dataset.panel !== id);
    }
    root.querySelector('.cb-tabs').addEventListener('click', (ev) => {
        if (ev.target.dataset.tab) showTab(ev.target.dataset.tab);
    });

    const getResult = () => {
        const titles = {}; // índice -> título escrito a mano; de dos iguales vale el primero
        for (const index of indexes) titles[finalId(index)] ??= index.title.trim();
        return {
            book: {
                comments: ref.comments.checked,
                cover: activeCover(),
                coverStyle: style,
                version,
                versions: { ...versions },
                tones: book.tones || {}, // estos se cambian en el panel de cada canción
                capos: book.capos || {},
                chords: bookChords,
                songChords: { ...songChords },
                size: songSize,
                cols: songCols,
                songLooks: { ...songLooks },
                sheets: { name: sheets.name, banner: sheets.banner && { ...sheets.banner }, color: sheets.color, band: sheets.band },
                blocks: blocks.map(({ key, name, sections, sort, banner = null, tracks = false, skip, prefix = '', color = '', thumbs, band = null, continued = false, chords: own = null, size = null, cols = null, songs: list }) => ({
                    key, name, sections, sort, banner: banner && { ...banner }, tracks, skip, prefix, color, thumbs, band, continued, chords: own, size, cols, songs: list,
                })),
            },
            options: {
                titulo: field.titulo.value.trim(),
                edicion: field.edicion.value.trim(),
                presentacion: field.presentacion.value,
                color: ref.color.value.slice(1).toUpperCase(),
                indices: Object.keys(titles),
                titulosIndices: Object.fromEntries(Object.entries(titles).filter(([, title]) => title)),
            },
            ...(isNew ? { chords: ref.chordsOn.checked && chordPicker ? chordPicker.getConfig() : null } : {}), // las de uno abierto no cambian
        };
    };

    const focusBlock = focusSlug && blockOf(focusSlug);
    if (focusBlock) {
        focusBlock.open = true;
        target = focusBlock.id;
    }
    render();
    renderCover();
    showTab(tab);
    if (focusBlock) requestAnimationFrame(() => ref.blocks.querySelector('.is-focus')?.scrollIntoView({ block: 'center' }));

    if (focusSheets) requestAnimationFrame(() => ref.blocks.querySelector('.cb-sheets')?.scrollIntoView({ block: 'start' }));

    const initial = JSON.stringify(getResult());
    return {
        getResult,
        /** Falta por elegir el archivo de la portada propia. */
        lacksCover: () => ownCover && !cover,
        showTab,
        isChanged: () => JSON.stringify(getResult()) !== initial,
        destroy: () => {
            chordPicker?.destroy();
            root.replaceChildren();
        },
    };
}
