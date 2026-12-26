/**
 * Conexión con una mesa Soundcraft Ui (12, 16 o 24R) de la red local, por el mismo websocket que usa su propia web.
 * Los mensajes son texto: `3:::SETD^i.0.mute^1` silencia el primer canal. Al conectar, la mesa manda todo su estado,
 * y después cada cambio que hace cualquiera. Protocolo: https://fmalcher.github.io/soundcraft-ui/more/howitworks
 *
 * La web va por https y la mesa no. Chrome y Edge lo permiten solo con direcciones IP privadas y tras pedir permiso
 * («acceder a otros dispositivos de tu red local»); Safari y Firefox lo bloquean.
 */
const SETTINGS_KEY = 'mesaSonido';
const CONNECT_MS = 5000;
const SILENCE_MS = 5000; // la mesa manda los niveles sin parar: si calla este tiempo, se ha perdido la red
const WANTED = /^(?:(?:i|l|p|s|v)\.\d+\.(?:name|mute|mix|mgmask|stereoIndex)|mgmask)$/;
const KINDS = { i: 'Canal', l: 'Línea', p: 'Reproductor', s: 'Subgrupo', v: 'VCA' };
// Grupos de silencio de la mesa: son bits de `mgmask`
const GROUPS = { 'mg.0': 'Grupo de silencio 1', 'mg.1': 'Grupo de silencio 2', 'mg.2': 'Grupo de silencio 3', 'mg.3': 'Grupo de silencio 4', 'mg.4': 'Grupo de silencio 5', 'mg.5': 'Grupo de silencio 6', 'mg.23': 'Silenciar todo' };
const ALL_BIT = 23;

/** { host, channels: ['i.0', 'mg.1', …], isKnown: si alguna vez se ha conectado } */
export function readSettings() {
    try {
        return { host: '', channels: [], isKnown: false, ...JSON.parse(localStorage.getItem(SETTINGS_KEY)) };
    } catch {
        return { host: '', channels: [], isKnown: false };
    }
}

export const saveSettings = (changes) => localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...readSettings(), ...changes }));
export const forgetSettings = () => localStorage.removeItem(SETTINGS_KEY);

/** Dirección válida: una IP de red local, que es lo único a lo que el navegador deja conectarse. */
export function cleanHost(text) {
    const host = String(text).trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::\d{1,5})?$/);
    if (!m || m.slice(1, 5).some((n) => Number(n) > 255)) return '';
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) ? host : '';
}

/** 'granted' | 'prompt' | 'denied' | 'unsupported' */
export async function permissionState() {
    if (!window.isSecureContext) return 'granted'; // una página http no necesita permiso
    for (const name of ['local-network', 'local-network-access']) {
        try {
            return (await navigator.permissions.query({ name })).state;
        } catch { /* este navegador no conoce ese nombre */ }
    }
    return 'unsupported';
}

/** Ganancia en dB de una posición del fader (0..1), con la misma curva que la mesa. */
export function faderToDb(v) {
    const amplitude = (v < 0.055 ? Math.sin(28.559933214452666 * v) : 1)
        * Math.exp((23.90844819639692 + (-26.23877598214595 + (12.195249692570245 - 0.4878099877028098 * v) * v) * v) * v) * 2.676529517952372e-4;
    return amplitude < 1e-10 ? -Infinity : Math.round(200 * Math.log10(amplitude)) / 10;
}

const UNITY = 0.7647; // posición del fader a 0 dB

