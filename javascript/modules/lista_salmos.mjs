/**
 * La lista de salmos, por tiempos litúrgicos: la de la página Salmos y la que añade salmos a una sesión.
 */
import { cyclesLabel, psalmsByEvent } from './celebraciones.mjs';
import { findSalmosForCelebration, getCelebrationForDate } from './liturgia.mjs';
import { plain } from './textos.mjs';

export const psalmHref = ({ id }) => `./salmo.html?id=${encodeURIComponent(id)}`;

/** { salmos, tiempos, ciclos }, con un salmo por cada día y ciclo. */
export async function loadPsalms() {
    const res = await fetch(`./data/salmos-db.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error('No se pudo cargar la base de datos de salmos');
    const db = await res.json();
    return { salmos: psalmsByEvent(db.salmos || []), tiempos: db.tiempos || [], ciclos: db.ciclos || [] };
}

/** ¿Sale este salmo al buscar `search`, en el ciclo elegido ('all' = todos)? */
export function matchesPsalm(psalm, search, cycle = 'all') {
    const [{ tiempo, dia, ciclos }] = psalm.celebraciones;
    if (cycle !== 'all' && !ciclos.includes(cycle)) return false;
    const q = plain(search.trim());
    return !q || [psalm.titulo, dia, tiempo, `salmo ${psalm.numero}`, psalm.lyrics].some((text) => plain(text).includes(q));
}

/** Las pastillas para elegir ciclo. */
export function paintCycles(bar, cycles, selected, onChange) {
    bar.replaceChildren(...['all', ...cycles].map((cycle) => {
        const a = document.createElement('a');
        a.href = '#';
        a.className = cycle === selected ? 'selected' : 'not-selected';
        a.textContent = cycle === 'all' ? 'Todos' : `Ciclo ${cycle}`;
        a.addEventListener('click', (ev) => {
            ev.preventDefault();
            onChange(cycle);
        });
        return a;
    }));
}

function span(props, ...content) {
    const el = Object.assign(document.createElement('span'), props);
    el.append(...content);
    return el;
}

function createItem(psalm, q, cycle, onSelect) {
    const [{ dia, ciclos }] = psalm.celebraciones;
    const a = document.createElement('a');
    a.href = psalmHref(psalm);
    const when = span({ id: 'author' }, cycle === 'all' ? `${dia} · ${cyclesLabel(ciclos)}` : dia);
    if (!psalm.hasChords) when.append(span({ className: 'salmo-inline-tag' }, 'Solo letra'));
    a.append(span({ id: 'song-title' }, psalm.titulo), when);

    // Si lo buscado solo está en la letra, el verso en el que está
    const isInLyrics = q && ![psalm.titulo, dia, psalm.numero].some((text) => plain(text).includes(q));
    const verse = isInLyrics && String(psalm.lyrics || '').split('\n').find((line) => plain(line).includes(q));
    if (verse) a.append(span({ className: 'lyrics-match' }, `«${verse.trim()}»`));

    const li = document.createElement('li');
    li.className = 'visible-list-item';
    li.append(span({ id: 'list-number' }, psalm.numero || '—'), a);
    li.addEventListener('click', (ev) => {
        if (onSelect) {
            ev.preventDefault();
            onSelect(psalm);
        } else if (!ev.target.closest('a')) {
            window.location.href = a.href;
        }
    });
    return li;
}

/** Pinta los salmos, que vienen en orden litúrgico, con el nombre de cada tiempo. Sin `onSelect`, al pulsar uno se abre. */
export function paintPsalms(host, psalms, { search = '', cycle = 'all', onSelect = null } = {}) {
    const q = plain(search.trim());
    const frag = document.createDocumentFragment();
    let season = null;
    let ol = null;
    for (const psalm of psalms) {
        const [{ tiempo }] = psalm.celebraciones;
        if (tiempo !== season) {
            season = tiempo;
            ol = document.createElement('ol');
            frag.append(Object.assign(document.createElement('h2'), { textContent: season }), ol);
        }
        ol.append(createItem(psalm, q, cycle, onSelect));
    }
    host.replaceChildren(frag);
}

/**
 * Rellena la tarjeta con el salmo de una celebración, la que da getCelebrationForDate(). `parts` son sus elementos.
 * Devuelve si hay salmo. Sin `onSelect`, al pulsarlo se abre.
 */
export function paintDayPsalm({ badge, link, num, meta, title, sub, alts }, { celebration, targetDate, badge: when }, psalms, onSelect = null) {
    const { primary, alternatives } = findSalmosForCelebration(psalms, celebration);
    const day = targetDate.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    const goesTo = (a, psalm) => {
        a.href = psalmHref(psalm);
        if (onSelect) {
            a.onclick = (ev) => {
                ev.preventDefault();
                onSelect(psalm);
            };
        }
    };

    if (primary) goesTo(link, primary);
    else link.removeAttribute('href');
    badge.textContent = when;
    num.textContent = primary ? primary.numero || 'Sal' : '—';
    meta.textContent = `${celebration.tiempo} · ${celebration.dia} · Ciclo ${celebration.ciclo}`;
    title.textContent = primary ? primary.titulo : 'No hay salmo registrado para esta celebración';
    sub.textContent = `${day.charAt(0).toUpperCase()}${day.slice(1)}${primary && !primary.hasChords ? ' · Solo letra' : ''}`;

    alts.classList.toggle('hidden', alternatives.length === 0);
    alts.replaceChildren(...alternatives.map((psalm) => {
        const [{ dia, ciclos }] = psalm.celebraciones;
        const a = Object.assign(document.createElement('a'), { className: 'salmo-alt-link', textContent: `Alt: Salmo ${psalm.numero} · ${dia} (${ciclos.join(', ')})` });
        goesTo(a, psalm);
        return a;
    }));
    return Boolean(primary);
}

/** La tarjeta con el salmo de hoy o de la próxima celebración, o null si no lo hay. */
function createDayCard(psalms, onSelect) {
    const info = getCelebrationForDate();
    if (!info?.celebration) return null;
    const card = document.createElement('section');
    card.className = 'salmo-hoy-card';
    card.innerHTML = `<div class="salmo-hoy-top"><span class="salmo-hoy-badge"></span></div>
        <a class="salmo-hoy-main">
            <div class="salmo-num-box"></div>
            <div class="salmo-hoy-text"><div class="salmo-hoy-meta"></div><div class="salmo-hoy-titulo"></div><div class="salmo-hoy-sub"></div></div>
        </a>
        <div class="salmo-hoy-alts"></div>`;
    const [badge, link, num, meta, title, sub, alts] = ['badge', 'main', 'num', 'meta', 'titulo', 'sub', 'alts']
        .map((name) => card.querySelector(name === 'num' ? '.salmo-num-box' : `.salmo-hoy-${name}`));
    return paintDayPsalm({ badge, link, num, meta, title, sub, alts }, info, psalms, onSelect) ? card : null;
}

/** Buscador de salmos para elegir uno, como mountSongBrowser() de search_engine.js con las canciones. */
export async function mountPsalmBrowser({ container, searchInput, onSelect }) {
    const bar = Object.assign(document.createElement('div'), { id: 'enlaces' });
    const list = document.createElement('div');
    container.replaceChildren(bar, list);
    const showMessage = (text) => list.replaceChildren(Object.assign(document.createElement('p'), { className: 'browser-empty', textContent: text }));

    try {
        const { salmos, ciclos } = await loadPsalms();
        const dayCard = createDayCard(salmos, onSelect);
        if (dayCard) container.prepend(dayCard);
        let cycle = 'all';
        const paint = () => {
            const search = searchInput.value;
            dayCard?.classList.toggle('hidden', search.trim() !== ''); // al buscar, solo los resultados
            const found = salmos.filter((psalm) => matchesPsalm(psalm, search, cycle));
            if (found.length > 0) paintPsalms(list, found, { search, cycle, onSelect });
            else showMessage('No se han encontrado resultados');
        };
        const chooseCycle = (next) => {
            cycle = next;
            paintCycles(bar, ciclos, cycle, chooseCycle);
            paint();
        };
        searchInput.addEventListener('input', paint);
        searchInput.addEventListener('keyup', (ev) => { if (ev.key === 'Enter') searchInput.blur(); });
        chooseCycle('all');
    } catch (err) {
        showMessage(`Error al cargar los salmos: ${err.message}`);
    }
}
