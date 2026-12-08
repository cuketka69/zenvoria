// Pomocnice = ověřená identita bez certifikátu: odešle ověření jen s dokladem, smí jen služby bez odborné péče,
// po schválení je veřejná s cert=false; doplněním osvědčení se z ní stane pečovatelka.
const { spawn } = require('child_process');
const path = require('path'), assert = require('assert/strict');
const root = process.argv[2] || path.resolve(__dirname, '..', '..'), here = __dirname;
const procs = []; const kill = () => procs.forEach((p) => { try { p.kill(); } catch {} }); process.on('exit', kill);
const DB = 'http://127.0.0.1:54329/rest/v1/', BASE = 'http://localhost:3100';
const post = (t, body) => fetch(DB + t, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(body) });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
class Client {
  constructor() { this.jar = {}; }
  async req(p, { method = 'GET', body } = {}) {
    const headers = { 'Content-Type': 'application/json', Origin: BASE, Cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; ') };
    if (this.jar.zv_csrf) headers['X-CSRF-Token'] = decodeURIComponent(this.jar.zv_csrf);
    const r = await fetch(BASE + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); this.jar[kv.slice(0, i)] = kv.slice(i + 1); }
    const txt = await r.text(); let data = txt; try { data = JSON.parse(txt); } catch {}
    return { status: r.status, data };
  }
}
(async () => {
  procs.push(spawn(process.execPath, [path.join(here, 'fake_postgrest.js'), root, '54329'], { stdio: 'ignore' }));
  for (let i = 0; i < 50; i++) { try { await fetch(DB + 'zenvoria_users'); break; } catch { await wait(100); } }
  const hash = require(path.join(root, 'node_modules/bcryptjs')).hashSync('Heslo123', 8);
  await post('zenvoria_users', [
    { id: 'uA', email: 'admin@t.cz', password_hash: hash, name: 'Admin', role: 'admin', status: 'active', email_verified: true },
    { id: 'uH', email: 'pomoc@t.cz', password_hash: hash, name: 'Hana Pomocná', role: 'caregiver', status: 'active', email_verified: true },
  ]);
  const env = { ...process.env, PORT: '3100', SUPABASE_URL: 'http://127.0.0.1:54329', SUPABASE_SERVICE_ROLE_KEY: 'k', SESSION_SECRET: 'test-secret-1234567890', APP_URL: BASE, RESEND_API_KEY: '' };
  procs.push(spawn(process.execPath, [path.join(root, 'server.js')], { cwd: root, env, stdio: 'ignore' }));
  for (let i = 0; i < 100; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch {} await wait(200); }
  try {
    const sharp = require(path.join(root, 'node_modules/sharp'));
    const png = 'data:image/png;base64,' + (await sharp({ create: { width: 8, height: 8, channels: 3, background: '#4a6' } }).png().toBuffer()).toString('base64');
    const base = { name: 'Hana Pomocná', init: 'HP', loc: 'Brno', rate: 180, exp: 2, phone: '+420700000000', docType: 'Obcansky prukaz', docNum: '123', birthDate: '1980-01-01',
      idFront: 'a.png', idBack: 'b.png', selfie: 'c.png', files: { idfront: png, idback: png, selfie: png } };
    const h = new Client(); const lg = await h.req('/api/auth/login', { method: 'POST', body: { email: 'pomoc@t.cz', password: 'Heslo123' } }); assert.ok(lg.data && lg.data.user, 'login: ' + JSON.stringify(lg.data));
    let r = await h.req('/api/verifications', { method: 'POST', body: { ...base, services: ['pomoc'] } });
    assert.equal(r.status, 400, JSON.stringify(r.data)); console.log('✓ pečovatelka bez certifikátu (bez volby pomocnice) neprojde:', r.data.error);
    r = await h.req('/api/verifications', { method: 'POST', body: { ...base, kind: 'helper', services: ['pomoc', 'osobni'] } });
    assert.equal(r.status, 400); assert.match(r.data.error, /Bez certifikátu/); console.log('✓ pomocnice nesmí nabízet odbornou péči (osobní péče → 400)');
    r = await h.req('/api/verifications', { method: 'POST', body: { ...base, kind: 'helper', services: ['pomoc', 'nakupy', 'spolecnost', 'lekar'] } });
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.verification.kind, 'helper'); assert.ok(!r.data.verification.cert);
    const vid = r.data.verification.id; console.log('✓ pomocnice odešle ověření jen s dokladem a selfie (kind=helper, bez certifikátu)');
    const a = new Client(); await a.req('/api/auth/login', { method: 'POST', body: { email: 'admin@t.cz', password: 'Heslo123' } });
    r = await a.req('/api/bootstrap'); assert.equal((r.data.verifications || []).find((v) => v.id === vid).kind, 'helper'); console.log('✓ admin vidí u žádosti, že jde o pomocnici');
    r = await a.req(`/api/verifications/${vid}/approve`, { method: 'POST' }); assert.equal(r.status, 200);
    const row = (await (await fetch(DB + 'zenvoria_caregivers?email=eq.pomoc@t.cz')).json())[0];
    assert.equal(row.verified, true); assert.equal(row.cert, false); console.log('✓ po schválení je veřejná jako pomocnice (verified, cert=false)');
    const anon = new Client(); r = await anon.req('/api/bootstrap');
    const pub = (r.data.caregivers || []).find((c) => c.email === 'pomoc@t.cz' || c.name === 'Hana Pomocná');
    assert.ok(pub && pub.cert === false, 'veřejný výpis nese cert=false: ' + JSON.stringify(pub && { cert: pub.cert })); console.log('✓ návštěvník ji vidí s příznakem pomocnice (cert=false)');
    // úprava profilu je vázaná na tarif (stejně jako u pečovatelek)
    await fetch(DB + 'zenvoria_caregivers?email=eq.pomoc@t.cz', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ plan: 'premium', plan_status: 'active' }) });
    r = await h.req(`/api/caregivers/${row.id}`, { method: 'PATCH', body: { services: ['pomoc', 'hygiena'] } });
    assert.equal(r.status, 400, JSON.stringify(r.data)); console.log('✓ v profilu si pomocnice nepřidá odbornou službu (hygiena → 400)');
    r = await h.req(`/api/caregivers/${row.id}`, { method: 'PATCH', body: { services: ['pomoc', 'spolecnost'] } });
    assert.equal(r.status, 200, JSON.stringify(r.data)); console.log('✓ služby bez certifikátu upraví normálně');
    r = await h.req('/api/certifications', { method: 'POST', body: { name: 'Kurz pečovatelky', issuer: 'Diakonie', fileName: 'kurz.pdf', fileData: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%t\n').toString('base64') } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    r = await a.req(`/api/verifications/${r.data.verification.id}/approve`, { method: 'POST' }); assert.equal(r.status, 200);
    const up = (await (await fetch(DB + 'zenvoria_caregivers?email=eq.pomoc@t.cz')).json())[0];
    assert.equal(up.cert, true); console.log('✓ po schválení doplněného osvědčení se z pomocnice stane pečovatelka (cert=true)');
    r = await h.req(`/api/caregivers/${row.id}`, { method: 'PATCH', body: { services: ['pomoc', 'hygiena'] } });
    assert.equal(r.status, 200); console.log('✓ pak už smí nabízet i odbornou péči');
    console.log('\nVŠE PROŠLO');
  } catch (e) { console.error('✗', e.message); kill(); process.exit(1); }
  kill(); process.exit(0);
})();
