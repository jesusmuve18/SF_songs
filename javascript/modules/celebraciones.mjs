/**
 * Cuándo se canta un salmo: `celebraciones`, una lista de { tiempo, dia, ciclos: ['A', 'B'] }. Un salmo que vale para
 * varios días o ciclos se guarda una sola vez, pero la web y los cantorales enseñan uno por celebración: psalmsByEvent().
 * Lo usan también los editores y build-salmos-db.js.
 */
import { slugify } from './textos.mjs';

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
export const psalmSubtitle = ({ numero, celebraciones }) => [`Salmo ${numero || '—'}`, ...celebraciones.slice(0, 1).map(celebrationLabel)].join(' · ');

const eventSlug = ({ tiempo, dia, ciclos }) => slugify(`${tiempo}-${dia}-${ciclos[0] || ''}`);

/** Identificador de un salmo en una celebración con un solo ciclo. */
export const psalmEventId = (numero, event) => `salmo-${slugify(String(numero || '').trim()) || 's'}-${eventSlug(event)}`;

/**
 * Los salmos como si hubiera uno por cada día y ciclo en que se cantan, en orden litúrgico: cada uno con una sola
 * celebración, su propio `id` y `source`, el del salmo guardado. Ese id es el del archivo para la celebración que le dio
 * nombre; para las demás, la dirección que tuvieran antes de unirse (`aliases`) o la que les tocaría.
 */
export function psalmsByEvent(psalms) {
    const taken = new Set(psalms.map(({ id }) => id));
    return psalms.flatMap((psalm) => {
        const events = psalm.celebraciones.flatMap((c) => (c.ciclos.length > 0 ? c.ciclos : ['']).map((ciclo) => ({ ...c, ciclos: ciclo ? [ciclo] : [] })));
        const eventOf = (id) => events.findIndex((event) => new RegExp(`-${eventSlug(event)}(-\\d+)?$`).test(id));
        const main = Math.max(0, eventOf(psalm.id));
        const aliases = events.map(() => []);
        for (const alias of psalm.aliases || []) aliases[eventOf(alias) === -1 ? main : eventOf(alias)].push(alias);
        return events.map((event, i) => {
            let id = psalm.id;
            if (i !== main) {
                const wanted = aliases[i].shift() || psalmEventId(psalm.numero, event);
                id = wanted;
                for (let n = 2; taken.has(id); n++) id = `${wanted}-${n}`;
                taken.add(id);
            }
            const { aliases: _, ...rest } = psalm;
            return { ...rest, id, source: psalm.id, ...(aliases[i].length > 0 ? { aliases: aliases[i] } : {}), celebraciones: [event] };
        });
    }).sort(comparePsalms);
}

export const comparePsalms = (a, b) => compare(a.celebraciones[0], b.celebraciones[0]);
