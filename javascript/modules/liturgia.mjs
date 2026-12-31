/**
 * Motor de calendario litúrgico católico (rito romano · calendario de España).
 * Calcula automáticamente el ciclo (A, B, C), el tiempo litúrgico y la celebración
 * correspondiente a cualquier fecha (hoy o próxima celebración/domingo), y la empareja
 * con los salmos de data/salmos-db.json.
 */
import { plain } from './textos.mjs';

function mkDate(y, m, d) {
    return new Date(y, m, d, 12, 0, 0, 0);
}

function addDays(date, days) {
    return mkDate(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear()
        && a.getMonth() === b.getMonth()
        && a.getDate() === b.getDate();
}

function diffDays(a, b) {
    return Math.round((a.getTime() - b.getTime()) / (24 * 3600 * 1000));
}

/** Para comparar nombres de celebraciones: sin tildes, mayúsculas ni espacios de más. */
const norm = (text) => plain(text).replace(/\s+/g, ' ').trim();

/**
 * Computus gregoriano de Pascua (algoritmo de Meeus/Butcher).
 */
export function easterDate(y) {
    const a = y % 19;
    const b = Math.floor(y / 100);
    const c = y % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mo = Math.floor((h + l - 7 * m + 114) / 31);
    const da = ((h + l - 7 * m + 114) % 31) + 1;
    return mkDate(y, mo - 1, da);
}

/**
 * Primer domingo de Adviento del año civil Y (4 domingos antes de Navidad).
 */
export function advent1Date(y) {
    const xmas = mkDate(y, 11, 25);
    const dow = xmas.getDay();
    const advent4 = addDays(xmas, -(dow === 0 ? 7 : dow));
    return addDays(advent4, -21);
}

/**
 * Ciclo litúrgico (A, B, C) para el año litúrgico que comienza en Adviento de litY.
 * Adviento 2025 -> Ciclo A; Adviento 2026 -> Ciclo B; Adviento 2027 -> Ciclo C.
 */
export function cicloForLiturgicalYear(litY) {
    return ['A', 'B', 'C'][(((litY - 2025) % 3) + 3) % 3];
}

export function liturgicalYearFor(date) {
    const d = mkDate(date.getFullYear(), date.getMonth(), date.getDate());
    return d >= advent1Date(d.getFullYear()) ? d.getFullYear() : d.getFullYear() - 1;
}

/**
 * Comprueba si una fecha exacta coincide con una solemnidad, fiesta fija o día del Triduo
 * presente en la base de datos de salmos.
 */
function fixedOrTriduumCelebration(d) {
    const y = d.getFullYear();
    const litY = liturgicalYearFor(d);
    const ciclo = cicloForLiturgicalYear(litY);
    const md = (d.getMonth() + 1) * 100 + d.getDate();
    const easter = easterDate(y);

    // Triduo Pascual (entre semana)
    if (sameDay(d, addDays(easter, -3))) {
        return { ciclo, tiempo: 'Semana Santa', dia: 'Jueves Santo', keys: ['jueves santo'], commonCycle: true };
    }
    if (sameDay(d, addDays(easter, -2))) {
        return { ciclo, tiempo: 'Semana Santa', dia: 'Viernes Santo', keys: ['viernes santo'], commonCycle: true };
    }

    // Solemnidades y fiestas fijas en España presentes en salmos.db
    if (md === 1224) return { ciclo, tiempo: 'Navidad', dia: 'Misa de la vigilia', keys: ['misa de la vigilia', 'misa de media noche'], commonCycle: true };
    if (md === 1225) return { ciclo, tiempo: 'Navidad', dia: 'Misa del día', keys: ['misa del dia', 'misa de la aurora', 'misa de media noche'], commonCycle: true };
    if (md === 101)  return { ciclo, tiempo: 'Navidad', dia: '1 de enero (Santa María, Madre de Dios)', keys: ['1 de enero'], commonCycle: true };
    if (md === 106)  return { ciclo, tiempo: 'Navidad', dia: 'Epifanía del Señor', keys: ['epifania'], commonCycle: true };
    if (md === 202)  return { ciclo, tiempo: 'Propio de los Santos', dia: 'Presentación del Señor', keys: ['presentacion'], commonCycle: true };
    if (md === 319)  return { ciclo, tiempo: 'Propio de los Santos', dia: 'San José, Esposo de María', keys: ['san jose'], commonCycle: true };
    if (md === 325)  return { ciclo, tiempo: 'Propio de los Santos', dia: 'La Anunciación del Señor', keys: ['anunciacion'], commonCycle: true };
    if (md === 624)  return { ciclo, tiempo: 'Propio de los Santos', dia: 'San Juan Bautista', keys: ['san juan bautista'], commonCycle: true };
    if (md === 629)  return { ciclo, tiempo: 'Propio de los Santos', dia: 'San Pedro y San Pablo', keys: ['san pedro'], commonCycle: true };
    if (md === 725)  return { ciclo, tiempo: 'Propio de los Santos', dia: 'Santiago Apóstol', keys: ['santiago apostol'], commonCycle: true };
    if (md === 914)  return { ciclo, tiempo: 'Propio de los Santos', dia: 'Exaltación de la Santa Cruz', keys: ['santa cruz'], commonCycle: true };
    if (md === 1004) return { ciclo, tiempo: 'Propio de los Santos', dia: 'San Francisco de Asís', keys: ['san francisco'], commonCycle: true };
    if (md === 1101) return { ciclo, tiempo: 'Propio de los Santos', dia: 'Todos los Santos', keys: ['todos los santos'], commonCycle: true };
    if (md === 1102) return { ciclo, tiempo: 'Propio de los Santos', dia: 'Conmemoración de los Fieles Difuntos', keys: ['fieles difuntos'], commonCycle: true };
    if (md === 1109) return { ciclo, tiempo: 'Propio de los Santos', dia: 'Dedicación de la Basílica de Letrán', keys: ['letran'], commonCycle: true };
    if (md === 1208) return { ciclo, tiempo: 'Propio de los Santos', dia: 'La Inmaculada Concepción', keys: ['inmaculada'], commonCycle: true };

    return null;
}

/**
 * Celebración dominical para un domingo concreto.
 */
function sundayCelebration(sun) {
    const y = sun.getFullYear();
    const litY = liturgicalYearFor(sun);
    const ciclo = cicloForLiturgicalYear(litY);

    // Si coincide con una solemnidad fija que prevalece en España (Navidad, 1 ene, Epifanía, Presentación, San Pedro y San Pablo,
    // Santa Cruz, Todos los Santos, Difuntos, Letrán, Inmaculada)
    const md = (sun.getMonth() + 1) * 100 + sun.getDate();
    if ([1225, 101, 106, 202, 629, 914, 1101, 1102, 1109, 1208].includes(md)) {
        return fixedOrTriduumCelebration(sun);
    }

    // 1. Adviento (Domingos 1..4)
    const adv1 = advent1Date(litY);
    for (let i = 0; i < 4; i++) {
        if (sameDay(sun, addDays(adv1, i * 7))) {
            return { ciclo, tiempo: 'Adviento', dia: `Domingo ${i + 1}`, exactDia: `Domingo ${i + 1}`, keys: [] };
        }
    }

    // 2. Navidad y su octava
    if (sun.getFullYear() === litY && sun.getMonth() === 11 && sun.getDate() >= 26) {
        return { ciclo, tiempo: 'Navidad', dia: 'Sagrada Familia', keys: ['sagrada familia', 'octava'], commonCycle: true };
    }
    if (sun.getFullYear() === litY + 1 && sun.getMonth() === 0) {
        const day = sun.getDate();
        if (day >= 2 && day <= 5) {
            return { ciclo, tiempo: 'Navidad', dia: 'Segundo domingo después de Navidad', keys: ['despues de navidad'], commonCycle: true };
        }
        if (day >= 7 && day <= 13) {
            return { ciclo, tiempo: 'Navidad', dia: 'Bautismo del Señor', keys: ['bautismo'], commonCycle: true };
        }
    }

    // 3. Cuaresma, Semana Santa y Pascua (respecto a Pascua del año civil del domingo)
    const easter = easterDate(y);
    const rel = diffDays(sun, easter);

    if (rel === -42) return { ciclo, tiempo: 'Cuaresma', dia: 'Domingo 1', exactDia: 'Domingo 1', keys: [] };
    if (rel === -35) return { ciclo, tiempo: 'Cuaresma', dia: 'Domingo 2', exactDia: 'Domingo 2', keys: [] };
    if (rel === -28) return { ciclo, tiempo: 'Cuaresma', dia: 'Domingo 3', exactDia: 'Domingo 3', keys: [] };
    if (rel === -21) return { ciclo, tiempo: 'Cuaresma', dia: 'Domingo 4', exactDia: 'Domingo 4', keys: [] };
    if (rel === -14) return { ciclo, tiempo: 'Cuaresma', dia: 'Domingo 5', exactDia: 'Domingo 5', keys: [] };
    if (rel === -7)  return { ciclo, tiempo: 'Semana Santa', dia: 'Domingo de Ramos', keys: ['domingo de ramos'], commonCycle: true };
    if (rel === 0)   return { ciclo, tiempo: 'Semana Santa', dia: 'Domingo de Resurrección', keys: ['resurreccion'], commonCycle: true };
    if (rel >= 7 && rel <= 35 && rel % 7 === 0) {
        const n = rel / 7 + 1;
        return { ciclo, tiempo: 'Pascua', dia: `Domingo ${n}`, exactDia: `Domingo ${n}`, keys: [] };
    }
    if (rel === 42) return { ciclo, tiempo: 'Pascua', dia: 'Ascensión del Señor (Domingo 7)', keys: ['ascension', 'domingo 7'], commonCycle: true };
    if (rel === 49) return { ciclo, tiempo: 'Pascua', dia: 'Domingo de Pentecostés', keys: ['pentecostes'], commonCycle: true };
    if (rel === 56) return { ciclo, tiempo: 'Tiempo Ordinario', dia: 'Santísima Trinidad', keys: ['santisima trinidad'] };
    if (rel === 63) return { ciclo, tiempo: 'Tiempo Ordinario', dia: 'Corpus Christi', keys: ['corpus christi'] };

    // 4. Tiempo Ordinario — 1ª parte (entre Bautismo del Señor y Miércoles de Ceniza)
    if (rel < -42) {
        // Calcular domingo del Bautismo del Señor de este año civil y
        const jan6 = mkDate(y, 0, 6);
        const daysToNextSun = 7 - jan6.getDay();
        const baptismSun = addDays(jan6, daysToNextSun);
        const weeksAfterBaptism = Math.round(diffDays(sun, baptismSun) / 7);
        const ordNum = 1 + weeksAfterBaptism;
        return { ciclo, tiempo: 'Tiempo Ordinario', dia: `Domingo ${ordNum}`, exactDia: `Domingo ${ordNum}`, keys: [] };
    }

    // 5. Tiempo Ordinario — 2ª parte (contando hacia atrás desde Cristo Rey = Domingo 34)
    const nextAdv1 = advent1Date(litY + 1);
    const christKing = addDays(nextAdv1, -7);
    const weeksBeforeCK = Math.round(diffDays(christKing, sun) / 7);
    const ordNum = 34 - weeksBeforeCK;
    if (ordNum === 34) {
        return {
            ciclo,
            tiempo: 'Tiempo Ordinario',
            dia: 'Jesucristo, Rey del Universo (Domingo 34)',
            exactDia: 'Domingo 34',
            keys: ['domingo 34', 'rey del universo'],
        };
    }
    return { ciclo, tiempo: 'Tiempo Ordinario', dia: `Domingo ${ordNum}`, exactDia: `Domingo ${ordNum}`, keys: [] };
}

/**
 * Devuelve la celebración para una fecha dada:
 * - Si hoy es domingo o solemnidad/Triduo, devuelve esa celebración (`isToday: true`).
 * - Si es un día laborable normal, busca la celebración más cercana en los próximos 6 días
 *   (próximo domingo o solemnidad/Triduo anterior al domingo).
 */
export function getCelebrationForDate(inputDate = new Date()) {
    const d = mkDate(inputDate.getFullYear(), inputDate.getMonth(), inputDate.getDate());

    // 1. Si la fecha es domingo o solemnidad/Triduo
    if (d.getDay() === 0) {
        return { isToday: true, targetDate: d, badge: 'Salmo de hoy', celebration: sundayCelebration(d) };
    }
    const fixedToday = fixedOrTriduumCelebration(d);
    if (fixedToday) {
        return { isToday: true, targetDate: d, badge: 'Solemnidad / Fiesta de hoy', celebration: fixedToday };
    }

    // 2. Buscar la celebración más próxima (hasta el próximo domingo)
    for (let offset = 1; offset <= 7; offset++) {
        const cand = addDays(d, offset);
        if (cand.getDay() === 0) {
            return { isToday: false, targetDate: cand, badge: 'Próximo domingo', celebration: sundayCelebration(cand) };
        }
        const fixedNext = fixedOrTriduumCelebration(cand);
        if (fixedNext) {
            return { isToday: false, targetDate: cand, badge: 'Próxima solemnidad', celebration: fixedNext };
        }
    }

    return null;
}

/**
 * Busca los salmos (de psalmsByEvent()) que coinciden con una celebración devuelta por getCelebrationForDate().
 * Devuelve { primary, alternatives }.
 */
export function findSalmosForCelebration(salmos, celebration) {
    if (!Array.isArray(salmos) || !celebration) return { primary: null, alternatives: [] };

    const targetTiempo = norm(celebration.tiempo);
    const targetExactDia = celebration.exactDia ? norm(celebration.exactDia) : '';
    const keys = (celebration.keys || []).map(norm);

    const scored = [];
    for (const s of salmos) {
        const [own] = s.celebraciones;
        const sTiempo = norm(own.tiempo);
        const sDia = norm(own.dia);
        let score = 0;

        if (keys.length > 0) {
            const matchedKeyIdx = keys.findIndex((k) => sDia.includes(k));
            if (matchedKeyIdx === -1) continue;
            score += 100 - matchedKeyIdx * 5;
            if (sTiempo === targetTiempo) score += 20;
        } else if (targetExactDia) {
            if (sTiempo !== targetTiempo) continue;
            // Evitar que "domingo 1" coincida con "domingo 10"
            const reExact = new RegExp(`^${targetExactDia.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\b|\\s*\\(|$)`);
            if (!reExact.test(sDia)) continue;
            score += 100;
            if (sDia === targetExactDia) score += 15; // preferir versión principal sobre "(versión 2)" o "(versión popular)"
        } else {
            continue;
        }

        if (own.ciclos.includes(celebration.ciclo)) {
            score += 40;
        } else if (celebration.commonCycle || own.ciclos.includes('A')) {
            score += 10;
        } else {
            // Para domingos con ciclo propio, solo aceptar otro ciclo como último recurso
            score -= 30;
        }

        if (s.hasChords) score += 2;
        scored.push({ salmo: s, score });
    }

    scored.sort((a, b) => b.score - a.score);
    const valid = scored.filter((x, i) => x.score > 50 && scored.findIndex((y) => y.salmo.source === x.salmo.source) === i); // el mismo texto, una vez
    return {
        primary: valid[0]?.salmo || null,
        alternatives: valid.slice(1, 5).map(({ salmo }) => salmo),
    };
}

