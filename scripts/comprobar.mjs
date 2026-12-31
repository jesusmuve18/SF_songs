#!/usr/bin/env node
/**
 * Comprueba que todo funciona antes de publicar. Lo llama el panel al subir a GitHub y también GitHub en cada subida
 * (.github/workflows/comprobar.yml).
 *
 *   node scripts/comprobar.mjs            todo
 *   node scripts/comprobar.mjs --rapido   solo los archivos, sin abrir el navegador
 *   node scripts/comprobar.mjs --solo=mesa solo las comprobaciones que llevan esa palabra en el nombre
 *   node scripts/comprobar.mjs --ci       en GitHub: no exige las bases de datos al día (se rehacen allí mismo)
 *
 * Trabaja sobre una copia temporal: no toca nada del proyecto, ni los puertos ni el navegador de quien lo usa. Para
 * abrir las páginas necesita Chrome o Chromium (o su ruta en CHROME) y Node 22. Termina con 1 si algo falla.
 */
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { findLongLines, MAX_LINE_LENGTH, validateMarkup } from '../javascript/modules/marcas.mjs';
import { celebrationLabel, psalmsByEvent } from '../javascript/modules/celebraciones.mjs';
import { psalmError } from '../javascript/modules/salmos_comun.mjs';

const run = promisify(execFile);
const ROOT = path.resolve(import.meta.dirname, '..');
const flags = new Set(process.argv.slice(2));
const isCi = flags.has('--ci');
const only = process.argv.find((arg) => arg.startsWith('--solo='))?.slice(7).toLowerCase() || '';
const TEST_MS = 60000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json' };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-comprobar-'));
const site = path.join(tmp, 'SF_songs');
const children = [];
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function cleanUp() {
    for (const child of children) child.kill('SIGKILL');
    try {
        fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch { /* algún proceso lo está soltando: es una carpeta temporal */ }
}
process.on('exit', cleanUp);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));

// ---------------------------------------------------------------- resultados

let failures = 0;
const warnings = [];

const shorten = (list, max = 8) => (list.length > max ? [...list.slice(0, max), `… y ${list.length - max} más`] : list);

