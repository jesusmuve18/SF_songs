/** Lectura y escritura de archivos ZIP en el navegador. Mismos límites que cantoral-zip.js, el del servidor. */

const MAX_ENTRIES = 5000;
const MAX_TOTAL_BYTES = 500 * 1024 * 1024; // descomprimido: evita que un archivo manipulado agote la memoria
const STORED_EXT = /\.(png|jpe?g|pdf)$/i;  // ya vienen comprimidos

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
});

function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

/** Pasa los bytes por un compresor o descompresor. Se para si salen más de `max`. */
async function pipe(bytes, stream, max = Infinity) {
    const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > max) {
            await reader.cancel();
            throw new Error('Tamaño inesperado');
        }
        chunks.push(value);
    }
    return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

/** entries: [{ name, data: Uint8Array }] -> Blob con el ZIP */
export async function writeZip(entries) {
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const header = (size, fields) => {
        const view = new DataView(new ArrayBuffer(size));
        for (const [at, bytes, value] of fields) view[bytes === 2 ? 'setUint16' : 'setUint32'](at, value, true);
        return new Uint8Array(view.buffer);
    };
    const body = [];
    const directory = [];
    let offset = 0;
    let directorySize = 0;
    for (const { name, data } of entries) {
        const nameBytes = new TextEncoder().encode(name);
        const store = STORED_EXT.test(name);
        const packed = store ? data : await pipe(data, new CompressionStream('deflate-raw'));
        const common = header(26, [ // campos comunes a la cabecera local y a la del directorio
            [0, 2, 20], [2, 2, 0x0800], [4, 2, store ? 0 : 8], [6, 2, time], [8, 2, date],
            [10, 4, crc32(data)], [14, 4, packed.length], [18, 4, data.length], [22, 2, nameBytes.length],
        ]);
        body.push(header(4, [[0, 4, 0x04034b50]]), common, nameBytes, packed);
        directory.push(header(6, [[0, 4, 0x02014b50], [4, 2, 20]]), common, header(14, [[10, 4, offset]]), nameBytes);
        offset += 30 + nameBytes.length + packed.length;
        directorySize += 46 + nameBytes.length;
    }
    const end = header(22, [[0, 4, 0x06054b50], [8, 2, entries.length], [10, 2, entries.length], [12, 4, directorySize], [16, 4, offset]]);
    return new Blob([...body, ...directory, end], { type: 'application/octet-stream' });
}

const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

export const isZip = (bytes) => bytes.length > 22 && viewOf(bytes).getUint32(0, true) === 0x04034b50;

/** Uint8Array -> Map(nombre -> Uint8Array). Los nombres se devuelven tal cual: quien los use debe validarlos. */
export async function readZip(bytes) {
    const view = viewOf(bytes);
    const u16 = (at) => view.getUint16(at, true);
    const u32 = (at) => view.getUint32(at, true);
    const broken = () => new Error('El archivo está dañado o incompleto.');
    let end = bytes.length - 22;
    while (end >= 0 && end > bytes.length - 22 - 65536 && u32(end) !== 0x06054b50) end--;
    if (end < 0 || u32(end) !== 0x06054b50) throw broken();
    const count = u16(end + 10);
    if (count > MAX_ENTRIES) throw new Error('El archivo contiene demasiados elementos.');

    const found = [];
    let total = 0;
    try {
        let at = u32(end + 16);
        for (let i = 0; i < count; i++) {
            if (u32(at) !== 0x02014b50) throw broken();
            const nameLength = u16(at + 28);
            const entry = {
                flags: u16(at + 8), method: u16(at + 10), crc: u32(at + 16), packedSize: u32(at + 20), size: u32(at + 24), local: u32(at + 42),
                name: new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)),
            };
            at += 46 + nameLength + u16(at + 30) + u16(at + 32);
            if (entry.name.endsWith('/')) continue;
            if (entry.flags & 1 || (entry.method !== 0 && entry.method !== 8)) throw broken();
            entry.start = entry.local + 30 + u16(entry.local + 26) + u16(entry.local + 28);
            total += entry.size;
            found.push(entry);
        }
    } catch {
        throw broken(); // posiciones imposibles
    }
    if (total > MAX_TOTAL_BYTES) throw new Error('El archivo ocupa demasiado una vez descomprimido.');

    const files = new Map();
    for (const { name, method, crc, packedSize, size, start } of found) {
        const packed = bytes.subarray(start, start + packedSize);
        const data = method === 0 ? packed.slice() : await pipe(packed, new DecompressionStream('deflate-raw'), size).catch(() => { throw broken(); });
        if (data.length !== size || crc32(data) !== crc) throw broken();
        files.set(name, data);
    }
    return files;
}
