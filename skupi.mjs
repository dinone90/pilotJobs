// Pokreće se na GitHubu svaki dan i gradi site/index.html
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { chromium } from "playwright";
const preglednik = await chromium.launch();

// Ime|Država|adresa   (dodaj svoje retke)
const IZVORI = `
Enter Air|Poljska|https://fly.enterair.pl/en/about-us/career/cockpit-crew/
Wizz Air|Mađarska|https://careers.wizzair.com/go/Pilot-Jobs/5258601/
Ryanair|Irska|https://careers.ryanair.com/pilots/
Transavia|Nizozemska|https://werkenbijtransavia.com/l/en/first-officer-transavia
SunExpress|Turska|https://hr.sunexpress.com/Pages/pgCockpitGeneralInformation
Aegean|Grčka|https://jobs.aegeanair.com/
Condor|Njemačka|https://www.career.aero/condor
Eurowings|Njemačka|https://www.career.aero/eurowings/en/job/list
Binter|Španjolska|https://trabajaconnosotros.bintercanarias.com/jobs/piloto
Air Europa|Španjolska|https://vacantes.aireuropa.com/jobs
Jet2|UK|https://jet2careers.com/pilot-careers/
airBaltic|Latvija|https://careers.airbaltic.com/en/teams/pilots
Luxair|Luksemburg|https://www.luxair.lu/en/pilot/
LOT|Poljska|https://www.lot.com/pl/pl/kariera/praca-w-samolocie/pilot-samolotu
Norwegian|Norveška|https://careers.norwegian.com/go/Pilots/777702/
easyJet|UK|https://careers.easyjet.com/en/career-areas/pilots
Smartwings|Češka|https://www.smartwings.com/en/career/
Croatia Airlines|Hrvatska|https://www.croatiaairlines.com/
Trade Air|Hrvatska|https://www.trade-air.com/
Cyprus Airways|Cipar|https://www.cyprusairways.com/
Loganair|UK|https://www.loganair.co.uk/
Aurigny|Guernsey|https://www.aurigny.com/
Skybus|UK|https://www.islesofscilly-travel.co.uk/
Air Charter Scotland|UK|https://www.aircharterscotland.com/
DAT|Danska|https://dat.dk/
Widerøe|Norveška|https://www.wideroe.no/
Sundt Air|Norveška|https://www.sundtair.com/
Amapola Flyg|Švedska|https://www.amapola.nu/
FAI|Njemačka|https://www.fai.ag/
Arcus Air|Njemačka|https://www.arcus-air.de/
GlobeAir|Austrija|https://www.globeair.com/
Luxaviation|Luksemburg|https://www.luxaviation.com/
VistaJet|Europa|https://www.vistajet.com/
NetJets Europe|Europa|https://www.netjets.com/
Hi Fly|Portugal|https://www.hifly.aero/
SkyAlps|Italija|https://www.skyalps.com/
ASL Airlines|Europa|https://www.aslaviationholdings.com/
Skydive Luzern|Švicarska|https://www.skydive-luzern.ch/
AllFlyingJobs|Portali|https://www.allflyingjobs.com/pilot-jobs/location/europe
Pilot Career Center|Portali|https://pilotcareercenter.com/NEW-PILOTS/EUROPE-UK
PilotNetwork|Portali|https://www.pilotnetwork.es/en/pilot-jobs-first-officer-and-captain
AVWRK turboprop|Portali|https://avwrk.com/turbopropjobs.html
Low Time Pilots|Portali|https://www.lowtimepilots.com/low_time_pilot_jobs.html
`.trim().split("\n").map(r => r.split("|"));

const PILOT = /pilot|first officer|co-?pilot|cadet|second officer|flight crew|cockpit|copiloto/i;
const KARIJERA = /career|jobs?\b|vacanc|join|karijer|zaposl|karriere|stellen|empleo|recruit|work.with/i;

async function obicno(url) {
  const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (pracenje oglasa)" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const html = await r.text();
  return [...html.matchAll(/<a\b[^>]*?href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)].flatMap(m => {
    try {
      const u = new URL(m[1].replaceAll("&amp;", "&"), r.url);
      if (!u.protocol.startsWith("http")) return [];
      return [{ url: u.href, title: m[2].replace(/<[^>]*>/g, " ").replaceAll("&amp;", "&").replace(/\s+/g, " ").trim() }];
    } catch { return []; }
  });
}

