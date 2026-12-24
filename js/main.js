'use strict';

/* ---------- Navigation ---------- */
$('#backBtn').addEventListener('click', () => {
  navDirection = 'back';
  if (history.length > 1) history.back();
  else go('#/');
});
$('#tabbar').addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (!a) return;
  const i = TABS.findIndex((t) => t.name === a.dataset.tab);
  const from = TABS.findIndex((t) => t.name === $('#tabbar a.active')?.dataset.tab);
  navDirection = from < 0 || i === from ? 'tab' : i > from ? 'next' : 'prev';
});

/* ---------- Tab-Markierung & Wischgesten ---------- */
const tabIndicator = document.createElement('div');
tabIndicator.className = 'tab-indicator';
$('#tabbar').appendChild(tabIndicator);

function moveTabIndicator(index, offset = 0) {
  tabIndicator.style.opacity = index < 0 ? 0 : 1;
  if (index >= 0) tabIndicator.style.transform = `translateX(${(index + offset) * 100}%)`;
}

// Hinweise am Rand: zeigen beim Wischen, welcher Tab links/rechts kommt
const swipeHints = ['left', 'right'].map((side) => {
  const el = document.createElement('div');
  el.className = `swipe-hint ${side}`;
  document.body.appendChild(el);
  return el;
});

(function setupSwipe() {
  const view = $('#view');
  const THRESHOLD = 90;
  let startX = 0;
  let startY = 0;
  let dx = 0;
  let tracking = false;
  let decided = false;
  let target = null;
  let ready = false;

  const targetFor = (dir) => {
    if (currentTab >= 0) {
      const t = TABS[currentTab + (dir < 0 ? 1 : -1)];
      return t ? { ...t, dir: dir < 0 ? 'next' : 'prev' } : null;
    }
    return dir > 0 ? { label: 'Zurück', icon: '‹', dir: 'back', back: true } : null;
  };
  const resetHints = () => swipeHints.forEach((h) => { h.classList.remove('show', 'ready'); h.style.transform = ''; });

  view.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || $('.lightbox')) return;
    if (e.target.closest('input, textarea, select, .doc-wrap, .thumbs')) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    tracking = true;
    decided = false;
    dx = 0;
  }, { passive: true });

  view.addEventListener('touchmove', (e) => {
    if (!tracking) return;
    const x = e.touches[0].clientX - startX;
    const y = e.touches[0].clientY - startY;
    if (!decided) {
      if (Math.abs(x) < 12 && Math.abs(y) < 12) return;
      decided = true;
      if (Math.abs(x) < Math.abs(y) * 1.4) { tracking = false; return; }
      target = targetFor(x);
    }
    if (Math.sign(x) !== Math.sign(dx || x)) target = targetFor(x);
    dx = target ? x : x / 4; // ohne Ziel nur mit Widerstand bewegen
    const progress = Math.min(Math.abs(dx) / THRESHOLD, 1);
    view.style.transition = 'none';
    view.style.transform = `translateX(${dx * 0.6}px)`;
    view.style.opacity = 1 - progress * 0.25;
    if (currentTab >= 0) moveTabIndicator(currentTab, target ? -dx / window.innerWidth : 0);
    const hint = swipeHints[dx > 0 ? 0 : 1];
    swipeHints[dx > 0 ? 1 : 0].classList.remove('show', 'ready');
    if (target) {
      hint.innerHTML = `<span class="ico">${target.icon}</span><span>${esc(target.label)}</span>`;
      hint.classList.add('show');
      hint.style.transform = `translateY(-50%) translateX(${(dx > 0 ? -1 : 1) * (1 - progress) * 110}%)`;
      if (progress >= 1 && !ready) vibrate(8);
      ready = progress >= 1;
      hint.classList.toggle('ready', ready);
    }
  }, { passive: true });

  const end = () => {
    if (!tracking) return;
    tracking = false;
    if (decided && target && Math.abs(dx) >= THRESHOLD) {
      const t = target;
      view.style.transition = 'transform .16s ease-in, opacity .16s ease-in';
      view.style.transform = `translateX(${dx > 0 ? 40 : -40}%)`;
      view.style.opacity = 0;
      setTimeout(() => {
        resetHints();
        navDirection = t.dir;
        if (t.back) history.length > 1 ? history.back() : go('#/');
        else go(t.hash);
      }, 140);
    } else {
      view.style.transition = 'transform .3s cubic-bezier(.2, .8, .2, 1), opacity .3s';
      view.style.transform = '';
      view.style.opacity = '';
      if (currentTab >= 0) moveTabIndicator(currentTab);
      resetHints();
    }
    ready = false;
    target = null;
  };
  view.addEventListener('touchend', end);
  view.addEventListener('touchcancel', end);
})();