/** Se conecta y se mantiene conectada hasta close(). onChange() avisa de cualquier cambio de estado o de valores. */
export function createMixer(host, onChange) {
    const values = new Map();
    let socket = null;
    let status = 'connecting'; // connecting | open | error
    let isClosed = false;
    let retry = null;
    let watch = null;
    let pending = false;

    const notify = () => {
        if (pending) return;
        pending = true;
        setTimeout(() => { pending = false; if (!isClosed) onChange(); }, 40); // al conectar llegan miles de valores
    };
    const setStatus = (next) => {
        if (status !== next) { status = next; notify(); }
    };

    function read(line) {
        const m = line.match(/^SET[DS]\^([^^]+)\^([\s\S]*)$/);
        if (!m || !WANTED.test(m[1])) return;
        values.set(m[1], line[3] === 'D' ? Number(m[2]) : m[2]);
        notify();
    }

    function connect() {
        clearTimeout(retry);
        let ws;
        try {
            ws = new WebSocket(`ws://${host}`);
        } catch {
            setStatus('error');
            return;
        }
        socket = ws;
        let lastSeen = 0;
        let isTalkative = false; // manda mensajes sin que se le pregunte: entonces su silencio significa algo
        let openedAt = 0;
        const giveUp = setTimeout(() => { if (ws.readyState !== WebSocket.OPEN) lost(); }, CONNECT_MS);

        function lost() {
            if (socket !== ws) return;
            socket = null;
            clearTimeout(giveUp);
            clearInterval(watch);
            ws.close();
            if (isClosed) return;
            setStatus('error');
            retry = setTimeout(connect, 2500);
        }
        ws.onopen = () => {
            clearTimeout(giveUp);
            openedAt = Date.now();
            values.clear(); // la mesa lo manda todo otra vez
            clearInterval(watch);
            watch = setInterval(() => {
                if (isTalkative && Date.now() - lastSeen > SILENCE_MS) lost();
                else if (ws.readyState === WebSocket.OPEN) ws.send('3:::ALIVE');
            }, 1000);
            saveSettings({ isKnown: true });
        };
        ws.onmessage = ({ data }) => {
            lastSeen = Date.now();
            if (lastSeen - openedAt > 3000) isTalkative = true;
            if (typeof data !== 'string' || !data.startsWith('3:::')) return;
            if (data.startsWith('3:::VU') || data.startsWith('3:::RTA')) return; // niveles: decenas por segundo
            setStatus('open');
            for (const line of data.slice(4).split('\n')) read(line);
        };
        ws.onclose = lost;
        ws.onerror = lost;
    }

    /** Cambia un valor. Devuelve false si no hay conexión: quien llama tiene que saberlo. */
    function send(key, value) {
        if (status !== 'open' || socket?.readyState !== WebSocket.OPEN) return false;
        socket.send(`3:::SETD^${key}^${value}`);
        values.set(key, value); // la mesa no devuelve lo que manda uno mismo
        notify();
        return true;
    }

    const groupBit = (id) => 2 ** Number(id.slice(3));
    const hasBit = (mask, bit) => Math.floor((mask || 0) / bit) % 2 === 1;

    /** El canal y, si está enlazado en estéreo, su pareja. */
    function linked(id) {
        const [kind, n] = id.split('.');
        const side = values.get(`${id}.stereoIndex`);
        if (side !== 0 && side !== 1) return [id];
        return [id, `${kind}.${Number(n) + (side === 0 ? 1 : -1)}`];
    }

    connect();

    return {
        getStatus: () => status,

        /** Todos los canales de la mesa y los grupos de silencio: [{ id, name }]. */
        list() {
            const ids = [...values.keys()].map((key) => key.match(/^((\w)\.(\d+))\.mix$/)).filter(Boolean)
                .sort((a, b) => 'ilpsv'.indexOf(a[2]) - 'ilpsv'.indexOf(b[2]) || a[3] - b[3]).map((m) => m[1]);
            return [...ids, ...(values.has('mgmask') ? Object.keys(GROUPS) : [])].map((id) => ({ id, name: this.nameOf(id) }));
        },

        nameOf(id) {
            if (GROUPS[id]) return GROUPS[id];
            const [kind, n] = id.split('.');
            return values.get(`${id}.name`) || `${KINDS[kind] || ''} ${Number(n) + 1}`;
        },

        /** { isMuted, byGroup, level, db }; null si aún no se conoce. */
        get(id) {
            const mask = values.get('mgmask') || 0;
            if (GROUPS[id]) return values.has('mgmask') ? { isMuted: hasBit(mask, groupBit(id)), byGroup: false, level: null } : null;
            if (!values.has(`${id}.mix`)) return null;
            const own = values.get(`${id}.mgmask`) || 0;
            const byGroup = hasBit(mask, 2 ** ALL_BIT) || Object.keys(GROUPS).some((group) => hasBit(mask, groupBit(group)) && hasBit(own, groupBit(group)));
            const level = values.get(`${id}.mix`);
            return { isMuted: Boolean(values.get(`${id}.mute`)), byGroup, level, db: faderToDb(level) };
        },

        setMuted(id, isMuted) {
            if (GROUPS[id]) {
                const mask = values.get('mgmask') || 0;
                const bit = groupBit(id);
                return hasBit(mask, bit) === isMuted || send('mgmask', mask + (isMuted ? bit : -bit));
            }
            return linked(id).map((one) => send(`${one}.mute`, isMuted ? 1 : 0)).every(Boolean);
        },

        /** Sube o baja un paso (algo menos de 1 dB en la zona normal). canPass: si puede pasar de 0 dB. */
        step(id, direction, canPass) {
            const level = values.get(`${id}.mix`);
            if (level === undefined) return false;
            let next = Math.max(0, Math.min(1, level + direction * 0.015));
            if (direction > 0 && !canPass && level < UNITY && next > UNITY) next = UNITY;
            if (direction > 0 && !canPass && level >= UNITY) return false;
            return linked(id).map((one) => send(`${one}.mix`, Math.round(next * 1e4) / 1e4)).every(Boolean);
        },

        close() {
            isClosed = true;
            clearTimeout(retry);
            clearInterval(watch);
            socket?.close();
            socket = null;
        },
    };
}
