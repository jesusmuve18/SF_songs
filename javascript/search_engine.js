import { getDb, getCachedDbSync } from './db_client.js';

export function normalizeText(str) {
    return (str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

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
            let val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
            if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === cb) {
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

function prepareSongIndex(song) {
    if (song._idx) return song._idx;
    const titleNorm = normalizeText(song.title);
    const authorNorm = normalizeText(song.author);
    const combinedNorm = normalizeText(`${song.title} ${song.author}`);
    const tagsNorm = (song.tags || []).map(normalizeText);
    const rawLines = (song.lyrics || '').split('\n');
    const lyricsNorm = normalizeText(song.lyrics || '');

    song._idx = {
        titleNorm,
        titleWords: titleNorm ? titleNorm.split(' ') : [],
        authorNorm,
        combinedNorm,
        combinedWords: combinedNorm ? combinedNorm.split(' ') : [],
        tagsNorm,
        rawLines,
        lyricsNorm,
    };
    return song._idx;
}

function findLyricsSnippet(idx, queryNorm) {
    for (let i = 0; i < idx.rawLines.length; i++) {
        const line = idx.rawLines[i];
        if (normalizeText(line).includes(queryNorm)) return line;
    }
    for (let i = 0; i < idx.rawLines.length - 1; i++) {
        const pair = `${idx.rawLines[i]} ${idx.rawLines[i + 1]}`;
        if (normalizeText(pair).includes(queryNorm)) return pair;
    }
    return '';
}

function scoreSong(song, queryNorm, tokens, allowLyricsSearch) {
    const idx = prepareSongIndex(song);

    if (idx.titleNorm === queryNorm) return { score: 1000, snippet: '' };
    if (idx.titleNorm.startsWith(queryNorm)) {
        const wordBonus = idx.titleNorm.charAt(queryNorm.length) === ' ' ? 40 : 0;
        return { score: 860 + wordBonus - Math.min(30, idx.titleNorm.length * 0.5), snippet: '' };
    }
    if (idx.titleWords.includes(queryNorm)) {
        return { score: 780 - Math.min(30, idx.titleNorm.length * 0.5), snippet: '' };
    }
    if (idx.titleNorm.includes(queryNorm)) {
        return { score: 720 - Math.min(30, idx.titleNorm.length * 0.5), snippet: '' };
    }

    const titleDist = matchTokens(tokens, idx.titleNorm, idx.titleWords);
    if (titleDist === 0) return { score: 650 - Math.min(30, idx.titleNorm.length * 0.5), snippet: '' };
    if (titleDist > 0) return { score: 540 - titleDist * 40, snippet: '' };

    if (idx.authorNorm === queryNorm) return { score: 480, snippet: '' };
    if (idx.authorNorm.includes(queryNorm)) return { score: 440, snippet: '' };

    const combinedDist = matchTokens(tokens, idx.combinedNorm, idx.combinedWords);
    if (combinedDist === 0) return { score: 400, snippet: '' };
    if (combinedDist > 0) return { score: 340 - combinedDist * 30, snippet: '' };

    if (idx.tagsNorm.some((t) => t === queryNorm || t.includes(queryNorm))) {
        return { score: 310, snippet: '' };
    }

    if (allowLyricsSearch && idx.lyricsNorm.includes(queryNorm)) {
        return { score: 220, snippet: findLyricsSnippet(idx, queryNorm) };
    }

    return null;
}

export function songHref(song) {
    return `./cancion.html?id=${encodeURIComponent(song.id)}`;
}

/**
 * Monta un buscador y navegador de canciones reutilizable (para Índice, Añadir a Sesión, etc.).
 * Mantiene SIEMPRE visible el selector de secciones (y etiquetas si existen) incluso durante la búsqueda.
 */
export async function mountSongBrowser({
    container,
    searchInput,
    emptyEl = null,
    onSelectSong = null,
    initialQuery = '',
}) {
    if (!container) return null;

    const state = {
        db: null,
        selectedSection: 'Todas', // 'Todas' o section.id
        selectedTags: new Set(),  // filtro acumulativo (AND) aplicado
        draftTags: new Set(),     // selección temporal dentro del modal
        modalOpen: false,
        query: initialQuery || '',
    };

    const sectionBar = document.createElement('div');
    sectionBar.id = 'enlaces';

    const toggleTagsBtn = document.createElement('button');
    toggleTagsBtn.type = 'button';
    toggleTagsBtn.className = 'adv-icon-btn';
    toggleTagsBtn.title = 'Filtrar por etiquetas';
    toggleTagsBtn.setAttribute('aria-label', 'Filtrar por etiquetas');

    // Colocar el botón de filtros justo a la derecha de la barra de búsqueda
    const searchWrap = searchInput ? searchInput.closest('.search-pill-wrap') : null;
    if (searchWrap && searchWrap.parentNode) {
        let searchRow = searchWrap.parentNode.classList.contains('search-row') ? searchWrap.parentNode : null;
        if (!searchRow) {
            searchRow = document.createElement('div');
            searchRow.className = 'search-row';
            searchWrap.parentNode.insertBefore(searchRow, searchWrap);
            searchRow.appendChild(searchWrap);
        }
        const prevBtn = searchRow.querySelector('.adv-icon-btn');
        if (prevBtn) prevBtn.remove();
        searchRow.appendChild(toggleTagsBtn);
    }

    // Ventana emergente (modal) de filtrado por etiquetas
    const existingModal = document.getElementById('adv-tags-modal');
    if (existingModal) existingModal.remove();

    const modalBackdrop = document.createElement('div');
    modalBackdrop.id = 'adv-tags-modal';
    modalBackdrop.className = 'adv-modal-backdrop hidden';
    modalBackdrop.setAttribute('role', 'dialog');
    modalBackdrop.setAttribute('aria-modal', 'true');
    modalBackdrop.innerHTML = `
        <div class="adv-modal">
            <div class="adv-modal-header">
                <h3>Filtrar por etiquetas</h3>
                <button type="button" class="adv-modal-close" aria-label="Cerrar">&times;</button>
            </div>
            <div class="adv-modal-body">
                <p class="adv-modal-hint">Selecciona una o varias etiquetas (se mostrarán las canciones que tengan todas las marcadas).</p>
                <div class="tag-filter-bar"></div>
            </div>
            <div class="adv-modal-footer">
                <button type="button" class="adv-btn-clear">Limpiar</button>
                <button type="button" class="adv-btn-apply">Aplicar</button>
            </div>
        </div>
    `;
    document.body.appendChild(modalBackdrop);

    const tagBar = modalBackdrop.querySelector('.tag-filter-bar');
    const closeModalBtn = modalBackdrop.querySelector('.adv-modal-close');
    const clearModalBtn = modalBackdrop.querySelector('.adv-btn-clear');
    const applyModalBtn = modalBackdrop.querySelector('.adv-btn-apply');

    const listHost = document.createElement('div');
    listHost.className = 'song-browser-list';

    container.innerHTML = '';
    container.appendChild(sectionBar);
    container.appendChild(listHost);

    function openTagsModal() {
        state.draftTags = new Set(state.selectedTags);
        state.modalOpen = true;
        renderTagBar();
        modalBackdrop.classList.remove('hidden');
    }

    function closeTagsModal() {
        state.modalOpen = false;
        modalBackdrop.classList.add('hidden');
    }

    toggleTagsBtn.addEventListener('click', openTagsModal);
    closeModalBtn.addEventListener('click', closeTagsModal);
    modalBackdrop.addEventListener('click', (e) => {
        if (e.target === modalBackdrop) closeTagsModal();
    });

    clearModalBtn.addEventListener('click', () => {
        state.draftTags.clear();
        state.selectedTags.clear();
        renderTagBar();
        renderList();
        closeTagsModal();
    });

    applyModalBtn.addEventListener('click', () => {
        state.selectedTags = new Set(state.draftTags);
        renderTagBar();
        renderList();
        closeTagsModal();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && state.modalOpen) closeTagsModal();
    });

    function createSongLi(song, snippet = '') {
        const li = document.createElement('li');
        li.className = 'visible-list-item';

        const numSpan = document.createElement('span');
        numSpan.id = 'list-number';
        numSpan.textContent = String(song.number);

        const a = document.createElement('a');
        a.href = songHref(song);

        const titleSpan = document.createElement('span');
        titleSpan.id = 'song-title';
        titleSpan.textContent = song.title;
        a.appendChild(titleSpan);

        const authorSpan = document.createElement('span');
        authorSpan.id = 'author';
        authorSpan.textContent = song.author || '';
        a.appendChild(authorSpan);

        if (snippet) {
            const snippetSpan = document.createElement('span');
            snippetSpan.className = 'lyrics-match';
            snippetSpan.textContent = `«${snippet}»`;
            a.appendChild(snippetSpan);
        }

        li.appendChild(numSpan);
        li.appendChild(a);

        li.addEventListener('click', (ev) => {
            if (onSelectSong) {
                ev.preventDefault();
                onSelectSong(song);
            } else if (!ev.target.closest('a')) {
                window.location.href = a.href;
            }
        });

        return li;
    }

    function renderSectionBar() {
        if (!state.db) return;
        sectionBar.innerHTML = '';

        const allBtn = document.createElement('a');
        allBtn.textContent = 'Todas';
        allBtn.className = state.selectedSection === 'Todas' ? 'selected' : 'not-selected';
        allBtn.addEventListener('click', (e) => {
            e.preventDefault();
            state.selectedSection = 'Todas';
            renderSectionBar();
            renderList();
        });
        sectionBar.appendChild(allBtn);

        for (const sec of state.db.sections) {
            const a = document.createElement('a');
            a.href = `#${sec.name}`;
            a.textContent = sec.name;
            a.className = state.selectedSection === sec.id ? 'selected' : 'not-selected';
            a.addEventListener('click', (e) => {
                e.preventDefault();
                state.selectedSection = sec.id;
                renderSectionBar();
                renderList();
            });
            sectionBar.appendChild(a);
        }
    }

    function renderTagBar() {
        if (!state.db) return;
        const allTags = Array.from(new Set([
            ...(state.db.defaultTags || []),
            ...(state.db.tags || []),
        ]));

        if (allTags.length === 0) {
            toggleTagsBtn.classList.add('hidden');
            return;
        }
        toggleTagsBtn.classList.remove('hidden');

        const activeCount = state.selectedTags.size;
        toggleTagsBtn.innerHTML = `
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="3" y1="6" x2="5.6" y2="6"/><circle cx="8" cy="6" r="2.4"/><line x1="10.4" y1="6" x2="21" y2="6"/>
                <line x1="3" y1="12" x2="13.6" y2="12"/><circle cx="16" cy="12" r="2.4"/><line x1="18.4" y1="12" x2="21" y2="12"/>
                <line x1="3" y1="18" x2="8.6" y2="18"/><circle cx="11" cy="18" r="2.4"/><line x1="13.4" y1="18" x2="21" y2="18"/>
            </svg>
            ${activeCount > 0 ? `<span class="adv-badge">${activeCount}</span>` : ''}
        `;
        toggleTagsBtn.classList.toggle('active', activeCount > 0);

        if (!state.modalOpen) return;

        tagBar.innerHTML = '';
        for (const tag of allTags) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `tag-pill ${state.draftTags.has(tag) ? 'selected' : ''}`;
            btn.textContent = tag;
            btn.addEventListener('click', () => {
                if (state.draftTags.has(tag)) state.draftTags.delete(tag);
                else state.draftTags.add(tag);
                renderTagBar();
            });
            tagBar.appendChild(btn);
        }
    }

    function renderList() {
        if (!state.db) return;
        const queryNorm = normalizeText(state.query);
        const isSearching = queryNorm.length > 0;
        const requiredTags = Array.from(state.selectedTags);

        listHost.innerHTML = '';

        const pool = state.db.songs.filter((s) => {
            if (s.hidden) return false;
            if (state.selectedSection !== 'Todas' && s.section !== state.selectedSection) return false;
            if (requiredTags.length > 0) {
                const songTags = s.tags || [];
                if (!requiredTags.every((t) => songTags.includes(t))) return false;
            }
            return true;
        });

        // Modo búsqueda: resultados ordenados por relevancia (manteniendo #enlaces visible arriba)
        if (isSearching) {
            const tokens = queryNorm.split(' ');
            const allowLyrics = queryNorm.length >= 3;
            const matches = [];

            for (const song of pool) {
                const res = scoreSong(song, queryNorm, tokens, allowLyrics);
                if (res) matches.push({ song, score: res.score, snippet: res.snippet });
            }

            matches.sort((a, b) => {
                if (b.score !== a.score) return b.score - a.score;
                return a.song.title.localeCompare(b.song.title, 'es');
            });

            if (matches.length === 0) {
                if (emptyEl) emptyEl.textContent = 'No se han encontrado resultados';
                else listHost.innerHTML = '<p class="browser-empty">No se han encontrado resultados</p>';
                return;
            }
            if (emptyEl) emptyEl.textContent = '';

            const ol = document.createElement('ol');
            const frag = document.createDocumentFragment();
            matches.forEach((m) => frag.appendChild(createSongLi(m.song, m.snippet)));
            ol.appendChild(frag);
            listHost.appendChild(ol);
            return;
        }

        // Modo navegación por secciones (sin búsqueda de texto)
        const bySection = new Map();
        for (const song of pool) {
            if (!bySection.has(song.section)) bySection.set(song.section, []);
            bySection.get(song.section).push(song);
        }

        if (pool.length === 0) {
            if (emptyEl) emptyEl.textContent = 'No se han encontrado resultados';
            else listHost.innerHTML = '<p class="browser-empty">No se han encontrado resultados</p>';
            return;
        }
        if (emptyEl) emptyEl.textContent = '';

        const frag = document.createDocumentFragment();
        for (const sec of state.db.sections) {
            const songs = bySection.get(sec.id);
            if (!songs || songs.length === 0) continue;

            const div = document.createElement('div');
            div.id = sec.name;
            div.className = 'seccion-indice';

            const h2 = document.createElement('h2');
            h2.textContent = sec.name;
            div.appendChild(h2);

            const ol = document.createElement('ol');
            songs.forEach((s) => ol.appendChild(createSongLi(s)));
            div.appendChild(ol);

            frag.appendChild(div);
        }
        listHost.appendChild(frag);
    }

    function applyDb(db) {
        state.db = db;
        renderSectionBar();
        renderTagBar();
        renderList();
    }

    if (searchInput) {
        if (state.query) searchInput.value = state.query;
        searchInput.addEventListener('input', () => {
            state.query = searchInput.value;
            renderList();
        });
        searchInput.addEventListener('keyup', (e) => {
            if (e.key === 'Enter') searchInput.blur();
        });
    }

    // Pintado instantáneo desde caché de sesión si existe
    const cached = getCachedDbSync();
    if (cached) applyDb(cached);

    // Carga fresca en segundo plano / primera vez
    try {
        const fresh = await getDb('.');
        if (!cached || fresh.version !== cached.version) {
            applyDb(fresh);
        }
    } catch (err) {
        if (!cached) {
            listHost.innerHTML = `<p class="browser-empty">Error al cargar las canciones: ${err.message}</p>`;
        }
    }

    return {
        setQuery(q) {
            state.query = q || '';
            if (searchInput) searchInput.value = state.query;
            renderList();
        },
    };
}

