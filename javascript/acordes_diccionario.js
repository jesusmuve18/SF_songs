import { renderChordSvg } from './modules/chord_svg.mjs';

const NOTES_AMERICAN_SHARP    = ['C',  'C#',  'D',  'D#',  'E',  'F',  'F#',  'G',  'G#',  'A',  'A#',  'B'];
const NOTES_AMERICAN_FLAT     = ['C',  'Db',  'D',  'Eb',  'E',  'F',  'Gb',  'G',  'Ab',  'A',  'Bb',  'B'];
const NOTES_AMERICAN_STANDARD = ['C',  'C#',  'D',  'D#',  'E',  'F',  'F#',  'G',  'G#',  'A',  'Bb',  'B'];
const NOTES_EUROPE_SHARP      = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
const NOTES_EUROPE_FLAT       = ['Do', 'Reb', 'Re', 'Mib', 'Mi', 'Fa', 'Solb', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
const NOTES_EUROPE_STANDARD   = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'Sib', 'Si'];

const VARIATION_ORDER = [
    '', 'm', '-', '7', 'm7', '-7', 'maj7', 'maj',
    'sus2', 'sus4', '7sus2', '7sus4',
    '6', 'm6', '9', 'm9', 'add9',
    'dim', 'dim7', '7dim', 'aug', '+',
];

const VARIATION_FILTERS = [
    { id: 'all', label: 'Todos' },
    { id: 'major', label: 'Mayor' },
    { id: 'minor', label: 'Menor (m)' },
    { id: '7', label: '7' },
    { id: 'm7', label: 'm7' },
    { id: 'maj7', label: 'maj7' },
    { id: 'sus', label: 'sus2 / sus4' },
    { id: 'dimaug', label: 'dim / aug' },
    { id: 'slash', label: 'Con bajo (/)' },
    { id: 'other', label: 'Otros' },
];

function getSavedNotation() {
    try {
        const saved = JSON.parse(localStorage.getItem('notation'));
        if (Array.isArray(saved) && saved.length === 2) return saved;
    } catch {
        // ignore
    }
    return ['europe', 'standard'];
}

function getNoteTable(system, accidental) {
    if (system === 'american') {
        if (accidental === 'sharp') return NOTES_AMERICAN_SHARP;
        if (accidental === 'flat') return NOTES_AMERICAN_FLAT;
        return NOTES_AMERICAN_STANDARD;
    }
    if (accidental === 'sharp') return NOTES_EUROPE_SHARP;
    if (accidental === 'flat') return NOTES_EUROPE_FLAT;
    return NOTES_EUROPE_STANDARD;
}

function parseSinglePart(part) {
    // Match 2-char flat note first (Db, Eb, Gb, Ab, Bb), then 1-char note
    const two = part.slice(0, 2);
    let idx = NOTES_AMERICAN_FLAT.indexOf(two);
    if (idx !== -1 && two.length === 2) {
        return { rootIdx: idx, variation: part.slice(2) };
    }
    const one = part.slice(0, 1);
    idx = NOTES_AMERICAN_FLAT.indexOf(one);
    if (idx !== -1) {
        return { rootIdx: idx, variation: part.slice(1) };
    }
    return null;
}

function parseChordFilename(name) {
    const parts = name.split('_');
    const main = parseSinglePart(parts[0]);
    if (!main) return null;

    let bass = null;
    if (parts.length > 1) {
        bass = parseSinglePart(parts[1]);
    }

    return {
        file: name,
        rootIdx: main.rootIdx,
        variation: main.variation,
        bassIdx: bass ? bass.rootIdx : null,
        bassVar: bass ? bass.variation : '',
    };
}

function formatChord(chord, system, accidental) {
    const notes = getNoteTable(system, accidental);
    let label = `${notes[chord.rootIdx]}${chord.variation}`;
    if (chord.bassIdx !== null) {
        label += `/${notes[chord.bassIdx]}${chord.bassVar}`;
    }
    return label;
}

function getVariationCategory(chord) {
    if (chord.bassIdx !== null) return 'slash';
    const v = chord.variation;
    if (v === '') return 'major';
    if (v === 'm' || v === '-') return 'minor';
    if (v === '7') return '7';
    if (v === 'm7' || v === '-7') return 'm7';
    if (v === 'maj7' || v === 'maj') return 'maj7';
    if (v.includes('sus')) return 'sus';
    if (v.includes('dim') || v.includes('aug') || v === '+') return 'dimaug';
    return 'other';
}