/** Hace una comprobación. Falla si lanza un error o si devuelve una lista de problemas con algo dentro. */
async function check(name, action) {
    if (!name.toLowerCase().includes(only)) return;
    const start = Date.now();
    let problems;
    try {
        problems = await action() || [];
    } catch (err) {
        problems = [err.message];
    }
    if (problems.length > 0) failures++;
    console.log(`${problems.length > 0 ? '✗' : '✓'} ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
    for (const problem of shorten(problems)) console.log(`    ${problem}`);
}

function expect(condition, message) {
    if (!condition) throw new Error(message);
}

// ---------------------------------------------------------------- copia temporal

async function copySite() {
    const { stdout } = await run('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: ROOT, maxBuffer: 32 * 1024 * 1024 });
    for (const file of stdout.split('\0')) {
        if (!file || !fs.existsSync(path.join(ROOT, file))) continue;
        fs.mkdirSync(path.dirname(path.join(site, file)), { recursive: true });
        fs.copyFileSync(path.join(ROOT, file), path.join(site, file));
    }
    await run('git', ['init', '-q'], { cwd: site }); // el panel pregunta por los cambios
}

const listFiles = (dir) => fs.readdirSync(path.join(site, dir), { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && !entry.parentPath.includes(`${path.sep}.git`))
    .map((entry) => path.relative(site, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));

const read = (file, base = site) => fs.readFileSync(path.join(base, file), 'utf8');

// ---------------------------------------------------------------- archivos

function checkSongs() {
    const problems = [];
    const ids = new Map();
    const aliases = [];
    const long = [];
    for (const file of listFiles('data/songs').filter((f) => f.endsWith('.json'))) {
        let song;
        try {
            song = JSON.parse(read(file));
        } catch (err) {
            problems.push(`${file}: no se puede leer (${err.message})`);
            continue;
        }
        const id = path.basename(file, '.json');
        if (ids.has(id)) problems.push(`${file}: tiene la misma dirección que ${ids.get(id)}`);
        ids.set(id, file);
        for (const alias of song.aliases || []) aliases.push([alias, file]);
        if (!song.title?.trim()) problems.push(`${file}: no tiene título`);
        if (!song.content?.trim()) problems.push(`${file}: no tiene letra`);
        for (const [name, text] of [['', song.content], [' (reducida)', song.reducedContent]]) {
            if (typeof text !== 'string') continue;
            for (const { line, message } of validateMarkup(text)) problems.push(`${file}${name}: línea ${line}, ${message}`);
            if (findLongLines(text).length > 0) long.push(id + name);
        }
    }
    for (const [alias, file] of aliases) if (ids.has(alias)) problems.push(`${file}: su dirección antigua ${alias} es la de otra canción`);
    if (long.length > 0) warnings.push(`Canciones con líneas de más de ${MAX_LINE_LENGTH} caracteres: ${long.join(', ')}`);
    return problems;
}

/** Lo que se genera tiene que coincidir con lo que está guardado; si no, se publicaría algo antiguo. */
async function checkGenerated() {
    const problems = [];
    const outputs = [
        ['build-db.js', ['data/db.json', 'data/cantoral-db.json']],
        ['build-salmos-db.js', ['data/salmos-db.json', 'data/cantoral-salmos.json']],
        ['build-cantorales-page.js', ['cantorales.html']],
        ['build-sw.js', ['sw.js']],
    ];
    for (const [script, files] of outputs) {
        await run(process.execPath, [`scripts/${script}`], { cwd: site });
        const clean = (text) => text.replace(/\?v=\d+/g, '');
        // Lo demás lo rehace el panel al publicar; las bases de datos, GitHub
        if (isCi && files[0].startsWith('data/')) continue;
        for (const file of files) if (clean(read(file)) !== clean(read(file, ROOT))) problems.push(`${file} no está al día: ejecuta node scripts/${script}`);
    }
    return problems;
}

async function checkCode() {
    const problems = [];
    const files = ['javascript', 'admin', 'scripts'].flatMap(listFiles).concat('sw.js').filter((f) => /\.m?js$/.test(f) && f !== 'scripts/comprobar.mjs');
    const exists = (from, ref) => fs.existsSync(path.join(site, path.dirname(from), ref));
    const queue = [...files];
    await Promise.all(Array.from({ length: 4 }, async () => {
        for (let file = queue.pop(); file; file = queue.pop()) {
            const text = read(file);
            const isModule = file.endsWith('.mjs') || /^(?:import|export)\s/m.test(text);
            const target = isModule && !file.endsWith('.mjs') ? path.join(tmp, `${file.replaceAll('/', '_')}.mjs`) : path.join(site, file);
            if (!target.startsWith(site)) fs.writeFileSync(target, text);
            await run(process.execPath, ['--check', target]).catch((err) => problems.push(`${file}: ${err.stderr.match(/\w*Error: .*/)?.[0] || 'no se puede leer'}`));
            for (const [, ref] of text.matchAll(/(?:^import\s*|\bfrom\s*|\bimport\()['"](\.[^'"]+)['"]/gm)) {
                if (!exists(file, ref)) problems.push(`${file}: importa ${ref}, que no existe`);
            }
        }
    }));
    for (const file of fs.readdirSync(site).filter((f) => f.endsWith('.html'))) {
        for (const [, ref] of read(file).matchAll(/(?:src|href)=["'](?!https?:|data:|mailto:|#|\/)([^"'?#]+)/g)) if (!exists(file, ref)) problems.push(`${file}: usa ${ref}, que no existe`);
    }
    return problems;
}

// ---------------------------------------------------------------- navegador

/** Servidor de la web en /SF_songs/, como en GitHub Pages. */
function serve() {
    const server = http.createServer((req, res) => {
        const { pathname } = new URL(req.url, 'http://localhost');
        const file = path.join(tmp, path.normalize(decodeURIComponent(pathname)));
        if (!file.startsWith(site) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return res.writeHead(404).end();
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        return fs.createReadStream(file).pipe(res);
    });
    return new Promise((resolve) => { server.listen(0, '127.0.0.1', () => resolve(server)); });
}

const urlOf = (server) => `http://localhost:${server.address().port}/SF_songs/`;

/** Un puerto libre para los programas que lo reciben en PORT. */
async function freePort() {
    const server = http.createServer();
    await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    const { port } = server.address();
    await new Promise((resolve) => { server.close(resolve); });
    return port;
}

async function startProgram(script) {
    const port = await freePort();
    children.push(spawn(process.execPath, [path.join(site, script)], { cwd: site, stdio: 'ignore', env: { ...process.env, PORT: String(port), XDG_CACHE_HOME: path.join(tmp, 'cache') } }));
    const base = `http://localhost:${port}/`;
    for (let i = 0; i < 100; i++) {
        if (await fetch(base).then((res) => res.ok, () => false)) return base;
        await sleep(100);
    }
    throw new Error(`${script} no arranca`);
}

function findChrome() {
    const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'];
    const inPath = (process.env.PATH || '').split(path.delimiter).flatMap((dir) => names.map((name) => path.join(dir, name)));
    return [process.env.CHROME, ...inPath, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((file) => file && fs.existsSync(file));
}

/** Conversación con Chrome (Chrome DevTools Protocol). */
async function connect(address) {
    const socket = new WebSocket(address);
    await new Promise((resolve, reject) => {
        socket.onopen = resolve;
        socket.onerror = () => reject(new Error('Chrome no responde'));
    });
    const waiting = new Map();
    const listeners = new Set();
    let count = 0;
    socket.onmessage = ({ data }) => {
        const message = JSON.parse(data);
        if (!message.id) return listeners.forEach((listener) => listener(message));
        const { resolve, reject } = waiting.get(message.id);
        waiting.delete(message.id);
        return message.error ? reject(new Error(message.error.message)) : resolve(message.result);
    };
    return {
        listen: (listener) => listeners.add(listener),
        send: (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => {
            waiting.set(++count, { resolve, reject });
            socket.send(JSON.stringify({ id: count, method, params, sessionId }));
        }),
    };
}

async function startChrome(file) {
    const profile = path.join(tmp, 'chrome');
    const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1400,900'];
    if (process.env.CI) args.push('--no-sandbox');
    const child = spawn(file, [...args, 'about:blank'], { stdio: 'ignore' });
    children.push(child);
    const closed = new Promise((resolve) => { child.on('exit', resolve); });
    for (let i = 0; i < 150; i++) {
        const [port, address] = (fs.existsSync(path.join(profile, 'DevToolsActivePort')) ? fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8') : '').split('\n');
        if (address) {
            const chrome = await connect(`ws://127.0.0.1:${port}${address}`);
            // Cerrado por las buenas, suelta su carpeta y se puede borrar
            chrome.close = () => Promise.race([Promise.all([chrome.send('Browser.close').catch(() => {}), closed]), sleep(3000)]);
            return chrome;
        }
        await sleep(100);
    }
    throw new Error('Chrome no arranca');
}

/** Una pestaña con su propio almacenamiento. Apunta los errores de los programas y los archivos propios que faltan. */
async function openTab(chrome) {
    const { browserContextId } = await chrome.send('Target.createBrowserContext');
    const { targetId } = await chrome.send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await chrome.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => chrome.send(method, params, sessionId);
    const problems = [];
    let where = '';
    const note = (text) => problems.push(`${where}: ${text}`);
    chrome.listen(({ sessionId: from, method, params }) => {
        if (from !== sessionId) return;
        if (method === 'Runtime.exceptionThrown') note((params.exceptionDetails.exception?.description || params.exceptionDetails.text).split('\n').slice(0, 2).join(' '));
        if (method === 'Network.responseReceived' && params.response.status >= 400 && params.response.url.startsWith('http://localhost')) note(`${params.response.status} en ${new URL(params.response.url).pathname}`);
        if (method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
    });
    for (const domain of ['Page', 'Runtime', 'Network']) await send(`${domain}.enable`);
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });

    const tab = { send, problems, where: () => where };
    tab.run = async (code) => {
        const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true, userGesture: true });
        if (exceptionDetails) throw new Error(`${where}: ${(exceptionDetails.exception?.description || exceptionDetails.text).split('\n')[0]}`);
        return result.value;
    };
    /** Espera a que se cumpla algo en la página. */
    tab.until = async (condition, what, limitMs = 15000) => {
        const start = Date.now();
        while (Date.now() - start < limitMs) {
            if (await tab.run(`return Boolean(${condition})`).catch(() => false)) return;
            await sleep(60);
        }
        throw new Error([`${where}: no se consigue «${what}»`, ...problems].join(' · '));
    };
    tab.go = async (url) => {
        where = new URL(url).pathname.split('/').pop() || 'inicio';
        await send('Page.navigate', { url: 'about:blank' }); // si solo cambia lo de detrás de #, no se recargaría
        await tab.until("location.href === 'about:blank'", 'cerrar la página anterior'); // si no, anularía la siguiente
        await send('Page.navigate', { url });
        await tab.until("location.href !== 'about:blank' && document.readyState === 'complete'", 'cargar'); // puede llevar a otra página
    };
    tab.click = (selector) => tab.run(`const n = document.querySelector(${JSON.stringify(selector)}); if (!n) throw new Error('falta ' + ${JSON.stringify(selector)}); n.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));`);
    return tab;
}

/** Comprobación en una pestaña nueva, con tiempo máximo. Los errores de los programas cuentan como fallo. */
const inTab = (chrome, name, action) => check(name, async () => {
    const tab = await openTab(chrome);
    let timer;
    const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Tarda demasiado (en ${tab.where()})`)), TEST_MS); });
    try {
        await Promise.race([action(tab), limit]);
    } finally {
        clearTimeout(timer);
    }
    return tab.problems;
});

const SONGS = ['adorando_sonido-joven', 'al-encuentro_brotes-de-olivo', 'amaos_kairoi'];

/** Tres canciones y un salmo que existan: si se renombran las habituales, sirven otras. */
function pickSongs() {
    const { songs } = JSON.parse(read('data/db.json'));
    const usual = SONGS.map((id) => songs.find((song) => song.id === id)).filter(Boolean);
    const chosen = [...new Set([...usual, ...songs.filter((song) => !song.hidden && song.tone)])].slice(0, 3);
    const [psalm] = JSON.parse(read('data/salmos-db.json')).salmos;
    return [
        ...chosen.map((song) => ({ titulo: song.title, autor: song.author, href: `./cancion.html?id=${encodeURIComponent(song.id)}` })),
        { titulo: psalm.titulo, autor: '', href: `./salmo.html?id=${encodeURIComponent(psalm.id)}` },
    ];
}

const setSessions = (tab, sessions) => tab.run(`localStorage.setItem('sesiones', ${JSON.stringify(JSON.stringify(sessions))})`);
const title = "document.querySelector('#title')?.textContent";

function browserChecks(chrome, base, songs) {
    const inWeb = (name, action) => inTab(chrome, name, action);
    const session = ['Misa de prueba', ...songs];
    const [first, second] = songs;
    return [
        () => inWeb('Las páginas se abren sin errores', async (tab) => {
            const pages = [...read('sw.js').matchAll(/const (?:PAGINAS|SOLO_EN_LINEA) = \[(.*?)\]/g)].flatMap(([, list]) => list.match(/[\w-]+\.html/g));
            expect(pages.length > 9, 'No se encuentra la lista de páginas en sw.js');
            pages.push('404.html');
            for (const page of pages) {
                await tab.go(base + page + (page === 'cancion.html' ? `?id=${first.href.split('id=')[1]}` : page === 'salmo.html' ? `?id=${songs[3].href.split('id=')[1]}` : ''));
                await sleep(500);
                const broken = await tab.run("return [...document.images].filter((i) => i.getAttribute('src') && i.complete && !i.naturalWidth).map((i) => i.getAttribute('src'))");
                expect(broken.length === 0, `${page}: no se ven ${broken.join(', ')}`);
                expect(!await tab.run('return document.documentElement.scrollWidth > innerWidth + 1') || page === 'cantorales.html', `${page}: se sale por un lado en el móvil`);
            }
        }),
        ...[['cancion', 'canciones', 'db.json', 'songs'], ['salmo', 'salmos', 'salmos-db.json', 'salmos']].map(([kind, plural, file, key]) => () => inWeb(`Todos los ${plural === 'salmos' ? 'salmos' : 'textos de canciones'} se pintan y se transponen`, async (tab) => {
            await tab.go(`${base}${kind}.html?id=${songs[kind === 'salmo' ? 3 : 0].href.split('id=')[1]}`);
            await tab.until(`${title} && document.querySelector('#song-body').textContent.trim()`, 'ver la primera');
            const bad = await tab.run(`
                const { prepare } = await import('./javascript/modules/pintar_${kind}.mjs');
                const { cancion } = await import('./javascript/modules/cancion.mjs');
                const list = (await (await fetch('./data/${file}')).json()).${key};
                const bad = [];
                for (const { id, titulo, title } of list) {
                    try {
                        (await prepare(id))();
                        cancion.incTone(1);
                        const text = document.querySelector('#cuerpo').innerText;
                        if (document.querySelector('#title').textContent !== (title ?? titulo)) bad.push(id + ': no sale su título');
                        else if (/undefined|NaN|\\[object/.test(text)) bad.push(id + ': hay un acorde o un dato que no se entiende');
                        cancion.clear();
                    } catch (err) { bad.push(id + ': ' + err.message); }
                }
                return bad;`);
            tab.problems.push(...bad);
            if (kind !== 'salmo') return;
            const recorded = JSON.parse(read('data/salmos-db.json')).salmos.find(({ audio }) => /^[\w-]{20,}\|/.test(audio));
            await tab.run(`(await (await import('./javascript/modules/pintar_salmo.mjs')).prepare('${recorded.id}'))()`);
            expect(await tab.run("return document.querySelectorAll('#song-topbar .grabacion-boton').length === 1 && document.querySelector('.grabaciones').hidden && !document.querySelector('.grabaciones iframe')"), 'No sale el reproductor de la grabación, o se carga sin pulsarlo');
            const played = await tab.run(`
                const { settings } = await import('./javascript/modules/grabaciones.mjs');
                const open = () => document.querySelector('.grabacion-boton').click();
                const until = async (isDone) => { for (let i = 0; i < 50 && !isDone(); i++) await new Promise((ok) => setTimeout(ok, 100)); return isDone(); };
                const second = new Uint8Array(44 + 8000).fill(128); // un segundo de silencio
                const view = new DataView(second.buffer);
                for (const [at, text] of [[0, 'RIFF'], [8, 'WAVE'], [12, 'fmt '], [36, 'data']]) [...text].forEach((c, k) => view.setUint8(at + k, c.charCodeAt(0)));
                for (const [at, value] of [[4, 8036], [16, 16], [24, 8000], [28, 8000], [40, 8000]]) view.setUint32(at, value, true);
                for (const [at, value] of [[20, 1], [22, 1], [32, 1], [34, 8]]) view.setUint16(at, value, true);
                const file = URL.createObjectURL(new Blob([second], { type: 'audio/wav' }));
                const { source } = settings;
                settings.source = () => file;
                open();
                const isRead = await until(() => document.querySelector('[data-time="total"]').textContent === '0:01');
                settings.source = () => 'blob:no-existe';
                (await (await import('./javascript/modules/pintar_salmo.mjs')).prepare('${recorded.id}'))();
                open();
                const isReplaced = await until(() => document.querySelector('.grabaciones.is-drive iframe'));
                settings.source = source;
                return [isRead, Boolean(isReplaced)];`);
            expect(played.every(Boolean), `El reproductor de las grabaciones falla, o no deja paso al de Drive (${played})`);
        })),
        () => inWeb('Buscar una canción', async (tab) => {
            await tab.go(`${base}indice.html`);
            await tab.until("document.querySelectorAll('#indice li').length > 100", 'ver el índice');
            await tab.run(`const s = document.querySelector('#buscador'); s.value = ${JSON.stringify(first.titulo)}; s.dispatchEvent(new Event('input', { bubbles: true }))`);
            await tab.until(`document.querySelector('#indice li')?.innerText.includes(${JSON.stringify(first.titulo)}) && document.querySelectorAll('#indice li').length < 100`, 'encontrarla');
        }),
        () => inWeb('Tocar una sesión', async (tab) => {
            await tab.go(`${base}sesiones.html`);
            await setSessions(tab, [session]);
            await tab.go(`${base}sesiones.html#sesion=0`);
            await tab.click('.empezar-sesion');
            await tab.until(`${title} === ${JSON.stringify(first.titulo)}`, 'empezar');
            await tab.click('#inc-tone');
            await tab.click('#inc-capo');
            for (const { titulo } of songs.slice(1)) {
                await tab.click('.sesion-flecha:last-of-type');
                await tab.until(`${title} === ${JSON.stringify(titulo)} && !document.querySelector('.es-pasada')`, `pasar a ${titulo}`);
                await sleep(80);
            }
            await tab.click('button.sesion-hoja');
            await tab.click('.sesion-opcion');
            await tab.until(`${title} === ${JSON.stringify(first.titulo)}`, 'volver a la primera con la lista');
            await tab.until("document.querySelector('[data-ajuste=tono] i')?.textContent === '+1 st'", 'recordar el tono de la canción en la sesión');
            expect(await tab.run('return JSON.parse(localStorage.sesiones)[0].slice(2).every((s) => !s.ajustes)'), 'Los ajustes de una canción han pasado a otra');
        }),
        () => inWeb('Gestos con los dedos', async (tab) => {
            await tab.go(`${base}${first.href.replace("./", "")}`);
            await tab.until(`${title} === ${JSON.stringify(first.titulo)}`, 'abrir la canción');
            await tab.run(`const node = document.querySelector('#title');
                const send = (type, ended, ...xs) => {
                    const touches = xs.map((clientX, identifier) => new Touch({ identifier, target: node, clientX, clientY: 300 }));
                    node.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: ended ? [] : touches, changedTouches: touches }));
                };
                window.dedos = { send, tap: (...xs) => { send('touchstart', false, ...xs); send('touchend', true, ...xs); } };`);
            const isOpen = () => tab.run("return !document.querySelector('#contenedor-tools').classList.contains('hidden')");
            await tab.run('dedos.tap(100, 200); dedos.tap(100, 200)');
            expect(await isOpen(), 'Dos toques con dos dedos no abren los ajustes');
            await tab.run('dedos.tap(100, 200); dedos.tap(100, 200)');
            expect(!await isOpen(), 'Dos toques con dos dedos no cierran los ajustes');
            const speed = () => tab.run("return Number(document.querySelector('#scroll-speed-value').textContent)");
            const had = await speed();
            await tab.run("dedos.send('touchstart', false, 100, 200)");
            await tab.until("document.querySelector('.speed-bar-open')", 'ver la velocidad con dos dedos quietos');
            await tab.run("dedos.send('touchmove', false, 130, 230); dedos.send('touchend', true, 130, 230)");
            expect(await speed() === had + 10, 'Mover los dos dedos no cambia la velocidad');
            await tab.run('dedos.tap(100); dedos.tap(100)');
            await tab.until("document.querySelector('#pauseButton').src.includes('pause')", 'que la letra avance con dos toques');
        }),
        () => inWeb('Editar una sesión y su copia de seguridad', async (tab) => {
            await tab.go(`${base}sesiones.html`);
            await setSessions(tab, [session]);
            await tab.go(`${base}sesiones.html#sesion=0`);
            await tab.click('#editar-sesion');
            await tab.click('#cambiar-icono');
            await tab.click('.icon-picker-btn[data-icon-key="gold"]');
            await tab.run("const t = document.querySelector('#titulo-sesion'); t.focus(); t.textContent = 'Otro título'; t.blur()");
            await tab.click('#eliminar-cancion');
            await tab.click('.adv-btn-danger');
            await tab.until("document.querySelectorAll('.cancion-editable').length === 3", 'quitar una canción');
            await tab.click('#add-cancion');
            await tab.until("document.querySelector('#lista-canciones-add li')", 'ver canciones para añadir');
            await tab.click('#add-switch');
            await tab.until("document.querySelector('#lista-salmos-add li')", 'ver salmos para añadir');
            expect(await tab.run("return document.querySelectorAll('#lista-salmos-add .salmo-hoy-titulo').length") === 1, 'No sale el salmo de la próxima celebración');
            await tab.click('#lista-salmos-add .salmo-hoy-main');
            await tab.click('#cerrar-add');
            await tab.until("document.querySelectorAll('.cancion-editable').length === 4", 'añadir un salmo sin salir de la edición');
            expect(await tab.run("return JSON.parse(localStorage.sesiones)[0].at(-1).href.startsWith('./salmo.html?id=')"), 'El salmo no se añade a la sesión');
            await tab.click('#guardar-sesion');
            await tab.click('#add-cancion');
            await tab.until("document.querySelector('#lista-canciones-add li:not(.is-added)')", 'ver canciones para añadir sin editar');
            const count = () => tab.run('return JSON.parse(localStorage.sesiones)[0].length');
            const had = await count();
            await tab.click('#lista-canciones-add li:not(.is-added)');
            expect(await count() === had + 1, 'La canción no se añade con un toque');
            const saved = await tab.run('return localStorage.sesiones');
            await tab.click('#lista-canciones-add li.is-added');
            expect(await count() === had, 'La canción no se quita con otro toque');
            await tab.click('#pagina-principal');
            expect(await tab.run("return document.querySelectorAll('.sesion-portada:not(.es-edicion)').length") === 1, 'Al terminar de añadir no se vuelve a la sesión');
            expect(saved !== await tab.run('return localStorage.sesiones'), 'La sesión no cambia');
            expect(await tab.run("return document.querySelector('.sesion-portada h2').textContent") === 'Otro título', 'No se guarda el título');
            const before = await tab.run('return localStorage.sesiones');

            await tab.click('#pagina-principal');
            await tab.click('#nueva-sesion');
            await tab.until("document.querySelector('.adv-modal input')", 'pedir el nombre de la sesión nueva');
            await tab.run("document.querySelector('.adv-modal input').value = 'Nueva'");
            await tab.click('.adv-modal:has(input) .adv-btn-apply');
            await tab.until("document.querySelector('.add-titulo') && location.hash === '#sesion=1'", 'añadir canciones a la sesión nueva');
            await tab.run(`localStorage.sesiones = ${JSON.stringify(before)}`);

            await tab.go(`${base}config.html`);
            const downloads = path.join(tmp, 'descargas');
            fs.mkdirSync(downloads);
            await tab.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
            await tab.run("localStorage.setItem('sf_gh_token', 'secreto')");
            await tab.click('#btn-backup-save');
            let file;
            for (let i = 0; i < 100 && !file; i++) {
                await sleep(50);
                file = fs.readdirSync(downloads).find((name) => name.endsWith('.json'));
            }
            expect(file, 'No se descarga la copia');
            expect(!fs.readFileSync(path.join(downloads, file), 'utf8').includes('secreto'), 'La copia lleva el token de administrador');
            await tab.run('localStorage.clear()');
            await tab.go(`${base}config.html`);
            const { root } = await tab.send('DOM.getDocument');
            const { nodeId } = await tab.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#backup-file' });
            await tab.send('DOM.setFileInputFiles', { nodeId, files: [path.join(downloads, file)] });
            await tab.until("document.querySelector('#backup-status').textContent.startsWith('Copia recuperada')", 'recuperar la copia');
            expect(await tab.run('return localStorage.sesiones') === before, 'La copia no devuelve las mismas sesiones');
            expect(await tab.run('return JSON.parse(localStorage.sesion_iconos)["Otro título"]') === 'gold', 'La copia no devuelve las imágenes');
        }),
        () => inWeb('Usar la web sin conexión', async (tab) => {
            const server = await serve(); // uno aparte, para poder apagarlo
            const own = urlOf(server);
            await tab.go(`${own}index.html?sin-conexion=probar`);
            await tab.until('navigator.serviceWorker.controller', 'guardar la web');
            await tab.until("(await caches.keys()).length > 1 && await caches.match(new URL('data/db.json', location.href).href, { ignoreSearch: true })", 'guardar las canciones');
            server.closeAllConnections();
            await new Promise((resolve) => { server.close(resolve); });
            await tab.go(`${own}cancion.html?id=${second.href.split('id=')[1]}`);
            await tab.until(`${title} === ${JSON.stringify(second.titulo)}`, 'abrir una canción');
            await tab.go(`${own}sesiones.html`);
            await tab.until("document.querySelector('#nueva-sesion')", 'abrir las sesiones');
        }),
        () => inWeb('Silenciar la mesa de sonido (simulada)', async (tab) => {
            const mixer = await startProgram('scripts/mesa-simulada.mjs');
            await tab.go(`${mixer}config.html`);
            await tab.run("localStorage.setItem('mesaSonido', JSON.stringify({ host: location.host, channels: [], isKnown: true }))");
            await tab.go(`${mixer}cancion.html?id=${first.href.split('id=')[1]}`);
            const state = "document.querySelector('#mesa-boton')?.dataset.state";
            await tab.until(`['live', 'muted'].includes(${state})`, 'conectar');
            const before = await tab.run(`return ${state}`);
            await tab.click('#mesa-boton');
            await tab.until(`${state} === '${before === 'live' ? 'muted' : 'live'}'`, 'cambiar al pulsar');
        }),
        ...[0, 1].map((half) => () => inWeb(`El tutorial de la web, ${half + 1}.ª mitad`, async (tab) => {
            // Con el reloj acelerado y sin animaciones
            await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
            await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: 'if (window === top) { const wait = setTimeout; window.setTimeout = (action, ms, ...args) => wait(action, ms > 10000 ? ms : ms / 12, ...args); }' });
            await tab.go(`${base}index.html`);
            await setSessions(tab, [session]);
            const before = await tab.run('return JSON.stringify(localStorage)');
            await tab.go(`${base}tutorial.html`);
            const entries = await tab.run('return history.length');
            const count = await tab.run("return document.querySelectorAll('#ficha-pasos option').length");
            for (let i = half * Math.ceil(count / 2); i < Math.min(count, (half + 1) * Math.ceil(count / 2)); i++) {
                await tab.run(`delete document.body.dataset.done; const p = document.querySelector('#ficha-pasos'); p.value = '${i}'; p.dispatchEvent(new Event('change'))`);
                await tab.until(`document.body.dataset.done === '${i}'`, `terminar el paso ${i + 1}`);
                const said = await tab.run("return document.querySelector('.tu-caption').textContent");
                expect(!said, `Paso ${i + 1}: ${said}`);
            }
            expect(await tab.run('return history.length') === entries, 'El tutorial deja páginas en el historial: «atrás» no saldría de él');
            expect(await tab.run('return JSON.stringify(localStorage)') === before, 'El tutorial cambia los datos de quien lo mira');
        })),
        () => inWeb('Crear un cantoral en la página pública', async (tab) => {
            await tab.go(`${base}cantorales.html`);
            await checkBook(tab);
        }),
        // Seguidas, y no a la vez: la segunda cambia de nombre una canción que la primera podría estar leyendo
        async () => {
            await inWeb('Crear un cantoral en el panel', async (tab) => {
                const panel = await startProgram('admin/server.js');
                await tab.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
                await tab.go(`${panel}cantorales`);
                await checkBook(tab);
            });
            await inWeb('El panel y sus páginas', async (tab) => {
                const panel = await startProgram('admin/server.js');
                await tab.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
                for (const page of ['', 'editor', 'acordes-admin', 'salmos-admin']) {
                    await tab.go(panel + page);
                    await sleep(500);
                    if (page !== 'editor' && page !== 'salmos-admin') continue;
                    await tab.click('#btn-open-git');
                    await tab.until("document.querySelector('#git-branch').textContent !== '...' && document.querySelector('#git-commit-msg').value", `abrir la ventana de subir a GitHub en ${page}`);
                    await tab.click('#btn-cancel-git');
                }
                await tab.until("document.querySelector('#sa-salmo').value", 'abrir el primer salmo');
                await checkPsalmMarks(tab, 'sa');
                await checkSplit(tab, '#sa-salmo', '#sa-split');
                expect(await tab.run("return document.querySelector('#sa-btn-save').disabled"), 'El panel deja guardar un salmo con líneas largas');
                await tab.until("document.querySelector('#preview-frame').contentDocument?.querySelector('#song-body b')", 'ver la vista previa del salmo');
                const psalm = { titulo: 'Prueba', celebraciones: [{ tiempo: 'Adviento', dia: 'Domingo 1', ciclos: ['A', 'C'] }], salmodia: 'Do  lam\nSeñor', salmo: 'x'.repeat(45) };
                const savePsalm = (salmo) => fetch(`${panel}api/salmo/save`, { method: 'POST', body: JSON.stringify(salmo) });
                expect((await savePsalm(psalm)).status === 400, 'El panel guarda un salmo con líneas largas');
                expect((await savePsalm({ ...psalm, salmo: 'Corta', celebraciones: [{ tiempo: 'Adviento', dia: 'Domingo 1', ciclos: [] }] })).status === 400, 'El panel guarda un salmo sin ciclo');
                expect((await savePsalm({ ...psalm, salmo: 'Corta' })).ok, 'El panel no guarda un salmo bien escrito');
                // Un salmo que se canta varios días se guarda una vez y sale una por cada uno, con su dirección
                const { salmos: psalms } = JSON.parse(read('data/salmos-db.json'));
                const listed = (await (await fetch(`${panel}api/salmos`)).json()).salmos;
                const badlyMarked = listed.find(({ id, hasErrors }) => hasErrors !== Boolean(psalmError(JSON.parse(read(`data/salmos/${id}.json`)))));
                expect(!badlyMarked, `La biblioteca no señala bien si ${badlyMarked?.id} tiene errores`);
                const events = psalmsByEvent(psalms);
                const repeated = new Set(events.map(({ id }) => id)).size !== events.length;
                expect(!repeated, 'Dos celebraciones de los salmos tienen la misma dirección');
                const inBooks = JSON.parse(read('data/cantoral-salmos.json')).sections.flatMap((s) => s.songs);
                const notThere = events.find((s) => s.lyrics && !inBooks.some(({ slug, author }) => slug === s.id && author.includes(s.celebraciones[0].dia)));
                expect(!notThere, `${notThere?.id} no está en los cantorales`);
                const joined = psalms.find((s) => s.aliases?.length > 0 && s.celebraciones.length > 1);
                if (joined) {
                    for (const event of events.filter(({ source }) => source === joined.id)) {
                        await tab.go(`${panel}salmo.html?id=${event.id}`);
                        const day = JSON.stringify(celebrationLabel(event.celebraciones[0]));
                        await tab.until(`${title} === ${JSON.stringify(joined.titulo)} && document.querySelector('#artist').textContent.endsWith(${day})`, 'abrir un salmo en cada una de sus celebraciones');
                    }
                    await tab.go(`${panel}salmos.html`);
                    await tab.until("document.querySelector('#salmos-lista li')", 'ver la lista de salmos');
                    const listedIds = await tab.run("return [...document.querySelectorAll('#salmos-lista a')].map((a) => new URL(a.href).searchParams.get('id'))");
                    expect(listedIds.join() === events.map(({ id }) => id).join(), 'La lista de salmos no tiene uno por cada celebración');
                }
                await tab.go(`${panel}editor`);
                await tab.until("document.querySelector('#song-list li')", 'ver la biblioteca');
                await checkSplit(tab, '#input-content', '#btn-split');
                // Se puede pegar una letra sin adaptar: se marca y no deja guardar, pero no impide escribir
                await tab.run("const t = document.querySelector('#input-content'); t.value = ''; t.focus()");
                await tab.send('Input.insertText', { text: `Do  lam\n${'x'.repeat(60)}\nCorta` });
                expect(await tab.run("return document.querySelector('#input-content').value.length === 74 && document.querySelectorAll('.letra-mal').length === 1 && document.querySelector('#btn-save').disabled"), 'El editor de canciones no deja pegar líneas largas, o no las marca');
                // Acordes: la posición por defecto va primero, y en el mástil se ponen dedos y cejillas con el ratón
                await tab.go(`${panel}acordes-admin`);
                await tab.until("document.querySelector('#chords-list li')", 'ver los acordes');
                const { chords } = JSON.parse(read('data/chords.json'));
                const unsorted = Object.keys(chords).findIndex((key) => chords[key].diagrams.findIndex((d) => d.primary) > 0);
                if (unsorted >= 0) {
                    expect(await tab.run(`const all = [...document.querySelectorAll('#chords-list li')];
                        return all.every((_, i) => {
                            document.querySelectorAll('#chords-list li')[i].click();
                            const tabs = [...document.querySelectorAll('.diag-tab')];
                            return tabs.findIndex((t) => t.textContent.includes('★')) <= 0;
                        })`), 'En el gestor de acordes, la posición por defecto no sale la primera');
                }
                const { fretWindow } = await import('../javascript/modules/chord_svg.mjs');
                for (const [notes, start, count] of [['X32010', 1, 3], ['X24442', 2, 3], ['799877', 7, 3], ['133211', 1, 3], ['XX0144', 1, 4], ['X35564', 3, 4]]) {
                    const { startFret, numFrets } = fretWindow(notes);
                    expect(startFret === start && numFrets === count, `El diagrama ${notes} enseña ${numFrets} trastes desde el ${startFret}`);
                }
                await tab.click('#btn-new-chord');
                // El mástil es el modo de partida. Pulsar su botón ya puesto pasaría a los números
                const drag = (from, to, fret) => tab.run(`const board = document.querySelector('.de-board');
                    board.setPointerCapture = () => {};
                    const fire = (type, string) => {
                        const box = board.firstElementChild.getBoundingClientRect();
                        const scale = box.width / 228;
                        board.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, clientX: box.x + (34 + string * 34) * scale, clientY: box.y + (38 + (${fret} - 0.5) * 40) * scale }));
                    };
                    fire('pointerdown', ${from}); fire('pointermove', ${to}); fire('pointerup', ${to});`);
                await drag(0, 5, 1);
                for (const [string, fret, finger] of [[1, 3, 3], [2, 3, 4], [3, 2, 2]]) {
                    await drag(string, string, fret);
                    await tab.click(`[data-finger="${finger}"]`);
                }
                await tab.click('[data-mode="numbers"]');
                const drawn = await tab.run(`const values = (box) => [...document.querySelectorAll(box + ' input')].map((i) => i.value).join(' ');
                    return [values('#notes-grid'), values('#fingers-grid'), values('.barre-row')].join(' / ')`);
                expect(drawn === '1 3 3 2 1 1 / 1 3 4 2 1 1 / 1 1 6', `El mástil del gestor de acordes no dibuja bien un Fa: ${drawn}`);
                // Dos cejillas, la segunda sobre el extremo de la primera, y el dedo elegido en el dibujo de la mano
                await tab.click('[data-mode="board"]');
                for (const string of [1, 2, 3]) await drag(string, string, 1);
                await drag(0, 5, 1);
                await drag(2, 5, 3);
                await tab.click('.de-hand [data-finger="4"]');
                await tab.click('[data-mode="numbers"]');
                const two = await tab.run(`const values = (box) => [...document.querySelectorAll(box + ' input')].map((i) => i.value).join(' ');
                    return [values('#notes-grid'), values('#fingers-grid'), [...document.querySelectorAll('.barre-row')].map((row) => [...row.querySelectorAll('input')].map((i) => i.value).join(' ')).join(' + ')].join(' / ')`);
                expect(two === '1 1 3 3 3 3 / 1 1 4 4 4 4 / 1 1 6 + 3 1 4', `El mástil del gestor de acordes no deja poner dos cejillas: ${two}`);
                const { validateChordDiagram } = await import('../javascript/modules/chord_svg.mjs');
                expect(validateChordDiagram({ notes: 'X35555', fingers: 'X13333', barres: [{ fret: 3, from: 1, to: 5 }, { fret: 5, from: 1, to: 4 }] }).length === 0, 'Un acorde con dos cejillas no se da por bueno');
                expect(validateChordDiagram({ notes: 'X35550', fingers: 'X1333X', barres: [{ fret: 3, from: 1, to: 5 }] }).length > 0, 'Se da por buena una cejilla sobre una cuerda al aire');
                // Copiar y descargar: el SVG se abre solo y la imagen sale del tamaño previsto
                const saved = await tab.run(`const files = [];
                    const link = HTMLAnchorElement.prototype.click;
                    HTMLAnchorElement.prototype.click = function () { files.push(fetch(this.href).then((r) => r.blob()).then((blob) => [this.download, blob])); };
                    for (const type of ['svg', 'png']) document.querySelector('[data-export="save-' + type + '"]').click();
                    for (let i = 0; i < 50 && files.length < 2; i++) await new Promise((r) => setTimeout(r, 100));
                    HTMLAnchorElement.prototype.click = link;
                    const [[svgName, svg], [pngName, png]] = await Promise.all(files);
                    const doc = new DOMParser().parseFromString(await svg.text(), 'image/svg+xml');
                    const image = await createImageBitmap(png);
                    return [svgName, doc.documentElement.nodeName, doc.documentElement.outerHTML.includes('var('), pngName, image.width].join(' ')`);
                expect(saved === 'acorde.svg svg false acorde.png 1040', `Descargar un acorde no da lo esperado: ${saved}`);
                // Al abrir un acorde que ya existe, lo dibujado se le añade
                const kept = await tab.run(`const base = document.querySelector('#in-base');
                    base.value = 'C';
                    base.dispatchEvent(new Event('input', { bubbles: true }));
                    document.querySelector('#btn-notice').click();
                    return [document.querySelectorAll('.diag-tab').length, [...document.querySelectorAll('#notes-grid input')].map((i) => i.value).join(' ')].join(' / ')`);
                expect(kept === `${chords.C.diagrams.length + 1} / 1 1 3 3 3 3`, `Al abrir un acorde que ya existe se pierde lo dibujado: ${kept}`);
                await tab.run('window.onbeforeunload = null');
                await tab.go(`${panel}categorias`);
                await tab.until("document.querySelector('.cat-tag')", 'ver las categorías');
                await tab.click('.cat-tag:not(.selected)');
                await tab.until("document.querySelector('#cat-status').textContent === 'Guardado'", 'guardar una categoría');
                // Guardar una canción sin cambiar nada no puede alterar lo que ya tenía
                const [{ section, filename }] = JSON.parse(read('data/db.json')).songs.filter((s) => s.id === first.href.split('id=')[1]).map((s) => ({ section: s.section, filename: `${s.id}.json` }));
                const file = `data/songs/${section}/${filename}`;
                const before = read(file);
                const answer = await fetch(`${panel}api/save`, { method: 'POST', body: JSON.stringify({ ...JSON.parse(before), section, originalSection: section, originalFilename: filename }) });
                const after = JSON.parse(read(file));
                const lost = Object.entries(JSON.parse(before)).filter(([key, value]) => JSON.stringify(after[key]) !== JSON.stringify(value)).map(([key]) => key);
                expect(answer.ok && lost.length === 0, `Guardar ${file} sin cambiar nada modifica: ${lost.join(', ') || answer.status}`);
                // Al cambiarle el título, los enlaces de antes la siguen encontrando
                const renamed = await fetch(`${panel}api/save`, { method: 'POST', body: JSON.stringify({ ...after, title: 'Título de prueba', section, originalSection: section, originalFilename: filename }) });
                const old = filename.replace('.json', '');
                expect(renamed.ok && JSON.parse(read('data/db.json')).songs.some((s) => s.title === 'Título de prueba' && s.aliases?.includes(old)), 'Al cambiar el título se pierde la dirección antigua');
                await tab.go(`${panel}cancion.html?id=${old}`);
                await tab.until(`${title} === 'Título de prueba'`, 'abrir una canción por su dirección antigua');
                // Otra página abierta en el navegador no puede dar órdenes al panel
                const foreign = await fetch(`${panel}api/song/tags`, { method: 'POST', headers: { Origin: 'https://example.com' }, body: '{}' });
                expect(foreign.status === 403, 'El panel acepta órdenes de otras webs');
            });
        },
        () => inWeb('Editar una canción y un salmo desde el móvil', async (tab) => {
            await tab.go(`${base}editar.html`);
            await tab.run("localStorage.setItem('sf_gh_token', 'prueba')");
            for (const [page, search, field] of [['editar', 'me-search', 'me-content'], ['editar-salmos', 'ms-search', 'ms-salmo']]) {
                await tab.go(`${base}${page}.html`);
                await tab.until("document.querySelector('.me-song-list li')", `ver la lista de ${page}`);
                // Hace de GitHub: da los archivos de aquí y apunta lo que se guarda
                await tab.run(`
                    const real = window.fetch;
                    window.sent = [];
                    window.fetch = async (url, options = {}) => {
                        const file = String(url).split('/contents/')[1]?.split('?')[0];
                        if (!file) return real(url, options);
                        if (options.method !== 'GET') {
                            window.sent.push({ method: options.method, file: decodeURIComponent(file), ...JSON.parse(options.body) });
                            return new Response(JSON.stringify({ content: { sha: 'nuevo' } }));
                        }
                        const bytes = new Uint8Array(await (await real('./' + file)).arrayBuffer());
                        return new Response(JSON.stringify({ sha: 'viejo', content: btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')) }));
                    };`);
                const isMarked = await tab.run(`
                    const { listItem } = await import('./javascript/modules/editor_movil.mjs');
                    return [true, undefined].map((hasErrors) => listItem({ number: 1, title: '', details: [], hasErrors }).classList.contains('has-errors')).join();`);
                expect(isMarked === 'true,false', 'La lista del móvil no señala lo que tiene errores');
                if (page === 'editar-salmos') { // uno que se pueda guardar
                    const psalms = JSON.parse(read('data/salmos-db.json')).salmos.map(({ id }) => JSON.parse(read(`data/salmos/${id}.json`)));
                    const right = psalms.find((s) => !psalmError(s));
                    if (!right) continue;
                    await tab.run(`const n = document.querySelector('#${search}'); n.value = ${JSON.stringify(right.titulo)}; n.dispatchEvent(new Event('input', { bubbles: true }))`);
                    const at = psalms.filter((s) => s.titulo === right.titulo).findIndex((s) => s.id === right.id);
                    await tab.run(`document.querySelectorAll('.me-song-list li')[${at}].click()`);
                } else await tab.click('.me-song-list li');
                await tab.until(`document.querySelector('#${field}').value`, 'abrir el primero');
                await tab.click(`#${field === 'me-content' ? 'me-btn-save' : 'ms-btn-save'}`);
                await tab.until('window.sent.length', 'guardarlo');
                const [saved] = await tab.run('return window.sent');
                const text = Buffer.from(saved.content, 'base64').toString();
                const [now, before] = [text, read(saved.file)].map((json) => JSON.parse(json));
                const lost = Object.keys(before).filter((key) => JSON.stringify(now[key]) !== JSON.stringify(before[key]));
                expect(saved.method === 'PUT' && saved.sha === 'viejo' && lost.length === 0, `Guardar ${saved.file} sin cambiar nada modifica: ${lost.join(', ') || 'su dirección'}`);
            }
            await tab.go(`${base}editar.html`);
            await tab.until("document.querySelector('.me-song-list li')", 'volver al editor');
            await tab.run("const t = document.querySelector('#me-content'); t.value = 'Do  lam\\n' + 'x'.repeat(45); t.dispatchEvent(new Event('input', { bubbles: true }))");
            expect(await tab.run("return document.querySelectorAll('.letra-mal').length === 1 && !document.querySelector('#me-validation').classList.contains('hidden')"), 'El editor del móvil no marca las líneas largas');
            await tab.run("document.querySelector('[data-notation=\"american\"]').click()");
            expect((await tab.run("return document.querySelector('#me-content').value")).startsWith('C   Am'), 'El cambio de notación del móvil no funciona');
            await tab.go(`${base}editar-salmos.html`);
            await tab.until("document.querySelector('.me-song-list li')", 'volver al editor de salmos');
            await checkPsalmMarks(tab, 'ms');
            await tab.click('.me-tab[data-tab="lyrics"]');
            await checkSplit(tab, '#ms-salmo', '#ms-split');
            await tab.go(`${base}editar.html`);
            await tab.until("document.querySelector('.me-song-list li')", 'volver al editor');
            await tab.click('.me-tab[data-tab="lyrics"]');
            await checkSplit(tab, '#me-content', '#me-btn-split');
        }),
    ];
}

