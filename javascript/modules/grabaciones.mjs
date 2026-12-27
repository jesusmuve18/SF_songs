/** Grabaciones de un salmo: un botón debajo del título abre el reproductor de Google Drive, donde están guardadas. */

/** El campo `audio` tiene una por línea, «id de Drive|nombre». Las que solo tienen el nombre no están subidas. */
export const readRecordings = (audio) => String(audio || '').split('\n').map((line) => line.trim().split('|'))
    .filter(([id, name]) => name && /^[\w-]{20,}$/.test(id))
    .map(([id, name]) => ({ id, name: name.replace(/\.\w{2,4}$/, '') }));

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><path d="M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z"/></svg>';

let box = null;

/** Quita los botones y para lo que esté sonando. */
export function clearRecordings() {
    box?.remove();
    box = null;
}

/** Pone los botones detrás de `place`. No se pide nada a Google hasta que se pulsa uno. */
export function showRecordings(audio, place) {
    clearRecordings();
    const recordings = readRecordings(audio);
    if (recordings.length === 0) return;
    box = document.createElement('div');
    box.className = 'grabaciones';
    const player = document.createElement('div');
    player.className = 'grabacion-reproductor';
    const buttons = recordings.map(({ id, name }, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.innerHTML = `${ICON}<span>${recordings.length > 1 ? `Grabación ${i + 1}` : 'Escuchar'}</span>`;
        button.title = name;
        button.setAttribute('aria-expanded', 'false');
        button.addEventListener('click', () => {
            const isOpening = button.getAttribute('aria-expanded') === 'false';
            for (const other of buttons) other.setAttribute('aria-expanded', String(other === button && isOpening));
            player.replaceChildren();
            if (!isOpening) return;
            if (!navigator.onLine) {
                player.textContent = 'Para escuchar la grabación hace falta internet.';
                return;
            }
            const frame = document.createElement('iframe');
            frame.src = `https://drive.google.com/file/d/${id}/preview`;
            frame.title = `Grabación: ${name}`;
            frame.allow = 'autoplay';
            player.append(frame);
        });
        return button;
    });
    box.append(...buttons, player);
    place.after(box);
}
