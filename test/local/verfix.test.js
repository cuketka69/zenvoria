// Admin vrátí žádost o ověření k opravě → pečovatelce odejde e-mail se seznamem chyb + upozornění v aplikaci,
// žádost je „K opravě“ (status rejected s prefixem) a pečovatelka ji může poslat znovu.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os');
const path = require('path'), assert = require('assert/strict');
const root = process.argv[2] || path.resolve(__dirname, '..', '..'), here = __dirname;
const procs = []; const kill = () => procs.forEach((p) => { try { p.kill(); } catch {} }); process.on('exit', kill);
const DB = 'http://127.0.0.1:54329/rest/v1/', BASE = 'http://localhost:3100';
const post = (t, body) => fetch(DB + t, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(body) });
// zachytávač e-mailů: server místo Resend API zapíše e-mail do souboru
const mailLog = path.join(os.tmpdir(), `zv-verfix-mail-${process.pid}.jsonl`);
const dbLog = path.join(os.tmpdir(), `zv-verfix-db-${process.pid}.log`);
const hook = path.join(os.tmpdir(), `zv-verfix-hook-${process.pid}.js`);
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
  const hash = require(path.join(root, 'node_modules/bcryptjs')).hashSync('Heslo123', 8);
  await post('zenvoria_users', [
    { id: 'uA1', email: 'admin1@t.cz', password_hash: hash, name: 'Admin Jedna', role: 'admin', status: 'active', email_verified: true },
    { id: 'uC', email: 'cg@t.cz', password_hash: hash, name: 'Eva Pečovatelka', role: 'caregiver', status: 'active', email_verified: true },
    { id: 'uF', email: 'fam@t.cz', password_hash: hash, name: 'Rodina Nová', role: 'family', status: 'active', email_verified: true },
  ]);
  await post('zenvoria_verifications', [{ id: 7, email: 'cg@t.cz', name: 'Eva Pečovatelka', loc: 'Brno', rate: 200, exp: 3, status: 'submitted', date: '2026-11-18', files: {} }]);
  const env = { ...process.env, PORT: '3100', SUPABASE_URL: 'http://127.0.0.1:54329', SUPABASE_SERVICE_ROLE_KEY: 'k', SESSION_SECRET: 'test-secret-1234567890', APP_URL: BASE, RESEND_API_KEY: 're_test', MAIL_ENABLED: '1', NODE_OPTIONS: `--require ${hook}` };
  procs.push(spawn(process.execPath, [path.join(root, 'server.js')], { cwd: root, env, stdio: 'ignore' }));
  for (let i = 0; i < 450; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch {} await wait(200); }
  try {
    const fam = new Client(); await fam.req('/api/auth/login', { method: 'POST', body: { email: 'fam@t.cz', password: 'Heslo123' } });
    let r = await fam.req('/api/verifications/7/request-fix', { method: 'POST', body: { issues: ['selfie'] } });
    assert.equal(r.status, 403); console.log('✓ rodina žádost k opravě vrátit nemůže');
    const adm = new Client(); r = await adm.req('/api/auth/login', { method: 'POST', body: { email: 'admin1@t.cz', password: 'Heslo123' } });
    assert.ok(r.data && r.data.user, 'admin přihlášen: ' + JSON.stringify(r.data));
    r = await adm.req('/api/verifications/7/request-fix', { method: 'POST', body: { issues: [], message: '  ' } });
    assert.equal(r.status, 400); console.log('✓ bez výběru i bez zprávy → 400');
    r = await adm.req('/api/verifications/7/request-fix', { method: 'POST', body: { issues: ['idfront', 'data', 'nesmysl'], message: 'Datum narození <2016> nesedí s věkem.' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(r.data.reason.startsWith('K opravě: ') && r.data.reason.includes('přední strana') && r.data.reason.includes('Datum narození') && !r.data.reason.includes('nesmysl'), r.data.reason);
    const row = (await (await fetch(DB + 'zenvoria_verifications?id=eq.7')).json())[0];
    assert.equal(row.status, 'rejected'); assert.equal(row.reason, r.data.reason); console.log('✓ žádost je „K opravě“ s důvodem (neznámé body ignorovány)');
    let m = []; for (let i = 0; i < 20 && !m.length; i++) { m = mails(); if (!m.length) await wait(150); }
    const mail = m.find((x) => (x.to || []).includes('cg@t.cz'));
    assert.ok(mail, 'e-mail pečovatelce: ' + JSON.stringify(m.map((x) => x.to)));
    assert.equal(mail.subject, 'Vaši žádost o ověření je potřeba opravit');
    assert.ok(mail.html.includes('přední strana') && mail.html.includes('Údaje o dokladu') && mail.html.includes('&lt;2016&gt;') && !mail.html.includes('<2016>'), 'obsah + escapování');
    assert.ok(mail.html.includes('#cg-verify') && mail.text.includes('Datum narození <2016>'));
    console.log('✓ pečovatelce přišel e-mail se seznamem chyb, zprávou (escapovanou) a odkazem na opravu');
    fs.writeFileSync(path.join(os.tmpdir(), 'zv-verfix-mail.html'), mail.html);
    const notes = await (await fetch(DB + 'zenvoria_notifications?user_id=eq.uC')).json();
    assert.ok(notes.some((n) => n.title === 'Žádost o ověření je potřeba opravit' && n.link === 'cg-verify')); console.log('✓ upozornění v aplikaci s odkazem na formulář');
    r = await adm.req('/api/verifications/7/request-fix', { method: 'POST', body: { issues: ['selfie'] } });
    assert.equal(r.status, 409); console.log('✓ už vrácenou žádost nejde vrátit znovu (409)');
    const cg = new Client(); await cg.req('/api/auth/login', { method: 'POST', body: { email: 'cg@t.cz', password: 'Heslo123' } });
    r = await cg.req('/api/bootstrap'); const mine = (r.data.verifications || []).find((v) => v.id === 7);
    assert.ok(mine && mine.status === 'rejected' && mine.reason.startsWith('K opravě: '), 'pečovatelka vidí důvod: ' + JSON.stringify(mine));
    console.log('✓ pečovatelka v aplikaci vidí, co opravit');
    // přílohy (fotky dokladů) se nesmí stahovat při načtení aplikace — 1. 1. 2027 to shodilo databázi
    fs.writeFileSync(dbLog, ''); r = await adm.req('/api/bootstrap'); assert.ok((r.data.verifications || []).some((v) => v.id === 7 && v.name === 'Eva Pečovatelka'));
    await adm.req('/api/verifications'); await cg.req('/api/bootstrap');
    const dbq = fs.readFileSync(dbLog, 'utf8').trim().split('\n').map((u) => new URL(u).searchParams.get('select') || '*');
    assert.ok(dbq.length >= 3, 'dotazů: ' + dbq.length); assert.ok(dbq.every((q) => q !== '*' && !q.split(',').includes('files')), 'stahují se přílohy: ' + dbq.join(' | '));
    r = await adm.req('/api/verifications/7/files'); assert.equal(r.status, 200); console.log('✓ seznam žádostí nestahuje přílohy, ty se načtou až u konkrétní žádosti');
    console.log('\nVŠE PROŠLO');
  } catch (e) { console.error('✗', e.message); kill(); process.exit(1); }
  kill(); try { fs.unlinkSync(hook); fs.unlinkSync(mailLog); fs.unlinkSync(dbLog); } catch {} process.exit(0);
})();
