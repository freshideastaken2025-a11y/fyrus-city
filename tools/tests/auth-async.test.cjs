// 40.20 guard: password hashing (scrypt) must not block the game server's event loop, sign-up stays one account per
// email even when two requests race, and login answers are the same for a wrong password and an unknown email.
// (12 auth calls in all: the auth limiter allows 12 per minute per address.)
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const APP = path.join(__dirname, '..', '..');
const SERVER = process.env.FYRUS_SERVER || path.join(APP, 'server.mjs');
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
(async () => {
  const port = 21000 + Math.floor(Math.random() * 1000), B = `http://127.0.0.1:${port}`;
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fyrus-auth-'));
  const srv = spawn(process.execPath, [SERVER], { env: { ...process.env, PORT: String(port), DATA_DIR: data, PUBLIC_DIR: APP, AI_LLM: 'off', NODE_ENV: 'production' }, stdio: 'ignore' });
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { await new Promise((r) => setTimeout(r, 200)); try { up = (await fetch(B + '/health')).ok; } catch {} }
    ok(up, 'server started');
    const post = async (p, body) => { const r = await fetch(B + '/api/auth/' + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => ({})) }; };

    const reg = await post('register', { email: 'a@fyrus.test', password: 'password123', name: 'Ana', age13: true });
    ok(reg.status === 200 && reg.json.token, 'register works');

    const [r1, r2] = await Promise.all([1, 2].map(() => post('register', { email: 'b@fyrus.test', password: 'password123', age13: true })));
    ok([r1.status, r2.status].sort().join() === '200,400', 'two racing sign-ups with one email: one account, one "already exists" (' + r1.status + ',' + r2.status + ')');

    ok((await post('login', { email: 'a@fyrus.test', password: 'password123' })).status === 200, 'login with the right password');
    const wrong = await post('login', { email: 'a@fyrus.test', password: 'nope-nope-nope' });
    const none = await post('login', { email: 'nobody@fyrus.test', password: 'nope-nope-nope' });
    ok(wrong.status === 401 && none.status === 401 && wrong.json.error === none.json.error, 'wrong password and unknown email give the same answer');

    // six logins in flight; /health must still answer at once (scryptSync made it wait for every hash in the queue)
    const t0 = Date.now();
    const logins = Promise.all([...Array(6)].map(() => post('login', { email: 'a@fyrus.test', password: 'wrong-password-' + Math.random() })));
    await new Promise((r) => setImmediate(r));
    const h0 = Date.now(); await fetch(B + '/health'); const health = Date.now() - h0;
    await logins; const all = Date.now() - t0;
    ok(health < Math.max(25, all / 2), `/health answers during 6 logins (${health} ms, logins took ${all} ms)`);
  } finally {
    srv.kill(); await new Promise((r) => srv.once('exit', r)); fs.rmSync(data, { recursive: true, force: true });
  }
})().catch((e) => { console.log('FAIL ' + e.message); failed++; }).finally(() => { console.log(failed ? `auth-async: ${failed} failed` : 'auth-async: ALL PASS'); process.exit(failed ? 1 : 0); });
