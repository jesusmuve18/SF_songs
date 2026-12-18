// Ventanas emergentes reutilizables con el estilo de SF_songs (reemplazan alert, confirm y prompt)

function escapeText(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function createModalBase({ title, bodyHtml, footerHtml }) {
    const backdrop = document.createElement('div');
    backdrop.className = 'adv-modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.innerHTML = `
        <div class="adv-modal">
            <div class="adv-modal-header">
                <h3>${escapeText(title)}</h3>
                <button type="button" class="adv-modal-close" aria-label="Cerrar">&times;</button>
            </div>
            <div class="adv-modal-body">${bodyHtml}</div>
            <div class="adv-modal-footer">${footerHtml}</div>
        </div>
    `;
    document.body.appendChild(backdrop);
    return backdrop;
}

export function showAlert({ title = 'Aviso', message = '', buttonText = 'Aceptar' }) {
    return new Promise((resolve) => {
        const backdrop = createModalBase({
            title,
            bodyHtml: `<p class="adv-modal-message">${escapeText(message).replace(/\n/g, '<br>')}</p>`,
            footerHtml: `<button type="button" class="adv-btn-apply">${escapeText(buttonText)}</button>`,
        });

        function close() {
            document.removeEventListener('keydown', onKey);
            backdrop.remove();
            resolve();
        }
        function onKey(e) {
            if (e.key === 'Escape' || e.key === 'Enter') close();
        }

        backdrop.querySelector('.adv-modal-close').addEventListener('click', close);
        backdrop.querySelector('.adv-btn-apply').addEventListener('click', close);
        backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
        document.addEventListener('keydown', onKey);
        backdrop.querySelector('.adv-btn-apply').focus();
    });
}

export function showConfirm({
    title = 'Confirmar',
    message = '',
    confirmText = 'Confirmar',
    cancelText = 'Cancelar',
    danger = false,
}) {
    return new Promise((resolve) => {
        const confirmClass = danger ? 'adv-btn-danger' : 'adv-btn-apply';
        const backdrop = createModalBase({
            title,
            bodyHtml: `<p class="adv-modal-message">${escapeText(message).replace(/\n/g, '<br>')}</p>`,
            footerHtml: `
                <button type="button" class="adv-btn-clear">${escapeText(cancelText)}</button>
                <button type="button" class="${confirmClass}">${escapeText(confirmText)}</button>
            `,
        });

        function close(result) {
            document.removeEventListener('keydown', onKey);
            backdrop.remove();
            resolve(result);
        }
        function onKey(e) {
            if (e.key === 'Escape') close(false);
        }

        backdrop.querySelector('.adv-modal-close').addEventListener('click', () => close(false));
        backdrop.querySelector('.adv-btn-clear').addEventListener('click', () => close(false));
        backdrop.querySelector(`.${confirmClass}`).addEventListener('click', () => close(true));
        backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(false); });
        document.addEventListener('keydown', onKey);
        backdrop.querySelector(`.${confirmClass}`).focus();
    });
}

export function showPrompt({
    title = '',
    message = '',
    placeholder = '',
    defaultValue = '',
    confirmText = 'Aceptar',
    cancelText = 'Cancelar',
    required = false,
    readOnly = false,
}) {
    return new Promise((resolve) => {
        const msgHtml = message ? `<p class="adv-modal-message">${escapeText(message).replace(/\n/g, '<br>')}</p>` : '';
        const cancelBtnHtml = readOnly ? '' : `<button type="button" class="adv-btn-clear">${escapeText(cancelText)}</button>`;
        const backdrop = createModalBase({
            title,
            bodyHtml: `
                ${msgHtml}
                <input type="text" class="adv-modal-input" placeholder="${escapeText(placeholder)}" ${readOnly ? 'readonly' : ''}>
                <p class="adv-modal-error hidden"></p>
            `,
            footerHtml: `
                ${cancelBtnHtml}
                <button type="button" class="adv-btn-apply">${escapeText(confirmText)}</button>
            `,
        });

        const input = backdrop.querySelector('.adv-modal-input');
        const errorEl = backdrop.querySelector('.adv-modal-error');
        input.value = defaultValue;

        function close(val) {
            document.removeEventListener('keydown', onKey);
            backdrop.remove();
            resolve(val);
        }

        function submit() {
            const val = input.value.trim();
            if (required && !val) {
                errorEl.textContent = 'Este campo no puede estar vacío.';
                errorEl.classList.remove('hidden');
                input.focus();
                return;
            }
            close(val);
        }

        function onKey(e) {
            if (e.key === 'Escape') close(null);
            else if (e.key === 'Enter') {
                e.preventDefault();
                submit();
            }
        }

        backdrop.querySelector('.adv-modal-close').addEventListener('click', () => close(null));
        const cancelBtn = backdrop.querySelector('.adv-btn-clear');
        if (cancelBtn) cancelBtn.addEventListener('click', () => close(null));
        backdrop.querySelector('.adv-btn-apply').addEventListener('click', submit);
        backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(null); });
        document.addEventListener('keydown', onKey);

        input.focus();
        if (defaultValue) input.select();
    });
}

