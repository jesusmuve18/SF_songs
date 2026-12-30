import { VARIATION } from '../javascript/modules/acordes.mjs';
import { chordName } from '/hojas-acordes.mjs';
import { createDiagramEditor } from '/editor-diagrama.mjs';
import { createChordExport } from '/javascript/modules/exportar_acorde.mjs';
import { renderChordSvg, validateChordDiagram, normalizeNotes, normalizeFingers, normalizeBarres, primaryFirst } from '/javascript/modules/chord_svg.mjs';

const FLAT_TO_EU = {
    C: 'Do', Db: 'Reb', D: 'Re', Eb: 'Mib', E: 'Mi', F: 'Fa',
    Gb: 'Solb', G: 'Sol', Ab: 'Lab', A: 'La', Bb: 'Sib', B: 'Si',
};
const EU_TO_FLAT = Object.fromEntries(Object.entries(FLAT_TO_EU).map(([k, v]) => [v.toLowerCase(), k]));
// Las que reconocen las canciones (javascript/modules/acordes.mjs)
const VARIATION_RE = new RegExp(`^${VARIATION}+$`);
const VARIATION_LABELS = { M: 'Mayor', m: 'Menor (m)' };
const COMMON_VARIATIONS = ['7', 'm7', 'maj7', 'sus2', 'sus4', '6', 'm6', '9', 'm9', 'add9', 'dim', 'dim7', 'aug'];
const OTHER = 'otra';
const MODE_KEY = 'sf_acordes_modo'; // cómo se edita una posición: 'board' (mástil) o 'numbers'
const MAX_FRET_SPAN = 6; // trastes que caben en un diagrama

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\s]/g, '');
const STRING_NAMES = ['6ª (Mi)', '5ª (La)', '4ª (Re)', '3ª (Sol)', '2ª (Si)', '1ª (Mi)'];

