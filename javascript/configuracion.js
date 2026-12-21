const EUROPE = 'europe';
const AMERICAN = 'american';

function loadNotation() {
    try {
        const raw = JSON.parse(localStorage.getItem('notation') || 'null');
        if (Array.isArray(raw) && (raw[0] === EUROPE || raw[0] === AMERICAN)) {
            return [raw[0], 'auto'];
        }
    } catch { /* ignore */ }
    return [EUROPE, 'auto'];
}

let notation = loadNotation();
localStorage.setItem('notation', JSON.stringify(notation));

function getDefaultThemeChordHex() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark'
        || (!document.documentElement.hasAttribute('data-theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
    return isDark ? '#ff3b30' : '#d92626';
}

function renderPreview() {
    const preview = document.getElementById('vista-previa');
    if (!preview) return;
    const isAm = notation[0] === AMERICAN;
    const tone = isAm ? 'C' : 'Do';

    const lyricsHtml = isAm
        ? `<b>C</b>            <b>G7</b>   <b>C</b>  <b>C7</b>\n` +
          `A la paz por el perdón,\n` +
          `   <b>F</b>      <b>G</b>   <b>C</b>   <b>C7</b>\n` +
          `al perdón por el amor,\n\n` +
          `<span class="preview-estribillo">` +
          `   <b>F</b>     <b>E</b>     <b>Am</b>    <b>F</b>     <b>C</b>\n` +
          `al amor amando a Jesús en el hermano\n` +
          `<b>G7</b>\n` +
          `todos en paz. <span class="preview-reserved">(Bis)</span></span>`
        : `<b>Do</b>           <b>Sol7</b> <b>Do</b> <b>Do7</b>\n` +
          `A la paz por el perdón,\n` +
          `   <b>Fa</b>     <b>Sol</b> <b>Do</b>  <b>Do7</b>\n` +
          `al perdón por el amor,\n\n` +
          `<span class="preview-estribillo">` +
          `   <b>Fa</b>    <b>Mi</b>    <b>lam</b>   <b>Fa</b>    <b>Do</b>\n` +
          `al amor amando a Jesús en el hermano\n` +
          `<b>Sol7</b>\n` +
          `todos en paz. <span class="preview-reserved">(Bis)</span></span>`;

    preview.innerHTML =
        `<div class="preview-song-title">A la paz por el perdón</div>` +
        `<div class="preview-song-artist">Brotes de Olivo</div>` +
        `<div class="preview-song-info">` +
            `<div>Tono: <b>${tone}</b></div>` +
            `<div class="muted">Cejilla: no</div>` +
            `<div class="muted">Transpuesta: no</div>` +
        `</div>` +
        `<div class="preview-song-body">${lyricsHtml}</div>`;
}

document.addEventListener('DOMContentLoaded', () => {
    // Botón volver atrás
    const backBtn = document.getElementById('btn-back-config');
    if (backBtn) {
        backBtn.addEventListener('click', (e) => {
            if (window.history.length > 1 && document.referrer && document.referrer.startsWith(window.location.origin)) {
                e.preventDefault();
                window.history.back();
            }
        });
    }

    // 1. TEMA (Automático / Claro / Oscuro)
    const themeBtns = document.querySelectorAll('#tema button[data-theme-choice]');
    function applyTheme(choice) {
        localStorage.setItem('theme', choice);
        if (choice === 'dark' || choice === 'light') {
            document.documentElement.setAttribute('data-theme', choice);
        } else {
            document.documentElement.removeAttribute('data-theme');
        }
        themeBtns.forEach((b) => b.classList.toggle('selected', b.dataset.themeChoice === choice));
        if (!localStorage.getItem('chordColor')) {
            syncColorUI('default');
        }
    }
    themeBtns.forEach((b) => b.addEventListener('click', () => applyTheme(b.dataset.themeChoice)));

    // 2. CIFRADO (Toggle deslizante on/off Europeo / Americano)
    const cifradoSwitch = document.getElementById('cifrado-switch');
    function applyCifrado(choice) {
        notation[0] = choice === AMERICAN ? AMERICAN : EUROPE;
        localStorage.setItem('notation', JSON.stringify(notation));
        const isRight = notation[0] === AMERICAN;
        if (cifradoSwitch) {
            cifradoSwitch.classList.toggle('is-right', isRight);
            cifradoSwitch.setAttribute('aria-checked', String(isRight));
        }
        renderPreview();
    }
    if (cifradoSwitch) {
        cifradoSwitch.addEventListener('click', () => {
            applyCifrado(notation[0] === EUROPE ? AMERICAN : EUROPE);
        });
    }

    // 3. COLOR DE ACORDES
    const swatches = document.querySelectorAll('#chord-swatches .color-swatch');
    const picker = document.getElementById('chord-color-picker');
    const hexLabel = document.getElementById('chord-color-hex');
    const btnReset = document.getElementById('btn-reset-color');

    function syncColorUI(savedVal) {
        const isDefault = !savedVal || savedVal === 'default';
        const effectiveHex = isDefault ? getDefaultThemeChordHex() : savedVal;
        if (picker) picker.value = effectiveHex.toLowerCase();
        if (hexLabel) hexLabel.textContent = isDefault ? 'Por defecto' : effectiveHex.toUpperCase();
        swatches.forEach((s) => {
            const c = s.dataset.color;
            const active = isDefault ? c === 'default' : c.toLowerCase() === effectiveHex.toLowerCase();
            s.classList.toggle('selected', active);
        });
    }

    function applyChordColor(val) {
        if (!val || val === 'default') {
            localStorage.removeItem('chordColor');
            document.documentElement.style.removeProperty('--chord');
            syncColorUI('default');
        } else if (/^#[0-9a-fA-F]{6}$/.test(val)) {
            localStorage.setItem('chordColor', val);
            document.documentElement.style.setProperty('--chord', val);
            syncColorUI(val);
        }
    }

    swatches.forEach((s) => s.addEventListener('click', () => applyChordColor(s.dataset.color)));
    if (picker) {
        picker.addEventListener('input', () => applyChordColor(picker.value));
    }
    if (btnReset) {
        btnReset.addEventListener('click', () => applyChordColor('default'));
    }

    // Inicializar estado
    applyTheme(localStorage.getItem('theme') || 'auto');
    applyCifrado(notation[0]);
    applyChordColor(localStorage.getItem('chordColor') || 'default');

    // 4. MODO ADMINISTRADOR (TOKEN GITHUB)
    const tokenInput = document.getElementById('gh-token-input');
    const btnSaveToken = document.getElementById('btn-save-gh-token');
    const btnClearToken = document.getElementById('btn-clear-gh-token');
    const tokenStatus = document.getElementById('gh-token-status');
    const adminActions = document.getElementById('admin-panel-actions');

    function syncTokenUI(msg = '', cls = '') {
        const saved = (localStorage.getItem('sf_gh_token') || '').trim();
        if (tokenInput) {
            tokenInput.value = saved ? '••••••••••••••••••••' : '';
            tokenInput.placeholder = saved ? 'Token guardado' : 'github_pat_...';
        }
        if (btnClearToken) btnClearToken.classList.toggle('hidden', !saved);
        if (adminActions) adminActions.classList.toggle('hidden', !saved);
        if (tokenStatus) {
            tokenStatus.className = `admin-token-status ${cls}`.trim();
            tokenStatus.textContent = msg || (saved ? 'Modo administrador activo en este dispositivo.' : '');
        }
    }

    if (tokenInput) {
        tokenInput.addEventListener('focus', () => {
            if (tokenInput.value.startsWith('••••')) tokenInput.value = '';
        });
    }

    if (btnSaveToken) {
        btnSaveToken.addEventListener('click', async () => {
            const raw = (tokenInput ? tokenInput.value : '').trim();
            if (!raw || raw.startsWith('••••')) {
                syncTokenUI('Introduce un token de GitHub válido.', 'err');
                return;
            }
            btnSaveToken.disabled = true;
            syncTokenUI('Verificando permisos en GitHub...');
            try {
                const res = await fetch('https://api.github.com/repos/jesusmuve18/SF_songs', {
                    headers: {
                        Authorization: `Bearer ${raw}`,
                        Accept: 'application/vnd.github+json',
                    },
                });
                if (!res.ok) {
                    throw new Error(res.status === 401 ? 'Token inválido o caducado.' : `Error de GitHub (${res.status}).`);
                }
                const repo = await res.json();
                if (repo.permissions && repo.permissions.push === false) {
                    throw new Error('El token no tiene permiso de escritura (Contents: Read and write) en SF_songs.');
                }
                localStorage.setItem('sf_gh_token', raw);
                syncTokenUI('Token verificado y guardado correctamente.', 'ok');
            } catch (err) {
                syncTokenUI(err.message || 'No se pudo verificar el token.', 'err');
            } finally {
                btnSaveToken.disabled = false;
            }
        });
    }

    if (btnClearToken) {
        btnClearToken.addEventListener('click', () => {
            localStorage.removeItem('sf_gh_token');
            syncTokenUI('Token eliminado de este dispositivo.');
        });
    }

    syncTokenUI();
});
