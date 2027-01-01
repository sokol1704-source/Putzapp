'use strict';
// Erste Reinigung: Aushang, Plan und Terminliste beginnen nicht vor dem Start. Optional: BILDER=/ordner
const { chromium, devices } = require('playwright');
const { BILDER } = process.env;
let gut = 0; let falsch = 0;
const pruefe = (name, ist, soll = true) => { if (JSON.stringify(ist) === JSON.stringify(soll)) gut++; else { falsch++; console.log(`FALSCH ${name}: ist ${JSON.stringify(ist)}, soll ${JSON.stringify(soll)}`); } };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['Pixel 7'], ...(BILDER ? {} : { deviceScaleFactor: 1 }), locale: 'de-DE', reducedMotion: 'reduce', serviceWorkers: 'block' })).newPage(); p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => pruefe(`Fehler: ${e.message}`, false));
  await p.addInitScript(() => { try { sessionStorage.setItem('splash', '1'); } catch {} });
  await p.clock.setFixedTime(new Date('2027-01-01T19:45:00'));
  await p.goto('http://localhost:8765/'); await p.waitForTimeout(700);
  const start = async (haus = {}, mehr = {}) => {
    await p.evaluate(async ([haus, mehr]) => {
      await loadSettings();
      for (const s of ['objects', 'visits', 'appointments', 'customers']) await DB.clear(s);
      await DB.put('settings', { ...S, id: 'main', firma: 'Test GmbH', inhaber: 'A B', betriebsstart: '', einfuehrung: true, einfuehrungVersion: 99, ...mehr });
      await DB.put('customers', { id: 'k', name: 'HV Test' });
      await DB.put('objects', { id: 'o', kundeId: 'k', strasse: 'Musterweg 1', plzOrt: '12345 Ort', etagen: 3, aktiv: true, aushangArt: 'tag', abrechnung: 'monat', monatspauschale: 25000, intervallTage: 14, wochentag: '6', aufgaben: [{ text: 'Fegen', alleTage: 0 }, { text: 'Fenster', alleTage: 28, start: '2027-01-02' }, { text: 'Geländer', alleTage: 28, start: '2027-01-16' }], ...haus });
    }, [haus, mehr]);
    await p.reload(); await p.waitForTimeout(600);
  };
  const geh = async (h) => { await p.evaluate(() => { location.hash = '#/mehr'; }); await p.waitForTimeout(250); await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(450); };
  const aushang = async () => { await geh('#/objekt/o/aushang'); return p.$$eval('.aushang-dates span', (x) => x.map((e) => e.textContent.slice(-10))); };
  const setze = async (d) => { await p.fill('#ersterTermin', d); await p.waitForTimeout(500); };
  const richtig = ['23.01.2027', '06.02.2027', '20.02.2027', '06.03.2027', '20.03.2027', '03.04.2027', '17.04.2027', '01.05.2027'];

  await start({ startdatum: '2027-01-18' }); pruefe('Startdatum am Haus', await aushang(), richtig);
  await start({ vertrag: { beginn: '2027-01-18' } }); pruefe('Vertragsbeginn', await aushang(), richtig);
  await start({}, { betriebsstart: '2027-01-18' }); pruefe('Betriebsstart', await aushang(), richtig);

  // Nichts hinterlegt und der alte Plan steht schon in den Terminen, dazu ein eigener Termin
  await start();
  await p.evaluate(async () => {
    for (const d of planDates(await DB.get('objects', 'o'), '2027-01-02', 7)) await DB.put('appointments', { kundeId: 'k', objektId: 'o', datum: d, uhrzeit: '', aufgaben: ['Fegen', 'Fenster'], notiz: '', erledigt: false, ausPlan: true });
    await DB.put('appointments', { id: 'eigen', objektId: 'o', typ: 'gespraech', datum: '2027-01-20', aufgaben: [], erledigt: false });
  });
  pruefe('Vorher: ab morgen', (await aushang())[0], '02.01.2027');
  await setze('2027-01-18');
  pruefe('Datum rutscht auf den Samstag', await p.inputValue('#ersterTermin'), '2027-01-23');
  pruefe('Aushang neu', await p.$$eval('.aushang-dates span', (x) => x.map((e) => e.textContent.slice(-10))), richtig.slice(0, 7));
  pruefe('Satz nennt den Beginn', (await p.innerText('.aushang-big')).replace(/\s+/g, ' '), 'Ab 23. Januar 2027 wird dieses Haus alle zwei Wochen am Samstag gereinigt.');
  if (BILDER) { await p.waitForTimeout(3500); await p.screenshot({ path: `${BILDER}/aushang.png`, fullPage: true }); }
  const termine = await p.evaluate(async () => (await DB.all('appointments')).sort((a, b) => a.datum.localeCompare(b.datum)).map((a) => [a.datum, a.aufgaben.join()]));
  pruefe('Termine mitgezogen, eigener bleibt', termine.slice(0, 4), [['2027-01-20', ''], ['2027-01-23', 'Fegen,Fenster'], ['2027-02-06', 'Fegen,Geländer'], ['2027-02-20', 'Fegen,Fenster']]);
  pruefe('Anzahl gleich', termine.length, 8);
  await geh('#/objekt/o/plan'); pruefe('Plan beginnt gleich', await p.inputValue('#ersterTermin'), '2027-01-23');
  await geh('#/termine'); pruefe('Terminliste ohne Januar davor', /\b0?2\.01|\b16\.01/.test(await p.innerText('.view')), false);
  // Startdatum geändert: gilt wieder
  await geh('#/objekt/o/bearbeiten'); await p.evaluate(() => { document.querySelector('[name=startdatum]').value = '2027-02-01'; document.querySelector('#f').requestSubmit(); }); await p.waitForTimeout(500);
  pruefe('Neues Startdatum gewinnt', await p.evaluate(async () => { const o = await DB.get('objects', 'o'); return planDates(o, nextPlanStart(o, []), 1)[0]; }), '2027-02-06');
  // Der Jahrespreis hängt am Vertrag, nicht an der ersten Reinigung
  await start({ startdatum: '2027-01-18' }); await aushang(); await setze('2027-01-30');
  pruefe('Startdatum bleibt', await p.evaluate(async () => { const o = await DB.get('objects', 'o'); return [o.startdatum, o.ersterTermin, hausBeginn(o)]; }), ['2027-01-18', '2027-01-30', '2027-01-18']);
  pruefe('Ohne Plan: fällig am ersten Termin', await p.evaluate(async () => planning(await loadAll()).map((x) => x.datum)), ['2027-01-30']);
  // Sobald gereinigt wurde, zählt wieder der letzte Einsatz
  await p.evaluate(async () => { await DB.put('visits', { id: 'v', objektId: 'o', datum: '2027-01-30', aufgaben: [], stunden: 1 }); });
  await p.clock.setFixedTime(new Date('2027-02-01T10:00:00'));
  pruefe('Nach der ersten Reinigung', (await aushang())[0], '13.02.2027');
  pruefe('Auswahl ist weg', [await p.$$eval('#ersterTermin', (x) => x.length), (await p.innerText('.aushang-big')).startsWith('Dieses Haus wird')], [0, true]);

  // Einen Termin verschieben (Urlaub am Samstag, dafür Mittwoch)
  const uhr = (t) => p.clock.setFixedTime(new Date(t));
  const schiebe = async (von, nach) => { await p.evaluate(() => { document.querySelector('.schieben').open = true; }); await p.fill(`[data-von="${von}"]`, nach); await p.waitForTimeout(500); };
  const liste = () => p.$$eval('.aushang-dates span', (x) => x.map((e) => e.textContent));
  for (const mitPlan of [false, true]) {
    const n = mitPlan ? 'mit Plan' : 'ohne Plan';
    await uhr('2027-01-01T19:45:00'); await start({ startdatum: '2027-01-18' });
    if (mitPlan) { await geh('#/objekt/o/plan'); await p.click('#create'); await p.waitForTimeout(200); await p.click('.frage .btn:has-text("Eintragen")'); await p.waitForTimeout(600); }
    const anzahl = await p.evaluate(async () => (await DB.all('appointments')).length);
    await aushang(); await schiebe('2027-02-20', '2027-02-24');
    pruefe(`${n}: nur der eine Termin wandert`, (await liste()).slice(0, 4), ['Sa., 23.01.2027', 'Sa., 06.02.2027', 'Mi., 24.02.2027statt Sa., 20.02.', 'Sa., 06.03.2027']);
    if (BILDER && !mitPlan) { await p.waitForTimeout(3500); await p.screenshot({ path: `${BILDER}/schieben.png`, fullPage: true }); await p.locator('.invoice-doc').screenshot({ path: `${BILDER}/schieben_blatt.png` }); }
    if (mitPlan) {
      const t = await p.evaluate(async () => (await DB.all('appointments')).map((a) => a.datum).sort());
      pruefe('Eingetragener Termin wandert mit', [t.length, t.includes('2027-02-20'), t.includes('2027-02-24')], [anzahl, false, true]);
    }
    await geh('#/objekt/o/plan'); pruefe(`${n}: Plan zeigt es auch`, (await p.innerText('.view')).includes('statt Sa., 20.02.'));
    await aushang(); await schiebe('2027-03-06', '2027-02-24');
    pruefe(`${n}: kein zweiter Termin am selben Tag`, (await p.innerText('body')).includes('schon ein Termin'));
    await p.click('.frage .btn'); await p.waitForTimeout(500);
    pruefe(`${n}: nichts geändert`, await p.evaluate(async () => (await DB.get('objects', 'o')).verschoben), { '2027-02-20': '2027-02-24' });
    // Montag davor: der alte Samstag ist vorbei, der Mittwoch kommt noch
    await p.evaluate(async () => { await DB.put('visits', { id: 'v1', objektId: 'o', datum: '2027-02-06', aufgaben: [], stunden: 1 }); for (const a of await DB.all('appointments')) if (a.datum <= '2027-02-06') await DB.del('appointments', a.id); });
    await uhr('2027-02-22T09:00:00');
    pruefe(`${n}: verschobener Termin bleibt stehen`, (await aushang()).slice(0, 2).length && (await liste()).slice(0, 2), ['Mi., 24.02.2027statt Sa., 20.02.', 'Sa., 06.03.2027']);
    pruefe(`${n}: nächster Termin in der Liste`, await p.evaluate(async () => planning(await loadAll())[0].datum), '2027-02-24');
    // Nach der Reinigung am Mittwoch geht es am gewohnten Samstag weiter
    await p.evaluate(async () => { await DB.put('visits', { id: 'v2', objektId: 'o', datum: '2027-02-24', aufgaben: [], stunden: 1 }); for (const a of await DB.all('appointments')) if (a.datum <= '2027-02-24') await DB.del('appointments', a.id); });
    await uhr('2027-02-25T09:00:00');
    pruefe(`${n}: danach wieder Samstag`, (await aushang()).slice(0, 2), ['06.03.2027', '20.03.2027']);
    pruefe(`${n}: auch in der Terminliste`, await p.evaluate(async () => planning(await loadAll())[0].datum), '2027-03-06');
  }
  await uhr('2027-01-01T19:45:00'); await start({ startdatum: '2027-01-18' }); await aushang(); await schiebe('2027-02-20', '2027-02-17');
  pruefe('Vorziehen geht', (await liste())[2], 'Mi., 17.02.2027statt Sa., 20.02.');
  await p.click('[data-zurueck]'); await p.waitForTimeout(500);
  pruefe('Zurück auf den alten Tag', [await aushang(), await p.evaluate(async () => (await DB.get('objects', 'o')).verschoben)], [richtig, {}]);

  // Kalenderwoche statt Datum
  pruefe('Kalenderwochen auch am Jahreswechsel', await p.evaluate(() => ['2026-12-31', '2027-01-03', '2027-01-04', '2027-01-23', '2027-02-24', '2024-12-30', '2026-01-01', '2027-03-28', '2027-10-31'].map(kalenderwoche)), [53, 53, 1, 3, 8, 1, 1, 12, 43]);
  await start({ startdatum: '2027-01-18', aushangArt: undefined }); await aushang();
  const wochen = () => p.$$eval('.aushang-dates span', (x) => x.slice(0, 3).map((e) => e.innerText.replace(/\s+/g, ' ')));
  pruefe('Wochen statt Tage', await wochen(), ['KW 3 18.01. – 24.01.2027', 'KW 5 01.02. – 07.02.2027', 'KW 7 15.02. – 21.02.2027']);
  await p.click('[data-tag="5"]'); await p.waitForTimeout(400);
  pruefe('Freitag oder Samstag', (await p.innerText('.aushang-big')).replace(/\s+/g, ' '), 'Ab Kalenderwoche 3 wird dieses Haus alle zwei Wochen am Freitag oder Samstag gereinigt.');
  await schiebe('2027-02-06', '2027-02-05'); pruefe('Freitag statt Samstag: gleiche Woche', (await wochen())[1], 'KW 5 01.02. – 07.02.2027');
  await schiebe('2027-02-20', '2027-02-24'); pruefe('Andere Woche', (await wochen())[2], 'KW 8 22.02. – 28.02.2027 statt KW 7');
  if (BILDER) { await p.waitForTimeout(3500); await p.evaluate(() => { document.querySelector('.schieben').open = false; }); await p.screenshot({ path: `${BILDER}/kw.png` }); await p.locator('.invoice-doc').screenshot({ path: `${BILDER}/kw_blatt.png` }); }
  await p.click('[data-art="tag"]'); await p.waitForTimeout(400); pruefe('Umschalten auf genaue Tage', (await liste())[0], 'Sa., 23.01.2027');

  // Einsatz wirklich erfassen: am Mittwoch nachgeholt, oder am Freitag statt Samstag geputzt
  for (const [n, heute, verschoben, plan, naechster] of [
    ['Mittwoch nachgeholt', '2027-02-24', { '2027-02-20': '2027-02-24' }, [], '2027-03-06'],
    ['Nächster auch verschoben', '2027-02-24', { '2027-02-20': '2027-02-24', '2027-03-06': '2027-03-10' }, [], '2027-03-10'],
    ['Freitag statt Samstag', '2027-01-22', {}, [], '2027-02-06'],
    ['Freitag statt Samstag mit Plan', '2027-01-22', {}, ['2027-01-23', '2027-02-06'], '2027-02-06'],
  ]) {
    await uhr(`${heute}T15:00:00`); await start({ startdatum: '2027-01-18', verschoben });
    await p.evaluate(async (plan) => { for (const d of plan) await DB.put('appointments', { kundeId: 'k', objektId: 'o', datum: d, uhrzeit: '', aufgaben: ['Fegen'], notiz: '', erledigt: false, ausPlan: true }); }, plan);
    await geh('#/einsatz/neu?objekt=o'); await p.evaluate(() => document.querySelector('#f').requestSubmit()); await p.waitForTimeout(500);
    await p.click('.frage [data-act="ok"]'); await p.waitForTimeout(700);
    pruefe(n, await p.evaluate(async () => [(await DB.all('visits')).length, (await DB.all('appointments')).filter((a) => !a.erledigt).map((a) => a.datum).sort()]), [1, [naechster]]);
  }
  console.log(falsch ? `${falsch} falsch, ${gut} richtig` : `alles ok, ${gut} Prüfungen richtig`);
  await b.close(); process.exitCode = falsch ? 1 : 0;
})().catch((e) => { console.log('ABBRUCH', e.message); process.exit(1); });
