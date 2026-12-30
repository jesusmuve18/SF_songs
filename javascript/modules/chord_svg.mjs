/**
 * Motor nativo de renderizado SVG de diagramas de acordes de guitarra (sin LaTeX).
 *
 * Formato de entrada:
 *   notes:   array o cadena de 6 elementos (cuerda 6 grave -> cuerda 1 aguda): 'X' o entero 0..24
 *   fingers: array o cadena de 6 elementos (cuerda 6 grave -> cuerda 1 aguda): 'X' o entero 1..5
 *   barres:  array opcional de cejillas: [{ fret: 1..24, from: 1..6, to: 1..6 }]
 *            (cuerda 1 = Mi aguda derecha, cuerda 6 = Mi grave izquierda)
 */

export function parseSixTokens(input) {
    if (Array.isArray(input)) {
        return input.slice(0, 6).map((v) => String(v ?? 'X').trim().toUpperCase());
    }
    const str = String(input || '').trim();
    if (!str) return ['X', 'X', 'X', 'X', 'X', 'X'];
    const parts = str.includes(' ') || str.includes(',')
        ? str.split(/[\s,]+/).filter(Boolean)
        : str.split('');
    const out = parts.slice(0, 6).map((v) => v.trim().toUpperCase());
    while (out.length < 6) out.push('X');
    return out;
}

export function normalizeNotes(notesInput) {
    return parseSixTokens(notesInput).map((tok) => {
        if (tok === 'X' || tok === '' || tok === '-') return 'X';
        const n = parseInt(tok, 10);
        if (Number.isNaN(n) || n < 0 || n > 24) return 'X';
        return n;
    });
}

export function normalizeFingers(fingersInput) {
    return parseSixTokens(fingersInput).map((tok) => {
        if (tok === 'X' || tok === '' || tok === '-' || tok === '0') return 'X';
        const n = parseInt(tok, 10);
        if (Number.isNaN(n) || n < 1 || n > 5) return 'X';
        return n;
    });
}

export function normalizeBarres(barresInput) {
    if (!Array.isArray(barresInput)) return [];
    const out = [];
    for (const b of barresInput) {
        if (!b) continue;
        const fret = parseInt(b.fret, 10);
        const from = parseInt(b.from, 10);
        const to = parseInt(b.to, 10);
        if (
            Number.isInteger(fret) && fret >= 1 && fret <= 24 &&
            Number.isInteger(from) && from >= 1 && from <= 6 &&
            Number.isInteger(to) && to >= 1 && to <= 6 &&
            from !== to
        ) {
            out.push({ fret, from: Math.min(from, to), to: Math.max(from, to) });
        }
    }
    return out;
}

/** Las posiciones de un acorde, con la que sale por defecto en primer lugar. */
export const primaryFirst = (diagrams) => [...(diagrams || [])].sort((a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)));

/**
 * Valida coherencia entre notas, dedos y cejillas.
 * Devuelve array de mensajes de error (vacío si es válido).
 */
