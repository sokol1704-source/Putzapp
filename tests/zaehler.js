// Zählerablesung: Eingabe, Prüfungen, Foto, PDF, Folgejahr, Papierkorb und Update einer alten Datenbank.
// Start wie smoke.js. Optional: BILDER=/ordner speichert Bildschirmfotos und die PDF dort.
const fs = require('fs');
const { chromium, devices } = require('playwright');
const B = process.env.APP_URL || 'http://localhost:8765/';
const BILDER = process.env.BILDER;
const ST = '2026-12-31';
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
  // Alte Datenbank (Version 6, ohne Zähler) mit einem Haus anlegen, dann die App öffnen
  await p.route('**/alt.html', (r) => r.fulfill({ contentType: 'text/html', body: '<p>alt' }));
  await p.goto(`${B}alt.html`);
  await p.evaluate(() => new Promise((ok, nein) => {
    const r = indexedDB.open('toths-reinigung', 6);
    r.onupgradeneeded = () => {
      for (const s of ['customers', 'objects', 'visits', 'photos', 'appointments', 'invoices', 'settings', 'maengel', 'winter', 'angebote', 'ausgaben', 'fahrten', 'unterschriften', 'material', 'akquise', 'papierkorb', 'schluessel']) r.result.createObjectStore(s, { keyPath: 'id' });
      const t = r.transaction;
      t.objectStore('settings').put({ id: 'main', firma: 'PURE TOTH', inhaber: 'Tobias Toth', strasse: 'X 1', plzOrt: '1 A', steuernummer: '1/2/3', kalkV3: true, einfuehrung: true, einfuehrungVersion: 99 });
      t.objectStore('customers').put({ id: 'k', name: 'Hausverwaltung Test', ansprechpartner: 'Frau Meier', strasse: 'A 1', plzOrt: '1 B' });
      t.objectStore('objects').put({ id: 'o', kundeId: 'k', name: '', strasse: 'Musterweg 5', plzOrt: '12345 Musterstadt', abrechnung: 'monat', monatspauschale: 25000, aufgaben: [], aktiv: true });
    };
    r.onsuccess = () => { r.result.close(); ok(); }; r.onerror = () => nein(r.error);
  }));
  const geh = async (h) => { await p.goto('about:blank').catch(() => {}); await p.goto(`${B}#${h}`); await p.waitForTimeout(450); };
  const text = () => p.evaluate(() => document.querySelector('main').innerText);
  const bild = async (n) => { if (BILDER) await p.screenshot({ path: `${BILDER}/zae_${n}.png` }); };
  const zaehler = () => p.evaluate(async () => (await DB.all('zaehler')));
  const klick = async (s, ms = 450) => { await p.evaluate((x) => document.querySelector(x).click(), s); await p.waitForTimeout(ms); };
  const speichern = () => klick('#save');
  const weiter = () => klick('button[value=weiter]');
  await geh('/objekt/o');
  pruefe('Altes Haus nach dem Update noch da', (await text()).includes('Musterweg 5'));
  pruefe('Knopf beim Haus', await p.evaluate(() => !!document.querySelector('a[href="#/objekt/o/zaehler"]')));

  await geh('/objekt/o/zaehler');
  pruefe('Stichtag ist Jahresende', await p.inputValue('#stichtag'), ST);
  await p.fill('#objektNr', '4711'); await p.waitForTimeout(200);
  await bild('leer');
  await klick('a[href^="#/zaehler/neu"]');
  // Erster Zähler mit Foto
  await p.fill('[name=nummer]', '1EMH0012345678'); await p.fill('[name=standort]', 'Keller');
  await p.fill('[name=stand]', '12.345,6x'); await speichern();
  pruefe('Buchstaben im Stand werden abgelehnt', (await zaehler()).length, 0);
  await p.keyboard.press('Escape'); await p.evaluate(() => document.querySelector('.frage-huelle button, .frage button, [data-ja]')?.click()); await p.waitForTimeout(300);
  await p.fill('[name=stand]', '12.345,6');
  // Hochkantes Foto mit einem Kreis: in der PDF darf er kein Ei werden
  const foto = await p.evaluate(() => { const x = document.createElement('canvas'); x.width = 900; x.height = 1200; const g = x.getContext('2d'); g.fillStyle = '#d7dde0'; g.fillRect(0, 0, 900, 1200); g.fillStyle = '#23303a'; g.beginPath(); g.arc(450, 600, 380, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(200, 520, 500, 130); g.fillStyle = '#111'; g.font = 'bold 100px monospace'; g.fillText('012345,6', 215, 620); return x.toDataURL('image/jpeg').split(',')[1]; });
  const datei = { name: 'z.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(foto, 'base64') };
  await p.setInputFiles('#photos input[multiple]', datei); await p.waitForTimeout(500);
  await bild('formular');
  await weiter();
  pruefe('Nächster: neues leeres Formular', [await p.inputValue('[name=nummer]'), await p.inputValue('[name=stand]')], ['', '']);
  // Zweiter: Einheit folgt der Art
  await p.selectOption('[name=art]', 'Kaltwasser');
  pruefe('Einheit passt zur Art', await p.inputValue('[name=einheit]'), 'm³');
  await p.fill('[name=nummer]', '8SEN0199'); await p.fill('[name=standort]', 'Keller'); await p.fill('[name=stand]', '00873,412'); await weiter();
  // Dritter: Wohnung ohne Zugang
  await p.evaluate(() => document.querySelector('[name=bereich][value=einzel]').click());
  await p.selectOption('[name=art]', 'Wärme / Heizung'); await p.fill('[name=standort]', 'Wohnung 2, 1. OG links');
  await p.evaluate(() => document.querySelector('[name=nicht]').click()); await bild('kein_zugang'); await weiter();
  // Vierter: Wohnung, anderes Ablesedatum, noch ein Foto
  pruefe('Wohnung bleibt vorgewählt', await p.evaluate(() => document.querySelector('[name=bereich]:checked').value), 'einzel');
  await p.selectOption('[name=art]', 'Strom'); await p.fill('[name=nummer]', '1ISK7700'); await p.fill('[name=standort]', 'Wohnung 1, EG'); await p.fill('[name=stand]', '4502'); await p.fill('[name=datum]', '2026-12-29');
  await p.setInputFiles('#photos input[multiple]', datei); await p.waitForTimeout(500); await speichern();
  let z = await zaehler();
  pruefe('Vier Zähler gespeichert', z.length, 4);
  pruefe('Stand bleibt wie eingetippt', z.map((x) => x.staende[ST].stand || x.staende[ST].grund).sort(), ['00873,412', '12.345,6', '4502', 'Kein Zugang']);
  const doc = await p.evaluate(() => document.querySelector('.zaehler-doc').innerText);
  for (const s of ['4711', 'Musterweg 5', '1EMH0012345678', '8SEN0199', '1ISK7700', '12.345,6', '00873,412', '4502', '29.12.2026', '30.12.2026', '31.12.2026', 'Kein Zugang', 'Wohnung 1, EG', 'Keller']) pruefe(`In der PDF: ${s}`, doc.includes(s));
  pruefe('Zwei Fotos in der PDF', await p.evaluate(() => document.querySelectorAll('.zaehler-fotos img').length), 2);
  await bild('liste');
  // Zwei Eingaben direkt hintereinander dürfen sich nicht überschreiben
  await p.evaluate(() => { for (const [s, w] of [['#objektNr', '4711'], ['#notiz', 'Hinweis'], ['#objektNr', '4711']]) { const e = document.querySelector(s); e.value = w; e.dispatchEvent(new Event('input', { bubbles: true })); } });
  await p.waitForTimeout(300);
  pruefe('Objekt-Nr. und Hinweis beide gespeichert', await p.evaluate(async (s) => { const o = await DB.get('objects', 'o'); return [o.objektNr, o.ablesung[s].notiz]; }, ST), ['4711', 'Hinweis']);
  // PDF senden: Datei und Begleittext abfangen
  await p.evaluate(() => { window.shareFiles = async (d, t, x) => { window.__geteilt = { d, t, x }; return true; }; });
  await klick('#sendPdf', 0); await p.waitForFunction(() => window.__geteilt, null, { timeout: 15000 }); await p.waitForTimeout(300);
  const g = await p.evaluate(async () => ({ name: __geteilt.d[0].name, x: __geteilt.x, pdf: btoa([...new Uint8Array(await __geteilt.d[0].blob.arrayBuffer())].map((n) => String.fromCharCode(n)).join('')) }));
  const pdf = Buffer.from(g.pdf, 'base64');
  pruefe('PDF erzeugt', pdf.subarray(0, 4).toString() === '%PDF' && pdf.length > 50000);
  pruefe('Objekt-Nr. und Adresse in der Nachricht', g.x.includes('4711') && g.x.includes('Musterweg 5') && g.x.includes('31.12.2026'));
  if (BILDER) fs.writeFileSync(`${BILDER}/zaehler.pdf`, pdf);
  pruefe('Als geteilt gemerkt', await p.evaluate(async (s) => (await DB.get('objects', 'o')).ablesung[s].gesendet, ST), '2026-12-30');
  // Papierkorb: Zähler samt Foto weg und wieder da
  const strom = z.find((x) => x.nummer === '1EMH0012345678').id;
  await geh('/fotos'); pruefe('Zählerfotos auf der Fotoseite', await p.evaluate(() => document.querySelectorAll('.foto-grid a[href^="#/zaehler/"]').length), 2);
  await geh(`/zaehler/${strom}?stichtag=${ST}`);
  await p.evaluate(async (id) => { const it = await DB.get('zaehler', id); await inPapierkorb({ titel: 'Zähler', eintraege: [{ store: 'zaehler', item: it }], fotos: await fotoIds(id) }); await ausPapierkorb((await DB.all('papierkorb'))[0].id); }, strom);
  pruefe('Aus dem Papierkorb zurück, mit Foto', await p.evaluate(async (id) => [(await DB.all('zaehler')).length, (await DB.by('photos', 'visitId', id)).length], strom), [4, 1]);
  // Nächstes Jahr: Zähler sind da, Stand fehlt, kleinerer Stand fällt auf
  await p.clock.setFixedTime(new Date('2027-12-30T10:00:00'));
  await geh('/'); pruefe('Startseite erinnert', (await text()).includes('Zähler ablesen: Musterweg 5 (4 offen)'));
  await geh('/objekt/o/zaehler'); pruefe('Neuer Stichtag', await p.inputValue('#stichtag'), '2027-12-31'); pruefe('Alle vier offen', (await text()).includes('4 offen'));
  await geh(`/zaehler/${strom}`); pruefe('Voriger Stand steht dabei', (await text()).includes('Voriger Stand: 12.345,6 kWh'));
  await p.fill('[name=stand]', '1234'); await speichern();
  pruefe('Kleinerer Stand: Rückfrage statt Speichern', await p.evaluate(async (id) => [(await DB.get('zaehler', id)).staende['2027-12-31'] ?? null, document.body.innerText.includes('Bitte nochmal schauen')], strom), [null, true]);
  await geh(`/zaehler/${strom}`); await p.fill('[name=stand]', '13900,1'); await weiter();
  pruefe('Springt zum nächsten offenen Zähler', await p.evaluate((id) => location.hash.startsWith('#/zaehler/') && !location.hash.includes(id), strom));
  pruefe('Alter Stand bleibt erhalten', (await p.evaluate(async (id) => (await DB.get('zaehler', id)).staende, strom))[ST].stand, '12.345,6');
  // Am 30.12. statt am 31.12. abgelesen und geschickt: Startseite, Liste und Hausseite richten sich danach
  await p.clock.setFixedTime(new Date('2028-12-30T17:00:00'));
  await p.evaluate(async () => { for (const z of await DB.all('zaehler')) { z.staende['2028-12-30'] = { stand: '99999', datum: '2028-12-30' }; await DB.put('zaehler', z); } });
  const startText = async () => { await geh('/'); return p.evaluate(() => document.querySelector('main').textContent); };
  const st1 = await startText(); pruefe('Anderer Stichtag: nichts offen, nur weitergeben', [st1.includes('Zähler ablesen'), st1.includes('Zählerstände weitergeben: Musterweg 5')], [false, true]);
  pruefe('Jeder Punkt der Startseite hat ein Symbol', await p.evaluate(() => [...document.querySelectorAll('.hinweis > span:first-child')].every((s) => s.querySelector('svg'))));
  await geh('/zaehler'); pruefe('Liste: vier von vier zum 30.12.', (await text()).includes('4 von 4 abgelesen zum 30.12.2028'));
  await geh('/objekt/o/zaehler'); pruefe('Hausseite öffnet den 30.12.', await p.inputValue('#stichtag'), '2028-12-30');
  await klick('#gegeben', 500); pruefe('Weitergegeben: Startseite leer', (await startText()).includes('Zählerst'), false);
  await geh('/objekt/o/zaehler'); await klick('#gegeben', 500); pruefe('Zurückgenommen: wieder da', (await startText()).includes('Zählerstände weitergeben'));
  await geh('/objekt/o/zaehler?stichtag=2028-12-31'); pruefe('31.12. bleibt wählbar', (await text()).includes('4 offen'));
  // Im Januar geht es noch um das alte Jahr
  await p.clock.setFixedTime(new Date('2028-01-04T10:00:00')); await geh('/objekt/o/zaehler'); pruefe('Januar: Stichtag Vorjahr', await p.inputValue('#stichtag'), '2027-12-31');
  await b.close();
  console.log(falsch ? `${falsch} falsch, ${gut} richtig` : `alles ok, ${gut} Prüfungen richtig`);
  process.exit(falsch ? 1 : 0);
})().catch((e) => { console.log('ABBRUCH', e.message.slice(0, 400)); process.exit(1); });
