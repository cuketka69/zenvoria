// Vzdělání a partneři: střediska spravuje jen admin, web ukáže jen viditelná a jen pro svou zemi, logo má vlastní adresu.
const { spawn } = require('child_process');
const path = require('path'), assert = require('assert/strict');
const root = process.argv[2] || path.resolve(__dirname, '..', '..'), here = __dirname;
const procs = []; const kill = () => procs.forEach((p) => { try { p.kill(); } catch {} }); process.on('exit', kill);
const DB = 'http://127.0.0.1:54329/rest/v1/', CZ = 'http://localhost:3100', SK = 'http://localhost:3101';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const post = (t, body) => fetch(DB + t, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(body) });
class Client {
  constructor(base = CZ) { this.base = base; this.jar = {}; }
  async req(p, { method = 'GET', body } = {}) {
    const headers = { 'Content-Type': 'application/json', Origin: this.base, Cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; ') };
    if (this.jar.zv_csrf) headers['X-CSRF-Token'] = decodeURIComponent(this.jar.zv_csrf);
    const r = await fetch(this.base + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); this.jar[kv.slice(0, i)] = kv.slice(i + 1); }
    const txt = await r.text(); let data = txt; try { data = JSON.parse(txt); } catch {}
    return { status: r.status, data };
  }
  login(email) { return this.req('/api/auth/login', { method: 'POST', body: { email, password: 'Heslo123' } }); }
  save(value) { return this.req('/api/settings/eduPartners', { method: 'PUT', body: { value } }); }
}
async function start(port, country) {
  const env = { ...process.env, PORT: String(port), SUPABASE_URL: 'http://127.0.0.1:54329', SUPABASE_SERVICE_ROLE_KEY: 'k', SESSION_SECRET: 'test-secret-1234567890', APP_URL: `http://localhost:${port}`, RESEND_API_KEY: '', DEFAULT_COUNTRY: country };
  procs.push(spawn(process.execPath, [path.join(root, 'server.js')], { cwd: root, env, stdio: 'ignore' }));
  for (let i = 0; i < 150; i++) { try { if ((await fetch(`http://localhost:${port}/api/health`)).ok) return; } catch {} await wait(200); }
  throw new Error('server neběží');
}
const ok = (m) => console.log('✓', m);
(async () => {
  procs.push(spawn(process.execPath, [path.join(here, 'fake_postgrest.js'), root, '54329'], { stdio: 'ignore' }));
  for (let i = 0; i < 50; i++) { try { await fetch(DB + 'zenvoria_users'); break; } catch { await wait(100); } }
  const hash = require(path.join(root, 'node_modules/bcryptjs')).hashSync('Heslo123', 8);
  const sharp = require(path.join(root, 'node_modules/sharp'));
  const logo = 'data:image/png;base64,' + (await sharp({ create: { width: 120, height: 40, channels: 4, background: '#2a58' } }).png().toBuffer()).toString('base64');
  await post('zenvoria_users', [
    { id: 'uA', email: 'admin@t.cz', password_hash: hash, name: 'Admin', role: 'admin', status: 'active', email_verified: true },
    { id: 'uF', email: 'rodina@t.cz', password_hash: hash, name: 'Rodina', role: 'family', status: 'active', email_verified: true },
  ]);
  await start(3100, 'cz'); await start(3101, 'sk');
  try {
    const anon = new Client(), fam = new Client(), adm = new Client();
    let r = await anon.req('/api/edu-partners'); assert.equal(r.status, 200); assert.deepEqual(r.data, { partners: [] });
    await fam.login('rodina@t.cz'); assert.equal((await adm.login('admin@t.cz')).status, 200);
    for (const c of [anon, fam]) {
      assert.ok([401, 403].includes((await c.req('/api/admin/edu-partners')).status));
      assert.ok([401, 403].includes((await c.save([{ name: 'X', url: 'https://x.cz' }])).status));
    }
    ok('seznam čte i ukládá jen správce');

    r = await adm.save([
      { name: 'Škola péče', url: 'www.skola.cz/kurzy', desc: 'Zobrazit kurzy', country: 'cz', logo },
      { name: 'Stredisko SK', url: 'https://stredisko.sk', country: 'sk' },
      { name: 'Škola péče', url: 'https://obe.cz', country: 'both' },
      { name: 'Skryté', url: 'https://skryte.cz', country: 'both', hidden: true },
    ]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const saved = r.data.partners;
    assert.deepEqual(saved.map((p) => p.id), ['skola-pece', 'stredisko-sk', 'skola-pece-2', 'skryte']);
    assert.equal(saved[0].url, 'https://www.skola.cz/kurzy'); assert.match(saved[0].logo, /^\/api\/edu-partners\/skola-pece\/logo\?v=[0-9a-f]{16}$/);
    const cz = (await anon.req('/api/edu-partners')).data.partners, sk = (await new Client(SK).req('/api/edu-partners')).data.partners;
    assert.deepEqual(cz.map((p) => p.url), ['https://www.skola.cz/kurzy', 'https://obe.cz/']);
    assert.deepEqual(sk.map((p) => p.url), ['https://stredisko.sk/', 'https://obe.cz/']);
    assert.ok(!('hidden' in cz[0]));
    ok('každý web ukáže jen svá viditelná střediska, ve správném pořadí');

    let f = await fetch(CZ + cz[0].logo); assert.equal(f.status, 200); assert.equal(f.headers.get('content-type'), 'image/webp'); assert.match(f.headers.get('cache-control'), /immutable/);
    assert.equal((await fetch(CZ + '/api/edu-partners/skola-pece/logo?v=0000000000000000')).status, 404);
    // úprava bez nového loga (pošle se zpět jeho adresa) logo nechá, prázdné ho odebere; texty na .sk slovník nemění
    const admSk = new Client(SK); await admSk.login('admin@t.cz');
    const list = (await admSk.req('/api/admin/edu-partners')).data.partners; assert.equal(list[0].desc, 'Zobrazit kurzy');
    r = await admSk.save([list[1], { ...list[0], name: 'Nový název' }]);
    assert.equal(r.status, 200); assert.equal(r.data.partners[1].logo, saved[0].logo); assert.equal(r.data.partners[1].id, 'skola-pece'); assert.equal(r.data.partners[1].desc, 'Zobrazit kurzy');
    assert.equal((await fetch(CZ + saved[0].logo)).status, 200);
    r = await adm.save([{ ...r.data.partners[1], logo: '' }]); assert.equal(r.data.partners[0].logo, '');
    ok('logo má vlastní adresu, úprava ho zachová, odebrání smaže');

    for (const bad of [{ name: '', url: 'https://a.cz' }, { name: 'A', url: '' }, { name: 'A', url: 'javascript:alert(1)' }, { name: 'A', url: 'neco' }, { name: 'A', url: 'https://a.cz', logo: 'data:image/svg+xml;base64,PHN2Zy8+' }]) {
      assert.equal((await adm.save([bad])).status, 400, JSON.stringify(bad));
    }
    assert.equal((await adm.save('nic')).status, 400);
    assert.equal((await adm.req('/api/admin/edu-partners')).data.partners.length, 1);
    ok('neplatné údaje se odmítnou a uložený seznam zůstane');

    const htmlSk = await (await fetch(SK + '/')).text(), htmlCz = await (await fetch(CZ + '/')).text();
    assert.match(htmlCz, /Pořádáte kurzy v péči\?/); assert.match(htmlSk, /Organizujete kurzy v starostlivosti\?/); assert.match(htmlSk, /Vzdelanie a partneri/);
    ok('sekce je na úvodu česky i slovensky');
    console.log('\nVŠE PROŠLO');
  } catch (e) { console.error('✗', e.stack); kill(); process.exit(1); }
  kill(); process.exit(0);
})();
