'use strict';

const el = {
    titulo: document.getElementById('cfg-titulo'),
    edicion: document.getElementById('cfg-edicion'),
    presentacion: document.getElementById('cfg-presentacion'),
    sectionsList: document.getElementById('sections-checklist'),
    totalPill: document.getElementById('cantoral-total-pill'),
    btnSecAll: document.getElementById('btn-sec-all'),
    btnSecNone: document.getElementById('btn-sec-none'),
    idxAlpha: document.getElementById('cfg-idx-alpha'),
    idxSec: document.getElementById('cfg-idx-sec'),
    comentarios: document.getElementById('cfg-comentarios'),
    demo: document.getElementById('cfg-demo'),
    btnBuildTex: document.getElementById('btn-build-tex'),
    btnBuildPdf: document.getElementById('btn-build-pdf'),
    btnDownloadTex: document.getElementById('btn-download-tex'),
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

let sectionsData = [];
let toastTimer = null;
let isBuilding = false;

function showToast(msg, type = 'ok') {
    el.toast.textContent = msg;
    el.toast.className = `toast ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 4000);
}

function getSelectedSectionIds() {
    return Array.from(el.sectionsList.querySelectorAll('input[type="checkbox"]:checked')).map((cb) => cb.value);
}

function updateSelectedCount() {
    const selected = new Set(getSelectedSectionIds());
    let total = 0;
    for (const s of sectionsData) {
        if (selected.has(s.id)) total += s.count;
    }
    el.totalPill.textContent = `${total} canción${total === 1 ? '' : 'es'}`;
}

function renderSectionsChecklist(sections) {
    sectionsData = sections;
    el.sectionsList.innerHTML = '';

    for (const sec of sections) {
        const label = document.createElement('label');
        label.className = 'check-row section-check-row';

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = sec.id;
        cb.checked = sec.id.toLowerCase() !== 'otras';
        cb.addEventListener('change', updateSelectedCount);

        const nameSpan = document.createElement('span');
        nameSpan.className = 'sec-name';
        nameSpan.textContent = sec.name;

        const countSpan = document.createElement('span');
        countSpan.className = 'sec-count';
        countSpan.textContent = `${sec.count}`;

        label.appendChild(cb);
        label.appendChild(nameSpan);
        label.appendChild(countSpan);
        el.sectionsList.appendChild(label);
    }
    updateSelectedCount();
}

function refreshPdfInfo(info) {
    if (info.tex && info.tex.exists) {
        el.btnDownloadTex.classList.remove('hidden');
    }
    if (info.pdf && info.pdf.exists) {
        const dt = new Date(info.pdf.mtime);
        el.pdfMeta.textContent = `cantoral.pdf · ${info.pdf.sizeMb} MB · ${dt.toLocaleString('es-ES', {
            day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
        })}`;
        el.btnDownloadPdf.classList.remove('hidden');
        el.btnOpenPdf.classList.remove('hidden');
        el.pdfEmpty.classList.add('hidden');
        el.pdfFrame.classList.remove('hidden');
        el.pdfFrame.src = `/api/cantoral/pdf?t=${Date.now()}`;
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
        const res = await fetch('/api/cantoral/status');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error cargando estado');
        renderSectionsChecklist(data.sections || []);
        refreshPdfInfo(data);
        if (!data.hasLualatex) {
            el.btnBuildPdf.disabled = true;
            el.btnBuildPdf.title = 'lualatex no está instalado en este equipo';
            showToast('Aviso: lualatex no está instalado; solo se puede generar .tex.', 'error');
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

async function runBuild(compilePdf) {
    if (isBuilding) return;
    const secciones = getSelectedSectionIds();
    if (secciones.length === 0) {
        showToast('Selecciona al menos una sección.', 'error');
        return;
    }

    const payload = {
        titulo: el.titulo.value.trim() || 'Cantoral',
        edicion: el.edicion.value.trim(),
        presentacion: el.presentacion.value,
        secciones,
        incluirIndiceAlfabetico: el.idxAlpha.checked,
        incluirIndiceSecciones: el.idxSec.checked,
        incluirComentarios: el.comentarios.checked,
        demo: el.demo.checked,
        compilePdf,
    };

    setBuilding(
        true,
        compilePdf ? 'Compilando cantoral con LuaLaTeX...' : 'Generando archivo cantoral.tex...'
    );

    try {
        const res = await fetch('/api/cantoral/build', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        const data = await res.json();
        el.logPre.textContent = data.log || '';
        if (!res.ok) {
            el.logWrap.classList.remove('hidden');
            throw new Error(data.error || 'Error al generar el cantoral');
        }
        refreshPdfInfo(data);
        showToast(data.message || 'Cantoral generado correctamente.', 'ok');
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        setBuilding(false, '');
    }
}

el.btnSecAll.addEventListener('click', () => {
    el.sectionsList.querySelectorAll('input[type="checkbox"]').forEach((cb) => { cb.checked = true; });
    updateSelectedCount();
});

el.btnSecNone.addEventListener('click', () => {
    el.sectionsList.querySelectorAll('input[type="checkbox"]').forEach((cb) => { cb.checked = false; });
    updateSelectedCount();
});

el.btnBuildPdf.addEventListener('click', () => runBuild(true));
el.btnBuildTex.addEventListener('click', () => runBuild(false));

el.btnToggleLog.addEventListener('click', () => {
    el.logWrap.classList.toggle('hidden');
});
el.btnCloseLog.addEventListener('click', () => {
    el.logWrap.classList.add('hidden');
});

loadStatus();