/** «Partir línea» reparte los acordes entre las dos mitades, también en líneas que se pasan del límite. */
async function checkSplit(tab, field, button) {
    const verse = `Do     Sol    lam   Fa\nCantad al Señor un cántico ${'nuevo '.repeat(6)}`;
    const put = (action) => tab.run(`
        const t = document.querySelector('${field}');
        t.focus();
        t.value = ${JSON.stringify(verse)};
        t.setSelectionRange(${verse.indexOf(' un')}, ${verse.indexOf(' un')});
        ${action}
        return [t.value, t.value.slice(t.selectionStart, t.selectionStart + 2)];`);
    // «lam» estaba en el 14, sobre la «r»: se queda con la primera mitad
    const expected = JSON.stringify([`Do     Sol    lam\nCantad al Señor\n    Fa\nun cántico ${'nuevo '.repeat(6)}`, 'un']);
    for (const action of [`document.querySelector('${button}').click();`, "t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));"]) {
        const got = JSON.stringify(await put(action));
        expect(got === expected, `Partir una línea con sus acordes da ${got}`);
    }
}

/** El editor de salmos marca las líneas largas de sus dos cuadros y cambia la notación de los dos. */
async function checkPsalmMarks(tab, prefix) {
    const marked = await tab.run(`
        return ['salmodia', 'salmo'].every((name) => {
            const t = document.querySelector('#${prefix}-' + name);
            t.value = 'Do  lam\\n' + 'x'.repeat(45);
            t.dispatchEvent(new Event('input', { bubbles: true }));
            return t.parentElement.querySelectorAll('.letra-mal').length === 1 && !document.querySelector('#' + t.id + '-aviso').classList.contains('hidden');
        })`);
    expect(marked, 'El editor de salmos no marca las líneas largas');
    await tab.run("document.querySelector('[data-notation=\"american\"]').click()");
    expect(await tab.run(`return ['salmodia', 'salmo'].every((name) => document.querySelector('#${prefix}-' + name).value.startsWith('C   Am'))`), 'El cambio de notación de los salmos no funciona');
}

