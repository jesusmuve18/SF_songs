/**
 * Grabaciones de un salmo: un botón con unos cascos, debajo del de herramientas, abre y cierra el reproductor. Están en Google
 * Drive, que solo deja usar sus archivos desde otra web por su API y con una clave. Sin clave, o si falla, sale dentro el
 * reproductor de Drive.
 */

export const settings = {
    // La clave de la API de Google Drive. Se ve en la web, así que en Google tiene que estar limitada a la API de Drive y a
    // las direcciones https://jesusmuve18.github.io/* y http://localhost:3456/*
    driveKey: 'AIzaSyDBRTh0Fv2MPns10N2yW0XMtkflfq6bs5c',
    /** Dirección del audio, o '' si no se puede usar directamente. */
    source: (id) => (settings.driveKey ? `https://www.googleapis.com/drive/v3/files/${id}?alt=media&key=${encodeURIComponent(settings.driveKey)}` : ''),
};

/** El campo `audio` tiene una por línea, «id de Drive|nombre». Las que solo tienen el nombre no están subidas. */
export const readRecordings = (audio) => String(audio || '').split('\n').map((line) => line.trim().split('|'))
    .filter(([id, name]) => name && /^[\w-]{20,}$/.test(id))
    .map(([id, name]) => ({ id, name: name.replace(/\.\w{2,4}$/, '') }));

const HEADPHONES = '<svg viewBox="2 2 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><path d="M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z"/></svg>';
const RATES = [1, 0.75, 0.5];
const MARKUP = `
    <button type="button" class="grabacion-play">
        <span class="grabacion-disco" aria-hidden="true">
            <svg class="is-play" viewBox="0 0 24 24"><path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8a.8.8 0 0 0-1.2.7z"/></svg>
            <svg class="is-pause" viewBox="0 0 24 24"><rect x="6" y="5" width="4.2" height="14" rx="1.2"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2"/></svg>
        </span>
    </button>
    <div class="grabacion-mandos">
        <span class="grabacion-tiempo" data-time="now">0:00</span>
        <input type="range" class="grabacion-barra" min="0" max="1000" value="0" aria-label="Posición de la grabación">
        <span class="grabacion-tiempo" data-time="total">–:––</span>
        <button type="button" class="grabacion-velocidad" title="Velocidad de la grabación">1×</button>
    </div>
    <div class="grabacion-lista" role="group" aria-label="Grabaciones"></div>
    <div class="grabacion-drive"></div>
    <p class="grabacion-aviso" role="status"></p>`;

const clock = (seconds) => (Number.isFinite(seconds) ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : '–:––');

let current = null; // { button, box, audio }

/** Quita el reproductor y para lo que esté sonando. */
export function clearRecordings() {
    if (!current) return;
    const { button, box, audio } = current;
    current = null; // antes de parar: lo que avise después el audio ya no cuenta
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    button.remove();
    box.remove();
}

