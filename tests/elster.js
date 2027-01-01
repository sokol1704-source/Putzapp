'use strict';
// ELSTER-Hilfe: Zeilen des amtlichen Vordrucks EÜR 2026, Geräteliste (AVEÜR), Entnahmen und Einlagen, Haken, Kopieren.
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
  await p.clock.setFixedTime(new Date('2027-02-10T10:00:00'));
  await p.goto('http://localhost:8765/'); await p.waitForTimeout(500);
  await p.evaluate(async () => {
    for (const s of DB.stores) await DB.clear(s);
    await DB.put('settings', { id: 'main', firma: 'Testreinigung', inhaber: 'Max Peter Muster', strasse: 'X 1', plzOrt: '1 A', steuernummer: '12/345/67890', kalkV3: true, einfuehrung: true, einfuehrungVersion: 99, betriebsstart: '2025-01-01' });
    await DB.put('customers', { id: 'k', name: 'Hausverwaltung Test' });
    const re = (id, datum, summe) => DB.put('invoices', { id, nummer: id, datum, faellig: datum, bezahltAm: datum, status: 'bezahlt', kundeId: 'k', kunde: { name: 'Hausverwaltung Test' }, objekte: [], absender: {}, positionen: [], summe });
    await re('RE-2026-001', '2026-03-05', 300000); await re('RE-2026-002', '2026-06-05', 250050); await re('RE-2027-001', '2027-02-01', 99900);
    let n = 0;
    const aus = (kategorie, betrag, mehr = {}) => DB.put('ausgaben', { id: `a${++n}`, datum: '2026-05-10', betrag, kategorie, beschreibung: mehr.beschreibung || kategorie, zahlung: 'Karte', fotoAnzahl: 1, ...mehr });
    await aus('Reinigungsmittel', 5000); await aus('Streumittel', 2000); // 29
    await aus('Arbeitsmaterial & Geräte', 1500, { beschreibung: 'Eimer' }); // 61
    await aus('Arbeitsmaterial & Geräte', 40000, { beschreibung: 'Staubsauger' }); // 37
    await aus('Arbeitsmaterial & Geräte', 120000, { beschreibung: 'Maschine', afaJahre: 8, datum: '2025-01-10' }); // 34: 15000, Rest 90000
    await aus('Arbeitsmaterial & Geräte', 96000, { beschreibung: 'Sauger alt', afaJahre: 4, datum: '2025-01-10' }); // 34: 12000 bis Juni, 39: 60000
    await aus('Computer, Handy & Software', 120000, { beschreibung: 'iPhone', geraetArt: 'handy', afaJahre: 5, privat: 50, datum: '2026-07-01' }); // 34: 12000, 21: 6000
    await aus('Computer, Handy & Software', 100000, { beschreibung: 'Laptop', geraetArt: 'computer', privat: 20 }); // 34: 100000, 21: 20000
    await aus('Computer, Handy & Software', 50000, { beschreibung: 'Tablet', privat: 10 }); // 37: 45000
    await aus('Computer, Handy & Software', 1000, { beschreibung: 'App-Abo' }); // 51
    await aus('Arbeitskleidung', 3000); await aus('Büromaterial & Porto', 1100); await aus('Telefon & Internet', 2000, { privat: 50 }); await aus('Versicherungen', 9000);
    await aus('Werbung', 4000); await aus('Reparatur & Wartung', 2500); await aus('Miete (Lager, Garage)', 6000); await aus('Fortbildung', 7000); await aus('Steuer & Beratung', 3500); await aus('Sonstiges', 700);
    await aus('Fahrzeug (Tanken, Werkstatt)', 9900);
    await DB.put('einnahmen', { id: 'e1', datum: '2026-06-20', betrag: 50000, art: 'geraet', beschreibung: 'Sauger alt', geraetId: 'a6' });
    await DB.put('einnahmen', { id: 'e2', datum: '2026-08-20', betrag: 1200, art: 'erstattung', beschreibung: 'Rückgabe' });
    await DB.put('fahrten', { id: 'f1', datum: '2026-05-05', km: 100, kmStart: '1', kmEnde: '101', zweck: 'x', ziel: 'y' });
  });
  await p.reload(); await p.waitForTimeout(500);
  const geh = async (h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(500); };
  const w = await p.evaluate(async () => { const d = await financeData('2026'); const x = elsterWerte(d, '2026'); return { z: Object.fromEntries(Object.entries(x.zeilen).map(([k, v]) => [k, v.betrag])), e: x.einnahmen, a: x.ausgaben, g: x.gewinn, soll: d.gewinn, ent: x.entnahmen, ein: x.einlagen, av: aveuerZeilen(x).map((g) => [g.name, ...g.zeilen.map(([n, , v]) => [n, v])]) }; });
  pruefe('Alle Zeilen', w.z, { 12: 551250, 19: 50000, 21: 26000, 29: 7000, 34: 139000, 37: 85000, 39: 60000, 40: 6000, 44: 1000, 46: 7000, 47: 3500, 49: 2500, 50: 9000, 51: 1000, 52: 1100, 55: 4000, 61: 5200, 72: 3000 });
  pruefe('Gewinn wie überall in der App', w.g, w.soll);
  pruefe('Summen', [w.e, w.a, w.g], [627250, 334300, 292950]);
  pruefe('Geräteliste Zeile für Zeile', w.av, [['Büroausstattung', [50, 220000], [52, 112000], [54, 108000]], ['Andere', [55, 216000], [56, 177000], [59, 27000], [60, 60000], [61, 90000]]]);
  pruefe('Ohne Geschäftskonto', [w.ent, w.ein], [627250, 334300 - 139000 - 60000 + 220000]);
  pruefe('Folgejahr: Buchwert geht weiter', await p.evaluate(async () => { const x = elsterWerte(await financeData('2027'), '2027'); return [aveuerZeilen(x).map((g) => g.zeilen.map(([n, , v]) => [n, v])), x.gewinn === (await financeData('2027')).gewinn]; }), [[[[48, 220000], [49, 108000], [52, 24000], [54, 84000]], [[55, 120000], [56, 90000], [59, 15000], [61, 75000]]], true]);
  pruefe('Abgabetag', await p.evaluate(() => ['2025', '2026', '2027', '2028'].map(abgabeTag)), ['2026-07-31', '2027-08-02', '2028-07-31', '2029-07-31']);
  pruefe('Jede Kategorie hat eine Zeile', await p.evaluate(() => KATEGORIEN.every((k) => EUER_ZEILEN[euerZeile({ kategorie: k, betrag: 100 })] && katSymbol(k) !== 'tag' || k === 'Sonstiges')));

  // Über die Buchhaltung öffnen: im Februar geht es ums Vorjahr
  await geh('#/buchhaltung'); await p.click('a[href^="#/elster"]'); await p.waitForTimeout(500);
  const text = async () => (await p.evaluate(() => document.querySelector('main').textContent)).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
  let t = await text();
  pruefe('Vorjahr geöffnet', [await p.evaluate(() => location.hash), t.includes('Gewinn 2026'), t.includes('amtlichen Formular 2026'), t.includes('läuft noch')], ['#/elster?jahr=2026', true, true, false]);
  for (const s of ['Muster', 'Max Peter', '12/345/67890', '5512,50', '02.08.2027', 'Zeile34', '2929,50']) pruefe(`Seite zeigt ${s}`, t.includes(s));
  if (BILDER) await p.screenshot({ path: `${BILDER}/el_oben.png` });
  await p.click('[data-zeile="E12"] [data-kopie]');
  pruefe('Betrag kopiert', await p.evaluate(() => navigator.clipboard.readText()), '5512,50');
  await p.click('[data-zeile="E12"] summary');
  pruefe('Posten aufgeklappt', await p.$$eval('[data-zeile="E12"] .elz-posten', (x) => x.map((e) => e.getAttribute('href'))), ['#/rechnung/RE-2026-001', '#/rechnung/RE-2026-002', '#/einnahme/e2']);
  if (BILDER) { await p.evaluate(() => window.scrollTo(0, document.querySelector('[data-zeile="E12"]').getBoundingClientRect().top + scrollY - 190)); await p.waitForTimeout(200); await p.screenshot({ path: `${BILDER}/el_ein.png` }); }
  await p.click('[data-haken="E12"]'); await p.click('[data-haken="E29"]'); await p.waitForTimeout(300);
  pruefe('Zähler', (await p.innerText('#elzZahl')).startsWith('2 von '));
  if (BILDER) { await p.evaluate(() => window.scrollTo(0, document.querySelector('[data-zeile="E29"]').getBoundingClientRect().top + scrollY - 190)); await p.waitForTimeout(200); await p.screenshot({ path: `${BILDER}/el_aus.png` }); }
  await p.reload(); await p.waitForTimeout(700);
  pruefe('Haken bleiben', await p.$$eval('.elz.fertig', (x) => x.map((e) => e.dataset.zeile)), ['E12', 'E29']);
  await p.evaluate(async () => { const a = await DB.get('ausgaben', 'a1'); a.betrag = 6000; await DB.put('ausgaben', a); router(); }); await p.waitForTimeout(500);
  pruefe('Betrag geändert: Haken weg, Hinweis da', [await p.$$eval('.elz.fertig', (x) => x.length), (await p.innerText('[data-zeile="E29"]')).includes('Eingetragen war: 70,00')], [1, true]);
  await p.click('[data-haken="E29"]'); await p.waitForTimeout(200);
  pruefe('Neu abgehakt', await p.evaluate(() => S.elster['2026'].ab.E29), '80,00');
  // Eigenes Geschäftskonto
  await p.selectOption('#konto', 'ja'); await p.waitForTimeout(500);
  await p.fill('#entnommen', '1000'); await p.locator('#entnommen').blur(); await p.waitForTimeout(500);
  await p.fill('#eingelegt', '50.5'); await p.locator('#eingelegt').blur(); await p.waitForTimeout(500);
  pruefe('Mit Geschäftskonto', [await p.getAttribute('[data-zeile="E107"] [data-kopie]', 'data-kopie'), await p.getAttribute('[data-zeile="E108"] [data-kopie]', 'data-kopie')], ['1260,00', '80,50']);
  pruefe('Haken noch da', await p.evaluate(() => Object.keys(S.elster['2026'].ab).sort()), ['E12', 'E29']);

  await geh('#/elster/liste?jahr=2026'); t = await text();
  for (const s of ['Anlage EÜR 2026', '5512,50', 'Anlage AVEÜR: Andere', 'Anlage G', 'Treppenhausreinigung)']) pruefe(`Blatt zeigt ${s}`, t.includes(s));
  if (BILDER) await p.locator('.invoice-doc').screenshot({ path: `${BILDER}/el_blatt.png` });
  await geh('#/elster?jahr=2027'); t = await text();
  pruefe('2027: vorläufig, Nummern mit Hinweis', [t.includes('2027 läuft noch'), t.includes('nach dem Namen der Zeile')], [true, true]);
  await geh('#/jahresabschluss?jahr=2026'); t = await text();
  pruefe('Jahresabschluss zeigt Zeilen', [t.replace(/\s+/g, ' ').includes('Zeile 12 Betriebseinnahmen'), t.includes('Schritt für Schritt in ELSTER')], [true, true]);
  // Leeres Jahr und fehlende Steuernummer
  await p.evaluate(async () => { for (const s of ['invoices', 'ausgaben', 'einnahmen', 'fahrten']) await DB.clear(s); S.steuernummer = ''; await saveSettings(); });
  await geh('#/elster?jahr=2026'); t = await text();
  pruefe('Leeres Jahr', [t.includes('noch kein Geld eingegangen'), t.includes('noch keine Ausgabe'), t.includes('Fehlt, in den Einstellungen'), t.includes('AVEÜR')], [true, true, true, false]);
  // Start im Januar 2027, Gewerbeanmeldung schon im Dezember 2026 bezahlt
  await p.evaluate(async () => {
    S.betriebsstart = '2027-01-18'; S.geschaeftskonto = 'nein'; await saveSettings();
    await DB.put('ausgaben', { id: 'g', datum: '2026-12-10', betrag: 2600, kategorie: 'Versicherungen', beschreibung: 'Gewerbeanmeldung', zahlung: 'Karte', fotoAnzahl: 1 });
  });
  await geh('#/mehr'); await geh('#/elster?jahr=2026'); t = await text();
  pruefe('Kosten vor dem Start: Verlust im Vorjahr', [t.includes('Kosten vor dem Start'), t.includes('-26,00'), await p.getAttribute('[data-zeile="E50"] [data-kopie]', 'data-kopie')], [true, true, '26,00']);
  for (const h of ['ausgaben', 'finanzen', 'elster', 'jahresabschluss']) { await geh(`#/${h}?jahr=2027`); pruefe(`Vorjahr wählbar: ${h}`, await p.$$eval('.seg a', (x) => x.some((a) => a.textContent === '2026'))); }
  await geh('#/'); pruefe('Startseite erinnert an die Steuer 2026', (await text()).includes('Jahresabschluss 2026'));
  await geh('#/buchhaltung'); pruefe('Buchhaltung führt zur Hilfe 2026', await p.getAttribute('.menue-zeile[href^="#/elster"], a[href^="#/elster"]', 'href'), '#/elster?jahr=2026');
  console.log(falsch ? `${falsch} falsch, ${gut} richtig` : `alles ok, ${gut} Prüfungen richtig`);
  await b.close(); process.exitCode = falsch ? 1 : 0;
})().catch((e) => { console.log('ABBRUCH', e.message); process.exit(1); });
