// 40.13 guard: shared libraries load once, before the add-ons that use them, and every on-demand request for them asks
// for the same version as the page (else a second copy is fetched and run, or the tower/NPCs race the loader).
const fs = require('fs'), path = require('path');
const APP = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(APP, 'src/client/template.html'), 'utf8');
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const tags = [...html.matchAll(/<script src="\/([^"?]+)(?:\?v=([^"]+))?"([^>]*)><\/script>/g)].map((m, i) => ({ file: m[1], v: m[2] || '', defer: /defer/.test(m[3]), i }));
const at = (f) => tags.findIndex((t) => t.file === f);
const LIBS = ['fyrus-gltf-loader.js', 'fyrus-avatar20.js'];
for (const lib of LIBS) {
  const li = at(lib); ok(li >= 0, lib + ' is loaded by the page');
  ok(tags.filter((t) => t.file === lib).length === 1, lib + ' has exactly one tag');
  const v = li >= 0 ? tags[li].v : null;
  for (const f of fs.readdirSync(APP).filter((n) => /^fyrus-.*\.js$/.test(n))) {
    const src = fs.readFileSync(path.join(APP, f), 'utf8');
    const asks = [...src.matchAll(new RegExp("['\"]/" + lib.replace(/\./g, '\\.') + "\\?v=([^'\"]+)['\"]", 'g'))].map((m) => m[1]);
    if (!asks.length) continue;
    ok(asks.every((x) => x === v), `${f} asks for ${lib} v${asks.join(',')} (page has v${v})`);
    const ui = at(f);
    if (ui >= 0) ok(!tags[ui].defer || ui > li, `${f} runs after ${lib}`);
  }
}
ok(at('fyrus-skyline.js') > at('fyrus-gltf-loader.js'), 'fyrus-skyline.js runs after the glTF loader');
console.log(failed ? `script-order: ${failed} failed` : 'script-order: ALL PASS'); process.exit(failed ? 1 : 0);
