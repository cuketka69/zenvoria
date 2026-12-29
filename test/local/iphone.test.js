// iPhone (Safari) neumí uložit plátno jako WebP a vrátí velké PNG → žádost o ověření s fotkami z iPhonu server odmítal.
// Aplikace proto pošle JPEG a server snese i větší PNG ze starší verze aplikace. K tomu obchodní podmínky bez provize.
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), assert = require('assert/strict');
const root = process.argv[2] || path.resolve(__dirname, '..', '..'), here = __dirname;
const procs = []; const kill = () => procs.forEach((p) => { try { p.kill(); } catch {} }); process.on('exit', kill);
const DB = 'http://127.0.0.1:54329/rest/v1/', BASE = 'http://localhost:3100';
const post = (t, body) => fetch(DB + t, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(body) });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const jar = {};
async function req(p, body) {
  const headers = { 'Content-Type': 'application/json', Origin: BASE, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') };
  if (jar.zv_csrf) headers['X-CSRF-Token'] = decodeURIComponent(jar.zv_csrf);
  const r = await fetch(BASE + p, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined });
  for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
  return { status: r.status, data: await r.json() };
}
(async () => {
  try {
    // 1) aplikace: když prohlížeč WebP neumí, použije se JPEG
    const src = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
    const fn = src.slice(src.indexOf('function canvasPhoto('), src.indexOf('/* načte fotku nebo PDF jako data URL'));
    const canvas = (webp) => ({ width: 9, height: 9, getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL: (t) => `data:${t === 'image/webp' && !webp ? 'image/png' : t};base64,AA` });
    const run = (webp) => new Function('document', `${fn};return canvasPhoto`)({ createElement: () => canvas(webp) })(canvas(webp), .8);
    assert.match(run(false), /^data:image\/jpeg/); assert.match(run(true), /^data:image\/webp/);
    assert.equal((src.match(/toDataURL\('image\/webp'/g) || []).length, 2, 'WebP z plátna jen přes canvasPhoto (a logo střediska)');
    console.log('✓ iPhone pošle JPEG, ostatní WebP');
    // datum narození: rok a měsíc ze seznamu (jen šipkami po měsících to bylo přes 500 klepnutí)
    assert.match(fs.readFileSync(path.join(root, 'deferred-views.html'), 'utf8'), /<input[^>]*data-birth[^>]*id="vfBirthDate"/);
    assert.match(src, /headSelect\('Rok',years,viewY/); assert.match(src, /headSelect\('Měsíc',DP_MONTHS/);
    console.log('✓ datum narození má výběr roku a měsíce');
    // 2) server
    procs.push(spawn(process.execPath, [path.join(here, 'fake_postgrest.js'), root, '54329'], { stdio: 'ignore' }));
    for (let i = 0; i < 50; i++) { try { await fetch(DB + 'zenvoria_users'); break; } catch { await wait(100); } }
    const hash = require(path.join(root, 'node_modules/bcryptjs')).hashSync('Heslo123', 8);
    await post('zenvoria_users', [{ id: 'uC', email: 'cg@t.cz', password_hash: hash, name: 'Eva Nová', role: 'caregiver', status: 'active', email_verified: true }]);
    const env = { ...process.env, PORT: '3100', SUPABASE_URL: 'http://127.0.0.1:54329', SUPABASE_SERVICE_ROLE_KEY: 'k', SESSION_SECRET: 'test-secret-1234567890', APP_URL: BASE, RESEND_API_KEY: '' };
    procs.push(spawn(process.execPath, [path.join(root, 'server.js')], { cwd: root, env, stdio: 'ignore' }));
    for (let i = 0; i < 450; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch {} await wait(200); }
    const sharp = require(path.join(root, 'node_modules/sharp'));
    const noise = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: '#777', noise: { type: 'gaussian', mean: 128, sigma: 30 } } }).png().toBuffer();
    const png = await noise(1150, 1000), huge = await noise(1600, 1600);
    assert.ok(png.length > 2 * 1048576 && png.length < 5 * 1048576 && huge.length > 5 * 1048576, `velikosti ${png.length}, ${huge.length}`);
    const url = (b) => 'data:image/png;base64,' + b.toString('base64');
    const body = (f) => ({ name: 'Eva Nová', loc: 'Brno', rate: 200, exp: 3, phone: '+420 777123456', docType: 'Obcansky prukaz', docNum: '123456789', birthDate: '1980-05-05', idFront: 'a.webp', idBack: 'b.webp', selfie: 'c.webp', services: ['spolecnost'], kind: 'helper', files: { idfront: f, idback: url(png), selfie: url(png) } });
    let r = await req('/api/auth/login', { email: 'cg@t.cz', password: 'Heslo123' }); assert.equal(r.status, 200);
    r = await req('/api/verifications', body(url(huge))); assert.equal(r.status, 400); console.log('✓ příliš velká fotka (nad 5 MB) se dál odmítne');
    r = await req('/api/verifications', body(url(png))); assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 200));
    const row = (await (await fetch(DB + 'zenvoria_verifications?email=eq.cg@t.cz')).json())[0];
    assert.equal(row.status, 'submitted'); for (const k of ['idfront', 'idback', 'selfie']) assert.match(row.files[k], /^data:image\/webp/);
    console.log('✓ PNG kolem 3 MB z iPhonu projde a uloží se jako WebP');
    // 3) obchodní podmínky
    const terms = await (await fetch(BASE + '/obchodni-podminky')).text();
    for (const t of [terms, src]) { assert.match(t, /neúčtuje žádnou provizi/); assert.ok(!t.includes('Platforma si může účtovat')); }
    console.log('✓ podmínky: platba přímo pečovatelce, bez provize');
    console.log('\nVŠE PROŠLO'); kill(); process.exit(0);
  } catch (e) { console.error('✗', e.message); kill(); process.exit(1); }
})();
