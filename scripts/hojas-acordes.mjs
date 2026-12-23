// Lo llama generador_cantoral/cantoral_oficial.py:  node scripts/hojas-acordes.mjs '{"v":["M","m"],"x":[]}'
// Los diagramas salen de data/chords.json o, si se indica, del archivo de la variable SF_CHORDS.
// Escribe en la salida el LaTeX de las hojas de acordes: { block, index, count, missing }
import fs from 'node:fs';
import { sheetsToTex } from '../admin/hojas-acordes.mjs';

const { chords } = JSON.parse(fs.readFileSync(process.env.SF_CHORDS || new URL('../data/chords.json', import.meta.url), 'utf8'));
process.stdout.write(JSON.stringify(sheetsToTex(JSON.parse(process.argv[2]), chords)));