/** Crea un cantoral con la primera sección y unos salmos, y mira que se maqueta. */
async function checkBook(tab) {
    await tab.until("typeof structure !== 'undefined' && structure", 'cargar el editor de cantorales');
    await tab.run(`
        const { sections } = await editorApi('library');
        const made = await editorApi('create', { book: { blocks: [structure.sectionBlock(sections[0]), structure.sectionBlock(sections.find((s) => s.isPsalms))] }, options: { titulo: 'Prueba', indices: ['orden', 'titulo', 'primeras'], titulosIndices: { orden: 'Mi índice' } } });
        await loadDocument(made, { name: 'prueba.cgsf', dirty: false });`);
    // La animación de carga tapa el editor mientras se abre y al acabar lo suelta, también si el archivo no vale
    const loader = await tab.run(`
        const look = () => [isLoading(), el.loading.classList.contains('is-done'), document.querySelector('main').inert].join();
        const before = look();
        const realFetch = window.fetch;
        window.fetch = async () => { throw new Error('sin conexión'); };
        const opening = openDocument(new File(['nada'], 'roto.cgsf')).then(() => 'abierto', () => 'error');
        const during = look();
        const end = await opening;
        window.fetch = realFetch;
        return [before, during, end, look(), isMeasuring].join(' ');`);
    expect(loader === 'false,true,false true,false,true error false,true,false false', `La animación de carga del editor no va bien (${loader})`);
    // Color, franja, numeración seguida e índice de un solo apartado; y que todo se lee de vuelta
    const looks = await tab.run(`
        const { sections } = await editorApi('library');
        const blocks = sections.filter((s) => !s.isPsalms).slice(0, 2).map((s) => ({ ...structure.sectionBlock(s), songs: s.songs.slice(0, 30).map((x) => x.slug) }));
        Object.assign(blocks[0], { key: 'a', thumbs: false });
        Object.assign(blocks[1], { key: 'b', color: 'C0392B', band: { type: 'corner', w: 12.5, h: 99 }, continued: true });
        const { content } = await editorApi('create', { book: { blocks }, options: { titulo: 'Prueba', indices: ['titulo', 'apartado:b:order', 'apartado:b+fuera+a:split', 'apartado:b:first', 'apartados'] } });
        const lines = content.split('\\n');
        const { pages, songs, blockIndexes } = paginateDocument(lines);
        const [one, two] = structure.readBook(lines).blocks;
        const options = structure.readOptions(content);
        const last = pages.filter((p) => p.kind === 'songs').at(-1);
        return [one.thumbs === false && two.color === 'C0392B' && JSON.stringify(two.band) === '{"type":"corner","w":12.5,"h":13}' && structure.cleanBand(true).h === 2.5 && two.continued, songs.length === one.songs.length + two.songs.length && songs.at(-1).num === String(songs.length),
            options.indices.join() === 'titulo,apartado:b:order,apartado:a+b:split,apartado:b:first,apartados' && Object.keys(options.titulosIndices).length === 0, blockIndexes.length === 4 && blockIndexes[0].pageNum > 3,
            pages.find((p) => p.sectionHeader === two.name).style.color === '#C0392B' && last.style.band.w === 12.5 && last.style.color === '#C0392B' && !pages.find((p) => p.kind === 'songs').style];`);
    expect(looks.every(Boolean), `El aspecto de los apartados o su índice no salen bien (${looks})`);
    // Cabeceras ilustradas, y los cantorales de antes: decían «disc» y llevaban una banda lisa
    const heads = await tab.run(`
        const { sections } = await editorApi('library');
        const disc = structure.sectionBlock(sections.find((s) => s.cover));
        const plain = { ...structure.sectionBlock(sections[0]), songs: sections[0].songs.slice(0, 5).map((s) => s.slug), banner: { image: '', text: 'Texto [propio]', style: 'ola' } };
        const { content } = await editorApi('create', { book: { blocks: [plain, disc] }, options: { titulo: 'Prueba', indices: ['titulo'] } });
        const lines = content.split('\\n');
        const banners = paginateDocument(lines).pages.filter((p) => p.banner).map((p) => p.banner);
        const [one, two] = structure.readBook(lines).blocks;
        const old = lines.map((l) => (l.startsWith('% [sf:block:') && l.includes('"tracks":true') ? l.replace(/"banner":\\{.*?\\},"tracks":true/, '"disc":true') : l));
        const upgraded = structure.readBook(old).blocks[1];
        const styles = headArt.HEAD_STYLES;
        const draws = styles.every(({ id: style }) => [null, new Image()].every((cover) => [true, false].every((isBn) => {
            const node = buildBanner({ ...banners[0], style }, { isOdd: true, cover, isBn });
            return node.textContent.includes(one.name) && node.querySelectorAll('svg path').length > 0 && Boolean(node.querySelector('img')) === Boolean(cover);
        })));
        const oldTex = content.replace(headArt.headsTex(), () => '\\\\newcommand{\\\\cabeceradiscoimg}[3][x]{banda lisa\\\\vspace*{25mm}}');
        return [banners.length === 2 && banners[0].text === 'Texto [propio]' && !banners[0].image && banners[1].text === structure.DISC_TEXT && Boolean(banners[1].image),
            one.banner.text === 'Texto [propio]' && !one.tracks && two.tracks, old.some((l) => l.includes('"disc":true')) && JSON.stringify(upgraded.banner) === JSON.stringify(two.banner) && upgraded.tracks,
            draws && banners[0].style === 'ola' && one.banner.style === 'ola' && banners[1].style === headArt.DEFAULT_HEAD && new Set(styles.map((s) => s.id)).size === styles.length,
            oldTex.includes('banda lisa') && upgradeLegacyLayoutTex(oldTex) === upgradeLegacyLayoutTex(content) && !upgradeLegacyLayoutTex(oldTex).includes('banda lisa')];`);
    expect(heads.every(Boolean), `Las cabeceras ilustradas no salen bien (${heads})`);
    // Portadas del grupo: cada una sale en la vista y en el .tex, y se recuerda con su título; un cantoral sin ella lleva la primera
    const covers = await tab.run(`
        const { sections } = await editorApi('library');
        const blocks = [{ name: 'Una', sections: [], songs: [sections[0].songs[0].slug] }];
        const create = (coverStyle, titulo) => editorApi('create', { book: { blocks, coverStyle }, options: { titulo, indices: ['titulo'] } }).then((d) => d.content);
        const styles = coverArt.COVER_STYLES;
        const bad = [];
        for (const { id } of styles) {
            const title = 'Ñandú & [100 %] ' + id;
            const content = await create(id, title);
            const lines = content.split('\\n');
            const node = document.createElement('div');
            const draws = [true, false].every((isBn) => {
                renderCoverPage(node, { title, style: id, isBn });
                return node.querySelector('.wy-cover-title').textContent.toLowerCase() === title.toLowerCase() && node.querySelectorAll('svg path').length > 0;
            });
            if (!draws || structure.readCover(lines).coverStyle !== id || structure.readBook(lines).coverStyle !== id || structure.readOptions(content).titulo !== title || content.includes('undefined')) bad.push(id);
        }
        if (structure.readCover(['\\\\begin{document}']).coverStyle !== styles[0].id || structure.normalizeBook({ coverStyle: 'x' }).coverStyle !== styles[0].id || new Set(styles.map((s) => s.id)).size !== styles.length) bad.push('la de siempre');
        return bad;`);
    expect(covers.length === 0, `Fallan estas portadas: ${covers.join(', ')}`);
    // Solo la letra: manda la canción, después su apartado y después el libro. Y la cabecera de las hojas de acordes
    const bare = await tab.run(`
        const { sections } = await editorApi('library');
        const blocks = sections.filter((s) => !s.isPsalms).slice(0, 2).map((s) => ({ ...structure.sectionBlock(s), songs: s.songs.slice(0, 3).map((x) => x.slug) }));
        const sheets = { name: 'Posturas', color: 'C0392B', banner: { image: '', text: 'Anexo', style: 'ola' }, band: { type: 'line', h: 4 } };
        const create = (book, more = {}) => editorApi('create', { book: { blocks, ...book }, options: { titulo: 'Prueba', indices: ['titulo'] }, chords: { v: ['M', 'm'], x: [] }, ...more }).then((d) => d.content);
        const withChords = (content) => content.split('% [sf:song:').slice(1).map((song) => (/^\\\\lc\\{/m.test(song) ? 1 : 0)).join('');
        const [one, two] = blocks;
        const mixed = await create({ chords: false, blocks: [one, { ...two, chords: true }], songChords: { [one.songs[0]]: true, [two.songs[0]]: false }, sheets });
        const read = structure.readBook(mixed.split('\\n'));
        const sheet = paginateDocument(mixed.split('\\n')).pages.find((p) => p.kind === 'chords');
        const plain = await create({});
        return [withChords(plain) === '111111', withChords(await create({ chords: false })) === '000000', withChords(mixed) === '100011',
            read.chords === false && read.blocks[1].chords === true && read.songChords[two.songs[0]] === false,
            sheet.banner.title === 'Posturas' && sheet.banner.style === 'ola' && sheet.style.color === '#C0392B' && sheet.style.band.h === 4,
            read.sheets.name === 'Posturas' && read.sheets.banner.text === 'Anexo' && !plain.includes('"sheets"') && !plain.includes('"chords":')];`);
    expect(bare.every(Boolean), `Las canciones sin acordes o la cabecera de las hojas de acordes no salen bien (${bare})`);
    // Hojas de acordes: tamaño, columnas, saltos y espacio de una nota, y vuelta atrás. Los diagramas de otro ordenador no se pierden
    const sheetTweaks = await tab.run(`const kept = { lines: state.lines, metrics: state.metrics };
        const plain = chordSheets.replaceSheets(kept.lines, { v: ['M', 'm', '7'], x: [] }, sheetChords ??= await (await import(isWeb ? './admin/selector-acordes.mjs' : './selector-acordes.mjs')).loadChords());
        state.lines = plain;
        repaginate(true);
        goToPage(state.sectionPages.chords);
        const size = () => state.pages.flatMap((p) => p.rows || []).flatMap((r) => r.els).find((e) => e.k === 'd').s;
        const pageOf = (key) => sheetPage(key) - state.sectionPages.chords;
        const before = size();
        document.querySelector('.wy-sheet-zone[data-key="Re"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        const isOpen = !el.sheetsPanel.classList.contains('hidden');
        await changeSheets((config) => { config.s = 1.5; });
        const grown = size() / before;
        insertElement('pagebreak');
        const broken = [state.sheetKey, pageOf('Re'), pageOf('Mib')].join();
        await changeSheets((config) => { config.c = 2; config.b = {}; });
        insertElement('colbreak');
        insertElement('blank');
        const { b, g, c } = chordSheets.readConfig(state.lines);
        const drawn = [...document.querySelectorAll('.wy-sheet-mark')].map((node) => node.dataset.mark).sort().join('');
        const marks = JSON.stringify([c, b, g, state.sheetMark, drawn]);
        el.btnSheetsReset.click();
        const isBack = state.lines.join('\\n') === plain.join('\\n');
        clearSelection();
        Object.assign(state, kept);
        repaginate(true);
        return [isOpen, grown.toFixed(2), broken, marks, isBack].join(' ');`);
    expect(sheetTweaks === 'true 1.50 Re,0,1 [2,{"Re.1":"c"},{"Re.1":5},"g","g"] true', `Cambiar las hojas de acordes no hace lo esperado: ${sheetTweaks}`);
    // Páginas añadidas: en cada sitio posible, y siguen en orden al cambiar las hojas, quitar un apartado o una canción; y se mueven
    const pagesKept = await tab.run(`const kept = { lines: state.lines, metrics: state.metrics, selectedLineIdx: -1 };
        const { sections } = await editorApi('library');
        const blocks = sections.filter((s) => !s.isPsalms).slice(0, 3).map((s, i) => ({ ...structure.sectionBlock(s), key: 'abc'[i], songs: s.songs.slice(0, 3).map((x) => x.slug) }));
        const made = await editorApi('create', { book: { blocks }, options: { titulo: 'Prueba', indices: ['titulo', 'orden'] }, chords: { v: ['M', 'm'], x: [] } });
        state.lines = made.content.split('\\n');
        repaginate(true);
        const slots = [...state.pages.map((p) => p.slot).filter(Boolean), { at: state.lines.lastIndexOf('\\\\end{document}'), isInline: false }];
        slots.map((slot, i) => [slot, i]).reverse().forEach(([slot, i]) => {
            const [start, end] = structure.pageEdges({ isInline: slot.isInline, isClean: false, look: lookAt(slot.at) });
            state.lines.splice(slot.at, 0, start, structure.buildTextLine({ ...structure.TEXT_BLOCK_STYLE, h: 8, text: 'Pág ' + i }), end);
        });
        repaginate(true);
        const base = state.lines;
        const order = (lines) => lines.map((line) => structure.parseTextLine(line)?.text.slice(4)).filter(Boolean).join();
        const all = slots.map((_, i) => i).join();
        const config = chordSheets.readConfig(base);
        const redo = async (change, extra) => {
            const book = structure.readBook(base);
            change(book);
            return order((await editorApi('restructure', { id: state.docId, content: base.join('\\n'), book, ...extra })).content.split('\\n')) === all;
        };
        const sheets = chordSheets.replaceSheets(base, { ...config, s: 1.3 }, sheetChords);
        const results = [order(base) === all, order(sheets) === all && sheets.at(-2).endsWith('[sf:page-end]'), chordSheets.replaceSheets(sheets, config, sheetChords).join() === base.join(), await redo((b) => { b.blocks.splice(1, 1); }),
            await redo((b) => { b.blocks[0].songs.splice(1, 1); }), await redo((b) => { b.blocks[0].songs.shift(); }), await redo(() => {}, { chords: null })];
        // Una imagen y un texto a todo el ancho no encogen al rehacer el cantoral
        const wide = [buildImageLine({ file: 'x.png', w: 129, h: 100, lock: true, x: 0.5, layer: '' }), structure.buildTextLine({ ...structure.TEXT_BLOCK_STYLE, h: 8, ml: 60, mr: 30, text: 'Ancho' })];
        for (const isInline of [false, true]) {
            const at = isInline ? base.findIndex((line) => line === '\\\\fincancion') + 1 : base.lastIndexOf('\\\\end{document}');
            const [start, end] = structure.pageEdges({ isInline, isClean: false, isSingle: true });
            const content = [...base.slice(0, at), start, ...wide, end, ...base.slice(at)].join('\\n');
            const redone = await editorApi('restructure', { id: state.docId, content, book: structure.readBook(base) });
            results.push(redone.content.includes([start, ...wide].join('\\n')));
        }
        selectFreePage(base.findIndex((line) => structure.parsePageStart(line)));
        const place = () => state.lineToPage[state.selectedLineIdx];
        const first = place();
        const moves = [];
        while (canMovePage(1) && moves.length < 200) {
            movePage(1);
            moves.push(place());
        }
        const isLast = place() === state.pages.length && order(state.lines) === slots.map((_, i) => (i + 1) % slots.length).join();
        while (canMovePage(-1) && moves.length < 400) movePage(-1);
        results.push(moves.every((n, i) => n > (moves[i - 1] ?? first)), isLast, place() === first, order(state.lines) === all);
        movePageTo(6);
        results.push(place() === 6);
        Object.assign(state, kept);
        repaginate(true);
        return results;`);
    expect(pagesKept.every(Boolean), `Las páginas añadidas se desordenan o no se mueven bien (${pagesKept})`);
    // Cada cosa que se puede insertar, en todos los huecos de canciones de distinto aspecto, sigue igual al rehacer el cantoral
    const insertedKept = await tab.run(`const kept = { lines: state.lines, metrics: state.metrics, selectedLineIdx: -1 };
        const { sections } = await editorApi('library');
        const blocks = sections.filter((s) => !s.isPsalms).slice(0, 2).map((s, i) => ({ ...structure.sectionBlock(s), key: 'ab'[i], songs: s.songs.slice(0, 5).map((x) => x.slug) }));
        const [a, b] = blocks.map(({ songs }) => songs);
        const looks = { [a[1]]: { cols: 1 }, [a[3]]: { size: 14 }, [b[1]]: { cols: 1, size: 10 }, [b[3]]: { join: true } };
        const made = await editorApi('create', { book: { blocks, songLooks: looks }, options: { titulo: 'Prueba', indices: ['titulo'] }, chords: null });
        state.lines = made.content.split('\\n');
        state.metrics = null;
        repaginate(true);
        const clean = state.lines;
        const body = (lines) => lines.slice(lines.indexOf('\\\\begin{document}')).join('\\n').replace(/"skip":\\[[^\\]]*\\]/g, '');
        const elements = (at) => {
            const width = columnWidthAt(at);
            const room = width - structure.TEXT_ROOM;
            const text = (own) => structure.buildTextLine({ ...structure.TEXT_BLOCK_STYLE, h: 15, text: 'Uno {style:bold}dos{style:}', ...own });
            const image = (own) => buildImageLine({ file: 'x.png', w: width, h: 20, lock: true, x: 0.5, layer: '', ...own });
            return [text({}), text({ ml: room }), text({ mr: room }), text({ ml: room / 2, mr: room / 2, mt: 2, mb: 3 }), image({}), image({ w: 20, x: 0 }), image({ layer: 'front' }), image({ layer: 'back', crop: { l: 0.1, t: 0, r: 0.2, b: 0 } }),
                buildBlankLine(7.5), buildMarkerLine('pagebreak', at), ...(width < 100 ? [buildMarkerLine('colbreak', at), image({ w: 129, wide: true })] : [])];
        };
        const gaps = [...new Set(clean.flatMap((line, i) => (state.lineToPage[i] ? [indexBefore(i), i + 1] : [])))].sort((x, y) => y - x);
        const changed = [];
        for (let round = 0; round < 12; round += 1) {
            state.lines = clean.slice();
            repaginate(true);
            for (const [n, at, line] of gaps.map((at, n) => [n, at, elements(at)]).map(([n, at, all]) => [n, at, all[(n + round) % all.length]])) state.lines.splice(at, 0, line);
            const lines = state.lines;
            const [content, book] = [lines.join('\\n'), structure.readBook(lines)];
            const same = await editorApi('restructure', { id: state.docId, content, book });
            const fresh = await editorApi('refresh-lyrics', { id: state.docId, content });
            for (const [name, result] of Object.entries({ same, fresh })) if (body(result.content.split('\\n')) !== body(lines)) changed.push(name + round);
        }
        // Al pasar a una columna más estrecha, un texto crece para que no se corte
        const at = clean.indexOf('% [sf:song:' + a[1] + ']') + 2;
        const long = { ...structure.TEXT_BLOCK_STYLE, ml: 70, text: 'Un texto largo que en la columna ancha ocupa pocos renglones '.repeat(3) };
        state.lines = [...clean.slice(0, at), structure.buildTextLine({ ...long, h: textFitHeight(long, 129) }), ...clean.slice(at)];
        repaginate(true);
        const before = new Set(textsInPlace().map(({ key }) => key));
        state.lines = (await editorApi('restructure', { id: state.docId, content: state.lines.join('\\n'), book: { ...structure.readBook(state.lines), songLooks: {} } })).content.split('\\n');
        repaginate(true);
        growTexts(before);
        const now = structure.parseTextLine(state.lines.find((line) => structure.parseTextLine(line)));
        if (now.ml !== 50 || now.h < textFitHeight(now, 61.5)) changed.push('alto');
        // Una unión hecha a mano con muchos espacios sigue siendo del usuario al abrir y guardar
        const joint = '\\\\lt{Uno \u00a0\u00a0\u00a0\u00a0\u00a0{}{}dos}';
        if (!structure.upgradeLook([...clean.slice(0, at), joint, ...clean.slice(at)].join('\\n')).includes(joint)) changed.push('unión');
        Object.assign(state, kept);
        repaginate(true);
        return changed.join();`);
    expect(insertedKept === '', `Lo insertado cambia al rehacer el cantoral: ${insertedKept}`);
    // Tras un [CambioTono], y al subir una canción de tono, los acordes llevan los sostenidos o bemoles del tono nuevo, como en la web
    const spelled = await tab.run(`
        const { composeBook } = await import(isWeb ? './admin/generador-cantoral.mjs' : './generador-cantoral.mjs');
        const { normalizeBook } = structure;
        const song = { title: 'Uno', author: '', order: null, capo: 0, transpose: 0, tone: 'lam', text: 'lam  Sol#\\nUno dos\\n[CambioTono{+3}]\\ndom  Sol#/Re#\\nTres cuatro' };
        const chords = (tones) => composeBook({ book: normalizeBook({ blocks: [{ songs: ['uno'] }], tones }), options: { titulo: '', edicion: '', presentacion: '', color: 'C0392B', indices: ['titulo'], titulosIndices: {} },
            library: { uno: song }, findCover: () => null, templates: { preamble: '' } }).tex.split('\\n').filter((l) => l.startsWith('\\\\lc{')).map((l) => [...l.matchAll(/chordfont ([^}]*)\\}/g)].map((m) => m[1].replace('\\\\', '')).join(' ')).join(' | ');
        return [chords({}), chords({ uno: 5 })].join(' ; ');`);
    expect(spelled === 'lam Sol# | dom Lab/Mib ; rem Reb | fam Reb/Lab', `Los cambios de tono no se escriben bien en el cantoral: ${spelled}`);
    // Tamaño de letra, columnas y versos de dos en dos: manda la canción, después su apartado y después el libro
    const sized = await tab.run(`
        const { sections } = await editorApi('library');
        const blocks = sections.filter((s) => !s.isPsalms).slice(0, 2).map((s) => ({ ...structure.sectionBlock(s), songs: s.songs.slice(0, 4).map((x) => x.slug) }));
        const [one, two] = blocks;
        const create = (book) => editorApi('create', { book: { blocks, ...book }, options: { titulo: 'Prueba', indices: ['titulo'] } }).then((d) => d.content);
        const body = (content) => content.slice(content.indexOf('\\\\begin{document}'));
        const plain = await create({});
        const mixed = await create({ size: 11, cols: 1, blocks: [one, { ...two, size: 8.7, cols: 2 }], songLooks: { [one.songs[1]]: { join: true }, [one.songs[2]]: { size: 14, cols: 2 } } });
        const lines = mixed.split('\\n');
        const book = structure.readBook(lines);
        const { pages } = paginateDocument(lines);
        const titles = pages.flatMap((page) => (page.cols || []).flat().filter((item) => item.kind === 'cancion').map((item) => (page.isSingle ? 1 : 2) + 'x' + item.look.size));
        const back = await editorApi('restructure', { id: state.docId, content: mixed, book: { ...book, size: 8.7, cols: 2, songLooks: {}, blocks: book.blocks.map((b) => ({ ...b, size: null, cols: null })) } });
        const joined = lines.filter((line) => /^\\\\l/.test(line) && structure.isJoined(line)).length;
        const legacy = plain.replace(structure.LOOK_TEX, '');
        return [titles.join() === '1x11,1x11,2x14,1x11,2x8.7,2x8.7,2x8.7,2x8.7', joined > 0, body(back.content) === body(plain), !body(plain).includes('sf:look') && !body(plain).includes('letracancion') && !plain.includes('"songLooks"'),
            legacy !== plain && upgradeLegacyLayoutTex(legacy).includes(structure.LOOK_TEX)];`);
    expect(sized.every(Boolean), `El tamaño de letra, las columnas o los versos de dos en dos no salen bien (${sized})`);
    // Unir y separar versos a mano, y que siga así al rehacer la canción; e imágenes que no ocupan sitio
    const glued = await tab.run(`
        const { sections } = await editorApi('library');
        const block = { ...structure.sectionBlock(sections[0]), songs: sections[0].songs.slice(0, 2).map((x) => x.slug) };
        const { content } = await editorApi('create', { book: { blocks: [block] }, options: { titulo: 'Prueba', indices: ['titulo'] } });
        const lines = content.split('\\n');
        const at = lines.findIndex((line, i) => /^\\\\l[ct]\\{/.test(line) && structure.glueLines(line, lines[i + 1] || ''));
        const one = structure.glueLines(lines[at], lines[at + 1]);
        const back = structure.cutLine(one, 0);
        const apart = lines.findIndex((line, i) => i > at + 1 && line === '\\\\estrofa' && structure.glueLines(lines[i - 1], lines[i + 1] || '', true));
        const over = [...lines.slice(0, apart - 1), structure.glueLines(lines[apart - 1], lines[apart + 1], true), ...lines.slice(apart + 2)];
        const kept = await editorApi('restructure', { id: state.docId, content: over.join('\\n'), book: structure.readBook(over) });
        const front = buildImageLine({ file: 'x.png', w: 30, h: 20, lock: true, crop: null, wide: false, x: 1, layer: 'front' });
        const edited = [...lines.slice(0, at), one, front, ...lines.slice(at + 2)];
        const book = structure.readBook(edited);
        const again = (tones) => editorApi('restructure', { id: state.docId, content: edited.join('\\n'), book: { ...book, tones } }).then((d) => d.content.split('\\n'));
        const [same, other] = [await again({}), await again({ [block.songs[0]]: 2 })];
        const count = (all) => paginateDocument(all).pages.length;
        return [back.join() === [lines[at], lines[at + 1]].join(), same.includes(one) && same.includes(front), other.some((line) => /^\\\\l/.test(line) && line.includes(' {}{}')) && other.includes(front),
            parseImageLine(front).layer === 'front' && parseImageLine(front.replace('|front]', ']')).layer === '', count(edited) === count(lines),
            apart > 0 && kept.content === over.join('\\n') && structure.cutLine(over[apart - 1], 0).join() === lines.slice(apart - 1, apart + 2).join()];`);
    expect(glued.every(Boolean), `Los versos unidos a mano o las imágenes delante del texto no salen bien (${glued})`);
    // En el panel mide LuaLaTeX, que puede no estar instalado (en GitHub no lo está): entonces el reparto es aproximado
    await tab.until('(state.metrics || !state.hasLualatex) && !isMeasuring', 'medir el cantoral', 40000); // LuaLaTeX tarda unos 13 s con el equipo libre
    expect(await tab.run("return state.lines.join('\\n').includes('\\\\end{document}') && document.querySelectorAll('.a5-page').length > 0"), 'El cantoral no se maqueta');
    // Una página añadida en cada sitio posible sale en la vista y sigue ahí al rehacer el cantoral
    const added = await tab.run(`
        const slots = state.pages.map(({ slot }) => slot).filter(Boolean).reverse();
        const lines = state.lines.slice();
        for (const [n, { at, isInline }] of [{ at: lines.lastIndexOf('\\\\end{document}'), isInline: false }, ...slots].entries()) {
            const [start, end] = structure.pageEdges({ isInline, isClean: false, isSingle: n % 2 === 1 });
            lines.splice(at, 0, start, structure.buildTextLine({ ...structure.TEXT_BLOCK_STYLE, text: 'Prueba', h: 20, ml: 5 }), ...(n % 2 === 1 ? [] : [structure.pageBreaks({ isSingle: false }).colbreak]), end);
        }
        const pages = paginateDocument(lines, state.metrics).pages.filter((page) => page.free).length;
        const { content } = await editorApi('restructure', { id: state.docId, content: lines.join('\\n'), book: structure.readBook(lines) });
        return { wanted: slots.length + 1, pages, isKept: content === lines.join('\\n') };
    `);
    expect(added.wanted > 5 && added.pages === added.wanted, `Páginas añadidas: ${added.pages} de ${added.wanted}`);
    expect(added.isKept, 'Las páginas añadidas cambian al rehacer el cantoral');
    expect(await tab.run("const { blocks } = structure.readBook(state.lines); return blocks.length === 2 && blocks[1].songs.length > 0 && state.lines.includes(`% [sf:song:${blocks[1].songs[0]}]`)"), 'Los salmos no llegan al cantoral');
    const texts = await tab.run(`
        state.selectedLineIdx = state.lines.findIndex((l) => l.startsWith('\\\\lc{') || l.startsWith('\\\\lt{'));
        insertElement('text');
        const text = 'Rezo: 50 % [sf:colbreak] & "más" \\\\x_y^^\\n\\nSegunda línea';
        el.textContent.value = text;
        el.textContent.dispatchEvent(new Event('input'));
        for (const button of ['[data-style="bold"]', '[data-align="center"]', '[data-color="C0392B"]']) el.textPanel.querySelector(button).click();
        updateSelectedText({ size: 12 });
        const seen = [document.querySelector('.wy-text-body').textContent, el.textHeight.value];
        const again = await editorApi('restructure', { id: state.docId, content: state.lines.join('\\n'), book: structure.readBook(state.lines), options: structure.readOptions(state.lines.join('\\n')) });
        return [text === seen[0], Number(seen[1]) > 11, state.lines[state.selectedLineIdx].includes(';size=12;bold;center;color=C0392B|'), (again.content || '').includes(state.lines[state.selectedLineIdx])];`);
    expect(texts.every(Boolean), `El bloque de texto se pierde o cambia (${texts})`);
    // Copiar y pegar, y el número de una canción dentro de un texto: se corrige al quitar otra y no sale si falta la suya
    const refs = await tab.run(`
        const [, second, third] = structure.readBook(state.lines).blocks[0].songs;
        const songs = refTargets();
        const token = (slug) => structure.songRef({ slug, ...songs.get(slug) });
        updateSelectedText({ text: 'Uno ' + token(second) + ' y dos ' + token(third) });
        copySelected();
        await pasteClip();
        const copies = state.lines.filter((l) => l.includes('{song:'));
        const book = structure.readBook(state.lines);
        book.blocks[0].songs = book.blocks[0].songs.filter((slug) => slug !== second);
        const { content } = await editorApi('restructure', { id: state.docId, content: state.lines.join('\\n'), book });
        const texts = content.split('\\n').filter((l) => l.includes('{song:')).map((l) => plainText(structure.parseTextLine(l).text));
        return [copies.length === 2 && copies[0] === copies[1], copies[0].includes(third), texts.length === 2 && texts.every((t) => t === 'Uno y dos (2)')];`);
    expect(refs.every(Boolean), `Copiar y pegar o los números dentro de un texto fallan (${refs})`);
    // Parte de un texto con su propia letra: solo cambia lo elegido, se quita al volver a la del bloque y crece el alto
    const partial = await tab.run(`
        const field = el.textContent;
        const kept = state.lines[state.selectedLineIdx];
        const text = () => structure.parseTextLine(state.lines[state.selectedLineIdx]).text;
        field.focus();
        field.value = 'Uno dos tres';
        changedField();
        const low = Number(el.textHeight.value);
        selectInField(4, 7);
        for (const changes of [{ bold: false }, { color: '1E4D8C' }, { size: 24 }]) setTextStyle(changes);
        const marked = text();
        const run = document.querySelector('.wy-text-body .wy-run')?.textContent;
        const high = Number(el.textHeight.value);
        const tex = state.lines[state.selectedLineIdx];
        const { bold, size, color } = structure.parseTextLine(tex);
        for (const changes of [{ bold: true }, { color: 'C0392B' }, { size: null }]) setTextStyle(changes);
        const plain = text();
        state.lines[state.selectedLineIdx] = kept;
        repaginate(true);
        return [marked === 'Uno {style:nobold;size=24;color=1E4D8C}dos{style:} tres', [...document.querySelectorAll('.wy-run')].length === 0, run === 'dos', high > low * 1.5,
            tex.includes('fontsize{24}'), [bold, size, color].join() === [structure.parseTextLine(kept).bold, structure.parseTextLine(kept).size, structure.parseTextLine(kept).color].join(), plain === 'Uno dos tres'];`);
    expect(partial.every(Boolean), `El aspecto de una parte de un texto falla (${partial})`);
    // Escribir en el campo con fichas y poner un enlace; de una dirección que no sea de internet o de correo solo queda el texto
    const links = await tab.run(`
        const field = el.textContent;
        field.focus();
        const chips = field.querySelectorAll('.wy-chip').length;
        field.value = 'Mira ';
        writeInField(structure.textLink(structure.linkAddress('ejemplo.es/a_b?c=1&d=%20#e'), 'la web'));
        writeInField('\\ny ' + structure.textLink('file:///etc/passwd', 'esto'));
        const line = state.lines[state.selectedLineIdx];
        const shown = [...document.querySelectorAll('.wy-text-body')].map((node) => node.textContent);
        const bad = ['javascript:alert(1)', 'file:///a', 'run:a', 'https://a@b.es', 'hola', '\\\\input{x}'].map(structure.linkAddress).join('');
        const before = field.value;
        // El título escrito delante, como se hacía antes, pasa a la ficha; en la página se lee lo mismo
        const [slug, song] = [...refTargets()][1];
        const old = 'Uno ' + song.title + ' ' + structure.songRef({ slug, ...song });
        const kept = state.lines[state.selectedLineIdx];
        state.lines[state.selectedLineIdx] = structure.buildTextLine({ ...structure.parseTextLine(kept), text: old });
        adoptRefTitles();
        const { text } = structure.parseTextLine(state.lines[state.selectedLineIdx]);
        const isAdopted = text === 'Uno ' + structure.songRef({ slug, ...song, name: song.title }) && plainText(text) === plainText(old);
        state.lines[state.selectedLineIdx] = kept;
        field.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', cancelable: true }));
        return [chips === 2, isAdopted, shown.includes('Mira la web\\ny esto'), line.includes('\\\\href{https://ejemplo.es/a_b?c=1\\\\&d=\\\\%20\\\\#e}{'), !line.includes('{file'), bad === '',
            field.value === before.slice(0, before.lastIndexOf('{')), structure.linkAddress('a.b@c.es') === 'mailto:a.b@c.es'];`);
    expect(links.every(Boolean), `Los enlaces o el campo de un texto fallan (${links})`);
    expect(await tab.run("return structure.readOptions(state.lines.join('\\n')).indices.join() === 'orden,titulo,primeras' && state.pages[2].sectionHeader === 'Mi índice' && state.lines.some((l) => l.includes('}{SDA. 1}{')) && state.sectionPages.orderIndex === 3 && state.sectionPages.index > 3 && state.sectionPages.firstLines > state.sectionPages.index"), 'Los índices no salen o no van en su orden');
    // Un cantoral con la banda de antes (`band: true`) se abre en la ventana de canciones y la conserva
    const oldBand = await tab.run(`
        const { sections } = await editorApi('library');
        const made = await editorApi('create', { book: { blocks: [{ ...structure.sectionBlock(sections[0]), songs: sections[0].songs.slice(0, 3).map((s) => s.slug), band: true }] }, options: { titulo: 'Prueba', indices: ['titulo'] } });
        made.content = made.content.replace(/"band":\\{.*?\\}/, '"band":true');
        await loadDocument(made, { name: 'prueba.cgsf', dirty: false });
        await openComposer();
        document.querySelector('.cb-block [data-act="options"]').click();
        return [state.lines.some((l) => l.includes('"band":true')), document.querySelector('[data-act="band"]:checked')?.value === 'line', document.querySelector('[data-band="h"]')?.value === '2.5',
            ['corner', 'line'].every((type) => {
                document.querySelector('[data-act="band"][value="' + type + '"]').click();
                return [...document.querySelectorAll('[data-band]')].every((input) => { // que nada las tape
                    input.scrollIntoView({ block: 'center' });
                    const box = input.getBoundingClientRect();
                    return [4, box.width / 2, box.width - 4].every((x) => document.elementFromPoint(box.left + x, box.top + box.height / 2) === input);
                });
            })];`);
    expect(oldBand.every(Boolean), `La banda de los cantorales de antes no se lee bien (${oldBand})`);
    await tab.run(`
        const name = document.querySelector('.cb-name');
        name.value = 'Otro título';
        for (const type of ['input', 'change']) name.dispatchEvent(new Event(type, { bubbles: true }));
        document.querySelector('#btn-apply-composer').click();`);
    await tab.until('!composer', 'aplicar los cambios de un cantoral con la banda de antes');
    expect(await tab.run(`return state.lines.some((l) => l.includes('{"type":"line","h":2.5}')) && state.pages.some((p) => p.style?.band?.type === 'line')`), 'Un cantoral de antes pierde su banda al aplicar cambios');
}