/* ---------- Wie eine echte App ---------- */
// Leichtes Klicken im Finger bei Knöpfen, Tabs, Chips und Schaltern
document.addEventListener('click', (e) => {
  const el = e.target.closest('button, .btn, .tabbar a, .tile, .qa > *, .chip, .seg a, .typ-knopf, .tag-chip, summary, input[type=checkbox], input[type=radio], .knopf-ic, .rund');
  if (!el || el.closest('.frage')) return;
  haptik(el.matches('input, .chip, .seg a, .typ-knopf, .tag-chip, summary') ? 'auswahl' : 'leicht');
}, true);
// Langes Drücken öffnet kein Browser-Menü (außer in Eingabefeldern)
document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input, textarea, [contenteditable], .waehlbar')) e.preventDefault(); });
// Tastatur offen? Dann Tab-Leiste ausblenden, damit mehr Platz zum Tippen bleibt
(() => {
  let hoehe = innerHeight;
  const tippt = () => { const a = document.activeElement; return a && a.matches('input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]), textarea, [contenteditable]'); };
  const pruefe = () => {
    const vh = window.visualViewport?.height || innerHeight;
    if (!tippt()) hoehe = Math.max(hoehe, vh);
    document.body.classList.toggle('tastatur', tippt() && vh < hoehe - 120);
  };
  (window.visualViewport || window).addEventListener('resize', pruefe);
  document.addEventListener('focusout', () => setTimeout(pruefe, 60));
  document.addEventListener('focusin', () => setTimeout(pruefe, 350));
})();
// Android-Statusleiste in der Hintergrundfarbe der App, passend zu hell oder dunkel
const dunkelModus = matchMedia('(prefers-color-scheme: dark)');
function setupStatusBar() {
  const farbe = dunkelModus.matches ? '#0a1211' : '#eff3f1';
  $('meta[name=theme-color]').content = farbe;
  if (!NATIVE || !window.Capacitor?.Plugins?.StatusBar) return;
  native('StatusBar', 'setStyle', { style: dunkelModus.matches ? 'DARK' : 'LIGHT' }).catch(() => {});
  native('StatusBar', 'setBackgroundColor', { color: farbe }).catch(() => {});
}
dunkelModus.addEventListener('change', setupStatusBar);

/* ---------- Wellen-Effekt beim Tippen ---------- */
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('.btn, .stat, .card.link, .tabbar a, .tile, .qa > *');
  if (!el) return;
  const r = el.getBoundingClientRect();
  const size = Math.max(r.width, r.height) * 2;
  const ripple = document.createElement('span');
  ripple.className = 'ripple';
  ripple.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
  el.appendChild(ripple);
  setTimeout(() => ripple.remove(), 600);
});

/* ---------- Konfetti, wenn eine Rechnung bezahlt ist ---------- */
// Erfolg dezent bestätigen (früher Konfetti): kurzer Haken in der Bildschirmmitte
function confetti() {
  haptik('erfolg');
  const el = document.createElement('div');
  el.className = 'erfolg';
  el.innerHTML = icon('check');
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1350);
}

/* ---------- Stoppuhr-Knöpfe & Zeitanzeige ---------- */
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-start]');
  if (btn) { e.preventDefault(); startTimer(btn.dataset.start, btn.dataset.termin || '').then(() => { if (!location.hash || location.hash === '#/' || location.hash.startsWith('#/objekt/')) router(); }); return; }
  // Termin ohne Haus (Angebot vor Ort, Gespräch) direkt als erledigt markieren
  const done = e.target.closest('[data-done]');
  if (done) {
    e.preventDefault();
    const t = await DB.get('appointments', done.dataset.done);
    if (!t) return;
    t.erledigt = true;
    await DB.put('appointments', t);
    vibrate(15);
    toast(`✓ ${terminTyp(t).label} erledigt`);
    scheduleNotifications(true);
    router();
  }
});
$('#timerPill').addEventListener('click', async () => {
  if (await frage('Zeitmessung beenden und Einsatz erfassen?')) stopTimer();
});

/* ---------- Übernahme der Daten aus Version 1.x ---------- */
// Früher hatte jeder Kunde genau ein „Objekt“ (Adresse, Plan, Preis). Jetzt: Auftraggeber → Häuser.
// Firmenname auf PURE TOTH umstellen (nur einmal, eigene Änderungen bleiben erhalten)
async function umbenennenFirma() {
  if (S.firmaUmbenannt) return;
  if (S.firma === 'Toths Reinigungsservice') S.firma = 'PURE TOTH';
  if (S.slogan === 'Sauber · Zuverlässig · Persönlich') S.slogan = 'Sauberkeit mit Anspruch';
  S.firmaUmbenannt = true;
  await saveSettings();
}

