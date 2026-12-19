import { renderChordSvg, validateChordDiagram, normalizeNotes, normalizeFingers, normalizeBarres } from '/javascript/modules/chord_svg.mjs';

const FLAT_TO_EU = {
    C: 'Do', Db: 'Reb', D: 'Re', Eb: 'Mib', E: 'Mi', F: 'Fa',
    Gb: 'Solb', G: 'Sol', Ab: 'Lab', A: 'La', Bb: 'Sib', B: 'Si',
};
const EU_TO_FLAT = Object.fromEntries(Object.entries(FLAT_TO_EU).map(([k, v]) => [v.toLowerCase(), k]));
const STRING_NAMES = ['6ª (Mi)', '5ª (La)', '4ª (Re)', '3ª (Sol)', '2ª (Si)', '1ª (Mi)'];

const state = {
    chords: {},          // key -> { base, variation, bass?, diagrams: [...] }
    editingKey: null,    // clave original si se está editando
    diagrams: [],        // copia editable de los diagramas del acorde actual
    activeDiagIdx: 0,
};

const el = {
    search: document.getElementById('chord-search'),
    rootFilter: document.getElementById('chord-root-filter'),
    count: document.getElementById('chords-count'),
    list: document.getElementById('chords-list'),
    btnNew: document.getElementById('btn-new-chord'),
    btnSave: document.getElementById('btn-save-chord'),
    btnDelete: document.getElementById('btn-delete-chord'),
    modePill: document.getElementById('chord-mode-pill'),
    keyLabel: document.getElementById('chord-key-label'),
    inBase: document.getElementById('in-base'),
    inVariation: document.getElementById('in-variation'),
    inBass: document.getElementById('in-bass'),
    diagTabs: document.getElementById('diag-tabs'),
    btnAddDiag: document.getElementById('btn-add-diag'),
    inDiagLabel: document.getElementById('in-diag-label'),
    btnSetPrimary: document.getElementById('btn-set-primary'),
    btnDelDiag: document.getElementById('btn-del-diag'),
    notesGrid: document.getElementById('notes-grid'),
    fingersGrid: document.getElementById('fingers-grid'),
    barresList: document.getElementById('barres-list'),
    btnAddBarre: document.getElementById('btn-add-barre'),
    validation: document.getElementById('diag-validation'),
    previewName: document.getElementById('preview-chord-name'),
    previewBox: document.getElementById('preview-svg-box'),
    previewThumbs: document.getElementById('preview-thumbs'),
    toastContainer: document.getElementById('toast-container'),
};

function showToast(msg, type = 'ok') {
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.textContent = msg;
    el.toastContainer.appendChild(t);
    setTimeout(() => t.remove(), 3800);
}

function computeChordKey() {
    const base = el.inBase.value;
    const rawVar = el.inVariation.value.trim();
    const v = rawVar === 'M' ? '' : rawVar;
    const bass = el.inBass.value;
    return bass ? `${base}${v}_${bass}` : `${base}${v}`;
}

function computeDisplayTitle() {
    const baseEu = FLAT_TO_EU[el.inBase.value] || el.inBase.value;
    const rawVar = el.inVariation.value.trim();
    const v = rawVar === 'M' ? '' : rawVar;
    const isMinor = v.startsWith('m') && !v.startsWith('maj');
    const rootDisplay = isMinor ? baseEu.toLowerCase() : baseEu;
    const bass = el.inBass.value ? `/${FLAT_TO_EU[el.inBass.value]}` : '';
    return `${rootDisplay}${v}${bass}`;
}

function getChordDisplayFromEntry(key, entry) {
    const baseEu = entry.base || key;
    const v = entry.variation === 'M' ? '' : (entry.variation || '');
    const isMinor = v.startsWith('m') && !v.startsWith('maj');
    const rootDisplay = isMinor ? baseEu.toLowerCase() : baseEu;
    const bass = entry.bass ? `/${entry.bass}` : '';
    return `${rootDisplay}${v}${bass}`;
}

