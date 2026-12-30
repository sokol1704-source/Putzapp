// Aufgaben mit Frist: Eingabe, Startseite, Hausseite, Abhaken, Erinnerungen, Papierkorb, Sicherung, Update einer alten Datenbank.
// Dazu: Fotos in PDFs behalten ihre Form. Start wie smoke.js. Optional: BILDER=/ordner speichert Bildschirmfotos und PDFs dort.
const fs = require('fs');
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
  await p.clock.setFixedTime(new Date('2026-12-30T10:00:00'));
  p.on('pageerror', (e) => { falsch++; console.log('FEHLER', e.message); });
  await p.addInitScript(() => { try { sessionStorage.setItem('splash', '1'); } catch { /* leere Zwischenseite */ } });
  // Datenbank der Version 3.8 (ohne Aufgaben) anlegen, dann die App öffnen
  await p.route('**/alt.html', (r) => r.fulfill({ contentType: 'text/html', body: '<p>alt' }));
  await p.goto(`${B}alt.html`);
  await p.evaluate(() => new Promise((ok, nein) => {
    const r = indexedDB.open('toths-reinigung', 7);
    r.onupgradeneeded = () => {
      for (const s of ['customers', 'objects', 'visits', 'photos', 'appointments', 'invoices', 'settings', 'maengel', 'winter', 'angebote', 'ausgaben', 'fahrten', 'unterschriften', 'material', 'akquise', 'papierkorb', 'schluessel', 'zaehler']) r.result.createObjectStore(s, { keyPath: 'id' });
      const t = r.transaction;
      t.objectStore('settings').put({ id: 'main', firma: 'PURE TOTH', inhaber: 'Tobias Toth', strasse: 'X 1', plzOrt: '1 A', steuernummer: '1/2/3', kalkV3: true, einfuehrung: true, einfuehrungVersion: 99 });
      t.objectStore('customers').put({ id: 'k', name: 'Hausverwaltung Test', ansprechpartner: 'Frau Meier', strasse: 'A 1', plzOrt: '1 B' });
      t.objectStore('objects').put({ id: 'o', kundeId: 'k', name: '', strasse: 'Musterweg 5', plzOrt: '12345 Musterstadt', abrechnung: 'monat', monatspauschale: 25000, aufgaben: [], aktiv: true });
      t.objectStore('visits').put({ id: 'v', objektId: 'o', kundeId: 'k', datum: '2026-12-23', von: '09:00', bis: '11:00', stunden: 2, aufgaben: [{ text: 'Treppe', erledigt: true }], extras: [], rechnungId: null, notiz: '' });
    };
    r.onsuccess = () => { r.result.close(); ok(); };
    r.onerror = () => nein(r.error);
  }));
  const geh = async (h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(400); };
  const text = () => p.evaluate(() => document.querySelector('main').innerText);
  const alle = () => p.evaluate(() => DB.all('aufgaben'));
  const bild = async (n) => { if (BILDER) { await p.waitForTimeout(3200); await p.screenshot({ path: `${BILDER}/${n}.png` }); } };
  await p.goto(B);
  await p.waitForTimeout(500);
  pruefe('Update: alte Daten da, Aufgaben leer', await p.evaluate(async () => [(await DB.all('objects')).length, (await DB.all('visits')).length, (await DB.all('aufgaben')).length]), [1, 1, 0]);

  // Anlegen vom Haus aus, Doppeltipp speichert nur einmal
  await geh('#/objekt/o');
  await p.click('#qaMehr');
  await bild('auf_mehr');
  await p.click('#qaWeitere a.breit');
  await p.waitForTimeout(400);
  pruefe('Haus ist vorgewählt', await p.inputValue('[name=objektId]'), 'o');
  await p.evaluate(() => { document.querySelector('[name=titel]').value = '   '; document.querySelector('#save').click(); });
  await p.waitForTimeout(200);
  pruefe('Ohne Aufgabe wird nicht gespeichert', (await alle()).length, 0);
  await p.fill('[name=titel]', 'Hausordnung <b>tauschen');
  await p.click('#fristen button:has-text("1 Woche")');
  pruefe('Schnellwahl setzt die Frist', await p.inputValue('[name=faellig]'), '2027-01-06');
  await bild('auf_formular');
  await p.evaluate(() => { const s = document.querySelector('#save'); s.click(); s.click(); });
  await p.waitForTimeout(600);
  const [erste] = await alle();
  pruefe('Einmal gespeichert, mit Haus und Frist', [(await alle()).length, erste.objektId, erste.faellig, erste.erledigt], [1, 'o', '2027-01-06', '']);
  pruefe('Zurück beim Haus, Aufgabe steht dort', [await p.evaluate(() => location.hash), (await text()).includes('Hausordnung <b>tauschen')], ['#/objekt/o', true]);

  // Weitere Fristen
  await p.evaluate(async () => {
    const neu = (id, titel, faellig, objektId = '') => DB.put('aufgaben', { id, titel, objektId, faellig, notiz: '', erstellt: new Date().toISOString(), erledigt: '' });
    await neu('spaet', 'Rückruf Frau Meier', '2026-12-28'); await neu('fern', 'Schlüssel zurückgeben', '2027-03-01', 'o'); await neu('ohne', 'Neue Fußmatte anbieten', '');
  });
  await geh('#/aufgaben');
  pruefe('Reihenfolge nach Frist', await p.$$eval('.aufgabe-zeile b', (x) => x.map((e) => e.textContent)), ['Rückruf Frau Meier', 'Hausordnung <b>tauschen', 'Schlüssel zurückgeben', 'Neue Fußmatte anbieten']);
  let t = await text();
  for (const s of ['2 Tage überfällig', 'bis 06.01.2027, noch 7 Tage', 'bis 01.03.2027', 'ohne Frist']) pruefe(`Fristtext ${s}`, t.includes(s));
  await bild('auf_liste');
  await geh('#/');
  const punkte = () => p.$$eval('.hinweis', (x) => x.map((e) => e.textContent).filter((s) => /Rückruf|Hausordnung|Aufgabe/.test(s)).map((s) => s.replace(/›|📋/g, '').trim()));
  pruefe('Startseite: Dringendes einzeln, Rest zusammen', await punkte(), ['Rückruf Frau Meier (2 Tage überfällig)', 'Hausordnung <b>tauschen, Musterweg 5 (bis 06.01.2027, noch 7 Tage)', '2 weitere Aufgaben offen']);
  await bild('auf_start');

  // Erinnerungen: Abend vorher und morgens am Tag selbst, Vergangenes nicht
  pruefe('Erinnerungen', await p.evaluate(async () => aufgabenErinnerungen(await aufgabenOffen(), { o: await DB.get('objects', 'o') }, 19, 0).map((n) => [n.title, new Date(n.schedule.at).toLocaleString('de-DE')])), [
    ['Aufgabe bis morgen', '5.1.2027, 19:00:00'], ['Aufgabe heute fällig', '6.1.2027, 08:00:00'], ['Aufgabe bis morgen', '28.2.2027, 19:00:00'], ['Aufgabe heute fällig', '1.3.2027, 08:00:00']]);

  // Abhaken und rückgängig
  await geh('#/aufgaben');
  await p.click('[data-haken=spaet]');
  await p.waitForTimeout(500);
  pruefe('Abgehakt', (await alle()).find((a) => a.id === 'spaet').erledigt, '2026-12-30');
  await p.click('text=Rückgängig');
  await p.waitForTimeout(500);
  pruefe('Rückgängig', (await alle()).find((a) => a.id === 'spaet').erledigt, '');
  await p.click('[data-haken=spaet]');
  await p.waitForTimeout(500);
  await geh('#/');
  pruefe('Erledigtes ist von der Startseite weg', (await punkte()).some((s) => s.includes('Rückruf')), false);
  await geh('#/objekt/o');
  await p.click(`[data-haken="${erste.id}"]`);
  await p.waitForTimeout(500);
  pruefe('Abhaken auf der Hausseite', [(await alle()).find((a) => a.id === erste.id).erledigt, (await text()).includes('Hausordnung')], ['2026-12-30', false]);

  // Ändern, im Formular abhaken und wieder öffnen
  await geh('#/aufgabe/fern');
  await p.fill('[name=notiz]', 'an Frau Meier');
  await p.click('#haken');
  await p.waitForTimeout(500);
  let fern = (await alle()).find((a) => a.id === 'fern');
  pruefe('Abhaken im Formular speichert Änderungen mit', [fern.notiz, fern.erledigt], ['an Frau Meier', '2026-12-30']);
  await geh('#/aufgabe/fern');
  await p.click('#haken');
  await p.waitForTimeout(500);
  pruefe('Wieder geöffnet', (await alle()).find((a) => a.id === 'fern').erledigt, '');

  // Suche
  await geh('#/suche?q=Fußmatte');
  pruefe('Suche findet Aufgaben', await p.$$eval('.search-hit', (x) => x.map((e) => e.getAttribute('href'))), ['#/aufgabe/ohne']);

  // Papierkorb mit Foto, einzeln und zusammen mit dem Haus
  const foto = (id) => p.evaluate(async (visitId) => { const x = document.createElement('canvas'); x.width = 900; x.height = 1200; const g = x.getContext('2d'); g.fillStyle = '#cde'; g.fillRect(0, 0, 900, 1200); g.fillStyle = '#102030'; g.beginPath(); g.arc(450, 600, 300, 0, 7); g.fill(); await DB.put('photos', { visitId, typ: visitId === 'v' ? 'nachher' : 'aufgabe', blob: await new Promise((r) => x.toBlob(r, 'image/jpeg')) }); }, id);
  await foto('fern');
  await geh('#/aufgabe/fern');
  await p.click('#del');
  await p.waitForTimeout(300);
  await p.click('.frage-huelle [data-act=ok]');
  await p.waitForTimeout(500);
  const stand = () => p.evaluate(async () => [!!(await DB.get('aufgaben', 'fern')), (await DB.by('photos', 'visitId', 'fern')).length]);
  pruefe('Gelöscht', (await stand())[0], false);
  await p.evaluate(async () => ausPapierkorb((await DB.all('papierkorb')).pop().id));
  await p.waitForTimeout(300);
  pruefe('Aus dem Papierkorb zurück, mit Foto', await stand(), [true, 1]);
  await geh('#/objekt/o/bearbeiten');
  await p.click('#del');
  await p.waitForTimeout(300);
  await p.click('.frage-huelle [data-act=ok]');
  await p.waitForTimeout(600);
  pruefe('Haus weg: seine Aufgaben auch, andere bleiben', (await alle()).map((a) => a.id).sort(), ['ohne', 'spaet']);
  await p.evaluate(async () => ausPapierkorb((await DB.all('papierkorb')).pop().id));
  await p.waitForTimeout(400);
  pruefe('Haus zurück: Aufgaben zurück', (await alle()).length, 4);
  pruefe('Sicherung enthält die Aufgaben', await p.evaluate(() => DB.stores.includes('aufgaben')));

  // Fotos in PDFs: Der Kreis im Hochkant-Foto muss ein Kreis bleiben
  await foto('v');
  for (const [name, ziel] of [['nachweis', '#/objekt/o/nachweis?monat=2026-12'], ['bericht', '#/kunde/k/monatsbericht?monat=2026-12']]) {
    await geh(ziel);
    await p.waitForTimeout(500);
    const [form, pdf] = await p.evaluate(async () => {
      const orig = window.html2canvas; let form = 0;
      const messen = (cv) => {
        const g = cv.getContext('2d', { willReadFrequently: true }); const d = g.getImageData(0, 0, cv.width, cv.height).data;
        let x0 = 1e9; let x1 = 0; let y0 = 1e9; let y1 = 0;
        for (let i = 0, n = 0; i < d.length; i += 4, n++) if (Math.abs(d[i] - 16) < 6 && Math.abs(d[i + 1] - 32) < 6 && Math.abs(d[i + 2] - 48) < 6) { const x = n % cv.width; const y = (n / cv.width) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        if (x1 > x0) form = Math.round(((x1 - x0) / (y1 - y0)) * 10) / 10;
      };
      if (!orig) await loadScript('js/vendor/html2canvas.min.js').catch(() => {});
      const h = window.html2canvas;
      window.html2canvas = async (...a) => { const cv = await h(...a); messen(cv); return cv; };
      const blob = await docToPdf(document.querySelector('.invoice-doc'));
      window.html2canvas = h;
      return [form, btoa([...new Uint8Array(await blob.arrayBuffer())].map((n) => String.fromCharCode(n)).join(''))];
    });
    pruefe(`Foto unverzerrt: ${name}`, form, 1);
    if (BILDER) fs.writeFileSync(`${BILDER}/vz_${name}.pdf`, Buffer.from(pdf, 'base64'));
  }

  console.log(falsch ? `${falsch} falsch, ${gut} richtig` : `alles ok, ${gut} Prüfungen richtig`);
  await b.close();
  process.exitCode = falsch ? 1 : 0;
})().catch((e) => { console.log('ABBRUCH', e.message); process.exit(1); });