async function uPregledniku(url) {
  const tab = await preglednik.newPage();
  try {
    const r = await tab.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
    if (r && r.status() >= 400) throw new Error("HTTP " + r.status());
    await tab.waitForTimeout(5000); // oglasi se često učitaju naknadno
    return await tab.$$eval("a[href]", a => a.filter(x => x.href.startsWith("http"))
      .map(x => ({ url: x.href, title: (x.textContent || "").replace(/\s+/g, " ").trim() })));
  } finally { await tab.close(); }
}

// Prvo brzi dohvat; preglednik ako ne uspije ili ne nađe pilotske poveznice
async function stranica(url) {
  let linkovi, greska;
  try { linkovi = await obicno(url); } catch (e) { greska = e; }
  if (linkovi?.some(l => PILOT.test(l.title))) return linkovi;
  try { return await uPregledniku(url); }
  catch (e) { if (linkovi) return linkovi; throw e; }
}

async function izvor([ime, drzava, url]) {
  const out = { ime, drzava, url, oglasi: [], greska: "" };
  try {
    const prva = await stranica(url);
    const dalje = [...new Set(prva.filter(l => KARIJERA.test(l.title + " " + l.url)).map(l => l.url))].slice(0, 4);
    const ostale = await Promise.allSettled(dalje.map(stranica));
    const sve = prva.concat(ostale.flatMap(x => x.value ?? []));
    const vidjeno = new Set();
    for (const l of sve)
      if (l.title.length > 8 && l.title.length < 140 && PILOT.test(l.title) && !vidjeno.has(l.url)) {
        vidjeno.add(l.url); out.oglasi.push(l);
      }
  } catch (e) { out.greska = e.message.split("\n")[0]; }
  return out;
}

let stanje = {};
try { stanje = JSON.parse(readFileSync("stanje.json", "utf8")); } catch {}
const danas = new Date().toISOString().slice(0, 10);
const rezultati = [];
for (let i = 0; i < IZVORI.length; i += 4) rezultati.push(...await Promise.all(IZVORI.slice(i, i + 4).map(izvor)));

// Otkrivanje novih poslodavaca preko Adzuna API-ja
const DRZAVE = { gb:["UK",["pilot","first officer"]], de:["Njemačka",["pilot","first officer"]], at:["Austrija",["pilot"]],
  ch:["Švicarska",["pilot"]], nl:["Nizozemska",["pilot","first officer"]], be:["Belgija",["pilot"]], fr:["Francuska",["pilote de ligne","first officer"]],
  it:["Italija",["pilota","first officer"]], es:["Španjolska",["piloto","first officer"]], pl:["Poljska",["pilot","first officer"]] };
const ZRAKOPLOVNI = /first officer|co-?pilot|second officer|captain|cadet|a3[2-5]0|b7[3-8]7|atr ?[47]2|king air|citation|pc-?12|airline|aircraft|flight|helicopter|linienpilot|pilote de ligne|pilota (di|d')|piloto (de )?(avi|l[ií]nea)|pilot(\/in)? *\(?[mwfd]\//i;
const NIJE = /drone|uav|project|projekt|plant|programme manager|simulator technician|harbour|maritime|formula|test rig/i;

async function adzuna() {
  const { ADZUNA_ID: id, ADZUNA_KEY: key } = process.env;
  if (!id || !key) { console.log("Adzuna ključevi nisu postavljeni, preskačem."); return []; }
  const firme = new Map(), vidjeno = new Set();
  for (const [kod, [drzava, pojmovi]] of Object.entries(DRZAVE)) for (const pojam of pojmovi) {
    try {
      const u = `https://api.adzuna.com/v1/api/jobs/${kod}/search/1?` + new URLSearchParams(
        { app_id:id, app_key:key, title_only:pojam, results_per_page:"50", max_days_old:"45", sort_by:"date" });
      const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error("HTTP " + r.status);
      for (const j of (await r.json()).results ?? []) {
        const title = j.title.replace(/<[^>]*>/g, "");
        if (vidjeno.has(j.id) || !ZRAKOPLOVNI.test(title) || NIJE.test(title)) continue;
        vidjeno.add(j.id);
        const ime = j.company?.display_name ?? "Nepoznat poslodavac", k = ime + drzava;
        if (!firme.has(k)) firme.set(k, { ime, drzava, url: j.redirect_url, oglasi: [], greska: "", auto: true });
        firme.get(k).oglasi.push({ title, url: j.redirect_url, kljuc: "adz:" + j.id });
      }
    } catch (e) { console.log("Adzuna", kod, e.message); }
  }
  console.log("Otkriveno poslodavaca:", firme.size);
  return [...firme.values()];
}
rezultati.push(...await adzuna());

// Google Alerts (RSS/Atom): ovdje dodaj adrese ostalih upozorenja
const FEEDOVI = ["https://www.google.com/alerts/feeds/00034568856378454603/2621448712630457451"];
const tekst = s => s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"')
  .replaceAll("&#39;", "'").replaceAll("&amp;", "&").replace(/<[^>]*>/g, "");
const alerts = { ime: "Google Alerts", drzava: "Europa", url: "https://www.google.com/alerts", oglasi: [], greska: "", auto: true };
for (const f of FEEDOVI) {
  try {
    const r = await fetch(f, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    for (const [, unos] of (await r.text()).matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
      const naslov = unos.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1];
      const href = unos.match(/<link href="([^"]+)"/)?.[1]?.replaceAll("&amp;", "&");
      if (!naslov || !href) continue;
      const url = new URL(href).searchParams.get("url") ?? href;
      if (url.startsWith("http")) alerts.oglasi.push({ title: tekst(naslov), url });
    }
  } catch (e) { alerts.greska = e.message; }
}
rezultati.push(alerts);
const prviPut = !Object.keys(stanje).length;
for (const r of rezultati) for (const o of r.oglasi) {
  stanje[o.kljuc ?? o.url] ??= prviPut ? "2000-01-01" : danas;
  o.novo = (Date.parse(danas) - Date.parse(stanje[o.kljuc ?? o.url])) / 864e5 < 3;
}
await preglednik.close();
writeFileSync("stanje.json", JSON.stringify(stanje));

