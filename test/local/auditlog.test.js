// Audit log v administraci: stránkování celé historie, filtr podle dne a druhu, hledání a seznam nedokončených registrací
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
  login(email) { return this.req('/api/auth/login', { method: 'POST', body: { email, password: 'Heslo123' } }); }
}
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ok = (m) => console.log('✓', m);
(async () => {
  procs.push(spawn(process.execPath, [path.join(here, 'fake_postgrest.js'), root, '54329'], { stdio: 'ignore' }));
  for (let i = 0; i < 50; i++) { try { await fetch(DB + 'zenvoria_users'); break; } catch { await wait(100); } }
  const hash = require(path.join(root, 'node_modules/bcryptjs')).hashSync('Heslo123', 8);
  const cg = (n, name, email, verified = true) => ({ id: uid(n), email, name, phone: `+42060000000${n}`, role: 'caregiver', status: 'active', email_verified: verified });
  await post('zenvoria_users', [
    { id: uid(99), email: 'admin1@t.cz', password_hash: hash, name: 'Admin Jedna', role: 'admin', status: 'active', email_verified: true },
    { id: uid(98), email: 'fam1@t.cz', password_hash: hash, name: 'Rodina Nová', role: 'family', status: 'active', email_verified: false },
    cg(1, 'Jana Bezmailu', 'jana@t.cz', false), cg(2, 'Eva Bezformuláře', 'eva@t.cz'), cg(3, 'Ota Čekající', 'ota@t.cz'),
    cg(4, 'Iva Opravná', 'iva@t.cz'), cg(5, 'Pavla Hotová', 'pavla@t.cz'), cg(6, 'Test Účet', 'x@test.zenvoria.cz'), cg(7, 'Lea Zamítnutá', 'lea@t.cz'),
  ]);
  await post('zenvoria_verifications', [
    { id: 1, email: 'ota@t.cz', status: 'submitted' }, { id: 2, email: 'Iva@t.cz', status: 'rejected', reason: 'K opravě: selfie' },
    { id: 3, email: 'pavla@t.cz', status: 'approved' }, { id: 4, email: 'lea@t.cz', status: 'rejected', reason: 'Nesplňuje podmínky' },
  ]);
  const reg = (id, n, at, email) => ({ id, action: 'auth.register', actor_id: uid(n), actor_email: email, actor_role: 'caregiver', target_type: 'user', target_id: uid(n), status: 'success', created_at: at });
  await post('zenvoria_audit_logs', [
    ...[['jana@t.cz', 1], ['eva@t.cz', 2], ['ota@t.cz', 3], ['iva@t.cz', 4], ['pavla@t.cz', 5], ['x@test.zenvoria.cz', 6], ['lea@t.cz', 7]].map(([e, n]) => reg(n, n, `2026-12-0${n}T10:00:00.000Z`, e)),
    reg(8, 50, '2026-12-08T10:00:00.000Z', 'smazana@t.cz'),
    { id: 9, action: 'email.send', actor_role: 'system', target_type: 'email', target_id: 'e1', status: 'success', metadata: { to: ['eva@t.cz'], subject: 'Kód' }, created_at: '2026-12-09T10:00:00.000Z' },
    // rušný den: 250 přihlášení, která dřív vytlačila všechno starší
    ...Array.from({ length: 250 }, (_, i) => ({ id: 100 + i, action: 'auth.login', actor_id: uid(99), actor_email: 'admin1@t.cz', actor_role: 'admin', target_type: 'user', target_id: uid(99), status: i % 50 ? 'success' : 'failed', created_at: new Date(Date.UTC(2026, 11, 20, 8, 0, i)).toISOString() })),
  ]);
  const env = { ...process.env, PORT: '3100', SUPABASE_URL: 'http://127.0.0.1:54329', SUPABASE_SERVICE_ROLE_KEY: 'k', SESSION_SECRET: 'test-secret-1234567890', APP_URL: BASE, RESEND_API_KEY: '' };
  procs.push(spawn(process.execPath, [path.join(root, 'server.js')], { cwd: root, env, stdio: 'ignore' }));
  for (let i = 0; i < 450; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch {} await wait(200); }
  try {
    const fam = new Client(); await fam.login('fam1@t.cz');
    assert.equal((await fam.req('/api/admin/audit-logs?group=unfinished')).status, 403); ok('rodina se k audit logu nedostane');
    const adm = new Client(); assert.equal((await adm.login('admin1@t.cz')).status, 200); await wait(300);
    const get = async (qs) => { const r = await adm.req('/api/admin/audit-logs?' + qs); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };
    // celá historie po stránkách
    const seen = []; let offset = 0, page;
    do { page = await get(`limit=100&offset=${offset}`); assert.ok(page.logs.length <= 100); seen.push(...page.logs); offset += page.logs.length; } while (page.hasMore && offset < 1000);
    for (let id = 1; id <= 9; id++) assert.ok(seen.some((l) => l.id === id), 'chybí záznam ' + id);
    assert.equal(new Set(seen.map((l) => l.id)).size, seen.length);
    assert.ok(seen.every((l, i) => !i || l.createdAt <= seen[i - 1].createdAt)); ok(`stránkováním se projde celá historie (${seen.length} záznamů), nejnovější první`);
    // den
    let d = await get('from=2026-12-02T00:00:00.000Z&to=2026-12-03T00:00:00.000Z');
    assert.deepEqual(d.logs.map((l) => l.id), [2]); assert.equal(d.hasMore, false); ok('filtr na jeden den vrátí jen ten den');
    // druh + výsledek
    d = await get('group=registrations'); assert.deepEqual(d.logs.map((l) => l.id), [8, 7, 6, 5, 4, 3, 2, 1]);
    assert.equal(d.people[uid(2)].name, 'Eva Bezformuláře'); assert.equal(d.people[uid(2)].phone, '+420600000002'); assert.ok(!d.people[uid(50)]);
    const st = Object.fromEntries([1, 2, 3, 4, 5, 7].map((n) => [n, d.people[uid(n)].state]));
    assert.deepEqual(st, { 1: 'email', 2: 'form', 3: 'waiting', 4: 'fix', 5: 'done', 7: 'rejected' }); ok('u registrace je jméno, telefon a krok, na kterém člověk skončil');
    d = await get('group=logins&status=failed&to=2026-12-21T00:00:00.000Z'); assert.equal(d.logs.length, 5); ok('filtr druhu a výsledku');
    // Žádosti o ověření → Neověření: jen účty bez odeslaného formuláře (ne testovací, čekající, k opravě, hotové ani rodiny)
    assert.equal((await fam.req('/api/admin/unverified')).status, 403);
    const unv = (await adm.req('/api/admin/unverified')).data.people;
    assert.deepEqual(unv.map((u) => [u.name, u.state]).sort(), [['Eva Bezformuláře', 'form'], ['Jana Bezmailu', 'email']]); assert.ok(unv[0].phone); ok('neověřené registrace: správní lidé a co jim chybí, rodina se k nim nedostane');
    // nedokončené registrace: jen ti, kde je krok na uchazeči; bez testovacích, hotových, zamítnutých a smazaných
    d = await get('group=unfinished'); assert.deepEqual(d.logs.map((l) => l.id), [4, 2, 1]); assert.equal(d.total, 3);
    d = await get('group=unfinished&limit=2'); assert.equal(d.logs.length, 2); assert.equal(d.hasMore, true); assert.equal(d.total, 3);
    d = await get('group=unfinished&limit=2&offset=2'); assert.deepEqual(d.logs.map((l) => l.id), [1]); assert.equal(d.hasMore, false);
    d = await get('group=unfinished&from=2026-12-02T00:00:00.000Z&to=2026-12-03T00:00:00.000Z'); assert.deepEqual(d.logs.map((l) => l.id), [2]); ok('nedokončené registrace: správní lidé, počet, stránky i den');
    // hledání
    d = await get('q=bezformulare'); assert.deepEqual(d.logs.map((l) => l.id), [2]);
    d = await get('q=' + encodeURIComponent('eva@t.cz')); assert.deepEqual(d.logs.map((l) => l.id).sort(), [2, 9]);
    d = await get('q=registrace&actions=auth.register'); assert.equal(d.logs.length, 8); ok('hledání podle jména bez háčků, e-mailu i názvu akce');
    d = await get('q=' + encodeURIComponent('"),action.eq.(x') + '&group=__proto__&status=zzz&from=nesmysl&limit=-5&offset=abc'); assert.ok(Array.isArray(d.logs)); ok('nesmyslné parametry nic nerozbijí');
    assert.ok(!JSON.stringify(await get('group=registrations')).includes('password')); ok('heslo se v odpovědi neobjeví');
    console.log('HOTOVO'); kill(); process.exit(0);
  } catch (e) { console.error('✗', e); kill(); process.exit(1); }
})();