function normalizeQuery(str) {
    return (str || '')
        .toLowerCase()
        .replace(/\s+/g, '')
        .replace(/♯/g, '#')
        .replace(/♭/g, 'b');
}

const state = {
    chords: [],
    notation: getSavedNotation(), // ['europe' | 'american', 'standard' | 'sharp' | 'flat']
    rootFilter: 'all',            // 'all' or 0..11
    varFilter: 'all',
    search: '',
};

const el = {
    btnEurope: document.getElementById('btn-notacion-europe'),
    btnAmerican: document.getElementById('btn-notacion-american'),
    searchInput: document.getElementById('buscador-acordes'),
    rootFilters: document.getElementById('filtros-nota'),
    varFilters: document.getElementById('filtros-variacion'),
    counter: document.getElementById('acordes-contador'),
    grid: document.getElementById('acordes-grid'),
    empty: document.getElementById('acordes-vacio'),
    modal: document.getElementById('acorde-modal'),
    modalClose: document.getElementById('acorde-modal-close'),
    modalTitle: document.getElementById('acorde-modal-title'),
    modalAlt: document.getElementById('acorde-modal-alt'),
    modalVariants: document.getElementById('acorde-modal-variants'),
    modalImgWrap: document.getElementById('acorde-modal-img-wrap'),
    modalImg: document.getElementById('acorde-modal-img'),
};

function renderNotationButtons() {
    el.btnEurope.classList.toggle('active', state.notation[0] === 'europe');
    el.btnAmerican.classList.toggle('active', state.notation[0] === 'american');
}

function renderRootFilters() {
    const notes = getNoteTable(state.notation[0], state.notation[1]);
    el.rootFilters.innerHTML = '';

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = `filtro-pill ${state.rootFilter === 'all' ? 'selected' : ''}`;
    allBtn.textContent = 'Todas';
    allBtn.addEventListener('click', () => {
        state.rootFilter = 'all';
        renderRootFilters();
        renderGrid();
    });
    el.rootFilters.appendChild(allBtn);

    notes.forEach((note, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `filtro-pill ${state.rootFilter === idx ? 'selected' : ''}`;
        btn.textContent = note;
        btn.addEventListener('click', () => {
            state.rootFilter = idx;
            renderRootFilters();
            renderGrid();
        });
        el.rootFilters.appendChild(btn);
    });
}

function renderVarFilters() {
    el.varFilters.innerHTML = '';
    VARIATION_FILTERS.forEach((vf) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `filtro-pill secundaria ${state.varFilter === vf.id ? 'selected' : ''}`;
        btn.textContent = vf.label;
        btn.addEventListener('click', () => {
            state.varFilter = vf.id;
            renderVarFilters();
            renderGrid();
        });
        el.varFilters.appendChild(btn);
    });
}

function matchesSearch(chord, q) {
    if (!q) return true;
    const candidates = [
        formatChord(chord, 'europe', 'standard'),
        formatChord(chord, 'europe', 'sharp'),
        formatChord(chord, 'europe', 'flat'),
        formatChord(chord, 'american', 'standard'),
        formatChord(chord, 'american', 'sharp'),
        formatChord(chord, 'american', 'flat'),
    ];
    return candidates.some((c) => normalizeQuery(c).includes(q));
}

function openModal(chord) {
    const primarySys = state.notation[0];
    const altSys = primarySys === 'europe' ? 'american' : 'europe';
    const acc = state.notation[1];

    const primaryName = formatChord(chord, primarySys, acc);
    const altName = formatChord(chord, altSys, acc);

    el.modalTitle.textContent = primaryName;
    el.modalAlt.textContent = `${altSys === 'american' ? 'Americano' : 'Europeo'}: ${altName}`;

    const diags = Array.isArray(chord.diagrams) ? chord.diagrams : [];
    const defaultIdx = Math.max(0, diags.findIndex((d) => d.primary));

    function showVariant(idx) {
        const d = diags[idx] || diags[0];
        if (d) {
            el.modalImgWrap.innerHTML = renderChordSvg(d, { ariaLabel: `Diagrama de ${primaryName}` });
        } else {
            el.modalImgWrap.innerHTML = `<img src="./images/svg_chords/${encodeURIComponent(chord.file)}.svg" alt="Diagrama de ${primaryName}">`;
        }
        if (el.modalVariants) {
            el.modalVariants.querySelectorAll('button').forEach((b, i) => {
                b.classList.toggle('selected', i === idx);
            });
        }
    }

    if (el.modalVariants) {
        if (diags.length > 1) {
            el.modalVariants.classList.remove('hidden');
            el.modalVariants.innerHTML = '';
            diags.forEach((d, idx) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'filtro-pill secundaria';
                btn.textContent = d.label || `Posición ${idx + 1}`;
                btn.addEventListener('click', () => showVariant(idx));
                el.modalVariants.appendChild(btn);
            });
        } else {
            el.modalVariants.classList.add('hidden');
            el.modalVariants.innerHTML = '';
        }
    }

    showVariant(defaultIdx);
    el.modal.classList.remove('hidden');
}

