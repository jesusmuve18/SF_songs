'use strict';

const el = {
    titulo: document.getElementById('cfg-titulo'),
    edicion: document.getElementById('cfg-edicion'),
    presentacion: document.getElementById('cfg-presentacion'),
    structure: document.getElementById('oficial-structure'),
    totalPill: document.getElementById('oficial-total-pill'),
    indice: document.getElementById('cfg-indice'),
    chordColor: document.getElementById('cfg-chord-color'),
    chordColorHex: document.getElementById('cfg-chord-color-hex'),
    demo: document.getElementById('cfg-demo'),
    acordes: document.getElementById('cfg-acordes'),
    acordesPicker: document.getElementById('cfg-acordes-picker'),
    btnBuildTex: document.getElementById('btn-build-tex'),
    btnBuildPdf: document.getElementById('btn-build-pdf'),
    btnDownloadCantoral: document.getElementById('btn-download-cantoral'),
    btnEditCantoral: document.getElementById('btn-edit-cantoral'),
    btnDownloadPdf: document.getElementById('btn-download-pdf'),
    btnOpenPdf: document.getElementById('btn-open-pdf'),
    btnToggleLog: document.getElementById('btn-toggle-log'),
    btnCloseLog: document.getElementById('btn-close-log'),
    logWrap: document.getElementById('cantoral-log-wrap'),
    logPre: document.getElementById('cantoral-log'),
    pdfMeta: document.getElementById('pdf-meta'),
    pdfOverlay: document.getElementById('pdf-overlay'),
    pdfOverlayText: document.getElementById('pdf-overlay-text'),
    pdfEmpty: document.getElementById('pdf-empty'),
    pdfFrame: document.getElementById('pdf-frame'),
    toast: document.getElementById('toast'),
};

let toastTimer = null;
let isBuilding = false;

