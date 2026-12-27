/** Las palomas que distinguen a las sesiones: el color y el dibujo de cada una. */
import { plain } from './textos.mjs';

export const DOVE_ICONS = {
    default: { bg: '#aec4db', icon: './images/design/icons/paloma_default.svg', label: 'Normal' },
    coral:   { bg: '#e99469', icon: './images/design/icons/paloma_coral.svg',   label: 'Rojo' },
    gold:    { bg: '#ecd189', icon: './images/design/icons/paloma_gold.svg',    label: 'Amarillo' },
    peach:   { bg: '#f2b476', icon: './images/design/icons/paloma_peach.svg',   label: 'Naranja' },
    blue:    { bg: '#aec4db', icon: './images/design/icons/paloma_blue.svg',    label: 'Azul' },
};

/** Las elegidas a mano: { título de la sesión: paloma }. */
export function loadDoves() {
    try {
        return JSON.parse(localStorage.getItem('sesion_iconos') || '{}') || {};
    } catch {
        return {};
    }
}

export const saveDoves = (doves) => localStorage.setItem('sesion_iconos', JSON.stringify(doves));

/** Paloma de una sesión: la elegida o, si no, la que le toca por su título. */
export function doveOf(title) {
    const chosen = loadDoves()[title];
    if (DOVE_ICONS[chosen]) return chosen;
    const name = plain(title).trim();
    if (name.startsWith('eucaristia')) return 'coral';
    return name.startsWith('oracion') ? 'gold' : 'default';
}