// ocjena i napomena (prosinac 2026.)
const OCJENE = {
  "Enter Air":["da","FO od 200 h, frozen ATPL. Selekcija planirana za listopad 2026."],
  "Wizz Air":["da","Cadet FO od 140 h."], "Ryanair":["da","Cadet program ispod 700 h."],
  "Transavia":["uvjet","Svjež APS MCC, ICAO 6."], "SunExpress":["uvjet","Non-rated, dob 21–39."],
  "Aegean":["uvjet","Non-rated FO, EU pravo rada."], "Condor":["uvjet","Potreban njemački."],
  "Eurowings":["uvjet","Provjeri sate i jezik."], "Binter":["uvjet","Španjolski 4+."],
  "Air Europa":["uvjet","Španjolski 6."], "Jet2":["uvjet","Potrebna UK licenca."],
  "airBaltic":["uvjet","Prijave zatvorene u studenom."], "Luxair":["uvjet","U listopadu bez mjesta."],
  "LOT":["uvjet","Uvjeti nisu objavljeni."], "Norwegian":["ne","Non-rated traži 1500 h."],
  "easyJet":["ne","Non-rated traži 1000 h."], "Smartwings":["ne","Tražio type rating."]
};
for (const r of rezultati) [r.ocjena, r.napomena] = OCJENE[r.ime] ?? ["?", r.auto ? "otkriveno automatski" : ""];
const podaci = JSON.stringify(rezultati).replaceAll("<", "\\u003c");

