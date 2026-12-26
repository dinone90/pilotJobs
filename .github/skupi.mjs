// Pokreće se na GitHubu svaki dan i gradi site/index.html
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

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

async function stranica(url) {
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
  } catch (e) { out.greska = e.message; }
  return out;
}

let stanje = {};
try { stanje = JSON.parse(readFileSync("stanje.json", "utf8")); } catch {}
const danas = new Date().toISOString().slice(0, 10);
const rezultati = [];
for (let i = 0; i < IZVORI.length; i += 8) rezultati.push(...await Promise.all(IZVORI.slice(i, i + 8).map(izvor)));
const prviPut = !Object.keys(stanje).length;
for (const r of rezultati) for (const o of r.oglasi) {
  stanje[o.url] ??= prviPut ? "2000-01-01" : danas;
  o.novo = (Date.parse(danas) - Date.parse(stanje[o.url])) / 864e5 < 3;
}
writeFileSync("stanje.json", JSON.stringify(stanje));

const e = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const kartice = rezultati.sort((a, b) => b.oglasi.length - a.oglasi.length).map(r =>
  `<article><h2><a href="${e(r.url)}">${e(r.ime)}</a> <small>${e(r.drzava)}</small></h2>` +
  (r.greska ? `<p>Nije dohvaćeno (${e(r.greska)}), otvori ručno.</p>` : r.oglasi.length ? "" : "<p>Nema prepoznatih oglasa, provjeri ručno.</p>") +
  `<ul>${r.oglasi.map(o => `<li>${o.novo ? "<b>NOVO</b> " : ""}<a href="${e(o.url)}">${e(o.title)}</a></li>`).join("")}</ul></article>`).join("");

mkdirSync("site", { recursive: true });
writeFileSync("site/index.html", `<!doctype html><html lang="hr"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Pilot poslovi</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui;max-width:720px;margin:auto;padding:16px}
input{font:inherit;width:100%;box-sizing:border-box;padding:8px}article{border-top:1px solid #8886;padding:8px 0}h2{font-size:1.1rem}b{color:#d0342c}</style>
<h1>Pilot poslovi</h1><p>Zadnja provjera: ${danas}</p><input id="q" placeholder="Traži: država, firma, cadet, NOVO">
${kartice}
<script>q.oninput=()=>document.querySelectorAll("article").forEach(a=>a.hidden=!a.textContent.toLowerCase().includes(q.value.toLowerCase()))</script></html>`);
console.log(rezultati.length, "izvora,", rezultati.filter(r => r.greska).length, "s greškom");
