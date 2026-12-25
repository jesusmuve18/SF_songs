'use strict';

// Lectura y escritura de archivos ZIP con lo que trae Node (los .cgsf son un ZIP). El del navegador es zip-web.mjs.

const zlib = require('zlib');

const MAX_ENTRIES = 5000;
const MAX_TOTAL_BYTES = 500 * 1024 * 1024; // descomprimido: evita que un archivo manipulado agote la memoria
const STORED_EXT = /\.(png|jpe?g|pdf)$/i;  // ya vienen comprimidos

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});

function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

/** entries: [{ name, data: Buffer }] -> Buffer con el ZIP */
function writeZip(entries) {
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const body = [];
    const directory = [];
    let offset = 0;
    for (const { name, data } of entries) {
        const nameBuf = Buffer.from(name, 'utf8');
        const store = STORED_EXT.test(name);
        const packed = store ? data : zlib.deflateRawSync(data);
        const common = Buffer.alloc(26); // campos comunes a la cabecera local y a la del directorio
        common.writeUInt16LE(20, 0);
        common.writeUInt16LE(0x0800, 2); // nombres en UTF-8
        common.writeUInt16LE(store ? 0 : 8, 4);
        common.writeUInt16LE(time, 6);
        common.writeUInt16LE(date, 8);
        common.writeUInt32LE(crc32(data), 10);
        common.writeUInt32LE(packed.length, 14);
        common.writeUInt32LE(data.length, 18);
        common.writeUInt16LE(nameBuf.length, 22);
        body.push(Buffer.from([0x50, 0x4b, 3, 4]), common, nameBuf, packed);

        const tail = Buffer.alloc(14);
        tail.writeUInt32LE(offset, 10);
        directory.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), common, tail, nameBuf);
        offset += 30 + nameBuf.length + packed.length;
    }
    const dir = Buffer.concat(directory);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(dir.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...body, dir, end]);
}

function isZip(buf) {
    return buf.length > 22 && buf.readUInt32LE(0) === 0x04034b50;
}

/** Buffer -> Map(nombre -> Buffer). Los nombres se devuelven tal cual: quien los use debe validarlos. */
function readZip(buf) {
    const broken = () => new Error('El archivo está dañado o incompleto.');
    let end = buf.length - 22;
    while (end >= 0 && end > buf.length - 22 - 65536 && buf.readUInt32LE(end) !== 0x06054b50) end--;
    if (end < 0 || buf.readUInt32LE(end) !== 0x06054b50) throw broken();
    const count = buf.readUInt16LE(end + 10);
    if (count > MAX_ENTRIES) throw new Error('El archivo contiene demasiados elementos.');

    const files = new Map();
    let total = 0;
    try {
        let at = buf.readUInt32LE(end + 16);
        for (let i = 0; i < count; i++) {
            if (buf.readUInt32LE(at) !== 0x02014b50) throw broken();
            const flags = buf.readUInt16LE(at + 8);
            const method = buf.readUInt16LE(at + 10);
            const crc = buf.readUInt32LE(at + 16);
            const packedSize = buf.readUInt32LE(at + 20);
            const size = buf.readUInt32LE(at + 24);
            const nameLen = buf.readUInt16LE(at + 28);
            const local = buf.readUInt32LE(at + 42);
            const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
            at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
            if (name.endsWith('/')) continue;
            if (flags & 1 || (method !== 0 && method !== 8)) throw broken();
            total += size;
            if (total > MAX_TOTAL_BYTES) throw new Error('El archivo ocupa demasiado una vez descomprimido.');
            const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
            const packed = buf.subarray(start, start + packedSize);
            const data = method === 0 ? Buffer.from(packed) : zlib.inflateRawSync(packed, { maxOutputLength: Math.max(size, 1) });
            if (data.length !== size || crc32(data) !== crc) throw broken();
            files.set(name, data);
        }
    } catch (err) {
        if (err instanceof RangeError || err.code) throw broken(); // tamaños o posiciones imposibles
        throw err;
    }
    return files;
}

module.exports = { writeZip, readZip, isZip };
