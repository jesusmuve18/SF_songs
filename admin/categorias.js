/**
 * Poner categorías deprisa: una canción detrás de otra, con el teclado o el ratón. Cada cambio se guarda al momento en
 * su archivo (POST /api/song/tags). Una canción está pendiente mientras no tenga ninguna y no se haya dado por hecha.
 */
const $ = (id) => document.getElementById(id);
const DONE_KEY = 'sf_categorias_revisadas'; // las que se han dado por hechas sin ninguna categoría

/** Palabras que hacen pensar en cada categoría. Solo se marcan con rayitas: nunca se ponen solas. */
const HINTS = {
    Entrada: { text: /\b(reunidos|venimos|venid|vienen con alegria|casa del senor|que alegria|juntos como hermanos)\b/ },
    Perdón: { text: /\b(ten piedad|kyrie|perdon(?:a|anos|ame)|misericordia)\b/ },
    Gloria: { title: /\bgloria\b/, text: /gloria a dios en el cielo/ },
    Aleluya: { title: /\bal+elu[iy]a/ },
    Ofertorio: { text: /\b(ofrec\w+|ofrenda|presentamos|te traemos|pan y (?:el )?vino)\b/ },
    Santo: { title: /^sant[oa]\b(?! francisco)/, text: /santo,? santo/ },
    Paz: { title: /\b(paz|shalom)\b/ },
    Comunión: { text: /\b(comunion|cuerpo y (?:tu )?sangre|pan de vida|eucaristia|alimento|banquete)\b/ },
    Salida: { text: /\b(id (?:y|por)|enviad?[oa]?s?|anuncia(?:r|d|mos)|testigos)\b/ },
    Adoración: { text: /\b(ador(?:o|ar|arte|amos|acion|ando)|postrad?[oa]?|me postro)\b/ },
    María: { text: /\b(maria|ave|madre de dios|madre nuestra|virgen)\b/ },
    Navidad: { section: 'que-noche-tan-grande', text: /\b(navidad|belen|pesebre|portal|nochebuena|villancico)\b/ },
    Pascua: { section: 'pascua', text: /\b(resucit\w+|pascua)\b/ },
};
const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

let songs = [];
let defaults = [];
let current = null;
let saving = Promise.resolve();
let failed = 0;
const seen = new Set(); // las que se han visto con este filtro: siguen en la lista para poder volver a ellas

function readDone() {
    try {
        return new Set(JSON.parse(localStorage.getItem(DONE_KEY)) || []);
    } catch {
        return new Set();
    }
}
const done = readDone();
const isPending = (song) => song.tags.length === 0 && !done.has(song.base);

function make(tag, className, text = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}

/** Las de siempre y, detrás, las que se hayan inventado. */
const allTags = () => [...defaults, ...[...new Set(songs.flatMap((s) => s.tags))].filter((t) => !defaults.includes(t)).sort((a, b) => a.localeCompare(b, 'es'))];

/** A cada categoría, la primera letra de su nombre que esté libre: Entrada E, Paz Z, Salida L… */
function letters(tags) {
    const used = new Set();
    return new Map(tags.map((tag) => {
        const letter = [...plain(tag)].find((c) => /[a-z]/.test(c) && !used.has(c)) || '';
        used.add(letter);
        return [tag, letter];
    }));
}

/** La letra como sale en la web (huecos, estribillos en negrita, comentarios), sin las líneas de acordes. */
function lyricsHtml({ html, lyrics }) {
    const sung = new Set(lyrics.split('\n').map((line) => line.trim()));
    const isBlank = (line) => line !== undefined && line.replace(/<[^>]*>/g, '').trim() === '';
    const lines = html.split('\n');
    let out = '';
    let last = ''; // la última línea que se ha dejado
    for (let i = 0; i < lines.length; i++) {
        const text = lines[i].replace(/<b\b[^>]*>.*?<\/b>/g, '');
        const isChords = text !== lines[i] && !sung.has(text.replace(/<[^>]*>/g, '').trim());
        if (!isChords) {
            out += `${text}\n`;
            last = text;
            continue;
        }
        // De una línea de acordes solo quedan las marcas de bloque que abra o cierre
        const marks = (text.match(/<\/?div\b[^>]*>/g) || []).join('');
        out += marks.includes('</') ? `${marks}\n` : marks;
        // Acordes sueltos entre dos huecos (una introducción, un final): con un hueco basta
        if (!marks && isBlank(last) && isBlank(lines[i + 1])) i++;
    }
    return out.replace(/^\s*\n/, '').trimEnd();
}

