/**
 * Conexión con una mesa Soundcraft Ui (12, 16 o 24R) de la red local, por el mismo websocket que usa su propia web.
 * Los mensajes son texto: `3:::SETD^i.0.mute^1` silencia el primer canal. Al conectar, la mesa manda todo su estado,
 * y después cada cambio que hace cualquiera. Protocolo: https://fmalcher.github.io/soundcraft-ui/more/howitworks
 *
 * La web va por https y la mesa no. Chrome y Edge lo permiten solo con direcciones IP privadas y tras pedir permiso
 * («acceder a otros dispositivos de tu red local»); Safari y Firefox lo bloquean. Y si la conexión la abre la página, la
 * marca como no segura; por eso, donde se puede, la abre sw.js y aquí solo se le mandan y reciben mensajes.
 */
const SETTINGS_KEY = 'mesaSonido';
const CONNECT_MS = 5000;
const SILENCE_MS = 5000; // la mesa manda los niveles sin parar: si calla este tiempo, se ha perdido la red
const WANTED = /^(?:[ilpfsv]\.\d+\.(?:name|mute|mix|mgmask|forceunmute|stereoIndex|vca|subgroup)|mg\.\d\.name|mgmask)$/;
const KINDS = { i: 'Canal', l: 'Línea', p: 'Reproductor', f: 'Efecto', s: 'Subgrupo', v: 'VCA' };
// Grupos de silencio: `mgmask` dice cuáles están activados (un bit cada uno) e `i.0.mgmask` a cuáles pertenece un canal.
// MUTE ALL y MUTE FX son otros dos bits, que afectan a todos los canales y a todos los efectos.
const MUTE_GROUPS = ['mg.0', 'mg.1', 'mg.2', 'mg.3', 'mg.4', 'mg.5'];
const ALL = 'mg.23';
const FX = 'mg.22';
const isMuteGroup = (id) => id.startsWith('mg.');

const DEFAULTS = { host: '', channels: [], isKnown: false, isOn: true };