mkdirSync("site", { recursive: true });
writeFileSync("site/index.html", `<!doctype html><html lang="hr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Pilot poslovi</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;700&family=Barlow:wght@400;600&display=swap">
<style>
:root{color-scheme:dark;--a:#ffc22e;--m:#93a8c4}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;color:#eef4ff;font:16px/1.45 Barlow,system-ui,sans-serif;background:radial-gradient(ellipse at top,#1d3a66,#070d18 65%) fixed #070d18}
main{max-width:1100px;margin:auto;padding:20px}
h1{font:700 clamp(3rem,12vw,6rem)/.9 'Barlow Condensed',sans-serif;margin:16px 0 4px;color:var(--a)}
.pista{height:6px;margin:16px 0;background:repeating-linear-gradient(90deg,#eef4ff 0 32px,transparent 32px 56px);animation:p 2s linear infinite}
@keyframes p{to{background-position:56px 0}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
.brojke,.alati{display:flex;flex-wrap:wrap;gap:10px}
.brojke div{flex:1;min-width:100px;background:#000a;border-radius:6px;padding:8px 14px;color:var(--m)}
.brojke b{display:block;font:700 2.4rem 'Barlow Condensed';color:var(--a)}
input,select{font:inherit;color:inherit;background:#0c1729;border:1px solid #345;border-radius:6px;padding:10px;min-width:0}
.alati{margin:16px 0}.alati>*{flex:1 1 170px}
#l{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(300px,100%),1fr));gap:14px}
article{background:#101d33;border:1px solid #263a5c;border-top:4px solid var(--c,#567);border-radius:10px;padding:14px;display:flex;flex-direction:column;gap:8px;transition:transform .15s}
article:hover{transform:translateY(-3px)}
.da{--c:#3ddc84}.uvjet{--c:var(--a)}.ne{--c:#8290a5}
h2{font:700 1.7rem/1 'Barlow Condensed';margin:0}small{color:var(--m)}a{color:#8cc8ff}
ul{margin:0;padding-left:18px;max-height:220px;overflow:auto}
mark{background:var(--a);border-radius:3px;padding:0 4px;font-weight:600}
</style></head><body><main>
<h1>PILOT POSLOVI</h1><small>Zadnja provjera: ${danas}</small><div class="pista"></div>
<div class="brojke" id="b"></div>
<div class="alati"><input id="q" placeholder="Traži firmu ili oglas"><select id="c"><option value="">Sve države</option></select>
<select id="f"><option value="">Sve</option><option value="da">Odgovara mi</option><option value="uvjet">Uz uvjet</option><option value="ne">Zasad ne</option><option value="auto">Otkrivene firme</option><option value="novo">Samo novo</option><option value="oglasi">S oglasima</option><option value="moje">Moje prijave</option></select></div>
<div id="l"></div><p id="p"></p><p><a href="https://www.adzuna.co.uk">Jobs by Adzuna</a></p></main>
<script>
const D=${podaci},$=i=>document.getElementById(i);
let M={};try{M=JSON.parse(localStorage.pilot||"{}")}catch{}
const save=()=>{try{localStorage.pilot=JSON.stringify(M)}catch{}};
const el=(t,x,c)=>{const n=document.createElement(t);if(x)n.textContent=x;if(c)n.className=c;return n};
const veza=(t,u)=>{const a=el("a",t);a.href=u;a.target="_blank";a.rel="noopener";return a};
const novo=r=>r.oglasi.some(o=>o.novo);
[...new Set(D.map(r=>r.drzava))].sort().forEach(x=>$("c").add(new Option(x,x)));
for(const [n,t] of [[D.length,"izvora"],[D.reduce((s,r)=>s+r.oglasi.length,0),"poveznica na oglase"],[D.reduce((s,r)=>s+r.oglasi.filter(o=>o.novo).length,0),"novih"],[D.filter(r=>r.greska).length,"za ručnu provjeru"]]){const d=el("div",t);d.prepend(el("b",n));$("b").append(d)}
const red={da:0,uvjet:1,"?":2,ne:3};
function draw(){
 const q=$("q").value.toLowerCase(),f=$("f").value,c=$("c").value;
 const L=D.filter(r=>(!c||r.drzava===c)&&(r.ime+r.oglasi.map(o=>o.title).join()).toLowerCase().includes(q)&&(!f||(f==="novo"?novo(r):f==="oglasi"?r.oglasi.length:f==="auto"?r.auto:f==="moje"?M[r.ime]?.s:r.ocjena===f)))
  .sort((a,b)=>novo(b)-novo(a)||red[a.ocjena]-red[b.ocjena]);
 $("l").textContent="";$("p").textContent=L.length?"":"Nema rezultata za ovaj filter.";
 for(const r of L){
  const a=el("article","",r.ocjena),h=el("h2"),ul=el("ul");h.append(veza(r.ime,r.url));
  a.append(h,el("small",r.drzava+(r.napomena?" · "+r.napomena:"")));
  for(const o of r.oglasi){const li=el("li");if(o.novo)li.append(el("mark","NOVO")," ");li.append(veza(o.title,o.url));ul.append(li)}
  a.append(r.oglasi.length?ul:el("small",r.greska?"Ručna provjera: "+r.greska:"Nema prepoznatih oglasa."));
  const s=el("select"),t=el("input");
  for(const x of ["","Prijavljen","Intervju","Odbijen"])s.add(new Option(x||"Status prijave",x));
  s.value=M[r.ime]?.s||"";s.onchange=()=>{M[r.ime]={...M[r.ime],s:s.value};save()};
  t.placeholder="Bilješka";t.value=M[r.ime]?.t||"";t.oninput=()=>{M[r.ime]={...M[r.ime],t:t.value};save()};
  a.append(s,t);$("l").append(a);
 }
}
$("q").oninput=$("c").onchange=$("f").onchange=draw;draw();
</script></body></html>`);
console.log(rezultati.length, "izvora,", rezultati.filter(r => r.greska).length, "s greškom");
