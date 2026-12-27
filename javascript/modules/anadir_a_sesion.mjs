/** Ventana para añadir a una sesión la canción o el salmo que está abierto, desde el menú de Herramientas. */
import { showPrompt } from '../modal.js';
import { DOVE_ICONS, doveOf } from './palomas.mjs';
import { plain } from './textos.mjs';

let modal = null;
let addItem = null;

function loadSessions() {
    try {
        const list = JSON.parse(localStorage.getItem('sesiones') || '[]');
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
}

const saveSessions = (list) => localStorage.setItem('sesiones', JSON.stringify(list));
const close = () => modal.classList.add('hidden');

async function addToNewSession() {
    close();
    const name = (await showPrompt({ title: 'Nueva sesión', placeholder: 'Ej. Eucaristía domingo', confirmText: 'Crear', required: true }))?.trim();
    if (!name) return;
    addItem(name, (item) => saveSessions([...loadSessions(), [name, item]]));
}

function sessionRow(session, index) {
    const dove = DOVE_ICONS[doveOf(session[0])];
    const count = Math.max(0, session.length - 1);
    const row = document.createElement('li');
    row.className = 'add-session-row';
    row.innerHTML = `
        <span class="add-session-dove" style="background-color:${dove.bg};"><img src="${dove.icon}" alt=""></span>
        <div class="add-session-info">
            <div class="add-session-name"></div>
            <div class="add-session-count">${count === 1 ? '1 elemento' : `${count} elementos`}</div>
        </div>
    `;
    row.querySelector('.add-session-name').textContent = session[0];
    row.addEventListener('click', () => {
        close();
        addItem(session[0], (item) => {
            const list = loadSessions();
            list[index].push(item);
            saveSessions(list);
        });
    });
    return row;
}

function renderSessions() {
    const query = plain(modal.querySelector('.add-session-search').value).trim();
    const list = loadSessions();
    const rows = list.map((session, index) => ({ session, index }))
        .filter(({ session }) => Array.isArray(session) && typeof session[0] === 'string' && plain(session[0]).includes(query))
        .map(({ session, index }) => sessionRow(session, index));
    modal.querySelector('.add-session-list').replaceChildren(...rows);
    const empty = modal.querySelector('.add-session-empty');
    empty.classList.toggle('hidden', rows.length > 0);
    empty.textContent = list.length === 0
        ? 'Todavía no tienes sesiones. Crea una con «+ Nueva sesión».'
        : 'No se han encontrado sesiones con ese nombre.';
}

function build() {
    modal = document.createElement('div');
    modal.id = 'add-to-session-modal';
    modal.className = 'adv-modal-backdrop hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Añadir a sesión');
    modal.innerHTML = `
        <div class="adv-modal">
            <div class="adv-modal-header">
                <h3>Añadir a sesión</h3>
                <button type="button" class="adv-modal-close" aria-label="Cerrar">&times;</button>
            </div>
            <div class="adv-modal-body">
                <input type="search" class="add-session-search" placeholder="Buscar sesión..." aria-label="Buscar sesión" autocomplete="off">
                <ul class="add-session-list"></ul>
                <div class="add-session-empty hidden"></div>
            </div>
            <div class="adv-modal-footer">
                <button type="button" class="adv-btn-clear" data-action="new-session">+ Nueva sesión</button>
                <button type="button" class="adv-btn-apply" data-action="close">Cerrar</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    modal.querySelector('.adv-modal-close').addEventListener('click', close);
    modal.querySelector('[data-action="close"]').addEventListener('click', close);
    modal.querySelector('[data-action="new-session"]').addEventListener('click', addToNewSession);
    modal.querySelector('.add-session-search').addEventListener('input', renderSessions);
    modal.addEventListener('click', (ev) => { if (ev.target === modal) close(); });
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') close(); });
}

/** `getItem` da la canción tal como está puesta al elegir la sesión; `onAdded` recibe el título de la elegida. */
export function openAddToSession(getItem, onAdded) {
    if (!modal) build();
    addItem = (name, save) => {
        save(getItem());
        onAdded(name);
    };
    const search = modal.querySelector('.add-session-search');
    search.value = '';
    renderSessions();
    modal.classList.remove('hidden');
    setTimeout(() => search.focus(), 40);
}