/** { host, channels: ['i.0', 'mg.1', …], isKnown: si alguna vez se ha conectado, isOn: si sale en las canciones } */
export function readSettings() {
    try {
        return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY)) };
    } catch {
        return DEFAULTS;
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
export async function permissionState(host) {
    // No hace falta en una página http ni con el simulador (scripts/mesa-simulada.mjs), que sirve también la web
    if (!window.isSecureContext || host === location.host) return 'granted';
    for (const name of ['local-network', 'local-network-access']) {
        try {
            return (await navigator.permissions.query({ name })).state;
        } catch { /* este navegador no conoce ese nombre */ }
    }
    return 'unsupported';
}

/** Con datos móviles seguro que no se llega a la mesa: ni se intenta. */
export const isOnMobileData = () => navigator.connection?.type === 'cellular';

/** Hace que el navegador pida el permiso, si puede llegar a la mesa. Con fetch no marca la página como no segura. */
async function askPermission(host) {
    await fetch(`http://${host}/`, { mode: 'no-cors', targetAddressSpace: 'local', signal: AbortSignal.timeout(20000) }).catch(() => {});
    return permissionState(host);
}

/** Como un WebSocket, pero abierto por sw.js. */
class WorkerSocket {
    constructor(host, worker) {
        const id = `${Date.now()}-${Math.random()}`;
        const { port1, port2 } = new MessageChannel();
        this.readyState = WebSocket.CONNECTING;
        this.port = port1;
        let lastAnswer = Date.now();
        const close = () => {
            if (this.readyState === WebSocket.CLOSED) return;
            this.readyState = WebSocket.CLOSED;
            clearInterval(this.timer);
            port1.close();
            this.onclose?.();
        };
        port1.onmessage = ({ data }) => {
            lastAnswer = Date.now();
            if (data.abierta) {
                this.readyState = WebSocket.OPEN;
                this.onopen?.();
            } else if (data.datos !== undefined) this.onmessage?.({ data: data.datos });
            else if (data.cerrada) close();
        };
        worker.postMessage({ tipo: 'mesa', id, host }, [port2]);
        this.timer = setInterval(() => {
            if (Date.now() - lastAnswer > 9000) close(); // sw.js se ha parado o se ha actualizado: se abrirá otra
            else worker.postMessage({ tipo: 'mesa-viva', id });
        }, 3000);
    }

    send(text) { this.port.postMessage({ enviar: text }); }

    close() {
        if (this.readyState === WebSocket.CLOSED) return;
        this.port.postMessage({ cerrar: true });
        this.readyState = WebSocket.CLOSED;
        clearInterval(this.timer);
    }
}

const getWorker = () => (location.protocol === 'https:' ? navigator.serviceWorker?.controller : null);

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

    async function connect() {
        clearTimeout(retry);
        const worker = getWorker();
        if (worker && await permissionState(host) === 'prompt' && await askPermission(host) !== 'granted') {
            if (isClosed) return;
            setStatus('error');
            retry = setTimeout(connect, 2500);
            return;
        }
        if (isClosed) return;
        const ws = worker ? new WorkerSocket(host, worker) : new WebSocket(`ws://${host}`);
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
    const channels = () => [...values.keys()].map((key) => key.match(/^([ilpfsv]\.\d+)\.mix$/)?.[1]).filter(Boolean)
        .sort((a, b) => 'ilpfsv'.indexOf(a[0]) - 'ilpfsv'.indexOf(b[0]) || a.slice(2) - b.slice(2)); // como en la mesa
    const ofKind = (kind) => channels().filter((id) => id.startsWith(`${kind}.`));
    const isActive = (group) => hasBit(values.get('mgmask'), groupBit(group));

    /** Grupos activados que están silenciando un canal. */
    function silencers(id) {
        if (values.get(`${id}.forceunmute`)) return []; // se ha abierto a propósito aunque su grupo esté en silencio
        const groups = MUTE_GROUPS.filter((group) => isActive(group) && hasBit(values.get(`${id}.mgmask`), groupBit(group)));
        const vca = values.get(`${id}.vca`);
        return [...groups, ...(isActive(ALL) ? [ALL] : []), ...(id.startsWith('f.') && isActive(FX) ? [FX] : []),
            ...(vca >= 0 && values.get(`v.${vca}.mute`) ? [`v.${vca}`] : [])];
    }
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

        /** Todo lo que se puede elegir, por apartados: [{ title, ids }]. */
        sections() {
            return [
                { title: 'Grupos de silencio', ids: values.has('mgmask') ? [...MUTE_GROUPS, FX, ALL] : [] },
                { title: 'Grupos VCA', ids: ofKind('v') },
                { title: 'Subgrupos', ids: ofKind('s') },
                { title: 'Canales', ids: ['i', 'l', 'p', 'f'].flatMap(ofKind) },
            ].filter(({ ids }) => ids.length > 0);
        },

        /** Canales de un grupo de silencio, un VCA o un subgrupo. */
        members(id) {
            const n = Number(id.split('.')[1]);
            if (MUTE_GROUPS.includes(id)) return channels().filter((one) => hasBit(values.get(`${one}.mgmask`), groupBit(id)));
            if (id.startsWith('v.')) return channels().filter((one) => values.get(`${one}.vca`) === n);
            if (id.startsWith('s.')) return channels().filter((one) => values.get(`${one}.subgroup`) === n);
            return [];
        },

        /** Los grupos que se están usando en la mesa: los de silencio o, si no hay, los VCA o los subgrupos. */
        usedGroups() {
            const used = (ids) => ids.filter((id) => this.members(id).length > 0);
            return [MUTE_GROUPS, ofKind('v'), ofKind('s')].map(used).find((ids) => ids.length > 0) || [];
        },

        nameOf(id) {
            if (id === ALL) return 'Silenciar toda la mesa';
            if (id === FX) return 'Silenciar los efectos';
            if (isMuteGroup(id)) return values.get(`${id}.name`) || `Grupo ${Number(id.slice(3)) + 1}`; // como los botones MUTE GROUPS de la mesa
            const [kind, n] = id.split('.');
            return values.get(`${id}.name`) || `${KINDS[kind] || ''} ${Number(n) + 1}`;
        },

        /** { isMuted, silencers: grupos que lo silencian, level, db }; null si aún no se conoce. */
        get(id) {
            if (isMuteGroup(id)) return values.has('mgmask') ? { isMuted: isActive(id), silencers: [], level: null } : null;
            if (!values.has(`${id}.mix`)) return null;
            const level = values.get(`${id}.mix`);
            return { isMuted: Boolean(values.get(`${id}.mute`)), silencers: silencers(id), level, db: faderToDb(level) };
        },

        /** Canales de un grupo que seguirían callados aunque el grupo se active: tienen su propio silencio. */
        mutedMembers(id) {
            return this.members(id).filter((one) => values.get(`${one}.mute`));
        },

        setMuted(id, isMuted) {
            if (isMuteGroup(id)) {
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