// ---------------------------------------------------------------- traer salmos

/** Traer los de maclecay: solo cambia lo que ha cambiado allí, y repetirlo no cambia nada. */
async function checkPsalmSource() {
    const { buildBase, planUpdate } = createRequire(import.meta.url)('./actualizar-salmos.js');
    const day = (dia, ciclo) => ({ tiempo: 'Adviento', dia, ciclos: [ciclo] });
    const row = (key, event, more) => ({ key, event, numero: '10', titulo: 'Antífona', capo: 0, audio: '', salmodia: 'Antífona', salmo: 'Suya', ...more });
    const drive = (letter) => `${letter.repeat(25)}|${letter}.mp3`;
    const before = [row('1', day('Domingo 1', 'A')), row('2', day('Domingo 2', 'B')), row('3', day('Domingo 3', 'A'), { audio: drive('a') }), row('4', day('Domingo 4', 'A'), { numero: '20' })];
    const mine = (id, legacyId, celebraciones, more) => ({ id, legacyId, celebraciones, numero: '10', titulo: 'Mi título', tone: '', capo: 0, baseTranspose: 0, audio: '', salmodia: 'Mi antífona', salmo: 'Mía', ...more });
    const psalms = [
        mine('salmo-10-adviento-domingo-1-a', 1, [day('Domingo 1', 'A'), day('Domingo 2', 'B')], { aliases: ['salmo-10-adviento-domingo-2-b'] }),
        mine('salmo-10-adviento-domingo-3-a', 3, [day('Domingo 3', 'A')], { audio: drive('a') }),
        mine('salmo-20-adviento-domingo-4-a', 4, [day('Domingo 4', 'A')], { numero: '20' }),
    ];
    const update = (rows) => {
        const plan = planUpdate(rows, psalms, buildBase(before));
        const after = new Map(psalms.map((psalm) => [psalm.id, psalm]));
        for (const id of plan.remove) after.delete(id);
        for (const psalm of plan.write) after.set(psalm.id, psalm);
        return { ...plan, after, again: planUpdate(rows, [...after.values()], plan.base) };
    };
    const change = (key, more) => before.map((r) => (r.key === key ? { ...r, ...more } : r));
    const both = update(before.map((r) => (['1', '2'].includes(r.key) ? { ...r, salmo: 'Otra letra' } : r)));
    const one = update(change('2', { salmo: 'Otra letra' }));
    const number = update(change('4', { numero: '21' }));
    const lost = update(change('3', { audio: 'id3.mp3' }));
    const moved = update([...change('3', { audio: '' }), row('5', day('Domingo 4', 'C'), { audio: drive('a') })]);
    const [first, second, third] = psalms.map(({ id }) => id);
    const rules = {
        'sin cambios no se toca nada': update(before).write.length === 0,
        'la letra nueva sustituye a la de aquí': both.write.length === 1 && both.after.get(first).salmo === 'Otra letra' && both.after.get(first).salmodia === 'Mi antífona' && both.after.get(first).celebraciones.length === 2,
        'si solo cambia en un día, se separan': one.after.get(first).salmo === 'Mía' && !one.after.get(first).aliases && one.after.get('salmo-10-adviento-domingo-2-b')?.salmo === 'Otra letra',
        'al cambiar de número se conserva la dirección antigua': !number.after.has(third) && number.after.get('salmo-21-adviento-domingo-4-a')?.aliases.join() === third && number.after.get('salmo-21-adviento-domingo-4-a').salmo === 'Mía',
        'una grabación que quita se queda aquí': lost.after.get(second).audio === drive('a') && lost.notes.length === 1,
        'salvo que sea la de otro salmo': moved.after.get(second).audio === '' && moved.after.get('salmo-10-adviento-domingo-4-c')?.audio === drive('a'),
        'los que borra se quedan aquí': update(before.slice(1)).remove.length === 0 && update(before.slice(1)).notes.length === 1,
        'repetirlo no cambia nada': [both, one, number, lost, moved].every(({ again }) => again.write.length + again.remove.length + again.notes.length === 0),
    };
    return Object.entries(rules).filter(([, isRight]) => !isRight).map(([rule]) => `No se cumple: ${rule}`);
}

