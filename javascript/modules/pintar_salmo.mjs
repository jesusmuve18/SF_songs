/** Pinta un salmo en la página. Lo usa salmo.html al abrirse y sesion_en_curso.mjs al pasar de una canción a otra. */
import { cancion } from './cancion.mjs';
import { applySession, withoutSaving } from './sesion_en_curso.mjs';

let currentSalmo = null;
let lastMeasuredCols = 0;

function escapeHtml(s) {
    return String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function measureMaxCols(container) {
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;font-family:inherit;font-size:inherit;';
    probe.textContent = '0123456789';
    container.appendChild(probe);
    const charW = probe.getBoundingClientRect().width / 10 || 8.5;
    container.removeChild(probe);
    const availW = container.clientWidth || (window.innerWidth - 40);
    return Math.max(26, Math.floor((availW - 4) / charW));
}

function renderChordChunkHtml(chords) {
    let out = '';
    let cursor = 0;
    for (const ch of chords) {
        const pad = Math.max(cursor === 0 ? ch.pos : 1, ch.pos - cursor);
        out += ' '.repeat(pad);
        cursor += pad;

        const lead = ch.lead ? `<span class="chord-paren">${escapeHtml(ch.lead)}</span>` : '';
        const trail = ch.trail ? `<span class="chord-paren">${escapeHtml(ch.trail)}</span>` : '';
        if (ch.kind === 'slash') {
            out += `${lead}<b>${escapeHtml(ch.a1)}</b><b>${escapeHtml(ch.a2)}</b>${trail}`;
        } else if (ch.kind === 'chord') {
            out += `${lead}<b>${escapeHtml(ch.a)}</b>${trail}`;
        } else {
            out += `<b id="reserved">${escapeHtml(ch.raw || '')}</b>`;
        }
        cursor += ch.len || 3;
    }
    return out;
}

/**
 * Parte un par (acordes con posición, texto de versículo) en líneas de <= maxCols
 * cortando siempre por límites de palabra y conservando cada acorde sobre su sílaba.
 */
function wrapPairToHtmlLines(pair, maxCols) {
    if (pair.blank) return [''];
    if (typeof pair.toneChange === 'number') {
        return [`<span class="cambio-tono" data-delta="${pair.toneChange}"></span>`];
    }

    const text = String(pair.t || '');
    const chords = Array.isArray(pair.c) ? pair.c : [];

    // Línea solo de acordes sin texto
    if (!text.trim()) {
        return chords.length ? [renderChordChunkHtml(chords)] : [''];
    }

    const maxChordEnd = chords.reduce((m, c) => Math.max(m, c.pos + (c.len || 3)), 0);
    const totalLen = Math.max(text.length, maxChordEnd);

    if (totalLen <= maxCols) {
        const res = [];
        if (chords.length) res.push(renderChordChunkHtml(chords));
        res.push(escapeHtml(text));
        return res;
    }

    // Trocear por palabras respetando maxCols
    const chunks = [];
    let start = 0;
    while (start < text.length) {
        if (text.length - start <= maxCols) {
            chunks.push({ start, end: text.length });
            break;
        }
        let cut = text.lastIndexOf(' ', start + maxCols);
        if (cut <= start + 8) {
            cut = start + maxCols;
        }
        chunks.push({ start, end: cut });
        start = cut;
        while (start < text.length && text[start] === ' ') start++;
    }

    const out = [];
    chunks.forEach((ck, idx) => {
        const isLast = idx === chunks.length - 1;
        const nextStart = !isLast ? chunks[idx + 1].start : Infinity;
        const segChords = chords
            .filter((c) => c.pos >= ck.start && (isLast ? true : c.pos < nextStart))
            .map((c) => ({ ...c, pos: Math.max(0, c.pos - ck.start) }));
        if (segChords.length) {
            out.push(renderChordChunkHtml(segChords));
        }
        out.push(escapeHtml(text.slice(ck.start, ck.end)));
    });
    return out;
}

function renderPairsBlock(pairs, maxCols) {
    const lines = [];
    for (const p of (pairs || [])) {
        lines.push(...wrapPairToHtmlLines(p, maxCols));
    }
    return lines.join('\n');
}

function hideSongLoader() {
    const cuerpo = document.getElementById('cuerpo');
    const loader = document.getElementById('song-loader');
    if (cuerpo) cuerpo.classList.remove('is-loading');
    if (loader) loader.classList.add('hidden');
}

function renderSalmo(salmo, preserveAdjustments = false) {
    hideSongLoader();
    currentSalmo = salmo;
    document.title = `Salmo ${salmo.numero || ''} — ${salmo.titulo} — Grupo San Francisco`;

    const titleEl = document.getElementById('title');
    const artistEl = document.getElementById('artist');
    const toneEl = document.getElementById('original-tone');
    const infoEl = document.getElementById('info');
    const bodyEl = document.getElementById('song-body');

    if (titleEl) titleEl.textContent = salmo.titulo;
    if (artistEl) {
        artistEl.textContent = `Salmo ${salmo.numero || '—'} · ${salmo.tiempo} · ${salmo.dia} · Ciclo ${salmo.ciclo}`;
    }

    if (infoEl) {
        infoEl.classList.toggle('hidden', !salmo.hasChords);
    }
    document.getElementById('ajuste-version')?.classList.add('hidden'); // los salmos solo tienen una

    const prevTone = preserveAdjustments ? cancion.getTone() : null;
    const prevCapo = preserveAdjustments ? cancion.getCapo() : null;

    if (toneEl) {
        toneEl.removeAttribute('acorde');
        toneEl.innerHTML = salmo.tone || '';
    }

    if (bodyEl) {
        const maxCols = measureMaxCols(bodyEl);
        lastMeasuredCols = maxCols;
        const salmodiaHtml = renderPairsBlock(salmo.salmodiaPairs, maxCols);
        const salmoHtml = renderPairsBlock(salmo.salmoPairs, maxCols);

        let html = '';
        if (salmodiaHtml.trim()) {
            html += `<div class="bloque-fijo bloque-estribillo">${salmodiaHtml}</div>\n`;
        }
        html += salmoHtml;
        if (salmo.capo && salmo.capo > 0) {
            html += `<span id="cejilla-original">${salmo.capo}</span>`;
        }
        bodyEl.innerHTML = html;
    }

    cancion.setChordVariants({});
    withoutSaving(() => {
        cancion.initialize();
        if (preserveAdjustments && prevTone !== null && prevCapo !== null) {
            cancion.setCapo(prevCapo);
            cancion.setTone(prevTone);
        }
    });
    if (!preserveAdjustments) applySession({ capo: salmo.capo || 0, version: 'full', getVersion: () => 'full', setVersion() {} });
}

function renderMessage(title, text = '') {
    hideSongLoader();
    currentSalmo = null;
    document.title = 'Grupo San Francisco';
    document.getElementById('title').textContent = title;
    document.getElementById('artist').textContent = '';
    document.getElementById('info').classList.add('hidden');
    document.getElementById('song-body').textContent = text;
}

let dbPromise = null;

function getSalmosDb() {
    dbPromise ??= fetch(`./data/salmos-db.json?t=${Date.now()}`, { cache: 'no-store' }).then((res) => {
        if (!res.ok) throw new Error('No se pudo cargar la base de datos de salmos');
        return res.json();
    }).catch((err) => {
        dbPromise = null; // para poder intentarlo otra vez
        throw err;
    });
    return dbPromise;
}

/** Deja listo el salmo y devuelve la función que lo pinta, para hacerlo todo de una vez. */
export async function prepare(id) {
    try {
        const found = ((await getSalmosDb()).salmos || []).find((s) => s.id === id);
        return () => {
            if (found) renderSalmo(found);
            else renderMessage('Salmo no encontrado', `No se ha encontrado ningún salmo con identificador "${id}".`);
        };
    } catch (err) {
        return () => renderMessage('Error al cargar el salmo', err.message);
    }
}

const urlId = () => new URLSearchParams(window.location.search).get('id');

/** El salmo de la dirección, al abrir la página. */
export async function openFromUrl() {
    const id = urlId();
    if (!id) {
        renderMessage('Salmo no especificado');
        return;
    }
    const paint = await prepare(id);
    if (urlId() === id) paint(); // si no, ya se ha pasado a otra de la sesión
}

document.addEventListener('sf-cancion', () => { currentSalmo = null; }); // se va a pintar otra cosa

let resizeTimer = null;
window.addEventListener('resize', () => {
    if (!currentSalmo) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
        const bodyEl = document.getElementById('song-body');
        if (!bodyEl) return;
        const nextCols = measureMaxCols(bodyEl);
        if (Math.abs(nextCols - lastMeasuredCols) >= 2) {
            renderSalmo(currentSalmo, true);
        }
    }, 120);
});
