'use strict';

// Altura real que da LuaLaTeX a cada línea de un cantoral. La usan el servidor del panel, mientras se edita, y
// scripts/measure-cantoral.mjs, que prepara las medidas de la página pública.

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Vuelca los nodos TeX de cada línea: b=caja(alto,profundidad) g=glue k=kern p=penalti w=otros
const MEASURE_SETUP = String.raw`\begin{document}
\directlua{
 local f=io.open("medidas.txt","w")
 local pt=function(x) return string.format("\csstring\%.4f",x/65536) end
 f:write(pt(tex.dimen.textheight)," ",pt(tex.skip.topskip.width)," ",pt(tex.dimen.maxdepth),"\string\n")
 function sfmedir()
  local o={}
  local n=tex.box[0].list.next
  while n do
   local t=node.type(n.id)
   local s="w"
   if t=="hlist" or t=="vlist" or t=="rule" then s="b"..pt(n.height)..","..pt(n.depth)
   elseif t=="glue" then s="g"..pt(n.width)
   elseif t=="kern" then s="k"..pt(n.kern)
   elseif t=="penalty" then s="p"..n.penalty end
   o[\csstring\#o+1]=s
   n=n.next
  end
  f:write(table.concat(o," "),"\string\n")
 end
 function sfcerrar() f:close() end}
\newdimen\sfancho
\newcommand{\sfmedir}[1]{\setbox0\vbox{\pretolerance\multicolpretolerance\tolerance\multicoltolerance\hsize\sfancho\linewidth\hsize\columnwidth\hsize\hrule height0pt\prevdepth2.5pt\relax#1\par}\directlua{sfmedir()}}`;
/** Letra y ancho de columna de unas canciones (letra-cantoral.mjs). */
const lookTex = ({ size, cols }) => `\\sfancho${cols === 1 ? 129 : 61.5}mm ${size === 8.7 && cols === 2 ? '\\fontsize{8.7}{9.9}\\selectfont' : `\\letracancion{${size}}`}`;
const USUAL_LOOK = { size: 8.7, cols: 2 };

/** Mide unas líneas ({ line, look }, o solo el texto) con el preámbulo dado: { page: { textHeight, topSkip, maxDepth }, nodes: [los de cada línea] }. */
async function measureLines(preamble, lines, fontsDir) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-medidas-'));
    try {
        fs.symlinkSync(fontsDir, path.join(dir, 'fuentes'), 'junction');
        fs.writeFileSync(path.join(dir, 'medir.tex'), [
            preamble + MEASURE_SETUP,
            // Cada una en su grupo: \letracancion cambia órdenes que las siguientes necesitan como estaban
            ...lines.map((l) => `{${lookTex(l.look || USUAL_LOOK)}\\sfmedir{${l.line ?? l}}}`),
            '\\directlua{sfcerrar()}\\end{document}',
        ].join('\n'), 'utf8');
        await new Promise((resolve, reject) => {
            execFile('lualatex', ['-interaction=nonstopmode', '-halt-on-error', 'medir.tex'],
                { cwd: dir, timeout: 120000, maxBuffer: 20 * 1024 * 1024 }, (err) => (err ? reject(err) : resolve()));
        });
        const out = fs.readFileSync(path.join(dir, 'medidas.txt'), 'utf8').trimEnd().split('\n');
        if (out.length !== lines.length + 1) throw new Error('Medición incompleta.');
        const [textHeight, topSkip, maxDepth] = out[0].split(' ').map(Number);
        return { page: { textHeight, topSkip, maxDepth }, nodes: out.slice(1) };
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

module.exports = { measureLines };