const state = {
    chords: {},          // key -> { base, variation, bass?, diagrams: [...] }
    editingKey: null,    // clave original si se está editando
    diagrams: [],        // copia editable de los diagramas del acorde actual
    activeDiagIdx: 0,
    saved: '',           // contenido al abrir o guardar, para avisar de cambios sin guardar
    isSaving: false,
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
    inBase: document.getElementById('in-base'),
    inVariation: document.getElementById('in-variation'),
    inVariationOther: document.getElementById('in-variation-other'),
    notice: document.getElementById('chord-notice'),
    noticeText: document.getElementById('chord-notice-text'),
    btnNotice: document.getElementById('btn-notice'),
    inBass: document.getElementById('in-bass'),
    diagTabs: document.getElementById('diag-tabs'),
    btnAddDiag: document.getElementById('btn-add-diag'),
    inDiagLabel: document.getElementById('in-diag-label'),
    btnSetPrimary: document.getElementById('btn-set-primary'),
    btnDelDiag: document.getElementById('btn-del-diag'),
    mode: document.getElementById('diag-mode'),
    board: document.getElementById('diag-board'),
    numbers: document.getElementById('diag-numbers'),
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

const variationValue = () => (el.inVariation.value === OTHER ? el.inVariationOther.value.trim() : el.inVariation.value);

function makeKey(base, variation, bass) {
    return `${base}${variation === 'M' ? '' : variation}${bass ? `_${bass}` : ''}`;
}

const computeChordKey = () => makeKey(el.inBase.value, variationValue(), el.inBass.value);

/** Nombre como se escribe en las canciones: «Re/Do#», «lam7». */
const nameOf = (entry) => chordName(entry);

const currentName = () => nameOf({
    base: FLAT_TO_EU[el.inBase.value],
    variation: variationValue(),
    bass: FLAT_TO_EU[el.inBass.value],
});

/** Motivo por el que el nombre elegido no vale, o ''. */
function nameProblem() {
    const variation = variationValue();
    if (!el.inBase.value) return 'Elige la nota del acorde.';
    if (!variation) return 'Escribe la variación.';
    if (!VARIATION_RE.test(variation)) return 'La variación no puede llevar notas ni bajo: solo m, maj, dim, aug, sus, add, números, + y −.';
    if (el.inBass.value === el.inBase.value) return 'El bajo es la misma nota que el acorde: elige «Sin bajo».';
    return '';
}

/** Rellena el desplegable con las variaciones habituales y las que ya haya en la biblioteca. */
function fillVariations() {
    const selected = el.inVariation.value || 'M';
    const all = new Set([...Object.keys(VARIATION_LABELS), ...COMMON_VARIATIONS, ...Object.values(state.chords).map((c) => c.variation)]);
    el.inVariation.replaceChildren(
        ...[...all].map((v) => new Option(VARIATION_LABELS[v] || v, v)),
        new Option('Otra…', OTHER),
    );
    el.inVariation.value = selected;
}

function setName(base, variation, bass) {
    el.inBase.value = base;
    el.inVariation.value = variation;
    el.inVariationOther.value = '';
    el.inVariationOther.classList.add('hidden');
    el.inBass.value = bass;
}

const flatOf = (name) => EU_TO_FLAT[(name || '').toLowerCase()];

function renderList() {
    const q = plain(el.search.value);
    const rf = el.rootFilter.value;
    const variations = [...el.inVariation.options].map((o) => o.value);
    const roots = Object.keys(FLAT_TO_EU);
    // Orden musical: nota, primero sin bajo, variación y bajo
    const rank = ({ base, variation, bass }) => [
        roots.indexOf(flatOf(base)), bass ? 1 : 0, variations.indexOf(variation), roots.indexOf(flatOf(bass)),
    ];
    const all = Object.entries(state.chords).map(([key, entry]) => ({ key, entry, rank: rank(entry) }));
    const filtered = all.filter(({ key, entry }) => {
        if (rf && flatOf(entry.base) !== rf) return false;
        // Vale cualquiera de sus nombres: Do#, Reb, Db
        const flatName = `${entry.base}${entry.variation === 'M' ? '' : entry.variation}${entry.bass ? `/${entry.bass}` : ''}`;
        return [nameOf(entry), flatName, key.replace('_', '/')].some((name) => plain(name).includes(q));
    }).sort((a, b) => a.rank.map((v, i) => v - b.rank[i]).find(Boolean) || 0);

    el.count.textContent = `${filtered.length} de ${all.length} acordes`;
    el.list.replaceChildren(...filtered.map(({ key, entry }) => {
        const li = document.createElement('li');
        li.className = `song-item ${state.editingKey === key ? 'active' : ''}`;
        const count = entry.diagrams.length;
        li.innerHTML = `
            <div class="song-item-title"></div>
            <div class="song-item-meta"><span class="song-item-tag">${count} ${count === 1 ? 'posición' : 'posiciones'}</span></div>
        `;
        li.querySelector('.song-item-title').textContent = nameOf(entry);
        li.addEventListener('click', () => { if (confirmDiscard()) loadChord(key); });
        return li;
    }));
}

function renderSixInputs(container, values, placeholder, onChange) {
    container.innerHTML = '';
    for (let i = 0; i < 6; i++) {
        const cell = document.createElement('div');
        cell.className = 'six-cell';
        const lbl = document.createElement('small');
        lbl.textContent = STRING_NAMES[i];
        const inp = document.createElement('input');
        inp.setAttribute('aria-label', `Cuerda ${STRING_NAMES[i]}`);
        inp.addEventListener('focus', () => inp.select());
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
            b.fret = inFret.value; // sin corregir mientras se escribe: el aviso de abajo dice qué falla
            b.from = inFrom.value;
            b.to = inTo.value;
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
        btn.innerHTML = `${d.primary ? '<span class="star">★</span>' : ''}<span></span>`;
        btn.lastElementChild.textContent = d.label || `Posición ${idx + 1}`;
        btn.addEventListener('click', () => {
            state.activeDiagIdx = idx;
            renderActiveDiagram();
        });
        el.diagTabs.appendChild(btn);
    });
}

const isEmptyDiagram = (diag) => normalizeNotes(diag.notes).every((n) => n === 'X');