function closeModal() {
    el.modal.classList.add('hidden');
}

function renderGrid() {
    const q = normalizeQuery(state.search);
    const primarySys = state.notation[0];
    const altSys = primarySys === 'europe' ? 'american' : 'europe';
    const acc = state.notation[1];

    const filtered = state.chords.filter((c) => {
        if (state.rootFilter !== 'all' && c.rootIdx !== state.rootFilter) return false;
        if (state.varFilter !== 'all' && getVariationCategory(c) !== state.varFilter) return false;
        return matchesSearch(c, q);
    });

    el.counter.textContent = `${filtered.length} de ${state.chords.length} acordes`;
    el.grid.innerHTML = '';

    if (filtered.length === 0) {
        el.empty.classList.remove('hidden');
        return;
    }
    el.empty.classList.add('hidden');

    const frag = document.createDocumentFragment();
    for (const chord of filtered) {
        const primaryName = formatChord(chord, primarySys, acc);
        const altName = formatChord(chord, altSys, acc);
        const diags = Array.isArray(chord.diagrams) ? chord.diagrams : [];
        const primaryDiag = diags.find((d) => d.primary) || diags[0];

        const card = document.createElement('div');
        card.className = 'acorde-card';
        card.innerHTML = `
            <div class="acorde-nombre"></div>
            <div class="acorde-alt"></div>
            <div class="acorde-svg-wrap"></div>
            ${diags.length > 1 ? `<div class="acorde-var-badge">${diags.length} pos.</div>` : ''}
        `;
        card.querySelector('.acorde-nombre').textContent = primaryName;
        card.querySelector('.acorde-alt').textContent = altName;
        card.querySelector('.acorde-svg-wrap').innerHTML = primaryDiag
            ? renderChordSvg(primaryDiag, { ariaLabel: `Acorde ${primaryName}` })
            : `<img loading="lazy" src="./images/svg_chords/${encodeURIComponent(chord.file)}.svg" alt="Acorde ${primaryName}">`;
        card.addEventListener('click', () => openModal(chord));
        frag.appendChild(card);
    }
    el.grid.appendChild(frag);
}

el.btnEurope.addEventListener('click', () => {
    state.notation[0] = 'europe';
    renderNotationButtons();
    renderRootFilters();
    renderGrid();
});

el.btnAmerican.addEventListener('click', () => {
    state.notation[0] = 'american';
    renderNotationButtons();
    renderRootFilters();
    renderGrid();
});

el.searchInput.addEventListener('input', (e) => {
    state.search = e.target.value;
    renderGrid();
});

el.modalClose.addEventListener('click', closeModal);
el.modal.addEventListener('click', (e) => {
    if (e.target === el.modal) closeModal();
});
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
});

async function init() {
    renderNotationButtons();
    renderRootFilters();
    renderVarFilters();

    try {
        const res = await fetch(`./data/chords.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error('No se pudo cargar la base de datos de acordes');
        const db = await res.json();
        const entries = Object.entries(db.chords || {});

        state.chords = entries
            .map(([key, entry]) => {
                const parsed = parseChordFilename(key);
                if (!parsed) return null;
                return {
                    ...parsed,
                    key,
                    diagrams: Array.isArray(entry.diagrams) ? entry.diagrams : [],
                };
            })
            .filter(Boolean)
            .sort((a, b) => {
                if (a.rootIdx !== b.rootIdx) return a.rootIdx - b.rootIdx;
                const aSlash = a.bassIdx !== null ? 1 : 0;
                const bSlash = b.bassIdx !== null ? 1 : 0;
                if (aSlash !== bSlash) return aSlash - bSlash;
                const aOrd = VARIATION_ORDER.indexOf(a.variation);
                const bOrd = VARIATION_ORDER.indexOf(b.variation);
                if (aOrd !== -1 && bOrd !== -1 && aOrd !== bOrd) return aOrd - bOrd;
                if (aOrd !== -1 && bOrd === -1) return -1;
                if (aOrd === -1 && bOrd !== -1) return 1;
                return a.file.localeCompare(b.file);
            });

        renderGrid();
    } catch (err) {
        el.counter.textContent = err.message;
    }
}

init();

