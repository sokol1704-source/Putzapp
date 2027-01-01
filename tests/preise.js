'use strict';
// Angebotspreise: Richtwerte, eigene Preise, alte Angebote und sichtbare Eingabefelder. Optional: BILDER=/ordner
const { chromium, devices } = require('playwright');
const BILDER = process.env.BILDER;
let gut = 0; let falsch = 0;
const pruefe = (name, ist, soll = true) => { if (JSON.stringify(ist) === JSON.stringify(soll)) gut++; else { falsch++; console.log(`FALSCH ${name}: ist ${JSON.stringify(ist)}, soll ${JSON.stringify(soll)}`); } };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['Pixel 7'], deviceScaleFactor: BILDER ? 2 : 1, locale: 'de-DE', reducedMotion: 'reduce', serviceWorkers: 'block' })).newPage(); p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => pruefe(`Fehler: ${e.message}`, false));
  await p.addInitScript(() => { try { sessionStorage.setItem('splash', '1'); } catch {} });
  await p.goto('http://localhost:8765/'); await p.waitForTimeout(700);
  const start = async (kalk, mehr = {}) => {
    await p.evaluate(async ([kalk, mehr]) => { await DB.put('settings', { id: 'main', firma: 'Test', inhaber: 'A B', strasse: 'X', plzOrt: 'Y', steuernummer: '1', kalkV3: true, einfuehrung: true, einfuehrungVersion: 99, kalk, ...mehr }); }, [kalk, mehr]);
    await p.reload(); await p.waitForTimeout(600);
    return p.evaluate(() => S.kalk);
  };
  const alt = { proEtage: 1200, aufzug: 800, keller: 1500, dachboden: 1000, aussen: 1000, muellplatz: 700 };
  pruefe('Eigene Preise bleiben', await start({ ...alt, proEtage: 1350, keller: 900 }), { ...alt, proEtage: 1350, keller: 900 });
  await start(alt);
  await p.evaluate(async () => {
    for (const s of ['customers', 'angebote']) await DB.clear(s);
    await DB.put('customers', { id: 'k', name: 'Hausverwaltung Test', strasse: 'A 1', plzOrt: '1 B' });
    await DB.put('angebote', { id: 'a', nummer: 'AN-1', datum: '2026-12-01', status: 'offen', kundeId: 'k', monatspreis: 21000, empfaenger: { name: 'Hausverwaltung Test' }, objekt: { strasse: 'W 1', plzOrt: '1 B', etagen: 4, eingaenge: 1 }, intervallTage: 7, optionen: [], km: 0, positionen: [], leistungen: ['Fegen'], zusatz: [], winterPreis: 0, kalk: { proEtage: 1200, aufzug: 800, keller: 1500, dachboden: 1000, aussen: 1000, muellplatz: 700 } });
    location.hash = '#/angebot/neu';
  });
  await p.waitForTimeout(600);
  const preis = async () => (await p.innerText('#angebotInfo b')).replace(/\u00a0/g, ' ');
  const wahl = (k) => p.evaluate((x) => { document.querySelector(`[name=opt_${x}]`).click(); }, k);
  pruefe('4 Etagen, jede Woche', await preis(), '210,00 €');
  await wahl('keller'); await wahl('muellplatz');
  pruefe('mit Keller und Mülltonnenplatz', await preis(), '305,00 €');
  await p.evaluate(() => { const r = document.querySelector('[name=intervall][value="14"]'); r.click(); });
  pruefe('alle 2 Wochen', await preis(), '155,00 €');
  await p.evaluate(() => document.querySelector('[name=intervall][value="7"]').click());
  await p.evaluate(() => document.querySelectorAll('.form-grp').forEach((d, i) => { d.open = i < 2; }));
  pruefe('Eingabefelder heben sich ab', await p.evaluate(() => getComputedStyle(document.querySelector('[name=k_proEtage]')).backgroundColor !== getComputedStyle(document.querySelector('[name=k_proEtage]').closest('details')).backgroundColor));
  if (BILDER) { await p.evaluate(() => window.scrollTo(0, document.querySelector('#calc').closest('details').getBoundingClientRect().top + scrollY - 100)); await p.waitForTimeout(300); await p.screenshot({ path: `${BILDER}/preise.png` }); }
  await p.evaluate(() => { location.hash = '#/angebot/a/bearbeiten'; }); await p.waitForTimeout(600);
  pruefe('Altes Angebot behält seinen Preis', await preis(), '210,00 €');
  console.log(falsch ? `${falsch} falsch, ${gut} richtig` : `alles ok, ${gut} Prüfungen richtig`);
  await b.close(); process.exitCode = falsch ? 1 : 0;
})().catch((e) => { console.log('ABBRUCH', e.message); process.exit(1); });