// ---------------------------------------------------------------- todo

const start = Date.now();
await copySite();
await check('Las canciones están bien escritas', checkSongs);
await Promise.all([
    check('Lo que se genera está al día', checkGenerated),
    check('Los programas se leen y no falta ningún archivo', checkCode),
    check('Traer los salmos de maclecay', checkPsalmSource),
]);

const chromeFile = findChrome();
const cannotOpen = flags.has('--rapido') ? 'se ha pedido la rápida' : !chromeFile ? 'no se encuentra Chrome' : typeof WebSocket === 'undefined' ? 'hace falta Node 22' : '';
if (cannotOpen) warnings.push(`No se han abierto las páginas: ${cannotOpen}.`);
else {
    try {
        const [chrome, server] = await Promise.all([startChrome(chromeFile), serve()]);
        const pending = browserChecks(chrome, urlOf(server), pickSongs());
        await Promise.all(Array.from({ length: 3 }, async () => {
            for (let next = pending.shift(); next; next = pending.shift()) await next();
        }));
        await chrome.close();
    } catch (err) {
        failures++;
        console.log(`✗ No se han podido abrir las páginas: ${err.message}`);
    }
}

for (const warning of warnings) console.log(`! ${warning}`);
const seconds = Math.round((Date.now() - start) / 1000);
console.log(failures === 0 ? `\nTodo bien (${seconds} s).` : `\n${failures === 1 ? 'Ha fallado 1 comprobación' : `Han fallado ${failures} comprobaciones`} (${seconds} s).`);
process.exit(failures === 0 ? 0 : 1);
