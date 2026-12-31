import { cyclesLabel, psalmsByEvent } from './modules/celebraciones.mjs';
import { plain } from './modules/textos.mjs';
import { getCelebrationForDate, findSalmosForCelebration, easterDate } from './modules/liturgia.mjs';

const MONTH_NAMES = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

const FIXED_FEAST_MDS = new Set([101, 106, 202, 319, 325, 624, 629, 725, 914, 1004, 1101, 1102, 1109, 1208, 1224, 1225]);

const FILTER_ICON_SVG = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <line x1="3" y1="6" x2="5.6" y2="6"/><circle cx="8" cy="6" r="2.4"/><line x1="10.4" y1="6" x2="21" y2="6"/>
        <line x1="3" y1="12" x2="13.6" y2="12"/><circle cx="16" cy="12" r="2.4"/><line x1="18.4" y1="12" x2="21" y2="12"/>
        <line x1="3" y1="18" x2="7.6" y2="18"/><circle cx="10" cy="18" r="2.4"/><line x1="12.4" y1="18" x2="21" y2="18"/>
    </svg>
`;

const state = {
    salmos: [],
    tiempos: [],
    ciclos: [],
    selectedCiclo: 'all',          // 'all' | 'A' | 'B' | 'C'
    selectedTiempos: new Set(),    // filtro avanzado (múltiples tiempos)
    draftTiempos: new Set(),
    chordsFilter: 'all',           // 'all' | 'with' | 'without'
    draftChordsFilter: 'all',
    search: '',
    selectedDate: new Date(),
    calYear: new Date().getFullYear(),
    calMonth: new Date().getMonth(),
};

const el = {
    hoyCard: document.getElementById('salmo-hoy-card'),
    hoyBadge: document.getElementById('salmo-hoy-badge'),
    hoyFecha: document.getElementById('salmo-hoy-fecha'),
    btnDatePick: document.getElementById('btn-date-pick'),
    btnDatePrev: document.getElementById('btn-date-prev'),
    btnDateNext: document.getElementById('btn-date-next'),
    btnDateToday: document.getElementById('btn-date-today'),
    calModal: document.getElementById('salmos-cal-modal'),
    btnCloseCalX: document.getElementById('btn-close-cal'),
    btnCloseCal: document.getElementById('cal-btn-close'),
    calBtnToday: document.getElementById('cal-btn-today'),
    calPrevMonth: document.getElementById('cal-prev-month'),
    calNextMonth: document.getElementById('cal-next-month'),
    calMonthLabel: document.getElementById('cal-month-label'),
    calYearSelect: document.getElementById('cal-year-select'),
    calDaysGrid: document.getElementById('cal-days-grid'),
    hoyLink: document.getElementById('salmo-hoy-link'),
    hoyNum: document.getElementById('salmo-hoy-num'),
    hoyMeta: document.getElementById('salmo-hoy-meta'),
    hoyTitulo: document.getElementById('salmo-hoy-titulo'),
    hoySub: document.getElementById('salmo-hoy-sub'),
    hoyAlts: document.getElementById('salmo-hoy-alts'),
    search: document.getElementById('buscador'),
    btnAdv: document.getElementById('btn-salmos-adv'),
    enlaces: document.getElementById('enlaces'),
    lista: document.getElementById('salmos-lista'),
    vacio: document.getElementById('indice-vacio'),
    advModal: document.getElementById('salmos-adv-modal'),
    btnCloseAdv: document.getElementById('btn-close-salmos-adv'),
    btnClearAdv: document.getElementById('btn-clear-salmos-adv'),
    btnApplyAdv: document.getElementById('btn-apply-salmos-adv'),
    advTiemposBar: document.getElementById('adv-tiempos-bar'),
    advChordsBar: document.getElementById('adv-chords-bar'),
};

function toIsoDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function isSameCalendarDay(a, b) {
    return a.getFullYear() === b.getFullYear()
        && a.getMonth() === b.getMonth()
        && a.getDate() === b.getDate();
}

function renderSalmoDelDia() {
    if (!state.salmos.length) return;
    const info = getCelebrationForDate(state.selectedDate);
    if (!info || !info.celebration) {
        el.hoyCard.classList.add('hidden');
        return;
    }

    const { primary, alternatives } = findSalmosForCelebration(state.salmos, info.celebration);
    el.hoyCard.classList.remove('hidden');
    el.hoyBadge.textContent = info.badge;

    const today = new Date();
    const viewingToday = isSameCalendarDay(state.selectedDate, today);
    if (el.btnDateToday) el.btnDateToday.classList.toggle('hidden', viewingToday);

    const shortDate = state.selectedDate.toLocaleDateString('es-ES', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    });
    el.hoyFecha.textContent = shortDate.charAt(0).toUpperCase() + shortDate.slice(1);

    const celebDateStr = info.targetDate.toLocaleDateString('es-ES', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
    });

    if (primary) {
        el.hoyLink.href = `./salmo.html?id=${encodeURIComponent(primary.id)}`;
        el.hoyNum.textContent = primary.numero || 'Sal';
        el.hoyMeta.textContent = `${info.celebration.tiempo} · ${info.celebration.dia} · Ciclo ${info.celebration.ciclo}`;
        el.hoyTitulo.textContent = primary.titulo;
        el.hoySub.textContent = `${celebDateStr.charAt(0).toUpperCase() + celebDateStr.slice(1)}${primary.hasChords ? '' : ' · Solo letra'}`;
    } else {
        el.hoyLink.removeAttribute('href');
        el.hoyNum.textContent = '—';
        el.hoyMeta.textContent = `${info.celebration.tiempo} · ${info.celebration.dia} · Ciclo ${info.celebration.ciclo}`;
        el.hoyTitulo.textContent = 'No hay salmo registrado para esta celebración';
        el.hoySub.textContent = celebDateStr;
    }

    if (alternatives.length > 0) {
        el.hoyAlts.classList.remove('hidden');
        el.hoyAlts.innerHTML = '';
        for (const alt of alternatives) {
            const [celebration] = alt.celebraciones;
            const a = document.createElement('a');
            a.className = 'salmo-alt-link';
            a.href = `./salmo.html?id=${encodeURIComponent(alt.id)}`;
            a.textContent = `Alt: Salmo ${alt.numero} · ${celebration.dia} (${celebration.ciclos.join(', ')})`;
            el.hoyAlts.appendChild(a);
        }
    } else {
        el.hoyAlts.classList.add('hidden');
        el.hoyAlts.innerHTML = '';
    }
}

function renderAdvButton() {
    const activeCount = state.selectedTiempos.size + (state.chordsFilter !== 'all' ? 1 : 0);
    el.btnAdv.classList.toggle('active', activeCount > 0);
    el.btnAdv.innerHTML = FILTER_ICON_SVG + (activeCount > 0 ? `<span class="adv-badge">${activeCount}</span>` : '');
}

function renderAdvModalPills() {
    el.advTiemposBar.innerHTML = '';
    for (const t of state.tiempos) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `tag-pill ${state.draftTiempos.has(t) ? 'selected' : ''}`;
        b.textContent = t;
        b.addEventListener('click', () => {
            if (state.draftTiempos.has(t)) state.draftTiempos.delete(t);
            else state.draftTiempos.add(t);
            renderAdvModalPills();
        });
        el.advTiemposBar.appendChild(b);
    }

    el.advChordsBar.innerHTML = '';
    const chordOpts = [
        { id: 'all', label: 'Todos' },
        { id: 'with', label: 'Solo con acordes' },
        { id: 'without', label: 'Solo sin acordes' },
    ];
    for (const opt of chordOpts) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `tag-pill ${state.draftChordsFilter === opt.id ? 'selected' : ''}`;
        b.textContent = opt.label;
        b.addEventListener('click', () => {
            state.draftChordsFilter = opt.id;
            renderAdvModalPills();
        });
        el.advChordsBar.appendChild(b);
    }
}

function openAdvModal() {
    state.draftTiempos = new Set(state.selectedTiempos);
    state.draftChordsFilter = state.chordsFilter;
    renderAdvModalPills();
    el.advModal.classList.remove('hidden');
}

function closeAdvModal() {
    el.advModal.classList.add('hidden');
}

function renderCiclosBar() {
    el.enlaces.innerHTML = '';
    const tabs = [
        { id: 'all', label: 'Todos' },
        ...state.ciclos.map((c) => ({ id: c, label: `Ciclo ${c}` })),
    ];

    for (const tab of tabs) {
        const a = document.createElement('a');
        a.href = '#';
        a.className = state.selectedCiclo === tab.id ? 'selected' : 'not-selected';
        a.textContent = tab.label;
        a.addEventListener('click', (ev) => {
            ev.preventDefault();
            state.selectedCiclo = tab.id;
            renderCiclosBar();
            renderList();
        });
        el.enlaces.appendChild(a);
    }
}

function findMatchingSnippet(salmo, q) {
    if (!q) return '';
    const lines = String(salmo.lyrics || '').split('\n');
    for (const ln of lines) {
        if (plain(ln).includes(q)) return ln.trim();
    }
    return '';
}

function createSalmoLi(s, q) {
    const [celebration] = s.celebraciones;
    const li = document.createElement('li');
    li.className = 'visible-list-item';

    const numSpan = document.createElement('span');
    numSpan.id = 'list-number';
    numSpan.textContent = s.numero || '—';

    const a = document.createElement('a');
    a.href = `./salmo.html?id=${encodeURIComponent(s.id)}`;

    const titleSpan = document.createElement('span');
    titleSpan.id = 'song-title';
    titleSpan.textContent = s.titulo;
    a.appendChild(titleSpan);

    const subSpan = document.createElement('span');
    subSpan.id = 'author';
    const metaText = state.selectedCiclo === 'all'
        ? `${celebration.dia} · ${cyclesLabel(celebration.ciclos)}`
        : celebration.dia;
    subSpan.textContent = metaText;
    if (!s.hasChords) {
        const badge = document.createElement('span');
        badge.className = 'salmo-inline-tag';
        badge.textContent = 'Solo letra';
        subSpan.appendChild(badge);
    }
    a.appendChild(subSpan);

    const snippet = q && !plain(s.titulo).includes(q) && !plain(celebration.dia).includes(q) && !plain(s.numero).includes(q)
        ? findMatchingSnippet(s, q)
        : '';
    if (snippet) {
        const sn = document.createElement('span');
        sn.className = 'lyrics-match';
        sn.textContent = `«${snippet}»`;
        a.appendChild(sn);
    }

    li.appendChild(numSpan);
    li.appendChild(a);
    li.addEventListener('click', (ev) => {
        if (!ev.target.closest('a')) {
            window.location.href = a.href;
        }
    });
    return li;
}

function renderList() {
    const q = plain(state.search.trim());
    const filtered = state.salmos.filter((s) => {
        const [{ tiempo, dia, ciclos }] = s.celebraciones;
        if (state.selectedCiclo !== 'all' && !ciclos.includes(state.selectedCiclo)) return false;
        if (state.selectedTiempos.size > 0 && !state.selectedTiempos.has(tiempo)) return false;
        if (state.chordsFilter === 'with' && !s.hasChords) return false;
        if (state.chordsFilter === 'without' && s.hasChords) return false;
        if (!q) return true;
        return (
            plain(s.titulo).includes(q)
            || plain(dia).includes(q)
            || plain(tiempo).includes(q)
            || plain(`salmo ${s.numero}`).includes(q)
            || plain(s.numero).includes(q)
            || plain(s.lyrics).includes(q)
        );
    });

    el.lista.innerHTML = '';
    if (filtered.length === 0) {
        el.vacio.classList.remove('hidden');
        return;
    }
    el.vacio.classList.add('hidden');

    // Agrupar por tiempo litúrgico con encabezados h2 + ol (misma estructura que Índice)
    const frag = document.createDocumentFragment();
    let currentTiempo = null;
    let currentOl = null;

    for (const salmo of filtered) {
        const [{ tiempo }] = salmo.celebraciones;
        if (tiempo !== currentTiempo) {
            currentTiempo = tiempo;
            const h2 = document.createElement('h2');
            h2.textContent = currentTiempo;
            frag.appendChild(h2);
            currentOl = document.createElement('ol');
            frag.appendChild(currentOl);
        }
        currentOl.appendChild(createSalmoLi(salmo, q));
    }

    el.lista.appendChild(frag);
}

// Eventos
el.search.addEventListener('input', () => {
    state.search = el.search.value;
    renderList();
});

el.btnAdv.addEventListener('click', openAdvModal);
el.btnCloseAdv.addEventListener('click', closeAdvModal);
el.advModal.addEventListener('click', (ev) => {
    if (ev.target === el.advModal) closeAdvModal();
});
el.btnClearAdv.addEventListener('click', () => {
    state.draftTiempos.clear();
    state.draftChordsFilter = 'all';
    renderAdvModalPills();
});
el.btnApplyAdv.addEventListener('click', () => {
    state.selectedTiempos = new Set(state.draftTiempos);
    state.chordsFilter = state.draftChordsFilter;
    closeAdvModal();
    renderAdvButton();
    renderList();
});

function isFeastDay(date) {
    const md = (date.getMonth() + 1) * 100 + date.getDate();
    if (FIXED_FEAST_MDS.has(md)) return true;
    const easter = easterDate(date.getFullYear());
    const diff = Math.round((date.getTime() - easter.getTime()) / (24 * 3600 * 1000));
    return diff === -3 || diff === -2; // Jueves y Viernes Santo
}

function renderCalendarModal() {
    el.calMonthLabel.textContent = MONTH_NAMES[state.calMonth];
    if (el.calYearSelect.options.length === 0) {
        const curY = new Date().getFullYear();
        for (let y = curY - 5; y <= curY + 10; y++) {
            const opt = document.createElement('option');
            opt.value = String(y);
            opt.textContent = String(y);
            el.calYearSelect.appendChild(opt);
        }
    }
    el.calYearSelect.value = String(state.calYear);

    const firstOfMonth = new Date(state.calYear, state.calMonth, 1, 12, 0, 0);
    // Lunes = 0 .. Domingo = 6
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const gridStart = new Date(state.calYear, state.calMonth, 1 - startOffset, 12, 0, 0);
    const today = new Date();

    el.calDaysGrid.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 42; i++) {
        const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i, 12, 0, 0);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cal-day';
        if (d.getMonth() !== state.calMonth) btn.classList.add('other-month');
        if (isSameCalendarDay(d, today)) btn.classList.add('is-today');
        if (isSameCalendarDay(d, state.selectedDate)) btn.classList.add('is-selected');

        const feast = isFeastDay(d);
        const sun = d.getDay() === 0;
        btn.innerHTML = `<span>${d.getDate()}</span>${feast ? '<i class="cal-dot feast"></i>' : (sun ? '<i class="cal-dot sun"></i>' : '')}`;
        btn.addEventListener('click', () => {
            state.selectedDate = d;
            renderSalmoDelDia();
            closeCalModal();
        });
        frag.appendChild(btn);
    }
    el.calDaysGrid.appendChild(frag);
}

function openCalModal() {
    state.calYear = state.selectedDate.getFullYear();
    state.calMonth = state.selectedDate.getMonth();
    renderCalendarModal();
    el.calModal.classList.remove('hidden');
}

function closeCalModal() {
    el.calModal.classList.add('hidden');
}

document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
        closeAdvModal();
        closeCalModal();
    }
});

if (el.btnDatePick) el.btnDatePick.addEventListener('click', openCalModal);
if (el.btnCloseCalX) el.btnCloseCalX.addEventListener('click', closeCalModal);
if (el.btnCloseCal) el.btnCloseCal.addEventListener('click', closeCalModal);
if (el.calModal) {
    el.calModal.addEventListener('click', (ev) => {
        if (ev.target === el.calModal) closeCalModal();
    });
}
if (el.calPrevMonth) {
    el.calPrevMonth.addEventListener('click', () => {
        if (state.calMonth === 0) { state.calMonth = 11; state.calYear--; }
        else state.calMonth--;
        renderCalendarModal();
    });
}
if (el.calNextMonth) {
    el.calNextMonth.addEventListener('click', () => {
        if (state.calMonth === 11) { state.calMonth = 0; state.calYear++; }
        else state.calMonth++;
        renderCalendarModal();
    });
}
if (el.calYearSelect) {
    el.calYearSelect.addEventListener('change', () => {
        state.calYear = Number(el.calYearSelect.value) || state.calYear;
        renderCalendarModal();
    });
}
if (el.calBtnToday) {
    el.calBtnToday.addEventListener('click', () => {
        state.selectedDate = new Date();
        renderSalmoDelDia();
        closeCalModal();
    });
}
if (el.btnDatePrev) {
    el.btnDatePrev.addEventListener('click', () => {
        const d = state.selectedDate;
        state.selectedDate = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12, 0, 0, 0);
        renderSalmoDelDia();
    });
}
if (el.btnDateNext) {
    el.btnDateNext.addEventListener('click', () => {
        const d = state.selectedDate;
        state.selectedDate = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12, 0, 0, 0);
        renderSalmoDelDia();
    });
}
if (el.btnDateToday) {
    el.btnDateToday.addEventListener('click', () => {
        state.selectedDate = new Date();
        renderSalmoDelDia();
    });
}

async function init() {
    renderAdvButton();
    try {
        const res = await fetch(`./data/salmos-db.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error('No se pudo cargar la base de datos de salmos');
        const db = await res.json();
        state.salmos = psalmsByEvent(db.salmos || []);
        state.tiempos = db.tiempos || [];
        state.ciclos = db.ciclos || [];
        renderSalmoDelDia();
        renderCiclosBar();
        renderList();
    } catch (err) {
        el.vacio.textContent = err.message;
        el.vacio.classList.remove('hidden');
    }
}

document.addEventListener('DOMContentLoaded', init);