function diagramProblems(diag) {
    if (isEmptyDiagram(diag)) return ['Indica el traste de al menos una cuerda.'];
    const problems = validateChordDiagram(diag);
    const frets = normalizeNotes(diag.notes).filter((n) => n !== 'X' && n > 0);
    if (Math.max(...frets) > 4 && Math.max(...frets) - Math.min(...frets) >= MAX_FRET_SPAN) {
        problems.push(`Entre el traste más bajo y el más alto no puede haber más de ${MAX_FRET_SPAN} trastes.`);
    }
    return problems;
}

/** Avisa si el nombre no vale, si ya existe o si se está cambiando el de un acorde guardado. */
function renderNotice() {
    const key = computeChordKey();
    const problem = nameProblem();
    let text = problem;
    let action = null;
    if (!problem && key !== state.editingKey && state.chords[key]) {
        const count = ownDiagrams(key).length;
        text = `${currentName()} ya está en la biblioteca.${count === 0 ? '' : count === 1 ? ' Lo que has hecho aquí se le añadirá como otra posición.' : ` Las ${count} posiciones que has hecho aquí se le añadirán.`}`;
        action = ['Abrirlo', () => openWithOwn(key)];
    } else if (!problem && state.editingKey && key !== state.editingKey) {
        text = `Al guardar, ${nameOf(state.chords[state.editingKey])} pasará a llamarse ${currentName()}.`;
        action = ['Guardar como nuevo', () => saveChord(true)];
    }
    el.notice.classList.toggle('hidden', !text);
    el.noticeText.textContent = text;
    el.btnNotice.classList.toggle('hidden', !action);
    if (action) [el.btnNotice.textContent, el.btnNotice.onclick] = action;
    el.btnSave.disabled = state.isSaving || Boolean(problem) || (key !== state.editingKey && Boolean(state.chords[key]));
}

/** Lo que da forma a una posición, para saber si dos son la misma. */
const shapeOf = (d) => JSON.stringify([normalizeNotes(d.notes), normalizeFingers(d.fingers), normalizeBarres(d.barres).map((b) => [b.fret, b.from, b.to]).sort()]);

/** Posiciones hechas o cambiadas en el editor que el acorde `key` de la biblioteca no tiene. */
function ownDiagrams(key) {
    const before = state.editingKey ? state.chords[state.editingKey].diagrams : [];
    const known = new Set([...before, ...state.chords[key].diagrams].map(shapeOf));
    return state.diagrams.filter((d) => !isEmptyDiagram(d) && !known.has(shapeOf(d)));
}

/** Abre un acorde que ya existe y le añade, sin guardar, lo que se había hecho en el editor. */
function openWithOwn(key) {
    const own = ownDiagrams(key);
    loadChord(key);
    if (own.length === 0) return;
    const first = state.diagrams.length;
    own.forEach((d, i) => state.diagrams.push({
        ...d, id: '', primary: false,
        label: /^(Posición \d+)?$/.test(d.label.trim()) ? `Posición ${first + i + 1}` : d.label,
    }));
    state.activeDiagIdx = first;
    renderActiveDiagram();
    showToast(own.length === 1 ? 'Tu posición se ha añadido al acorde. Falta guardar.' : 'Tus posiciones se han añadido al acorde. Falta guardar.', 'ok');
}

const snapshot = () => JSON.stringify([computeChordKey(), state.diagrams]);
const confirmDiscard = () => snapshot() === state.saved || confirm('Hay cambios sin guardar en este acorde. ¿Descartarlos?');

