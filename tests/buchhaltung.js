// Buchhaltung: Abschreibung teurer Geräte, feste Kosten, Jahreswahl. Start wie smoke.js.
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
  await p.clock.setFixedTime(new Date('2026-12-30T10:00:00'));
  await p.goto(B);
  await p.waitForTimeout(400);
  await p.evaluate(async () => {
    for (const s of DB.stores) await DB.clear(s);
    await DB.put('settings', { id: 'main', firma: 'PURE TOTH', inhaber: 'Tobias Toth', strasse: 'X 1', plzOrt: '1 A', steuernummer: '1/2/3', kalkV3: true, einfuehrung: true, einfuehrungVersion: 99, steuerRuecklage: 25 });
    await DB.put('customers', { id: 'k', name: 'Hausverwaltung Test' });
    await DB.put('objects', { id: 'o', kundeId: 'k', strasse: 'Musterweg 5', plzOrt: '1 A', abrechnung: 'monat', monatspauschale: 25000, aufgaben: [], aktiv: true });
    await DB.put('invoices', { id: 'r', nummer: 'RE-2026-001', kundeId: 'k', kunde: { name: 'Hausverwaltung Test' }, status: 'bezahlt', datum: '2026-11-01', bezahltAm: '2026-11-05', summe: 200000, positionen: [] });
  });
  await p.reload();
  await p.waitForTimeout(500);
  const geh = async (h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(400); };
  const text = () => p.evaluate(() => document.querySelector('main').innerText.replace(/\u00a0/g, ' '));
  const bild = async (n, voll) => { if (BILDER) { await p.waitForTimeout(3200); await p.screenshot({ path: `${BILDER}/${n}.png`, fullPage: !!voll }); } };
  const fin = (j) => p.evaluate(async (x) => { const d = await financeData(x); return [d.sumA, d.gewinn]; }, j);
  const ausgaben = () => p.evaluate(async () => (await DB.all('ausgaben')).sort((a, z) => a.datum.localeCompare(z.datum)));

  // Rechnen: 1.200 € auf 5 Jahre ab März, 10 von 12 Monaten im ersten Jahr (Beispiel aus den Tipps)
  const reihe = (a, von, bis) => p.evaluate(([x, v, z]) => Array.from({ length: z - v + 1 }, (_, i) => abzugJahr(x, String(v + i))), [a, von, bis]);
  const g = (mehr) => ({ datum: '2026-03-31', betrag: 120000, kategorie: 'Arbeitsmaterial & Geräte', afaJahre: 5, privat: 0, ...mehr });
  pruefe('AfA 1.200 € / 5 Jahre ab März', await reihe(g(), 2025, 2032), [0, 20000, 24000, 24000, 24000, 24000, 4000, 0]);
  const krumm = await reihe(g({ betrag: 99999, afaJahre: 7, datum: '2026-12-31' }), 2026, 2034);
  pruefe('AfA: krummer Betrag geht auf den Cent auf', krumm.reduce((s, x) => s + x, 0), 99999);
  pruefe('AfA: Kauf im Januar, volle Jahre', await reihe(g({ datum: '2026-01-01', afaJahre: 2 }), 2026, 2028), [60000, 60000, 0]);
  pruefe('AfA: nur der berufliche Anteil', await reihe(g({ privat: 50 }), 2026, 2026), [10000]);
  pruefe('AfA: Monate ergeben das Jahr', await p.evaluate((a) => Array.from({ length: 12 }, (_, i) => abzugMonat(a, `2026-${pad(i + 1)}`)), g()), [0, 0, ...Array(10).fill(2000)]);
  pruefe('Ohne AfA zählt alles im Kaufjahr', await reihe(g({ afaJahre: 0 }), 2025, 2027), [0, 120000, 0]);

  // Formular: Vorschlag nach Preis und Kategorie
  await geh('#/ausgabe/neu');
  const sichtbar = (s) => p.evaluate((x) => document.querySelector(x).checkVisibility(), s);
  await p.fill('[name=betrag]', '1200');
  pruefe('Reinigungsmittel: keine Abschreibung', await sichtbar('#afa'), false);
  await p.selectOption('[name=kategorie]', 'Arbeitsmaterial & Geräte');
  await p.fill('[name=betrag]', '800');
  pruefe('Bis 800 €: keine Frage', await sichtbar('#afa'), false);
  await p.fill('[name=betrag]', '952');
  pruefe('952 €: sofort vorgeschlagen', [await sichtbar('#afa'), await p.inputValue('[name=afa]')], [true, 'sofort']);
  await p.fill('[name=betrag]', '1200');
  pruefe('1.200 €: verteilen vorgeschlagen', await p.inputValue('[name=afa]'), 'jahre');
  await p.click('#afaSchnell button:has-text("Industriesauger")');
  pruefe('Schnellwahl', await p.inputValue('[name=afaJahre]'), '7');
  await p.fill('[name=afaJahre]', '5');
  await p.fill('[name=datum]', '2026-12-10');
  await p.fill('[name=beschreibung]', 'Scheuersaugmaschine');
  pruefe('Leiste zeigt den Anteil dieses Jahres', (await p.innerText('#ausgabeInfo')).replace(/\u00a0/g, ' ').includes('20,00 € in 2026 absetzbar'));
  if (BILDER) await p.evaluate(() => document.querySelector('#afa').scrollIntoView({ block: 'center' }));
  await bild('bu_afa');
  await p.click('#save');
  await p.waitForTimeout(500);
  const [geraet] = await ausgaben();
  pruefe('Gespeichert mit Nutzungsdauer', [geraet.betrag, geraet.afaJahre, geraet.afaSofort], [120000, 5, false]);
  pruefe('2026: nur ein Monat abgezogen', await fin('2026'), [2000, 198000]);
  pruefe('2027: ein volles Jahr', (await fin('2027'))[0], 24000);
  pruefe('2031: Rest', (await fin('2031'))[0], 22000);
  await geh('#/finanzen?jahr=2027');
  let t = await text();
  for (const s of ['Geräteliste', 'Scheuersaugmaschine', 'Rest Ende 2027: 940,00', 'Zeile 34 AfA auf bewegliche Wirtschaftsgüter']) pruefe(`Finanzen 2027: ${s}`, t.replace(/\s+/g, ' ').includes(s));
  const csv = await p.evaluate(async () => { let inhalt; window.saveFile = async (x) => { inhalt = await x.text(); }; document.querySelector('#csv').click(); await new Promise((r) => { setTimeout(r, 200); }); return inhalt; });
  pruefe('Excel-Datei: Abschreibung und Geräteliste', [csv.includes('"-240,00"'), csv.includes('Geräteliste (Anlage AVEÜR)'), csv.includes('"940,00"')], [true, true, true]);
  pruefe('Auswertung rechnet gleich', await p.evaluate(async () => [(await analyticsData('2026')).kosten, (await analyticsData('2027')).kosten]), [2000, 24000]);
  // Bearbeiten: Einstellung bleibt, Kategorie wechseln löscht sie
  await geh(`#/ausgabe/${geraet.id}`);
  pruefe('Bearbeiten zeigt die Jahre', [await p.inputValue('[name=afa]'), await p.inputValue('[name=afaJahre]')], ['jahre', '5']);
  await p.selectOption('[name=afa]', 'sofort');
  await p.click('#save');
  await p.waitForTimeout(400);
  pruefe('Umgestellt auf sofort', [(await ausgaben())[0].afaSofort, (await fin('2026'))[0]], [true, 120000]);
  // Alte Ausgabe ohne Angabe: Jahresabschluss weist darauf hin
  const pr = () => p.evaluate(async () => { const x = jahresabschlussPruefung('2026', await financeData('2026'), [], [])[6]; return [x.ok, x.href]; });
  pruefe('Bewusst sofort: kein Hinweis', (await pr())[0]);
  await p.evaluate(async (id) => { const a = await DB.get('ausgaben', id); delete a.afaSofort; delete a.afaJahre; await DB.put('ausgaben', a); }, geraet.id);
  pruefe('Noch nicht entschieden: Hinweis mit Link', await pr(), [false, `#/ausgabe/${geraet.id}`]);
  await p.evaluate(async () => { for (const a of await DB.all('ausgaben')) await DB.del('ausgaben', a.id); });

  // Teures Gerät: „Sofort“ bleibt beim ersten Antippen stehen
  await geh('#/ausgabe/neu');
  await p.selectOption('[name=kategorie]', 'Arbeitsmaterial & Geräte'); await p.fill('[name=betrag]', '1000');
  await p.selectOption('[name=afa]', 'sofort');
  pruefe('Sofort gewählt springt nicht zurück', await p.inputValue('[name=afa]'), 'sofort');

  // Teures Handy: 5 Jahre, Computer sofort
  const digital = async (name, betrag, privat = '0') => {
    await geh('#/ausgaben'); await geh('#/ausgabe/neu');
    await p.selectOption('[name=kategorie]', 'Computer, Handy & Software');
    await p.fill('[name=betrag]', betrag); await p.fill('[name=datum]', '2027-01-10'); await p.fill('[name=beschreibung]', name);
    await p.selectOption('[name=privat]', privat);
  };
  const letzte = (name) => p.evaluate(async (n) => { const a = (await DB.all('ausgaben')).find((x) => x.beschreibung === n); return a ? [a.geraetArt, a.afaJahre, abzugJahr(a, '2027'), afaOffen(a)] : null; }, name);
  await digital('iPhone', '1200', '50');
  pruefe('Handy erkannt, 5 Jahre', [await p.inputValue('[name=geraetArt]'), await p.inputValue('[name=afa]'), await p.inputValue('[name=afaJahre]'), await p.isVisible('#afaSchnell')], ['handy', 'jahre', '5', false]);
  if (BILDER) await p.evaluate(() => document.querySelector('#artFeld').scrollIntoView({ block: 'center' }));
  await bild('bu_handy');
  await p.click('#save'); await p.waitForTimeout(400);
  pruefe('Handy 1.200 €, halb privat: 120 € im Jahr', await letzte('iPhone'), ['handy', 5, 12000, false]);
  await digital('Laptop', '1200');
  pruefe('Laptop: keine Verteilung', [await p.inputValue('[name=geraetArt]'), await p.isVisible('#afa')], ['computer', false]);
  await p.click('#save'); await p.waitForTimeout(400);
  pruefe('Laptop sofort voll', await letzte('Laptop'), ['computer', 0, 120000, false]);
  await digital('Media Markt', '1200');
  await p.click('#save'); await p.waitForTimeout(400);
  pruefe('Unklar: App fragt nach', [await letzte('Media Markt'), (await p.evaluate(() => document.body.textContent)).includes('Ein teures Handy wird')], [null, true]);
  await p.evaluate(() => [...document.querySelectorAll('dialog button, .dialog button, [role=dialog] button, [role=alertdialog] button')].pop()?.click()); await p.waitForTimeout(400);
  await p.selectOption('[name=geraetArt]', 'handy');
  pruefe('Auswahl bleibt stehen', [await p.inputValue('[name=geraetArt]'), await p.inputValue('[name=afaJahre]')], ['handy', '5']);
  await p.click('#save'); await p.waitForTimeout(400);
  pruefe('Danach gespeichert', await letzte('Media Markt'), ['handy', 5, 24000, false]);
  await digital('Galaxy', '900');
  pruefe('Bis 952 €: sofort vorgeschlagen', [await p.inputValue('[name=geraetArt]'), await p.inputValue('[name=afa]')], ['handy', 'sofort']);
  await digital('Handy klein', '500');
  pruefe('Günstiges Handy: keine Frage', await p.isVisible('#artFeld'), false);
  await p.click('#save'); await p.waitForTimeout(400);
  pruefe('Günstiges Handy sofort', await letzte('Handy klein'), ['', 0, 50000, false]);
  pruefe('Alt erfasst ohne Angabe: noch zu klären', await p.evaluate(() => [120000, 90000].map((betrag) => afaOffen({ kategorie: 'Computer, Handy & Software', betrag }))), [true, false]);
  await p.evaluate(async () => { for (const a of await DB.all('ausgaben')) await DB.del('ausgaben', a.id); });

  // Feste Kosten: am 31. angelegt, kurze Monate, Nachholen
  pruefe('Termine am Monatsende', await p.evaluate(() => fkTermine({ start: '2026-01-31', ab: '2026-01-31', rhythmus: 1, fertig: ['2026-01-31'] }, '2026-04-30')), ['2026-02-28', '2026-03-31', '2026-04-30']);
  pruefe('Schaltjahr und jährlich', await p.evaluate(() => fkTermine({ start: '2024-02-29', ab: '2024-02-29', rhythmus: 12, fertig: [] }, '2028-03-01')), ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
  await geh('#/ausgabe/neu?fest=1');
  pruefe('Monatlich vorgewählt', await p.inputValue('[name=rhythmus]'), '1');
  await p.selectOption('[name=kategorie]', 'Telefon & Internet');
  await p.fill('[name=betrag]', '19.99');
  await p.fill('[name=datum]', '2026-10-15');
  await p.fill('[name=beschreibung]', 'Handy <b>');
  await p.selectOption('[name=privat]', '50');
  await p.evaluate(() => { const s = document.querySelector('#save'); s.click(); s.click(); });
  await p.waitForTimeout(700);
  t = await text();
  pruefe('Danach: November und Dezember offen', [await p.evaluate(() => location.hash), t.includes('Jetzt eintragen (2)'), t.includes('15.11.2026'), t.includes('15.12.2026'), t.includes('wieder am 15.01.2027'), t.includes('Handy <b>')], ['#/festkosten', true, true, true, true, true]);
  pruefe('Doppeltipp: eine Ausgabe, einmal feste Kosten', [(await ausgaben()).length, await p.evaluate(() => S.festeKosten.length)], [1, 1]);
  await bild('bu_fest');
  await geh('#/');
  pruefe('Startseite erinnert', (await text()).includes('2 feste Zahlungen eintragen') || (await p.evaluate(() => document.querySelector('main').textContent.includes('2 feste Zahlungen eintragen'))));
  await geh('#/festkosten');
  await p.evaluate(() => { document.querySelectorAll('.fk-karte input')[0].value = '24,50'; const k = document.querySelector('[data-buchen]'); k.click(); k.click(); });
  await p.waitForTimeout(500);
  let a = await ausgaben();
  pruefe('Betrag geändert eingetragen, nur einmal', a.map((x) => [x.datum, x.betrag, x.privat, x.kategorie]), [['2026-10-15', 1999, 50, 'Telefon & Internet'], ['2026-11-15', 2450, 50, 'Telefon & Internet']]);
  await p.click('[data-aus]');
  await p.waitForTimeout(400);
  pruefe('Ausgelassen: nichts mehr offen, keine Ausgabe', [(await text()).includes('Jetzt eintragen'), (await ausgaben()).length], [false, 2]);
  await p.reload();
  await p.waitForTimeout(500);
  pruefe('Nach Neustart weiter nichts offen', await p.evaluate(() => festkostenFaellig().length), 0);
  // Rhythmus ändern holt nichts aus der Vergangenheit nach
  const fid = await p.evaluate(() => S.festeKosten[0].id);
  await geh(`#/festkosten/${fid}`);
  await p.selectOption('[name=rhythmus]', '3');
  await p.fill('[name=betrag]', '30');
  await p.click('.speicher-leiste button');
  await p.waitForTimeout(400);
  pruefe('Geändert', [await p.evaluate(() => festkostenFaellig().length), (await text()).includes('30,00 € alle 3 Monate, wieder am 15.01.2027')], [0, true]);
  // Drei Monate später: eine Zahlung im Januar, alle auf einmal
  await p.evaluate(async (x) => { S.festeKosten.push({ ...S.festeKosten[0], id: 'zwei', beschreibung: 'Versicherung', rhythmus: 1, fertig: [], start: '2026-12-31', ab: '2026-12-31' }); await saveSettings(); void x; }, 0);
  await p.clock.setFixedTime(new Date('2027-02-28T09:00:00'));
  await p.reload();
  await p.waitForTimeout(500);
  await geh('#/festkosten');
  pruefe('Offen im Februar 2027', await p.$$eval('.fk-karte', (x) => x.map((e) => e.dataset.datum)), ['2026-12-31', '2027-01-15', '2027-01-31', '2027-02-28']);
  await p.click('#alle');
  await p.waitForTimeout(600);
  a = await ausgaben();
  pruefe('Alle eingetragen, im richtigen Jahr', [a.length, a.filter((x) => x.datum.startsWith('2027')).length, await p.evaluate(() => festkostenFaellig().length)], [6, 3, 0]);
  await geh(`#/festkosten/${fid}`);
  await p.click('#del');
  await p.waitForTimeout(300);
  await p.click('.frage-huelle [data-act=ok]');
  await p.waitForTimeout(500);
  pruefe('Beendet: Ausgaben bleiben', [await p.evaluate(() => S.festeKosten.length), (await ausgaben()).length], [1, 6]);

  // Teure feste Kosten (z. B. Jahresmiete) sind kein Gerät und zählen jedes Jahr voll
  await geh('#/ausgabe/neu');
  await p.fill('[name=betrag]', '1200');
  await p.selectOption('[name=kategorie]', 'Sonstiges');
  pruefe('Einmalig 1.200 €: Abschreibung angeboten', await sichtbar('#afa'));
  await p.selectOption('[name=rhythmus]', '12');
  pruefe('Jährlich 1.200 €: keine Abschreibung', await sichtbar('#afa'), false);
  await p.fill('[name=datum]', '2026-02-01');
  await p.fill('[name=beschreibung]', 'Lagerraum');
  await p.click('#save');
  await p.waitForTimeout(500);
  await p.evaluate(async () => { const f = S.festeKosten.find((x) => x.beschreibung === 'Lagerraum'); await festkostenBuchen(f, '2027-02-01'); });
  pruefe('Jahresmiete zählt in beiden Jahren voll', await p.evaluate(async () => (await DB.all('ausgaben')).filter((x) => x.beschreibung === 'Lagerraum').map((x) => [abzugJahr(x, x.datum.slice(0, 4)), afaOffen(x)])), [[120000, false], [120000, false]]);
  await p.evaluate(async () => { for (const x of await DB.all('ausgaben')) if (x.beschreibung === 'Lagerraum') await DB.del('ausgaben', x.id); S.festeKosten = S.festeKosten.filter((x) => x.beschreibung !== 'Lagerraum'); await saveSettings(); });

  // Neues Jahr: Vorjahr bleibt erreichbar
  await p.clock.setFixedTime(new Date('2027-01-02T09:00:00'));
  await p.reload();
  await p.waitForTimeout(500);
  await geh('#/buchhaltung');
  t = await text();
  pruefe('2. Januar: neues Jahr mit Hinweis auf 2026', [t.includes('Gewinn 2027'), t.includes('Steuer 2026: Gewinn bisher')], [true, true]);
  await bild('bu_neujahr');
  await p.click('.seg a:has-text("2026")');
  await p.waitForTimeout(400);
  t = await text();
  pruefe('Jahr 2026 gewählt', [t.includes('Gewinn 2026'), t.includes('2.000,00'), t.includes('Steuer 2026: Gewinn')], [true, true, false]);
  pruefe('Links behalten das Jahr', await p.$$eval('main a[href*="jahr=2026"]', (x) => [...new Set(x.map((e) => e.getAttribute('href').slice(2).split('?')[0]))].sort()), ['ausgaben', 'auswertung', 'buchhaltung', 'einnahmen', 'elster', 'fahrten', 'finanzen', 'jahresabschluss', 'neujahr']);
  await p.evaluate(async () => { S.jahresabschluss = { 2026: '2027-01-02' }; await saveSettings(); });
  await geh('#/buchhaltung');
  pruefe('Nach dem Abschluss kein Hinweis mehr', (await text()).includes('Steuer 2026'), false);
  await geh('#/buchhaltung/tipps');
  pruefe('Tipps: 8 Jahre', await p.evaluate(() => [document.querySelector('main').textContent.includes('8 Jahre'), /musst du 10 Jahre/.test(document.querySelector('main').textContent)]), [true, false]);

  console.log(falsch ? `${falsch} falsch, ${gut} richtig` : `alles ok, ${gut} Prüfungen richtig`);
  await b.close();
  process.exitCode = falsch ? 1 : 0;
})().catch((e) => { console.log('ABBRUCH', e.message); process.exit(1); });
