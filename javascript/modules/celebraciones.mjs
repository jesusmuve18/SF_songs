/**
 * Cuándo se canta un salmo: `celebraciones`, una lista de { tiempo, dia, ciclos: ['A', 'B'] }. Un salmo que vale para
 * varios días o ciclos se guarda una sola vez. Lo usan la web, los editores y build-salmos-db.js.
 */
export const TIEMPOS = ['Adviento', 'Navidad', 'Cuaresma', 'Semana Santa', 'Pascua', 'Tiempo Ordinario', 'Propio de los Santos'];
export const CICLOS = ['A', 'B', 'C'];

const rank = (tiempo) => (TIEMPOS.includes(tiempo) ? TIEMPOS.indexOf(tiempo) : TIEMPOS.length);
const dayNumber = (dia) => Number(dia.match(/\d+/)?.[0] ?? 999);
const compare = (a, b) => rank(a.tiempo) - rank(b.tiempo)
    || a.ciclos.join('').localeCompare(b.ciclos.join(''))
    || dayNumber(a.dia) - dayNumber(b.dia)
    || a.dia.localeCompare(b.dia, 'es');

/** Las de un salmo, limpias y en orden. Entiende el formato de antes: { tiempo, dia, ciclo }. */
export function readCelebrations(psalm) {
    const source = Array.isArray(psalm.celebraciones) ? psalm.celebraciones : [{ ...psalm, ciclos: [psalm.ciclo || 'A'] }];
    const byDay = new Map();
    for (const { tiempo, dia, ciclos } of source) {
        const clean = { tiempo: String(tiempo || 'Tiempo Ordinario').trim(), dia: String(dia || '').trim() };
        const key = `${clean.tiempo}|${clean.dia}`;
        const wanted = [...(byDay.get(key)?.ciclos || []), ...(Array.isArray(ciclos) ? ciclos : [])].map((c) => String(c).trim().toUpperCase());
        byDay.set(key, { ...clean, ciclos: CICLOS.filter((c) => wanted.includes(c)) });
    }
    return [...byDay.values()].sort(compare);
}

/** Qué les falta para poder guardarlas, o ''. */
export function celebrationsError(celebrations) {
    if (celebrations.length === 0) return 'Falta decir cuándo se canta.';
    if (celebrations.some(({ dia }) => !dia)) return 'Falta el día o la celebración.';
    const without = celebrations.find(({ ciclos }) => ciclos.length === 0);
    return without ? `Marca algún ciclo en «${without.tiempo} · ${without.dia}».` : '';
}

/** «Ciclo A», «Ciclos A y B», «Ciclos A, B y C». */
export const cyclesLabel = (ciclos) => (ciclos.length < 2 ? `Ciclo ${ciclos[0] || '—'}` : `Ciclos ${ciclos.slice(0, -1).join(', ')} y ${ciclos.at(-1)}`);

export const celebrationLabel = ({ tiempo, dia, ciclos }) => `${tiempo} · ${dia || '—'} · ${cyclesLabel(ciclos)}`;

/** La línea que va debajo del título. */
export const psalmSubtitle = ({ numero, celebraciones }) => `Salmo ${numero || '—'} · ${celebraciones.length === 1
    ? celebrationLabel(celebraciones[0])
    : celebraciones.map(({ tiempo, dia, ciclos }) => `${tiempo}, ${dia || '—'} (${ciclos.join(', ')})`).join(' · ')}`;

/** Una entrada por cada día en que se canta cada salmo, en orden litúrgico: [{ salmo, celebration }]. */
export const listByCelebration = (psalms, ciclo = '') => psalms
    .flatMap((salmo) => salmo.celebraciones.map((celebration) => ({ salmo, celebration })))
    .filter(({ celebration }) => !ciclo || celebration.ciclos.includes(ciclo))
    .map((entry) => (ciclo ? { ...entry, celebration: { ...entry.celebration, ciclos: [ciclo] } } : entry))
    .sort((a, b) => compare(a.celebration, b.celebration));

export const comparePsalms = (a, b) => compare(a.celebraciones[0], b.celebraciones[0]);