function renderPreviewAndValidation() {
    const title = nameProblem() ? '' : currentName();
    el.previewName.textContent = title || '—';
    renderNotice();

    const diag = state.diagrams[state.activeDiagIdx];
    if (!diag) return;

    // Un diagrama recién creado está vacío: eso solo se avisa al guardar
    const errs = isEmptyDiagram(diag) && validateChordDiagram(diag).length === 0 ? [] : diagramProblems(diag);
    el.validation.classList.toggle('hidden', errs.length === 0);
    el.validation.replaceChildren(...errs.map((e) => {
        const row = document.createElement('div');
        row.textContent = `• ${e}`;
        return row;
    }));

    el.previewBox.innerHTML = renderChordSvg(diag, { title });
    for (const btn of chordExport.querySelectorAll('button')) btn.disabled = isEmptyDiagram(diag);

    el.previewThumbs.innerHTML = '';
    state.diagrams.forEach((d, idx) => {
        const card = document.createElement('div');
        card.className = `chord-thumb ${idx === state.activeDiagIdx ? 'active' : ''}`;
        card.innerHTML = `
            ${renderChordSvg(d, { ariaLabel: d.label })}
            <div class="chord-thumb-lbl"></div>
        `;
        card.querySelector('.chord-thumb-lbl').textContent = `${d.primary ? '★ ' : ''}${d.label || `Posición ${idx + 1}`}`;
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
    boardEditor.show(diag);
    renderPreviewAndValidation();
}

const emptyDiagram = () => ({
    id: '', label: 'Posición 1', primary: true, notes: Array(6).fill('X'), fingers: Array(6).fill('X'), barres: [],
});

function setModeNew() {
    state.editingKey = null;
    el.modePill.textContent = 'Nuevo acorde';
    el.modePill.className = 'pill pill-new';
    el.btnDelete.classList.add('hidden');

    setName('', 'M', '');
    state.diagrams = [emptyDiagram()];
    state.activeDiagIdx = 0;
    state.saved = snapshot();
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

    setName(flatOf(entry.base), entry.variation, flatOf(entry.bass) || '');

    state.diagrams = primaryFirst(entry.diagrams).map((d, idx) => ({
        id: d.id || `${key}_${idx + 1}`,
        label: d.label || `Posición ${idx + 1}`,
        primary: Boolean(d.primary),
        notes: [...(d.notes || ['X', 'X', 'X', 'X', 'X', 'X'])],
        fingers: [...(d.fingers || ['X', 'X', 'X', 'X', 'X', 'X'])],
        barres: (d.barres || []).map((b) => ({ fret: b.fret, from: b.from, to: b.to })),
    }));
    if (state.diagrams.length === 0) {
        state.diagrams.push(emptyDiagram());
    }
    state.activeDiagIdx = Math.max(0, state.diagrams.findIndex((d) => d.primary));
    state.saved = snapshot();
    renderList();
    renderActiveDiagram();
}

// Los dos modos cambian el mismo diagrama: al pasar a los números se vuelven a escribir
const chordExport = createChordExport(() => {
    const diagram = state.diagrams[state.activeDiagIdx];
    return { diagram, name: nameProblem() ? '' : currentName(), label: state.diagrams.length > 1 ? diagram.label : '' };
});
const boardEditor = createDiagramEditor(el.board, renderPreviewAndValidation, chordExport);
function setMode(mode) {
    for (const btn of el.mode.children) btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode));
    el.board.classList.toggle('hidden', mode !== 'board');
    el.numbers.classList.toggle('hidden', mode !== 'numbers');
    if (state.diagrams.length > 0) renderActiveDiagram();
}
setMode(localStorage.getItem(MODE_KEY) === 'numbers' ? 'numbers' : 'board');
el.mode.addEventListener('click', (ev) => {
    const mode = ev.target.closest('[data-mode]')?.dataset.mode;
    if (!mode) return;
    localStorage.setItem(MODE_KEY, mode);
    setMode(mode);
});

// Eventos
el.search.addEventListener('input', renderList);
el.rootFilter.addEventListener('change', renderList);
el.btnNew.addEventListener('click', () => { if (confirmDiscard()) setModeNew(); });
el.inVariation.addEventListener('input', () => {
    const other = el.inVariation.value === OTHER;
    el.inVariationOther.classList.toggle('hidden', !other);
    if (other) el.inVariationOther.focus();
});
window.addEventListener('beforeunload', (ev) => {
    if (snapshot() !== state.saved) ev.preventDefault();
});
[el.inBase, el.inVariation, el.inVariationOther, el.inBass].forEach((inp) => inp.addEventListener('input', renderPreviewAndValidation));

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
    state.diagrams = primaryFirst(state.diagrams);
    state.activeDiagIdx = 0;
    renderActiveDiagram();
});

