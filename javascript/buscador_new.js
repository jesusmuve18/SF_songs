import { selected } from './indice.js';

let escribiendo = false;
let barra_busqueda = null;
const visible = 'visible-list-item';
const oculto = 'hidden';
const mensaje_vacio = 'No se han encontrado resultados';

let lyricsMap = null;
let lyricsCache = new Map(); // base -> { rawLines, norm, words }
let itemMetaCache = new WeakMap(); // li -> { base, href, title, author, titleNorm, titleWords, authorNorm, authorWords, combinedNorm, combinedWords }

function normalizeText(str) {
    return (str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// Damerau-Levenshtein distance with early cutoff
function boundedEditDistance(a, b, maxDist) {
    const la = a.length;
    const lb = b.length;
    if (Math.abs(la - lb) > maxDist) return maxDist + 1;
    if (a === b) return 0;
    if (maxDist === 0) return 1;

    let prevPrev = new Array(lb + 1);
    let prev = new Array(lb + 1);
    let curr = new Array(lb + 1);

    for (let j = 0; j <= lb; j++) prev[j] = j;

    for (let i = 1; i <= la; i++) {
        curr[0] = i;
        let rowMin = curr[0];
        const ca = a.charCodeAt(i - 1);

        for (let j = 1; j <= lb; j++) {
            const cb = b.charCodeAt(j - 1);
            const cost = ca === cb ? 0 : 1;
            let val = Math.min(
                prev[j] + 1,
                curr[j - 1] + 1,
                prev[j - 1] + cost
            );
            if (
                i > 1 &&
                j > 1 &&
                ca === b.charCodeAt(j - 2) &&
                a.charCodeAt(i - 2) === cb
            ) {
                val = Math.min(val, prevPrev[j - 2] + 1);
            }
            curr[j] = val;
            if (val < rowMin) rowMin = val;
        }

        if (rowMin > maxDist) return maxDist + 1;

        const tmp = prevPrev;
        prevPrev = prev;
        prev = curr;
        curr = tmp;
    }

    return prev[lb];
}

function allowedEdits(tokenLen) {
    if (tokenLen <= 3) return 0;
    if (tokenLen <= 6) return 1;
    return 2;
}

// Returns best edit distance (0 = exact/substring, 1..2 = fuzzy), or -1 if no match
function tokenMatchDistance(token, fullNorm, words, isLastToken) {
    if (!token) return 0;
    if (fullNorm.includes(token)) return 0;

    const maxDist = allowedEdits(token.length);
    if (maxDist === 0) return -1;

    let best = maxDist + 1;
    for (let i = 0; i < words.length; i++) {
        const w = words[i];
        if (w.length < 2) continue;
        const d = boundedEditDistance(token, w, maxDist);
        if (d < best) best = d;
        if (best === 1) return 1;

        if (isLastToken && w.length > token.length) {
            const dp = boundedEditDistance(token, w.slice(0, token.length), maxDist);
            if (dp < best) best = dp;
            if (best === 1) return 1;
        }
    }
    return best <= maxDist ? best : -1;
}

// Returns total edit distance across all tokens, or -1 if any token fails
function matchTokens(tokens, fullNorm, words) {
    if (!fullNorm) return -1;
    let totalDist = 0;
    for (let i = 0; i < tokens.length; i++) {
        const d = tokenMatchDistance(tokens[i], fullNorm, words, i === tokens.length - 1);
        if (d < 0) return -1;
        totalDist += d;
    }
    return totalDist;
}

function getSongBase(href) {
    const file = (href || '').split('/').pop() || '';
    return decodeURIComponent(file.replace(/\.html$/i, ''));
}

function getItemMeta(li) {
    let meta = itemMetaCache.get(li);
    if (meta) return meta;

    const link = li.querySelector('a');
    const href = link ? link.getAttribute('href') || '' : '';
    const numEl = li.querySelector('#list-number');
    const titleEl = li.querySelector('#song-title');
    const authorEl = li.querySelector('#author');
    const number = numEl ? numEl.textContent.trim() : '';
    const title = titleEl ? titleEl.textContent.trim() : '';
    const author = authorEl ? authorEl.textContent.trim() : '';

    const titleNorm = normalizeText(title);
    const authorNorm = normalizeText(author);
    const combinedNorm = normalizeText(`${title} ${author}`);

    meta = {
        base: getSongBase(href),
        href,
        number,
        title,
        author,
        titleNorm,
        titleWords: titleNorm ? titleNorm.split(' ') : [],
        authorNorm,
        authorWords: authorNorm ? authorNorm.split(' ') : [],
        combinedNorm,
        combinedWords: combinedNorm ? combinedNorm.split(' ') : [],
    };
    itemMetaCache.set(li, meta);
    return meta;
}

function getLyricsEntry(base) {
    if (!lyricsMap || !base || !lyricsMap[base]) return null;
    let entry = lyricsCache.get(base);
    if (entry) return entry;

    const raw = lyricsMap[base];
    const rawLines = raw.split('\n');
    const norm = normalizeText(raw);
    const words = Array.from(new Set(norm ? norm.split(' ') : []));

    entry = { rawLines, norm, words };
    lyricsCache.set(base, entry);
    return entry;
}

function findLyricsSnippet(lyricsEntry, queryNorm) {
    if (!lyricsEntry || !lyricsEntry.rawLines.length) return '';

    for (let i = 0; i < lyricsEntry.rawLines.length; i++) {
        const line = lyricsEntry.rawLines[i];
        if (normalizeText(line).includes(queryNorm)) {
            return line;
        }
    }

    // Si la frase cruza un salto de línea, unir dos líneas consecutivas
    for (let i = 0; i < lyricsEntry.rawLines.length - 1; i++) {
        const pair = `${lyricsEntry.rawLines[i]} ${lyricsEntry.rawLines[i + 1]}`;
        if (normalizeText(pair).includes(queryNorm)) {
            return pair;
        }
    }

    return '';
}

function scoreSong(meta, queryNorm, tokens, allowLyricsSearch) {
    // 1. Title matches (highest priority)
    if (meta.titleNorm === queryNorm) {
        return { score: 1000, snippet: '' };
    }
    if (meta.titleNorm.startsWith(queryNorm)) {
        // Prefer exact word boundary at start (e.g. "Santo Dios" over "Santoral") and shorter titles
        const nextChar = meta.titleNorm.charAt(queryNorm.length);
        const wordBonus = nextChar === ' ' ? 40 : 0;
        const lenPenalty = Math.min(30, meta.titleNorm.length * 0.5);
        return { score: 860 + wordBonus - lenPenalty, snippet: '' };
    }
    if (meta.titleWords.includes(queryNorm)) {
        const lenPenalty = Math.min(30, meta.titleNorm.length * 0.5);
        return { score: 780 - lenPenalty, snippet: '' };
    }
    if (meta.titleNorm.includes(queryNorm)) {
        const lenPenalty = Math.min(30, meta.titleNorm.length * 0.5);
        return { score: 720 - lenPenalty, snippet: '' };
    }

    const titleDist = matchTokens(tokens, meta.titleNorm, meta.titleWords);
    if (titleDist === 0) {
        const lenPenalty = Math.min(30, meta.titleNorm.length * 0.5);
        return { score: 650 - lenPenalty, snippet: '' };
    }
    if (titleDist > 0) {
        return { score: 540 - titleDist * 40, snippet: '' };
    }

    // 2. Author / Title+Author matches
    if (meta.authorNorm === queryNorm) {
        return { score: 480, snippet: '' };
    }
    if (meta.authorNorm.includes(queryNorm)) {
        return { score: 440, snippet: '' };
    }
    const combinedDist = matchTokens(tokens, meta.combinedNorm, meta.combinedWords);
    if (combinedDist === 0) {
        return { score: 400, snippet: '' };
    }
    if (combinedDist > 0) {
        return { score: 340 - combinedDist * 30, snippet: '' };
    }

    // 3. Lyrics matches (exact phrase only, ignoring accents, punctuation and case)
    if (allowLyricsSearch) {
        const lyricsEntry = getLyricsEntry(meta.base);
        if (lyricsEntry && lyricsEntry.norm.includes(queryNorm)) {
            const snippet = findLyricsSnippet(lyricsEntry, queryNorm);
            return { score: 220, snippet };
        }
    }

    return null;
}

function getResultsContainer() {
    const indice = document.getElementById('indice');
    if (!indice) return null;
    let container = document.getElementById('resultados-busqueda');
    if (!container) {
        container = document.createElement('div');
        container.id = 'resultados-busqueda';
        container.className = oculto;
        const ol = document.createElement('ol');
        container.appendChild(ol);
        indice.appendChild(container);
    }
    return container;
}

function renderRankedResults(matches) {
    const container = getResultsContainer();
    if (!container) return;

    const ol = container.querySelector('ol');
    ol.innerHTML = '';

    if (matches.length === 0) {
        container.classList.add(oculto);
        return;
    }

    const frag = document.createDocumentFragment();
    matches.forEach((m) => {
        const li = document.createElement('li');
        li.className = visible;

        const numSpan = document.createElement('span');
        numSpan.id = 'list-number';
        numSpan.textContent = m.meta.number;

        const a = document.createElement('a');
        a.href = m.meta.href;

        const titleSpan = document.createElement('span');
        titleSpan.id = 'song-title';
        titleSpan.textContent = m.meta.title;
        a.appendChild(titleSpan);

        const authorSpan = document.createElement('span');
        authorSpan.id = 'author';
        authorSpan.textContent = m.meta.author;
        a.appendChild(authorSpan);

        if (m.snippet) {
            const snippetSpan = document.createElement('span');
            snippetSpan.className = 'lyrics-match';
            snippetSpan.textContent = `«${m.snippet}»`;
            a.appendChild(snippetSpan);
        }

        li.appendChild(numSpan);
        li.appendChild(a);
        li.addEventListener('click', () => {
            window.open(a.href, '_self');
        });
        frag.appendChild(li);
    });

    ol.appendChild(frag);
    container.classList.remove(oculto);
}

async function loadLyricsIndex() {
    if (!document.getElementById('indice')) return;
    try {
        const response = await fetch(`./songs/0-lyrics.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) return;
        lyricsMap = await response.json();
        lyricsCache.clear();
        if (barra_busqueda && barra_busqueda.value.trim() !== '') {
            busqueda(barra_busqueda.value);
        }
    } catch {
        // Si no existe 0-lyrics.json, la búsqueda sigue funcionando por título y autor
    }
}

window.addEventListener('load', function () {
    barra_busqueda = document.querySelector('#buscador');
    loadLyricsIndex();
});

export function busqueda(w) {
    const enlaces = document.querySelector('#enlaces');
    const queryRaw = (w || '').trim();
    const queryNorm = normalizeText(queryRaw);
    const indexSections = document.querySelectorAll('.seccion-indice');
    const resultsContainer = getResultsContainer();

    // Sin texto de búsqueda: restaurar vista normal por secciones
    if (!queryNorm) {
        if (enlaces) enlaces.classList.remove(oculto);
        if (resultsContainer) resultsContainer.classList.add(oculto);

        indexSections.forEach((sec) => {
            const showSec = !selected || selected.innerHTML === sec.id || selected.innerHTML === 'Todas';
            if (showSec) {
                sec.classList.remove(oculto);
            } else {
                sec.classList.add(oculto);
            }
            sec.querySelectorAll('li').forEach((li) => {
                li.classList.remove(oculto);
                li.classList.add(visible);
            });
        });

        comprobarVacio();
        return;
    }

    // Con texto de búsqueda: ocultar secciones y mostrar resultados ordenados por relevancia
    if (enlaces) enlaces.classList.add(oculto);

    const tokens = queryNorm.split(' ');
    const allowLyricsSearch = queryNorm.length >= 3;
    const matches = [];

    indexSections.forEach((sec) => {
        const secAllowed = !selected || selected.innerHTML === sec.id || selected.innerHTML === 'Todas';
        sec.classList.add(oculto);
        if (!secAllowed) return;

        sec.querySelectorAll('li').forEach((li) => {
            const meta = getItemMeta(li);
            const res = scoreSong(meta, queryNorm, tokens, allowLyricsSearch);
            if (res) {
                matches.push({ meta, score: res.score, snippet: res.snippet });
            }
        });
    });

    matches.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.meta.title.localeCompare(b.meta.title, 'es');
    });

    renderRankedResults(matches);

    const indice_vacio = document.getElementById('indice-vacio');
    if (indice_vacio) {
        indice_vacio.innerHTML = matches.length === 0 ? mensaje_vacio : '';
    }
}

export function comprobarVacio() {
    let m = 0;
    const indice_vacio = document.getElementById('indice-vacio');
    if (!indice_vacio) return;

    const indexSections = document.querySelectorAll('.seccion-indice');

    indexSections.forEach((sec) => {
        if (!sec.classList.contains(oculto)) {
            let n = 0;
            const listItems = sec.querySelectorAll('li');
            listItems.forEach((li) => {
                if (!li.classList.contains(oculto)) {
                    n++;
                }
            });

            if (n !== 0) {
                m++;
            } else {
                sec.classList.add(oculto);
            }
        }
    });

    if (m === 0) {
        indice_vacio.innerHTML = mensaje_vacio;
    } else {
        indice_vacio.innerHTML = '';
    }
}

document.addEventListener('input', (e) => {
    if (e.target.matches('#buscador')) {
        escribiendo = true;
        busqueda(e.target.value);
    }
});

document.addEventListener('keyup', (e) => {
    if (e.target.matches('#buscador')) {
        if (e.key === 'Enter') {
            e.target.blur();
            escribiendo = false;
        }
    }
});

let primera_vez = true;

document.addEventListener('click', () => {
    if (primera_vez && barra_busqueda) {
        barra_busqueda.addEventListener('click', function () {
            if (!escribiendo) {
                barra_busqueda.select();
            }
        });
        primera_vez = false;
    }
});