/** Pone el botón, y el reproductor detrás de `place`. No se pide nada a Google hasta que se abre. */
export function showRecordings(audioField, place) {
    clearRecordings();
    const recordings = readRecordings(audioField);
    if (recordings.length === 0) return;

    const box = document.createElement('div');
    box.className = 'grabaciones';
    box.id = 'grabaciones';
    box.hidden = true;
    const opener = document.createElement('button');
    opener.type = 'button';
    opener.className = 'grabacion-boton';
    opener.title = 'Escuchar la grabación';
    opener.setAttribute('aria-label', opener.title);
    opener.setAttribute('aria-controls', box.id);
    opener.setAttribute('aria-expanded', 'false');
    opener.innerHTML = HEADPHONES;
    box.innerHTML = MARKUP;
    const find = (selector) => box.querySelector(selector);
    const [play, bar, rate, list, drive, notice] = ['play', 'barra', 'velocidad', 'lista', 'drive', 'aviso'].map((name) => find(`.grabacion-${name}`));
    const audio = new Audio();
    audio.preload = 'none';
    const mine = { button: opener, box, audio };
    current = mine;
    let chosen = 0;
    let isLoaded = false; // si el audio ya tiene la dirección de la elegida
    let isDragging = false;

    function paint() {
        const isPlaying = !audio.paused && !audio.ended;
        box.classList.toggle('is-playing', isPlaying);
        play.setAttribute('aria-label', isPlaying ? 'Pausar la grabación' : 'Escuchar la grabación');
        play.title = recordings[chosen].name;
        find('[data-time="now"]').textContent = clock(isDragging && audio.duration ? (bar.value / 1000) * audio.duration : audio.currentTime);
        find('[data-time="total"]').textContent = clock(audio.duration);
        if (!isDragging) bar.value = audio.duration ? (audio.currentTime / audio.duration) * 1000 : 0;
        bar.disabled = !audio.duration;
        bar.style.setProperty('--hecho', `${bar.value / 10}%`);
        bar.setAttribute('aria-valuetext', `${clock(audio.currentTime)} de ${clock(audio.duration)}`);
        [...list.children].forEach((button, i) => button.setAttribute('aria-pressed', String(i === chosen)));
    }

    /** El reproductor de Drive, cuando no se puede usar el nuestro. */
    function openDrive() {
        const { id, name } = recordings[chosen];
        isLoaded = false;
        audio.pause();
        audio.removeAttribute('src');
        const frame = document.createElement('iframe');
        frame.src = `https://drive.google.com/file/d/${id}/preview`;
        frame.title = `Grabación: ${name}`;
        frame.allow = 'autoplay';
        drive.replaceChildren(frame);
        box.classList.remove('is-loading');
        box.classList.add('is-drive');
        paint();
    }

    async function start() {
        notice.textContent = '';
        if (!navigator.onLine && !isLoaded) {
            notice.textContent = 'Para escuchar la grabación hace falta internet.';
            return;
        }
        const source = settings.source(recordings[chosen].id);
        if (!source) {
            openDrive();
            return;
        }
        if (!isLoaded) {
            audio.src = source;
            isLoaded = true;
        }
        audio.playbackRate = RATES.find((value) => `${String(value).replace('.', ',')}×` === rate.textContent);
        try {
            await audio.play();
        } catch { // se ha pausado antes de empezar, el navegador no deja, o ha fallado: esto último lo recoge 'error'
            if (current === mine && audio.paused) box.classList.remove('is-loading');
        }
    }

    function choose(index) {
        if (index === chosen && !drive.firstChild) return;
        chosen = index;
        isLoaded = false;
        audio.pause();
        audio.removeAttribute('src');
        drive.replaceChildren();
        box.classList.remove('is-drive');
        start();
    }

    if (recordings.length > 1) {
        list.append(...recordings.map(({ name }, i) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = i + 1;
            button.title = name;
            button.setAttribute('aria-label', `Grabación ${i + 1}: ${name}`);
            button.addEventListener('click', () => choose(i));
            return button;
        }));
    }

    opener.addEventListener('click', () => {
        box.hidden = !box.hidden;
        opener.setAttribute('aria-expanded', String(!box.hidden));
        if (!box.hidden) {
            start();
            return;
        }
        audio.pause();
        drive.replaceChildren(); // el de Drive solo se para quitándolo
        box.classList.remove('is-drive');
    });
    play.addEventListener('click', () => (audio.paused ? start() : audio.pause()));
    rate.addEventListener('click', () => {
        const now = RATES.indexOf(audio.playbackRate);
        audio.playbackRate = RATES[(now + 1) % RATES.length];
        rate.textContent = `${String(audio.playbackRate).replace('.', ',')}×`;
    });
    bar.addEventListener('input', () => {
        isDragging = true;
        paint();
    });
    bar.addEventListener('change', () => {
        isDragging = false;
        if (audio.duration) audio.currentTime = (bar.value / 1000) * audio.duration;
        paint();
    });
    for (const type of ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata', 'durationchange', 'emptied']) audio.addEventListener(type, paint);
    for (const [type, isLoading] of [['loadstart', true], ['waiting', true], ['playing', false], ['pause', false], ['seeked', false]]) {
        audio.addEventListener(type, () => box.classList.toggle('is-loading', isLoading && isLoaded));
    }
    audio.addEventListener('error', () => {
        if (current === mine && isLoaded) openDrive();
    });

    paint();
    place.after(box);
    const topbar = document.getElementById('song-topbar');
    if (topbar) topbar.append(opener);
    else box.before(opener);
}
