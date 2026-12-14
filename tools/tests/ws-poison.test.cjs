// 40.21 guard: no WebSocket frame may take the server down. A first frame of `null` used to throw outside any
// try/catch (FATAL, whole server restarted), and objects like {"toString":1,"valueOf":1} threw inside handlers.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const APP = path.join(__dirname, '..', '..');
const SERVER = process.env.FYRUS_SERVER || path.join(APP, 'server.mjs');
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const port = 22000 + Math.floor(Math.random() * 1000), B = `http://127.0.0.1:${port}`;
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fyrus-ws-'));
  const srv = spawn(process.execPath, [SERVER], { env: { ...process.env, PORT: String(port), DATA_DIR: data, PUBLIC_DIR: APP, AI_LLM: 'off', NODE_ENV: 'production' }, stdio: ['ignore', 'ignore', 'pipe'] });
  let err = ''; srv.stderr.on('data', (d) => (err += d));
  const alive = async () => { try { return (await fetch(B + '/health')).ok && srv.exitCode === null; } catch { return false; } };
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { await wait(200); up = await alive(); }
    ok(up, 'server started');
    const open = () => new Promise((res, rej) => { const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`); ws.onopen = () => res(ws); ws.onerror = () => rej(new Error('ws error')); });

    const a = await open();
    for (const r of ['null', '1', '[]', '"x"', 'true']) a.send(r);
    await wait(500);
    ok(await alive(), 'first frames null / 1 / [] / "x" / true: server still up');

    const P = { toString: 1, valueOf: 1 };
    a.send(JSON.stringify({ t: 'hello', name: P, lang: P, color: P, token: P }));
    await wait(400);
    ok(await alive(), 'hello whose fields are {"toString":1,"valueOf":1}: server still up');
    a.close();

    const b = await open(); let welcomed = false;
    b.onmessage = (e) => { if (/"t":"welcome"/.test(e.data)) welcomed = true; };
    b.send(JSON.stringify({ t: 'hello', name: 'Poison test' }));
    for (let i = 0; i < 20 && !welcomed; i++) await wait(100);
    ok(welcomed, 'a normal hello is welcomed');
    for (const t of ['chat', 'pay', 'say', 'bank:send', 'market:list', 'estate:buy', 'job:apply'])
      b.send(JSON.stringify({ t, text: P, to: P, amount: P, id: P, price: P, plot: P, item: P, kind: P, n: P }));
    await wait(800);
    ok(await alive(), 'poisoned messages after hello: server still up');
    ok(!/FATAL|message failed|hello failed/.test(err), 'nothing thrown while handling them' + (err ? ' (stderr: ' + err.split('\n')[0].slice(0, 120) + ')' : ''));
    b.close();
  } finally {
    srv.kill(); await new Promise((r) => (srv.exitCode !== null ? r() : srv.once('exit', r))); fs.rmSync(data, { recursive: true, force: true });
  }
})().catch((e) => { console.log('FAIL ' + e.message); failed++; }).finally(() => { console.log(failed ? `ws-poison: ${failed} failed` : 'ws-poison: ALL PASS'); process.exit(failed ? 1 : 0); });
