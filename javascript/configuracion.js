const EUROPE = 'europe';
const AMERICAN = 'american';

function loadNotation() {
    try {
        const raw = JSON.parse(localStorage.getItem('notation') || 'null');
        if (Array.isArray(raw) && (raw[0] === EUROPE || raw[0] === AMERICAN)) {
            return [raw[0], 'auto'];
        }
    } catch { /* ignore */ }
    return [EUROPE, 'auto'];
}

let notation = loadNotation();
localStorage.setItem('notation', JSON.stringify(notation));

function getDefaultThemeChordHex() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark'
        || (!document.documentElement.hasAttribute('data-theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
    return isDark ? '#ff3b30' : '#d92626';
}

function renderPreview() {
    const preview = document.getElementById('vista-previa');
    if (!preview) return;
    if (notation[0] === AMERICAN) {
        preview.innerHTML =
            `<b>C</b>            <b>G7</b>   <b>C</b>  <b>C7</b>\n` +
            `A la paz por el perdón,\n` +
            `   <b>F</b>      <b>G</b>   <b>C</b>   <b>C7</b>\n` +
            `al perdón por el amor,`;
    } else {
        preview.innerHTML =
            `<b>Do</b>           <b>Sol7</b> <b>Do</b> <b>Do7</b>\n` +
            `A la paz por el perdón,\n` +
            `   <b>Fa</b>     <b>Sol</b> <b>Do</b>  <b>Do7</b>\n` +
            `al perdón por el amor,`;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    // 1. TEMA (Automático / Claro / Oscuro)
    const themeBtns = document.querySelectorAll('#tema button[data-theme-choice]');
    function applyTheme(choice) {
        localStorage.setItem('theme', choice);
        if (choice === 'dark' || choice === 'light') {
            document.documentElement.setAttribute('data-theme', choice);
        } else {
            document.documentElement.removeAttribute('data-theme');
        }
        themeBtns.forEach((b) => b.classList.toggle('selected', b.dataset.themeChoice === choice));
        if (!localStorage.getItem('chordColor')) {
            syncColorUI('default');
        }
    }
    themeBtns.forEach((b) => b.addEventListener('click', () => applyTheme(b.dataset.themeChoice)));

    // 2. CIFRADO (Europeo / Americano)
    const cifradoBtns = document.querySelectorAll('#cifrado button[data-cifrado]');
    function applyCifrado(choice) {
        notation[0] = choice === AMERICAN ? AMERICAN : EUROPE;
        localStorage.setItem('notation', JSON.stringify(notation));
        cifradoBtns.forEach((b) => b.classList.toggle('selected', b.dataset.cifrado === notation[0]));
        renderPreview();
    }
    cifradoBtns.forEach((b) => b.addEventListener('click', () => applyCifrado(b.dataset.cifrado)));

    // 3. COLOR DE ACORDES
    const swatches = document.querySelectorAll('#chord-swatches .color-swatch');
    const picker = document.getElementById('chord-color-picker');
    const hexLabel = document.getElementById('chord-color-hex');
    const btnReset = document.getElementById('btn-reset-color');

    function syncColorUI(savedVal) {
        const isDefault = !savedVal || savedVal === 'default';
        const effectiveHex = isDefault ? getDefaultThemeChordHex() : savedVal;
        if (picker) picker.value = effectiveHex.toLowerCase();
        if (hexLabel) hexLabel.textContent = isDefault ? 'Por defecto' : effectiveHex.toUpperCase();
        swatches.forEach((s) => {
            const c = s.dataset.color;
            const active = isDefault ? c === 'default' : c.toLowerCase() === effectiveHex.toLowerCase();
            s.classList.toggle('selected', active);
        });
    }

    function applyChordColor(val) {
        if (!val || val === 'default') {
            localStorage.removeItem('chordColor');
            document.documentElement.style.removeProperty('--chord');
            syncColorUI('default');
        } else if (/^#[0-9a-fA-F]{6}$/.test(val)) {
            localStorage.setItem('chordColor', val);
            document.documentElement.style.setProperty('--chord', val);
            syncColorUI(val);
        }
    }

    swatches.forEach((s) => s.addEventListener('click', () => applyChordColor(s.dataset.color)));
    if (picker) {
        picker.addEventListener('input', () => applyChordColor(picker.value));
    }
    if (btnReset) {
        btnReset.addEventListener('click', () => applyChordColor('default'));
    }

    // Inicializar estado
    applyTheme(localStorage.getItem('theme') || 'auto');
    applyCifrado(notation[0]);
    applyChordColor(localStorage.getItem('chordColor') || 'default');
});
