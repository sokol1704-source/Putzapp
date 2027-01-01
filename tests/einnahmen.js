// Andere Einnahmen (Geräteverkauf, Erstattung) und Zahlungen um Neujahr (§ 11 EStG). Start wie smoke.js.
// Optional: BILDER=/ordner speichert Bildschirmfotos dort.
const { chromium, devices } = require('playwright');
const B = process.env.APP_URL || 'http://localhost:8765/';
const BILDER = process.env.BILDER;
let falsch = 0; let gut = 0;
const pruefe = (name, ist, soll = true) => { if (JSON.stringify(ist) === JSON.stringify(soll)) gut++; else { falsch++; console.log('FALSCH', name, '\n   ist ', JSON.stringify(ist), '\n   soll', JSON.stringify(soll)); } };

(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['Pixel 7'], deviceScaleFactor: BILDER ? 2 : 1, locale: 'de-DE', reducedMotion: 'reduce', serviceWorkers: 'block' });
  const p = await c.newPage();
  p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => { falsch++; console.log('FEHLER', e.message); });
  await p.addInitScript(() => { try { sessionStorage.setItem('splash', '1'); } catch { /* leer */ } });
  await p.clock.setFixedTime(new Date('2027-01-08T10:00:00'));
  // Datenbank der Version 4.1 (Stand 8, ohne Einnahmen) anlegen, damit das Update mitgeprüft wird
  await p.route('**/alt.html', (r) => r.fulfill({ contentType: 'text/html', body: '<p>alt</p>' }));
  await p.goto(`${B}alt.html`);
  await p.evaluate(() => new Promise((ok, nein) => {
    const r = indexedDB.open('toths-reinigung', 8);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of ['customers', 'objects', 'visits', 'photos', 'appointments', 'invoices', 'settings', 'maengel', 'winter', 'angebote', 'ausgaben', 'fahrten', 'unterschriften', 'material', 'akquise', 'papierkorb', 'schluessel', 'zaehler', 'aufgaben']) d.createObjectStore(s, { keyPath: 'id' });
      const t = r.transaction;
      t.objectStore('settings').put({ id: 'main', firma: 'PURE TOTH', inhaber: 'Tobias Toth', strasse: 'X 1', plzOrt: '1 A', steuernummer: '1/2/3', kalkV3: true, einfuehrung: true, einfuehrungVersion: 99, steuerRuecklage: 25 });
      t.objectStore('customers').put({ id: 'k', name: 'Hausverwaltung Test' });
      t.objectStore('ausgaben').put({ id: 'g', datum: '2024-03-10', betrag: 120000, kategorie: 'Arbeitsmaterial & Geräte', beschreibung: 'Scheuersaugmaschine', afaJahre: 5, privat: 0, zahlung: 'Karte', fotoAnzahl: 0 });
    };
    r.onsuccess = () => { r.result.close(); ok(); };
    r.onerror = () => nein(r.error);
  }));
  await p.goto(B);
  await p.waitForTimeout(600);
  pruefe('Update: alte Daten da, Einnahmen leer', await p.evaluate(async () => [(await DB.all('ausgaben')).length, (await DB.all('einnahmen')).length]), [1, 0]);
  const geh = async (h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(450); };
  const text = () => p.evaluate(() => document.querySelector('main').innerText.replace(/\u00a0/g, ' '));
  const bild = async (n) => { if (BILDER) { await p.waitForTimeout(3200); await p.screenshot({ path: `${BILDER}/${n}.png` }); } };
  const fin = (j) => p.evaluate(async (x) => { const d = await financeData(x); return { e: d.sumE, a: d.sumA, g: d.gewinn, ku: d.umsatz, kat: d.byKat }; }, j);

  // Gerät verkaufen: 1.200 € auf 5 Jahre ab März 2024. Bis Januar 2027 sind 35 von 60 Monaten weg = 700 €, Rest 500 €
  pruefe('Vorher 2027: ein Jahr Abschreibung', (await fin('2027')).a, 24000);
  await geh('#/ausgabe/g');
  await p.click('a:has-text("Gerät verkauft?")');
  await p.waitForTimeout(400);
  pruefe('Gerät vorgewählt', [await p.inputValue('[name=art]'), await p.inputValue('[name=geraetId]')], ['geraet', 'g']);
  await p.fill('[name=betrag]', '600');
  await p.fill('[name=datum]', '2024-01-05');
  await p.click('#save');
  await p.waitForTimeout(300);
  pruefe('Verkauf vor dem Kauf geht nicht', await p.evaluate(async () => (await DB.all('einnahmen')).length), 0);
  await p.keyboard.press('Escape');
  await p.evaluate(() => document.querySelector('.frage-huelle [data-act=ok]')?.click());
  await p.waitForTimeout(400);
  await p.fill('[name=datum]', '2027-01-05');
  const t1 = (await p.innerText('#artText')).replace(/\u00a0/g, ' ');
  pruefe('Text: Restwert und Gewinn', [t1.includes('Restwert von 500,00 €'), t1.includes('Gewinn von 100,00 €')], [true, true]);
  await bild('ei_verkauf');
  await p.evaluate(() => { const s = document.querySelector('#save'); s.click(); s.click(); });
  await p.waitForTimeout(600);
  pruefe('Doppeltipp: einmal gespeichert, Name übernommen', await p.evaluate(async () => (await DB.all('einnahmen')).map((e) => [e.betrag, e.beschreibung, e.geraetId])), [[60000, 'Scheuersaugmaschine', 'g']]);
  let f = await fin('2027');
  pruefe('2027: 600 € Einnahme, 20 € Abschreibung und 500 € Restwert', [f.e, f.a, f.kat], [60000, 52000, { 'Abschreibung (Geräte)': 2000, 'Restwert verkaufter Geräte': 50000 }]);
  pruefe('Kleinunternehmergrenze ohne Geräteverkauf', f.ku, 0);
  pruefe('Vorjahr unverändert, danach nichts mehr', [(await fin('2026')).a, (await fin('2028')).a], [24000, 0]);
  pruefe('Über alle Jahre genau der Kaufpreis', await p.evaluate(async () => { const [a] = await ausgabenMitVerkauf(); return [2023, 2024, 2025, 2026, 2027, 2028, 2029].reduce((s, j) => s + abzugJahr(a, j), 0); }), 120000);
  pruefe('Monate ergeben das Jahr', await p.evaluate(async () => { const [a] = await ausgabenMitVerkauf(); return Array.from({ length: 12 }, (_, i) => abzugMonat(a, `2027-${pad(i + 1)}`)).reduce((s, x) => s + x, 0); }), 52000);
  pruefe('Privatanteil: Restwert ungekürzt (BFH VIII R 9/18)', await p.evaluate(() => { const a = { datum: '2024-03-10', betrag: 120000, privat: 50, afaJahre: 5, kategorie: 'Sonstiges', verkauft: '2027-01-05' }; return [restBeimVerkauf(a), abzugJahr(a, '2027'), abzugJahr(a, '2026')]; }), [50000, 51000, 12000]);
  pruefe('Voll abgeschrieben verkauft: Rest 0', await p.evaluate(() => restBeimVerkauf({ datum: '2020-01-10', betrag: 99999, afaJahre: 3, kategorie: 'Sonstiges', verkauft: '2027-01-05' })), 0);
  await geh('#/finanzen?jahr=2027');
  let t = await text();
  for (const s of ['davon andere Einnahmen', 'Zeile 19 Veräußerung oder Entnahme von Anlagevermögen', 'Restbuchwerte der ausgeschiedenen Anlagegüter', 'verkauft am 05.01.2027, Restwert 500,00 € abgezogen']) pruefe(`Finanzen: ${s}`, t.replace(/\s+/g, ' ').includes(s));
  const csv = await p.evaluate(async () => { let x; window.saveFile = async (d) => { x = await d.text(); }; document.querySelector('#csv').click(); await new Promise((r) => { setTimeout(r, 200); }); return x; });
  pruefe('Excel-Datei', [csv.includes('"Verkauf von Anlagevermögen"'), csv.includes('"-500,00"'), csv.includes('"05.01.2027";"500,00"')], [true, true, true]);
  pruefe('Auswertung: gleiches Ergebnis, Stundenlohn ohne Verkauf', await p.evaluate(async () => { const a = await analyticsData('2027'); return [a.umsatz, a.andere, a.kosten, a.kuUmsatz]; }), [0, 60000, 52000, 0]);
  await geh('#/ausgabe/g');
  pruefe('Gerät zeigt den Verkauf', (await text()).includes('Verkauft am 05.01.2027 für 600,00 €'));
  await geh('#/einnahme/neu?art=geraet');
  pruefe('Kein zweiter Verkauf desselben Geräts', await p.$$eval('[name=geraetId] option', (x) => x.map((o) => o.value)), ['']);
  // Löschen und zurückholen
  const eid = await p.evaluate(async () => (await DB.all('einnahmen'))[0].id);
  await geh(`#/einnahme/${eid}`);
  await p.click('#del'); await p.waitForTimeout(300); await p.click('.frage-huelle [data-act=ok]'); await p.waitForTimeout(500);
  pruefe('Verkauf gelöscht: Abschreibung läuft weiter', [(await fin('2027')).e, (await fin('2027')).a], [0, 24000]);
  await p.evaluate(async () => ausPapierkorb((await DB.all('papierkorb'))[0].id)); await p.waitForTimeout(400);
  pruefe('Zurückgeholt', [(await fin('2027')).e, (await fin('2027')).a], [60000, 52000]);

  // Erstattung und Sonstiges
  await p.evaluate(async () => {
    await DB.put('einnahmen', { id: 'e1', art: 'erstattung', betrag: 3000, datum: '2027-02-01', beschreibung: 'Rückgabe <b>', geraetId: '' });
    await DB.put('einnahmen', { id: 'e2', art: 'sonstiges', betrag: 5000, datum: '2027-02-02', beschreibung: '', geraetId: '' });
  });
  f = await fin('2027');
  pruefe('Nur Sonstiges zählt zur Kleinunternehmergrenze', [f.e, f.ku], [68000, 5000]);
  await geh('#/einnahmen?jahr=2027');
  t = await text();
  pruefe('Liste', [t.includes('Rückgabe <b>'), (await p.innerText('.geld-kopf .profit-value')).replace(/\u00a0/g, ' ') === '680,00 €'], [true, true]);
  await p.evaluate(async () => { for (const s of ['einnahmen', 'ausgaben', 'papierkorb']) await DB.clear(s); });

  // Neujahr: Fälle wie bei Haufe (Fälligkeit muss auch im Zeitraum liegen)
  await p.evaluate(async () => {
    const r = (id, x) => DB.put('invoices', { id, nummer: id, kundeId: 'k', kunde: { name: `Kunde ${id}` }, status: 'bezahlt', datum: '2026-12-30', summe: 10000, positionen: [], ...x });
    await r('A', { monat: '2026-12', faellig: '2026-12-30', bezahltAm: '2027-01-05' });   // zählt 2026
    await r('B', { monat: '2026-12', faellig: '2026-12-01', bezahltAm: '2027-01-05' });   // Fälligkeit zu früh → 2027
    await r('C', { monat: '2027-01', faellig: '2027-01-01', bezahltAm: '2026-12-28' });   // zählt 2027
    await r('D', { monat: '2026-12', faellig: '2027-01-10', bezahltAm: '2027-01-11' });   // zu spät bezahlt → 2027
    await r('E', { faellig: '2026-12-30', bezahltAm: '2027-01-05' });                      // einmalig → 2027
    await r('F', { monat: '2026-12', faellig: '2026-12-30', bezahltAm: '2026-12-30' });   // alles 2026
    await r('G', { zeitraum: '2026', faellig: '', status: 'offen', raten: [{ nr: 1, faellig: '2026-12-15', betrag: 700, bezahltAm: '2026-12-15' }, { nr: 2, faellig: '2027-01-02', betrag: 800, bezahltAm: '2027-01-04' }] });
    await DB.put('ausgaben', { id: 'v', datum: '2026-12-29', betrag: 9000, kategorie: 'Versicherungen', beschreibung: 'Haftpflicht', festId: 'x', faellig: '2027-01-01', privat: 0, zahlung: 'Karte' });
    await DB.put('ausgaben', { id: 'n', datum: '2026-12-29', betrag: 1000, kategorie: 'Reinigungsmittel', beschreibung: 'Putzmittel', privat: 0, zahlung: 'Karte' });
  });
  const kand = () => p.evaluate(async () => neujahrZahlungen(2026, await DB.all('invoices'), await DB.all('ausgaben')).map((x) => [x.unter, x.vorschlag, x.offen]));
  pruefe('Betroffene Zahlungen', (await kand()).sort(), [['A', '2026', true], ['C', '2027', true], ['F', '2026', false], ['G Rate 2', '2026', true], ['Versicherungen', '', true]]);
  pruefe('Vor der Wahl zählt der Zahlungstag', [(await fin('2026')).e, (await fin('2027')).e], [10000 + 10000 + 700, 40000 + 800]);
  await geh('#/buchhaltung');
  pruefe('Buchhaltung weist hin', (await text()).includes('4 Zahlungen um Neujahr'));
  await p.click('a[href="#/neujahr?jahr=2026"]'); await p.waitForTimeout(400);
  await bild('ei_neujahr');
  const waehle = async (name, jahr) => { await p.click(`.nj-karte:has-text("${name}") button:has-text("${jahr}")`); await p.waitForTimeout(400); };
  await waehle('Kunde A', '2026'); await waehle('Kunde C', '2027'); await waehle('Kunde G', '2026'); await waehle('Haftpflicht', '2027');
  pruefe('Alles zugeordnet', (await kand()).some((x) => x[2]), false);
  const f26 = await fin('2026'); const f27 = await fin('2027');
  pruefe('Danach: richtig verteilt', [f26.e, f27.e, f26.a, f27.a], [10000 + 10000 + 700 + 800, 40000, 1000, 9000]);
  pruefe('Kleinunternehmergrenze bleibt beim Zahlungstag', [f26.ku, f27.ku], [20700, 40800]);
  pruefe('Auswertung gleich', await p.evaluate(async () => { const [a, z] = [await analyticsData('2026'), await analyticsData('2027')]; return [a.umsatz, z.umsatz, a.umsatzM[11], z.umsatzM[0], a.kosten, z.kosten]; }), [21500, 40000, 21500, 40000, 1000, 9000]);
  pruefe('Jahresabschluss: Punkt 8 erledigt', await p.evaluate(async () => jahresabschlussPruefung('2026', await financeData('2026'), [], [])[7].ok));
  await geh('#/ausgaben?jahr=2026');
  pruefe('Ausgabenliste zeigt das andere Jahr', (await text()).includes('zählt 2027'));
  // Datum später geändert: Zuordnung verfällt von selbst
  pruefe('Außerhalb des Zeitraums gilt der Zahlungstag', await p.evaluate(() => [['2027-01-10', '2026'], ['2027-01-11', '2026'], ['2026-12-22', '2027'], ['2026-12-21', '2027'], ['2027-01-05', '2028']].map(([d, j]) => steuerJahrVon({ steuerJahr: j }, d))), ['2026', '2027', '2027', '2026', '2027']);
  // Ausgabe-Formular
  await geh('#/ausgabe/n');
  pruefe('Formular fragt um Neujahr', await p.evaluate(() => document.querySelector('#neujahrFeld').checkVisibility()));
  await p.selectOption('[name=steuerJahr]', '2027');
  await p.click('#save'); await p.waitForTimeout(400);
  pruefe('Im Formular gewählt', (await fin('2027')).a, 10000);
  await geh('#/ausgabe/n');
  pruefe('Wahl bleibt beim Öffnen', await p.inputValue('[name=steuerJahr]'), '2027');
  await p.fill('[name=datum]', '2026-11-20');
  pruefe('Im November keine Frage', await p.evaluate(() => document.querySelector('#neujahrFeld').checkVisibility()), false);
  await p.click('#save'); await p.waitForTimeout(400);
  pruefe('Wieder normal', [(await fin('2026')).a, (await fin('2027')).a], [1000, 9000]);

  console.log(falsch ? `${falsch} falsch, ${gut} richtig` : `alles ok, ${gut} Prüfungen richtig`);
  await b.close();
  process.exitCode = falsch ? 1 : 0;
})().catch((e) => { console.log('ABBRUCH', e.message); process.exit(1); });
