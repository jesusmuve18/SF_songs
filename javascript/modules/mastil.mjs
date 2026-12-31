/**
 * El mástil para elegir dónde va la cejilla. Cada traste lleva `data-fret`, y «No», el 0. Es más largo que la pantalla:
 * se arrastra a los lados, con el dedo (lo hace el navegador) o con el ratón.
 */
const FRETS = 24; // lo que admite cancion.mjs
const NUT = 6;
const TOP = 5;
const HEIGHT = 78;
const DOTS = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];
const CAPO_W = 11;
const DRAG_PX = 5; // a partir de aquí es arrastrar, no tocar

// Se van estrechando, pero menos que en una guitarra: hay que acertar con el dedo
const wires = Array.from({ length: FRETS }).reduce((list, _, i) => [...list, list.at(-1) + 41 * 0.98 ** i], [NUT]);
const WIDTH = Math.ceil(wires.at(-1)) + 2;
const middle = (fret) => (wires[fret - 1] + wires[fret]) / 2;
const n = (value) => Number(value.toFixed(1));

function draw() {
    const frets = Array.from({ length: FRETS }, (_, i) => i + 1);
    const dot = (fret) => (fret % 12 === 0 ? [0.3, 0.7] : [0.5])
        .map((h) => `<circle class="mastil-punto" cx="${n(middle(fret))}" cy="${n(TOP + HEIGHT * h)}" r="5"/>`).join('');
    return `<svg width="${WIDTH}" height="110" viewBox="0 0 ${WIDTH} 110" role="group" aria-label="Mástil">
        <rect class="mastil-fondo" x="${NUT}" y="${TOP}" width="${WIDTH - NUT}" height="${HEIGHT}"/>
        ${DOTS.map(dot).join('')}
        <rect class="mastil-detras" x="${NUT}" y="${TOP}" width="0" height="${HEIGHT}"/>
        ${wires.slice(1).map((x) => `<path class="mastil-traste" d="M${n(x)} ${TOP}v${HEIGHT}"/>`).join('')}
        ${[0, 1, 2, 3, 4, 5].map((i) => `<path class="mastil-cuerda" d="M${NUT} ${n(TOP + 7 + i * (HEIGHT - 14) / 5)}H${WIDTH}" stroke-width="${n(0.8 + i * 0.28)}"/>`).join('')}
        <rect class="mastil-hueso" x="0" y="${TOP}" width="${NUT}" height="${HEIGHT}" rx="2"/>
        <g class="mastil-puesta">
            <rect class="mastil-cejilla" x="${-CAPO_W / 2}" y="0" width="${CAPO_W}" height="${HEIGHT + 10}" rx="5.5"/>
            <rect class="mastil-marca" x="-13" y="88" width="26" height="20" rx="10"/>
        </g>
        ${frets.map((fret) => `<text x="${n(middle(fret))}" y="102.8">${fret}</text>`).join('')}
        ${frets.map((fret) => `<rect class="mastil-zona" data-fret="${fret}" x="${n(wires[fret - 1])}" y="0" width="${n(wires[fret] - wires[fret - 1])}" height="110"><title>Traste ${fret}</title></rect>`).join('')}
    </svg>`;
}

/** Con el ratón no se puede arrastrar algo que se desplaza: se hace a mano. */
function dragWithMouse(view) {
    let from = null;
    let isDragging = false;
    view.addEventListener('pointerdown', (ev) => {
        isDragging = false;
        if (ev.pointerType === 'mouse' && ev.button === 0) from = { x: ev.clientX, left: view.scrollLeft };
    });
    window.addEventListener('pointermove', (ev) => {
        if (!from) return;
        if (Math.abs(ev.clientX - from.x) > DRAG_PX) isDragging = true;
        if (isDragging) view.scrollLeft = from.left + from.x - ev.clientX;
        view.classList.toggle('is-dragging', isDragging);
    });
    window.addEventListener('pointerup', () => {
        from = null;
        view.classList.remove('is-dragging');
    });
    view.addEventListener('click', (ev) => { if (isDragging) ev.stopPropagation(); }, true); // al soltar no se elige traste
}

/** Pone el mástil en `box` y devuelve la función que coloca la cejilla. */
export function createNeck(box) {
    box.innerHTML = `<button type="button" class="mastil-no" data-fret="0" title="Sin cejilla">No</button><div class="mastil-vista">${draw()}</div>`;
    const view = box.querySelector('.mastil-vista');
    const placed = box.querySelector('.mastil-puesta');
    const labels = box.querySelectorAll('text');
    dragWithMouse(view);
    let shown = null;

    /** `isOpening`: se acaba de desplegar, y hay que enseñar dónde está la cejilla. */
    return (capo, isOpening = false) => {
        if (capo === shown && !isOpening) return;
        shown = capo;
        placed.style.transform = `translateX(${capo ? n(middle(capo)) : 0}px)`;
        placed.classList.toggle('hidden', capo === 0);
        box.querySelector('.mastil-detras').setAttribute('width', capo ? n(middle(capo) - NUT) : 0);
        box.querySelector('.mastil-no').classList.toggle('is-on', capo === 0);
        labels.forEach((text, i) => text.classList.toggle('is-on', i + 1 === capo));

        // Solo se mueve si la cejilla no se ve entera
        const [left, right] = capo ? [wires[capo - 1], wires[capo]] : [0, 0];
        if (left < view.scrollLeft || right > view.scrollLeft + view.clientWidth) {
            view.scrollTo({ left: capo ? middle(capo) - view.clientWidth / 2 : 0, behavior: isOpening ? 'instant' : 'smooth' });
        }
    };
}
