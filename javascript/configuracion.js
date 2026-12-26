import { ask, isEnabled, isSupported } from './modules/sin_conexion.mjs';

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

    preview.innerHTML = `<div class="preview-song-body">${lyricsHtml}</div>`;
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

// INSTALAR: el navegador avisa con este evento de que se puede, y prompt() abre su ventana. Vale una sola vez.
let installEvent = null;
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault(); // aquí ya está el botón
    installEvent = ev;
});
window.addEventListener('appinstalled', () => {
    installEvent = null;
    document.getElementById('btn-install').classList.add('hidden');
    showInstallHelp('Instalada: ya tienes el icono en este dispositivo.');
});

function showInstallHelp(text) {
    const help = document.getElementById('install-help');
    help.textContent = text;
    help.classList.remove('hidden');
}

document.getElementById('btn-install').addEventListener('click', async () => {
    document.getElementById('install-help').classList.add('hidden');
    if (!installEvent) {
        showInstallHelp('El navegador no ofrece instalarla ahora: puede que ya lo esté. Si no, abre su menú (⋮) y busca «Instalar» o «Añadir a pantalla de inicio».');
        return;
    }
    const event = installEvent;
    installEvent = null;
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'dismissed') showInstallHelp('No se ha instalado. Si cambias de idea, recarga esta página y vuelve a pulsar el botón.');
});

// SIN CONEXIÓN
(async () => {
    const status = document.getElementById('offline-status');
    const button = document.getElementById('btn-offline-check');
    if (!isEnabled) {
        status.textContent = isSupported ? 'Solo se activa en la web publicada.' : 'Este navegador no permite usar la web sin conexión.';
        return;
    }
    const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    document.getElementById('offline-iphone').classList.toggle('hidden', !isApple || navigator.standalone === true);
    document.getElementById('btn-install').classList.toggle('hidden', isApple || isInstalled()); // en Apple se hace con «Compartir»
    const when = (at) => new Date(at).toLocaleString('es', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    const show = ({ comprobado }) => {
        status.textContent = `Todo guardado: puedes usar las canciones, los salmos y los acordes sin internet. Última comprobación: ${when(comprobado)}.`;
        button.classList.remove('hidden');
    };
    status.textContent = 'Guardando las canciones en este dispositivo…';
    show(await ask('estado'));
    button.addEventListener('click', async () => {
        button.disabled = true;
        const result = await ask('comprobar');
        button.disabled = false;
        if (result.error) status.textContent = 'No hay conexión: se queda lo que ya estaba guardado.';
        else {
            show(result);
            status.textContent += result.hayNovedades ? ' Había novedades y ya están guardadas.' : ' No había nada nuevo.';
        }
    });
})();