async function migrate() {
  if (S.schema >= 2) return;
  const [customers, visits, appts] = await Promise.all([DB.all('customers'), DB.all('visits'), DB.all('appointments')]);
  const objects = await DB.all('objects');
  for (const c of customers) {
    if (objects.some((o) => o.kundeId === c.id)) continue;
    const o = await DB.put('objects', {
      kundeId: c.id, name: '', strasse: c.strasse || c.name, plzOrt: c.plzOrt || '', etagen: 0, eingaenge: 1, aufzug: false,
      zugang: '', vorOrtName: '', vorOrtTelefon: '', intervallTage: c.intervallTage || 0, wochentag: c.wochentag ?? '', uhrzeit: c.uhrzeit || '',
      abrechnung: c.abrechnung || 'stunde', monatspauschale: c.monatspauschale || 0, stundensatz: c.stundensatz || S.stundensatz,
      winterAbrechnung: 'keiner', winterPreis: 2500, notizen: c.notizen || '', aktiv: c.aktiv !== false, aufgaben: taskList(c),
    });
    for (const v of visits.filter((x) => x.kundeId === c.id && !x.objektId)) { v.objektId = o.id; await DB.put('visits', v); }
    for (const a of appts.filter((x) => x.kundeId === c.id && !x.objektId)) { a.objektId = o.id; await DB.put('appointments', a); }
  }
  // Haushalts-Vorlagen aus Version 1 gegen die für Mehrfamilienhäuser tauschen, wenn unverändert
  if (S.leistungen.map((l) => l.id).join(',') === OLD_LEISTUNG_IDS) S.leistungen = DEFAULT_LEISTUNGEN;
  S.schema = 2;
  await saveSettings();
}

/* ---------- Android-Zurück-Geste ---------- */
// Wischen vom Rand bzw. Zurück-Taste: erst offene Fenster schließen, dann eine Seite zurück,
// nur auf der Startseite wird die App beendet.
function setupBackButton() {
  const App = window.Capacitor?.Plugins?.App;
  if (!NATIVE || !App) return;
  App.addListener('backButton', () => {
    const sheet = $('.sheet-backdrop');
    if (sheet) { const ab = sheet.querySelector('[data-act=cancel]'); if (ab) ab.click(); else sheet.click(); return; }
    if ($('.lightbox')) { $('.lightbox').remove(); return; }
    const path = location.hash.slice(1) || '/';
    if (path !== '/') {
      if (history.length > 1) history.back();
      else go('#/', true);
      return;
    }
    App.exitApp();
  });
}

/* ---------- Schnell erfassen: Plus-Knopf mit Auswahl ---------- */
const SCHNELL = [
  ['checkSquare', 'Einsatz', '#/einsatz/neu', 'c-gruen'],
  ['camera', 'Beleg', '#/ausgabe/neu', 'c-gold'],
  ['truck', 'Fahrt', '#/fahrt/neu', 'c-blau'],
  ['alert', 'Mangel', '#/mangel/neu', 'c-rot'],
  ['calendar', 'Termin', '#/termin/neu', 'c-lila'],
  ['fileEdit', 'Angebot', '#/angebot/neu', 'c-orange'],
  ['snow', 'Winter', '#/winter/neu', 'c-cyan'],
  ['receipt', 'Rechnung', '#/rechnung/neu', 'c-indigo'],
];
function schnellMenue() {
  const huelle = document.createElement('div');
  huelle.className = 'sheet-backdrop';
  huelle.innerHTML = `<div class="sheet schnell">
    <div class="sheet-griff"></div>
    <h3>Schnell erfassen</h3>
    <div class="schnell-grid">${SCHNELL.map(([ic, text, href, farbe]) => `<a href="${href}" class="${farbe}"><span>${icon(ic)}</span>${text}</a>`).join('')}
      <button type="button" class="c-blau" id="qrCheckin"><span>${icon('qr')}</span>QR-Check-in am Haus</button></div>
  </div>`;
  const zu = () => { huelle.classList.add('closing'); setTimeout(() => huelle.remove(), 200); };
  huelle.addEventListener('click', (e) => { if (e.target === huelle || e.target.closest('a, button')) zu(); });
  document.body.appendChild(huelle);
  $('#qrCheckin', huelle).addEventListener('click', qrCheckin);
  vibrate(10);
}
$('#fab')?.addEventListener('click', schnellMenue);