function renderList() {
    const q = el.search.value.trim().toLowerCase();
    const rf = el.rootFilter.value;
    const keys = Object.keys(state.chords).sort((a, b) => a.localeCompare(b));
    const filtered = keys.filter((k) => {
        const entry = state.chords[k];
        if (rf) {
            const kRoot = k.split('_')[0];
            if (!kRoot.startsWith(rf) || (rf.length === 1 && kRoot[1] === 'b')) return false;
        }
        if (!q) return true;
        const disp = getChordDisplayFromEntry(k, entry).toLowerCase();
        return k.toLowerCase().includes(q) || disp.includes(q);
    });

    el.count.textContent = `${filtered.length} de ${keys.length} acordes`;
    el.list.innerHTML = '';

    const frag = document.createDocumentFragment();
    for (const key of filtered) {
        const entry = state.chords[key];
        const li = document.createElement('li');
        li.className = `song-item ${state.editingKey === key ? 'active' : ''}`;
        const disp = getChordDisplayFromEntry(key, entry);
        const count = Array.isArray(entry.diagrams) ? entry.diagrams.length : 0;
        li.innerHTML = `
            <div class="song-item-title">${disp}</div>
            <div class="song-item-meta">
                <span class="song-item-author">${key}</span>
                <span class="song-item-tag">${count} pos.</span>
            </div>
        `;
        li.addEventListener('click', () => loadChord(key));
        frag.appendChild(li);
    }
    el.list.appendChild(frag);
}

function renderSixInputs(container, values, placeholder, onChange) {
    container.innerHTML = '';
    for (let i = 0; i < 6; i++) {
        const cell = document.createElement('div');
        cell.className = 'six-cell';
        const lbl = document.createElement('small');
        lbl.textContent = STRING_NAMES[i];
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.maxLength = 2;
        inp.value = values[i] !== undefined ? String(values[i]) : 'X';
        inp.placeholder = placeholder;
        inp.addEventListener('input', () => {
            onChange(i, inp.value.trim().toUpperCase());
        });
        cell.appendChild(lbl);
        cell.appendChild(inp);
        container.appendChild(cell);
    }
}

function renderBarres(diag) {
    el.barresList.innerHTML = '';
    if (!diag.barres || diag.barres.length === 0) {
        const empty = document.createElement('div');
        empty.style.cssText = 'font-size:0.78rem; color:var(--text-muted);';
        empty.textContent = 'Sin cejillas en esta posición.';
        el.barresList.appendChild(empty);
        return;
    }

    diag.barres.forEach((b, idx) => {
        const row = document.createElement('div');
        row.className = 'barre-row';
        row.innerHTML = `
            <input type="number" min="1" max="24" value="${b.fret}" placeholder="Traste" title="Traste">
            <input type="number" min="1" max="6" value="${b.from}" placeholder="Cuerda ini" title="Cuerda inicial (1..6)">
            <input type="number" min="1" max="6" value="${b.to}" placeholder="Cuerda fin" title="Cuerda final (1..6)">
            <button type="button" class="btn-tool btn-tool-danger" title="Quitar cejilla">×</button>
        `;
        const [inFret, inFrom, inTo] = row.querySelectorAll('input');
        const sync = () => {
            b.fret = parseInt(inFret.value, 10) || 1;
            b.from = parseInt(inFrom.value, 10) || 1;
            b.to = parseInt(inTo.value, 10) || 6;
            renderPreviewAndValidation();
        };
        inFret.addEventListener('input', sync);
        inFrom.addEventListener('input', sync);
        inTo.addEventListener('input', sync);
        row.querySelector('button').addEventListener('click', () => {
            diag.barres.splice(idx, 1);
            renderBarres(diag);
            renderPreviewAndValidation();
        });
        el.barresList.appendChild(row);
    });
}

function renderDiagramTabs() {
    el.diagTabs.innerHTML = '';
    state.diagrams.forEach((d, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `diag-tab ${idx === state.activeDiagIdx ? 'active' : ''}`;
        btn.innerHTML = `${d.primary ? '<span class="star">★</span>' : ''}<span>${d.label || `Posición ${idx + 1}`}</span>`;
        btn.addEventListener('click', () => {
            state.activeDiagIdx = idx;
            renderActiveDiagram();
        });
        el.diagTabs.appendChild(btn);
    });
}