function hints(song) {
    const [title, text] = [plain(song.title), plain(`${song.title}\n${song.lyrics}`)];
    return new Set(Object.entries(HINTS).filter(([, h]) => h.section === song.section || h.title?.test(title) || h.text?.test(text)).map(([tag]) => tag));
}

// ---------------------------------------------------------------- guardar

function save(song) {
    const { section, filename } = song;
    const tags = [...song.tags];
    $('cat-status').textContent = 'Guardando…';
    // De uno en uno, para que el último cambio sea el que queda
    saving = saving.then(async () => {
        const res = await fetch('/api/song/tags', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ section, filename, tags }) });
        if (!res.ok) throw new Error((await res.json()).error);
        if (failed === 0) $('cat-status').textContent = 'Guardado';
    }).catch((err) => {
        failed++;
        $('cat-status').textContent = `No se ha guardado «${song.title}»: ${err.message}`;
        $('cat-status').classList.add('is-error');
    });
}

function toggle(tag) {
    if (!current) return;
    current.tags = current.tags.includes(tag) ? current.tags.filter((t) => t !== tag) : [...current.tags, tag];
    save(current);
    paint();
}

// ---------------------------------------------------------------- lista y pantalla

/** Las canciones del filtro. Las ya vistas siguen en la lista aunque dejen de cumplirlo. */
function filtered() {
    const [show, section, words] = [$('cat-show').value, $('cat-section').value, plain($('cat-search').value.trim())];
    return songs.filter((song) => seen.has(song) || (
        (!section || song.section === section)
        && (!words || plain(`${song.title} ${song.author}`).includes(words))
        && (show === 'all' || (show === 'pending' ? isPending(song) : show === 'none' ? song.tags.length === 0 && done.has(song.base) : song.tags.includes(show.slice(1))))));
}

function select(song) {
    current = song;
    if (song) seen.add(song);
    $('cat-lyrics').scrollTop = 0;
    paint();
}

function move(step) {
    const list = filtered();
    const next = list[list.indexOf(current) + step];
    if (next) select(next);
    else if (step > 0) finish(list);
}

/** Al llegar al final: vuelve a las que se hayan saltado o avisa de que no queda nada. */
function finish(list) {
    select(list.find((song) => song !== current && isPending(song)) || (current && isPending(current) ? current : null));
}

function markDone() {
    if (!current) return;
    if (current.tags.length === 0) {
        done.add(current.base);
        localStorage.setItem(DONE_KEY, JSON.stringify([...done]));
    }
    move(1);
}

function paintList() {
    const list = filtered();
    $('cat-list').replaceChildren(...list.map((song) => {
        const item = make('li', `song-item${song === current ? ' active' : ''}`);
        item.append(make('div', 'song-item-title', song.title), make('div', 'cat-item-tags', song.tags.join(' · ') || song.author));
        item.addEventListener('click', () => select(song));
        return item;
    }));
    $('cat-list').querySelector('.active')?.scrollIntoView({ block: 'nearest' });
    return list;
}

