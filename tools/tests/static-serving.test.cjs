// Static file serving guard (40.4 / 40.7 / 40.9): types, Brotli/gzip for text only, ETag + 304, cache lifetimes for
// versioned and plain files, 404 (not the app page) for a missing asset, the app for page-like paths, HEAD, and
// server source still hidden.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const APP = path.join(__dirname, '..', '..');
const PORT = 19000 + Math.floor(Math.random() * 1000);
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fyrus-static-'));
const srv = spawn(process.execPath, [path.join(APP, 'server.mjs')], { env: { ...process.env, PORT: String(PORT), DATA_DIR: data, PUBLIC_DIR: APP, AI_LLM: 'off', NODE_ENV: 'production' }, stdio: 'ignore' });
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const base = `http://127.0.0.1:${PORT}`;
// node's fetch decodes br/gzip itself; use http.get to see the raw headers and bytes
const http = require('http');
const get = (p, headers = {}, method = 'GET') => new Promise((resolve, reject) => {
  const r = http.request(base + p, { method, headers }, (res) => { const b = []; res.on('data', (d) => b.push(d)); res.on('end', () => resolve({ status: res.statusCode, h: res.headers, body: Buffer.concat(b) })); });
  r.on('error', reject); r.end();
});
(async () => {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/health')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const glb = fs.readdirSync(path.join(APP, 'assets/characters/human32')).find((n) => n.endsWith('.glb'));
  const js = fs.readdirSync(APP).find((n) => /^fyrus-.*\.js$/.test(n));

  const br = await get('/' + js + '?v=1', { 'accept-encoding': 'gzip, br' });
  ok(br.status === 200 && br.h['content-type'] === 'application/javascript' && br.h['content-encoding'] === 'br', 'script: javascript type, Brotli when accepted');
  ok(zlib.brotliDecompressSync(br.body).equals(fs.readFileSync(path.join(APP, js))), 'Brotli body decodes to the file');
  const gz = await get('/' + js, { 'accept-encoding': 'gzip' });
  ok(gz.h['content-encoding'] === 'gzip' && zlib.gunzipSync(gz.body).length === fs.statSync(path.join(APP, js)).size, 'gzip when only gzip is accepted');
  ok(/immutable/.test(br.h['cache-control']) && /max-age=2592000/.test(br.h['cache-control']), 'versioned (?v=) file: 30-day immutable cache');
  ok(gz.h['cache-control'] === 'public, max-age=86400', 'unversioned file: one-day cache');

  const etag = br.h.etag; const again = await get('/' + js + '?v=1', { 'if-none-match': etag });
  ok(!!etag && again.status === 304 && again.body.length === 0, 'ETag revalidation answers 304 with no body');

  const model = await get('/assets/characters/human32/' + glb + '?v=1', { 'accept-encoding': 'gzip, br' });
  ok(model.status === 200 && model.h['content-type'] === 'model/gltf-binary' && !model.h['content-encoding'] && Number(model.h['content-length']) === model.body.length && model.body.readUInt32LE(0) === 0x46546c67, 'GLB: model type, streamed raw with content-length');
  const head = await get('/assets/characters/human32/' + glb, {}, 'HEAD');
  ok(head.status === 200 && head.body.length === 0 && Number(head.h['content-length']) > 0, 'HEAD gives headers only');

  for (const p of ['/nope-' + Date.now() + '.js?v=3', '/assets/missing.png', '/assets/missing.glb', '/vendor/missing.css']) {
    const r = await get(p); ok(r.status === 404 && !/<html/i.test(r.body.toString()) && r.h['cache-control'] === 'no-store', 'missing asset is a 404, not the app: ' + p);
  }
  for (const p of ['/', '/some/in-game/route', '/u/some.name', '/missing.html']) {
    const r = await get(p); ok(r.status === 200 && /<title>Fyrus City<\/title>/.test(r.body.toString()) && r.h['cache-control'] === 'no-cache', 'page path opens the app (no-cache): ' + p);
  }
  for (const p of ['/server.mjs', '/package.json', '/src/server/index.2.mjs', '/.git/config']) {
    const r = await get(p); ok(r.status === 404, 'server source stays hidden: ' + p);
  }
})().catch((e) => { console.log('FAIL ' + e.message); failed++; }).finally(async () => { srv.kill(); await new Promise((r) => srv.once('exit', r)); try { fs.rmSync(data, { recursive: true, force: true }); } catch {} console.log(failed ? `static: ${failed} failed` : 'static: ALL PASS'); process.exit(failed ? 1 : 0); });
