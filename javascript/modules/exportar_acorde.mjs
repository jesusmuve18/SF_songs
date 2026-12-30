/**
 * Botones para copiar o descargar el dibujo de un acorde, como imagen o como SVG.
 * Los usan la página de acordes y el gestor del panel. Estilos: styles/exportar_acorde.css.
 */
import { renderChordSvg } from './chord_svg.mjs';

const INK = { gridColor: '#263038', dotColor: '#1E2D3D', dotTextColor: '#FFFFFF', mutedColor: '#7A8694' }; // fuera de la web no hay tema
const SVG_SCALE = 2;
const PNG_WIDTH = 1040; // píxeles

/** El dibujo como archivo suelto: con su nombre, sus medidas y sus colores. */
function chordFile(diagram, name) {
    const svg = renderChordSvg(diagram, { ...INK, title: name, ariaLabel: `Acorde de ${name}` });
    const [width, height] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).slice(1).map(Number);
    return { width, height, text: svg.replace('<svg ', `<svg width="${width * SVG_SCALE}" height="${height * SVG_SCALE}" `) };
}

/** Imagen PNG, sobre fondo blanco para que se lea en cualquier sitio. */
async function toPng({ width, height, text }) {
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = PNG_WIDTH;
    canvas.height = Math.round(PNG_WIDTH * height / width);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('sin imagen'))), 'image/png');
    });
}

const svgBlob = ({ text }) => new Blob([text], { type: 'image/svg+xml' });

const ACTIONS = {
    // La imagen va como promesa: Safari solo deja copiar dentro de la propia pulsación
    'copy-png': (file) => navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(file) })]),
    // Como texto lo entienden Inkscape, Figma y los editores; como dibujo, los programas que lo admiten
    'copy-svg': (file) => navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([file.text], { type: 'text/plain' }),
        ...(ClipboardItem.supports?.('image/svg+xml') ? { 'image/svg+xml': svgBlob(file) } : {}),
    })]),
    'save-png': async (file, name) => download(await toPng(file), `${name}.png`),
    'save-svg': async (file, name) => download(svgBlob(file), `${name}.svg`),
};

function download(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name.replace(/[\\/:*?"<>|]+/g, '-');
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

/** `getChord()` devuelve { diagram, name, label } en el momento de pulsar; `label` distingue los archivos de varias posiciones. */
export function createChordExport(getChord) {
    const box = document.createElement('div');
    box.className = 'chord-export';
    box.innerHTML = [['png', 'Imagen'], ['svg', 'SVG']].map(([type, name]) => `
        <span>${name}</span>
        <button type="button" data-export="copy-${type}" aria-label="Copiar como ${name}" aria-live="polite">Copiar</button>
        <button type="button" data-export="save-${type}" aria-label="Descargar como ${name}" aria-live="polite">Descargar</button>`).join('');
    box.addEventListener('click', async (ev) => {
        const btn = ev.target.closest('[data-export]');
        if (!btn) return;
        const { diagram, name, label } = getChord();
        const isCopy = btn.dataset.export.startsWith('copy');
        let done = isCopy ? 'Copiado' : 'Descargado';
        try {
            await ACTIONS[btn.dataset.export](chordFile(diagram, name), [name || 'acorde', label && `(${label})`].filter(Boolean).join(' '));
        } catch {
            done = isCopy ? 'No se puede' : 'Ha fallado';
            btn.title = isCopy ? 'Este navegador no deja copiarlo: descárgalo' : '';
        }
        btn.textContent = done;
        clearTimeout(btn.timer);
        btn.timer = setTimeout(() => { btn.textContent = isCopy ? 'Copiar' : 'Descargar'; }, 1800);
    });
    return box;
}
