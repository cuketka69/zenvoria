// Registrace → potvrzení e-mailu → žádost o ověření: kód platí 24 h a po vypršení se pošle nový sám,
// tarif se nabízí až po schválení, telefon se zdvojenou předvolbou se uloží správně.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os');
const path = require('path'), assert = require('assert/strict');
const root = process.argv[2] || path.resolve(__dirname, '..', '..'), here = __dirname;
const procs = []; const kill = () => procs.forEach((p) => { try { p.kill(); } catch {} }); process.on('exit', kill);
const DB = 'http://127.0.0.1:54329/rest/v1/', BASE = 'http://localhost:3100';
const post = (t, body) => fetch(DB + t, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(body) });
// zachytávač e-mailů: server místo Resend API zapíše e-mail do souboru
const mailLog = path.join(os.tmpdir(), `zv-regflow-mail-${process.pid}.jsonl`);
const dbLog = path.join(os.tmpdir(), `zv-regflow-db-${process.pid}.log`);
const hook = path.join(os.tmpdir(), `zv-regflow-hook-${process.pid}.js`);
fs.writeFileSync(hook, `const f=globalThis.fetch;globalThis.fetch=async(u,o)=>{if(String(u).includes('/zenvoria_verifications?')&&(!o||!o.method||o.method==='GET'))require('fs').appendFileSync(${JSON.stringify(dbLog)},String(u)+'\\n');if(String(u).includes('api.resend.com')){require('fs').appendFileSync(${JSON.stringify(mailLog)},o.body+'\\n');return new Response('{"id":"x"}',{status:200,headers:{'Content-Type':'application/json'}});}return f(u,o);};`);
const mails = () => (fs.existsSync(mailLog) ? fs.readFileSync(mailLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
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
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  procs.push(spawn(process.execPath, [path.join(here, 'fake_postgrest.js'), root, '54329'], { stdio: 'ignore' }));
  for (let i = 0; i < 50; i++) { try { await fetch(DB + 'zenvoria_users'); break; } catch { await wait(100); } }
  const env = { ...process.env, PORT: '3100', SUPABASE_URL: 'http://127.0.0.1:54329', SUPABASE_SERVICE_ROLE_KEY: 'k', SESSION_SECRET: 'test-secret-1234567890', APP_URL: BASE, RESEND_API_KEY: 're_test', MAIL_ENABLED: '1', NODE_OPTIONS: `--require ${hook}` };
  const hash = require(path.join(root, 'node_modules/bcryptjs')).hashSync('Heslo123', 8);
  await post('zenvoria_users', [{ id: 'uA1', email: 'admin1@t.cz', password_hash: hash, name: 'Admin Jedna', role: 'admin', status: 'active', email_verified: true }]);
  procs.push(spawn(process.execPath, [path.join(root, 'server.js')], { cwd: root, env, stdio: 'ignore' }));
  for (let i = 0; i < 450; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch {} await wait(200); }
  const get = async (q) => (await fetch(DB + q)).json();
  const ok = (m) => console.log('✓ ' + m);
  const PW = 'Zkouska-' + 'Heslo1!';
  const codeMails = (to) => mails().filter((x) => (x.to || []).includes(to) && /Ověřte svůj e-mail/.test(x.subject));
  const codeOf = (m) => m.text.match(/\b(\d{6})\b/)[1];
  const until = async (fn) => { for (let i = 0; i < 30; i++) { const v = fn(); if (v) return v; await wait(100); } return fn(); };
  try {
    const c = new Client(); await c.req('/api/auth/me');
    let r = await c.req('/api/auth/register', { method: 'POST', body: { name: 'Petr Zkušební', email: 'petr@t.cz', password: PW, role: 'caregiver', phone: '+420 +420 777 123 456' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const u = (await get('zenvoria_users?email=eq.petr@t.cz'))[0];
    assert.equal(u.phone, '+420 777 123 456'); ok('zdvojená předvolba se uloží jen jednou');
    await until(() => codeMails('petr@t.cz').length);
    assert.equal(codeMails('petr@t.cz').length, 1); assert.match(codeMails('petr@t.cz')[0].text, /24 hodin/); ok('kód odešel a platí 24 hodin');
    assert.ok(codeMails('petr@t.cz')[0].html.includes('#cg-verify'));
    assert.ok(!mails().some((x) => /tarif/i.test(x.subject + x.text)), 'po registraci bez nabídky tarifu');
    assert.ok(!(await get('zenvoria_notifications?select=*')).some((n) => n.type === 'plan-upsell')); ok('po registraci se nenabízí tarif (e-mail ani upozornění)');

    r = await c.req('/api/auth/verify-email/ensure', { method: 'POST' }); assert.deepEqual([r.status, r.data.sent], [200, false]); await wait(200);
    assert.equal(codeMails('petr@t.cz').length, 1); ok('platný kód se znovu neposílá');
    const key = encodeURIComponent((await get('zenvoria_settings?select=key')).map((x) => x.key).find((k) => k.includes(u.id) && /verif/i.test(k)));
    const rec = (await get('zenvoria_settings?key=eq.' + key))[0];
    assert.ok(rec.value.exp - Date.now() > 23 * 3600e3);
    await fetch(DB + 'zenvoria_settings?key=eq.' + key, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: { ...rec.value, exp: Date.now() - 1000 } }) });
    r = await c.req('/api/auth/verify-email', { method: 'POST', body: { code: codeOf(codeMails('petr@t.cz')[0]) } }); assert.equal(r.status, 400);
    r = await c.req('/api/auth/verify-email/ensure', { method: 'POST' }); assert.equal(r.data.sent, true);
    await until(() => codeMails('petr@t.cz').length === 2); assert.equal(codeMails('petr@t.cz').length, 2); ok('po vypršení se nový kód pošle sám');

    const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const body = { name: 'Petr Zkušební', init: 'PZ', loc: 'Brno', rate: 220, exp: 2, phone: '+420 00420777123456', docType: 'Obcansky prukaz', docNum: '123456789', birthDate: '1985-05-05', idFront: 'a.png', idBack: 'b.png', selfie: 'c.png', kind: 'helper', services: ['domacnost'], certifications: [], files: { idfront: px, idback: px, selfie: px } };
    const HS = fs.readFileSync(path.join(root, 'server.js'), 'utf8').match(/HELPER_SERVICES = new Set\(\[([^\]]+)\]/); body.services = [HS[1].match(/'([^']+)'/)[1]];
    r = await c.req('/api/verifications', { method: 'POST', body }); assert.deepEqual([r.status, r.data.reason], [403, 'email_not_verified']); ok('bez potvrzeného e-mailu žádost nejde odeslat');
    const code = codeOf(codeMails('petr@t.cz')[1]);
    const c2 = new Client(); await c2.req('/api/auth/me'); await c2.req('/api/auth/login', { method: 'POST', body: { email: 'petr@t.cz', password: PW } });
    r = await c.req('/api/auth/verify-email', { method: 'POST', body: { code: code.slice(0, 3) + ' ' + code.slice(3) } }); assert.equal(r.status, 200, JSON.stringify(r.data)); ok('kód projde i s mezerou');
    r = await c2.req('/api/auth/verify-email/ensure', { method: 'POST' }); assert.equal(r.data.alreadyVerified, true);
    r = await c2.req('/api/verifications', { method: 'POST', body }); assert.equal(r.status, 200, JSON.stringify(r.data)); ok('potvrzení na jednom zařízení platí hned i na druhém');
    const v = (await get('zenvoria_verifications?select=*'))[0]; assert.equal(v.phone, '+420777123456');

    const adm = new Client(); await adm.req('/api/auth/login', { method: 'POST', body: { email: 'admin1@t.cz', password: 'Heslo123' } });
    r = await adm.req(`/api/verifications/${v.id}/approve`, { method: 'POST' }); assert.equal(r.status, 200, JSON.stringify(r.data));
    const m = await until(() => mails().find((x) => x.subject === 'Vaše ověření bylo schváleno')); assert.ok(m);
    assert.match(m.text, /vyberte si tarif/); assert.ok(m.html.includes('#pricing') && !m.text.includes('nyní viditelný'));
    const n = (await get('zenvoria_notifications?select=*')).find((x) => x.type === 'verification' && String(x.user_id) === String(u.id)); assert.equal(n.link, 'pricing'); ok('po schválení bez tarifu: e-mail i upozornění vedou na výběr tarifu');

    // prohlížeč: pravidla, která drží rozepsaný formulář
    const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8').replace(/\r/g, '');
    const srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8').replace(/\r/g, '');
    const cli = new Function(app.match(/function cleanPhone[\s\S]*?\n}\n/)[0] + 'return cleanPhone')();
    const back = new Function('trimmedString', srv.match(/function cleanPhone[\s\S]*?\n}\n/)[0] + 'return cleanPhone')((x, k) => String(x || '').trim().slice(0, k));
    for (const [a, b] of [['+420 +420777123456', '+420777123456'], ['+420 420777123456', '+420 777123456'], ['+420 +421 905 123 456', '+421 905 123 456'], ['+420 602 420 777', '+420 602 420 777'], ['+421 0905 123 456', '+421 0905 123 456']]) { assert.equal(cli(a), b); assert.equal(back(a), b); }
    ok('čištění telefonu je v aplikaci i na serveru stejné');
    assert.match(app, /if\(verifyFormDirty\(\)\)return false/); ok('rozepsaný formulář zabrání automatickému obnovení stránky');
  } finally { kill(); for (const f of [mailLog, dbLog, hook]) { try { fs.unlinkSync(f); } catch {} } }
  process.exit(0);
})().catch((e) => { console.error('✗', e.message); kill(); process.exit(1); });