el.btnAddDiag.addEventListener('click', () => {
    const cur = state.diagrams[state.activeDiagIdx];
    state.diagrams.push({
        id: '',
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
    // Se propone sobre el traste más bajo que se pisa en dos o más cuerdas, con el mismo dedo en todas ellas
    const notes = normalizeNotes(d.notes);
    const fret = notes.filter((n, i) => n > 0 && notes.indexOf(n) !== i).sort((a, b) => a - b)[0];
    if (fret) {
        const strings = notes.flatMap((n, i) => (n === fret ? [i] : []));
        const finger = normalizeFingers(d.fingers)[strings[0]];
        for (const i of strings) d.fingers[i] = finger === 'X' ? 1 : finger;
        d.barres.push({ fret, from: 6 - strings[strings.length - 1], to: 6 - strings[0] });
    } else {
        d.barres.push({ fret: 1, from: 1, to: 6 });
    }
    renderActiveDiagram();
});

/** Identificadores únicos dentro del acorde; los que ya eran suyos no cambian. */
function withIds(diagrams, key) {
    const used = new Set(diagrams.map((d) => d.id).filter((id) => id.startsWith(`${key}_`)));
    let n = 1;
    return diagrams.map((d) => {
        if (used.has(d.id)) return d;
        while (used.has(`${key}_${n}`)) n++;
        used.add(`${key}_${n}`);
        return { ...d, id: `${key}_${n}` };
    });
}

async function saveChord(asNew = false) {
    if (state.isSaving || nameProblem()) return;
    const bad = state.diagrams.findIndex((d) => diagramProblems(d).length > 0);
    if (bad !== -1) {
        state.activeDiagIdx = bad;
        renderActiveDiagram();
        showToast(`${state.diagrams[bad].label || `Posición ${bad + 1}`}: ${diagramProblems(state.diagrams[bad])[0]}`, 'error');
        return;
    }

    const key = computeChordKey();
    const originalKey = asNew ? null : state.editingKey;
    const payload = {
        key,
        originalKey,
        base: FLAT_TO_EU[el.inBase.value],
        variation: variationValue(),
        bass: FLAT_TO_EU[el.inBass.value] || '',
        diagrams: withIds(state.diagrams, key).map((d, idx) => {
            const notes = normalizeNotes(d.notes);
            return {
                id: d.id,
                label: d.label.trim() || `Posición ${idx + 1}`,
                primary: d.primary,
                notes,
                // En una cuerda al aire o que no suena no hay dedo
                fingers: normalizeFingers(d.fingers).map((f, i) => (notes[i] === 'X' || notes[i] === 0 ? 'X' : f)),
                barres: normalizeBarres(d.barres),
            };
        }),
    };

    state.isSaving = true;
    el.btnSave.disabled = true;
    try {
        const res = await fetch('/api/chords/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error guardando acorde');
        if (originalKey && originalKey !== data.key) delete state.chords[originalKey];
        state.chords[data.key] = data.entry;
        const label = nameOf(data.entry);
        // Que el acorde guardado se vea en la lista
        if (el.rootFilter.value && el.rootFilter.value !== el.inBase.value) el.rootFilter.value = '';
        el.search.value = '';
        fillVariations();
        loadChord(data.key);
        el.list.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
        showToast(`${label} guardado.`, 'ok');
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        state.isSaving = false;
        renderNotice();
    }
}

el.btnSave.addEventListener('click', () => saveChord());

el.btnDelete.addEventListener('click', async () => {
    if (!state.editingKey) return;
    const name = nameOf(state.chords[state.editingKey]);
    if (!confirm(`¿Eliminar ${name} y todas sus posiciones?`)) return;
    try {
        const res = await fetch('/api/chords', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key: state.editingKey }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error eliminando acorde');
        delete state.chords[state.editingKey];
        showToast(`${name} eliminado.`, 'ok');
        setModeNew();
    } catch (err) {
        showToast(err.message, 'error');
    }
});

async function init() {
    try {
        const res = await fetch('/api/chords');
        const db = await res.json();
        if (!res.ok) throw new Error(db.error || 'No se han podido leer los acordes');
        state.chords = db.chords || {};
    } catch (err) {
        showToast(err.message, 'error');
    }
    fillVariations();
    setModeNew();
}

init();
