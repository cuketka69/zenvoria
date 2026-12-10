// Platba tarifu slovenské pečovatelky (zenvoria.sk): Stripe Checkout v eurech, slovensky, s návratem na .sk;
// faktura (PDF, e-mail, upozornění) v eurech a slovensky. Česká pečovatelka beze změny (Kč, česky, .cz).
// Stripe je nahrazený napodobeninou (žádná skutečná platba): zaznamená, co by mu server poslal.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os');
const path = require('path'), assert = require('assert/strict');
const root = process.argv[2] || path.resolve(__dirname, '..', '..'), here = __dirname;
const procs = []; const kill = () => procs.forEach((p) => { try { p.kill(); } catch {} }); process.on('exit', kill);
const DB = 'http://127.0.0.1:54329/rest/v1/', BASE = 'http://localhost:3100';
const post = (t, body) => fetch(DB + t, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(body) });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const tag = `zv-billing-${process.pid}`;
const mailLog = path.join(os.tmpdir(), `${tag}-mail.jsonl`), stripeLog = path.join(os.tmpdir(), `${tag}-stripe.jsonl`);
const hook = path.join(os.tmpdir(), `${tag}-hook.js`);
fs.writeFileSync(hook, `
const fs=require('fs'),Module=require('module');
const log=(kind,args)=>fs.appendFileSync(${JSON.stringify(stripeLog)},JSON.stringify({kind,args})+'\\n');
const fake=()=>({
  customers:{create:async(a)=>{log('customers.create',a);return{id:'cus_'+String(a.metadata&&a.metadata.caregiver_id)};}},
  subscriptions:{list:async()=>({data:[]})},
  checkout:{sessions:{create:async(a)=>{log('checkout',a);return{url:'https://checkout.stripe.test/s'};}}},
  billingPortal:{sessions:{create:async(a)=>{log('portal',a);return{url:'https://billing.stripe.test/p'};}}},
  webhooks:{constructEvent:(body)=>JSON.parse(body.toString('utf8'))},
});
const load=Module._load;Module._load=function(req,...rest){if(req==='stripe')return fake;return load.call(this,req,...rest);};
const f=globalThis.fetch;globalThis.fetch=async(u,o)=>{if(String(u).includes('api.resend.com')){fs.appendFileSync(${JSON.stringify(mailLog)},o.body+'\\n');return new Response('{"id":"x"}',{status:200,headers:{'Content-Type':'application/json'}});}return f(u,o);};
`);
const readJsonl = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
class Client {
  constructor() { this.jar = {}; }
  async req(p, { method = 'GET', body, raw, headers: extra } = {}) {
    const headers = { 'Content-Type': 'application/json', Origin: BASE, Cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(extra || {}) };
    if (this.jar.zv_csrf) headers['X-CSRF-Token'] = decodeURIComponent(this.jar.zv_csrf);
    const r = await fetch(BASE + p, { method, headers, body: raw || (body ? JSON.stringify(body) : undefined) });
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
    { id: 'uSK', email: 'zuzana@t.sk', password_hash: hash, name: 'Zuzana Nová', role: 'caregiver', status: 'active', email_verified: true, country: 'sk' },
    { id: 'uCZ', email: 'jana@t.cz', password_hash: hash, name: 'Jana Malá', role: 'caregiver', status: 'active', email_verified: true, country: 'cz' },
  ]);
  await post('zenvoria_caregivers', [
    { id: 71, user_id: 'uSK', email: 'zuzana@t.sk', name: 'Zuzana Nová', country: 'sk', verified: true, loc: 'Nitra', rate: 12 },
    { id: 72, user_id: 'uCZ', email: 'jana@t.cz', name: 'Jana Malá', country: 'cz', verified: true, loc: 'Brno', rate: 250 },
  ]);
  const env = { ...process.env, PORT: '3100', SUPABASE_URL: 'http://127.0.0.1:54329', SUPABASE_SERVICE_ROLE_KEY: 'k', SESSION_SECRET: 'test-secret-1234567890', APP_URL: BASE, RESEND_API_KEY: 're_test', STRIPE_SECRET_KEY: 'sk_test_mock', STRIPE_WEBHOOK_SECRET: 'whsec_mock', NODE_OPTIONS: `--require ${hook}` };
  procs.push(spawn(process.execPath, [path.join(root, 'server.js')], { cwd: root, env, stdio: 'ignore' }));
  for (let i = 0; i < 100; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch {} await wait(200); }
  try {
    // --- slovenská pečovatelka ---
    const sk = new Client();
    let r = await sk.req('/api/auth/login', { method: 'POST', body: { email: 'zuzana@t.sk', password: 'Heslo123' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    r = await sk.req('/api/billing/checkout', { method: 'POST', body: { plan: 'start' } });
    assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.url, 'https://checkout.stripe.test/s');
    let co = readJsonl(stripeLog).filter((x) => x.kind === 'checkout').pop().args;
    const li = co.line_items[0].price_data;
    assert.equal(li.currency, 'eur'); assert.equal(li.unit_amount, 800);
    assert.equal(co.locale, 'sk');
    assert.match(co.success_url, /^https:\/\/www\.zenvoria\.sk\/#pricing\?paid=1/); assert.match(co.cancel_url, /^https:\/\/www\.zenvoria\.sk\//);
    assert.match(li.product_data.description, /Mesačné predplatné pre opatrovateľky/);
    console.log('✓ SK tarif START: Stripe Checkout za 8 € (eur, 800 centů), slovensky, návrat na zenvoria.sk');
    r = await sk.req('/api/billing/portal', { method: 'POST', body: {} });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const portal = readJsonl(stripeLog).filter((x) => x.kind === 'portal').pop().args;
    assert.equal(portal.locale, 'sk'); assert.match(portal.return_url, /^https:\/\/www\.zenvoria\.sk\//);
    console.log('✓ SK správa předplatného (Stripe portál) slovensky s návratem na .sk');
    // zaplacená faktura → webhook
    const ev = { id: 'evt_sk1', type: 'invoice.payment_succeeded', data: { object: { id: 'in_sk1', customer: 'cus_71', amount_paid: 800, currency: 'eur', lines: { data: [] } } } };
    r = await sk.req('/api/billing/webhook', { method: 'POST', raw: JSON.stringify(ev), headers: { 'stripe-signature': 't=1,v1=x' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    let inv = [];
    for (let i = 0; i < 30 && !inv.length; i++) { inv = await (await fetch(DB + 'zenvoria_invoices?caregiver_id=eq.71')).json(); if (!inv.length) await wait(100); }
    assert.equal(inv.length, 1); assert.equal(inv[0].currency, 'EUR'); assert.equal(inv[0].amount_czk, 8);
    const mail = readJsonl(mailLog).find((m) => String(m.to).includes('zuzana@t.sk') && /Faktúra/.test(m.subject));
    assert.ok(mail, 'slovenský e-mail s fakturou'); assert.match(mail.html, /8 €/); assert.ok(!/Kč/.test(mail.html + mail.text), 'v SK faktuře nesmí být Kč');
    assert.ok(mail.attachments && mail.attachments.length === 1, 'PDF příloha');
    const notes = await (await fetch(DB + 'zenvoria_notifications?user_id=eq.uSK')).json();
    assert.ok(notes.some((n) => n.body === '8 €' && /^Nová faktúra FA-/.test(n.title)), 'upozornění s částkou v eurech: ' + JSON.stringify(notes.map((n) => n.body)));
    console.log('✓ SK faktura: 8 € (EUR), e-mail slovensky s PDF, upozornění „8 €“');
    // --- česká pečovatelka beze změny ---
    const cz = new Client();
    r = await cz.req('/api/auth/login', { method: 'POST', body: { email: 'jana@t.cz', password: 'Heslo123' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    r = await cz.req('/api/billing/checkout', { method: 'POST', body: { plan: 'premium' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    co = readJsonl(stripeLog).filter((x) => x.kind === 'checkout').pop().args;
    assert.equal(co.line_items[0].price_data.currency, 'czk'); assert.equal(co.line_items[0].price_data.unit_amount, 39000);
    assert.equal(co.locale, 'cs'); assert.ok(co.success_url.startsWith(BASE + '/#pricing'));
    const ev2 = { id: 'evt_cz1', type: 'invoice.payment_succeeded', data: { object: { id: 'in_cz1', customer: 'cus_72', amount_paid: 39000, currency: 'czk', lines: { data: [] } } } };
    await cz.req('/api/billing/webhook', { method: 'POST', raw: JSON.stringify(ev2), headers: { 'stripe-signature': 't=1,v1=x' } });
    let mailCz = null;
    for (let i = 0; i < 30 && !mailCz; i++) { mailCz = readJsonl(mailLog).find((m) => String(m.to).includes('jana@t.cz') && /Faktura/.test(m.subject)); if (!mailCz) await wait(100); }
    assert.ok(mailCz); assert.match(mailCz.html, /390 Kč/);
    console.log('✓ CZ tarif PREMIUM: 390 Kč, česky, návrat na .cz, faktura v Kč');
    console.log('\nVŠE PROŠLO'); kill(); process.exit(0);
  } catch (e) { console.error('✗', e.message); kill(); process.exit(1); }
})();