function renderPreviewAndValidation() {
    const key = computeChordKey();
    const title = computeDisplayTitle();
    el.keyLabel.textContent = key;
    el.previewName.textContent = `${title} (${key})`;

    const diag = state.diagrams[state.activeDiagIdx];
    if (!diag) return;

    const errs = validateChordDiagram(diag);
    if (errs.length > 0) {
        el.validation.classList.remove('hidden');
        el.validation.innerHTML = errs.map((e) => `• ${e}`).join('<br>');
    } else {
        el.validation.classList.add('hidden');
        el.validation.innerHTML = '';
    }

    el.previewBox.innerHTML = renderChordSvg(diag, { title });

    el.previewThumbs.innerHTML = '';
    state.diagrams.forEach((d, idx) => {
        const card = document.createElement('div');
        card.className = `chord-thumb ${idx === state.activeDiagIdx ? 'active' : ''}`;
        card.innerHTML = `
            ${renderChordSvg(d, { ariaLabel: d.label })}
            <div class="chord-thumb-lbl">${d.primary ? '★ ' : ''}${d.label || `Pos. ${idx + 1}`}</div>
        `;
        card.addEventListener('click', () => {
            state.activeDiagIdx = idx;
            renderActiveDiagram();
        });
        el.previewThumbs.appendChild(card);
    });
}

function renderActiveDiagram() {
    renderDiagramTabs();
    const diag = state.diagrams[state.activeDiagIdx];
    if (!diag) return;

    el.inDiagLabel.value = diag.label || '';
    el.btnSetPrimary.disabled = Boolean(diag.primary);
    el.btnDelDiag.disabled = state.diagrams.length <= 1;

    renderSixInputs(el.notesGrid, diag.notes, 'X', (idx, val) => {
        diag.notes[idx] = val === 'X' || val === '' ? 'X' : (/^\d+$/.test(val) ? Number(val) : val);
        renderPreviewAndValidation();
    });

    renderSixInputs(el.fingersGrid, diag.fingers, 'X', (idx, val) => {
        diag.fingers[idx] = val === 'X' || val === '' ? 'X' : (/^\d+$/.test(val) ? Number(val) : val);
        renderPreviewAndValidation();
    });

    renderBarres(diag);
    renderPreviewAndValidation();
}

function setModeNew() {
    state.editingKey = null;
    el.modePill.textContent = 'Nuevo acorde';
    el.modePill.className = 'pill pill-new';
    el.btnDelete.classList.add('hidden');

    el.inBase.value = 'F';
    el.inVariation.value = 'M';
    el.inBass.value = '';
    state.diagrams = [{
        id: 'F_1',
        label: 'Posición 1',
        primary: true,
        notes: [1, 3, 3, 2, 1, 1],
        fingers: [1, 3, 4, 2, 1, 1],
        barres: [{ fret: 1, from: 1, to: 6 }],
    }];
    state.activeDiagIdx = 0;
    renderList();
    renderActiveDiagram();
}

function loadChord(key) {
    const entry = state.chords[key];
    if (!entry) return;
    state.editingKey = key;
    el.modePill.textContent = 'Editando';
    el.modePill.className = 'pill pill-edit';
    el.btnDelete.classList.remove('hidden');

    const [mainPart, bassPart = ''] = key.split('_');
    const rootFlat = Object.keys(FLAT_TO_EU).find((r) => mainPart.startsWith(r) && (r.length === 2 || mainPart[1] !== 'b'))
        || EU_TO_FLAT[(entry.base || '').toLowerCase()]
        || 'C';
    el.inBase.value = rootFlat;
    el.inVariation.value = entry.variation || 'M';
    el.inBass.value = bassPart || '';

    state.diagrams = (entry.diagrams || []).map((d, idx) => ({
        id: d.id || `${key}_${idx + 1}`,
        label: d.label || `Posición ${idx + 1}`,
        primary: Boolean(d.primary),
        notes: [...(d.notes || ['X', 'X', 'X', 'X', 'X', 'X'])],
        fingers: [...(d.fingers || ['X', 'X', 'X', 'X', 'X', 'X'])],
        barres: (d.barres || []).map((b) => ({ fret: b.fret, from: b.from, to: b.to })),
    }));
    if (state.diagrams.length === 0) {
        state.diagrams.push({ id: `${key}_1`, label: 'Posición 1', primary: true, notes: ['X', 'X', 'X', 'X', 'X', 'X'], fingers: ['X', 'X', 'X', 'X', 'X', 'X'], barres: [] });
    }
    state.activeDiagIdx = Math.max(0, state.diagrams.findIndex((d) => d.primary));
    renderList();
    renderActiveDiagram();
}