/* ---------- Dokumente (Rechnung, Vertrag …): passen auf den Bildschirm, Antippen macht sie groß ---------- */
const DOK_BREITE = 560; // Mindestbreite von .invoice-doc
const DOK_GROSS = 1.25;
function dokZoom() {
  const z = Math.min(1, (document.documentElement.clientWidth - 32) / DOK_BREITE);
  document.documentElement.style.setProperty('--dok-zoom', z.toFixed(4));
  document.body.classList.toggle('dok-klein', z < 1);
}
dokZoom();
window.addEventListener('resize', dokZoom);
document.addEventListener('click', (e) => {
  const huelle = e.target.closest('.dok-klein .doc-wrap');
  if (!huelle || e.target.closest('a, button, input, [data-view]') || !e.target.closest('.invoice-doc')) return;
  if (String(getSelection())) return; // Text markieren soll nicht vergrößern
  const doc = huelle.querySelector('.invoice-doc');
  const r = doc.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width;
  const y = (e.clientY - r.top) / r.height;
  const gross = huelle.classList.toggle('gross');
  // Die angetippte Stelle bleibt unter dem Finger
  const n = doc.getBoundingClientRect();
  if (gross) huelle.scrollLeft = x * n.width - huelle.clientWidth / 2;
  window.scrollBy({ top: n.top + y * n.height - e.clientY, behavior: 'instant' });
});

/* ---------- App-Sperre mit Fingerabdruck (nur Android) ---------- */
const SPERRE_NACH_MS = 30000; // nach 30 Sekunden im Hintergrund wieder sperren
let entsperrtUm = Date.now();

async function sperrenWennNoetig(sofort = false) {
  if (!NATIVE || !S.appSperre) return;
  if (!sofort && Date.now() - entsperrtUm < SPERRE_NACH_MS) return;
  document.body.classList.add('gesperrt');
  let sperre = document.querySelector('.sperre');
  if (!sperre) {
    sperre = document.createElement('div');
    sperre.className = 'sperre';
    sperre.innerHTML = '<div class="sperre-card"><div class="einf-icon">🔒</div><h2>PURE TOTH</h2><p>Bitte mit Fingerabdruck oder Gerätesperre entsperren.</p><button class="btn" type="button" id="entsperren">Entsperren</button></div>';
    document.body.appendChild(sperre);
    sperre.querySelector('#entsperren').addEventListener('click', () => entsperren());
  }
  entsperren();
}

async function entsperren() {
  try {
    const { isAvailable } = await native('BiometricAuthNative', 'checkBiometry', {});
    // Ohne Fingerabdruck oder Gerätesperre nicht aussperren
    if (!isAvailable) return entsperrtVerlassen();
    await native('BiometricAuthNative', 'internalAuthenticate', { reason: 'PURE TOTH entsperren', androidTitle: 'Entsperren', cancelTitle: 'Abbrechen', allowDeviceCredential: true });
    entsperrtVerlassen();
  } catch {
    // Abgebrochen: Sperre bleibt, der Knopf zum Erneutversuchen steht darauf
  }
}

function entsperrtVerlassen() {
  entsperrtUm = Date.now();
  document.querySelector('.sperre')?.remove();
  document.body.classList.remove('gesperrt');
}

/* ---------- Start ---------- */
window.addEventListener('hashchange', router);
// Kopfzeile bekommt beim Scrollen ihren Hintergrund (Startseite: Begrüßung liegt darunter)
window.addEventListener('scroll', () => document.body.classList.toggle('gescrollt', scrollY > 24), { passive: true });

(async () => {
  await loadSettings();
  await migrate();
  await umbenennenFirma();
  await applyDuePrices();
  // Alte, zu niedrige Richtwerte für Angebote durch die neuen ersetzen – eigene Änderungen bleiben
  if (!S.kalkV3) {
    if (!S.kalk || S.kalk.proEtage <= 800) S.kalk = { ...DEFAULT_SETTINGS.kalk };
    S.kalkV3 = true;
    await saveSettings();
  }
  router();
  updateTimerPill();
  setupBackButton();
  setupStatusBar();
  if (S.timer) zeigeTimerBenachrichtigung(S.timer.objektId);
  sperrenWennNoetig(true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sperrenWennNoetig(); });
  papierkorbAufraeumen();
  autoBackup().then(cloudAbgleichen).then(() => cloudSicherung());
  setupNotificationActions();
  setupWidget();
  scheduleNotifications();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { scheduleNotifications(); cloudSicherung(); } });
  navigator.storage?.persist?.();
  if (!NATIVE && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();

// Startanimation nach dem Ausblenden aus dem Dokument nehmen
setTimeout(() => document.getElementById('splash')?.remove(), 1700);