function paint() {
    const list = paintList();
    const pending = songs.filter(isPending).length;
    $('cat-bar').style.width = `${songs.length ? 100 * (1 - pending / songs.length) : 0}%`;
    $('cat-progress-text').textContent = `${songs.length - pending} de ${songs.length} · ${pending === 1 ? 'queda 1' : `quedan ${pending}`}`;
    $('cat-current').classList.toggle('hidden', !current);
    $('cat-empty').classList.toggle('hidden', Boolean(current));
    if (!current) {
        $('cat-empty').textContent = pending === 0 ? '¡Todas las canciones están revisadas!' : 'No hay más canciones con este filtro.';
        return;
    }
    $('cat-title').textContent = current.title;
    $('cat-meta').textContent = [current.author, current.sectionLabel, `${list.indexOf(current) + 1} de ${list.length}`].filter(Boolean).join(' · ');
    $('cat-open').href = `/cancion.html?id=${encodeURIComponent(current.base)}`;
    $('cat-lyrics').innerHTML = current.lyrics ? lyricsHtml(current) : '(Sin letra)';
    $('cat-prev').disabled = list[0] === current;
    $('cat-done').querySelector('.btn-label').textContent = current.tags.length > 0 ? 'Hecho y siguiente' : 'Ninguna y siguiente';
    const [tags, suggested] = [allTags(), hints(current)];
    const keys = letters(tags);
    $('cat-tags').replaceChildren(...tags.map((tag) => {
        const isOn = current.tags.includes(tag);
        const button = make('button', `cat-tag${isOn ? ' selected' : ''}${suggested.has(tag) ? ' suggested' : ''}`);
        button.type = 'button';
        button.setAttribute('aria-pressed', String(isOn));
        if (suggested.has(tag) && !isOn) button.title = 'Puede que le vaya, por su letra o su sección';
        button.append(make('kbd', '', keys.get(tag).toUpperCase()), tag, make('small', '', String(songs.filter((s) => s.tags.includes(tag)).length)));
        button.addEventListener('click', () => {
            toggle(tag);
            $('cat-done').focus(); // el botón se ha vuelto a pintar: Intro sigue pasando a la siguiente
        });
        return button;
    }));
    paintShow();
}

/** Las categorías también sirven de filtro, para repasar cada una. */
function paintShow() {
    const show = $('cat-show');
    const { value } = show;
    show.querySelectorAll('[data-tag]').forEach((option) => option.remove());
    for (const tag of allTags()) {
        const option = new Option(tag, `#${tag}`);
        option.dataset.tag = tag;
        show.add(option);
    }
    show.value = value;
    if (show.selectedIndex < 0) show.value = 'pending';
}

function refilter() {
    seen.clear();
    select(filtered()[0] || null);
}

// ---------------------------------------------------------------- puesta en marcha

for (const id of ['cat-show', 'cat-section']) $(id).addEventListener('change', (ev) => {
    refilter();
    ev.target.blur(); // para que las letras vuelvan a ser categorías
});
$('cat-search').addEventListener('input', refilter);
$('cat-prev').addEventListener('click', () => move(-1));
$('cat-done').addEventListener('click', markDone);
$('cat-new').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = $('cat-new-name').value.trim().replace(/\s+/g, ' ');
    const tag = allTags().find((t) => plain(t) === plain(name)) || name; // «maria» es la misma que «María»
    $('cat-new-name').value = '';
    $('cat-new-name').blur();
    if (tag && current && !current.tags.includes(tag)) toggle(tag);
});
document.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.target.matches('input, select')) {
        if (ev.key === 'Escape') ev.target.blur();
        return;
    }
    if (ev.key === 'Enter') {
        if (ev.target.matches('a, #cat-prev') || ev.repeat) return;
        markDone();
    } else if (ev.key === 'ArrowRight') move(1);
    else if (ev.key === 'ArrowLeft') move(-1);
    else {
        const tag = !ev.repeat && [...letters(allTags())].find(([, letter]) => letter && letter === plain(ev.key))?.[0];
        if (!tag) return;
        toggle(tag);
    }
    ev.preventDefault();
});
addEventListener('beforeunload', (ev) => { if ($('cat-status').textContent === 'Guardando…') ev.preventDefault(); });

(async () => {
    try {
        const [{ sections, defaultTags }, { songs: list }, db] = await Promise.all(['/api/sections', '/api/songs', '/data/db.json'].map(async (url) => {
            const res = await fetch(url, { cache: 'no-store' });
            if (!res.ok) throw new Error(url);
            return res.json();
        }));
        const built = new Map(db.songs.map((song) => [song.id, song]));
        defaults = defaultTags;
        songs = list.filter((song) => !song.isTest).map((song) => ({ ...song, lyrics: built.get(song.base)?.lyrics || '', html: built.get(song.base)?.html || '' }));
        for (const { id, label, isTest } of sections) if (!isTest) $('cat-section').add(new Option(label, id));
        refilter();
    } catch {
        $('cat-current').classList.add('hidden');
        $('cat-empty').classList.remove('hidden');
        $('cat-empty').textContent = 'No se han podido leer las canciones. Comprueba que el panel sigue abierto y recarga la página.';
    }
})();