function showToast(msg, type = 'ok') {
    el.toast.textContent = msg;
    el.toast.className = `toast ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 4000);
}

function renderStructure(info) {
    const poolCount = info.poolCount || 0;
    const albums = info.albums || [];
    const total = poolCount + albums.reduce((a, b) => a + b.count, 0);
    el.totalPill.textContent = `${total} canciones`;

    const rows = [
        `<div class="struct-row"><span>Bolsa alfabética (General + Oración)</span><span class="sec-count">${poolCount}</span></div>`,
        ...albums.map((a) =>
            `<div class="struct-row"><span>Disco: ${a.name}</span><span class="sec-count">${a.count}</span></div>`
        ),
        `<div class="struct-note">Excluidos automáticamente: Hakuna, Otras y Test.</div>`,
    ];
    el.structure.innerHTML = rows.join('');
}

function refreshPdfInfo(info) {
    el.btnDownloadCantoral.classList.toggle('hidden', !info.cantoral.exists);
    el.btnEditCantoral.classList.toggle('hidden', !info.cantoral.exists);
    if (info.pdf && info.pdf.exists) {
        const dt = new Date(info.pdf.mtime);
        el.pdfMeta.textContent = `PDF · ${info.pdf.sizeMb} MB · ${dt.toLocaleString('es-ES', {
            day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
        })}`;
        el.btnDownloadPdf.classList.remove('hidden');
        el.btnOpenPdf.classList.remove('hidden');
        el.pdfEmpty.classList.add('hidden');
        el.pdfFrame.classList.remove('hidden');
        el.pdfFrame.src = `/api/cantoral-oficial/pdf?t=${Date.now()}`;
    } else {
        el.pdfMeta.textContent = 'Sin generar';
        el.btnDownloadPdf.classList.add('hidden');
        el.btnOpenPdf.classList.add('hidden');
        el.pdfFrame.classList.add('hidden');
        el.pdfEmpty.classList.remove('hidden');
    }
}

async function loadStatus() {
    try {
        const res = await fetch('/api/cantoral-oficial/status');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error cargando estado');
        renderStructure(data);
        refreshPdfInfo(data);
        if (!data.hasLualatex) {
            el.btnBuildPdf.disabled = true;
            showToast('Aviso: lualatex no está instalado; solo se puede generar sin PDF.', 'error');
        }
    } catch (err) {
        showToast(err.message, 'error');
    }
}

function setBuilding(active, message) {
    isBuilding = active;
    el.btnBuildPdf.disabled = active;
    el.btnBuildTex.disabled = active;
    if (active) {
        el.pdfOverlayText.textContent = message;
        el.pdfOverlay.classList.remove('hidden');
    } else {
        el.pdfOverlay.classList.add('hidden');
    }
}

// Hojas de acordes: la selección se recuerda en este navegador
const CHORDS_KEY = 'sf_hojas_acordes';
let chordPicker = null;

function readSavedChords() {
    try {
        return JSON.parse(localStorage.getItem(CHORDS_KEY)) || {};
    } catch {
        return {};
    }
}

async function toggleChordSheets() {
    if (el.acordes.checked && !chordPicker) {
        el.acordes.disabled = true;
        try {
            const { createChordPicker } = await import('/selector-acordes.mjs');
            chordPicker = await createChordPicker(el.acordesPicker, { config: readSavedChords().config, onChange: saveChords });
        } catch {
            el.acordes.checked = false;
            showToast('No se han podido cargar los acordes. Reinicia el panel (admin/start.sh) y recarga la página.', 'error');
        } finally {
            el.acordes.disabled = false;
        }
    }
    el.acordesPicker.classList.toggle('hidden', !el.acordes.checked);
    if (chordPicker) saveChords();
}

function saveChords() {
    if (!chordPicker) return; // aún se está creando
    localStorage.setItem(CHORDS_KEY, JSON.stringify({ on: el.acordes.checked, config: chordPicker.getConfig() }));
}

async function runBuild(compilePdf) {
    if (isBuilding) return;

    const payload = {
        titulo: el.titulo.value.trim() || 'Cantoral',
        edicion: el.edicion.value.trim(),
        presentacion: el.presentacion.value,
        colorAcordes: el.chordColor.value || '#C0392B',
        incluirIndice: el.indice.checked,
        incluirComentarios: true,
        demo: el.demo.checked,
        acordes: el.acordes.checked && chordPicker ? chordPicker.getConfig() : null,
        compilePdf,
    };

    setBuilding(
        true,
        compilePdf ? 'Compilando Cantoral Oficial con LuaLaTeX...' : 'Generando cantoral...'
    );

    try {
        const res = await fetch('/api/cantoral-oficial/build', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        const data = await res.json();
        el.logPre.textContent = data.log || '';
        if (!res.ok) {
            el.logWrap.classList.remove('hidden');
            throw new Error(data.error || 'Error al generar el Cantoral Oficial');
        }
        refreshPdfInfo(data);
        showToast(data.message || 'Cantoral Oficial generado correctamente.', 'ok');
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        setBuilding(false, '');
    }
}

function syncColorSwatches(hex) {
    const up = String(hex || '#C0392B').toUpperCase();
    el.chordColor.value = up;
    el.chordColorHex.textContent = up;
    document.querySelectorAll('.color-swatch').forEach((btn) => {
        btn.classList.toggle('active', (btn.dataset.color || '').toUpperCase() === up);
    });
}

el.chordColor.addEventListener('input', (ev) => syncColorSwatches(ev.target.value));
document.querySelectorAll('.color-swatch').forEach((btn) => {
    btn.addEventListener('click', () => syncColorSwatches(btn.dataset.color));
});

el.btnBuildPdf.addEventListener('click', () => runBuild(true));
el.btnBuildTex.addEventListener('click', () => runBuild(false));
el.btnToggleLog.addEventListener('click', () => el.logWrap.classList.toggle('hidden'));
el.btnCloseLog.addEventListener('click', () => el.logWrap.classList.add('hidden'));

el.acordes.addEventListener('change', toggleChordSheets);
if (readSavedChords().on) {
    el.acordes.checked = true;
    toggleChordSheets();
}

loadStatus();

