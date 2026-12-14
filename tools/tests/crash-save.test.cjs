// 40.5 guard: an exception nobody catches makes the server save fyrus.json before it exits (exit code 1), and an
// unhandled promise rejection is logged while the server keeps answering.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const APP = path.join(__dirname, '..', '..');
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
function run(inject, port) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fyrus-crash-'));
  const srv = spawn(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(inject), path.join(APP, 'server.mjs')],
    { env: { ...process.env, PORT: String(port), DATA_DIR: data, PUBLIC_DIR: APP, AI_LLM: 'off', NODE_ENV: 'production' }, stdio: ['ignore', 'ignore', 'pipe'] });
  let err = ''; srv.stderr.on('data', (d) => (err += d));
  return { srv, data, err: () => err };
}
(async () => {
  const port1 = 20000 + Math.floor(Math.random() * 1000);
  const a = run('setTimeout(() => { throw new Error("crash-save test") }, 2500)', port1);
  const code = await new Promise((r) => { const t = setTimeout(() => { a.srv.kill(); r('timeout'); }, 15000); a.srv.once('exit', (c) => { clearTimeout(t); r(c); }); });
  ok(code === 1, 'uncaught exception exits with code 1 (container restarts it)');
  ok(/FATAL uncaught exception, saving before exit/.test(a.err()) && /crash-save test/.test(a.err()), 'the error is logged with its message');
  const f = path.join(a.data, 'fyrus.json');
  ok(fs.existsSync(f) && JSON.parse(fs.readFileSync(f, 'utf8')).users !== undefined, 'fyrus.json was written and is valid JSON');
  fs.rmSync(a.data, { recursive: true, force: true });

  const port2 = port1 + 1000;
  const b = run('setTimeout(() => { Promise.reject(new Error("rejection test")) }, 1500)', port2);
  let alive = false;
  for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 200)); try { if ((await fetch(`http://127.0.0.1:${port2}/health`)).ok && i > 12) { alive = true; break; } } catch {} }
  ok(alive && b.srv.exitCode === null, 'server keeps running after an unhandled rejection');
  ok(/unhandled promise rejection \(kept running\)/.test(b.err()) && /rejection test/.test(b.err()), 'the rejection is logged');
  b.srv.kill(); await new Promise((r) => b.srv.once('exit', r)); fs.rmSync(b.data, { recursive: true, force: true });
})().catch((e) => { console.log('FAIL ' + e.message); failed++; }).finally(() => { console.log(failed ? `crash-save: ${failed} failed` : 'crash-save: ALL PASS'); process.exit(failed ? 1 : 0); });
