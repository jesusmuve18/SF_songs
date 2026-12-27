// Botón "Subir a GitHub" y su ventana, comunes a los editores de canciones y de salmos

const BUTTON = `
    <svg class="icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/>
    </svg>
    <span>Subir a GitHub</span>
    <span id="git-badge" class="badge hidden">0</span>`;

const DIALOG = `
    <div class="modal">
        <div class="modal-header">
            <h3 id="git-modal-title">Subir cambios a GitHub</h3>
            <button type="button" id="btn-close-git" class="btn-icon" aria-label="Cerrar">&times;</button>
        </div>
        <div class="modal-body">
            <div class="git-meta">
                Rama actual: <strong id="git-branch">...</strong> ·
                Archivos con cambios: <strong id="git-count">0</strong>
            </div>
            <div id="git-files-list" class="git-files-list"></div>
            <div class="field">
                <label for="git-commit-msg">Mensaje del commit</label>
                <input type="text" id="git-commit-msg">
            </div>
            <pre id="git-output" class="git-output hidden"></pre>
        </div>
        <div class="modal-footer">
            <button type="button" id="btn-cancel-git" class="btn btn-ghost">Cancelar</button>
            <button type="button" id="btn-confirm-push" class="btn btn-github"><i class="ico i-upload" aria-hidden="true"></i><span class="btn-label">Confirmar y subir</span></button>
        </div>
    </div>`;

/**
 * Pone el botón al final de la barra superior. Sube todo lo pendiente de la carpeta, no solo lo de esa página.
 * Devuelve refresh(), que actualiza el número de cambios, y setSummary(), que propone el mensaje del commit.
 */
export function createPublisher({ showToast, defaultMessage, placeholder }) {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'btn-open-git';
    button.className = 'btn btn-github btn-sm';
    button.title = 'Ver los cambios pendientes y subirlos a GitHub';
    button.innerHTML = BUTTON;
    document.querySelector('.topbar-actions').append(button);

    const modal = document.createElement('div');
    modal.id = 'git-modal';
    modal.className = 'modal-backdrop hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'git-modal-title');
    modal.innerHTML = DIALOG;
    document.body.append(modal);

    const badge = button.querySelector('#git-badge');
    const files = modal.querySelector('#git-files-list');
    const message = modal.querySelector('#git-commit-msg');
    const output = modal.querySelector('#git-output');
    const confirmPush = modal.querySelector('#btn-confirm-push');
    const setLabel = (text) => { confirmPush.querySelector('.btn-label').textContent = text; };
    message.placeholder = placeholder;

    let summary = '';
    // Tras una comprobación fallida, el siguiente intento sube sin comprobar, salvo que se cierre la ventana
    let mustForcePush = false;

    async function refresh() {
        try {
            const res = await fetch('/api/git/status');
            if (!res.ok) return null;
            const data = await res.json();
            badge.textContent = data.count;
            badge.classList.toggle('hidden', data.count === 0);
            return data;
        } catch {
            return null;
        }
    }

    async function open() {
        output.classList.add('hidden');
        output.textContent = '';
        files.textContent = 'Consultando estado de Git...';
        modal.classList.remove('hidden');

        const data = await refresh();
        if (!data) {
            files.textContent = 'No se pudo consultar Git.';
            confirmPush.disabled = true;
            return;
        }
        modal.querySelector('#git-branch').textContent = data.branch || '(desconocida)';
        modal.querySelector('#git-count').textContent = data.count;
        files.textContent = data.count > 0 ? data.files.join('\n') : 'No hay cambios pendientes para subir.';
        confirmPush.disabled = data.count === 0;
        if (!message.value.trim()) message.value = summary || defaultMessage;
    }

    function close() {
        modal.classList.add('hidden');
        mustForcePush = false;
        if (!confirmPush.disabled) setLabel('Confirmar y subir');
    }

    async function push() {
        const force = mustForcePush;
        mustForcePush = false;
        confirmPush.disabled = true;
        setLabel(force ? 'Subiendo a GitHub...' : 'Comprobando y subiendo...');
        output.classList.remove('hidden');
        output.textContent = force ? 'Subiendo a GitHub...' : 'Comprobando que todo funciona antes de subir. Tarda menos de un minuto...';

        try {
            const res = await fetch('/api/git/push', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: message.value.trim() || defaultMessage, force }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw Object.assign(new Error(data.error || `Error HTTP ${res.status}`), { report: data.report });
            output.textContent = data.output || data.message;
            showToast(data.message, 'success', 4500);
            message.value = '';
            summary = '';
        } catch (err) {
            mustForcePush = Boolean(err.report);
            output.textContent = err.report ? `${err.message}\n\n${err.report}` : `Error:\n${err.message}`;
            showToast(err.report ? err.message : 'Error al subir a GitHub. Revisa el detalle en la ventana.', 'error', 5000);
        } finally {
            setLabel(mustForcePush ? 'Subir igualmente' : 'Confirmar y subir');
            const data = await refresh();
            confirmPush.disabled = !data || data.count === 0;
        }
    }

    button.addEventListener('click', open);
    modal.querySelector('#btn-close-git').addEventListener('click', close);
    modal.querySelector('#btn-cancel-git').addEventListener('click', close);
    modal.addEventListener('click', (e) => {
        if (e.target === modal) close();
    });
    confirmPush.addEventListener('click', push);

    return { refresh, setSummary: (text) => { summary = text; } };
}
