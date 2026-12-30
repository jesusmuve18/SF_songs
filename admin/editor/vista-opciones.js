'use strict';

// Blanco y negro, zum y paso de páginas

let bnStyle = null; // módulo admin/estilo-bn.mjs

const bnName = (file) => file.replace(/\.[^.]*$/, '-bn.png');

function showBnState(isBn) {
    state.isBn = isBn;
    el.chkBn.checked = isBn;
    el.btnBn.setAttribute('aria-pressed', String(isBn));
    el.btnBn.title = isBn ? 'Volver a color' : 'Pasar a blanco y negro para imprimir';
}

/** Prepara las portadas en blanco y negro que usan esas líneas y las guarda en el cantoral. */
async function saveBnCovers(lines) {
    bnStyle ||= await import('../estilo-bn.mjs');
    const id = state.docId;
    await Promise.all(bnStyle.listCovers(lines).map(async (file) => {
        const name = file.split('/').pop();
        const png = await bnStyle.coverToBn(file, assetUrl('portadas', name));
        await editorApi(`cover-bn?id=${id}&name=${encodeURIComponent(bnStyle.bnName(name))}`, png);
    }));
}

/** Un cantoral guardado en blanco y negro recibe al abrirlo el estilo actual. */
async function refreshBnStyle(lines) {
    if (!lines.includes('% [sf:bn]')) return lines;
    try {
        await saveBnCovers(lines);
        return bnStyle.setBn(lines, true);
    } catch {
        return lines; // se queda con el que traía
    }
}

async function toggleBn() {
    if (state.isSaving || !state.docId) return;
    const wantBn = !state.isBn;
    const turn = practiceTurn;
    setSaving(true);
    try {
        if (wantBn) await saveBnCovers(state.lines);
        else bnStyle ||= await import('../estilo-bn.mjs');
        if (turn !== practiceTurn) return;
        const lines = bnStyle.setBn(state.lines, wantBn);
        pushUndo();
        // La selección apunta a una línea del cuerpo, que se desplaza con el preámbulo
        if (state.selectedLineIdx >= 0) state.selectedLineIdx += lines.length - state.lines.length;
        state.lines = lines;
        setDirty(true);
        repaginate(true);
    } catch (err) {
        if (turn !== practiceTurn) return;
        showBnState(state.isBn);
        showToast(`No se ha podido cambiar el modo: ${err.message}`, 'error');
    } finally {
        if (turn === practiceTurn) setSaving(false);
    }
}

el.chkBn.addEventListener('change', toggleBn);
el.btnBn.addEventListener('click', toggleBn);

el.btnZoomFit.addEventListener('click', () => { state.zoomMode = 'fit'; applyZoom(); });
document.getElementById('btn-zoom-height').addEventListener('click', () => fitZoom('height'));
document.getElementById('btn-zoom-width').addEventListener('click', () => fitZoom('width'));
el.btnZoomIn.addEventListener('click', () => setManualZoom(state.zoomScale + 0.14));
el.btnZoomOut.addEventListener('click', () => setManualZoom(state.zoomScale - 0.14));

// Zoom del documento con Ctrl + rueda del ratón (sin hacer zoom de la página del navegador)
window.addEventListener('wheel', (ev) => {
    if (!(ev.ctrlKey || ev.metaKey)) return;
    ev.preventDefault();
    const factor = ev.deltaY < 0 ? 1.1 : 1 / 1.1;
    setManualZoom(state.zoomScale * factor, ev.clientX, ev.clientY);
}, { passive: false });

function prevSpread() {
    if (state.spreadIndex > 0) {
        state.spreadIndex--;
        renderSpread();
    }
}
function nextSpread() {
    if (state.spreadIndex < getMaxSpreadIndex()) {
        state.spreadIndex++;
        renderSpread();
    }
}

el.btnPrevSpread.addEventListener('click', prevSpread);
el.btnNextSpread.addEventListener('click', nextSpread);

el.inputPageJump.addEventListener('change', () => goToPage(el.inputPageJump.value));
el.inputPageJump.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') goToPage(el.inputPageJump.value);
});

/** Pone en «Ir a» los índices de algunos apartados y los apartados con título. */
function showBlockJumps({ blockIndexes, blockPages }) {
    el.quickJumps.querySelectorAll('.jump-block').forEach((node) => node.remove());
    const buttons = (list) => list.map(({ title, pageNum }) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'jump-block';
        btn.setAttribute('role', 'menuitem');
        btn.textContent = title;
        btn.addEventListener('click', () => goToPage(pageNum));
        return btn;
    });
    const songs = el.quickJumps.querySelector('[data-jump="songs"]');
    songs.before(...buttons(blockIndexes));
    songs.after(...buttons(blockPages));
}

el.quickJumps.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
        const key = btn.dataset.jump;
        const p = state.sectionPages[key];
        if (p) goToPage(p);
    });
});
