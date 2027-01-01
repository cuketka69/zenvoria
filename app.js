/* ---------- MAPLIBRE (lazy-load) ----------
   MapLibre (~800 KB JS + CSS) se dřív načítal staticky na KAŽDÉ stránce, i když mapu potřebují
   jen dva konkrétní vstupy (adresní picker přes tlačítko "Najít na mapě" a picker dojezdové
   vzdálenosti) — oba jedou přes modální okno, takže stačí načíst knihovnu těsně předtím, než se
   dané okno otevře poprvé. renderAddressMap/renderRadiusMap se samy bezpečně nezavolají, pokud
   maplibregl ještě není definované, takže i selhání načtení jen znamená "bez mapy", ne pád appky. */
let mapLibreLoadPromise=null;
function ensureMapLibreLoaded(){
  if(typeof maplibregl!=='undefined')return Promise.resolve();
  if(mapLibreLoadPromise)return mapLibreLoadPromise;
  mapLibreLoadPromise=new Promise((resolve,reject)=>{
    if(!document.getElementById('maplibreCss')){
      const link=document.createElement('link');
      link.id='maplibreCss';link.rel='stylesheet';link.href='/maplibre-gl.css';
      document.head.appendChild(link);
    }
    const script=document.createElement('script');
    script.src='/maplibre-gl.js';
    script.onload=()=>resolve();
    script.onerror=()=>{mapLibreLoadPromise=null;reject(new Error('Mapu se nepodařilo načíst.'));};
    document.body.appendChild(script);
  });
  return mapLibreLoadPromise;
}
/* ---------- DATA ---------- */
/* výchozí nabízené služby — admin je může upravit v sekci Nastavení > Správa služeb; při načtení se přepíšou daty ze serveru */
let SERVICES=[
  {id:'osobni',name:'Osobní péče',icon:'M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM5 21c0-4 3-7 7-7s7 3 7 7',desc:'Pomoc s běžnými denními činnostmi, mobilitou a osobní pohodou seniora.'},
  {id:'lekar',name:'Doprovod k lékaři',icon:'M9 3h6v3h3v6h-3v3H9v-3H6V6h3V3Z',desc:'Bezpečný doprovod na vyšetření, k lékaři i na úřady — s trpělivostí.'},
  {id:'domaci',name:'Domácí péče',icon:'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1Z',desc:'Komplexní péče v pohodlí domova podle individuálních potřeb klienta.'},
  {id:'pomoc',name:'Pomoc v domácnosti',icon:'M3 13h18M5 13V7l7-4 7 4v6M9 21v-5h6v5',desc:'Úklid, vaření a běžný chod domácnosti, ať má senior klid a pohodlí.'},
  {id:'nocni',name:'Noční péče',icon:'M20 14a8 8 0 1 1-9-10 6.5 6.5 0 0 0 9 10Z',desc:'Dohled a péče během noci — jistota a klid pro seniora i celou rodinu.'},
  {id:'nemocnice',name:'Péče v nemocnici',icon:'M5 8h14v12H5V8ZM9 4h6v4H9V4ZM12 11v6M9 14h6',desc:'Doprovod a podpora během hospitalizace i po návratu z nemocnice.'},
  {id:'rehab',name:'Rehabilitace a cvičení',icon:'M4 12h2l2-5 4 10 2-5h6',desc:'Šetrné cvičení a rehabilitace pro udržení kondice a soběstačnosti.'},
  {id:'spolecnost',name:'Společnost a povídání',icon:'M4 5h16v10H9l-5 4V5Z',desc:'Lidský kontakt, povídání a společné chvíle proti samotě a nudě.'},
  {id:'hygiena',name:'Hygiena',icon:'M7 13h10v6a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-6ZM6 13h12M9 13V7a3 3 0 0 1 6 0',desc:'Citlivá pomoc s osobní hygienou a péčí o tělo s respektem a důstojností.'},
  {id:'nakupy',name:'Nákupy',icon:'M6 6h15l-1.5 9h-12L6 6ZM6 6 5 3H2M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',desc:'Zajištění nákupů, léků a pochůzek, aby měl senior vše potřebné doma.'}
];
const VALUES=['Lidskost','Důvěra','Respekt','Bezpečí','Profesionalita'];
const VAL_SUBS=['Empatie a srdce','Prověřeno a ověřeno','Důstojnost vždy','Pojištěno a chráněno','Zkušenost a péče'];
const VAL_ICONS=['M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10Z','M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5l-8-3Z','m5 12 4 4 10-10','M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5l-8-3Z','M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM5 21c0-4 3-7 7-7s7 3 7 7'];

let CAREGIVERS=[];
let cgSeq=0;
/* tarif přihlášené pečovatelky podle e-mailu */
let cgPlanMap={};
const PLANS={
  start:{name:'START',
    feats:['Profil v aplikaci','Ověření identity','Přijímání rezervací','Kalendář dostupnosti','Chat s rodinami','Hodnocení klientů']},
  premium:{name:'PREMIUM',
    feats:['Vše ze START','Vyšší zobrazení ve vyhledávání','Odznak PREMIUM','Neomezené poptávky','Statistiky profilu','Prioritní podpora','Video představení']}
};
/* odkazy na sociální sítě Zenvoria — nastavuje admin v sekci Sociální sítě */
let socialLinks={facebook:'',instagram:''};
/* centrální kontaktní údaje (jméno/název provozovatele, telefon, IČO, sídlo) — nastavuje admin v sekci Kontaktní údaje, zobrazují se v patičce i na právních stránkách */
const DEFAULT_CONTACT_NAME='PaedDr. Iveta Miklášová';
let contactInfo={name:'',phone:'',email:'',ico:'',address:''};
/* patička: zobrazí telefon/sídlo, pokud je admin vyplnil */
function renderFooterContact(){
  const el=document.getElementById('footContact');if(!el)return;
  const lines=[];
  if(contactInfo.name)lines.push(`<b>${esc(contactInfo.name)}</b>`);
  if(contactInfo.address)lines.push(esc(contactInfo.address));
  if(contactInfo.email)lines.push(esc(contactInfo.email));
  if(contactInfo.phone)lines.push('Tel.: '+esc(contactInfo.phone));
  el.innerHTML=lines.join('<br>');
}
/* otevře nastavený profil sítě v nové záložce; když není nastaven, upozorní */
function openSocial(net){
  const url=socialLinks&&socialLinks[net];
  if(url){window.open(url,'_blank','noopener');return;}
  if(auth.loggedIn&&auth.role==='admin'){toast('Adresa zatím není nastavená — doplňte ji v sekci Sociální sítě.');go('admin-social');}
  else toast('Tento profil zatím není k dispozici.');
}
/* totéž, ale pro sociální sítě konkrétní pečovatelky (vyplňuje si je sama ve svém profilu) */
function openCaregiverSocial(id,net){
  const c=cg(id);
  const url=c&&c[net];
  if(url){window.open(url,'_blank','noopener');return;}
  if(auth.loggedIn&&auth.role==='caregiver'&&c&&c.email&&auth.email&&c.email.toLowerCase()===auth.email.toLowerCase()){
    toast('Adresu zatím nemáte vyplněnou — doplňte ji v sekci Můj profil.');go('cg-profile');
  }else toast('Tento profil zatím není k dispozici.');
}
/* ceny tarifů za měsíc, zvlášť pro Česko (Kč) a Slovensko (€). Nastavuje admin v sekci Tarify. */
let planPrices={cz:{start:190,premium:390},sk:{start:8,premium:16}};
let signupPlan={plan:'none',days:0};
/* oprávnění tarifů (viz admin Tarify → Oprávnění tarifů); bez plánu = nikdy nic */
const PLAN_PERM_LABELS=[
  ['manageProfile','Správa profilu'],
  ['publishServices','Zveřejnění nabídky služeb'],
  ['contactClients','Kontaktování klientů'],
  ['receiveRequests','Přijímání poptávek'],
  ['reviews','Hodnocení od klientů'],
  ['priorityRanking','Přednostní zobrazení ve vyhledávání'],
  ['premiumBadge','Označení Ověřeno/Premium'],
  ['highlightedProfile','Zvýrazněný profil'],
  ['priorityRequests','Prioritní zasílání nových poptávek'],
  ['viewStats','Statistiky zobrazení profilu'],
  ['prioritySupport','Přednostní zákaznická podpora']
];
let planPermissions={start:{},premium:{}};
const planPrice=k=>{const c=window.APP_COUNTRY==='sk'?'sk':'cz';return (planPrices[c]&&planPrices[c][k])||0;};
const planPriceLabel=k=>planPrice(k)>0?fmtMoney(planPrice(k))+' / měsíc':'Zdarma';
/* SVG diamant se zeleným obrysem (ostrý, škálovatelný) */
const diamondSVG=(s,col)=>`<svg width="${s||14}" height="${s||14}" viewBox="0 0 24 24" fill="none" style="vertical-align:-2px"><path d="M12 22 2.5 9.5 6 3.5H18l3.5 6L12 22Z" stroke="${col||'#DCC086'}" stroke-width="1.6" stroke-linejoin="round"/><path d="M2.5 9.5h19M6 3.5 9 9.5M18 3.5 15 9.5M9 9.5 12 3.5 15 9.5M9 9.5 12 22 15 9.5" stroke="${col||'#DCC086'}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
/* ikona tarifu: PREMIUM = zelený SVG diamant, START = zelený SVG puntík */
const planIcon=(k,h)=>k==='premium'?diamondSVG(h||16,'#13A552'):`<svg width="${h||16}" height="${h||16}" viewBox="0 0 24 24" style="vertical-align:-2px"><circle cx="12" cy="12" r="9" fill="#13A552"/></svg>`;

/* ---------- ADMIN: fronta žádostí o ověření ---------- */
/* stav žádosti: submitted | approved | rejected */
let VERIFICATIONS=[];
let verSeq=0;
/* stav ověření přihlášené pečovatelky podle e-mailu: none|submitted|verified|rejected */
let cgStatusMap={};

/* ---------- ADMIN: uživatelé (rodiny) pro správu ---------- */
/* stav: active | suspended */
let USERS=[];
let userSeq=0;

const REVIEWS=[];
let cgReviews={}; // id pečovatelky → [{init,name,stars,text}] nové recenze od rodin

/* objednávky rodiny — plochý seznam se stavy: pending|confirmed|done|declined */
let ORDERS=[];
let orderSeq=0;
const ORDER_STATUS={
  pending:{cls:'pending',label:'Čeká na potvrzení'},
  confirmed:{cls:'ok',label:'Potvrzeno'},
  done:{cls:'done',label:'Dokončeno'},
  declined:{cls:'declined',label:'Zamítnuto'},
  cancelled:{cls:'declined',label:'Zrušeno'}
};

/* ---------- STATE ---------- */
const state={caregiverId:1,bkServices:['osobni'],bkHours:4,profileToken:null,profileKind:null};
let guideArticleSlug=null;
let guideCategory='all';
let legalBackView='home';
let legalCurrentKey='terms';
/* zobrazené údaje o provozovateli na právních stránkách — meta/phone se skládají z centrálního contactInfo (nastavuje admin) */
function legalCompany(){
  const metaParts=[];
  metaParts.push(contactInfo.ico?('IČO '+contactInfo.ico):'IČO doplňte před ostrým spuštěním.');
  if(contactInfo.address)metaParts.push(contactInfo.address);
  return{
    name:contactInfo.name||DEFAULT_CONTACT_NAME,
    meta:metaParts.join(' · '),
    phone:contactInfo.phone||'',
    email:'miklasova@zenvoria.cz'
  };
}
const sIcon=(d)=>`<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="${d}" stroke="#C9A233" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const sName=(id)=>SERVICES.find(s=>s.id===id)?.name||id;
/* objednávka může mít víc služeb naráz, uložené jako "id1,id2" v jednom poli — zobrazí jejich čitelná jména oddělená čárkou */
const sNames=(csv)=>String(csv||'').split(',').map(id=>sName(id.trim())).filter(Boolean).join(', ');
const cg=(id)=>CAREGIVERS.find(c=>c.id===id);
function activeView(){
  const el=document.querySelector('.view.active');
  return el ? el.id.replace('view-','') : 'home';
}
function legalHash(key){
  return 'legal-'+key;
}
function legalUrl(key){
  try{
    const url=new URL(window.location.href);
    url.searchParams.delete('reset');
    url.searchParams.delete('changeEmail');
    url.hash=legalHash(key);
    return url.toString();
  }catch(e){
    return 'https://www.zenvoria.cz/#'+legalHash(key);
  }
}
/* ---- veřejné (deep-link) URL účtu podle náhodného tokenu: #u-<token> ---- */
function accountHash(token){ return 'u-'+token; }
function parseAccountToken(deep){
  const m=/^u-([A-Za-z0-9]+)/.exec(deep||'');
  return m?m[1]:null;
}
/* hash a stav historie pro dané view (centrálně, ať je URL konzistentní) */
function hashForView(v){
  if(v==='legal'&&legalCurrentKey)return legalHash(legalCurrentKey);
  if(v==='profile'&&state.profileToken)return accountHash(state.profileToken);
  if(v==='order-detail'&&curOrder&&curOrder.oid!=null)return 'order-detail-'+curOrder.oid;
  return v;
}
function stateForView(v){
  if(v==='legal')return {view:v,legalKey:legalCurrentKey};
  if(v==='profile')return {view:v,caregiverId:state.caregiverId,token:state.profileToken,kind:state.profileKind};
  if(v==='order-detail')return {view:v,oid:curOrder&&curOrder.oid||null};
  if(v==='guide')return {view:v,guideSlug:guideArticleSlug};
  return {view:v};
}
/* znovu sestaví curOrder podle oid (po F5 na #order-detail curOrder v paměti neexistuje) */
async function openOrderDetailByOid(oid){
  if(oid==null)return false;
  if(!document.getElementById('orderDetailGrid')&&isDeferredView('order-detail')){
    try{await ensureDeferredViewsLoaded();}catch(e){return false;}
  }
  if(auth.role==='family'){
    if(!ORDERS.some(o=>o.oid===oid))return false;
    openFamilyOrder(oid);return true;
  }
  if(auth.role==='caregiver'){
    const o=ORDERS.find(x=>x.oid===oid);
    if(o&&o.status==='declined'){openCgDeclinedOrder(oid);return true;}
    const i=CG_SCHEDULE.slice().sort((a,b)=>a.date.localeCompare(b.date)).findIndex(x=>x.oid===oid);
    if(i>=0){openCgOrder(i);return true;}
  }
  return false;
}
/* pro pár veřejných stránek má appka i reálnou (SEO) URL — server pro ně umí vrátit
   indexovatelný obsah bez JS (viz server.js). Ostatní views zůstávají čistě na hashi. */
/* na zenvoria.sk mají veřejné stránky slovenské adresy (server je převádí na stejné stránky) */
const SITE_PATHS_SK=[['/hledat-peci','/hladat-opatrovatelku'],['/pecovatelky','/opatrovatelky'],['/pecovatelka','/opatrovatelka'],['/jak-to-funguje','/ako-to-funguje'],['/pruvodce-pece','/sprievodca-starostlivostou'],['/cenik','/cennik'],['/obchodni-podminky','/obchodne-podmienky'],['/ochrana-osobnich-udaju','/ochrana-osobnych-udajov'],['/obchodni-udaje','/obchodne-udaje']];
function mapSitePath(p,from,to){
  if(window.APP_COUNTRY!=='sk'||!p)return p;
  for(const pair of SITE_PATHS_SK){const a=pair[from],b=pair[to];if(p===a||p.startsWith(a+'/'))return b+p.slice(a.length);}
  return p;
}
const locPath=p=>mapSitePath(p,0,1); // česká cesta → adresa na tomto webu
const czPath=p=>mapSitePath(p,1,0);  // adresa na tomto webu → česká cesta (interní)
function pathForView(v){return locPath(pathForViewCz(v));}
function pathForViewCz(v){
  if(v==='home')return '/';
  if(v==='search')return '/hledat-peci';
  if(v==='howto')return '/jak-to-funguje';
  if(v==='pricing')return '/cenik';
  if(v==='guide')return guideArticleSlug?'/pruvodce-pece/'+encodeURIComponent(guideArticleSlug):'/pruvodce-pece';
  if(v==='legal')return legalCurrentKey==='cookies'?'/zasady-cookies':'/obchodni-podminky';
  if(v==='profile'&&state.profileKind==='caregiver'&&state.profileSlug)return '/pecovatelka/'+encodeURIComponent(state.profileSlug);
  return null;
}
/* obrácený směr: podle cesty v adresním řádku při startu pozná appka, který view otevřít */
let cityFromPath='';
function viewForPath(pathname){
  pathname=czPath(pathname);
  if(pathname==='/hledat-peci')return 'search';
  const cityM=/^\/pecovatelky\/([^/]+)\/?$/.exec(pathname);
  if(cityM){cityFromPath=decodeURIComponent(cityM[1]);return 'search';}
  if(pathname==='/jak-to-funguje')return 'howto';
  if(pathname==='/cenik')return 'pricing';
  if(pathname==='/pruvodce-pece'||pathname==='/pruvodce-pece/')return 'guide';
  const guideMatch=/^\/pruvodce-pece\/([^/]+)\/?$/.exec(pathname);
  if(guideMatch){guideArticleSlug=decodeURIComponent(guideMatch[1]);return 'guide';}
  if(pathname==='/obchodni-podminky'){legalCurrentKey='terms';return 'legal';}
  if(pathname==='/zasady-cookies'){legalCurrentKey='cookies';return 'legal';}
  return null;
}
async function openProfileBySlug(slug,fromPop){
  const local=CAREGIVERS.find(x=>x.slug===slug);
  if(local)return openProfile(local.id,fromPop);
  toast('Profil nenalezen.','declined');go('search');
}
async function copyLegalLink(){
  const url=legalUrl(legalCurrentKey);
  try{
    await navigator.clipboard.writeText(url);
    toast('Odkaz na dokument byl zkopírován.','success');
  }catch(e){
    toast('Odkaz: <b>'+esc(url)+'</b>');
  }
}

/* ---------- NAV ---------- */
/* stránky dostupné i bez přihlášení — vše ostatní nepřihlášeného návštěvníka pošle na Domů */
const GUEST_ALLOWED_VIEWS=new Set(['home','search','howto','guide','profile','pricing','legal','login','register','forgot','reset-password','change-email']);
const FAMILY_ONLY_VIEWS=new Set(['fam-dash','bookings','booking','care-journal']);
async function go(v,fromPop){
  if(!auth.loggedIn&&!GUEST_ALLOWED_VIEWS.has(v))v='home';
  // přihlášený uživatel nemá důvod vidět přihlašovací/registrační stránky — pošli ho na jeho vlastní přehled
  if(auth.loggedIn&&(v==='login'||v==='register'||v==='forgot'))v=landingView();
  // admin-* stránky smí zobrazit jen přihlášený správce systému — chrání to i nové stránky, ne jen ty se svým vlastním hlídáním v render funkci
  if(v.indexOf('admin-')===0&&!(auth.loggedIn&&auth.role==='admin'))v=auth.loggedIn?landingView():'home';
  // cg-* stránky (přehled pečovatelky) smí zobrazit jen přihlášená pečovatelka
  if(v.indexOf('cg-')===0&&!(auth.loggedIn&&auth.role==='caregiver'))v=auth.loggedIn?landingView():'home';
  // objednávky rodiny (bookings/booking/fam-dash) smí zobrazit jen role rodina — jinak správce/pečovatelka
  // vidí cizí objednávky, protože ORDERS není filtrováno podle role
  if(FAMILY_ONLY_VIEWS.has(v)&&!(auth.loggedIn&&auth.role==='family'))v=auth.loggedIn?landingView():'home';
  // detail objednávky si otevírá jak rodina (vlastní objednávka), tak pečovatelka (svá potvrzená služba) — jen ne admin/host
  if(v==='order-detail'&&!(auth.loggedIn&&(auth.role==='family'||auth.role==='caregiver')))v=auth.loggedIn?landingView():'home';
  let target=document.getElementById('view-'+v);
  if(!target&&isDeferredView(v)){
    try{
      await ensureDeferredViewsLoaded();
      target=document.getElementById('view-'+v);
    }catch(e){
      toast('Nepodařilo se načíst další část aplikace.','declined');
      return;
    }
  }
  if(!target)return;
  document.querySelectorAll('.view').forEach(e=>e.classList.remove('active'));
  target.classList.add('active');
  document.querySelectorAll('[data-v]').forEach(a=>{
    const on=a.dataset.v===v;
    a.classList.toggle('active',on);
    if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  });
  if(v!=='guide'){
    const titles={home:'ZENVORIA — Péče s lidskostí',search:'Najít pečovatelku nebo pečovatele — ZENVORIA',howto:'Jak to funguje — ZENVORIA',pricing:'Ceník — ZENVORIA'};
    if(titles[v])document.title=titles[v];
  }
  toggleMenu(false);
  closeAccountMenu();
  window.scrollTo({top:0,behavior:'smooth'});
  if(v==='booking')renderBookingForm();
  if(v==='bookings')renderCalendar();
  if(v==='cg-dashboard')renderCgDashboard();
  if(v==='cg-requests')renderCgRequests();
  if(v==='cg-calendar')renderCgCalendar();
  if(v==='cg-profile')renderCgProfile();
  if(v==='cg-verify')renderCgVerify();
  if(v==='cg-stats')renderCgStats();
  if(v==='chat')enterChat();
  if(v==='fam-dash')renderFamilyDash();
  if(v==='care-journal')renderCareJournal();
  if(v==='admin-dash')renderAdminDash();
  if(v==='admin-verify'){renderAdminVerify();loadAdminUnverified();}
  if(v==='admin-caregivers')renderAdminCaregivers();
  if(v==='admin-users')renderAdminUsers();
  if(v==='admin-orders')renderAdminOrders();
  if(v==='admin-audit')renderAdminAudit();
  if(v==='admin-chats')renderAdminChats();
  if(v==='admin-stats')renderAdminStats();
  if(v==='admin-services')renderAdminServices();
  if(v==='admin-education')await renderAdminEducation();
  if(v==='admin-articles')await renderAdminArticles();
  if(v==='admin-payments')renderAdminPayments();
  if(v==='admin-invoices')renderAdminInvoices();
  if(v==='admin-reports')renderAdminReports();
  if(v==='admin-trust')renderAdminTrustSignals();
  if(v==='admin-helpchat')renderAdminOpenAi();
  if(v==='admin-plans')renderAdminPlans();
  if(v==='admin-social')renderAdminSocial();
  if(v==='admin-contact')renderAdminContact();
  if(v==='admin-broadcast')renderAdminBroadcast();
  if(v==='pricing')renderPricing();
  if(v==='settings')renderSettings();
  if(v==='register')pickRole(regRole);
  if(v==='forgot')resetForgot();
  if(v==='howto')howtoTab('family');
  if(v==='guide'){await loadGuideArticles(true);renderGuide();}
  if(v==='reset-password')resetResetPassword(true);
  if(v==='change-email')resetChangeEmail(true);
  // Při odchodu z reset hesla vyčisti token z URL, ať tam nezůstává viset.
  if(v!=='reset-password'&&v!=='change-email'){
    try{
      const url=new URL(window.location.href);
      // replaceState prováděj JEN když je co čistit (jinak by přepsal historii a rozbil tlačítko Zpět)
      if(url.searchParams.has('reset')||url.searchParams.has('changeEmail')){
        url.searchParams.delete('reset');
        url.searchParams.delete('changeEmail');
        history.replaceState(stateForView(v),'',url.pathname+(url.search?url.search:'')+'#'+hashForView(v));
      }
      resetPwToken='';
      changeEmailToken='';
    }catch(e){}
  }
  // Napojení na historii prohlížeče → funguje tlačítko Zpět/Vpřed.
  if(!fromPop){
    try{
      const cur=history.state&&history.state.view;
      const changed=cur!==v
        ||(v==='legal'&&history.state&&history.state.legalKey!==legalCurrentKey)
        ||(v==='profile'&&history.state&&history.state.token!==state.profileToken)
        ||(v==='guide'&&history.state&&history.state.guideSlug!==guideArticleSlug)
        ||(v==='order-detail'&&history.state&&history.state.oid!==(curOrder&&curOrder.oid||null));
      if(changed){
        const p=pathForView(v);
        history.pushState(stateForView(v),'',(p||'/')+(p?'':'#'+hashForView(v)));
      }
    }catch(e){}
  }
  // čeká-li nová verze, navigace je přirozený okamžik k obnovení na novou verzi
  if(typeof updatePending!=='undefined'&&updatePending)applyUpdateIfSafe();
}
// Zpět/Vpřed v prohlížeči přepíná views (bez dalšího zápisu do historie).
window.addEventListener('popstate',function(e){
  const v=(e.state&&e.state.view)||'home';
  if(v==='legal'&&e.state&&e.state.legalKey&&LEGAL[e.state.legalKey]){
    openLegal(e.state.legalKey,{fromPop:true,direct:true});
    return;
  }
  if(v==='profile'&&e.state){
    if(e.state.kind==='account'&&e.state.token){openProfileByToken(e.state.token,true);return;}
    if(e.state.caregiverId!=null&&cg(e.state.caregiverId)){openProfile(e.state.caregiverId,true);return;}
    if(e.state.token){openProfileByToken(e.state.token,true);return;}
  }
  if(v==='order-detail'&&e.state&&e.state.oid!=null){
    openOrderDetailByOid(e.state.oid).then(ok=>{if(!ok)go(landingView(),true);});
    return;
  }
  if(v==='guide')guideArticleSlug=(e.state&&e.state.guideSlug)||null;
  if(document.getElementById('view-'+v)||isDeferredView(v))go(v,true);
});
function scrollTo2(id){setTimeout(()=>document.getElementById(id)?.scrollIntoView({behavior:'smooth'}),60);}

/* ---------- PRŮVODCE PÉČÍ ---------- */
/* Veřejný průvodce začíná prázdný; obsah vytváří a publikuje pouze správce. */
let GUIDE_ARTICLES={};
let guideArticlesLoaded=false;
let guideArticlesLoading=null;
function guideArticleArray(includeDrafts){
  return Object.keys(GUIDE_ARTICLES).map(slug=>({slug,...GUIDE_ARTICLES[slug]})).filter(article=>includeDrafts||article.published!==false);
}
function applyGuideArticles(articles){
  const next={};
  (Array.isArray(articles)?articles:[]).forEach(article=>{
    if(!article||!article.slug||!article.title)return;
    next[article.slug]={category:article.category||'',time:article.time||'5 minut čtení',title:article.title,author:article.author||'',lead:article.lead||'',seoTitle:article.seoTitle||'',seoDescription:article.seoDescription||'',body:article.body||'',image:article.image||'',template:['alternating','steps','practical'].includes(article.template)?article.template:'classic',published:article.published!==false,featured:article.featured===true,scheduledAt:article.scheduledAt||null,publishedAt:article.publishedAt||null,updatedAt:article.updatedAt||null,relatedSlugs:Array.isArray(article.relatedSlugs)?article.relatedSlugs:[],revisions:Array.isArray(article.revisions)?article.revisions:[]};
  });
  GUIDE_ARTICLES=next;
}
async function loadGuideArticles(force){
  if(guideArticlesLoaded&&!force)return;
  if(guideArticlesLoading&&!force)return guideArticlesLoading;
  guideArticlesLoading=api('/guide-articles').then(data=>{
    if(data&&data.configured)applyGuideArticles(data.articles||[]);
    guideArticlesLoaded=true;
  }).catch(e=>{console.warn('guide/articles',e.message);guideArticlesLoaded=true;}).finally(()=>{guideArticlesLoading=null;});
  return guideArticlesLoading;
}
function openGuideHome(){guideArticleSlug=null;go('guide');}
function openGuideArticle(slug){
  if(!GUIDE_ARTICLES[slug])return;
  guideArticleSlug=slug;
  go('guide');
}
function closeGuideArticle(){guideArticleSlug=null;go('guide');}
function guideCategoryKey(category){
  return String(category||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'kategorie';
}
function guideBodyText(html){
  const el=document.createElement('div');el.innerHTML=String(html||'').replace(/<img\b[^>]*>/gi,'');return el.textContent||'';
}
function guideDateLabel(value,prefix){
  const date=value&&new Date(value);return date&&!Number.isNaN(date.getTime())?`${prefix} ${date.toLocaleDateString('cs-CZ',{day:'numeric',month:'numeric',year:'numeric'})}`:'';
}
function guideArticleDateMeta(article,includeUpdated){
  const published=guideDateLabel(article.publishedAt,'Publikováno');
  const updated=guideDateLabel(article.updatedAt,'Aktualizováno');
  const different=article.publishedAt&&article.updatedAt&&new Date(article.updatedAt).toDateString()!==new Date(article.publishedAt).toDateString();
  return `${published?`<span>${esc(published)}</span>`:''}${includeUpdated&&different&&updated?`<span>${esc(updated)}</span>`:''}`;
}
function guideFeedbackVoterId(){
  const key='zv_guide_feedback_voter';
  try{
    let value=localStorage.getItem(key);
    if(!/^[A-Za-z0-9_-]{20,100}$/.test(value||'')){
      const bytes=new Uint8Array(24);crypto.getRandomValues(bytes);
      value=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');localStorage.setItem(key,value);
    }
    return value;
  }catch(e){return Array.from(crypto.getRandomValues(new Uint8Array(24)),byte=>byte.toString(16).padStart(2,'0')).join('');}
}
function guideFeedbackStorageKey(slug){return 'zv_guide_feedback_sent_'+slug;}
function guideFeedbackWasSent(slug){try{return localStorage.getItem(guideFeedbackStorageKey(slug))==='1';}catch(e){return false;}}
function selectGuideFeedback(value){
  const form=document.getElementById('guideFeedbackForm');if(!form)return;
  form.dataset.helpful=value?'1':'0';
  form.querySelectorAll('[data-guide-feedback-choice]').forEach(button=>{const on=button.dataset.guideFeedbackChoice===(value?'yes':'no');button.classList.toggle('on',on);button.setAttribute('aria-pressed',on?'true':'false');});
  const details=document.getElementById('guideFeedbackDetails');if(details)details.hidden=false;
  document.getElementById('guideFeedbackComment')?.focus();
}
async function submitGuideFeedback(event){
  if(event)event.preventDefault();
  const form=document.getElementById('guideFeedbackForm'),status=document.getElementById('guideFeedbackStatus');if(!form||!guideArticleSlug)return false;
  if(form.dataset.helpful!=='1'&&form.dataset.helpful!=='0'){if(status)status.textContent='Nejdříve vyberte Ano nebo Ne.';return false;}
  const button=form.querySelector('button[type="submit"]');if(button)button.disabled=true;if(status)status.textContent='Odesílám…';
  try{
    await api('/guide-articles/'+encodeURIComponent(guideArticleSlug)+'/feedback',{method:'POST',body:{helpful:form.dataset.helpful==='1',comment:String(document.getElementById('guideFeedbackComment')?.value||'').trim().slice(0,500),voterId:guideFeedbackVoterId()}});
    try{localStorage.setItem(guideFeedbackStorageKey(guideArticleSlug),'1');}catch(e){}
    form.innerHTML='<div class="guide-feedback-thanks"><b>Děkujeme za zpětnou vazbu.</b><span>Pomáhá nám připravovat užitečnější články.</span></div>';
  }catch(error){if(status)status.textContent=error.message||'Hodnocení se nepodařilo odeslat.';if(button)button.disabled=false;}
  return false;
}
function guideFeedbackHtml(slug){
  if(guideFeedbackWasSent(slug))return '<section class="guide-feedback"><div class="guide-feedback-thanks"><b>Děkujeme za zpětnou vazbu.</b><span>Pomáhá nám připravovat užitečnější články.</span></div></section>';
  return `<section class="guide-feedback" aria-labelledby="guideFeedbackTitle"><form id="guideFeedbackForm" onsubmit="return submitGuideFeedback(event)"><h2 id="guideFeedbackTitle">Pomohl vám tento článek?</h2><p>Vaše odpověď nám pomůže zlepšovat Průvodce péčí.</p><div class="guide-feedback-choices"><button type="button" data-guide-feedback-choice="yes" aria-pressed="false" onclick="selectGuideFeedback(true)"><span aria-hidden="true">✓</span> Ano</button><button type="button" data-guide-feedback-choice="no" aria-pressed="false" onclick="selectGuideFeedback(false)"><span aria-hidden="true">×</span> Ne</button></div><div class="guide-feedback-details" id="guideFeedbackDetails" hidden><label for="guideFeedbackComment">Chcete nám napsat více? <small>(nepovinné)</small></label><textarea id="guideFeedbackComment" class="inp" maxlength="500" rows="3" placeholder="Krátká zpětná vazba…"></textarea><button type="submit" class="btn btn-gold">Odeslat hodnocení</button></div><div class="guide-feedback-status" id="guideFeedbackStatus" role="status"></div></form></section>`;
}
function prepareGuideArticleBody(body){
  const wrapper=document.createElement('div');wrapper.innerHTML=body||'';wrapper.querySelectorAll('.guide-image-placeholder').forEach(item=>item.remove());wrapper.querySelectorAll('.guide-practical-faq details').forEach(item=>item.removeAttribute('open'));
  const recommendation=wrapper.querySelector('.guide-practical-recommendation'),conclusion=wrapper.querySelector('.guide-practical-conclusion');
  const practicalRecommendation=recommendation?recommendation.outerHTML:'',practicalConclusion=conclusion?conclusion.outerHTML:'';if(recommendation)recommendation.remove();if(conclusion)conclusion.remove();
  const headings=[...wrapper.querySelectorAll('h2,h3')],used=new Set();
  const links=headings.map((heading,index)=>{let id=guideCategoryKey(heading.textContent)||'cast-'+(index+1),suffix=2;while(used.has(id))id=(guideCategoryKey(heading.textContent)||'cast-'+(index+1))+'-'+suffix++;used.add(id);heading.id=id;return {id,label:heading.textContent.trim(),level:heading.tagName==='H3'?3:2};}).filter(item=>item.label);
  const toc=links.length>=2?`<nav class="guide-toc" aria-label="Obsah článku"><b>Obsah článku</b><ol>${links.map(link=>`<li class="level-${link.level}"><a href="#${esc(link.id)}">${esc(link.label)}</a></li>`).join('')}</ol></nav>`:'';
  return {html:wrapper.innerHTML,toc,practicalRecommendation,practicalConclusion};
}
function guideAsideCtaHtml(preview){return `<div class="guide-aside-cta"><span>${preview?'Náhled magazínu':'Potřebujete praktickou pomoc?'}</span><h3>${preview?'Takto článek uvidí čtenáři':'Najděte péči pro svého blízkého'}</h3><p>${preview?'Obsah se automaticky vytvoří z nadpisů článku.':'Ověření pečující podle lokality, zkušeností a služeb.'}</p>${preview?'':'<button type="button" class="btn btn-gold btn-block" onclick="trackGuideArticleEvent(\'cta\');go(\'search\')">Najít pečující</button>'}</div>`;}
function guideArticleAsideHtml(toc,preview){
  return `<aside class="guide-article-aside">${toc||''}${guideAsideCtaHtml(preview)}</aside>`;
}
function guidePracticalAsideHtml(prepared,preview){return `<aside class="guide-article-aside guide-practical-aside">${prepared.toc||''}${prepared.practicalRecommendation||''}${guideAsideCtaHtml(preview)}</aside>`;}
function guideRelatedHtml(item){
  const related=(item.relatedSlugs||[]).map(slug=>GUIDE_ARTICLES[slug]&&({slug,...GUIDE_ARTICLES[slug]})).filter(Boolean).slice(0,6);if(!related.length)return '';
  return `<section class="guide-related"><span class="eyebrow">Další čtení</span><h2>Související články</h2><div class="guide-related-grid">${related.map(article=>`<button type="button" data-related-guide-slug="${esc(article.slug)}">${article.image?`<img src="${esc(article.image)}" alt="" loading="lazy">`:''}<span><small>${esc(article.category)}</small><b>${esc(article.title)}</b><em>${esc(article.time)}</em></span></button>`).join('')}</div></section>`;
}
function setGuideSeoMeta(item){
  const title=item?(item.seoTitle||item.title+' — ZENVORIA'):'Průvodce péčí — ZENVORIA';
  const description=item?(item.seoDescription||item.lead):'Průvodce péčí ZENVORIA s články a praktickými návody zveřejněnými naším týmem.';
  document.title=title;
  let meta=document.querySelector('meta[name="description"]');if(!meta){meta=document.createElement('meta');meta.name='description';document.head.appendChild(meta);}meta.content=description;
  [['og:title',title],['og:description',description]].forEach(([property,value])=>{let el=document.querySelector(`meta[property="${property}"]`);if(!el){el=document.createElement('meta');el.setAttribute('property',property);document.head.appendChild(el);}el.content=value;});
}
function guideArticleChromeHtml(item){
  return `<div class="guide-article-chrome"><nav class="guide-breadcrumbs" aria-label="Drobečková navigace"><button type="button" onclick="openGuideHome()">Průvodce péčí</button><span aria-hidden="true">›</span><span>${esc(item.category)}</span><span aria-hidden="true">›</span><strong aria-current="page">${esc(item.title)}</strong></nav><button type="button" class="guide-print-button" onclick="window.print()" aria-label="Vytisknout článek nebo uložit jako PDF"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v7H7v-7Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M17 11h.01" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>Vytisknout / uložit PDF</button></div>`;
}
function trackGuideArticleEvent(action){
  if(!guideArticleSlug||!['view','cta'].includes(action))return;
  if(action==='view'){
    const key='zv_guide_view_'+guideArticleSlug;
    try{if(sessionStorage.getItem(key)==='1')return;sessionStorage.setItem(key,'1');}catch(e){}
  }
  api('/guide-articles/'+encodeURIComponent(guideArticleSlug)+'/stats',{method:'POST',body:{action}}).catch(()=>{});
}
function renderGuideHubCards(){
  const articles=guideArticleArray(false).sort((a,b)=>Number(b.featured)-Number(a.featured));
  const featured=document.getElementById('guideFeatured');
  const grid=document.getElementById('guideGrid');
  const tip=document.querySelector('.guide-month-tip');
  const filters=document.getElementById('guideFilters');
  const intro=document.getElementById('guideContentIntro');
  if(!featured||!grid)return;
  if(!articles.length){
    featured.hidden=true;grid.hidden=true;grid.innerHTML='';if(tip)tip.hidden=true;if(filters)filters.hidden=true;if(intro)intro.hidden=true;
    const empty=document.getElementById('guideEmpty'),title=document.getElementById('guideEmptyTitle'),text=document.getElementById('guideEmptyText'),reset=document.getElementById('guideEmptyReset');
    if(empty)empty.hidden=false;if(title)title.textContent='Zatím zde nejsou žádné články';if(text)text.textContent='Nové rady a návody připravuje tým ZENVORIA.';if(reset)reset.hidden=true;
    return;
  }
  const categoryNames=[...new Set(articles.map(article=>article.category).filter(Boolean))];
  const categoryKeys=categoryNames.map(guideCategoryKey);
  if(guideCategory!=='all'&&!categoryKeys.includes(guideCategory))guideCategory='all';
  if(filters){
    filters.innerHTML=`<button type="button" class="guide-filter${guideCategory==='all'?' on':''}" data-guide-filter="all">Všechny</button>`+categoryNames.map((category,index)=>`<button type="button" class="guide-filter${guideCategory===categoryKeys[index]?' on':''}" data-guide-filter="${esc(categoryKeys[index])}">${esc(category)}</button>`).join('');
    filters.querySelectorAll('.guide-filter').forEach(button=>{button.onclick=()=>setGuideFilter(button.dataset.guideFilter,button);});
  }
  featured.hidden=false;grid.hidden=false;if(tip)tip.hidden=false;if(filters)filters.hidden=false;if(intro)intro.hidden=false;
  const first=articles[0];
  featured.dataset.category=guideCategoryKey(first.category);
  featured.dataset.search=[first.title,first.author,first.lead,guideBodyText(first.body)].join(' ');
  featured.classList.toggle('guide-featured-no-image',!first.image);
  featured.innerHTML=`${first.image?`<div class="guide-featured-image" role="img" aria-label="${esc(first.title)}"></div>`:''}<div class="guide-featured-copy"><span class="guide-category">${esc(first.category)}</span><h2>${esc(first.title)}</h2><p>${esc(first.lead)}</p><div class="guide-meta">${first.author?`<span>Autor: ${esc(first.author)}</span>`:''}${guideArticleDateMeta(first,false)}<span>${esc(first.time)}</span></div><button type="button" class="btn btn-gold" data-guide-slug="${esc(first.slug)}">Přečíst článek</button></div>`;
  const featuredImage=featured.querySelector('.guide-featured-image');
  if(featuredImage&&first.image)featuredImage.style.backgroundImage=`linear-gradient(90deg,rgba(4,32,19,.08),transparent),url(${JSON.stringify(first.image)})`;
  featured.querySelector('[data-guide-slug]').onclick=()=>openGuideArticle(first.slug);
  const artClasses=['guide-art-home','guide-art-meds','guide-art-water','guide-art-care','guide-art-rest'];
  grid.innerHTML=articles.slice(1).map((article,index)=>`<article class="guide-card" data-category="${guideCategoryKey(article.category)}" data-search="${esc([article.title,article.author,article.lead,guideBodyText(article.body)].join(' '))}"><div class="guide-card-art ${artClasses[index%artClasses.length]}">${article.image?`<img src="${esc(article.image)}" alt="" loading="lazy" decoding="async">`:`<span class="guide-card-number">${String(index+1).padStart(2,'0')}</span>`}</div><div class="guide-card-body"><span class="guide-category">${esc(article.category)}</span><h3>${esc(article.title)}</h3><p>${esc(article.lead)}</p><div class="guide-meta">${article.author?`<span>Autor: ${esc(article.author)}</span>`:''}${guideArticleDateMeta(article,false)}<span>${esc(article.time)}</span></div><button type="button" class="guide-text-link" data-guide-slug="${esc(article.slug)}">Přečíst článek <span>→</span></button></div></article>`).join('');
  grid.querySelectorAll('[data-guide-slug]').forEach(button=>{button.onclick=()=>openGuideArticle(button.dataset.guideSlug);});
  const tipArticle=articles[1]||first;
  const tipTitle=document.getElementById('guideTipTitle'),tipLead=document.getElementById('guideTipLead'),tipLink=document.getElementById('guideTipLink');
  if(tipTitle)tipTitle.textContent=tipArticle.title;
  if(tipLead)tipLead.textContent=tipArticle.lead;
  if(tipLink)tipLink.onclick=()=>openGuideArticle(tipArticle.slug);
}
function renderGuide(){
  const hub=document.getElementById('guideHub');
  const article=document.getElementById('guideArticle');
  const content=document.getElementById('guideArticleContent');
  if(!hub||!article||!content)return;
  const item=guideArticleSlug&&GUIDE_ARTICLES[guideArticleSlug];
  if(!item){
    guideArticleSlug=null;hub.hidden=false;article.hidden=true;content.innerHTML='';
    setGuideSeoMeta(null);
    renderGuideHubCards();
    filterGuideArticles();return;
  }
  hub.hidden=true;article.hidden=false;
  setGuideSeoMeta(item);
  const prepared=prepareGuideArticleBody(item.body),wideTemplate=['alternating','steps'].includes(item.template),practical=item.template==='practical';
  const headInner=`<span class="guide-category">${esc(item.category)}</span><h1>${esc(item.title)}</h1><p>${esc(item.lead)}</p><div class="guide-meta">${item.author?`<span>Autor: ${esc(item.author)}</span>`:''}${guideArticleDateMeta(item,true)}<span>${esc(item.time)}</span><span>Ověřeno redakcí ZENVORIA</span></div>`;
  const note=`<div class="guide-medical-note"><b>Upozornění:</b> Článek poskytuje obecné informace a nenahrazuje individuální doporučení lékaře nebo jiného zdravotníka.</div>`;
  if(practical){
    const hero=`<header class="guide-article-head guide-practical-head${item.image?'':' no-image'}"><div>${headInner}</div>${item.image?`<img src="${esc(item.image)}" alt="${esc(item.title)}" decoding="async">`:''}</header>`;
    const layout=`<div class="guide-article-layout guide-practical-layout"><div class="guide-article-body">${prepared.html}</div>${guidePracticalAsideHtml(prepared,false)}</div>`;
    content.innerHTML=`${guideArticleChromeHtml(item)}${hero}${layout}${guideRelatedHtml(item)}${prepared.practicalConclusion||''}${note}${guideFeedbackHtml(guideArticleSlug)}`;
  }else{
    const articleEnd=`${note}${guideRelatedHtml(item)}${guideFeedbackHtml(guideArticleSlug)}`;
    const articleLayout=wideTemplate?`<div class="guide-article-layout guide-layout-alternating"><div class="guide-article-body guide-body-alternating">${prepared.html}${articleEnd}</div></div>`:`<div class="guide-article-layout">${guideArticleAsideHtml(prepared.toc,false)}<div class="guide-article-body">${prepared.html}${articleEnd}</div></div>`;
    content.innerHTML=`${guideArticleChromeHtml(item)}<header class="guide-article-head">${headInner}</header>${item.image&&!wideTemplate?`<img class="guide-article-cover" src="${esc(item.image)}" alt="${esc(item.title)}" decoding="async">`:''}${articleLayout}`;
  }
  content.querySelectorAll('[data-related-guide-slug]').forEach(button=>button.onclick=()=>openGuideArticle(button.dataset.relatedGuideSlug));
  content.querySelectorAll('.guide-toc a').forEach(link=>link.onclick=event=>{event.preventDefault();content.querySelector(link.getAttribute('href'))?.scrollIntoView({behavior:'smooth',block:'start'});});
  content.querySelectorAll('.guide-steps-conclusion a[href="#search"]').forEach(link=>link.onclick=event=>{event.preventDefault();trackGuideArticleEvent('cta');go('search');});
  trackGuideArticleEvent('view');
}
function setGuideFilter(category,button){
  guideCategory=category||'all';
  document.querySelectorAll('.guide-filter').forEach(el=>el.classList.toggle('on',el===button||el.dataset.guideFilter===guideCategory));
  filterGuideArticles();
}
function guideNorm(value){return String(value||'').toLocaleLowerCase('cs').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();}
function filterGuideArticles(){
  const input=document.getElementById('guideSearch');
  const query=guideNorm(input&&input.value);
  const cards=[...document.querySelectorAll('#guideHub .guide-card')];
  let visible=0;
  cards.forEach(card=>{
    const categoryOk=guideCategory==='all'||card.dataset.category===guideCategory;
    const text=guideNorm((card.dataset.search||'')+' '+card.textContent);
    const show=categoryOk&&(!query||text.includes(query));
    card.hidden=!show;if(show)visible++;
  });
  const empty=document.getElementById('guideEmpty'),title=document.getElementById('guideEmptyTitle'),text=document.getElementById('guideEmptyText'),reset=document.getElementById('guideEmptyReset');
  if(empty)empty.hidden=visible>0;
  if(!visible&&cards.length){if(title)title.textContent='Takové téma jsme nenašli';if(text)text.textContent='Zkuste kratší výraz nebo si zobrazte všechny články.';if(reset)reset.hidden=false;}
}
function resetGuideFilters(){
  guideCategory='all';const input=document.getElementById('guideSearch');if(input)input.value='';
  document.querySelectorAll('.guide-filter').forEach(el=>el.classList.toggle('on',el.dataset.guideFilter==='all'));
  filterGuideArticles();
}

/* ---------- HERO PARALLAX ---------- */
(function(){
  const hero=document.querySelector('.hero');
  const bg=document.getElementById('heroBg');
  if(!hero||!bg)return;
  let ticking=false;
  function update(){
    const max=hero.offsetHeight*0.4;
    let offset=window.scrollY*0.4;
    if(offset>max)offset=max;
    bg.style.transform='translate3d(0,'+offset+'px,0)';
    ticking=false;
  }
  window.addEventListener('scroll',function(){
    if(!ticking){requestAnimationFrame(update);ticking=true;}
  },{passive:true});
  update();
})();

/* ---------- SECTION PARALLAX (audience) ---------- */
(function(){
  const sec=document.querySelector('.aud-section');
  const bg=document.getElementById('audBg');
  if(!sec||!bg)return;
  let ticking=false;
  function update(){
    const rect=sec.getBoundingClientRect();
    const delta=(rect.top+rect.height/2)-window.innerHeight/2;
    const max=sec.offsetHeight*0.22;
    let offset=-delta*0.18;
    if(offset>max)offset=max;else if(offset<-max)offset=-max;
    bg.style.transform='translate3d(0,'+offset+'px,0)';
    ticking=false;
  }
  window.addEventListener('scroll',function(){
    if(!ticking){requestAnimationFrame(update);ticking=true;}
  },{passive:true});
  window.addEventListener('resize',update);
  update();
})();

/* ---------- MOBILE MENU ---------- */
function toggleMenu(open){
  const m=document.getElementById('mobileMenu');
  const t=document.getElementById('menuToggle');
  if(!m)return;
  m.classList.toggle('open',open);
  t.setAttribute('aria-expanded',open?'true':'false');
  document.body.style.overflow=open?'hidden':'';
  if(open){m.querySelector('.panel a')?.focus();}
}

/* ---------- KEYBOARD ACTIVATION (role=button) ---------- */
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){toggleMenu(false);closeRating();closeConfirm();closeVerifyFix();closePay();closeVerifyValidModal();closeAdminArticlePreview();closeAdminArticleMediaLibrary();closeAdminArticleImageDetails(true);closeAccountMenu();closeAllDD();return;}
  if((e.key==='Enter'||e.key===' ')){
    const el=e.target;
    const r=el&&el.getAttribute&&el.getAttribute('role');
    if((r==='button'||r==='menuitem'||r==='radio')&&el.tagName!=='BUTTON'){
      e.preventDefault();el.click();
    }
  }
});

/* ---------- VLASTNÍ ROZBALOVAČKA ---------- */
function closeAllDD(){document.querySelectorAll('.dd.open').forEach(d=>{d.classList.remove('open');const b=d.querySelector('.dd-btn');if(b)b.setAttribute('aria-expanded','false');});if(dpActiveClose){dpActiveClose();dpActiveClose=null;}}
let ddIdSeq=0;
function enhanceSelect(sel){
  if(!sel||sel.dataset.enh)return;
  sel.dataset.enh='1';
  const ddId='dd-opt-'+(++ddIdSeq)+'-';
  const wrap=document.createElement('div');
  wrap.className='dd'+(sel.closest('.sort-row')?' dd-bordered':(sel.classList.contains('inp')?' dd-inp':(sel.classList.contains('phone-prefix')?' dd-phone':'')));
  const btn=document.createElement('button'); btn.type='button'; btn.className='dd-btn';
  btn.setAttribute('aria-haspopup','listbox');btn.setAttribute('aria-expanded','false');btn.setAttribute('role','combobox');
  btn.setAttribute('aria-controls',ddId+'menu');
  const lbl=document.createElement('span'); lbl.className='dd-lbl';
  const car=document.createElement('span'); car.className='dd-car';
  car.innerHTML='<svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  btn.appendChild(lbl); btn.appendChild(car);
  const menu=document.createElement('div'); menu.id=ddId+'menu'; menu.className='dd-menu'; menu.setAttribute('role','listbox');
  const sync=()=>{lbl.textContent=sel.options[sel.selectedIndex]?sel.options[sel.selectedIndex].text:'';btn.disabled=!!sel.disabled;if(sel.disabled){wrap.classList.remove('open');btn.setAttribute('aria-expanded','false');}};
  let active=-1;
  const items=()=>Array.from(menu.querySelectorAll('.dd-opt'));
  const setActive=(i)=>{
    const els=items();if(!els.length)return;
    active=Math.max(0,Math.min(i,els.length-1));
    els.forEach((x,idx)=>x.classList.toggle('active',idx===active));
    btn.setAttribute('aria-activedescendant',els[active].id);
    els[active].scrollIntoView({block:'nearest'});
  };
  const build=()=>{
    menu.innerHTML='';
    Array.from(sel.options).forEach((o,i)=>{
      if(o.hidden)return; // např. "Nejblíže" se ukáže, až jsou k dispozici vzdálenosti
      const it=document.createElement('div'); it.id=ddId+i;
      it.className='dd-opt'+(i===sel.selectedIndex?' sel':''); it.textContent=o.text;
      it.setAttribute('role','option');it.setAttribute('aria-selected',i===sel.selectedIndex?'true':'false');
      it.onclick=()=>{choose(i);};
      menu.appendChild(it);
    });
  };
  const choose=(i)=>{
    sel.selectedIndex=i;sync();
    items().forEach(x=>{x.classList.remove('sel');x.setAttribute('aria-selected','false');});
    const chosen=menu.querySelector('#'+ddId+i);
    if(chosen){chosen.classList.add('sel');chosen.setAttribute('aria-selected','true');}
    wrap.classList.remove('open');btn.setAttribute('aria-expanded','false');
    sel.dispatchEvent(new Event('change',{bubbles:true}));
  };
  /* seznam se otevře nahoru, když by ho dole ořízl okraj okna nebo posuvného rodiče (např. modální okno) */
  const place=()=>{
    wrap.classList.remove('dd-up');menu.style.maxHeight='';
    let top=0,bottom=window.innerHeight;
    for(let el=wrap.parentElement;el&&el!==document.body;el=el.parentElement){
      const oy=getComputedStyle(el).overflowY;
      if(oy==='auto'||oy==='scroll'||oy==='hidden'){const r=el.getBoundingClientRect();top=Math.max(top,r.top);bottom=Math.min(bottom,r.bottom);}
    }
    const b=btn.getBoundingClientRect(),need=Math.min(300,menu.scrollHeight)+12;
    const below=bottom-b.bottom,above=b.top-top;
    if(below<need&&above>below)wrap.classList.add('dd-up');
    const room=Math.max(below,above)-16;
    if(room<300)menu.style.maxHeight=Math.max(120,room)+'px';
  };
  const open=()=>{
    closeAllDD();place();wrap.classList.add('open');btn.setAttribute('aria-expanded','true');
    const selectedIdx=items().findIndex(x=>x.classList.contains('sel'));
    setActive(selectedIdx>=0?selectedIdx:0);
  };
  const close=()=>{wrap.classList.remove('open');btn.setAttribute('aria-expanded','false');};
  btn.onclick=e=>{e.stopPropagation();if(btn.disabled)return;wrap.classList.contains('open')?close():open();};
  btn.addEventListener('keydown',e=>{
    const opened=wrap.classList.contains('open');
    if(e.key==='ArrowDown'){e.preventDefault();opened?setActive(active+1):open();}
    else if(e.key==='ArrowUp'){e.preventDefault();opened?setActive(active-1):open();}
    else if(e.key==='Home'&&opened){e.preventDefault();setActive(0);}
    else if(e.key==='End'&&opened){e.preventDefault();setActive(items().length-1);}
    else if((e.key==='Enter'||e.key===' ')&&opened){e.preventDefault();const els=items();if(els[active])choose(Number(els[active].id.slice(ddId.length)));}
    else if(e.key==='Escape'&&opened){e.preventDefault();close();}
  });
  wrap.appendChild(btn); wrap.appendChild(menu); build();
  sel.style.display='none'; sel.parentNode.insertBefore(wrap,sel.nextSibling); sync();
  // refresh popisku + zvýraznění (po programové změně hodnoty)
  sel._ddRefresh=()=>{build();sync();const els=items();els.forEach((x,i)=>{const sIdx=i===sel.selectedIndex;x.classList.toggle('sel',sIdx);x.setAttribute('aria-selected',sIdx?'true':'false');});};
  sel.addEventListener('change',sel._ddRefresh);
}
function ddRefresh(){document.querySelectorAll('select[data-enh]').forEach(s=>s._ddRefresh&&s._ddRefresh());}
let dpActiveClose=null;
document.addEventListener('click',e=>{if(!e.target.closest('.dd')&&!e.target.closest('.dp-menu'))closeAllDD();});

/* ---------- VLASTNÍ VÝBĚR DATA (custom date picker, nahrazuje nativní <input type=date>) ---------- */
const DP_MONTHS=['Leden','Únor','Březen','Duben','Květen','Červen','Červenec','Srpen','Září','Říjen','Listopad','Prosinec'];
const DP_DOW=['po','út','st','čt','pá','so','ne'];
function dpPad(n){return String(n).padStart(2,'0');}
function dpIso(y,m,d){return `${y}-${dpPad(m+1)}-${dpPad(d)}`;}
function enhanceDateInput(inp){
  if(!inp||inp.dataset.enh)return;
  inp.dataset.enh='1';
  const wrap=document.createElement('div'); wrap.className='dd dp'+(inp.classList.contains('inp')?' dd-inp':'');
  const btn=document.createElement('button'); btn.type='button'; btn.className='dd-btn'; btn.setAttribute('aria-haspopup','dialog');
  const lbl=document.createElement('span'); lbl.className='dd-lbl dp-lbl';
  const car=document.createElement('span'); car.className='dd-car';
  car.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5" width="17" height="15" rx="2.5" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 9.5h17M8 3v4M16 3v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  btn.appendChild(lbl); btn.appendChild(car);
  const menu=document.createElement('div'); menu.className='dd-menu dp-menu'; menu.setAttribute('role','dialog');
  let viewY,viewM;
  /* datum narození: rok a měsíc se vybírají ze seznamu — šipkami po měsících by to bylo i přes 500 klepnutí */
  const birth=inp.hasAttribute('data-birth');
  const headSelect=(label,opts,val,onPick)=>{
    const s=document.createElement('select'); s.className='dp-head-sel'; s.setAttribute('aria-label',label);
    opts.forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;s.appendChild(o);});
    s.value=String(val);
    s.onchange=()=>{onPick(Number(s.value));build();};
    return s;
  };
  const fmtLbl=()=>{
    if(!inp.value){lbl.textContent='';lbl.classList.add('dp-ph');return;}
    lbl.classList.remove('dp-ph');
    const[y,m,d]=inp.value.split('-');
    lbl.textContent=`${d}.${m}.${y}`;
  };
  const build=()=>{
    menu.innerHTML='';
    const head=document.createElement('div'); head.className='dp-head';
    const prevB=document.createElement('button'); prevB.type='button'; prevB.className='dp-nav'; prevB.setAttribute('aria-label','Předchozí měsíc');
    prevB.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="m15 18-6-6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const nextB=document.createElement('button'); nextB.type='button'; nextB.className='dp-nav'; nextB.setAttribute('aria-label','Další měsíc');
    nextB.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="m9 18 6-6-6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const title=document.createElement('div'); title.className='dp-title'; title.textContent=`${DP_MONTHS[viewM]} ${viewY}`;
    prevB.onclick=e=>{e.stopPropagation();viewM--;if(viewM<0){viewM=11;viewY--;}build();};
    nextB.onclick=e=>{e.stopPropagation();viewM++;if(viewM>11){viewM=0;viewY++;}build();};
    if(birth){
      const now=new Date().getFullYear(),years=[];
      for(let y=now-15;y>=now-95;y--)years.push([y,y]);
      head.appendChild(headSelect('Měsíc',DP_MONTHS.map((m,i)=>[i,m]),viewM,v=>{viewM=v;}));
      head.appendChild(headSelect('Rok',years,viewY,v=>{viewY=v;}));
    }else{head.appendChild(prevB);head.appendChild(title);head.appendChild(nextB);}
    menu.appendChild(head);
    const dow=document.createElement('div'); dow.className='dp-dow';
    DP_DOW.forEach(d=>{const s=document.createElement('span');s.textContent=d;dow.appendChild(s);});
    menu.appendChild(dow);
    const grid=document.createElement('div'); grid.className='dp-grid';
    const first=new Date(viewY,viewM,1);
    const startDow=(first.getDay()+6)%7;
    const daysInMonth=new Date(viewY,viewM+1,0).getDate();
    const daysInPrev=new Date(viewY,viewM,0).getDate();
    const t=new Date(); const todayIso=dpIso(t.getFullYear(),t.getMonth(),t.getDate());
    const selIso=inp.value||'';
    for(let i=0;i<startDow;i++){
      const cell=document.createElement('button'); cell.type='button'; cell.className='dp-day dp-out'; cell.textContent=daysInPrev-startDow+i+1; cell.disabled=true;
      grid.appendChild(cell);
    }
    for(let d=1;d<=daysInMonth;d++){
      const iso=dpIso(viewY,viewM,d);
      const outOfRange=(inp.min&&iso<inp.min)||(inp.max&&iso>inp.max);
      const cell=document.createElement('button'); cell.type='button';
      cell.className='dp-day'+(iso===todayIso?' dp-today':'')+(iso===selIso?' dp-sel':'');
      cell.textContent=d;
      if(outOfRange){cell.disabled=true;}
      else cell.onclick=e=>{
        e.stopPropagation();
        inp.value=iso;fmtLbl();
        inp.dispatchEvent(new Event('change',{bubbles:true}));
        closeMenu();
      };
      grid.appendChild(cell);
    }
    const trail=(7-((startDow+daysInMonth)%7))%7;
    for(let i=1;i<=trail;i++){
      const cell=document.createElement('button'); cell.type='button'; cell.className='dp-day dp-out'; cell.textContent=i; cell.disabled=true;
      grid.appendChild(cell);
    }
    menu.appendChild(grid);
    const foot=document.createElement('div'); foot.className='dp-foot';
    const clearBtn=document.createElement('button'); clearBtn.type='button'; clearBtn.className='dp-link'; clearBtn.textContent='Vymazat';
    clearBtn.onclick=e=>{e.stopPropagation();inp.value='';fmtLbl();inp.dispatchEvent(new Event('change',{bubbles:true}));closeMenu();};
    const todayBtn=document.createElement('button'); todayBtn.type='button'; todayBtn.className='dp-link'; todayBtn.textContent='Dnes';
    todayBtn.onclick=e=>{
      e.stopPropagation();
      inp.value=todayIso;fmtLbl();
      inp.dispatchEvent(new Event('change',{bubbles:true}));
      viewY=t.getFullYear();viewM=t.getMonth();
      closeMenu();
    };
    foot.appendChild(clearBtn);if(!birth)foot.appendChild(todayBtn);
    menu.appendChild(foot);
  };
  const reposition=()=>{
    const r=btn.getBoundingClientRect();
    const vw=document.documentElement.clientWidth,vh=document.documentElement.clientHeight;
    const mw=menu.offsetWidth,mh=menu.offsetHeight;
    let left=Math.min(Math.max(8,r.left),vw-mw-8);
    let top=r.bottom+8;
    if(top+mh>vh-8){const above=r.top-8-mh;top=above>8?above:Math.max(8,vh-8-mh);}
    menu.style.left=left+'px';menu.style.top=top+'px';
  };
  const closeMenu=()=>{
    wrap.classList.remove('open');menu.classList.remove('open');
    if(menu.parentNode)menu.parentNode.removeChild(menu);
    window.removeEventListener('scroll',reposition,true);window.removeEventListener('resize',reposition);
    if(dpActiveClose===closeMenu)dpActiveClose=null;
  };
  const openMenu=()=>{
    const t=new Date();
    const base=inp.value?inp.value.split('-').map(Number):null;
    viewY=base?base[0]:t.getFullYear()-(birth?50:0);
    viewM=base?base[1]-1:(birth?0:t.getMonth());
    build();
    document.body.appendChild(menu);
    menu.style.left='-9999px';menu.style.top='-9999px';
    reposition();
    menu.classList.add('open');wrap.classList.add('open');
    window.addEventListener('scroll',reposition,true);window.addEventListener('resize',reposition);
    dpActiveClose=closeMenu;
  };
  btn.onclick=e=>{
    e.stopPropagation();
    if(btn.disabled)return;
    const op=wrap.classList.contains('open');
    closeAllDD();
    if(!op)openMenu();
  };
  wrap.appendChild(btn);
  inp.style.display='none'; inp.parentNode.insertBefore(wrap,inp.nextSibling);
  fmtLbl();
  inp._ddRefresh=fmtLbl;
  inp.addEventListener('change',fmtLbl);
  inp.focus=()=>btn.focus();
}
/* vlastní výběr času (nahrazuje nativní <input type=time>), stejný vizuál jako enhanceDateInput */
function enhanceTimeInput(inp){
  if(!inp||inp.dataset.enh)return;
  inp.dataset.enh='1';
  const wrap=document.createElement('div'); wrap.className='dd dp'+(inp.classList.contains('inp')?' dd-inp':'');
  const btn=document.createElement('button'); btn.type='button'; btn.className='dd-btn'; btn.setAttribute('aria-haspopup','dialog');
  const lbl=document.createElement('span'); lbl.className='dd-lbl dp-lbl';
  const car=document.createElement('span'); car.className='dd-car';
  car.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.6"/><path d="M12 7.5V12l3 2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  btn.appendChild(lbl); btn.appendChild(car);
  const menu=document.createElement('div'); menu.className='dd-menu dp-menu dp-time-menu'; menu.setAttribute('role','dialog');
  const fmtLbl=()=>{
    if(!inp.value){lbl.textContent='';lbl.classList.add('dp-ph');return;}
    lbl.classList.remove('dp-ph');
    lbl.textContent=inp.value;
  };
  const scrollToSel=()=>{menu.querySelectorAll('.dp-time-col').forEach(col=>{const sel=col.querySelector('.dp-sel');if(sel)sel.scrollIntoView({block:'center'});});};
  const build=()=>{
    menu.innerHTML='';
    const[selH,selM]=(inp.value||'').split(':');
    const setTime=(h,m)=>{
      inp.value=(h!=null?h:(selH||'00'))+':'+(m!=null?m:(selM||'00'));
      fmtLbl();
      inp.dispatchEvent(new Event('change',{bubbles:true}));
      build();scrollToSel();
    };
    const mkCol=(count,sel,onPick)=>{
      const col=document.createElement('div'); col.className='dp-time-col';
      for(let i=0;i<count;i++){
        const v=String(i).padStart(2,'0');
        const cell=document.createElement('button'); cell.type='button'; cell.className='dp-time-opt'+(v===sel?' dp-sel':'');
        cell.textContent=v;
        cell.onclick=e=>{e.stopPropagation();onPick(v);};
        col.appendChild(cell);
      }
      return col;
    };
    const body=document.createElement('div'); body.className='dp-time-body';
    body.appendChild(mkCol(24,selH,(v)=>setTime(v,null)));
    body.appendChild(mkCol(60,selM,(v)=>setTime(null,v)));
    menu.appendChild(body);
    const foot=document.createElement('div'); foot.className='dp-foot';
    const clearBtn=document.createElement('button'); clearBtn.type='button'; clearBtn.className='dp-link'; clearBtn.textContent='Vymazat';
    clearBtn.onclick=e=>{e.stopPropagation();inp.value='';fmtLbl();inp.dispatchEvent(new Event('change',{bubbles:true}));closeMenu();};
    const saveBtn=document.createElement('button'); saveBtn.type='button'; saveBtn.className='dp-link'; saveBtn.textContent='Uložit';
    saveBtn.onclick=e=>{
      e.stopPropagation();
      fmtLbl();inp.dispatchEvent(new Event('change',{bubbles:true}));
      closeMenu();
    };
    foot.appendChild(clearBtn);foot.appendChild(saveBtn);
    menu.appendChild(foot);
  };
  const reposition=()=>{
    const r=btn.getBoundingClientRect();
    const vw=document.documentElement.clientWidth,vh=document.documentElement.clientHeight;
    const mw=menu.offsetWidth,mh=menu.offsetHeight;
    let left=Math.min(Math.max(8,r.left),vw-mw-8);
    let top=r.bottom+8;
    if(top+mh>vh-8){const above=r.top-8-mh;top=above>8?above:Math.max(8,vh-8-mh);}
    menu.style.left=left+'px';menu.style.top=top+'px';
  };
  const closeMenu=()=>{
    wrap.classList.remove('open');menu.classList.remove('open');
    if(menu.parentNode)menu.parentNode.removeChild(menu);
    window.removeEventListener('scroll',reposition,true);window.removeEventListener('resize',reposition);
    if(dpActiveClose===closeMenu)dpActiveClose=null;
  };
  const openMenu=()=>{
    build();
    document.body.appendChild(menu);
    menu.style.left='-9999px';menu.style.top='-9999px';
    reposition();
    menu.classList.add('open');wrap.classList.add('open');
    scrollToSel();
    window.addEventListener('scroll',reposition,true);window.addEventListener('resize',reposition);
    dpActiveClose=closeMenu;
  };
  btn.onclick=e=>{
    e.stopPropagation();
    if(btn.disabled)return;
    const op=wrap.classList.contains('open');
    closeAllDD();
    if(!op)openMenu();
  };
  wrap.appendChild(btn);
  inp.style.display='none'; inp.parentNode.insertBefore(wrap,inp.nextSibling);
  fmtLbl();
  inp._ddRefresh=fmtLbl;
  inp.addEventListener('change',fmtLbl);
  inp.focus=()=>btn.focus();
}
function dpSetDisabled(inp,disabled){
  if(!inp)return;
  inp.disabled=disabled;
  const wrap=inp.nextElementSibling;
  if(!wrap||!wrap.classList.contains('dp'))return;
  if(disabled)wrap.classList.remove('open');
  const btn=wrap.querySelector('.dd-btn');
  if(btn)btn.disabled=disabled;
}

function locNorm(v){
  return String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
}
function closeLocationMenus(){document.querySelectorAll('.loc-ac.open').forEach(el=>el.classList.remove('open'));}
let cpLocGeo=null,vfLocGeo=null;
function initLocationAutocomplete(){
  bindAddressPicker('cpLoc','cpLocMap',{scope:'municipality',onResolved(item){cpLocGeo={lat:item.lat,lng:item.lng};syncCgPreview();}});
  bindAddressPicker('vfLoc','vfLocMap',{scope:'municipality',onResolved(item){vfLocGeo={lat:item.lat,lng:item.lng};}});
}
document.addEventListener('click',e=>{if(!e.target.closest('.loc-ac'))closeLocationMenus();});

/* ---------- VLASTNÍ ADRESNÍ DATABÁZE (RÚIAN) — vyhledávání + mapa, bez cizí služby ---------- */
async function fetchAddressMatches(query,{scope='address'}={}){
  const q=String(query||'').trim();
  if(q.length<2)return [];
  const url=scope==='municipality'?'/api/locations/search-municipality':'/api/locations/search';
  try{
    const res=await fetch(url+'?q='+encodeURIComponent(q),{credentials:'include',cache:'no-store'});
    const data=await res.json();
    if(res.ok&&data&&Array.isArray(data.items))return data.items;
  }catch(e){}
  return [];
}
/* vlastní mapa ZENVORIA (MapLibre GL + OpenFreeMap vektorová data, styl v barvách webu — viz /map-style.json),
   ne cizí OpenStreetMap vzhled */
function renderAddressMap(containerId,{lat,lng,draggable=true,onChange}={}){
  const el=document.getElementById(containerId);
  if(!el||typeof maplibregl==='undefined')return null;
  if(el._zvMap){try{el._zvMap.remove();}catch(e){} el._zvMap=null;}
  el.classList.add('addr-map');
  const hasPoint=lat!=null&&lng!=null;
  const map=new maplibregl.Map({
    container:el,
    style:'/map-style.json',
    center:hasPoint?[lng,lat]:[15.4730,49.8175],
    zoom:hasPoint?15:6.4,
    attributionControl:{compact:true},
  });
  map.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-left');
  let marker=null;
  function ensureMarker(la,ln){
    if(marker){marker.setLngLat([ln,la]);return;}
    marker=new maplibregl.Marker({draggable,color:'#A98821'}).setLngLat([ln,la]).addTo(map);
    if(draggable)marker.on('dragend',()=>{const p=marker.getLngLat();resolvePoint(p.lat,p.lng,{fetchLabel:true});});
  }
  if(hasPoint)map.on('load',()=>ensureMarker(lat,lng));
  async function resolvePoint(la,ln,{fetchLabel}={}){
    ensureMarker(la,ln);
    if(!fetchLabel)return;
    if(onChange)onChange({lat:la,lng:ln,loading:true,item:null});
    try{
      const res=await fetch(`/api/locations/reverse?lat=${la}&lng=${ln}`,{credentials:'include',cache:'no-store'});
      const data=await res.json();
      if(onChange)onChange({lat:la,lng:ln,loading:false,item:(data&&data.item)||null});
    }catch(e){
      if(onChange)onChange({lat:la,lng:ln,loading:false,item:null});
    }
  }
  map.on('click',e=>resolvePoint(e.lngLat.lat,e.lngLat.lng,{fetchLabel:true}));
  el._zvMap=map;
  return {
    moveTo(la,ln){
      const go=()=>{map.flyTo({center:[ln,la],zoom:15,speed:1.4});resolvePoint(la,ln,{fetchLabel:false});};
      if(map.loaded())go();else map.once('load',go);
    },
    destroy(){try{map.remove();}catch(e){} el._zvMap=null;}
  };
}
/* inputId = textové pole s adresou; mapId = kontejner pro mapu (nepovinný) — mimo modal se mapa nevykresluje
   inline, jen se vedle pole přidá tlačítko „Najít na mapě“, které otevře velkou mapu v modalu; scope
   'address'|'municipality'; onResolved(item) dostane vybranou/potvrzenou položku
   {municipality,district,part,street,house_number,postal_code,lat,lng,label}.
   Vrací {pick} — pick(item) jde zavolat i zvenčí (používá to modal pro naprogramování počáteční pozice). */
function bindAddressPicker(inputId,mapId,{scope='address',onResolved,mapMode='button'}={}){
  const input=document.getElementById(inputId);
  if(!input||input.dataset.addrAc)return null;
  input.dataset.addrAc='1';
  const outer=document.createElement('div');
  outer.className='loc-ac-row';
  input.parentNode.insertBefore(outer,input);
  const wrap=document.createElement('div');
  wrap.className='loc-ac';
  outer.appendChild(wrap);
  wrap.appendChild(input);
  const menu=document.createElement('div');
  menu.className='loc-ac-menu';
  wrap.appendChild(menu);
  let active=-1,current=[],timer=null;
  /* kliknutí/tažení špendlíku na mapě vždy vypíše přesnou nalezenou adresu daného bodu — na rozdíl od výběru
     z nabídky (ta pro pole typu 'municipality' zjednodušuje jen na název obce) je klik cílený na konkrétní místo */
  const onMapChange=(ev)=>{
    if(ev.loading)return;
    if(ev.item){
      input.value=ev.item.label;
      if(onResolved)onResolved(ev.item);
    }
  };
  let mapCtl=null;
  const pick=(item)=>{
    if(!item)return;
    input.value=(scope==='municipality'?item.municipality:item.label)||item.label||input.value;
    closeLocationMenus();
    if(mapId&&mapMode==='inline'){
      if(mapCtl)mapCtl.moveTo(item.lat,item.lng);
      else mapCtl=renderAddressMap(mapId,{lat:item.lat,lng:item.lng,onChange:onMapChange});
    }
    if(onResolved)onResolved(item);
  };
  if(mapId&&mapMode==='button'){
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='loc-ac-mapbtn';
    btn.innerHTML=`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 21s-7-4.5-7-10a7 7 0 0 1 14 0c0 5.5-7 10-7 10Z" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="11" r="2.4" stroke="currentColor" stroke-width="1.8"/></svg><span>Najít na mapě</span>`;
    btn.addEventListener('click',()=>{
      openMapPickerModal({initialQuery:input.value.trim(),scope,targetInputId:inputId,onConfirm:(item)=>{pick(item);}});
    });
    outer.appendChild(btn);
  }
  const syncActive=()=>{menu.querySelectorAll('.loc-ac-opt').forEach((el,i)=>el.classList.toggle('active',i===active));};
  const render=(items)=>{
    current=items.slice();
    active=-1;
    if(!items.length){
      menu.innerHTML=`<div class="loc-ac-empty">Nenalezena žádná odpovídající adresa.</div>`;
      wrap.classList.add('open');
      return;
    }
    const rowHtml=(it)=>{
      if(scope==='municipality'&&it.postal_code){
        const psc=it.postal_code.length===5?it.postal_code.slice(0,3)+' '+it.postal_code.slice(3):it.postal_code;
        return `<span class="loc-ac-opt-name">${esc(it.municipality||it.label)}</span><span class="loc-ac-opt-psc">${esc(psc)}</span>`;
      }
      return esc(it.label);
    };
    menu.innerHTML=items.map((it,i)=>`<div class="loc-ac-opt" data-i="${i}">${rowHtml(it)}</div>`).join('');
    menu.querySelectorAll('.loc-ac-opt').forEach(el=>{
      el.addEventListener('mousedown',e=>{e.preventDefault();pick(current[Number(el.dataset.i)]);});
    });
    wrap.classList.add('open');
  };
  const refresh=async()=>{
    const value=input.value.trim();
    if(!value){wrap.classList.remove('open');return;}
    const items=await fetchAddressMatches(value,{scope});
    if(value!==input.value.trim())return;
    render(items);
  };
  input.addEventListener('focus',refresh);
  input.addEventListener('input',()=>{if(timer)clearTimeout(timer);timer=setTimeout(refresh,180);});
  input.addEventListener('keydown',e=>{
    if((e.key==='ArrowDown'||e.key==='ArrowUp')&&!wrap.classList.contains('open')){
      if(timer)clearTimeout(timer);
      timer=setTimeout(refresh,0);
      return;
    }
    if(!wrap.classList.contains('open')||!current.length)return;
    if(e.key==='ArrowDown'){e.preventDefault();active=Math.min(active+1,current.length-1);syncActive();}
    else if(e.key==='ArrowUp'){e.preventDefault();active=Math.max(active-1,0);syncActive();}
    else if(e.key==='Enter'&&active>=0){e.preventDefault();pick(current[active]);}
    else if(e.key==='Escape'){wrap.classList.remove('open');}
  });
  input.addEventListener('blur',()=>setTimeout(()=>wrap.classList.remove('open'),120));
  return {pick,ensureMap(){
    if(mapId&&mapMode==='inline'&&!mapCtl)mapCtl=renderAddressMap(mapId,{onChange:onMapChange});
    return mapCtl;
  }};
}

/* ---------- MODAL „Najít na mapě" — velká mapa na vyžádání, sdílená pro všechna adresní pole ---------- */
let mapPickerModalEl=null,mapPickerOnConfirm=null,mapPickerItem=null,mapPickerTargetId=null,mapPickerScope='address';
function ensureMapPickerModal(){
  if(mapPickerModalEl)return mapPickerModalEl;
  const el=document.createElement('div');
  el.className='modal map-picker-modal';
  el.id='mapPickerModal';
  el.innerHTML=`
    <div class="modal-scrim" onclick="closeMapPickerModal()"></div>
    <div class="modal-card map-picker-card">
      <button type="button" class="modal-x" aria-label="Zavřít" onclick="closeMapPickerModal()">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
      </button>
      <h3>Najít na mapě</h3>
      <p class="msub">Napište adresu nebo obec, případně klikněte přímo na mapu či přetáhněte značku.</p>
      <div id="mapPickerAcHost"></div>
      <div id="mapPickerMap" class="addr-map map-picker-map"></div>
      <div class="map-picker-result" id="mapPickerResult"></div>
      <div class="date-modal-actions">
        <button type="button" class="btn btn-ghost" onclick="closeMapPickerModal()">Zrušit</button>
        <button type="button" class="btn btn-gold" id="mapPickerConfirmBtn" disabled onclick="confirmMapPicker()">Potvrdit místo</button>
      </div>
    </div>`;
  document.body.appendChild(el);
  mapPickerModalEl=el;
  return el;
}
async function openMapPickerModal({initialQuery='',scope='address',onConfirm,targetInputId=null}={}){
  const mapLibReady=ensureMapLibreLoaded().catch(()=>{});
  ensureMapPickerModal();
  mapPickerOnConfirm=onConfirm||null;
  mapPickerItem=null;
  mapPickerTargetId=targetInputId;
  mapPickerScope=scope;
  document.getElementById('mapPickerConfirmBtn').disabled=true;
  document.getElementById('mapPickerResult').textContent='';
  const host=document.getElementById('mapPickerAcHost');
  host.innerHTML=`<input type="text" class="inp" id="mapPickerInput" placeholder="Začněte psát adresu nebo obec" autocomplete="off">`;
  const freshInput=document.getElementById('mapPickerInput');
  freshInput.value=initialQuery||'';
  const ctl=bindAddressPicker('mapPickerInput','mapPickerMap',{scope,mapMode:'inline',onResolved(item){
    mapPickerItem=item;
    document.getElementById('mapPickerConfirmBtn').disabled=false;
    document.getElementById('mapPickerResult').textContent=item.label;
    // jistota navíc: zapsat i přímo do aktuálně zobrazeného pole (kdyby si onMapChange držel zastaralý odkaz)
    const liveInput=document.getElementById('mapPickerInput');
    if(liveInput&&liveInput.value!==item.label)liveInput.value=item.label;
  }});
  mapPickerModalEl.classList.add('open');
  document.body.style.overflow='hidden';
  /* mapa se musí vytvořit až po zviditelnění modalu (jinak má kontejner nulovou velikost) —
     vykreslí se vždy, i bez zadaného textu, ať jde rovnou kliknout přímo na mapu */
  await mapLibReady;
  requestAnimationFrame(()=>{
    if(!ctl)return;
    ctl.ensureMap();
    if(initialQuery){
      fetchAddressMatches(initialQuery,{scope}).then(items=>{
        const best=items&&items[0];
        if(best)ctl.pick(best);
      });
    }
  });
}
function closeMapPickerModal(){
  if(!mapPickerModalEl)return;
  mapPickerModalEl.classList.remove('open');
  document.body.style.overflow='';
  mapPickerOnConfirm=null;mapPickerItem=null;
}
function confirmMapPicker(){
  if(!mapPickerItem)return;
  const cb=mapPickerOnConfirm;
  const item=mapPickerItem;
  const targetId=mapPickerTargetId;
  const scope=mapPickerScope;
  closeMapPickerModal();
  // přímý, na ničem jiném nezávislý zápis do cílového pole — hlavní cesta, ne jen spoléhání na callback
  if(targetId){
    const targetEl=document.getElementById(targetId);
    if(targetEl){
      targetEl.value=(scope==='municipality'?item.municipality:item.label)||item.label||targetEl.value;
    }
  }
  if(cb)cb(item);
}

/* ---------- MODAL „Dojezdová vzdálenost na mapě" — kruh o poloměru X km kolem lokality pečovatelky ---------- */
/* bod na kružnici o poloměru km kolem [lat,lng], bearing ve stupních (0=sever) — pro vykreslení kruhu jako GeoJSON polygon */
function destPoint(lat,lng,km,bearingDeg){
  const R=6371,d=km/R;
  const lat1=lat*Math.PI/180,lon1=lng*Math.PI/180,brng=bearingDeg*Math.PI/180;
  const lat2=Math.asin(Math.sin(lat1)*Math.cos(d)+Math.cos(lat1)*Math.sin(d)*Math.cos(brng));
  const lon2=lon1+Math.atan2(Math.sin(brng)*Math.sin(d)*Math.cos(lat1),Math.cos(d)-Math.sin(lat1)*Math.sin(lat2));
  return [lon2*180/Math.PI,lat2*180/Math.PI];
}
function circleGeoJSON(lat,lng,km){
  const steps=72,coords=[];
  for(let i=0;i<=steps;i++)coords.push(destPoint(lat,lng,Math.max(km,0.05),(i/steps)*360));
  return {type:'Feature',geometry:{type:'Polygon',coordinates:[coords]},properties:{}};
}
let radiusPickerMap=null,radiusPickerMarker=null,radiusPickerCenter=null;
function renderRadiusMap(containerId,lat,lng,km){
  const el=document.getElementById(containerId);
  if(!el||typeof maplibregl==='undefined')return;
  if(el._zvMap){try{el._zvMap.remove();}catch(e){}el._zvMap=null;}
  el.classList.add('addr-map');
  const map=new maplibregl.Map({container:el,style:'/map-style.json',center:[lng,lat],zoom:9,attributionControl:{compact:true}});
  map.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-left');
  map.on('load',()=>{
    map.addSource('radiusCircle',{type:'geojson',data:circleGeoJSON(lat,lng,km)});
    map.addLayer({id:'radiusCircleFill',type:'fill',source:'radiusCircle',paint:{'fill-color':'#C9A233','fill-opacity':.18}});
    map.addLayer({id:'radiusCircleLine',type:'line',source:'radiusCircle',paint:{'line-color':'#A98821','line-width':2.4}});
    fitRadiusMapToCircle(lat,lng,km);
  });
  radiusPickerMarker=new maplibregl.Marker({color:'#0A5A34'}).setLngLat([lng,lat]).addTo(map);
  radiusPickerMap=map;
  radiusPickerCenter={lat,lng};
}
function fitRadiusMapToCircle(lat,lng,km){
  if(!radiusPickerMap)return;
  const ne=destPoint(lat,lng,km*1.15,45),sw=destPoint(lat,lng,km*1.15,225);
  radiusPickerMap.fitBounds([[sw[0],sw[1]],[ne[0],ne[1]]],{padding:24,duration:400});
}
function updateRadiusCircle(km){
  if(!radiusPickerMap||!radiusPickerCenter)return;
  const src=radiusPickerMap.getSource('radiusCircle');
  if(!src)return;
  src.setData(circleGeoJSON(radiusPickerCenter.lat,radiusPickerCenter.lng,km));
  fitRadiusMapToCircle(radiusPickerCenter.lat,radiusPickerCenter.lng,km);
}
async function resolveCaregiverCenter(){
  if(cpLocGeo&&cpLocGeo.lat!=null&&cpLocGeo.lng!=null)return cpLocGeo;
  const loc=(document.getElementById('cpLoc')||{}).value||cgProfile.loc||'';
  if(!loc.trim())return null;
  const items=await fetchAddressMatches(loc.trim(),{scope:'municipality'});
  const best=items&&items[0];
  return best?{lat:best.lat,lng:best.lng}:null;
}
async function openRadiusPickerModal(){
  const mapLibReady=ensureMapLibreLoaded().catch(()=>{});
  const center=await resolveCaregiverCenter();
  if(!center){toast('Nejdřív prosím vyplňte lokalitu, ať víme, odkud dojezd počítat.','declined');return;}
  let el=document.getElementById('radiusPickerModal');
  if(!el){
    el=document.createElement('div');
    el.className='modal';
    el.id='radiusPickerModal';
    el.innerHTML=`
      <div class="modal-scrim" onclick="closeRadiusPickerModal()"></div>
      <div class="modal-card map-picker-card">
        <button type="button" class="modal-x" aria-label="Zavřít" onclick="closeRadiusPickerModal()">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        </button>
        <h3>Dojezdová vzdálenost na mapě</h3>
        <p class="msub">Kruh ukazuje oblast, do které podle nastavené vzdálenosti dojedete.</p>
        <div style="max-width:220px"><label class="lbl">Dojezdová vzdálenost (km)</label>
          <input class="inp" type="number" id="radiusPickerInput" min="1" max="5000" step="1">
        </div>
        <div id="radiusPickerMap" class="addr-map map-picker-map"></div>
        <div class="date-modal-actions">
          <button type="button" class="btn btn-ghost" onclick="closeRadiusPickerModal()">Zrušit</button>
          <button type="button" class="btn btn-gold" onclick="confirmRadiusPicker()">Potvrdit</button>
        </div>
      </div>`;
    document.body.appendChild(el);
  }
  const km=Math.max(1,+((document.getElementById('cpRadius')||{}).value)||10);
  const kmInput=document.getElementById('radiusPickerInput');
  kmInput.value=km;
  kmInput.oninput=()=>{const v=Math.max(1,+kmInput.value||1);updateRadiusCircle(v);};
  el.classList.add('open');
  document.body.style.overflow='hidden';
  /* mapu vytvoř až AŽ PO zviditelnění modalu — MapLibre si při vzniku změří rozměry kontejneru,
     a dokud měl display:none, byly nulové (proto se mapa vykreslila maličká) */
  await mapLibReady;
  requestAnimationFrame(()=>renderRadiusMap('radiusPickerMap',center.lat,center.lng,km));
}
function closeRadiusPickerModal(){
  const el=document.getElementById('radiusPickerModal');
  if(el)el.classList.remove('open');
  document.body.style.overflow='';
}
function confirmRadiusPicker(){
  const v=Math.max(1,+((document.getElementById('radiusPickerInput')||{}).value)||10);
  const cpRadiusEl=document.getElementById('cpRadius');
  if(cpRadiusEl){cpRadiusEl.value=v;syncCgPreview();}
  closeRadiusPickerModal();
}

/* ---------- SCROLL REVEAL ANIMACE (stejné jako patrikzdercik.cz) ---------- */
let revealIO=null;
function initReveal(){
  if(!('IntersectionObserver'in window))return;
  if(!revealIO){
    revealIO=new IntersectionObserver(function(entries){
      entries.forEach(function(e){if(e.isIntersecting){e.target.classList.add('visible');revealIO.unobserve(e.target);}});
    },{threshold:0.1,rootMargin:'0px 0px -40px 0px'});
  }
  const io=revealIO;
  function tag(sel,cls,stagger){
    document.querySelectorAll(sel).forEach(function(el,i){
      if(el.dataset.rev)return; // už označeno → přeskoč (idempotentní)
      el.dataset.rev='1';
      el.classList.add(cls);
      if(stagger)el.style.transitionDelay=(Math.min(i,6)*0.1)+'s';
      io.observe(el);
    });
  }
  // úvodní stránka má jediný řízený moment — vykreslení mosazných linek v hero (CSS); sekce už postupně „nenajíždějí“
  void tag;
  // navbar — stín při scrollu (navěsit jen jednou)
  const hdr=document.querySelector('header.nav');
  if(hdr&&!hdr.dataset.scrollBound){hdr.dataset.scrollBound='1';window.addEventListener('scroll',function(){hdr.classList.toggle('scrolled',window.scrollY>60);},{passive:true});}
}

/* ---------- TOAST ---------- */
let toastT;
function toast(msg,type,icon){const t=document.getElementById('toast');
  const ic=icon!=null?icon:(type==='success'?checkCircleSVG(20):(type==='error'||type==='declined')?warnSVG(20):infoSVG(20));
  t.innerHTML=`<span class="toast-ic" aria-hidden="true">${ic}</span><span class="toast-msg">${msg}</span>`;
  t.className='toast show'+(type?' '+type:'');
  clearTimeout(toastT);toastT=setTimeout(()=>{t.className='toast';},3600);}
/* SVG obálka (zlatá – dědí currentColor z .toast-ic) pro toasty o e-mailu */
function envelopeSVG(){return '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" style="vertical-align:middle"><rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" stroke-width="1.7"/><path d="m4 7 8 6 8-6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';}
/* SVG zámek (zlatý) pro toasty o hesle */
function lockSVG(){return '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" style="vertical-align:middle"><rect x="4.5" y="10" width="15" height="10" rx="2.5" stroke="currentColor" stroke-width="1.7"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="15" r="1.4" fill="currentColor"/></svg>';}
/* SVG osoba (zlatá) pro uvítací toasty po přihlášení */
function userSVG(s){s=s||19;return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" style="vertical-align:middle"><circle cx="12" cy="8" r="3.6" stroke="currentColor" stroke-width="1.7"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`;}
/* malé inline SVG ikonky pro chipy/odznaky (dědí currentColor) */
function capSVG(s){s=s||14;return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" style="vertical-align:-2px"><path d="M12 4 2 9l10 5 8-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 10v5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M6 11.5V16c0 1.3 2.7 2.4 6 2.4s6-1.1 6-2.4v-4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;}
function speechSVG(s){s=s||14;return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" style="vertical-align:-2px"><path d="M4 5h16v11H9l-5 4V5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>`;}
function carSVG(s){s=s||14;return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" style="vertical-align:-2px"><path d="M5 11l1.6-4.6A2 2 0 0 1 8.5 5h7a2 2 0 0 1 1.9 1.4L19 11M4.5 11h15v5h-15v-5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="8" cy="16.4" r="1.5" stroke="currentColor" stroke-width="1.5"/><circle cx="16" cy="16.4" r="1.5" stroke="currentColor" stroke-width="1.5"/></svg>`;}
function starFillSVG(s){s=s||13;return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:-2px"><path d="m12 3 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 17.8 6.8 19.1l1-5.8L3.5 9.2l5.9-.9L12 3Z"/></svg>`;}
/* ikony pro potvrzovací modal / bannery (dědí currentColor) */
function svgWrap(s,inner){s=s||30;return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" style="vertical-align:-3px">${inner}</svg>`;}
function trashSVG(s){return svgWrap(s,'<path d="M5 7h14M10 7V5h4v2M6 7l1 13h10l1-13" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 11v6M14 11v6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>');}
function pauseSVG(s){return svgWrap(s,'<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><path d="M10 9v6M14 9v6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>');}
function checkCircleSVG(s){return svgWrap(s,'<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><path d="m8 12 2.6 2.6L16 9.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>');}
function warnSVG(s){return svgWrap(s,'<path d="M12 3.5 21 19H3L12 3.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 10v4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="16.6" r="1.1" fill="currentColor"/>');}
function bellSVG(s){return svgWrap(s,'<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>');}
function lockSVG(s){return svgWrap(s,'<rect x="5" y="10.5" width="14" height="10" rx="2.2" stroke="currentColor" stroke-width="1.7"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="15.5" r="1.3" fill="currentColor"/>');}
function noteSVG(s){return svgWrap(s,'<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5l-5-5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14 3.5v5h5M8.5 13h7M8.5 16.5h4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>');}
function repeatSVG(s){return svgWrap(s,'<path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19m0 0-3-3m3 3-3 3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5m0 0 3 3m-3-3 3-3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>');}
function pinSVG(s){return svgWrap(s,'<path d="M9 3.5h6l-1 5 3.5 3.5h-11L10 8.5l-1-5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 12v8.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>');}
function calendarSVG(s){return svgWrap(s,'<rect x="4" y="5.5" width="16" height="15" rx="2.2" stroke="currentColor" stroke-width="1.7"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>');}
function smileSVG(s){return svgWrap(s,'<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><path d="M8.5 14.2a4.2 4.2 0 0 0 7 0" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="9" cy="10" r="1.1" fill="currentColor"/><circle cx="15" cy="10" r="1.1" fill="currentColor"/>');}
/* nálada v deníku péče — vlastní obličeje místo emoji */
function moodSVG(k,s){const mouth=k==='good'?'M8.5 14a4.2 4.2 0 0 0 7 0':k==='bad'?'M8.5 16a4.2 4.2 0 0 1 7 0':'M8.8 15h6.4';return svgWrap(s||18,'<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><path d="'+mouth+'" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="9" cy="10" r="1.1" fill="currentColor"/><circle cx="15" cy="10" r="1.1" fill="currentColor"/>');}
function downloadSVG(s){return svgWrap(s,'<path d="M12 4v10m0 0 4-4m-4 4-4-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 18h14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>');}
function arrowDownSVG(s){return svgWrap(s,'<path d="M12 5v14m0 0 5-5m-5 5-5-5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>');}
function docSVG(s){return svgWrap(s,'<path d="M7 3h7l4 4v14H7V3Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14 3v4h4" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9.5 12h5M9.5 15.5h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>');}
function shieldSVG(s){return svgWrap(s,'<path d="M12 3 5 6v5.5c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="m9 11.5 2 2 3.6-3.9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>');}
function clipboardSVG(s){return svgWrap(s,'<rect x="5" y="4.5" width="14" height="16.5" rx="2.3" stroke="currentColor" stroke-width="1.7"/><rect x="9" y="3" width="6" height="3.2" rx="1.1" stroke="currentColor" stroke-width="1.7"/><path d="M9 11h6M9 15h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>');}
function editSVG(s){return svgWrap(s,'<path d="M5 19h14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M14.5 5.5l3 3L9 17l-3.5.5.5-3.5 8.5-8.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>');}
function selfieSVG(s){return svgWrap(s,'<rect x="3.5" y="6" width="17" height="13" rx="2.5" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12.5" r="3" stroke="currentColor" stroke-width="1.7"/><path d="M8 6l1.2-2h5.6L16 6" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>');}
function idCardSVG(s){return svgWrap(s,'<rect x="3" y="5.5" width="18" height="13" rx="2.3" stroke="currentColor" stroke-width="1.7"/><circle cx="8.5" cy="11" r="2" stroke="currentColor" stroke-width="1.6"/><path d="M5.5 16c.5-1.6 1.6-2.4 3-2.4s2.5.8 3 2.4M14 9.5h4M14 12.5h4M14 15h2.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>');}
function paperclipSVG(s){return svgWrap(s,'<path d="M18 7.5 9.5 16a3 3 0 0 1-4.2-4.2l8-8a4.5 4.5 0 0 1 6.4 6.4l-8 8a6 6 0 0 1-8.5-8.5l7.3-7.3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>');}
function phoneSVG(s){return svgWrap(s,'<path d="M6 3h3l1.5 5-2 1.5a11 11 0 0 0 5 5l1.5-2 5 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>');}
function handWaveSVG(s){return svgWrap(s,'<path d="M7 11V5.5a1.5 1.5 0 0 1 3 0V10m0-1V4.5a1.5 1.5 0 0 1 3 0V10m0-1.5V5a1.5 1.5 0 0 1 3 0v6m0-3.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1a7 7 0 0 1-6-3.4L4 14.2a1.6 1.6 0 0 1 2.6-1.8L8 14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>');}
function infoSVG(s){return svgWrap(s,'<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><path d="M12 11v5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="7.8" r="1.1" fill="currentColor"/>');}
function sparkleSVG(s){s=s||15;return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" style="vertical-align:-2px"><path d="M12 3c.6 3.8 1.7 4.9 5.5 5.5C13.7 9.1 12.6 10.2 12 14c-.6-3.8-1.7-4.9-5.5-5.5C10.3 7.9 11.4 6.8 12 3Z" fill="currentColor"/><path d="M18 13c.3 1.9.9 2.5 2.8 2.8-1.9.3-2.5.9-2.8 2.7-.3-1.8-.9-2.4-2.7-2.7 1.8-.3 2.4-.9 2.7-2.8Z" fill="currentColor"/></svg>`;}
function clockSVG(s){s=s||14;return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" style="vertical-align:-3px;margin-right:5px"><circle cx="12" cy="12" r="9" stroke="#C9A233" stroke-width="1.7"/><path d="M12 7.5V12l3 1.8" stroke="#C9A233" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;}
function smileSVG(s){s=s||20;return `<span style="color:#C9A233">${svgWrap(s,'<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><path d="M8.5 14a4 4 0 0 0 7 0" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="9" cy="10" r="1.1" fill="currentColor"/><circle cx="15" cy="10" r="1.1" fill="currentColor"/>')}</span>`;}
/* prostá fajfka (bez kruhu) pro inline ✓ v UI */
function checkSVG(s){s=s||13;return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" style="vertical-align:-2px"><path d="M5 12.5l4.2 4.2L19 6.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;}
/* SVG hvězda – výplň (on) i obrys (prázdná) pro hodnocení */
function starOutlineSVG(s){s=s||13;return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" style="vertical-align:-2px"><path d="m12 3 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 17.8 6.8 19.1l1-5.8L3.5 9.2l5.9-.9L12 3Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`;}
/* řetězec N hvězd (zlatá výplň) pro zobrazení hodnocení */
function starsRow(n,s){n=Math.max(0,Math.round(n||0));return starFillSVG(s).repeat(n);}
function imageSVG(s){return svgWrap(s,'<rect x="3.5" y="5" width="17" height="14" rx="2.3" stroke="currentColor" stroke-width="1.7"/><circle cx="8.5" cy="10" r="1.6" stroke="currentColor" stroke-width="1.5"/><path d="m5 17 4.5-4.5 3 3L16 12l3.5 3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>');}
function pdfSVG(s){return svgWrap(s,'<path d="M7 3h7l4 4v14H7V3Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14 3v4h4" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9 16.5h1.2a1.2 1.2 0 0 0 0-2.4H9v4M14.6 14.1v4M13.4 16h1.6M16.4 14.1h1.8M16.4 16h1.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>');}

/* ---------- THEME ---------- */
const MOON_ICON='<path d="M20 14a8 8 0 1 1-9-10 6.5 6.5 0 0 0 9 10Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>';
const SUN_ICON='<circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.7"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>';
function applyTheme(t){
  const dark=t==='dark';
  if(dark)document.documentElement.setAttribute('data-theme','dark');
  else document.documentElement.removeAttribute('data-theme');
  const ic=document.getElementById('themeIcon');if(ic)ic.innerHTML=dark?SUN_ICON:MOON_ICON;
  try{localStorage.setItem('zv_theme',dark?'dark':'light');}catch(e){}
}
function toggleTheme(){applyTheme(document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark');}
function initTheme(){applyTheme('dark');}

/* ---------- HOME RENDER ---------- */
/* mapování id služby → název obrázku (kde se liší) */
const SVC_IMG={lekar:'doktor',domaci:'domacipece',pomoc:'pomocvdomacnosti',rehab:'Rehabilitace'};
/* verze obrázku dlaždice — zvýšit při výměně obrázku (obrázky se cachují natrvalo) */
const SVC_IMG_V={osobni:2,lekar:2,domaci:2,nocni:2,nemocnice:2};
/* hlavních 6 služeb na úvodní stránce */
const MAIN_SERVICES=['osobni','lekar','domaci','nakupy','nocni','nemocnice'];
function renderHome(){
  document.getElementById('servGrid').innerHTML=MAIN_SERVICES.map(id=>SERVICES.find(s=>s.id===id)).filter(Boolean).map(s=>
    `<article class="svc-card zv-svc">
      <div class="zv-svc-img" style="background-image:url('${SVC_IMG[s.id]||s.id}.webp${SVC_IMG_V[s.id]?'?v='+SVC_IMG_V[s.id]:''}'),linear-gradient(135deg,#1F4A39,#0D2A20)"></div>
      <h3>${esc(s.name)}</h3>
      <p>${esc(s.desc||'')}</p>
      <button class="zv-textlink" onclick="fillThen(this,()=>filterByService('${s.id}'))">Zobrazit pečující</button>
    </article>`).join('');
  document.getElementById('valuesRow').innerHTML=VALUES.map((v,i)=>
    `<div class="zv-val"><b>${v}</b><span>${VAL_SUBS[i]||''}</span></div>`).join('');
  renderHomeVoices();
  // body seznamů u „Pro rodiny / Pro pečovatelky“ — tenká mosazná linka místo ikon
  document.querySelectorAll('#view-home .aud li').forEach(li=>{
    li.innerHTML=li.innerHTML.replace('{c}','<span class="zv-dash" aria-hidden="true"></span>').replace('{cg}','<span class="zv-dash" aria-hidden="true"></span>');
  });
}

/* ---------- HERO: hloubka za myší a při scrollu ----------
   fotka v oblouku, její mosazný rám a linky se posouvají každá jinak rychle → jemný prostorový dojem.
   Jen na zařízeních s myší; při „omezit pohyb“ se nic nehýbe a vlnění linek se zastaví. */
(function initHeroMotion(){
  const hero=document.querySelector('.zv-hero');if(!hero)return;
  setTimeout(()=>document.documentElement.classList.add('zv-intro'),6000); // pojistka, kdyby se načítání zaseklo
  const arch=hero.querySelector('.zv-arch'),frame=hero.querySelector('.zv-arch-frame'),lines=hero.querySelector('.zv-lines');
  const reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduce){if(lines&&lines.pauseAnimations)lines.pauseAnimations();return;}
  const fine=window.matchMedia&&window.matchMedia('(pointer: fine)').matches;
  let tx=0,ty=0,cx=0,cy=0,raf=0,visible=true;
  const lerp=(a,b,t)=>a+(b-a)*t;
  function frameTick(){
    cx=lerp(cx,tx,.07);cy=lerp(cy,ty,.07);
    const sy=Math.min(window.scrollY,hero.offsetHeight);
    if(arch)arch.style.transform=`translate3d(${(-cx*10).toFixed(2)}px,${(-cy*8-sy*.08).toFixed(2)}px,0)`;
    if(frame)frame.style.transform=`translate3d(${(cx*9).toFixed(2)}px,${(cy*7+sy*.03).toFixed(2)}px,0)`;
    if(lines)lines.style.transform=`translate3d(${(cx*5).toFixed(2)}px,${(cy*4+sy*.05).toFixed(2)}px,0)`;
    raf=(visible&&(Math.abs(cx-tx)>.001||Math.abs(cy-ty)>.001))?requestAnimationFrame(frameTick):0;
  }
  const kick=()=>{if(!raf&&visible)raf=requestAnimationFrame(frameTick);};
  if(fine)hero.addEventListener('pointermove',e=>{const r=hero.getBoundingClientRect();tx=((e.clientX-r.left)/r.width-.5)*2;ty=((e.clientY-r.top)/r.height-.5)*2;kick();},{passive:true});
  if(fine)hero.addEventListener('pointerleave',()=>{tx=0;ty=0;kick();});
  window.addEventListener('scroll',()=>{if(visible)requestAnimationFrame(frameTick);},{passive:true});
  if('IntersectionObserver'in window)new IntersectionObserver(es=>{visible=es[0].isIntersecting;if(lines&&lines.pauseAnimations){visible?lines.unpauseAnimations():lines.pauseAnimations();}},{threshold:0}).observe(hero);
})();

/* ---------- ÚVOD: skutečná hodnocení rodin ----------
   Jen opravdové recenze z databáze (4–5 hvězdiček, s textem aspoň 30 znaků). Když žádná není, sekce
   zůstane skrytá — nic se nevymýšlí. Příjmení rodiny se zkracuje na iniciálu (soukromí). */
let homeVoices=[],homeVoiceIdx=0;
function shortName(n){const p=String(n||'').trim().split(/\s+/).filter(Boolean);if(!p.length)return '';return p.length>1?`${p[0]} ${p[p.length-1][0]}.`:p[0];}
function renderHomeVoices(){
  const sec=document.getElementById('homeVoices');if(!sec)return;
  const out=[];
  Object.keys(cgReviews||{}).forEach(cid=>{
    const c=CAREGIVERS.find(x=>String(x.id)===String(cid));if(!c||!c.verified||c.suspended)return;
    (cgReviews[cid]||[]).forEach(r=>{const t=String(r.text||'').trim();if(Number(r.stars)>=4&&t.length>=30)out.push({text:t,stars:Number(r.stars),fam:shortName(r.name)||'Rodina',cg:c});});
  });
  // delší a pětihvězdičkové napřed, max. 6, z každé pečovatelky nejvýš 2
  out.sort((a,b)=>b.stars-a.stars||b.text.length-a.text.length);
  const perCg={};homeVoices=out.filter(v=>{perCg[v.cg.id]=(perCg[v.cg.id]||0)+1;return perCg[v.cg.id]<=2;}).slice(0,6);
  sec.hidden=!homeVoices.length;if(!homeVoices.length)return;
  homeVoiceIdx=Math.min(homeVoiceIdx,homeVoices.length-1);
  document.getElementById('homeVoiceNav').hidden=homeVoices.length<2;
  showHomeVoice();
}
function showHomeVoice(){
  const v=homeVoices[homeVoiceIdx];const fig=document.getElementById('homeVoice');if(!v||!fig)return;
  const text=v.text.length>420?v.text.slice(0,420).replace(/\s+\S*$/,'')+'…':v.text;
  const cgUrl=v.cg.slug?locPath(`/pecovatelka/${encodeURIComponent(v.cg.slug)}`):'#';
  fig.innerHTML=`<blockquote class="zv-voice-q">${esc(text)}</blockquote>
    <figcaption class="zv-voice-by"><span class="zv-voice-stars" aria-label="${v.stars} z 5 hvězdiček">${'★'.repeat(v.stars)}${'☆'.repeat(5-v.stars)}</span>
    <span>${esc(v.fam)} o pečující osobě <a href="${cgUrl}" onclick="event.preventDefault();openProfile(${Number(v.cg.id)})">${esc(shortName(v.cg.name))}</a></span></figcaption>`;
  const cnt=document.getElementById('homeVoiceCount');if(cnt)cnt.textContent=`${homeVoiceIdx+1} / ${homeVoices.length}`;
}
function stepHomeVoice(d){if(!homeVoices.length)return;homeVoiceIdx=(homeVoiceIdx+d+homeVoices.length)%homeVoices.length;showHomeVoice();}

/* ---------- SEARCH RENDER ---------- */
let activeFilter='';
/* vzdálenost od zadané lokality — vyplní se jen když uživatel vybere návrh se souřadnicemi (vlastní adresní DB) */
let searchLocCoords=null;
let searchDistances={};
function onSearchLocInput(){
  // ruční psaní bez výběru z nabídky ruší dopočtenou vzdálenost, vrátí se textová shoda
  searchLocCoords=null;searchDistances={};
  updateDistanceSortAvailability();
  renderCare();
}
/* seznam všech lokalit, kde aktuálně mají ověřené pečovatelky uvedené působiště — tlačítko vedle pole Lokalita */
function toggleLocationBrowseList(){
  const existing=document.getElementById('locBrowseList');
  if(existing){existing.classList.remove('open');existing.remove();return;}
  const field=document.querySelector('.loc-browse-field');
  if(!field)return;
  const counts=new Map();
  CAREGIVERS.forEach(c=>{
    if(!c.verified||c.suspended||!hasPerm(c,'publishServices')||!c.loc)return;
    const key=locNorm(c.loc);
    const cur=counts.get(key);
    if(cur)cur.n++;else counts.set(key,{label:c.loc,n:1});
  });
  const items=[...counts.values()].sort((a,b)=>a.label.localeCompare(b.label,'cs'));
  const menu=document.createElement('div');
  menu.className='loc-browse-list open';
  menu.id='locBrowseList';
  menu.innerHTML=items.length
    ? items.map(it=>`<div class="loc-browse-opt" data-loc="${esc(it.label)}"><span>${esc(it.label)}</span><span class="loc-browse-opt-count">${it.n}×</span></div>`).join('')
    : `<div class="loc-browse-empty">Zatím nikdo s uvedenou lokalitou.</div>`;
  menu.querySelectorAll('.loc-browse-opt').forEach(el=>{
    el.addEventListener('mousedown',e=>{
      e.preventDefault();
      const locInput=document.getElementById('loc');
      locInput.value=el.dataset.loc;
      menu.remove();
      onSearchLocInput();
    });
  });
  field.appendChild(menu);
  const closeOnce=(e)=>{
    if(!menu.contains(e.target)&&e.target!==field.querySelector('.loc-browse-btn')){
      menu.remove();
      document.removeEventListener('mousedown',closeOnce);
    }
  };
  setTimeout(()=>document.addEventListener('mousedown',closeOnce),0);
}
function bindSearchLocationAutocomplete(){
  bindAddressPicker('loc',null,{scope:'municipality',async onResolved(item){
    if(item&&item.lat!=null&&item.lng!=null){
      searchLocCoords={lat:item.lat,lon:item.lng};
      await fetchSearchDistances();
    }else{
      searchLocCoords=null;searchDistances={};
    }
    updateDistanceSortAvailability();
    renderCare();
  }});
}
async function fetchSearchDistances(){
  if(!searchLocCoords)return;
  const{lat,lon}=searchLocCoords;
  try{
    const res=await fetch(`/api/caregivers/distances?lat=${lat}&lng=${lon}`,{credentials:'include',cache:'no-store'});
    const data=await res.json();
    const next={};
    (data.distances||[]).forEach(d=>{next[d.id]=d.km;});
    searchDistances=next;
  }catch(e){searchDistances={};}
}
function updateDistanceSortAvailability(){
  const opt=document.getElementById('sortByDistanceOpt');
  const sel=document.getElementById('sortBy');
  if(!opt||!sel)return;
  const has=!!searchLocCoords&&Object.keys(searchDistances).length>0;
  opt.hidden=!has;
  if(has&&sel.value==='rec')sel.value='distance';
  if(!has&&sel.value==='distance')sel.value='rec';
  if(sel._ddRefresh)sel._ddRefresh();
}
/* rozsah cen podle reálných sazeb zveřejněných pečovatelek (ne pevná čísla) */
function getSearchPriceRange(){
  const rates=CAREGIVERS.filter(c=>c.verified&&!c.suspended&&hasPerm(c,'publishServices')).map(c=>Number(c.rate)).filter(r=>Number.isFinite(r)&&r>0);
  if(!rates.length)return{min:150,max:600};
  const min=Math.min(...rates),max=Math.max(...rates);
  return min<max?{min,max}:{min,max:min+10};
}
function renderSearchPriceRange(){
  const el=document.getElementById('priceMax');
  if(!el)return;
  const{min,max}=getSearchPriceRange();
  const prevMax=+el.max||max;
  const prevVal=+el.value||prevMax;
  const wasAtMax=prevVal>=prevMax; // slider dosud na maximu = "bez omezení", posuň s novým maximem
  el.min=min;el.max=max;el.step=10;
  el.value=wasAtMax?max:Math.min(Math.max(prevVal,min),max);
  const lbl=document.getElementById('priceMaxVal');
  if(lbl)lbl.textContent=el.value+' Kč';
}
/* Pečovatelky (s certifikátem) vs. pomocnice (bez certifikátu, jen služby bez odborné péče) */
const HELPER_SERVICES=['pomoc','nakupy','spolecnost','lekar'];
function isHelper(c){return !!c&&c.cert===false;}
let searchKind='care';
function setSearchKind(k){
  searchKind=k==='helper'?'helper':'care';
  if(searchKind==='helper'&&activeFilter&&!HELPER_SERVICES.includes(activeFilter))activeFilter='';
  const h=document.querySelector('#view-search .page-head h1');if(h)h.textContent=searchKind==='helper'?'Hledat pomoc nablízku':'Hledat pečující';
  const sub=document.querySelector('#view-search .page-head p');if(sub)sub.textContent=searchKind==='helper'?'Pomoc nablízku: lidé s ověřenou totožností – pomoc v domácnosti, nákupy, společnost a doprovod k lékaři.':'Najděte ověřené pečující ve svém okolí.';
  CARE_COMPARE_IDS.length=0;if(typeof renderCareCompareBar==='function')renderCareCompareBar();
  renderFilters();renderCare();
}
function renderKindTabs(){
  [['kindTabCare','care'],['kindTabHelper','helper']].forEach(([id,k])=>{const el=document.getElementById(id);if(!el)return;el.classList.toggle('on',searchKind===k);el.setAttribute('aria-selected',searchKind===k?'true':'false');});
}
function renderFilters(){
  renderSearchPriceRange();renderKindTabs();
  const all=[{id:'',name:'Vše'},...SERVICES.filter(s=>searchKind!=='helper'||HELPER_SERVICES.includes(s.id))];
  document.getElementById('servFilters').innerHTML=all.map(s=>
    `<button class="fbtn ${activeFilter===s.id?'on':''}" onclick="setFilter('${s.id}')">${s.name}</button>`).join('');
  const favWrap=document.getElementById('favOnlyWrap');
  if(favWrap){
    const showFav=auth.loggedIn&&auth.role==='family';
    favWrap.hidden=!showFav;
    if(!showFav){const cb=document.getElementById('favOnly');if(cb)cb.checked=false;}
  }
}
function setFilter(id){activeFilter=id;renderFilters();renderCare();}
function filterByService(id){activeFilter=id;searchKind='care';go('search');setSearchKind('care');}

/* ---------- OBLÍBENÉ PEČOVATELKY (rodina) ---------- */
function isFavorite(id){return FAVORITES.includes(Number(id));}
/* srdíčko pro kartu/profil — jen pro přihlášenou rodinu */
function favHeartHTML(id,cls){
  if(!(auth.loggedIn&&auth.role==='family'))return '';
  const on=isFavorite(id);
  const idAttr=(cls&&cls.indexOf('fav-heart-lg')>=0)?' id="profileFavBtn"':'';
  return `<button type="button"${idAttr} class="fav-heart${on?' on':''} ${cls||''}" aria-label="${on?'Odebrat z oblíbených':'Přidat do oblíbených'}" title="${on?'Odebrat z oblíbených':'Přidat do oblíbených'}" onclick="event.stopPropagation();toggleFavorite(${id})">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="${on?'currentColor':'none'}"><path d="M12 20s-6.5-4.2-9-8.2C1.2 8.9 2.3 5.5 5.5 5.5c1.9 0 3.2 1.1 4 2.3.8-1.2 2.1-2.3 4-2.3 3.2 0 4.3 3.4 2.5 6.3-2.5 4-9 8.2-9 8.2Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>
  </button>`;
}
function toggleFavorite(id){
  id=Number(id);
  if(!(auth.loggedIn&&auth.role==='family')){toast('Pro uložení oblíbených se prosím přihlaste.');go('login');return;}
  const on=isFavorite(id);
  if(on)FAVORITES=FAVORITES.filter(x=>x!==id);else FAVORITES.push(id);
  // překresli tam, kde se srdíčka zobrazují
  if(activeView()==='search')renderCare();
  if(state.profileKind==='caregiver'&&state.caregiverId===id){const el=document.getElementById('profileFavBtn');if(el)el.outerHTML=favHeartHTML(id,'fav-heart-lg');}
  if(activeView()==='fam-dash')renderFamilyDash();
  apiSync(on?api('/favorites/'+id,{method:'DELETE'}):api('/favorites',{method:'POST',body:{caregiverId:id}}));
  toast(on?'Odebráno z oblíbených.':'Přidáno do oblíbených.','success');
}
/* ---------- FILTR DOSTUPNOSTI (konkrétní datum/čas) ---------- */
let availabilityFilterIds=null; // null = filtr neaktivní, jinak Set povolených id pečovatelek
function toggleAvailabilityFilter(){
  const on=!!(document.getElementById('availFilterOn')||{}).checked;
  const row=document.getElementById('availFilterRow');
  if(row)row.hidden=!on;
  if(on){
    const dateEl=document.getElementById('availDate');
    if(dateEl){dateEl.min=todayISO();if(!dateEl.value)dateEl.value=todayISO();}
    applyAvailabilityFilter();
  }else{
    availabilityFilterIds=null;
    renderCare();
  }
}
async function applyAvailabilityFilter(){
  const date=document.getElementById('availDate').value;
  const time=document.getElementById('availTime').value;
  const hours=document.getElementById('availHours').value;
  if(!date||!time){availabilityFilterIds=null;renderCare();return;}
  try{
    const r=await api('/caregivers/availability?date='+encodeURIComponent(date)+'&time='+encodeURIComponent(time)+'&hours='+encodeURIComponent(hours));
    availabilityFilterIds=new Set(r.ids||[]);
  }catch(e){availabilityFilterIds=new Set();toast('Dostupnost se nepodařilo ověřit.','declined');}
  renderCare();
}
function renderCare(){
  const q=(document.getElementById('q').value||'').toLowerCase();
  const locRaw=(document.getElementById('loc').value||'').trim();
  const priceMax=+((document.getElementById('priceMax')||{}).value||999);
  const sortBy=(document.getElementById('sortBy')||{}).value||'rec';
  const distanceMode=!!searchLocCoords&&Object.keys(searchDistances).length>0;
  const favOnly=!!(document.getElementById('favOnly')&&document.getElementById('favOnly').checked);
  let list=CAREGIVERS.filter(c=>{
    if(!c.verified||c.suspended||!hasPerm(c,'publishServices'))return false; // rodiny vidí jen ověřené, aktivní a zveřejněné pečovatelky
    if(isHelper(c)!==(searchKind==='helper'))return false; // přepínač Pečovatelky / Pomocnice
    if(favOnly&&!isFavorite(c.id))return false;
    if(availabilityFilterIds&&!availabilityFilterIds.has(c.id))return false;
    const matchF=!activeFilter||c.services.includes(activeFilter);
    // v režimu vzdálenosti (vybraná lokalita se souřadnicemi) nefiltrujeme podle přesného textu lokality — řadíme podle skutečné vzdálenosti
    const matchL=!locRaw||distanceMode||locNorm(c.loc).includes(locNorm(locRaw));
    const matchQ=!q||c.name.toLowerCase().includes(q)||c.loc.toLowerCase().includes(q)||
      c.services.some(s=>sName(s).toLowerCase().includes(q));
    return matchF&&matchL&&matchQ&&c.rate<=priceMax;
  });
  // v režimu vzdálenosti pečovatelka "mimo dojezd" (skutečná vzdálenost přesahuje její vlastní dojezdovou vzdálenost)
  // nemizí z výsledků, ale vždy skončí až za těmi v dojezdu — nezávisle na zvoleném řazení
  const outOfRange=c=>distanceMode&&searchDistances[c.id]!=null&&c.radius!=null&&searchDistances[c.id]>c.radius;
  const sorters={'price-asc':(a,b)=>a.rate-b.rate,'price-desc':(a,b)=>b.rate-a.rate,
    'rating':(a,b)=>b.rating-a.rating,'exp':(a,b)=>b.exp-a.exp,
    'distance':(a,b)=>{
      const da=searchDistances[a.id],db=searchDistances[b.id];
      if(da==null&&db==null)return 0;
      if(da==null)return 1;
      if(db==null)return -1;
      return da-db;
    }};
  if(sorters[sortBy])list.sort(sorters[sortBy]);
  // pečovatelky s oprávněním "přednostní zobrazení" mají vyšší zobrazení v doporučeném řazení
  if(!sorters[sortBy])list.sort((a,b)=>(hasPerm(b,'priorityRanking')?1:0)-(hasPerm(a,'priorityRanking')?1:0));
  if(distanceMode)list.sort((a,b)=>(outOfRange(a)?1:0)-(outOfRange(b)?1:0));
  const cnt=document.getElementById('careCount');
  if(cnt){const n=list.length;cnt.textContent=n+' '+(searchKind==='helper'?(n===1?'nabídka':(n>=2&&n<=4?'nabídky':'nabídek')):(n===1?'pečující':(n>=2&&n<=4?'pečující':'pečujících')));}
  const g=document.getElementById('careGrid');
  if(!list.length){
    const emptyMsg=favOnly?'Zatím nemáte žádné oblíbené pečující. Přidejte si je srdíčkem na jejich kartě.'
      :(availabilityFilterIds?'V tomto termínu nemá nikdo volno. Zkuste jiný den nebo čas.':(searchKind==='helper'?'Zatím tu není nikdo z Pomoci nablízku, kdo by odpovídal filtru. Zkuste pečující – nabízejí i pomoc v domácnosti a nákupy.':'Filtru nikdo neodpovídá.'));
    g.innerHTML=`<div style="grid-column:1/-1;text-align:center;padding:50px;color:var(--muted)">${emptyMsg}</div>`;return;
  }
  g.innerHTML=list.map(c=>{
    const oor=outOfRange(c);
    const matchScore=CARE_MATCH_SCORES[c.id];
    const compared=CARE_COMPARE_IDS.includes(c.id);
    return `
    <div class="care-card zv-card ${hasPerm(c,'highlightedProfile')?'is-premium':''} ${oor?'is-out-of-range':''}" onclick="openProfile(${c.id})">
      <div class="zv-card-photo">
        ${c.photo?`<img src="${esc(c.photo)}" alt="" loading="lazy" decoding="async">`:`<span class="zv-card-init" aria-hidden="true">${esc(c.init||'')}</span>`}
        ${hasPerm(c,'highlightedProfile')?`<span class="prem-ribbon">${diamondSVG(13)}PREMIUM</span>`:''}
        ${favHeartHTML(c.id,'fav-heart-card')}
        ${matchScore?`<span class="care-match-badge">${matchScore}% shoda</span>`:''}
      </div>
      <div class="care-top">
        <div style="flex:1">
          <div class="care-name">${esc(dispName(c))}</div>
          <div class="care-loc"><svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M12 21s-7-4.5-7-11a7 7 0 1 1 14 0c0 6.5-7 11-7 11Z" stroke="#7A736A" stroke-width="1.6"/><circle cx="12" cy="10" r="2.2" stroke="#7A736A" stroke-width="1.6"/></svg>${esc(c.loc)}${distanceMode&&searchDistances[c.id]!=null?` · ${searchDistances[c.id]} km`:''}</div>
          <div class="care-meta"><span class="stars">${starFillSVG()}</span><b style="color:var(--navy-900)">${c.rating}</b><span>(${c.reviews}) · ${c.exp} let praxe</span></div>
        </div>
      </div>
      <div class="care-tags">
        ${cgBadges(c)}
        ${availabilityFilterIds&&availabilityFilterIds.has(c.id)?'<span class="chip chip-live">Volná ve zvoleném termínu</span>':''}
        ${oor?`<span class="chip chip-warn">Mimo dojezd (do ${c.radius} km)</span>`:''}
        ${c.services.map(s=>`<span class="chip">${sName(s)}</span>`).join('')}
        ${c.kmPrice>0?`<span class="chip">${carSVG()} ${c.kmPrice} Kč/km</span>`:''}
      </div>
      <div class="care-foot">
        <div class="price">${priceShort(c)}</div>
        <div class="care-card-actions">
          <button class="btn btn-ghost care-compare-toggle ${compared?'on':''}" type="button" onclick="event.stopPropagation();toggleCareCompare(${c.id})">${compared?'Vybráno':'Porovnat'}</button>
          <button class="btn btn-gold" style="padding:9px 16px" onclick="event.stopPropagation();openProfile(${c.id})">Zobrazit profil</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

/* ---------- CHYTRÉ DOPORUČENÍ A POROVNÁNÍ ---------- */
function openCareMatcher(){
  const modal=document.getElementById('careMatcherModal');if(!modal)return;
  const service=document.getElementById('matchService');
  service.innerHTML='<option value="">Na druhu péče nezáleží</option>'+SERVICES.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
  service.value=SERVICES.some(s=>s.id===activeFilter)?activeFilter:'';
  // rozbalovačka je vlastní (enhanceSelect) a vznikla dřív, než jsme doplnili možnosti — překresli ji
  if(service._ddRefresh)service._ddRefresh();
  document.getElementById('matchLocation').value=(document.getElementById('loc')||{}).value||'';
  document.getElementById('matchBudget').value=(document.getElementById('priceMax')||{}).value||getSearchPriceRange().max;
  document.getElementById('careMatcherResults').hidden=true;
  modal.classList.add('open');document.body.style.overflow='hidden';
}
function closeCareMatcher(){const m=document.getElementById('careMatcherModal');if(m)m.classList.remove('open');document.body.style.overflow='';}
function runCareMatcher(event){
  if(event)event.preventDefault();
  const service=document.getElementById('matchService').value;
  const location=locNorm(document.getElementById('matchLocation').value||'');
  const budget=Math.max(0,Number(document.getElementById('matchBudget').value)||0);
  const minExp=Math.max(0,Number(document.getElementById('matchExperience').value)||0);
  const candidates=CAREGIVERS.filter(c=>c.verified&&!c.suspended&&hasPerm(c,'publishServices')).map(c=>{
    let score=20;
    if(service)score+=c.services.includes(service)?32:0;else score+=20;
    if(location)score+=locNorm(c.loc).includes(location)?20:0;else score+=12;
    if(budget)score+=c.rate<=budget?14:Math.max(0,14-Math.ceil((c.rate-budget)/20));else score+=8;
    if(minExp)score+=c.exp>=minExp?10:Math.max(0,c.exp/minExp*8);else score+=5;
    score+=Math.min(9,Math.round((Number(c.rating)||0)*1.8));
    if(isFavorite(c.id))score+=3;
    return{c,score:Math.min(99,Math.round(score))};
  }).sort((a,b)=>b.score-a.score||b.c.rating-a.c.rating).slice(0,3);
  CARE_MATCH_SCORES={};candidates.forEach(x=>{CARE_MATCH_SCORES[x.c.id]=x.score;});
  const out=document.getElementById('careMatcherResults');out.hidden=false;
  out.innerHTML=`<div class="care-match-result-head"><b>Nejlepší shody</b><span>Výsledek je orientační podle údajů v profilech.</span></div>${candidates.length?candidates.map(({c,score})=>`<button type="button" class="care-match-result" onclick="closeCareMatcher();openProfile(${c.id})">${avaHtml(c.init,c.photo)}<span><b>${esc(c.name)}</b><small>${esc(c.loc)} · ${c.exp} let praxe · ${c.rate} Kč/hod</small></span><strong>${score}%</strong></button>`).join(''):'<div class="empty">Nenašli jsme vhodný profil. Zkuste upravit požadavky.</div>'}`;
  renderCare();return false;
}
function toggleCareCompare(id){
  id=Number(id);const i=CARE_COMPARE_IDS.indexOf(id);
  if(i>=0)CARE_COMPARE_IDS.splice(i,1);
  else if(CARE_COMPARE_IDS.length>=3){toast('Porovnat lze nejvýše tři profily.','info');return;}
  else CARE_COMPARE_IDS.push(id);
  renderCareCompareBar();renderCare();
}
function renderCareCompareBar(){
  const bar=document.getElementById('careCompareBar');if(!bar)return;
  const rows=CARE_COMPARE_IDS.map(id=>cg(id)).filter(Boolean);bar.hidden=!rows.length;
  if(!rows.length){bar.innerHTML='';return;}
  bar.innerHTML=`<div class="care-compare-selected"><b>Porovnání (${rows.length}/3)</b>${rows.map(c=>`<span>${avaHtml(c.init,c.photo,'width:30px;height:30px;font-size:10px')}${esc(c.name)}<button type="button" aria-label="Odebrat ${esc(c.name)}" onclick="toggleCareCompare(${c.id})">×</button></span>`).join('')}</div><button class="btn btn-gold" type="button" onclick="openCareCompare()" ${rows.length<2?'disabled':''}>Porovnat profily</button>`;
}
function openCareCompare(){
  const rows=CARE_COMPARE_IDS.map(id=>cg(id)).filter(Boolean);if(rows.length<2){toast('Vyberte alespoň dva profily.','info');return;}
  const fields=[['Hodnocení',c=>`${c.rating} / 5 (${c.reviews})`],['Praxe',c=>`${c.exp} let`],['Lokalita',c=>esc(c.loc)],['Cena',c=>`${c.rate} Kč / hod`],['Dojezd',c=>c.radius?`${c.radius} km`:'neuvedeno'],['Jazyky',c=>(c.langs||[]).map(l=>esc(langName(l))).join(', ')],['Služby',c=>c.services.map(sName).join(', ')]];
  document.getElementById('careCompareContent').innerHTML=`<div class="care-compare-grid" style="--care-compare-cols:${rows.length}"><div></div>${rows.map(c=>`<div class="care-compare-person">${avaHtml(c.init,c.photo)}<b>${esc(c.name)}</b></div>`).join('')}${fields.map(([label,get])=>`<div class="care-compare-label">${label}</div>${rows.map(c=>`<div>${get(c)}</div>`).join('')}`).join('')}<div></div>${rows.map(c=>`<div><button class="btn btn-gold btn-block" onclick="closeCareCompare();openProfile(${c.id})">Zobrazit profil</button></div>`).join('')}</div>`;
  document.getElementById('careCompareModal').classList.add('open');document.body.style.overflow='hidden';
}
function closeCareCompare(){const m=document.getElementById('careCompareModal');if(m)m.classList.remove('open');document.body.style.overflow='';}

/* ---------- PROFILE ---------- */
async function openProfile(id,fromPop){
  if(!document.getElementById('profileGrid')&&isDeferredView('profile')){
    try{
      await ensureDeferredViewsLoaded();
    }catch(e){
      toast('Nepodařilo se načíst profil pečující osoby.','declined');
      return;
    }
  }
  state.caregiverId=id;const c=cg(id);
  const grid=document.getElementById('profileGrid');
  if(!c||!grid)return;
  state.profileToken=c.publicId||null;state.profileSlug=c.slug||null;state.profileKind='caregiver';
  if(!(auth.role==='caregiver'&&auth.email&&c.email&&auth.email.toLowerCase()===c.email.toLowerCase())){
    api('/caregivers/'+id+'/view',{method:'POST'}).catch(()=>{});
  }
  const revs=[...(cgReviews[id]||[]),...REVIEWS];
  const revCount=revs.length;
  grid.innerHTML=`
    <div class="pcard">
      <div class="phead">
        <div class="pava-wrap">${avaHtml(c.init,c.photo)}<span class="pava-dot" id="profileAvaDot" title="Online teď" hidden></span></div>
        <div>
          <h1>${esc(dispName(c))}</h1>
          <div class="pmeta">
            <span class="stars">${starsRow(5)} <b style="color:var(--navy-900)">${c.rating}</b> <span style="color:var(--muted)">(${c.reviews} hodnocení)</span></span>
          </div>
          <div class="presence profile-presence" id="profilePresence" hidden></div>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
            ${cgBadges(c)}
            ${c.cert?`<span class="chip">${capSVG()} Ověřené vzdělání</span>`:''}
            ${(c.langs||[]).map(l=>`<span class="chip plang">${speechSVG()} <span class="plang-full">${esc(langName(l))}</span><span class="plang-short">${esc(langAbbr(l))}</span></span>`).join('')}
          </div>
        </div>
        ${favHeartHTML(c.id,'fav-heart-lg')}
      </div>
      <div class="pchips">
        <div class="pchip"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 21s-7-4.5-7-11a7 7 0 1 1 14 0c0 6.5-7 11-7 11Z" stroke="#C9A233" stroke-width="1.6"/><circle cx="12" cy="10" r="2.2" stroke="#C9A233" stroke-width="1.6"/></svg>${esc(c.loc)} · dojezd do ${c.radius} km</div>
        <div class="pchip"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8" stroke="#C9A233" stroke-width="1.6"/><path d="M12 8v4l3 2" stroke="#C9A233" stroke-width="1.6" stroke-linecap="round"/></svg>${c.exp} let praxe</div>
        <div class="pchip"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5l-8-3Z" stroke="#C9A233" stroke-width="1.6"/></svg>Ověřené doklady</div>
        <div class="pchip"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M5 8h14v12H5V8ZM9 4h6v4H9V4Z" stroke="#C9A233" stroke-width="1.6"/></svg>Pojištěná péče</div>
      </div>
      <div class="pdiv"></div>
      <h3>O mně</h3>
      <p class="bio">${esc(c.bio)}</p>
      <div class="soc-links">
        <button type="button" class="soc-btn" onclick="openCaregiverSocial(${c.id},'facebook')" aria-label="Facebook" title="Facebook"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 8.5h2.3V5.6c-.4-.06-1.6-.16-3-.16-2.5 0-4.2 1.5-4.2 4.3V12H7.5v3.2H10V22h3.2v-6.8h2.6l.4-3.2h-3V9.4c0-.6.2-.9 1.1-.9Z" fill="currentColor"/></svg></button>
        <button type="button" class="soc-btn" onclick="openCaregiverSocial(${c.id},'instagram')" aria-label="Instagram" title="Instagram"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.8"/><circle cx="16.7" cy="7.3" r="1.15" fill="currentColor"/></svg></button>
      </div>
      <div class="pdiv"></div>
      <h3>Nabízené služby</h3>
      <div class="pservices" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px">
        ${c.services.map(s=>`<span class="chip gold">${sName(s)}</span>`).join('')}
      </div>
      <div class="pdiv"></div>
      <h3>Hodnocení (${revCount})</h3>
      ${revs.map(r=>reviewRowHTML(r,c)).join('')}
    </div>
    <div class="pcard book-aside">
      <h3 style="margin-bottom:4px">Objednat péči</h3>
      <p style="color:var(--muted);font-size:13.5px;margin-bottom:18px">Vyberte si termín a my zajistíme zbytek.</p>
      <div class="row"><span class="l">Cena</span><span class="r">${priceLabel(c)}</span></div>
      <div class="row"><span class="l">Doprava</span><span class="r">${kmLabel(c)}</span></div>
      <div class="row"><span class="l">Dojezd</span><span class="r">${esc(c.loc)} do ${c.radius} km</span></div>
      <div class="row" id="profileSlotRow" hidden><span class="l">Nejbližší volno</span><span class="r" id="profileSlotVal"></span></div>
      <div class="row" id="profileRespRow" hidden><span class="l">Reakce</span><span class="r" id="profileRespVal"></span></div>
      <div class="total-row"><span class="l">${c.priceType==='indiv'?'Cena':'Od'}</span><span class="big">${c.priceType==='indiv'?'Dohodou':priceShort(c).replace(/<b>|<\/b>/g,'')}</span></div>
      <button class="btn btn-gold btn-block" style="margin-top:18px" onclick="openBooking(${c.id})">Objednat službu</button>
      <button class="btn btn-ghost btn-block" style="margin-top:10px" onclick="openChat(${c.id},${jsq(c.name)},${jsq(c.init)},'caregiver')">Napsat zprávu</button>
    </div>`;
  go('profile',fromPop);
  startProfilePresence(id);
}

/* ---------- PRESENCE (online / naposledy aktivní) ---------- */
let profilePresenceTimer=null;
/* text „naposledy…" ze serverem spočítaného počtu sekund (odolné vůči hodinám klienta) */
function agoTextCz(sec){
  let s=Math.max(0,Math.floor(sec||0));
  if(s<60)return 'před chvílí';
  const m=Math.floor(s/60);if(m<60)return `před ${m} min`;
  const h=Math.floor(m/60);if(h<24)return `před ${h} h`;
  const d=Math.floor(h/24);if(d===1)return 'včera';
  if(d<30)return `před ${d} dny`;
  return 'před delší dobou';
}
function presenceAgo(p){return agoTextCz(p&&p.secondsAgo!=null?p.secondsAgo:0);}
/* pro admin přehledy: "naposledy online" rovnou z uloženého timestampu (last_seen), bez volání presence API */
function lastSeenText(iso){
  if(!iso)return '—';
  const sec=(Date.now()-Date.parse(iso))/1000;
  if(sec<120)return 'Právě teď';
  return agoTextCz(sec);
}
/* naplní element {.pres-dot,.pres-txt}; vrátí false, když stav neznáme */
function applyPresence(el,p){
  if(!el)return false;
  const dot=el.querySelector('.pres-dot'),txt=el.querySelector('.pres-txt');
  if(!p||(!p.online&&!p.lastSeen)){el.hidden=true;return false;}
  const online=!!p.online;
  el.classList.toggle('is-online',online);
  el.classList.toggle('is-offline',!online);
  if(dot){dot.classList.toggle('is-online',online);dot.classList.toggle('is-offline',!online);dot.setAttribute('aria-hidden','true');}
  if(txt)txt.textContent=online?'Online':('Naposledy aktivní '+presenceAgo(p));
  el.hidden=false;return true;
}
async function fetchCaregiverPresence(id){
  try{const r=await fetch('/api/presence/caregiver/'+encodeURIComponent(id),{credentials:'same-origin',cache:'no-store'});if(!r.ok)throw 0;return await r.json();}
  catch(e){return null;}
}
/* veřejný profil: lidský text místo přesného času + zelená tečka u fotky + jak rychle odpovídá */
const PROFILE_ACTIVITY_TXT={online:'Online teď',recent:'Aktivní před chvílí',today:'Aktivní dnes',yesterday:'Aktivní včera',week:'Aktivní tento týden'};
const PROFILE_RESPONSE_TXT={hour:'Obvykle odpovídá do hodiny',hours:'Obvykle odpovídá do pár hodin',day:'Obvykle odpovídá do 24 hodin'};
const PROFILE_RESPONSE_SHORT={hour:'do hodiny',hours:'do pár hodin',day:'do 24 hodin'};
function applyProfilePresence(p){
  const el=document.getElementById('profilePresence'),dot=document.getElementById('profileAvaDot');
  const act=p&&PROFILE_ACTIVITY_TXT[p.activity]?p.activity:null,resp=p&&PROFILE_RESPONSE_TXT[p.response]?p.response:null;
  if(dot){dot.hidden=act!=='online';}
  const rr=document.getElementById('profileRespRow'),rv=document.getElementById('profileRespVal');
  if(rr&&rv){rr.hidden=!resp;rv.textContent=resp?PROFILE_RESPONSE_SHORT[resp]:'';}
  if(!el)return;
  if(!act&&!resp){el.hidden=true;return;}
  const fresh=act==='online'||act==='recent';
  el.classList.toggle('is-online',fresh);el.classList.toggle('is-offline',!fresh);
  el.innerHTML=(act?`<span class="pres-item"><span class="pres-dot ${fresh?'is-online':'is-offline'}" aria-hidden="true"></span><span class="pres-txt">${PROFILE_ACTIVITY_TXT[act]}</span></span>`:'')
    +(resp?`<span class="pres-item pres-resp"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 5h16v11H9l-5 4V5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>${PROFILE_RESPONSE_TXT[resp]}</span>`:'');
  el.hidden=false;
}
async function refreshProfilePresence(id){
  if(state.caregiverId!==id||activeView()!=='profile')return;
  applyProfilePresence(await fetchCaregiverPresence(id));
}
/* nejbližší volný termín (server spočítá z rozvrhu, dovolených a potvrzených objednávek) */
async function loadProfileNextSlot(id){
  const row=document.getElementById('profileSlotRow'),val=document.getElementById('profileSlotVal');if(!row||!val)return;
  let d=null;try{const r=await fetch('/api/caregivers/'+encodeURIComponent(id)+'/next-slot',{credentials:'same-origin',cache:'no-store'});if(r.ok)d=await r.json();}catch(e){}
  if(state.caregiverId!==id||!d){row.hidden=true;return;}
  if(d.slot){
    const dt=new Date(d.slot.date+'T12:00:00'),today=todayISO(),tomorrow=new Date(Date.now()+864e5).toISOString().slice(0,10);
    const dayTxt=d.slot.date===today?'dnes':(d.slot.date===tomorrow?'zítra':dt.toLocaleDateString('cs-CZ',{weekday:'short',day:'numeric',month:'numeric'}));
    val.innerHTML=`<button type="button" class="zv-slot-btn" onclick="bookNextSlot(${Number(id)},'${d.slot.date}','${d.slot.time}')" title="Objednat na tento termín">${esc(dayTxt)} od ${esc(d.slot.time.replace(/^0/,''))}</button>`;
    row.hidden=false;
  }else if(d.byArrangement){val.textContent='domluvou';row.hidden=false;}
  else{val.textContent='v příštích 3 týdnech plno';row.hidden=false;}
}
/* klik na nejbližší volno → objednávka s předvyplněným datem a časem */
function bookNextSlot(id,date,time){
  openBooking(id);
  if(!auth.loggedIn)return;
  setTimeout(()=>{
    const de=document.getElementById('bkDate'),te=document.getElementById('bkTime');
    if(de){de.value=date;if(de._ddRefresh)de._ddRefresh();}
    if(te){te.value=time;if(te._ddRefresh)te._ddRefresh();}
    try{updateSummary();}catch(e){}
  },60);
}
function startProfilePresence(id){
  loadProfileNextSlot(id);
  if(profilePresenceTimer){clearInterval(profilePresenceTimer);profilePresenceTimer=null;}
  refreshProfilePresence(id);
  profilePresenceTimer=setInterval(()=>{
    if(activeView()!=='profile'||state.caregiverId!==id){clearInterval(profilePresenceTimer);profilePresenceTimer=null;return;}
    refreshProfilePresence(id);
  },60000);
}

/* --- heartbeat: dej serveru vědět, že jsem aktivní --- */
let presencePingTimer=null;
async function presencePing(){
  if(!auth.loggedIn)return;
  if(document.visibilityState&&document.visibilityState!=='visible')return;
  try{await api('/presence/ping',{method:'POST'});}catch(e){}
}
function initPresencePing(){
  presencePing();
  if(presencePingTimer)clearInterval(presencePingTimer);
  presencePingTimer=setInterval(presencePing,45000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')presencePing();});
}
/* průběžně obnovuj seznam konverzací (nepřečtené) i mimo chat */
let chatWatchTimer=null;
function initChatWatch(){
  if(chatWatchTimer)clearInterval(chatWatchTimer);
  if(auth.loggedIn)loadConversations();
  chatWatchTimer=setInterval(()=>{if(auth.loggedIn&&activeView()!=='chat')loadConversations();},20000);
}

/* --- presence protistran v chatu (uložená na objektu konverzace) --- */
let chatPresenceTimer=null;
let chatTyping={cid:null,on:false,_t:null};
async function fetchChatPresence(){
  const targets=CONVERSATIONS.filter(c=>c.id>0&&!c.readonly&&c.role!=='admin');
  if(!targets.length)return;
  try{
    const r=await api('/presence/chat',{method:'POST',body:{items:targets.map(c=>({name:c.name,role:c.role||'caregiver'}))}});
    const byKey={};(r.items||[]).forEach(p=>{byKey[(p.role||'')+'|'+(p.name||'')]=p;});
    targets.forEach(c=>{const p=byKey[(c.role||'caregiver')+'|'+c.name];if(p)c.presence=p;});
    applyChatPresenceToDom();
  }catch(e){}
}
function applyChatPresenceToDom(){
  document.querySelectorAll('#chatList .chat-li[data-cid]').forEach(btn=>{
    const dot=btn.querySelector('.chat-li-dot');if(!dot)return;
    const c=CONVERSATIONS.find(x=>String(x.id)===btn.dataset.cid);const p=c&&c.presence;
    if(p&&(p.online||p.lastSeen)){dot.hidden=false;dot.classList.toggle('is-online',!!p.online);dot.classList.toggle('is-offline',!p.online);}
    else dot.hidden=true;
  });
  const head=document.getElementById('chatHead'),st=document.getElementById('chatHeadState');
  if(head&&st&&head.dataset.presRead!=='1'){
    const dot=st.querySelector('.pres-dot'),txt=st.querySelector('.pres-txt');
    // „píše…" má přednost před presence
    if(chatTyping.on&&chatTyping.cid===activeChat){if(dot)dot.hidden=true;if(txt)txt.textContent='píše…';return;}
    const c=CONVERSATIONS.find(x=>String(x.id)===head.dataset.cid);const p=c&&c.presence;
    if(p&&(p.online||p.lastSeen)){
      if(dot){dot.hidden=false;dot.classList.toggle('is-online',!!p.online);dot.classList.toggle('is-offline',!p.online);}
      if(txt)txt.textContent=p.online?'Online':('Naposledy aktivní '+presenceAgo(p));
    }else{
      if(dot)dot.hidden=true;if(txt)txt.textContent='';
    }
  }
}
function startChatPresence(){
  fetchChatPresence();
  if(chatPresenceTimer)clearInterval(chatPresenceTimer);
  chatPresenceTimer=setInterval(()=>{
    if(activeView()!=='chat'){clearInterval(chatPresenceTimer);chatPresenceTimer=null;return;}
    fetchChatPresence();
  },60000);
}
/* --- realtime přes SSE (okamžité zprávy, psaní, živá presence) --- */
let es=null;
function sortConvs(a,b){if(a.id===-1)return -1;if(b.id===-1)return 1;return (Date.parse(b.lastAt||0)||0)-(Date.parse(a.lastAt||0)||0);}
function handleRealtime(msg){
  if(!msg||!msg.type)return;
  if(msg.type==='message'){
    const c=CONVERSATIONS.find(x=>x.id===msg.conversationId);
    if(!c){loadConversations();return;}
    if(!c.msgs.some(m=>m.id===msg.message.id))c.msgs.push(msg.message);
    c.last=msg.message.text;c.lastAt=msg.message.createdAt;
    if(activeChat===c.id&&activeView()==='chat'){c.unread=0;api('/conversations/'+c.id+'/read',{method:'POST'}).catch(()=>{});}
    else c.unread=(c.unread||0)+1;
    CONVERSATIONS.sort(sortConvs);
    if(activeView()==='chat')renderChat();else updateAuthUI();
    return;
  }
  if(msg.type==='new-request'){
    if(!CG_REQUESTS.some(r=>r.id===msg.request.id)){
      CG_REQUESTS.unshift(msg.request);
      toast(`Nová poptávka od <b>${esc(msg.request.fam)}</b>`,'success');
      if(activeView()==='cg-requests')renderCgRequests();
      else if(activeView()==='cg-dashboard')renderCgDashboard();
      updateAuthUI();
    }
    return;
  }
  if(msg.type==='typing'){
    if(msg.conversationId!==activeChat)return;
    chatTyping.cid=msg.conversationId;chatTyping.on=!!msg.on;
    clearTimeout(chatTyping._t);
    if(msg.on)chatTyping._t=setTimeout(()=>{chatTyping.on=false;applyChatPresenceToDom();},5000);
    applyChatPresenceToDom();
    return;
  }
  if(msg.type==='presence'){
    const c=CONVERSATIONS.find(x=>x.id===msg.conversationId);
    if(!c)return;
    c.presence={online:!!msg.online,lastSeen:msg.lastSeen||null,secondsAgo:msg.secondsAgo||0};
    if(activeView()==='chat')applyChatPresenceToDom();
    return;
  }
  if(msg.type==='message-edit'){
    const c=CONVERSATIONS.find(x=>x.id===msg.conversationId);if(!c)return;
    const m=c.msgs.find(x=>x.id===msg.messageId);if(m){m.text=msg.text;m.editedAt=msg.editedAt;}
    if(activeView()==='chat')renderChat();
    return;
  }
  if(msg.type==='message-delete'){
    const c=CONVERSATIONS.find(x=>x.id===msg.conversationId);if(!c)return;
    const m=c.msgs.find(x=>x.id===msg.messageId);if(m){m.deletedAt=new Date().toISOString();m.text='';m.image=null;m.reactions={};}
    if(activeView()==='chat')renderChat();
    return;
  }
  if(msg.type==='message-react'){
    const c=CONVERSATIONS.find(x=>x.id===msg.conversationId);if(!c)return;
    const m=c.msgs.find(x=>x.id===msg.messageId);if(m)m.reactions=msg.reactions;
    if(activeView()==='chat')renderChat();
    return;
  }
  if(msg.type==='read'){
    const c=CONVERSATIONS.find(x=>x.id===msg.conversationId);if(!c)return;
    c.otherReadAt=msg.readAt;
    if(activeView()==='chat')renderChat();
    return;
  }
  if(msg.type==='app-notification'){
    NOTIFICATIONS.unshift(msg.notification);
    unreadNotifCount+=1;
    renderNotifBadge();
    const panel=document.getElementById('notifPanel');
    if(panel&&!panel.hidden)renderNotifPanel();
    toast(esc(msg.notification.title));
    return;
  }
  if(msg.type==='conversation-block'){
    const c=CONVERSATIONS.find(x=>x.id===msg.conversationId);if(!c)return;
    c.blockedByMe=!!msg.blockedByMe;c.blockedByOther=!!msg.blockedByOther;
    if(activeView()==='chat')renderChat();
    return;
  }
  if(msg.type==='pin'){
    const c=CONVERSATIONS.find(x=>x.id===msg.conversationId);if(!c)return;
    const m=msg.messageId?c.msgs.find(x=>x.id===msg.messageId):null;
    c.pinnedMessage=m?{id:m.id,me:m.me,text:m.text,image:m.image}:null;
    if(activeView()==='chat')renderChat();
    return;
  }
  if(msg.type==='term-update'){
    const c=CONVERSATIONS.find(x=>x.id===msg.conversationId);if(!c)return;
    const m=c.msgs.find(x=>x.id===msg.messageId);if(m)m.term=msg.term;
    if(activeView()==='chat')renderChat();
    if(msg.term&&msg.term.status==='accepted'){bootstrap().then(()=>{updateAuthUI();renderCare();});}
    return;
  }
}
/* ---------- recenze: řádek + odpověď pečovatelky ---------- */
function reviewRowHTML(r,c){
  const isMine=!!(auth.role==='caregiver'&&auth.email&&c.email&&auth.email.toLowerCase()===c.email.toLowerCase());
  let extra='';
  if(r.reply){
    extra=`<div class="rev-reply"><b>Odpověď pečující osoby</b><p>${esc(r.reply)}</p>${isMine?`<button type="button" class="lnk" onclick="deleteReviewReply(${r.id})">Smazat odpověď</button>`:''}</div>`;
  }else if(isMine&&r.id){
    extra=`<button type="button" class="btn btn-ghost btn-sm" style="margin-top:8px" onclick="openReviewReplyBox(${r.id})">Odpovědět</button>
      <div class="rev-reply-form" id="revReplyForm${r.id}" hidden>
        <textarea class="inp" id="revReplyInput${r.id}" maxlength="1000" placeholder="Napište odpověď na tuto recenzi…"></textarea>
        <div style="display:flex;gap:8px;margin-top:8px">
          <button type="button" class="btn btn-gold btn-sm" onclick="submitReviewReply(${r.id})">Odeslat odpověď</button>
          <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('revReplyForm${r.id}').hidden=true">Zrušit</button>
        </div>
      </div>`;
  }
  const mineBlock=(r.mine&&r.id)?`
    <div style="display:flex;gap:14px;margin-top:8px">
      <button type="button" class="lnk" onclick="openReviewEditBox(${r.id})">Upravit</button>
      <button type="button" class="lnk" onclick="deleteMyReview(${r.id})">Smazat</button>
    </div>
    <div class="rev-reply-form" id="revEditForm${r.id}" hidden>
      <select class="inp" id="revEditStars${r.id}" style="max-width:110px">${[5,4,3,2,1].map(n=>`<option value="${n}" ${n===r.stars?'selected':''}>${n} ★</option>`).join('')}</select>
      <textarea class="inp" id="revEditText${r.id}" maxlength="2000" style="margin-top:8px">${esc(r.text)}</textarea>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button type="button" class="btn btn-gold btn-sm" onclick="submitReviewEdit(${r.id})">Uložit</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('revEditForm${r.id}').hidden=true">Zrušit</button>
      </div>
    </div>`:'';
  const reportBlock=(auth.loggedIn&&r.id&&!r.mine)?`<button type="button" class="lnk" style="margin-top:8px" onclick="openReportReview(${r.id},'review')">Nahlásit</button>`:'';
  return `<div class="rev"><div class="ava">${esc(r.init)}</div><div><div class="rb">${esc(r.name)} <span class="stars" style="font-size:12px">${starsRow(r.stars,12)}</span></div><div class="rt">${esc(r.text)}</div>${extra}${mineBlock}${reportBlock}</div></div>`;
}
function openReviewEditBox(id){
  const box=document.getElementById('revEditForm'+id);if(!box)return;
  box.hidden=!box.hidden;
  if(!box.hidden){const inp=document.getElementById('revEditText'+id);if(inp)setTimeout(()=>inp.focus(),30);}
}
function submitReviewEdit(id){
  const stars=Number(document.getElementById('revEditStars'+id).value);
  const text=(document.getElementById('revEditText'+id).value||'').trim();
  if(text.length<3){toast('Recenze je příliš krátká.','declined');return;}
  apiSync(api('/reviews/'+id,{method:'PATCH',body:{stars,text}}).then(()=>{
    Object.keys(cgReviews).forEach(cid=>{
      const rev=(cgReviews[cid]||[]).find(x=>x.id===id);
      if(rev){rev.stars=stars;rev.text=text;}
    });
    toast('Recenze byla upravena.','success');
    if(state.profileKind==='caregiver'&&state.caregiverId!=null)openProfile(state.caregiverId);
  }));
}
function deleteMyReview(id){
  askConfirm({title:'Smazat recenzi?',icon:trashSVG(),danger:true,
    message:'Vaše recenze bude trvale odstraněna.',confirmLabel:'Smazat',onConfirm:()=>{
      apiSync(api('/reviews/'+id,{method:'DELETE'}).then(()=>{
        Object.keys(cgReviews).forEach(cid=>{cgReviews[cid]=(cgReviews[cid]||[]).filter(x=>x.id!==id);});
        toast('Recenze byla smazána.');
        if(state.profileKind==='caregiver'&&state.caregiverId!=null)openProfile(state.caregiverId);
      }));
    }});
}
function openReviewReplyBox(id){
  const box=document.getElementById('revReplyForm'+id);if(!box)return;
  box.hidden=!box.hidden;
  if(!box.hidden){const inp=document.getElementById('revReplyInput'+id);if(inp)setTimeout(()=>inp.focus(),30);}
}
function submitReviewReply(id){
  const inp=document.getElementById('revReplyInput'+id);
  const text=(inp&&inp.value||'').trim();
  if(!text){toast('Napište prosím text odpovědi.','declined');return;}
  apiSync(api('/reviews/'+id+'/reply',{method:'POST',body:{reply:text}}).then(r=>{
    const cid=state.caregiverId;
    const list=cgReviews[cid]||[];
    const rev=list.find(x=>x.id===id);
    if(rev){rev.reply=r.reply;rev.replyAt=r.replyAt;}
    toast('Odpověď byla zveřejněna.','success');
    if(state.profileKind==='caregiver')openProfile(cid);
  }).catch(e=>{toast('Odpověď se nepodařilo uložit: '+(e.message||''),'declined');}));
}
function deleteReviewReply(id){
  askConfirm({title:'Smazat odpověď?',icon:trashSVG(),message:'Vaše odpověď na tuto recenzi bude odstraněna.',confirmLabel:'Smazat',danger:true,onConfirm:()=>{
    apiSync(api('/reviews/'+id+'/reply',{method:'DELETE'}).then(()=>{
      const cid=state.caregiverId;
      const list=cgReviews[cid]||[];
      const rev=list.find(x=>x.id===id);
      if(rev){rev.reply=null;rev.replyAt=null;}
      toast('Odpověď byla smazána.');
      if(state.profileKind==='caregiver')openProfile(cid);
    }).catch(e=>{toast('Smazání se nepodařilo: '+(e.message||''),'declined');}));
  }});
}
function initRealtime(){
  if(!auth.loggedIn){teardownRealtime();return;}
  if(es)return;
  try{es=new EventSource('/api/stream');}catch(e){es=null;return;}
  es.onmessage=ev=>{try{handleRealtime(JSON.parse(ev.data));}catch(e){}};
}
function teardownRealtime(){if(es){try{es.close();}catch(e){}es=null;}}
/* odeslání indikátoru „píše…" (throttle) */
let _typingLastSent=0,_typingOffTimer=null;
function sendTyping(on){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);
  if(!c||!(c.id>0)||c.readonly)return;
  api('/conversations/'+c.id+'/typing',{method:'POST',body:{on:!!on}}).catch(()=>{});
}
function onChatTypingInput(){
  const now=Date.now();
  if(now-_typingLastSent>2000){_typingLastSent=now;sendTyping(true);}
  clearTimeout(_typingOffTimer);
  _typingOffTimer=setTimeout(()=>{_typingLastSent=0;sendTyping(false);},3000);
}

/* otevři veřejný profil podle náhodného tokenu (#u-<token>) — pečovatelka i rodina */
async function openProfileByToken(token,fromPop){
  token=String(token||'').replace(/[^A-Za-z0-9]/g,'');
  if(!token){go('search');return;}
  // pečovatelku, kterou už máme načtenou, otevři rovnou (bez dotazu na server)
  const local=CAREGIVERS.find(x=>x.publicId===token);
  if(local){return openProfile(local.id,fromPop);}
  let data;
  try{
    const r=await fetch('/api/u/'+encodeURIComponent(token),{credentials:'same-origin'});
    if(!r.ok)throw 0;
    data=await r.json();
  }catch(e){toast('Profil nenalezen.','declined');go('search');return;}
  if(data.kind==='caregiver'&&cg(data.id))return openProfile(data.id,fromPop);
  if(data.kind==='account'&&data.profile)return renderPublicAccount(data.profile,token,fromPop);
  toast('Profil nenalezen.','declined');go('search');
}

/* přihlášený uživatel otevře svůj vlastní veřejný profil */
function openMyPublicProfile(){
  try{closeAccountMenu();}catch(e){}
  if(auth.publicId)openProfileByToken(auth.publicId);
  else toast('Veřejný profil zatím není k dispozici.','declined');
}

/* minimální veřejná vizitka účtu (rodina): jméno, foto, role, člen od */
async function renderPublicAccount(p,token,fromPop){
  if(!document.getElementById('profileGrid')&&isDeferredView('profile')){
    try{await ensureDeferredViewsLoaded();}catch(e){toast('Nepodařilo se načíst profil.','declined');return;}
  }
  const grid=document.getElementById('profileGrid');
  if(!grid)return;
  state.caregiverId=null;state.profileToken=token;state.profileSlug=null;state.profileKind='account';
  const roleLabel=p.role==='caregiver'?'Pečující':'Rodina';
  const since=p.memberSince?('Člen od '+String(p.memberSince).slice(0,4)):'';
  grid.innerHTML=`
    <div class="pcard">
      <div class="phead">
        ${avaHtml(p.init||initials(p.name),p.photo)}
        <div>
          <h1>${esc(p.name||'Uživatel')}</h1>
          <div class="pmeta" style="margin-top:12px">
            <span class="chip gold">${roleLabel}</span>
            ${since?`<span class="chip">${esc(since)}</span>`:''}
            ${p.reviewsCount?`<span class="chip">${starFillSVG(13)} ${p.rating} (${p.reviewsCount} hodnocení)</span>`:''}
          </div>
        </div>
      </div>
      ${p.role==='family'?`<div class="pchips" style="margin-top:18px">
        <div class="pchip"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M8 2v4M16 2v4M4 9h16M4 5h16v15H4z" stroke="#C9A233" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>${p.ordersCount} dokončených objednávek</div>
        ${p.email?`<div class="pchip">${envelopeSVG()} ${esc(p.email)}</div>`:''}
        ${p.phone?`<div class="pchip">${phoneSVG(18)} ${esc(p.phone)}</div>`:''}
      </div>`:''}
      ${(p.reviews&&p.reviews.length)?`<div class="pdiv"></div>
        <h3>Hodnocení (${p.reviews.length})</h3>
        ${p.reviews.map(r=>familyReviewRowHTML(r)).join('')}`:''}
      ${(auth.loggedIn&&p.email&&((p.role==='family'&&auth.role==='caregiver')||(p.role==='caregiver'&&auth.role==='family')))?`<div class="pdiv"></div>
        <button class="btn btn-gold" onclick="openChat(null,${jsq(p.name)},${jsq(p.init||initials(p.name))},${jsq(p.role)},${jsq(p.email)})">Napsat zprávu</button>`:''}
    </div>`;
  go('profile',fromPop);
}

function familyReviewRowHTML(r){
  const mineBlock=(r.mine&&r.id)?`
    <div style="display:flex;gap:14px;margin-top:8px">
      <button type="button" class="lnk" onclick="openFamilyReviewEditBox(${r.id})">Upravit</button>
      <button type="button" class="lnk" onclick="deleteMyFamilyReview(${r.id})">Smazat</button>
    </div>
    <div class="rev-reply-form" id="famRevEditForm${r.id}" hidden>
      <select class="inp" id="famRevEditStars${r.id}" style="max-width:110px">${[5,4,3,2,1].map(n=>`<option value="${n}" ${n===r.stars?'selected':''}>${n} ★</option>`).join('')}</select>
      <textarea class="inp" id="famRevEditText${r.id}" maxlength="2000" style="margin-top:8px">${esc(r.text)}</textarea>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button type="button" class="btn btn-gold btn-sm" onclick="submitFamilyReviewEdit(${r.id})">Uložit</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('famRevEditForm${r.id}').hidden=true">Zrušit</button>
      </div>
    </div>`:'';
  const reportBlock=(auth.loggedIn&&r.id&&!r.mine)?`<button type="button" class="lnk" style="margin-top:8px" onclick="openReportReview(${r.id},'family_review')">Nahlásit</button>`:'';
  return `<div class="rev"><div class="ava">${esc(initials(r.caregiverName||'?'))}</div><div><div class="rb">${esc(r.caregiverName||'Pečující')} <span class="stars" style="font-size:12px">${starsRow(r.stars,12)}</span></div><div class="rt">${esc(r.text)}</div>${mineBlock}${reportBlock}</div></div>`;
}
function openFamilyReviewEditBox(id){
  const box=document.getElementById('famRevEditForm'+id);if(!box)return;
  box.hidden=!box.hidden;
  if(!box.hidden){const inp=document.getElementById('famRevEditText'+id);if(inp)setTimeout(()=>inp.focus(),30);}
}
function submitFamilyReviewEdit(id){
  const stars=Number(document.getElementById('famRevEditStars'+id).value);
  const text=(document.getElementById('famRevEditText'+id).value||'').trim();
  if(text.length<3){toast('Recenze je příliš krátká.','declined');return;}
  apiSync(api('/family-reviews/'+id,{method:'PATCH',body:{stars,text}}).then(()=>{
    toast('Recenze byla upravena.','success');
    if(state.profileKind==='account'&&state.profileToken)openProfileByToken(state.profileToken);
  }));
}
function deleteMyFamilyReview(id){
  askConfirm({title:'Smazat recenzi?',icon:trashSVG(),danger:true,
    message:'Vaše recenze bude trvale odstraněna.',confirmLabel:'Smazat',onConfirm:()=>{
      apiSync(api('/family-reviews/'+id,{method:'DELETE'}).then(()=>{
        toast('Recenze byla smazána.');
        if(state.profileKind==='account'&&state.profileToken)openProfileByToken(state.profileToken);
      }));
    }});
}
function openReportReview(id,reviewType){
  if(!auth.loggedIn){toast('Pro nahlášení se prosím přihlaste.');go('login');return;}
  askConfirm({title:'Nahlásit recenzi',icon:warnSVG(),
    message:'Popište stručně, proč je tato recenze nevhodná. Uvidí to jen tým ZENVORIA.',
    input:{label:'Důvod nahlášení',placeholder:'Např. recenze je urážlivá nebo zjevně nepravdivá…'},
    confirmLabel:'Nahlásit',onConfirm:(reason)=>{
      reason=(reason||'').trim();
      if(reason.length<5){toast('Popište prosím stručně důvod nahlášení.','declined');return;}
      apiSync(api('/reports',{method:'POST',body:{reviewType,targetId:id,reason}}).then(()=>{
        toast('Nahlášení bylo odesláno. Děkujeme.','success');
      }));
    }});
}
/* ---------- BOOKING ---------- */
let pendingBookingId=null;
let rebookDraft=null;
/* po přihlášení/registraci dokonči odloženou objednávku; vrací true, pokud něco čekalo */
function resumePendingBooking(){
  if(pendingBookingId==null||!auth.loggedIn||auth.role!=='family')return false;
  const id=pendingBookingId;pendingBookingId=null;
  toast('Hotovo! Teď můžete dokončit objednávku.');
  openBooking(id);
  return true;
}
function openBooking(id){
  if(!auth.loggedIn){
    pendingBookingId=id;
    toast('Pro objednání služby se prosím přihlaste.');
    go('login');
    return;
  }
  // nová objednávka pro (možná) jinou pečovatelku — vynuť čerstvý výběr místo dřívějšího zbytku
  if(state.caregiverId!==id){state.bkServices=null;state.bkHours=null;state.bkFreshDate=true;}
  state.caregiverId=id;
  go('booking');
}
function rebookOrder(oid,recurring){
  const o=ORDERS.find(x=>Number(x.oid)===Number(oid));if(!o)return;
  const c=cg(o.cid);if(!c){toast('Profil pečující osoby už není dostupný.','declined');return;}
  const services=String(o.service||'').split(',').filter(s=>c.services.includes(s));
  state.bkServices=services.length?services:[c.services[0]];state.bkHours=Number(o.hours)||4;state.bkFreshDate=true;
  rebookDraft={cid:o.cid,addr:o.addr,note:o.note,km:o.km,recurring:!!recurring};
  openBooking(o.cid);
}
/* vykreslí formulář objednávky pro state.caregiverId — volá se jak z openBooking(), tak z routeru go(),
   ať se stránka správně obnoví i při návratu tlačítkem zpět nebo refreshi na #booking */
let bkAddrGeo=null;
function renderBookingForm(){
  const c=cg(state.caregiverId);
  if(!c)return;
  bindAddressPicker('bkAddr','bkAddrMap',{onResolved(item){bkAddrGeo={lat:item.lat,lng:item.lng,postal_code:item.postal_code};}});
  if(!state.bkServices||!state.bkServices.length)state.bkServices=[c.services[0]];
  if(!state.bkHours)state.bkHours=4;
  renderBookingServiceOpts(c);
  document.getElementById('bkHours').innerHTML=[2,4,6,8].map(h=>
    `<div class="opt ${h===state.bkHours?'on':''}" onclick="pickHours(${h})">${h} hodin</div>`).join('');
  const dateEl=document.getElementById('bkDate');
  dateEl.min=todayISO();
  if(!dateEl.value||state.bkFreshDate){dateEl.value=todayISO();document.getElementById('bkKm').value=0;state.bkFreshDate=false;}
  if(rebookDraft&&Number(rebookDraft.cid)===Number(c.id)){
    const draft=rebookDraft;rebookDraft=null;
    const addr=document.getElementById('bkAddr'),note=document.getElementById('bkNote'),km=document.getElementById('bkKm');
    if(addr)addr.value=draft.addr||'';if(note)note.value=draft.note||'';if(km)km.value=draft.km||0;
    const recurring=document.getElementById('bkRecurring');if(recurring)recurring.checked=!!draft.recurring;
    toggleBkRecurring();
  }
  if(dateEl._ddRefresh)dateEl._ddRefresh();
  // pole vzdálenosti jen když pečovatel účtuje dopravu
  const kmWrap=document.getElementById('bkKmWrap');
  if(kmWrap)kmWrap.style.display=(c.kmPrice&&c.kmPrice>0)?'':'none';
  updateSummary();
}
/* více služeb v jedné objednávce lze vybrat najednou (klik = zapnout/vypnout), aspoň jedna musí zůstat vybraná */
function renderBookingServiceOpts(c){
  document.getElementById('bkServices').innerHTML=c.services.map(s=>
    `<div class="opt ${state.bkServices.includes(s)?'on':''}" onclick="pickService('${s}')">${sName(s)}</div>`).join('');
}
function pickService(s){
  const i=state.bkServices.indexOf(s);
  if(i>=0){
    if(state.bkServices.length===1){toast('Vyberte alespoň jednu službu.','declined');return;}
    state.bkServices.splice(i,1);
  }else state.bkServices.push(s);
  renderBookingServiceOpts(cg(state.caregiverId));
  updateSummary();
}
function pickHours(h){state.bkHours=h;
  document.querySelectorAll('#bkHours .opt').forEach(o=>o.classList.toggle('on',o.textContent===h+' hodin'));updateSummary();}
function toggleBkRecurring(){
  const wrap=document.getElementById('bkRecurringWrap');
  const cb=document.getElementById('bkRecurring');
  if(wrap)wrap.hidden=!(cb&&cb.checked);
  updateSummary();
}
function updateSummary(){
  const c=cg(state.caregiverId);const sub=c.rate*state.bkHours;
  const km=Math.max(0,+(document.getElementById('bkKm')||{}).value||0);
  const transport=(c.kmPrice&&c.kmPrice>0)?km*c.kmPrice:0;
  const isRecurring=!!(document.getElementById('bkRecurring')&&document.getElementById('bkRecurring').checked);
  const occurrences=isRecurring?Number((document.getElementById('bkOccurrences')||{}).value)||8:1;
  const total=(sub+transport)*occurrences;
  const d=document.getElementById('bkDate').value;const t=document.getElementById('bkTime').value;
  const dateStr=d?new Date(d).toLocaleDateString('cs-CZ',{day:'numeric',month:'long',year:'numeric'}):'—';
  const recNote=document.getElementById('bkRecurringNote');
  if(recNote)recNote.textContent=`Vytvoří se ${occurrences} samostatných objednávek — pečující musí každou zvlášť potvrdit. Termíny, kde má obsazeno nebo blokováno, se přeskočí.`;
  document.getElementById('summaryCard').innerHTML=`
    <h3>Souhrn objednávky</h3>
    <div style="display:flex;gap:12px;align-items:center;margin-bottom:16px">
      ${avaHtml(c.init,c.photo,'width:46px;height:46px;font-size:16px')}
      <div><div style="font-family:'Marcellus',serif;font-size:16px;color:#fff">${esc(c.name)}</div>
      <div style="font-size:12.5px;color:#A2B0A6">${esc(c.loc)} · ${starFillSVG(11)} ${c.rating}</div></div>
    </div>
    <div class="row"><span class="l">Služba</span><span class="r">${state.bkServices.map(sName).join(', ')}</span></div>
    <div class="row"><span class="l">${isRecurring?'První termín':'Datum'}</span><span class="r">${dateStr}</span></div>
    <div class="row"><span class="l">Čas</span><span class="r">${t} (${state.bkHours} h)</span></div>
    ${isRecurring?`<div class="row"><span class="l">Opakování</span><span class="r">${occurrences}× každý týden</span></div>`:''}
    <div class="row"><span class="l">Péče${isRecurring?' (za termín)':''}</span><span class="r">${sub.toLocaleString('cs-CZ')} Kč (${c.rate} Kč/hod)</span></div>
    ${transport>0?`<div class="row"><span class="l">Doprava${isRecurring?' (za termín)':''}</span><span class="r">${transport.toLocaleString('cs-CZ')} Kč (${km} km × ${c.kmPrice} Kč)</span></div>`:''}
    <div class="grand"><span class="l" style="font-size:15px;color:#fff">Celkem${isRecurring?' (za všechny termíny)':''}</span><span class="big">${total.toLocaleString('cs-CZ')} Kč</span></div>
    <button class="btn btn-gold btn-block" style="margin-top:22px" onclick="confirmBooking()">${isRecurring?'Potvrdit opakovanou objednávku':'Potvrdit objednávku'}</button>
    <p style="font-size:11.5px;color:#8E9A8F;text-align:center;margin-top:12px">Péči platíte přímo pečující osobě, způsobem, na kterém se domluvíte.</p>`;
}
let bookingInFlight=false;
function confirmBooking(){
  if(bookingInFlight)return;
  const c=cg(state.caregiverId);
  const date=document.getElementById('bkDate').value;
  const time=document.getElementById('bkTime').value;
  const addr=document.getElementById('bkAddr').value.trim();
  if(!date){toast('Vyberte prosím datum péče.');document.getElementById('bkDate').focus();return;}
  if(date<todayISO()){toast('Datum nemůže být v minulosti.');document.getElementById('bkDate').focus();return;}
  if(!time){toast('Vyberte prosím čas.');document.getElementById('bkTime').focus();return;}
  if(addr.length<5){toast('Zadejte prosím platnou adresu.');document.getElementById('bkAddr').focus();return;}
  const note=document.getElementById('bkNote').value.trim();
  const hours=state.bkHours;
  const km=Math.max(0,+document.getElementById('bkKm').value||0);
  if(!auth.loggedIn){toast('Pro objednávku se prosím přihlaste.');go('login');return;}
  const serviceCsv=state.bkServices.join(',');
  const isRecurring=!!(document.getElementById('bkRecurring')&&document.getElementById('bkRecurring').checked);
  const occurrences=isRecurring?Number((document.getElementById('bkOccurrences')||{}).value)||8:null;
  const btn=document.querySelector('#summaryCard .btn-gold');
  bookingInFlight=true;
  const origLabel=btn?btn.textContent:'';
  if(btn){btn.disabled=true;btn.textContent='Odesílám…';}
  const geo=bkAddrGeo||{};
  if(isRecurring){
    api('/recurring-bookings',{method:'POST',body:{cid:c.id,service:serviceCsv,hours,date,time,addr,note,km,lat:geo.lat,lng:geo.lng,postal_code:geo.postal_code,occurrences}})
      .then(r=>{
        r.created.forEach(o=>{ORDERS.unshift(o);orderSeq=Math.max(orderSeq,o.oid);});
        const skippedNote=r.skipped.length?` (${r.skipped.length} termínů se nepodařilo vytvořit — pečující je má obsazené)`:'';
        toast(`Vytvořeno ${r.created.length} objednávek u <b>${esc(c.name)}</b>${skippedNote}`,'success');
        setTimeout(()=>go('bookings'),900);
      })
      .catch(e=>{
        toastApiError(e,'Opakovanou objednávku se nepodařilo odeslat.');
        bookingInFlight=false;
        if(btn){btn.disabled=false;btn.textContent=origLabel;}
      });
    return;
  }
  api('/orders',{method:'POST',body:{cid:c.id,service:serviceCsv,hours,date,time,addr,note,km,lat:geo.lat,lng:geo.lng,postal_code:geo.postal_code}})
    .then(r=>{const o=r.order;
      ORDERS.unshift({oid:o.oid,cid:c.id,service:serviceCsv,hours,date,time,addr,note,km,status:'pending'});
      orderSeq=Math.max(orderSeq,o.oid);
      toast(`Objednávka u <b>${esc(c.name)}</b> odeslána — čeká na potvrzení`,'success');
      setTimeout(()=>go('bookings'),900);
    })
    .catch(e=>{
      toastApiError(e,'Objednávku se nepodařilo odeslat.');
      bookingInFlight=false;
      if(btn){btn.disabled=false;btn.textContent=origLabel;}
    });
}

/* ---------- DATE HELPER ---------- */
function todayISO(){
  const d=new Date();const m=String(d.getMonth()+1).padStart(2,'0');const day=String(d.getDate()).padStart(2,'0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/* ---------- AUTH ---------- */
let regRole='family';
const auth={loggedIn:false,name:'',titul:'',phone:null,email:'',role:'family',photo:null,publicId:null,emailVerified:true};
const DEFERRED_VIEW_IDS=new Set([
  'profile','booking','bookings',
  'cg-dashboard','cg-requests','cg-calendar','cg-profile','cg-verify','cg-stats',
  'chat',
  'order-detail','login','forgot','reset-password','change-email','register',
  'fam-dash','care-journal','admin-dash','admin-verify','admin-caregivers','admin-users','admin-orders','admin-audit','admin-broadcast','admin-plans','admin-social','admin-chats','admin-stats','admin-services','admin-education','admin-articles','admin-payments','admin-invoices','admin-reports','admin-trust','admin-helpchat',
  'pricing','settings'
]);
let deferredViewsLoaded=false;
let deferredViewsPromise=null;
let resetPwToken='';
let resetPwTokenValid=true;
let changeEmailToken='';
let changeEmailTokenValid=true;
let changeEmailCurrent='';
let changeEmailPending='';
const PASSWORD_HINT='Heslo musí mít alespoň 8 znaků a obsahovat malé písmeno, velké písmeno a číslo.';
const isEmail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((v||'').trim());
/* předvolba se vybírá zvlášť, ale prohlížeč často doplní číslo i s ní („+420 +420 777…“) → zdvojenou zahodí; stejné pravidlo má server (cleanPhone) */
function cleanPhone(v){
  let p=String(v||'').trim();
  for(let i=0;i<3;i++)p=p.replace(/^(?:\+|00)\d{2,3}\s*(?=(?:\+|00)\d{2,3})/,'');
  p=p.replace(/^\+42[01]\s*(42[01])(?=(?:\s*\d){9}$)/,'+$1 ').replace(/^00(?=\d{2})/,'+');
  return p.replace(/\s+/g,' ').trim();
}
const isPhone=v=>/^[0-9+\s/]+$/.test((v||'').trim())&&(v||'').replace(/[^0-9]/g,'').length>=9;
const isStrongPassword=v=>{const s=String(v||'');return s.length>=8&&/[a-z]/.test(s)&&/[A-Z]/.test(s)&&/\d/.test(s);};

document.addEventListener('wheel',e=>{
  const open=e.target&&e.target.closest&&e.target.closest('.modal.open');
  if(!open||e.target.closest('.modal-card'))return;
  e.preventDefault();
  /* okno, které se posouvá celé (velké admin detaily) — kolečko nad tmavým okrajem posouvá okno */
  if(open.scrollHeight>open.clientHeight+1)open.scrollTop+=e.deltaMode===1?e.deltaY*40:e.deltaY;
},{passive:false});
document.addEventListener('touchmove',e=>{
  const open=e.target&&e.target.closest&&e.target.closest('.modal.open');
  if(open&&!e.target.closest('.modal-card'))e.preventDefault();
},{passive:false});

function isDeferredView(v){return DEFERRED_VIEW_IDS.has(String(v||''));}
async function ensureDeferredViewsLoaded(){
  if(deferredViewsLoaded)return true;
  if(deferredViewsPromise)return deferredViewsPromise;
  const host=document.getElementById('deferredViews');
  if(!host)return false;
  deferredViewsPromise=fetch('/deferred-views.html',{credentials:'same-origin'})
    .then(async(res)=>{
      if(!res.ok)throw new Error('Nepodařilo se načíst další část aplikace.');
      const html=await res.text();
      host.innerHTML=html;
      deferredViewsLoaded=true;
      document.querySelectorAll('#deferredViews select').forEach(enhanceSelect);
      document.querySelectorAll('#deferredViews input[type=date]').forEach(enhanceDateInput);
      document.querySelectorAll('#deferredViews input[type=time]').forEach(enhanceTimeInput);
      initLocationAutocomplete();
      initReveal();
      return true;
    })
    .catch((e)=>{
      deferredViewsPromise=null;
      throw e;
    });
  return deferredViewsPromise;
}

function pickRole(role){
  regRole=role;
  const hint=document.getElementById('regCgHint');if(hint)hint.hidden=role!=='caregiver';
  ['family','caregiver'].forEach(r=>{
    const el=document.getElementById('role-'+r);
    if(!el)return;
    el.classList.toggle('on',r===role);
    el.setAttribute('aria-checked',r===role?'true':'false');
  });
}
function togglePw(btn,id){
  const inp=document.getElementById(id);const show=inp.type==='password';
  inp.type=show?'text':'password';
  btn.setAttribute('aria-label',show?'Skrýt heslo':'Zobrazit heslo');
}
function setFieldError(fieldId,bad){document.getElementById(fieldId).classList.toggle('invalid',bad);}
function esc(v){
  return String(v==null?'':v)
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;')
    .replace(/'/g,'&#39;');
}
/* JS řetězec bezpečný uvnitř dvojitých uvozovek atributu (onclick="…") —
   JSON.stringify dá "…" a esc je změní na &quot;, prohlížeč je dekóduje zpět */
function jsq(v){return esc(JSON.stringify(String(v==null?'':v)));}
function initials(name){
  const p=name.trim().split(/\s+/);
  return ((p[0]?.[0]||'')+(p[1]?.[0]||'')).toUpperCase()||'Z';
}
/* zobrazované jméno s titulem před jménem (titul se nepočítá do iniciál ani do oslovení) */
function dispName(o){
  if(!o)return'';
  const t=String(o.titul||'').trim();
  return t?`${t} ${o.name||''}`.trim():(o.name||'');
}
/* avatar: foto, nebo iniciály (velikost řeší kontextové CSS) */
function avaHtml(init,photo,extra){
  extra=extra||'';
  return photo
    ? `<div class="ava"${extra?` style="${extra}"`:''}><img src="${esc(photo)}" alt="" loading="lazy" decoding="async"></div>`
    : `<div class="ava"${extra?` style="${extra}"`:''}>${init}</div>`;
}
/* profilová fotka uživatele podle e-mailu (z uživatelů nebo z karty pečovatelky) */
function userPhotoByEmail(email){
  if(!email)return null;
  const u=(typeof USERS!=='undefined'&&USERS||[]).find(x=>x.email===email);
  if(u&&u.photo)return u.photo;
  const c=(typeof CAREGIVERS!=='undefined'&&CAREGIVERS||[]).find(x=>x.email===email);
  return (c&&c.photo)||null;
}
/* zoom=false: fotka se po kliknutí nezvětší (např. v tlačítku účtu, kde má klik otevřít menu) */
function setAva(el,photo,init,zoom=true){
  if(!el)return;
  el.style.backgroundImage='';el.style.color='';
  if(photo){el.innerHTML=zoom?`<img src="${esc(photo)}" alt="" loading="lazy" decoding="async" style="cursor:zoom-in" onclick="openImgLightbox(${jsq(photo)})">`:`<img src="${esc(photo)}" alt="" decoding="async">`;}
  else{el.textContent=init;}
}
/* propíše profilovou fotku pečovatelky do seznamu (Jana = id 1) */
/* propíše fotku PŘIHLÁŠENÉ pečovatelky do její vlastní karty (ne cizí, ne u hosta) */
function syncCgPhotoToList(){
  if(auth.role!=='caregiver'||!auth.email)return;
  const me=CAREGIVERS.find(x=>x.email===auth.email);
  if(me&&cgProfile.photo)me.photo=cgProfile.photo;
}

/* ---- session ---- */
function loginAs(name,email,role,photo,publicId,emailVerified,titul){
  auth.loggedIn=true;auth.name=name;auth.email=email;auth.role=role||'family';
  if(titul!==undefined)auth.titul=titul||'';
  if(photo!==undefined)auth.photo=photo||null;
  if(publicId!==undefined)auth.publicId=publicId||null;
  if(emailVerified!==undefined)auth.emailVerified=!!emailVerified;
  updateAuthUI();
  renderEmailVerifyBanner();
  try{presencePing();}catch(e){}
  try{loadConversations();}catch(e){}
  try{initRealtime();}catch(e){}
}
async function logout(){
  await unbindPushOnLogout();
  try{await api('/auth/logout',{method:'POST'});}catch(e){}
  await clearVerifyDraft();emailVerifyPrompted=false;
  auth.loggedIn=false;auth.name='';auth.titul='';auth.email='';auth.role='family';auth.publicId=null;auth.emailVerified=true;
  teardownRealtime();CONVERSATIONS=[];
  closeAccountMenu();
  await apiSync(bootstrap());
  updateAuthUI();renderCare();renderEmailVerifyBanner();
  toast('Byli jste odhlášeni.');
  go('home');
}

/* ---------- NASTAVENÍ ---------- */
async function forceLogout(reason){
  auth.loggedIn=false;auth.name='';auth.titul='';auth.email='';auth.role='family';auth.photo=null;auth.publicId=null;
  teardownRealtime();CONVERSATIONS=[];
  closeAccountMenu();
  await apiSync(bootstrap());
  updateAuthUI();renderCare();
  if(reason)toast(reason,'declined');
  go('home');
}
let appSettings={email:true,requests:true,chat:true,reminders:true,careDigest:true};
function renderSettings(){
  ['email','requests','chat','reminders','careDigest'].forEach(k=>{
    const el=document.getElementById('nt'+k.charAt(0).toUpperCase()+k.slice(1));
    if(el)el.checked=k==='careDigest'?appSettings[k]!==false:!!appSettings[k];
  });
  const cdRow=document.getElementById('careDigestRow');if(cdRow)cdRow.hidden=!(auth.loggedIn&&auth.role==='family');
  const name=auth.loggedIn?auth.name:'Host';
  document.getElementById('setName').textContent=auth.loggedIn?dispName(auth):name;
  document.getElementById('setEmail').textContent=auth.loggedIn?auth.email:'—';
  document.getElementById('setRole').textContent=auth.role==='caregiver'?'Účet pro pečující':(auth.role==='admin'?'Správce systému':'Účet rodiny');
  const setNameInput=document.getElementById('setNameInput');if(setNameInput)setNameInput.value=auth.loggedIn?auth.name:'';
  const setTitulInput=document.getElementById('setTitulInput');if(setTitulInput)setTitulInput.value=auth.loggedIn?(auth.titul||''):'';
  lockVerifiedNameFields(setNameInput,setTitulInput);
  const setPhoneInput=document.getElementById('setPhoneInput');if(setPhoneInput)setPhoneInput.value=auth.loggedIn?(auth.phone||''):'';
  const photo=auth.photo||(auth.role==='caregiver'?cgProfile.photo:null);
  setAva(document.getElementById('setAva'),photo,initials(name));
  const rm=document.getElementById('setPhotoRemove');if(rm)rm.style.display=photo?'':'none';
  renderPushSettings();
  renderMfaCard();
}
/* nahrání/odebrání profilovky uživatele (Nastavení) — uloží se k uživateli a propíše do avatarů */
function onUserPhoto(e){
  const file=e.target.files&&e.target.files[0];if(!file)return;
  if(!file.type.startsWith('image/')){toast('Vyberte prosím obrázek.','declined');return;}
  const reader=new FileReader();
  reader.onload=function(){
    const img=new Image();
    img.onload=function(){
      const max=400;let w=img.width,h=img.height;
      if(w>h){if(w>max){h=Math.round(h*max/w);w=max;}}else{if(h>max){w=Math.round(w*max/h);h=max;}}
      const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h);
      const data=canvasPhoto(c,.85);
      auth.photo=data;
      if(auth.role==='caregiver'){cgProfile.photo=data;const me=CAREGIVERS.find(x=>x.email===auth.email);if(me){me.photo=data;apiSync(api('/caregivers/'+me.id,{method:'PATCH',body:{photo:data}}));}syncCgPhotoToList();}
      apiSync(api('/users/me/photo',{method:'PATCH',body:{photo:data}}));
      updateAuthUI();renderSettings();renderCare();
      toast('Profilová fotka nahrána','success');
    };
    img.src=reader.result;
  };
  reader.readAsDataURL(file);
}
function removeUserPhoto(){
  auth.photo=null;
  const inp=document.getElementById('setPhotoInput');if(inp)inp.value='';
  if(auth.role==='caregiver'){cgProfile.photo=null;const me=CAREGIVERS.find(x=>x.email===auth.email);if(me){me.photo=null;apiSync(api('/caregivers/'+me.id,{method:'PATCH',body:{photo:null}}));}syncCgPhotoToList();}
  apiSync(api('/users/me/photo',{method:'PATCH',body:{photo:null}}));
  updateAuthUI();renderSettings();renderCare();
  toast('Profilová fotka odebrána');
}
function toggleSetting(key,el){appSettings[key]=el.checked;if(auth.loggedIn)apiSync(api('/users/me/settings',{method:'PATCH',body:{settings:appSettings}}));toast('Nastavení uloženo');}
/* vlastní jméno a titul (Nastavení → Účet) — funguje pro rodinu, pečovatelku i správce */
async function saveAccountName(){
  const nameEl=document.getElementById('setNameInput'),titulEl=document.getElementById('setTitulInput'),phoneEl=document.getElementById('setPhoneInput'),errEl=document.getElementById('setNameErr');
  const name=(nameEl.value||'').trim();
  const titul=(titulEl.value||'').trim().slice(0,20);
  const phone=(phoneEl&&phoneEl.value||'').trim().slice(0,30);
  if(errEl)errEl.textContent='';
  if(!name){if(errEl)errEl.textContent='Zadejte jméno a příjmení.';nameEl.focus();return;}
  if(phone&&!isPhone(phone)){if(errEl)errEl.textContent='Zadejte platné telefonní číslo.';phoneEl.focus();return;}
  try{
    await api('/users/me/profile',{method:'PATCH',body:{name,titul,phone}});
    loginAs(name,auth.email,auth.role,undefined,undefined,undefined,titul);
    auth.phone=phone||null;
    if(auth.role==='caregiver'){
      cgProfile.name=name;cgProfile.titul=titul;
      const me=CAREGIVERS.find(x=>x.email===auth.email);
      if(me){me.name=name;me.titul=titul||null;}
      renderCare();
    }
    renderSettings();
    toast('Údaje byly uloženy.','success');
  }catch(err){
    if(errEl)errEl.textContent=err.message||'Uložení se nezdařilo.';
    toast(''+(err.message||'Uložení se nezdařilo.'),'declined');
  }
}
async function changePassword(e){
  e.preventDefault();
  const cur=document.getElementById('pwCurrent'),nw=document.getElementById('pwNew'),cf=document.getElementById('pwConfirm');
  const err=document.getElementById('pwErr');err.textContent='';
  if(!cur.value){err.textContent='Zadejte současné heslo.';cur.focus();return false;}
  if(nw.value.length<6){err.textContent='Nové heslo musí mít alespoň 6 znaků.';nw.focus();return false;}
  if(nw.value!==cf.value){err.textContent='Hesla se neshodují.';cf.focus();return false;}
  try{
    await api('/auth/change-password',{method:'POST',body:{current:cur.value,next:nw.value}});
    cur.value=nw.value=cf.value='';
    toast('Heslo bylo změněno');
  }catch(e2){err.textContent=e2.message||'Změna hesla se nezdařila.';}
  return false;
}
async function requestEmailChange(){
  const err=document.getElementById('emailChangeReqErr');
  if(err)err.textContent='';
  try{
    await api('/auth/change-email/request',{method:'POST'});
    toast('Poslali jsme potvrzovací odkaz na původní e-mail.');
  }catch(e){
    if(err)err.textContent=e.message||'Nepodařilo se odeslat potvrzovací e-mail.';
  }
}
function resetChangeEmail(keepToken){
  const stepNew=document.getElementById('changeEmailStepNew');
  const stepCode=document.getElementById('changeEmailStepCode');
  const done=document.getElementById('changeEmailDone');
  const invalid=document.getElementById('changeEmailInvalid');
  if(stepNew)stepNew.style.display='';
  if(stepCode)stepCode.style.display='none';
  if(done)done.style.display='none';
  if(invalid)invalid.style.display='none';
  document.getElementById('changeEmailNewErr').textContent='';
  document.getElementById('changeEmailCodeErr').textContent='';
  document.getElementById('changeEmailNew').value='';
  document.getElementById('changeEmailCode').value='';
  document.getElementById('changeEmailCurrent').textContent='-';
  document.getElementById('changeEmailTarget').textContent='-';
  document.getElementById('changeEmailDoneValue').textContent='';
  changeEmailTokenValid=true;
  changeEmailCurrent='';
  changeEmailPending='';
  if(!keepToken)changeEmailToken='';
}
async function submitChangeEmailNew(e,resend){
  if(e&&e.preventDefault)e.preventDefault();
  const err=document.getElementById('changeEmailNewErr');
  err.textContent='';
  document.getElementById('changeEmailCodeErr').textContent='';
  if(!changeEmailToken||!changeEmailTokenValid){
    err.textContent='Odkaz pro změnu e-mailu už není platný.';
    return false;
  }
  const input=document.getElementById('changeEmailNew');
  const newEmail=((input.value)||changeEmailPending||'').trim().toLowerCase();
  if(!isEmail(newEmail)){
    err.textContent='Zadejte platný e-mail.';
    input.focus();
    return false;
  }
  try{
    await api('/auth/change-email/send-code',{method:'POST',body:{token:changeEmailToken,newEmail}});
    changeEmailPending=newEmail;
    document.getElementById('changeEmailTarget').textContent=newEmail;
    document.getElementById('changeEmailStepNew').style.display='none';
    document.getElementById('changeEmailStepCode').style.display='';
    toast(resend?'Poslali jsme nový ověřovací kód.':'Poslali jsme ověřovací kód na nový e-mail.',null,envelopeSVG());
  }catch(e2){
    err.textContent=e2.message||'Kód se nepodařilo odeslat.';
    if(e2&&['invalid','expired','used'].includes(e2.reason||'')){
      changeEmailTokenValid=false;
      document.getElementById('changeEmailStepNew').style.display='none';
      document.getElementById('changeEmailStepCode').style.display='none';
      document.getElementById('changeEmailInvalid').style.display='block';
      document.getElementById('changeEmailInvalidText').textContent=e2.message||'Požádejte prosím o nový odkaz pro změnu e-mailu.';
    }
  }
  return false;
}
async function submitChangeEmailCode(){
  const err=document.getElementById('changeEmailCodeErr');
  err.textContent='';
  const code=document.getElementById('changeEmailCode').value.trim();
  if(!/^\d{6}$/.test(code)){
    err.textContent='Zadejte 6místný ověřovací kód.';
    document.getElementById('changeEmailCode').focus();
    return false;
  }
  try{
    const r=await api('/auth/change-email/confirm',{method:'POST',body:{token:changeEmailToken,code}});
    auth.email=(r&&r.user&&r.user.email)||changeEmailPending;
    document.getElementById('changeEmailDoneValue').textContent=auth.email;
    document.getElementById('changeEmailStepNew').style.display='none';
    document.getElementById('changeEmailStepCode').style.display='none';
    document.getElementById('changeEmailDone').style.display='block';
    changeEmailToken='';
    updateAuthUI();
    renderSettings();
    toast('E-mail byl změněn.');
  }catch(e){
    err.textContent=e.message||'Ověření nového e-mailu se nezdařilo.';
    if(e&&['invalid','expired','used'].includes(e.reason||'')){
      changeEmailTokenValid=false;
      document.getElementById('changeEmailStepNew').style.display='none';
      document.getElementById('changeEmailStepCode').style.display='none';
      document.getElementById('changeEmailDone').style.display='none';
      document.getElementById('changeEmailInvalid').style.display='block';
      document.getElementById('changeEmailInvalidText').textContent=e.message||'Požádejte prosím o nový odkaz pro změnu e-mailu.';
    }
  }
  return false;
}
function exportData(){
  try{
    const data=localStorage.getItem(LS_KEY)||'{}';
    const blob=new Blob([data],{type:'application/json'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);a.download='zenvoria-data.json';
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    toast('Data byla exportována');
  }catch(e){toast('Export se nezdařil');}
}
function deleteAccount(){
  askConfirm({title:'Smazat účet?',icon:trashSVG(),
    message:'Tím se trvale smaže váš účet a všechna související data. Akce je nevratná.',
    confirmLabel:'Smazat účet',danger:true,onConfirm:async()=>{
      try{
        await api('/users/me',{method:'DELETE'});
      }catch(e){
        toast('Účet se nepodařilo smazat: '+e.message,'declined');
        return;
      }
      try{localStorage.removeItem(LS_KEY);localStorage.removeItem('zv_auth');}catch(e){}
      auth.loggedIn=false;auth.name='';auth.titul='';auth.email='';auth.role='family';auth.photo=null;auth.publicId=null;
      teardownRealtime();CONVERSATIONS=[];
      await apiSync(bootstrap());
      updateAuthUI();renderCare();
      go('home');
      toast('Účet byl smazán.');
    }});
}
const NAV_GUEST=[
  {v:'home',label:'Domů',fn:"go('home')"},
  {v:'search',label:'Hledat péči',fn:"go('search')"},
  {v:'howto',label:'Jak to funguje',fn:"go('howto')"},
  {v:'guide',label:'Průvodce péčí',fn:"openGuideHome()"},
  {v:'pricing',label:'Ceník',fn:"go('pricing')"}
];
const NAV_CAREGIVER=[
  {v:'cg-dashboard',label:'Přehled',fn:"go('cg-dashboard')"},
  {v:'cg-requests',label:'Poptávky',fn:"go('cg-requests')"},
  {v:'cg-calendar',label:'Kalendář',fn:"go('cg-calendar')"},
  {v:'cg-verify',label:'Ověření',fn:"go('cg-verify')"},
  {v:'cg-profile',label:'Můj profil',fn:"go('cg-profile')"},
  {v:'guide',label:'Průvodce péčí',fn:"openGuideHome()"}
];
/* horní navigace admina drží jen denní provozní položky — zbytek (Pečovatelky, Rodiny, Tarify,
   Správa služeb, Statistiky, Audit logy, Sociální sítě, Kontaktní údaje, Platby, AI chat, hromadné
   Zprávy) je v rozbalovací nabídce u jména (viz amLinks níže), ať se nepřetéká */
const NAV_ADMIN=[
  {v:'admin-dash',label:'Přehled',fn:"go('admin-dash')"},
  {v:'admin-verify',label:'Žádosti o ověření',fn:"go('admin-verify')"},
  {v:'admin-orders',label:'Objednávky',fn:"go('admin-orders')"},
  {v:'admin-chats',label:'Konverzace',fn:"go('admin-chats')"},
  {v:'guide',label:'Průvodce péčí',fn:"openGuideHome()"}
];
const NAV_FAMILY=[
  {v:'fam-dash',label:'Přehled',fn:"go('fam-dash')"},
  {v:'search',label:'Hledat péči',fn:"go('search')"},
  {v:'bookings',label:'Moje objednávky',fn:"go('bookings')"},
  {v:'care-journal',label:'Deník péče',fn:"go('care-journal')"},
  {v:'chat',label:'Zprávy',fn:"go('chat')"},
  {v:'guide',label:'Průvodce péčí',fn:"openGuideHome()"}
];
/* kam přesměrovat po přihlášení / kliknutí na logo */
function landingView(){
  return auth.role==='caregiver'?'cg-dashboard':(auth.role==='admin'?'admin-dash':'fam-dash');
}
function goHome(){
  if(auth.loggedIn)go(landingView());
  else go('home');
}
/* počet čekajících žádostí o ověření */
function pendingVerCount(){return VERIFICATIONS.filter(v=>v.status==='submitted').length;}
function renderNav(){
  const isCg=auth.loggedIn&&auth.role==='caregiver';
  const isAdmin=auth.loggedIn&&auth.role==='admin';
  const navset=isAdmin?NAV_ADMIN:(isCg?NAV_CAREGIVER:(auth.loggedIn?NAV_FAMILY:NAV_GUEST));
  const html=navset.map(l=>{
    let badge='';
    if(l.v==='cg-requests'&&CG_REQUESTS.length)badge=`<span class="nav-badge">${CG_REQUESTS.length}</span>`;
    else if(l.v==='chat'&&chatUnread())badge=`<span class="nav-badge">${chatUnread()}</span>`;
    else if(l.v==='cg-verify'&&cgStatus()!=='verified')badge=`<span class="nav-badge">!</span>`;
    else if(l.v==='admin-verify'&&pendingVerCount())badge=`<span class="nav-badge">${pendingVerCount()}</span>`;
    return `<a data-v="${l.v}" role="button" tabindex="0" onclick="navProgress(this,()=>{${l.fn}})">${l.label}${badge}</a>`;
  }).join('');
  document.getElementById('navlinks').innerHTML=html;
  document.getElementById('mmLinks').innerHTML=html;
  // přihlášená rodina má „Hledat péči“ přímo v menu — zlaté tlačítko navíc by lištu přeplnilo
  document.getElementById('navCta').hidden=isCg||isAdmin||auth.loggedIn;
  const dot=document.getElementById('notifDot');
  if(dot){
    /* odznak na tlačítku účtu — počet věcí, které čekají (zprávy, poptávky, ověření) */
    const cu=chatUnread(),rq=isCg?CG_REQUESTS.length:0,pv=isAdmin?pendingVerCount():0,n=cu+rq+pv;
    const why=[cu?`Nepřečtené zprávy: ${cu}`:'',rq?`Nové poptávky: ${rq}`:'',pv?`Čekající ověření: ${pv}`:''].filter(Boolean).join(' · ');
    dot.hidden=!(n>0);
    dot.textContent=n>9?'9+':String(n);
    dot.title=why;
    const pill=document.getElementById('avatarPill');
    if(pill)pill.setAttribute('aria-label',n>0?`Můj účet — ${why}`:'Můj účet');
  }
}
function updateAuthUI(){
  const inn=auth.loggedIn;
  ensureBroadcastConvo();
  renderNav();
  const favWrap=document.getElementById('favOnlyWrap');
  if(favWrap){const showFav=inn&&auth.role==='family';favWrap.hidden=!showFav;if(!showFav){const cb=document.getElementById('favOnly');if(cb)cb.checked=false;}}
  renderNotifBadge();
  syncPushSubscription();
  document.getElementById('accountWrap').hidden=!inn;
  document.getElementById('loginBtn').hidden=inn;
  // obálka zpráv v headeru — jen pro přihlášené rodiny/pečovatelky (admin nemá chat)
  const msgBtn=document.getElementById('msgBtn');
  const msgBtnWrap=document.getElementById('msgBtnWrap');
  if(msgBtn&&msgBtnWrap){
    const hasChat=inn&&auth.role!=='admin';
    const u=chatUnread();
    msgBtnWrap.hidden=!(hasChat&&u>0);
    const badge=document.getElementById('msgBadge');
    msgBtn.classList.toggle('has-unread',hasChat&&u>0);
    if(badge){badge.hidden=!(hasChat&&u>0);badge.textContent=u>9?'9+':u;}
    msgBtn.setAttribute('aria-label',u>0?`Zprávy — ${u} nepřečtené`:'Zprávy');
  }
  if(inn){
    setAva(document.getElementById('avatarInit'), auth.photo||(auth.role==='caregiver'?cgProfile.photo:null), initials(auth.name), false);
    document.getElementById('avatarName').textContent=auth.name.split(/\s+/)[0];
    document.getElementById('amName').textContent=dispName(auth);
    document.getElementById('amEmail').textContent=auth.email;
    document.getElementById('amBadgeText').textContent=auth.role==='caregiver'?'Účet pro pečující':(auth.role==='admin'?'Správce systému':'Účet rodiny');
    const mi=(fn,label,path)=>`<a role="menuitem" tabindex="0" onclick="${fn}"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">${path}</svg>${label}</a>`;
    const chatIcon='<path d="M4 5h16v11H9l-5 4V5Z" stroke="#7A736A" stroke-width="1.6" stroke-linejoin="round"/>';
    const gridIcon='<rect x="4" y="4" width="7" height="7" rx="1.5" stroke="#7A736A" stroke-width="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.5" stroke="#7A736A" stroke-width="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.5" stroke="#7A736A" stroke-width="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.5" stroke="#7A736A" stroke-width="1.6"/>';
    const shieldIcon='<path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5l-8-3Z" stroke="#7A736A" stroke-width="1.6"/>';
    const unread=chatUnread();const zpr='Zprávy'+(unread?` <span class="nav-badge">${unread}</span>`:'');
    const pv=pendingVerCount();const zad='Žádosti o ověření'+(pv?` <span class="nav-badge">${pv}</span>`:'');
    document.getElementById('amLinks').innerHTML=auth.role==='admin'
      ? mi("go('admin-dash')",'Přehled',gridIcon)
        +mi("go('admin-verify')",zad,shieldIcon)
        +mi("go('admin-orders')",'Objednávky','<rect x="4" y="5" width="16" height="16" rx="2" stroke="#7A736A" stroke-width="1.6"/><path d="M4 9h16M8 3v4M16 3v4" stroke="#7A736A" stroke-width="1.6" stroke-linecap="round"/>')
        +mi("go('admin-chats')",'Konverzace',chatIcon)
        +mi("go('admin-caregivers')",'Pečující','<circle cx="12" cy="8" r="3.4" stroke="#7A736A" stroke-width="1.6"/><path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6" stroke="#7A736A" stroke-width="1.6"/>')
        +mi("go('admin-users')",'Rodiny','<circle cx="9" cy="8" r="3" stroke="#7A736A" stroke-width="1.6"/><path d="M3 19c0-3 2.7-5 6-5s6 2 6 5M16 7a3 3 0 0 1 0 6m5 6c0-2.4-1.6-4.2-4-4.8" stroke="#7A736A" stroke-width="1.6"/>')
        +mi("go('admin-broadcast')",'Zprávy (hromadné)','<path d="M4 5h16v11H9l-5 4V5Z" stroke="#7A736A" stroke-width="1.6" stroke-linejoin="round"/>')
        +mi("go('admin-plans')",'Tarify','<rect x="3" y="5.5" width="18" height="13" rx="2.3" stroke="#7A736A" stroke-width="1.6"/><path d="M3 10h18" stroke="#7A736A" stroke-width="1.6"/>')
        +mi("go('admin-services')",'Správa služeb','<path d="M9 11l3 3L22 4" stroke="#7A736A" stroke-width="1.6"/><path d="M21 12v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11" stroke="#7A736A" stroke-width="1.6"/>')
        +mi("go('admin-education')",'Vzdělání a partneři','<path d="M2.5 9 12 4.5 21.5 9 12 13.5 2.5 9Z" stroke="#7A736A" stroke-width="1.6" stroke-linejoin="round"/><path d="M6.5 11v5c0 1.4 2.5 2.8 5.5 2.8s5.5-1.4 5.5-2.8v-5" stroke="#7A736A" stroke-width="1.6"/>')
        +mi("go('admin-articles')",'Správa článků','<path d="M6 3h9l4 4v14H6V3Z" stroke="#7A736A" stroke-width="1.6" stroke-linejoin="round"/><path d="M15 3v5h4M9 12h7M9 16h7" stroke="#7A736A" stroke-width="1.6" stroke-linecap="round"/>')
        +mi("go('admin-stats')",'Statistiky','<path d="M4 20V10M11 20V4M18 20v-7" stroke="#7A736A" stroke-width="1.6" stroke-linecap="round"/>')
        +mi("go('admin-audit')",'Audit logy','<path d="M8 4h8l3 3v13H5V4h3Z" stroke="#7A736A" stroke-width="1.6"/><path d="M8 9h8M8 13h8M8 17h5" stroke="#7A736A" stroke-width="1.6" stroke-linecap="round"/>')
        +mi("go('admin-social')",'Sociální sítě','<circle cx="6" cy="12" r="2.2" stroke="#7A736A" stroke-width="1.6"/><circle cx="17" cy="6.5" r="2.2" stroke="#7A736A" stroke-width="1.6"/><circle cx="17" cy="17.5" r="2.2" stroke="#7A736A" stroke-width="1.6"/><path d="m8 11 7-3.4M8 13l7 3.4" stroke="#7A736A" stroke-width="1.6"/>')
        +mi("go('admin-contact')",'Kontaktní údaje','<path d="M4 4h16v14H8l-4 4V4Z" stroke="#7A736A" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 9h8M8 12.5h5" stroke="#7A736A" stroke-width="1.6" stroke-linecap="round"/>')
        +mi("go('admin-payments')",'Platby (Stripe)','<rect x="3" y="5.5" width="18" height="13" rx="2.3" stroke="#7A736A" stroke-width="1.6"/><path d="M3 10h18" stroke="#7A736A" stroke-width="1.6"/>')
        +mi("go('admin-invoices')",'Faktury','<path d="M7 3h10v18l-3-2-2 2-2-2-3 2V3Z" stroke="#7A736A" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 8h6M9 11.5h6" stroke="#7A736A" stroke-width="1.6" stroke-linecap="round"/>')
        +mi("go('admin-reports')",'Nahlášení'+(REPORTS.length?` <span class="nav-badge">${REPORTS.length}</span>`:''),'<path d="M12 3.5 21 19H3L12 3.5Z" stroke="#7A736A" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 10v4" stroke="#7A736A" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="16.6" r="1" fill="#7A736A"/>')
        +mi("go('admin-trust')",'Důvěryhodnost účtů','<path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5l-8-3Z" stroke="#7A736A" stroke-width="1.6"/><path d="M9 12l2 2 4-4" stroke="#7A736A" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>')
        +mi("go('admin-helpchat')",'Nápovědný chat (AI)','<path d="M4 5h16v11H9l-5 4V5Z" stroke="#7A736A" stroke-width="1.6" stroke-linejoin="round"/><path d="M8.5 9.5h7M8.5 12.5h4" stroke="#7A736A" stroke-width="1.6" stroke-linecap="round"/>')
      : auth.role==='caregiver'
      ? mi("go('cg-dashboard')",'Přehled',gridIcon)
        +mi("go('cg-requests')",'Poptávky','<path d="M3 6h18v12H3z" stroke="#7A736A" stroke-width="1.6"/><path d="m3 7 9 6 9-6" stroke="#7A736A" stroke-width="1.6"/>')
        +mi("go('chat')",zpr,chatIcon)
        +mi("go('cg-stats')",'Statistiky','<path d="M4 20V10M11 20V4M18 20v-7" stroke="#7A736A" stroke-width="1.6" stroke-linecap="round"/>')
        +mi("go('cg-profile')",'Můj profil','<circle cx="12" cy="8" r="3.4" stroke="#7A736A" stroke-width="1.6"/><path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6" stroke="#7A736A" stroke-width="1.6"/>')
      : mi("go('bookings')",'Moje objednávky','<rect x="4" y="5" width="16" height="16" rx="2" stroke="#7A736A" stroke-width="1.6"/><path d="M4 9h16M8 3v4M16 3v4" stroke="#7A736A" stroke-width="1.6" stroke-linecap="round"/>')
        +mi("go('chat')",zpr,chatIcon)
        +mi("openMyPublicProfile()",'Můj veřejný profil','<circle cx="12" cy="8" r="3.4" stroke="#7A736A" stroke-width="1.6"/><path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6" stroke="#7A736A" stroke-width="1.6"/>')
        +mi("go('search')",'Hledat péči','<circle cx="11" cy="11" r="7" stroke="#7A736A" stroke-width="1.6"/><path d="m20 20-3-3" stroke="#7A736A" stroke-width="1.6" stroke-linecap="round"/>');
  }
  const mm=document.getElementById('mmAuth');
  const greet=document.getElementById('homeGreeting');
  if(inn&&auth.role==='family'){greet.hidden=false;greet.innerHTML=`<span style="color:#C9A233">${handWaveSVG(16)}</span> Vítejte zpět, <b style="color:var(--navy-900)">${esc(auth.name.split(/\s+/)[0])}</b>`;}
  else{greet.hidden=true;}
  const homeLink=(auth.role==='caregiver'||auth.role==='admin')?`<a role="button" tabindex="0" onclick="go('${landingView()}')">Přehled</a>`:"<a role=\"button\" tabindex=\"0\" onclick=\"go('bookings')\">Moje objednávky</a>";
  mm.innerHTML=inn
    ? `<div class="mm-user">${avaHtml(initials(auth.name),auth.photo||(auth.role==='caregiver'?cgProfile.photo:null))}<div><b>${esc(dispName(auth))}</b><span>${esc(auth.email)}</span></div></div>
       ${homeLink}
       <a role="button" tabindex="0" onclick="logout()" style="color:#B23A2E">Odhlásit se</a>`
    : `<a data-v="login" role="button" tabindex="0" onclick="go('login')">Přihlásit se</a>
       <a role="button" tabindex="0" onclick="go('register')">Registrace</a>`;
}
function toggleAccountMenu(){
  const w=document.getElementById('accountWrap');
  const open=!w.classList.contains('open');
  w.classList.toggle('open',open);
  document.getElementById('avatarPill').setAttribute('aria-expanded',open?'true':'false');
}
function closeAccountMenu(){
  document.getElementById('accountWrap')?.classList.remove('open');
  document.getElementById('avatarPill')?.setAttribute('aria-expanded','false');
}
document.addEventListener('click',e=>{if(!e.target.closest('#accountWrap'))closeAccountMenu();});

async function submitLogin(e){
  e.preventDefault();
  const email=document.getElementById('loginEmail'),pw=document.getElementById('loginPw');
  const eBad=!isEmail(email.value),pBad=pw.value.length<6;
  setFieldError('lf-email',eBad);setFieldError('lf-pw',pBad);
  document.getElementById('lf-pw-err').textContent='Zadejte heslo (min. 6 znaků).';
  if(eBad){email.focus();return false;}
  if(pBad){pw.focus();return false;}
  const key=email.value.trim().toLowerCase();
  try{
    let r=await api('/auth/login',{method:'POST',body:{email:key,password:pw.value}});
    if(r&&r.mfaRequired){
      r=await openMfaPrompt(r.mfaToken);
      if(!r)return false; // zrušeno nebo vypršelo — zůstává na přihlášení
      if(r.backupLeft!=null)setTimeout(()=>toast(`Použili jste záložní kód. Zbývá ${r.backupLeft} — ${r.backupLeft<=3?'vygenerujte si v Nastavení nové.':'uložte si je dobře.'}`,r.backupLeft<=3?'declined':null),1200);
    }
    loginAs(r.user.name,r.user.email,r.user.role,r.user.photo,r.user.publicId,r.user.emailVerified,r.user.titul);
    auth.phone=r.user.phone||null;
    if(r.user.settings)Object.assign(appSettings,r.user.settings);
    await apiSync(bootstrap());updateAuthUI();renderCare();
    toast(`Vítejte zpět, <b>${esc(auth.name.split(/\s+/)[0])}</b>!`,null,userSVG());
    if(!resumePendingBooking())go(landingView());
    // kdo minule nedokončil potvrzení e-mailu, dostane okno hned (a když kód vypršel, pošle se sám nový)
    if(auth.role!=='admin'&&!auth.emailVerified){emailVerifyPrompted=true;setTimeout(()=>openEmailVerify(),500);}
  }catch(err){
    setFieldError('lf-pw',true);
    document.getElementById('lf-pw-err').textContent=err.message||'Přihlášení se nezdařilo.';
    pw.focus();
  }
  return false;
}
async function submitRegister(e){
  e.preventDefault();
  const name=document.getElementById('regName'),email=document.getElementById('regEmail'),
    phone=document.getElementById('regPhone'),pw=document.getElementById('regPw'),terms=document.getElementById('regTerms');
  const nBad=name.value.trim().split(/\s+/).filter(Boolean).length<2;
  const prefix=(document.getElementById('regPhonePrefix')?.value||'+420').trim();
  const phFull=phone.value.trim()?cleanPhone(`${prefix} ${phone.value.trim()}`):'';
  const eBad=!isEmail(email.value),phBad=!isPhone(phFull),pBad=!isStrongPassword(pw.value),tBad=!terms.checked;
  setFieldError('rf-name',nBad);setFieldError('rf-email',eBad);setFieldError('rf-phone',phBad);
  setFieldError('rf-pw',pBad);setFieldError('rf-terms',tBad);
  const firstBad=[[nBad,name],[eBad,email],[phBad,phone],[pBad,pw]].find(x=>x[0]);
  if(firstBad){firstBad[1].focus();return false;}
  if(tBad){document.getElementById('regTerms').focus();return false;}
  try{
    const titul=(document.getElementById('regTitul')?.value||'').trim();
    const r=await api('/auth/register',{method:'POST',body:{name:name.value.trim(),titul,email:email.value.trim().toLowerCase(),password:pw.value,role:regRole,phone:phFull}});
    loginAs(r.user.name,r.user.email,r.user.role,r.user.photo,r.user.publicId,r.user.emailVerified,r.user.titul);
    auth.phone=r.user.phone||null;
    await apiSync(bootstrap());updateAuthUI();renderCare();
    toast(regRole==='caregiver'?'Účet je vytvořený. Teď prosím vyplňte ověření.':'Účet vytvořen. Vítejte v ZENVORIA!','success');
    emailVerifyPrompted=true; // okno s kódem otevře rovnou tahle funkce, ne až formulář ověření
    if(!resumePendingBooking())go(auth.role==='caregiver'?'cg-verify':landingView());
    if(!r.user.emailVerified)setTimeout(()=>openEmailVerify({fresh:true}),400);
  }catch(err){
    setFieldError('rf-email',true);
    document.getElementById('rf-email-err')&&(document.getElementById('rf-email-err').textContent=err.message);
    toast(''+(err.message||'Registrace se nezdařila.'),'declined');
  }
  return false;
}
function submitForgot(e){
  e.preventDefault();
  const email=document.getElementById('forgotEmail');
  const bad=!isEmail(email.value);
  setFieldError('ff-email',bad);
  if(bad){email.focus();return false;}
  api('/auth/forgot-password',{method:'POST',body:{email:email.value.trim().toLowerCase()}})
    .then(()=>{
      document.getElementById('forgotEmailEcho').textContent=email.value.trim().toLowerCase();
      document.getElementById('forgotFields').style.display='none';
      document.getElementById('forgotDone').style.display='block';
      toast('Odeslali jsme odkaz pro obnovu hesla.',null,envelopeSVG());
    })
    .catch(err=>{
      document.getElementById('ff-email-err').textContent=err.message||'Odeslání odkazu se nezdařilo.';
      setFieldError('ff-email',true);
      email.focus();
    });
  return false;
}
function resetForgot(){
  const f=document.getElementById('forgotFields'),d=document.getElementById('forgotDone');
  if(f)f.style.display='';
  if(d)d.style.display='none';
  const i=document.getElementById('forgotEmail');
  if(i){i.value='';}
  setFieldError('ff-email',false);
}
function resetResetPassword(keepToken){
  const f=document.getElementById('resetPwFields'),d=document.getElementById('resetPwDone'),x=document.getElementById('resetPwInvalid');
  if(f)f.style.display='';
  if(d)d.style.display='none';
  if(x)x.style.display='none';
  const n=document.getElementById('resetPwNext'),c=document.getElementById('resetPwConfirm');
  if(n)n.value='';
  if(c)c.value='';
  setFieldError('rpw-next',false);
  setFieldError('rpw-confirm',false);
  document.getElementById('rpw-next-err').textContent=PASSWORD_HINT;
  document.getElementById('rpw-confirm-err').textContent='Hesla se musí shodovat.';
  resetPwTokenValid=true;
  if(!keepToken)resetPwToken='';
}
async function submitResetPassword(e){
  e.preventDefault();
  const next=document.getElementById('resetPwNext'),confirm=document.getElementById('resetPwConfirm');
  const pBad=!isStrongPassword(next.value),matchBad=next.value!==confirm.value;
  setFieldError('rpw-next',pBad);
  setFieldError('rpw-confirm',matchBad);
  if(!resetPwToken||!resetPwTokenValid){
    document.getElementById('rpw-next-err').textContent='Odkaz pro obnovu hesla je neplatný nebo chybí.';
    setFieldError('rpw-next',true);next.focus();return false;
  }
  document.getElementById('rpw-next-err').textContent=PASSWORD_HINT;
  if(pBad){next.focus();return false;}
  if(matchBad){confirm.focus();return false;}
  try{
    await api('/auth/reset-password',{method:'POST',body:{token:resetPwToken,next:next.value}});
    document.getElementById('resetPwFields').style.display='none';
    document.getElementById('resetPwDone').style.display='block';
    resetPwToken='';
    try{
      const url=new URL(window.location.href);
      url.searchParams.delete('reset');
      history.replaceState({},'',url.pathname+(url.search?url.search:'')+url.hash);
    }catch(e){}
    toast('Nové heslo bylo uloženo.',null,lockSVG());
    setTimeout(()=>go('login'),1800);
  }catch(err){
    if(/vypršel|neplatný/i.test(err.message||'')){
      resetPwTokenValid=false;
      document.getElementById('resetPwFields').style.display='none';
      document.getElementById('resetPwDone').style.display='none';
      document.getElementById('resetPwInvalid').style.display='block';
      document.getElementById('resetPwInvalidText').textContent=err.message||'Požádejte prosím o nový odkaz pro obnovu hesla.';
    }else{
      document.getElementById('rpw-next-err').textContent=err.message||'Reset hesla se nezdařil.';
      setFieldError('rpw-next',true);
      next.focus();
    }
  }
  return false;
}

/* ---------- LEGAL / PRÁVNÍ STRÁNKY ---------- */
const LEGAL={
  gdpr:{title:'Ochrana osobních údajů',upd:'Naposledy aktualizováno: 6. června 2026',lead:'Jak chráníme osobní údaje rodin, pečujících i dalších uživatelů platformy ZENVORIA.',body:`
    <p>Ochrana vašich osobních údajů je pro ZENVORIA prioritou. Tento dokument popisuje, jaké údaje zpracováváme, za jakým účelem a jaká práva v souvislosti s nimi máte. Zpracování probíhá v souladu s nařízením (EU) 2016/679 (GDPR) a zákonem č. 110/2019 Sb.</p>
    <h2>1. Správce údajů</h2>
    <p>Správcem osobních údajů je ZENVORIA s.r.o., IČO 000 00 000, se sídlem v Praze. Kontakt: <a href="mailto:miklasova@zenvoria.cz">miklasova@zenvoria.cz</a>.</p>
    <h2>2. Jaké údaje zpracováváme</h2>
    <ul>
      <li>Identifikační a kontaktní údaje (jméno, e-mail, telefon, adresa).</li>
      <li>Údaje o objednávkách péče a komunikaci v aplikaci.</li>
      <li>U pečujících doklady o ověření, certifikace a reference.</li>
      <li>Technické údaje (IP adresa, typ zařízení, soubory cookies).</li>
    </ul>
    <h2>3. Účel a právní základ zpracování</h2>
    <ul>
      <li>Poskytování služby a plnění smlouvy (čl. 6 odst. 1 písm. b GDPR).</li>
      <li>Plnění zákonných povinností, např. účetnictví (písm. c).</li>
      <li>Oprávněný zájem — bezpečnost a zlepšování služby (písm. f).</li>
      <li>Marketing pouze na základě vašeho souhlasu (písm. a).</li>
    </ul>
    <h2>4. Doba uchování</h2>
    <p>Údaje uchováváme po dobu trvání smluvního vztahu a následně po dobu vyžadovanou právními předpisy (zpravidla 10 let u daňových dokladů).</p>
    <h2>5. Vaše práva</h2>
    <p>Máte právo na přístup k údajům, jejich opravu či výmaz, omezení zpracování, přenositelnost, vznesení námitky a podání stížnosti u Úřadu pro ochranu osobních údajů (<a href="https://www.uoou.cz" target="_blank" rel="noopener">uoou.cz</a>).</p>
    <h2>6. Kontakt</h2>
    <p>S dotazy ke zpracování osobních údajů se obraťte na <a href="mailto:miklasova@zenvoria.cz">miklasova@zenvoria.cz</a>.</p>`},
  terms:{title:'Obchodní podmínky',upd:'Účinné od: 29. prosince 2026',lead:'Pravidla používání platformy ZENVORIA, registrace, objednávek péče a odpovědnosti jednotlivých stran.',body:`
    <p>Tyto obchodní podmínky upravují práva a povinnosti při užívání platformy ZENVORIA, která zprostředkovává spojení mezi rodinami a ověřenými pečujícími.</p>
    <h2>1. Úvodní ustanovení</h2>
    <p>Provozovatelem platformy je ZENVORIA s.r.o. Registrací a užíváním služby vyjadřujete souhlas s těmito podmínkami.</p>
    <h2>2. Vymezení pojmů</h2>
    <ul>
      <li><b>Uživatel</b> — rodina nebo osoba poptávající péči.</li>
      <li><b>Pečující</b> — ověřený poskytovatel pečovatelských služeb.</li>
      <li><b>Zprostředkování</b> — propojení uživatele a pečující osoby prostřednictvím platformy.</li>
    </ul>
    <h2>3. Registrace a účet</h2>
    <p>Uživatel je povinen uvádět pravdivé údaje a chránit přístupové údaje ke svému účtu. Za aktivity provedené pod účtem odpovídá jeho držitel.</p>
    <h2>4. Zprostředkování péče</h2>
    <p>ZENVORIA poskytuje technologickou platformu pro vyhledání a objednání péče. Samotnou péči poskytuje pečující osoba, která za ni nese odpovědnost. Pečující procházejí ověřením dokladů a referencí.</p>
    <h2>5. Ceny a platby</h2>
    <p>Ceny péče jsou uvedeny u jednotlivých pečujících. Péči platí uživatel přímo pečující osobě způsobem, na kterém se spolu domluví; platba neprochází přes platformu. ZENVORIA si z ceny péče neúčtuje žádnou provizi ani zprostředkovatelský poplatek. Pečující platí platformě pouze předplatné podle aktuálního ceníku, a to kartou přes zabezpečenou platební bránu.</p>
    <h2>6. Zrušení a storno</h2>
    <p>Objednávku lze bezplatně zrušit nejpozději 24 hodin před začátkem péče. Při pozdějším zrušení může být účtován storno poplatek.</p>
    <h2>7. Odpovědnost a reklamace</h2>
    <p>Případné reklamace lze uplatnit na <a href="mailto:miklasova@zenvoria.cz">miklasova@zenvoria.cz</a>. Spotřebitel má právo na mimosoudní řešení sporů u České obchodní inspekce.</p>
    <h2>8. Závěrečná ustanovení</h2>
    <p>Tyto podmínky se řídí právním řádem České republiky. Provozovatel je oprávněn podmínky měnit; o změnách bude informovat v aplikaci.</p>`},
  cookies:{title:'Zásady používání cookies',upd:'Naposledy aktualizováno: 6. června 2026',lead:'Přehled souborů cookies, které používáme pro fungování aplikace, nastavení a analytiku.',body:`
    <p>Soubory cookies nám pomáhají zajistit správné fungování aplikace a zlepšovat vaši zkušenost. Zde se dozvíte, jaké cookies používáme a jak je můžete spravovat.</p>
    <h2>1. Co jsou cookies</h2>
    <p>Cookies jsou malé textové soubory ukládané ve vašem prohlížeči. Umožňují například zapamatovat přihlášení nebo předvolby zobrazení.</p>
    <h2>2. Jaké cookies používáme</h2>
    <ul>
      <li><b>Nezbytné</b> — zajišťují základní funkce, přihlášení a bezpečnost. Nelze je vypnout.</li>
      <li><b>Předvolby</b> — pamatují si nastavení, např. světlý/tmavý režim.</li>
      <li><b>Marketingové</b> — Meta Pixel (Facebook) pomáhá vyhodnocovat účinnost reklam. Načte se jen s vaším souhlasem.</li>
    </ul>
    <h2>3. Správa cookies</h2>
    <p>Svůj souhlas můžete kdykoli změnit odkazem „Nastavení cookies“ v patičce webu. Cookies lze také smazat v nastavení prohlížeče; omezení nezbytných cookies může ovlivnit funkčnost aplikace.</p>
    <h2>4. Kontakt</h2>
    <p>S dotazy ke cookies se obraťte na <a href="mailto:miklasova@zenvoria.cz">miklasova@zenvoria.cz</a>.</p>`}
};
function openLegal(key,opts){
  const options=opts||{};
  const d=LEGAL[key];if(!d)return;
  const current=activeView();
  legalCurrentKey=key;
  legalBackView=options.direct?'home':(current==='legal' ? legalBackView : current);
  document.getElementById('legalTitle').textContent=d.title;
  document.getElementById('legalUpd').textContent=d.upd;
  document.getElementById('legalLead').textContent=d.lead||'Právní informace k používání platformy ZENVORIA najdete přehledně na jednom místě.';
  document.getElementById('legalUrl').textContent=legalUrl(key);
  const company=legalCompany();
  document.getElementById('legalCompanyName').textContent=company.name;
  document.getElementById('legalCompanyMeta').textContent=company.meta;
  document.getElementById('legalCompanyPhone').textContent=company.phone?('Tel.: '+company.phone):'';
  document.getElementById('legalCompanyEmail').textContent=company.email;
  document.getElementById('legalCompanyEmail').href='mailto:'+company.email;
  document.getElementById('legalBody').innerHTML=d.body.replace(/ZENVORIA s\.r\.o\./g,company.name);
  document.getElementById('legalBackLabel').textContent=legalBackView==='register'?'Zpět k registraci':(legalBackView==='login'?'Zpět k přihlášení':'Zpět');
  go('legal',options.fromPop===true);
}
function closeLegal(){
  const target=document.getElementById('view-'+legalBackView)?legalBackView:'home';
  go(target);
}
/* clear validation state while typing */
document.addEventListener('input',e=>{
  const f=e.target.closest('.auth-field');
  if(f)f.classList.remove('invalid');
});
/* session se obnovuje ze serveru přes /api/auth/me v initApp() */

/* ---------- CALENDAR ---------- */
const TODAY=new Date();
let calMonth=TODAY.getMonth(),calYear=TODAY.getFullYear();
const MONTHS=['Leden','Únor','Březen','Duben','Květen','Červen','Červenec','Srpen','Září','Říjen','Listopad','Prosinec'];
function renderCalendar(){
  if(!document.getElementById('calTitle')||!document.getElementById('calDays'))return;
  document.getElementById('calTitle').textContent=MONTHS[calMonth]+' '+calYear;
  const first=new Date(calYear,calMonth,1).getDay();
  const offset=(first+6)%7; // Monday-first
  const dim=new Date(calYear,calMonth+1,0).getDate();
  let html='';
  for(let i=0;i<offset;i++)html+='<div class="day muted" aria-hidden="true"></div>';
  const monthOrders=ORDERS.filter(o=>{const dt=new Date(o.date+'T00:00:00');return dt.getMonth()===calMonth&&dt.getFullYear()===calYear&&!['cancelled','declined'].includes(o.status);});
  for(let d=1;d<=dim;d++){
    const dayOrders=monthOrders.filter(o=>Number(String(o.date).slice(8,10))===d),has=dayOrders.length>0;
    const today=(d===TODAY.getDate()&&calMonth===TODAY.getMonth()&&calYear===TODAY.getFullYear());
    const lbl=has?`${d}. ${MONTHS[calMonth].toLowerCase()} ${calYear} — naplánovaná služba`:`${d}. ${MONTHS[calMonth].toLowerCase()} ${calYear}`;
    html+=`<div class="day ${has?'has':''} ${today?'today':''}" ${has?'role="button" tabindex="0"':''} aria-label="${lbl}" onclick="${has?`openFamilyOrder(${dayOrders[0].oid})`:''}">${d}</div>`;
  }
  document.getElementById('calDays').innerHTML=html;
  renderOrders('up');
  renderRecurringBookings();
  renderFamilyMonthSummary();
}
function renderFamilyMonthSummary(){
  const el=document.getElementById('familyMonthSummary');if(!el)return;const now=new Date(),rows=ORDERS.filter(o=>{const d=new Date(o.date+'T00:00:00');return d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear()&&!['cancelled','declined'].includes(o.status);});
  const done=rows.filter(o=>o.status==='done'),minutes=done.reduce((s,o)=>{const op=careOp(o.oid),actual=op.checkInAt&&op.checkOutAt?(new Date(op.checkOutAt)-new Date(op.checkInAt))/60000:null;return s+(actual>0?actual:Number(o.hours||0)*60);},0),cost=done.reduce((s,o)=>s+orderPrice(o),0),tasks=ORDER_CARE_OPS.filter(op=>rows.some(o=>o.oid===op.oid)).flatMap(op=>op.checklist||[]),completed=tasks.filter(t=>t.done).length;
  el.innerHTML=`<div><span>Návštěvy tento měsíc</span><b>${rows.length}</b></div><div><span>Skutečný čas péče</span><b>${Math.round(minutes/6)/10} h</b></div><div><span>Náklady na dokončenou péči</span><b>${cost.toLocaleString('cs-CZ')} Kč</b></div><div><span>Splněné úkoly</span><b>${completed}/${tasks.length}</b></div>`;
}
const RB_WEEKDAY_NAMES=['pondělí','úterý','středu','čtvrtek','pátek','sobotu','neděli'];
function renderRecurringBookings(){
  const panel=document.getElementById('recurringPanel');
  if(!panel)return;
  panel.hidden=!RECURRING_BOOKINGS.length;
  if(!RECURRING_BOOKINGS.length)return;
  document.getElementById('recurringCount').textContent=RECURRING_BOOKINGS.length;
  document.getElementById('recurringList').innerHTML=RECURRING_BOOKINGS.map(r=>{
    const c=cg(r.cid);
    return `<div class="order">
      ${c?avaHtml(c.init,c.photo):''}
      <div class="od"><b>${c?esc(c.name):'Pečující'}</b><div class="det">${sNames(r.service)} · Každou ${RB_WEEKDAY_NAMES[r.weekday]||''} v ${esc(r.time)} (${r.occurrences}×)</div></div>
      <div class="ost"><button class="btn btn-decline btn-sm" onclick="cancelRecurringBooking(${r.id})">Zrušit sérii</button></div>
    </div>`;
  }).join('');
}
function cancelRecurringBooking(id){
  askConfirm({title:'Zrušit opakovanou objednávku?',icon:warnSVG(),danger:true,
    message:'Všechny dosud nepotvrzené i potvrzené (ale ještě neproběhlé) termíny této série budou zrušeny.',
    confirmLabel:'Zrušit sérii',onConfirm:()=>{
      apiSync(api('/recurring-bookings/'+id,{method:'DELETE'}).then(r=>{
        RECURRING_BOOKINGS=RECURRING_BOOKINGS.filter(x=>x.id!==id);
        ORDERS.forEach(o=>{if(o.recurringId===id&&(o.status==='pending'||o.status==='confirmed'))o.status='cancelled';});
        renderRecurringBookings();renderOrders(document.querySelector('.tab.on')?.textContent==='Minulé'?'past':'up');
        toast(`Série zrušena (${r.cancelledCount} termínů).`,'success');
      }));
    }});
}
function calMove(dir){calMonth+=dir;if(calMonth<0){calMonth=11;calYear--}if(calMonth>11){calMonth=0;calYear++}renderCalendar();}
function setOrderTab(el,tab){document.querySelectorAll('.tab').forEach(t=>t.classList.remove('on'));el.classList.add('on');renderOrders(tab);}
function orderPrice(o){const c=cg(o.cid);const transport=(c.kmPrice&&o.km)?c.kmPrice*o.km:0;return c.rate*o.hours+transport;}
function renderOrders(tab){
  const want=tab==='up'?['pending','confirmed']:['done','declined','cancelled'];
  const list=ORDERS.filter(o=>want.includes(o.status));
  const el=document.getElementById('orderList');
  if(!list.length){el.innerHTML=`<div class="empty">${tab==='up'?'Žádné nadcházející objednávky.':'Zatím žádné minulé objednávky.'}</div>`;return;}
  el.innerHTML=list.map(o=>{
    const c=cg(o.cid);const st=ORDER_STATUS[o.status];
    return `<div class="order" style="cursor:pointer" role="button" tabindex="0" onclick="openFamilyOrder(${o.oid})">
      ${avaHtml(c.init,c.photo)}
      <div class="od">
        <b>${sNames(o.service)}${o.recurringId?' '+repeatSVG(15):''}</b>
        <div class="det">${esc(c.name)} · ${fmtDate(o.date)}<br>${timeRange(o.time,o.hours)}</div>
      </div>
      <div class="ost">
        <span class="status ${st.cls}">${st.label}</span>
        <div class="pr">${orderPrice(o).toLocaleString('cs-CZ')} Kč</div>
      </div>
    </div>`;}).join('');
}

/* ---------- RODINA · PŘEHLED ---------- */
function famOrderRow(o){
  const c=cg(o.cid);const st=ORDER_STATUS[o.status];
  return `<div class="order" style="cursor:pointer" role="button" tabindex="0" onclick="openFamilyOrder(${o.oid})">
    ${avaHtml(c.init,c.photo)}
    <div class="od"><b>${sNames(o.service)}${o.shared?' <span class="shared-order-badge">Sdílené</span>':''}</b><div class="det">${esc(c.name)} · ${fmtDate(o.date)}<br>${timeRange(o.time,o.hours)}</div></div>
    <div class="ost"><span class="status ${st.cls}">${st.label}</span><div class="pr">${orderPrice(o).toLocaleString('cs-CZ')} Kč</div></div>
  </div>`;
}
function renderFamilyDash(){
  const name=auth.loggedIn?auth.name:'Uživatel';
  setAva(document.getElementById('famDashAva'),auth.photo,initials(name));
  document.getElementById('famFirst').textContent=name.split(/\s+/)[0];
  const up=ORDERS.filter(o=>['pending','confirmed'].includes(o.status));
  const pend=ORDERS.filter(o=>o.status==='pending').length;
  const done=ORDERS.filter(o=>o.status==='done').length;
  const unread=chatUnread();
  document.getElementById('famIntro').textContent=up.length
    ?`Máte ${up.length} ${up.length===1?'nadcházející objednávku':(up.length<5?'nadcházející objednávky':'nadcházejících objednávek')}.`
    :'Zatím nemáte žádné objednávky — najděte si pečující.';
  const stats=[
    {ic:'M8 2v4M16 2v4M4 9h16M4 5h16v15H4z',v:up.length,l:'Nadcházející objednávky'},
    {ic:'M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',v:pend,l:'Čeká na potvrzení'},
    {ic:'M20 6 9 17l-5-5',v:done,l:'Dokončené služby'},
    {ic:'M4 5h16v11H9l-5 4V5Z',v:unread,l:'Nepřečtené zprávy'}
  ];
  document.getElementById('famStats').innerHTML=stats.map(s=>`
    <div class="stat"><div class="stat-top"><span class="sl">${s.l}</span><div class="si">${sIcon(s.ic)}</div></div><div class="sv">${s.v}</div></div>`).join('');
  document.getElementById('famUpcoming').innerHTML=up.length?up.slice(0,4).map(famOrderRow).join(''):'<div class="empty">Žádné nadcházející objednávky.</div>';
  renderFamJournalPreview();
  renderPushPrompts();
  // Důvěra a bezpečí: kdo přijde, kdy, historie péče, SOS
  const next=ORDERS.filter(o=>['pending','confirmed'].includes(o.status)).sort((a,b)=>a.date.localeCompare(b.date))[0];
  const trust=document.getElementById('famTrust');
  if(trust){
    const nc=next&&cg(next.cid);
    trust.innerHTML=`
      ${nc?`<div class="order" style="cursor:pointer" role="button" tabindex="0" onclick="openProfile(${nc.id})">
        ${avaHtml(nc.init,nc.photo)}
        <div class="od"><b>Přijde: ${esc(nc.name)}</b><div class="det">${fmtDate(next.date)} · ${next.time} · ${cgBadges(nc,{max:1})||'ověřeno'}</div></div>
        <div class="ost"><span class="status ok">${starFillSVG(11)} ${nc.rating}</span></div>
      </div>`:'<div class="empty" style="padding:14px">Zatím nemáte naplánovanou péči.</div>'}
      <div class="qa" style="margin-top:10px">
        <button class="qa-item" onclick="go('bookings')"><span class="qa-ic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#C9A233" stroke-width="1.6"/><path d="M12 7v5l3 2" stroke="#C9A233" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="qa-l">Historie péče (${done} dokončených)</span><span class="qa-ar">›</span></button>
      </div>`;
  }
  const reviewsPanel=document.getElementById('famReviewsPanel');
  if(reviewsPanel){
    reviewsPanel.hidden=!FAMILY_REVIEWS.length;
    if(FAMILY_REVIEWS.length)document.getElementById('famReviewsList').innerHTML=FAMILY_REVIEWS.map(r=>`
      <div class="rev"><div class="ava">${esc(initials(r.caregiverName||'?'))}</div><div><div class="rb">${esc(r.caregiverName||'Pečující')} <span class="stars" style="font-size:12px">${starsRow(r.stars,12)}</span></div><div class="rt">${esc(r.text)}</div></div></div>`).join('');
  }
  const cgRow=c=>`
    <div class="order" style="cursor:pointer" role="button" tabindex="0" onclick="openProfile(${c.id})">
      ${avaHtml(c.init,c.photo)}
      <div class="od"><b>${esc(c.name)}</b><div class="det">${esc(c.loc)} · ${c.exp} let praxe</div></div>
      <div class="ost"><span class="status ok">${starFillSVG(11)} ${c.rating}</span><div class="pr">${c.rate} Kč</div></div>
    </div>`;
  const favPanel=document.getElementById('famFavPanel');
  if(favPanel){
    const favs=FAVORITES.map(id=>CAREGIVERS.find(c=>c.id===id)).filter(Boolean);
    favPanel.hidden=!favs.length;
    if(favs.length){
      document.getElementById('famFavCount').textContent=favs.length;
      document.getElementById('famFavorites').innerHTML=favs.map(cgRow).join('');
    }
  }
  const rec=CAREGIVERS.slice().filter(c=>c.verified&&!c.suspended&&hasPerm(c,'publishServices')).sort((a,b)=>(hasPerm(b,'priorityRanking')?1:0)-(hasPerm(a,'priorityRanking')?1:0)||b.rating-a.rating).slice(0,3);
  document.getElementById('famRecommended').innerHTML=rec.map(cgRow).join('');
  renderFamilyCareTeam();
  renderFamilyCarePlan();
}

function renderFamilyCareTeam(){
  const list=document.getElementById('famCareTeamList'),count=document.getElementById('famCareTeamCount');if(!list)return;
  const team=FAMILY_CARE_TEAM||{members:[],invitations:[],memberships:[]};
  const members=team.members||[],invitations=team.invitations||[],memberships=team.memberships||[];
  if(count)count.textContent=members.filter(m=>m.status==='active').length;
  const incoming=invitations.map(i=>`<div class="care-team-row invitation"><div><b>${esc(i.ownerName||i.ownerEmail)}</b><span>Vás zve ke sdílené péči</span></div><div><button class="btn btn-sm btn-gold" onclick="respondFamilyInvite(${jsq(i.ownerEmail)},true)">Přijmout</button><button class="btn btn-sm btn-ghost" onclick="respondFamilyInvite(${jsq(i.ownerEmail)},false)">Odmítnout</button></div></div>`).join('');
  const own=members.map(m=>`<div class="care-team-row"><div><b>${esc(m.name||m.email)}</b><span>${m.status==='active'?(m.role==='editor'?'Může upravovat péči a checklisty':'Může pouze prohlížet'):'Pozvánka čeká na přijetí'}</span></div><div>${m.status==='active'?`<select class="inp care-team-role" onchange="setFamilyMemberRole(${jsq(m.email)},this.value)"><option value="viewer" ${m.role!=='editor'?'selected':''}>Pouze čtenář</option><option value="editor" ${m.role==='editor'?'selected':''}>Správce péče</option></select>`:`<span class="status pending">Čeká</span>`}<button class="care-team-remove" onclick="removeFamilyMember(${jsq(m.email)})" aria-label="Odebrat">×</button></div></div>`).join('');
  const joined=memberships.map(m=>`<div class="care-team-row"><div><b>Péče rodiny ${esc(m.ownerName||m.ownerEmail)}</b><span>Sdílené objednávky se zobrazují ve vašem přehledu</span></div><button class="btn btn-sm btn-ghost" onclick="leaveFamilyTeam(${jsq(m.ownerEmail)})">Opustit</button></div>`).join('');
  list.innerHTML=(incoming||own||joined)?incoming+own+joined:'<div class="empty">Zatím zde nemáte nikoho zapojeného.</div>';
}
function inviteFamilyMember(event){
  event.preventDefault();const el=document.getElementById('careTeamEmail'),email=(el.value||'').trim().toLowerCase();
  if(!email)return false;
  apiSync(api('/family-care-team/invite',{method:'POST',body:{email}}).then(r=>{FAMILY_CARE_TEAM=r.team||FAMILY_CARE_TEAM;el.value='';renderFamilyCareTeam();toast('Pozvánka byla připravena.','success');}));return false;
}
function respondFamilyInvite(ownerEmail,accept){apiSync(api('/family-care-team/'+(accept?'accept':'decline'),{method:'POST',body:{ownerEmail}}).then(r=>{FAMILY_CARE_TEAM=r.team||FAMILY_CARE_TEAM;renderFamilyCareTeam();toast(accept?'Sdílená péče byla zapnuta.':'Pozvánka byla odmítnuta.','success');if(accept)bootstrap().then(()=>renderFamilyDash());}));}
function removeFamilyMember(email){askConfirm({title:'Odebrat člena rodiny?',message:'Člen přestane vidět sdílené objednávky a záznamy péče.',confirmLabel:'Odebrat',onConfirm:()=>apiSync(api('/family-care-team/remove',{method:'POST',body:{memberEmail:email}}).then(r=>{FAMILY_CARE_TEAM=r.team||FAMILY_CARE_TEAM;renderFamilyCareTeam();toast('Člen byl odebrán.','success');}))});}
function leaveFamilyTeam(ownerEmail){askConfirm({title:'Opustit sdílenou péči?',message:'Přestanete vidět objednávky a záznamy této rodiny.',confirmLabel:'Opustit',onConfirm:()=>apiSync(api('/family-care-team/remove',{method:'POST',body:{ownerEmail}}).then(r=>{FAMILY_CARE_TEAM=r.team||FAMILY_CARE_TEAM;bootstrap().then(()=>renderFamilyDash());toast('Sdílená péče byla ukončena.','success');}))});}
function setFamilyMemberRole(memberEmail,role){apiSync(api('/family-care-team/role',{method:'POST',body:{memberEmail,role}}).then(r=>{FAMILY_CARE_TEAM=r.team||FAMILY_CARE_TEAM;renderFamilyCareTeam();toast('Oprávnění člena bylo změněno.','success');}));}
function ownCareProfile(){return FAMILY_CARE_PROFILES[String(auth.email||'').toLowerCase()]||{};}
function renderFamilyCarePlan(){
  const el=document.getElementById('famCarePlanPreview');if(!el)return;const p=ownCareProfile();
  el.innerHTML=p.client?`<div class="care-plan-preview"><h3>${esc(p.client)}</h3>${p.routine?`<p><b>Denní režim:</b> ${esc(p.routine)}</p>`:''}${p.needs?`<p><b>Pokyny:</b> ${esc(p.needs)}</p>`:''}${p.emergencyName?`<div class="care-emergency"><b>Nouzový kontakt</b><span>${esc(p.emergencyName)}${p.emergencyRelation?' · '+esc(p.emergencyRelation):''}</span><a href="tel:${esc(p.emergencyPhone||'')}">${esc(p.emergencyPhone||'')}</a></div>`:''}<small>Plán byl aktualizován ${p.updatedAt?new Date(p.updatedAt).toLocaleDateString('cs-CZ'):'—'}.</small></div>`:'<div class="empty">Doplňte režim, pokyny, nouzový kontakt a výchozí úkoly návštěvy.</div>';
}
function openCarePlanModal(){
  const p=ownCareProfile(),values={carePlanClient:p.client,carePlanRoutine:p.routine,carePlanNeeds:p.needs,carePlanLimits:p.limits,careEmergencyName:p.emergencyName,careEmergencyPhone:p.emergencyPhone,careEmergencyRelation:p.emergencyRelation,carePlanChecklist:(p.checklist||[]).join('\n')};
  Object.entries(values).forEach(([id,val])=>{const el=document.getElementById(id);if(el)el.value=val||'';});
  const medsBox=document.getElementById('carePlanMeds');if(medsBox){medsBox.innerHTML='';(p.meds||[]).forEach(m=>addCarePlanMedRow(m));}
  document.getElementById('carePlanModal').classList.add('open');document.body.style.overflow='hidden';
}
/* editor léků v plánu péče — řádek: název, dávka, časy (8:00, 20:00), poznámka */
function addCarePlanMedRow(m){
  const box=document.getElementById('carePlanMeds');if(!box)return;if(box.children.length>=20){toast('Nejvýš 20 léků.','declined');return;}
  const row=document.createElement('div');row.className='care-med-row';if(m&&m.id)row.dataset.id=m.id;
  row.innerHTML=`<input class="inp cm-name" maxlength="80" placeholder="Název léku (např. Prestarium)" value="${esc(m&&m.name||'')}" aria-label="Název léku">
    <input class="inp cm-dose" maxlength="60" placeholder="Dávka (5 mg, 1 tableta)" value="${esc(m&&m.dose||'')}" aria-label="Dávka">
    <input class="inp cm-times" maxlength="60" placeholder="Časy: 8:00, 20:00" value="${esc((m&&m.times||[]).join(', '))}" aria-label="Časy podání">
    <input class="inp cm-note" maxlength="160" placeholder="Poznámka (po jídle…)" value="${esc(m&&m.note||'')}" aria-label="Poznámka">
    <button type="button" class="cm-del" onclick="this.closest('.care-med-row').remove()" aria-label="Odebrat lék">×</button>`;
  box.appendChild(row);if(!m)row.querySelector('.cm-name').focus();
}
function collectCarePlanMeds(){
  return [...document.querySelectorAll('#carePlanMeds .care-med-row')].map(r=>({id:Number(r.dataset.id)||undefined,name:r.querySelector('.cm-name').value.trim(),dose:r.querySelector('.cm-dose').value.trim(),times:r.querySelector('.cm-times').value.split(/[,;\s]+/).map(x=>x.trim()).filter(Boolean),note:r.querySelector('.cm-note').value.trim()})).filter(m=>m.name);
}
function closeCarePlanModal(){const m=document.getElementById('carePlanModal');if(m)m.classList.remove('open');document.body.style.overflow='';}
function saveCarePlan(event){event.preventDefault();const val=id=>(document.getElementById(id).value||'').trim();const body={client:val('carePlanClient'),routine:val('carePlanRoutine'),needs:val('carePlanNeeds'),limits:val('carePlanLimits'),emergencyName:val('careEmergencyName'),emergencyPhone:val('careEmergencyPhone'),emergencyRelation:val('careEmergencyRelation'),checklist:val('carePlanChecklist').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),meds:collectCarePlanMeds()};apiSync(api('/family-care-profile',{method:'POST',body}).then(r=>{FAMILY_CARE_PROFILES[String(auth.email).toLowerCase()]=r.profile||body;closeCarePlanModal();renderFamilyCarePlan();toast('Plán péče byl uložen.','success');}));return false;}

/* ====================================================================
   OVĚŘENÍ PEČOVATELEK + ADMIN PANEL
   ==================================================================== */
const sName2=id=>SERVICES.find(s=>s.id===id)?.name||id;
/* stav ověření přihlášené pečovatelky */
function cgStatus(){
  if(!auth.loggedIn||auth.role!=='caregiver')return 'none';
  return cgStatusMap[auth.email]||'pending';
}
/* tarif přihlášené pečovatelky (null = bez aktivního tarifu) */
function cgPlan(){return cgPlanMap[auth.email]||null;}
/* zobrazení ceny dle typu: za hodinu / za den / individuální */
function priceLabel(c){
  if(c.priceType==='indiv')return 'Individuální nabídka';
  if(c.priceType==='den')return `${(c.dayRate||c.rate*8).toLocaleString('cs-CZ')} Kč / den`;
  return `${c.rate} Kč / hod`;
}
function priceShort(c){
  if(c.priceType==='indiv')return '<b>Individuální</b>';
  if(c.priceType==='den')return `<b>${(c.dayRate||c.rate*8).toLocaleString('cs-CZ')} Kč</b> <span>/ den</span>`;
  return `<b>${c.rate} Kč</b> <span>/ hod</span>`;
}
/* doprava: cena za km, 0 = v ceně */
function kmLabel(c){return (c.kmPrice&&c.kmPrice>0)?`${c.kmPrice} Kč / km`:'V ceně';}
/* oprávnění pečovatelky podle jejího tarifu (viz admin Tarify → Oprávnění tarifů) */
function hasPerm(c,key){return !!(c&&c.perms&&c.perms[key]);}
/* odznaky pečovatelky pro karty a profil */
function cgBadges(c,opts){
  opts=opts||{};const b=[];
  if(isHelper(c))b.push('<span class="chip badge-helper" title="Ověřená identita, bez certifikátu – nabízí pomoc v domácnosti, nákupy, společnost a doprovod">Pomoc nablízku</span>');
  if(c.idVerified&&c.verified)b.push('<span class="chip badge-id"><img src="verify.webp" alt="" width="14" height="17" style="vertical-align:-3px;margin-right:3px">Ověřená identita</span>');
  if(c.rating>=4.85)b.push(`<span class="chip badge-top">${starFillSVG()} Top hodnocení</span>`);
  if(hasPerm(c,'premiumBadge'))b.push(`<span class="chip badge-prem">${diamondSVG(13)}<span style="margin-left:4px">Premium</span></span>`);
  return b.slice(0,opts.max||b.length).join('');
}

/* ---- CENÍK / PŘEDPLATNÉ ---- */
function renderPricing(){
  const isCg=auth.loggedIn&&auth.role==='caregiver';
  const cur=isCg?cgPlan():null;
  const me=isCg?CAREGIVERS.find(x=>x.email===auth.email):null;
  const hasCard=!!(me&&me.hasStripeSubscription);
  const note=document.getElementById('planCurrentNote');
  note.innerHTML=isCg
    ?(cur
      ? (()=>{
          const validTxt=me&&me.trialUntil?('platí do '+fmtDate(me.trialUntil)):'platí neomezeně';
          const cardNote=hasCard?'':' Zatím nemáte uloženou platební kartu — bez ní tarif po skončení zkušební doby skončí.';
          return `<div class="verify-banner ok" style="margin-bottom:24px"><span class="vb-ic">${planIcon(cur,30)}</span><div class="vb-t"><b>Váš aktuální tarif: ${PLANS[cur].name}</b><span>${esc(validTxt)}.${cardNote}</span></div></div>`;
        })()
      : `<div class="verify-banner wait" style="margin-bottom:24px"><span class="vb-ic" style="color:var(--gold-deep)">${warnSVG(26)}</span><div class="vb-t"><b>Nemáte aktivní tarif</b><span>Bez tarifu vás rodiny neuvidí ve vyhledávání. Vyberte si START nebo PREMIUM.</span></div></div>`)
    :`<div class="verify-banner wait" style="margin-bottom:24px"><span class="vb-ic" style="color:var(--gold-deep)">${userSVG(26)}</span><div class="vb-t"><b>Chcete pečovat?</b><span>Zaregistrujte se a vyberte si tarif. Ceník je informativní.</span></div></div>`;
  document.getElementById('planGrid').innerHTML=['start','premium'].map(key=>{
    const p=PLANS[key];const featured=key==='premium';
    let action;
    if(isCg){action=cur===key
      ? '<div class="plan-current">'+checkSVG()+' Váš aktuální tarif</div>'
        +(hasCard
          ? '<button class="btn btn-ghost btn-block" style="margin-top:10px" onclick="openBillingPortal(this)">Spravovat předplatné</button>'
          : `<button class="btn btn-gold btn-block" style="margin-top:10px" onclick="startPlanCheckout(this,'${key}')">Přidat platební kartu a prodloužit</button>`)
      :(key==='premium'
        ? `<button class="btn btn-gold btn-block" onclick="switchToPlan(this,'premium')">Vyzkoušet PREMIUM zdarma na 3 měsíce</button>`
        : `<button class="btn btn-ghost btn-block" onclick="switchToPlan(this,'start')">Přejít na START zdarma na 3 měsíce</button>`);}
    else{action=`<button class="btn ${featured?'btn-gold':'btn-ghost'} btn-block" onclick="go('register');pickRole('caregiver')">Vyzkoušet ${p.name} zdarma</button>`;}
    return `<div class="plan-card ${featured?'featured':''}">
      ${featured?'<span class="pl-tag">NEJOBLÍBENĚJŠÍ</span>':''}
      <h3>${planIcon(key,22)} ${p.name}</h3>
      <div class="pl-price">${planPrice(key)>0?fmtMoney(planPrice(key))+' <span>/ měsíc</span>':'Zdarma'}</div>
      ${planPrice(key)>0?'<div class="pl-trial">'+checkSVG()+' Prvních 3 měsíce zdarma</div>':''}
      <div class="pl-sub">${featured?'Pro pečující, kteří chtějí být více vidět.':(planPrice('start')>0?'Pro pečující, kteří začínají.':'Základní tarif zdarma — automaticky po ověření.')}</div>
      <ul>${p.feats.map(f=>`<li>${f}</li>`).join('')}</ul>
      ${action}
    </div>`;}).join('');
  const pm=document.getElementById('planPayInfo');
  if(pm)pm.textContent='';
  const invPanel=document.getElementById('myInvoicesPanel');
  if(invPanel){
    invPanel.hidden=!(isCg&&INVOICES.length);
    if(isCg&&INVOICES.length){
      document.getElementById('myInvCount').textContent=INVOICES.length;
      document.getElementById('myInvBody').innerHTML=INVOICES.map(i=>`
        <tr>
          <td>${esc(i.number)}</td>
          <td>${i.plan==='premium'?'PREMIUM':'START'}</td>
          <td>${Number(i.amountCzk||0).toLocaleString('cs-CZ')} ${esc(i.currency||'CZK')}</td>
          <td>${fmtDate(i.issuedAt)}</td>
          <td><a class="btn btn-ghost btn-sm" href="/api/invoices/${i.id}/pdf">Stáhnout PDF</a></td>
        </tr>`).join('');
    }
  }
}
/* aktivace tarifu po (skutečném nebo mock) zaplacení */
function setPlan(key){
  cgPlanMap[auth.email]=key;const c=CAREGIVERS.find(x=>x.email===auth.email);if(c){c.plan=key;apiSync(api('/caregivers/'+c.id,{method:'PATCH',body:{plan:key}}));}
  renderPricing();renderCare();
  toast(key==='premium'?'Aktivován tarif PREMIUM!':'Aktivován tarif START!',key==='premium'?null:undefined,key==='premium'?diamondSVG(20,'#13A552'):undefined);
}
/* rozhodne, jestli je potřeba potvrzení (downgrade z PREMIUM), a spustí placení kartou pro daný tarif */
function switchToPlan(btn,plan){
  if(!(auth.loggedIn&&auth.role==='caregiver')){go('register');pickRole('caregiver');return;}
  if(plan==='start'&&cgPlan()==='premium'){
    askConfirm({title:'Přejít na START?',icon:arrowDownSVG(),
      message:'Přijdete o odznak Premium a vyšší zobrazení ve vyhledávání. Budete muset znovu zadat platební kartu.',
      confirmLabel:'Přejít na START',onConfirm:()=>startPlanCheckout(btn,plan)});
  }else startPlanCheckout(btn,plan);
}
/* ---- STRIPE: koupě předplatného (START i PREMIUM vyžadují kartu) ---- */
async function startPlanCheckout(btn,plan){
  if(!(auth.loggedIn&&auth.role==='caregiver')){go('register');pickRole('caregiver');return;}
  const orig=btn?btn.textContent:'';
  if(btn){btn.disabled=true;btn.textContent='Přesměrovávám na platbu…';}
  try{
    const r=await api('/billing/checkout',{method:'POST',body:{plan}});
    if(r&&r.url){window.location.href=r.url;return;} // přesměrování na Stripe Checkout
    throw new Error('Platební bránu se nepodařilo otevřít.');
  }catch(e){
    if(btn){btn.disabled=false;btn.textContent=orig;}
    // Stripe není nakonfigurovaný → zatím použij dosavadní (mock) platbu
    if(/503|nakonfigurov/i.test(e.message||'')){openPayment(plan);return;}
    toast(''+(e.message||'Platba se nezdařila.'),'declined');
  }
}
async function openBillingPortal(btn){
  const orig=btn?btn.textContent:'';
  if(btn){btn.disabled=true;btn.textContent='Otevírám…';}
  try{
    const r=await api('/billing/portal',{method:'POST'});
    if(r&&r.url){window.location.href=r.url;return;}
    throw new Error('Portál se nepodařilo otevřít.');
  }catch(e){
    if(btn){btn.disabled=false;btn.textContent=orig;}
    toast(''+(e.message||'Správu předplatného se nepodařilo otevřít.'),'declined');
  }
}
/* návrat ze Stripe Checkout (#pricing?paid=1) — tarif nastaví webhook, počkáme na něj */
async function handleBillingReturn(){
  const h=location.hash||'';
  const q=h.indexOf('?')>=0?h.slice(h.indexOf('?')+1):'';
  if(!/(^|&)paid=1(&|$)/.test(q)&&!/(^|&)canceled=1(&|$)/.test(q))return;
  const planMatch=q.match(/(?:^|&)plan=(start|premium)(?:&|$)/);
  const plan=planMatch?planMatch[1]:'premium';
  const planName=plan==='premium'?'PREMIUM':'START';
  // vyčisti parametry z URL, ať při refreshi nehlásí znovu
  history.replaceState({view:'pricing'},'','#pricing');
  go('pricing');
  if(/canceled=1/.test(q)){toast('Platba byla zrušena.');return;}
  toast(`Platba proběhla. Aktivuji ${planName}…`);
  // webhook může chvíli trvat — pár pokusů obnovit data
  for(let i=0;i<5;i++){
    await new Promise(r=>setTimeout(r,1500));
    try{await bootstrap();updateAuthUI();renderCare();renderPricing();}catch(e){}
    if(cgPlan()===plan){toast(`Aktivován tarif ${planName}!`);return;}
  }
  toast('Platba přijata. Aktivace tarifu se projeví za okamžik.');
}
/* ---- ULOŽENÍ KARTY PRO PŘEDPLATNÉ (záložní mock, dokud Stripe není zapnutý) ---- */
let payTargetPlan='premium';
function openPayment(plan){
  if(!(auth.loggedIn&&auth.role==='caregiver')){go('register');pickRole('caregiver');return;}
  payTargetPlan=plan==='start'?'start':'premium';
  const price=fmtMoney(planPrice(payTargetPlan));
  const payTitle=document.getElementById('payTitle');
  if(payTitle)payTitle.textContent=`Předplatné ${payTargetPlan==='premium'?'PREMIUM':'START'}`;
  document.getElementById('paySub').textContent=`Prvních 3 měsíce zdarma, poté ${price} / měsíc`;
  document.getElementById('payBtn').textContent='Uložit kartu a aktivovat';
  ['payCard','payExp','payCvc','payName'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('payErr').textContent='';
  const m=document.getElementById('payModal');m.classList.add('open');document.body.style.overflow='hidden';
  setTimeout(()=>document.getElementById('payCard').focus(),60);
}
function closePay(){const m=document.getElementById('payModal');if(m&&m.classList.contains('open')){m.classList.remove('open');document.body.style.overflow='';}}
function fmtCard(el){el.value=el.value.replace(/\D/g,'').slice(0,19).replace(/(.{4})/g,'$1 ').trim();}
function fmtExp(el){let v=el.value.replace(/\D/g,'').slice(0,4);if(v.length>=3)v=v.slice(0,2)+'/'+v.slice(2);el.value=v;}
function payConfirm(e){
  e.preventDefault();
  const card=document.getElementById('payCard').value.replace(/\s/g,'');
  const exp=document.getElementById('payExp').value;
  const cvc=document.getElementById('payCvc').value.trim();
  const name=document.getElementById('payName').value.trim();
  const err=document.getElementById('payErr');err.textContent='';
  if(card.length<13||!/^\d+$/.test(card)){err.textContent='Zadejte platné číslo karty.';return false;}
  if(!/^\d{2}\/\d{2}$/.test(exp)){err.textContent='Zadejte platnost ve formátu MM/RR.';return false;}
  if(!/^\d{3,4}$/.test(cvc)){err.textContent='Zadejte CVC (3–4 číslice).';return false;}
  if(name.split(/\s+/).filter(Boolean).length<2){err.textContent='Zadejte jméno držitele karty.';return false;}
  const btn=document.getElementById('payBtn');const orig=btn.textContent;
  btn.disabled=true;btn.textContent='Ukládám kartu…';
  setTimeout(()=>{
    btn.disabled=false;btn.textContent=orig;
    closePay();
    setPlan(payTargetPlan);
  },1100);
  return false;
}
/* odkaz „Ověření" — pečovatelku pošle na formulář, ostatní na přihlášení */
function goVerify(){
  if(auth.loggedIn&&auth.role==='caregiver')go('cg-verify');
  else{toast('Přihlaste se jako pečující a dokončete ověření.');go('login');}
}
const VER_BANNER={
  verified:{cls:'ok',ic:`<span style="color:#2E7D46">${checkCircleSVG(28)}</span>`,t:'Máte ověřený profil',s:'Váš profil je viditelný rodinám ve vyhledávání.'},
  submitted:{cls:'wait',ic:`<span style="color:#B7791F">${svgWrap(28,'<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><path d="M12 8v4.5l2.8 1.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>')}</span>`,t:'Žádost čeká na schválení',s:'Správce kontroluje vaše doklady, zpravidla do 48 hodin.'},
  rejected:{cls:'bad',ic:`<span style="color:#C0473B">${warnSVG(28)}</span>`,t:'Žádost byla zamítnuta',s:'Upravte prosím údaje a odešlete znovu.'},
  pending:{cls:'wait',ic:`<span style="color:#C9A233">${editSVG(28)}</span>`,t:'Dokončete své ověření',s:'Vyplňte formulář a nahrejte osvědčení, abyste se zobrazili rodinám.'}
};
let verifyDocName='';
let verifySelfieName='';
let verifyDocData='';
let verifySelfieData='';
let verifyIdFrontName='';
let verifyIdFrontData='';
let verifyIdBackName='';
let verifyIdBackData='';
/* služby vybrané ve formuláři ověření */
let verifyExtraCerts=[];
let verifyValidTarget='primary';
let verifyServices=[];
let verifyKind='caregiver';
function setVerifyKind(k){
  verifyKind=k==='helper'?'helper':'caregiver';
  [['vfKindCaregiver','caregiver'],['vfKindHelper','helper']].forEach(([id,v])=>{const el=document.getElementById(id);if(!el)return;el.classList.toggle('on',verifyKind===v);el.setAttribute('aria-checked',verifyKind===v?'true':'false');});
  const sec=document.getElementById('vfCertSection');if(sec)sec.hidden=verifyKind==='helper';
  const note=document.getElementById('vfKindNote');if(note)note.hidden=verifyKind!=='helper';
  if(verifyKind==='helper')verifyServices=verifyServices.filter(id=>HELPER_SERVICES.includes(id));
  const btn=document.getElementById('vfSubmitBtn');
  if(btn&&!btn.disabled&&cgStatus()!=='rejected')btn.textContent=verifyKind==='helper'?'Odeslat k ověření totožnosti':'Odeslat k ověření';
  renderVerifyServiceChips();
}
function verifyServiceList(){return verifyKind==='helper'?SERVICES.filter(s=>HELPER_SERVICES.includes(s.id)):SERVICES;}
function renderVerifyServiceChips(){
  const wrap=document.getElementById('vfServices');if(!wrap)return;
  const locked=(cgStatus()==='verified'||cgStatus()==='submitted');
  wrap.innerHTML=verifyServiceList().map(s=>
    `<button type="button" class="cg-serv ${verifyServices.includes(s.id)?'on':''}" ${locked?'disabled':''} onclick="toggleVerifyService('${s.id}')"><span class="cg-serv-check">${checkSVG(13)}</span>${s.name}</button>`).join('');
  const cnt=document.getElementById('vfServCount');if(cnt)cnt.textContent=verifyServices.length;
}
function toggleVerifyService(id){
  const i=verifyServices.indexOf(id);
  if(i<0)verifyServices.push(id);else verifyServices.splice(i,1);
  renderVerifyServiceChips();
}
function setAllVerifyServices(all){
  if(cgStatus()==='verified'||cgStatus()==='submitted')return;
  verifyServices=all?verifyServiceList().map(s=>s.id):[];
  renderVerifyServiceChips();
}
/* obsah nahraných souborů (data URL) — v paměti, klíč `${verId}:doc` / `:selfie` */
const DOC_BLOBS={};
function withWebpName(name){
  const raw=String(name||'obrazek').trim()||'obrazek';
  const base=raw.replace(/\.[^.]+$/,'');
  return `${base}.webp`;
}
/* plátno → data URL fotky. Safari (iPhone) WebP uložit neumí a místo něj vrátí několikanásobně větší PNG,
   které server odmítne jako příliš velké → v takovém případě JPEG na bílém podkladu */
function canvasPhoto(c,q){
  const webp=c.toDataURL('image/webp',q);
  if(webp.startsWith('data:image/webp'))return webp;
  const j=document.createElement('canvas');j.width=c.width;j.height=c.height;
  const x=j.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,j.width,j.height);x.drawImage(c,0,0);
  return j.toDataURL('image/jpeg',q);
}
/* načte fotku nebo PDF jako data URL; fotky zmenší kvůli velikosti. Když to nejde, řekne proč a vrátí prázdný název */
function readVerifyFile(file,done){
  const cb=res=>{done(res);queueVerifyDraft();};
  const fail=msg=>{toast(msg,'declined');cb({name:'',data:''});};
  const isPdf=file.type==='application/pdf'||/\.pdf$/i.test(file.name);
  const isImg=!isPdf&&((file.type||'').startsWith('image/')||/\.(jpe?g|png|webp|hei[cf])$/i.test(file.name));
  if(!isPdf&&!isImg){fail('Nahrajte prosím fotku nebo PDF. Jiné soubory nejde přijmout.');return;}
  if(isPdf&&file.size>7*1024*1024){fail('PDF může mít nejvýše 7 MB. Doklad můžete také vyfotit.');return;}
  const r=new FileReader();
  r.onerror=()=>fail('Soubor se nepodařilo načíst. Vyberte prosím jiný.');
  r.onload=()=>{
    if(isPdf){cb({name:file.name,data:String(r.result).replace(/^data:[^,]*,/,'data:application/pdf;base64,')});return;}
    const img=new Image();
    img.onerror=()=>fail('Fotku se nepodařilo otevřít. Vyfoťte ji prosím znovu nebo vyberte jinou.');
    img.onload=()=>{
      const max=1400;let w=img.width,h=img.height;
      if(w>h){if(w>max){h=Math.round(h*max/w);w=max;}}else{if(h>max){w=Math.round(w*max/h);h=max;}}
      const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h);
      cb({name:withWebpName(file.name),data:canvasPhoto(c,.82)});
    };
    img.src=r.result;
  };
  r.readAsDataURL(file);
}

/* přehled už odeslané žádosti (jen ke čtení) — pečovatelka nemůže poslat novou, ale vidí svou */
function submittedVerificationCard(v){
  const svc=(v.services||[]).map(s=>`<span class="chip">${esc(sName(s))}</span>`).join('');
  const row=(l,r)=>`<div class="vsum-row"><span class="vsum-l">${l}</span><span class="vsum-r">${r}</span></div>`;
  const clock=svgWrap(30,'<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><path d="M12 8v4.5l2.8 1.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>');
  return `
    <div class="vsum-head">
      <span class="vsum-ic" style="color:#B7791F">${clock}</span>
      <div>
        <h3 style="margin:0">Odeslaná žádost o ověření</h3>
        <span style="color:var(--muted);font-size:13px">Dokud ji správce nevyřídí, nelze odeslat novou.</span>
      </div>
    </div>
    <div class="vsum">
      ${row('Stav','<span class="badge wait">Čeká na schválení</span>')}
      ${row('Odesláno',esc(fmtDate(v.date)))}
      ${row('Jméno',esc(v.name||'—'))}
      ${row('Lokalita',esc(v.loc||'—'))}
    </div>
    <button type="button" class="btn btn-ghost btn-block" style="margin-top:18px" onclick="toggleMyVerifyDetail(this)">Zobrazit podrobnosti</button>
    <div id="cgVerifyDetail" style="display:none;margin-top:8px">
      <div class="vsum">
        ${row('Telefon',esc(v.phone||'—'))}
        ${row('Datum narození',esc(v.birthDate?fmtDate(v.birthDate):'—'))}
        ${row('Doklad',esc(v.docType||'—')+(v.docNum?' · č. '+esc(v.docNum):''))}
        ${row('Osvědčení',esc(v.cert||'—')+(v.issuer?'<br><span style="font-weight:400;color:var(--muted);font-size:13px">'+esc(v.issuer)+'</span>':''))}
        ${v.validUntil?row('Platnost do',esc(v.validUntil)):''}
        ${v.fileName?row('Nahraný doklad',esc(v.fileName)):''}
        ${v.refs?row('Reference',esc(v.refs)):''}
        ${v.note?row('Poznámka',esc(v.note)):''}
      </div>
      ${svc?`<div class="vsum-block"><div class="vsum-l" style="margin-bottom:10px">Nabízené služby</div><div style="display:flex;flex-wrap:wrap;gap:8px">${svc}</div></div>`:''}
    </div>`;
}
function toggleMyVerifyDetail(btn){
  const d=document.getElementById('cgVerifyDetail');if(!d)return;
  const show=d.style.display==='none';
  d.style.display=show?'':'none';
  btn.textContent=show?'Skrýt žádost':'Zobrazit žádost';
}
/* ---- ověřená pečovatelka: správa / přidávání osvědčení ---- */
let addCertDocName='',addCertDocData='',addCertValid='';
function myCertifications(){
  const all=[];const seen=new Set();
  VERIFICATIONS.filter(x=>x.email===auth.email&&(x.status==='approved'||x.status==='verified')).forEach(v=>{
    const certs=Array.isArray(v.certifications)&&v.certifications.length?v.certifications:(v.cert?[{name:v.cert,issuer:v.issuer,validUntil:v.validUntil,fileName:v.fileName}]:[]);
    certs.forEach((c,i)=>{
      if(!c||!c.name)return;
      const k=(c.name||'').toLowerCase()+'|'+(c.issuer||'').toLowerCase();
      if(seen.has(k))return;seen.add(k);
      all.push({name:c.name,issuer:c.issuer,validUntil:c.validUntil,fileName:c.fileName,verId:v.id,fileKey:i===0?'doc':('certs:'+(i-1))});
    });
  });
  return all;
}
async function openMyCert(i){
  const c=myCertifications()[i];if(!c)return;
  const title=esc(c.name)+(c.issuer?' — '+esc(c.issuer):'')+(c.validUntil?' (platnost '+esc(c.validUntil)+')':'');
  const sf=await fetchVerFiles(c.verId);
  let data=null;
  if(c.fileKey==='doc')data=sf.doc||DOC_BLOBS[c.verId+':doc'];
  else{const m=String(c.fileKey).match(/^certs:(\d+)$/);if(m)data=(sf.certs&&sf.certs[+m[1]])||DOC_BLOBS[c.verId+':doc:'+m[1]];}
  if(data)openFileViewer(data,title,c.fileName,()=>downloadVerData(data,c.fileName||'osvedceni'));
  else toast('Doklad k tomuto osvědčení není k dispozici.','declined');
}
function renderVerifiedPanel(){
  const certs=myCertifications();
  const pend=VERIFICATIONS.find(v=>v.email===auth.email&&v.status==='submitted');
  const row=(l,r)=>`<div class="vsum-row"><span class="vsum-l">${l}</span><span class="vsum-r">${r}</span></div>`;
  const certRows=certs.length?certs.map((c,i)=>`<div class="vsum-row cert-row" role="button" tabindex="0" onclick="openMyCert(${i})" title="Zobrazit doklad"><span class="vsum-l" style="color:var(--navy-900);font-weight:600">${esc(c.name)}</span><span class="vsum-r" style="display:inline-flex;align-items:center;gap:8px;font-weight:400;color:var(--muted)">${esc(c.issuer||'—')}${c.validUntil?` · ${esc(c.validUntil)}`:''} ${eyeSVG(14)}</span></div>`).join(''):'<div class="vsum-row"><span class="vsum-l">Zatím žádné</span></div>';
  const addBlock=pend
    ? `<div class="verify-banner wait" style="margin-top:18px"><span class="vb-ic" style="color:#B7791F">${svgWrap(26,'<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><path d="M12 8v4.5l2.8 1.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>')}</span><div class="vb-t"><b>Nové osvědčení čeká na schválení</b><span>Správce ho zkontroluje, zpravidla do 48 hodin.</span></div></div>`
    : `<div class="pdiv"></div>
      <h3 style="margin-bottom:4px">Přidat osvědčení</h3>
      <p style="color:var(--muted);font-size:13px;margin-bottom:14px">Po schválení správcem se přidá k vašemu profilu.</p>
      <div class="grid2">
        <div><label class="lbl">Název osvědčení</label><input class="inp" id="acName" placeholder="Kurz první pomoci"></div>
        <div><label class="lbl">Vystavil (instituce)</label><input class="inp" id="acIssuer" placeholder="Český červený kříž"></div>
      </div>
      <div class="grid2" style="margin-top:14px">
        <div><label class="lbl">Platnost do (volitelné)</label><input type="hidden" id="acValid" value="${esc(addCertValid)}"><button type="button" class="inp date-trigger" id="acValidBtn" onclick="openVerifyValidModal('addcert')">${fmtVerifyValidDate(addCertValid)}</button></div>
        <div></div>
      </div>
      <div style="margin-top:14px">
        <label class="lbl">Doklad (sken / foto / PDF)</label>
        <label class="doc-drop"><span id="acDocText"><b>Nahrát soubor</b> — obrázek nebo PDF</span>
          <input type="file" accept="image/*,.pdf" hidden id="acDoc" onchange="onAddCertDoc(event)"></label>
      </div>
      <div class="set-err" id="acErr" style="margin-top:12px"></div>
      <button type="button" class="btn btn-gold" style="margin-top:16px" id="acSubmit" onclick="addCertification()">Přidat osvědčení</button>`;
  return `
    <div class="vsum-head">
      <span class="vsum-ic" style="color:#2E7D46">${svgWrap(28,'<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><path d="m8 12 2.6 2.6L16 9.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>')}</span>
      <div><h3 style="margin:0">Máte ověřený profil</h3>
        <span style="color:var(--muted);font-size:13px">Váš profil je viditelný rodinám ve vyhledávání.</span></div>
    </div>
    <div class="vsum-l" style="margin-bottom:8px">Vaše osvědčení</div>
    <div class="vsum">${certRows}</div>
    ${addBlock}`;
}
function onAddCertDoc(e){
  const f=e.target.files&&e.target.files[0];if(!f)return;
  addCertDocName=f.name;addCertDocData='';
  document.getElementById('acDocText').innerHTML=`${paperclipSVG(15)} <b>${esc(f.name)}</b> — připraveno`;
  readVerifyFile(f,res=>{addCertDocName=res.name;addCertDocData=res.data;document.getElementById('acDocText').innerHTML=res.name?`${paperclipSVG(15)} <b>${esc(res.name)}</b> — připraveno`:'<b>Nahrát soubor</b> — obrázek nebo PDF';});
}
async function addCertification(){
  const g=id=>(document.getElementById(id)||{}).value||'';
  const err=document.getElementById('acErr');if(err)err.textContent='';
  const name=g('acName').trim(),issuer=g('acIssuer').trim(),validUntil=addCertValid||g('acValid').trim();
  if(!name){if(err){err.textContent='Zadejte název osvědčení.';}return;}
  if(!issuer){if(err){err.textContent='Zadejte instituci, která osvědčení vystavila.';}return;}
  if(!addCertDocName){if(err){err.textContent='Nahrajte doklad k osvědčení.';}return;}
  const btn=document.getElementById('acSubmit');if(btn){btn.disabled=true;btn.textContent='Odesílám…';}
  try{
    const r=await api('/certifications',{method:'POST',body:{name,issuer,validUntil,fileName:addCertDocName,fileData:addCertDocData}});
    if(r&&r.verification){VERIFICATIONS.unshift(r.verification);verSeq=Math.max(verSeq,r.verification.id||0);}
    addCertDocName='';addCertDocData='';addCertValid='';
    toast('Osvědčení odesláno správci ke schválení.','success');
    renderCgVerify();renderNav();
  }catch(ex){
    if(btn){btn.disabled=false;btn.textContent='Přidat osvědčení';}
    if(err)err.textContent=(ex&&ex.message)||'Osvědčení se nepodařilo odeslat.';
  }
}
/* ---- formulář ověření (pečovatelka) ---- */
function renderCgVerify(){
  const st=cgStatus();
  let b=VER_BANNER[st]||VER_BANNER.pending;
  if(st==='verified'&&cgPlan()==='premium')b={cls:'ok',ic:diamondSVG(30,'#13A552'),t:'Máte ověřený profil Premium',s:'Máte odznak Premium a vyšší zobrazení ve vyhledávání.'};
  if(st==='verified'&&isHelper(CAREGIVERS.find(x=>x.email===auth.email)))b={cls:'ok',ic:b.ic,t:'Máte ověřený profil – Pomoc nablízku',s:'Váš profil vidí rodiny v záložce Pomoc nablízku. Když doplníte osvědčení níže, budete moct nabízet i odbornou péči.'};
  const rej=VERIFICATIONS.filter(v=>v.email===auth.email&&v.status==='rejected').slice(-1)[0];
  const fix=st==='rejected'&&rej&&isFixReason(rej.reason);
  if(fix)b={cls:'wait',ic:`<span style="color:#B7791F">${editSVG(28)}</span>`,t:'Žádost je potřeba opravit',s:'Opravte prosím tyto body a odešlete žádost znovu:'};
  const reason=fix?`<ul class="vb-fix">${rej.reason.slice(VERIFY_FIX_PREFIX.length).split('; ').filter(Boolean).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:(st==='rejected'&&rej&&rej.reason)?` Důvod: ${esc(rej.reason)}`:'';
  document.getElementById('cgVerifyBanner').innerHTML=
    `<div class="verify-banner ${b.cls}"><span class="vb-ic">${b.ic}</span><div class="vb-t"><b>${b.t}</b><span>${b.s}${reason}</span></div></div>`;
  const form=document.getElementById('cgVerifyForm');
  const submittedBox=document.getElementById('cgVerifySubmitted');
  const aside=document.getElementById('cgVerifyAside');
  const vpanel=document.getElementById('cgVerifiedPanel');
  const hide=el=>{if(el)el.style.display='none';};
  hide(vpanel);
  // Ověřená pečovatelka → schovej formulář i pravý panel, ukaž správu osvědčení
  if(st==='verified'){
    addCertDocName='';addCertDocData='';addCertValid='';
    hide(form);hide(submittedBox);hide(aside);clearVerifyDraft();
    if(vpanel){vpanel.style.display='';vpanel.innerHTML=renderVerifiedPanel();ddRefresh();}
    return;
  }
  if(aside)aside.style.display='';
  // Máš-li odeslanou (čekající) žádost → skryj formulář a ukaž její přehled (jen ke čtení)
  const mine=VERIFICATIONS.find(v=>v.email===auth.email&&v.status==='submitted');
  if(st==='submitted'&&mine&&submittedBox){
    if(form)form.style.display='none';
    submittedBox.style.display='';
    submittedBox.innerHTML=submittedVerificationCard(mine);clearVerifyDraft();
    ddRefresh();
    return;
  }
  if(form)form.style.display='';
  if(submittedBox)submittedBox.style.display='none';
  // předvyplnění: údaje z účtu, případně z minulé (vrácené) žádosti
  const lastMine=VERIFICATIONS.filter(v=>v.email===auth.email).slice(-1)[0]||{};
  const setv=(id,val)=>{const el=document.getElementById(id);if(el)el.value=val==null?'':val;};
  setv('vfName',auth.name||cgProfile.name);
  setv('vfLoc',cgProfile.loc||lastMine.loc||'');
  vfLocGeo=!cgProfile.loc&&lastMine.lat!=null&&lastMine.lng!=null?{lat:lastMine.lat,lng:lastMine.lng}:null;
  setv('vfRate',cgProfile.rate||lastMine.rate||'');
  setv('vfExp',cgProfile.exp||lastMine.exp||'');
  setv('vfDocNum',lastMine.docNum||'');
  setv('vfBirthDate',lastMine.birthDate||'');
  setv('vfRefs',lastMine.refs||'');
  setv('vfNote',lastMine.note||'');
  setv('vfValid','');
  setv('vfCert','');
  setv('vfIssuer','');
  const rules=document.getElementById('vfRules');if(rules)rules.checked=false;
  setVerifyPhoneValue(lastMine.phone||auth.phone||'');
  verifyExtraCerts=[];
  verifyDocName='';verifyDocData='';
  renderVerifyExtraCerts();
  refreshVerifyValidTrigger();
  Object.keys(VF_DROP_TEXT).forEach(id=>{document.getElementById(id).innerHTML=VF_DROP_TEXT[id];});
  ['vfDocLabel','vfSelfieLabel','vfIdFrontLabel','vfIdBackLabel'].forEach(id=>{const el=document.getElementById(id);if(el)el.classList.remove('has-img');});
  verifyDocName='';verifySelfieName='';verifyDocData='';verifySelfieData='';
  verifyIdFrontName='';verifyIdFrontData='';verifyIdBackName='';verifyIdBackData='';
  verifyServices=((cgProfile.services&&cgProfile.services.length)?cgProfile.services:(lastMine.services||[])).slice();
  setVerifyKind(lastMine.kind==='helper'?'helper':'caregiver');
  const btn=document.getElementById('vfSubmitBtn');
  const locked=(st==='verified'||st==='submitted');
  if(form)form.querySelectorAll('input,textarea,select,button').forEach(el=>el.disabled=locked);
  if(btn){btn.disabled=locked;btn.textContent=st==='rejected'?'Odeslat znovu':'Odeslat k ověření';}
  document.getElementById('vfErr').textContent='';
  ddRefresh();refreshVerifyDates();
  startVerifyDraft();
  // e-mail je potřeba potvrdit dřív, než člověk všechno vyplní — jinak se zasekne až při odeslání
  if(auth.loggedIn&&!auth.emailVerified&&!emailVerifyPrompted){emailVerifyPrompted=true;setTimeout(()=>openEmailVerify(),400);}
}
function refreshVerifyDates(){const el=document.getElementById('vfBirthDate');if(el&&el._ddRefresh)el._ddRefresh();}

/* ---- rozepsaný formulář ověření ----
   Uloží se jen do tohoto zařízení (IndexedDB, nejvýš 48 hodin), aby o něj člověk nepřišel po obnovení stránky,
   po návratu z fotoaparátu nebo z e-mailu. Smaže se po odeslání, odhlášení nebo tlačítkem „Začít znovu“. */
const VF_DRAFT_TTL=48*3600*1000;
const VF_DRAFT_FIELDS=['vfName','vfLoc','vfRate','vfExp','vfDocType','vfDocNum','vfBirthDate','vfCert','vfIssuer','vfValid','vfRefs','vfNote'];
let vfDraft=null;        // poslední známý stav (funguje i bez IndexedDB, třeba v anonymním okně)
let vfDraftBase='';      // podoba formuláře hned po otevření — beze změny se nic neukládá
let vfDraftReady=false;  // až po případném obnovení, ať se prázdný formulář neuloží přes rozepsaný
let vfDraftTimer=null;
let vfDraftRun=0;
function vfDraftDb(){
  return new Promise((ok,bad)=>{
    let r;try{r=indexedDB.open('zv-drafts',1);}catch(e){bad(e);return;}
    r.onupgradeneeded=()=>{r.result.createObjectStore('verify');};
    r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error);r.onblocked=()=>bad(new Error('blocked'));
  });
}
async function vfDraftStore(mode,fn){
  const db=await vfDraftDb();
  try{
    return await new Promise((ok,bad)=>{
      const tx=db.transaction('verify',mode);const rq=fn(tx.objectStore('verify'));
      tx.oncomplete=()=>ok(rq&&rq.result);tx.onerror=()=>bad(tx.error);tx.onabort=()=>bad(tx.error);
    });
  }finally{db.close();}
}
function collectVerifyDraft(){
  const fields={};VF_DRAFT_FIELDS.forEach(id=>{const el=document.getElementById(id);if(el)fields[id]=el.value;});
  return {email:auth.email,ts:Date.now(),kind:verifyKind,fields,geo:vfLocGeo,rules:!!document.getElementById('vfRules')?.checked,
    prefix:document.getElementById('vfPhonePrefix')?.value||'',phone:document.getElementById('vfPhone')?.value||'',
    services:verifyServices.slice(),extra:verifyExtraCerts.map(x=>({...x})),
    files:{doc:[verifyDocName,verifyDocData],selfie:[verifySelfieName,verifySelfieData],idf:[verifyIdFrontName,verifyIdFrontData],idb:[verifyIdBackName,verifyIdBackData]}};
}
function verifyDraftSig(d){
  return JSON.stringify([d.kind,d.fields,d.rules,d.prefix,d.phone,d.services,d.extra.map(x=>[x.name,x.issuer,x.validUntil,x.docName,(x.docData||'').length]),Object.values(d.files).map(f=>[f[0],(f[1]||'').length])]);
}
function verifyFormOpen(){
  const form=document.getElementById('cgVerifyForm');
  return !!(vfDraftReady&&form&&form.style.display!=='none'&&document.getElementById('view-cg-verify')?.classList.contains('active'));
}
/* rozepsaný formulář na obrazovce? (pojistka proti automatickému obnovení stránky po nahrání nové verze) */
function verifyFormDirty(){return verifyFormOpen()&&verifyDraftSig(collectVerifyDraft())!==vfDraftBase;}
function queueVerifyDraft(){if(!verifyFormOpen())return;clearTimeout(vfDraftTimer);vfDraftTimer=setTimeout(saveVerifyDraft,500);}
async function saveVerifyDraft(){
  clearTimeout(vfDraftTimer);
  if(!verifyFormOpen()||!auth.email)return;
  const d=collectVerifyDraft(),sig=verifyDraftSig(d);
  if(sig===vfDraftBase||(vfDraft&&vfDraft.email===d.email&&verifyDraftSig(vfDraft)===sig))return;
  vfDraft=d;
  try{await vfDraftStore('readwrite',s=>s.put(d,d.email));}catch(e){console.warn('[draft]',e&&e.message);}
}
async function clearVerifyDraft(){
  clearTimeout(vfDraftTimer);vfDraft=null;vfDraftReady=false;vfDraftRun++;
  try{await vfDraftStore('readwrite',s=>s.clear());}catch(e){}
}
async function startVerifyDraft(){
  const form=document.getElementById('cgVerifyForm');if(!form)return;
  const run=++vfDraftRun;
  vfDraftReady=false;
  const note=document.getElementById('vfDraftNote');if(note)note.hidden=true;
  vfDraftBase=verifyDraftSig(collectVerifyDraft());
  if(!form.dataset.draft){
    form.dataset.draft='1';
    ['input','change','click'].forEach(ev=>form.addEventListener(ev,queueVerifyDraft));
    // odchod k fotoaparátu nebo do e-mailu: mobil může stránku zahodit, proto uložit hned
    document.addEventListener('visibilitychange',()=>{if(document.hidden)saveVerifyDraft();});
    window.addEventListener('pagehide',()=>{saveVerifyDraft();});
  }
  let d=vfDraft&&vfDraft.email===auth.email?vfDraft:null;
  if(!d){try{d=await vfDraftStore('readonly',s=>s.get(auth.email));}catch(e){d=null;}}
  if(run!==vfDraftRun)return; // mezitím se formulář vykreslil znovu
  if(d&&Date.now()-Number(d.ts||0)>VF_DRAFT_TTL){clearVerifyDraft();d=null;vfDraftRun=run;}
  // kdo stihl začít psát dřív, než se úložiště načetlo, tomu se text nepřepíše
  if(d&&verifyDraftSig(collectVerifyDraft())===vfDraftBase){applyVerifyDraft(d);vfDraft=d;if(note)note.hidden=false;}
  vfDraftReady=true;
}
function applyVerifyDraft(d){
  setVerifyKind(d.kind);
  Object.entries(d.fields||{}).forEach(([id,v])=>{const el=document.getElementById(id);if(el)el.value=v;});
  vfLocGeo=d.geo||null;
  const set=(id,v)=>{const el=document.getElementById(id);if(el&&v)el.value=v;};
  set('vfPhonePrefix',d.prefix);const ph=document.getElementById('vfPhone');if(ph)ph.value=d.phone||'';
  const rules=document.getElementById('vfRules');if(rules)rules.checked=!!d.rules;
  verifyServices=(d.services||[]).slice();renderVerifyServiceChips();
  // soubor, který se před odchodem ještě nestihl načíst, je potřeba vybrat znovu
  verifyExtraCerts=(d.extra||[]).map(x=>x.docData?{...x}:{...x,docName:'',docData:''});renderVerifyExtraCerts();
  const f=d.files||{},pick=k=>(f[k]&&f[k][1]?f[k]:['','']);
  [verifyDocName,verifyDocData]=pick('doc');[verifySelfieName,verifySelfieData]=pick('selfie');
  [verifyIdFrontName,verifyIdFrontData]=pick('idf');[verifyIdBackName,verifyIdBackData]=pick('idb');
  setDocDropPreview('vfDocLabel','vfDocText',verifyDocData,verifyDocName,paperclipSVG(15),'připraveno k odeslání');
  setDocDropPreview('vfSelfieLabel','vfSelfieText',verifySelfieData,verifySelfieName,selfieSVG(15),'selfie připraveno');
  setDocDropPreview('vfIdFrontLabel','vfIdFrontText',verifyIdFrontData,verifyIdFrontName,idCardSVG(15));
  setDocDropPreview('vfIdBackLabel','vfIdBackText',verifyIdBackData,verifyIdBackName,idCardSVG(15));
  refreshVerifyValidTrigger();ddRefresh();refreshVerifyDates();
}
async function discardVerifyDraft(){await clearVerifyDraft();renderCgVerify();}
/* výchozí texty polí pro soubory — vrátí se i když se soubor nepodaří načíst */
const VF_DROP_TEXT={
  vfDocText:'<b>Nahrát soubor</b> — fotka, sken nebo PDF',
  vfSelfieText:'<b>Nahrát selfie</b> — potvrzení, že s registrací souhlasíte',
  vfIdFrontText:'<b>Přední strana</b> — foto nebo sken',
  vfIdBackText:'<b>Zadní strana</b> — foto nebo sken'
};
/* po nahrání souboru zobrazí náhled obrázku přímo v poli (u PDF necháme ikonu + název) */
function setDocDropPreview(labelId,spanId,dataUrl,name,fallbackIcon,fallbackSuffix){
  const label=document.getElementById(labelId);
  const span=document.getElementById(spanId);
  const isImg=!!dataUrl&&dataUrl.indexOf('data:image')===0;
  if(label)label.classList.toggle('has-img',isImg);
  if(!span)return;
  if(!name){span.innerHTML=VF_DROP_TEXT[spanId]||'';return;}
  span.innerHTML=isImg
    ? `<span class="doc-drop-preview"><img src="${dataUrl}" alt=""><span class="ddp-overlay">${checkSVG(12)} ${esc(name)} — změnit</span></span>`
    : `${fallbackIcon} <b>${esc(name)}</b>${fallbackSuffix?' — '+fallbackSuffix:''}`;
}
function onVerifyDoc(e){
  const f=e.target.files&&e.target.files[0];if(!f)return;
  verifyDocName=f.name;verifyDocData='';
  document.getElementById('vfDocText').innerHTML=`${paperclipSVG(15)} <b>${esc(f.name)}</b> — připraveno k odeslání`;
  readVerifyFile(f,res=>{verifyDocName=res.name;verifyDocData=res.data;setDocDropPreview('vfDocLabel','vfDocText',res.data,res.name,paperclipSVG(15),'připraveno k odeslání');});
}
function onVerifySelfie(e){
  const f=e.target.files&&e.target.files[0];if(!f)return;
  verifySelfieName=f.name;verifySelfieData='';
  document.getElementById('vfSelfieText').innerHTML=`${selfieSVG(15)} <b>${esc(f.name)}</b> — selfie připraveno`;
  readVerifyFile(f,res=>{verifySelfieName=res.name;verifySelfieData=res.data;setDocDropPreview('vfSelfieLabel','vfSelfieText',res.data,res.name,selfieSVG(15),'selfie připraveno');});
}
function onVerifyIdFront(e){
  const f=e.target.files&&e.target.files[0];if(!f)return;
  verifyIdFrontName=f.name;verifyIdFrontData='';
  document.getElementById('vfIdFrontText').innerHTML=`${idCardSVG(15)} <b>${esc(f.name)}</b>`;
  readVerifyFile(f,res=>{verifyIdFrontName=res.name;verifyIdFrontData=res.data;setDocDropPreview('vfIdFrontLabel','vfIdFrontText',res.data,res.name,idCardSVG(15));});
}
function onVerifyIdBack(e){
  const f=e.target.files&&e.target.files[0];if(!f)return;
  verifyIdBackName=f.name;verifyIdBackData='';
  document.getElementById('vfIdBackText').innerHTML=`${idCardSVG(15)} <b>${esc(f.name)}</b>`;
  readVerifyFile(f,res=>{verifyIdBackName=res.name;verifyIdBackData=res.data;setDocDropPreview('vfIdBackLabel','vfIdBackText',res.data,res.name,idCardSVG(15));});
}
function getVerifyPhoneValue(){
  const prefix=(document.getElementById('vfPhonePrefix')?.value||'+420').trim();
  const local=(document.getElementById('vfPhone')?.value||'').trim();
  return local?cleanPhone(`${prefix} ${local}`):prefix;
}
function setVerifyPhoneValue(phone){
  const raw=cleanPhone(phone);
  const prefixEl=document.getElementById('vfPhonePrefix');
  const phoneEl=document.getElementById('vfPhone');
  if(!prefixEl||!phoneEl)return;
  const match=raw.match(/^(\+(?:42[01]|4[389]|\d{1,3}(?=\s)))\s*(.*)$/);
  if(match){
    prefixEl.value=Array.from(prefixEl.options).some(o=>o.value===match[1])?match[1]:'+420';
    phoneEl.value=match[2]||'';
    return;
  }
  prefixEl.value=window.APP_COUNTRY==='sk'?'+421':'+420';
  phoneEl.value=raw;
}
function renderVerifyExtraCerts(){
  const wrap=document.getElementById('vfExtraCerts');if(!wrap)return;
  wrap.innerHTML=verifyExtraCerts.map((item,idx)=>`
    <div class="pcard" style="padding:18px 18px 16px;margin-top:${idx?12:0}px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px">
        <b>Další osvědčení ${idx+2}</b>
        <button type="button" class="btn btn-ghost" onclick="removeVerifyExtraCertification(${idx})">Odebrat</button>
      </div>
      <div class="grid2" style="margin-top:6px">
        <div><label class="lbl">Název osvědčení nebo kurzu</label><input class="inp" value="${esc(item.name||'')}" oninput="updateVerifyExtraCertification(${idx},'name',this.value)" placeholder="Kurz pečovatelství č. ..."></div>
        <div><label class="lbl">Vystaveno (instituce)</label><input class="inp" value="${esc(item.issuer||'')}" oninput="updateVerifyExtraCertification(${idx},'issuer',this.value)" placeholder="Diakonie ČCE"></div>
      </div>
      <div style="margin-top:14px">
        <label class="lbl">Platnost do</label>
        <button type="button" class="inp date-trigger" onclick="openVerifyValidModal(${idx})">${fmtVerifyValidDate(item.validUntil)}</button>
      </div>
      <div style="margin-top:14px">
        <label class="lbl">Doklad k tomuto osvědčení</label>
        <label class="doc-drop">
          <span>${item.docName?`${paperclipSVG(15)} <b>${esc(item.docName)}</b> — připraveno k odeslání`:'<b>Nahrát soubor</b> — fotka, sken nebo PDF'}</span>
          <input type="file" accept="image/*,.pdf" hidden onchange="onVerifyExtraDoc(event,${idx})">
        </label>
      </div>
    </div>`).join('');
}
function addVerifyExtraCertification(){
  verifyExtraCerts.push({name:'',issuer:'',validUntil:'',docName:'',docData:''});
  renderVerifyExtraCerts();
}
function removeVerifyExtraCertification(idx){
  verifyExtraCerts.splice(idx,1);
  renderVerifyExtraCerts();
}
function updateVerifyExtraCertification(idx,key,value){
  if(!verifyExtraCerts[idx])return;
  verifyExtraCerts[idx][key]=value;
}
function onVerifyExtraDoc(e,idx){
  const item=verifyExtraCerts[idx];
  const f=e.target.files&&e.target.files[0];
  if(!item||!f)return;
  item.docName=f.name;item.docData='';
  renderVerifyExtraCerts();
  readVerifyFile(f,res=>{if(!verifyExtraCerts[idx])return;verifyExtraCerts[idx].docName=res.name;verifyExtraCerts[idx].docData=res.data;renderVerifyExtraCerts();});
}
function getVerifyCertifications(){
  const first={
    name:(document.getElementById('vfCert')?.value||'').trim(),
    issuer:(document.getElementById('vfIssuer')?.value||'').trim(),
    validUntil:(document.getElementById('vfValid')?.value||'').trim(),
    fileName:verifyDocName||''
  };
  return [first].concat(verifyExtraCerts.map(item=>({
    name:String(item.name||'').trim(),
    issuer:String(item.issuer||'').trim(),
    validUntil:String(item.validUntil||'').trim(),
    fileName:String(item.docName||'').trim()
  }))).filter(item=>item.name||item.issuer||item.validUntil);
}
function summarizeVerifyCertifications(certs){
  if(!certs.length)return '';
  return certs.length===1?certs[0].name:`${certs[0].name} + ${certs.length-1} další`;
}
/* „pilulka" dokumentu v admin kartě žádosti — klik otevře náhled na stránce */
function docPill(id,which,icon,label){
  return `<a role="button" tabindex="0" class="doc-pill" onclick="viewVer(${id},'${which}')">${icon}<span>${esc(label)}</span>${eyeSVG(13)}</a>`;
}
function certDocPill(id,idx,icon,label){
  return `<a role="button" tabindex="0" class="doc-pill" onclick="viewVerCert(${id},${idx})">${icon}<span>${esc(label)}</span>${eyeSVG(13)}</a>`;
}
function eyeSVG(s){s=s||14;return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" style="vertical-align:-2px"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.7"/></svg>`;}
function chevDownSVG(s){s=s||16;return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;}
function verifyCertDetails(v){
  if(v&&v.kind==='helper')return '<span class="chip badge-helper">Pomoc nablízku</span> bez certifikátu – jen pomoc v domácnosti, nákupy, společnost a doprovod';
  const certs=Array.isArray(v&&v.certifications)&&v.certifications.length?v.certifications:[{name:v&&v.cert,issuer:v&&v.issuer,validUntil:v&&v.validUntil}];
  return certs.filter(item=>item&&item.name).map(item=>`${esc(item.name)} — ${esc(item.issuer||'—')}${item.validUntil?` (platnost ${esc(item.validUntil)})`:''}${item.fileName?` · doklad ${esc(item.fileName)}`:''}`).join('<br>');
}
function adminDoneVerifyDocs(v){
  const certs=Array.isArray(v.certifications)&&v.certifications.length?v.certifications:[{name:v.cert,issuer:v.issuer,validUntil:v.validUntil,fileName:v.fileName}];
  const docs=[];
  if(v.idFront)docs.push(docPill(v.id,'idfront',idCardSVG(14),'Doklad - přední'));
  if(v.idBack)docs.push(docPill(v.id,'idback',idCardSVG(14),'Doklad - zadní'));
  if(v.selfie)docs.push(docPill(v.id,'selfie',selfieSVG(14),'Selfie'));
  certs.forEach((item,idx)=>{
    if(!item||!item.fileName)return;
    docs.push(idx===0
      ? docPill(v.id,'doc',docIcon(item.fileName),item.name||'Osvědčení')
      : certDocPill(v.id,idx,docIcon(item.fileName),item.name||('Osvědčení '+(idx+1))));
  });
  return docs.join('');
}
const ADM_VER_DONE_OPEN={};
function toggleAdminDoneVerify(id){
  ADM_VER_DONE_OPEN[id]=!ADM_VER_DONE_OPEN[id];
  renderAdminVerify();
}
function renderAdminDoneVerifyDetail(v){
  const svc=(v.services||[]).map(s=>`<span class="chip">${esc(sName2(s))}</span>`).join('');
  const docs=adminDoneVerifyDocs(v);
  return `
    <div class="vreq-fields vdone-fields">
      <div class="vreq-field"><div class="vreq-k">${envelopeSVG()} Kontakt</div><div class="vreq-v">${esc(v.email||'—')}${v.phone?` · ${esc(v.phone)}`:''}</div></div>
      <div class="vreq-field"><div class="vreq-k">${shieldSVG(14)} Identita</div><div class="vreq-v">${esc(v.docType||'—')}${v.docNum?` · č. ${esc(v.docNum)}`:''} · datum narození ${esc(v.birthDate?fmtDate(v.birthDate):'—')}</div></div>
      <div class="vreq-field"><div class="vreq-k">${capSVG(14)} Osvědčení</div><div class="vreq-v">${verifyCertDetails(v)||'—'}</div></div>
      ${(v.services||[]).length?`<div class="vreq-field"><div class="vreq-k">Nabízené služby</div><div class="vreq-chips">${svc}</div></div>`:''}
      ${v.refs?`<div class="vreq-field"><div class="vreq-k">Reference</div><div class="vreq-v">${esc(v.refs)}</div></div>`:''}
      ${v.note?`<div class="vreq-field"><div class="vreq-k">Poznámka pečující osoby</div><div class="vreq-v">${esc(v.note)}</div></div>`:''}
      ${v.reason?`<div class="vreq-field"><div class="vreq-k">Důvod rozhodnutí</div><div class="vreq-v">${esc(v.reason)}</div></div>`:''}
      <div class="vreq-field"><div class="vreq-k">Podáno</div><div class="vreq-v">${fmtDate(v.date)}</div></div>
    </div>
    ${docs?`<div class="vreq-docs vdone-docs">${docs}</div>`:''}`;
}
function fmtVerifyValidDate(iso){
  const m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m?`${m[3]}.${m[2]}.${m[1]}`:'Vybrat datum';
}
function refreshVerifyValidTrigger(){
  const val=document.getElementById('vfValid')?.value||'';
  const btn=document.getElementById('vfValidBtn');
  if(btn)btn.textContent=fmtVerifyValidDate(val);
}
function ensureVerifyValidOptions(){
  const day=document.getElementById('vfValidDay');
  const month=document.getElementById('vfValidMonth');
  const year=document.getElementById('vfValidYear');
  if(!day||day.dataset.ready)return;
  day.dataset.ready='1';
  day.innerHTML='<option value="">--</option>'+Array.from({length:31},(_,i)=>`<option value="${i+1}">${i+1}</option>`).join('');
  month.innerHTML='<option value="">--</option>'+['leden','únor','březen','duben','květen','červen','červenec','srpen','září','říjen','listopad','prosinec'].map((m,i)=>`<option value="${i+1}">${m}</option>`).join('');
  const now=new Date().getFullYear();
  year.innerHTML='<option value="">--</option>'+Array.from({length:41},(_,i)=>`<option value="${now-20+i}">${now-20+i}</option>`).join('');
  [day,month,year].forEach(enhanceSelect);
  ddRefresh();
}
function openVerifyValidModal(idx){
  ensureVerifyValidOptions();
  verifyValidTarget=typeof idx==='number'?idx:(idx==='addcert'?'addcert':'primary');
  const val=verifyValidTarget==='primary'
    ?(document.getElementById('vfValid')?.value||'')
    :(verifyValidTarget==='addcert'?addCertValid
    :((verifyExtraCerts[verifyValidTarget]&&verifyExtraCerts[verifyValidTarget].validUntil)||''));
  const m=String(val).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  document.getElementById('vfValidDay').value=m?String(Number(m[3])):'';
  document.getElementById('vfValidMonth').value=m?String(Number(m[2])):'';
  document.getElementById('vfValidYear').value=m?m[1]:'';
  const modal=document.getElementById('verifyDateModal');
  if(modal){modal.classList.add('open');document.body.style.overflow='hidden';}
}
function closeVerifyValidModal(){
  const modal=document.getElementById('verifyDateModal');
  if(modal&&modal.classList.contains('open')){modal.classList.remove('open');document.body.style.overflow='';}
}
function applyVerifyValidDate(){
  const day=document.getElementById('vfValidDay')?.value||'';
  const month=document.getElementById('vfValidMonth')?.value||'';
  const year=document.getElementById('vfValidYear')?.value||'';
  const value=(!day||!month||!year)?'':`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
  if(verifyValidTarget==='primary'){
    const hidden=document.getElementById('vfValid');
    if(hidden)hidden.value=value;
    refreshVerifyValidTrigger();
  }else if(verifyValidTarget==='addcert'){
    addCertValid=value;
    const hidden=document.getElementById('acValid');if(hidden)hidden.value=value;
    const btn=document.getElementById('acValidBtn');if(btn)btn.textContent=fmtVerifyValidDate(value);
  }else if(verifyExtraCerts[verifyValidTarget]){
    verifyExtraCerts[verifyValidTarget].validUntil=value;
    renderVerifyExtraCerts();
  }
  closeVerifyValidModal();queueVerifyDraft();
}
function clearVerifyValidDate(){
  if(verifyValidTarget==='primary'){
    const hidden=document.getElementById('vfValid');
    if(hidden)hidden.value='';
    refreshVerifyValidTrigger();
  }else if(verifyValidTarget==='addcert'){
    addCertValid='';
    const hidden=document.getElementById('acValid');if(hidden)hidden.value='';
    const btn=document.getElementById('acValidBtn');if(btn)btn.textContent=fmtVerifyValidDate('');
  }else if(verifyExtraCerts[verifyValidTarget]){
    verifyExtraCerts[verifyValidTarget].validUntil='';
    renderVerifyExtraCerts();
  }
  if(document.getElementById('vfValidDay'))document.getElementById('vfValidDay').value='';
  if(document.getElementById('vfValidMonth'))document.getElementById('vfValidMonth').value='';
  if(document.getElementById('vfValidYear'))document.getElementById('vfValidYear').value='';
  closeVerifyValidModal();queueVerifyDraft();
}
/* zviditelní chybu ověřovacího formuláře — text u tlačítka + toast + odscrolluje k ní */
function verifyError(el,msg){
  if(el){el.textContent=msg;el.scrollIntoView({behavior:'smooth',block:'center'});}
  toast(msg,'declined');
}
async function submitVerify(e){
  e.preventDefault();
  const g=id=>document.getElementById(id).value.trim();
  const err=document.getElementById('vfErr');err.textContent='';
  const btn=document.getElementById('vfSubmitBtn');
  const name=g('vfName'),phone=getVerifyPhoneValue(),docNum=g('vfDocNum'),birthDate=g('vfBirthDate');
  const certifications=getVerifyCertifications();
  const services=verifyServices.filter((id,idx,arr)=>arr.indexOf(id)===idx&&SERVICES.some(s=>s.id===id));
  const rate=+g('vfRate');
  if(name.split(/\s+/).filter(Boolean).length<2){verifyError(err,'Zadejte celé jméno a příjmení.');return false;}
  if(!g('vfLoc')){verifyError(err,'Zadejte lokalitu (město nebo okres).');return false;}
  if(!rate||rate<150){verifyError(err,'Zadejte platnou hodinovou sazbu (min. 150 Kč).');return false;}
  if(!isPhone(phone)){verifyError(err,'Zadejte platné telefonní číslo.');return false;}
  if(!docNum){verifyError(err,'Zadejte číslo dokladu totožnosti.');return false;}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)){verifyError(err,'Zadejte datum narození.');return false;}
  if(!verifyIdFrontName){verifyError(err,'Nahrajte prosím přední stranu dokladu totožnosti.');return false;}
  if(!verifyIdBackName){verifyError(err,'Nahrajte prosím zadní stranu dokladu totožnosti.');return false;}
  if(!verifySelfieName){verifyError(err,'Nahrajte prosím selfie pro ověření totožnosti.');return false;}
  const helper=verifyKind==='helper';
  if(!verifyIdFrontData||!verifyIdBackData||!verifySelfieData||(!helper&&((verifyDocName&&!verifyDocData)||verifyExtraCerts.some(it=>it.docName&&!it.docData)))){verifyError(err,'Fotky se ještě připravují. Počkejte prosím chvilku a odešlete žádost znovu.');return false;}
  if(!helper){
    if(!certifications.length){verifyError(err,'Uveďte alespoň jedno osvědčení nebo kurz. Pokud certifikát nemáte, zvolte nahoře „Pomoc nablízku“.');return false;}
    if(certifications.some(item=>!item.name)){verifyError(err,'Doplňte název u každého osvědčení.');return false;}
    if(certifications.some(item=>!item.issuer)){verifyError(err,'Doplňte instituci u každého osvědčení.');return false;}
    if(certifications.some(item=>!item.fileName)){verifyError(err,'Nahrajte doklad u každého osvědčení.');return false;}
  }
  if(helper&&services.some(id=>!HELPER_SERVICES.includes(id))){verifyError(err,'Bez certifikátu můžete nabízet jen pomoc v domácnosti, nákupy, společnost a doprovod k lékaři.');return false;}
  if(!services.length){verifyError(err,'Vyberte alespoň jednu nabízenou službu.');return false;}
  if(!document.getElementById('vfRules').checked){verifyError(err,'Potvrďte prosím pravdivost údajů a souhlas s pravidly.');return false;}
  if(VERIFICATIONS.some(v=>v.email===auth.email&&v.status==='submitted')){verifyError(err,'Už máte žádost čekající na schválení.');return false;}
  // formulář je v pořádku, chybí jen potvrzený e-mail → kód a hned potom se žádost odešle sama
  const resume=()=>{const f=document.getElementById('cgVerifyForm');if(f)submitVerify({preventDefault(){}});};
  if(!auth.emailVerified){err.textContent='Zbývá potvrdit e-mail. Po zadání kódu žádost odešleme.';openEmailVerify({after:resume});return false;}
  const vfGeo=vfLocGeo||{};
  const rec={
    name,email:auth.email,init:initials(name),loc:g('vfLoc'),lat:vfGeo.lat,lng:vfGeo.lng,
    rate,exp:+g('vfExp')||0,phone,
    docType:document.getElementById('vfDocType').value==='pas'?'Cestovni pas':'Obcansky prukaz',docNum,birthDate,
    idFront:verifyIdFrontName,idBack:verifyIdBackName,selfie:verifySelfieName,
    kind:helper?'helper':'caregiver',
    services,cert:helper?'':summarizeVerifyCertifications(certifications),issuer:helper?'':((certifications[0]&&certifications[0].issuer)||''),validUntil:helper?'':((certifications[0]&&certifications[0].validUntil)||''),certifications:helper?[]:certifications,
    fileName:helper?'':verifyDocName,refs:g('vfRefs'),note:g('vfNote'),bio:cgProfile.bio,
    files:{idfront:verifyIdFrontData||'',idback:verifyIdBackData||'',selfie:verifySelfieData||'',doc:helper?'':(verifyDocData||''),certs:helper?[]:verifyExtraCerts.map(it=>it.docData||'').filter(Boolean)},
    status:'submitted',date:new Date().toISOString().slice(0,10)
  };
  if(btn){btn.disabled=true;btn.dataset.label=btn.textContent;btn.textContent='Odesílám...';}
  try{
    const r=await api('/verifications',{method:'POST',body:rec});
    const saved=(r&&r.verification)||Object.assign({id:++verSeq},rec);
    if(saved.id>verSeq)verSeq=saved.id;
    VERIFICATIONS.unshift(saved);
    if(verifyDocData)DOC_BLOBS[saved.id+':doc']=verifyDocData;
    verifyExtraCerts.forEach((item,idx)=>{if(item.docData)DOC_BLOBS[saved.id+':doc:'+idx]=item.docData;});
    if(verifySelfieData)DOC_BLOBS[saved.id+':selfie']=verifySelfieData;
    if(verifyIdFrontData)DOC_BLOBS[saved.id+':idfront']=verifyIdFrontData;
    if(verifyIdBackData)DOC_BLOBS[saved.id+':idback']=verifyIdBackData;
    cgStatusMap[auth.email]='submitted';
    cgProfile.services=services.slice();
    verifyDocName='';verifySelfieName='';verifyDocData='';verifySelfieData='';
    verifyIdFrontName='';verifyIdFrontData='';verifyIdBackName='';verifyIdBackData='';
    clearVerifyDraft();
    persist();
    renderNav();
    toast('Děkujeme! Vaši žádost jsme odeslali ke schválení.','success');
    // krátká pauza, ať uživatel poděkování uvidí, pak zpět na úvodní stránku
    setTimeout(()=>go(landingView()),1200);
  }catch(ex){
    verifyError(err,(ex&&ex.message)?ex.message:'Žádost se nepodařilo odeslat. Zkuste to prosím znovu.');
    if(ex&&ex.reason==='email_not_verified'){auth.emailVerified=false;setTimeout(()=>openEmailVerify({after:resume}),300);}
  }finally{
    if(btn){btn.disabled=false;if(btn.dataset.label)btn.textContent=btn.dataset.label;}
  }
  return false;
}

/* ---- ADMIN: dashboard ---- */
function renderAdminDash(){
  renderAdminMfaNotice();
  setAva(document.getElementById('admDashAva'),auth.photo,initials(auth.name||'Správce systému'));
  const pend=pendingVerCount();
  const verified=CAREGIVERS.filter(c=>c.verified&&!c.suspended).length;
  document.getElementById('admIntro').textContent=pend
    ?`Čeká na vás ${pend} ${pend===1?'žádost':(pend<5?'žádosti':'žádostí')} o ověření.`
    :'Žádné čekající žádosti o ověření.';
  // trendy za 30 dní (mini graf) a změna za posledních 7 dní
  const verDates=VERIFICATIONS.map(v=>v.date);
  const vEmails=new Set(CAREGIVERS.filter(c=>c.verified&&!c.suspended).map(c=>String(c.email||'').toLowerCase()));
  const cgJoined=USERS.filter(u=>u.role==='caregiver'&&vEmails.has(String(u.email||'').toLowerCase())).map(u=>u.joined);
  const famJoined=USERS.filter(u=>u.role==='family').map(u=>u.joined);
  const ordDates=ORDERS.map(o=>o.createdAt||o.date);
  const stats=[
    {ic:'M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5l-8-3Z',v:pend,l:'Čeká na ověření',view:'admin-verify',series:admSeries(verDates,30,false),d:admRecent(verDates,7),u:'nových za 7 dní'},
    {ic:'M20 6 9 17l-5-5',v:verified,l:'Ověření pečující',view:'admin-caregivers',series:admSeries(cgJoined,30,true),d:admRecent(cgJoined,7),u:'za 7 dní'},
    {ic:'M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 20c0-3.5 3-6 6-6s6 2.5 6 6',v:USERS.filter(u=>u.role==='family').length,l:'Registrované rodiny',view:'admin-users',series:admSeries(famJoined,30,true),d:admRecent(famJoined,7),u:'za 7 dní'},
    {ic:'M4 5h16v15H4zM8 2v4M16 2v4M4 9h16',v:ORDERS.length,l:'Objednávek celkem',view:'admin-orders',series:admSeries(ordDates,30,true),d:admRecent(ordDates,7),u:'za 7 dní'}
  ];
  document.getElementById('admStats').innerHTML=stats.map(s=>`
    <div class="stat adm-stat"><div class="stat-top"><span class="sl">${s.l}</span><div class="si">${sIcon(s.ic)}</div></div><div class="sv">${s.v}</div>
      <div class="adm-stat-foot">${s.d>0?`<span class="adm-delta up">+${s.d} ${s.u}</span>`:`<span class="adm-delta">beze změny za 7 dní</span>`}</div>
      ${admSpark(s.series)}
      <button type="button" class="lnk" style="margin-top:10px" onclick="go('${s.view}')">Zobrazit</button>
    </div>`).join('');
  renderAdminAttention();
  renderAdminMoney();
  document.getElementById('admPendBadge').textContent=pend;
  const q=VERIFICATIONS.filter(v=>v.status==='submitted');
  const pendPanel=document.getElementById('admPendPanel');if(pendPanel)pendPanel.hidden=!q.length;
  document.getElementById('admPendPreview').innerHTML=q.length
    ?q.slice(0,4).map(v=>`
      <div class="req">
        ${avaHtml(v.init,userPhotoByEmail(v.email))}
        <div class="ri"><b>${esc(v.name)}</b><div class="rd">${esc(v.loc)} · ${v.exp} let praxe · ${fmtDate(v.date)}</div><span class="rs">${esc(v.cert)}</span></div>
        <div class="req-actions"><button class="btn btn-sm btn-gold" onclick="go('admin-verify')">Zkontrolovat</button></div>
      </div>`).join('')
    :'<div class="empty">Žádné čekající žádosti.</div>';
}

/* ---- ADMIN přehled: trendy, „co potřebuje pozornost“, peníze ---- */
function admYmd(t){const d=new Date(t);return isNaN(d)?null:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function admYm(t){const k=admYmd(t);return k?k.slice(0,7):'';}
/* počty po dnech za posledních `days` dní; cumulative = celkový stav ke dni */
function admSeries(dates,days,cumulative){
  const now=new Date();now.setHours(12,0,0,0);
  const keys=[];for(let i=days-1;i>=0;i--){const d=new Date(now);d.setDate(d.getDate()-i);keys.push(admYmd(d));}
  const cnt={};let before=0;
  dates.forEach(x=>{const k=admYmd(x);if(!k)return;if(k<keys[0])before++;else cnt[k]=(cnt[k]||0)+1;});
  let acc=before;return keys.map(k=>cumulative?(acc+=cnt[k]||0):(cnt[k]||0));
}
function admRecent(dates,days){const lim=Date.now()-days*864e5;return dates.filter(x=>{const t=Date.parse(x);return !isNaN(t)&&t>=lim&&t<=Date.now()+864e5;}).length;}
let admSparkSeq=0;
function admSpark(vals){
  const w=120,h=34,max=Math.max(...vals),min=Math.min(...vals),rng=Math.max(1,max-min);
  const pts=vals.map((v,i)=>[i*(w/Math.max(1,vals.length-1)),h-3-((v-min)/rng)*(h-8)]);
  const line=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ');
  const id='admSp'+(++admSparkSeq);
  return `<svg class="adm-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#DCC086" stop-opacity=".32"/><stop offset="1" stop-color="#DCC086" stop-opacity="0"/></linearGradient></defs><path d="${line} L${w} ${h} L0 ${h} Z" fill="url(#${id})"/><path d="${line}" fill="none" stroke="#DCC086" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}
function renderAdminAttention(){
  const el=document.getElementById('admAttn');if(!el)return;
  const tomorrow=admYmd(Date.now()+864e5);
  const pend=pendingVerCount();
  const pendOrders=ORDERS.filter(o=>o.status==='pending');
  const urgent=pendOrders.filter(o=>String(o.date||'')<=tomorrow).length;
  const now=Date.now(),soon=now+7*864e5;
  const expiring=CAREGIVERS.filter(c=>c.plan&&!c.suspended&&c.trialUntil&&Date.parse(c.trialUntil)>now&&Date.parse(c.trialUntil)<=soon).length;
  const noPlan=CAREGIVERS.filter(c=>c.verified&&!c.suspended&&!c.plan).length;
  const I={
    shield:'<path d="M12 3 5 6v5.5c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    flag:'<path d="M5 21V4M5 4h11l-2 4 2 4H5" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>',
    clock:'<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8"/><path d="M12 7.5V12l3 2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    gem:'<path d="M12 21 3 9.5 6.5 4h11L21 9.5 12 21Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M3 9.5h18" stroke="currentColor" stroke-width="1.7"/>',
    user:'<circle cx="12" cy="8" r="3.6" stroke="currentColor" stroke-width="1.8"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'};
  const items=[
    {n:pend,t:'Žádosti o ověření',d:'Pečující čekají na kontrolu dokladů.',v:'admin-verify',lvl:'hi',ic:I.shield},
    {n:REPORTS.length,t:'Nahlášení ke kontrole',d:'Nahlášené recenze nebo zprávy.',v:'admin-reports',lvl:'hi',ic:I.flag},
    {n:pendOrders.length,t:'Objednávky bez potvrzení',d:urgent?`Z toho ${urgent} s termínem do zítřka.`:'Čekají na reakci pečujících.',v:'admin-orders',lvl:urgent?'hi':'mid',ic:I.clock},
    {n:expiring,t:'Tarify končící do 7 dní',d:'Zkušební nebo ručně nastavený tarif brzy vyprší.',v:'admin-caregivers',lvl:'mid',ic:I.gem},
    {n:noPlan,t:'Ověření pečující bez tarifu',d:'Můžete jim poslat upozornění na tarif.',v:'admin-caregivers',lvl:'low',ic:I.user},
  ].filter(x=>x.n>0);
  const cnt=document.getElementById('admAttnCount');if(cnt)cnt.textContent=items.length;
  el.innerHTML=items.length?items.map(x=>`<button type="button" class="adm-attn-item lvl-${x.lvl}" onclick="go('${x.v}')">
      <span class="adm-attn-ic">${svgWrap(20,x.ic)}</span><span class="adm-attn-tx"><b>${x.t}</b><small>${x.d}</small></span><span class="adm-attn-n">${x.n}</span>
    </button>`).join('')
    :`<div class="adm-attn-ok"><span class="adm-attn-okic">${checkCircleSVG(26)}</span><div><b>Vše vyřízeno</b><span>Nic nečeká na vaši reakci.</span></div></div>`;
}
function renderAdminMoney(){
  const el=document.getElementById('admMoney');if(!el)return;
  const fmt=n=>Math.round(n).toLocaleString('cs-CZ');
  const now=new Date(),cur=admYm(now),prev=admYm(new Date(now.getFullYear(),now.getMonth()-1,15));
  const mEl=document.getElementById('admMoneyMonth');if(mEl)mEl.textContent=now.toLocaleDateString('cs-CZ',{month:'long',year:'numeric'});
  const invSum=m=>INVOICES.filter(i=>admYm(i.issuedAt)===m).reduce((s,i)=>s+(Number(i.amountCzk)||0),0);
  const thisInv=invSum(cur),lastInv=invSum(prev);
  let trend='zatím bez plateb',tcls='';
  if(lastInv>0){const pct=Math.round((thisInv-lastInv)/lastInv*100);trend=`${pct>=0?'+':''}${pct} % proti minulému měsíci`;tcls=pct>=0?'up':'down';}
  else if(thisInv>0){trend='první platby za poslední 2 měsíce';tcls='up';}
  const active=CAREGIVERS.filter(c=>!c.suspended);
  const paying=active.filter(c=>c.plan&&c.hasStripeSubscription);
  const mrrCz=paying.filter(c=>c.country!=='sk').reduce((s,c)=>s+((planPrices.cz||{})[c.plan]||0),0);
  const mrrSk=paying.filter(c=>c.country==='sk').reduce((s,c)=>s+((planPrices.sk||{})[c.plan]||0),0);
  const done=ORDERS.filter(o=>o.status==='done'&&String(o.date||'').slice(0,7)===cur);
  const care=done.reduce((s,o)=>{try{return s+(cg(o.cid)?orderPrice(o):0);}catch(e){return s;}},0);
  const prem=active.filter(c=>c.plan==='premium').length,start=active.filter(c=>c.plan==='start').length,none=active.filter(c=>c.verified&&!c.plan).length;
  const months=[...Array(6)].map((_,k)=>{const d=new Date(now.getFullYear(),now.getMonth()-5+k,15);return {k:admYm(d),l:d.toLocaleDateString('cs-CZ',{month:'short'}).replace('.','')};});
  const bars=months.map(m=>({...m,v:invSum(m.k)})),maxB=Math.max(1,...bars.map(b=>b.v));
  el.innerHTML=`<div class="adm-money-grid">
      <div class="adm-m"><span>Vybráno za tarify</span><b>${fmt(thisInv)} Kč</b><em class="${tcls}">${trend}</em></div>
      <div class="adm-m"><span>Pravidelný příjem měsíčně</span><b>${fmt(mrrCz)} Kč${mrrSk?` <small>+ ${fmt(mrrSk)} €</small>`:''}</b><em>${paying.length} ${paying.length===1?'platící':'platících'} přes Stripe</em></div>
      <div class="adm-m"><span>Obrat péče tento měsíc</span><b>${fmt(care)} Kč</b><em>${done.length} ${done.length===1?'dokončená služba':(done.length>=2&&done.length<=4?'dokončené služby':'dokončených služeb')}</em></div>
    </div>
    <div class="adm-plans"><span class="adm-chip prem">PREMIUM <b>${prem}</b></span><span class="adm-chip">START <b>${start}</b></span><span class="adm-chip off">Bez tarifu <b>${none}</b></span></div>
    <div class="adm-bars" role="img" aria-label="Vybrané platby za tarify za posledních 6 měsíců">${bars.map((b,i)=>`<div class="adm-bar${i===bars.length-1?' cur':''}"><em>${b.v?fmt(b.v):''}</em><i style="--h:${Math.max(3,Math.round(b.v/maxB*100))}%"></i><span>${b.l}</span></div>`).join('')}</div>
    <p class="adm-money-note">Graf: vybrané platby za tarify (faktury) za posledních 6 měsíců.</p>`;
}

/* ---- ADMIN: fronta ověření ---- */
function verBadge(st,reason){
  if(st==='rejected'&&isFixReason(reason))return `<span class="res-badge res-fix">${editSVG(14)} K opravě</span>`;
  const ic=st==='approved'?checkSVG(14)
    :st==='rejected'?'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" style="vertical-align:-2px"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'
    :svgWrap(14,'<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 8v4.5l2.8 1.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>');
  const label=st==='approved'?'Schváleno':st==='rejected'?'Zamítnuto':'Čeká';
  return `<span class="res-badge">${ic} ${label}</span>`;
}
function renderAdminVerify(){
  const q=VERIFICATIONS.filter(v=>v.status==='submitted');
  const done=VERIFICATIONS.filter(v=>v.status!=='submitted');
  document.getElementById('admVerCount').textContent=q.length;
  document.getElementById('admVerQueue').innerHTML=q.length?q.map(v=>`
    <div class="req vreq" style="align-items:flex-start">
      ${avaHtml(v.init,userPhotoByEmail(v.email))}
      <div class="ri">
        <div class="vreq-top">
          <div><b>${esc(v.name)}</b><div class="rd">${esc(v.loc)} - sazba ${v.rate} Kč/hod - ${v.exp} let praxe</div></div>
          <div class="req-actions">
            <button class="btn btn-sm btn-ghost" onclick="downloadWithFx(this,()=>downloadDossier(${v.id}))">${downloadSVG(15)}Stáhnout .zip</button>
            <button class="btn btn-sm btn-ghost" onclick="openVerifyFix(${v.id})">${editSVG(15)}Vyžádat opravu</button>
            <button class="btn btn-sm btn-gold" onclick="approveVerification(${v.id})"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12 5 5 9-11" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Schválit</button>
            <button class="btn btn-sm btn-decline" onclick="rejectVerification(${v.id})"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>Zamítnout</button>
          </div>
        </div>
        <div class="vreq-fields">
          <div class="vreq-field"><div class="vreq-k">${envelopeSVG()} Kontakt</div><div class="vreq-v">${esc(v.email||'—')}${v.phone?' - '+esc(v.phone):''}</div></div>
          <div class="vreq-field"><div class="vreq-k">${shieldSVG(14)} Identita</div><div class="vreq-v">${esc(v.docType||'-')}${v.docNum?' - č. '+esc(v.docNum):''} - datum narození ${esc(v.birthDate?fmtDate(v.birthDate):'—')}</div></div>
          <div class="vreq-field"><div class="vreq-k">${capSVG(14)} Osvědčení</div><div class="vreq-v">${verifyCertDetails(v)}</div></div>
          <div class="vreq-field"><div class="vreq-k">Nabízené služby</div><div class="vreq-chips">${v.services.map(s=>`<span class="chip">${esc(sName2(s))}</span>`).join('')}</div></div>
          ${v.refs?`<div class="vreq-field"><div class="vreq-k">Reference</div><div class="vreq-v">${esc(v.refs)}</div></div>`:''}
          ${v.note?`<div class="vreq-field"><div class="vreq-k">Poznámka</div><div class="vreq-v" style="font-style:italic">"${esc(v.note)}"</div></div>`:''}
        </div>
        <div class="vreq-docs">
          ${v.idFront?docPill(v.id,'idfront',idCardSVG(14),'Doklad - přední'):''}
          ${v.idBack?docPill(v.id,'idback',idCardSVG(14),'Doklad - zadní'):''}
          ${v.selfie?docPill(v.id,'selfie',selfieSVG(14),'Selfie'):''}
          ${v.fileName?docPill(v.id,'doc',docIcon(v.fileName),'Osvědčení'):''}
        </div>
        <span class="rs">Podáno ${fmtDate(v.date)}</span>
      </div>
    </div>`).join(''):'<div class="empty">'+clockSVG(15)+' Žádné čekající žádosti.</div>';
  document.getElementById('admVerDone').innerHTML=done.length?`
    <table class="adm-table"><thead><tr><th>Pečující</th><th>Osvědčení</th><th>Datum</th><th style="text-align:right">Výsledek</th></tr></thead><tbody>
    ${done.slice().reverse().map(v=>{
      const open=!!ADM_VER_DONE_OPEN[v.id];
      return `<tr class="adm-ver-row ${open?'open':''}">
        <td>
          <button type="button" class="adm-ver-toggle" onclick="toggleAdminDoneVerify(${v.id})" aria-expanded="${open?'true':'false'}">
            <span class="adm-ver-toggle-ic">${chevDownSVG(16)}</span>
            <span class="u-cell">${avaHtml(esc(v.init),userPhotoByEmail(v.email))}<span><b>${esc(v.name)}</b><span>${esc(v.loc)}</span></span></span>
          </button>
        </td>
        <td>${esc(v.cert||'—')}</td><td>${fmtDate(v.date)}</td>
        <td style="text-align:right">${verBadge(v.status,v.reason)}</td>
      </tr>
      ${open?`<tr class="adm-ver-detail-row"><td colspan="4"><div class="adm-ver-detail">${renderAdminDoneVerifyDetail(v)}</div></td></tr>`:''}`;
    }).join('')}</tbody></table>`:'<div class="empty">Zatím žádné zpracované žádosti.</div>';
}
/* ---- ADMIN: neověření — mají účet, ale formulář s doklady neodeslali ---- */
const ADM_UNV_PAGE=20;
let ADM_UNVERIFIED=null,admUnvLimit=ADM_UNV_PAGE;
async function loadAdminUnverified(){
  const list=document.getElementById('admUnvList');if(!list)return;
  if(!ADM_UNVERIFIED)list.innerHTML='<div class="empty">Načítám…</div>';
  try{ADM_UNVERIFIED=(await api('/admin/unverified')).people||[];renderAdminUnverified();}
  catch(e){if(!ADM_UNVERIFIED)list.innerHTML='<div class="empty">Seznam se nepodařilo načíst. Zkuste stránku obnovit.</div>';}
}
function renderAdminUnverified(){
  const list=document.getElementById('admUnvList'),more=document.getElementById('admUnvMore');
  if(!list||!ADM_UNVERIFIED)return;
  const q=guideNorm(document.getElementById('admUnvSearch').value.trim()),digits=q.replace(/\D/g,''),f=document.getElementById('admUnvFilter').value;
  const rows=ADM_UNVERIFIED.filter(u=>(!f||u.state===f)&&(!q||guideNorm(u.name+' '+u.email).includes(q)||(digits.length>2&&u.phone.replace(/\D/g,'').includes(digits))));
  document.getElementById('admUnvCount').textContent=rows.length;
  more.hidden=rows.length<=admUnvLimit;
  list.innerHTML=rows.length?rows.slice(0,admUnvLimit).map(u=>`
    <div class="unv-row">
      ${avaHtml(esc(initials(u.name||u.email)),userPhotoByEmail(u.email))}
      <div class="unv-who"><b>${esc(u.name||u.email)}</b><span>${esc(u.email)}</span><span>${u.phone?esc(u.phone):'Telefon neuveden'}</span></div>
      <div class="unv-state"><span class="badge wait">Neověřeno</span><span>${u.state==='email'?'Chybí potvrzení e-mailu i formulář':'Chybí formulář s doklady'}</span><span>${'Registrace'} ${fmtDate(u.createdAt)}</span></div>
      <div class="unv-act">${u.phone?`<a class="btn btn-sm btn-ghost" href="tel:${esc(u.phone.replace(/[^+\d]/g,''))}">Zavolat</a>`:''}<a class="btn btn-sm btn-ghost" href="mailto:${esc(u.email)}">Napsat e-mail</a></div>
    </div>`).join(''):`<div class="empty">${ADM_UNVERIFIED.length?'Filtru nikdo neodpovídá.':'Všichni registrovaní už formulář odeslali.'}</div>`;
}
/* ====== ZIP + XLSX generátor (bez knihoven, offline) ====== */
const CRC_TABLE=(()=>{let c,t=[];for(let n=0;n<256;n++){c=n;for(let k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);t[n]=c>>>0;}return t;})();
function crc32(buf){let c=0xFFFFFFFF;for(let i=0;i<buf.length;i++)c=CRC_TABLE[(c^buf[i])&0xFF]^(c>>>8);return (c^0xFFFFFFFF)>>>0;}
function concatBytes(arrs){let len=arrs.reduce((s,a)=>s+a.length,0),out=new Uint8Array(len),o=0;arrs.forEach(a=>{out.set(a,o);o+=a.length;});return out;}
function dataURLtoBytes(d){const b64=d.slice(d.indexOf(',')+1);const bin=atob(b64);const u=new Uint8Array(bin.length);for(let j=0;j<bin.length;j++)u[j]=bin.charCodeAt(j);return u;}
/* ZIP se â€žstore" metodou (bez komprese); files=[{name,data:Uint8Array}] -> Uint8Array */
function zipStore(files){
  const enc=new TextEncoder();const chunks=[],central=[];let offset=0;
  files.forEach(f=>{
    const nb=enc.encode(f.name),data=f.data,crc=crc32(data);
    const lh=new Uint8Array(30+nb.length),dv=new DataView(lh.buffer);
    dv.setUint32(0,0x04034b50,true);dv.setUint16(4,20,true);dv.setUint16(6,0x0800,true);
    dv.setUint16(8,0,true);dv.setUint16(10,0,true);dv.setUint16(12,0,true);
    dv.setUint32(14,crc,true);dv.setUint32(18,data.length,true);dv.setUint32(22,data.length,true);
    dv.setUint16(26,nb.length,true);dv.setUint16(28,0,true);lh.set(nb,30);
    chunks.push(lh,data);
    const cd=new Uint8Array(46+nb.length),cv=new DataView(cd.buffer);
    cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);
    cv.setUint16(8,0x0800,true);cv.setUint16(10,0,true);cv.setUint16(12,0,true);cv.setUint16(14,0,true);
    cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);
    cv.setUint16(28,nb.length,true);cv.setUint32(42,offset,true);cd.set(nb,46);
    central.push(cd);offset+=lh.length+data.length;
  });
  const cs=central.reduce((s,c)=>s+c.length,0);
  const end=new Uint8Array(22),ev=new DataView(end.buffer);
  ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);
  ev.setUint32(12,cs,true);ev.setUint32(16,offset,true);
  return concatBytes([...chunks,...central,end]);
}
/* minimální .xlsx z řádků (pole polí) -> Uint8Array */
function xlsxFromRows(rows){
  const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const col=i=>{let s='';i++;while(i>0){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26);}return s;};
  const body=rows.map((r,ri)=>`<row r="${ri+1}">${r.map((c,ci)=>`<c r="${col(ci)}${ri+1}" t="inlineStr"><is><t xml:space="preserve">${esc(c)}</t></is></c>`).join('')}</row>`).join('');
  const sheet=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="22" customWidth="1"/><col min="2" max="2" width="60" customWidth="1"/></cols><sheetData>${body}</sheetData></worksheet>`;
  const wb=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Žádost" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const wbr=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
  const rels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const ct=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`;
  const enc=new TextEncoder();
  return zipStore([
    {name:'[Content_Types].xml',data:enc.encode(ct)},
    {name:'_rels/.rels',data:enc.encode(rels)},
    {name:'xl/workbook.xml',data:enc.encode(wb)},
    {name:'xl/_rels/workbook.xml.rels',data:enc.encode(wbr)},
    {name:'xl/worksheets/sheet1.xml',data:enc.encode(sheet)}
  ]);
}
function slug(s){return (s||'zadost').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'').toLowerCase();}
/* plnicí efekt tlačítka → akce (např. přesměrování) */
function fillThen(btn,fn,delay){
  if(!btn||btn.classList.contains('dl-busy'))return;
  btn.disabled=true;btn.classList.add('dl-busy');
  setTimeout(function(){btn.classList.remove('dl-busy');btn.disabled=false;if(fn)fn();},delay||950);
}
/* progress lišta pod nav odkazem → poté spustí akci */
function navProgress(el,fn,delay){
  if(!el||el.classList.contains('nav-busy'))return;
  el.classList.add('nav-busy');
  setTimeout(function(){el.classList.remove('nav-busy');if(fn)fn();},delay||850);
}
/* ---------- INTERAKTIVNÍ PRŮVODCE („Proveďte mě") ---------- */
/* otevře profil první nalezené pečovatelky (pro krok průvodce) */
function tourFirstCgId(){
  const card=document.querySelector('#careGrid .care-card[onclick]');
  if(!card)return null;
  const m=/openProfile\((\d+)\)/.exec(card.getAttribute('onclick')||'');
  return m?+m[1]:null;
}
function tourOpenFirstProfile(){const id=tourFirstCgId();if(id!=null)openProfile(id);else go('search');}
const TOUR_STEPS=[
  {view:'home',sel:'#navCta',
   title:'1. Najděte pomoc',
   text:'Začneme tady. Tohle žluté tlačítko „Najít pečující" otevře seznam pečujících. Klikněte na „Další" a ukážu vám to.'},
  {view:'search',sel:'#q',
   title:'2. Co hledáte?',
   text:'Sem můžete napsat své město nebo druh péče. Nemusíte ale psát nic — i tak uvidíte všechny pečující ve svém okolí.'},
  {view:'search',sel:'#careGrid .care-card',
   title:'3. Prohlédněte si pečující',
   text:'Tady jsou profily pečujících. U každého je fotka, hvězdičky (spokojenost rodin) a cena za hodinu.'},
  {view:'search',sel:'#careGrid .care-card .btn-gold',
   title:'4. Otevřete profil',
   text:'Až se vám některá zalíbí, klikněte na žluté tlačítko „Zobrazit profil". Ukážu vám, jak vypadá.'},
  {action:tourOpenFirstProfile,sel:'#view-profile .book-aside .btn-gold',
   title:'5. Objednejte péči',
   text:'Tady je vše o vybraném profilu — zkušenosti, recenze i ceny. Až budete chtít, kliknete na žluté tlačítko „Objednat službu".'},
  {sel:null,
   title:'6. Rychlá registrace',
   text:'Před první objednávkou vás požádáme o krátkou bezplatnou registraci — stačí jméno, e-mail a heslo. Je to kvůli vašemu bezpečí. Potom se vrátíte rovnou k objednávce.'},
  {sel:null,
   title:'A to je vše! '+smileSVG(20),
   text:'Nakonec už jen vyberete den a čas a kliknete na „Rezervovat". S pečující osobou si můžete kdykoli napsat přes „Zprávy" a všechny termíny najdete v „Moje objednávky". Průvodce si můžete kdykoli pustit znovu.'}
];
/* kroky průvodce pro pečovatelky */
const TOUR_STEPS_CG=[
  {action:function(){go('register');pickRole('caregiver');},sel:'#role-caregiver',
   title:'1. Zvolte „Pečující"',
   text:'Při registraci nahoře vyberte „Pečující". Tím si založíte účet pro poskytování péče. Registrace je zdarma.'},
  {sel:'#registerForm',
   title:'2. Vyplňte své údaje',
   text:'Zadejte jméno, e-mail, telefon a heslo. Zabere to jen chvilku a hned můžete pokračovat.'},
  {sel:null,
   title:'3. Ověření totožnosti',
   text:'Po registraci nahrajete doklad totožnosti a případně certifikát. Náš tým vás ověří — ověření pečující mají u profilu odznak důvěry a vidí je více rodin.'},
  {sel:null,
   title:'4. Nabídka a kalendář',
   text:'Ve svém profilu nastavíte, jaké služby nabízíte a za kolik. V kalendáři jednoduše označíte, kdy máte volno.'},
  {sel:null,
   title:'A můžete pomáhat! '+smileSVG(20),
   text:'Rodiny vás samy osloví, vy jen potvrdíte termín. Rodina vám platí přímo, bez provize. Průvodce si můžete kdykoli pustit znovu.'}
];
let tourIdx=-1;
let tourSteps=TOUR_STEPS;
function tourClearSpot(){document.querySelectorAll('.tour-spot').forEach(e=>e.classList.remove('tour-spot'));}
function tourEnd(){
  tourClearSpot();
  const b=document.getElementById('tourBox');if(b)b.remove();
  tourIdx=-1;
}
function tourStart(steps){tourSteps=steps||TOUR_STEPS;tourIdx=-1;tourGoto(0);}
function tourGoto(i){
  tourClearSpot();
  if(i<0||i>=tourSteps.length){tourEnd();return;}
  tourIdx=i;
  const s=tourSteps[i];
  if(s.action)s.action();
  else if(s.view)go(s.view);
  const wait=(s.action||s.view)?320:80;
  setTimeout(function(){
    let el=s.sel?document.querySelector(s.sel):null;
    if(el){el.classList.add('tour-spot');el.scrollIntoView({behavior:'smooth',block:'center'});}
    tourRenderBox(s,i);
  },wait);
}
function tourRenderBox(s,i){
  let box=document.getElementById('tourBox');
  if(!box){box=document.createElement('div');box.id='tourBox';box.className='tour-box';box.setAttribute('role','dialog');box.setAttribute('aria-live','polite');document.body.appendChild(box);}
  const last=i===tourSteps.length-1;
  const first=i===0;
  box.innerHTML=
    '<div class="tb-step">Krok '+(i+1)+' z '+tourSteps.length+'</div>'+
    '<h4>'+s.title+'</h4>'+
    '<p>'+s.text+'</p>'+
    '<div class="tb-actions">'+
      '<button class="tb-skip" onclick="tourEnd()">Ukončit průvodce</button>'+
      '<div class="right">'+
        (first?'':'<button class="btn btn-ghost" onclick="tourGoto('+(i-1)+')">Zpět</button>')+
        '<button class="btn btn-gold" onclick="'+(last?'tourEnd()':'tourGoto('+(i+1)+')')+'">'+(last?'Hotovo':'Další')+'</button>'+
      '</div>'+
    '</div>';
}
/* přepínač na stránce „Jak to funguje" (rodiny / pečovatelky) */
function howtoTab(which){
  const fam=which==='family';
  document.getElementById('htTabFamily').classList.toggle('on',fam);
  document.getElementById('htTabCaregiver').classList.toggle('on',!fam);
  document.getElementById('htTabFamily').setAttribute('aria-selected',fam);
  document.getElementById('htTabCaregiver').setAttribute('aria-selected',!fam);
  document.getElementById('htPaneFamily').classList.toggle('on',fam);
  document.getElementById('htPaneCaregiver').classList.toggle('on',!fam);
}
/* plnicí efekt tlačítka → stažení → „✓ Staženo" → návrat */
function downloadWithFx(btn,fn){
  if(!btn){fn();return;}
  if(btn.classList.contains('dl-busy')||btn.classList.contains('dl-done'))return;
  const orig=btn.innerHTML;
  btn.disabled=true;btn.classList.add('dl-busy');
  setTimeout(()=>{
    try{fn();}catch(e){}
    btn.classList.remove('dl-busy');btn.classList.add('dl-done');
    btn.innerHTML='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12 5 5 9-11" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Staženo';
    setTimeout(()=>{btn.classList.remove('dl-done');btn.innerHTML=orig;btn.disabled=false;},1700);
  },950);
}
/* stáhne ZIP složku: Excel s údaji + přiložené soubory (doklad, selfie) */
async function downloadDossier(id){
  const v=VERIFICATIONS.find(x=>x.id===id);if(!v)return;
  const enc=new TextEncoder();
  const certs=Array.isArray(v.certifications)&&v.certifications.length?v.certifications:[{name:v.cert,issuer:v.issuer,validUntil:v.validUntil,fileName:v.fileName}];
  const rows=[
    ['ZENVORIA — žádost o ověření pečující osoby',''],
    ['',''],
    ['Jméno',v.name],['E-mail',v.email],['Telefon',v.phone||''],['Datum narození',v.birthDate||''],
    ['Lokalita',v.loc],['Hodinová sazba (Kč)',String(v.rate)],['Praxe (let)',String(v.exp)],
    ['Doklad totožnosti',(v.docType||'')+(v.docNum?' č. '+v.docNum:'')],['Doklad přední (soubor)',v.idFront||''],['Doklad zadní (soubor)',v.idBack||''],['Selfie (soubor)',v.selfie||''],
    ['Osvědčení',certs.map(item=>`${item.name||''}${item.issuer?` — ${item.issuer}`:''}${item.validUntil?` (${item.validUntil})`:''}`).join(' | ')],['Vystavil',v.issuer||''],['Platnost do',v.validUntil||''],
    ['Doklad (soubor)',v.fileName||''],['Služby',(v.services||[]).map(sName2).join(', ')],
    ['Reference',v.refs||''],['Poznámka',v.note||''],
    ['Podáno',v.date||''],['Stav',v.status||'']
  ];
  const files=[{name:'udaje.xlsx',data:xlsxFromRows(rows)}];
  // skutečné přílohy ze serveru (admin); fallback DOC_BLOBS (stejná session)
  const sf=await fetchVerFiles(id);
  const pick=k=>sf[k]||DOC_BLOBS[id+':'+k]||null;
  const addFile=(data,nm,k)=>{
    if(data){files.push({name:'prilohy/'+(nm||k),data:dataURLtoBytes(data)});}
    else if(nm){files.push({name:'prilohy/'+nm.replace(/\.[^.]+$/,'')+'.txt',data:enc.encode('Soubor není k dispozici (demo).')});}
  };
  addFile(pick('idfront'),v.idFront,'doklad-predni');
  addFile(pick('idback'),v.idBack,'doklad-zadni');
  addFile(pick('selfie'),v.selfie,'selfie');
  addFile(pick('doc'),(certs[0]&&certs[0].fileName)||v.fileName,'osvedceni-1');
  (sf.certs||[]).forEach((d,i)=>{const nm=(certs[i+1]&&certs[i+1].fileName)||('osvedceni-'+(i+2));addFile(d||DOC_BLOBS[id+':doc:'+i],nm,'osvedceni-'+(i+2));});
  const zip=zipStore(files);
  const blob=new Blob([zip],{type:'application/zip'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='overeni-'+slug(v.name)+'.zip';
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  toast('Stahuji složku '+a.download);
}
/* ikona podle přípony souboru (SVG) */
function docIcon(name){
  const e=(name||'').toLowerCase().split('.').pop();
  if(['jpg','jpeg','png','gif','webp','heic','bmp'].includes(e))return imageSVG(14);
  if(e==='pdf')return pdfSVG(14);
  if(['doc','docx','odt','rtf'].includes(e))return editSVG(14);
  if(e==='txt')return docSVG(14);
  return paperclipSVG(14);
}
/* stažení nahraného dokladu / selfie pro kontrolu adminem */
/* přílohy žádosti ze serveru (data URL) — cache, ať se nestahují opakovaně */
const VER_FILES_CACHE={};
async function fetchVerFiles(id){
  if(VER_FILES_CACHE[id])return VER_FILES_CACHE[id];
  try{const r=await api('/verifications/'+id+'/files');const f=(r&&r.files)||{};VER_FILES_CACHE[id]=f;return f;}catch(e){return {};}
}
/* otevře přílohu žádosti v náhledu na stránce (obrázek / PDF) místo stahování */
async function viewVer(id,which){
  const v=VERIFICATIONS.find(x=>x.id===id);if(!v)return;
  const labels={idfront:'Doklad - přední strana',idback:'Doklad - zadní strana',selfie:'Selfie',doc:'Osvědčení'};
  const name=which==='selfie'?v.selfie:(which==='idfront'?v.idFront:(which==='idback'?v.idBack:v.fileName));
  const sf=await fetchVerFiles(id);
  const data=sf[which]||DOC_BLOBS[id+':'+which];
  if(!data){toast('Soubor není k dispozici (žádost byla podána před uložením příloh).','declined');return;}
  openFileViewer(data,labels[which]||name||'Náhled',name,()=>downloadVerData(data,name||which));
}
async function viewVerCert(id,idx){
  const v=VERIFICATIONS.find(x=>x.id===id);if(!v)return;
  const certs=Array.isArray(v.certifications)&&v.certifications.length?v.certifications:[{name:v.cert,issuer:v.issuer,validUntil:v.validUntil,fileName:v.fileName}];
  const item=certs[idx];if(!item)return;
  const sf=await fetchVerFiles(id);
  const data=idx===0?(sf.doc||DOC_BLOBS[id+':doc']):((sf.certs&&sf.certs[idx-1])||DOC_BLOBS[id+':doc:'+(idx-1)]);
  if(!data){toast('Soubor není k dispozici (žádost byla podána před uložením příloh).','declined');return;}
  const name=item.fileName||('osvedceni-'+(idx+1));
  openFileViewer(data,item.name||'Osvědčení',name,()=>downloadVerData(data,name));
}
function downloadVerData(data,fname){
  const a=document.createElement('a');a.href=data;a.download=fname||'soubor';
  document.body.appendChild(a);a.click();a.remove();
}
/* lehký modal pro náhled obrázku/PDF přímo na stránce */
function openFileViewer(data,title,fname,onDownload){
  const isPdf=/^data:application\/pdf/i.test(data);
  const ov=document.createElement('div');ov.className='file-viewer';
  const body=isPdf?`<iframe src="${data}"></iframe>`:`<img src="${data}" alt="${esc(title||'')}">`;
  ov.innerHTML=`<div class="fv-card" onclick="event.stopPropagation()">
    <div class="fv-head"><b>${esc(title||'Náhled')}</b>
      <div style="display:flex;gap:8px;align-items:center">
        <button type="button" class="btn btn-ghost btn-sm fv-dl">${downloadSVG(14)} Stáhnout</button>
        <button type="button" class="fv-close" aria-label="Zavřít">×</button>
      </div>
    </div>
    <div class="fv-body">${body}</div>
  </div>`;
  const close=()=>{ov.remove();document.body.style.overflow='';};
  ov.onclick=close;
  ov.querySelector('.fv-close').onclick=close;
  ov.querySelector('.fv-dl').onclick=()=>{if(onDownload)onDownload();};
  document.addEventListener('keydown',function esc2(e){if(e.key==='Escape'){close();document.removeEventListener('keydown',esc2);}});
  document.body.appendChild(ov);document.body.style.overflow='hidden';
}
async function downloadVer(id,which){
  const v=VERIFICATIONS.find(x=>x.id===id);if(!v)return;
  const name=which==='selfie'?v.selfie:(which==='idfront'?v.idFront:(which==='idback'?v.idBack:v.fileName));
  const sf=await fetchVerFiles(id);
  const data=sf[which]||DOC_BLOBS[id+':'+which];
  let href,fname=name||(which+'.txt');
  if(data){href=data;}
  else{
    const txt=`ZENVORIA — ukázkový doklad (demo)\n\n`+
      `Pečující: ${v.name}\nE-mail: ${v.email}\nTelefon: ${v.phone||'—'}\n`+
      `Typ souboru: ${which==='selfie'?'Selfie pro ověření identity':'Doklad / osvědčení'}\n`+
      `Název: ${name||'—'}\nDoklad totožnosti: ${v.docType||'—'} č. ${v.docNum||'—'}\n\n`+
      `Pozn.: Skutečný soubor nahrála pečující osoba ve svém prohlížeči. Tento zástupný soubor `+
      `se generuje u demo žádostí nebo po obnovení stránky.`;
    href='data:text/plain;charset=utf-8,'+encodeURIComponent(txt);
    fname=(name?name.replace(/\.[^.]+$/,''):'demo-doklad')+'.txt';
  }
  const a=document.createElement('a');a.href=href;a.download=fname;
  document.body.appendChild(a);a.click();a.remove();
  toast('Stahuji '+fname);
}
function approveVerification(id){
  const v=VERIFICATIONS.find(x=>x.id===id);if(!v)return;
  askConfirm({
    title:'Schválit ověření?',
    message:v.kind==='helper'?`${v.name} – profil bude zveřejněný v Pomoci nablízku (ověřená identita, bez certifikátu).`:`${v.name} – profil bude ověřený a zveřejněný v katalogu pečujících.`,
    icon:checkCircleSVG(),confirmLabel:'Schválit a zveřejnit',
    onConfirm:()=>doApproveVerification(id)
  });
}
function doApproveVerification(id){
  const v=VERIFICATIONS.find(x=>x.id===id);if(!v)return;
  v.status='approved';
  // přidat (nebo aktualizovat) pečovatelku ve veřejném seznamu
  let c=CAREGIVERS.find(x=>x.email===v.email);
  if(c){c.verified=true;c.suspended=false;c.status='verified';c.idVerified=true;c.cert=v.kind!=='helper'||!!c.cert;}
  else{
    CAREGIVERS.push({id:++cgSeq,name:v.name,email:v.email,init:v.init,loc:v.loc,rate:v.rate,
      rating:5.0,reviews:0,exp:v.exp,services:v.services.slice(),verified:true,cert:v.kind!=='helper',idVerified:true,
      suspended:false,status:'verified',plan:cgPlanMap[v.email]||null,langs:['Čeština'],
      priceType:'hod',dayRate:v.rate*8,radius:10,kmPrice:0,bio:v.bio||''});
  }
  cgStatusMap[v.email]='verified';
  apiSync(api('/verifications/'+id+'/approve',{method:'POST'}).then(()=>bootstrap()).then(()=>{renderAdminVerify();renderNav();renderCare();}));
  renderAdminVerify();renderNav();renderCare();
  toast(`<b>${esc(v.name)}</b> – ověření je schválené a profil zveřejněný.`,'success');
}
function rejectVerification(id){
  const v=VERIFICATIONS.find(x=>x.id===id);if(!v)return;
  askConfirm({
    title:'Zamítnout žádost?',
    message:`Žádost ${v.name} bude zamítnuta. Uvedený důvod uvidí pečující.`,
    icon:warnSVG(),danger:true,confirmLabel:'Zamítnout žádost',
    input:{label:'Důvod zamítnutí',value:'Nečitelné nebo neplatné osvědčení.',placeholder:'Napište důvod, který uvidí pečující…'},
    onConfirm:(reason)=>doRejectVerification(id,reason)
  });
}
function doRejectVerification(id,reason){
  const v=VERIFICATIONS.find(x=>x.id===id);if(!v)return;
  v.status='rejected';v.reason=(reason||'').trim()||'Bez uvedení důvodu.';
  cgStatusMap[v.email]='rejected';
  apiSync(api('/verifications/'+id+'/reject',{method:'POST',body:{reason:v.reason}}));
  renderAdminVerify();renderNav();
  toast(`Žádost <b>${esc(v.name)}</b> byla zamítnuta.`,'error');
}

/* ---- ADMIN: vrácení žádosti k opravě (pečovatelce přijde e-mail se seznamem) ---- */
const VERIFY_FIX_PREFIX='K opravě: ';
function isFixReason(r){return typeof r==='string'&&r.indexOf(VERIFY_FIX_PREFIX)===0;}
const VERIFY_FIX_OPTS=[
  ['idfront','Doklad – přední strana','nečitelný, oříznutý nebo neplatný'],
  ['idback','Doklad – zadní strana','nečitelný, oříznutý nebo neplatný'],
  ['selfie','Selfie','není vidět obličej nebo neodpovídá dokladu'],
  ['data','Údaje o dokladu','číslo dokladu nebo datum narození nesouhlasí'],
  ['cert','Osvědčení','chybí, je nečitelné nebo neplatné'],
  ['profile','Údaje v profilu','jméno, lokalita, sazba nebo praxe'],
];
let verifyFixId=null;
function openVerifyFix(id){
  const v=VERIFICATIONS.find(x=>x.id===id);if(!v)return;
  verifyFixId=id;
  let m=document.getElementById('verifyFixModal');
  if(!m){
    m=document.createElement('div');m.className='modal';m.id='verifyFixModal';
    m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');m.setAttribute('aria-labelledby','vfxTitle');
    document.body.appendChild(m);
  }
  m.style.zIndex='1900';
  m.innerHTML=`<div class="modal-scrim" onclick="closeVerifyFix()"></div>
    <div class="modal-card vfx-card">
      <div class="cf-ic" style="color:#C9A233">${editSVG(30)}</div>
      <h3 id="vfxTitle">Vyžádat opravu žádosti</h3>
      <p class="msub"><b>${esc(v.name)}</b> dostane e-mail na ${esc(v.email||'—')} se seznamem, co je potřeba opravit. Žádost se jí vrátí a může ji poslat znovu.</p>
      <div class="vfx-k">Co je špatně</div>
      <div class="vfx-opts">${VERIFY_FIX_OPTS.map(([k,t,d])=>`<label class="vfx-opt"><input type="checkbox" value="${k}" onchange="vfxSync()"><span class="vfx-box">${checkSVG(13)}</span><span><b>${t}</b><small>${d}</small></span></label>`).join('')}</div>
      <label class="vfx-k" for="vfxMsg">Zpráva pro pečující osobu <span>(nepovinné)</span></label>
      <textarea id="vfxMsg" class="inp" rows="3" maxlength="800" placeholder="Např. Na fotce dokladu je odlesk a není čitelné číslo. Vyfoťte ho prosím znovu na denním světle." oninput="vfxSync()"></textarea>
      <div class="vfx-err" id="vfxErr"></div>
      <div class="cf-actions">
        <button class="btn btn-ghost" type="button" onclick="closeVerifyFix()">Zrušit</button>
        <button class="btn btn-gold" type="button" id="vfxSend" onclick="sendVerifyFix()" disabled>${mailSVGfx()}Odeslat e-mail</button>
      </div>
    </div>`;
  m.classList.add('open');document.body.style.overflow='hidden';
  setTimeout(()=>{const f=m.querySelector('.vfx-opt input');if(f)f.focus();},60);
}
function mailSVGfx(){return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" stroke-width="2"/><path d="m4 7 8 6 8-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';}
function vfxState(){
  const m=document.getElementById('verifyFixModal');if(!m)return{issues:[],message:''};
  return{issues:[...m.querySelectorAll('.vfx-opt input:checked')].map(i=>i.value),message:(document.getElementById('vfxMsg').value||'').trim()};
}
function vfxSync(){const st=vfxState();const b=document.getElementById('vfxSend');if(b)b.disabled=!(st.issues.length||st.message);const e=document.getElementById('vfxErr');if(e)e.textContent='';}
function closeVerifyFix(){
  const m=document.getElementById('verifyFixModal');
  if(m)m.classList.remove('open');
  document.body.style.overflow=document.querySelector('.modal.open')?'hidden':'';
  verifyFixId=null;
}
async function sendVerifyFix(){
  const id=verifyFixId;const v=VERIFICATIONS.find(x=>x.id===id);if(!v)return;
  const st=vfxState();if(!st.issues.length&&!st.message)return;
  const btn=document.getElementById('vfxSend');if(btn){btn.disabled=true;btn.textContent='Odesílám…';}
  try{
    const r=await api('/verifications/'+id+'/request-fix',{method:'POST',body:st});
    v.status='rejected';v.reason=(r&&r.reason)||VERIFY_FIX_PREFIX;
    if(cgStatusMap[v.email]!=='verified')cgStatusMap[v.email]='rejected';
    closeVerifyFix();
    renderAdminVerify();renderNav();
    toast(`E-mail s opravami odešel <b>${esc(v.name)}</b>.`,'success');
  }catch(ex){
    if(btn){btn.disabled=false;btn.innerHTML=mailSVGfx()+'Odeslat e-mail';}
    const e=document.getElementById('vfxErr');if(e)e.textContent=(ex&&ex.message)||'E-mail se nepodařilo odeslat.';
  }
}

/* ---- ADMIN: pečovatelky ---- */
/* vlaječka země u admin řádků (CZ/SK) — appka běží na sdílené DB pro obě země */
function countryFlag(country){return country==='sk'?'<span class="badge" title="Slovensko">SK</span>':'<span class="badge" title="Česko">CZ</span>';}
function auditChangeText(ch){
  const before=ch.before==null||ch.before===''?'prázdné':String(ch.before);
  const after=ch.after==null||ch.after===''?'prázdné':String(ch.after);
  return `${ch.label||ch.field}: ${before} → ${after}`;
}
function auditHistoryHtml(logs){
  if(!logs||!logs.length)return '<div class="empty">Zatím žádné změny.</div>';
  return logs.map(log=>{
    const changes=log.metadata&&Array.isArray(log.metadata.changes)?log.metadata.changes:[];
    const changeHtml=changes.length
      ?changes.slice(0,6).map(ch=>`<div class="small">${esc(auditChangeText(ch))}</div>`).join('')
      :`<div class="small">${esc(auditActionLabel(log.action))}</div>`;
    return `<div class="row" style="display:block;padding:9px 0;border-bottom:1px solid var(--line)">
      <b>${esc(auditActionLabel(log.action))}</b>
      <span class="small">${esc(log.actorEmail||'Systém')} · ${fmtDate(log.createdAt)} ${new Date(log.createdAt).toLocaleTimeString('cs-CZ',{hour:'2-digit',minute:'2-digit'})}</span>
      ${changeHtml}
    </div>`;
  }).join('');
}
async function loadAdminHistory(targetType,targetId,elId){
  const el=document.getElementById(elId);if(!el)return;
  el.innerHTML='<div class="empty">Načítám historii…</div>';
  try{
    const r=await api(`/admin/audit-logs?limit=12&targetType=${encodeURIComponent(targetType)}&targetId=${encodeURIComponent(String(targetId))}`);
    el.innerHTML=auditHistoryHtml(r.logs||[]);
  }catch(e){
    el.innerHTML='<div class="empty">Historii se nepodařilo načíst.</div>';
  }
}
let cgUpsellSelected=new Set();
function renderAdminCaregivers(){
  const q=(document.getElementById('admCgSearch')?.value||'').trim().toLowerCase();
  const filter=(document.getElementById('admCgFilter')?.value||'').trim();
  const filtered=CAREGIVERS.filter(c=>{
    const hay=[dispName(c),c.name,c.email,c.phone,c.loc,c.country,c.plan,c.status].filter(Boolean).join(' ').toLowerCase();
    if(q&&!hay.includes(q))return false;
    if(filter==='active'&&(c.suspended||!c.verified))return false;
    if(filter==='suspended'&&!c.suspended)return false;
    if(filter==='missing-phone'&&c.phone)return false;
    if(filter==='missing-plan'&&c.plan)return false;
    if(filter==='premium'&&c.plan!=='premium')return false;
    return true;
  });
  document.getElementById('admCgCount').textContent=filtered.length;
  // odeber z výběru pečovatelky, které mezitím zmizely nebo už mají tarif
  const noPlanIds=new Set(CAREGIVERS.filter(c=>!c.plan).map(c=>c.id));
  Array.from(cgUpsellSelected).forEach(id=>{if(!noPlanIds.has(id))cgUpsellSelected.delete(id);});
  document.getElementById('admCgBody').innerHTML=filtered.length?filtered.map(c=>{
    const badge=c.suspended?'<span class="badge off">Pozastaveno</span>':(c.verified?'<span class="badge gold">'+checkSVG(12)+' Ověřeno</span>':'<span class="badge wait">Neověřeno</span>');
    const isPrem=c.plan==='premium';
    const planBadge=isPrem?`<span class="badge gold">${diamondSVG(11)} PREMIUM</span>`:(c.plan==='start'?'<span class="badge">START</span>':'<span class="badge off">Bez plánu</span>');
    const phoneBadge=!c.phone?' <span class="badge wait">Chybí telefon</span>':'';
    const chk=!c.plan?`<input type="checkbox" class="cg-upsell-chk" data-id="${c.id}" ${cgUpsellSelected.has(c.id)?'checked':''} onchange="toggleCgUpsell(${c.id},this.checked)">`:'';
    const contact=[c.email, c.phone].filter(Boolean).map(esc).join(' · ')||'—';
    const contactBtns=`<span class="adm-contact-btns">${c.phone?`<a class="icon-btn" href="tel:${esc(c.phone)}" title="Zavolat" aria-label="Zavolat ${esc(c.phone)}" onclick="event.stopPropagation()"><svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M4 5c0 8.284 6.716 15 15 15h1a2 2 0 0 0 2-2v-2.2a1 1 0 0 0-.76-.97l-4.13-1.03a1 1 0 0 0-1.05.37l-1.1 1.47a12.06 12.06 0 0 1-5.6-5.6l1.47-1.1a1 1 0 0 0 .37-1.05L9.17 3.76A1 1 0 0 0 8.2 3H6a2 2 0 0 0-2 2Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg></a>`:''}${c.email?`<a class="icon-btn" href="mailto:${esc(c.email)}" title="Napsat e-mail" aria-label="Napsat e-mail ${esc(c.email)}" onclick="event.stopPropagation()"><svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M3 6h18v12H3V6Z" stroke="currentColor" stroke-width="1.6"/><path d="m3 7 9 6 9-6" stroke="currentColor" stroke-width="1.6"/></svg></a>`:''}</span>`;
    return `<tr>
      <td data-label="">${chk}</td>
      <td data-label=""><div class="u-cell">${avaHtml(c.init,c.photo||userPhotoByEmail(c.email))}<div><b>${esc(dispName(c))} ${countryFlag(c.country)}${phoneBadge}</b><span>${contact}${contactBtns}</span><span>${starFillSVG(11)} ${c.rating} · ${c.exp} let praxe</span></div></div></td>
      <td data-label="Lokalita">${esc(c.loc)}</td><td data-label="Sazba">${c.rate} Kč</td><td data-label="Stav">${badge}</td>
      <td data-label="Předplatné">${planBadge}${(isPrem&&c.trialUntil)?`<div style="font-size:11.5px;color:var(--muted);margin-top:3px">do ${fmtDate(c.trialUntil)}</div>`:''}</td>
      <td data-label=""><div class="adm-actions" style="justify-content:flex-end">
        <button class="btn btn-sm btn-gold" onclick="openCgAdmin(${c.id})">Zobrazit</button>
      </div></td>
    </tr>`;}).join(''):'<tr><td colspan="7" class="empty">Filtru nikdo neodpovídá.</td></tr>';
  const selectAll=document.getElementById('admCgSelectAll');
  if(selectAll)selectAll.checked=noPlanIds.size>0&&cgUpsellSelected.size===noPlanIds.size;
  updateCgUpsellBtn();
}
function toggleCgUpsell(id,checked){
  if(checked)cgUpsellSelected.add(id);else cgUpsellSelected.delete(id);
  const selectAll=document.getElementById('admCgSelectAll');
  const noPlanCount=CAREGIVERS.filter(c=>!c.plan).length;
  if(selectAll)selectAll.checked=noPlanCount>0&&cgUpsellSelected.size===noPlanCount;
  updateCgUpsellBtn();
}
function toggleAllCgUpsell(checked){
  CAREGIVERS.forEach(c=>{if(!c.plan){if(checked)cgUpsellSelected.add(c.id);else cgUpsellSelected.delete(c.id);}});
  renderAdminCaregivers();
}
function updateCgUpsellBtn(){
  const btn=document.getElementById('admCgUpsellBtn');
  const cnt=document.getElementById('admCgUpsellCount');
  if(cnt)cnt.textContent=cgUpsellSelected.size;
  if(btn)btn.disabled=cgUpsellSelected.size===0;
}
async function sendCgPlanUpsell(){
  if(!cgUpsellSelected.size)return;
  const ids=Array.from(cgUpsellSelected);
  try{
    const r=await api('/admin/caregivers/notify-upsell',{method:'POST',body:{ids}});
    toast(`Upozornění na tarif odesláno (${r.sent!=null?r.sent:ids.length}).`,'success');
    cgUpsellSelected.clear();
    renderAdminCaregivers();
  }catch(e){toastApiError(e,'Nepodařilo se odeslat upozornění.');}
}
/* admin: ruční nastavení předplatného pečovatelky (PREMIUM / START) */
function setCgPlan(id,plan){
  const c=CAREGIVERS.find(x=>x.id===id);if(!c)return;
  const toPrem=plan==='premium';
  const doIt=()=>{
    c.plan=plan;
    apiSync(api('/caregivers/'+id,{method:'PATCH',body:{plan}}));
    renderAdminCaregivers();renderCare();
    toast(toPrem?`${esc(c.name)} má nyní PREMIUM.`:`PREMIUM u ${esc(c.name)} zrušeno.`,'success');
  };
  askConfirm({
    title:toPrem?'Nastavit PREMIUM?':'Zrušit PREMIUM?',
    icon:diamondSVG(20),
    message:toPrem
      ?`${esc(c.name)} získá vyšší zobrazení ve vyhledávání a odznak PREMIUM. Nastavujete ručně (bez platby přes Stripe).`
      :`${esc(c.name)} se vrátí do bezplatného tarifu START. Případné aktivní předplatné přes Stripe tím nezrušíte — spravujte ho ve Stripe.`,
    confirmLabel:toPrem?'Nastavit PREMIUM':'Zrušit PREMIUM',
    danger:!toPrem,onConfirm:doIt});
}
/* ---- ADMIN: správcovský modal pečovatelky ---- */
function setAdminContactEdit(prefix,on){
  ['Email','Phone'].forEach(k=>{
    const el=document.getElementById(prefix+k);
    if(el)el.disabled=!on;
  });
  const edit=document.getElementById(prefix+'ContactEditBtn');
  const actions=document.getElementById(prefix+'ContactActions');
  if(edit)edit.hidden=!!on;
  if(actions)actions.hidden=!on;
}
let cgAdminId=null;
function openCgAdmin(id){
  const c=CAREGIVERS.find(x=>x.id===id);if(!c)return;
  cgAdminId=id;
  document.getElementById('cgAdminTitle').textContent=dispName(c);
  document.getElementById('cgAdminSub').textContent=`${c.loc||''} · ${c.exp} let praxe · ${c.rate} Kč/hod`;
  const cgEmailEl=document.getElementById('cgAdminEmail');if(cgEmailEl)cgEmailEl.value=c.email||'';
  const cgPhoneEl=document.getElementById('cgAdminPhone');if(cgPhoneEl)cgPhoneEl.value=c.phone||'';
  const cgPhoneReq=document.getElementById('cgAdminPhoneRequestBtn');if(cgPhoneReq)cgPhoneReq.hidden=!!c.phone;
  const cgNameEl=document.getElementById('cgAdminName');if(cgNameEl)cgNameEl.value=c.name||'';
  const cgNoteEl=document.getElementById('cgAdminNote');if(cgNoteEl)cgNoteEl.value=c.adminNote||'';
  setAdminContactEdit('cgAdmin',false);
  const cgAdminTitulEl=document.getElementById('cgAdminTitul');if(cgAdminTitulEl)cgAdminTitulEl.value=c.titul||'';
  setAva(document.getElementById('cgAdminAva'),c.photo||userPhotoByEmail(c.email),c.init);
  const planKey=c.plan==='premium'?'premium':(c.plan==='start'?'start':'none');
  const isPrem=planKey==='premium';
  const statusBadge=c.suspended?'<span class="badge off">Pozastaveno</span>':(c.verified?`<span class="badge gold">${checkSVG(11)} Ověřeno</span>`:'<span class="badge wait">Neověřeno</span>');
  const planBadge=planKey==='premium'
    ? `<span class="badge gold">${diamondSVG(11)} PREMIUM</span>`
    : (planKey==='start'
      ? '<span class="badge">START</span>'
      : '<span class="badge off">Bez plánu</span>');
  document.getElementById('cgAdminBadges').innerHTML=statusBadge+planBadge;
  const validTxt=planKey==='none'
    ? 'bez aktivního předplatného'
    : (c.trialUntil?('platí do '+fmtDate(c.trialUntil)):'platí neomezeně');
  const currentIcon=planKey==='premium'?planIcon('premium',15):(planKey==='start'?planIcon('start',15):'');
  const currentLabel=planKey==='premium'?'PREMIUM':(planKey==='start'?'START':'Bez plánu');
  document.getElementById('cgAdminCurrent').innerHTML=`${currentIcon}<span>Aktuálně <b>${currentLabel}</b> · ${esc(validTxt)}</span>`;
  const planEl=document.getElementById('cgAdminPlan');
  if(planEl){planEl.value=planKey;if(planEl._ddRefresh)planEl._ddRefresh();}
  const untilEl=document.getElementById('cgAdminUntil');
  if(untilEl)untilEl.value=c.trialUntil?String(c.trialUntil).slice(0,10):'';
  cgAdminToggleUntil();
  const susBtn=document.getElementById('cgAdminSuspendBtn');
  if(susBtn){susBtn.textContent=c.suspended?'Obnovit':'Pozastavit';susBtn.className='btn '+(c.suspended?'btn-accept':'btn-decline');}
  const unvBtn=document.getElementById('cgAdminUnverifyBtn');
  if(unvBtn)unvBtn.style.display=c.verified?'':'none';
  // předplatné zobrazit sbalené — editor se odkryje až přes „Upravit předplatné"
  const ed=document.getElementById('cgAdminEditor');if(ed)ed.hidden=true;
  const eb=document.getElementById('cgAdminEditBtn');if(eb)eb.style.display='';
  const cgOrders=ORDERS.filter(o=>o.cid===id).sort((a,b)=>b.date.localeCompare(a.date));
  document.getElementById('cgAdminOrdCount').textContent=cgOrders.length;
  document.getElementById('cgAdminOrders').innerHTML=cgOrders.length?cgOrders.slice(0,8).map(o=>`
    <div class="row" style="display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid var(--line);font-size:13.5px">
      <span>${esc(sNames(o.service))} · ${fmtDate(o.date)}</span>
      <span class="status ${ORDER_STATUS[o.status].cls}">${ORDER_STATUS[o.status].label}</span>
    </div>`).join(''):'<div class="empty">Zatím žádné objednávky.</div>';
  renderCgAdminVerify(c);
  const m=document.getElementById('cgAdminModal');if(m){m.classList.add('open');m.scrollTop=0;document.body.style.overflow='hidden';}
  loadAdminHistory('caregiver',id,'cgAdminHistory');
}
/* detail pečovatelky (admin): údaje ze žádosti o ověření + nahrané soubory k prohlédnutí */
function renderCgAdminVerify(c){
  const el=document.getElementById('cgAdminVerify');if(!el)return;
  const em=String(c.email||'').toLowerCase();
  const list=VERIFICATIONS.filter(v=>em&&String(v.email||'').toLowerCase()===em).sort((a,b)=>b.id-a.id);
  if(!list.length){el.innerHTML='<div class="cga-ver-none">Pečující osoba zatím nepodala žádost o ověření.</div>';return;}
  // přednostně čekající žádost (tu admin právě řeší), jinak schválená, jinak poslední
  const v=list.find(x=>x.status==='submitted')||list.find(x=>x.status==='approved'||x.status==='verified')||list[0];
  const ST={approved:['gold','Schváleno'],verified:['gold','Schváleno'],submitted:['wait','Čeká na schválení'],rejected:['off','Zamítnuto']};
  const st=ST[v.status]||['',v.status||'—'];
  const field=(k,val)=>val?`<div class="vreq-field"><div class="vreq-k">${k}</div><div class="vreq-v">${val}</div></div>`:'';
  const docs=adminDoneVerifyDocs(v);
  el.innerHTML=`<div class="cga-ver">
    <div class="cga-ver-top"><span class="badge ${st[0]}">${esc(st[1])}</span><span class="cga-ver-date">Podáno ${fmtDate(v.date)}${list.length>1?` · žádostí celkem ${list.length}`:''}</span></div>
    <div class="vreq-fields">
      ${field(shieldSVG(14)+' Doklad totožnosti',`${esc(v.docType||'—')}${v.docNum?` · č. ${esc(v.docNum)}`:''}${v.birthDate?` · narozena ${esc(fmtDate(v.birthDate))}`:''}`)}
      ${field(capSVG(14)+' Osvědčení',verifyCertDetails(v))}
      ${field('Reference',v.refs?esc(v.refs):'')}
      ${field('Poznámka pečující osoby',v.note?`<i>„${esc(v.note)}“</i>`:'')}
      ${v.status==='rejected'?field('Důvod zamítnutí',esc(v.reason||'—')):''}
    </div>
    <div class="cga-ver-k">Nahrané soubory</div>
    <div class="vreq-docs">${docs||'<span class="cga-ver-none">Žádné nahrané soubory.</span>'}</div>
    ${docs?`<button class="btn btn-ghost btn-block" style="margin-top:12px" type="button" onclick="downloadWithFx(this,()=>downloadDossier(${v.id}))">${downloadSVG(15)}Stáhnout vše (.zip)</button>`:''}
  </div>`;
}
function cgAdminEditPlan(){
  const c=CAREGIVERS.find(x=>x.id===cgAdminId);if(!c)return;
  const planEl=document.getElementById('cgAdminPlan');
  if(planEl){planEl.value=c.plan==='premium'?'premium':(c.plan==='start'?'start':'none');if(planEl._ddRefresh)planEl._ddRefresh();}
  const untilEl=document.getElementById('cgAdminUntil');
  if(untilEl)untilEl.value=c.trialUntil?String(c.trialUntil).slice(0,10):'';
  cgAdminToggleUntil();
  const ed=document.getElementById('cgAdminEditor');if(ed)ed.hidden=false;
  const eb=document.getElementById('cgAdminEditBtn');if(eb)eb.style.display='none';
}
function cgAdminCancelEdit(){
  const ed=document.getElementById('cgAdminEditor');if(ed)ed.hidden=true;
  const eb=document.getElementById('cgAdminEditBtn');if(eb)eb.style.display='';
}
function cgAdminEditContact(){setAdminContactEdit('cgAdmin',true);}
function cgAdminCancelContact(){
  const c=CAREGIVERS.find(x=>x.id===cgAdminId);if(!c)return;
  const email=document.getElementById('cgAdminEmail');if(email)email.value=c.email||'';
  const phone=document.getElementById('cgAdminPhone');if(phone)phone.value=c.phone||'';
  setAdminContactEdit('cgAdmin',false);
}
function closeCgAdmin(){const m=document.getElementById('cgAdminModal');if(m&&m.classList.contains('open')){m.classList.remove('open');document.body.style.overflow='';}}
function cgAdminSaveIdentity(){
  const c=CAREGIVERS.find(x=>x.id===cgAdminId);if(!c)return;
  const name=(document.getElementById('cgAdminName')?.value||'').trim();
  const val=(document.getElementById('cgAdminTitul').value||'').trim().slice(0,20);
  if(name.split(/\s+/).filter(Boolean).length<2){toast('Zadejte celé jméno.','declined');return;}
  askConfirm({
    title:'Uložit identitu?',
    message:`Změníte jméno pečující osoby na ${name}.`,
    confirmLabel:'Uložit',
    onConfirm:async()=>{
      await api('/caregivers/'+c.id,{method:'PATCH',body:{name,titul:val||null}});
      c.name=name;c.titul=val||null;
      document.getElementById('cgAdminTitle').textContent=dispName(c);
      renderAdminCaregivers();renderCare();openCgAdmin(c.id);
      toast('Identita byla uložena.','success');
    }
  });
}
const cgAdminSaveTitul=cgAdminSaveIdentity;
async function cgAdminSaveNote(){
  const c=CAREGIVERS.find(x=>x.id===cgAdminId);if(!c)return;
  const adminNote=(document.getElementById('cgAdminNote')?.value||'').trim();
  try{
    await api('/caregivers/'+c.id,{method:'PATCH',body:{adminNote}});
    c.adminNote=adminNote;
    loadAdminHistory('caregiver',c.id,'cgAdminHistory');
    toast('Interní poznámka byla uložena.','success');
  }catch(e){toastApiError(e,'Poznámku se nepodařilo uložit.');}
}
async function cgAdminRequestPhone(){
  const c=CAREGIVERS.find(x=>x.id===cgAdminId);if(!c)return;
  try{
    await api('/admin/caregivers/'+c.id+'/request-phone',{method:'POST'});
    loadAdminHistory('caregiver',c.id,'cgAdminHistory');
    toast('Výzva k doplnění telefonu byla odeslána.','success');
  }catch(e){toastApiError(e,'Výzvu se nepodařilo odeslat.');}
}
function cgAdminSaveContact(){
  const c=CAREGIVERS.find(x=>x.id===cgAdminId);if(!c)return;
  const email=(document.getElementById('cgAdminEmail')?.value||'').trim().toLowerCase();
  const phone=(document.getElementById('cgAdminPhone')?.value||'').trim();
  if(!isEmail(email)){toast('Zadejte platný e-mail.','declined');return;}
  if(!isPhone(phone)){toast('Zadejte platné telefonní číslo.','declined');return;}
  askConfirm({
    title:'Uložit kontakt?',
    message:`Změníte kontakt pečující osoby na ${email} · ${phone}.`,
    confirmLabel:'Uložit',
    onConfirm:()=>cgAdminDoSaveContact(email,phone)
  });
}
async function cgAdminDoSaveContact(email,phone){
  const c=CAREGIVERS.find(x=>x.id===cgAdminId);if(!c)return;
  try{
    const oldEmail=c.email;
    await api('/caregivers/'+c.id,{method:'PATCH',body:{email,phone}});
    c.email=email;c.phone=phone;
    const u=USERS.find(x=>String(x.email||'').toLowerCase()===String(oldEmail||'').toLowerCase());
    if(u){u.email=email;u.phone=phone;}
    renderAdminCaregivers();renderAdminUsers();renderCare();openCgAdmin(c.id);
    toast('Kontakt pečující osoby byl uložen.','success');
  }catch(e){toastApiError(e,'Kontakt se nepodařilo uložit.');}
}
function cgAdminToggleUntil(){
  const hasPlan=(document.getElementById('cgAdminPlan')||{}).value!=='none';
  const w=document.getElementById('cgAdminUntilWrap');
  const inp=document.getElementById('cgAdminUntil');
  const hint=w?w.querySelector('.cga-hint'):null;
  if(inp&&inp._ddRefresh)inp._ddRefresh();
  dpSetDisabled(inp,!hasPlan);
  if(w)w.classList.toggle('is-disabled',!hasPlan);
  if(hint)hint.textContent=hasPlan?'Prázdné = neomezeně':'Nastavíte po výběru tarifu';
}
function cgAdminSavePlan(){
  const c=CAREGIVERS.find(x=>x.id===cgAdminId);if(!c)return;
  const rawPlan=(document.getElementById('cgAdminPlan')||{}).value||'none';
  const plan=rawPlan==='premium'?'premium':(rawPlan==='start'?'start':null);
  const until=(document.getElementById('cgAdminUntil')||{}).value||'';
  const body={plan};
  body.trialUntil=(plan&&until)?new Date(until+'T23:59:59').toISOString():null;
  c.plan=plan;c.trialUntil=body.trialUntil;
  apiSync(api('/caregivers/'+c.id,{method:'PATCH',body}));
  renderAdminCaregivers();renderCare();openCgAdmin(c.id);
  toast('Předplatné uloženo.','success');
}
function cgAdminSuspend(){
  const c=CAREGIVERS.find(x=>x.id===cgAdminId);if(!c)return;
  c.suspended=!c.suspended;
  const u=USERS.find(x=>String(x.email||'').toLowerCase()===String(c.email||'').toLowerCase());
  if(u)u.status=c.suspended?'suspended':'active';
  apiSync(api('/caregivers/'+c.id,{method:'PATCH',body:{suspended:c.suspended}}));
  renderAdminCaregivers();renderAdminUsers();renderCare();openCgAdmin(c.id);
  toast(c.suspended?`${esc(c.name)} pozastavena.`:`${esc(c.name)} obnovena.`);
}
function cgAdminUnverify(){
  const c=CAREGIVERS.find(x=>x.id===cgAdminId);if(!c)return;
  c.verified=false;
  apiSync(api('/caregivers/'+c.id,{method:'PATCH',body:{verified:false}}));
  renderAdminCaregivers();renderCare();openCgAdmin(c.id);
  toast(`Ověření u ${esc(c.name)} odebráno.`);
}
function cgAdminRemove(){
  const id=cgAdminId;const c=CAREGIVERS.find(x=>x.id===id);if(!c)return;
  closeCgAdmin();
  removeCaregiver(id);
}
function toggleSuspendCg(id){
  const c=CAREGIVERS.find(x=>x.id===id);if(!c)return;
  const doIt=()=>{c.suspended=!c.suspended;
    const u=USERS.find(x=>String(x.email||'').toLowerCase()===String(c.email||'').toLowerCase());
    if(u)u.status=c.suspended?'suspended':'active';
    apiSync(api('/caregivers/'+id,{method:'PATCH',body:{suspended:c.suspended}}));
    renderAdminCaregivers();renderAdminUsers();renderCare();
    toast(c.suspended?`${esc(c.name)} pozastavena.`:`${esc(c.name)} obnovena.`);};
  if(!c.suspended){
    askConfirm({title:'Pozastavit profil?',icon:pauseSVG(),
      message:`${esc(c.name)} se přestane zobrazovat rodinám, dokud ji znovu neobnovíte.`,
      confirmLabel:'Pozastavit',danger:true,onConfirm:doIt});
  }else doIt();
}
function removeCaregiver(id){
  const c=CAREGIVERS.find(x=>x.id===id);if(!c)return;
  askConfirm({title:'Odebrat pečující osobu?',icon:trashSVG(),
    message:`Opravdu chcete odebrat pečující osobu ${esc(c.name)}? Tato akce je nevratná.`,
    confirmLabel:'Odebrat',danger:true,onConfirm:()=>{
      CAREGIVERS=CAREGIVERS.filter(x=>x.id!==id);
      if(c.email)cgStatusMap[c.email]='rejected';
      apiSync(api('/caregivers/'+id,{method:'DELETE'}));
      renderAdminCaregivers();renderCare();
      toast(`${esc(c.name)} odebrána.`);
    }});
}

/* ---- ADMIN: uživatelé (rodiny) ---- */
function isUserEffectivelySuspended(u){
  const cg=CAREGIVERS.find(c=>String(c.email||'').toLowerCase()===String(u&&u.email||'').toLowerCase());
  return !!((u&&u.status==='suspended')||(cg&&cg.suspended));
}
function renderAdminUsers(){
  // stránka je popsaná jako "Rodiny" — pečovatelky mají vlastní stránku (Pečovatelky), ať se tu neduplikují
  const q=(document.getElementById('admUsrSearch')?.value||'').trim().toLowerCase();
  const filter=(document.getElementById('admUsrFilter')?.value||'').trim();
  const families=USERS.filter(u=>u.role==='family').filter(u=>{
    const suspended=isUserEffectivelySuspended(u);
    const hay=[dispName(u),u.name,u.email,u.phone,u.country,u.status].filter(Boolean).join(' ').toLowerCase();
    if(q&&!hay.includes(q))return false;
    if(filter==='active'&&suspended)return false;
    if(filter==='suspended'&&!suspended)return false;
    if(filter==='missing-phone'&&u.phone)return false;
    return true;
  });
  document.getElementById('admUsrCount').textContent=families.length;
  document.getElementById('admUsrBody').innerHTML=families.length?families.map(u=>{
    const suspended=isUserEffectivelySuspended(u);
    const badge=suspended?'<span class="badge off">Pozastaven</span>':'<span class="badge ok">Aktivní</span>';
    const phoneBadge=!u.phone?' <span class="badge wait">Chybí telefon</span>':'';
    return `<tr>
      <td data-label=""><div class="u-cell">${avaHtml(esc(u.init),u.photo)}<div><b>${esc(dispName(u))} ${countryFlag(u.country)}${phoneBadge}</b><span>${esc([u.email,u.phone].filter(Boolean).join(' · ')||'—')}</span></div></div></td>
      <td data-label="Registrace">${fmtDate(u.joined)}</td><td data-label="Objednávek">${u.orders}</td><td data-label="Naposledy online">${esc(lastSeenText(u.lastSeen))}</td><td data-label="Stav">${badge}</td>
      <td data-label=""><div class="adm-actions" style="justify-content:flex-end">
        <button class="btn btn-sm btn-gold" onclick="openFamilyAdmin(${jsq(u.id)})">Zobrazit</button>
      </div></td>
    </tr>`;}).join(''):'<tr><td colspan="6" class="empty">Žádné rodiny neodpovídají filtru.</td></tr>';
}
/* ---- ADMIN: detail rodiny ---- */
let famAdminId=null;
function ensureFamilyAdminModal(){
  if(document.getElementById('famAdminModal'))return;
  const m=document.createElement('div');
  m.className='modal';
  m.id='famAdminModal';
  m.setAttribute('role','dialog');
  m.setAttribute('aria-modal','true');
  m.setAttribute('aria-labelledby','famAdminTitle');
  m.innerHTML=`<div class="modal-scrim" onclick="closeFamilyAdmin()"></div>
    <div class="modal-card" style="width:min(720px,94vw);max-height:90vh;overflow:auto">
      <button class="modal-x" aria-label="Zavřít" onclick="closeFamilyAdmin()">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
      </button>
      <div class="u-cell" style="align-items:flex-start;margin-bottom:18px">
        <div class="ava" id="famAdminAva"></div>
        <div>
          <h3 id="famAdminTitle" style="margin:0"></h3>
          <p class="msub" id="famAdminSub" style="margin:5px 0 10px"></p>
          <div class="audit-meta" id="famAdminBadges"></div>
        </div>
      </div>
      <div class="cga-sec-title" style="margin-top:24px">Kontakt</div>
      <div class="grid2">
        <div><label class="lbl" for="famAdminEmail">E-mail</label><input class="inp" id="famAdminEmail" type="email" autocomplete="off"></div>
        <div><label class="lbl" for="famAdminPhone">Telefon</label><input class="inp" id="famAdminPhone" type="tel" autocomplete="off"></div>
      </div>
      <button class="btn btn-ghost btn-block" id="famAdminContactEditBtn" style="margin-top:10px" type="button" onclick="famAdminEditContact()">Upravit kontakt</button>
      <div class="cga-edit-actions" id="famAdminContactActions" hidden>
        <button class="btn btn-ghost" type="button" onclick="famAdminCancelContact()">Zrušit</button>
        <button class="btn btn-gold" type="button" onclick="famAdminSaveContact()">Uložit kontakt</button>
      </div>
      <button class="btn btn-ghost btn-block" id="famAdminPhoneRequestBtn" style="margin-top:10px" type="button" onclick="famAdminRequestPhone()">Poslat výzvu k doplnění telefonu</button>
      <div class="grid2" style="margin-bottom:18px">
        <div>
          <label class="lbl" for="famAdminName">Jméno</label>
          <input class="inp" id="famAdminName" maxlength="120">
        </div>
        <div>
          <label class="lbl" for="famAdminTitul">Titul</label>
          <input class="inp" id="famAdminTitul" maxlength="20" placeholder="Např. Ing.">
        </div>
        <div style="display:flex;align-items:end">
          <button type="button" class="btn btn-gold btn-block" onclick="famAdminSaveIdentity()">Uložit identitu</button>
        </div>
      </div>
      <div class="cga-sec-title" style="margin-top:24px">Interní poznámka</div>
      <textarea class="inp" id="famAdminNote" maxlength="1000" rows="3" placeholder="Např. volat po 16:00, špatný e-mail"></textarea>
      <button class="btn btn-ghost btn-block" style="margin-top:10px" type="button" onclick="famAdminSaveNote()">Uložit poznámku</button>
      <div class="panel" style="padding:0;background:transparent;border:0;box-shadow:none;margin-bottom:18px">
        <div class="panel-h" style="padding:0 0 10px"><b>Objednávky</b><span class="count" id="famAdminOrdCount">0</span></div>
        <div id="famAdminOrders"></div>
      </div>
      <div class="panel" style="padding:0;background:transparent;border:0;box-shadow:none;margin-bottom:18px">
        <div class="panel-h" style="padding:0 0 10px"><b>Recenze od pečujících</b><span class="count" id="famAdminRevCount">0</span></div>
        <div id="famAdminReviews"></div>
      </div>
      <div class="grid2">
        <button type="button" class="btn btn-ghost btn-block" id="famAdminSuspendBtn" onclick="famAdminSuspend()">Pozastavit</button>
        <button type="button" class="btn btn-decline btn-block" onclick="famAdminRemove()">Odebrat rodinu</button>
      </div>
      <div class="cga-sec-title" style="margin-top:24px">Poslední změny</div>
      <div id="famAdminHistory" class="audit-history"><div class="empty">Načítám historii…</div></div>
    </div>`;
  document.body.appendChild(m);
}
function openFamilyAdmin(id){
  const u=USERS.find(x=>String(x.id)===String(id));if(!u)return;
  ensureFamilyAdminModal();
  famAdminId=id;
  document.getElementById('famAdminTitle').textContent=dispName(u);
  document.getElementById('famAdminSub').textContent=`${[u.email,u.phone].filter(Boolean).join(' · ')||'—'} · registrace ${fmtDate(u.joined)}`;
  const famEmailEl=document.getElementById('famAdminEmail');if(famEmailEl)famEmailEl.value=u.email||'';
  const famPhoneEl=document.getElementById('famAdminPhone');if(famPhoneEl)famPhoneEl.value=u.phone||'';
  const famPhoneReq=document.getElementById('famAdminPhoneRequestBtn');if(famPhoneReq)famPhoneReq.hidden=!!u.phone;
  setAdminContactEdit('famAdmin',false);
  const famNameEl=document.getElementById('famAdminName');if(famNameEl)famNameEl.value=u.name||'';
  const famAdminTitulEl=document.getElementById('famAdminTitul');if(famAdminTitulEl)famAdminTitulEl.value=u.titul||'';
  const famNoteEl=document.getElementById('famAdminNote');if(famNoteEl)famNoteEl.value=u.adminNote||'';
  setAva(document.getElementById('famAdminAva'),u.photo,u.init);
  const suspended=isUserEffectivelySuspended(u);
  document.getElementById('famAdminBadges').innerHTML=suspended?'<span class="badge off">Pozastaven</span>':'<span class="badge ok">Aktivní</span>';
  const susBtn=document.getElementById('famAdminSuspendBtn');
  if(susBtn){susBtn.textContent=suspended?'Obnovit rodinu':'Pozastavit';susBtn.className='btn btn-block '+(suspended?'btn-accept':'btn-decline');}
  const orders=ORDERS.filter(o=>String(o.familyEmail||'').toLowerCase()===String(u.email||'').toLowerCase()).sort((a,b)=>b.date.localeCompare(a.date));
  document.getElementById('famAdminOrdCount').textContent=orders.length;
  document.getElementById('famAdminOrders').innerHTML=orders.length?orders.slice(0,8).map(o=>`
    <div class="row" style="display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid var(--line);font-size:13.5px">
      <span>${esc(sNames(o.service))} · ${fmtDate(o.date)}</span>
      <span class="status ${ORDER_STATUS[o.status].cls}">${ORDER_STATUS[o.status].label}</span>
    </div>`).join(''):'<div class="empty">Zatím žádné objednávky.</div>';
  const famRevs=FAMILY_REVIEWS.filter(r=>String(r.familyEmail||'').toLowerCase()===String(u.email||'').toLowerCase());
  document.getElementById('famAdminRevCount').textContent=famRevs.length;
  document.getElementById('famAdminReviews').innerHTML=famRevs.length?famRevs.map(r=>`
    <div class="rev"><div class="ava">${esc(initials(r.caregiverName||'?'))}</div><div><div class="rb">${esc(r.caregiverName||'Pečující')} <span class="stars" style="font-size:12px">${starsRow(r.stars,12)}</span></div><div class="rt">${esc(r.text)}</div></div></div>`).join(''):'<div class="empty">Zatím žádné recenze.</div>';
  const m=document.getElementById('famAdminModal');
  m.classList.add('open');m.scrollTop=0;document.body.style.overflow='hidden';
  loadAdminHistory('user',u.id,'famAdminHistory');
}
function closeFamilyAdmin(){
  const m=document.getElementById('famAdminModal');
  if(m&&m.classList.contains('open')){m.classList.remove('open');document.body.style.overflow='';}
  famAdminId=null;
}
function famAdminSaveIdentity(){
  const u=USERS.find(x=>String(x.id)===String(famAdminId));if(!u)return;
  const name=(document.getElementById('famAdminName')?.value||'').trim();
  const val=(document.getElementById('famAdminTitul').value||'').trim().slice(0,20);
  if(name.split(/\s+/).filter(Boolean).length<2){toast('Zadejte celé jméno.','declined');return;}
  askConfirm({
    title:'Uložit identitu?',
    message:`Změníte jméno rodiny na ${name}.`,
    confirmLabel:'Uložit',
    onConfirm:async()=>{
      await api('/users/'+u.id,{method:'PATCH',body:{name,titul:val||null}});
      u.name=name;u.titul=val||null;
      document.getElementById('famAdminTitle').textContent=dispName(u);
      renderAdminUsers();openFamilyAdmin(u.id);
      toast('Identita byla uložena.','success');
    }
  });
}
const famAdminSaveTitul=famAdminSaveIdentity;
async function famAdminSaveNote(){
  const u=USERS.find(x=>String(x.id)===String(famAdminId));if(!u)return;
  const adminNote=(document.getElementById('famAdminNote')?.value||'').trim();
  try{
    await api('/users/'+u.id,{method:'PATCH',body:{adminNote}});
    u.adminNote=adminNote;
    loadAdminHistory('user',u.id,'famAdminHistory');
    toast('Interní poznámka byla uložena.','success');
  }catch(e){toastApiError(e,'Poznámku se nepodařilo uložit.');}
}
async function famAdminRequestPhone(){
  const u=USERS.find(x=>String(x.id)===String(famAdminId));if(!u)return;
  try{
    await api('/admin/users/'+u.id+'/request-phone',{method:'POST'});
    loadAdminHistory('user',u.id,'famAdminHistory');
    toast('Výzva k doplnění telefonu byla odeslána.','success');
  }catch(e){toastApiError(e,'Výzvu se nepodařilo odeslat.');}
}
function famAdminSaveContact(){
  const u=USERS.find(x=>String(x.id)===String(famAdminId));if(!u)return;
  const email=(document.getElementById('famAdminEmail')?.value||'').trim().toLowerCase();
  const phone=(document.getElementById('famAdminPhone')?.value||'').trim();
  if(!isEmail(email)){toast('Zadejte platný e-mail.','declined');return;}
  if(!isPhone(phone)){toast('Zadejte platné telefonní číslo.','declined');return;}
  askConfirm({
    title:'Uložit kontakt?',
    message:`Změníte kontakt rodiny na ${email} · ${phone}.`,
    confirmLabel:'Uložit',
    onConfirm:()=>famAdminDoSaveContact(email,phone)
  });
}
async function famAdminDoSaveContact(email,phone){
  const u=USERS.find(x=>String(x.id)===String(famAdminId));if(!u)return;
  try{
    const oldEmail=u.email;
    await api('/users/'+u.id,{method:'PATCH',body:{email,phone}});
    u.email=email;u.phone=phone;
    ORDERS.forEach(o=>{if(String(o.familyEmail||'').toLowerCase()===String(oldEmail||'').toLowerCase())o.familyEmail=email;});
    FAMILY_REVIEWS.forEach(r=>{if(String(r.familyEmail||'').toLowerCase()===String(oldEmail||'').toLowerCase())r.familyEmail=email;});
    renderAdminUsers();openFamilyAdmin(u.id);
    toast('Kontakt rodiny byl uložen.','success');
  }catch(e){toastApiError(e,'Kontakt se nepodařilo uložit.');}
}
function famAdminEditContact(){setAdminContactEdit('famAdmin',true);}
function famAdminCancelContact(){
  const u=USERS.find(x=>String(x.id)===String(famAdminId));if(!u)return;
  const email=document.getElementById('famAdminEmail');if(email)email.value=u.email||'';
  const phone=document.getElementById('famAdminPhone');if(phone)phone.value=u.phone||'';
  setAdminContactEdit('famAdmin',false);
}
function famAdminSuspend(){
  const id=famAdminId;if(id==null)return;
  closeFamilyAdmin();
  toggleSuspendUser(id);
}
function famAdminRemove(){
  const id=famAdminId;if(id==null)return;
  closeFamilyAdmin();
  removeUser(id);
}
function toggleSuspendUser(id){
  const u=USERS.find(x=>String(x.id)===String(id));if(!u)return;
  const cg=CAREGIVERS.find(c=>String(c.email||'').toLowerCase()===String(u.email||'').toLowerCase());
  const suspended=isUserEffectivelySuspended(u);
  const doIt=()=>{
    u.status=suspended?'active':'suspended';
    if(cg)cg.suspended=!suspended;
    apiSync(api('/users/'+u.id,{method:'PATCH',body:{status:u.status}}));
    if(cg)apiSync(api('/caregivers/'+cg.id,{method:'PATCH',body:{suspended:cg.suspended}}));
    renderAdminUsers();renderAdminCaregivers();renderCare();
    toast(u.status==='suspended'?`${esc(u.name)} pozastaven.`:`${esc(u.name)} obnoven.`);
  };
  if(!suspended){
    askConfirm({title:'Pozastavit uživatele?',icon:pauseSVG(),
      message:`Účet ${esc(u.name)} bude pozastaven, dokud ho znovu neobnovíte.`,
      confirmLabel:'Pozastavit',danger:true,onConfirm:doIt});
  }else doIt();
}
function removeUser(id){
  const u=USERS.find(x=>String(x.id)===String(id));if(!u)return;
  askConfirm({title:'Odebrat uživatele?',icon:trashSVG(),
    message:`Opravdu chcete odebrat uživatele ${esc(u.name)}? Tato akce je nevratná.`,
    confirmLabel:'Odebrat',danger:true,onConfirm:()=>{
      USERS=USERS.filter(x=>String(x.id)!==String(id));
      apiSync(api('/users/'+id,{method:'DELETE'}));
      renderAdminUsers();
      toast(`${esc(u.name)} odebrán.`);
    }});
}
function renderAdminOrders(){
  document.getElementById('admOrdCount').textContent=ORDERS.length;
  // poptávky pečovatelek s oprávněním "prioritní zasílání poptávek" se admin řadí navrch
  const sorted=ORDERS.slice().reverse().sort((a,b)=>(hasPerm(cg(b.cid),'priorityRequests')?1:0)-(hasPerm(cg(a.cid),'priorityRequests')?1:0));
  document.getElementById('admOrdBody').innerHTML=sorted.map(o=>{
    const c=cg(o.cid);const st=ORDER_STATUS[o.status]||{cls:'pending',label:o.status};
    const cls=st.cls==='ok'?'ok':(st.cls==='done'?'ok':(st.cls==='declined'?'bad':'wait'));
    const priority=hasPerm(c,'priorityRequests');
    return `<tr>
      <td><b>${sNames(o.service)}</b>${priority?` <span class="badge gold" style="margin-left:6px">Prioritní</span>`:''}<div class="rd" style="font-size:12px;color:var(--muted)">${o.hours} h</div></td>
      <td>${c?esc(c.name):'—'}</td>
      <td>${fmtDate(o.date)} · ${o.time}</td>
      <td><span class="badge ${cls}">${st.label}</span></td>
      <td style="text-align:right"><button type="button" class="icon-btn" title="Detail objednávky" aria-label="Detail objednávky" onclick="openAdminOrder(${o.oid})"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.6"/></svg></button></td>
    </tr>`;}).join('');
}
let admOrderId=null;
let admOrdAddrGeo=null;
function openAdminOrder(oid){
  const o=ORDERS.find(x=>x.oid===oid);if(!o)return;
  admOrderId=oid;
  admOrdAddrGeo=null;
  bindAddressPicker('admOrdAddr','admOrdAddrMap',{onResolved(item){admOrdAddrGeo={lat:item.lat,lng:item.lng,postal_code:item.postal_code};}});
  const c=cg(o.cid);
  document.getElementById('admOrderSub').textContent=`${sNames(o.service)} · ${c?c.name:'—'}`;
  const dateInp=document.getElementById('admOrdDate'),timeInp=document.getElementById('admOrdTime');
  dateInp.value=o.date||'';if(dateInp._ddRefresh)dateInp._ddRefresh();
  timeInp.value=o.time||'';if(timeInp._ddRefresh)timeInp._ddRefresh();
  document.getElementById('admOrdHours').value=o.hours||1;
  document.getElementById('admOrdKm').value=o.km||0;
  document.getElementById('admOrdAddr').value=o.addr||'';
  document.getElementById('admOrdNote').value=o.note||'';
  const statusSel=document.getElementById('admOrdStatus');
  statusSel.value=o.status||'pending';if(statusSel._ddRefresh)statusSel._ddRefresh();
  document.getElementById('admOrdErr').textContent='';
  document.getElementById('admOrderModal').classList.add('open');
  document.body.style.overflow='hidden';
}
function closeAdminOrder(){
  document.getElementById('admOrderModal').classList.remove('open');
  document.body.style.overflow='';
  admOrderId=null;
}
function saveAdminOrder(ev){
  ev.preventDefault();
  if(admOrderId==null)return false;
  const errEl=document.getElementById('admOrdErr');
  const date=document.getElementById('admOrdDate').value;
  const time=document.getElementById('admOrdTime').value;
  const hours=Math.max(1,+document.getElementById('admOrdHours').value||1);
  const km=Math.max(0,+document.getElementById('admOrdKm').value||0);
  const addr=document.getElementById('admOrdAddr').value.trim();
  const note=document.getElementById('admOrdNote').value.trim();
  const status=document.getElementById('admOrdStatus').value;
  const btn=document.getElementById('admOrdSaveBtn');
  btn.disabled=true;btn.textContent='Ukládám…';
  const geo=admOrdAddrGeo||{};
  api(`/orders/${admOrderId}`,{method:'PATCH',body:{date,time,hours,km,addr,note,status,lat:geo.lat,lng:geo.lng,postal_code:geo.postal_code}})
    .then(()=>{
      const o=ORDERS.find(x=>x.oid===admOrderId);
      if(o)Object.assign(o,{date,time,hours,km,addr,note,status});
      toast('Objednávka byla upravena.','success');
      closeAdminOrder();
      renderAdminOrders();
    })
    .catch(e=>{errEl.textContent=(e&&e.message)||'Objednávku se nepodařilo uložit.';})
    .finally(()=>{btn.disabled=false;btn.textContent='Uložit';});
  return false;
}
function deleteAdminOrder(){
  if(admOrderId==null)return;
  const oid=admOrderId;
  closeAdminOrder();
  askConfirm({
    title:'Smazat objednávku?',
    message:'Objednávka bude trvale odstraněna. Tuto akci nelze vzít zpět.',
    confirmLabel:'Smazat',
    danger:true,
    onConfirm:()=>{
      api(`/orders/${oid}`,{method:'DELETE'})
        .then(()=>{
          const i=ORDERS.findIndex(x=>x.oid===oid);if(i>=0)ORDERS.splice(i,1);
          toast('Objednávka byla smazána.','success');
          renderAdminOrders();
        })
        .catch(e=>toastApiError(e,'Objednávku se nepodařilo smazat.'));
    }
  });
}

/* ---- ADMIN: audit logy — filtruje a stránkuje server, aby šla projít celá historie ---- */
const AUDIT_PAGE=100;
let auditPeople={},auditHasMore=false,auditTotal=null,auditOffset=0,auditSeq=0,auditSearchTimer=null;
function auditDayStart(shift=0,base=new Date()){return new Date(base.getFullYear(),base.getMonth(),base.getDate()+shift);}
function auditRange(){
  const p=document.getElementById('admAuditPeriod').value;
  if(p==='today')return[auditDayStart(0),null];
  if(p==='yesterday')return[auditDayStart(-1),auditDayStart(0)];
  if(p==='7'||p==='30')return[auditDayStart(1-Number(p)),null];
  if(p==='day'){
    const[y,m,d]=(document.getElementById('admAuditDay').value||'').split('-').map(Number);
    if(y&&m&&d)return[new Date(y,m-1,d),new Date(y,m-1,d+1)];
  }
  return[null,null];
}
function auditQuery(){
  const val=id=>(document.getElementById(id)?.value||'').trim();
  const qs=new URLSearchParams({limit:String(AUDIT_PAGE)});
  if(val('admAuditGroup'))qs.set('group',val('admAuditGroup'));
  if(val('admAuditStatus'))qs.set('status',val('admAuditStatus'));
  const[from,to]=auditRange();
  if(from)qs.set('from',from.toISOString());
  if(to)qs.set('to',to.toISOString());
  const q=val('admAuditSearch');
  if(q){
    qs.set('q',q);
    // hledat jde i českým názvem akce („Přihlášení“) — server zná jen její kód
    const actions=Object.entries(AUDIT_ACTION_LABELS).filter(([,label])=>guideNorm(label).includes(guideNorm(q))).map(([k])=>k);
    if(actions.length)qs.set('actions',actions.join(','));
  }
  return qs;
}
function renderAdminAudit(){return reloadAdminAudit();}
function queueAdminAuditSearch(){clearTimeout(auditSearchTimer);auditSearchTimer=setTimeout(()=>reloadAdminAudit(),350);}
async function reloadAdminAudit(){
  clearTimeout(auditSearchTimer);
  const body=document.getElementById('admAuditBody'),count=document.getElementById('admAuditCount'),more=document.getElementById('admAuditMore');
  const period=document.getElementById('admAuditPeriod').value;
  const day=document.getElementById('admAuditDay');
  document.getElementById('admAuditDayBox').hidden=period!=='day';
  document.getElementById('admAuditHint').hidden=document.getElementById('admAuditGroup').value!=='unfinished';
  const seq=++auditSeq;
  AUDIT_LOGS=[];auditPeople={};auditOffset=0;auditHasMore=false;auditTotal=null;more.hidden=true;
  if(period==='day'&&!day.value){
    count.textContent='0';
    body.innerHTML='<tr><td colspan="4" class="empty">Vyberte den, který chcete zobrazit.</td></tr>';
    return;
  }
  body.innerHTML='<tr><td colspan="4" class="empty">Načítám audit logy…</td></tr>';
  count.textContent='…';
  await fetchAdminAuditPage(seq);
}
async function loadMoreAdminAudit(){
  const more=document.getElementById('admAuditMore');
  more.disabled=true;more.textContent='Načítám…';
  try{await fetchAdminAuditPage(auditSeq);}
  finally{more.disabled=false;more.textContent='Načíst starší';}
}
async function fetchAdminAuditPage(seq){
  const qs=auditQuery();
  qs.set('offset',String(auditOffset));
  try{
    const r=await api('/admin/audit-logs?'+qs);
    if(seq!==auditSeq)return; // mezitím se změnil filtr
    const logs=r.logs||[];
    // nové události posouvají stránkování, takže se na hranici může záznam zopakovat
    const known=new Set(AUDIT_LOGS.map(l=>l.id));
    AUDIT_LOGS=AUDIT_LOGS.concat(logs.filter(l=>!known.has(l.id)));
    Object.assign(auditPeople,r.people||{});
    auditOffset+=logs.length;
    auditHasMore=!!r.hasMore;
    auditTotal=typeof r.total==='number'?r.total:null;
    renderAdminAuditRows(AUDIT_LOGS);
  }catch(e){
    if(seq!==auditSeq)return;
    if(AUDIT_LOGS.length){toastApiError(e,'Starší záznamy se nepodařilo načíst.');return;}
    document.getElementById('admAuditCount').textContent='0';
    document.getElementById('admAuditBody').innerHTML=`<tr><td colspan="4" class="empty">Audit logy se nepodařilo načíst: ${esc(e.message||'neznámá chyba')}.</td></tr>`;
  }
}

/* ---- ADMIN: konverzace (moderace, jen ke čtení) ---- */
let ADMIN_CHATS=[];
let adminActiveChatId=null;
async function renderAdminChats(){
  const listEl=document.getElementById('admChatList');
  const headEl=document.getElementById('admChatHead');
  const bodyEl=document.getElementById('admChatBody');
  if(!listEl)return;
  listEl.innerHTML='<div class="chat-list-h">Načítám…</div>';
  try{
    const r=await api('/admin/conversations');
    ADMIN_CHATS=r.conversations||[];
  }catch(e){
    toast('Konverzace se nepodařilo načíst: '+(e.message||''),'declined');
    ADMIN_CHATS=[];
  }
  listEl.innerHTML='';
  const head=document.createElement('div');head.className='chat-list-h';head.textContent='Konverzace ('+ADMIN_CHATS.length+')';
  listEl.appendChild(head);
  if(!ADMIN_CHATS.length){
    const empty=document.createElement('div');empty.className='empty';empty.style.padding='16px';empty.textContent='Žádné konverzace.';
    listEl.appendChild(empty);
  }
  ADMIN_CHATS.forEach(c=>{
    const nameA=(c.a&&c.a.name)||'Smazaný účet',nameB=(c.b&&c.b.name)||'Smazaný účet';
    const btn=document.createElement('button');
    btn.className='chat-li'+(c.id===adminActiveChatId?' on':'');
    btn.onclick=()=>selectAdminChat(c.id);
    const ci=document.createElement('div');ci.className='ci';
    const name=document.createElement('b');name.textContent=`${nameA} ↔ ${nameB}`;
    const preview=document.createElement('span');preview.textContent=c.last||'Bez zpráv';
    ci.appendChild(name);ci.appendChild(preview);
    btn.appendChild(ci);
    listEl.appendChild(btn);
  });
  if(adminActiveChatId==null&&ADMIN_CHATS.length)adminActiveChatId=ADMIN_CHATS[0].id;
  if(adminActiveChatId!=null&&ADMIN_CHATS.some(c=>c.id===adminActiveChatId)){await selectAdminChat(adminActiveChatId);}
  else{headEl.textContent='';bodyEl.innerHTML='<div class="empty">Vyberte konverzaci.</div>';}
}
async function selectAdminChat(id){
  adminActiveChatId=id;
  document.querySelectorAll('#admChatList .chat-li').forEach((el,i)=>el.classList.toggle('on',ADMIN_CHATS[i]&&ADMIN_CHATS[i].id===id));
  const c=ADMIN_CHATS.find(x=>x.id===id);if(!c)return;
  const head=document.getElementById('admChatHead');
  head.innerHTML=`<div><b>${esc((c.a&&c.a.name)||'Smazaný účet')} ↔ ${esc((c.b&&c.b.name)||'Smazaný účet')}</b>
    <span style="display:block;font-size:12px;color:var(--muted)">${esc((c.a&&c.a.email)||'—')} · ${esc((c.b&&c.b.email)||'—')}</span></div>`;
  const body=document.getElementById('admChatBody');
  body.innerHTML='<div class="empty">Načítám…</div>';
  try{
    const r=await api('/admin/conversations/'+id+'/messages');
    const msgs=r.messages||[];
    body.innerHTML=msgs.length?msgs.map(m=>adminMsgHTML(m,c)).join(''):'<div class="empty">Žádné zprávy.</div>';
    body.scrollTop=body.scrollHeight;
  }catch(e){body.innerHTML='<div class="empty">Zprávy se nepodařilo načíst.</div>';}
}
function adminMsgHTML(m,c){
  const senderName=m.fromA?((c.a&&c.a.name)||'Smazaný účet'):((c.b&&c.b.name)||'Smazaný účet');
  if(m.deletedAt){
    return `<div class="msg ${m.fromA?'them':'me'}"><b style="display:block;font-size:11px;opacity:.7;margin-bottom:2px">${esc(senderName)}</b><div class="msg-content"><i>Zpráva byla smazána</i></div><span class="mt">${esc(m.t)}</span></div>`;
  }
  return `<div class="msg ${m.fromA?'them':'me'}">
    <b style="display:block;font-size:11px;opacity:.7;margin-bottom:2px">${esc(senderName)}</b>
    ${m.forwarded?'<div class="msg-forwarded">↪ Přeposláno</div>':''}
    ${m.image?`<img class="msg-img" src="${esc(m.image)}" loading="lazy" alt="obrázek" onclick="openImgLightbox('${esc(m.image)}')" onerror="msgImgError(this)">`:''}
    ${m.text?`<div class="msg-content">${esc(m.text)}</div>`:''}
    <span class="mt">${esc(m.t)}${m.editedAt?' · upraveno':''}</span>
  </div>`;
}

/* ---- ADMIN: statistiky ---- */
const STATS_MONTH_ABBR=['led','úno','bře','dub','kvě','čvn','čvc','srp','zář','říj','lis','pro'];
function fmtStatsMonth(k){
  const m=/^(\d{4})-(\d{2})$/.exec(k||'');if(!m)return k||'';
  const idx=Number(m[2])-1;
  return (STATS_MONTH_ABBR[idx]||m[2])+' '+m[1].slice(2);
}
function fmtStatsDay(k){
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(k||'');if(!m)return k||'';
  return String(Number(m[3]))+'.'+String(Number(m[2]))+'.';
}
/* obecný časový graf s pevnou šířkou na bod — u delších řad (celá historie, dny v měsíci)
   je tak graf širší než panel a jede se v něm vodorovně, místo aby se body stlačily k sobě.
   geometrii počítá statsChartGeom() a sdílí ji jak vykreslení SVG, tak myší interakce (křížová
   osa při najetí kurzorem) — musí se počítat stejným vzorcem, jinak by se čára rozešla s body */
function statsChartGeom(series,lines){
  const n=series.length;
  const H=220,padL=54,padR=16,padT=14,padB=30,pointGap=48,minInnerW=560;
  const innerH=H-padT-padB;
  const innerW=n>1?Math.max(minInnerW,(n-1)*pointGap):minInnerW;
  const W=padL+padR+innerW;
  const maxV=Math.max(1,...series.flatMap(m=>lines.map(l=>Number(m[l.key])||0)));
  const step=n>1?innerW/(n-1):0;
  const x=i=>padL+(n>1?i*step:innerW/2);
  const y=v=>padT+innerH-(v/maxV)*innerH;
  return {n,H,padL,padR,padT,padB,innerW,innerH,maxV,step,x,y,W};
}
function buildTimeSeriesChartSvg(series,opts){
  opts=opts||{};
  const lines=opts.lines||[{key:'total',color:'var(--navy-700)',label:'Celkem'}];
  const labelFor=opts.labelFor||(m=>fmtStatsMonth(m.month));
  const valueFmt=opts.valueFmt||(v=>String(v));
  const ariaLabel=opts.ariaLabel||'Graf v čase';
  if(!series||!series.length)return '<div class="empty">Zatím žádná data.</div>';
  const {H,padL,padR,W,x,y,maxV}=statsChartGeom(series,lines);
  const pathFor=key=>series.map((m,i)=>`${i===0?'M':'L'}${x(i).toFixed(1)},${y(Number(m[key])||0).toFixed(1)}`).join(' ');
  const gridN=4;
  let grid='';
  for(let g=0;g<=gridN;g++){
    const v=Math.round(maxV*g/gridN);
    const gy=y(v);
    grid+=`<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W-padR}" y2="${gy.toFixed(1)}" stroke="var(--line)" stroke-width="1"/>`;
    grid+=`<text x="${padL-8}" y="${(gy+4).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--muted)">${esc(valueFmt(v))}</text>`;
  }
  const labels=series.map((m,i)=>`<text x="${x(i).toFixed(1)}" y="${H-8}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(labelFor(m))}</text>`).join('');
  const linesSvg=lines.map(l=>`<path d="${pathFor(l.key)}" fill="none" stroke="${l.color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  const ptsSvg=lines.map(l=>series.map((m,i)=>`<circle cx="${x(i).toFixed(1)}" cy="${y(Number(m[l.key])||0).toFixed(1)}" r="3.2" fill="${l.color}"><title>${esc(labelFor(m))}: ${esc(valueFmt(Number(m[l.key])||0))} — ${esc(l.label)}</title></circle>`).join('')).join('');
  const legend=lines.map(l=>`<span><i style="background:${l.color}"></i>${esc(l.label)}</span>`).join('');
  return `
    <div class="stats-chart-scroll">
      <svg width="${W}" height="${H}" class="stats-chart-svg" role="img" aria-label="${esc(ariaLabel)}">
        ${grid}
        ${linesSvg}
        ${ptsSvg}
        ${labels}
      </svg>
    </div>
    <div class="stats-chart-legend">${legend}</div>`;
}
/* vykreslí graf do containeru a navěsí myší/dotykovou interakci — svislá křížová čára
   sledující kurzor + bublina s hodnotami v daném bodě (native <title> zůstává jako fallback) */
function mountTimeSeriesChart(container,series,opts){
  opts=opts||{};
  if(!container)return;
  container.innerHTML=buildTimeSeriesChartSvg(series,opts);
  if(!series||!series.length)return;
  const lines=opts.lines||[{key:'total',color:'var(--navy-700)',label:'Celkem'}];
  const labelFor=opts.labelFor||(m=>fmtStatsMonth(m.month));
  const valueFmt=opts.valueFmt||(v=>String(v));
  const geom=statsChartGeom(series,lines);
  const svg=container.querySelector('svg.stats-chart-svg');
  if(!svg)return;
  const ns='http://www.w3.org/2000/svg';
  const crossLine=document.createElementNS(ns,'line');
  crossLine.setAttribute('y1',geom.padT);crossLine.setAttribute('y2',geom.H-geom.padB);
  crossLine.setAttribute('stroke','var(--muted)');crossLine.setAttribute('stroke-width','1.2');
  crossLine.setAttribute('stroke-dasharray','3,3');
  crossLine.style.display='none';crossLine.style.pointerEvents='none';
  svg.appendChild(crossLine);
  const dots=lines.map(l=>{
    const c=document.createElementNS(ns,'circle');
    c.setAttribute('r','4.6');c.setAttribute('fill',l.color);
    c.setAttribute('stroke','var(--white)');c.setAttribute('stroke-width','1.8');
    c.style.display='none';c.style.pointerEvents='none';
    svg.appendChild(c);
    return c;
  });
  let tooltip=container.querySelector('.stats-chart-tooltip');
  if(!tooltip){tooltip=document.createElement('div');tooltip.className='stats-chart-tooltip';container.appendChild(tooltip);}
  container.style.position='relative';
  const hide=()=>{crossLine.style.display='none';dots.forEach(d=>d.style.display='none');tooltip.style.display='none';};
  const update=(clientX)=>{
    const rect=svg.getBoundingClientRect();
    const relX=clientX-rect.left;
    const idx=Math.max(0,Math.min(geom.n-1,Math.round((relX-geom.padL)/(geom.step||1))));
    const m=series[idx];
    const px=geom.x(idx);
    crossLine.setAttribute('x1',px);crossLine.setAttribute('x2',px);crossLine.style.display='';
    dots.forEach((d,li)=>{
      const val=Number(m[lines[li].key])||0;
      d.setAttribute('cx',px);d.setAttribute('cy',geom.y(val));d.style.display='';
    });
    tooltip.innerHTML=`<b>${esc(labelFor(m))}</b>`+lines.map(l=>`<div><i style="background:${l.color}"></i>${esc(l.label)}: <b>${esc(valueFmt(Number(m[l.key])||0))}</b></div>`).join('');
    tooltip.style.display='block';
    const containerRect=container.getBoundingClientRect();
    const rawLeft=clientX-containerRect.left+12;
    const left=Math.min(Math.max(4,rawLeft),Math.max(4,containerRect.width-172));
    tooltip.style.left=left+'px';
    tooltip.style.top='4px';
  };
  svg.addEventListener('mousemove',e=>update(e.clientX));
  svg.addEventListener('mouseleave',hide);
  svg.addEventListener('touchmove',e=>{if(e.touches&&e.touches[0])update(e.touches[0].clientX);},{passive:true});
  svg.addEventListener('touchend',hide);
}
function mountStatsChart(container,series,opts){
  opts=opts||{};
  mountTimeSeriesChart(container,series,{
    labelFor:opts.labelFor,
    ariaLabel:'Graf objednávek v čase',
    lines:[
      {key:'total',color:'var(--navy-700)',label:'Objednávky celkem'},
      {key:'confirmedOrDone',color:'var(--gold)',label:'Potvrzeno/dokončeno'}
    ]
  });
}
function mountEarningsChart(container,series,opts){
  opts=opts||{};
  mountTimeSeriesChart(container,series,{
    labelFor:opts.labelFor,
    ariaLabel:'Graf výdělku v čase',
    valueFmt:v=>Number(v||0).toLocaleString('cs-CZ')+' Kč',
    lines:[{key:'earnings',color:'var(--gold)',label:'Výdělek'}]
  });
}
async function renderAdminStats(){
  const cardsEl=document.getElementById('admStatsCards');
  const chartEl=document.getElementById('admStatsChart');
  const monthlyEl=document.getElementById('admStatsMonthly');
  const topEl=document.getElementById('admStatsTopCaregivers');
  if(cardsEl)cardsEl.innerHTML='<div class="empty">Načítám…</div>';
  if(chartEl)chartEl.innerHTML='<div class="empty">Načítám…</div>';
  let s;
  try{s=await api('/admin/stats');}
  catch(e){toast('Statistiky se nepodařilo načíst: '+(e.message||''),'declined');if(cardsEl)cardsEl.innerHTML='';if(chartEl)chartEl.innerHTML='';return;}
  const cards=[
    {l:'Objednávky (6 měsíců)',v:s.totalOrders},
    {l:'Potvrzeno/dokončeno',v:s.confirmedOrders},
    {l:'Konverze poptávka→potvrzeno',v:s.conversionRate+' %'},
    {l:'Odhad tržeb pečujících',v:Number(s.revenueEstimate||0).toLocaleString('cs-CZ')+' Kč'},
    {l:'Aktivních pečujících',v:s.activeCaregiverCount},
  ];
  if(cardsEl)cardsEl.innerHTML=cards.map(c=>`<div class="stat"><div class="stat-top"><span class="sl">${esc(c.l)}</span></div><div class="sv">${esc(String(c.v))}</div></div>`).join('');
  if(chartEl)mountStatsChart(chartEl,s.monthly||[]);
  if(monthlyEl)monthlyEl.innerHTML=(s.monthly||[]).length?s.monthly.map(m=>`
    <div class="row" style="display:flex;justify-content:space-between;padding:9px 0;border-bottom:1px solid var(--line);font-size:14px">
      <span>${esc(m.month)}</span><span>${m.total} objednávek · ${m.confirmedOrDone} potvrzeno/dokončeno</span>
    </div>`).join(''):'<div class="empty">Zatím žádná data.</div>';
  if(topEl)topEl.innerHTML=(s.topCaregivers||[]).length?s.topCaregivers.map(c=>`
    <div class="row" style="display:flex;justify-content:space-between;padding:9px 0;border-bottom:1px solid var(--line);font-size:14px">
      <span>${esc(c.name)}</span><span>${c.count} objednávek${c.rating?' · '+c.rating+'★':''}</span>
    </div>`).join(''):'<div class="empty">Zatím žádná data.</div>';
}

/* ---- ADMIN: správa nabízených služeb ---- */
const SERVICE_DEFAULT_ICON='M9 11l3 3L22 4M21 12v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11';
/* ---- ADMIN: články Průvodce péčí ---- */
let adminGuideArticles=[];
let adminGuideCategories=[];
let adminGuideFeedback={};
let adminGuideStats={};
let adminGuideLoaded=false;
let adminGuideEditingSlug=null;
let adminGuideDraftImage='';
let adminGuideEditorRange=null;
let adminGuideSelectedFigure=null;
let adminGuideImageInputMode='single';
let adminGuideImageDetailsResolve=null;
let adminGuideAutosaveTimer=null;
let adminGuideAutosaveInFlight=false;
let adminGuideDraggedBlock=null;
let adminGuideBlockOrganizer=false;
async function renderAdminArticles(){
  const list=document.getElementById('admArticleList');
  if(!list)return;
  if(!adminGuideLoaded){
    list.innerHTML='<div class="empty">Načítám články…</div>';
    try{
      const data=await api('/admin/guide-articles');
      adminGuideArticles=data&&data.configured?(data.articles||[]):guideArticleArray(true);
      adminGuideCategories=data&&Array.isArray(data.categories)?data.categories:[];
      adminGuideFeedback=data&&data.feedback&&typeof data.feedback==='object'?data.feedback:{};
      adminGuideStats=data&&data.stats&&typeof data.stats==='object'?data.stats:{};
      adminGuideLoaded=true;
      if(data&&data.configured)applyGuideArticles(adminGuideArticles);
    }catch(e){
      adminGuideArticles=guideArticleArray(true);adminGuideCategories=[];adminGuideFeedback={};adminGuideStats={};adminGuideLoaded=true;
      toast('Články z databáze se nepodařilo načíst: '+(e.message||''),'declined');
    }
  }
  renderAdminGuideCategories();
  renderAdminArticleList();
}

function renderAdminGuideCategories(selectedCategory){
  const list=document.getElementById('admGuideCategoryList'),select=document.getElementById('admArticleCategory'),newButton=document.getElementById('admArticleNewBtn');
  if(newButton)newButton.disabled=!adminGuideCategories.length;
  if(list){
    list.innerHTML=adminGuideCategories.length?adminGuideCategories.map((category,index)=>`<span class="admin-guide-category-chip">${esc(category)}<button type="button" data-guide-category-index="${index}" aria-label="Smazat kategorii ${esc(category)}">×</button></span>`).join(''):'<span class="empty">Zatím nemáte vytvořenou žádnou kategorii.</span>';
    list.querySelectorAll('[data-guide-category-index]').forEach(button=>{button.onclick=()=>deleteAdminGuideCategory(Number(button.dataset.guideCategoryIndex));});
  }
  if(select){
    const current=selectedCategory!==undefined?selectedCategory:select.value;
    select.innerHTML=adminGuideCategories.length?'<option value="">Vyberte kategorii</option>'+adminGuideCategories.map(category=>`<option value="${esc(category)}">${esc(category)}</option>`).join(''):'<option value="">Nejprve vytvořte kategorii</option>';
    select.disabled=!adminGuideCategories.length;
    select.value=adminGuideCategories.includes(current)?current:'';
    if(select._ddRefresh)select._ddRefresh();
  }
}
async function persistAdminGuideCategories(successMessage,previousCategories){
  const button=document.getElementById('admGuideCategoryAddBtn');if(button)button.disabled=true;
  try{
    const result=await api('/settings/guideCategories',{method:'PUT',body:{value:adminGuideCategories}});
    if(result&&Array.isArray(result.value))adminGuideCategories=result.value;
    renderAdminGuideCategories();toast(successMessage,'success');return true;
  }catch(e){
    if(previousCategories)adminGuideCategories=previousCategories;
    renderAdminGuideCategories();toast('Uložení kategorií se nezdařilo: '+(e.message||''),'declined');return false;
  }finally{if(button)button.disabled=false;}
}
function addAdminGuideCategory(e){
  if(e)e.preventDefault();
  const input=document.getElementById('admGuideCategoryName'),err=document.getElementById('admGuideCategoryErr');
  const name=String(input&&input.value||'').trim();if(err)err.textContent='';
  if(!name){if(err)err.textContent='Zadejte název kategorie.';return false;}
  if(adminGuideCategories.some(category=>guideCategoryKey(category)===guideCategoryKey(name))){if(err)err.textContent='Stejná nebo příliš podobná kategorie už existuje.';return false;}
  const previous=[...adminGuideCategories];adminGuideCategories.push(name);renderAdminGuideCategories();
  persistAdminGuideCategories('Kategorie byla přidána.',previous).then(ok=>{if(ok&&input){input.value='';input.focus();}});
  return false;
}
function deleteAdminGuideCategory(index){
  const category=adminGuideCategories[index];if(!category)return;
  if(adminGuideArticles.some(article=>article.category===category)){toast('Kategorii nelze smazat, protože ji používá některý článek.','declined');return;}
  askConfirm({title:'Smazat kategorii?',icon:trashSVG(),message:`Kategorie „${esc(category)}“ bude trvale odstraněna.`,confirmLabel:'Smazat',danger:true,onConfirm:async()=>{
    const previous=[...adminGuideCategories];adminGuideCategories.splice(index,1);renderAdminGuideCategories();await persistAdminGuideCategories('Kategorie byla smazána.',previous);
  }});
}
function guideArticleIsScheduled(article){return !!(article&&article.published!==false&&article.scheduledAt&&Date.parse(article.scheduledAt)>Date.now());}
function renderAdminArticleList(){
  const list=document.getElementById('admArticleList'),count=document.getElementById('admArticleCount');
  if(!list)return;if(count)count.textContent=adminGuideArticles.length;
  list.innerHTML=adminGuideArticles.length?adminGuideArticles.map((article,index)=>{const scheduled=guideArticleIsScheduled(article),status=scheduled?'Naplánováno':(article.published!==false?'Publikováno':'Koncept'),statusClass=scheduled?'scheduled':(article.published!==false?'published':'draft');return `<div class="admin-article-row${article.slug===adminGuideEditingSlug?' active':''}"><button type="button" class="admin-article-open" onclick="editAdminArticle('${esc(article.slug)}')"><span class="admin-article-status ${statusClass}">${status}</span><b>${article.featured?'<span aria-label="Hlavní článek">★</span> ':''}${esc(article.title)}</b><small>${esc(article.category)} · ${esc(article.time||'')}</small></button><div class="admin-article-order"><button type="button" onclick="moveAdminArticle('${esc(article.slug)}',-1)" aria-label="Posunout článek nahoru" ${index===0?'disabled':''}>↑</button><button type="button" onclick="moveAdminArticle('${esc(article.slug)}',1)" aria-label="Posunout článek dolů" ${index===adminGuideArticles.length-1?'disabled':''}>↓</button></div></div>`;}).join(''):'<div class="empty">Zatím žádné články. Vytvořte první pomocí tlačítka „Nový článek“.</div>';
}
function renderAdminArticleFeedback(slug,isNew){
  const box=document.getElementById('admArticleFeedback');if(!box)return;
  if(isNew){box.hidden=true;box.innerHTML='';return;}
  const data=adminGuideFeedback[slug]||{yes:0,no:0,total:0,helpfulPercent:null,comments:[]};box.hidden=false;
  const stats=adminGuideStats[slug]||{views:0,ctaClicks:0};
  const percent=data.helpfulPercent==null?'—':data.helpfulPercent+' %';
  box.innerHTML=`<div class="admin-feedback-head"><div><h3>Výkon a užitečnost článku <span class="admin-help" tabindex="0" data-help="Zobrazení se počítá jednou za relaci prohlížeče. Kliknutí ukazují použití tlačítka Najít pečující. Hodnocení pochází z otázky pod článkem." aria-label="Nápověda ke statistikám článku">?</span></h3><p>Návštěvnost, hlavní akce a zpětná vazba čtenářů.</p></div><div class="admin-feedback-actions"><strong>${esc(percent)}</strong><button type="button" class="btn btn-ghost btn-sm" onclick="refreshAdminArticleFeedback(this)">Obnovit</button></div></div><div class="admin-feedback-stats"><span><b>${Number(stats.views)||0}</b>Zobrazení</span><span><b>${Number(stats.ctaClicks)||0}</b>Kliknutí na hledání</span><span><b>${Number(data.yes)||0}</b>Ano</span><span><b>${Number(data.no)||0}</b>Ne</span><span><b>${Number(data.total)||0}</b>Hodnocení celkem</span></div><div class="admin-feedback-comments">${data.comments&&data.comments.length?`<h4>Poslední komentáře</h4>${data.comments.map(item=>`<div><span class="${item.helpful?'yes':'no'}">${item.helpful?'Ano':'Ne'}</span><p>${esc(item.comment)}</p><time>${esc(new Date(item.createdAt).toLocaleString('cs-CZ',{dateStyle:'medium',timeStyle:'short'}))}</time></div>`).join('')}`:'<p class="empty">Zatím bez slovní zpětné vazby.</p>'}</div>`;
}
function renderAdminRelatedArticles(selectedSlugs,currentSlug){
  const list=document.getElementById('admArticleRelatedList');if(!list)return;const selected=new Set(Array.isArray(selectedSlugs)?selectedSlugs:[]),options=adminGuideArticles.filter(article=>article.slug!==currentSlug);
  list.innerHTML=options.length?options.map(article=>`<label><input type="checkbox" value="${esc(article.slug)}" ${selected.has(article.slug)?'checked':''}><span><b>${esc(article.title)}</b><small>${esc(article.category)} · ${article.published!==false?'Publikováno':'Koncept'}</small></span></label>`).join(''):'<p class="empty">Nejdříve vytvořte další článek.</p>';
  list.querySelectorAll('input').forEach(input=>input.addEventListener('change',()=>{const checked=list.querySelectorAll('input:checked');if(checked.length>6){input.checked=false;toast('Můžete vybrat nejvýše 6 souvisejících článků.','declined');}scheduleAdminArticleAutosave();}));
}
function renderAdminArticleRevisions(article,isNew){
  const box=document.getElementById('admArticleRevisions');if(!box)return;const revisions=Array.isArray(article.revisions)?article.revisions:[];
  if(isNew){box.hidden=true;box.innerHTML='';return;}box.hidden=false;
  box.innerHTML=`<div class="admin-revision-head"><div><h3>Historie verzí <span class="admin-help" tabindex="0" data-help="Při každém ručním uložení se zachová předchozí textová verze článku. Ukládá se posledních 5 verzí; vložené obrázky se kvůli velikosti nekopírují." aria-label="Nápověda k historii verzí">?</span></h3><p>Obnovit lze některou z posledních pěti ručně uložených verzí.</p></div><span>${revisions.length}/5</span></div>${revisions.length?`<div class="admin-revision-list">${[...revisions].reverse().map((revision,index)=>`<div><span><b>${esc(revision.title)}</b><small>${esc(new Date(revision.createdAt).toLocaleString('cs-CZ',{dateStyle:'medium',timeStyle:'short'}))}${revision.savedBy?' · '+esc(revision.savedBy):''}</small></span><button type="button" class="btn btn-ghost btn-sm" onclick="restoreAdminArticleRevision(${revisions.length-1-index})">Obnovit</button></div>`).join('')}</div>`:'<p class="empty">Předchozí verze zatím nejsou k dispozici.</p>'}`;
}
function restoreAdminArticleRevision(index){
  const article=adminGuideArticles.find(item=>item.slug===adminGuideEditingSlug),revision=article&&article.revisions&&article.revisions[index];if(!revision)return;
  askConfirm({title:'Obnovit tuto verzi?',message:'Aktuální rozepsané změny ve formuláři budou nahrazeny vybranou verzí. Obnovení potvrdíte tlačítkem Uložit článek.',confirmLabel:'Obnovit verzi',onConfirm:()=>{
    document.getElementById('admArticleTitle').value=revision.title||article.title;document.getElementById('admArticleAuthor').value=revision.author||article.author;document.getElementById('admArticleLead').value=revision.lead||'';document.getElementById('admArticleSeoTitle').value=revision.seoTitle||'';document.getElementById('admArticleSeoDescription').value=revision.seoDescription||'';document.getElementById('admArticleBody').innerHTML=revision.body||'';document.getElementById('admArticleForm').dataset.articleTemplate=revision.template||article.template||'classic';document.getElementById('admArticleTime').value=guideReadingMinutes(revision.time);document.getElementById('admArticleFeatured').checked=revision.featured===true;document.getElementById('admArticlePublished').checked=revision.published!==false;updateAdminArticleSeoPreview();
    const category=document.getElementById('admArticleCategory');category.value=adminGuideCategories.includes(revision.category)?revision.category:article.category;if(category._ddRefresh)category._ddRefresh();selectAdminArticleFigure(null);scheduleAdminArticleAutosave();toast('Verze byla vložena do editoru. Pro potvrzení článek uložte.','success');
  }});
}
async function refreshAdminArticleFeedback(button){
  if(button)button.disabled=true;
  try{const data=await api('/admin/guide-article-feedback');adminGuideFeedback=data&&data.feedback&&typeof data.feedback==='object'?data.feedback:{};adminGuideStats=data&&data.stats&&typeof data.stats==='object'?data.stats:{};renderAdminArticleFeedback(adminGuideEditingSlug,false);toast('Statistiky byly obnoveny.','success');}
  catch(error){toast('Hodnocení se nepodařilo načíst: '+(error.message||''),'declined');if(button)button.disabled=false;}
}
function slugifyGuideArticle(value){
  return String(value||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80)||'clanek';
}
function updateAdminArticleSeoPreview(){
  const title=String(document.getElementById('admArticleSeoTitle')?.value||''),description=String(document.getElementById('admArticleSeoDescription')?.value||''),articleTitle=String(document.getElementById('admArticleTitle')?.value||'').trim(),lead=String(document.getElementById('admArticleLead')?.value||'').trim();
  const titleCount=document.getElementById('admArticleSeoTitleCount'),descriptionCount=document.getElementById('admArticleSeoDescriptionCount');if(titleCount){titleCount.textContent=title.length+'/60';titleCount.classList.toggle('over',title.length>60);}if(descriptionCount){descriptionCount.textContent=description.length+'/160';descriptionCount.classList.toggle('over',description.length>160);}
  const previewTitle=document.getElementById('admArticleSeoPreviewTitle'),previewDescription=document.getElementById('admArticleSeoPreviewDescription'),previewSlug=document.getElementById('admArticleSeoSlug');if(previewTitle)previewTitle.textContent=title.trim()||articleTitle||'Název článku';if(previewDescription)previewDescription.textContent=description.trim()||lead||'Krátký popis článku.';if(previewSlug)previewSlug.textContent=slugifyGuideArticle(articleTitle);
}
function validateAdminArticleSnapshot(snapshot){
  const article=snapshot.article,errors=[],warnings=[],wrapper=document.createElement('div');wrapper.innerHTML=article.body||'';
  if(!article.title)errors.push('Chybí název článku.');if(!article.author)errors.push('Chybí autor článku.');if(!article.category||!adminGuideCategories.includes(article.category))errors.push('Není vybraná platná kategorie.');if(!article.lead)errors.push('Chybí krátký úvod.');if(!snapshot.bodyText)errors.push('Chybí obsah článku.');if(!Number.isInteger(snapshot.minutes)||snapshot.minutes<1||snapshot.minutes>999)errors.push('Doba čtení musí být celé číslo od 1 do 999.');if(snapshot.scheduleEnabled&&!article.scheduledAt)errors.push('Chybí datum a čas naplánovaného zveřejnění.');
  const words=snapshot.bodyText.split(/\s+/).filter(Boolean).length;if(words&&words<150)warnings.push(`Článek je poměrně krátký (${words} slov).`);if(snapshot.bodyText&&!wrapper.querySelector('h2'))warnings.push('Obsah neobsahuje žádný hlavní nadpis H2.');if(!article.image)warnings.push('Článek nemá nastavený úvodní obrázek.');
  wrapper.querySelectorAll('img').forEach((image,index)=>{if(!String(image.getAttribute('alt')||'').trim())warnings.push(`Obrázek ${index+1} nemá vyplněný alternativní popis.`);});
  wrapper.querySelectorAll('a').forEach((link,index)=>{const href=String(link.getAttribute('href')||'').trim();if(!href||href==='#')errors.push(`Odkaz ${index+1} nemá platnou adresu.`);else if(!href.startsWith('#')&&!/^(https?:|mailto:|tel:)/i.test(href))errors.push(`Odkaz ${index+1} používá nepovolenou adresu.`);});
  if(article.seoTitle&&article.seoTitle.length>60)warnings.push('SEO název je delší než doporučených 60 znaků.');if(article.seoDescription&&article.seoDescription.length>160)warnings.push('SEO popis je delší než doporučených 160 znaků.');if(!article.seoTitle)warnings.push('SEO název není vlastní; použije se název článku.');if(!article.seoDescription)warnings.push('SEO popis není vlastní; použije se krátký úvod.');
  return {errors,warnings,ok:errors.length===0};
}
function renderAdminArticleValidation(result,focus){
  const box=document.getElementById('admArticleValidation');if(!box)return;box.hidden=false;box.classList.toggle('has-errors',result.errors.length>0);box.innerHTML=`<div class="admin-validation-head"><span aria-hidden="true">${result.errors.length?'!':'✓'}</span><div><h3>${result.errors.length?'Článek ještě není připravený':'Povinná kontrola je v pořádku'}</h3><p>${result.errors.length?result.errors.length+' položek je potřeba opravit.':'Můžete jej uložit nebo publikovat.'}</p></div></div>${result.errors.length?`<div class="admin-validation-list errors"><b>Nutné opravit</b><ul>${result.errors.map(item=>`<li>${esc(item)}</li>`).join('')}</ul></div>`:''}${result.warnings.length?`<div class="admin-validation-list warnings"><b>Doporučení</b><ul>${result.warnings.map(item=>`<li>${esc(item)}</li>`).join('')}</ul></div>`:''}`;if(focus)box.scrollIntoView({behavior:'smooth',block:'center'});
}
function runAdminArticleValidation(focus){const form=document.getElementById('admArticleForm');if(!form||form.hidden)return null;const result=validateAdminArticleSnapshot(collectAdminArticleForm());renderAdminArticleValidation(result,focus);return result;}
function toggleAdminArticleBlockOrganizer(force){
  const editor=document.getElementById('admArticleBody'),button=document.getElementById('admArticleReorderBtn');if(!editor)return;const wasActive=adminGuideBlockOrganizer;adminGuideBlockOrganizer=typeof force==='boolean'?force:!adminGuideBlockOrganizer;editor.classList.toggle('block-organizer',adminGuideBlockOrganizer);editor.contentEditable=adminGuideBlockOrganizer?'false':'true';[...editor.children].forEach(block=>block.draggable=adminGuideBlockOrganizer);if(button){button.classList.toggle('on',adminGuideBlockOrganizer);button.setAttribute('aria-pressed',adminGuideBlockOrganizer?'true':'false');}if(adminGuideBlockOrganizer&&!wasActive)toast('Přetáhněte zvýrazněné bloky do požadovaného pořadí.','success');else if(wasActive&&!adminGuideBlockOrganizer)scheduleAdminArticleAutosave();
}
function guideReadingMinutes(value){
  const match=String(value||'').match(/^\s*(\d+)(?:\s|$)/),minutes=match?Number(match[1]):5;
  return Number.isInteger(minutes)&&minutes>=1&&minutes<=999?minutes:5;
}
function guideReadingTimeLabel(minutes){
  const unit=minutes===1?'minuta':(minutes>=2&&minutes<=4?'minuty':'minut');
  return `${minutes} ${unit} čtení`;
}
function guideLocalDateTimeValue(value){
  const date=value&&new Date(value);if(!date||Number.isNaN(date.getTime()))return '';
  const local=new Date(date.getTime()-date.getTimezoneOffset()*60000);return local.toISOString().slice(0,16);
}
function guideScheduledIso(value){const date=value&&new Date(value);return date&&!Number.isNaN(date.getTime())?date.toISOString():'';}
function toggleAdminArticleSchedule(enabled,fromUser){
  const checkbox=document.getElementById('admArticleScheduleEnabled'),wrap=document.getElementById('admArticleScheduleDate'),input=document.getElementById('admArticleScheduledAt');
  if(checkbox&&checkbox.disabled)enabled=false;
  if(wrap)wrap.hidden=!enabled;
  if(!enabled&&input)input.value='';
  syncAdminArticleScheduleInput();
  if(enabled&&fromUser&&input)setTimeout(()=>input.focus(),20);
  if(fromUser)scheduleAdminArticleAutosave();
}
function syncAdminArticleScheduleInput(){const input=document.getElementById('admArticleScheduledAt');if(input)input.classList.toggle('is-empty',!input.value);}
function adminGuideArticleTemplateHtml(type='classic'){
  const imagePlaceholder=()=>'<div class="guide-image-placeholder" contenteditable="false" role="button" tabindex="0"><span class="guide-image-placeholder-icon" aria-hidden="true">+</span><span class="guide-image-placeholder-copy"><b>Vložit obrázek</b><span>Klikněte a vyberte JPG, PNG nebo WebP</span></span><span class="guide-image-placeholder-remove" role="button" tabindex="0" aria-label="Odstranit místo pro obrázek">×</span></div>';
  if(type==='alternating')return `<div class="guide-alternating-section"><div class="guide-alternating-copy"><h2>První část článku</h2><p>Uveďte první důležitou myšlenku nebo krok.</p><p>Doplňte další praktické informace pro čtenáře.</p></div>${imagePlaceholder()}</div><div class="guide-alternating-section"><div class="guide-alternating-copy"><h2>Druhá část článku</h2><p>Pokračujte navazujícím tématem nebo částí postupu.</p><p>Uveďte konkrétní příklad, doporučení nebo častou chybu.</p></div>${imagePlaceholder()}</div><div class="guide-alternating-section"><div class="guide-alternating-copy"><h2>Třetí část článku</h2><p>Popište poslední hlavní část článku.</p><p>Vysvětlete, co má čtenář udělat nebo zkontrolovat.</p></div>${imagePlaceholder()}</div><div class="guide-alternating-recommendation"><strong>Doporučení</strong><p>Doplňte krátkou praktickou radu nebo důležité sdělení.</p></div><div class="guide-alternating-conclusion"><h2>Závěr článku</h2><p>Na závěr shrňte nejdůležitější informace a doporučte čtenáři další krok.</p></div>`;
  if(type==='steps')return `<div class="guide-steps"><div class="guide-step"><div class="guide-step-copy"><h2>První krok</h2><p>Popište, čím má čtenář začít a proč je tento krok důležitý.</p><p>Doplňte praktické podrobnosti nebo konkrétní příklad.</p></div>${imagePlaceholder()}</div><div class="guide-step"><div class="guide-step-copy"><h2>Druhý krok</h2><p>Vysvětlete další část postupu srozumitelně a jednoduše.</p><p>Upozorněte na častou chybu nebo důležitou podmínku.</p></div>${imagePlaceholder()}</div><div class="guide-steps-recommendation"><h3>Doporučení</h3><ul><li>Doplňte první věc, kterou je vhodné zkontrolovat.</li><li>Doplňte druhé praktické doporučení.</li><li>Doplňte třetí důležitý bod.</li></ul></div><div class="guide-step"><div class="guide-step-copy"><h2>Třetí krok</h2><p>Pokračujte další konkrétní činností nebo rozhodnutím.</p><p>Vysvětlete, podle čeho čtenář pozná správný výsledek.</p></div>${imagePlaceholder()}</div><div class="guide-step"><div class="guide-step-copy"><h2>Čtvrtý krok</h2><p>Dokončete postup a shrňte poslední potřebné úkony.</p><p>Doplňte, co má čtenář udělat po dokončení.</p></div>${imagePlaceholder()}</div></div><div class="guide-steps-conclusion"><h2>Závěr článku</h2><p>Stručně shrňte celý postup a doporučte čtenáři další krok.</p><p><a href="#search">Najít pečující →</a></p></div>`;
  if(type==='practical')return `<p>Napište krátký úvod, který vysvětlí, komu průvodce pomůže a co si z něj čtenář odnese.</p><p>Doplňte nejdůležitější souvislosti před samotným postupem.</p><h2>Co je dobré zkontrolovat</h2><p>Uveďte praktické vysvětlení před kontrolním seznamem.</p><div class="guide-checklist"><label><input type="checkbox" disabled> První důležitý bod checklistu</label><label><input type="checkbox" disabled> Druhý důležitý bod checklistu</label><label><input type="checkbox" disabled> Třetí důležitý bod checklistu</label><label><input type="checkbox" disabled> Čtvrtý důležitý bod checklistu</label></div><div class="guide-practical-recommendation"><h3>Doporučení</h3><p>Sem napište krátkou odbornou nebo praktickou radu pro čtenáře.</p></div><h2>Další praktická část</h2><p>Rozveďte další část průvodce a doplňte konkrétní příklad.</p>${imagePlaceholder()}<div class="guide-practical-faq"><h2>Často kladené otázky</h2><details open><summary>První častá otázka</summary><p>Napište stručnou a srozumitelnou odpověď.</p></details><details open><summary>Druhá častá otázka</summary><p>Napište stručnou a srozumitelnou odpověď.</p></details><details open><summary>Třetí častá otázka</summary><p>Napište stručnou a srozumitelnou odpověď.</p></details><details open><summary>Čtvrtá častá otázka</summary><p>Napište stručnou a srozumitelnou odpověď.</p></details></div><div class="guide-practical-conclusion"><h2>Závěr článku</h2><p>Shrňte nejdůležitější poznatky průvodce a doporučte čtenáři další krok.</p></div>`;
  return `<p>Napište úvodní odstavec, který čtenáře seznámí s tématem článku.</p><p>Druhým odstavcem stručně vysvětlete, co se čtenář v článku dozví.</p><h2>První hlavní část</h2><p>Rozveďte první důležitou myšlenku nebo krok.</p><p>Doplňte praktické informace, které čtenáři pomohou postup správně použít.</p><blockquote>Doplňte důležitou citaci, doporučení nebo krátké shrnutí.</blockquote><h2>Druhá hlavní část</h2><p>Pokračujte dalším tématem nebo částí postupu.</p><p>Uveďte konkrétní příklad, doporučení nebo častou chybu.</p>${imagePlaceholder()}<h2>Závěr článku</h2><p>Na závěr stručně shrňte nejdůležitější informace a doporučte čtenáři další krok.</p>`;
}
function setAdminArticleTemplate(type='classic'){
  const editor=document.getElementById('admArticleBody'),form=document.getElementById('admArticleForm');if(!editor||!form)return;form.dataset.articleTemplate=type;editor.innerHTML=adminGuideArticleTemplateHtml(type);selectAdminArticleFigure(null);adminGuideEditorRange=null;editor.focus();scheduleAdminArticleAutosave();const messages={alternating:'Šablona se střídáním obrázků byla vložena.',steps:'Šablona návodu krok za krokem byla vložena.',practical:'Šablona praktického průvodce byla vložena.'};toast(messages[type]||'Klasická šablona byla vložena.','success');
}
function openAdminArticleTemplateLibrary(){const modal=document.getElementById('admArticleTemplateModal');if(modal)modal.classList.add('open');document.body.style.overflow='hidden';}
function closeAdminArticleTemplateLibrary(){const modal=document.getElementById('admArticleTemplateModal');if(modal)modal.classList.remove('open');document.body.style.overflow=document.querySelector('.modal.open')?'hidden':'';}
function selectAdminArticleTemplate(type){
  if(!['classic','alternating','steps','practical'].includes(type))return;const editor=document.getElementById('admArticleBody');if(!editor)return;closeAdminArticleTemplateLibrary();
  if(!editor.textContent.trim()){setAdminArticleTemplate(type);return;}
  const names={alternating:'Střídání textu a obrázků',steps:'Návod krok za krokem',practical:'Praktický průvodce'};const name=names[type]||'Klasický článek';
  askConfirm({title:`Použít šablonu „${name}“?`,message:'Současný obsah editoru bude nahrazen. Název, úvodní obrázek a ostatní údaje formuláře zůstanou beze změny.',confirmLabel:'Použít šablonu',onConfirm:()=>setAdminArticleTemplate(type)});
}
function updateAdminArticleScheduleAvailability(){
  const form=document.getElementById('admArticleForm'),checkbox=document.getElementById('admArticleScheduleEnabled'),toggle=document.getElementById('admArticleScheduleToggle'),hint=document.getElementById('admArticleScheduleHint');
  if(!form||!checkbox)return;
  const locked=form.dataset.livePublished==='1';
  checkbox.disabled=locked;checkbox.setAttribute('aria-disabled',locked?'true':'false');
  if(toggle)toggle.classList.toggle('locked',locked);
  if(hint)hint.textContent=locked?'Článek je již veřejný. Pro nové naplánování ho nejprve uložte jako koncept.':'Po zapnutí vyberete datum a čas zveřejnění.';
  if(locked){checkbox.checked=false;toggleAdminArticleSchedule(false,false);}
}
function renderAdminArticleImage(){
  const preview=document.getElementById('admArticleImagePreviewImg'),placeholder=document.getElementById('admArticleImagePlaceholder'),remove=document.getElementById('admArticleImageRemove');
  if(preview){preview.src=adminGuideDraftImage||'';preview.hidden=!adminGuideDraftImage;}
  if(placeholder)placeholder.hidden=!!adminGuideDraftImage;
  if(remove)remove.hidden=!adminGuideDraftImage;
}
function onAdminArticleImage(e){
  const input=e&&e.target,file=input&&input.files&&input.files[0];if(!file)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)){toast('Vyberte obrázek ve formátu JPG, PNG nebo WebP.','declined');input.value='';return;}
  if(file.size>10*1024*1024){toast('Obrázek může mít nejvýše 10 MB.','declined');input.value='';return;}
  const reader=new FileReader();
  reader.onload=()=>{
    const image=new Image();
    image.onload=()=>{
      const ratio=16/9,sourceRatio=image.width/image.height;
      let sx=0,sy=0,sw=image.width,sh=image.height;
      if(sourceRatio>ratio){sw=Math.round(image.height*ratio);sx=Math.round((image.width-sw)/2);}else if(sourceRatio<ratio){sh=Math.round(image.width/ratio);sy=Math.round((image.height-sh)/2);}
      const width=Math.min(1400,sw),height=Math.round(width/ratio),canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
      canvas.getContext('2d').drawImage(image,sx,sy,sw,sh,0,0,width,height);
      let data='';for(const quality of [.82,.72,.62]){data=canvasPhoto(canvas,quality);if(data.length<=1350000)break;}
      if(!data.startsWith('data:image/')||data.length>1350000){toast('Obrázek se nepodařilo zmenšit. Vyberte prosím jiný.','declined');input.value='';return;}
      adminGuideDraftImage=data;renderAdminArticleImage();scheduleAdminArticleAutosave();toast('Úvodní obrázek je připravený.','success');
    };
    image.onerror=()=>{toast('Obrázek se nepodařilo načíst.','declined');input.value='';};
    image.src=String(reader.result||'');
  };
  reader.readAsDataURL(file);
}
function removeAdminArticleImage(){
  adminGuideDraftImage='';const input=document.getElementById('admArticleImageInput');if(input)input.value='';renderAdminArticleImage();scheduleAdminArticleAutosave();
}
function showAdminArticleForm(article,isNew){
  const form=document.getElementById('admArticleForm'),placeholder=document.getElementById('admArticlePlaceholder');
  if(!form)return;clearTimeout(adminGuideAutosaveTimer);adminGuideAutosaveTimer=null;
  const scheduledTime=article.scheduledAt&&Date.parse(article.scheduledAt),isLivePublished=!isNew&&article.published!==false&&(!scheduledTime||scheduledTime<=Date.now());
  if(placeholder)placeholder.hidden=true;form.hidden=false;form.dataset.isNew=isNew?'1':'0';form.dataset.livePublished=isLivePublished?'1':'0';form.dataset.articleTemplate=['classic','alternating','steps','practical'].includes(article.template)?article.template:'classic';
  adminGuideEditingSlug=isNew?null:article.slug;
  document.getElementById('admArticleFormEyebrow').textContent=isNew?'Nový článek':'Úprava článku';
  document.getElementById('admArticleFormTitle').textContent=isNew?'Nový článek':article.title;
  document.getElementById('admArticleTitle').value=article.title||'';
  document.getElementById('admArticleAuthor').value=article.author||'';
  adminGuideDraftImage=article.image||'';const imageInput=document.getElementById('admArticleImageInput');if(imageInput)imageInput.value='';renderAdminArticleImage();
  renderAdminGuideCategories(article.category||'');
  document.getElementById('admArticleTime').value=guideReadingMinutes(article.time);
  const scheduleEnabled=!isLivePublished&&!!article.scheduledAt;document.getElementById('admArticleScheduleEnabled').checked=scheduleEnabled;document.getElementById('admArticleScheduledAt').value=scheduleEnabled?guideLocalDateTimeValue(article.scheduledAt):'';toggleAdminArticleSchedule(scheduleEnabled,false);updateAdminArticleScheduleAvailability();
  document.getElementById('admArticleFeatured').checked=article.featured===true;
  document.getElementById('admArticleLead').value=article.lead||'';
  document.getElementById('admArticleSeoTitle').value=article.seoTitle||'';
  document.getElementById('admArticleSeoDescription').value=article.seoDescription||'';
  document.getElementById('admArticleBody').innerHTML=article.body||(isNew?adminGuideArticleTemplateHtml(form.dataset.articleTemplate):'<h2>Začněte psát</h2><p>Sem napište obsah článku.</p>');
  toggleAdminArticleBlockOrganizer(false);updateAdminArticleSeoPreview();const validation=document.getElementById('admArticleValidation');if(validation){validation.hidden=true;validation.innerHTML='';}
  selectAdminArticleFigure(null);updateGuideEditorToolbar();renderAdminRelatedArticles(article.relatedSlugs||[],article.slug);renderAdminArticleRevisions(article,isNew);
  document.getElementById('admArticlePublished').checked=article.published!==false;
  renderAdminArticleFeedback(article.slug,isNew);
  const deleteButton=document.getElementById('admArticleDeleteBtn'),previewButton=document.getElementById('admArticlePreviewBtn');
  if(deleteButton){deleteButton.hidden=isNew;if(deleteButton.parentElement)deleteButton.parentElement.hidden=isNew;}
  if(previewButton){previewButton.hidden=false;if(previewButton.parentElement)previewButton.parentElement.hidden=false;}
  document.getElementById('admArticleErr').textContent='';
  document.getElementById('admArticleSavedAt').textContent=article.updatedAt?('Naposledy upraveno '+new Date(article.updatedAt).toLocaleString('cs-CZ',{dateStyle:'medium',timeStyle:'short'})):'';
  const category=document.getElementById('admArticleCategory');if(category&&category._ddRefresh)category._ddRefresh();
  renderAdminArticleList();
}
function newAdminArticle(){
  if(!adminGuideCategories.length){toast('Nejdříve vytvořte alespoň jednu kategorii.','declined');return;}
  showAdminArticleForm({title:'',slug:'',author:auth.name||'',category:'',time:'5 minut čtení',lead:'',seoTitle:'',seoDescription:'',body:'',template:'classic',published:false,featured:false,scheduledAt:'',relatedSlugs:[],revisions:[]},true);
  setTimeout(()=>document.getElementById('admArticleTitle')?.focus(),30);
}
function editAdminArticle(slug){
  const article=adminGuideArticles.find(item=>item.slug===slug);if(!article)return;
  showAdminArticleForm(article,false);
}
function guideEditorCommand(command,value){
  const editor=document.getElementById('admArticleBody');if(!editor)return;
  editor.focus();document.execCommand(command,false,value||null);scheduleAdminArticleAutosave();updateGuideEditorToolbar();
}
function updateGuideEditorToolbar(){
  let format='';try{format=String(document.queryCommandValue('formatBlock')||'').toLowerCase().replace(/[<>]/g,'');}catch(e){}
  document.querySelectorAll('[data-editor-command],[data-editor-format]').forEach(button=>{let active=false;try{active=button.dataset.editorCommand?document.queryCommandState(button.dataset.editorCommand):format===button.dataset.editorFormat;}catch(e){}button.classList.toggle('on',active);button.setAttribute('aria-pressed',active?'true':'false');});
}
function guideEditorLink(){
  const url=prompt('Vložte adresu odkazu (https://…):','https://');
  if(!url)return;if(!/^https?:\/\//i.test(url)){toast('Odkaz musí začínat http:// nebo https://','declined');return;}
  guideEditorCommand('createLink',url);
}
function chooseAdminArticleBodyImage(){
  const editor=document.getElementById('admArticleBody'),input=document.getElementById('admArticleBodyImageInput');
  if(!editor||!input)return;
  if(editor.querySelectorAll('img.guide-inline-image').length>=8){toast('Do jednoho článku můžete vložit nejvýše 8 obrázků.','declined');return;}
  captureAdminGuideEditorRange();adminGuideImageInputMode='single';input.multiple=false;input.value='';input.click();
}
function chooseAdminArticlePlaceholderImage(placeholder){
  const editor=document.getElementById('admArticleBody'),input=document.getElementById('admArticleBodyImageInput');if(!editor||!input||!placeholder||!editor.contains(placeholder))return;
  if(editor.querySelectorAll('img.guide-inline-image').length>=8){toast('Do jednoho článku můžete vložit nejvýše 8 obrázků.','declined');return;}
  const range=document.createRange();range.selectNode(placeholder);adminGuideEditorRange=range;adminGuideImageInputMode='single';input.multiple=false;input.value='';input.click();
}
function chooseAdminArticleGallery(){
  const editor=document.getElementById('admArticleBody'),input=document.getElementById('admArticleBodyImageInput');if(!editor||!input)return;
  const remaining=8-editor.querySelectorAll('img.guide-inline-image').length;if(remaining<=0){toast('Do jednoho článku můžete vložit nejvýše 8 obrázků.','declined');return;}
  captureAdminGuideEditorRange();adminGuideImageInputMode='gallery';input.multiple=true;input.value='';input.click();
}
function captureAdminGuideEditorRange(){
  const editor=document.getElementById('admArticleBody'),selection=window.getSelection();
  adminGuideEditorRange=editor&&selection&&selection.rangeCount&&editor.contains(selection.anchorNode)?selection.getRangeAt(0).cloneRange():null;
}
function adminGuideInsertionRange(){
  const editor=document.getElementById('admArticleBody'),range=adminGuideEditorRange&&editor.contains(adminGuideEditorRange.commonAncestorContainer)?adminGuideEditorRange:document.createRange();
  if(!adminGuideEditorRange||!editor.contains(range.commonAncestorContainer)){range.selectNodeContents(editor);range.collapse(false);}return range;
}
function prepareAdminArticleBodyImage(file){
  return new Promise((resolve,reject)=>{
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){reject(new Error('Vyberte obrázek ve formátu JPG, PNG nebo WebP.'));return;}
    if(file.size>10*1024*1024){reject(new Error('Obrázek může mít nejvýše 10 MB.'));return;}
    const reader=new FileReader();
    reader.onerror=()=>reject(new Error('Obrázek se nepodařilo načíst.'));
    reader.onload=()=>{
      const image=new Image();
      image.onerror=()=>reject(new Error('Soubor není platný obrázek.'));
      image.onload=()=>{
        const sourceWidth=image.naturalWidth||image.width,sourceHeight=image.naturalHeight||image.height;
        if(!sourceWidth||!sourceHeight||sourceWidth>6000||sourceHeight>6000||sourceWidth*sourceHeight>16000000){reject(new Error('Obrázek má příliš velké rozměry.'));return;}
        const scale=Math.min(1,1200/Math.max(sourceWidth,sourceHeight));
        const width=Math.max(1,Math.round(sourceWidth*scale)),height=Math.max(1,Math.round(sourceHeight*scale));
        const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
        const context=canvas.getContext('2d');if(!context){reject(new Error('Obrázek se nepodařilo zpracovat.'));return;}
        context.drawImage(image,0,0,width,height);
        let data='';for(const quality of [.82,.7,.58,.46]){data=canvasPhoto(canvas,quality);if(data.length<=800000)break;}
        if(!data.startsWith('data:image/')||data.length>800000){reject(new Error('Obrázek se nepodařilo dostatečně zmenšit. Vyberte jiný.'));return;}
        resolve(data);
      };
      image.src=String(reader.result||'');
    };
    reader.readAsDataURL(file);
  });
}
function createAdminArticleFigure(data,{alt='',caption=''}={}){
  const image=document.createElement('img');image.className='guide-inline-image';image.src=data;image.alt=alt;
  const figure=document.createElement('figure');figure.className='guide-inline-figure guide-image-center guide-image-full';figure.appendChild(image);
  if(caption){const figcaption=document.createElement('figcaption');figcaption.className='guide-inline-caption';figcaption.textContent=caption;figure.appendChild(figcaption);}return figure;
}
function requestAdminArticleImageDetails(data){
  const modal=document.getElementById('admArticleImageDetailsModal'),preview=document.getElementById('admArticleImageDetailsPreview'),alt=document.getElementById('admArticleImageAlt'),caption=document.getElementById('admArticleImageCaption'),err=document.getElementById('admArticleImageDetailsErr');
  if(!modal||!preview||!alt||!caption)return Promise.resolve(null);
  if(adminGuideImageDetailsResolve)closeAdminArticleImageDetails(true);
  preview.src=data;alt.value='';caption.value='';if(err)err.textContent='';modal.classList.add('open');document.body.style.overflow='hidden';setTimeout(()=>alt.focus(),40);
  return new Promise(resolve=>{adminGuideImageDetailsResolve=resolve;});
}
function closeAdminArticleImageDetails(cancelled){
  const modal=document.getElementById('admArticleImageDetailsModal');if(modal)modal.classList.remove('open');document.body.style.overflow=document.querySelector('.modal.open')?'hidden':'';
  const resolve=adminGuideImageDetailsResolve;adminGuideImageDetailsResolve=null;if(resolve)resolve(cancelled?null:{alt:String(document.getElementById('admArticleImageAlt')?.value||'').trim().slice(0,180),caption:String(document.getElementById('admArticleImageCaption')?.value||'').trim().slice(0,180)});
}
function submitAdminArticleImageDetails(event){
  if(event)event.preventDefault();const alt=String(document.getElementById('admArticleImageAlt')?.value||'').trim(),err=document.getElementById('admArticleImageDetailsErr');if(!alt){if(err)err.textContent='Napište krátký alternativní popis obrázku.';document.getElementById('admArticleImageAlt')?.focus();return false;}if(err)err.textContent='';closeAdminArticleImageDetails(false);return false;
}
function finishAdminGuideInsert(node){
  const editor=document.getElementById('admArticleBody'),range=adminGuideInsertionRange(),paragraph=document.createElement('p');paragraph.appendChild(document.createElement('br'));
  range.deleteContents();const fragment=document.createDocumentFragment();fragment.append(node,paragraph);range.insertNode(fragment);
  const selection=window.getSelection();range.setStart(paragraph,0);range.collapse(true);selection.removeAllRanges();selection.addRange(range);adminGuideEditorRange=null;editor.focus();scheduleAdminArticleAutosave();
}
async function onAdminArticleBodyImages(files){
  const list=[...(files||[])];if(!list.length)return;
  const editor=document.getElementById('admArticleBody');if(!editor)return;
  try{
    if(adminGuideImageInputMode==='replace'&&adminGuideSelectedFigure){
      const data=await prepareAdminArticleBodyImage(list[0]),image=adminGuideSelectedFigure.querySelector('img');if(image)image.src=data;
      selectAdminArticleFigure(adminGuideSelectedFigure);scheduleAdminArticleAutosave();toast('Obrázek byl vyměněn.','success');return;
    }
    const remaining=8-editor.querySelectorAll('img.guide-inline-image').length,chosen=list.slice(0,remaining);if(!chosen.length)throw new Error('Do jednoho článku můžete vložit nejvýše 8 obrázků.');
    const data=[];for(const file of chosen)data.push(await prepareAdminArticleBodyImage(file));
    if(adminGuideImageInputMode==='gallery'&&data.length>1){
      const gallery=document.createElement('div');gallery.className='guide-image-gallery';data.forEach((src,index)=>gallery.appendChild(createAdminArticleFigure(src,{alt:chosen[index].name.replace(/\.[^.]+$/,'')})));finishAdminGuideInsert(gallery);toast(`Galerie s ${data.length} obrázky byla vložena.`,'success');
    }else{
      const details=await requestAdminArticleImageDetails(data[0]);if(!details){adminGuideEditorRange=null;return;}
      finishAdminGuideInsert(createAdminArticleFigure(data[0],details));toast('Obrázek byl vložen.','success');
    }
  }catch(error){adminGuideEditorRange=null;toast(error.message||'Obrázek se nepodařilo vložit.','declined');}
}
function selectAdminArticleFigure(figure){
  const editor=document.getElementById('admArticleBody'),tools=document.getElementById('admArticleImageTools');
  editor?.querySelectorAll('.guide-inline-figure.selected').forEach(item=>item.classList.remove('selected'));adminGuideSelectedFigure=figure&&editor?.contains(figure)?figure:null;
  if(adminGuideSelectedFigure)adminGuideSelectedFigure.classList.add('selected');if(tools)tools.hidden=!adminGuideSelectedFigure;
}
function setAdminArticleImageAlign(align){
  if(!adminGuideSelectedFigure)return;adminGuideSelectedFigure.classList.remove('guide-image-left','guide-image-center','guide-image-right');adminGuideSelectedFigure.classList.add('guide-image-'+align);if(align!=='center'&&adminGuideSelectedFigure.classList.contains('guide-image-full')){adminGuideSelectedFigure.classList.remove('guide-image-full');adminGuideSelectedFigure.classList.add('guide-image-medium');}scheduleAdminArticleAutosave();
}
function setAdminArticleImageSize(size){
  if(!adminGuideSelectedFigure)return;adminGuideSelectedFigure.classList.remove('guide-image-small','guide-image-medium','guide-image-full');adminGuideSelectedFigure.classList.add('guide-image-'+size);if(size==='full'){adminGuideSelectedFigure.classList.remove('guide-image-left','guide-image-right');adminGuideSelectedFigure.classList.add('guide-image-center');}scheduleAdminArticleAutosave();
}
function replaceAdminArticleSelectedImage(){
  const input=document.getElementById('admArticleBodyImageInput');if(!adminGuideSelectedFigure||!input)return;adminGuideImageInputMode='replace';input.multiple=false;input.value='';input.click();
}
function removeAdminArticleSelectedImage(){
  if(!adminGuideSelectedFigure)return;const gallery=adminGuideSelectedFigure.closest('.guide-image-gallery');adminGuideSelectedFigure.remove();if(gallery&&!gallery.querySelector('figure'))gallery.remove();selectAdminArticleFigure(null);scheduleAdminArticleAutosave();toast('Obrázek byl odstraněn.','success');
}
function insertAdminArticleCallout(type){
  const labels={tip:'Tip',important:'Důležité',warn:'Upozornění'},classes={tip:'guide-callout guide-callout-tip',important:'guide-callout guide-callout-important',warn:'guide-callout guide-callout-warn'},box=document.createElement('div');
  box.className=classes[type]||classes.tip;box.innerHTML=`<strong>${labels[type]||labels.tip}:</strong> Doplňte text.`;captureAdminGuideEditorRange();finishAdminGuideInsert(box);
  const selection=window.getSelection(),range=document.createRange();range.selectNodeContents(box);range.collapse(false);selection.removeAllRanges();selection.addRange(range);toast('Informační box byl vložen.','success');
}
function insertAdminArticleBlock(type){
  let block=null;
  if(type==='checklist'){
    block=document.createElement('div');block.className='guide-checklist';const title=document.createElement('h3');title.textContent='Kontrolní seznam';block.appendChild(title);
    ['První položka','Druhá položka','Třetí položka'].forEach(text=>{const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';label.append(input,document.createTextNode(text));block.appendChild(label);});
  }else if(type==='source'){
    block=document.createElement('p');block.className='guide-source';const strong=document.createElement('strong');strong.textContent='Zdroj: ';block.append(strong,document.createTextNode('Doplňte název nebo odkaz na odborný zdroj.'));
  }else if(type==='separator')block=document.createElement('hr');
  if(!block)return;captureAdminGuideEditorRange();finishAdminGuideInsert(block);toast(type==='checklist'?'Checklist byl vložen.':type==='source'?'Řádek pro zdroj byl vložen.':'Oddělovač byl vložen.','success');
}
function adminArticleMediaItems(){
  const seen=new Set(),items=[];adminGuideArticles.forEach(article=>{if(article.image&&!seen.has(article.image)){seen.add(article.image);items.push({src:article.image,label:article.title+' – úvodní obrázek'});}const doc=new DOMParser().parseFromString(article.body||'','text/html');doc.querySelectorAll('img.guide-inline-image').forEach((image,index)=>{if(!image.src||seen.has(image.src))return;seen.add(image.src);items.push({src:image.src,label:article.title+' – obrázek '+(index+1)});});});return items.slice(0,80);
}
function openAdminArticleMediaLibrary(){
  captureAdminGuideEditorRange();const modal=document.getElementById('admArticleMediaModal'),grid=document.getElementById('admArticleMediaGrid');if(!modal||!grid)return;const items=adminArticleMediaItems();
  grid.innerHTML=items.length?items.map((item,index)=>`<button type="button" data-media-index="${index}"><img src="${esc(item.src)}" alt=""><span>${esc(item.label)}</span></button>`).join(''):'<div class="empty">Knihovna je zatím prázdná. Nahrajte první obrázek do některého článku.</div>';
  grid.querySelectorAll('[data-media-index]').forEach(button=>button.onclick=()=>insertAdminArticleLibraryImage(items[Number(button.dataset.mediaIndex)]));modal.classList.add('open');document.body.style.overflow='hidden';
}
function closeAdminArticleMediaLibrary(){const modal=document.getElementById('admArticleMediaModal');if(modal)modal.classList.remove('open');document.body.style.overflow=document.querySelector('.modal.open')?'hidden':'';}
async function insertAdminArticleLibraryImage(item){
  if(!item)return;try{const response=await fetch(item.src),blob=await response.blob(),file=new File([blob],'obrazek.'+(blob.type==='image/png'?'png':blob.type==='image/jpeg'?'jpg':'webp'),{type:blob.type});adminGuideImageInputMode='single';closeAdminArticleMediaLibrary();await onAdminArticleBodyImages([file]);}catch(error){toast('Obrázek z knihovny se nepodařilo vložit.','declined');}
}
document.addEventListener('click',event=>{
  const removePlaceholder=event.target.closest&&event.target.closest('#admArticleBody .guide-image-placeholder-remove');
  if(removePlaceholder){event.preventDefault();removePlaceholder.closest('.guide-image-placeholder')?.remove();scheduleAdminArticleAutosave();return;}
  const imagePlaceholder=event.target.closest&&event.target.closest('#admArticleBody .guide-image-placeholder');
  if(imagePlaceholder){event.preventDefault();chooseAdminArticlePlaceholderImage(imagePlaceholder);return;}
  const button=event.target.closest&&event.target.closest('[data-guide-body-image-button]');
  if(button){event.preventDefault();chooseAdminArticleBodyImage();return;}
  const figure=event.target.closest&&event.target.closest('#admArticleBody .guide-inline-figure');if(figure){selectAdminArticleFigure(figure);return;}
  if(!event.target.closest?.('#admArticleImageTools'))selectAdminArticleFigure(null);
});
document.addEventListener('keydown',event=>{
  const removePlaceholder=event.target.closest&&event.target.closest('#admArticleBody .guide-image-placeholder-remove'),imagePlaceholder=event.target.closest&&event.target.closest('#admArticleBody .guide-image-placeholder');
  if((event.key==='Enter'||event.key===' ')&&removePlaceholder){event.preventDefault();removePlaceholder.closest('.guide-image-placeholder')?.remove();scheduleAdminArticleAutosave();}
  else if((event.key==='Enter'||event.key===' ')&&imagePlaceholder){event.preventDefault();chooseAdminArticlePlaceholderImage(imagePlaceholder);}
});
document.addEventListener('change',event=>{
  if(event.target&&event.target.id==='admArticleBodyImageInput'){const files=[...(event.target.files||[])];event.target.value='';onAdminArticleBodyImages(files);}
  else if(event.target&&event.target.closest&&event.target.closest('#admArticleForm'))scheduleAdminArticleAutosave();
});
document.addEventListener('input',event=>{if(event.target&&event.target.closest&&event.target.closest('#admArticleForm')){if(['admArticleTitle','admArticleLead'].includes(event.target.id))updateAdminArticleSeoPreview();scheduleAdminArticleAutosave();}});
document.addEventListener('selectionchange',()=>{const editor=document.getElementById('admArticleBody'),selection=window.getSelection();if(editor&&selection&&selection.anchorNode&&editor.contains(selection.anchorNode))updateGuideEditorToolbar();});
document.addEventListener('dragstart',event=>{if(!adminGuideBlockOrganizer)return;const editor=document.getElementById('admArticleBody'),block=event.target.closest?.('#admArticleBody > *');if(!editor||!block||block.parentElement!==editor)return;adminGuideDraggedBlock=block;block.classList.add('block-dragging');event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/x-zenvoria-article-block','1');});
document.addEventListener('dragover',event=>{if(event.target.closest?.('#admArticleBody')&&event.dataTransfer?.types.includes('Files')){event.preventDefault();document.getElementById('admArticleBody')?.classList.add('dragging');}});
document.addEventListener('dragover',event=>{if(!adminGuideDraggedBlock)return;const editor=document.getElementById('admArticleBody'),target=event.target.closest?.('#admArticleBody > *');if(!editor||!target||target===adminGuideDraggedBlock||target.parentElement!==editor)return;event.preventDefault();const rect=target.getBoundingClientRect(),after=event.clientY>rect.top+rect.height/2;editor.insertBefore(adminGuideDraggedBlock,after?target.nextSibling:target);});
document.addEventListener('dragleave',event=>{if(event.target.closest?.('#admArticleBody'))document.getElementById('admArticleBody')?.classList.remove('dragging');});
document.addEventListener('drop',event=>{const editor=event.target.closest?.('#admArticleBody');if(!editor)return;event.preventDefault();editor.classList.remove('dragging');if(adminGuideDraggedBlock){scheduleAdminArticleAutosave();return;}const files=[...(event.dataTransfer?.files||[])].filter(file=>file.type.startsWith('image/'));if(!files.length){toast('Přetáhněte obrázek ve formátu JPG, PNG nebo WebP.','declined');return;}const pointRange=document.caretRangeFromPoint&&document.caretRangeFromPoint(event.clientX,event.clientY);adminGuideEditorRange=pointRange&&editor.contains(pointRange.commonAncestorContainer)?pointRange:null;adminGuideImageInputMode=files.length>1?'gallery':'single';onAdminArticleBodyImages(files);});
document.addEventListener('dragend',()=>{if(!adminGuideDraggedBlock)return;adminGuideDraggedBlock.classList.remove('block-dragging');adminGuideDraggedBlock=null;scheduleAdminArticleAutosave();});
function collectAdminArticleForm(){
  const original=adminGuideEditingSlug;
  const existing=original?adminGuideArticles.find(item=>item.slug===original):null;
  const title=document.getElementById('admArticleTitle').value.trim();
  const minutes=Number(document.getElementById('admArticleTime').value);
  const published=document.getElementById('admArticlePublished').checked;
  const bodyEditor=document.getElementById('admArticleBody'),cleanBody=bodyEditor.cloneNode(true);cleanBody.querySelectorAll('.guide-image-placeholder').forEach(item=>item.remove());
  const scheduleEnabled=document.getElementById('admArticleScheduleEnabled').checked;
  const now=new Date().toISOString();
  const scheduledAt=scheduleEnabled?guideScheduledIso(document.getElementById('admArticleScheduledAt').value):'';
  const existingWasScheduled=existing&&existing.scheduledAt&&Date.parse(existing.scheduledAt)>Date.now();
  const publishedAt=published?((existing&&existing.publishedAt&&!(existingWasScheduled&&scheduledAt!==existing.scheduledAt))?existing.publishedAt:(scheduledAt||now)):((existing&&existing.publishedAt)||'');
  return {
    original,
    minutes,
    scheduleEnabled,
    bodyText:cleanBody.textContent.trim(),
    article:{
      slug:slugifyGuideArticle(title),title,
      author:document.getElementById('admArticleAuthor').value.trim(),
      category:document.getElementById('admArticleCategory').value,
      time:guideReadingTimeLabel(minutes),
      lead:document.getElementById('admArticleLead').value.trim(),
      seoTitle:document.getElementById('admArticleSeoTitle').value.trim(),
      seoDescription:document.getElementById('admArticleSeoDescription').value.trim(),
      body:(published?cleanBody.innerHTML:bodyEditor.innerHTML).trim(),
      template:['classic','alternating','steps','practical'].includes(document.getElementById('admArticleForm').dataset.articleTemplate)?document.getElementById('admArticleForm').dataset.articleTemplate:'classic',
      image:adminGuideDraftImage,
      published,
      featured:document.getElementById('admArticleFeatured').checked,
      scheduledAt,
      publishedAt,
      updatedAt:now,
      relatedSlugs:[...document.querySelectorAll('#admArticleRelatedList input:checked')].map(input=>input.value).slice(0,6),
      revisions:Array.isArray(existing&&existing.revisions)?existing.revisions:[],
    },
  };
}
function scheduleAdminArticleAutosave(){
  clearTimeout(adminGuideAutosaveTimer);
  const form=document.getElementById('admArticleForm'),status=document.getElementById('admArticleSavedAt');if(!form||form.hidden)return;
  const published=document.getElementById('admArticlePublished')?.checked;
  const storedArticle=adminGuideEditingSlug&&adminGuideArticles.find(item=>item.slug===adminGuideEditingSlug);
  if(published||(storedArticle&&storedArticle.published!==false)){if(status)status.textContent='Změny veřejného článku se uloží až tlačítkem „Uložit článek“.';return;}
  if(status)status.textContent='Koncept čeká na automatické uložení…';
  adminGuideAutosaveTimer=setTimeout(autoSaveAdminArticle,1800);
}
function syncAdminArticleSanitizedImages(article){
  if(!article)return;
  adminGuideDraftImage=article.image||'';renderAdminArticleImage();
  const editor=document.getElementById('admArticleBody');if(!editor)return;
  const parsed=new DOMParser().parseFromString(`<div>${article.body||''}</div>`,'text/html');
  const cleanImages=[...parsed.querySelectorAll('img.guide-inline-image')],editorImages=[...editor.querySelectorAll('img.guide-inline-image')];
  if(cleanImages.length!==editorImages.length)return;
  editorImages.forEach((image,index)=>{image.src=cleanImages[index].src;image.alt=cleanImages[index].alt||'';});
}
async function autoSaveAdminArticle(){
  adminGuideAutosaveTimer=null;if(adminGuideAutosaveInFlight)return scheduleAdminArticleAutosave();
  const snapshot=collectAdminArticleForm(),article=snapshot.article,status=document.getElementById('admArticleSavedAt');
  const storedArticle=snapshot.original&&adminGuideArticles.find(item=>item.slug===snapshot.original);
  if(article.published||(storedArticle&&storedArticle.published!==false)||!Number.isInteger(snapshot.minutes)||snapshot.minutes<1||snapshot.minutes>999||(snapshot.scheduleEnabled&&!article.scheduledAt)||!article.title||!article.author||!article.lead||!snapshot.bodyText||!article.category||!adminGuideCategories.includes(article.category)){
    if(status&&!article.published)status.textContent='Koncept se automaticky uloží po vyplnění povinných polí.';return;
  }
  if(adminGuideArticles.some(item=>item.slug===article.slug&&item.slug!==snapshot.original)){if(status)status.textContent='Automatické uložení čeká na jedinečný název článku.';return;}
  article.featured=!!(storedArticle&&storedArticle.featured);
  const previous=adminGuideArticles.map(item=>({...item}));
  const next=previous.map(item=>({...item}));
  const index=snapshot.original?next.findIndex(item=>item.slug===snapshot.original):-1;
  if(index>=0)next.splice(index,1,article);else next.push(article);
  adminGuideAutosaveInFlight=true;const button=document.getElementById('admArticleSaveBtn');if(button)button.disabled=true;if(status)status.textContent='Automaticky ukládám koncept…';
  try{
    const result=await api('/settings/guideArticles',{method:'PUT',body:{value:next}});
    adminGuideArticles=result&&Array.isArray(result.value)?result.value:next;
    adminGuideEditingSlug=article.slug;document.getElementById('admArticleForm').dataset.isNew='0';
    syncAdminArticleSanitizedImages(adminGuideArticles.find(item=>item.slug===article.slug));
    const deleteButton=document.getElementById('admArticleDeleteBtn'),previewButton=document.getElementById('admArticlePreviewBtn');
    if(deleteButton){deleteButton.hidden=false;if(deleteButton.parentElement)deleteButton.parentElement.hidden=false;}
    if(previewButton){previewButton.hidden=false;if(previewButton.parentElement)previewButton.parentElement.hidden=false;}
    document.getElementById('admArticleFormEyebrow').textContent='Uložený koncept';document.getElementById('admArticleFormTitle').textContent=article.title;
    applyGuideArticles(adminGuideArticles);guideArticlesLoaded=true;renderAdminArticleList();
    if(status)status.textContent='Koncept automaticky uložen '+new Date().toLocaleTimeString('cs-CZ',{hour:'2-digit',minute:'2-digit'});
  }catch(error){adminGuideArticles=previous;if(status)status.textContent='Automatické uložení se nezdařilo.';}
  finally{adminGuideAutosaveInFlight=false;if(button)button.disabled=false;}
}
function saveAdminArticle(e){
  if(e)e.preventDefault();
  clearTimeout(adminGuideAutosaveTimer);adminGuideAutosaveTimer=null;
  if(adminGuideAutosaveInFlight){toast('Počkejte prosím na dokončení automatického uložení.','declined');return false;}
  const form=document.getElementById('admArticleForm'),err=document.getElementById('admArticleErr');
  const snapshot=collectAdminArticleForm(),original=snapshot.original,minutes=snapshot.minutes,article=snapshot.article;
  err.textContent='';
  const validation=validateAdminArticleSnapshot(snapshot);if(article.published)renderAdminArticleValidation(validation,!validation.ok);
  if(!Number.isInteger(minutes)||minutes<1||minutes>999){err.textContent='Doba čtení musí být celé číslo od 1 do 999.';return false;}
  if(snapshot.scheduleEnabled&&!article.scheduledAt){err.textContent='Vyberte datum a čas naplánovaného zveřejnění.';toast('Vyberte datum a čas zveřejnění.','declined');return false;}
  if(!article.category||!adminGuideCategories.includes(article.category)){err.textContent='Nemáte vybranou kategorii.';toast('Nemáte vybranou kategorii.','declined');return false;}
  if(!article.title||!article.author||!article.lead||!snapshot.bodyText){err.textContent='Vyplňte název, autora, krátký úvod a obsah článku.';return false;}
  if(adminGuideArticles.some(item=>item.slug===article.slug&&item.slug!==original)){err.textContent='Článek se stejným nebo příliš podobným názvem už existuje.';return false;}
  if(article.published&&!validation.ok){err.textContent='Před publikováním opravte chyby uvedené v kontrole článku.';toast('Článek ještě není připravený k publikování.','declined');return false;}
  const existing=original&&adminGuideArticles.find(item=>item.slug===original);
  if(existing){
    const revision={title:existing.title,author:existing.author,category:existing.category,time:existing.time,lead:existing.lead,seoTitle:existing.seoTitle||'',seoDescription:existing.seoDescription||'',body:existing.body,template:existing.template||'classic',featured:existing.featured===true,published:existing.published!==false,createdAt:new Date().toISOString(),savedBy:auth.name||auth.email||'Správce'};
    article.revisions=[...(existing.revisions||[]),revision].slice(-5);
  }
  if(article.featured&&article.published){
    const queued=article.scheduledAt&&Date.parse(article.scheduledAt)>Date.now();
    adminGuideArticles.forEach(item=>{if(!queued||guideArticleIsScheduled(item))item.featured=false;});
  }
  if(original&&original!==article.slug)adminGuideArticles.forEach(item=>{item.relatedSlugs=(item.relatedSlugs||[]).map(slug=>slug===original?article.slug:slug);});
  const index=original?adminGuideArticles.findIndex(item=>item.slug===original):-1;
  if(index>=0)adminGuideArticles.splice(index,1,article);else adminGuideArticles.push(article);
  adminGuideEditingSlug=article.slug;form.dataset.isNew='0';
  persistAdminGuideArticles('Článek byl uložen.');
  return false;
}
async function persistAdminGuideArticles(successMessage){
  const button=document.getElementById('admArticleSaveBtn');if(button)button.disabled=true;
  try{
    const result=await api('/settings/guideArticles',{method:'PUT',body:{value:adminGuideArticles}});
    if(result&&Array.isArray(result.value))adminGuideArticles=result.value;
    applyGuideArticles(adminGuideArticles);guideArticlesLoaded=true;
    renderAdminArticleList();
    const current=adminGuideArticles.find(item=>item.slug===adminGuideEditingSlug);
    if(current)showAdminArticleForm(current,false);
    toast(successMessage,'success');
  }catch(e){toast('Uložení článků se nezdařilo: '+(e.message||''),'declined');}
  finally{if(button)button.disabled=false;}
}
function deleteAdminArticle(){
  const article=adminGuideArticles.find(item=>item.slug===adminGuideEditingSlug);if(!article)return;
  askConfirm({title:'Smazat článek?',icon:trashSVG(),message:`Článek „${esc(article.title)}“ bude trvale odstraněn z Průvodce péčí.`,confirmLabel:'Smazat',danger:true,onConfirm:async()=>{
    adminGuideArticles=adminGuideArticles.filter(item=>item.slug!==article.slug);adminGuideArticles.forEach(item=>{item.relatedSlugs=(item.relatedSlugs||[]).filter(slug=>slug!==article.slug);});adminGuideEditingSlug=null;
    await persistAdminGuideArticles('Článek byl smazán.');
    const form=document.getElementById('admArticleForm'),placeholder=document.getElementById('admArticlePlaceholder');if(form)form.hidden=true;if(placeholder)placeholder.hidden=false;
  }});
}
function moveAdminArticle(slug,direction){
  const index=adminGuideArticles.findIndex(item=>item.slug===slug),next=index+direction;
  if(index<0||next<0||next>=adminGuideArticles.length)return;
  [adminGuideArticles[index],adminGuideArticles[next]]=[adminGuideArticles[next],adminGuideArticles[index]];
  renderAdminArticleList();persistAdminGuideArticles('Pořadí článků bylo uloženo.');
}
function previewAdminArticle(){
  const form=document.getElementById('admArticleForm'),modal=document.getElementById('admArticlePreviewModal'),frame=document.getElementById('admArticlePreviewFrame');if(!form||form.hidden||!modal||!frame)return;
  const snapshot=collectAdminArticleForm(),article=snapshot.article;
  const origin=location.origin,meta=`${article.author?`<span>Autor: ${esc(article.author)}</span>`:''}${guideArticleDateMeta(article,true)}<span>${esc(Number.isInteger(snapshot.minutes)?article.time:'5 minut čtení')}</span>`;
  const schedule=guideArticleIsScheduled(article)?`<div class="guide-callout"><b>Naplánováno:</b> ${esc(new Date(article.scheduledAt).toLocaleString('cs-CZ',{dateStyle:'long',timeStyle:'short'}))}</div>`:'';
  const prepared=prepareGuideArticleBody(article.body||'<p>Obsah článku se zobrazí zde.</p>'),wideTemplate=['alternating','steps'].includes(article.template),practical=article.template==='practical';
  const fallbackStyle=`html,body{min-height:100%;margin:0;background:#0a2616;color:#e8f1ea}body{font-family:Arial,sans-serif}.guide-article{display:block;min-height:100vh;padding:52px 0}.wrap{max-width:1180px;margin:0 auto;padding:0 28px}.guide-article h1,.guide-article h2,.guide-article h3{font-family:Georgia,serif}.guide-article img{max-width:100%;height:auto}`;
  const headInner=`<span class="guide-category">${esc(article.category||'Bez kategorie')}</span><h1>${esc(article.title||'Název článku')}</h1><p>${esc(article.lead||'Krátký úvod článku se zobrazí zde.')}</p><div class="guide-meta">${meta}</div>${schedule}`;
  let previewContent;
  if(practical){const hero=`<header class="guide-article-head guide-practical-head${article.image?'':' no-image'}"><div>${headInner}</div>${article.image?`<img src="${esc(article.image)}" alt="${esc(article.title)}">`:''}</header>`;previewContent=`${hero}<div class="guide-article-layout guide-practical-layout"><div class="guide-article-body">${prepared.html}</div>${guidePracticalAsideHtml(prepared,true)}</div>${guideRelatedHtml(article)}${prepared.practicalConclusion||''}`;}
  else{const previewLayout=wideTemplate?`<div class="guide-article-layout guide-layout-alternating"><div class="guide-article-body guide-body-alternating">${prepared.html}</div></div>`:`<div class="guide-article-layout">${guideArticleAsideHtml(prepared.toc,true)}<div class="guide-article-body">${prepared.html}</div></div>`;previewContent=`<header class="guide-article-head">${headInner}</header>${article.image&&!wideTemplate?`<img class="guide-article-cover" src="${esc(article.image)}" alt="${esc(article.title)}">`:''}${previewLayout}`;}
  frame.srcdoc=`<!doctype html><html lang="cs" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' 'unsafe-inline' ${esc(origin)}; font-src 'self' ${esc(origin)} data:; img-src data:; base-uri 'none'; form-action 'none'"><style>${fallbackStyle}</style><link rel="stylesheet" href="${esc(origin)}/app.css"></head><body><main class="guide-article"><div class="wrap">${previewContent}</div></main></body></html>`;
  setAdminArticlePreviewSize('desktop');modal.classList.add('open');document.body.style.overflow='hidden';
}
function setAdminArticlePreviewSize(size){
  const frame=document.getElementById('admArticlePreviewFrame');if(frame)frame.classList.toggle('mobile',size==='mobile');
  document.querySelectorAll('[data-article-preview-size]').forEach(button=>button.classList.toggle('on',button.dataset.articlePreviewSize===size));
}
function closeAdminArticlePreview(){const modal=document.getElementById('admArticlePreviewModal');if(modal)modal.classList.remove('open');document.body.style.overflow=document.querySelector('.modal.open')?'hidden':'';}
document.addEventListener('click',event=>{const button=event.target.closest&&event.target.closest('[data-article-preview-size]');if(button)setAdminArticlePreviewSize(button.dataset.articlePreviewSize);});

function renderAdminServices(){
  const err=document.getElementById('svcErr');if(err)err.textContent='';
  const nameEl=document.getElementById('svcName'),descEl=document.getElementById('svcDesc');
  if(nameEl)nameEl.value='';if(descEl)descEl.value='';
  const listEl=document.getElementById('svcList'),countEl=document.getElementById('svcCount');
  if(countEl)countEl.textContent=SERVICES.length;
  if(listEl)listEl.innerHTML=SERVICES.length?SERVICES.map(s=>{
    const n=caregiversForService(s.id).length;
    return `<div class="row" style="display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid var(--line)">
      <div style="flex:1;min-width:0">
        <b style="display:block;font-size:14px">${esc(s.name)}</b>
        ${s.desc?`<span style="display:block;font-size:12px;color:var(--muted)">${esc(s.desc)}</span>`:''}
      </div>
      <span style="flex:0 0 auto;font-size:12px;color:var(--muted)">${n} pečujících</span>
      <button type="button" class="svc-detail-btn" title="Zobrazit detail" aria-label="Zobrazit detail služby ${esc(s.name)}" onclick="openSvcDetail('${s.id}')">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.6"/></svg>
      </button>
    </div>`;}).join(''):'<div class="empty">Zatím žádné služby.</div>';
}
function caregiversForService(id){
  return CAREGIVERS.filter(c=>Array.isArray(c.services)&&c.services.includes(id));
}
/* stejná logika jako slugifyServiceId na serveru — ať se lokální id shoduje s tím, co se skutečně uloží */
function slugifyServiceId(name){
  return String(name||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'')
    .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,30)||'sluzba';
}
function addService(e){
  if(e)e.preventDefault();
  const nameEl=document.getElementById('svcName'),descEl=document.getElementById('svcDesc'),err=document.getElementById('svcErr');
  const name=(nameEl.value||'').trim();
  if(err)err.textContent='';
  if(!name){if(err)err.textContent='Zadejte název služby.';return false;}
  if(SERVICES.some(s=>s.name.toLowerCase()===name.toLowerCase())){if(err)err.textContent='Tato služba už v seznamu je.';return false;}
  let id=slugifyServiceId(name);
  while(SERVICES.some(s=>s.id===id))id=id+'-2';
  const next=[...SERVICES,{id,name,icon:SERVICE_DEFAULT_ICON,desc:(descEl.value||'').trim()}];
  saveServices(next,'Služba byla přidána.');
  return false;
}
function deleteService(id){
  const s=SERVICES.find(x=>x.id===id);if(!s)return;
  const n=caregiversForService(id).length;
  askConfirm({title:'Smazat službu?',icon:trashSVG(),
    message:n
      ?`Službu „${esc(s.name)}" aktuálně nabízí ${n} pečujících — po smazání jim zmizí z profilu a rodiny podle ní přestanou moct filtrovat.`
      :`Služba „${esc(s.name)}" zmizí z nabídky. Aktuálně ji nemá nikdo vybranou.`,
    confirmLabel:'Smazat',danger:true,onConfirm:()=>{
      saveServices(SERVICES.filter(x=>x.id!==id),'Služba byla smazána.');
    }});
}
/* ---- ADMIN: detail služby — kdo ji nabízí, počty, smazání ---- */
let svcDetailId=null;
function openSvcDetail(id){
  const s=SERVICES.find(x=>x.id===id);if(!s)return;
  svcDetailId=id;
  const list=caregiversForService(id);
  const verifiedCount=list.filter(c=>c.verified&&!c.suspended).length;
  const orderCount=ORDERS.filter(o=>o.service===id).length;
  document.getElementById('svcDetailTitle').textContent=s.name;
  document.getElementById('svcDetailDesc').textContent=s.desc||'Bez popisu.';
  document.getElementById('svcDetailStats').innerHTML=`
    <div class="svc-stat"><b>${list.length}</b><span>pečujících nabízí</span></div>
    <div class="svc-stat"><b>${verifiedCount}</b><span>z toho ověřených</span></div>
    <div class="svc-stat"><b>${orderCount}</b><span>objednávek celkem</span></div>`;
  const listEl=document.getElementById('svcDetailList');
  listEl.innerHTML=list.length?list.map(c=>{
    const badge=c.suspended?'<span class="badge off">Pozastaveno</span>':(c.verified?'<span class="badge gold">'+checkSVG(11)+' Ověřeno</span>':'<span class="badge wait">Neověřeno</span>');
    return `<button type="button" class="svc-cg-row" onclick="closeSvcDetail();openCgAdmin(${c.id})">
      ${avaHtml(c.init,c.photo)}
      <div class="svc-cg-info"><b>${esc(c.name)}</b><span>${esc(c.loc||'')}</span></div>
      ${badge}
    </button>`;
  }).join(''):'<div class="empty">Tuto službu zatím nikdo nenabízí.</div>';
  const m=document.getElementById('svcDetailModal');
  m.classList.add('open');document.body.style.overflow='hidden';
}
function closeSvcDetail(){
  const m=document.getElementById('svcDetailModal');
  if(m&&m.classList.contains('open')){m.classList.remove('open');document.body.style.overflow='';}
  svcDetailId=null;
}
function deleteServiceFromDetail(){
  const id=svcDetailId;if(!id)return;
  closeSvcDetail();
  deleteService(id);
}
function saveServices(next,successMsg){
  const prev=SERVICES;
  SERVICES=next;
  renderAdminServices();
  apiSync(api('/settings/services',{method:'PUT',body:{value:next}}).then(()=>{
    toast(successMsg,'success');
  }).catch(e=>{
    SERVICES=prev;renderAdminServices();
    toast('Uložení se nezdařilo: '+(e.message||''),'declined');
  }));
}

/* ---- VZDĚLÁNÍ A PARTNEŘI: střediska na úvodní stránce ---- */
const eduInitials=name=>String(name||'').split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join('');
function eduLogoHtml(p){return p.logo?`<img src="${esc(p.logo)}" alt="" loading="lazy" decoding="async">`:`<span aria-hidden="true">${esc(eduInitials(p.name))}</span>`;}
async function loadEduPartners(){
  const list=document.getElementById('zvEduList');if(!list)return;
  let partners;
  try{partners=(await api('/edu-partners')).partners||[];}catch(e){console.warn('edu-partners',e.message);return;}
  list.innerHTML=partners.map(p=>`<li class="zv-edu-card">
    <div class="zv-edu-logo">${eduLogoHtml(p)}</div>
    <div class="zv-edu-body"><h3>${esc(p.name)}</h3>${p.desc?`<p>${esc(p.desc)}</p>`:''}<i class="zv-edu-gap" aria-hidden="true"></i>
      <a class="btn btn-ghost" href="${esc(p.url)}" target="_blank" rel="noopener" aria-label="Zobrazit kurzy – ${esc(p.name)}">Zobrazit kurzy</a></div></li>`).join('');
  list.hidden=!partners.length;
  document.getElementById('zvEduLead').hidden=!partners.length;
  document.getElementById('zvEduLeadEmpty').hidden=!!partners.length;
}

/* ---- ADMIN: vzdělání a partneři ---- */
let adminEdu=null;      // null = zatím nenačteno (dokud se nenačte, nejde ukládat — jinak by se seznam přepsal)
let eduEditId=null,eduDraftLogo='',eduSaving=false;
async function renderAdminEducation(){
  resetEduForm();
  adminEdu=null;
  document.getElementById('eduList').innerHTML='<div class="empty">Načítám střediska…</div>';
  try{adminEdu=(await api('/admin/edu-partners')).partners||[];}
  catch(e){document.getElementById('eduList').innerHTML='<div class="empty">Střediska se nepodařilo načíst. Obnovte prosím stránku.</div>';return;}
  renderEduList();
}
function renderEduList(){
  const where={cz:'zenvoria.cz',sk:'zenvoria.sk',both:'zenvoria.cz + zenvoria.sk'};
  document.getElementById('eduCount').textContent=adminEdu.filter(p=>!p.hidden).length;
  document.getElementById('eduList').innerHTML=adminEdu.length?adminEdu.map((p,i)=>{
    const btn=(fn,label,path,dis)=>`<button type="button" class="svc-detail-btn" title="${label}" aria-label="${label}: ${esc(p.name)}" onclick="${fn}"${dis?' disabled':''}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg></button>`;
    return `<div class="edu-row${p.hidden?' is-hidden':''}">
      <span class="edu-row-logo">${eduLogoHtml(p)}</span>
      <div class="edu-row-txt"><b>${esc(p.name)}</b><span>${p.hidden?'Skryto':where[p.country]}</span></div>
      <div class="edu-row-act">
        ${btn(`moveEduPartner('${p.id}',-1)`,'Posunout nahoru','<path d="m6 15 6-6 6 6"/>',i===0)}
        ${btn(`moveEduPartner('${p.id}',1)`,'Posunout dolů','<path d="m6 9 6 6 6-6"/>',i===adminEdu.length-1)}
        ${btn(`editEduPartner('${p.id}')`,'Upravit','<path d="M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4"/>')}
        ${p.hidden?btn(`toggleEduPartner('${p.id}')`,'Zobrazit na webu','<path d="M3 3l18 18M10 5.3A9 9 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.8M6.5 6.7A17 17 0 0 0 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4.5-1.2"/>')
          :btn(`toggleEduPartner('${p.id}')`,'Skrýt z webu','<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>')}
        ${btn(`deleteEduPartner('${p.id}')`,'Smazat','<path d="M5 7h14M10 7V5h4v2M6 7l1 13h10l1-13"/>')}
      </div></div>`;}).join(''):'<div class="empty">Zatím žádná střediska. Přidejte první ve formuláři.</div>';
}
function renderEduLogo(){
  const box=document.getElementById('eduLogoPreview');
  box.hidden=!eduDraftLogo;box.innerHTML=eduDraftLogo?`<img src="${esc(eduDraftLogo)}" alt="Náhled loga">`:'';
  document.getElementById('eduLogoRemove').hidden=!eduDraftLogo;
}
function fillEduForm(p){
  eduEditId=p?p.id:null;eduDraftLogo=p?p.logo:'';
  document.getElementById('eduName').value=p?p.name:'';
  document.getElementById('eduUrl').value=p?p.url:'';
  document.getElementById('eduDesc').value=p?p.desc:'';
  document.getElementById('eduCountry').value=p?p.country:(window.APP_COUNTRY==='sk'?'sk':'cz');
  document.getElementById('eduLogo').value='';
  document.getElementById('eduErr').textContent='';
  document.getElementById('eduFormTitle').textContent=p?'Upravit středisko':'Přidat středisko';
  document.getElementById('eduSubmit').textContent=p?'Uložit změny':'Přidat středisko';
  document.getElementById('eduCancel').hidden=!p;
  renderEduLogo();ddRefresh();
}
function resetEduForm(){fillEduForm(null);}
function editEduPartner(id){
  const p=adminEdu.find(x=>x.id===id);if(!p)return;
  fillEduForm(p);
  document.getElementById('eduForm').scrollIntoView({behavior:'smooth',block:'center'});
  document.getElementById('eduName').focus({preventScroll:true});
}
function onEduLogo(e){
  const input=e.target,file=input.files&&input.files[0];if(!file)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)){toast('Vyberte obrázek ve formátu JPG, PNG nebo WebP.','declined');input.value='';return;}
  if(file.size>10*1024*1024){toast('Obrázek může mít nejvýše 10 MB.','declined');input.value='';return;}
  const reader=new FileReader(),img=new Image(); // data URL, blob: adresy obrázků zakazuje CSP
  img.onload=()=>{
    const sc=Math.min(1,480/Math.max(img.width,img.height)),c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(img.width*sc));c.height=Math.max(1,Math.round(img.height*sc));
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    let data=c.toDataURL('image/webp',.9);
    if(!data.startsWith('data:image/webp'))data=c.toDataURL('image/png'); // Safari neumí uložit WebP
    eduDraftLogo=data;renderEduLogo();input.value='';
  };
  img.onerror=()=>{toast('Obrázek se nepodařilo načíst.','declined');input.value='';};
  reader.onload=()=>{img.src=String(reader.result||'');};
  reader.readAsDataURL(file);
}
function removeEduLogo(){eduDraftLogo='';renderEduLogo();}
/* uloží celý seznam; vrací true, když se to povedlo */
async function putEduPartners(next,msg){
  if(!adminEdu||eduSaving)return false;
  eduSaving=true;
  try{
    adminEdu=(await api('/settings/eduPartners',{method:'PUT',body:{value:next}})).partners;
    renderEduList();loadEduPartners();toast(msg,'success');return true;
  }catch(e){toast('Uložení se nezdařilo: '+(e.message||''),'declined');return false;}
  finally{eduSaving=false;}
}
async function saveEduPartner(e){
  e.preventDefault();
  const err=document.getElementById('eduErr');err.textContent='';
  if(!adminEdu){err.textContent='Střediska se ještě nenačetla. Zkuste to prosím za chvíli.';return false;}
  const name=document.getElementById('eduName').value.trim();
  const url=normalizeSocialUrl(document.getElementById('eduUrl').value);
  if(!name){err.textContent='Zadejte název střediska.';return false;}
  if(!url||!/\.[^.]+$/.test(new URL(url).hostname)){err.textContent='Zadejte platný odkaz, např. https://www.stredisko.cz/kurzy.';return false;}
  if(!eduEditId&&adminEdu.length>=60){err.textContent='Můžete mít nejvýše 60 středisek.';return false;}
  const old=eduEditId?adminEdu.find(p=>p.id===eduEditId):null;
  const item={name,url,desc:document.getElementById('eduDesc').value.trim(),country:document.getElementById('eduCountry').value,logo:eduDraftLogo,hidden:!!(old&&old.hidden)};
  const next=old?adminEdu.map(p=>p.id===old.id?{...item,id:old.id}:p):[...adminEdu,item];
  const btn=document.getElementById('eduSubmit');btn.disabled=true;
  if(await putEduPartners(next,old?'Změny byly uloženy.':'Středisko bylo přidáno.'))resetEduForm();
  btn.disabled=false;
  return false;
}
function moveEduPartner(id,dir){
  const i=adminEdu.findIndex(p=>p.id===id),j=i+dir;if(i<0||j<0||j>=adminEdu.length)return;
  const next=[...adminEdu];[next[i],next[j]]=[next[j],next[i]];
  putEduPartners(next,'Pořadí bylo uloženo.');
}
function toggleEduPartner(id){
  const p=adminEdu.find(x=>x.id===id);if(!p)return;
  putEduPartners(adminEdu.map(x=>x.id===id?{...x,hidden:!x.hidden}:x),p.hidden?'Středisko je znovu vidět na webu.':'Středisko je skryté.');
}
function deleteEduPartner(id){
  const p=adminEdu.find(x=>x.id===id);if(!p)return;
  askConfirm({title:'Smazat středisko?',icon:trashSVG(),message:`„${p.name}“ zmizí z webu i ze seznamu. Pokud ho chcete jen dočasně schovat, použijte Skrýt z webu.`,confirmLabel:'Smazat',danger:true,
    onConfirm:async()=>{if(await putEduPartners(adminEdu.filter(x=>x.id!==id),'Středisko bylo smazáno.')&&eduEditId===id)resetEduForm();}});
}

/* ---- ADMIN: Stripe klíče (Secret Key + Webhook Signing Secret) ---- */
async function renderAdminPayments(){
  const webhookUrl=location.origin+'/api/billing/webhook';
  const hintEl=document.getElementById('stripeWebhookUrlHint');
  if(hintEl)hintEl.textContent=webhookUrl;
  const hintEl2=document.getElementById('stripeWebhookUrlHint2');
  if(hintEl2)hintEl2.textContent=webhookUrl;
  const banner=document.getElementById('stripeStatusBanner');
  const err=document.getElementById('stripeErr');if(err)err.textContent='';
  document.getElementById('stripeSecretKey').value='';
  document.getElementById('stripeWebhookSecret').value='';
  if(banner)banner.innerHTML='<div class="empty">Načítám stav…</div>';
  let s;
  try{s=await api('/admin/stripe-config');}
  catch(e){if(banner)banner.innerHTML='';toast('Stav Stripe se nepodařilo načíst: '+(e.message||''),'declined');return;}
  if(!banner)return;
  if(!s.configured){
    banner.innerHTML=`<div class="verify-banner wait"><span class="vb-ic" style="color:var(--gold-deep)">${warnSVG(26)}</span><div class="vb-t"><b>Stripe není nakonfigurovaný</b><span>Bez Secret Key nepůjde platit ani spravovat předplatné pečujících.</span></div></div>`;
  }else{
    const modeLabel=s.mode==='live'?'ŽIVÝ provoz — skutečné platby':(s.mode==='test'?'Testovací režim (Sandbox) — žádné skutečné peníze':'Neznámý formát klíče');
    banner.innerHTML=`<div class="verify-banner ok"><span class="vb-ic">${checkCircleSVG(26)}</span><div class="vb-t"><b>Stripe nakonfigurován (${esc(s.secretKeyMasked)})</b><span>${esc(modeLabel)}${s.webhookConfigured?' · webhook nastaven':' · webhook NENÍ nastaven — platby se aktivují se zpožděním'}</span></div></div>`;
  }
}
function findReportedReviewSnippet(rep){
  if(rep.reviewType==='message'){
    return rep.messageText!=null?{author:rep.messageSender||'Uživatel',stars:null,text:rep.messageText}:null;
  }
  if(rep.reviewType==='family_review'){
    const r=FAMILY_REVIEWS.find(x=>x.id===rep.targetId);
    return r?{author:r.caregiverName||'Pečující',stars:r.stars,text:r.text}:null;
  }
  for(const cid in cgReviews){const r=(cgReviews[cid]||[]).find(x=>x.id===rep.targetId);if(r)return{author:r.name,stars:r.stars,text:r.text};}
  const gr=(typeof generalReviews!=='undefined'?generalReviews:[]).find(x=>x.id===rep.targetId);
  return gr?{author:gr.name,stars:gr.stars,text:gr.text}:null;
}
function reportRowHTML(rep,{actionable}){
  const snip=findReportedReviewSnippet(rep);
  const typeLabel=rep.reviewType==='message'?'Zpráva v chatu':(rep.reviewType==='family_review'?'Recenze na rodinu':'Recenze na pečující osobu');
  const deleteLabel=rep.reviewType==='message'?'Smazat zprávu':'Smazat recenzi';
  const statusLabel=rep.status==='resolved'?'<span class="status declined">Recenze smazána</span>':(rep.status==='dismissed'?'<span class="status done">Zamítnuto</span>':'');
  return `<div class="pcard" style="margin-bottom:14px">
    <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap">
      <div><b>${typeLabel}</b>
        <div style="font-size:13px;color:var(--muted);margin-top:2px">Nahlásil: ${esc(rep.reporterEmail)} (${esc(rep.reporterRole||'')}) · ${fmtDate(rep.createdAt)}</div>
      </div>
      ${statusLabel}
    </div>
    <div class="set-err" style="color:var(--navy-800);margin-top:8px"><b>Důvod:</b> ${esc(rep.reason)}</div>
    ${snip
      ?`<div class="rev" style="margin-top:10px"><div class="ava">${esc(initials(snip.author||'?'))}</div><div><div class="rb">${esc(snip.author||'—')}${snip.stars!=null?` <span class="stars" style="font-size:12px">${starsRow(snip.stars,12)}</span>`:''}</div><div class="rt">${esc(snip.text)}</div></div></div>`
      :`<div class="empty" style="margin-top:10px">${rep.reviewType==='message'?'Zpráva':'Recenze'} už byla mezitím smazána.</div>`}
    ${actionable?`<div style="display:flex;gap:10px;margin-top:14px">
      ${snip?`<button class="btn btn-decline btn-sm" onclick="resolveReport(${rep.id},'delete_review')">${deleteLabel}</button>`:''}
      <button class="btn btn-ghost btn-sm" onclick="resolveReport(${rep.id},'dismiss')">Zamítnout nahlášení</button>
    </div>`:''}
  </div>`;
}
function renderAdminReports(){
  document.getElementById('admRepCount').textContent=REPORTS.length;
  document.getElementById('admRepBody').innerHTML=REPORTS.length?REPORTS.map(rep=>reportRowHTML(rep,{actionable:true})).join(''):'<div class="empty">Žádná čekající nahlášení.</div>';
}
let adminReportHistoryLoaded=false;
async function toggleAdminReportHistory(){
  const body=document.getElementById('admRepHistBody');
  const btn=document.getElementById('admRepHistToggle');
  if(!body||!btn)return;
  if(!body.hidden){body.hidden=true;btn.textContent='Zobrazit historii';return;}
  body.hidden=false;btn.textContent='Skrýt historii';
  if(adminReportHistoryLoaded)return;
  body.innerHTML='<div class="empty">Načítám…</div>';
  try{
    const r=await api('/admin/reports?status=all');
    const resolved=r.reports.filter(x=>x.status!=='pending');
    body.innerHTML=resolved.length?resolved.map(rep=>reportRowHTML(rep,{actionable:false})).join(''):'<div class="empty">Zatím žádná vyřešená nahlášení.</div>';
    adminReportHistoryLoaded=true;
  }catch(e){body.innerHTML='<div class="empty">Historii se nepodařilo načíst.</div>';}
}
async function renderAdminTrustSignals(){
  const body=document.getElementById('admTrustBody');
  const cntEl=document.getElementById('admTrustCount');
  if(!body)return;
  body.innerHTML='<tr><td colspan="4"><div class="empty">Načítám…</div></td></tr>';
  try{
    const r=await api('/admin/trust-signals');
    const signals=r.signals||[];
    if(cntEl)cntEl.textContent=signals.length;
    body.innerHTML=signals.length?signals.map(s=>{
      const roleLabel=s.role==='caregiver'?'Pečující':(s.role==='family'?'Rodina':(s.role||'—'));
      const statusBadge=s.accountStatus==='suspended'?'<span class="badge off">Pozastaven</span>':'<span class="badge ok">Aktivní</span>';
      return `<tr>
        <td data-label=""><b>${esc(s.name||s.email)}</b><div style="font-size:12px;color:var(--muted)">${esc(s.email)} · ${esc(roleLabel)}</div></td>
        <td data-label="Nahlášení (vyřešeno/zamítnuto/čeká)">${s.reportsResolved} / ${s.reportsDismissed} / ${s.reportsPending}</td>
        <td data-label="Zablokován (kolikrát)">${s.timesBlocked}</td>
        <td data-label="Stav účtu">${s.role?statusBadge:'—'}</td>
      </tr>`;
    }).join(''):'<tr><td colspan="4"><div class="empty">Zatím žádný účet nemá nahlášení ani blokaci.</div></td></tr>';
  }catch(e){body.innerHTML='<tr><td colspan="4"><div class="empty">Přehled se nepodařilo načíst.</div></td></tr>';}
}
function resolveReport(id,action){
  const rep=REPORTS.find(r=>r.id===id);
  const isMsg=rep&&rep.reviewType==='message';
  const doIt=()=>{
    apiSync(api('/reports/'+id,{method:'PATCH',body:{action}}).then(()=>{
      REPORTS=REPORTS.filter(r=>r.id!==id);
      adminReportHistoryLoaded=false;
      renderAdminReports();updateAuthUI();
      toast(action==='delete_review'?(isMsg?'Zpráva byla smazána.':'Recenze byla smazána.'):'Nahlášení bylo zamítnuto.');
    }));
  };
  if(action==='delete_review'){
    askConfirm({title:isMsg?'Smazat zprávu?':'Smazat recenzi?',icon:trashSVG(),danger:true,
      message:(isMsg?'Zpráva':'Recenze')+' bude trvale odstraněna a nahlášení se označí jako vyřešené.',
      confirmLabel:'Smazat',onConfirm:doIt});
  }else doIt();
}
function renderAdminInvoices(){
  document.getElementById('admInvCount').textContent=INVOICES.length;
  document.getElementById('admInvBody').innerHTML=INVOICES.length?INVOICES.map(i=>`
    <tr>
      <td data-label="Číslo">${esc(i.number)}</td>
      <td data-label="Pečující">${esc(i.name||'—')}</td>
      <td data-label="Tarif">${i.plan==='premium'?'PREMIUM':'START'}</td>
      <td data-label="Částka">${Number(i.amountCzk||0).toLocaleString('cs-CZ')} ${esc(i.currency||'CZK')}</td>
      <td data-label="Vystaveno">${fmtDate(i.issuedAt)}</td>
    </tr>`).join(''):'<tr><td colspan="5"><div class="empty">Zatím žádné faktury.</div></td></tr>';
}
function saveStripeConfig(e){
  if(e)e.preventDefault();
  const secretKey=document.getElementById('stripeSecretKey').value.trim();
  const webhookSecret=document.getElementById('stripeWebhookSecret').value.trim();
  const err=document.getElementById('stripeErr');if(err)err.textContent='';
  if(!secretKey&&!webhookSecret){if(err)err.textContent='Vyplňte alespoň jedno pole, které chcete uložit.';return false;}
  const body={};
  if(secretKey)body.secretKey=secretKey;
  if(webhookSecret)body.webhookSecret=webhookSecret;
  apiSync(api('/admin/stripe-config',{method:'PUT',body}).then(r=>{
    toast(r&&r.clearedStaleIds
      ?`Stripe klíče uloženy. Přepnuli jste režim, takže jsem u ${r.clearedStaleIds} pečujících smazal stará zákaznická ID z předchozího režimu (jinak by jim příští platba selhala).`
      :'Stripe klíče byly uloženy.','success');
    renderAdminPayments();
  }).catch(e2=>{
    if(err)err.textContent=e2.message||'Uložení se nezdařilo.';
  }));
  return false;
}

/* ---- ADMIN: OpenAI klíč (nápovědný chat) ---- */
async function renderAdminOpenAi(){
  const banner=document.getElementById('openaiStatusBanner');
  const err=document.getElementById('openaiErr');if(err)err.textContent='';
  document.getElementById('openaiApiKey').value='';
  if(banner)banner.innerHTML='<div class="empty">Načítám stav…</div>';
  let s;
  try{s=await api('/admin/openai-config');}
  catch(e){if(banner)banner.innerHTML='';toast('Stav se nepodařilo načíst: '+(e.message||''),'declined');return;}
  if(!banner)return;
  banner.innerHTML=s.configured
    ?`<div class="verify-banner ok"><span class="vb-ic">${checkCircleSVG(26)}</span><div class="vb-t"><b>Nápovědný chat je aktivní (${esc(s.apiKeyMasked)})</b><span>Model: ${esc(s.model)}</span></div></div>`
    :`<div class="verify-banner wait"><span class="vb-ic" style="color:var(--gold-deep)">${warnSVG(26)}</span><div class="vb-t"><b>Nápovědný chat není nakonfigurovaný</b><span>Bez API klíče se plovoucí chat na webu nezobrazí.</span></div></div>`;
}
function saveOpenAiConfig(e){
  if(e)e.preventDefault();
  const apiKey=document.getElementById('openaiApiKey').value.trim();
  const err=document.getElementById('openaiErr');if(err)err.textContent='';
  if(!apiKey){if(err)err.textContent='Vyplňte API klíč.';return false;}
  apiSync(api('/admin/openai-config',{method:'PUT',body:{apiKey}}).then(()=>{
    toast('OpenAI klíč byl uložen.','success');
    renderAdminOpenAi();
    helpChatConfigured=true;
    renderHelpChatButton();
  }).catch(e2=>{
    if(err)err.textContent=e2.message||'Uložení se nezdařilo.';
  }));
  return false;
}

/* ---- audit log: čitelné české popisky ---- */
const AUDIT_ACTION_LABELS={
  'auth.login':'Přihlášení',
  'auth.logout':'Odhlášení',
  'auth.register':'Registrace účtu',
  'auth.change_password':'Změna hesla',
  'auth.forgot_password':'Žádost o obnovu hesla',
  'auth.reset_password':'Obnova hesla',
  'auth.change_email.request':'Žádost o změnu e-mailu',
  'auth.change_email.code_sent':'Odeslání ověřovacího kódu (e-mail)',
  'auth.change_email.confirm':'Potvrzení změny e-mailu',
  'admin.user.update':'Úprava uživatele',
  'admin.user.delete':'Odebrání uživatele',
  'admin.caregiver.update':'Úprava pečující osoby',
  'admin.caregiver.delete':'Odebrání pečující osoby',
  'admin.caregiver.requestPhone':'Výzva k doplnění telefonu',
  'admin.user.requestPhone':'Výzva k doplnění telefonu',
  'admin.verification.approve':'Schválení ověření',
  'admin.verification.reject':'Zamítnutí ověření',
  'admin.verification.request_fix':'Vrácení ověření k opravě',
  'admin.broadcast.create':'Odeslání hromadné zprávy',
  'admin.settings.update':'Změna nastavení'
};
const AUDIT_STATUS_LABELS={success:'Úspěch',failed:'Selhalo',pending:'Probíhá'};
const AUDIT_ROLE_LABELS={admin:'Správce',caregiver:'Pečující',family:'Rodina'};
const AUDIT_TARGET_LABELS={user:'Uživatel',caregiver:'Pečující',verification:'Ověření',setting:'Nastavení',broadcast:'Hromadná zpráva',order:'Objednávka','reset-token':'Token pro obnovu','email-change':'Změna e-mailu'};
const AUDIT_META_KEYS={reason:'Důvod',userFound:'Uživatel nalezen',plan:'Tarif',status:'Stav',amount:'Částka',audience:'Příjemci',key:'Klíč'};
const AUDIT_REASONS={invalid_credentials:'Nesprávné údaje',suspended:'Účet pozastaven',expired:'Platnost vypršela',used:'Již použito',invalid:'Neplatné',not_found:'Nenalezeno'};
Object.assign(AUDIT_ACTION_LABELS,{
  'email.send':'Odeslání e-mailu',
  'notification.create':'Vytvoření notifikace',
  'chat.message.send':'Odeslání zprávy v chatu',
  'chat.message.forward':'Přeposlání zprávy v chatu',
  'chat.conversation.delete_for_me':'Skrytí konverzace',
  'auth.login_mfa':'Přihlášení s ověřovacím kódem',
  'auth.verifyEmail':'Potvrzení e-mailu',
  'auth.self_delete':'Zrušení vlastního účtu',
  'users.me.profile.update':'Úprava vlastního profilu',
  'admin.order.update':'Úprava objednávky',
  'admin.order.delete':'Smazání objednávky',
  'admin.report.resolve':'Vyřízení nahlášení',
  'admin.caregivers.notifyUpsell':'Nabídka tarifu pečujícím',
  'admin.stripe.configure':'Nastavení plateb (Stripe)',
  'admin.openai.configure':'Nastavení nápovědy (OpenAI)'
});
Object.assign(AUDIT_ROLE_LABELS,{system:'Systém'});
Object.assign(AUDIT_TARGET_LABELS,{report:'Nahlášení',email:'E-mail',notification:'Notifikace',conversation:'Konverzace'});
Object.assign(AUDIT_META_KEYS,{
  to:'Komu',
  subject:'Předmět',
  category:'Kategorie',
  source:'Zdroj',
  hasText:'Má text',
  hasHtml:'Má HTML',
  textLength:'Délka textu',
  htmlLength:'Délka HTML',
  attachments:'Přílohy',
  provider:'Poskytovatel',
  providerId:'ID poskytovatele',
  error:'Chyba',
  messageId:'ID zprávy',
  recipientId:'Příjemce',
  textPreview:'Náhled textu',
  hasImage:'Má obrázek',
  hasTerm:'Má termín',
  replyToId:'Odpověď na',
  sourceConversationId:'Zdrojová konverzace',
  sourceMessageId:'Zdrojová zpráva',
  fields:'Pole',
  emailChanged:'E-mail změněn',
  phoneChanged:'Telefon změněn',
  nameChanged:'Jméno změněno',
  titulChanged:'Titul změněn',
  adminNoteChanged:'Poznámka změněna',
  userId:'Uživatel',
  notificationType:'Typ notifikace',
  title:'Titulek',
  bodyPreview:'Náhled obsahu',
  link:'Odkaz'
});
const auditActionLabel=a=>AUDIT_ACTION_LABELS[a]||a;
const auditStatusLabel=s=>AUDIT_STATUS_LABELS[s]||s;
const auditRoleLabel=r=>AUDIT_ROLE_LABELS[r]||r;
const auditTargetLabel=t=>AUDIT_TARGET_LABELS[t]||t;
function auditMetaChip(k,v){
  const key=AUDIT_META_KEYS[k]||k;
  let val=Array.isArray(v)
    ?v.map(x=>typeof x==='object'&&x?Object.entries(x).map(([ak,av])=>`${ak}: ${av}`).join(', '):String(x)).join(' | ')
    :(v&&typeof v==='object'?Object.entries(v).map(([ak,av])=>`${ak}: ${av}`).join(', '):String(v));
  if(k==='reason')val=AUDIT_REASONS[v]||v;
  else if(val==='true')val='Ano';else if(val==='false')val='Ne';
  return `<span class="chip">${esc(key)}: ${esc(val)}</span>`;
}
function auditChangesHtml(changes){
  if(!Array.isArray(changes)||!changes.length)return '';
  return `<div class="audit-meta">${changes.slice(0,8).map(ch=>`<span class="chip">${esc(auditChangeText(ch))}</span>`).join('')}</div>`;
}
function auditEmailSnapshotHtml(snapshot){
  const html=snapshot&&snapshot.html;
  const text=snapshot&&snapshot.text;
  const body=html||`<pre style="white-space:pre-wrap;font:14px/1.55 Arial,sans-serif;color:#1f2937">${esc(text||'Náhled e-mailu není k dispozici.')}</pre>`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline';"><style>body{margin:0;padding:24px;background:#fff;color:#111;font-family:Arial,sans-serif}a{color:#8a6a00;pointer-events:none}</style></head><body>${body}</body></html>`;
}
function openAuditEmail(idx){
  const log=FILTERED_AUDIT_LOGS[idx]||AUDIT_LOGS.find(x=>String(x.id)===String(idx));
  const snap=log&&log.metadata&&log.metadata.emailSnapshot;
  if(!snap){toast('Náhled e-mailu není k dispozici.','info');return;}
  const ov=document.createElement('div');
  ov.className='modal open';
  ov.innerHTML=`<div class="modal-scrim"></div>
    <div class="modal-card" style="width:min(980px,calc(100vw - 28px));max-width:980px">
      <button type="button" class="modal-x" aria-label="Zavřít">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
      </button>
      <h3>${esc(snap.subject||'Odeslaný e-mail')}</h3>
      <p class="msub">Náhled je uložený v audit logu. Citlivé tokeny a jednorázové kódy jsou začerněné.</p>
      <iframe title="Náhled e-mailu" sandbox="" srcdoc="${esc(auditEmailSnapshotHtml(snap))}" style="width:100%;height:min(70vh,720px);border:1px solid rgba(20,78,45,.16);border-radius:8px;background:#fff"></iframe>
    </div>`;
  const close=()=>{ov.remove();document.body.style.overflow='';};
  ov.querySelector('.modal-scrim').onclick=close;
  ov.querySelector('.modal-x').onclick=close;
  document.addEventListener('keydown',function escAuditEmail(e){if(e.key==='Escape'){close();document.removeEventListener('keydown',escAuditEmail);}});
  document.body.appendChild(ov);
  document.body.style.overflow='hidden';
}
/* cíl: jméno účtu, jinak „Uživatel · 3e4f61a2…" (zkráceně, plné ID v title) */
function auditTargetHtml(log){
  if(!log.targetType&&!log.targetId)return '';
  const typ=log.targetType?esc(auditTargetLabel(log.targetType)):'';
  const person=auditPeople[log.targetId];
  // událost o sobě samém (přihlášení, registrace): kdo to je, už stojí ve sloupci Kdo
  if(log.targetId&&log.targetId===log.actorId)return '';
  let id=log.targetId?String(log.targetId):'';
  const full=id;
  if(/^[0-9a-f-]{20,}$/i.test(id))id=id.slice(0,8)+'…';
  const idHtml=person&&person.name?`<span title="${esc(full)}">${esc(person.name)}</span>`:(id?`<span class="mono" title="${esc(full)}">${esc(id)}</span>`:'');
  return `<span>${[typ,idHtml].filter(Boolean).join(' · ')}</span>`;
}
const AUDIT_REG_STATES={
  email:['E-mail není potvrzený','bad'],
  form:['Chybí formulář s doklady','bad'],
  fix:['Má opravit žádost','bad'],
  waiting:['Žádost čeká na schválení','wait'],
  rejected:['Žádost zamítnuta','off'],
  done:['Ověření hotové','ok']
};
function auditWhoHtml(log){
  const p=auditPeople[log.actorId];
  const email=log.actorEmail||(p&&p.email)||'';
  const role=log.actorRole&&log.actorRole!=='system'?`<span class="chip">${esc(auditRoleLabel(log.actorRole))}</span>`:'';
  const gone=log.action==='auth.register'&&!p?'<span class="badge off">Účet už neexistuje</span>':'';
  const st=log.action==='auth.register'&&p&&p.state&&AUDIT_REG_STATES[p.state];
  const state=st?`<span class="badge ${st[1]}">${esc(st[0])}</span>`:'';
  // telefon jen u registrací, kde ho správce potřebuje k oslovení
  // někdo napsal předvolbu i do pole za předvolbou → „+420 +420725…“; první (zdvojená) se zahodí, jinak nejde vytočit
  const phone=p&&p.phone?String(p.phone).trim().replace(/^(?:\+|00)\d{3}\s*(?=(?:\+|00)\d{3})/,''):'';
  const tel=log.action==='auth.register'&&phone?`<a class="audit-tel" href="tel:${esc(phone.replace(/[^\d+]/g,''))}">${esc(phone)}</a>`:'';
  return `${p&&p.name?`<b>${esc(p.name)}</b>`:''}
    <span class="mono">${esc(email||log.actorId||(log.actorRole==='system'?'Systém':'—'))}</span>
    ${tel}
    ${state||gone||role?`<div class="audit-meta">${state}${gone}${role}</div>`:''}`;
}
/* nadpis dne: „Dnes · pátek 1. ledna 2027“ */
function auditDayLabel(d){
  const full=d.toLocaleDateString('cs-CZ',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const t=auditDayStart(0,d).getTime();
  const near=t===auditDayStart(0).getTime()?'Dnes':(t===auditDayStart(-1).getTime()?'Včera':'');
  return near?`${near} · ${full}`:full.charAt(0).toUpperCase()+full.slice(1);
}

function renderAdminAuditRows(list){
  const body=document.getElementById('admAuditBody');
  FILTERED_AUDIT_LOGS=list;
  document.getElementById('admAuditCount').textContent=auditTotal!=null?auditTotal:(list.length+(auditHasMore?'+':''));
  document.getElementById('admAuditMore').hidden=!auditHasMore;
  let lastDay='';
  body.innerHTML=list.length?list.map((log,idx)=>{
    const when=new Date(log.createdAt);
    const day=when.toDateString();
    const head=day!==lastDay?`<tr class="audit-day"><td colspan="4">${esc(auditDayLabel(when))}</td></tr>`:'';
    lastDay=day;
    const canOpenEmail=log.action==='email.send'&&log.metadata&&log.metadata.emailSnapshot;
    const changes=log.metadata&&Array.isArray(log.metadata.changes)?log.metadata.changes:[];
    const meta=log.metadata&&typeof log.metadata==='object'
      ?Object.entries(log.metadata).filter(([k])=>k!=='emailSnapshot'&&k!=='changes').slice(0,6).map(([k,v])=>auditMetaChip(k,v)).join('')
      :'';
    return `${head}<tr>
      <td class="audit-time">${when.toLocaleTimeString('cs-CZ',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</td>
      <td>
        <b title="${esc(log.action)}">${esc(auditActionLabel(log.action))}</b>
        ${log.status!=='success'||canOpenEmail?`<div class="audit-meta">
          ${log.status!=='success'?`<span class="badge ${log.status==='failed'?'bad':'wait'}">${esc(auditStatusLabel(log.status))}</span>`:''}
          ${canOpenEmail?`<button type="button" class="btn btn-ghost btn-sm" onclick="openAuditEmail(${idx})">Otevřít e-mail</button>`:''}
        </div>`:''}
      </td>
      <td>${auditWhoHtml(log)}</td>
      <td>
        ${auditTargetHtml(log)}
        ${auditChangesHtml(changes)}
        ${meta?`<div class="audit-meta">${meta}</div>`:''}
        ${log.ip?`<span class="small">IP: ${esc(log.ip)}</span>`:''}
      </td>
    </tr>`;
  }).join(''):'<tr><td colspan="4" class="empty">Žádné audit logy neodpovídají zvolenému filtru.</td></tr>';
}

function exportAdminAuditCsv(){
  if(!FILTERED_AUDIT_LOGS.length){toast('Žádné audit logy k exportu.','info');return;}
  const esc=v=>`"${String(v==null?'':v).replace(/"/g,'""')}"`;
  const rows=[
    ['createdAt','action','status','actorEmail','actorId','actorRole','targetType','targetId','ip','metadata']
  ].concat(FILTERED_AUDIT_LOGS.map(log=>[
    log.createdAt,
    log.action,
    log.status,
    log.actorEmail||'',
    log.actorId||'',
    log.actorRole||'',
    log.targetType||'',
    log.targetId||'',
    log.ip||'',
    log.metadata?JSON.stringify(log.metadata):''
  ]));
  const csv=rows.map(row=>row.map(esc).join(',')).join('\n');
  const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  const stamp=new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
  a.href=url;
  a.download=`zenvoria-audit-logs-${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast('Audit logy byly exportovány do CSV.','success');
}

/* ---- ADMIN: ceny tarifů ---- */
function renderAdminPlans(){
  document.getElementById('apStart').value=planPrices.cz.start;
  document.getElementById('apPremium').value=planPrices.cz.premium;
  const apStartSk=document.getElementById('apStartSk'),apPremiumSk=document.getElementById('apPremiumSk');
  if(apStartSk)apStartSk.value=planPrices.sk.start;
  if(apPremiumSk)apPremiumSk.value=planPrices.sk.premium;
  document.getElementById('apErr').textContent='';
  document.getElementById('adminPlanPreview').innerHTML=['start','premium'].map(k=>`
    <div class="row" style="display:flex;justify-content:space-between;padding:9px 0;font-size:14.5px;border-bottom:1px solid var(--line)">
      <span>${planIcon(k,15)} ${PLANS[k].name}</span>
      <b style="color:var(--navy-900)">${planPrices.cz[k]>0?planPrices.cz[k].toLocaleString('cs-CZ')+' Kč':'Zdarma'} · ${planPrices.sk[k]>0?planPrices.sk[k].toLocaleString('sk-SK')+' €':'Zdarma'} / měsíc</b>
    </div>`).join('');
  const plans=Object.values(cgPlanMap);
  const premCount=plans.filter(p=>p==='premium').length;
  const startCount=plans.filter(p=>p==='start').length;
  const revenue=startCount*planPrices.cz.start+premCount*planPrices.cz.premium;
  document.getElementById('apPremCount').textContent=premCount;
  document.getElementById('apRevenue').textContent=revenue.toLocaleString('cs-CZ')+' Kč';
  // tarif po registraci
  const spPlanEl=document.getElementById('spPlan'),spDaysEl=document.getElementById('spDays'),spErr=document.getElementById('spErr');
  if(spErr)spErr.textContent='';
  if(spPlanEl){spPlanEl.value=signupPlan.plan==='premium'?'premium':(signupPlan.plan==='start'?'start':'none');if(spPlanEl._ddRefresh)spPlanEl._ddRefresh();}
  if(spDaysEl)spDaysEl.value=Number(signupPlan.days)||0;
  spToggleDays();
  renderPlanPermTable();
}
function spToggleDays(){
  const val=(document.getElementById('spPlan')||{}).value;
  const prem=val==='premium';
  const hasPlan=val!=='none';
  const w=document.getElementById('spDaysWrap');
  const inp=document.getElementById('spDays');
  const hint=w?w.querySelector('.cga-hint'):null;
  if(inp)inp.disabled=!hasPlan;
  if(w)w.classList.toggle('is-disabled',!hasPlan);
  if(hint)hint.textContent=!hasPlan?'Netýká se, pokud pečující nedostávají žádný tarif':(prem?'0 = neomezeně':'Počet dní se uloží i pro START');
}
function saveSignupPlan(e){
  e.preventDefault();
  const rawPlan=(document.getElementById('spPlan')||{}).value||'none';
  const plan=rawPlan==='premium'?'premium':(rawPlan==='start'?'start':'none');
  let days=parseInt((document.getElementById('spDays')||{}).value,10);
  if(!Number.isFinite(days)||days<0)days=0;days=Math.min(365,days);
  signupPlan={plan,days};
  apiSync(api('/settings/signupPlan',{method:'PUT',body:{value:signupPlan}}));
  toast(plan==='premium'?(days>0?`Noví pečující dostanou PREMIUM na ${days} dní.`:'Noví pečující dostanou PREMIUM (neomezeně).'):(plan==='start'?'Noví pečující dostanou tarif START.':'Noví pečující nedostanou žádný tarif automaticky.'),'success');
  return false;
}
function saveAdminPlans(e){
  e.preventDefault();
  const s=+document.getElementById('apStart').value;
  const p=+document.getElementById('apPremium').value;
  const sSk=+(document.getElementById('apStartSk')||{}).value;
  const pSk=+(document.getElementById('apPremiumSk')||{}).value;
  const err=document.getElementById('apErr');err.textContent='';
  if(!(s>=0)){err.textContent='Zadejte platnou cenu tarifu START (Kč).';return false;}
  if(!(p>=0)){err.textContent='Zadejte platnou cenu tarifu PREMIUM (Kč).';return false;}
  if(!(sSk>=0)){err.textContent='Zadejte platnou cenu tarifu START (€).';return false;}
  if(!(pSk>=0)){err.textContent='Zadejte platnou cenu tarifu PREMIUM (€).';return false;}
  planPrices.cz={start:s,premium:p};planPrices.sk={start:sSk,premium:pSk};
  apiSync(api('/settings/planPrices',{method:'PUT',body:{value:planPrices}}));
  renderAdminPlans();renderCare();
  toast('Ceny tarifů byly uloženy.');
  return false;
}
/* ---- ADMIN: oprávnění tarifů (checkbox matice START/PREMIUM) ---- */
function renderPlanPermTable(){
  const t=document.getElementById('permTable');if(!t)return;
  const chk=(plan,key)=>`<label class="perm-chk"><input type="checkbox" data-plan="${plan}" data-key="${key}" ${planPermissions[plan]&&planPermissions[plan][key]?'checked':''}></label>`;
  t.innerHTML=`<div class="perm-row perm-head"><span>Oprávnění</span><span>START</span><span>PREMIUM</span></div>`
    +PLAN_PERM_LABELS.map(([key,label])=>`<div class="perm-row"><span>${esc(label)}</span>${chk('start',key)}${chk('premium',key)}</div>`).join('');
}
function savePlanPermissions(e){
  e.preventDefault();
  const next={start:{},premium:{}};
  document.querySelectorAll('#permTable input[type=checkbox]').forEach(inp=>{
    const plan=inp.dataset.plan,key=inp.dataset.key;
    if(next[plan])next[plan][key]=inp.checked;
  });
  planPermissions=next;
  apiSync(api('/settings/planPermissions',{method:'PUT',body:{value:planPermissions}}));
  toast('Oprávnění tarifů byla uložena.','success');
  return false;
}

/* ---- ADMIN: sociální sítě ---- */
function renderAdminSocial(){
  // stránka je jen pro správce systému
  if(!(auth.loggedIn&&auth.role==='admin')){go(auth.loggedIn?landingView():'home');return;}
  document.getElementById('asFacebook').value=socialLinks.facebook||'';
  document.getElementById('asInstagram').value=socialLinks.instagram||'';
  document.getElementById('asErr').textContent='';
}
/* doplní https:// a ověří, že je to platná webová adresa (prázdné = povoleno) */
function normalizeSocialUrl(v){
  v=(v||'').trim();
  if(!v)return '';
  if(!/^https?:\/\//i.test(v))v='https://'+v;
  try{const u=new URL(v);if(u.protocol!=='http:'&&u.protocol!=='https:')return null;return u.toString();}catch(e){return null;}
}
function saveAdminSocial(e){
  e.preventDefault();
  const err=document.getElementById('asErr');err.textContent='';
  const fb=normalizeSocialUrl(document.getElementById('asFacebook').value);
  const ig=normalizeSocialUrl(document.getElementById('asInstagram').value);
  if(fb===null){err.textContent='Zadejte platnou adresu Facebooku (např. https://facebook.com/zenvoria).';return false;}
  if(ig===null){err.textContent='Zadejte platnou adresu Instagramu (např. https://instagram.com/zenvoria).';return false;}
  socialLinks.facebook=fb;socialLinks.instagram=ig;
  apiSync(api('/settings/socialLinks',{method:'PUT',body:{value:socialLinks}}));
  renderAdminSocial();
  toast('Odkazy na sociální sítě byly uloženy.','success');
  return false;
}

/* ---- ADMIN: kontaktní údaje (jméno provozovatele, telefon, IČO, sídlo) ---- */
function renderAdminContact(){
  // stránka je jen pro správce systému
  if(!(auth.loggedIn&&auth.role==='admin')){go(auth.loggedIn?landingView():'home');return;}
  document.getElementById('acName').value=contactInfo.name||DEFAULT_CONTACT_NAME;
  document.getElementById('acPhone').value=contactInfo.phone||'';
  document.getElementById('acEmail').value=contactInfo.email||'';
  document.getElementById('acIco').value=contactInfo.ico||'';
  document.getElementById('acAddress').value=contactInfo.address||'';
  document.getElementById('acErr').textContent='';
}
function saveAdminContact(e){
  e.preventDefault();
  const err=document.getElementById('acErr');err.textContent='';
  const name=document.getElementById('acName').value.trim();
  const phone=document.getElementById('acPhone').value.trim();
  const email=document.getElementById('acEmail').value.trim();
  const ico=document.getElementById('acIco').value.trim();
  const address=document.getElementById('acAddress').value.trim();
  if(!name){err.textContent='Zadejte jméno nebo název provozovatele.';return false;}
  if(phone&&!/^[+\d][\d\s()-]{5,30}$/.test(phone)){err.textContent='Zadejte platné telefonní číslo.';return false;}
  if(email&&!isEmail(email)){err.textContent='Zadejte platný e-mail.';return false;}
  if(ico&&!/^\d{6,12}$/.test(ico)){err.textContent='IČO zadejte jako číslo (6–12 číslic).';return false;}
  contactInfo.name=name;contactInfo.phone=phone;contactInfo.email=email;contactInfo.ico=ico;contactInfo.address=address;
  apiSync(api('/settings/contactInfo',{method:'PUT',body:{value:contactInfo}}));
  renderFooterContact();
  toast('Kontaktní údaje byly uloženy.','success');
  return false;
}

/* ---- ADMIN: hromadné zprávy ---- */
function audienceLabel(b){
  if(b.audience==='all')return 'Všem';
  if(b.audience==='caregivers')return 'Všem pečujícím';
  if(b.audience==='families')return 'Všem rodinám';
  return `Vybraným (${(b.emails||[]).length})`;
}
function renderBcRecipients(){
  const wrap=document.getElementById('bcRecipients');
  const aud=document.getElementById('bcAudience').value;
  if(aud!=='specific'){wrap.innerHTML='';return;}
  const cgs=CAREGIVERS.filter(c=>c.email).map(c=>({email:c.email,name:c.name,role:'Pečující'}));
  const fams=USERS.filter(u=>u.email&&u.role==='family').map(u=>({email:u.email,name:u.name,role:'Rodina'}));
  const all=[...cgs,...fams];
  wrap.innerHTML=`<div style="max-height:230px;overflow:auto;border:1px solid var(--line);border-radius:12px;padding:10px">
    ${all.map(p=>`<label class="set-row" style="padding:8px 4px;cursor:pointer">
      <span style="display:flex;align-items:center;gap:8px"><input type="checkbox" class="bc-rcpt" value="${esc(p.email)}"> <b style="font-weight:600;color:var(--navy-900)">${esc(p.name)}</b> <span style="color:var(--muted);font-size:12px">· ${esc(p.role)}</span></span>
    </label>`).join('')||'<div class="empty">Žádní příjemci.</div>'}
  </div>`;
}
function renderAdminBroadcast(){
  document.getElementById('bcText').value='';
  document.getElementById('bcErr').textContent='';
  renderBcRecipients();
  const list=BROADCASTS.slice().reverse();
  document.getElementById('bcSentCount').textContent=BROADCASTS.length;
  document.getElementById('bcSentList').innerHTML=list.length?list.map(b=>`
    <div class="req" style="align-items:flex-start">
      <div class="ava">ZV</div>
      <div class="ri"><b>${audienceLabel(b)}</b><div class="rd" style="margin-top:4px">${esc(b.text)}</div><span class="rs">${fmtDate(b.date)} · ${esc(b.t)}</span></div>
    </div>`).join(''):'<div class="empty">Zatím jste neodeslali žádnou zprávu.</div>';
}
function sendBroadcast(e){
  e.preventDefault();
  const aud=document.getElementById('bcAudience').value;
  const text=document.getElementById('bcText').value.trim();
  const err=document.getElementById('bcErr');err.textContent='';
  if(!text){err.textContent='Napište prosím text zprávy.';return false;}
  let emails=[];
  if(aud==='specific'){
    emails=Array.from(document.querySelectorAll('.bc-rcpt:checked')).map(el=>el.value);
    if(!emails.length){err.textContent='Vyberte alespoň jednoho příjemce.';return false;}
  }
  const draft={id:++bcSeq,audience:aud,emails,text,date:new Date().toISOString().slice(0,10),t:chatNow()};
  BROADCASTS.push(draft);
  apiSync(api('/broadcasts',{method:'POST',body:{audience:aud,emails,text,t:draft.t}}).then(r=>{
    if(r&&r.broadcast){
      const i=BROADCASTS.findIndex(b=>b.id===draft.id);
      if(i>=0)BROADCASTS[i]=r.broadcast;
      bcSeq=Math.max(bcSeq,r.broadcast.id||0);
      renderAdminBroadcast();
    }
  }));
  renderAdminBroadcast();
  const n=aud==='specific'?emails.length:(aud==='caregivers'?'pečujícím':(aud==='families'?'rodinám':'všem'));
  toast(`Zpráva odeslána ${aud==='specific'?n+' příjemcům':n}.`);
  return false;
}

/* ---------- CAREGIVER PORTAL ---------- */
const cgProfile={
  name:'',titul:'',loc:'',rate:0,exp:0,rating:0,reviews:0,photo:null,
  priceType:'hod',dayRate:0,radius:0,kmPrice:0,
  services:[],
  langs:['Čeština'],
  bio:'',
  facebook:'',instagram:'',
  views:0,perms:null
};
/* jazyky, které si pečovatelka může nastavit v profilu */
const LANGUAGES=['Čeština','Slovenština','Angličtina','Němčina','Ukrajinština','Ruština','Polština','Vietnamština'];
const LANG_ABBR={'Čeština':'CZ','Slovenština':'SK','Angličtina':'EN','Němčina':'DE','Ukrajinština':'UA','Ruština':'RU','Polština':'PL','Vietnamština':'VN'};
const langAbbr=l=>LANG_ABBR[l]||String(l||'').slice(0,2).toUpperCase();
/* názvy jazyků jsou uložená data (česky); na zenvoria.sk se jen zobrazí slovensky */
const LANG_NAMES_SK={'Čeština':'Čeština','Slovenština':'Slovenčina','Angličtina':'Angličtina','Němčina':'Nemčina','Ukrajinština':'Ukrajinčina','Ruština':'Ruština','Polština':'Poľština','Vietnamština':'Vietnamčina'};
const langName=l=>(window.APP_COUNTRY==='sk'&&LANG_NAMES_SK[l])||l;
let CG_REQUESTS=[];
let FAMILY_REVIEWS=[];
let INVOICES=[];
let REPORTS=[];
let FAVORITES=[];
let NOTIFICATIONS=[];
let RECURRING_BOOKINGS=[];
let FAMILY_CARE_TEAM={owner:null,members:[],invitations:[],memberships:[]};
let CARE_NOTES=[];
let CARE_JOURNAL=[];
let FAMILY_CARE_PROFILES={};
let ORDER_CARE_OPS=[];
let CARE_VISIT_PINS={};
let CARE_COMPARE_IDS=[];
let CARE_MATCH_SCORES={};
let unreadNotifCount=0;
let notifLoaded=false;
let reqSeq=0;
let AUDIT_LOGS=[];
let FILTERED_AUDIT_LOGS=[];
let CG_SCHEDULE=[];
const DAYS_CZ=['Pondělí','Úterý','Středa','Čtvrtek','Pátek','Sobota','Neděle'];
/* dostupnost po dnech: vlastní rozmezí od–do místo 3 pevných bloků */
let cgAvailDays=[0,1,2,3,4,5,6].map(i=>({on:i<5,from:'08:00',to:'22:00'}));
/* přijme starší formát {r,o,v} (3 pevné bloky) i nový {on,from,to} a sloučí na jedno rozmezí */
function normalizeAvailDay(day){
  if(!day)return{on:false,from:'08:00',to:'18:00'};
  if(day.on!=null||day.from!=null||day.to!=null)return{on:!!day.on,from:day.from||'08:00',to:day.to||'18:00'};
  const blocks=[];
  if(day.r)blocks.push([8,12]);
  if(day.o)blocks.push([12,18]);
  if(day.v)blocks.push([18,22]);
  if(!blocks.length)return{on:false,from:'08:00',to:'18:00'};
  const from=Math.min(...blocks.map(b=>b[0])),to=Math.max(...blocks.map(b=>b[1]));
  return{on:true,from:String(from).padStart(2,'0')+':00',to:String(to).padStart(2,'0')+':00'};
}

function cgFirstName(){return (auth.role==='caregiver'&&auth.name)?auth.name:cgProfile.name;}
function fmtDate(iso){return new Date(iso).toLocaleDateString('cs-CZ',{day:'numeric',month:'long',year:'numeric'});}
/* částka s měnovou zkratkou podle země webu (Kč pro cz, € pro sk) — jediné místo, které o měně rozhoduje */
function fmtMoney(amount){
  const n=Number(amount||0);
  return (window.APP_COUNTRY==='sk')?(n.toLocaleString('sk-SK')+' €'):(n.toLocaleString('cs-CZ')+' Kč');
}
function timeRange(start,hours){
  const [h,m]=start.split(':').map(Number);const end=new Date(2000,0,1,h+hours,m);const pad=n=>String(n).padStart(2,'0');
  return `${start} – ${pad(end.getHours())}:${pad(end.getMinutes())}`;
}

function renderCgDashboard(){
  if(auth.role==='caregiver'&&auth.name){cgProfile.name=auth.name;if(auth.titul)cgProfile.titul=auth.titul;}
  const st=cgStatus();const notice=document.getElementById('cgVerifyNotice');
  if(notice){
    if(st==='verified'){notice.innerHTML='';}
    else{const b=VER_BANNER[st]||VER_BANNER.pending;
      notice.innerHTML=`<div class="verify-banner ${b.cls}"><span class="vb-ic">${b.ic}</span><div class="vb-t"><b>${b.t}</b><span>${b.s}</span></div><button class="btn btn-sm btn-gold" onclick="go('cg-verify')">${st==='submitted'?'Zobrazit stav':(st==='rejected'?'Opravit žádost':'Dokončit ověření')}</button></div>`;}
  }
  const planNotice=document.getElementById('cgPlanNotice');
  if(planNotice){
    const me=CAREGIVERS.find(x=>x.email===auth.email);
    const planKey=me&&me.plan==='premium'?'premium':(me&&me.plan==='start'?'start':'none');
    if(st!=='verified'){planNotice.innerHTML='';} // nejdřív ověření, tarif až potom
    else if(planKey==='none'){
      planNotice.innerHTML=`<div class="verify-banner wait" style="margin-bottom:24px"><span class="vb-ic" style="color:var(--gold-deep)">${warnSVG(26)}</span><div class="vb-t"><b>Nemáte aktivní tarif</b><span>Bez tarifu vás rodiny neuvidí ve vyhledávání.</span></div><button class="btn btn-sm btn-gold" onclick="go('pricing')">Vybrat tarif</button></div>`;
    }else{
      const validTxt=me.trialUntil?('platí do '+fmtDate(me.trialUntil)):'platí neomezeně';
      planNotice.innerHTML=`<div class="verify-banner ok" style="margin-bottom:24px"><span class="vb-ic">${planIcon(planKey,26)}</span><div class="vb-t"><b>Tarif ${planKey==='premium'?'PREMIUM':'START'}</b><span>${esc(validTxt)}</span></div><button class="btn btn-sm btn-ghost" onclick="go('pricing')">Spravovat</button></div>`;
    }
  }
  renderCgJournalNotice();
  renderPushPrompts();
  setAva(document.getElementById('cgDashAva'),cgProfile.photo||auth.photo,initials(cgProfile.name));
  document.getElementById('cgFirst').textContent=cgFirstName().split(/\s+/)[0];
  document.getElementById('cgIntro').textContent=CG_REQUESTS.length
    ?`Máte ${CG_REQUESTS.length} ${CG_REQUESTS.length===1?'novou poptávku':'nové poptávky'} a ${CG_SCHEDULE.length} naplánovaných služeb.`
    :'Aktuálně nemáte žádné nové poptávky.';
  const _now=new Date();
  const earn=(CG_SCHEDULE||[]).reduce((s,j)=>{const d=j.date?new Date(j.date):null;return (d&&!isNaN(d)&&d.getMonth()===_now.getMonth()&&d.getFullYear()===_now.getFullYear())?s+(j.hours||0)*(cgProfile.rate||0):s;},0);
  const stats=[
    {ic:'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',v:earn.toLocaleString('cs-CZ')+' Kč',l:'Výdělek tento měsíc',t:null},
    {ic:'M8 2v4M16 2v4M4 9h16M4 5h16v15H4z',v:CG_SCHEDULE.length,l:'Nadcházející služby',t:null},
    {svg:'<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#C9A233" stroke-width="1.5"/><path d="M8.5 14a4.5 4.5 0 0 0 7 0" stroke="#C9A233" stroke-width="1.5" stroke-linecap="round"/><circle cx="9" cy="10" r="1.1" fill="#C9A233"/><circle cx="15" cy="10" r="1.1" fill="#C9A233"/></svg>',v:cgProfile.rating,l:'Hodnocení ('+cgProfile.reviews+')',t:null},
    {svg:'<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" stroke="#C9A233" stroke-width="1.5"/><circle cx="12" cy="12" r="3" stroke="#C9A233" stroke-width="1.5"/></svg>',v:(cgProfile.perms&&cgProfile.perms.viewStats)?Number(cgProfile.views||0).toLocaleString('cs-CZ'):'—',l:'Zhlédnutí profilu',t:null}
  ];
  document.getElementById('cgStats').innerHTML=stats.map(s=>`
    <div class="stat">
      <div class="stat-top">
        <span class="sl">${s.l}</span>
        <div class="si">${s.svg||sIcon(s.ic)}</div>
      </div>
      <div class="sv">${s.v}</div>
      ${s.t?`<span class="trend"><svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M4 18 14 8l4 4 4-4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>${s.t} <em>za měsíc</em></span>`:''}
    </div>`).join('');
  renderEarnings();
  document.getElementById('cgScheduleList').innerHTML=cgScheduleHTML();
  const prev=CG_REQUESTS.slice(0,2);
  document.getElementById('cgReqBadge').textContent=CG_REQUESTS.length;
  document.getElementById('cgReqPreview').innerHTML=prev.length?prev.map(reqCardHTML).join(''):'<div class="empty">Žádné nové poptávky.</div>';
}
let cgStatsRange='year';
const CG_STATS_RANGE_LABEL={month:'tento měsíc',year:'tento rok',all:'celou dobu'};
function setCgStatsRange(range){
  if(cgStatsRange===range)return;
  cgStatsRange=range;
  renderCgStats();
}
async function renderCgStats(){
  const tabsEl=document.getElementById('cgStatsTabs');
  const cardsEl=document.getElementById('cgStatsCards');
  const chartEl=document.getElementById('cgStatsChart');
  const earnEl=document.getElementById('cgStatsEarningsChart');
  const topEl=document.getElementById('cgStatsTopFamilies');
  if(tabsEl)tabsEl.innerHTML=[['month','Měsíc'],['year','Tento rok'],['all','Celou dobu']].map(([k,l])=>
    `<button type="button" class="stats-tab${cgStatsRange===k?' on':''}" onclick="setCgStatsRange('${k}')">${l}</button>`).join('');
  if(cardsEl)cardsEl.innerHTML='<div class="empty">Načítám…</div>';
  if(chartEl)chartEl.innerHTML='<div class="empty">Načítám…</div>';
  if(earnEl)earnEl.innerHTML='<div class="empty">Načítám…</div>';
  let s;
  try{s=await api('/caregivers/me/stats?range='+cgStatsRange);}
  catch(e){toast('Statistiky se nepodařilo načíst: '+(e.message||''),'declined');if(cardsEl)cardsEl.innerHTML='';if(chartEl)chartEl.innerHTML='';if(earnEl)earnEl.innerHTML='';return;}
  const periodLabel=CG_STATS_RANGE_LABEL[s.range]||'';
  const cards=[
    {l:'Objednávky ('+periodLabel+')',v:s.totalOrders},
    {l:'Potvrzeno/dokončeno',v:s.confirmedOrders},
    {l:'Míra přijetí poptávek',v:s.conversionRate+' %'},
    {l:'Odpracované hodiny',v:s.totalHours},
    {l:'Výdělek celkem',v:Number(s.totalEarnings||0).toLocaleString('cs-CZ')+' Kč'},
    {l:'Hodnocení',v:(s.rating||0)+' ★ ('+(s.reviews||0)+')'},
  ];
  if(cardsEl)cardsEl.innerHTML=cards.map(c=>`<div class="stat"><div class="stat-top"><span class="sl">${esc(c.l)}</span></div><div class="sv">${esc(String(c.v))}</div></div>`).join('');
  const labelFor=s.granularity==='day'?(m=>fmtStatsDay(m.key)):(m=>fmtStatsMonth(m.key));
  if(chartEl)mountStatsChart(chartEl,s.series||[],{labelFor});
  if(earnEl)mountEarningsChart(earnEl,s.series||[],{labelFor});
  if(topEl)topEl.innerHTML=(s.topFamilies||[]).length?s.topFamilies.map(f=>`
    <div class="row" style="display:flex;justify-content:space-between;padding:9px 0;border-bottom:1px solid var(--line);font-size:14px">
      <span>${esc(f.name)}</span><span>${f.count} služeb</span>
    </div>`).join(''):'<div class="empty">Zatím žádná data.</div>';
}
/* zákaznická podpora — reakční doba se liší podle oprávnění "přednostní zákaznická podpora" u tarifu */
function cgSupportInfo(){
  if(cgProfile.perms&&cgProfile.perms.prioritySupport){
    toast('Prioritní podpora: napište na podpora@zenvoria.cz, odpovíme do 4 hodin.','success');
  }else{
    toast('Zákaznická podpora: napište na podpora@zenvoria.cz, odpovíme do 48 hodin.');
  }
}
function cgScheduleHTML(){
  if(!CG_SCHEDULE.length)return '<div class="empty">Zatím nemáte naplánované žádné služby.</div>';
  return CG_SCHEDULE.slice().sort((a,b)=>a.date.localeCompare(b.date)).map((j,i)=>`
    <div class="order" style="cursor:pointer" role="button" tabindex="0" onclick="openCgOrder(${i})">
      ${avaHtml(j.init,j.photo)}
      <div class="od"><b>${sNames(j.service)}</b><div class="det">${esc(j.fam)} · ${fmtDate(j.date)}<br>${timeRange(j.time,j.hours)}</div></div>
      <div class="ost"><span class="status ok">Potvrzeno</span><div class="pr">${(j.hours*cgProfile.rate).toLocaleString('cs-CZ')} Kč</div></div>
    </div>`).join('');
}
function reqCardHTML(r){
  return `<div class="req">
    ${avaHtml(r.init,r.photo)}
    <div class="ri">
      <b>${esc(r.fam)}${r.recurringId?' <span class="chip" style="font-size:11px;padding:2px 8px">'+repeatSVG(12)+' opakovaná</span>':''}</b>
      <div class="rd">${sNames(r.service)} · ${fmtDate(r.date)} · ${timeRange(r.time,r.hours)}</div>
      <span class="rs">${(r.hours*cgProfile.rate).toLocaleString('cs-CZ')} Kč · ${esc(r.addr)}</span>
    </div>
    <div class="req-actions">
      <button class="btn btn-accept btn-sm" onclick="acceptRequest(${r.id})">Přijmout</button>
      <button class="btn btn-decline btn-sm" onclick="declineRequest(${r.id})">Odmítnout</button>
    </div>
  </div>`;
}
function declinedCardHTML(o){
  const init=(o.famName||'').trim().split(/\s+/).map(p=>p[0]).join('').slice(0,2).toUpperCase()||'?';
  return `<div class="req" style="cursor:pointer" role="button" tabindex="0" onclick="openCgDeclinedOrder(${o.oid})">
    ${avaHtml(init,o.famPhoto)}
    <div class="ri">
      <b>${esc(o.famName||'Klient')}</b>
      <div class="rd">${sNames(o.service)} · ${fmtDate(o.date)} · ${timeRange(o.time,o.hours)}</div>
      <span class="rs">${esc(o.addr||'')}</span>
    </div>
    <div class="req-actions"><span class="status declined">Odmítnuto</span></div>
  </div>`;
}
function renderCgRequests(){
  document.getElementById('cgReqBadge2').textContent=CG_REQUESTS.length;
  document.getElementById('cgReqFull').innerHTML=CG_REQUESTS.length?CG_REQUESTS.map(reqCardHTML).join(''):'<div class="empty">'+clockSVG(15)+' Žádné nové poptávky.</div>';
  document.getElementById('cgConfirmed').innerHTML=cgScheduleHTML();
  const declinedEl=document.getElementById('cgDeclined');
  if(declinedEl){
    const declinedList=ORDERS.filter(o=>o.status==='declined');
    declinedEl.innerHTML=declinedList.length?declinedList.map(declinedCardHTML).join(''):'<div class="empty">'+clockSVG(15)+' Zatím jste žádnou poptávku neodmítli.</div>';
  }
}
function acceptRequest(id){
  const i=CG_REQUESTS.findIndex(r=>r.id===id);if(i<0)return;
  const r=CG_REQUESTS.splice(i,1)[0];
  CG_SCHEDULE.push({fam:r.fam,init:r.init,service:r.service,date:r.date,time:r.time,hours:r.hours,photo:r.photo||null});
  if(r.oid){const o=ORDERS.find(x=>x.oid===r.oid);if(o)o.status='confirmed';}
  apiSync(api('/requests/'+id+'/accept',{method:'POST'}));
  toast(`Poptávka od <b>${esc(r.fam)}</b> přijata`,'success');refreshCg();
}
function declineRequest(id){
  const i=CG_REQUESTS.findIndex(r=>r.id===id);if(i<0)return;
  const r=CG_REQUESTS.splice(i,1)[0];
  if(r.oid){const o=ORDERS.find(x=>x.oid===r.oid);if(o)o.status='declined';}
  apiSync(api('/requests/'+id+'/decline',{method:'POST'}));
  toast(`Poptávka od ${esc(r.fam)} byla odmítnuta`,'info');refreshCg();
}
function refreshCg(){
  persist();
  updateAuthUI();
  renderCgDashboard();
  if(document.getElementById('view-cg-requests')&&document.getElementById('view-cg-requests').classList.contains('active'))renderCgRequests();
  if(document.getElementById('view-cg-calendar')&&document.getElementById('view-cg-calendar').classList.contains('active'))renderCgCalendar();
}

/* caregiver availability calendar */
let cgCalMonth=TODAY.getMonth(),cgCalYear=TODAY.getFullYear();
let cgBlockedDates=[];
/* výjimky z týdenního vzorce pro konkrétní budoucí datum, např. {"2026-08-15":{"from":"08:00","to":"12:00"}} */
let cgAvailOverrides={};
function isoDateYMD(y,m,d){return `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;}
/* ---------- EXPORT KALENDÁŘE (ICS) ---------- */
function renderCalendarExportLink(url){
  const wrap=document.getElementById('icsLinkWrap');
  const input=document.getElementById('icsLinkInput');
  const regenBtn=document.getElementById('icsRegenBtn');
  if(wrap)wrap.hidden=false;
  if(input)input.value=url;
  if(regenBtn)regenBtn.hidden=false;
}
function showCalendarExportLink(){
  apiSync(api('/caregivers/me/calendar-token').then(r=>{
    renderCalendarExportLink(r.url);
  }));
}
function regenerateCalendarExportLink(){
  askConfirm({title:'Vygenerovat nový odkaz?',icon:warnSVG(),danger:true,
    message:'Starý odkaz přestane fungovat — pokud ho máte přidaný v jiném kalendáři, přestane se synchronizovat.',
    confirmLabel:'Vygenerovat nový',onConfirm:()=>{
      apiSync(api('/caregivers/me/calendar-token/regenerate',{method:'POST'}).then(r=>{
        renderCalendarExportLink(r.url);
        toast('Nový odkaz byl vygenerován.','success');
      }));
    }});
}
function renderCgCalendar(){
  document.getElementById('cgCalTitle').textContent=MONTHS[cgCalMonth]+' '+cgCalYear;
  const first=new Date(cgCalYear,cgCalMonth,1).getDay();
  const offset=(first+6)%7;
  const dim=new Date(cgCalYear,cgCalMonth+1,0).getDate();
  const booked=CG_SCHEDULE.filter(j=>{const d=new Date(j.date);return d.getMonth()===cgCalMonth&&d.getFullYear()===cgCalYear;}).map(j=>new Date(j.date).getDate());
  const todayMid=new Date(TODAY.getFullYear(),TODAY.getMonth(),TODAY.getDate());
  let html='';
  for(let i=0;i<offset;i++)html+='<div class="day muted" aria-hidden="true"></div>';
  for(let d=1;d<=dim;d++){
    const has=booked.includes(d);
    const today=(d===TODAY.getDate()&&cgCalMonth===TODAY.getMonth()&&cgCalYear===TODAY.getFullYear());
    const iso=isoDateYMD(cgCalYear,cgCalMonth,d);
    const isPast=new Date(cgCalYear,cgCalMonth,d)<todayMid;
    const blocked=cgBlockedDates.includes(iso);
    const override=cgAvailOverrides[iso];
    const clickable=!has&&!isPast;
    const cls=`day ${has?'has':''} ${today?'today':''} ${blocked?'blocked':''} ${override&&!blocked?'override':''}`;
    const action=has?`toast('Naplánovaná služba ${d}. ${MONTHS[cgCalMonth].toLowerCase()}')`:(clickable?`openDayOverride('${iso}')`:'');
    const title=blocked?'Blokováno (dovolená) — klikněte pro úpravu':(override?`Výjimka: ${override.from}–${override.to} — klikněte pro úpravu`:(clickable?'Klikněte pro úpravu tohoto dne':''));
    html+=`<div class="${cls}" ${has||clickable?'role="button" tabindex="0"':''} title="${title}" onclick="${action}">${d}</div>`;
  }
  document.getElementById('cgCalDays').innerHTML=html;
  renderAvailEditor();
  const jobs=CG_SCHEDULE.slice().sort((a,b)=>a.date.localeCompare(b.date));
  document.getElementById('cgCalJobs').innerHTML=jobs.length?jobs.map((j,i)=>`
    <div class="order" style="padding:13px 15px;cursor:pointer" role="button" tabindex="0" onclick="openCgOrder(${i})"><div class="ava" style="width:42px;height:42px;font-size:14px">${j.init}</div>
      <div class="od"><b style="font-size:15px">${sNames(j.service)}</b><div class="det">${fmtDate(j.date)} · ${timeRange(j.time,j.hours)}</div></div></div>`).join(''):'<div class="empty">Žádné naplánované služby v tomto období.</div>';
}
function cgCalMove(dir){cgCalMonth+=dir;if(cgCalMonth<0){cgCalMonth=11;cgCalYear--}if(cgCalMonth>11){cgCalMonth=0;cgCalYear++}renderCgCalendar();}
/* ---- týdenní dostupnost: vlastní rozmezí od–do na den, plus rychlé akce ---- */
function renderAvailEditor(){
  const summary=document.getElementById('cgAvailSummary');
  if(summary){
    const n=cgAvailDays.filter(d=>d.on).length;
    summary.textContent=n?`${n} ${n===1?'den aktivní':(n>=2&&n<=4?'dny aktivní':'dní aktivních')}`:'Žádný den není aktivní';
  }
  document.getElementById('cgAvail').innerHTML=cgAvailDays.map((day,i)=>`
    <div class="avail-day" style="flex-direction:column;align-items:stretch">
      <div style="display:flex;align-items:center;justify-content:space-between;width:100%">
        <span class="ad-name">${DAYS_CZ[i]}${day.on?`<span class="ad-range">${day.from}–${day.to}</span>`:''}</span>
        <label class="switch"><input type="checkbox" ${day.on?'checked':''} onchange="toggleAvailDay(${i},this.checked)" aria-label="Dostupnost ${DAYS_CZ[i]}"><span class="track"></span><span class="thumb"></span></label>
      </div>
      ${day.on?`<div class="avail-range-row">
        <input type="time" class="inp" id="avFrom${i}" value="${day.from}" onchange="setAvailTime(${i},'from',this.value)">
        <span class="avail-range-sep">–</span>
        <input type="time" class="inp" id="avTo${i}" value="${day.to}" onchange="setAvailTime(${i},'to',this.value)">
      </div>`:''}
    </div>`).join('');
  cgAvailDays.forEach((day,i)=>{
    if(!day.on)return;
    const f=document.getElementById('avFrom'+i),t=document.getElementById('avTo'+i);
    if(f)enhanceTimeInput(f);
    if(t)enhanceTimeInput(t);
  });
}
function saveCgAvail(){
  const c=CAREGIVERS.find(x=>x.email===auth.email);if(!c)return;
  const avail=cgAvailDays.map(d=>({on:!!d.on,from:d.from,to:d.to}));
  apiSync(api('/caregivers/'+c.id,{method:'PATCH',body:{avail}}));
}
function toggleAvailDay(i,val){
  cgAvailDays[i].on=val;
  saveCgAvail();renderAvailEditor();
  toast(val?`${DAYS_CZ[i]} — nyní dostupná`:`${DAYS_CZ[i]} — označeno jako nedostupné`,val?'success':undefined);
}
function setAvailTime(i,which,val){
  if(!val)return;
  const day=cgAvailDays[i];
  day[which]=val;
  if(day.from>=day.to){
    // srovnej druhý konec, ať rozmezí zůstane platné (konec musí být později než začátek)
    if(which==='from')day.to=String(Math.min(23,Number(val.slice(0,2))+1)).padStart(2,'0')+':'+val.slice(3);
    else day.from=String(Math.max(0,Number(val.slice(0,2))-1)).padStart(2,'0')+':'+val.slice(3);
    toast('Rozmezí bylo upraveno, ať konec navazuje na začátek.');
  }
  saveCgAvail();renderAvailEditor();
}
function availCopyMondayToWeek(){
  const mon=cgAvailDays[0];
  cgAvailDays=cgAvailDays.map((d,i)=>i===0?d:{on:mon.on,from:mon.from,to:mon.to});
  saveCgAvail();renderAvailEditor();
  toast('Rozvrh pondělí zkopírován na celý týden.','success');
}
function availPresetWorkdays(){
  cgAvailDays=[0,1,2,3,4,5,6].map(i=>({on:i<5,from:'08:00',to:'16:00'}));
  saveCgAvail();renderAvailEditor();
  toast('Nastaveno: pracovní dny (Po–Pá) 8–16.','success');
}
function availClearAll(){
  cgAvailDays=cgAvailDays.map(d=>({...d,on:false}));
  saveCgAvail();renderAvailEditor();
  toast('Dostupnost vymazána — nastavte ji, až budete znovu k dispozici.');
}
/* jednotlivé dny lze buď zablokovat (dovolená), nebo jim nastavit vlastní hodiny jen pro ten den (výjimka) */
let dayOverrideDate=null;
let dayOverrideMode='weekly';
function openDayOverride(iso){
  dayOverrideDate=iso;
  const ov=cgAvailOverrides[iso];
  dayOverrideMode=cgBlockedDates.includes(iso)?'blocked':(ov?'custom':'weekly');
  document.getElementById('dayOverrideSub').textContent=fmtDate(iso);
  const fromEl=document.getElementById('dayOverrideFrom'),toEl=document.getElementById('dayOverrideTo');
  fromEl.value=ov?ov.from:'08:00';
  toEl.value=ov?ov.to:'18:00';
  if(fromEl._ddRefresh)fromEl._ddRefresh();
  if(toEl._ddRefresh)toEl._ddRefresh();
  syncDayOverrideUI();
  const m=document.getElementById('dayOverrideModal');
  m.classList.add('open');document.body.style.overflow='hidden';
}
function setDayOverrideMode(mode){dayOverrideMode=mode;syncDayOverrideUI();}
function syncDayOverrideUI(){
  document.querySelectorAll('.day-ov-opt').forEach(el=>el.classList.toggle('on',el.dataset.mode===dayOverrideMode));
  const row=document.getElementById('dayOverrideTimeRow');
  if(row)row.hidden=dayOverrideMode!=='custom';
}
function closeDayOverride(){
  const m=document.getElementById('dayOverrideModal');
  if(m&&m.classList.contains('open')){m.classList.remove('open');document.body.style.overflow='';}
  dayOverrideDate=null;
}
function saveDayOverride(){
  const iso=dayOverrideDate;if(!iso)return;
  const blockedIdx=cgBlockedDates.indexOf(iso);
  if(dayOverrideMode==='blocked'){
    if(blockedIdx<0)cgBlockedDates.push(iso);
    delete cgAvailOverrides[iso];
  }else if(dayOverrideMode==='custom'){
    if(blockedIdx>=0)cgBlockedDates.splice(blockedIdx,1);
    const from=document.getElementById('dayOverrideFrom').value||'08:00';
    const to=document.getElementById('dayOverrideTo').value||'18:00';
    if(from>=to){toast('Konec musí být později než začátek.','declined');return;}
    cgAvailOverrides[iso]={from,to};
  }else{
    if(blockedIdx>=0)cgBlockedDates.splice(blockedIdx,1);
    delete cgAvailOverrides[iso];
  }
  saveCgAvailAndOverrides();
  closeDayOverride();
  renderCgCalendar();
  toast(`${fmtDate(iso)} — den byl upraven`,'success');
}
function saveCgAvailAndOverrides(){
  const c=CAREGIVERS.find(x=>x.email===auth.email);if(!c)return;
  c.blockedDates=cgBlockedDates.slice();
  c.availOverrides=Object.assign({},cgAvailOverrides);
  apiSync(api('/caregivers/'+c.id,{method:'PATCH',body:{blockedDates:cgBlockedDates,availOverrides:cgAvailOverrides}}));
}
function saveCgBlockedDates(){
  const c=CAREGIVERS.find(x=>x.email===auth.email);if(!c)return;
  c.blockedDates=cgBlockedDates.slice();
  apiSync(api('/caregivers/'+c.id,{method:'PATCH',body:{blockedDates:cgBlockedDates}}));
}
/* dovolená na víc dní najednou — vybere se rozsah od–do a přidá se do cgBlockedDates */
function addBlockedRange(){
  const fromEl=document.getElementById('blockFromDate'),toEl=document.getElementById('blockToDate');
  const from=fromEl.value,to=toEl.value||from;
  if(!from){toast('Vyberte první den volna.','declined');return;}
  if(to<from){toast('Poslední den musí být stejný nebo pozdější než první.','declined');return;}
  const start=new Date(from+'T00:00:00'),end=new Date(to+'T00:00:00');
  const added=[];
  for(let d=start;d<=end;d.setDate(d.getDate()+1)){
    const iso=isoDateYMD(d.getFullYear(),d.getMonth(),d.getDate());
    if(!cgBlockedDates.includes(iso))added.push(iso);
  }
  if(!added.length){toast('Toto období už máte celé blokované.');return;}
  cgBlockedDates.push(...added);
  saveCgBlockedDates();
  renderCgCalendar();
  fromEl.value='';toEl.value='';
  if(fromEl._ddRefresh)fromEl._ddRefresh();
  if(toEl._ddRefresh)toEl._ddRefresh();
  toast(`Přidáno ${added.length} ${added.length===1?'den':(added.length<5?'dny':'dní')} volna.`,'success');
}

/* caregiver profile editing */
let cgLangPickerOpen=false;
let cgServPickerOpen=false;
/* jméno a titul ověřené pečovatelky mění správce (odznak „ověřená“ patří k ověřené totožnosti) */
function lockVerifiedNameFields(nameEl,titulEl){
  const locked=auth.role==='caregiver'&&cgStatus()==='verified';
  [nameEl,titulEl].forEach(el=>{if(!el)return;el.readOnly=locked;el.classList.toggle('is-locked',locked);});
  const host=nameEl&&nameEl.closest('.grid2')||nameEl&&nameEl.parentElement;if(!host)return;
  let hint=host.parentElement.querySelector(':scope > .name-lock-hint');
  if(locked&&!hint){hint=document.createElement('p');hint.className='name-lock-hint';hint.textContent='Jméno a titul ověřeného profilu mění kvůli ověření totožnosti správce. Pokud potřebujete změnu, napište nám přes Zprávy.';host.insertAdjacentElement('afterend',hint);}
  if(!locked&&hint)hint.remove();
}
function renderCgProfile(){
  if(auth.role==='caregiver'&&auth.name){cgProfile.name=auth.name;if(auth.titul)cgProfile.titul=auth.titul;}
  document.getElementById('cpName').value=cgProfile.name;
  const cpTitulEl=document.getElementById('cpTitul');if(cpTitulEl)cpTitulEl.value=cgProfile.titul||'';
  lockVerifiedNameFields(document.getElementById('cpName'),cpTitulEl);
  document.getElementById('cpLoc').value=cgProfile.loc;
  document.getElementById('cpRate').value=cgProfile.rate;
  document.getElementById('cpExp').value=cgProfile.exp;
  document.getElementById('cpRadius').value=cgProfile.radius;
  document.getElementById('cpKmPrice').value=cgProfile.kmPrice||0;
  document.getElementById('cpPriceType').value=cgProfile.priceType||'hod';
  if(cgProfile.priceType==='den')document.getElementById('cpRate').value=cgProfile.dayRate;
  document.getElementById('cpBio').value=cgProfile.bio;
  const cpFbEl=document.getElementById('cpFacebook');if(cpFbEl)cpFbEl.value=cgProfile.facebook||'';
  const cpIgEl=document.getElementById('cpInstagram');if(cpIgEl)cpIgEl.value=cgProfile.instagram||'';
  renderCgServiceChips();
  renderCgLangChips();
  updateCgAvatar();
  syncCgPreview();
  ddRefresh();
  const canEdit=!!(cgProfile.perms&&cgProfile.perms.manageProfile);
  const card=document.getElementById('cgProfileEditCard');
  if(card)card.classList.toggle('cg-locked',!canEdit);
  if(card)card.querySelectorAll('input,textarea,select,button').forEach(el=>{el.disabled=!canEdit;});
  const lock=document.getElementById('cgProfileLock');
  if(lock)lock.innerHTML=canEdit?'':`<div class="verify-banner wait"><span class="vb-ic">${warnSVG(20)}</span><div class="vb-t"><b>Profil je uzamčen</b><span>Dokud nemáte aktivní tarif, nejde profil upravovat.</span></div><button class="btn btn-sm btn-gold" onclick="go('pricing')">Zobrazit tarify</button></div>`;
}
function updateCgAvatar(){
  const el=document.getElementById('cpAvatar');
  const rm=document.getElementById('cpPhotoRemove');
  const photo=cgProfile.photo||auth.photo||null;
  if(!el)return;
  el.style.backgroundImage='';el.style.color='';
  if(photo){
    el.innerHTML=`<img src="${esc(photo)}" alt="" decoding="async">`;
    if(rm)rm.style.display='';
  }else{
    el.textContent=initials((document.getElementById('cpName')||{}).value||cgProfile.name);
    if(rm)rm.style.display='none';
  }
}
function onCgPhoto(e){
  const file=e.target.files&&e.target.files[0];
  if(!file)return;
  if(!file.type.startsWith('image/')){toast('Vyberte prosím obrázek.');return;}
  const reader=new FileReader();
  reader.onload=function(){
    const img=new Image();
    img.onload=function(){
      const max=400;let w=img.width,h=img.height;
      if(w>h){if(w>max){h=Math.round(h*max/w);w=max;}}else{if(h>max){w=Math.round(w*max/h);h=max;}}
      const c=document.createElement('canvas');c.width=w;c.height=h;
      c.getContext('2d').drawImage(img,0,0,w,h);
      cgProfile.photo=canvasPhoto(c,.85);
      auth.photo=cgProfile.photo;
      const me=CAREGIVERS.find(x=>x.email===auth.email);
      if(me){me.photo=cgProfile.photo;apiSync(api('/caregivers/'+me.id,{method:'PATCH',body:{photo:cgProfile.photo}}));}
      apiSync(api('/users/me/photo',{method:'PATCH',body:{photo:cgProfile.photo}}));
      syncCgPhotoToList();updateCgAvatar();syncCgPreview();updateAuthUI();renderCare();
      toast('Profilová fotka nahrána');
    };
    img.src=reader.result;
  };
  reader.readAsDataURL(file);
}
function removeCgPhoto(){
  cgProfile.photo=null;auth.photo=null;
  const inp=document.getElementById('cpPhotoInput');if(inp)inp.value='';
  const me=CAREGIVERS.find(x=>x.email===auth.email);
  if(me){me.photo=null;apiSync(api('/caregivers/'+me.id,{method:'PATCH',body:{photo:null}}));}
  apiSync(api('/users/me/photo',{method:'PATCH',body:{photo:null}}));
  syncCgPhotoToList();updateCgAvatar();syncCgPreview();updateAuthUI();renderCare();
  toast('Profilová fotka odebrána');
}
function renderCgServiceChips(){
  const wrap=document.getElementById('cpServices');
  const summary=document.getElementById('cpServSummary');
  const picker=document.getElementById('cpServPicker');
  const toggle=document.getElementById('cpServToggle');
  if(!wrap)return;
  if(!Array.isArray(cgProfile.services))cgProfile.services=[];
  if(summary)summary.textContent=cgProfile.services.length?cgProfile.services.map(sName).join(', '):'Žádná služba není vybraná';
  if(picker)picker.hidden=!cgServPickerOpen;
  if(toggle){toggle.textContent=cgServPickerOpen?'Zavřít výběr':'Změnit služby';toggle.setAttribute('aria-expanded',cgServPickerOpen?'true':'false');}
  const meCg=CAREGIVERS.find(x=>x.email===auth.email);const helperOnly=isHelper(meCg);
  const hn=document.getElementById('cpServHelperNote');
  if(helperOnly&&!hn&&picker)picker.insertAdjacentHTML('afterbegin','<p class="cp-helper-note" id="cpServHelperNote">V Pomoci nablízku můžete nabízet pomoc v domácnosti, nákupy, společnost a doprovod k lékaři. Pro odbornou péči <a href="#" onclick="event.preventDefault();go(\'cg-verify\')">doplňte osvědčení</a>.</p>');
  else if(!helperOnly&&hn)hn.remove();
  wrap.innerHTML=SERVICES.filter(s=>!helperOnly||HELPER_SERVICES.includes(s.id)).map(s=>
    `<button type="button" class="cg-serv ${cgProfile.services.includes(s.id)?'on':''}" onclick="toggleCgService('${s.id}')"><span class="cg-serv-check">${checkSVG(13)}</span>${s.name}</button>`).join('');
}
function toggleCgServPicker(){
  cgServPickerOpen=!cgServPickerOpen;
  renderCgServiceChips();
}
function toggleCgService(id){
  const i=cgProfile.services.indexOf(id);
  if(i<0)cgProfile.services.push(id);else cgProfile.services.splice(i,1);
  renderCgServiceChips();syncCgPreview();
}
function renderCgLangChips(){
  const wrap=document.getElementById('cpLangs');
  const summary=document.getElementById('cpLangSummary');
  const picker=document.getElementById('cpLangPicker');
  const toggle=document.getElementById('cpLangToggle');
  if(!wrap||!summary||!picker||!toggle)return;
  if(!Array.isArray(cgProfile.langs))cgProfile.langs=[];
  summary.textContent=cgProfile.langs.length?cgProfile.langs.map(langName).join(', '):'Žádný jazyk není vybraný';
  picker.hidden=!cgLangPickerOpen;
  toggle.textContent=cgLangPickerOpen?'Zavřít výběr':'Změnit jazyk';
  toggle.setAttribute('aria-expanded',cgLangPickerOpen?'true':'false');
  wrap.innerHTML=LANGUAGES.map(l=>
    `<button type="button" class="cg-serv ${cgProfile.langs.includes(l)?'on':''}" onclick="toggleCgLang('${l}')">${esc(langName(l))}</button>`).join('');
}
function toggleCgLangPicker(){
  cgLangPickerOpen=!cgLangPickerOpen;
  renderCgLangChips();
}
function toggleCgLang(l){
  if(!Array.isArray(cgProfile.langs))cgProfile.langs=[];
  const i=cgProfile.langs.indexOf(l);
  if(i<0)cgProfile.langs.push(l);else cgProfile.langs.splice(i,1);
  renderCgLangChips();syncCgPreview();
}
function syncCgPreview(){
  const rawName=document.getElementById('cpName').value||'Vaše jméno';
  const titulEl=document.getElementById('cpTitul');
  const name=titulEl&&titulEl.value.trim()?`${titulEl.value.trim()} ${rawName}`:rawName;
  const loc=document.getElementById('cpLoc').value;
  const rate=document.getElementById('cpRate').value||0;
  const exp=document.getElementById('cpExp').value||0;
  const radius=document.getElementById('cpRadius').value||10;
  const priceType=document.getElementById('cpPriceType').value;
  // popisek sazby + skrytí pole u individuální nabídky
  const rateLbl=document.getElementById('cpRateLbl');
  const rateWrap=document.getElementById('cpRateWrap');
  if(rateLbl)rateLbl.textContent=priceType==='den'?'Denní sazba (Kč)':'Hodinová sazba (Kč)';
  if(rateWrap)rateWrap.style.visibility=priceType==='indiv'?'hidden':'visible';
  // počítadlo znaků bio
  const bioEl=document.getElementById('cpBio');const cnt=document.getElementById('cpBioCount');
  if(cnt&&bioEl)cnt.textContent=`${bioEl.value.length} / 500`;
  const priceHTML=priceType==='indiv'?'<b>Individuální</b>':(priceType==='den'?`<b>${(+rate).toLocaleString('cs-CZ')} Kč</b> <span>/ den</span>`:`<b>${rate} Kč</b> <span>/ hod</span>`);
  const servs=cgProfile.services.map(s=>`<span class="chip svc-chip">${sName(s)}</span>`).join('');
  const langs=(cgProfile.langs||[]).map(l=>`<span class="lang-abbr" title="${esc(langName(l))}">${esc(langAbbr(l))}</span>`).join('');
  const photo=cgProfile.photo||auth.photo||null;
  if(!photo)updateCgAvatar();
  const socHTML=`<div class="care-soc">
      <button type="button" class="soc-btn soc-btn-sm" onclick="event.stopPropagation();previewOpenSocial('cpFacebook')" aria-label="Facebook" title="Facebook"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 8.5h2.3V5.6c-.4-.06-1.6-.16-3-.16-2.5 0-4.2 1.5-4.2 4.3V12H7.5v3.2H10V22h3.2v-6.8h2.6l.4-3.2h-3V9.4c0-.6.2-.9 1.1-.9Z" fill="currentColor"/></svg></button>
      <button type="button" class="soc-btn soc-btn-sm" onclick="event.stopPropagation();previewOpenSocial('cpInstagram')" aria-label="Instagram" title="Instagram"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.8"/><circle cx="16.7" cy="7.3" r="1.15" fill="currentColor"/></svg></button>
    </div>`;
  document.getElementById('cgPreview').innerHTML=`
    <div class="care-card zv-card" style="cursor:default">
      <div class="zv-card-photo">${photo?`<img src="${esc(photo)}" alt="" decoding="async">`:`<span class="zv-card-init" aria-hidden="true">${esc(initials(rawName))}</span>`}</div>
      <div class="care-top">
        <div style="flex:1">
          <div class="care-name">${name}</div>
          <div class="care-loc"><svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M12 21s-7-4.5-7-11a7 7 0 1 1 14 0c0 6.5-7 11-7 11Z" stroke="#7A736A" stroke-width="1.6"/><circle cx="12" cy="10" r="2.2" stroke="#7A736A" stroke-width="1.6"/></svg>${loc} · dojezd do ${radius} km</div>
          ${langs?`<div class="care-langs">${langs}</div>`:''}
          <div class="care-meta"><span class="stars">${starFillSVG()}</span><b style="color:var(--navy-900)">${cgProfile.rating}</b><span>(${cgProfile.reviews}) · ${exp} let praxe</span></div>
        </div>
      </div>
      <div class="care-tags">${cgStatus()==='verified'?'<span class="chip badge-id"><img src="verify.webp" alt="" width="14" height="17" style="vertical-align:-3px;margin-right:3px">Ověřená identita</span>':''}${servs}</div>
      <div class="care-foot">
        <div class="price">${priceHTML}</div>
        ${socHTML}
        <button type="button" class="btn btn-gold" style="padding:9px 16px" onclick="previewOwnProfile()">Zobrazit profil</button>
      </div>
    </div>`;
}
/* klik na ikonku sítě v náhledu profilu — otevře odkaz z právě rozepsaného pole, nebo poradí, kam ho vyplnit */
function previewOpenSocial(inputId){
  const el=document.getElementById(inputId);
  const url=el?el.value.trim():'';
  if(url)window.open(url,'_blank','noopener');
  else toast('Vyplňte odkaz do pole výše a uložte změny.');
}
/* v náhledu profilu (na stránce "Můj profil") otevře skutečný veřejný profil, ať si pečovatelka ověří, jak vypadá po uložení */
function previewOwnProfile(){
  const me=CAREGIVERS.find(x=>x.email===auth.email);
  if(me)openProfile(me.id);
  else toast('Profil zatím nemá veřejnou kartu — nejdřív uložte změny.','declined');
}
function saveCgProfile(){
  const locEl=document.getElementById('cpLoc');
  if(!locEl.value.trim()){
    toast('Zadejte lokalitu (město nebo okres).','declined');
    locEl.focus();
    return;
  }
  // číslo z pole; prázdné → ponech starou hodnotu, ale 0 se uloží jako 0
  const numOr=(id,fallback)=>{const raw=(document.getElementById(id).value||'').trim();if(raw==='')return fallback;const n=+raw;return Number.isFinite(n)?n:fallback;};
  cgProfile.name=document.getElementById('cpName').value.trim()||cgProfile.name;
  const cpTitulVal=document.getElementById('cpTitul');
  if(cpTitulVal)cgProfile.titul=cpTitulVal.value.trim().slice(0,20);
  cgProfile.loc=locEl.value.trim();
  cgProfile.exp=numOr('cpExp',cgProfile.exp);
  cgProfile.radius=numOr('cpRadius',cgProfile.radius);
  cgProfile.kmPrice=Math.max(0,numOr('cpKmPrice',0));
  cgProfile.priceType=document.getElementById('cpPriceType').value;
  const rv=numOr('cpRate',null);
  if(rv!==null){if(cgProfile.priceType==='den')cgProfile.dayRate=rv;else if(cgProfile.priceType==='hod')cgProfile.rate=rv;}
  cgProfile.bio=document.getElementById('cpBio').value.trim().slice(0,500);
  const cpFbVal=document.getElementById('cpFacebook'),cpIgVal=document.getElementById('cpInstagram');
  if(cpFbVal)cgProfile.facebook=cpFbVal.value.trim().slice(0,300);
  if(cpIgVal)cgProfile.instagram=cpIgVal.value.trim().slice(0,300);
  if(cgProfile.facebook&&!/^https?:\/\/.+/i.test(cgProfile.facebook)){toast('Adresa Facebook profilu musí začínat http:// nebo https://.','declined');cpFbVal.focus();return;}
  if(cgProfile.instagram&&!/^https?:\/\/.+/i.test(cgProfile.instagram)){toast('Adresa Instagram profilu musí začínat http:// nebo https://.','declined');cpIgVal.focus();return;}
  // propsat změny do veřejné karty pečovatelky (Jana = id 1 / dle e-mailu)
  if(!Array.isArray(cgProfile.langs))cgProfile.langs=[];
  const me=CAREGIVERS.find(x=>x.email===auth.email)||CAREGIVERS[0];
  if(me){me.name=cgProfile.name;me.titul=cgProfile.titul||null;me.photo=cgProfile.photo||null;me.loc=cgProfile.loc;me.rate=cgProfile.rate;me.exp=cgProfile.exp;me.bio=cgProfile.bio;
    me.facebook=cgProfile.facebook||null;me.instagram=cgProfile.instagram||null;
    me.radius=cgProfile.radius;me.priceType=cgProfile.priceType;me.dayRate=cgProfile.dayRate;
    me.kmPrice=cgProfile.kmPrice;me.services=cgProfile.services.slice();me.langs=cgProfile.langs.slice();}
  if(auth.role==='caregiver'){loginAs(cgProfile.name,auth.email,auth.role,cgProfile.photo,undefined,undefined,cgProfile.titul);}
  if(me&&me.id){const cpGeo=cpLocGeo||{};apiSync(api('/caregivers/'+me.id,{method:'PATCH',body:{
    name:cgProfile.name,titul:cgProfile.titul||null,loc:cgProfile.loc,lat:cpGeo.lat,lng:cpGeo.lng,rate:cgProfile.rate,exp:me.exp,bio:cgProfile.bio,
    facebook:cgProfile.facebook||null,instagram:cgProfile.instagram||null,
    services:cgProfile.services,langs:cgProfile.langs,radius:cgProfile.radius,priceType:cgProfile.priceType,
    dayRate:cgProfile.dayRate,kmPrice:cgProfile.kmPrice,photo:cgProfile.photo||null
  }}));}
  // po uložení zavři rozbalené výběry
  cgServPickerOpen=false;cgLangPickerOpen=false;
  renderCgServiceChips();renderCgLangChips();
  renderCare();
  toast('Profil byl uložen a zveřejněn');
}

/* ---------- EARNINGS CHART ---------- */
const CG_MONTHS_SHORT=['Led','Úno','Bře','Dub','Kvě','Čvn','Čvc','Srp','Zář','Říj','Lis','Pro'];
/* reálné výdělky za posledních 6 měsíců z naplánovaných služeb (hodiny × sazba) */
function computeCgEarnings(){
  const now=new Date();const rate=cgProfile.rate||0;
  const buckets=[];const idx={};
  for(let i=5;i>=0;i--){
    const d=new Date(now.getFullYear(),now.getMonth()-i,1);
    const key=d.getFullYear()+'-'+d.getMonth();
    idx[key]=buckets.length;
    buckets.push({m:CG_MONTHS_SHORT[d.getMonth()],v:0});
  }
  (CG_SCHEDULE||[]).forEach(j=>{
    if(!j.date)return;
    const d=new Date(j.date);if(isNaN(d))return;
    const key=d.getFullYear()+'-'+d.getMonth();
    if(idx[key]!==undefined)buckets[idx[key]].v+=(j.hours||0)*rate;
  });
  return buckets;
}
function renderEarnings(){
  const data=computeCgEarnings();
  const max=Math.max(1,...data.map(e=>e.v));
  const total=data.reduce((s,e)=>s+e.v,0);
  document.getElementById('earnTotal').textContent=total.toLocaleString('cs-CZ')+' Kč';
  const n=data.length,yTop=18,yBot=90;
  const pts=data.map((e,i)=>({x:(i+0.5)/n*100,y:yBot-(e.v/max)*(yBot-yTop),e,i}));
  const line=pts.map((p,i)=>`${i?'L':'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
  const area=`M${pts[0].x.toFixed(2)} 100 L`+pts.map(p=>`${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' L')+` L${pts[n-1].x.toFixed(2)} 100 Z`;
  const dots=pts.map(p=>`<button class="lc-pt ${p.i===n-1?'cur':''}" style="left:${p.x.toFixed(2)}%;top:${p.y.toFixed(2)}%" aria-label="${p.e.m}: ${p.e.v.toLocaleString('cs-CZ')} Kč"><span class="lc-tipv">${p.e.v.toLocaleString('cs-CZ')} Kč</span></button>`).join('');
  const labels=data.map(e=>`<span>${e.m}</span>`).join('');
  document.getElementById('earnChart').innerHTML=`
    <div class="lc-plot">
      <svg class="lc-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="lcStroke" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#DEBB5A"/><stop offset="1" stop-color="#A98821"/></linearGradient>
          <linearGradient id="lcArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(201,162,51,.32)"/><stop offset="1" stop-color="rgba(201,162,51,0)"/></linearGradient>
        </defs>
        <path class="lc-area" d="${area}"/>
        <path class="lc-line" d="${line}"/>
      </svg>
      <div class="lc-dots">${dots}</div>
    </div>
    <div class="lc-labels">${labels}</div>`;
}

/* ---------- ORDER DETAIL ---------- */
let curOrder=null;
function openFamilyOrder(oid){
  const o=ORDERS.find(x=>x.oid===oid);if(!o)return;const c=cg(o.cid);
  curOrder={oid:o.oid,cid:o.cid,familyEmail:o.familyEmail,viewer:'family',shared:!!o.shared,title:sNames(o.service),status:o.status,rated:!!o.rated,
    cpName:c.name,cpInit:c.init,cpPhoto:c.photo||o.cgPhoto||null,cpRole:'Pečující',cpChatRole:'caregiver',
    dateLabel:fmtDate(o.date),timeLabel:timeRange(o.time,o.hours),hours:o.hours,price:orderPrice(o),
    rate:c.rate,km:o.km||0,transport:(c.kmPrice&&o.km)?c.kmPrice*o.km:0,addr:o.addr,note:o.note,
    back:'bookings',backLabel:'Zpět na objednávky'};
  renderOrderDetail();go('order-detail');
}
function openCgOrder(i){
  const j=CG_SCHEDULE.slice().sort((a,b)=>a.date.localeCompare(b.date))[i];if(!j)return;
  const o=j.oid?ORDERS.find(x=>x.oid===j.oid):null;
  curOrder={oid:j.oid||null,cid:j.cid||null,familyEmail:o&&o.familyEmail,viewer:'caregiver',title:sNames(j.service),status:(o&&o.status)||'confirmed',
    ratedFamily:!!(o&&o.ratedFamily),
    cpName:j.fam,cpInit:j.init,cpPhoto:j.photo||null,cpRole:'Klient',cpChatRole:'family',cpPublicId:j.famPublicId||(o&&o.famPublicId)||null,
    dateLabel:fmtDate(j.date),timeLabel:timeRange(j.time,j.hours),hours:j.hours,price:j.hours*cgProfile.rate,
    rate:cgProfile.rate,transport:0,addr:'Adresa bude sdílena před službou',note:'',
    back:'cg-requests',backLabel:'Zpět na poptávky'};
  renderOrderDetail();go('order-detail');
}
function openCgDeclinedOrder(oid){
  const o=ORDERS.find(x=>x.oid===oid);if(!o)return;
  const init=(o.famName||'').trim().split(/\s+/).map(p=>p[0]).join('').slice(0,2).toUpperCase()||'?';
  curOrder={oid:o.oid,cid:o.cid,viewer:'caregiver',title:sNames(o.service),status:'declined',
    cpName:o.famName,cpInit:init,cpPhoto:o.famPhoto||null,cpRole:'Klient',cpChatRole:'family',cpPublicId:o.famPublicId||null,
    dateLabel:fmtDate(o.date),timeLabel:timeRange(o.time,o.hours),hours:o.hours,price:o.hours*cgProfile.rate,
    rate:cgProfile.rate,transport:0,addr:o.addr||'',note:o.note||'',
    back:'cg-requests',backLabel:'Zpět na poptávky'};
  renderOrderDetail();go('order-detail');
}
function completeOrderAsCaregiver(oid){
  askConfirm({title:'Označit jako dokončené?',icon:checkCircleSVG(),
    message:'Potvrďte, že jste službu odvedli. Odemkne se vám tím možnost ohodnotit rodinu.',
    confirmLabel:'Dokončit',onConfirm:()=>{
      api('/orders/'+oid+'/complete',{method:'POST'}).then(()=>{
        const o=ORDERS.find(x=>x.oid===oid);if(o)o.status='done';
        if(curOrder&&curOrder.oid===oid){curOrder.status='done';renderOrderDetail();}
        toast('Služba byla označena jako dokončená.','success');
        refreshCg();
      }).catch(e=>{toast('Označení se nepodařilo: '+(e.message||''),'declined');});
    }});
}
function declineConfirmedOrder(oid){
  askConfirm({title:'Odmítnout tuto službu?',icon:warnSVG(),danger:true,
    message:'Služba bude zrušena a rodina dostane e-mail, že ji nemůžete zajistit. Najdete ji pak v historii odmítnutých poptávek.',
    confirmLabel:'Odmítnout',onConfirm:()=>{
      api('/orders/'+oid+'/decline',{method:'POST'}).then(()=>{
        const i=CG_SCHEDULE.findIndex(x=>x.oid===oid);
        if(i>=0){
          const j=CG_SCHEDULE.splice(i,1)[0];
          ORDERS.unshift({oid:j.oid,cid:j.cid,service:j.service,hours:j.hours,date:j.date,time:j.time,addr:'',note:'',km:0,status:'declined',familyEmail:'',famName:j.fam,rated:false,famPhoto:j.photo||null});
        }
        toast('Objednávka byla odmítnuta.','info');
        go('cg-requests');refreshCg();
      }).catch(e=>{toast('Odmítnutí se nepodařilo: '+(e.message||''),'declined');});
    }});
}
function restoreAndAcceptOrder(oid){
  askConfirm({title:'Obnovit a přijmout?',icon:checkCircleSVG(),
    message:'Poptávka bude znovu potvrzena a přidána do vašeho kalendáře.',
    confirmLabel:'Obnovit a přijmout',onConfirm:()=>{
      api('/orders/'+oid+'/restore',{method:'POST'}).then(()=>{
        const i=ORDERS.findIndex(x=>x.oid===oid);
        if(i>=0){
          const o=ORDERS.splice(i,1)[0];
          const init=(o.famName||'').trim().split(/\s+/).map(p=>p[0]).join('').slice(0,2).toUpperCase()||'?';
          CG_SCHEDULE.push({fam:o.famName,init,service:o.service,date:o.date,time:o.time,hours:o.hours,photo:o.famPhoto||null});
        }
        toast('Poptávka byla obnovena a přijata.','success');
        go('cg-requests');refreshCg();
      }).catch(e=>{toast('Obnovit se nepodařilo: '+(e.message||''),'declined');});
    }});
}
function cancelOrder(oid){
  const o=ORDERS.find(x=>x.oid===oid);if(!o)return;
  o.status='cancelled';
  apiSync(api('/orders/'+oid,{method:'PATCH',body:{status:'cancelled'}}));
  toast('Objednávka byla zrušena','info');
  setTimeout(()=>go('bookings'),700);
}
/* rodina potvrdí, že péče proběhla → jde ohodnotit pečovatelku */
function markOrderDone(oid){
  askConfirm({title:'Označit jako dokončené?',icon:checkCircleSVG(),
    message:'Potvrďte, že péče proběhla. Poté budete moct pečující osobu ohodnotit.',
    confirmLabel:'Dokončit',onConfirm:()=>{
      const o=ORDERS.find(x=>x.oid===oid);if(o)o.status='done';
      apiSync(api('/orders/'+oid,{method:'PATCH',body:{status:'done'}}));
      if(curOrder&&curOrder.oid===oid){curOrder.status='done';renderOrderDetail();}
      toast('Služba byla označena jako dokončená.','success');
    }});
}
function careNotesHtml(o){
  if(!o.oid)return'';
  const rows=CARE_NOTES.filter(n=>Number(n.oid)===Number(o.oid)).sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
  const membership=(FAMILY_CARE_TEAM.memberships||[]).find(m=>String(m.ownerEmail).toLowerCase()===String(o.familyEmail||'').toLowerCase());
  const canWrite=['confirmed','done'].includes(o.status)&&(o.viewer==='caregiver'||!o.shared||(membership&&membership.role==='editor'));
  return `<section class="care-notes"><div class="care-notes-head"><div><h3>Záznam průběhu péče</h3><p>Krátké provozní informace pro pečující osobu a zapojené členy rodiny. Neuvádějte citlivé diagnózy.</p></div><span>${rows.length}</span></div><div class="care-notes-list">${rows.length?rows.map(n=>`<article><div><b>${esc(n.authorName)}</b><time>${new Date(n.createdAt).toLocaleString('cs-CZ')}</time></div><p>${esc(n.text)}</p></article>`).join(''):'<div class="empty">Zatím zde není žádný záznam.</div>'}</div>${canWrite?`<form class="care-note-form" onsubmit="return submitCareNote(event,${o.oid})"><textarea class="inp" id="careNoteText" maxlength="1000" placeholder="Např. péče proběhla podle domluvy, další návštěva…" required></textarea><button class="btn btn-gold" type="submit">Přidat záznam</button></form>`:''}</section>`;
}
function submitCareNote(event,oid){
  event.preventDefault();const el=document.getElementById('careNoteText'),text=(el&&el.value||'').trim();
  if(text.length<3){toast('Napište alespoň krátký záznam.','declined');return false;}
  apiSync(api('/orders/'+oid+'/care-notes',{method:'POST',body:{text}}).then(r=>{if(r&&r.note)CARE_NOTES.push(r.note);renderOrderDetail();toast('Záznam péče byl přidán.','success');}));
  return false;
}
function careOp(oid){return ORDER_CARE_OPS.find(x=>Number(x.oid)===Number(oid))||{oid:Number(oid),checklist:[],attachments:[],checkInAt:null,checkOutAt:null,pinCreatedAt:null};}
function carePlanForOrder(o){return FAMILY_CARE_PROFILES[String(o.familyEmail||'').toLowerCase()]||{};}
function visitManagementHtml(o){
  if(!o.oid)return'';const op=careOp(o.oid),plan=carePlanForOrder(o),pin=CARE_VISIT_PINS[o.oid],visitActive=['confirmed','done'].includes(o.status);
  const membership=(FAMILY_CARE_TEAM.memberships||[]).find(m=>String(m.ownerEmail).toLowerCase()===String(o.familyEmail||'').toLowerCase()),canEdit=o.viewer==='caregiver'||!o.shared||(membership&&membership.role==='editor');
  const tasks=(op.checklist&&op.checklist.length)?op.checklist:(plan.checklist||[]).map((text,i)=>({id:i+1,text,done:false})),atts=op.attachments||[];
  const checkControls=!visitActive?'':(o.viewer==='caregiver'?`<div class="visit-pin-entry"><input class="inp" id="visitPin${o.oid}" inputmode="numeric" maxlength="4" placeholder="4místný PIN"><button class="btn btn-gold" onclick="visitCheck(${o.oid},'${op.checkInAt?'check-out':'check-in'}')" ${op.checkOutAt?'disabled':''}>${op.checkOutAt?'Návštěva ukončena':(op.checkInAt?'Potvrdit odchod':'Potvrdit příchod')}</button></div>`:(!o.shared?`<button class="btn btn-ghost btn-sm" onclick="generateVisitPin(${o.oid})">${op.pinCreatedAt?'Vygenerovat nový PIN':'Vytvořit PIN návštěvy'}</button>${pin?`<div class="visit-pin-code"><span>PIN pro pečující osobu</span><b>${pin}</b></div>`:''}`:''));
  return `<section class="visit-management"><div class="care-notes-head"><div><h3>Průběh návštěvy</h3><p>PIN potvrzuje skutečný příchod a odchod. Checklist sdílí rodina s pečující osobou.</p></div></div><div class="visit-status"><span class="${op.checkInAt?'done':''}">Příchod <b>${op.checkInAt?new Date(op.checkInAt).toLocaleTimeString('cs-CZ',{hour:'2-digit',minute:'2-digit'}):'čeká'}</b></span><span class="${op.checkOutAt?'done':''}">Odchod <b>${op.checkOutAt?new Date(op.checkOutAt).toLocaleTimeString('cs-CZ',{hour:'2-digit',minute:'2-digit'}):'čeká'}</b></span></div>${checkControls}${visitMedsHtml(o,op,plan,visitActive)}<div class="visit-checklist"><h4>Kontrolní seznam</h4>${tasks.length?tasks.map(t=>`<label><input type="checkbox" ${t.done?'checked':''} ${canEdit?'':'disabled'} onchange="toggleVisitTask(${o.oid},${t.id})"><span>${esc(t.text)}${t.doneBy?`<small>Splnil(a): ${esc(t.doneBy)}</small>`:''}</span></label>`).join(''):'<div class="empty">Zatím žádné úkoly.</div>'}${canEdit?`<form onsubmit="return addVisitTask(event,${o.oid})"><input class="inp" id="visitTask${o.oid}" maxlength="180" placeholder="Přidat úkol návštěvy"><button class="btn btn-ghost btn-sm">Přidat</button></form>`:''}</div><div class="visit-attachments"><h4>Přílohy k objednávce</h4>${atts.length?atts.map(a=>`<a href="${a.url}" target="_blank" rel="noopener">${esc(a.name)} <small>${esc(a.authorName||'')}</small></a>`).join(''):'<div class="empty">Zatím žádné přílohy.</div>'}${canEdit?`<button class="btn btn-ghost btn-sm" onclick="document.getElementById('visitFile${o.oid}').click()">Vložit přílohu</button><input id="visitFile${o.oid}" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden onchange="uploadVisitAttachment(this,${o.oid})">`:''}</div>${plan.emergencyName?`<div class="care-emergency"><b>Nouzový kontakt</b><span>${esc(plan.emergencyName)}${plan.emergencyRelation?' · '+esc(plan.emergencyRelation):''}</span><a href="tel:${esc(plan.emergencyPhone||'')}">${esc(plan.emergencyPhone||'')}</a></div>`:''}</section>`;
}
/* léky z plánu péče, které připadají na čas návštěvy (od začátku do konce) */
function orderTimeOf(o){const x=ORDERS.find(y=>Number(y.oid)===Number(o.oid))||CG_SCHEDULE.find(y=>Number(y.oid)===Number(o.oid))||{};return {time:x.time||'',hours:Number(x.hours||o.hours||0)};}
function medsDueForOrder(o,plan){
  const {time,hours}=orderTimeOf(o);if(!time)return [];
  const toH=t=>{const [h,m]=String(t).split(':').map(Number);return (h||0)+(m||0)/60;};const s=toH(time),e=s+hours;
  const out=[];(plan.meds||[]).forEach(m=>(m.times||[]).forEach(t=>{const h=toH(t);if(h>=s&&h<=e)out.push({med:m,time:t});}));
  return out.sort((a,b)=>a.time.localeCompare(b.time));
}
function visitMedsHtml(o,op,plan,visitActive){
  const due=medsDueForOrder(o,plan);if(!due.length)return'';
  const isCg=o.viewer==='caregiver';
  return `<div class="visit-meds"><h4>Léky během návštěvy</h4>${due.map(d=>{
    const log=(op.medsLog||[]).find(x=>Number(x.medId)===Number(d.med.id)&&x.time===d.time);
    const st=log?(log.status==='refused'?`<span class="vm-st vm-refused">Odmítl(a)</span>`:`<span class="vm-st vm-given">Podáno</span>`):`<span class="vm-st vm-wait">Čeká</span>`;
    const by=log?`<small>${esc(log.by||'')} · ${new Date(log.at).toLocaleTimeString('cs-CZ',{hour:'2-digit',minute:'2-digit'})}</small>`:'';
    const btns=isCg&&visitActive?`<span class="vm-btns"><button type="button" class="btn btn-gold btn-sm" onclick="markVisitMed(${o.oid},${d.med.id},'${d.time}','given')">Podáno</button><button type="button" class="btn btn-ghost btn-sm" onclick="markVisitMed(${o.oid},${d.med.id},'${d.time}','refused')">Odmítl(a)</button></span>`:'';
    return `<div class="vm-row"><span class="vm-time">${esc(d.time)}</span><span class="vm-name"><b>${esc(d.med.name)}</b>${d.med.dose?` · ${esc(d.med.dose)}`:''}${d.med.note?`<small>${esc(d.med.note)}</small>`:''}</span>${st}${by}${btns}</div>`;
  }).join('')}${!isCg?'<p class="vm-help">Když senior lék odmítne nebo pečující odejde bez potvrzení, dostanete upozornění.</p>':''}</div>`;
}
function markVisitMed(oid,medId,time,status){apiSync(api('/orders/'+oid+'/care-ops',{method:'POST',body:{action:'med',medId,time,status}}).then(r=>{syncCareOp(r);toast(status==='given'?'Podání léku zaznamenáno.':'Zaznamenáno: lék odmítnut. Rodina dostala upozornění.',status==='given'?'success':null);}));}
function syncCareOp(r){if(!r||!r.operation)return;const i=ORDER_CARE_OPS.findIndex(x=>Number(x.oid)===Number(r.operation.oid));if(i>=0)ORDER_CARE_OPS[i]=r.operation;else ORDER_CARE_OPS.push(r.operation);if(curOrder)renderOrderDetail();}
function generateVisitPin(oid){apiSync(api('/orders/'+oid+'/care-ops',{method:'POST',body:{action:'generate-pin'}}).then(r=>{CARE_VISIT_PINS[oid]=r.generatedPin;syncCareOp(r);toast('PIN návštěvy byl vytvořen. Sdělte ho pečující osobě při příchodu.','success');}));}
function visitCheck(oid,action){const pin=(document.getElementById('visitPin'+oid)||{}).value||'';apiSync(api('/orders/'+oid+'/care-ops',{method:'POST',body:{action,pin}}).then(r=>{syncCareOp(r);toast(action==='check-in'?'Příchod byl potvrzen.':'Odchod byl potvrzen.','success');}));}
function addVisitTask(event,oid){event.preventDefault();const el=document.getElementById('visitTask'+oid),text=(el.value||'').trim();if(!text)return false;apiSync(api('/orders/'+oid+'/care-ops',{method:'POST',body:{action:'add-task',text}}).then(r=>{syncCareOp(r);toast('Úkol byl přidán.','success');}));return false;}
function toggleVisitTask(oid,taskId){apiSync(api('/orders/'+oid+'/care-ops',{method:'POST',body:{action:'toggle-task',taskId}}).then(syncCareOp));}
function uploadVisitAttachment(input,oid){const file=input.files&&input.files[0];if(!file)return;if(file.size>2*1024*1024){toast('Soubor může mít nejvýše 2 MB.','declined');input.value='';return;}const reader=new FileReader();reader.onload=()=>apiSync(api('/orders/'+oid+'/care-ops',{method:'POST',body:{action:'attachment',name:file.name,type:file.type,data:reader.result}}).then(r=>{syncCareOp(r);toast('Příloha byla bezpečně uložena.','success');}));reader.onerror=()=>toast('Soubor se nepodařilo načíst.','declined');reader.readAsDataURL(file);}
/* ---------- DENÍK PÉČE (zápis z návštěvy + časová osa pro rodinu) ---------- */
const CJ_MOODS={good:{icon:moodSVG('good'),label:'Dobrá nálada'},ok:{icon:moodSVG('ok'),label:'Běžná nálada'},bad:{icon:moodSVG('bad'),label:'Horší nálada'}};
const CJ_LEVELS={all:'vše',part:'část',none:'nic'};
const CJ_MEDS={given:'Léky podány',missed:'Léky nepodány',none:'Bez léků'};
const CJ_ACTIVITIES={hygiena:'Hygiena',jidlo:'Příprava jídla',prochazka:'Procházka',cviceni:'Cvičení',spolecnost:'Společnost a rozhovor',domacnost:'Domácnost',nakup:'Nákup',lekar:'Doprovod k lékaři',odpocinek:'Odpočinek'};
let cjPhotoData=null,cjRemovePhoto=false,cjMonth='';
function careJournalFor(oid){return CARE_JOURNAL.find(e=>Number(e.oid)===Number(oid))||null;}
/* pečovatelka: návštěvy za posledních 30 dní, které už proběhly a nemají zápis */
function cgMissingJournals(){
  const today=todayISO(),from=new Date(Date.now()-30*864e5).toISOString().slice(0,10);
  return (CG_SCHEDULE||[]).filter(j=>{if(!j.oid||!j.date||j.date>today||j.date<from||careJournalFor(j.oid))return false;const o=ORDERS.find(x=>x.oid===j.oid);return !o||['confirmed','done'].includes(o.status);}).sort((a,b)=>b.date.localeCompare(a.date));
}
function renderCgJournalNotice(){
  const el=document.getElementById('cgJournalNotice');if(!el)return;const miss=cgMissingJournals();
  if(!miss.length){el.innerHTML='';return;}
  const n=miss.length,word=n===1?'nevyplněný zápis':(n<5?'nevyplněné zápisy':'nevyplněných zápisů');
  el.innerHTML=`<div class="verify-banner wait cj-notice"><span class="vb-ic" aria-hidden="true" style="color:var(--gold)">${noteSVG(26)}</span><div class="vb-t"><b>Máte ${n} ${word} z návštěv</b><span>Rodina čeká, jak návštěva proběhla. Vyplnění zabere minutu.</span><div class="cj-notice-list">${miss.slice(0,3).map(j=>`<button class="btn btn-ghost btn-sm" onclick="openOrderDetailByOid(${j.oid})">${fmtDate(j.date)} · ${esc(j.fam||'')}</button>`).join('')}</div></div></div>`;
}
/* rodina: poslední zápis na přehledu */
function renderFamJournalPreview(){
  const el=document.getElementById('famJournalPreview');if(!el)return;
  const last=CARE_JOURNAL.map(e=>({e,o:ORDERS.find(o=>Number(o.oid)===Number(e.oid))})).filter(x=>x.o).sort((a,b)=>String(b.o.date+(b.o.time||'')).localeCompare(String(a.o.date+(a.o.time||''))))[0];
  if(!last){el.innerHTML='<div class="empty">Po první návštěvě sem pečující zapíše, jak se váš blízký měl.</div>';return;}
  const {e,o}=last,m=CJ_MOODS[e.mood]||CJ_MOODS.ok,acts=(e.activities||[]).slice(0,3).map(a=>CJ_ACTIVITIES[a]||a).join(', ');
  el.innerHTML=`<div class="order cj-preview" role="button" tabindex="0" onclick="go('care-journal')" onkeydown="if(event.key==='Enter')go('care-journal')"><span class="cj-mood">${m.icon}</span><div class="od"><b>${fmtDate(o.date)} · ${m.label}</b><div class="det">${esc(e.authorName||'')}${acts?' · '+esc(acts):''}${e.meds==='missed'?' · <span class="cj-meds-missed">léky nepodány</span>':''}</div>${e.message?`<div class="det cj-preview-msg">${esc(e.message.length>140?e.message.slice(0,140)+'…':e.message)}</div>`:''}</div></div>`;
}
function cjEntrySummaryHtml(e){
  const m=CJ_MOODS[e.mood]||CJ_MOODS.ok,acts=(e.activities||[]).map(a=>`<span class="cj-chip">${esc(CJ_ACTIVITIES[a]||a)}</span>`).join('');
  const facts=[e.food?`<span><b>Jídlo:</b> ${CJ_LEVELS[e.food]}</span>`:'',e.drink?`<span><b>Pití:</b> ${CJ_LEVELS[e.drink]}</span>`:'',e.meds?`<span class="cj-meds-${e.meds}"><b>${CJ_MEDS[e.meds]}</b>${e.medsNote?' · '+esc(e.medsNote):''}</span>`:''].filter(Boolean).join('');
  return `<div class="cj-entry-head"><span class="cj-mood cj-mood-${e.mood}" title="${m.label}">${m.icon}</span><div><b>${m.label}</b><small>${esc(e.authorName||'')} · ${new Date(e.updatedAt||e.createdAt).toLocaleString('cs-CZ',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'})}</small></div></div>
    ${facts?`<div class="cj-facts">${facts}</div>`:''}${acts?`<div class="cj-chips">${acts}</div>`:''}
    ${e.message?`<p class="cj-message">${esc(e.message)}</p>`:''}
    ${e.photoUrl?`<a href="${esc(e.photoUrl)}" target="_blank" rel="noopener" class="cj-photo"><img src="${esc(e.photoUrl)}" alt="Fotka z návštěvy" loading="lazy"></a>`:''}`;
}
function cjRadioGroup(name,opts,val){return `<div class="cj-seg" role="radiogroup">${Object.entries(opts).map(([k,l])=>`<label><input type="radio" name="${name}" value="${k}" ${val===k?'checked':''}><span>${l}</span></label>`).join('')}</div>`;}
function careJournalHtml(o){
  if(!o.oid||!['confirmed','done'].includes(o.status))return'';
  const e=careJournalFor(o.oid),isCg=o.viewer==='caregiver';
  if(!e&&!isCg)return `<section class="care-journal"><div class="care-notes-head"><div><h3>Zápis z návštěvy</h3><p>Po návštěvě sem pečující zapíše, jak se senior měl, co jedl a co spolu dělali.</p></div></div><div class="empty">Zápis zatím nebyl vyplněn.</div></section><div class="pdiv"></div>`;
  const form=isCg?`<details class="cj-form-wrap" ${e?'':'open'}><summary class="btn btn-ghost btn-sm">${e?'Upravit zápis':'Vyplnit zápis z návštěvy'}</summary>
    <form class="cj-form" onsubmit="return submitCareJournal(event,${o.oid})">
      <label class="cj-label">Jak se senior cítil? *</label>
      <div class="cj-seg cj-seg-mood" role="radiogroup">${Object.entries(CJ_MOODS).map(([k,m])=>`<label><input type="radio" name="cjMood" value="${k}" ${e&&e.mood===k?'checked':''} required><span>${m.icon} ${m.label}</span></label>`).join('')}</div>
      <div class="cj-row"><div><label class="cj-label">Snědl(a)</label>${cjRadioGroup('cjFood',CJ_LEVELS,e&&e.food)}</div><div><label class="cj-label">Vypil(a)</label>${cjRadioGroup('cjDrink',CJ_LEVELS,e&&e.drink)}</div></div>
      <label class="cj-label">Co jste spolu dělali</label>
      <div class="cj-acts">${Object.entries(CJ_ACTIVITIES).map(([k,l])=>`<label><input type="checkbox" name="cjAct" value="${k}" ${e&&(e.activities||[]).includes(k)?'checked':''}><span>${l}</span></label>`).join('')}</div>
      <label class="cj-label">Léky</label>${cjRadioGroup('cjMeds',CJ_MEDS,e&&e.meds)}
      <input class="inp" id="cjMedsNote" maxlength="300" placeholder="Poznámka k lékům (nepovinné)" value="${esc(e&&e.medsNote||'')}">
      <label class="cj-label" for="cjMessage">Vzkaz pro rodinu</label>
      <textarea class="inp" id="cjMessage" maxlength="1500" rows="3" placeholder="Jak návštěva proběhla, co je potřeba dokoupit… Neuvádějte citlivé diagnózy.">${esc(e&&e.message||'')}</textarea>
      <label class="cj-label">Fotka (nepovinné)</label>
      <div class="cj-photo-row"><input type="file" id="cjPhoto" accept="image/jpeg,image/png,image/webp" onchange="cjPickPhoto(this)">${e&&e.photoUrl?`<label class="cj-remove"><input type="checkbox" id="cjRemovePhoto" onchange="cjRemovePhoto=this.checked"> Odebrat stávající fotku</label>`:''}</div>
      <small class="cj-hint">Fotku pořizujte jen se souhlasem seniora a bez citlivých detailů.</small>
      <div><button class="btn btn-gold" type="submit" id="cjSubmit">${e?'Uložit změny':'Uložit zápis'}</button></div>
    </form></details>`:'';
  return `<section class="care-journal"><div class="care-notes-head"><div><h3>Zápis z návštěvy</h3><p>${isCg?'Krátký zápis uvidí rodina i přizvaní členové sdílené péče. Rodina dostane upozornění.':'Zápis vyplnila pečující osoba po návštěvě.'}</p></div></div>${e?`<div class="cj-entry">${cjEntrySummaryHtml(e)}</div>`:''}${form}</section><div class="pdiv"></div>`;
}
/* fotku zmenšíme v prohlížeči (max 1600 px, JPEG) — šetří data i místo v databázi */
function cjPickPhoto(input){
  cjPhotoData=null;const file=input.files&&input.files[0];if(!file)return;
  if(!/^image\/(jpeg|png|webp)$/.test(file.type)){toast('Použijte fotku JPG, PNG nebo WebP.','declined');input.value='';return;}
  const reader=new FileReader();
  reader.onload=()=>{const img=new Image();img.onload=()=>{const max=1600,sc=Math.min(1,max/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*sc);c.height=Math.round(img.height*sc);c.getContext('2d').drawImage(img,0,0,c.width,c.height);cjPhotoData=c.toDataURL('image/jpeg',0.82);};img.onerror=()=>{toast('Fotku se nepodařilo načíst.','declined');input.value='';};img.src=reader.result;};
  reader.onerror=()=>toast('Fotku se nepodařilo načíst.','declined');reader.readAsDataURL(file);
}
function submitCareJournal(event,oid){
  event.preventDefault();const f=event.target,val=n=>{const el=f.querySelector(`input[name="${n}"]:checked`);return el?el.value:'';};
  const body={mood:val('cjMood'),food:val('cjFood'),drink:val('cjDrink'),meds:val('cjMeds'),activities:[...f.querySelectorAll('input[name="cjAct"]:checked')].map(x=>x.value),medsNote:(document.getElementById('cjMedsNote').value||'').trim(),message:(document.getElementById('cjMessage').value||'').trim()};
  if(!body.mood){toast('Vyberte, jak se senior cítil.','declined');return false;}
  if(cjPhotoData)body.photo=cjPhotoData;else if(cjRemovePhoto)body.removePhoto=true;
  const btn=document.getElementById('cjSubmit');if(btn)btn.disabled=true;
  Promise.resolve(apiSync(api('/orders/'+oid+'/care-journal',{method:'POST',body}).then(r=>{
    if(r&&r.entry){const i=CARE_JOURNAL.findIndex(x=>Number(x.oid)===Number(oid));if(i>=0)CARE_JOURNAL[i]=r.entry;else CARE_JOURNAL.push(r.entry);}
    cjPhotoData=null;cjRemovePhoto=false;renderOrderDetail();renderCgJournalNotice();toast('Zápis z návštěvy byl uložen. Rodina dostala upozornění.','success');
  }))).finally(()=>{if(btn)btn.disabled=false;});
  return false;
}
function renderCareJournal(){
  const root=document.getElementById('careJournalBody');if(!root)return;
  const rows=CARE_JOURNAL.map(e=>({e,o:ORDERS.find(o=>Number(o.oid)===Number(e.oid))})).filter(x=>x.o).sort((a,b)=>String(b.o.date+(b.o.time||'')).localeCompare(String(a.o.date+(a.o.time||''))));
  const months=[...new Set(rows.map(x=>x.o.date.slice(0,7)))];
  if(cjMonth&&!months.includes(cjMonth))cjMonth='';
  const sel=document.getElementById('cjMonthSel');
  if(sel)sel.innerHTML=`<option value="">Všechny měsíce</option>`+months.map(m=>{const [y,mo]=m.split('-');return `<option value="${m}" ${m===cjMonth?'selected':''}>${new Date(Number(y),Number(mo)-1,1).toLocaleDateString('cs-CZ',{month:'long',year:'numeric'})}</option>`;}).join('');
  const shown=cjMonth?rows.filter(x=>x.o.date.startsWith(cjMonth)):rows;
  const sumEl=document.getElementById('careJournalSummary');
  if(sumEl){
    const cnt={good:0,ok:0,bad:0};shown.forEach(x=>cnt[x.e.mood]=(cnt[x.e.mood]||0)+1);
    const missed=shown.filter(x=>x.e.meds==='missed').length,strip=shown.slice(0,30).reverse().map(x=>`<span class="cj-mood-dot cj-mood-${x.e.mood}" title="${fmtDate(x.o.date)} · ${CJ_MOODS[x.e.mood].label}">${CJ_MOODS[x.e.mood].icon}</span>`).join('');
    sumEl.innerHTML=shown.length?`<div class="care-month-summary"><div><span>Zápisů</span><b>${shown.length}</b></div><div><span>${CJ_MOODS.good.icon} Dobrá nálada</span><b>${cnt.good}</b></div><div><span>${CJ_MOODS.bad.icon} Horší nálada</span><b>${cnt.bad}</b></div><div><span>Nepodané léky</span><b>${missed}</b></div></div>${strip?`<div class="cj-mood-strip" aria-label="Nálada v čase (od nejstarší)">${strip}</div>`:''}`:'';
  }
  root.innerHTML=shown.length?shown.map(({e,o})=>{const c=cg(o.cid)||{};return `<article class="cj-card"><div class="cj-card-meta"><div><b>${fmtDate(o.date)}</b><span>${esc(sNames(o.service))} · ${esc(c.name||e.authorName||'')}</span></div><button class="btn btn-ghost btn-sm" onclick="openFamilyOrder(${o.oid})">Detail návštěvy</button></div>${cjEntrySummaryHtml(e)}</article>`;}).join(''):`<div class="empty">${rows.length?'V tomto měsíci není žádný zápis.':'Zatím tu nejsou žádné zápisy. Pečující je vyplní po každé návštěvě a vy dostanete upozornění.'}</div>`;
}
async function findReplacement(oid){const o=ORDERS.find(x=>x.oid===oid);if(!o)return;activeFilter=String(o.service||'').split(',')[0]||'';CARE_MATCH_SCORES={};CAREGIVERS.filter(c=>c.id!==o.cid&&c.verified&&!c.suspended&&hasPerm(c,'publishServices')).forEach(c=>{let score=55+(c.services.includes(activeFilter)?25:0)+Math.round(c.rating*3);CARE_MATCH_SCORES[c.id]=Math.min(99,score);});go('search');renderFilters();const on=document.getElementById('availFilterOn');if(on){on.checked=true;document.getElementById('availFilterRow').hidden=false;document.getElementById('availDate').value=o.date;document.getElementById('availTime').value=o.time;document.getElementById('availHours').value=String(o.hours);await applyAvailabilityFilter();}else renderCare();toast('Zobrazujeme dostupné náhradní pečující pro původní termín.','success');}
function renderOrderDetail(){
  const o=curOrder;if(!o)return;
  document.getElementById('odBack').setAttribute('onclick',`go('${o.back}')`);
  document.getElementById('odBackLabel').textContent=o.backLabel;
  const st=ORDER_STATUS[o.status];
  const declined=(o.status==='declined'||o.status==='cancelled');
  const doneCount={pending:1,confirmed:2,done:4,declined:1,cancelled:1}[o.status];
  const steps=[
    {b:'Objednávka vytvořena',s:'Odesláno'},
    {b:'Potvrzeno pečující osobou',s:o.cpName},
    {b:'Probíhá péče',s:o.dateLabel},
    {b:'Dokončeno',s:'Připraveno k hodnocení'}
  ];
  const chk='<svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="m5 12 5 5 9-11" stroke="#0A5A34" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  let tl=steps.map((step,idx)=>{
    let cls=idx<doneCount?'done':(idx===doneCount&&!declined&&o.status!=='done'?'active':'');
    return `<div class="tl-step ${cls}"><div class="tl-dot">${chk}</div><div class="tl-tx"><b>${step.b}</b><span>${step.s}</span></div></div>`;
  }).join('');
  if(declined)tl+=`<div class="tl-step active" style="padding-top:6px"><div class="tl-dot" style="border-color:#B23A2E;background:#FBF3F1"></div><div class="tl-tx"><b style="color:#B23A2E">${st.label}</b><span>Objednávka neproběhne</span></div></div>`;
  let action;
  if(o.viewer==='caregiver'){
    if(declined){
      action=`<button class="btn btn-accept btn-block" style="margin-top:10px" onclick="restoreAndAcceptOrder(${o.oid})">Obnovit a přijmout</button>`;
    }else if(o.status==='done'){
      action=o.ratedFamily
        ?`<button class="btn btn-ghost btn-block" style="margin-top:10px" disabled>Hodnocení odesláno ${checkSVG(13)}</button>`
        :(o.oid?`<button class="btn btn-navy btn-block" style="margin-top:10px" onclick="openFamilyRating(${o.oid},${jsq(o.cpName)})">Ohodnotit rodinu</button>`:'');
    }else{
      action=o.oid
        ?`<button class="btn btn-navy btn-block" style="margin-top:10px" onclick="completeOrderAsCaregiver(${o.oid})">Označit jako dokončené</button>
          <button class="btn btn-decline btn-block" style="margin-top:10px" onclick="declineConfirmedOrder(${o.oid})">Odmítnout službu</button>`
        :'';
    }
  }
  else if(o.shared){
    action='<div class="shared-order-note">Sdílený náhled · změny objednávky provádí její vlastník.</div>';
  }else if(o.status==='done'){
    action=(o.rated
      ?`<button class="btn btn-ghost btn-block" style="margin-top:10px" disabled>Hodnocení odesláno ${checkSVG(13)}</button>`
      :`<button class="btn btn-navy btn-block" style="margin-top:10px" onclick="openRating(${o.cid},${o.oid})">Ohodnotit péči</button>`)
      +`<button class="btn btn-ghost btn-block" style="margin-top:10px" onclick="rebookOrder(${o.oid},false)">Objednat znovu</button><button class="btn btn-ghost btn-block" style="margin-top:10px" onclick="rebookOrder(${o.oid},true)">Nastavit pravidelnou péči</button>`;
  }else if(declined){
    action=`<button class="btn btn-gold btn-block" style="margin-top:10px" onclick="findReplacement(${o.oid})">Najít náhradu</button><button class="btn btn-ghost btn-block" style="margin-top:10px" onclick="rebookOrder(${o.oid},false)">Objednat znovu</button>`;
  }else if(o.status==='confirmed'){
    action=`<button class="btn btn-navy btn-block" style="margin-top:10px" onclick="markOrderDone(${o.oid})">Označit jako dokončené</button>
      <button class="btn btn-ghost btn-block" style="margin-top:10px" onclick="cancelOrder(${o.oid})">Zrušit objednávku</button>`;
  }else{
    action=`<button class="btn btn-ghost btn-block" style="margin-top:10px" onclick="cancelOrder(${o.oid})">Zrušit objednávku</button>`;
  }
  document.getElementById('orderDetailGrid').innerHTML=`
    <div class="pcard">
      <div class="phead" style="margin-bottom:18px">
        ${avaHtml(esc(o.cpInit),o.cpPhoto)}
        <div>
          <h1 style="font-size:24px">${esc(o.title)}</h1>
          <div class="pmeta"><span style="color:var(--muted);font-size:14px">${esc(o.cpRole)}: <b style="color:var(--navy-900)">${esc(o.cpName)}</b></span></div>
          <div style="margin-top:10px;display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span class="status ${st.cls}">${st.label}</span>${o.viewer==='family'?`<button class="btn btn-ghost btn-sm" onclick="openProfile(${o.cid})">Zobrazit profil</button>`:(o.viewer==='caregiver'&&o.cpPublicId?`<button class="btn btn-ghost btn-sm" onclick="openProfileByToken(${jsq(o.cpPublicId)})">Zobrazit profil</button>`:'')}</div>
        </div>
      </div>
      <div class="pdiv"></div>
      <h3>Údaje objednávky</h3>
      <div class="od-info">
        <div class="r"><span class="l">Datum</span><span class="v">${o.dateLabel}</span></div>
        <div class="r"><span class="l">Čas</span><span class="v">${o.timeLabel}</span></div>
        <div class="r"><span class="l">Délka péče</span><span class="v">${o.hours} hodin</span></div>
        <div class="r"><span class="l">Adresa</span><span class="v">${esc(o.addr)}</span></div>
        ${o.note?`<div class="r"><span class="l">Poznámka</span><span class="v">${esc(o.note)}</span></div>`:''}
      </div>
      ${(()=>{const p=carePlanForOrder(o);return p.client?`<div class="pdiv"></div><section class="order-care-plan"><h3>Plán péče · ${esc(p.client)}</h3>${p.routine?`<p><b>Denní režim:</b> ${esc(p.routine)}</p>`:''}${p.needs?`<p><b>Důležité pokyny:</b> ${esc(p.needs)}</p>`:''}${p.limits?`<p><b>Omezení:</b> ${esc(p.limits)}</p>`:''}</section>`:'';})()}
      <div class="pdiv"></div>
      <h3>Průběh objednávky</h3>
      <div class="timeline">${tl}</div>
      <div class="pdiv"></div>
      ${careJournalHtml(o)}${careNotesHtml(o)}
      <div class="pdiv"></div>
      ${visitManagementHtml(o)}
    </div>
    <div class="pcard book-aside">
      <h3 style="margin-bottom:14px">Souhrn</h3>
      <div class="row" style="display:flex;justify-content:space-between;padding:10px 0;font-size:14.5px"><span style="color:var(--muted)">Sazba</span><span style="font-weight:600;color:var(--navy-900)">${o.rate||Math.round(o.price/o.hours)} Kč / hod</span></div>
      <div class="row" style="display:flex;justify-content:space-between;padding:10px 0;font-size:14.5px"><span style="color:var(--muted)">Délka</span><span style="font-weight:600;color:var(--navy-900)">${o.hours} h</span></div>
      ${o.transport>0?`<div class="row" style="display:flex;justify-content:space-between;padding:10px 0;font-size:14.5px"><span style="color:var(--muted)">Doprava</span><span style="font-weight:600;color:var(--navy-900)">${o.transport.toLocaleString('cs-CZ')} Kč (${o.km} km)</span></div>`:''}
      <div class="total-row"><span class="l" style="color:var(--muted)">Celkem</span><span class="big">${o.price.toLocaleString('cs-CZ')} Kč</span></div>
      <button class="btn btn-gold btn-block" style="margin-top:18px" onclick="openChat(${o.viewer==='family'?o.cid:'null'},${jsq(o.cpName)},${jsq(o.cpInit)},${jsq(o.cpChatRole)})">Napsat zprávu</button>
      ${o.oid?`<button class="btn btn-ghost btn-block" style="margin-top:10px" onclick="window.open('/api/orders/${o.oid}/receipt','_blank')">Stáhnout doklad</button>`:''}
      ${action}
    </div>`;
}

/* ---------- RATING (4 kritéria) ---------- */
const RATE_CRITERIA=[
  {k:'dochvilnost',l:'Dochvilnost'},
  {k:'komunikace',l:'Komunikace'},
  {k:'pece',l:'Péče'},
  {k:'doporuceni',l:'Doporučení'}
];
let ratingTarget={cid:null,oid:null,scores:{dochvilnost:5,komunikace:5,pece:5,doporuceni:5}};
function openRating(cid,oid){
  ratingTarget={cid,oid,scores:{dochvilnost:5,komunikace:5,pece:5,doporuceni:5}};
  document.getElementById('ratingTitle').textContent='Ohodnotit: '+cg(cid).name;
  document.getElementById('ratingText').value='';
  renderStars();
  document.getElementById('ratingModal').classList.add('open');
  document.body.style.overflow='hidden';
}
function closeRating(){
  const m=document.getElementById('ratingModal');
  if(m&&m.classList.contains('open')){m.classList.remove('open');document.body.style.overflow='';}
}
/* ---------- HODNOCENÍ RODINY (pečovatelka → rodina, jedno celkové skóre) ---------- */
let familyRatingTarget={oid:null,stars:5};
function openFamilyRating(oid,famName){
  familyRatingTarget={oid,stars:5};
  document.getElementById('familyRatingTitle').textContent='Ohodnotit: '+famName;
  document.getElementById('familyRatingText').value='';
  renderFamilyStars();
  document.getElementById('familyRatingModal').classList.add('open');
  document.body.style.overflow='hidden';
}
function closeFamilyRating(){
  const m=document.getElementById('familyRatingModal');
  if(m&&m.classList.contains('open')){m.classList.remove('open');document.body.style.overflow='';}
}
function setFamilyStars(n){familyRatingTarget.stars=n;renderFamilyStars();}
function renderFamilyStars(){
  document.getElementById('familyRatingStars').innerHTML=
    `<div class="rate-row" style="border-bottom:none;padding:0">
      <span class="rr-stars" role="group" aria-label="Hodnocení">${[1,2,3,4,5].map(n=>
        `<button type="button" class="${n<=familyRatingTarget.stars?'on':''}" aria-label="${n} z 5" onclick="setFamilyStars(${n})">${starFillSVG(22)}</button>`).join('')}</span>
    </div>`;
}
function submitFamilyRating(){
  const {oid,stars}=familyRatingTarget;
  const text=document.getElementById('familyRatingText').value.trim()||'Bezproblémová spolupráce.';
  closeFamilyRating();
  apiSync(api('/family-reviews',{method:'POST',body:{oid,stars,text}}).then(()=>{
    const o=ORDERS.find(x=>x.oid===oid);if(o)o.ratedFamily=true;
    if(curOrder&&curOrder.oid===oid){curOrder.ratedFamily=true;renderOrderDetail();}
    toast('Hodnocení rodiny bylo odesláno.','success');
  }));
}
/* ---------- POTVRZOVACÍ MODAL ---------- */
let confirmCb=null;
function askConfirm(o){
  o=o||{};
  const m=document.getElementById('confirmModal');
  if(m&&m.parentElement)m.parentElement.appendChild(m);
  if(m)m.style.zIndex='2000';
  document.getElementById('confirmTitle').textContent=o.title||'Opravdu pokračovat?';
  document.getElementById('confirmMsg').textContent=o.message||'';
  const icEl=document.getElementById('confirmIcon');
  icEl.style.color=o.danger?'#C0473B':'#C9A233';
  icEl.innerHTML=o.icon||warnSVG();
  const ok=document.getElementById('confirmOkBtn');
  ok.textContent=o.confirmLabel||'Potvrdit';
  ok.className='btn '+(o.danger?'btn-decline':'btn-gold');
  // volitelné textové pole (např. důvod zamítnutí)
  const wrap=document.getElementById('confirmInputWrap');
  const inp=document.getElementById('confirmInput');
  if(o.input){
    document.getElementById('confirmInputLabel').textContent=o.input.label||'';
    inp.value=o.input.value||'';
    inp.placeholder=o.input.placeholder||'';
    wrap.style.display='';
  }else{wrap.style.display='none';inp.value='';}
  confirmCb=typeof o.onConfirm==='function'?o.onConfirm:null;
  m.classList.add('open');document.body.style.overflow='hidden';
  setTimeout(()=>{(o.input?inp:ok).focus();},60);
}
function closeConfirm(){
  const m=document.getElementById('confirmModal');
  if(m&&m.classList.contains('open')){
    m.classList.remove('open');
    document.body.style.overflow=document.querySelector('.modal.open')?'hidden':'';
  }
  confirmCb=null;
}
function confirmProceed(){
  const cb=confirmCb;
  const val=document.getElementById('confirmInput').value;
  closeConfirm();
  if(cb)cb(val);
}
function setStars(crit,n){ratingTarget.scores[crit]=n;renderStars();}
function renderStars(){
  document.getElementById('ratingCriteria').innerHTML=RATE_CRITERIA.map(c=>`
    <div class="rate-row">
      <span class="rr-l">${c.l}</span>
      <span class="rr-stars" role="group" aria-label="${c.l}">${[1,2,3,4,5].map(n=>
        `<button type="button" class="${n<=ratingTarget.scores[c.k]?'on':''}" aria-label="${n} z 5" onclick="setStars('${c.k}',${n})">${starFillSVG(22)}</button>`).join('')}</span>
    </div>`).join('');
}
function submitRating(){
  const {cid,oid,scores}=ratingTarget;
  const vals=RATE_CRITERIA.map(c=>scores[c.k]);
  const stars=Math.round(vals.reduce((a,b)=>a+b,0)/vals.length);
  const text=document.getElementById('ratingText').value.trim()||'Spokojenost s péčí.';
  const name=auth.loggedIn?auth.name:'Vy';
  (cgReviews[cid]=cgReviews[cid]||[]).unshift({init:initials(name),name,stars,text,scores:{...scores}});
  const o=ORDERS.find(x=>x.oid===oid);if(o)o.rated=true;
  if(curOrder&&curOrder.oid===oid)curOrder.rated=true;
  apiSync(api('/reviews',{method:'POST',body:{caregiverId:cid,oid,init:initials(name),name,stars,text}}).catch(e=>{
    if(o)o.rated=false;if(curOrder&&curOrder.oid===oid)curOrder.rated=false;
    (cgReviews[cid]||[]).shift();
    toastApiError(e,'Recenzi se nepodařilo odeslat.');
  }));
  closeRating();
  toast('Děkujeme za vaše hodnocení!','success');
  if(document.getElementById('view-order-detail')&&document.getElementById('view-order-detail').classList.contains('active'))renderOrderDetail();
}

/* ---------- CHAT ---------- */
let CONVERSATIONS=[];
function chatUnread(){return CONVERSATIONS.reduce((s,c)=>s+(c.unread||0),0);}
let activeChat=null,chatSeq=0,chatTmpSeq=-2;
let chatReplyTarget=null; // {cid,mid,me,snippet}
let forwardMsgId=null;
/* ---- HROMADNÉ ZPRÁVY OD SPRÁVCE (broadcast) ---- */
let BROADCASTS=[]; // {id,audience:'all'|'caregivers'|'families'|'specific',emails:[],text,date,t}
let bcSeq=0;
let bcSeen=[]; // id broadcastů, které už příjemce viděl
function broadcastsFor(){
  if(!auth.loggedIn||auth.role==='admin')return [];
  return BROADCASTS.filter(b=>b.audience==='all'
    ||(b.audience==='caregivers'&&auth.role==='caregiver')
    ||(b.audience==='families'&&auth.role==='family')
    ||(b.audience==='specific'&&(b.emails||[]).includes(auth.email)));
}
/* konverzace „ZENVORIA Podpora" (id -1) — přestaví se podle příjemce, jen ke čtení */
function ensureBroadcastConvo(){
  let c=CONVERSATIONS.find(x=>x.id===-1);
  const list=broadcastsFor();
  if(!auth.loggedIn||auth.role==='admin'||!list.length){
    if(c)CONVERSATIONS=CONVERSATIONS.filter(x=>x.id!==-1);return;
  }
  if(!c){c={id:-1,name:'ZENVORIA Podpora',init:'ZV',role:'admin',readonly:true};CONVERSATIONS.unshift(c);}
  c.msgs=list.map(b=>({me:false,text:b.text,t:b.t}));
  c.readonly=true;
  c.unread=(activeChat===-1)?0:list.filter(b=>!bcSeen.includes(b.id)).length;
}
function chatNow(){return new Date().toLocaleTimeString('cs-CZ',{hour:'2-digit',minute:'2-digit'});}
/* --- reálný oboustranný chat: data ze serveru --- */
let chatPollTimer=null;
function convClient(cv){
  return {id:cv.id,name:cv.name,init:cv.init||initials(cv.name||''),photo:cv.photo||null,
    role:cv.role||'caregiver',profileToken:cv.profileToken||null,msgs:cv.msgs||[],last:cv.last||'',unread:cv.unread||0,lastAt:cv.lastAt||null,
    blockedByMe:!!cv.blockedByMe,blockedByOther:!!cv.blockedByOther};
}
function upsertConversation(cv){
  let c=CONVERSATIONS.find(x=>x.id===cv.id);
  if(c){c.name=cv.name;c.init=cv.init||c.init;c.photo=cv.photo||c.photo;c.role=cv.role||c.role;
    if(cv.profileToken)c.profileToken=cv.profileToken;
    c.last=cv.last!=null?cv.last:c.last;c.unread=cv.unread||0;c.lastAt=cv.lastAt||c.lastAt;if(cv.msgs)c.msgs=cv.msgs;
    c.blockedByMe=!!cv.blockedByMe;c.blockedByOther=!!cv.blockedByOther;}
  else{CONVERSATIONS.unshift(convClient(cv));}
  return CONVERSATIONS.find(x=>x.id===cv.id);
}
/* klik na avatar v seznamu → veřejný profil protistrany */
function openConvProfile(c){
  if(!c||c.id<=0)return;
  if(c.profileToken){openProfileByToken(c.profileToken);return;}
  if(c.role==='caregiver'){const cg=CAREGIVERS.find(x=>x.name===c.name);if(cg){openProfile(cg.id);return;}}
  toast('Profil není k dispozici.','declined');
}
async function loadConversations(){
  if(!auth.loggedIn)return;
  let list;
  try{const r=await api('/conversations');list=r.conversations||[];}catch(e){return;}
  const keep={};list.forEach(cv=>keep[cv.id]=cv);
  // ponech broadcast pseudo (id<=0) a jen existující reálné konverzace
  CONVERSATIONS=CONVERSATIONS.filter(c=>c.id<=0||keep[c.id]);
  list.forEach(cv=>upsertConversation(cv));
  CONVERSATIONS.sort(sortConvs);
  try{ensureBroadcastConvo();}catch(e){}
  try{updateAuthUI();}catch(e){}
}
async function loadMessages(id){
  if(!(id>0))return;
  const c=CONVERSATIONS.find(x=>x.id===id);if(!c)return;
  try{const r=await api('/conversations/'+id+'/messages');c.msgs=r.messages||[];c.unread=0;}catch(e){}
}
function chatSignature(){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);
  const last=c&&c.msgs.length?c.msgs[c.msgs.length-1]:null;
  const msgSig=c?(c.msgs.length+':'+(last&&last.id||0)):'0';
  return CONVERSATIONS.map(x=>x.id+'/'+(x.unread||0)+'/'+(x.last||'')).join('|')+'#'+activeChat+'#'+msgSig;
}
async function enterChat(){
  renderChat();
  const inp=document.getElementById('chatInput');
  if(inp&&!inp.dataset.typingBound){inp.dataset.typingBound='1';inp.addEventListener('input',onChatTypingInput);}
  try{await loadConversations();}catch(e){}
  if(activeChat==null||!CONVERSATIONS.find(c=>c.id===activeChat))activeChat=CONVERSATIONS[0]&&CONVERSATIONS[0].id;
  if(activeChat>0){try{await loadMessages(activeChat);}catch(e){}}
  renderChat();
  startChatPolling();
}
/* pojistka: pokud vypadne SSE, dober zprávy pollingem (delší interval) */
function startChatPolling(){
  if(chatPollTimer)clearInterval(chatPollTimer);
  chatPollTimer=setInterval(async()=>{
    if(activeView()!=='chat'){clearInterval(chatPollTimer);chatPollTimer=null;return;}
    const before=chatSignature();
    await loadConversations();
    if(activeChat>0)await loadMessages(activeChat);
    if(chatSignature()!==before)renderChat();
  },15000);
}
/* ---------- MALÝ NÁHLED KONVERZACÍ pod obálkou v hlavičce — než klikneš na konkrétní chat, nikam nenaviguje ---------- */
function toggleMsgPreview(){
  const existing=document.getElementById('msgPreviewList');
  if(existing){existing.remove();return;}
  const wrap=document.getElementById('msgBtnWrap');
  if(!wrap)return;
  const panel=document.createElement('div');
  panel.className='msg-preview-list';
  panel.id='msgPreviewList';
  const items=CONVERSATIONS.filter(c=>c.id!==-1||broadcastsFor().length);
  panel.innerHTML=items.length?items.map(c=>{
    const last=c.msgs[c.msgs.length-1];
    const preview=last?esc((last.me?'Vy: ':'')+(last.text||(last.image?'Obrázek':''))):'Nová konverzace';
    return `<button type="button" class="msg-preview-item" data-cid="${c.id}">
      <span class="msg-preview-ava">${convoPhoto(c)?`<img src="${esc(convoPhoto(c))}" alt="">`:esc(c.init||'')}</span>
      <span class="msg-preview-ci"><b>${esc(c.name)}</b><span>${preview}</span></span>
      ${c.unread>0?`<span class="msg-preview-unread">${c.unread>9?'9+':c.unread}</span>`:''}
    </button>`;
  }).join(''):`<div class="msg-preview-empty">Zatím žádné konverzace.</div>`;
  panel.querySelectorAll('.msg-preview-item').forEach(el=>{
    el.addEventListener('click',()=>{
      const id=Number(el.dataset.cid);
      panel.remove();
      openChatFromPreview(id);
    });
  });
  wrap.appendChild(panel);
  setTimeout(()=>document.addEventListener('mousedown',closeMsgPreviewOnce),0);
}
function closeMsgPreviewOnce(e){
  const panel=document.getElementById('msgPreviewList');
  if(!panel)return;
  if(!panel.contains(e.target)&&e.target.id!=='msgBtn'&&!e.target.closest('#msgBtn')){
    panel.remove();
    document.removeEventListener('mousedown',closeMsgPreviewOnce);
  }
}
async function openChatFromPreview(id){
  activeChat=id;
  await go('chat');
  if(id>0)await loadMessages(id);
  renderChat();
}
/* ---------- OZNÁMENÍ (zvonek) ---------- */
function notifTimeAgo(iso){
  const t=Date.parse(iso);if(!Number.isFinite(t))return'';
  const s=Math.max(0,Math.floor((Date.now()-t)/1000));
  if(s<60)return'právě teď';
  const m=Math.floor(s/60);if(m<60)return m+' min';
  const h=Math.floor(m/60);if(h<24)return h+' h';
  const d=Math.floor(h/24);if(d<30)return d+' d';
  return fmtDate(iso);
}
function renderNotifBadge(){
  const wrap=document.getElementById('notifBtnWrap');
  const badge=document.getElementById('notifBadge');
  if(wrap)wrap.hidden=!auth.loggedIn;
  if(badge){badge.hidden=unreadNotifCount<=0;badge.textContent=unreadNotifCount>9?'9+':unreadNotifCount;}
}
const NOTIF_ICONS={
  verification:'<path d="M12 3 5 6v5c0 4.4 3 8.2 7 9.5 4-1.3 7-5.1 7-9.5V6l-7-3Z"/><path d="m9 11.8 2.2 2.2L15.3 10"/>',
  order:'<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  review:'<path d="m12 4 2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.7-5 2.7 1.1-5.5L4 9.7 9.6 9 12 4Z"/>',
  note:'<path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14 3.5V8.5h5M9 13h7M9 16.5h5"/>',
  bell:'<path d="M12 3.5a5 5 0 0 0-5 5v3L5 15.5h14l-2-4v-3a5 5 0 0 0-5-5Z"/><path d="M9.7 18.5a2.4 2.4 0 0 0 4.6 0"/>'};
function notifIcon(type){
  const t=String(type||'');
  const k=t==='verification'?'verification':/review/.test(t)?'review':/order|request|term|visit/.test(t)?'order':/invoice|journal|note|meds/.test(t)?'note':'bell';
  return `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${NOTIF_ICONS[k]}</svg>`;
}
function renderNotifPanel(){
  const body=document.getElementById('notifPanelBody');
  if(!body)return;
  body.innerHTML=NOTIFICATIONS.length?NOTIFICATIONS.map(n=>{
    // „Nová žádost o ověření: Jana Nová“ → nahoře druh, pod ním výrazně jméno a vlevo iniciály
    const full=String(n.title||''),cut=n.type==='verification'?full.indexOf(': '):-1;
    const kind=cut>0?full.slice(0,cut):'',main=cut>0?full.slice(cut+2):full;
    const ini=kind&&!main.includes('@')?main.trim().split(/\s+/).map(w=>w[0]).filter((c,i,a)=>i===0||i===a.length-1).join('').toUpperCase():'';
    return `
    <button type="button" class="notif-item ${n.readAt?'read':'unread'}" data-id="${n.id}" data-link="${esc(n.link||'')}">
      <span class="notif-ic" aria-hidden="true">${ini?esc(ini):notifIcon(n.type)}</span>
      <span class="notif-item-body">${kind?`<span class="notif-kind">${esc(kind)}</span>`:''}<b>${esc(main)}</b>${n.body?`<span class="notif-text">${esc(n.body)}</span>`:''}</span>
      <span class="notif-item-time">${notifTimeAgo(n.createdAt)}</span>
    </button>`;}).join(''):'<div class="msg-preview-empty">Zatím žádná oznámení.</div>';
  body.querySelectorAll('.notif-item').forEach(el=>{
    el.addEventListener('click',()=>{
      const id=Number(el.dataset.id);
      const link=el.dataset.link;
      openNotifLink(link);
      markNotificationRead(id);
      const panel=document.getElementById('notifPanel');if(panel)panel.hidden=true;
    });
  });
}
async function toggleNotifPanel(){
  const panel=document.getElementById('notifPanel');
  if(!panel)return;
  if(!panel.hidden){panel.hidden=true;return;}
  panel.hidden=false;
  setTimeout(()=>document.addEventListener('mousedown',closeNotifPanelOnce),0);
  if(!notifLoaded){
    try{const r=await api('/notifications');NOTIFICATIONS=r.notifications||[];notifLoaded=true;}catch(e){}
  }
  renderNotifPanel();
}
function closeNotifPanelOnce(e){
  const panel=document.getElementById('notifPanel');
  if(!panel||panel.hidden)return;
  if(!panel.contains(e.target)&&e.target.id!=='notifBtn'&&!e.target.closest('#notifBtn')){
    panel.hidden=true;
    document.removeEventListener('mousedown',closeNotifPanelOnce);
  }
}
function markNotificationRead(id){
  const n=NOTIFICATIONS.find(x=>x.id===id);
  if(n&&!n.readAt){n.readAt=new Date().toISOString();unreadNotifCount=Math.max(0,unreadNotifCount-1);renderNotifBadge();}
  apiSync(api('/notifications/read',{method:'POST',body:{id}}));
}
function markAllNotificationsRead(){
  NOTIFICATIONS.forEach(n=>{if(!n.readAt)n.readAt=new Date().toISOString();});
  unreadNotifCount=0;renderNotifBadge();renderNotifPanel();
  apiSync(api('/notifications/read',{method:'POST',body:{}}));
}
/* naviguje podle link pole oznámení, např. "order-detail:12" nebo prostý název pohledu jako "cg-requests" */
function openNotifLink(link){
  if(!link)return;
  const [view,arg]=link.split(':');
  if(view==='order-detail'&&arg){openOrderDetailByOid(Number(arg));return;}
  go(view);
}
async function openChat(caregiverId,name,init,role,email){
  if(!auth.loggedIn){toast('Pro poslání zprávy se prosím přihlaste.');go('login');return;}
  const body={};
  if(caregiverId)body.caregiverId=caregiverId;
  else if(email)body.email=email;
  else if(name){body.name=name;body.role=role||'caregiver';}
  else return;
  let conv;
  try{const r=await api('/conversations',{method:'POST',body});conv=r.conversation;}
  catch(e){toastApiError(e,'Nepodařilo se otevřít konverzaci.');return;}
  upsertConversation(conv);
  activeChat=conv.id;
  await go('chat');
  if(activeChat>0)await loadMessages(activeChat);
  renderChat();
  setTimeout(()=>document.getElementById('chatInput')?.focus(),140);
}
/* fotka protistrany konverzace — z konverzace, jinak dohledat pečovatelku podle jména */
function convoPhoto(c){
  if(c&&c.photo)return c.photo;
  if(c&&c.role==='caregiver'){const cg=CAREGIVERS.find(x=>x.name===c.name);if(cg&&cg.photo)return cg.photo;}
  return null;
}
function makeChatAvatar(text,photo){
  const el=document.createElement('div');
  el.className='ava';
  if(photo){el.innerHTML=`<img src="${esc(photo)}" alt="" decoding="async">`;}
  else el.textContent=text||'';
  return el;
}
function renderChat(){
  closeFloatingMenus();
  ensureBroadcastConvo();
  if(!CONVERSATIONS.find(c=>c.id===activeChat))activeChat=CONVERSATIONS[0]&&CONVERSATIONS[0].id;
  const listEl=document.getElementById('chatList');
  listEl.textContent='';
  const listHead=document.createElement('div');
  listHead.className='chat-list-h';
  listHead.textContent='Konverzace';
  listEl.appendChild(listHead);
  CONVERSATIONS.forEach(c=>{
    const last=c.msgs[c.msgs.length-1];
    const btn=document.createElement('button');
    btn.className='chat-li'+(c.id===activeChat?' on':'');
    btn.addEventListener('click',()=>selectChat(c.id));
    const avaWrap=document.createElement('div');
    avaWrap.className='chat-li-ava';
    avaWrap.appendChild(makeChatAvatar(c.init,convoPhoto(c)));
    if(c.id>0&&!c.readonly&&c.role!=='admin'){
      btn.dataset.cid=c.id;
      const dot=document.createElement('span');dot.className='pres-dot chat-li-dot';dot.hidden=true;
      avaWrap.appendChild(dot);
      avaWrap.classList.add('clickable');
      avaWrap.title='Zobrazit profil';
      avaWrap.addEventListener('click',ev=>{ev.stopPropagation();openConvProfile(c);});
    }
    btn.appendChild(avaWrap);
    const ci=document.createElement('div');
    ci.className='ci';
    const name=document.createElement('b');
    name.textContent=c.name;
    const preview=document.createElement('span');
    preview.textContent=last?((last.me?'Vy: ':'')+(last.text||(last.image?'Obrázek':''))):'Nová konverzace';
    ci.appendChild(name);
    ci.appendChild(preview);
    btn.appendChild(ci);
    listEl.appendChild(btn);
  });
  const c=CONVERSATIONS.find(x=>x.id===activeChat);
  const head=document.getElementById('chatHead'),body=document.getElementById('chatBody');
  if(!c){head.textContent='';body.textContent='';return;}
  c.unread=0;
  if(c.id===-1){broadcastsFor().forEach(b=>{if(!bcSeen.includes(b.id))bcSeen.push(b.id);});persist();}
  head.textContent='';
  head.appendChild(makeChatAvatar(c.init,convoPhoto(c)));
  const headMeta=document.createElement('div');
  const headName=document.createElement('b');
  headName.textContent=c.name;
  const headState=document.createElement('span');
  headState.id='chatHeadState';headState.className='chat-head-state';
  if(c.readonly){headState.textContent='Oznámení od ZENVORIA';head.dataset.presRead='1';head.dataset.cid='';}
  else{headState.innerHTML='<span class="pres-dot" hidden></span><span class="pres-txt"></span>';head.dataset.presRead='';head.dataset.cid=c.id;}
  headMeta.appendChild(headName);
  headMeta.appendChild(headState);
  head.appendChild(headMeta);
  if(!c.readonly){
    const searchBtn=document.createElement('button');
    searchBtn.type='button';searchBtn.className='chat-search-btn';searchBtn.title='Hledat ve zprávách';searchBtn.setAttribute('aria-label','Hledat ve zprávách');
    searchBtn.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="1.6"/><path d="m20 20-3-3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    searchBtn.onclick=()=>toggleChatSearch();
    head.appendChild(searchBtn);
    if(c.id>0){
      const blockBtn=document.createElement('button');
      blockBtn.type='button';blockBtn.className='chat-search-btn chat-search-btn-tight';
      if(c.blockedByMe){
        blockBtn.title='Odblokovat uživatele';blockBtn.setAttribute('aria-label','Odblokovat uživatele');
        blockBtn.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.6"/><path d="m8 8 8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
        blockBtn.onclick=()=>unblockConversation(c.id);
      }else if(!c.blockedByOther){
        blockBtn.title='Blokovat uživatele';blockBtn.setAttribute('aria-label','Blokovat uživatele');
        blockBtn.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.6"/><path d="m8 8 8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
        blockBtn.onclick=()=>blockConversation(c.id);
      }
      if(!c.blockedByOther||c.blockedByMe)head.appendChild(blockBtn);
      const delBtn=document.createElement('button');
      delBtn.type='button';delBtn.className='chat-search-btn chat-search-btn-tight';delBtn.title='Smazat konverzaci';delBtn.setAttribute('aria-label','Smazat konverzaci');
      delBtn.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M4 7h16M9 7V4.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1V7M6 7l1 13a2 2 0 0 0 2 1.8h6a2 2 0 0 0 2-1.8l1-13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      delBtn.onclick=()=>deleteChatForMe(c.id);
      head.appendChild(delBtn);
    }
  }
  const blockBanner=document.getElementById('chatBlockBanner');
  const chatForm=document.getElementById('chatForm');
  const isBlocked=!!(c.blockedByMe||c.blockedByOther);
  if(blockBanner){
    blockBanner.innerHTML=(!c.readonly&&isBlocked)
      ?`<div class="chat-pin"><span>${c.blockedByMe?'Tohoto uživatele jste zablokovali. Nemůžete si navzájem psát.':'Konverzace je blokovaná. Nemůžete si navzájem psát.'}</span>${c.blockedByMe?`<button type="button" onclick="unblockConversation(${c.id})">Odblokovat</button>`:''}</div>`
      :'';
  }
  if(chatForm){
    chatForm.querySelectorAll('input,button').forEach(el=>{el.disabled=!c.readonly&&isBlocked;});
  }
  const pinBanner=document.getElementById('chatPinBanner');
  if(pinBanner)pinBanner.innerHTML=(c.pinnedMessage&&!c.readonly)?`<div class="chat-pin"><span>${pinSVG(14)} ${c.pinnedMessage.me?'Vy: ':''}${esc(c.pinnedMessage.text||(c.pinnedMessage.image?'Obrázek':''))}</span><button type="button" onclick="pinMessage(${c.pinnedMessage.id})">Odepnout</button></div>`:'';
  const searchBar=document.getElementById('chatSearchBar'),searchInput=document.getElementById('chatSearchInput');
  const query=(searchInput&&searchBar&&!searchBar.hidden)?searchInput.value.trim().toLowerCase():'';
  if(query){
    if(query!==chatSearchLastQuery){
      chatSearchMatches=c.msgs.filter(m=>!m.deletedAt&&m.text&&m.text.toLowerCase().includes(query)).map(m=>m.id);
      chatSearchIndex=chatSearchMatches.length?chatSearchMatches.length-1:-1; // ať skočí rovnou na nejnovější nález
      chatSearchLastQuery=query;
    }
  }else if(chatSearchLastQuery){
    chatSearchMatches=[];chatSearchIndex=-1;chatSearchLastQuery='';
  }
  const currentMatchId=(query&&chatSearchIndex>=0)?chatSearchMatches[chatSearchIndex]:null;
  const countEl=document.getElementById('chatSearchCount');
  if(countEl){
    if(query){countEl.hidden=false;countEl.textContent=chatSearchMatches.length?`${chatSearchIndex+1}/${chatSearchMatches.length}`:'0/0';}
    else countEl.hidden=true;
  }
  body.innerHTML=c.msgs.length?c.msgs.map(m=>msgHTML(m,!c.readonly,c.pinnedMessage&&c.pinnedMessage.id,query,query&&m.id===currentMatchId)).join(''):'';
  // celý seznam zpráv se při každém překreslení vytvoří znovu (i jen kvůli "přečteno"/presence/pollingu,
  // nebo když se dočasná "odesílám…" bublina nahradí potvrzenou zprávou se stejnou pozicí) —
  // animaci "naskočení" proto dostane poslední zpráva jen když se PŘIBYLA (přibyla nová položka), ne při každém překreslení
  const msgEls=body.querySelectorAll('.msg');
  const lastEl=msgEls.length?msgEls[msgEls.length-1]:null;
  if(lastEl&&c.msgs.length>(c._lastRenderedCount||0))lastEl.classList.add('msg-enter');
  c._lastRenderedCount=c.msgs.length;
  if(!query&&!c.readonly&&c.id>0){
    const lastMine=c.msgs.slice().reverse().find(m=>m.me&&!m.deletedAt);
    if(lastMine){
      // stav poslední vlastní zprávy (jako u Messengeru) — jen na poslední, ne u každé zprávy zvlášť:
      // "Odesíláno…" dokud čekáme na potvrzení ze serveru, "Doručeno" jakmile je uložená, "Přečteno" jakmile ji druhá strana otevřela
      let statusLabel;
      if(lastMine.pending)statusLabel='Odesíláno…';
      else if(c.otherReadAt&&lastMine.createdAt&&Date.parse(c.otherReadAt)>=Date.parse(lastMine.createdAt))statusLabel='Přečteno';
      else statusLabel='Doručeno';
      body.insertAdjacentHTML('beforeend',`<div class="msg-seen">${statusLabel}</div>`);
    }
  }
  const replyBanner=document.getElementById('chatReplyBanner');
  if(replyBanner)replyBanner.innerHTML=(chatReplyTarget&&chatReplyTarget.cid===c.id)?`<div class="chat-reply-bar"><span>Odpovídáte na: ${chatReplyTarget.me?'Vy: ':''}${esc(chatReplyTarget.snippet)}</span><button type="button" onclick="cancelReply()">✕</button></div>`:'';
  // u oznámení (jen ke čtení) schovat vstup i akce
  const actions=document.getElementById('chatActions'),form=document.getElementById('chatForm');
  if(actions)actions.style.display=c.readonly?'none':'';
  if(form)form.style.display=c.readonly?'none':'';
  if(query)scrollToSearchMatch();else scrollChat();
  updateAuthUI();
  applyChatPresenceToDom();
  startChatPresence();
}
function toggleChatSearch(){
  const bar=document.getElementById('chatSearchBar');if(!bar)return;
  bar.hidden=!bar.hidden;
  if(!bar.hidden){const inp=document.getElementById('chatSearchInput');if(inp){inp.value='';inp.focus();}}
  chatSearchMatches=[];chatSearchIndex=-1;chatSearchLastQuery='';
  renderChat();
}
function closeChatSearch(){
  const bar=document.getElementById('chatSearchBar');if(bar)bar.hidden=true;
  chatSearchMatches=[];chatSearchIndex=-1;chatSearchLastQuery='';
  renderChat();
}
/* --- vyhledávání ve zprávách: zvýraznění + skákání mezi výsledky --- */
let chatSearchMatches=[],chatSearchIndex=-1,chatSearchLastQuery='';
function escRegExp(s){return String(s).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}
function highlightMatches(text,query){
  if(!query)return esc(text);
  const re=new RegExp('('+escRegExp(query)+')','ig');
  return text.split(re).map((part,i)=>i%2===1?`<mark class="search-hit">${esc(part)}</mark>`:esc(part)).join('');
}
function onChatSearchInput(){renderChat();}
function onChatSearchKeydown(ev){
  if(ev.key==='Enter'){ev.preventDefault();ev.shiftKey?chatSearchPrev():chatSearchNext();}
  else if(ev.key==='Escape'){ev.preventDefault();closeChatSearch();}
}
function chatSearchNext(){
  if(!chatSearchMatches.length)return;
  chatSearchIndex=(chatSearchIndex+1)%chatSearchMatches.length;
  renderChat();
}
function chatSearchPrev(){
  if(!chatSearchMatches.length)return;
  chatSearchIndex=(chatSearchIndex-1+chatSearchMatches.length)%chatSearchMatches.length;
  renderChat();
}
function scrollToSearchMatch(){
  if(chatSearchIndex<0||!chatSearchMatches.length)return;
  const mid=chatSearchMatches[chatSearchIndex];
  const el=document.querySelector('#chatBody .msg[data-mid="'+mid+'"]');
  if(el)el.scrollIntoView({block:'center',behavior:'smooth'});
}
function replyToMessage(mid){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);if(!c)return;
  const m=c.msgs.find(x=>x.id===mid);if(!m||m.deletedAt)return;
  chatReplyTarget={cid:c.id,mid,me:m.me,snippet:m.text||(m.image?'Obrázek':'')};
  document.querySelectorAll('.react-picker').forEach(el=>el.hidden=true);
  renderChat();
  document.getElementById('chatInput')?.focus();
}
function cancelReply(){chatReplyTarget=null;renderChat();}
function pinMessage(mid){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);if(!c)return;
  api('/conversations/'+c.id+'/pin',{method:'POST',body:{messageId:mid}}).then(r=>{
    if(r.pinnedMessageId){
      const m=c.msgs.find(x=>x.id===r.pinnedMessageId);
      c.pinnedMessage=m?{id:m.id,me:m.me,text:m.text,image:m.image}:null;
    }else c.pinnedMessage=null;
    renderChat();
  }).catch(e=>toast(e.message||'Připnutí se nepodařilo.','declined'));
}
function openForwardModal(mid){
  forwardMsgId=mid;
  const list=document.getElementById('forwardList');
  if(list){
    const targets=CONVERSATIONS.filter(x=>x.id>0&&x.id!==activeChat&&!x.readonly);
    list.innerHTML=targets.length?targets.map(c=>`<button type="button" class="forward-item" onclick="sendForwardTo(${c.id})">${avaHtml(c.init,convoPhoto(c))}<span>${esc(c.name)}</span></button>`).join(''):'<div class="empty">Žádná jiná konverzace k dispozici.</div>';
  }
  const m=document.getElementById('forwardModal');if(m){m.classList.add('open');document.body.style.overflow='hidden';}
}
function closeForwardModal(){
  const m=document.getElementById('forwardModal');
  if(m&&m.classList.contains('open')){m.classList.remove('open');document.body.style.overflow='';}
  forwardMsgId=null;
}
async function sendForwardTo(targetId){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);
  if(!c||!forwardMsgId)return;
  try{
    await api('/conversations/'+c.id+'/messages/'+forwardMsgId+'/forward',{method:'POST',body:{targetConversationId:targetId}});
    toast('Zpráva byla přeposlána.','success');
    closeForwardModal();
    if(activeChat===targetId)await loadMessages(targetId);
    renderChat();
  }catch(e){toast(e.message||'Přeposlání se nezdařilo.','declined');}
}
/* odešli text do aktivní konverzace (optimisticky, bez fake odpovědi) */
async function sendChatText(text){
  text=String(text||'').trim();if(!text)return;
  const c=CONVERSATIONS.find(x=>x.id===activeChat);
  if(!c||c.readonly||!(c.id>0)){toast('Vyberte konverzaci.');return;}
  const replyTo=(chatReplyTarget&&chatReplyTarget.cid===c.id)?chatReplyTarget.mid:null;
  const replySnippet=replyTo?{id:replyTo,me:chatReplyTarget.me,text:chatReplyTarget.snippet}:null;
  chatReplyTarget=null;
  const tmp={id:0,me:true,text,t:chatNow(),pending:true,replyTo:replySnippet};
  c.msgs.push(tmp);c.last=text;renderChat();
  _typingLastSent=0;clearTimeout(_typingOffTimer);sendTyping(false);
  try{
    const r=await api('/conversations/'+c.id+'/messages',{method:'POST',body:{text,t:tmp.t,replyTo}});
    const i=c.msgs.indexOf(tmp);if(i>=0)c.msgs[i]=r.message;else c.msgs.push(r.message);
    c.last=text;c.lastAt=r.message.createdAt;renderChat();
  }catch(err){
    const i=c.msgs.indexOf(tmp);if(i>=0)c.msgs.splice(i,1);renderChat();
    toast(err.message||'Zprávu se nepodařilo odeslat.','declined');
  }
}
/* návrh termínu: otevři výběr data/času/délky */
function sendTerm(){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);
  if(!c||c.readonly||!(c.id>0)){toast('Vyberte konverzaci.');return;}
  openTermModal();
}
let termAddrGeo=null;
function openTermModal(){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);
  const d=new Date(Date.now()+2*86400000);
  const dEl=document.getElementById('termDate'),tEl=document.getElementById('termTime'),hEl=document.getElementById('termHours'),sEl=document.getElementById('termService'),aEl=document.getElementById('termAddr'),errEl=document.getElementById('termErr');
  if(dEl){dEl.min=todayISO();dEl.value=d.toISOString().slice(0,10);}
  if(tEl){tEl.value='10:00';}
  if(hEl){hEl.value='4';if(hEl._ddRefresh)hEl._ddRefresh();}
  if(aEl)aEl.value='';
  termAddrGeo=null;
  bindAddressPicker('termAddr','termAddrMap',{onResolved(item){termAddrGeo={lat:item.lat,lng:item.lng,postal_code:item.postal_code};}});
  if(errEl)errEl.textContent='';
  if(sEl){
    let services=[];
    if(auth.role==='caregiver')services=cgProfile.services||[];
    else if(c&&c.role==='caregiver'){const cg=CAREGIVERS.find(x=>x.name===c.name);services=(cg&&cg.services)||[];}
    if(!services.length)services=SERVICES.map(s=>s.id);
    sEl.innerHTML=services.map(id=>`<option value="${esc(id)}">${esc(sName(id))}</option>`).join('');
    if(sEl._ddRefresh)sEl._ddRefresh();
  }
  const m=document.getElementById('termModal');if(m){m.classList.add('open');document.body.style.overflow='hidden';}
}
function closeTermModal(){
  const m=document.getElementById('termModal');
  if(m&&m.classList.contains('open')){m.classList.remove('open');document.body.style.overflow='';}
}
function hoursLabelCz(h){h=Number(h)||0;const w=h===1?'hodina':((h>=2&&h<=4)?'hodiny':'hodin');return h+' '+w;}
function confirmTerm(){
  const date=(document.getElementById('termDate')||{}).value||'';
  const time=(document.getElementById('termTime')||{}).value||'';
  const hours=+((document.getElementById('termHours')||{}).value)||0;
  const service=(document.getElementById('termService')||{}).value||'';
  const addr=(document.getElementById('termAddr')||{}).value.trim();
  const err=document.getElementById('termErr');
  const showErr=msg=>{if(err)err.textContent=msg;else toast(msg,'declined');};
  if(err)err.textContent='';
  if(!service){showErr('Vyberte službu.');return;}
  if(!date){showErr('Vyberte datum.');return;}
  if(date<todayISO()){showErr('Datum nemůže být v minulosti.');return;}
  if(!time){showErr('Vyberte čas.');return;}
  if(!addr||addr.length<5){showErr('Zadejte prosím celou adresu péče — ulici s číslem popisným a město (např. Veleslavínská 123, Praha 6).');return;}
  closeTermModal();
  const geo=termAddrGeo||{};
  sendChatTerm({service,date,time,hours,addr,lat:geo.lat,lng:geo.lng,postal_code:geo.postal_code});
}
/* pošli návrh termínu jako interaktivní zprávu (po přijetí založí/potvrdí objednávku) */
async function sendChatTerm(term){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);
  if(!c||c.readonly||!(c.id>0)){toast('Vyberte konverzaci.');return;}
  const tmp={id:0,me:true,text:'',t:chatNow(),pending:true,term:Object.assign({status:'proposed',orderId:null},term)};
  c.msgs.push(tmp);c.last='Návrh termínu';renderChat();
  try{
    const r=await api('/conversations/'+c.id+'/messages',{method:'POST',body:{t:tmp.t,term}});
    const i=c.msgs.indexOf(tmp);if(i>=0)c.msgs[i]=r.message;else c.msgs.push(r.message);
    c.last='Návrh termínu';c.lastAt=r.message.createdAt;renderChat();
  }catch(err){
    const i=c.msgs.indexOf(tmp);if(i>=0)c.msgs.splice(i,1);renderChat();
    toast(err.message||'Návrh termínu se nepodařilo odeslat.','declined');
  }
}
function termCardHTML(m){
  const t=m.term;
  const statusLine=t.status==='proposed'
    ?(m.me?'Čeká na vyjádření druhé strany':'')
    :(t.status==='accepted'?checkCircleSVG(15)+' Termín potvrzen'+(m.me||t.orderId?', objednávka založena':''):'✕ Termín odmítnut');
  const actions=(t.status==='proposed'&&!m.me)?`<div class="term-actions">
      <button type="button" class="btn btn-sm btn-gold" onclick="acceptTermMessage(${m.id})">Přijmout</button>
      <button type="button" class="btn btn-sm btn-ghost" onclick="declineTermMessage(${m.id})">Odmítnout</button>
    </div>`:'';
  return `<div class="term-card">
    <div class="term-head">${calendarSVG(17)} Návrh termínu</div>
    <div class="term-body">${esc(sName(t.service))} · ${esc(fmtDate(t.date))} v ${esc(t.time)} (${esc(hoursLabelCz(t.hours))})</div>
    ${t.addr?`<div class="term-addr">${esc(t.addr)}</div>`:''}
    ${statusLine?`<div class="term-status">${statusLine}</div>`:''}
    ${actions}
  </div>`;
}
async function acceptTermMessage(mid){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);if(!c)return;
  try{
    const r=await api('/conversations/'+c.id+'/messages/'+mid+'/term/accept',{method:'POST'});
    const m=c.msgs.find(x=>x.id===mid);if(m)m.term=r.term;
    renderChat();
    toast(r.immediatelyConfirmed?'Termín potvrzen a přidán do kalendáře.':'Objednávka založena, čeká na potvrzení pečující osoby.','success');
    await bootstrap();updateAuthUI();renderCare();
  }catch(e){toast(e.message||'Přijetí termínu se nepodařilo.','declined');}
}
async function declineTermMessage(mid){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);if(!c)return;
  try{
    const r=await api('/conversations/'+c.id+'/messages/'+mid+'/term/decline',{method:'POST'});
    const m=c.msgs.find(x=>x.id===mid);if(m)m.term=r.term;
    renderChat();
  }catch(e){toast(e.message||'Odmítnutí se nepodařilo.','declined');}
}
/* obrázek: zmenši a VŽDY překóduj přes canvas na čisté baseline JPEG
   (žádný fallback na rozbitý originál) → menší přenos i spolehlivé zobrazení */
async function decodeImage(file){
  // createImageBitmap je nejspolehlivější; fallback na <img>
  if(typeof createImageBitmap==='function'){
    try{return await createImageBitmap(file);}catch(e){/* zkus <img> */}
  }
  return await new Promise((resolve,reject)=>{
    const url=URL.createObjectURL(file);const im=new Image();
    im.onload=()=>{URL.revokeObjectURL(url);(im.naturalWidth&&im.naturalHeight)?resolve(im):reject(new Error('decode'));};
    im.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('decode'));};
    im.src=url;
  });
}
async function downscaleImage(file,maxDim){
  const src=await decodeImage(file);
  let w=src.width||src.naturalWidth,h=src.height||src.naturalHeight;
  if(!w||!h)throw new Error('empty');
  if(w>maxDim||h>maxDim){const s=maxDim/Math.max(w,h);w=Math.round(w*s);h=Math.round(h*s);}
  const cv=document.createElement('canvas');cv.width=w;cv.height=h;
  const ctx=cv.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(src,0,0,w,h);
  if(src.close)src.close();
  // WebP = menší soubor → rychlejší načtení; fallback na JPEG, kde WebP canvas neumí
  return canvasPhoto(cv,.82);
}
async function onChatImage(input){
  const f=input.files&&input.files[0];input.value='';
  if(!f)return;
  if(!/^image\//.test(f.type||'')){toast('Vyberte prosím obrázek.','declined');return;}
  if(f.size>25*1024*1024){toast('Obrázek je příliš velký (max 25 MB).','declined');return;}
  let dataUrl;
  try{dataUrl=await downscaleImage(f,1280);}catch(e){dataUrl=null;}
  if(!dataUrl){toast('Obrázek se nepodařilo zpracovat. Zkuste jiný.','declined');return;}
  sendChatImage(dataUrl);
}
async function sendChatImage(image){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);
  if(!c||c.readonly||!(c.id>0)){toast('Vyberte konverzaci.');return;}
  const tmp={id:0,me:true,text:'',image,t:chatNow(),pending:true};
  c.msgs.push(tmp);c.last='Obrázek';renderChat();
  try{
    const r=await api('/conversations/'+c.id+'/messages',{method:'POST',body:{image,t:tmp.t}});
    const i=c.msgs.indexOf(tmp);if(i>=0)c.msgs[i]=r.message;else c.msgs.push(r.message);
    c.last='Obrázek';c.lastAt=r.message.createdAt;renderChat();
  }catch(err){
    const i=c.msgs.indexOf(tmp);if(i>=0)c.msgs.splice(i,1);renderChat();
    toast(err.message||'Obrázek se nepodařilo odeslat.','declined');
  }
}
/* --- emoji ve zprávách --- */
const CHAT_EMOJIS=['😀','😃','😄','😁','😊','🙂','😉','😍','🥰','😘','😎','🤗','🤔','😅','😂','🤣','🙃','😌','😴','😇','🥳','😢','😭','😟','😳','🤒','🤕','😷','👍','👎','👌','🙏','👏','💪','🙌','👋','🤝','✌️','❤️','🧡','💛','💚','💙','💜','🤍','💖','✨','🔥','🎉','🎂','🌸','🌷','🌻','☀️','🌙','⭐','✅','❌','❗','❓','⏰','📅','📞','📍','🏠','🚗','💊','🩺','👵','👴','👶','🍲','☕'];
function buildEmojiPicker(){
  const wrap=document.getElementById('emojiPicker');if(!wrap||wrap.dataset.built)return;wrap.dataset.built='1';
  wrap.innerHTML='';
  CHAT_EMOJIS.forEach(e=>{
    const b=document.createElement('button');b.type='button';b.textContent=e;b.setAttribute('aria-label',e);
    b.addEventListener('click',ev=>{ev.stopPropagation();insertEmoji(e);});
    wrap.appendChild(b);
  });
}
function toggleEmojiPicker(ev){
  if(ev)ev.stopPropagation();
  const wrap=document.getElementById('emojiPicker');if(!wrap)return;
  buildEmojiPicker();
  wrap.classList.toggle('open');
}
function closeEmojiPicker(){const w=document.getElementById('emojiPicker');if(w)w.classList.remove('open');}
function insertEmoji(e){
  const inp=document.getElementById('chatInput');if(!inp)return;
  const s=(inp.selectionStart!=null?inp.selectionStart:inp.value.length);
  const en=(inp.selectionEnd!=null?inp.selectionEnd:inp.value.length);
  inp.value=inp.value.slice(0,s)+e+inp.value.slice(en);
  const pos=s+e.length;try{inp.setSelectionRange(pos,pos);}catch(_){ }
  inp.focus();
  try{onChatTypingInput();}catch(_){ }
}
document.addEventListener('click',e=>{if(!e.target.closest('#emojiPicker')&&!e.target.closest('#chatEmojiBtn'))closeEmojiPicker();});

/* ---------- REAKCE / ÚPRAVA / SMAZÁNÍ ZPRÁVY ---------- */
const QUICK_REACT_EMOJIS=['👍','❤️','😂','😮','😢','🙏','🔥','🎉','👏','😍','😡','😅'];
function msgImgError(img){const ph=document.createElement('span');ph.className='msg-img-broken';ph.textContent='Obrázek nelze zobrazit';img.replaceWith(ph);}
function reactionsSummaryHTML(m){
  const r=m.reactions||{};
  const keys=Object.keys(r).filter(k=>Array.isArray(r[k])&&r[k].length);
  if(!keys.length)return'';
  return `<div class="msg-reacts">${keys.map(k=>`<span class="react-chip" role="button" tabindex="0" onclick="reactToMessage(${m.id},'${k}')">${k} ${r[k].length}</span>`).join('')}</div>`;
}
function replyPreviewHTML(r){
  if(!r)return'';
  const snippet=r.text?esc(r.text):(r.image?'Obrázek':'');
  return `<div class="msg-reply-quote">${r.me?'Vy':'Protistrana'}: ${snippet}</div>`;
}
function msgHTML(m,interactive,pinnedId,searchQuery,isCurrentMatch){
  if(m.deletedAt){
    return `<div class="msg ${m.me?'me':'them'} msg-deleted" data-mid="${m.id}">
      <div class="msg-content"><i>Zpráva byla smazána</i></div>
      <span class="mt">${esc(m.t)}</span>
    </div>`;
  }
  const isPinned=pinnedId&&m.id===pinnedId;
  const moreBtn=interactive?`<button type="button" class="msg-more" title="Možnosti zprávy" aria-label="Možnosti zprávy" onclick="event.stopPropagation();openMsgTools(event,${m.id})"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="6" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="18" r="1.8" fill="currentColor"/></svg></button>`:'';
  const textHTML=m.text?(searchQuery?highlightMatches(m.text,searchQuery):esc(m.text)):'';
  return `<div class="msg ${m.me?'me':'them'}${m.image?' has-img':''}${isCurrentMatch?' search-current':''}" data-mid="${m.id}">
    ${moreBtn}
    ${m.forwarded?`<div class="msg-forwarded">↪ Přeposláno</div>`:''}
    ${replyPreviewHTML(m.replyTo)}
    ${m.image?`<img class="msg-img" src="${esc(m.image)}" loading="lazy" alt="obrázek" onclick="openImgLightbox('${esc(m.image)}')" onerror="msgImgError(this)">`:''}
    ${m.term?termCardHTML(m):(textHTML?`<div class="msg-content">${textHTML}</div>`:'')}
    ${reactionsSummaryHTML(m)}
    <span class="mt">${esc(m.t)}${m.editedAt?' · upraveno':''}</span>
  </div>`;
}
/* menu akcí a výběr reakcí se u dlouhého chatu (scrollovatelný #chatBody) NEsmí vykreslovat jako potomek zprávy —
   overflow scrollovacího kontejneru by je useknul. Proto se staví za běhu a věší přímo na <body> jako position:fixed. */
function closeFloatingMenus(){
  document.querySelectorAll('.floating-menu').forEach(el=>el.remove());
  document.querySelectorAll('.msg.msg-tools-active').forEach(el=>el.classList.remove('msg-tools-active'));
}
function findActiveMsg(mid){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);if(!c)return null;
  const m=c.msgs.find(x=>x.id===mid);
  return m?{c,m}:null;
}
function positionFloatingMenu(menu,anchorEl,alignRight){
  const r=anchorEl.getBoundingClientRect();
  menu.style.position='fixed';menu.style.left='-9999px';menu.style.top='-9999px';
  const mw=menu.offsetWidth,mh=menu.offsetHeight;
  let left=alignRight?r.left-mw-8:r.right+8;
  left=Math.max(8,Math.min(left,window.innerWidth-mw-8));
  let top=r.top;
  if(top+mh>window.innerHeight-8)top=window.innerHeight-mh-8;
  if(top<8)top=8;
  menu.style.left=left+'px';menu.style.top=top+'px';
}
function openMsgTools(ev,mid){
  const wasOpen=!!document.getElementById('floatMsgTools-'+mid);
  const anchorEl=ev.currentTarget;
  closeFloatingMenus();
  if(wasOpen)return;
  const found=findActiveMsg(mid);if(!found)return;
  const {c,m}=found;
  const isPinned=!!(c.pinnedMessage&&c.pinnedMessage.id===mid);
  const menu=document.createElement('div');
  menu.id='floatMsgTools-'+mid;menu.className='msg-tools floating-menu';
  menu.innerHTML=`
    <button type="button" onclick="event.stopPropagation();openReactPicker(event,${mid})">Reagovat</button>
    <button type="button" onclick="closeFloatingMenus();replyToMessage(${mid})">Odpovědět</button>
    <button type="button" onclick="closeFloatingMenus();openForwardModal(${mid})">Přeposlat</button>
    ${(m.me&&m.text)?`<button type="button" onclick="closeFloatingMenus();startEditMessage(${mid})">Upravit</button>`:''}
    <button type="button" onclick="closeFloatingMenus();pinMessage(${mid})">${isPinned?'Odepnout':'Připnout'}</button>
    ${m.me?`<button type="button" onclick="closeFloatingMenus();deleteMessageConfirm(${mid})">Smazat</button>`:`<button type="button" onclick="closeFloatingMenus();openReportMessage(${mid})">Nahlásit</button>`}
  `;
  document.body.appendChild(menu);
  positionFloatingMenu(menu,anchorEl,m.me);
  anchorEl.closest('.msg')&&anchorEl.closest('.msg').classList.add('msg-tools-active');
}
function openReactPicker(ev,mid){
  const anchorEl=ev.currentTarget;
  closeFloatingMenus();
  const menu=document.createElement('div');
  menu.id='floatMsgTools-'+mid;menu.className='react-picker floating-menu';
  menu.innerHTML=QUICK_REACT_EMOJIS.map(e=>`<button type="button" onclick="reactToMessage(${mid},'${e}')">${e}</button>`).join('');
  document.body.appendChild(menu);
  positionFloatingMenu(menu,anchorEl,false);
}
document.addEventListener('click',e=>{
  if(!e.target.closest('.floating-menu')&&!e.target.closest('.msg-more'))closeFloatingMenus();
});
window.addEventListener('resize',closeFloatingMenus);
window.addEventListener('scroll',closeFloatingMenus,true);
async function reactToMessage(mid,emoji){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);if(!c)return;
  closeFloatingMenus();
  try{
    const r=await api('/conversations/'+c.id+'/messages/'+mid+'/react',{method:'POST',body:{emoji}});
    const m=c.msgs.find(x=>x.id===mid);if(m)m.reactions=r.reactions;
    renderChat();
  }catch(e){toast(e.message||'Reakci se nepodařilo uložit.','declined');}
}
function startEditMessage(mid){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);if(!c)return;
  const m=c.msgs.find(x=>x.id===mid);if(!m||!m.me)return;
  const row=document.querySelector(`.msg[data-mid="${mid}"]`);if(!row)return;
  const content=row.querySelector('.msg-content');if(!content)return;
  content.innerHTML=`<textarea class="msg-edit-input">${esc(m.text)}</textarea>
    <div class="msg-edit-actions">
      <button type="button" class="btn btn-sm btn-ghost" onclick="renderChat()">Zrušit</button>
      <button type="button" class="btn btn-sm btn-gold" onclick="saveEditMessage(${mid})">Uložit</button>
    </div>`;
  const ta=content.querySelector('textarea');
  if(ta){ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length);}
}
async function saveEditMessage(mid){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);if(!c)return;
  const row=document.querySelector(`.msg[data-mid="${mid}"]`);if(!row)return;
  const ta=row.querySelector('.msg-edit-input');if(!ta)return;
  const text=ta.value.trim();
  if(!text){toast('Zpráva nemůže být prázdná.');return;}
  try{
    const r=await api('/conversations/'+c.id+'/messages/'+mid,{method:'PATCH',body:{text}});
    const m=c.msgs.find(x=>x.id===mid);if(m){m.text=text;m.editedAt=r.editedAt;}
    renderChat();
  }catch(e){toast(e.message||'Úpravu se nepodařilo uložit.','declined');}
}
function deleteMessageConfirm(mid){
  askConfirm({title:'Smazat zprávu?',icon:trashSVG(),
    message:'Zpráva bude nahrazena poznámkou „Zpráva byla smazána" pro obě strany. Akce je nevratná.',
    confirmLabel:'Smazat',danger:true,onConfirm:()=>deleteMessage(mid)});
}
async function deleteMessage(mid){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);if(!c)return;
  try{
    await api('/conversations/'+c.id+'/messages/'+mid,{method:'DELETE'});
    const m=c.msgs.find(x=>x.id===mid);if(m){m.deletedAt=new Date().toISOString();m.text='';m.image=null;m.reactions={};}
    renderChat();
  }catch(e){toast(e.message||'Zprávu se nepodařilo smazat.','declined');}
}
function openReportMessage(mid){
  const c=CONVERSATIONS.find(x=>x.id===activeChat);if(!c)return;
  askConfirm({title:'Nahlásit zprávu',icon:warnSVG(),
    message:'Popište stručně, proč je tato zpráva nevhodná. Uvidí to jen tým ZENVORIA.',
    input:{label:'Důvod nahlášení',placeholder:'Např. zpráva je urážlivá nebo obtěžující…'},
    confirmLabel:'Nahlásit',onConfirm:(reason)=>{
      reason=(reason||'').trim();
      if(reason.length<5){toast('Popište prosím stručně důvod nahlášení.','declined');return;}
      apiSync(api('/conversations/'+c.id+'/messages/'+mid+'/report',{method:'POST',body:{reason}}).then(()=>{
        toast('Nahlášení bylo odesláno. Děkujeme.','success');
      }));
    }});
}
function openImgLightbox(src){
  let ov=document.getElementById('imgLightbox');
  if(!ov){ov=document.createElement('div');ov.id='imgLightbox';ov.className='img-lightbox';ov.addEventListener('click',()=>ov.classList.remove('open'));document.body.appendChild(ov);}
  ov.textContent='';
  const im=document.createElement('img');im.src=src;ov.appendChild(im);
  ov.classList.add('open');
}
function scrollChat(){const b=document.getElementById('chatBody');if(b)b.scrollTop=b.scrollHeight;}
async function selectChat(id){activeChat=id;renderChat();if(id>0)await loadMessages(id);renderChat();document.getElementById('chatInput')?.focus();}
/* smazání konverzace jen pro mě — protistraně zůstane celá historie zachovaná */
function deleteChatForMe(id){
  const c=CONVERSATIONS.find(x=>x.id===id);if(!c)return;
  askConfirm({
    title:'Smazat konverzaci?',
    message:`Konverzace s ${c.name} se smaže jen u vás. Druhá strana o ní nepřijde.`,
    confirmLabel:'Smazat',
    danger:true,
    onConfirm:()=>{
      api(`/conversations/${id}`,{method:'DELETE'})
        .then(async()=>{
          CONVERSATIONS=CONVERSATIONS.filter(x=>x.id!==id);
          if(activeChat===id)activeChat=CONVERSATIONS[0]&&CONVERSATIONS[0].id;
          toast('Konverzace byla smazána.','success');
          await loadConversations();
          renderChat();
        })
        .catch(e=>toastApiError(e,'Konverzaci se nepodařilo smazat.'));
    }
  });
}
function blockConversation(id){
  const c=CONVERSATIONS.find(x=>x.id===id);if(!c)return;
  askConfirm({title:'Blokovat uživatele?',icon:warnSVG(),danger:true,
    message:`Zablokujete ${esc(c.name)}. Ani jeden z vás si pak nebude moct psát, dokud blokaci sami nezrušíte.`,
    confirmLabel:'Blokovat',onConfirm:()=>{
      apiSync(api('/conversations/'+id+'/block',{method:'POST'}).then(()=>{
        c.blockedByMe=true;renderChat();
        toast('Uživatel byl zablokován.');
      }));
    }});
}
function unblockConversation(id){
  const c=CONVERSATIONS.find(x=>x.id===id);if(!c)return;
  apiSync(api('/conversations/'+id+'/unblock',{method:'POST'}).then(()=>{
    c.blockedByMe=false;renderChat();
    toast('Uživatel byl odblokován.','success');
  }));
}
function sendChat(e){
  e.preventDefault();
  const inp=document.getElementById('chatInput');const text=inp.value.trim();if(!text)return false;
  inp.value='';
  sendChatText(text);
  return false;
}

/* ---------- PERSISTENCE ---------- */
/* ====================================================================
   API KLIENT + NAPOJENÍ NA SERVER (Supabase přes náš /api)
   Data žijí v databázi; persist() už nepíše do localStorage.
   ==================================================================== */
function getCookie(name){
  const safe=String(name||'').replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const m=document.cookie.match(new RegExp('(?:^|; )'+safe+'=([^;]*)'));
  return m?decodeURIComponent(m[1]):'';
}
async function api(path,opts){
  const method=((opts&&opts.method)||'GET').toUpperCase();
  const headers=Object.assign({'Content-Type':'application/json'},(opts&&opts.headers)||{});
  if(['POST','PUT','PATCH','DELETE'].includes(method)){
    const csrf=getCookie('zv_csrf');
    if(csrf)headers['X-CSRF-Token']=csrf;
  }
  const res=await fetch('/api'+path,{
    method,
    headers,
    credentials:'include',
    cache:'no-store',
    body:opts&&opts.body!=null?JSON.stringify(opts.body):undefined
  });
  let data=null;try{data=await res.json();}catch(e){}
  if(!res.ok){
    const err=new Error((data&&data.error)||('Chyba '+res.status));
    if(data&&typeof data==='object'){
      if(data.reason)err.reason=data.reason;
      if(data.codeSent!=null)err.codeSent=data.codeSent;
    }
    // správce bez dvoufázového ověření — server pustí jen nastavení 2FA
    if(err.reason==='admin_mfa_setup')showAdminMfaGate();
    throw err;
  }
  return data;
}
/* fire-and-forget zápis na server s hláškou při chybě */
function apiSync(p){return Promise.resolve(p).catch(e=>{console.error('[api]',e);toast('Uložení do databáze se nezdařilo: '+e.message,'declined');});}
/* persist() je teď no-op — stav se ukládá přímo přes konkrétní /api volání */
function persist(){}

/* odvodí cgStatusMap / cgPlanMap z dat (pečovatelky + žádosti) */
function deriveCgMaps(){
  cgStatusMap={};cgPlanMap={};
  CAREGIVERS.forEach(c=>{if(c.email){cgStatusMap[c.email]=c.verified?'verified':'pending';cgPlanMap[c.email]=c.plan||null;}});
  VERIFICATIONS.forEach(v=>{if(!v.email)return;
    if(v.status==='submitted'&&cgStatusMap[v.email]!=='verified')cgStatusMap[v.email]='submitted';
    if(v.status==='rejected'&&cgStatusMap[v.email]!=='verified')cgStatusMap[v.email]='rejected';});
}
/* načte celý stav z databáze do klientských polí */
async function bootstrap(pre){
  const d=await (pre||api('/bootstrap'));
  CAREGIVERS=d.caregivers||[];syncCgPhotoToList();
  ORDERS=d.orders||[];
  CG_REQUESTS=d.requests||[];
  CG_SCHEDULE=d.schedule||[];
  VERIFICATIONS=d.verifications||[];
  USERS=d.users||[];
  cgReviews=d.cgReviews||{};
  FAMILY_REVIEWS=d.familyReviews||[];
  INVOICES=d.invoices||[];
  REPORTS=d.reports||[];
  FAVORITES=d.favorites||[];
  FAMILY_CARE_TEAM=d.familyCareTeam||{owner:null,members:[],invitations:[],memberships:[]};
  CARE_NOTES=d.careNotes||[];
  CARE_JOURNAL=d.careJournal||[];
  FAMILY_CARE_PROFILES=d.familyCareProfiles||{};
  ORDER_CARE_OPS=d.orderCareOps||[];
  unreadNotifCount=Number(d.unreadNotifCount)||0;
  RECURRING_BOOKINGS=d.recurringBookings||[];
  // konverzace se načítají zvlášť přes /api/conversations (ne z bootstrapu) —
  // bootstrap je NESMÍ přepsat na prázdno, jinak by zmizely načtené konverzace
  BROADCASTS=d.broadcasts||[];
  if(d.planPrices)Object.assign(planPrices,d.planPrices);
  if(d.signupPlan)signupPlan={plan:d.signupPlan.plan==='premium'?'premium':(d.signupPlan.plan==='start'?'start':'none'),days:Number(d.signupPlan.days)||0};
  if(d.planPermissions)planPermissions=d.planPermissions;
  if(Array.isArray(d.services)&&d.services.length)SERVICES=d.services;
  helpChatConfigured=!!d.helpChatEnabled;
  renderHelpChatButton();
  if(d.socialLinks)Object.assign(socialLinks,d.socialLinks);
  if(d.contactInfo){Object.assign(contactInfo,d.contactInfo);if(!contactInfo.name)contactInfo.name=DEFAULT_CONTACT_NAME;}
  renderFooterContact();
  // seq čítače z maxim (kdyby něco generovalo id lokálně)
  orderSeq=ORDERS.reduce((m,o)=>Math.max(m,o.oid||0),0);
  reqSeq=CG_REQUESTS.reduce((m,r)=>Math.max(m,r.id||0),0);
  cgSeq=CAREGIVERS.reduce((m,c)=>Math.max(m,c.id||0),0);
  verSeq=VERIFICATIONS.reduce((m,v)=>Math.max(m,v.id||0),0);
  chatSeq=CONVERSATIONS.reduce((m,c)=>Math.max(m,c.id||0),0);
  bcSeq=BROADCASTS.reduce((m,b)=>Math.max(m,b.id||0),0);
  // profil přihlášené pečovatelky z její karty
  if(auth.loggedIn&&auth.role==='caregiver'){
    const me=CAREGIVERS.find(c=>c.email===auth.email);
    if(me){Object.assign(cgProfile,{name:me.name,titul:me.titul||'',bio:me.bio,loc:me.loc,rate:me.rate,services:me.services,langs:me.langs,photo:me.photo||cgProfile.photo,
      facebook:me.facebook||'',instagram:me.instagram||'',
      exp:me.exp!=null?me.exp:cgProfile.exp,radius:me.radius!=null?me.radius:cgProfile.radius,
      priceType:me.priceType||cgProfile.priceType,dayRate:me.dayRate!=null?me.dayRate:cgProfile.dayRate,kmPrice:me.kmPrice!=null?me.kmPrice:cgProfile.kmPrice,
      views:me.views!=null?me.views:cgProfile.views,perms:me.perms||cgProfile.perms});
      if(Array.isArray(me.avail)&&me.avail.length){cgAvailDays=[0,1,2,3,4,5,6].map(i=>normalizeAvailDay(me.avail[i]));}
      cgBlockedDates=Array.isArray(me.blockedDates)?me.blockedDates.slice():[];
      cgAvailOverrides=(me.availOverrides&&typeof me.availOverrides==='object')?Object.assign({},me.availOverrides):{};}
  }
  deriveCgMaps();
  if(auth.loggedIn){try{loadConversations();}catch(e){}}
}
/* ---------- PUSH NOTIFIKACE (upozornění na telefon / do prohlížeče) ---------- */
function pushSupported(){return !!(window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window);}
let pushRegPromise=null;
function pushRegistration(){
  if(!pushSupported())return Promise.resolve(null);
  if(!pushRegPromise)pushRegPromise=navigator.serviceWorker.register('/sw.js',{scope:'/'}).then(()=>navigator.serviceWorker.ready).catch(e=>{console.warn('[push] SW',e);pushRegPromise=null;return null;});
  return pushRegPromise;
}
function pushKeyToBytes(b64){const pad='='.repeat((4-b64.length%4)%4),raw=atob((b64+pad).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(raw,c=>c.charCodeAt(0));}
async function currentPushSubscription(){const reg=await pushRegistration();return reg?reg.pushManager.getSubscription():null;}
/* zapne upozornění na tomto zařízení — vyžádá povolení, vytvoří odběr a pošle ho serveru */
async function enablePush(){
  if(!pushSupported()){toast('Tento prohlížeč upozornění nepodporuje. Na iPhonu si nejdřív přidejte ZENVORIA na plochu (Sdílet → Přidat na plochu).','declined');return false;}
  if(!auth.loggedIn){toast('Pro upozornění se prosím přihlaste.');return false;}
  const perm=await Notification.requestPermission();
  if(perm!=='granted'){toast(perm==='denied'?'Upozornění jsou v prohlížeči zakázaná. Povolte je v nastavení webu (ikona zámku vedle adresy).':'Upozornění nebyla povolena.','declined');renderPushSettings();return false;}
  try{
    const reg=await pushRegistration();if(!reg)throw new Error('Service worker se nepodařilo spustit.');
    const {publicKey}=await api('/push/public-key');
    let sub=await reg.pushManager.getSubscription();
    if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushKeyToBytes(publicKey)});
    await api('/push/subscribe',{method:'POST',body:{subscription:sub.toJSON()}});
    toast('Upozornění na tomto zařízení jsou zapnutá.','success');renderPushSettings();renderPushPrompts();return true;
  }catch(e){console.error('[push]',e);toast('Upozornění se nepodařilo zapnout: '+e.message,'declined');renderPushSettings();return false;}
}
async function disablePush(){
  try{const sub=await currentPushSubscription();if(sub){try{await api('/push/unsubscribe',{method:'POST',body:{endpoint:sub.endpoint}});}catch(e){}await sub.unsubscribe();}}catch(e){console.warn('[push]',e);}
  toast('Upozornění na tomto zařízení jsou vypnutá.');renderPushSettings();
}
function togglePush(el){if(el.checked)enablePush().then(ok=>{if(!ok)el.checked=false;});else disablePush();}
async function sendTestPush(){try{await api('/push/test',{method:'POST'});toast('Zkušební upozornění odesláno.','success');}catch(e){toast('Odeslání se nezdařilo: '+e.message,'declined');}}
/* po přihlášení: pokud zařízení už odběr má, přiřaď ho k aktuálnímu účtu (jiný uživatel na stejném zařízení) */
let pushSyncedFor='';
async function syncPushSubscription(){
  if(!auth.loggedIn||!pushSupported()||Notification.permission!=='granted')return;
  try{const sub=await currentPushSubscription();if(!sub)return;const key=auth.email+'|'+sub.endpoint;if(pushSyncedFor===key)return;pushSyncedFor=key;await api('/push/subscribe',{method:'POST',body:{subscription:sub.toJSON()}});}catch(e){pushSyncedFor='';console.warn('[push] sync',e);}
}
/* při odhlášení odeber odběr ze serveru, ať na sdílené zařízení nechodí cizí upozornění */
async function unbindPushOnLogout(){
  pushSyncedFor='';try{if(!pushSupported())return;const sub=await currentPushSubscription();if(sub){await api('/push/unsubscribe',{method:'POST',body:{endpoint:sub.endpoint}});await sub.unsubscribe();}}catch(e){}
}
async function renderPushSettings(){
  const row=document.getElementById('pushSettingRow');if(!row)return;
  const el=document.getElementById('ntPush'),st=document.getElementById('pushSettingState'),test=document.getElementById('pushTestBtn');
  if(!pushSupported()){el.checked=false;el.disabled=true;st.textContent='Tento prohlížeč nebo aplikace upozornění zatím nepodporuje. Na iPhonu si ZENVORIA nejdřív přidejte na plochu.';if(test)test.hidden=true;return;}
  const sub=Notification.permission==='granted'?await currentPushSubscription():null;
  el.disabled=false;el.checked=!!sub;
  st.textContent=Notification.permission==='denied'?'Upozornění jsou v prohlížeči zakázaná — povolte je v nastavení webu.':(sub?'Zapnuto: nové zprávy, objednávky a zápisy z návštěv vám přijdou i se zavřeným webem.':'Nové zprávy, objednávky a zápisy z návštěv vám přijdou i se zavřeným webem.');
  if(test)test.hidden=!sub;
}
/* jednorázová nabídka na přehledu (rodina i pečovatelka) */
const PUSH_PROMPT_KEY='zv_push_prompt_dismissed';
function pushPromptDismissed(){try{return localStorage.getItem(PUSH_PROMPT_KEY)==='1';}catch(e){return false;}}
function dismissPushPrompt(){try{localStorage.setItem(PUSH_PROMPT_KEY,'1');}catch(e){}renderPushPrompts();}
function renderPushPrompts(){
  const show=auth.loggedIn&&auth.role!=='admin'&&pushSupported()&&Notification.permission==='default'&&!pushPromptDismissed();
  document.querySelectorAll('.push-prompt-slot').forEach(el=>{
    const msg=auth.role==='caregiver'?'Nové poptávky a zprávy od rodin uvidíte hned, i když web nemáte otevřený.':'Dozvíte se hned, když pečující dorazí, napíše nebo vyplní zápis z návštěvy.';
    el.innerHTML=show?`<div class="verify-banner ok push-prompt"><span class="vb-ic" aria-hidden="true" style="color:var(--gold)">${bellSVG(26)}</span><div class="vb-t"><b>Zapněte si upozornění</b><span>${msg}</span></div><div class="push-prompt-actions"><button class="btn btn-sm btn-gold" onclick="enablePush()">Zapnout</button><button class="btn btn-sm btn-ghost" onclick="dismissPushPrompt()">Teď ne</button></div></div>`:'';
  });
}
if('serviceWorker' in navigator){
  navigator.serviceWorker.addEventListener('message',e=>{const d=e.data||{};if(d.type==='zv-open-link'&&auth.loggedIn){if(d.link)openNotifLink(d.link);else goHome();}});
}
/* ---------- DVOUFÁZOVÉ OVĚŘENÍ (2FA) SPRÁVCE ---------- */
/* krok 2 přihlášení: heslo bylo správně, server chce kód z aplikace */
function openMfaPrompt(mfaToken){
  return new Promise(resolve=>{
    closeMfaPrompt();
    const ov=document.createElement('div');ov.className='mfa-overlay';ov.id='mfaOverlay';
    ov.innerHTML=`<form class="mfa-box" role="dialog" aria-modal="true" aria-labelledby="mfaTitle" novalidate>
      <div class="mfa-ic" aria-hidden="true">${lockSVG(28)}</div>
      <h2 id="mfaTitle">Dvoufázové ověření</h2>
      <p>Zadejte 6místný kód z ověřovací aplikace v telefonu.</p>
      <input class="inp mfa-code" id="mfaCode" inputmode="numeric" autocomplete="one-time-code" maxlength="9" placeholder="123 456" aria-describedby="mfaErr">
      <div class="err mfa-err" id="mfaErr" role="alert"></div>
      <button class="btn btn-gold btn-block" type="submit" id="mfaSubmit">Ověřit a přihlásit</button>
      <button class="auth-link mfa-alt" type="button" id="mfaAlt">Nemám telefon — použít záložní kód</button>
      <button class="auth-link mfa-cancel" type="button" id="mfaCancel">Zrušit</button>
    </form>`;
    document.body.appendChild(ov);document.body.style.overflow='hidden';
    const form=ov.querySelector('form'),inp=ov.querySelector('#mfaCode'),err=ov.querySelector('#mfaErr'),btn=ov.querySelector('#mfaSubmit');
    let backup=false;
    ov.querySelector('#mfaAlt').onclick=()=>{backup=!backup;inp.value='';err.textContent='';inp.setAttribute('inputmode',backup?'text':'numeric');inp.placeholder=backup?'ABCD-EFGH':'123 456';ov.querySelector('p').textContent=backup?'Zadejte jeden ze záložních kódů, které jste si uložili při zapnutí 2FA. Každý jde použít jen jednou.':'Zadejte 6místný kód z ověřovací aplikace v telefonu.';ov.querySelector('#mfaAlt').textContent=backup?'Použít kód z aplikace':'Nemám telefon — použít záložní kód';inp.focus();};
    ov.querySelector('#mfaCancel').onclick=()=>{closeMfaPrompt();resolve(null);};
    ov.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMfaPrompt();resolve(null);}});
    form.onsubmit=async e=>{
      e.preventDefault();const code=inp.value.trim();
      if(!code){err.textContent='Zadejte kód.';inp.focus();return;}
      btn.disabled=true;err.textContent='';
      try{const r=await api('/auth/login/mfa',{method:'POST',body:{mfaToken,code}});closeMfaPrompt();resolve(r);}
      catch(ex){btn.disabled=false;err.textContent=ex.message||'Ověření se nezdařilo.';inp.select();if(ex.reason==='expired'){setTimeout(()=>{closeMfaPrompt();resolve(null);},1800);}}
    };
    setTimeout(()=>inp.focus(),50);
  });
}
function closeMfaPrompt(){const ov=document.getElementById('mfaOverlay');if(ov){ov.remove();document.body.style.overflow='';}}

/* Nastavení → karta „Dvoufázové ověření“ (jen správce) */
let mfaStatus=null;
async function renderMfaCard(){
  const card=document.getElementById('mfaCard');if(!card)return;
  if(!(auth.loggedIn&&auth.role==='admin')){card.hidden=true;return;}
  card.hidden=false;const body=document.getElementById('mfaCardBody');
  try{mfaStatus=await api('/auth/2fa');}catch(e){body.innerHTML=`<p class="set-sub">Stav se nepodařilo načíst: ${esc(e.message)}</p>`;return;}
  body.innerHTML=mfaStatus.enabled
    ?`<div class="mfa-state on"><b>${checkCircleSVG(17)} Zapnuto</b><span>Od ${new Date(mfaStatus.enabledAt).toLocaleDateString('cs-CZ')} · zbývá ${mfaStatus.backupLeft} záložních kódů</span></div>
      ${mfaStatus.backupLeft<=3?'<p class="mfa-warn">Dochází vám záložní kódy — vygenerujte si nové.</p>':''}
      <div class="mfa-actions"><button class="btn btn-ghost btn-sm" type="button" onclick="mfaRegenerateBackup()">Nové záložní kódy</button><button class="btn btn-ghost btn-sm mfa-danger" type="button" onclick="mfaDisableForm()">Vypnout 2FA</button></div><div id="mfaInline"></div>`
    :`<div class="mfa-state off"><b>${warnSVG(17)} Vypnuto</b><span>Kdo zjistí vaše heslo, dostane se do celé administrace včetně dokladů totožnosti.</span></div>
      <div class="mfa-actions"><button class="btn btn-gold btn-sm" type="button" onclick="mfaStartSetup()">Zapnout dvoufázové ověření</button></div><div id="mfaInline"></div>`;
}
async function mfaStartSetup(){
  const box=document.getElementById('mfaInline');
  try{
    const r=await api('/auth/2fa/setup',{method:'POST'});
    box.innerHTML=`<ol class="mfa-steps">
      <li>Nainstalujte si do telefonu aplikaci <b>Google Authenticator</b>, <b>Microsoft Authenticator</b> nebo podobnou.</li>
      <li>V aplikaci zvolte „Přidat účet“ a naskenujte tento QR kód:<div class="mfa-qr"><img src="${r.qr}" alt="QR kód pro ověřovací aplikaci" width="200" height="200"></div><small>Nejde naskenovat? Zadejte ručně klíč: <code class="mfa-secret">${esc(r.secret)}</code></small></li>
      <li>Opište 6místný kód, který vám aplikace ukáže:<form class="mfa-inline-form" onsubmit="return mfaConfirmSetup(event)"><input class="inp" id="mfaSetupCode" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456"><button class="btn btn-gold" type="submit">Potvrdit a zapnout</button></form></li>
    </ol>`;
    document.getElementById('mfaSetupCode').focus();
  }catch(e){toast(e.message,'declined');}
}
async function mfaConfirmSetup(e){
  e.preventDefault();const code=document.getElementById('mfaSetupCode').value.trim();
  try{const r=await api('/auth/2fa/enable',{method:'POST',body:{code}});await renderMfaCard();showBackupCodes(r.backupCodes,true);toast('Dvoufázové ověření je zapnuté.','success');}
  catch(ex){toast(ex.message,'declined');}
  return false;
}
function mfaRegenerateBackup(){
  const box=document.getElementById('mfaInline');
  box.innerHTML=`<form class="mfa-inline-form" onsubmit="return mfaDoRegenerate(event)"><input class="inp" id="mfaRegenCode" inputmode="numeric" maxlength="7" placeholder="Kód z aplikace"><button class="btn btn-gold" type="submit">Vygenerovat</button></form><small class="set-sub">Staré záložní kódy tím přestanou platit.</small>`;
  document.getElementById('mfaRegenCode').focus();
}
async function mfaDoRegenerate(e){
  e.preventDefault();
  try{const r=await api('/auth/2fa/backup-codes',{method:'POST',body:{code:document.getElementById('mfaRegenCode').value.trim()}});await renderMfaCard();showBackupCodes(r.backupCodes,false);}
  catch(ex){toast(ex.message,'declined');}
  return false;
}
function mfaDisableForm(){
  const box=document.getElementById('mfaInline');
  box.innerHTML=`<form class="mfa-inline-form mfa-disable" onsubmit="return mfaDoDisable(event)"><input class="inp" type="password" id="mfaDisPw" autocomplete="current-password" placeholder="Vaše heslo"><input class="inp" id="mfaDisCode" maxlength="9" placeholder="Kód z aplikace nebo záložní kód"><button class="btn btn-decline" type="submit">Vypnout 2FA</button></form>`;
  document.getElementById('mfaDisPw').focus();
}
async function mfaDoDisable(e){
  e.preventDefault();
  try{await api('/auth/2fa/disable',{method:'POST',body:{password:document.getElementById('mfaDisPw').value,code:document.getElementById('mfaDisCode').value.trim()}});toast('Dvoufázové ověření je vypnuté.');await renderMfaCard();renderAdminMfaNotice();}
  catch(ex){toast(ex.message,'declined');}
  return false;
}
function showBackupCodes(codes,first){
  const box=document.getElementById('mfaInline');if(!box)return;
  const txt='ZENVORIA — záložní kódy pro dvoufázové ověření ('+auth.email+')\n'+new Date().toLocaleString('cs-CZ')+'\nKaždý kód lze použít jen jednou.\n\n'+codes.join('\n')+'\n';
  box.innerHTML=`<div class="mfa-backup"><b>${first?'Uložte si záložní kódy':'Nové záložní kódy'}</b><p>Když ztratíte telefon, přihlásíte se jedním z těchto kódů. Uložte si je do správce hesel nebo vytiskněte — <b>znovu je už neuvidíte</b>.</p><ul>${codes.map(c=>`<li><code>${esc(c)}</code></li>`).join('')}</ul><div class="mfa-actions"><button class="btn btn-ghost btn-sm" type="button" id="mfaCopy">Kopírovat</button><button class="btn btn-ghost btn-sm" type="button" id="mfaDl">Stáhnout .txt</button></div></div>`;
  document.getElementById('mfaCopy').onclick=async()=>{try{await navigator.clipboard.writeText(txt);toast('Kódy zkopírovány.','success');}catch(e){toast('Kopírování se nezdařilo — opište si je prosím.','declined');}};
  document.getElementById('mfaDl').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type:'text/plain'}));a.download='zenvoria-zalozni-kody.txt';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);};
  renderAdminMfaNotice();
}
/* Povinné 2FA pro správce: průvodce přes celou stránku (nejde zavřít, jen dokončit nebo se odhlásit) */
function showAdminMfaGate(){
  if(document.getElementById('mfaGate'))return;
  const g=document.createElement('div');g.id='mfaGate';g.className='mfa-gate';g.setAttribute('role','dialog');g.setAttribute('aria-modal','true');g.setAttribute('aria-labelledby','mfaGateTitle');
  g.innerHTML=`<div class="mfa-gate-card">
    <div class="mfa-gate-ic" aria-hidden="true">${lockSVG(30)}</div>
    <h2 id="mfaGateTitle">Zapněte si dvoufázové ověření</h2>
    <p class="mfa-gate-lead">Účet správce má přístup k dokladům totožnosti a osobním údajům všech uživatelů. Proto je u něj dvoufázové ověření povinné. Zabere to asi dvě minuty.</p>
    <div id="mfaGateBody"><div class="mfa-gate-loading">Připravuji QR kód…</div></div>
    <button type="button" class="mfa-gate-out" onclick="logout()">Odhlásit se</button>
  </div>`;
  document.body.appendChild(g);document.body.style.overflow='hidden';
  mfaGateSetup();
}
async function mfaGateSetup(){
  const body=document.getElementById('mfaGateBody');if(!body)return;
  try{
    const r=await api('/auth/2fa/setup',{method:'POST'});
    body.innerHTML=`<ol class="mfa-gate-steps">
      <li><span class="n">1</span><div><b>Nainstalujte si ověřovací aplikaci</b><small>Například Google Authenticator nebo Microsoft Authenticator (zdarma v App Store i Google Play).</small></div></li>
      <li><span class="n">2</span><div><b>Naskenujte QR kód</b><small>V aplikaci zvolte „Přidat účet“ a namiřte fotoaparát na kód.</small>
        <div class="mfa-gate-qr"><img src="${r.qr}" alt="QR kód pro ověřovací aplikaci" width="190" height="190"></div>
        <small>Nejde naskenovat? Zadejte ručně klíč: <code class="mfa-secret">${esc(r.secret)}</code></small></div></li>
      <li><span class="n">3</span><div><b>Opište 6místný kód z aplikace</b>
        <form class="mfa-gate-form" onsubmit="return mfaGateConfirm(event)"><input class="inp" id="mfaGateCode" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123 456" aria-label="Kód z aplikace"><button class="btn btn-gold" type="submit">Potvrdit a zapnout</button></form>
        <p class="mfa-gate-err" id="mfaGateErr" role="alert"></p></div></li>
    </ol>`;
    setTimeout(()=>{const i=document.getElementById('mfaGateCode');if(i)i.focus();},60);
  }catch(e){
    if(/zapnuté/.test(e.message||'')){location.reload();return;}
    body.innerHTML=`<p class="mfa-gate-err">${esc(e.message||'Nastavení se nepodařilo načíst.')}</p><button class="btn btn-gold" type="button" onclick="mfaGateSetup()">Zkusit znovu</button>`;
  }
}
async function mfaGateConfirm(e){
  e.preventDefault();
  const inp=document.getElementById('mfaGateCode'),err=document.getElementById('mfaGateErr'),btn=e.target.querySelector('button');
  const code=(inp.value||'').replace(/\s/g,'');
  if(!/^\d{6}$/.test(code)){err.textContent='Zadejte 6místný kód z aplikace.';inp.focus();return false;}
  btn.disabled=true;err.textContent='';
  try{
    const r=await api('/auth/2fa/enable',{method:'POST',body:{code}});
    const txt='ZENVORIA — záložní kódy pro dvoufázové ověření ('+auth.email+')\n'+new Date().toLocaleString('cs-CZ')+'\nKaždý kód lze použít jen jednou.\n\n'+r.backupCodes.join('\n')+'\n';
    document.getElementById('mfaGateBody').innerHTML=`<div class="mfa-gate-done"><span class="ok">${checkCircleSVG(22)} Dvoufázové ověření je zapnuté</span>
      <p>Uložte si <b>záložní kódy</b>. Když ztratíte telefon, přihlásíte se jedním z nich. Znovu už je neuvidíte.</p>
      <ul class="mfa-gate-codes">${r.backupCodes.map(c=>`<li><code>${esc(c)}</code></li>`).join('')}</ul>
      <div class="mfa-gate-actions"><button class="btn btn-ghost" type="button" id="mfaGateCopy">Kopírovat</button><button class="btn btn-ghost" type="button" id="mfaGateDl">Stáhnout .txt</button></div>
      <label class="mfa-gate-check"><input type="checkbox" id="mfaGateSaved"> Kódy mám bezpečně uložené</label>
      <button class="btn btn-gold btn-block" type="button" id="mfaGateGo" disabled onclick="location.reload()">Pokračovat do administrace</button></div>`;
    document.getElementById('mfaGateCopy').onclick=async()=>{try{await navigator.clipboard.writeText(txt);toast('Kódy zkopírovány.','success');}catch(x){toast('Kopírování se nezdařilo — opište si je prosím.','declined');}};
    document.getElementById('mfaGateDl').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type:'text/plain'}));a.download='zenvoria-zalozni-kody.txt';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);};
    document.getElementById('mfaGateSaved').onchange=ev=>{document.getElementById('mfaGateGo').disabled=!ev.target.checked;};
  }catch(ex){btn.disabled=false;err.textContent=ex.message||'Kód nesouhlasí.';inp.select();}
  return false;
}
/* banner na přehledu správce, dokud 2FA není zapnuté */
async function renderAdminMfaNotice(){
  const el=document.getElementById('admMfaNotice');if(!el)return;
  if(!(auth.loggedIn&&auth.role==='admin')){el.innerHTML='';return;}
  try{mfaStatus=await api('/auth/2fa');}catch(e){return;}
  el.innerHTML=mfaStatus.enabled?'':`<div class="verify-banner wait mfa-notice"><span class="vb-ic" aria-hidden="true" style="color:var(--gold)">${lockSVG(26)}</span><div class="vb-t"><b>Zabezpečte administraci dvoufázovým ověřením</b><span>Účet správce má přístup k dokladům a osobním údajům. Zapnutí zabere dvě minuty.</span></div><button class="btn btn-sm btn-gold" onclick="go('settings')">Zapnout</button></div>`;
}
/* ---------- INIT ---------- */
/* ---------- AUTO-UPDATE: obnovení stránky po novém deployi ---------- */
let appVersion=null;       // verze frontendu při prvním načtení
let updatePending=false;   // zjištěna nová verze → čeká na bezpečný okamžik k reloadu
let updateChecking=false;
async function fetchAppVersion(){
  try{
    const r=await fetch('/api/version',{cache:'no-store',credentials:'same-origin'});
    if(!r.ok)return null;
    const d=await r.json();
    return (d&&d.version)||null;
  }catch(e){return null;}
}
async function checkForUpdate(){
  if(updateChecking)return;
  updateChecking=true;
  try{
    const v=await fetchAppVersion();
    if(!v)return;
    if(appVersion===null){appVersion=v;return;}   // první úspěšná kontrola = výchozí verze
    if(v!==appVersion){updatePending=true;applyUpdateIfSafe();}
  }finally{updateChecking=false;}
}
/* reload jen v bezpečný okamžik — ne když uživatel píše nebo má otevřené modální okno */
function reloadIsSafe(){
  const ae=document.activeElement;
  if(ae&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)&&ae.type!=='checkbox'&&ae.type!=='radio')return false;
  if(document.body&&document.body.style.overflow==='hidden')return false; // otevřený modal/menu
  if(verifyFormDirty())return false; // rozepsaný formulář ověření
  return true;
}
let reloadScheduled=false;
function applyUpdateIfSafe(){
  if(!updatePending||!reloadIsSafe()||reloadScheduled)return false;
  reloadScheduled=true;
  // malé zpoždění (2-5 s), ať reload nepadne přesně do okamžiku, kdy server ještě dokončuje restart po deployi
  // (jinak hrozí, že stránka načte nové index.html, ale app.css/app.js ještě na chvíli neodpovídá — nestylovaná stránka)
  setTimeout(()=>location.reload(),2000+Math.random()*3000);
  return true;
}
function initAutoUpdate(){
  checkForUpdate();                 // zjisti a ulož aktuální verzi
  setInterval(checkForUpdate,60000); // periodická kontrola každou minutu
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden){applyUpdateIfSafe();checkForUpdate();} });
  window.addEventListener('focus',()=>{applyUpdateIfSafe();checkForUpdate();});
}
/* ---------- ADMIN: automatické obnovení žádostí o ověření (bez ručního refreshe) ---------- */
let lastVerSig=null,lastPendingVer=0,adminPolling=false;
async function pollAdminVerifications(){
  if(adminPolling||!(auth.loggedIn&&auth.role==='admin'))return;
  adminPolling=true;
  try{
    const r=await api('/verifications');
    if(!r||!Array.isArray(r.verifications))return;
    const list=r.verifications;
    const sig=list.map(v=>v.id+':'+v.status).join('|');
    if(sig===lastVerSig)return;
    const firstRun=lastVerSig===null;
    lastVerSig=sig;
    VERIFICATIONS=list;
    verSeq=VERIFICATIONS.reduce((m,v)=>Math.max(m,v.id||0),0);
    list.forEach(v=>{if(v.email){if(v.status==='approved'||v.status==='verified')cgStatusMap[v.email]='verified';else if(v.status==='rejected')cgStatusMap[v.email]='rejected';else if(v.status==='submitted')cgStatusMap[v.email]='submitted';}});
    renderNav();
    const av=activeView();
    if(av==='admin-verify')renderAdminVerify();
    else if(av==='admin-dash')renderAdminDash();
    const pend=pendingVerCount();
    if(!firstRun&&pend>lastPendingVer)toast('Nová žádost o ověření čeká na schválení.',null,shieldSVG(20));
    lastPendingVer=pend;
  }catch(e){}finally{adminPolling=false;}
}
function initAdminPoll(){
  // počáteční stav ze startu, ať se hned nezbytečně nepřekresluje
  lastVerSig=VERIFICATIONS.map(v=>v.id+':'+v.status).join('|');
  lastPendingVer=pendingVerCount();
  setInterval(pollAdminVerifications,12000);            // každých 12 s
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden)pollAdminVerifications(); });
  window.addEventListener('focus',pollAdminVerifications);
}
let authWatchBusy=false;
async function pollAuthSession(){
  if(authWatchBusy||!auth.loggedIn)return;
  authWatchBusy=true;
  try{
    const r=await fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store'});
    if(!r.ok){
      if(r.status===401||r.status===403)await forceLogout('Ucet byl odhlasen spravcem.');
      return;
    }
    const data=await r.json();
    if(!data||!data.user)await forceLogout('Ucet byl odhlasen spravcem.');
  }catch(e){}finally{authWatchBusy=false;}
}
function initAuthWatch(){
  setInterval(pollAuthSession,15000);
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden)pollAuthSession(); });
  window.addEventListener('focus',pollAuthSession);
}
/* ---------- NATIVNÍ MOBILNÍ APPKA (Capacitor) ----------
   Appka (mobile/) načítá tenhle stejný app.js jako web — Capacitor mu injektuje window.Capacitor,
   takže tady jde bezpečně (jen když běžíme v appce) doladit věci, co web nepotřebuje: barva
   stavového řádku a chování tlačítka Zpět (bez vlastního listeneru appka při "canGoBack=false"
   rovnou zabije proces; s dvojklikem je to šetrnější, jak bývá zvykem). */
function initNativeApp(){
  const cap=window.Capacitor;
  if(!cap||typeof cap.isNativePlatform!=='function'||!cap.isNativePlatform())return;
  const plugins=cap.Plugins||{};
  try{
    plugins.StatusBar&&plugins.StatusBar.setBackgroundColor({color:'#0A5A34'}).catch(()=>{});
    plugins.StatusBar&&plugins.StatusBar.setStyle({style:'DARK'}).catch(()=>{});
  }catch(e){}
  try{
    const CapApp=plugins.App;
    if(!CapApp)return;
    let lastBack=0;
    CapApp.addListener('backButton',(ev)=>{
      if(ev&&ev.canGoBack){window.history.back();return;}
      const now=Date.now();
      if(now-lastBack<2000){CapApp.exitApp();}
      else{lastBack=now;toast('Stiskněte znovu pro ukončení appky');}
    });
  }catch(e){}
}
async function initApp(){
  // appka přebírá vykreslování — statický obsah pro boty bez JS (viz server.js) už není potřeba
  const ssr=document.getElementById('ssrContent');
  if(ssr)ssr.remove();
  try{
    const url=new URL(window.location.href);
    const reset=url.searchParams.get('reset');
    if(reset)resetPwToken=reset;
    const changeEmail=url.searchParams.get('changeEmail');
    if(changeEmail)changeEmailToken=changeEmail;
  }catch(e){}
  initTheme();
  // rok v patičce ať se aktualizuje sám
  {const fy=document.getElementById('footYear');if(fy)fy.textContent=new Date().getFullYear();}
  // reveal hned na začátku — statické prvky (hero karty atd.) se schovají okamžitě,
  // takže neproblikne obsah dřív, než se napojí scroll efekt. Dynamický obsah doplní druhé volání níže.
  initReveal();
  // Pokud přicházíme z odkazu pro reset hesla, přepni na okno okamžitě
  // a token rovnou ověř — ať se nezobrazuje úvodní stránka ani formulář
  // dřív, než víme, jestli je odkaz platný.
  if(resetPwToken){
    await go('reset-password');
    // Schovej políčka, dokud token neověříme, ať neproblikne formulář.
    document.getElementById('resetPwFields').style.display='none';
    document.getElementById('resetPwDone').style.display='none';
    document.getElementById('resetPwInvalid').style.display='none';
    try{
      await api('/auth/reset-password/validate',{method:'POST',body:{token:resetPwToken}});
      resetPwTokenValid=true;
      document.getElementById('resetPwFields').style.display='';
    }catch(e){
      resetPwTokenValid=false;
      document.getElementById('resetPwInvalid').style.display='block';
      document.getElementById('resetPwInvalidText').textContent=(e&&e.message)||'Požádejte prosím o nový odkaz pro obnovu hesla.';
    }
  }
  if(changeEmailToken){
    await go('change-email');
    document.getElementById('changeEmailStepNew').style.display='none';
    document.getElementById('changeEmailStepCode').style.display='none';
    document.getElementById('changeEmailDone').style.display='none';
    document.getElementById('changeEmailInvalid').style.display='none';
    try{
      const r=await api('/auth/change-email/validate',{method:'POST',body:{token:changeEmailToken}});
      changeEmailTokenValid=true;
      changeEmailCurrent=r.currentEmail||'';
      changeEmailPending=r.newEmail||'';
      document.getElementById('changeEmailCurrent').textContent=changeEmailCurrent||'-';
      if(r.codeSent&&changeEmailPending){
        document.getElementById('changeEmailTarget').textContent=changeEmailPending;
        document.getElementById('changeEmailStepCode').style.display='';
      }else{
        document.getElementById('changeEmailStepNew').style.display='';
      }
    }catch(e){
      changeEmailTokenValid=false;
      document.getElementById('changeEmailInvalid').style.display='block';
      document.getElementById('changeEmailInvalidText').textContent=(e&&e.message)||'Požádejte prosím o nový odkaz pro změnu e-mailu.';
    }
  }
  // data a přihlášení se stahují souběžně (dřív postupně → o jedno kolo sítě pomalejší start na mobilu)
  const bootP=api('/bootstrap');bootP.catch(()=>{});
  try{const m=await api('/auth/me');
    if(m.user){auth.loggedIn=true;auth.name=m.user.name;auth.titul=m.user.titul||'';auth.phone=m.user.phone||null;auth.email=m.user.email;auth.role=m.user.role||'family';auth.photo=m.user.photo||null;auth.publicId=m.user.publicId||null;auth.emailVerified=!!m.user.emailVerified;
      if(m.user.settings)Object.assign(appSettings,m.user.settings);}
  }catch(e){console.warn('auth/me',e.message);}
  try{await bootstrap(bootP);}catch(e){console.error('bootstrap',e);toast('Nepodařilo se načíst data z databáze. Zkontrolujte připojení.','declined');}
  updateAuthUI();
  renderEmailVerifyBanner();
  loadEduPartners();
  renderHome();renderFilters();bindSearchLocationAutocomplete();renderCare();renderCalendar();
  document.querySelectorAll('select').forEach(enhanceSelect);
  document.querySelectorAll('input[type=date]').forEach(enhanceDateInput);
  document.querySelectorAll('input[type=time]').forEach(enhanceTimeInput);
  initReveal();
  // deep-link: lze otevřít přímo konkrétní stránku přes reálnou SEO cestu (/pecovatelka/..., /jak-to-funguje...)
  // nebo (starší appka/sdílené odkazy) přes #hash
  let deep='';
  try{deep=(location.hash||'').replace(/^#/,'').split('?')[0];}catch(e){}
  let pathname='';
  try{pathname=czPath(location.pathname||'');}catch(e){}
  const slugMatch=/^\/pecovatelka\/([^/]+)\/?$/.exec(pathname);
  const pathView=viewForPath(pathname);
  if(cityFromPath){
    const slugOf=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
    const cityOf=v=>String(v||'').split(',')[0].trim().replace(/\s*[-–]?\s*\d+$/,'').trim();
    const c=CAREGIVERS.find(x=>slugOf(cityOf(x.loc))===cityFromPath);
    const locEl=document.getElementById('loc');
    if(c&&locEl){locEl.value=cityOf(c.loc);setTimeout(()=>{try{renderCare();}catch(e){}},0);}
  }
  if(!resetPwToken&&!changeEmailToken&&slugMatch){await openProfileBySlug(decodeURIComponent(slugMatch[1]));}
  else if(!resetPwToken&&!changeEmailToken&&pathView){await go(pathView);}
  else if(!resetPwToken&&!changeEmailToken&&deep&&deep.indexOf('legal-')===0&&LEGAL[deep.slice(6)])openLegal(deep.slice(6),{direct:true});
  else if(!resetPwToken&&!changeEmailToken&&deep&&deep.indexOf('u-')===0){await openProfileByToken(parseAccountToken(deep));}
  else if(!resetPwToken&&!changeEmailToken&&deep&&deep.indexOf('order-detail-')===0&&auth.loggedIn){
    const oid=Number(deep.slice('order-detail-'.length));
    if(!(await openOrderDetailByOid(oid)))await go(landingView());
  }
  else if(!resetPwToken&&!changeEmailToken&&deep&&(document.getElementById('view-'+deep)||isDeferredView(deep)))await go(deep);
  else if(!resetPwToken&&!changeEmailToken&&auth.loggedIn)await go(landingView());
  // návrat ze Stripe Checkout (#pricing?paid=1 / ?canceled=1)
  if(!resetPwToken&&!changeEmailToken)handleBillingReturn();
  // výchozí stav historie, aby hned fungovalo tlačítko Zpět
  try{
    const active=document.querySelector('.view.active');
    const v=active?active.id.replace('view-',''):'home';
    const changed=!history.state||history.state.view!==v
      ||(v==='legal'&&history.state.legalKey!==legalCurrentKey)
      ||(v==='profile'&&history.state.token!==state.profileToken)
      ||(v==='guide'&&history.state.guideSlug!==guideArticleSlug);
    if(changed){
      const p=pathForView(v);
      history.replaceState(stateForView(v),'',(p||'/')+(p?'':'#'+hashForView(v)));
    }
  }catch(e){}
  initAutoUpdate();
  initAdminPoll();
  initAuthWatch();
  initPresencePing();
  initChatWatch();
  initRealtime();
  initNativeApp();
}
function hideAppLoader(){
  const el=document.getElementById('appLoader');
  if(el){el.classList.add('hide');el.setAttribute('aria-hidden','true');}
  // úvodní animace hero se spustí až teď, ne schovaná pod načítací obrazovkou
  requestAnimationFrame(()=>document.documentElement.classList.add('zv-intro'));
}

/* ---------- OVĚŘENÍ E-MAILU ---------- */
/* zobrazí chybu z API; pokud je to zamítnutí kvůli neověřenému e-mailu, rovnou nabídne modal na zadání kódu */
function toastApiError(e,fallback){
  toast((e&&e.message)||fallback||'Něco se nepovedlo.','declined');
  if(e&&e.reason==='email_not_verified')setTimeout(()=>openEmailVerify(),300);
}
function renderEmailVerifyBanner(){
  const el=document.getElementById('emailVerifyBanner');
  if(el)el.hidden=!(auth.loggedIn&&auth.role!=='admin'&&!auth.emailVerified);
}
let emailVerifyPrompted=false;    // okno už jsme v téhle návštěvě jednou sami otevřeli
let emailVerifyAfter=null;        // co udělat po potvrzení e-mailu (odeslat rozdělanou žádost)
/* opts.fresh = kód právě odešel (registrace), opts.after = co udělat po potvrzení */
function openEmailVerify(opts){
  const modal=document.getElementById('emailVerifyModal');if(!modal)return;
  emailVerifyAfter=(opts&&opts.after)||null;
  document.getElementById('emailVerifyTarget').textContent=auth.email||'';
  document.getElementById('emailVerifyCode').value='';
  document.getElementById('emailVerifyErr').textContent='';
  const why=document.getElementById('emailVerifyWhy');
  if(why){why.hidden=!emailVerifyAfter;}
  modal.classList.add('open');document.body.style.overflow='hidden';
  setTimeout(()=>{const inp=document.getElementById('emailVerifyCode');if(inp)inp.focus();},60);
  if(!(opts&&opts.fresh))ensureEmailVerifyCode();
}
/* starý kód vypršel → server pošle sám nový; e-mail mezitím potvrzený na jiném zařízení → okno se zavře */
async function ensureEmailVerifyCode(){
  try{
    const r=await api('/auth/verify-email/ensure',{method:'POST'});
    if(r&&r.alreadyVerified)emailVerifyDone(true);
    else if(r&&r.sent)toast('Předchozí kód už neplatil, poslali jsme vám nový.','success');
  }catch(e){console.warn('[verify-email]',e.message);}
}
function closeEmailVerify(){
  const modal=document.getElementById('emailVerifyModal');if(!modal)return;
  modal.classList.remove('open');document.body.style.overflow='';
  emailVerifyAfter=null;
}
function emailVerifyDone(silent){
  const after=emailVerifyAfter;
  auth.emailVerified=true;
  renderEmailVerifyBanner();
  closeEmailVerify();
  if(after){after();return;}
  const st=auth.role==='caregiver'?cgStatus():'';
  const onForm=document.getElementById('view-cg-verify')?.classList.contains('active');
  const next=auth.role==='caregiver'&&(st==='pending'||st==='rejected');
  if(!silent)toast(next?'E-mail je potvrzený. Teď prosím vyplňte ověření.':'E-mail byl ověřen. Děkujeme!','success');
  if(next&&!onForm)go('cg-verify');
}
async function submitEmailVerifyCode(){
  const code=(document.getElementById('emailVerifyCode').value||'').replace(/\D/g,'');
  const err=document.getElementById('emailVerifyErr');if(err)err.textContent='';
  if(!code){if(err)err.textContent='Zadejte ověřovací kód.';return;}
  try{
    await api('/auth/verify-email',{method:'POST',body:{code}});
    emailVerifyDone();
  }catch(e){
    if(err)err.textContent=e.message||'Ověření se nezdařilo.';
  }
}
async function resendEmailVerifyCode(){
  try{
    await api('/auth/verify-email/resend',{method:'POST'});
    toast('Poslali jsme nový kód na váš e-mail.','success');
  }catch(e){
    toast(e.message||'Kód se nepodařilo poslat.','declined');
  }
}

/* ---------- NÁPOVĚDNÝ CHAT (OpenAI) — plovoucí bublina, funguje i nepřihlášeným ---------- */
let helpChatConfigured=false;
let helpChatOpen=false;
let helpChatMessages=[];
let helpChatBusy=false;
let helpChatHistoryLoadedFor=undefined; // e-mail, pro který je historie natažená (undefined = ještě nikdy)
const HELP_CHAT_GREETING={role:'assistant',content:'Ahoj! Jsem asistent ZENVORIA. Zeptejte se mě na cokoli o tom, jak appka funguje — registrace, ověření, tarify, objednávání péče, nebo třeba na konkrétní pečující a jejich ceny…'};
function renderHelpChatButton(){
  const wrap=document.getElementById('helpChatWidget');
  if(wrap)wrap.hidden=!helpChatConfigured;
}
async function toggleHelpChat(force){
  const panel=document.getElementById('helpChatPanel');
  if(!panel)return;
  helpChatOpen=force!=null?force:!helpChatOpen;
  panel.hidden=!helpChatOpen;
  if(!helpChatOpen)return;
  // přihlášenému natáhni jeho dřívější historii ze serveru (jednou za přihlášení); host má historii jen v prohlížeči
  const forEmail=auth.loggedIn?auth.email:null;
  if(helpChatHistoryLoadedFor!==forEmail){
    helpChatHistoryLoadedFor=forEmail;
    helpChatMessages=[];
    if(forEmail){
      try{
        const r=await api('/help-chat/history');
        if(((r&&r.messages)||[]).length)helpChatMessages=r.messages;
      }catch(e){/* nevadí, začne se nanovo */}
    }
  }
  if(!helpChatMessages.length)helpChatMessages.push(HELP_CHAT_GREETING);
  renderHelpChatMessages();
  setTimeout(()=>{const inp=document.getElementById('helpChatInput');if(inp)inp.focus();},60);
}
function renderHelpChatMessages(){
  const body=document.getElementById('helpChatBody');
  if(!body)return;
  body.innerHTML=helpChatMessages.map(m=>`<div class="hc-msg ${m.role==='user'?'me':'bot'}">${esc(m.content)}</div>`).join('')
    +(helpChatBusy?'<div class="hc-msg bot hc-typing"><span></span><span></span><span></span></div>':'');
  body.scrollTop=body.scrollHeight;
}
function sendHelpChatMessage(e){
  if(e)e.preventDefault();
  if(helpChatBusy)return false;
  const inp=document.getElementById('helpChatInput');
  const text=(inp.value||'').trim();
  if(!text)return false;
  inp.value='';
  helpChatMessages.push({role:'user',content:text});
  helpChatBusy=true;
  renderHelpChatMessages();
  api('/help-chat',{method:'POST',body:{messages:helpChatMessages}}).then(r=>{
    helpChatBusy=false;
    helpChatMessages.push({role:'assistant',content:(r&&r.reply)||'Omlouvám se, teď nemůžu odpovědět. Zkuste to prosím znovu.'});
    renderHelpChatMessages();
  }).catch(e2=>{
    helpChatBusy=false;
    helpChatMessages.push({role:'assistant',content:'Omlouvám se, něco se pokazilo ('+(e2.message||'zkuste to prosím znovu')+').'});
    renderHelpChatMessages();
  });
  return false;
}

initApp().catch(e=>console.error('initApp',e)).finally(hideAppLoader);

/* =====================================================================
   MODERNÍ VRSTVA POHYBU (2026-12)
   - obsah se při scrollu plynule objevuje (i na dynamicky vykreslených stránkách)
   - karty mají světelný odlesk pod kurzorem
   - ukazatel posunu stránky, nekonečný pás výhod na úvodu
   Při systémovém „omezit pohyb“ se nic z toho nezapne.
   ===================================================================== */
(function zvMotion(){
  const reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // pás výhod: zdvojit obsah, aby animace navazovala bez mezery
  const track=document.querySelector('.zv-mq-track');
  if(track&&!track.dataset.dup){track.dataset.dup='1';track.innerHTML+=track.innerHTML;}
  if(reduce||!('IntersectionObserver'in window))return;
  const root=document.documentElement;root.classList.add('zv-motion');

  const RV=['.zv-about h2','.zv-about-body > *','.zv-sec-title','.zv-sec-head > p','.zv-aud-grid > .aud','#servGrid > .zv-svc','.zv-voice','.zv-values-row > .zv-val',
    '.view .page-head','.view .sec-head','.ht-card','.howto-switch','.howto-guide','.howto-cta','.care-card','.plan-card','.guide-card','.cj-card','.zv-cta-card','footer .foot-grid > div',
    '.dash-head','.stat-grid > .stat','.panel','.order','.req','.qa-item','.cj-card'];
  const SPOT=['.aud','.care-card','.ht-card','.plan-card','.guide-card','.cj-card','.stat','.panel','.req'];
  // animace jen při otevření stránky — prvky překreslené později (obnova dat) se ukážou hned, ať nic nebliká
  let shownAt=Date.now();
  const mark=()=>{shownAt=Date.now();};
  ['go','updateAuthUI'].forEach(fn=>{const orig=window[fn];if(typeof orig==='function')window[fn]=function(){mark();return orig.apply(this,arguments);};});
  const rvSel=RV.join(','),spotSel=SPOT.join(',');
  const io=new IntersectionObserver(es=>{es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('zv-in');if(e.target.matches('.stat-grid > .stat'))countUp(e.target);io.unobserve(e.target);}});},{threshold:.12,rootMargin:'0px 0px -6% 0px'});
  // čísla ve statistikách naskočí (jen jednoduchá čísla; když je aplikace mezitím přepíše, odpočet se zastaví)
  function countUp(card){
    const el=card.querySelector('.sv');if(!el||el.dataset.zvCount)return;el.dataset.zvCount='1';
    if(el.children.length)return;
    const txt=el.textContent,m=txt.match(/^(\D*?)(\d[\d\u00a0 ]*(?:[.,]\d+)?)(.*)$/s);if(!m)return;
    const num=m[2].replace(/[\u00a0 ]+$/,''),tail=m[2].slice(num.length)+m[3];
    const raw=num.replace(/[\u00a0 ]/g,''),dec=(raw.split(/[.,]/)[1]||'').length,target=parseFloat(raw.replace(',','.'));
    if(!isFinite(target)||target===0)return;
    const sep=num.includes(',')?',':'.',fmt=(v)=>{const f=v.toFixed(dec).split('.');f[0]=f[0].replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0');return f.join(sep);};
    const t0=performance.now(),D=900;let last='';
    const step=(now)=>{if(last&&el.textContent!==last)return;const u=Math.min(1,(now-t0)/D),e=1-Math.pow(1-u,3);
      last=m[1]+fmt(target*e)+tail;el.textContent=last;if(u<1)requestAnimationFrame(step);else el.textContent=txt;};
    requestAnimationFrame(step);
  }
  function scan(){
    document.querySelectorAll(rvSel).forEach(el=>{
      if(el.dataset.zvRv)return;
      if(el.closest('.modal,.zv-float,#cookieBar,.toast'))return;
      el.dataset.zvRv='1';
      if(Date.now()-shownAt>2500){if(el.matches('.stat-grid > .stat'))countUp(el);return;}
      // zpoždění podle pořadí mezi sourozenci stejného typu (max. 6 kroků)
      const sibs=el.parentElement?Array.from(el.parentElement.children).filter(x=>x.matches(rvSel)):[el];
      el.style.setProperty('--rv-d',(Math.min(Math.max(0,sibs.indexOf(el)),6)*0.08)+'s');
      el.classList.add('zv-rv');io.observe(el);
    });
    document.querySelectorAll(spotSel).forEach(el=>{if(!el.classList.contains('zv-spot'))el.classList.add('zv-spot');});
  }
  let pend=0;const queue=()=>{if(!pend)pend=requestAnimationFrame(()=>{pend=0;scan();});};
  scan();
  new MutationObserver(queue).observe(document.body,{childList:true,subtree:true});

  // světelný odlesk karet pod kurzorem
  if(window.matchMedia('(hover:hover)').matches){
    document.addEventListener('pointermove',e=>{
      const el=e.target&&e.target.closest&&e.target.closest('.zv-spot');if(!el)return;
      const r=el.getBoundingClientRect();
      el.style.setProperty('--mx',(e.clientX-r.left)+'px');el.style.setProperty('--my',(e.clientY-r.top)+'px');
    },{passive:true});
  }

  // ukazatel posunu stránky
  const bar=document.createElement('div');bar.id='zvProgress';bar.setAttribute('aria-hidden','true');document.body.appendChild(bar);
  let raf=0;
  const upd=()=>{raf=0;const h=document.documentElement.scrollHeight-window.innerHeight;bar.style.transform=`scaleX(${h>0?Math.min(1,window.scrollY/h):0})`;};
  window.addEventListener('scroll',()=>{if(!raf)raf=requestAnimationFrame(upd);},{passive:true});
  window.addEventListener('resize',()=>{if(!raf)raf=requestAnimationFrame(upd);},{passive:true});
  upd();
})();

/* úvod: ukázka aplikace — kroky se samy střídají, kliknutím se přepne */
const ZV_STEP_MS=4200;
let zvAppIdx=0,zvAppTimer=null,zvAppVisible=false;
function zvAppShowGo(i,auto){
  const list=document.querySelectorAll('#zvSteps li');if(!list.length)return;
  const imgs=document.querySelectorAll('.zv-phone-scr img');
  const n=list.length;i=((i%n)+n)%n;
  imgs.forEach((im,k)=>{im.classList.toggle('was',k===zvAppIdx&&k!==i);im.classList.toggle('on',k===i);});
  list.forEach((li,k)=>{li.classList.toggle('on',k===i);li.classList.remove('run');});
  const tag=document.getElementById('zvPhoneTag');if(tag)tag.classList.toggle('cg',list[i].dataset.role==='cg');
  zvAppIdx=i;
  clearTimeout(zvAppTimer);
  const reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(!reduce&&zvAppVisible){void list[i].offsetWidth;list[i].classList.add('run');zvAppTimer=setTimeout(()=>zvAppShowGo(zvAppIdx+1,true),ZV_STEP_MS);}
  if(!auto)imgs.forEach(im=>{if(im.loading==='lazy')im.loading='eager';});
}
(function(){
  const sec=document.getElementById('zvAppShow');if(!sec)return;
  document.documentElement.style.setProperty('--zv-step',ZV_STEP_MS/1000+'s');
  if(!('IntersectionObserver'in window)){zvAppVisible=true;zvAppShowGo(0,true);return;}
  new IntersectionObserver(es=>{const v=es[0].isIntersecting;if(v===zvAppVisible)return;zvAppVisible=v;
    if(v){document.querySelectorAll('.zv-phone-scr img').forEach(im=>{im.loading='eager';});zvAppShowGo(zvAppIdx,true);}else clearTimeout(zvAppTimer);},{threshold:.35}).observe(sec);
})();
