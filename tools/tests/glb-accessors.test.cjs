// Every accessor in every shipped .glb must have a positive count. A null count (seen in the hair32 strand
// cards) makes GLTFLoader build an empty attribute, and WebGL then fails each draw with
// "Vertex buffer is not big enough for the draw call", so the mesh never shows.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..', 'assets');
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.glb')) files.push(p); } })(root);
let bad = 0;
for (const f of files) {
  const b = fs.readFileSync(f);
  if (b.readUInt32LE(0) !== 0x46546c67) { console.log('FAIL not a glb', f); bad++; continue; }
  if (b.readUInt32LE(8) !== b.length) { console.log('FAIL header length', f); bad++; }
  const j = JSON.parse(b.slice(20, 20 + b.readUInt32LE(12)).toString());
  (j.accessors || []).forEach((a, i) => { if (!(a.count > 0)) { console.log('FAIL', path.relative(root, f), 'accessor', i, 'count', a.count); bad++; } });
}
console.log(bad ? 'FAIL ' + bad : 'ok', files.length, 'glb files');
process.exit(bad ? 1 : 0);