// Eventos
el.search.addEventListener('input', renderList);
el.rootFilter.addEventListener('change', renderList);
el.btnNew.addEventListener('click', setModeNew);
[el.inBase, el.inVariation, el.inBass].forEach((inp) => inp.addEventListener('input', renderPreviewAndValidation));

el.inDiagLabel.addEventListener('input', () => {
    const d = state.diagrams[state.activeDiagIdx];
    if (d) {
        d.label = el.inDiagLabel.value;
        renderDiagramTabs();
        renderPreviewAndValidation();
    }
});

el.btnSetPrimary.addEventListener('click', () => {
    state.diagrams.forEach((d, idx) => { d.primary = idx === state.activeDiagIdx; });
    renderActiveDiagram();
});

el.btnAddDiag.addEventListener('click', () => {
    const key = computeChordKey();
    const cur = state.diagrams[state.activeDiagIdx];
    state.diagrams.push({
        id: `${key}_${Date.now().toString(36).slice(-4)}`,
        label: `Posición ${state.diagrams.length + 1}`,
        primary: false,
        notes: cur ? [...cur.notes] : ['X', 'X', 'X', 'X', 'X', 'X'],
        fingers: cur ? [...cur.fingers] : ['X', 'X', 'X', 'X', 'X', 'X'],
        barres: cur ? cur.barres.map((b) => ({ ...b })) : [],
    });
    state.activeDiagIdx = state.diagrams.length - 1;
    renderActiveDiagram();
});

el.btnDelDiag.addEventListener('click', () => {
    if (state.diagrams.length <= 1) return;
    const wasPrim = state.diagrams[state.activeDiagIdx].primary;
    state.diagrams.splice(state.activeDiagIdx, 1);
    if (wasPrim && state.diagrams[0]) state.diagrams[0].primary = true;
    state.activeDiagIdx = Math.max(0, state.activeDiagIdx - 1);
    renderActiveDiagram();
});

el.btnAddBarre.addEventListener('click', () => {
    const d = state.diagrams[state.activeDiagIdx];
    if (!d) return;
    d.barres.push({ fret: 1, from: 1, to: 6 });
    renderBarres(d);
    renderPreviewAndValidation();
});

el.btnSave.addEventListener('click', async () => {
    // Validar todos los diagramas
    for (let i = 0; i < state.diagrams.length; i++) {
        const errs = validateChordDiagram(state.diagrams[i]);
        if (errs.length > 0) {
            state.activeDiagIdx = i;
            renderActiveDiagram();
            showToast(`Corrige los errores en "${state.diagrams[i].label || `Posición ${i + 1}`}" antes de guardar.`, 'error');
            return;
        }
    }

    const key = computeChordKey();
    const payload = {
        key,
        originalKey: state.editingKey,
        base: FLAT_TO_EU[el.inBase.value] || el.inBase.value,
        variation: el.inVariation.value.trim() || 'M',
        bass: el.inBass.value ? (FLAT_TO_EU[el.inBass.value] || el.inBass.value) : '',
        diagrams: state.diagrams.map((d) => ({
            id: d.id,
            label: d.label,
            primary: d.primary,
            notes: normalizeNotes(d.notes),
            fingers: normalizeFingers(d.fingers),
            barres: normalizeBarres(d.barres),
        })),
    };

    try {
        const res = await fetch('/api/chords/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error guardando acorde');
        if (state.editingKey && state.editingKey !== data.key) {
            delete state.chords[state.editingKey];
        }
        state.chords[data.key] = data.entry;
        loadChord(data.key);
        showToast(data.message, 'ok');
    } catch (err) {
        showToast(err.message, 'error');
    }
});

el.btnDelete.addEventListener('click', async () => {
    if (!state.editingKey) return;
    if (!confirm(`¿Eliminar el acorde "${state.editingKey}" y todas sus posiciones?`)) return;
    try {
        const res = await fetch('/api/chords', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key: state.editingKey }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error eliminando acorde');
        delete state.chords[state.editingKey];
        showToast(data.message, 'ok');
        setModeNew();
    } catch (err) {
        showToast(err.message, 'error');
    }
});

async function init() {
    try {
        const res = await fetch('/api/chords');
        const db = await res.json();
        state.chords = db.chords || {};
        const firstKey = Object.keys(state.chords).sort()[0];
        if (firstKey) loadChord(firstKey);
        else setModeNew();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

init();
