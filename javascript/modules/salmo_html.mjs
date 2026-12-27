/** Un salmo de salmos-db.json convertido en HTML: lo usan la web (pintar_salmo.mjs) y la vista previa del panel (server.js). */
import { escapeHtml } from './textos.mjs';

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

/** Lo que va en #song-body. maxCols: caracteres que caben en una línea. */
export function psalmBodyHtml(salmo, maxCols) {
    const salmodia = renderPairsBlock(salmo.salmodiaPairs, maxCols);
    return (salmodia.trim() ? `<div class="bloque-fijo bloque-estribillo">${salmodia}</div>\n` : '')
        + renderPairsBlock(salmo.salmoPairs, maxCols)
        + (salmo.capo > 0 ? `<span id="cejilla-original">${salmo.capo}</span>` : '');
}
