#!/usr/bin/env node
// Simulador de una mesa Soundcraft Ui para probar el botón del micrófono de las canciones sin tener la mesa delante:
//   node scripts/mesa-simulada.mjs        y abrir http://localhost:8090
// A la izquierda sale la web de verdad; a la derecha, una mesa de mentira que habla el mismo protocolo que la real.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.PORT) || 8090;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

// ---------------------------------------------------------------- la mesa

// [nombre, grupos de silencio a los que pertenece (1-6)]
const CHANNELS = [['Voz Ana', [1]], ['Voz Luis', [1]], ['Voz Marta', [1]], ['Guitarra', [2]], ['Bajo', [2]], ['Teclado', [2]], ['Cajón', [3]], ['Ambón', [5]], ['Altar', [5]]];
const state = new Map([['model', 'ui24'], ['mgmask', 0b10111]]);
CHANNELS.forEach(([name, groups], i) => {
    const mask = groups.reduce((sum, group) => sum + 2 ** (group - 1), 0);
    for (const [key, value] of Object.entries({ name, mute: 0, mix: 0.7, mgmask: mask, forceunmute: 0, stereoIndex: -1, vca: -1, subgroup: -1 })) state.set(`i.${i}.${key}`, value);
});
for (let i = 0; i < 6; i++) state.set(`mg.${i}.name`, '');

const clients = new Set();
let isDown = false; // simula que se pierde la wifi

function frame(text) {
    const data = Buffer.from(text);
    return Buffer.concat([data.length < 126 ? Buffer.from([0x81, data.length]) : Buffer.from([0x81, 126, data.length >> 8, data.length & 255]), data]);
}
const message = (key, value) => `3:::${typeof value === 'number' ? 'SETD' : 'SETS'}^${key}^${value}`;

function accept(req, socket) {
    if (isDown) return socket.destroy();
    const key = crypto.createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
    clients.add(socket);
    socket.on('error', () => {});
    socket.on('close', () => clients.delete(socket));
    for (const [name, value] of state) socket.write(frame(message(name, value)));

    let buffer = Buffer.alloc(0);
    socket.on('data', (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        while (buffer.length >= 6) {
            const isLong = (buffer[1] & 127) === 126;
            const size = isLong ? buffer.readUInt16BE(2) : buffer[1] & 127;
            const start = (isLong ? 4 : 2) + 4;
            if (buffer.length < start + size) return;
            const mask = buffer.subarray(start - 4, start);
            const text = Buffer.from(buffer.subarray(start, start + size)).map((byte, i) => byte ^ mask[i % 4]).toString();
            const isClose = (buffer[0] & 15) === 8;
            buffer = buffer.subarray(start + size);
            if (isClose) return socket.end();
            const m = text.match(/^3:::SET([DS])\^([^^]+)\^(.*)$/);
            if (!m) continue;
            state.set(m[2], m[1] === 'D' ? Number(m[3]) : m[3]);
            console.log(`  ${text.slice(4)}`);
            for (const other of clients) if (other !== socket) other.write(frame(text)); // como la real: no se lo repite a quien lo manda
        }
    });
}
// La mesa manda los niveles sin parar; aquí van vacíos, solo para que se note que sigue viva
setInterval(() => { for (const socket of clients) socket.write(frame('3:::VU2^')); }, 200);

// ---------------------------------------------------------------- la página

