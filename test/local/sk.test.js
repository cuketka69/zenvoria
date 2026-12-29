// Slovenská verze (zenvoria.sk): v aplikaci, úvodní stránce a odložených pohledech nesmí zůstat čeština,
// ceny jsou v eurech, hlášky serveru jsou slovensky, sitemap/robots míří na .sk; česká verze zůstává česky.
const { spawn } = require('child_process');
const path = require('path'), assert = require('assert/strict');
const root = process.argv[2] || path.resolve(__dirname, '..', '..'), here = __dirname;
const procs = []; const kill = () => procs.forEach((p) => { try { p.kill(); } catch {} }); process.on('exit', kill);
const DB = 'http://127.0.0.1:54329/rest/v1/', SK = 'http://localhost:3100', CZ = 'http://localhost:3101';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// písmena, která slovenština nemá; jména osob a vlastní jména jsou povolená
const CZ_ONLY = /[řůěŘŮĚ]/;
const ALLOWED = [/Dvořáková/, /Němčina/, /Čeština|Slovenština|Angličtina|Ukrajinština|Ruština|Polština|Vietnamština/];
function czechLeft(text) {
  text = text.replace(/<!--[\s\S]*?-->/g, ''); // komentáře v HTML návštěvník nevidí
  const frags = text.match(/[^'"`<>{}\n;]*[řůěŘŮĚ][^'"`<>{}\n;]*/g) || [];
  return [...new Set(frags.map((f) => f.trim()))].filter((f) => f && !f.startsWith('!--') && !ALLOWED.some((re) => re.test(f)));
}
async function startServer(port, country) {
  const env = { ...process.env, PORT: String(port), SUPABASE_URL: 'http://127.0.0.1:54329', SUPABASE_SERVICE_ROLE_KEY: 'k', SESSION_SECRET: 'test-secret-1234567890', APP_URL: CZ, RESEND_API_KEY: '', DEFAULT_COUNTRY: country };
  procs.push(spawn(process.execPath, [path.join(root, 'server.js')], { cwd: root, env, stdio: 'ignore' }));
  for (let i = 0; i < 450; i++) { try { if ((await fetch(`http://localhost:${port}/api/health`)).ok) return; } catch {} await wait(200); }
  throw new Error('server neběží');
}
async function assetReady(base) {
  // minifikace běží po startu na pozadí — počkej, až úvodní stránka odkazuje na .min.js
  for (let i = 0; i < 450; i++) { const h = await (await fetch(base + '/')).text(); if (/\.min\.js\?v=/.test(h)) return h; await wait(200); }
  throw new Error('assety se neminifikovaly');
}
(async () => {
  procs.push(spawn(process.execPath, [path.join(here, 'fake_postgrest.js'), root, '54329'], { stdio: 'ignore' }));
  for (let i = 0; i < 50; i++) { try { await fetch(DB + 'zenvoria_users'); break; } catch { await wait(100); } }
  // obce stejného jména v obou zemích: česká vesnice Košice u Tábora × slovenské Košice
  const post = (t, body) => fetch(DB + t, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(body) });
  await post('zenvoria_municipalities', [{ id: 1, municipality: 'Košice', postal_code: '39201', lat: 49.35, lng: 14.76 }]);
  await post('zenvoria_municipalities_sk', [{ id: 1, municipality: 'Košice', postal_code: '04001', lat: 48.7164, lng: 21.2611 }]);
  await post('zenvoria_caregivers', [
    { id: 501, name: 'Zuzana Košická', loc: 'Košice', country: 'sk', lat: null, lng: null, verified: false },
    { id: 502, name: 'Jana Tábor', loc: 'Košice', country: 'cz', lat: null, lng: null, verified: false },
  ]);
  // Průvodce péčí: dva české články, slovenskou verzi má jen jeden
  const body = '<p>Text článku o péči.</p>';
  await post('zenvoria_settings', [
    { key: 'guideArticlesResetV1', value: { doneAt: '2026-01-01T00:00:00.000Z' } },
    { key: 'guideCategories', value: ['Bezpečí doma', 'Příspěvky'] },
    { key: 'guideArticles', value: [
      { title: 'Jak najít pečovatelku', category: 'Bezpečí doma', lead: 'Úvod česky.', body, time: '5 minut čtení', published: true },
      { title: 'Příspěvek na péči v Česku', category: 'Příspěvky', lead: 'Česká dávka.', body, time: '7 minut čtení', published: true },
    ] },
    { key: 'guideArticlesSk', value: [
      { baseSlug: 'jak-najit-pecovatelku', title: 'Ako nájsť opatrovateľku', category: 'Bezpečie doma', lead: 'Úvod po slovensky.', body: '<p>Text článku po slovensky.</p>' },
    ] },
  ]);
  const hash = require(path.join(root, 'node_modules/bcryptjs')).hashSync('Heslo123', 8);
  await post('zenvoria_users', [{ id: 'uSKf', email: 'rodina@t.sk', password_hash: hash, name: 'Rodina Slovenská', role: 'family', status: 'active', email_verified: true, country: 'sk' }]);
  await startServer(3100, 'sk');
  try {
    // přihlášený uživatel na zenvoria.sk smí odesílat požadavky (kontrola původu zná obě domény)
    {
      const jar = {};
      const reqAs = async (p, origin, method = 'POST', body) => {
        const headers = { 'Content-Type': 'application/json', Origin: origin, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') };
        if (jar.zv_csrf) headers['X-CSRF-Token'] = decodeURIComponent(jar.zv_csrf);
        const r = await fetch(SK + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
        for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
        return { status: r.status, text: await r.text() };
      };
      let r = await reqAs('/api/auth/login', 'https://www.zenvoria.sk', 'POST', { email: 'rodina@t.sk', password: 'Heslo123' });
      assert.equal(r.status, 200, r.text);
      r = await reqAs('/api/auth/logout', 'https://evil.example', 'POST');
      assert.equal(r.status, 403, 'cizí původ musí zůstat zakázaný');
      r = await reqAs('/api/auth/logout', 'https://www.zenvoria.sk', 'POST');
      assert.equal(r.status, 200, 'požadavek z www.zenvoria.sk: ' + r.text);
      console.log('✓ přihlášený na zenvoria.sk může odesílat požadavky; cizí původ je dál zakázaný');
    }
    // články na .sk: jen ty se slovenskou verzí, slovensky, slovenská adresa; statistika k českému článku
    const ga = await (await fetch(SK + '/api/guide-articles')).json();
    assert.equal(ga.articles.length, 1, 'na .sk jen přeložené články: ' + JSON.stringify(ga.articles.map((a) => a.slug)));
    const ska = ga.articles[0];
    assert.equal(ska.title, 'Ako nájsť opatrovateľku'); assert.equal(ska.slug, 'ako-najst-opatrovatelku'); assert.equal(ska.category, 'Bezpečie doma');
    assert.equal(ska.time, '5 minút čítania'); assert.match(ska.body, /po slovensky/);
    const gp = await fetch(SK + '/sprievodca-starostlivostou/ako-najst-opatrovatelku');
    const gpHtml = await gp.text();
    assert.equal(gp.status, 200); assert.match(gpHtml, /<title>Ako nájsť opatrovateľku — Sprievodca starostlivosťou ZENVORIA<\/title>/);
    assert.match(gpHtml, /canonical" href="https:\/\/www\.zenvoria\.sk\/sprievodca-starostlivostou\/ako-najst-opatrovatelku"/);
    assert.equal((await fetch(SK + '/sprievodca-starostlivostou/prispevek-na-peci-v-cesku')).status, 404, 'nepřeložený český článek na .sk není');
    const smg = await (await fetch(SK + '/sitemap.xml')).text();
    assert.match(smg, /sprievodca-starostlivostou\/ako-najst-opatrovatelku</); assert.ok(!/prispevek-na-peci/.test(smg));
    const st = await fetch(SK + '/api/guide-articles/ako-najst-opatrovatelku/stats', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: SK }, body: JSON.stringify({ action: 'view' }) });
    assert.equal(st.status, 200, await st.text());
    const statsRow = (await (await fetch(DB + 'zenvoria_settings?key=eq.guideArticleStatsV1')).json())[0];
    assert.equal(statsRow && statsRow.value['jak-najit-pecovatelku'] && statsRow.value['jak-najit-pecovatelku'].views, 1, 'zobrazení se počítá k českému článku');
    console.log('✓ Průvodce na .sk: jen přeložené články, slovensky, slovenská adresa, sitemap, statistiky k českému článku');
    const home = await assetReady(SK);
    assert.match(home, /<html lang="sk">/); console.log('✓ úvodní stránka na .sk je slovensky (lang="sk")');
    assert.match(home, /window\.APP_COUNTRY='sk'/); console.log('✓ appka ví, že běží na .sk (APP_COUNTRY)');
    // ikona webu jako samostatný soubor (Google ve výsledcích vyhledávání nebere ikonu vloženou jako data:)
    assert.match(home, /<link rel="icon" href="\/favicon\.ico"/); assert.ok(!/rel="icon" href="data:/.test(home));
    for (const f of ['/favicon.ico', '/favicon.svg', '/favicon-48.png']) {
      const fr = await fetch(SK + f); assert.equal(fr.status, 200, f); assert.match(fr.headers.get('content-type') || '', /image\//, f);
    }
    console.log('✓ ikona webu je samostatný soubor (/favicon.ico, .svg, .png)');
    const jsRef = home.match(/src="(\/app\.sk\.min\.js\?v=[^"]+)"/);
    assert.ok(jsRef, 'úvod na .sk načítá app.sk.min.js');
    const js = await (await fetch(SK + jsRef[1])).text();
    let left = czechLeft(js);
    assert.deepEqual(left, [], 'čeština v app.sk.min.js: ' + left.slice(0, 10).join(' | '));
    console.log('✓ v aplikaci (app.sk.min.js) nezůstal žádný český text');
    assert.ok(!/Kč/.test(js), 'v app.sk.min.js zůstalo „Kč“'); assert.match(js, /€/);
    assert.ok(/<6\)return verifyError\(\w+,"Zadajte platnú hodinovú sadzbu \(min\. 6 €/.test(js), 'minimální sazba 6 €');
    console.log('✓ ceny v eurech, minimální sazba 6 €');
    assert.ok(!js.includes("'cs-CZ'"), 'formát dat/čísel má být sk-SK'); console.log('✓ data a čísla ve slovenském formátu (sk-SK)');
    // jazyky v profilu jsou uložená data — musí zůstat stejné klíče jako v české verzi
    assert.ok(js.includes('LANGUAGES=["Čeština","Slovenština"'), 'seznam jazyků v SK verzi'); console.log('✓ hodnoty jazyků (data) zůstaly beze změny');
    left = czechLeft(home.replace(/<script\b[\s\S]*?<\/script>/g, ''));
    assert.deepEqual(left, [], 'čeština na úvodní stránce: ' + left.slice(0, 10).join(' | '));
    const def = await (await fetch(SK + '/deferred-views.html')).text();
    left = czechLeft(def.replace(/<script\b[\s\S]*?<\/script>/g, ''));
    assert.deepEqual(left, [], 'čeština v odložených pohledech: ' + left.slice(0, 10).join(' | '));
    console.log('✓ úvodní stránka i ostatní obrazovky bez češtiny');
    const r = await fetch(SK + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: SK }, body: JSON.stringify({ email: 'nikdo@t.cz', password: 'spatne-heslo' }) });
    const err = (await r.json()).error;
    assert.ok(err && !CZ_ONLY.test(err) && /Nesprávn/.test(err), 'hláška serveru: ' + err); console.log('✓ hláška serveru je slovensky:', err);
    const sm = await (await fetch(SK + '/sitemap.xml')).text();
    assert.match(sm, /<loc>https:\/\/www\.zenvoria\.sk\//); assert.ok(!/zenvoria\.cz|localhost:3101/.test(sm));
    assert.match(await (await fetch(SK + '/robots.txt')).text(), /Sitemap: https:\/\/www\.zenvoria\.sk\/sitemap\.xml/);
    console.log('✓ sitemap a robots.txt na .sk míří na zenvoria.sk');
    // slovenské adresy stránek
    let rr = await fetch(SK + '/hledat-peci?x=1', { redirect: 'manual' });
    assert.equal(rr.status, 301); assert.equal(rr.headers.get('location'), '/hladat-opatrovatelku?x=1');
    rr = await fetch(SK + '/hladat-opatrovatelku');
    const searchHtml = await rr.text();
    assert.equal(rr.status, 200); assert.match(searchHtml, /<html lang="sk">/);
    assert.match(searchHtml, /<link rel="canonical" href="https:\/\/www\.zenvoria\.sk\/hladat-opatrovatelku">/);
    assert.ok(!/href="\/(hledat-peci|pruvodce-pece|obchodni-podminky|ochrana-osobnich-udaju|cenik)\b/.test(searchHtml), 'české odkazy na .sk');
    assert.match(sm, /zenvoria\.sk\/hladat-opatrovatelku</); assert.ok(!/hledat-peci|pruvodce-pece/.test(sm));
    assert.equal((await fetch(SK + '/obchodne-podmienky')).status, 200);
    console.log('✓ slovenské adresy stránek (/hladat-opatrovatelku…), české se na .sk přesměrují');
    // poloha pečovatelky se doplní podle obcí její země (úloha běží hned po startu serveru)
    let cgs = [];
    for (let i = 0; i < 300; i++) { cgs = await (await fetch(DB + 'zenvoria_caregivers?id=in.(501,502)')).json(); if (cgs.every((c) => c.lat != null)) break; await wait(200); }
    const skCg = cgs.find((c) => c.id === 501), czCg = cgs.find((c) => c.id === 502);
    assert.ok(skCg && Math.abs(skCg.lat - 48.7164) < 0.01 && Math.abs(skCg.lng - 21.2611) < 0.01, 'slovenská pečovatelka z Košic: ' + JSON.stringify(skCg && [skCg.lat, skCg.lng]));
    assert.ok(czCg && Math.abs(czCg.lat - 49.35) < 0.01, 'česká pečovatelka z Košic u Tábora: ' + JSON.stringify(czCg && [czCg.lat, czCg.lng]));
    console.log('✓ poloha pečovatelky se hledá v obcích její země (Košice SK ≠ Košice CZ)');
    // česká verze zůstává česky
    await startServer(3101, 'cz');
    const czHome = await assetReady(CZ);
    assert.match(czHome, /window\.APP_COUNTRY='cz'/);
    const czJsRef = czHome.match(/src="(\/app\.min\.js\?v=[^"]+)"/); assert.ok(czJsRef);
    const czJs = await (await fetch(CZ + czJsRef[1])).text();
    assert.match(czJs, /Hledat pomoc nablízku/); assert.match(czJs, /Kč/);
    const czSearch = await fetch(CZ + '/hledat-peci', { redirect: 'manual' });
    assert.equal(czSearch.status, 200); assert.match(await czSearch.text(), /href="\/pruvodce-pece/);
    const r2 = await fetch(CZ + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: CZ }, body: JSON.stringify({ email: 'nikdo@t.cz', password: 'spatne-heslo' }) });
    assert.match((await r2.json()).error, /Nesprávný e-mail nebo heslo/);
    const gaCz = await (await fetch(CZ + '/api/guide-articles')).json();
    assert.equal(gaCz.articles.length, 2); assert.ok(gaCz.articles.some((a) => a.title === 'Příspěvek na péči v Česku'));
    console.log('✓ česká verze zůstala česky (texty, Kč, hlášky)');
    console.log('\nVŠE PROŠLO'); kill(); process.exit(0);
  } catch (e) { console.error('✗', e.message); kill(); process.exit(1); }
})();
