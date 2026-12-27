/**
 * Compositor de cantorales: elige canciones, apartados, portada y opciones. Es la misma ventana para crear un
 * cantoral y para cambiar el que está abierto. No habla con el servidor salvo a través de lo que se le pasa.
 */
import { INDEXES, MAX_INDEX_TITLE, MAX_NAME, MAX_PREFIX, autoIndexTitle, cleanName, cleanPrefix, indexPrefixes, sectionBlock, songVersion, sortKey, sortSongs } from './estructura-cantoral.mjs';
import { plain } from '../javascript/modules/textos.mjs';

const TABS = { songs: 'Canciones', cover: 'Portada y textos', options: 'Opciones' };
const SORTS = { alpha: 'Alfabético', order: 'El del disco', manual: 'A mano' };
const COLORS = { C0392B: 'Rojo', C85A17: 'Naranja', '1E4D8C': 'Azul', '1B1B1B': 'Negro' };
const INDEX_NAMES = { titulo: 'Alfabético, por el título', orden: 'Por orden de aparición, con sus apartados', primeras: 'De comienzo de canción, para buscarla por su primera frase' };
const NEW_BLOCK = 'new';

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
            <div class="cb-choice" role="radiogroup" aria-label="Portada">
                <label class="check-row"><input type="radio" name="cb-cover" value="group"> <span>Portada del grupo</span></label>
                <label class="check-row"><input type="radio" name="cb-cover" value="own"> <span>Portada propia</span></label>
            </div>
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
    <section class="cb-options-tab" data-panel="options">
        <div class="cb-form">
            <div class="field">
                <span class="chp-label">Color de los acordes</span>
                <div class="color-picker-row">
                    <input type="color" data-ref="color" aria-label="Color de los acordes">
                    <div class="color-swatches" data-ref="swatches"></div>
                </div>
            </div>
            <div class="field" role="radiogroup" aria-labelledby="cb-version-label">
                <span class="chp-label" id="cb-version-label">Versión de las canciones</span>
                <label class="check-row"><input type="radio" name="cb-version" value="usual"> <span>La habitual: la corta, en las que la tienen</span></label>
                <label class="check-row"><input type="radio" name="cb-version" value="full"> <span>La larga</span></label>
                <small data-ref="versionHelp"></small>
            </div>
            <div class="field" role="group" aria-labelledby="cb-indexes-label">
                <span class="chp-label" id="cb-indexes-label">Índices</span>
                <div data-ref="indexes"></div>
                <small>Los marcados salen al principio del libro, en este orden. Si dejas un título vacío, se usa el que se ve en gris.</small>
            </div>
            <label class="check-row"><input type="checkbox" data-ref="thumbs"> <span>Pestañas con la letra en el canto de la página (apartados en orden alfabético)</span></label>
            <label class="check-row"><input type="checkbox" data-ref="comments"> <span data-ref="commentsLabel">Comentarios de las canciones</span></label>
        </div>
        <div class="cb-form" data-ref="chordsBox">
            <label class="check-row"><input type="checkbox" data-ref="chordsOn"> <span>Hojas de acordes al final</span></label>
            <div data-ref="chords" class="hidden"></div>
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
const sortName = (id, block) => (id === 'order' && !block.disc ? 'Año litúrgico' : SORTS[id]);

/**
 * Pinta el compositor en `root`.
 *   library       [{ id, name, sort, isPsalms, songs: [{ slug, title, author, order, isPsalm }] }] de este ordenador
 *   book, options estructura y textos de partida (estructura-cantoral.mjs)
 *   docSongs      canciones del cantoral abierto, por si alguna no está en este ordenador: { slug: { title, author } }
 *   isNew         false al cambiar un cantoral abierto: sus hojas de acordes tienen ventana propia
 *   onlyImages    la portada propia no puede ser un PDF (en la página pública no hay con qué leerlo)
 *   uploadCover   async (File) -> { file, fill, url, notes }
 *   paint         { cover(node, { title, cover, url }), text(node, { edicion, presentacion }) }
 * Devuelve { getResult, isChanged, destroy }.
 */
