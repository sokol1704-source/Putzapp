'use strict';
// Fragebogen zur steuerlichen Erfassung: Beträge aus den Häusern, Frist, Eingaben, Haken, Erinnerung.
// Optional: BILDER=/ordner speichert Bildschirmfotos dort.
const { chromium, devices } = require('playwright');
const BILDER = process.env.BILDER;
let gut = 0; let falsch = 0;
const pruefe = (name, ist, soll = true) => { const ok = JSON.stringify(ist) === JSON.stringify(soll); if (ok) gut++; else { falsch++; console.log(`FALSCH ${name}: ist ${JSON.stringify(ist)}, soll ${JSON.stringify(soll)}`); } };
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['Pixel 7'], deviceScaleFactor: BILDER ? 2 : 1, locale: 'de-DE', reducedMotion: 'reduce', serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await c.newPage(); p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => pruefe(`Fehler: ${e.message}`, false));
  await p.addInitScript(() => { try { sessionStorage.setItem('splash', '1'); } catch {} });
  await p.clock.setFixedTime(new Date('2026-12-31T10:00:00'));
  await p.goto('http://localhost:8765/'); await p.waitForTimeout(500);
  await p.evaluate(async () => {
    for (const s of DB.stores) await DB.clear(s);
    await DB.put('settings', { id: 'main', firma: 'Testreinigung', inhaber: 'Max Peter Muster', strasse: 'Weg 1', plzOrt: '12345 Ort', steuernummer: '', kalkV3: true, einfuehrung: true, einfuehrungVersion: 99 });
    await DB.put('customers', { id: 'k', name: 'Hausverwaltung Test' });
    await DB.put('objects', { id: 'o', kundeId: 'k', strasse: 'Musterweg 5', plzOrt: '12345 Ort', abrechnung: 'monat', monatspauschale: 25000, aktiv: true, vertrag: { beginn: '2027-01-18' } });
  });
  await p.reload(); await p.waitForTimeout(500);
  const geh = async (h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(450); };
  const wert = (id) => p.$eval(`[data-zeile="${id}"]`, (e) => e.querySelector('.elz-wert b')?.textContent || '');
  const text = async () => (await p.evaluate(() => document.querySelector('main').textContent)).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');

  await geh('#/'); pruefe('Startseite erinnert', (await text()).includes('Fragebogen fürs Finanzamt'));
  await geh('#/buchhaltung'); await p.click('a[href="#/fragebogen"]'); await p.waitForTimeout(450);
  let t = await text();
  pruefe('Beginn vom Vertrag, Frist', [await p.inputValue('#fbBeginn'), t.includes('Übernommen vom Vertragsbeginn'), t.includes('18.02.2027')], ['2027-01-18', true, true]);
  pruefe('Beträge', [await wert('umsatz1'), await wert('umsatz2'), await wert('gewinn1'), await wert('gewinn2')], ['2863', '3000', '2200', '2400']);
  pruefe('Felder', [await wert('name'), await wert('vorname'), await wert('beginn'), await wert('ku'), await wert('form')], ['Muster', 'Max Peter', '18.01.2027', 'Wird in Anspruch genommen', 'Neugründung']);
  pruefe('Fehlende IBAN führt zu den Einstellungen', await p.getAttribute('[data-zeile="iban"] .elz-wert', 'href'), '#/einstellungen');
  if (BILDER) await p.screenshot({ path: `${BILDER}/fb_oben.png` });
  await p.fill('#brutto', '30000'); await p.locator('#brutto').blur(); await p.waitForTimeout(400);
  pruefe('Lohn minus Pauschale', await wert('lohn'), '28770');
  await p.fill('#kosten', '1000'); await p.locator('#kosten').blur(); await p.waitForTimeout(400);
  pruefe('Eigene Kosten', [await wert('gewinn1'), await wert('gewinn2')], ['1800', '2000']);
  await p.fill('#kosten', ''); await p.locator('#kosten').blur(); await p.waitForTimeout(400);
  pruefe('Kosten geleert: wieder Annahme', await wert('gewinn1'), '2200');
  await p.fill('#umsatz1', '26000'); await p.locator('#umsatz1').blur(); await p.waitForTimeout(400);
  pruefe('Über 25.000 €: keine Kleinunternehmer-Regelung', [await wert('ku'), await wert('ist')], ['Nicht möglich', 'Istversteuerung']);
  await p.fill('#umsatz1', ''); await p.locator('#umsatz1').blur(); await p.waitForTimeout(400);
  await p.evaluate(() => window.scrollTo(0, 900)); await p.waitForTimeout(100);
  await p.click('[data-zeile="umsatz1"] [data-kopie]'); pruefe('Kopiert', await p.evaluate(() => navigator.clipboard.readText()), '2863');
  if (BILDER) { await p.evaluate(() => window.scrollTo(0, document.querySelector('[data-zeile="umsatz1"]').getBoundingClientRect().top + scrollY - 260)); await p.waitForTimeout(2600); await p.click('[data-haken="umsatz1"]'); await p.waitForTimeout(300); await p.screenshot({ path: `${BILDER}/fb_ust.png` }); await p.click('[data-haken="umsatz1"]'); }
  await p.click('[data-haken="beginn"]'); await p.click('[data-haken="umsatz1"]'); await p.click('[data-haken="idnr"]'); await p.waitForTimeout(300);
  pruefe('Haken merkt Beginn', [await p.evaluate(() => S.betriebsstart), (await p.innerText('#elzZahl')).startsWith('3 von')], ['2027-01-18', true]);
  await p.reload(); await p.waitForTimeout(600);
  pruefe('Haken bleiben', await p.$$eval('.elz.fertig', (x) => x.map((e) => e.dataset.zeile)), ['idnr', 'beginn', 'umsatz1']);
  await p.evaluate(() => window.scrollTo(0, 300)); await p.selectOption('#fbJob', 'nein'); await p.waitForTimeout(500);
  pruefe('Ohne Job kein Lohnfeld, Seite springt nicht hoch', [await p.$$eval('[data-zeile="lohn"]', (x) => x.length), await p.evaluate(() => scrollY > 100)], [0, true]);

  // Schon im Dezember Material gekauft: früherer Beginn, Startjahr 2026
  await p.evaluate(async () => { await DB.put('ausgaben', { id: 'a', datum: '2026-12-12', betrag: 5000, kategorie: 'Reinigungsmittel', beschreibung: 'Mopp' }); await DB.put('ausgaben', { id: 'g', datum: '2026-12-10', betrag: 2600, kategorie: 'Versicherungen', beschreibung: 'Gewerbeanmeldung' }); router(); });
  await p.waitForTimeout(500); await p.click('#fbFrueh'); await p.waitForTimeout(500); t = await text();
  pruefe('Früherer Beginn', [await wert('beginn'), await wert('umsatz1'), await wert('gewinn1'), await wert('umsatz2'), t.includes('12.01.2027'), t.includes('Umsätze 2026')], ['12.12.2026', '0', '0', '2863', true, true]);
  pruefe('Fristen', await p.evaluate(() => ['2027-01-31', '2027-01-18', '2027-02-20', '2026-12-31'].map(fragebogenFrist)), ['2027-03-01', '2027-02-18', '2027-03-22', '2027-02-01']);

  await geh('#/fragebogen/liste'); t = await text();
  for (const s of ['zur steuerlichen Erfassung', '2863', 'Wird in Anspruch genommen', 'Neugründung']) pruefe(`Blatt zeigt ${s}`, t.includes(s));
  if (BILDER) await p.locator('.invoice-doc').screenshot({ path: `${BILDER}/fb_blatt.png` });
  await geh('#/fragebogen'); await p.click('#fbGesendet'); await p.waitForTimeout(500);
  pruefe('Abgeschickt', (await text()).includes('Abgeschickt am 31.12.2026'));
  await geh('#/'); pruefe('Erinnerung weg', !(await text()).includes('Fragebogen fürs Finanzamt'));
  await p.evaluate(async () => { S.fragebogen = {}; S.betriebsstart = ''; await saveSettings(); for (const s of ['objects', 'ausgaben']) await DB.clear(s); });
  await geh('#/fragebogen'); t = await text();
  pruefe('Ganz leer: kein Absturz', [t.includes('Beginn fehlt'), await wert('umsatz1'), /NaN|undefined|Invalid/.test(t)], [true, '0', false]);
  console.log(falsch ? `${falsch} falsch, ${gut} richtig` : `alles ok, ${gut} Prüfungen richtig`);
  await b.close(); process.exitCode = falsch ? 1 : 0;
})().catch((e) => { console.log('ABBRUCH', e.message); process.exit(1); });
