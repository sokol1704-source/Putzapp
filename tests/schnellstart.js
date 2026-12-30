// Schnellstart am App-Symbol und Widget-Tipps: nachgestellte Android-Schnittstelle, Start wie smoke.js.
const fs = require('fs');
const { chromium, devices } = require('playwright');
const src = fs.readFileSync(`${__dirname}/smoke.js`, 'utf8');
const seed = new Function(`${src.slice(src.indexOf('async function seed'), src.indexOf('(async () => {\n  const b'))};return seed`)();
const B = process.env.APP_URL || 'http://localhost:8765/';
let falsch = 0; let gut = 0;
const pruefe = (name, ist, soll) => { if (JSON.stringify(ist) === JSON.stringify(soll)) gut++; else { falsch++; console.log('FALSCH', name, '\n   ist ', JSON.stringify(ist), '\n   soll', JSON.stringify(soll)); } };

(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['Pixel 7'], locale: 'de-DE', reducedMotion: 'reduce', serviceWorkers: 'block' });
  const p = await c.newPage();
  p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => { falsch++; console.log('FEHLER', e.message); });
  await p.addInitScript(() => {
    let wartend = null; let melden = () => {};
    try { wartend = JSON.parse(localStorage.getItem('test-tipp')); localStorage.removeItem('test-tipp'); } catch { /* leer */ }
    window.tipp = (was, mehr = {}) => { wartend = { was, ...mehr }; melden(); };
    const leer = new Proxy({}, { get: () => async () => ({ remove() {} }) });
    window.Capacitor = {
      isNativePlatform: () => true, getPlatform: () => 'android',
      Plugins: new Proxy({}, { get: (_, n) => (n === 'Widget' ? { addListener: (e, fn) => { melden = fn; } } : leer) }),
      nativePromise: async (plugin, m) => {
        if (plugin === 'Widget' && m === 'aktion') { const a = wartend || {}; wartend = null; return a; }
        return { files: [], notifications: [], display: 'denied', value: null };
      },
    };
  });
  await p.goto(`${B}#/`);
  await p.waitForTimeout(500);
  const ids = await seed(p);
  const hash = () => p.evaluate(() => location.hash);
  const kalt = async (was) => { await p.evaluate((w) => localStorage.setItem('test-tipp', JSON.stringify({ was: w })), was); await p.goto('about:blank'); await p.goto(`${B}#/`); await p.waitForTimeout(700); };
  const warm = async (was, mehr) => { await p.evaluate(([w, m]) => window.tipp(w, m), [was, mehr]); await p.waitForTimeout(500); };

  const ZIELE = { 'neu-einsatz': '#/einsatz/neu', 'neu-mangel': '#/mangel/neu', 'neu-aufgabe': '#/aufgabe/neu', 'neu-zaehler': `#/objekt/${ids.o}/zaehler` };
  for (const [was, ziel] of Object.entries(ZIELE)) {
    await kalt(was);
    pruefe(`App war zu: ${was}`, [await hash(), !!(await p.$('main input'))], [ziel, true]);
    await p.evaluate(() => { location.hash = '#/rechnungen'; });
    await p.waitForTimeout(300);
    await warm(was);
    pruefe(`App war offen: ${was}`, await hash(), ziel);
  }
  await p.goBack();
  await p.waitForTimeout(300);
  pruefe('Zurück geht zur vorigen Seite', await hash(), '#/rechnungen');

  // Schnell hintereinander tippen: Die langsamere Seite darf die zuletzt gewählte nicht überschreiben
  let daneben = 0;
  for (const ziel of ['/einstellungen', '/ausgabe/neu', '/leistungen', '/papierkorb', '/aufgaben']) {
    await p.evaluate(async (z) => { location.hash = '#/'; await new Promise((r) => { setTimeout(r, 8); }); location.hash = `#${z}`; }, ziel);
    await p.waitForTimeout(400);
    if (await p.evaluate(() => document.body.dataset.seite === 'start' || document.querySelector('main .gruss'))) daneben++;
  }
  pruefe('Schneller Wechsel zeigt die letzte Seite', daneben, 0);

  // Gleiche Seite schon offen: Eingaben bleiben stehen
  await warm('neu-aufgabe');
  await p.fill('[name=titel]', 'halb getippt');
  await warm('neu-aufgabe');
  pruefe('Angefangene Eingabe bleibt', await p.inputValue('[name=titel]'), 'halb getippt');
  // Offenes Plus-Menü verschwindet
  await p.evaluate(() => { location.hash = '#/'; });
  await p.waitForTimeout(300);
  await p.click('#fab');
  await warm('neu-mangel');
  pruefe('Offenes Menü geht zu', [await hash(), await p.$$eval('.sheet-backdrop', (x) => x.length)], ['#/mangel/neu', 0]);
  // Mehrere Häuser: erst auswählen
  await p.evaluate(async (k) => { await DB.put('objects', { kundeId: k, name: 'Zweites', strasse: 'B 2', plzOrt: '1 A', aufgaben: [], aktiv: true }); }, ids.k);
  await warm('neu-zaehler');
  pruefe('Zähler bei zwei Häusern: Liste', await hash(), '#/zaehler');
  // Unbekanntes und normale Widget-Tipps
  await warm('toString');
  pruefe('Unbekannter Tipp öffnet die Startseite', await hash(), '#/');
  await warm('haus', { objektId: ids.o });
  pruefe('Widget: Haus öffnen', await hash(), `#/objekt/${ids.o}`);
  await warm('start', { objektId: ids.o });
  pruefe('Widget: Zeit starten', await p.evaluate(() => S.timer?.objektId), ids.o);
  await warm('neu-mangel');
  pruefe('Laufende Zeit läuft weiter', [await hash(), await p.evaluate(() => !!S.timer)], ['#/mangel/neu', true]);
  await warm('fertig');
  pruefe('Widget: Fertig', [(await hash()).startsWith('#/einsatz/neu?objekt='), await p.evaluate(() => !!S.timer)], [true, false]);
  console.log(falsch ? `${falsch} falsch, ${gut} richtig` : `alles ok, ${gut} Prüfungen richtig`);
  await b.close();
  process.exitCode = falsch ? 1 : 0;
})().catch((e) => { console.log('ABBRUCH', e.message); process.exit(1); });
