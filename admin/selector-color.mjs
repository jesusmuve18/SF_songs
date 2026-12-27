/**
 * Selector de color del panel: sustituye a la ventana del sistema que abre un <input type="color">, que no sigue
 * el tema. El campo sigue siendo el mismo: recibe `input` mientras se busca el color y `change` al cerrar.
 */
const clamp = (n) => Math.min(1, Math.max(0, n));

function hsvToHex({ h, s, v }) {
    const channel = (n) => {
        const k = (n + h * 6) % 6;
        return Math.round(255 * v * (1 - s * clamp(Math.min(k, 4 - k)))).toString(16).padStart(2, '0');
    };
    return `#${channel(5)}${channel(3)}${channel(1)}`;
}

function hexToHsv(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const v = Math.max(r, g, b);
    const d = v - Math.min(r, g, b);
    let h = 0;
    if (d) h = v === r ? (g - b) / d : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: ((h + 6) % 6) / 6, s: v ? d / v : 0, v };
}

let box = null; // uno para toda la página
let input = null; // el campo que se está cambiando
let hsv = null;
let isChanged = false;

function paint({ keepText = false } = {}) {
    const hex = hsvToHex(hsv);
    const [area, hue, text, sample] = ['.cp-area', '.cp-hue', '.cp-hex', '.cp-sample'].map((sel) => box.querySelector(sel));
    area.style.setProperty('--hue', `hsl(${hsv.h * 360} 100% 50%)`);
    area.style.setProperty('--x', `${hsv.s * 100}%`);
    area.style.setProperty('--y', `${(1 - hsv.v) * 100}%`);
    area.style.setProperty('--color', hex);
    area.setAttribute('aria-valuenow', Math.round(hsv.s * 100));
    area.setAttribute('aria-valuetext', `Saturación ${Math.round(hsv.s * 100)} %, brillo ${Math.round(hsv.v * 100)} %`);
    hue.value = Math.round(hsv.h * 360);
    sample.style.background = hex;
    if (!keepText) text.value = hex.slice(1).toUpperCase();
    for (const swatch of box.querySelectorAll('.color-swatch')) swatch.classList.toggle('active', swatch.dataset.color === hex);
}

function choose(next, options) {
    hsv = next;
    paint(options);
    const hex = hsvToHex(hsv);
    if (input.value === hex) return;
    input.value = hex;
    isChanged = true;
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

function build() {
    box = document.createElement('div');
    box.className = 'cp-box';
    box.popover = 'auto'; // se cierra con Esc o al pulsar fuera
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Elegir color');
    box.innerHTML = `
        <div class="cp-swatches" role="group" aria-label="Colores propuestos"></div>
        <div class="cp-area" role="slider" tabindex="0" aria-label="Saturación y brillo" aria-valuemin="0" aria-valuemax="100"><span></span></div>
        <input type="range" class="cp-hue" min="0" max="360" aria-label="Tono">
        <label class="cp-code"><span class="cp-sample"></span><span>#</span><input type="text" class="cp-hex" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Código del color"></label>`;
    document.body.append(box);

    const area = box.querySelector('.cp-area');
    const text = box.querySelector('.cp-hex');
    const pick = (ev) => {
        const rect = area.getBoundingClientRect();
        choose({ ...hsv, s: clamp((ev.clientX - rect.left) / rect.width), v: 1 - clamp((ev.clientY - rect.top) / rect.height) });
    };
    area.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        area.setPointerCapture(ev.pointerId);
        pick(ev);
    });
    area.addEventListener('pointermove', (ev) => { if (area.hasPointerCapture(ev.pointerId)) pick(ev); });
    area.addEventListener('keydown', (ev) => {
        const [ds, dv] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key] || [];
        if (ds === undefined) return;
        ev.preventDefault();
        const step = ev.shiftKey ? 0.1 : 0.02;
        choose({ ...hsv, s: clamp(hsv.s + ds * step), v: clamp(hsv.v + dv * step) });
    });
    box.querySelector('.cp-hue').addEventListener('input', (ev) => choose({ ...hsv, h: ev.target.value / 360 }));
    text.addEventListener('input', () => {
        const [code] = text.value.match(/[0-9a-f]{6}/i) || [];
        if (code) choose(hexToHsv(`#${code}`), { keepText: true });
    });
    text.addEventListener('blur', () => paint());
    box.querySelector('.cp-swatches').addEventListener('click', (ev) => {
        const { color } = ev.target.dataset;
        if (!color) return;
        choose(hexToHsv(color));
        box.hidePopover();
    });
    // Las teclas no llegan al editor: Esc cerraría la ventana de debajo y Supr borraría lo seleccionado
    box.addEventListener('keydown', (ev) => {
        ev.stopPropagation();
        if (ev.key !== 'Escape' && (ev.key !== 'Enter' || ev.target.matches('button'))) return;
        ev.preventDefault();
        box.hidePopover();
    });
    box.addEventListener('beforetoggle', (ev) => {
        if (ev.newState !== 'closed' || !isChanged) return;
        isChanged = false;
        input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    // Al desplazar lo de debajo se quedaría lejos de su botón
    document.addEventListener('scroll', (ev) => { if (!box.contains(ev.target) && box.matches(':popover-open')) box.hidePopover(); }, true);
}

/** Pone el recuadro debajo del campo, o encima si no cabe. */
function place() {
    const margin = 8;
    const at = input.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = box;
    const below = at.bottom + 6;
    const top = below + h + margin <= innerHeight ? below : at.top - h - 6;
    box.style.left = `${Math.max(margin, Math.min(at.left, innerWidth - w - margin))}px`;
    box.style.top = `${Math.max(margin, Math.min(top, innerHeight - h - margin))}px`;
}

/** Hace que `field` (un <input type="color">) abra este selector. `colors`: { RRGGBB: nombre } que se proponen. */
export function attachColorPicker(field, colors = {}) {
    let wasOpen = false; // al pulsar el campo con el recuadro abierto, este se cierra antes de llegar el click
    field.addEventListener('pointerdown', () => { wasOpen = input === field && Boolean(box?.matches(':popover-open')); });
    field.addEventListener('click', (ev) => {
        ev.preventDefault();
        if (wasOpen) {
            wasOpen = false;
            box.hidePopover();
            return;
        }
        if (!box) build();
        if (box.matches(':popover-open')) box.hidePopover();
        input = field;
        hsv = hexToHsv(field.value);
        const swatches = box.querySelector('.cp-swatches');
        swatches.replaceChildren(...Object.entries(colors).map(([hex, name]) => {
            const swatch = document.createElement('button');
            Object.assign(swatch, { type: 'button', className: 'color-swatch', title: name });
            swatch.dataset.color = `#${hex.toLowerCase()}`;
            swatch.setAttribute('aria-label', name);
            swatch.style.background = `#${hex}`;
            return swatch;
        }));
        swatches.classList.toggle('hidden', swatches.childElementCount === 0);
        paint();
        box.showPopover();
        place();
        (box.querySelector('.color-swatch.active') || box.querySelector('.cp-area')).focus({ preventScroll: true, focusVisible: false });
    });
}