const PAGE = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Mesa simulada</title><style>
body{margin:0;display:flex;gap:28px;justify-content:center;align-items:flex-start;padding:22px;background:#15171c;color:#ddd;font:14px system-ui,sans-serif}
iframe{width:390px;height:760px;border:10px solid #000;border-radius:34px;background:#fff;flex-shrink:0}
.mesa{display:flex;background:#23262d;border:1px solid #000;border-radius:8px;overflow:hidden}
.canal{width:62px;padding:8px 4px;border-right:1px solid #111;text-align:center}
.canal b{display:block;height:34px;font-size:11px}.canal small{display:block;color:#999;font-size:10px;margin:4px 0}
.vu{width:9px;height:330px;margin:8px auto;background:#111;position:relative}.vu i{position:absolute;bottom:0;left:0;right:0;background:linear-gradient(0deg,#2d2,#dd2 70%,#e52);background-size:9px 330px;background-position:bottom;transition:height .15s}
.m{width:34px;height:26px;border:1px solid #111;border-radius:4px;background:#3a3d45;color:#aaa;cursor:pointer}.m.on{background:#a22;color:#fff}
.canal.callado{background:#2c1d20}.lado{width:150px;padding:14px;background:#17181b}
.lado h3{margin:0 0 10px;padding:9px;background:#7a2a2e;color:#fff;text-align:center;font-size:12px}
.g{display:grid;grid-template-columns:1fr 1fr;gap:6px}.g button{height:38px;background:#222;border:1px solid #444;color:#c33;font-weight:700;font-size:15px;cursor:pointer}.g button.on{background:#b02a30;color:#fff}
.wifi{margin-top:18px;width:100%;padding:8px;background:#333;color:#ddd;border:1px solid #555;cursor:pointer}.info{max-width:760px;line-height:1.5;color:#aaa}h2{margin:0 0 4px}
</style></head><body><iframe src="/cancion.html?id=adorando_sonido-joven" title="La canción, como en el móvil"></iframe>
<div><h2>Mesa simulada</h2><p class="info">En el móvil, pulsa el <b>micrófono</b>, junto al de los ajustes, para silenciar o activar todo. <b>Mantenlo pulsado</b> medio segundo para abrir el panel. Lo que cambies en un lado se ve en el otro, como si el técnico tocara la mesa.</p>
<div class="mesa"><div id="canales" style="display:flex"></div><div class="lado"><h3>MUTE GROUPS</h3><div class="g" id="grupos"></div><button class="wifi" id="wifi">Cortar la wifi</button></div></div></div>
<script>
const v=new Map();let ws;
const send=(k,x)=>{v.set(k,x);if(ws.readyState===1)ws.send('3:::SETD^'+k+'^'+x);pinta()};
const bit=(m,n)=>Math.floor(m/2**n)%2===1;
const callado=i=>v.get('i.'+i+'.mute')||[0,1,2,3,4,5].some(n=>bit(v.get('mgmask'),n)&&bit(v.get('i.'+i+'.mgmask'),n));
const N=${CHANNELS.length};
canales.innerHTML=Array.from({length:N},(_,i)=>'<div class="canal"><b></b><button class="m">M</button><div class="vu"><i></i></div><small></small></div>').join('');
grupos.innerHTML=[1,2,3,4,5,6].map(n=>'<button>'+n+'</button>').join('');
[...canales.children].forEach((c,i)=>c.querySelector('.m').onclick=()=>send('i.'+i+'.mute',v.get('i.'+i+'.mute')?0:1));
[...grupos.children].forEach((b,n)=>b.onclick=()=>{const m=v.get('mgmask');send('mgmask',m+(bit(m,n)?-1:1)*2**n)});
function pinta(){[...canales.children].forEach((c,i)=>{const k='i.'+i+'.';c.querySelector('b').textContent=v.get(k+'name')||'';c.querySelector('.m').classList.toggle('on',!!v.get(k+'mute'));c.classList.toggle('callado',!!callado(i));
c.querySelector('small').textContent='Grupo '+[0,1,2,3,4,5].filter(n=>bit(v.get(k+'mgmask'),n)).map(n=>n+1)});[...grupos.children].forEach((b,n)=>b.classList.toggle('on',bit(v.get('mgmask'),n)))}
setInterval(()=>[...canales.children].forEach((c,i)=>{c.querySelector('i').style.height=callado(i)?'0':Math.round((v.get('i.'+i+'.mix')||0)*250*(.55+Math.random()*.45))+'px'}),150);
function abre(){ws=new WebSocket('ws://'+location.host+'/?mesa');ws.onmessage=({data})=>{const m=data.match(/^3:::SET([DS])\\^([^^]+)\\^(.*)$/);if(m){v.set(m[2],m[1]==='D'?+m[3]:m[3]);pinta()}}}abre();
wifi.onclick=async()=>{const r=await(await fetch('/__wifi',{method:'POST'})).json();wifi.textContent=r.cortada?'Volver a conectar':'Cortar la wifi'};
</script></body></html>`;
// La web cree que ya se ha configurado la mesa: es la de este mismo servidor
const SETTINGS = '<script>localStorage.getItem("mesaSonido")||localStorage.setItem("mesaSonido",JSON.stringify({host:location.host,channels:[],isKnown:true}))</script>';

const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname === '/__wifi' && req.method === 'POST') {
        isDown = !isDown;
        if (isDown) for (const socket of clients) if (!socket.isConsole) socket.destroy();
        return res.end(JSON.stringify({ cortada: isDown }));
    }
    const isPage = pathname === '/' || pathname === '/phone.html'; // la vista móvil de la mesa real
    const file = path.join(ROOT, decodeURIComponent(pathname));
    if (isPage) return res.writeHead(200, { 'Content-Type': TYPES['.html'] }).end(PAGE.replace('<body>', `<body>${SETTINGS}`));
    if (!file.startsWith(ROOT + path.sep) || pathname.includes('/.') || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return res.writeHead(404).end();
    return fs.createReadStream(file).pipe(res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }));
});
server.on('upgrade', (req, socket) => {
    socket.isConsole = req.url.includes('?mesa'); // la mesa dibujada en la página no pierde la conexión con «Cortar la wifi»
    accept(req, socket);
});
server.listen(PORT, '127.0.0.1', () => console.log(`Mesa simulada en http://localhost:${PORT}\nAquí se ve lo que recibe la mesa:`));