export function validateChordDiagram({ notes, fingers, barres = [] }) {
    const errors = [];
    const nArr = parseSixTokens(notes);
    const fArr = parseSixTokens(fingers);

    if (nArr.length !== 6) errors.push('Notes debe tener exactamente 6 elementos.');
    if (fArr.length !== 6) errors.push('Fingers debe tener exactamente 6 elementos.');

    const normN = [];
    const normF = [];

    for (let i = 0; i < 6; i++) {
        const nt = nArr[i];
        if (nt === 'X') {
            normN.push('X');
        } else if (/^\d+$/.test(nt) && Number(nt) >= 0 && Number(nt) <= 24) {
            normN.push(Number(nt));
        } else {
            errors.push(`Cuerda ${6 - i}: nota inválida "${nt}" (usa X o 0..24).`);
            normN.push('X');
        }

        const ft = fArr[i];
        if (ft === 'X' || ft === '' || ft === '0') {
            normF.push('X');
        } else if (/^[1-5]$/.test(ft)) {
            normF.push(Number(ft));
        } else {
            errors.push(`Cuerda ${6 - i}: dedo inválido "${ft}" (usa X o 1..5).`);
            normF.push('X');
        }
    }

    if (Array.isArray(barres)) {
        barres.forEach((b, idx) => {
            const fret = Number(b.fret);
            const s1 = Math.min(Number(b.from), Number(b.to));
            const s2 = Math.max(Number(b.from), Number(b.to));
            if (!Number.isInteger(fret) || fret < 1 || fret > 24) {
                errors.push(`Cejilla ${idx + 1}: traste inválido (${b.fret}).`);
                return;
            }
            if (!Number.isInteger(s1) || !Number.isInteger(s2) || s1 < 1 || s2 > 6 || s1 === s2) {
                errors.push(`Cejilla ${idx + 1}: cuerdas inválidas (${b.from}..${b.to}).`);
                return;
            }
            // Cuerda s -> índice en array (6 - s)
            const idxLow = 6 - s2;  // cuerda más grave de la cejilla
            const idxHigh = 6 - s1; // cuerda más aguda de la cejilla
            // En los extremos puede haber otro dedo más arriba (dos cejillas, una por encima de otra), pero alguna cuerda ha de sonar en este traste
            const covered = Array.from({ length: s2 - s1 + 1 }, (_, i) => idxLow + i);
            const own = covered.filter((k) => normN[k] === fret);
            if (own.length === 0 || [idxLow, idxHigh].some((k) => normN[k] === 'X' || normN[k] < fret)) {
                errors.push(`Cejilla ${idx + 1}: las cuerdas extremas (${s1} y ${s2}) deben estar pulsadas en el traste ${fret}, o más arriba con otro dedo.`);
            }
            const finger = own.map((k) => normF[k]).find((f) => f !== 'X') ?? 'X';
            if (own.length > 0 && [idxLow, idxHigh].some((k) => normN[k] === fret && normF[k] !== finger || finger === 'X')) {
                errors.push(`Cejilla ${idx + 1}: las cuerdas extremas deben usar el mismo dedo (1..5).`);
            }
            // Cualquier cuerda intermedia con nota igual al traste de la cejilla debe usar el mismo dedo (o ninguno menor que fret)
            for (let s = s1; s <= s2; s++) {
                const k = 6 - s;
                if (typeof normN[k] === 'number' && normN[k] < fret && normN[k] > 0) {
                    errors.push(`Cejilla ${idx + 1}: la cuerda ${s} está en el traste ${normN[k]}, por detrás de la cejilla (${fret}).`);
                }
                if (normN[k] === fret && normF[k] !== 'X' && finger !== 'X' && normF[k] !== finger) {
                    errors.push(`Cejilla ${idx + 1}: la cuerda ${s} en traste ${fret} tiene dedo ${normF[k]} distinto de ${finger}.`);
                }
            }
        });
    }

    return errors;
}

/**
 * Trastes que se dibujan: tres si el acorde cabe en ellos y, si no, los que ocupe, hasta seis.
 * Empieza en la cejuela cuando el acorde cabe contando desde ella y, si no, en su primer traste.
 * Con tres, los trastes son más altos (`fretGap`): el diagrama mide lo mismo que con cuatro.
 */
export function fretWindow(notesInput) {
    const fretted = normalizeNotes(notesInput).filter((n) => n !== 'X' && n > 0);
    const min = Math.min(...fretted);
    const max = Math.max(...fretted, 1);
    const isAtNut = max <= 3 || (max === 4 && min === 1);
    const startFret = isAtNut ? 1 : min;
    const numFrets = Math.max(3, Math.min(6, max - startFret + 1));
    const fretGap = numFrets === 3 ? 32 : 24;
    return { startFret, numFrets, fretGap, gridH: fretGap * numFrets };
}

/**
 * Genera el marcado SVG completo para un diagrama de acorde.
 */
