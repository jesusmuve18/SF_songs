import { cleanHost, createMixer, forgetSettings, isOnMobileData, permissionState, readSettings, saveSettings } from './modules/mesa.mjs';
import { abrirCopia, crearCopia, recuperarCopia } from './modules/copia_seguridad.mjs';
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
const isInstalled = () => window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;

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

// COPIA DE SEGURIDAD
{
    const input = document.getElementById('backup-file');
    const status = document.getElementById('backup-status');
    const say = (text, kind = '') => {
        status.textContent = text;
        status.className = `admin-token-status ${kind}`;
    };
    const count = (n) => (n === 1 ? '1 sesión' : `${n} sesiones`);

    document.getElementById('btn-backup-save').addEventListener('click', () => {
        const now = new Date();
        const copy = crearCopia(now);
        const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([JSON.stringify(copy, null, 1)], { type: 'application/json' }));
        link.download = `canciones-copia-${day}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        say(`Copia descargada, con ${count(copy.sesiones.length)}. Guárdala fuera de este dispositivo.`, 'ok');
    });

    document.getElementById('btn-backup-load').addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
        const [file] = input.files;
        input.value = ''; // para poder elegir otra vez el mismo
        if (!file) return;
        try {
            const copy = await abrirCopia(file);
            const { nuevas, repetidas } = recuperarCopia(copy);
            sessionStorage.setItem('copia-recuperada', `Copia recuperada: ${nuevas > 0 ? `${count(nuevas)} más` : 'ninguna sesión nueva'}${repetidas > 0 ? ` (${count(repetidas)} ya ${repetidas === 1 ? 'estaba' : 'estaban'})` : ''}. Los ajustes son los de la copia.`);
            location.reload(); // para que se vean los ajustes
        } catch (err) {
            say(err.name === 'QuotaExceededError' ? 'No queda sitio en este navegador para guardar la copia.' : err.message, 'err');
        }
    });

    const done = sessionStorage.getItem('copia-recuperada');
    sessionStorage.removeItem('copia-recuperada');
    if (done) {
        say(done, 'ok');
        document.getElementById('btn-backup-save').scrollIntoView({ block: 'center' });
    }
}

// MESA DE SONIDO
{
    const input = document.getElementById('mesa-host');
    const status = document.getElementById('mesa-status');
    const clear = document.getElementById('btn-mesa-clear');
    let mixer = null;
    const say = (text, kind = '') => {
        status.textContent = text;
        status.className = `admin-token-status ${kind}`;
    };
    const toggle = document.getElementById('mesa-switch');
    const showSettings = () => {
        const { host, isOn } = readSettings();
        input.value = host;
        clear.classList.toggle('hidden', !host);
        document.getElementById('mesa-switch-row').classList.toggle('hidden', !host);
        toggle.classList.toggle('is-right', isOn);
        toggle.setAttribute('aria-checked', String(isOn));
    };
    showSettings();
    toggle.addEventListener('click', () => {
        const isOn = !readSettings().isOn;
        saveSettings({ isOn });
        showSettings();
        if (!isOn) {
            mixer?.close();
            mixer = null;
        }
        say(isOn ? 'El micrófono saldrá en las canciones.' : 'Oculto. La dirección y vuestra selección se quedan guardadas.');
    });

    const connectedText = () => {
        const groups = mixer.usedGroups().map((id) => mixer.nameOf(id));
        return `Conectada. ${groups.length > 0 ? `Grupos: ${groups.join(', ')}.` : 'No tiene grupos con canales.'} En las canciones, pulsa el micrófono para silenciar o activar; mantenlo pulsado para ver el panel.`;
    };

    async function connect() {
        const host = cleanHost(input.value);
        if (!host) {
            say('Escribe una dirección de red local, como 192.168.1.50.', 'err');
            return;
        }
        if (host !== readSettings().host) saveSettings({ host, channels: [], isKnown: false });
        saveSettings({ isOn: true });
        showSettings();
        mixer?.close();
        const permission = await permissionState(host);
        if (permission === 'unsupported') {
            say('Este navegador no deja que una web se conecte a la mesa. Usa Chrome o Edge actualizados, en Android o en ordenador.', 'err');
            return;
        }
        if (permission === 'denied') {
            say('El navegador tiene bloqueado el acceso a tu red local. Actívalo en los ajustes de esta web, en el icono a la izquierda de la dirección.', 'err');
            return;
        }
        if (isOnMobileData()) {
            say('Dirección guardada. Ahora estás con datos móviles: conéctate a la wifi de la mesa para usarla.');
            return;
        }
        say('Buscando la mesa… Si el navegador pregunta si puede acceder a tu red local, acepta.');
        mixer = createMixer(host, () => {
            if (mixer.getStatus() === 'open') say(connectedText(), 'ok');
            else if (mixer.getStatus() === 'error') say('No se encuentra. Comprueba la dirección y que estás en la wifi de la mesa. La dirección queda guardada.', 'err');
        });
    }
    document.getElementById('btn-mesa-save').addEventListener('click', connect);
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') connect(); });
    clear.addEventListener('click', () => {
        mixer?.close();
        forgetSettings();
        showSettings();
        say('Quitada. El micrófono ya no saldrá en las canciones.');
    });
}
