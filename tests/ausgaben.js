'use strict';
// Ausgaben: Liste, Filter, Ansicht und Kategorie-Kacheln. Optional: BILDER=/ordner, DUNKEL=1
const { chromium, devices } = require('playwright');
const { BILDER, DUNKEL } = process.env;
let gut = 0; let falsch = 0;
const pruefe = (name, ist, soll = true) => { if (JSON.stringify(ist) === JSON.stringify(soll)) gut++; else { falsch++; console.log(`FALSCH ${name}: ist ${JSON.stringify(ist)}, soll ${JSON.stringify(soll)}`); } };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['Pixel 7'], ...(BILDER ? {} : { deviceScaleFactor: 1 }), locale: 'de-DE', colorScheme: DUNKEL ? 'dark' : 'light', reducedMotion: 'reduce', serviceWorkers: 'block' })).newPage(); p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => pruefe(`Fehler: ${e.message}`, false));
  await p.addInitScript(() => { try { sessionStorage.setItem('splash', '1'); } catch {} });
  await p.clock.setFixedTime(new Date('2027-03-20T12:00:00'));
  await p.goto('http://localhost:8765/'); await p.waitForTimeout(700);
  await p.evaluate(async () => {
    await loadSettings();
    for (const s of ['ausgaben', 'photos', 'customers', 'objects', 'einnahmen']) await DB.clear(s);
    await DB.put('settings', { ...S, id: 'main', betriebsstart: '2027-01-18', einfuehrung: true, einfuehrungVersion: 99 });
    const cv = document.createElement('canvas'); cv.width = 600; cv.height = 800; const x = cv.getContext('2d'); x.fillStyle = '#eee'; x.fillRect(0, 0, 600, 800); x.fillStyle = '#333'; x.font = '30px sans-serif'; x.fillText('Musterbescheid  170,00 €', 60, 120);
    await DB.put('photos', { id: 'p', visitId: 'a', typ: 'beleg', blob: await new Promise((r) => cv.toBlob(r, 'image/jpeg')) });
    const a = (id, datum, betrag, kategorie, beschreibung, mehr = {}) => DB.put('ausgaben', { id, datum, betrag, kategorie, beschreibung, zahlung: 'Überweisung', fotoAnzahl: 1, privat: 0, ...mehr });
    await a('a', '2027-01-04', 17000, 'Versicherungen', 'Handwerkskammer, Eintragung, Bescheid 1234');
    await a('b', '2027-01-20', 3490, 'Reinigungsmittel', 'Putzmittel'); await a('c', '2027-02-03', 3000, 'Telefon & Internet', 'Handyvertrag', { privat: 50, fotoAnzahl: 0 });
    await a('d', '2027-02-14', 30000, 'Arbeitsmaterial & Geräte', 'Nass-Trockensauger'); await a('e', '2027-03-08', 4550, 'Arbeitskleidung', '<b>Schuhe</b>');
    await a('g', '2027-03-01', 120000, 'Computer, Handy & Software', 'Neues Handy', { geraetArt: 'handy', afaJahre: 5 }); await a('k', '2027-03-02', 5000, KFZ_KATEGORIE, 'Tanken');
  });
  await p.reload(); await p.waitForTimeout(600);
  const geh = async (h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(400); };
  const text = async (sel = '.view') => (await p.innerText(sel)).replace(/\u00a0/g, ' ');
  const bild = async (n) => { if (BILDER) { await p.waitForTimeout(300); await p.screenshot({ path: `${BILDER}/${n}.png` }); } };
  const gesamt = 17000 + 3490 + 1500 + 30000 + 4550 + 120000 + 5000;

  await geh('#/ausgaben'); await bild('liste');
  const geld = (c) => p.evaluate((x) => money(x).replace(/\u00a0/g, ' '), c);
  pruefe('Summe ohne den privaten Teil', await text('.profit-value'), await geld(gesamt));
  pruefe('Summe gleich wie in der Buchhaltung', await p.evaluate(async () => (await financeData('2027')).aus.reduce((s, a) => s + betrieblich(a), 0)), gesamt);
  pruefe('Hinweis auf fehlenden Beleg', (await text('.geld-kopf')).includes('1 ohne Beleg'));
  pruefe('Monate ergeben zusammen die Summe', await p.$$eval('.monat-kopf span', (x) => x.reduce((s, e) => s + Math.round(parseFloat(e.textContent.replace(/[^\d,]/g, '').replace(',', '.')) * 100), 0)), gesamt);
  pruefe('Alle Ausgaben da', await p.$$eval('.geld-liste .info-zeile', (x) => x.length), 7);
  pruefe('Beschreibung ist Text, kein HTML', await p.$$eval('.geld-liste .zwei-zeilen > *', (x) => x.length), 0);
  await p.click('.kat-rest summary'); await p.click('.kat-zeile:has-text("Versicherungen")'); await p.waitForTimeout(400);
  pruefe('Filter zeigt nur die Kategorie', await p.$$eval('.geld-liste .info-zeile', (x) => x.map((e) => e.getAttribute('href'))), ['#/ausgabe/a/ansicht']);
  await p.click('text=Wieder alle zeigen'); await p.waitForTimeout(400);
  pruefe('Filter wieder weg', await p.$$eval('.geld-liste .info-zeile', (x) => x.length), 7);

  await p.click('a[href="#/ausgabe/a/ansicht"]'); await p.waitForTimeout(400); await bild('ansicht');
  const t = await text();
  pruefe('Ansicht vollständig', ['170,00 €', 'Handwerkskammer, Eintragung, Bescheid 1234', '04.01.2027', 'per Überweisung', 'Zeile 50'].filter((x) => !t.includes(x)), []);
  await p.click('[data-gross]'); pruefe('Beleg wird groß', await p.$$eval('.lightbox', (x) => x.length), 1);
  // Die Ansicht nennt dieselbe Zeile und denselben Betrag wie die ELSTER-Hilfe
  for (const [id, nr] of [['b', 29], ['c', 44], ['d', 37], ['e', 61], ['g', 34]]) {
    await geh(`#/ausgabe/${id}/ansicht`); const x = await text();
    pruefe(`${id}: Zeile ${nr}`, x.includes(`Zeile ${nr}`));
    const [abzug, elster] = await p.evaluate(async ([id, nr]) => [money(abzugJahr(await DB.get('ausgaben', id), '2027')).replace(/\u00a0/g, ' '), money(elsterWerte(await financeData('2027'), '2027').zeilen[nr].betrag).replace(/\u00a0/g, ' ')], [id, nr]);
    pruefe(`${id}: absetzbar wie in ELSTER`, [x.includes(abzug), abzug], [true, elster]);
  }
  await geh('#/ausgabe/k/ansicht'); pruefe('Tanken zählt nicht extra', [(await text()).includes('Zählt nicht extra'), (await text()).includes('In ELSTER')], [true, false]);
  await geh('#/ausgabe/c/ansicht'); await p.click('.hint'); await p.waitForTimeout(400);
  pruefe('Beleg fehlt führt zum Formular', await p.evaluate(() => location.hash), '#/ausgabe/c');

  await geh('#/ausgabe/neu');
  pruefe('Erst sechs Kacheln', await p.$$eval('#katKacheln button', (x) => x.length), 6);
  await p.evaluate(() => document.querySelector('.kat-wahl').scrollIntoView({ block: 'center' })); await bild('kacheln');
  await p.click('[data-mehr]');
  pruefe('Danach alle', await p.$$eval('#katKacheln button', (x) => x.length), 14); await bild('alle');
  await p.click('[data-kat="Werbung"]');
  pruefe('Gewählt', [await p.inputValue('[name=kategorie]'), await p.getAttribute('#katKacheln .active', 'data-kat'), await text('#katHilfe')], ['Werbung', 'Werbung', 'Flyer, Visitenkarten, Anzeigen']);
  await p.fill('[name=betrag]', '25'); await p.fill('[name=datum]', '2026-12-30'); await p.fill('[name=beschreibung]', 'Flyer'); await p.click('#save'); await p.waitForTimeout(500);
  pruefe('Gespeichert', await p.evaluate(async () => (await DB.all('ausgaben')).filter((a) => a.beschreibung === 'Flyer').map((a) => [a.kategorie, a.betrag, a.datum])), [['Werbung', 2500, '2026-12-30']]);
  pruefe('Danach das Jahr des Belegs', [await p.evaluate(() => location.hash), (await text()).includes('Flyer')], ['#/ausgaben?jahr=2026', true]);
  // Handyvertrag: überwiegend privat, als feste Kosten jeden Monat
  await geh('#/ausgabe/neu?fest=1');
  await p.selectOption('[name=kategorie]', 'Telefon & Internet'); await p.fill('[name=betrag]', '30'); await p.fill('[name=datum]', '2027-02-10'); await p.fill('[name=beschreibung]', 'Mobilfunk');
  await p.selectOption('[name=privat]', '80');
  pruefe('80 % privat: 6 € absetzbar', (await text('#ausgabeInfo')).includes('6,00 € absetzbar'));
  await p.click('#save'); await p.waitForTimeout(500);
  await p.evaluate(async () => { await festkostenBuchen(S.festeKosten.find((x) => x.beschreibung === 'Mobilfunk'), '2027-03-10'); });
  pruefe('Auch die nächste Zahlung zählt nur zu 20 %', await p.evaluate(async () => (await DB.all('ausgaben')).filter((a) => a.beschreibung === 'Mobilfunk').map((a) => [a.privat, abzugJahr(a, '2027')])), [[80, 600], [80, 600]]);
  pruefe('ELSTER Zeile 44', await p.evaluate(async () => elsterWerte(await financeData('2027'), '2027').zeilen[44].betrag), 1500 + 1200);
  await geh('#/mehr'); pruefe('Seite „Mehr“ zählt den beruflichen Teil mit', (await text('.mehr-hero')).replace(/\s+/g, ' ').includes(`Ausgaben ${(await geld(4550 + 120000 + 5000 + 600)).replace(',00', '')}`));
  await geh('#/ausgabe/b'); await p.selectOption('[name=privat]', '90'); await p.click('#save'); await p.waitForTimeout(400);
  await geh('#/ausgabe/b'); pruefe('90 % bleibt beim Öffnen', await p.inputValue('[name=privat]'), '90');
  await geh('#/ausgabe/k');
  pruefe('Alte Kategorie bleibt beim Bearbeiten', await p.inputValue('[name=kategorie]'), 'Fahrzeug (Tanken, Werkstatt)');
  await geh('#/finanzen'); await bild('finanzen'); await p.evaluate(() => document.querySelector('.ek-zeile').scrollIntoView({ block: 'center' })); await bild('euer');
  console.log(falsch ? `${falsch} falsch, ${gut} richtig` : `alles ok, ${gut} Prüfungen richtig`);
  await b.close(); process.exitCode = falsch ? 1 : 0;
})().catch((e) => { console.log('ABBRUCH', e.message); process.exit(1); });