export function createComposer(root, {
    library, book, options, docSongs = {}, isNew = true, tab = 'songs', focusSlug = '', coverUrl = null,
    onlyImages = false, uploadCover, paint, createChordPicker, chords = null, onChange = () => {}, onError = () => {},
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
    const withId = (block) => ({ ...block, id: `b${nextId++}`, open: false });
    let blocks = book.blocks.map(withId);
    let target = NEW_BLOCK;
    const openSections = new Set();
    let cover = book.cover ? { ...book.cover, url: coverUrl, name: 'Portada del cantoral', notes: [] } : null;
    let ownCover = Boolean(cover);
    let version = book.version || 'usual';
    const versions = { ...book.versions }; // las elegidas canción a canción
    let chordPicker = null;
    let drag = null; // { slug } o { block }

    // -----------------------------------------------------------------------
    // CAMBIOS EN LA ESTRUCTURA
    // -----------------------------------------------------------------------
    const blockOf = (slug) => blocks.find((b) => b.songs.includes(slug));
    const blockById = (id) => blocks.find((b) => b.id === id);
    const areAllPsalms = (block) => block.songs.every((slug) => songs.get(slug)?.isPsalm);
    const countLabel = (block) => (areAllPsalms(block) ? plural(block.songs.length, 'salmo', 'salmos') : plural(block.songs.length, 'canción', 'canciones'));
    const isFollowed = (id) => blocks.some((b) => b.sections.includes(id));

    function resort(block) {
        // Una canción no tiene sitio en el año litúrgico ni un salmo en un disco: se queda donde se ponga
        if (block.sort === 'order' && (block.disc ? block.songs.some((slug) => songs.get(slug)?.isPsalm) : !areAllPsalms(block))) block.sort = 'manual';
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
            const isOnlyPsalms = section.isPsalms && areAllPsalms(block);
            block.sections.push(id);
            block.disc = false; // con otras canciones ya no es un disco
            if (block.sort === 'order' && !isOnlyPsalms) block.sort = 'alpha';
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
            block = withId({ name: isPsalm ? 'Salmos' : blocks.length ? 'Selección' : '', sections: [], sort: isPsalm ? 'order' : 'alpha', disc: false, skip: [], songs: [] });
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
        upper.disc = false;
        if (upper.sort === 'order' && !isOnlyPsalms) upper.sort = 'alpha';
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
                : { name: 'Selección', sections: [], sort: 'alpha', disc: false };
            if (!id && areAllPsalms({ songs: slugs })) Object.assign(base, { name: 'Salmos', sort: 'order' });
            const skip = block.skip.filter((slug) => songs.get(slug)?.section === id);
            const part = withId({ ...base, skip, songs: slugs });
            if (block.sort === 'manual' && !part.disc) part.sort = 'manual'; // conserva el orden puesto a mano
            resort(part);
            return part;
        });
        blocks.splice(blocks.indexOf(block), 1, ...parts);
        if (target === block.id) target = NEW_BLOCK;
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

    /** La abreviatura que lleva cada apartado si no se escribe otra. */
    const autoPrefixes = () => blocks.map((block, i) => indexPrefixes(blocks.map((b) => (b === block ? { ...b, prefix: '' } : b)))[i] || 'Ninguna');
    const refreshPrefixes = () => {
        const auto = autoPrefixes();
        ref.blocks.querySelectorAll('.cb-prefix').forEach((input, i) => { input.placeholder = auto[i]; });
    };

    function renderBlock(block, index, autoPrefix) {
        const button = (act, name, title, disabled = false) => h('button.btn-solo.btn-tool', { type: 'button', 'data-act': act, title, 'aria-label': title, disabled }, icon(name));
        const local = (slug) => songs.get(slug) || { slug, title: slug, author: '' };
        const number = (slug, i) => (block.disc && block.sort === 'order' && local(slug).order) || i + 1;
        return h(`article.cb-block${block.id === target ? '.is-target' : ''}`, { 'data-block': block.id },
            h('header.cb-block-head', {},
                h('span.cb-grip', { draggable: 'true', title: 'Arrastra para cambiar el orden de los apartados' }, icon('grip')),
                h(`button.cb-fold${block.open ? '.is-open' : ''}`, { type: 'button', 'data-act': 'fold', 'aria-expanded': String(block.open), title: block.open ? 'Ocultar canciones' : 'Ver canciones' }, icon('chevron')),
                h('input.cb-name', { type: 'text', value: block.name, maxlength: MAX_NAME, placeholder: block.disc ? 'Título del disco' : 'Sin título en el libro', 'aria-label': 'Título del apartado', autocomplete: 'off' }),
                h('small', {}, countLabel(block)),
                button('up', 'up', 'Subir apartado', index === 0),
                button('down', 'down', 'Bajar apartado', index === blocks.length - 1),
                button('remove', 'trash', 'Quitar apartado')),
            h('div.cb-block-tools', {},
                h('label', {}, 'Orden ', h('select', { 'data-act': 'sort', value: block.sort },
                    ...Object.keys(SORTS).filter((id) => id !== 'order' || block.disc || areAllPsalms(block)).map((id) => h('option', { value: id, selected: id === block.sort }, sortName(id, block))))),
                h('label', { title: 'Va delante del número de sus canciones en los índices. Vacía, se usa la que se ve en gris' }, 'Abreviatura ',
                    h('input.cb-prefix', { type: 'text', value: block.prefix || '', maxlength: MAX_PREFIX, placeholder: autoPrefix, autocomplete: 'off', spellcheck: 'false' })),
                index > 0 && h('button.link-btn', { type: 'button', 'data-act': 'merge' }, 'Unir con el de arriba'),
                partsOf(block).length > 1 && h('button.link-btn', { type: 'button', 'data-act': 'split' }, 'Separar por secciones')),
            block.sections.length > 0 && h('div.cb-chips', {}, ...block.sections.map((id) => h('span.cb-chip', { title: 'Al actualizar letras se preguntará por las canciones nuevas de esta sección' },
                `${sectionById.get(id)?.name || id}: sección entera`,
                h('button', { type: 'button', 'data-act': 'unfollow', 'data-id': id, title: 'Dejar sus canciones, pero no preguntar por las nuevas', 'aria-label': 'Dejar de seguir la sección' }, '×')))),
            block.open && h('ol.cb-rows', {}, ...block.songs.map((slug, i) => h(`li.cb-row${slug === focusSlug ? '.is-focus' : ''}`, { draggable: 'true', tabindex: '0', 'data-slug': slug, title: 'Arrastra para moverla (Alt + ↑ ↓)' },
                icon('grip'), h('span.cb-num', {}, `${number(slug, i)}.`), songText(local(slug)),
                versionButton(local(slug)),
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
        ref.blocks.replaceChildren(...blocks.map((block, i) => renderBlock(block, i, prefixes[i])));
        ref.blocks.scrollTop = top;
    }

    function renderVersions() {
        const both = blocks.flatMap((b) => b.songs).map((slug) => songs.get(slug)).filter((song) => song?.usual);
        const own = both.filter((song) => versions[song.slug]);
        for (const radio of root.querySelectorAll('[name="cb-version"]')) radio.checked = radio.value === version;
        ref.versionHelp.replaceChildren(
            both.length === 0 ? 'Ninguna canción del cantoral tiene dos versiones.'
                : `${plural(both.length, 'canción tiene', 'canciones tienen')} las dos. En «Canciones» puedes cambiarla en cada una: despliega su apartado y pulsa «Corta» o «Larga».`,
            ...(own.length ? [` Ahora hay ${plural(own.length, 'elegida', 'elegidas')} a mano. `, h('button.link-btn', { type: 'button', 'data-act': 'same-version' }, 'Que sigan a las demás')] : []));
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
        if (act === 'all') for (const s of library.filter((x) => !x.isPsalms)) addSection(s.id);
        else if (act === 'fold') block.open = !block.open;
        else if (act === 'up') moveBlock(block, index - 1);
        else if (act === 'down') moveBlock(block, index + 2);
        else if (act === 'remove') { blocks.splice(index, 1); dropEmpty(); }
        else if (act === 'merge') merge(block);
        else if (act === 'split') split(block);
        else if (act === 'unfollow') block.sections = block.sections.filter((s) => s !== id);
        else if (act === 'version') {
            const song = songs.get(button.closest('[data-slug]').dataset.slug);
            const next = songVersion({ version, versions }, song) === 'short' ? 'full' : 'short';
            delete versions[song.slug];
            if (songVersion({ version, versions }, song) !== next) versions[song.slug] = next;
        } else if (act === 'remove-song') removeSongs([button.closest('[data-slug]').dataset.slug]);
        render();
        const row = act === 'version' ? `.cb-row[data-slug="${CSS.escape(button.closest('[data-slug]').dataset.slug)}"] ` : '';
        if (block) ref.blocks.querySelector(`[data-block="${block.id}"] ${row}[data-act="${act}"]`)?.focus({ preventScroll: true });
    });
    ref.blocks.addEventListener('input', (ev) => {
        if (ev.target.matches('.cb-prefix')) {
            blockAt(ev.target).prefix = ev.target.value;
            refreshPrefixes();
        }
        if (!ev.target.matches('.cb-name')) return;
        blockAt(ev.target).name = ev.target.value;
        renderTarget();
    });
    ref.blocks.addEventListener('change', (ev) => {
        const block = blockAt(ev.target);
        if (ev.target.matches('.cb-name')) {
            block.name = cleanName(ev.target.value);
            if (block.disc && !block.name) block.name = sectionBlock(sectionById.get(block.sections[0]) || { name: 'Disco', songs: [] }).name;
            ev.target.value = block.name; // sin volver a pintar: puede que se esté pulsando otro botón
            refreshPrefixes();
            renderTarget();
        } else if (ev.target.matches('.cb-prefix')) {
            block.prefix = cleanPrefix(ev.target.value);
            ev.target.value = block.prefix;
        } else if (ev.target.matches('[data-act="sort"]')) {
            block.sort = ev.target.value;
            resort(block);
            if (block.sort === 'manual') block.open = true;
            render();
        }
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
        const card = ev.target.closest?.('[data-block]');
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
        for (const radio of root.querySelectorAll('[name="cb-cover"]')) radio.checked = (radio.value === 'own') === ownCover;
        ref.drop.classList.toggle('hidden', !ownCover);
        ref.titleField.classList.toggle('hidden', ownCover);
        ref.coverName.textContent = cover ? cover.name : 'o arrástralo aquí';
        ref.pick.querySelector('.btn-label').textContent = cover ? 'Cambiar archivo' : 'Elegir archivo';
        ref.coverNote.textContent = cover ? cover.notes.join(' ') : '';
        paint.cover(ref.previewCover, { title: field.titulo.value.trim() || 'Cantoral', cover: ownCover ? cover || {} : null, url: cover?.url });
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

    root.querySelectorAll('[name="cb-cover"]').forEach((radio) => radio.addEventListener('change', () => {
        ownCover = radio.value === 'own';
        renderCover();
    }));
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

    // Primero los que lleva, en su orden, y detrás los demás
    const indexes = [...new Set([...options.indices, ...Object.keys(INDEXES)])].map((id) => ({ id, isOn: options.indices.includes(id), title: options.titulosIndices?.[id] || '' }));
    const chosenIndexes = () => indexes.filter((x) => x.isOn).map((x) => x.id);
    function renderIndexes() {
        const move = (act, title, disabled) => h('button.btn-solo.btn-tool', { type: 'button', 'data-act': act, title, 'aria-label': title, disabled }, icon(act));
        ref.indexes.replaceChildren(...indexes.map(({ id, isOn, title }, i) => h('div.cb-index', { 'data-index': id },
            h('label.check-row', {}, h('input', { type: 'checkbox', checked: isOn }), h('span', {}, INDEX_NAMES[id])),
            move('up', 'Subir índice', i === 0),
            move('down', 'Bajar índice', i === indexes.length - 1),
            isOn && h('input.cb-input', { type: 'text', value: title, maxlength: MAX_INDEX_TITLE, placeholder: autoIndexTitle(id, chosenIndexes()), 'aria-label': 'Título del índice', autocomplete: 'off' }))));
    }
    const indexAt = (node) => indexes.findIndex(({ id }) => id === node.closest('[data-index]').dataset.index);
    ref.indexes.addEventListener('change', (ev) => {
        if (ev.target.type !== 'checkbox') return;
        const index = indexes[indexAt(ev.target)];
        index.isOn = ev.target.checked;
        renderIndexes(); // el título en gris depende de cuántos haya
        ref.indexes.querySelector(`[data-index="${index.id}"] [type="checkbox"]`).focus();
    });
    ref.indexes.addEventListener('input', (ev) => {
        if (ev.target.type === 'text') indexes[indexAt(ev.target)].title = ev.target.value;
    });
    ref.indexes.addEventListener('click', (ev) => {
        const button = ev.target.closest('button');
        if (!button) return;
        const { act } = button.dataset;
        const at = indexAt(button);
        const [moved] = indexes.splice(at, 1);
        indexes.splice(at + (act === 'up' ? -1 : 1), 0, moved);
        renderIndexes();
        const row = ref.indexes.querySelector(`[data-index="${moved.id}"]`);
        (row.querySelector(`[data-act="${act}"]:not(:disabled)`) || row.querySelector('button:not(:disabled)')).focus();
    });
    renderIndexes();
    ref.thumbs.checked = book.thumbs;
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

    const getResult = () => ({
        book: {
            thumbs: ref.thumbs.checked,
            comments: ref.comments.checked,
            cover: activeCover(),
            version,
            versions: { ...versions },
            tones: book.tones || {}, // estos se cambian en el panel de cada canción
            capos: book.capos || {},
            blocks: blocks.map(({ name, sections, sort, disc, skip, prefix = '', songs: list }) => ({ name, sections, sort, disc, skip, prefix, songs: list })),
        },
        options: {
            titulo: field.titulo.value.trim(),
            edicion: field.edicion.value.trim(),
            presentacion: field.presentacion.value,
            color: ref.color.value.slice(1).toUpperCase(),
            indices: chosenIndexes(),
            titulosIndices: Object.fromEntries(indexes.filter((x) => x.isOn && x.title.trim()).map((x) => [x.id, x.title.trim()])),
        },
        chords: isNew && ref.chordsOn.checked && chordPicker ? chordPicker.getConfig() : null,
    });

    const focusBlock = focusSlug && blockOf(focusSlug);
    if (focusBlock) {
        focusBlock.open = true;
        target = focusBlock.id;
    }
    render();
    renderCover();
    showTab(tab);
    if (focusBlock) requestAnimationFrame(() => ref.blocks.querySelector('.is-focus')?.scrollIntoView({ block: 'center' }));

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