export function renderChordSvg(chord, options = {}) {
    const notes = normalizeNotes(chord.notes);
    const fingers = normalizeFingers(chord.fingers);
    const barres = normalizeBarres(chord.barres);

    const { startFret, numFrets, fretGap, gridH } = fretWindow(notes);

    // Geometría en unidades de viewBox
    const padLeft = 24;
    const padRight = 16;
    const padTop = options.title ? 34 : 22;
    const padBottom = 14;
    const stringGap = 18;
    const gridW = stringGap * 5; // 90
    const vbW = padLeft + gridW + padRight;
    const vbH = padTop + gridH + padBottom;

    const strokeGrid = options.gridColor || 'var(--chord-svg-grid, #263038)';
    const dotFill = options.dotColor || 'var(--chord-svg-dot, #1E2D3D)';
    const dotText = options.dotTextColor || 'var(--chord-svg-dot-text, #FFFFFF)';
    const mutedColor = options.mutedColor || 'var(--chord-svg-muted, #7A8694)';

    const stringX = (arrIdx) => padLeft + arrIdx * stringGap; // arrIdx 0 = cuerda 6 (izq), 5 = cuerda 1 (der)
    const fretY = (row) => padTop + row * fretGap;            // row 0 = cejuela superior

    const parts = [];
    parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}" class="chord-svg" role="img" aria-label="${escapeXml(options.ariaLabel || 'Diagrama de acorde')}">`);

    if (options.title) {
        parts.push(`<text x="${padLeft + gridW / 2}" y="15" text-anchor="middle" font-family="Open Sans, system-ui, sans-serif" font-size="13" font-weight="700" fill="${dotFill}">${escapeXml(options.title)}</text>`);
    }

    // Líneas horizontales (trastes)
    for (let f = 0; f <= numFrets; f++) {
        const y = fretY(f);
        const isNut = f === 0 && startFret === 1;
        const sw = isNut ? 3.8 : 1.1;
        parts.push(`<line x1="${padLeft - (isNut ? 0.6 : 0)}" y1="${y}" x2="${padLeft + gridW + (isNut ? 0.6 : 0)}" y2="${y}" stroke="${strokeGrid}" stroke-width="${sw}" stroke-linecap="square"/>`);
    }

    // Líneas verticales (6 cuerdas)
    for (let s = 0; s < 6; s++) {
        const x = stringX(s);
        parts.push(`<line x1="${x}" y1="${padTop}" x2="${x}" y2="${padTop + gridH}" stroke="${strokeGrid}" stroke-width="${s === 0 ? 1.45 : s === 1 ? 1.3 : 1.1}"/>`);
    }

    // Indicador de traste inicial si > 1
    if (startFret > 1) {
        const yLabel = fretY(0) + fretGap * 0.5 + 4;
        parts.push(`<text x="${padLeft - 7}" y="${yLabel}" text-anchor="end" font-family="Open Sans, system-ui, sans-serif" font-size="10.5" font-weight="700" fill="${strokeGrid}">${startFret}</text>`);
    }

    // Marcas superiores: X (apagada) y O (al aire)
    const topMarkY = padTop - 9;
    for (let s = 0; s < 6; s++) {
        const x = stringX(s);
        const n = notes[s];
        if (n === 'X') {
            const r = 3.2;
            parts.push(`<line x1="${x - r}" y1="${topMarkY - r}" x2="${x + r}" y2="${topMarkY + r}" stroke="${mutedColor}" stroke-width="1.6" stroke-linecap="round"/>`);
            parts.push(`<line x1="${x + r}" y1="${topMarkY - r}" x2="${x - r}" y2="${topMarkY + r}" stroke="${mutedColor}" stroke-width="1.6" stroke-linecap="round"/>`);
        } else if (n === 0) {
            parts.push(`<circle cx="${x}" cy="${topMarkY}" r="3.6" fill="none" stroke="${strokeGrid}" stroke-width="1.4"/>`);
        }
    }

    // Cejillas (barres)
    const coveredByBarre = new Set();
    for (const b of barres) {
        const rel = b.fret - startFret + 1;
        if (rel < 1 || rel > numFrets) continue;
        const idxLeft = 6 - b.to;   // cuerda más grave (izquierda)
        const idxRight = 6 - b.from; // cuerda más aguda (derecha)
        const x1 = stringX(idxLeft);
        const x2 = stringX(idxRight);
        const cy = fretY(rel - 1) + fretGap / 2;
        const barH = 12.6;
        const r = barH / 2;
        parts.push(`<rect x="${x1 - r}" y="${cy - r}" width="${(x2 - x1) + barH}" height="${barH}" rx="${r}" ry="${r}" fill="${dotFill}"/>`);

        // Dedo de la cejilla
        const barreFinger = fingers.find((f, k) => k >= idxLeft && k <= idxRight && notes[k] === b.fret && f !== 'X') ?? 'X';
        if (barreFinger !== 'X') {
            parts.push(`<text x="${(x1 + x2) / 2}" y="${cy + 3.5}" text-anchor="middle" font-family="Open Sans, system-ui, sans-serif" font-size="9.5" font-weight="700" fill="${dotText}">${barreFinger}</text>`);
        }

        for (let s = b.from; s <= b.to; s++) {
            const k = 6 - s;
            if (notes[k] === b.fret) {
                coveredByBarre.add(k);
            }
        }
    }

    // Puntos individuales de cada cuerda pulsada
    for (let s = 0; s < 6; s++) {
        const n = notes[s];
        if (typeof n !== 'number' || n <= 0) continue;
        if (coveredByBarre.has(s)) continue;
        const rel = n - startFret + 1;
        if (rel < 1 || rel > numFrets) continue;
        const cx = stringX(s);
        const cy = fretY(rel - 1) + fretGap / 2;
        parts.push(`<circle cx="${cx}" cy="${cy}" r="6.6" fill="${dotFill}"/>`);
        const finger = fingers[s];
        if (finger !== 'X') {
            parts.push(`<text x="${cx}" y="${cy + 3.4}" text-anchor="middle" font-family="Open Sans, system-ui, sans-serif" font-size="9.5" font-weight="700" fill="${dotText}">${finger}</text>`);
        }
    }

    parts.push('</svg>');
    return parts.join('');
}

function escapeXml(s) {
    return String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

