'use strict';

/* ---------- Hilfsfunktionen ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl2br = (v) => esc(v).replace(/\n/g, '<br>');

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoDate(new Date());
const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return isoDate(d); };
const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000);
const fmtDate = (s) => (s ? parseISO(s).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
const fmtDateLong = (s) => parseISO(s).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const fmtDay = (s) => fmtDate(s).slice(0, 6);
const money = (c) => (c / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const num = (v) => parseFloat(String(v ?? '').replace(',', '.')) || 0;
const fmtNum = (n) => Number(n).toLocaleString('de-DE', { maximumFractionDigits: 2 });
const centsInput = (c) => (c ? (c / 100).toFixed(2) : '');
const toCents = (v) => Math.round(num(v) * 100);
const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'de');
const monthLabel = (m) => parseISO(`${m}-01`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
const lastOfMonth = (m) => { const [y, mo] = m.split('-').map(Number); return isoDate(new Date(y, mo, 0)); };
const prevMonth = () => { const d = new Date(); d.setDate(0); return isoDate(d).slice(0, 7); };
const hoursBetween = (von, bis) => {
  const [h1, m1] = von.split(':').map(Number);
  const [h2, m2] = bis.split(':').map(Number);
  let mins = h2 * 60 + m2 - (h1 * 60 + m1);
  if (mins < 0) mins += 24 * 60;
  return Math.round(mins / 15) / 4;
};
// Winterdienst-Saison: Oktober bis April, benannt nach dem Startjahr ("2026/27")
const seasonOf = (datum) => { const [y, m] = datum.split('-').map(Number); const start = m >= 7 ? y : y - 1; return `${start}/${String(start + 1).slice(2)}`; };
const isWinter = () => { const m = new Date().getMonth() + 1; return m >= 11 || m <= 3; };

// Kurzer Hinweis unten. Mit { knopf, fn } kommt ein Knopf dazu, z. B. „Rückgängig“.
function toast(msg, { knopf, fn } = {}) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('mit-knopf', !!knopf);
  if (knopf) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = knopf;
    b.addEventListener('click', () => { t.classList.remove('show'); fn(); }, { once: true });
    t.append(b);
  }
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), knopf ? 7000 : 2600);
}

function go(hash, replace = false) {
  if (replace) location.replace(hash);
  else location.hash = hash;
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}


/* ---------- Teilen, Drucken (Android-App über native Plugins) ---------- */
const NATIVE = !!window.Capacitor?.isNativePlatform?.();
const native = (plugin, method, options) => window.Capacitor.nativePromise(plugin, method, options);

/* ---------- Wie eine echte App: Vibration, eigene Dialoge ---------- */
// Fühlbares Feedback über den Android-Vibrationsmotor (kurzes „Klicken“ statt Brummen)
function haptik(art = 'leicht') {
  if (S?.vibration === false) return;
  if (NATIVE && window.Capacitor?.Plugins?.Haptics) {
    const H = 'Haptics';
    const stil = { leicht: 'LIGHT', mittel: 'MEDIUM', stark: 'HEAVY' }[art];
    if (stil) return native(H, 'impact', { style: stil }).catch(() => {});
    if (art === 'auswahl') return native(H, 'selectionStart').then(() => native(H, 'selectionChanged')).then(() => native(H, 'selectionEnd')).catch(() => {});
    const typ = { erfolg: 'SUCCESS', warnung: 'WARNING', fehler: 'ERROR' }[art];
    if (typ) return native(H, 'notification', { type: typ }).catch(() => {});
  }
  navigator.vibrate?.({ leicht: 8, auswahl: 5, mittel: 14, stark: 24, erfolg: [12, 60, 18], warnung: [20, 50, 20], fehler: [30, 40, 30, 40, 30] }[art] || 8);
}
// Ältere Aufrufe mit Millisekunden weiter unterstützen
const vibrate = (ms = 10) => haptik(Array.isArray(ms) || ms === 15 ? 'erfolg' : ms >= 20 ? 'mittel' : 'leicht');

// App-Dialog von unten statt Browser-Fenster („localhost sagt …“). Gibt true/false zurück,
// mit { eingabe } den eingegebenen Text (oder null bei Abbrechen).
function frage(text, { ja = 'OK', nein = 'Abbrechen', gefahr, titel, eingabe, nurOk, text: erklaerung } = {}) {
  if (erklaerung) { titel = text; text = erklaerung; }
  gefahr ??= /lösch|entfern|storn|zurücksetzen|überschreib/i.test(text);
  if (!titel) {
    // Erste Zeile bzw. erster Satz wird zur Überschrift. Abkürzungen wie „Bahnhofstr. 12“ oder „ca.“ trennen nicht.
    const m = String(text).match(/^([^\n]+?(?:[?!]|(?<!str)(?<=[a-zäöüß]{4})\.(?=\s+[A-ZÄÖÜ]|\s*$)|(?=\n)))(?:\s+|$)([\s\S]*)$/) || [null, String(text), ''];
    if (m[1].length <= 90) { titel = m[1].replace(/\.$/, ''); text = m[2].trim(); }
  }
  if (ja === 'OK' && !nurOk) ja = gefahr ? (/storn/i.test(titel + text) ? 'Stornieren' : /zurücksetzen/i.test(titel + text) ? 'Zurücksetzen' : 'Löschen') : 'Ja';
  haptik(gefahr ? 'warnung' : 'leicht');
  return new Promise((resolve) => {
    const huelle = document.createElement('div');
    huelle.className = 'sheet-backdrop frage-huelle';
    huelle.innerHTML = `<div class="sheet frage${gefahr ? ' gefahr' : ''}" role="alertdialog" aria-modal="true">
      <div class="sheet-griff"></div>
      <div class="frage-ic">${icon(gefahr ? 'trash' : nurOk ? 'info' : 'help')}</div>
      ${titel ? `<h3>${esc(titel)}</h3>` : ''}
      ${text ? `<p>${esc(text).replace(/\n/g, '<br>')}</p>` : ''}
      ${eingabe ? `<input class="frage-eingabe" placeholder="${esc(eingabe)}" autocomplete="off" autocapitalize="characters">` : ''}
      <div class="frage-knoepfe">
        ${nurOk ? '' : `<button class="btn ghost" data-act="cancel">${esc(nein)}</button>`}
        <button class="btn${gefahr ? ' gefahr' : ''}" data-act="ok">${esc(ja)}</button>
      </div>
    </div>`;
    const zu = (wert) => {
      huelle.classList.add('closing');
      setTimeout(() => huelle.remove(), 200);
      resolve(wert);
    };
    huelle.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'ok') { haptik(gefahr ? 'mittel' : 'leicht'); zu(eingabe ? $('.frage-eingabe', huelle).value.trim() : true); }
      else if (act === 'cancel' || e.target === huelle) zu(eingabe ? null : nurOk ? true : false);
    });
    huelle.addEventListener('keydown', (e) => { if (e.key === 'Enter' && eingabe) $('[data-act=ok]', huelle).click(); });
    document.body.appendChild(huelle);
    if (eingabe) setTimeout(() => $('.frage-eingabe', huelle)?.focus({ preventScroll: true }), 350);
  });
}
const hinweis = (text) => frage(text, { nurOk: true, ja: 'Verstanden', gefahr: false });

const blobToDataUrl = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});

const isCancel = (e) => /cancel|abort/i.test(`${e.name} ${e.message}`);

// Dateien (und optional Text) teilen: WhatsApp, E-Mail, Drive … Gibt false zurück, wenn das Gerät kein Teilen kann.
async function shareFiles(files, title, text = '') {
  try {
    if (NATIVE) {
      const uris = [];
      for (const f of files) {
        const data = (await blobToDataUrl(f.blob)).split(',')[1];
        uris.push((await native('Filesystem', 'writeFile', { path: f.name, data, directory: 'CACHE' })).uri);
      }
      await native('Share', 'share', { title, dialogTitle: title, files: uris, ...(text ? { text } : {}) });
      return true;
    }
    const list = files.map((f) => new File([f.blob], f.name, { type: f.blob.type }));
    if (!navigator.canShare?.({ files: list })) return false;
    await navigator.share({ files: list, title, ...(text ? { text } : {}) });
  } catch (e) {
    if (!isCancel(e)) toast('Teilen fehlgeschlagen: ' + e.message);
  }
  return true;
}

async function shareText(text, title) {
  try {
    if (NATIVE) return await native('Share', 'share', { title, text, dialogTitle: title });
    if (navigator.share) return await navigator.share({ title, text });
    await navigator.clipboard.writeText(text);
    toast('Text in die Zwischenablage kopiert');
  } catch (e) {
    if (!isCancel(e)) toast('Teilen fehlgeschlagen: ' + e.message);
  }
}

async function saveFile(blob, name) {
  if (!(await shareFiles([{ blob, name }], name))) download(blob, name);
}

// Druckt die aktuelle Seite (nur das Dokument, alles andere blendet das Druck-CSS aus)
function printPage(title) {
  const old = document.title;
  document.title = title;
  if (NATIVE) native('Printer', 'print', { name: title }).catch((e) => toast(e.message));
  else window.print();
  setTimeout(() => { document.title = old; }, 1000);
}

/* ---------- Fotos ---------- */
let objectUrls = [];
function objUrl(blob) {
  const u = URL.createObjectURL(blob);
  objectUrls.push(u);
  return u;
}

function lightbox(src) {
  const box = document.createElement('div');
  box.className = 'lightbox';
  box.innerHTML = `<img src="${esc(src)}" alt="Foto">`;
  box.addEventListener('click', () => {
    box.classList.add('closing');
    setTimeout(() => box.remove(), 200);
  });
  document.body.appendChild(box);
}

async function compressImage(file, max = 1600, quality = 0.8, stempel = '') {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, c.width, c.height);
    if (stempel) fotoStempel(ctx, c.width, c.height, stempel);
    return await new Promise((res) => c.toBlob((b) => res(b || file), 'image/jpeg', quality));
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Zeitstempel unten links ins Foto schreiben (Nachweis: Datum, Uhrzeit, Haus)
function fotoStempel(ctx, w, h, text) {
  const fs = Math.max(14, Math.round(w / 34));
  const rand = Math.round(fs * 0.5);
  ctx.font = `600 ${fs}px system-ui, sans-serif`;
  const breite = Math.min(w, ctx.measureText(text).width + rand * 2);
  const hoehe = fs + rand * 2;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.fillRect(0, h - hoehe, breite, hoehe);
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, rand, h - hoehe / 2, w - rand * 2);
}
// Stempeltext: Aufnahmezeit (bei Kamera jetzt, bei Galerie das Dateidatum) und das im Formular gewählte Haus
function stempelText(file, form) {
  const d = new Date(file.lastModified || Date.now());
  const sel = form?.querySelector('select[name=objektId]');
  const haus = sel?.value ? sel.selectedOptions[0].textContent.split(' · ')[0].trim() : '';
  return `${fmtDate(isoDate(d))} ${pad(d.getHours())}:${pad(d.getMinutes())}${haus ? ` · ${haus}` : ''}${S.firma ? ` · ${S.firma}` : ''}`;
}

async function savePhotos(ownerId, pending) {
  for (const p of pending) {
    await DB.put('photos', { id: p.id, visitId: ownerId, typ: p.typ, blob: p.blob, erstellt: new Date().toISOString() });
  }
}

const photoFiles = (photos, prefix) => photos.map((p, i) => ({ blob: p.blob, name: `${prefix}_${p.typ}_${i + 1}.jpg` }));

/* ---------- Einstellungen ---------- */
const DEFAULT_LEISTUNGEN = [
  { id: 'grund', name: 'Grundreinigung Treppenhaus', preis: 2500, einheit: 'Etage', art: 'arbeit' },
  { id: 'tfenster', name: 'Treppenhausfenster putzen', preis: 2500, einheit: 'Std.', art: 'arbeit' },
  { id: 'tonnen', name: 'Mülltonnen raus & rein', preis: 300, einheit: 'Tonne', art: 'arbeit' },
  { id: 'muellplatz', name: 'Mülltonnenplatz reinigen', preis: 1500, einheit: 'pauschal', art: 'arbeit' },
  { id: 'sperrmuell', name: 'Sperrmüll / Unrat entfernen', preis: 3000, einheit: 'Std.', art: 'arbeit' },
  { id: 'laub', name: 'Laub entfernen', preis: 2500, einheit: 'Std.', art: 'arbeit' },
  { id: 'gehweg', name: 'Gehweg & Zugang kehren', preis: 1000, einheit: 'pauschal', art: 'arbeit' },
  { id: 'winter', name: 'Winterdienst-Einsatz', preis: 2500, einheit: 'Einsatz', art: 'arbeit' },
  { id: 'graffiti', name: 'Starke Verschmutzung / Graffiti entfernen', preis: 3000, einheit: 'Std.', art: 'arbeit' },
  { id: 'keller', name: 'Keller entrümpeln', preis: 3000, einheit: 'Std.', art: 'arbeit' },
  { id: 'streugut', name: 'Streumittel', preis: 800, einheit: 'Sack', art: 'material' },
  { id: 'anfahrt', name: 'Anfahrt', preis: 30, einheit: 'km', art: 'fahrt' },
];
// Alte Vorlagen aus Version 1.x (Haushalt) – werden beim Update ersetzt, wenn unverändert
const OLD_LEISTUNG_IDS = 'muell,tonnen,fenster,buegeln,waesche,betten,kuehlschrank,backofen,balkon,pflanzen,einkauf,anfahrt';

const DEFAULT_SETTINGS = {
  id: 'main',
  firma: 'PURE TOTH',
  slogan: 'Sauberkeit mit Anspruch',
  inhaber: 'Tobias Toth',
  strasse: '',
  plzOrt: '67105 Schifferstadt',
  telefon: '',
  email: '',
  steuernummer: '',
  bank: '',
  iban: '',
  bic: '',
  stundensatz: 2500,
  abrechnung: 'monat',
  monatspauschale: 25000,
  zahlungsziel: 14,
  nrPrefix: 'RE',
  nrStart: 1,
  steuerRuecklage: 25, // Richtwert in Prozent vom Gewinn, nach dem ersten Steuerbescheid anpassen
  leistungen: DEFAULT_LEISTUNGEN,
  // Richtwerte für den Angebotsrechner (je Reinigung)
  kalk: { proEtage: 1200, aufzug: 800, keller: 1500, dachboden: 1000, aussen: 1000, muellplatz: 700 },
  timer: null,
  schema: 0,
};
let S = { ...DEFAULT_SETTINGS };
async function loadSettings() {
  S = { ...DEFAULT_SETTINGS, ...(await DB.get('settings', 'main')) };
  S.kalk = { ...DEFAULT_SETTINGS.kalk, ...S.kalk };
}
const saveSettings = () => DB.put('settings', S);
// Ab so vielen Tagen ohne Rückmeldung bzw. Erledigung erinnern (Mängel, Angebote)
const NACHFASS_TAGE = 14;
// Qualitätscheck am Einsatz: was nach der Reinigung geprüft werden kann
const QUALITAET_PUNKTE = ['Treppenhaus gewischt', 'Geländer & Handläufe', 'Briefkästen', 'Hauseingang & Glastür', 'Fenster & Fensterbänke', 'Mülltonnenplatz sauber', 'Keller / Aufzug geprüft'];
const settingsComplete = () => S.firma && S.inhaber && S.strasse && S.plzOrt && S.steuernummer;
const absender = () => Object.fromEntries(['firma', 'slogan', 'inhaber', 'strasse', 'plzOrt', 'telefon', 'email', 'steuernummer', 'bank', 'iban', 'bic', 'kontoinhaber'].map((k) => [k, S[k]]));
const UNITS = ['Monat', 'Std.', 'pauschal', 'Mal', 'Etage', 'Tonne', 'Einsatz', 'Stk.', 'Sack', 'km'];
const unitPrice = (l) => `${money(l.preis)}${l.einheit === 'pauschal' ? ' pauschal' : `/${l.einheit}`}`;

/* ---------- Daten ---------- */
async function loadAll() {
  const names = ['customers', 'objects', 'visits', 'appointments', 'invoices', 'maengel', 'winter', 'angebote'];
  const [customers, objects, visits, appointments, invoices, maengel, winter, angebote] = await Promise.all(names.map((s) => DB.all(s)));
  customers.sort(byName);
  objects.sort((a, b) => objLabel(a).localeCompare(objLabel(b), 'de'));
  return {
    customers, objects, visits, appointments, invoices, maengel, winter, angebote,
    kmap: Object.fromEntries(customers.map((c) => [c.id, c])),
    omap: Object.fromEntries(objects.map((o) => [o.id, o])),
  };
}

const objLabel = (o) => (o ? o.name || o.strasse || 'Haus ohne Namen' : 'Unbekanntes Haus');
const objAddress = (o) => [o?.strasse, o?.plzOrt].filter(Boolean).join(', ');
const kundeName = (kmap, id) => kmap[id]?.name ?? 'Unbekannter Auftraggeber';
const isMonthly = (o) => o?.abrechnung === 'monat';
// Abrechnungsart je Haus: monatlich nachträglich (Standard), jährlich nachträglich oder jährlich im Voraus
const ZYKLEN = {
  monat: { label: 'monatlich nachträglich', vertrag: 'monatlich nachträglich' },
  jahr: { label: 'jährlich nachträglich', vertrag: 'jährlich nachträglich für das vergangene Kalenderjahr' },
  voraus: { label: 'jährlich im Voraus', vertrag: 'jährlich im Voraus für das folgende Kalenderjahr' },
};
const zyklusOf = (o) => o?.vertrag?.zyklus || 'monat';
const monatlichAbgerechnet = (o) => zyklusOf(o) === 'monat';

// Zahlungseingänge (Zufluss): bezahlte Rechnungen, bei Ratenzahlung jede bezahlte Rate einzeln.
// Teilzahlungen zählen an dem Tag, an dem sie eingegangen sind.
// Grundlage für EÜR und Kleinunternehmergrenze (§ 19 UStG rechnet nach vereinnahmten Entgelten).
// quelle ist der Satz mit dem Zahlungstag, dort steht auch die Zuordnung um Neujahr (steuerJahr).
// jahr/monat sagen, wo die Zahlung in der Steuer zählt; datum bleibt der Tag, an dem das Geld kam.
function zufluesse(invoices) {
  const out = [];
  for (const i of invoices) {
    if (i.status === 'storniert') continue;
    if (i.raten) {
      for (const r of i.raten) if (r.bezahltAm) out.push({ datum: r.bezahltAm, betrag: r.betrag, nummer: `${i.nummer} Rate ${r.nr}`, kunde: i.kunde, inv: i, quelle: r });
    } else if (i.zahlungen?.length) {
      const n = i.zahlungen.length;
      i.zahlungen.forEach((z, x) => out.push({ datum: z.datum, betrag: z.betrag, nummer: n === 1 && z.betrag === i.summe ? i.nummer : `${i.nummer} Teilzahlung ${x + 1}`, kunde: i.kunde, inv: i, quelle: z }));
    } else if (i.status === 'bezahlt') {
      out.push({ datum: i.bezahltAm || i.datum, betrag: i.summe, nummer: i.nummer, kunde: i.kunde, inv: i, quelle: i });
    }
  }
  return out.map((z) => ({ ...z, jahr: steuerJahrVon(z.quelle, z.datum), monat: steuerMonatVon(z.quelle, z.datum) })).sort((a, b) => a.datum.localeCompare(b.datum));
}
// Zehn-Tage-Regel (§ 11 EStG): Nur vom 22.12. bis 10.1. darf eine Zahlung ins Nachbarjahr zählen, sonst gilt immer der Zahlungstag
const steuerNachbar = (datum) => {
  const j = Number(datum.slice(0, 4));
  const tag = datum.slice(5);
  return tag >= '12-22' ? String(j + 1) : tag <= '01-10' ? String(j - 1) : '';
};
const steuerJahrVon = (satz, datum) => (satz.steuerJahr && satz.steuerJahr === steuerNachbar(datum) ? satz.steuerJahr : datum.slice(0, 4));
const steuerMonatVon = (satz, datum) => {
  const j = steuerJahrVon(satz, datum);
  return j === datum.slice(0, 4) ? datum.slice(0, 7) : j < datum.slice(0, 4) ? `${j}-12` : `${j}-01`;
};
const summeIn = (zu, prefix) => zu.filter((z) => z.datum.startsWith(prefix)).reduce((s, z) => s + z.betrag, 0);
const KU_GRENZE_VORJAHR = 2500000; // 25.000 € Einnahmen im Vorjahr
const KU_GRENZE_LAUFEND = 10000000; // 100.000 € Einnahmen im laufenden Jahr
// Rechnung eines Auftraggebers für einen Monat. Bei Abrechnung nach Stunden steht kein Monat darauf, dann zählen die Einsätze.
const rechnungFuer = (data, kundeId, m) => data.invoices.find((i) => i.kundeId === kundeId && i.status !== 'storniert' && i.monat === m)
  || data.invoices.find((i) => i.kundeId === kundeId && i.status !== 'storniert' && !i.zeitraum && data.visits.some((v) => v.rechnungId === i.id && v.datum.startsWith(m)));
// Ab wann wird das Haus betreut? Startdatum oder Vertrag, sonst der Start des Betriebs
const hausBeginn = (o) => [o.startdatum, o.vertrag?.beginn].filter(Boolean).sort()[0] || S.betriebsstart || '';
// Lief der Vertrag in diesem Monat schon und noch? Ohne Angaben gilt: ja.
function betreutIm(o, m) {
  const beginn = hausBeginn(o);
  const ende = o.kuendigung?.zum || (o.vertrag?.laufzeit === '0' && o.vertrag.ende) || '';
  return !(beginn && beginn > lastOfMonth(m)) && !(ende && ende < `${m}-01`);
}
// Steckt die Pauschale dieses Hauses für den Monat schon in einer Monats- oder Jahresrechnung?
const pauschaleBerechnet = (invoices, o, m) => invoices.find((i) => i.status !== 'storniert' && i.objekte?.some((x) => x.id === o.id)
  && (i.zeitraum === m.slice(0, 4) || (i.monat === m && (i.positionen.some((p) => p.pauschale && p.objektId === o.id) || !i.positionen.some((p) => p.pauschale && p.objektId)))));
// Muss dieser Einsatz noch auf eine Rechnung? Bei schon berechneter Pauschale zählen nur noch Zusatzleistungen.
function einsatzOffen(data, v) {
  if (v.rechnungId) return false;
  const o = data.omap[v.objektId];
  return !(o && isMonthly(o) && !v.extras?.length && pauschaleBerechnet(data.invoices, o, v.datum.slice(0, 7)));
}
// Gehört der Einsatz auf die Monatsrechnung? Bei Vorauszahlung fürs Jahr nur wegen Zusatzleistungen,
// bei nachträglicher Jahresrechnung gar nicht (kommt alles am Jahresende).
function einsatzImMonat(data, v) {
  const z = zyklusOf(data.omap[v.objektId]);
  return z !== 'jahr' && (z === 'monat' || !!v.extras?.length) && einsatzOffen(data, v);
}
// Alles, was für einen Auftraggeber in diesem Monat noch auf die Monatsrechnung gehört.
// Pausierte Häuser zählen mit, solange aus dem Monat noch etwas offen ist (z. B. nach einer Kündigung).
function offenImMonat(data, kundeId, m) {
  const haeuser = data.objects.filter((o) => o.kundeId === kundeId);
  const monatlich = new Set(haeuser.filter(monatlichAbgerechnet).map((o) => o.id));
  const visits = data.visits.filter((v) => data.omap[v.objektId]?.kundeId === kundeId && v.datum.startsWith(m) && einsatzImMonat(data, v));
  const winter = data.winter.filter((w) => !w.rechnungId && w.datum.startsWith(m) && data.omap[w.objektId]?.kundeId === kundeId && data.omap[w.objektId].winterAbrechnung === 'einsatz');
  const pauschal = haeuser.filter((o) => monatlich.has(o.id) && isMonthly(o) && (o.aktiv !== false || o.kuendigung?.zum) && betreutIm(o, m) && !pauschaleBerechnet(data.invoices, o, m));
  const ids = new Set([...visits, ...winter].map((x) => x.objektId).concat(pauschal.map((o) => o.id)));
  return { visits, winter, pauschal, haeuser: haeuser.filter((o) => ids.has(o.id)), etwas: ids.size > 0 };
}
const priceLabel = (o) => (isMonthly(o) ? `${money(o.monatspauschale || 0)}/Monat` : `${money(o.stundensatz || 0)}/Std.`);
const mapsUrl = (addr) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`;

/* ---------- Reinigungsplan ---------- */
const FREQS = [[0, 'jedes Mal'], [14, 'alle 2 Wochen'], [28, 'alle 4 Wochen'], [56, 'alle 2 Monate'], [91, 'alle 3 Monate'], [182, 'alle 6 Monate'], [365, 'einmal im Jahr']];
const freqLabel = (d) => FREQS.find(([v]) => v === Number(d))?.[1] ?? `alle ${d} Tage`;
const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
// Typische Aufgaben im Mehrfamilienhaus mit üblicher Häufigkeit
const TASK_SUGGESTIONS = [
  ['Treppenhaus fegen & feucht wischen', 0], ['Handläufe & Geländer abwischen', 0], ['Eingangstür & Glas reinigen', 0],
  ['Briefkästen & Klingelanlage abwischen', 0], ['Spinnweben entfernen', 0], ['Lichtschalter & Türgriffe', 0],
  ['Sauberlaufmatten absaugen', 0], ['Eingangsbereich außen fegen', 0], ['Aufzug reinigen (Kabine & Türen)', 0],
  ['Kellergänge fegen & wischen', 28], ['Mülltonnenplatz reinigen', 28], ['Heizkörper & Fensterbänke abwischen', 28],
  ['Wohnungstüren & Zargen abwischen', 28], ['Treppenhausfenster putzen', 91], ['Dachboden fegen', 91],
  ['Lampen im Treppenhaus reinigen', 91], ['Fahrradkeller / Tiefgarage fegen', 91], ['Grundreinigung & Einpflegen', 182],
];

// Aufgaben eines Hauses als [{ text, alleTage, start }], auch aus dem alten Format (nur Text)
const taskList = (o) => (o?.aufgaben || []).map((t) => (typeof t === 'string' ? { text: t, alleTage: 0 } : t));
const planStep = (o) => (o.intervallTage > 0 ? o.intervallTage : 14);

function snapWeekday(datum, wochentag) {
  if (wochentag === '' || wochentag == null) return datum;
  return addDays(datum, (Number(wochentag) - parseISO(datum).getDay() + 7) % 7);
}

function rhythmLabel(o) {
  if (!(o.intervallTage > 0)) return 'kein fester Rhythmus';
  const every = { 7: 'jede Woche', 14: 'alle 2 Wochen', 21: 'alle 3 Wochen', 28: 'alle 4 Wochen' }[o.intervallTage] || `alle ${o.intervallTage} Tage`;
  const day = o.wochentag !== '' && o.wochentag != null ? ` · ${WEEKDAYS[o.wochentag].slice(0, 2)}.` : '';
  return every + day + (o.uhrzeit ? ` · ${o.uhrzeit} Uhr` : '');
}

// Kalenderwoche nach ISO: Die Woche gehört zu dem Jahr, in dem ihr Donnerstag liegt
const wochenMontag = (d) => addDays(d, -((parseISO(d).getDay() + 6) % 7));
function kalenderwoche(d) {
  const donnerstag = addDays(wochenMontag(d), 3);
  return 1 + Math.floor(daysBetween(`${donnerstag.slice(0, 4)}-01-01`, donnerstag) / 7);
}

// Einzelne verschobene Termine: o.verschoben merkt sich Tag laut Rhythmus -> neuer Tag. Der Rhythmus selbst bleibt.
const neuerTag = (o, d) => o.verschoben?.[d] || d;
const rhythmusTag = (o, d) => Object.keys(o.verschoben || {}).find((k) => o.verschoben[k] === d) || d;

// Termine im Rhythmus, jeweils auf den Wunsch-Wochentag geschoben
function planDates(o, from, count) {
  const dates = [];
  let d = snapWeekday(from, o.wochentag);
  for (let i = 0; i < count; i++) {
    dates.push(d);
    d = snapWeekday(addDays(d, planStep(o)), o.wochentag);
  }
  return dates;
}

function lastVisit(visits, objektId) {
  return visits.filter((v) => v.objektId === objektId).sort((a, b) => b.datum.localeCompare(a.datum))[0];
}

// Nächster Termin laut Rhythmus: letzter Einsatz + Intervall, vor dem ersten Einsatz der Beginn. Frühestens heute
function nextPlanStart(o, visits) {
  const last = lastVisit(visits, o.id);
  const base = last ? addDays(rhythmusTag(o, last.datum), planStep(o)) : o.ersterTermin || hausBeginn(o) || today();
  // Der Tag laut Rhythmus ist vorbei, der verschobene Termin kommt aber noch
  if (base < today() && neuerTag(o, snapWeekday(base, o.wochentag)) >= today()) return base;
  return base < today() ? today() : base;
}

function lastDone(o, visits) {
  const last = {};
  for (const v of visits) {
    if (v.objektId !== o.id) continue;
    for (const t of v.aufgaben || []) if (t.erledigt && !(last[t.text] >= rhythmusTag(o, v.datum))) last[t.text] = rhythmusTag(o, v.datum);
  }
  return last;
}

// Für jeden Termin die fälligen Aufgaben bestimmen. Eine Aufgabe ist fällig, wenn seit dem
// letzten Erledigen ihr Abstand (mit halbem Termin-Intervall Spielraum) vergangen ist.
function buildPlan(o, visits, dates) {
  const tol = Math.floor(planStep(o) / 2);
  const last = lastDone(o, visits);
  const tasks = taskList(o);
  for (const t of tasks) if (t.alleTage > 0 && !last[t.text] && t.start) last[t.text] = addDays(t.start, -t.alleTage);
  return dates.map((datum) => {
    const due = tasks.filter((t) => !(t.alleTage > 0) || !last[t.text] || daysBetween(last[t.text], datum) >= t.alleTage - tol);
    due.forEach((t) => { last[t.text] = datum; });
    return { datum, aufgaben: due };
  });
}
const dueTasks = (o, visits, datum) => (o ? buildPlan(o, visits, [datum])[0].aufgaben.map((t) => t.text) : []);

// Große Aufgaben, die noch nie erledigt wurden, gleichmäßig auf die ersten Termine verteilen
function assignStarts(o, visits, oldTasks) {
  const last = lastDone(o, visits);
  const dates = planDates(o, nextPlanStart(o, visits), 30);
  let k = 0;
  for (const t of o.aufgaben) {
    if (!(t.alleTage > 0) || last[t.text]) continue;
    const old = oldTasks.find((x) => x.text === t.text);
    if (old?.start && Number(old.alleTage) === Number(t.alleTage)) { t.start = old.start; continue; }
    t.start = dates[k++ % Math.max(1, Math.round(t.alleTage / planStep(o)))];
  }
}

// Erste Reinigung festlegen: Plan, verteilte Aufgaben und schon eingetragene Plan-Termine ziehen mit. Eigene Termine bleiben.
async function setzeErstenTermin(o, datum) {
  const visits = await DB.by('visits', 'objektId', o.id);
  if (visits.length) return '';
  o.ersterTermin = snapWeekday(datum < today() ? today() : datum, o.wochentag);
  o.verschoben = {};
  o.aufgaben = (o.aufgaben || []).map(({ start, ...t }) => t);
  assignStarts(o, visits, []);
  await DB.put('objects', o);
  const offen = (await DB.by('appointments', 'objektId', o.id)).filter((a) => !a.erledigt);
  const plan = offen.filter((a) => a.ausPlan).sort((a, b) => a.datum.localeCompare(b.datum));
  const eigene = offen.filter((a) => !a.ausPlan && isReinigung(a));
  const tage = planDates(o, o.ersterTermin, plan.length + eigene.length)
    .filter((d) => !eigene.some((a) => Math.abs(daysBetween(a.datum, d)) < 3) && !(o.kuendigung?.zum && d > o.kuendigung.zum)).slice(0, plan.length);
  const neu = buildPlan(o, visits, tage);
  for (const [i, a] of plan.entries()) {
    if (neu[i]) await DB.put('appointments', { ...a, datum: neu[i].datum, aufgaben: neu[i].aufgaben.map((t) => t.text) });
    else await DB.del('appointments', a.id);
  }
  scheduleNotifications(true);
  return o.ersterTermin;
}
// Einen einzelnen Termin auf einen anderen Tag legen. von = Tag laut Rhythmus.
async function verschiebeTermin(o, von, nach) {
  const bisher = neuerTag(o, von);
  const alt = addDays(today(), -90);
  o.verschoben = Object.fromEntries(Object.entries({ ...o.verschoben, [von]: nach }).filter(([k, v]) => k !== v && k > alt));
  await DB.put('objects', o);
  const a = (await DB.by('appointments', 'objektId', o.id)).find((x) => !x.erledigt && isReinigung(x) && x.datum === bisher);
  if (a) await DB.put('appointments', { ...a, datum: nach });
  scheduleNotifications(true);
}
// Karte dazu, nur solange das Haus noch nie gereinigt wurde
const ersterTerminKarte = (o, datum) => `<div class="card mt"><label class="erster-termin">Erste Reinigung<input type="date" id="ersterTermin" min="${today()}" value="${esc(datum)}"></label><p class="muted small">Alle weiteren Termine richten sich danach, auch im Plan und unter „Termine“.</p></div>`;
function wireErsterTermin(o) {
  $('#ersterTermin')?.addEventListener('change', async (e) => {
    if (!e.target.value) return;
    const d = await setzeErstenTermin(o, e.target.value);
    if (d) toast(`✓ Erste Reinigung am ${fmtDateLong(d)}`);
    router();
  });
}

// Offene Termine + automatisch berechnete Fälligkeiten aus dem Rhythmus
// Termin-Arten: Dauer in Minuten (0 = automatisch aus den letzten Einsätzen) und Standard-Fahrzeit
const TERMIN_TYPEN = {
  reinigung: { label: 'Reinigung', icon: '🧽', dauer: 0 },
  besichtigung: { label: 'Angebot vor Ort', icon: '📝', dauer: 60 },
  gespraech: { label: 'Kundengespräch', icon: '🤝', dauer: 45 },
  sonstiges: { label: 'Sonstiges', icon: '📌', dauer: 30 },
};
const terminTyp = (a) => TERMIN_TYPEN[a.typ || 'reinigung'] || TERMIN_TYPEN.reinigung;
const isReinigung = (a) => (a.typ || 'reinigung') === 'reinigung';

function planning({ objects, visits, appointments }) {
  const pausiert = new Set(objects.filter((o) => o.aktiv === false).map((o) => o.id));
  const items = appointments
    .filter((a) => !a.erledigt && !((a.typ || 'reinigung') === 'reinigung' && pausiert.has(a.objektId)))
    .map((a) => ({ type: 'termin', id: a.id, datum: a.datum, uhrzeit: a.uhrzeit, objektId: a.objektId || '', aufgaben: a.aufgaben || [], notiz: a.notiz,
      typ: a.typ || 'reinigung', ort: a.ort || '', dauer: Number(a.dauer) || 0, fahrzeit: a.fahrzeit ?? 20 }));
  for (const o of objects) {
    if (o.aktiv === false || !(o.intervallTage > 0)) continue;
    if (items.some((i) => i.objektId === o.id)) continue;
    const last = lastVisit(visits, o.id);
    const start = o.ersterTermin || o.startdatum;
    if (!last && !start) continue;
    // Ein übersprungener Termin (Abwesenheit) setzt den Zyklus neu auf dieses Datum
    const basis = [last && rhythmusTag(o, last.datum), ...(o.uebersprungen || [])].filter(Boolean).sort().pop();
    let datum = basis ? snapWeekday(addDays(basis, o.intervallTage), o.wochentag) : snapWeekday(start, o.wochentag);
    if (o.kuendigung?.zum && datum > o.kuendigung.zum) continue; // nach Vertragsende nichts mehr planen
    // Vor dem Startdatum des Hauses wird nichts geplant
    if (o.startdatum && datum < o.startdatum) datum = snapWeekday(o.startdatum, o.wochentag);
    items.push({ type: 'faellig', datum: neuerTag(o, datum), uhrzeit: o.uhrzeit, objektId: o.id, aufgaben: dueTasks(o, visits, datum) });
  }
  return items.sort((a, b) => (a.datum + (a.uhrzeit || '')).localeCompare(b.datum + (b.uhrzeit || '')));
}

// Tatsächlicher Stundenlohn eines Hauses aus den Einsätzen der letzten 90 Tage
function effectiveWage(o, visits) {
  if (!isMonthly(o)) return o.stundensatz ? { wage: o.stundensatz, hoursPerMonth: null } : null;
  const since = addDays(today(), -90);
  const recent = visits.filter((v) => v.objektId === o.id && v.datum >= since && v.datum <= today() && num(v.stunden) > 0);
  if (!recent.length) return null;
  const first = recent.map((v) => v.datum).sort()[0];
  const months = Math.max(1, daysBetween(first, today()) / 30.4);
  const hoursPerMonth = recent.reduce((s, v) => s + num(v.stunden), 0) / months;
  return { wage: Math.round((o.monatspauschale || 0) / hoursPerMonth), hoursPerMonth };
}
const wageClass = (cents) => (cents >= 2500 ? 'ok' : cents >= 1800 ? 'warn' : 'bad');

function whenLabel(datum) {
  const d = daysBetween(today(), datum);
  if (d === 0) return 'Heute';
  if (d === 1) return 'Morgen';
  if (d < 0) return `${-d} Tag${d === -1 ? '' : 'e'} überfällig`;
  return `${fmtDateLong(datum)} · in ${d} Tagen`;
}

/* ---------- Stoppuhr ---------- */
async function startTimer(objektId, terminId = '') {
  if (S.timer && !await frage('Es läuft schon eine Zeitmessung. Neu starten?')) return;
  S.timer = { objektId, terminId, start: new Date().toISOString() };
  await saveSettings();
  zeigeTimerBenachrichtigung(objektId);
  vibrate(20);
  toast('⏱️ Zeit läuft – viel Erfolg!');
  updateTimerPill();
}

async function stopTimer() {
  const t = S.timer;
  if (!t) return;
  const start = new Date(t.start);
  S.timer = null;
  await saveSettings();
  zeigeTimerBenachrichtigung();
  updateTimerPill();
  vibrate([20, 60, 20]);
  const von = `${pad(start.getHours())}:${pad(start.getMinutes())}`;
  go(`#/einsatz/neu?objekt=${t.objektId}${t.terminId ? `&termin=${t.terminId}` : ''}&datum=${isoDate(start)}&von=${von}&bis=${nowTime()}`);
}

function timerText() {
  const secs = Math.max(0, Math.floor((Date.now() - new Date(S.timer.start)) / 1000));
  return `${Math.floor(secs / 3600)}:${pad(Math.floor(secs / 60) % 60)}:${pad(secs % 60)}`;
}

let timerTick;
async function updateTimerPill() {
  const pill = $('#timerPill');
  clearInterval(timerTick);
  if (!S.timer) { pill.hidden = true; return; }
  const o = await DB.get('objects', S.timer.objektId);
  // Während des Wartens kann die Zeitmessung schon beendet worden sein
  clearInterval(timerTick);
  if (!S.timer) { pill.hidden = true; return; }
  pill.hidden = false;
  const draw = () => {
    if (!S.timer) { clearInterval(timerTick); pill.hidden = true; return; }
    pill.innerHTML = `<span class="dot"></span><b>${timerText()}</b><span class="where">${esc(objLabel(o))}</span><span class="stop">⏹ Fertig</span>`;
  };
  draw();
  timerTick = setInterval(draw, 1000);
}

/* ---------- Router & Seitenaufbau ---------- */
const routes = [];
const route = (pattern, fn) => routes.push([new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn]);

let navDirection = 'forward';
const TABS = [
  { name: 'start', hash: '#/', label: 'Start', icon: '🏠' },
  { name: 'objekte', hash: '#/objekte', label: 'Häuser', icon: '🏢' },
  { name: 'termine', hash: '#/termine', label: 'Termine', icon: '📅' },
  { name: 'rechnungen', hash: '#/rechnungen', label: 'Rechnungen', icon: '🧾' },
  { name: 'mehr', hash: '#/mehr', label: 'Mehr', icon: '✨' },
];
let currentTab = -1;
const ANIMATED = '.card, .stat, .tile, .hero, .section, .quick, .seg, .empty, .form > label, .form > .grid2, .form > .grid3, .form > .tasks, .form > .btn, .form-abschnitt, .qa, .wochen-streifen, .kpi-grid';

function render(title, html, { tab = '', back = true } = {}) {
  const view = $('#view');
  const titleEl = $('#title');
  if (titleEl.textContent !== title) {
    titleEl.textContent = title;
    titleEl.classList.remove('swap');
    void titleEl.offsetWidth;
    titleEl.classList.add('swap');
  }
  $('#backBtn').hidden = !back;
  document.body.dataset.seite = back ? 'unter' : (tab || 'unter');
  $('#brandLogo').hidden = back;
  $$('#tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  currentTab = back ? -1 : TABS.findIndex((t) => t.name === tab);
  moveTabIndicator(TABS.findIndex((t) => t.name === tab));
  // Großer Seitenkopf (außer Startseite, die hat die Begrüßung)
  const kopf = tab === 'start' ? '' : `<div class="seite-kopf"><div class="hero-bubbles"><span></span><span></span><span></span></div><h2>${esc(title)}</h2></div>`;
  view.innerHTML = kopf + html;
  view.style.transform = view.style.opacity = view.style.transition = '';
  view.classList.remove('enter-forward', 'enter-back', 'enter-tab', 'enter-next', 'enter-prev');
  void view.offsetWidth; // Animation neu starten
  view.classList.add(`enter-${navDirection}`);
  navDirection = 'forward';
  $$(ANIMATED, view).forEach((el, i) => el.style.setProperty('--i', Math.min(i, 12)));
  $$('[data-count]', view).forEach(countUp);
  belebe(view);
  seiteGezeigt();
}

// Mehr Leben auf jeder Seite: Zahlen zählen hoch, Karten weiter unten erscheinen beim Scrollen,
// die Zusammenfassung in der Speichern-Leiste blitzt kurz auf, wenn sie sich ändert
const ruhig = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let sichtbarBeobachter = null;
function belebe(view) {
  if (ruhig()) return;
  $$('.haus-stats b, .tour-zahlen b, .mehr-hero-zahlen b, .inv-hero > .grow > b, .kunde-hero b, .speicher-info b', view).forEach(zaehleText);
  // Karten unterhalb des Bildschirms erst beim Hineinscrollen einblenden
  sichtbarBeobachter?.disconnect();
  if ('IntersectionObserver' in window) {
    const unten = innerHeight * 1.02;
    const spaeter = $$(ANIMATED, view).filter((el) => !el.closest('.speicher-leiste') && el.getBoundingClientRect().top > unten);
    if (spaeter.length) {
      sichtbarBeobachter = new IntersectionObserver((eintraege) => eintraege.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.remove('warte');
        e.target.classList.add('auftauchen');
        sichtbarBeobachter.unobserve(e.target);
      }), { rootMargin: '0px 0px -6% 0px' });
      spaeter.forEach((el) => { el.classList.add('warte'); sichtbarBeobachter.observe(el); });
    }
  }
  $$('.speicher-info', view).forEach((el) => {
    let alt = el.textContent;
    new MutationObserver(() => {
      if (el.textContent === alt) return;
      alt = el.textContent;
      el.classList.remove('tick');
      void el.offsetWidth;
      el.classList.add('tick');
    }).observe(el, { childList: true, subtree: true, characterData: true });
  });
}

// Zahl im Text (z. B. „1.250 €“, „≈ 125 €“, „2,5“, „12 km“) von 0 hochzählen, Format bleibt gleich
function zaehleText(el) {
  if (el.children.length > 1 || el.dataset.count) return;
  const knoten = [...el.childNodes].find((n) => n.nodeType === 3 && /\d/.test(n.textContent));
  if (!knoten) return;
  const m = knoten.textContent.match(/^(\s*(?:≈\s*)?)(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d+))?(\s*(?:€|h|km|°C)?\s*)$/);
  if (!m) return;
  const stellen = m[3] ? m[3].length : 0;
  const ziel = Number(m[2].replace(/\./g, '') + (m[3] ? `.${m[3]}` : ''));
  if (!ziel) return;
  const fmt = (n) => `${m[1]}${n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen })}${m[4]}`;
  const start = performance.now();
  const schritt = (t) => {
    const p = Math.min(1, (t - start) / 800);
    knoten.textContent = fmt(ziel * (1 - (1 - p) ** 3));
    if (p < 1) requestAnimationFrame(schritt);
    else knoten.textContent = fmt(ziel);
  };
  knoten.textContent = fmt(0);
  requestAnimationFrame(schritt);
}

// Ereignisse auf dem Seitenbereich: werden beim nächsten Seitenwechsel automatisch entfernt,
// damit sich Handler beim erneuten Öffnen einer Seite nicht verdoppeln
let viewListeners = [];
function onView(type, fn) {
  $('#view').addEventListener(type, fn);
  viewListeners.push([type, fn]);
}

// Lädt noch eine Seite, wartet die nächste, bis diese gezeichnet ist. Sonst überschreibt die langsamere Seite die zuletzt gewählte.
// Höchstens 3 Sekunden, damit nichts hängen bleibt. Bei mehreren Wechseln zählt nur der letzte.
let seiteLaedt = null;
let seiteGezeigt = () => {};
let routerNr = 0;
async function router() {
  const nr = ++routerNr;
  if (seiteLaedt) await Promise.race([seiteLaedt, new Promise((r) => { setTimeout(r, 3000); })]);
  if (nr !== routerNr) return;
  const laden = new Promise((r) => { seiteGezeigt = () => { r(); if (seiteLaedt === laden) seiteLaedt = null; }; });
  seiteLaedt = laden;
  const fertig = seiteGezeigt;
  try {
    await zeigeSeite(nr);
  } finally {
    fertig();
  }
}
async function zeigeSeite(nr) {
  viewListeners.forEach(([type, fn]) => $('#view').removeEventListener(type, fn));
  viewListeners = [];
  objectUrls.forEach((u) => URL.revokeObjectURL(u));
  objectUrls = [];
  $$('.lightbox').forEach((l) => l.remove());
  const [path, qs] = (location.hash.slice(1) || '/').split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (!m) continue;
    try {
      await fn({ ...m.groups }, query);
    } catch (e) {
      console.error(e);
      render('Fehler', `<div class="card">Es ist ein Fehler aufgetreten: ${esc(e.message)}</div>`);
    }
    if (nr === routerNr) window.scrollTo(0, 0);
    return;
  }
  go('#/', true);
}

// Zahlen von 0 hochzählen lassen
function countUp(el) {
  const target = Number(el.dataset.count);
  const fmt = (n) => ('money' in el.dataset ? money(Math.round(n)) : String(Math.round(n)));
  if (!target || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const start = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - start) / 700);
    el.textContent = fmt(target * (1 - (1 - p) ** 3));
    if (p < 1) requestAnimationFrame(step);
  };
  el.textContent = fmt(0);
  requestAnimationFrame(step);
}

/* ---------- Gemeinsame Bausteine ---------- */
function customerSelect(customers, selected, { allowNew = false } = {}) {
  return `<label>Auftraggeber *<select name="kundeId" required>
    <option value="">– Auftraggeber wählen –</option>
    ${customers.map((c) => `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
    ${allowNew ? '<option value="__neu">➕ Neuer Auftraggeber…</option>' : ''}
  </select></label>`;
}

function objectSelect(objects, kmap, selected, label = 'Haus') {
  return `<label>${label} *<select name="objektId" required>
    <option value="">– Haus wählen –</option>
    ${objects.map((o) => `<option value="${o.id}" ${o.id === selected ? 'selected' : ''}>${esc(objLabel(o))} · ${esc(kundeName(kmap, o.kundeId))}</option>`).join('')}
  </select></label>`;
}

// Abschnitt in langen Formularen: nummerierte Karte mit Überschrift
const abschnitt = (nr, titel, inhalt, unter = '') => `<section class="form-abschnitt"><div class="abschnitt-kopf"><span class="abschnitt-nr">${nr}</span><span class="grow"><b>${titel}</b>${unter ? `<small>${unter}</small>` : ''}</span></div>${inhalt}</section>`;
// Leiste unten mit Zusammenfassung und Speichern-Knopf (bleibt beim Scrollen sichtbar)
const speicherLeiste = (infoId, knopf) => `<div class="speicher-leiste"><div class="speicher-info" id="${infoId}"></div>${knopf}</div>`;

// Zeile in einer Menü-Karte: farbiges Symbol, Titel, Untertitel, optionaler Hinweis
const menueZeile = (href, ic, farbe, titel, unter, hinweis = '') => `<a class="info-zeile menue-zeile" href="${href}"><span class="liste-av ${farbe}">${icon(ic)}</span><span class="grow"><b>${titel}</b><small>${unter}</small></span>${hinweis ? `<span class="badge ${/überfällig/.test(hinweis) ? 'bad' : 'warn'}">${hinweis}</span>` : ''}<span class="muted">›</span></a>`;
const tile = (href, icon, title, sub, badge = '') => `<a class="tile" href="${href}">
    <span class="tile-icon">${icon}</span><b>${title}</b><span class="muted small">${sub}</span>${badge ? `<span class="tile-badge">${badge}</span>` : ''}</a>`;

function noObjects() {
  render('Hinweis', `<div class="empty"><p>Lege zuerst ein Haus an.</p><a class="btn" href="#/objekt/neu">+ Haus anlegen</a></div>`);
}

// Kurzfassung: Standardaufgaben nur zählen, besondere Aufgaben hervorheben
function taskSummary(o, texts) {
  if (!texts.length) return '';
  const periodic = new Set(taskList(o).filter((t) => t.alleTage > 0).map((t) => t.text));
  const special = texts.filter((t) => periodic.has(t));
  const regular = texts.length - special.length;
  return `<div class="small task-sum">${regular ? `<span class="muted">🧽 Standardreinigung (${regular} Aufgabe${regular === 1 ? '' : 'n'})</span>` : ''}
    ${special.map((t) => `<span class="chip static hot">✨ ${esc(t)}</span>`).join('')}</div>`;
}

// Kleine Datumskachel links in Listen (Wochentag, Tag, Monat)
function datumKachel(datum, extra = '') {
  const d = parseISO(datum);
  const heute = datum === today() ? 'heute' : '';
  return `<span class="datum-kachel ${extra} ${heute}"><small>${d.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')}</small><b>${d.getDate()}</b><small>${d.toLocaleDateString('de-DE', { month: 'short' }).replace('.', '')}</small></span>`;
}

function planCard(it, data) {
  const o = data.omap[it.objektId];
  if (!o && it.type === 'termin' && it.typ !== 'reinigung') {
    // Termin ohne Haus (z. B. Kundengespräch im Büro)
    const t = TERMIN_TYPEN[it.typ] || TERMIN_TYPEN.sonstiges;
    return `<div class="card plan mit-datum">${datumKachel(it.datum, 'lila')}<div class="grow">
      <div class="row between"><b>${t.icon} ${esc(t.label)}${it.ort ? ` · ${esc(it.ort)}` : ''}</b><span class="badge">${it.uhrzeit ? `${esc(it.uhrzeit)} Uhr` : 'Termin'}</span></div>
      <div class="small muted">${esc(whenLabel(it.datum))}${it.notiz ? ` · 📝 ${esc(it.notiz)}` : ''}</div>
      <div class="row gap mt plan-knoepfe"><button class="btn small" data-done="${it.id}">✓ Erledigt</button><a class="btn small ghost knopf-ic" href="#/termin/${it.id}" aria-label="Termin bearbeiten" title="Termin bearbeiten">${icon('edit')}</a></div>
    </div></div>`;
  }
  if (!o) return '';
  const overdue = it.datum < today();
  const tasks = taskSummary(o, it.aufgaben);
  const tag = it.type === 'termin'
    ? `<span class="badge">${it.uhrzeit ? esc(it.uhrzeit) + ' Uhr' : 'Termin'}</span>`
    : '<span class="badge soft" title="Berechnet aus dem Rhythmus">Rhythmus</span>';
  const second = it.type === 'termin'
    ? `<a class="btn small ghost knopf-ic" href="#/termin/${it.id}" aria-label="Termin bearbeiten" title="Termin bearbeiten">${icon('edit')}</a>`
    : `<a class="btn small ghost knopf-ic" href="#/termin/neu?objekt=${o.id}&datum=${it.datum}" aria-label="Termin festlegen" title="Termin festlegen">${icon('calendar')}</a>`;
  return `<div class="card plan mit-datum ${overdue ? 'overdue' : ''}">${datumKachel(it.datum, overdue ? 'rot' : '')}<div class="grow">
    <div class="row between"><a class="strong" href="#/objekt/${o.id}">${esc(objLabel(o))}</a>${tag}</div>
    <div class="small ${overdue ? 'danger-text' : 'muted'}">${esc(whenLabel(it.datum))} · ${esc(kundeName(data.kmap, o.kundeId))}</div>
    ${tasks}
    ${it.notiz ? `<div class="small">📝 ${esc(it.notiz)}</div>` : ''}
    <div class="row gap mt plan-knoepfe">
      <button class="btn small ${it.datum > today() ? 'ghost' : ''}" data-start="${o.id}" data-termin="${it.type === 'termin' ? it.id : ''}">▶️ Start</button>
      <a class="btn small ghost" href="#/einsatz/neu?objekt=${o.id}${it.type === 'termin' ? `&termin=${it.id}` : ''}">✓ Erledigt</a>
      ${second}
    </div>
  </div></div>`;
}

function visitCard(v, data, showName = true) {
  const done = (v.aufgaben || []).filter((t) => t.erledigt).map((t) => t.text);
  const o = data.omap[v.objektId];
  return `<a class="card link mit-datum" href="#/einsatz/${v.id}">${datumKachel(v.datum, v.rechnungId ? 'ok' : 'gold')}<div class="grow">
    <div class="row between">
      <b>${showName ? esc(objLabel(o)) : fmtDateLong(v.datum)}</b>
      ${v.rechnungId ? '<span class="badge ok">abgerechnet</span>' : data.invoices && !einsatzOffen(data, v) ? '<span class="badge ok">in Pauschale</span>' : '<span class="badge warn">offen</span>'}
    </div>
    <div class="muted small">${showName ? fmtDateLong(v.datum) + ' · ' : ''}${v.von ? `${esc(v.von)}–${esc(v.bis || '')} · ` : ''}${v.stunden ? fmtNum(v.stunden) + ' Std.' : ''}${v.fotoAnzahl ? ` · 📷 ${v.fotoAnzahl}` : ''}</div>
    ${done.length ? `<div class="small">${esc(done.join(' · '))}</div>` : ''}
    ${v.extras?.length ? `<div class="small">➕ ${esc(v.extras.map((x) => (x.menge > 1 ? `${fmtNum(x.menge)}× ` : '') + x.name).join(' · '))}</div>` : ''}
  </div></a>`;
}

// Aufgabenliste: mit Haken (erledigt) für Einsätze, ohne Haken für geplante Termine
function taskEditor(el, tasks, withCheck = true) {
  const draw = (fresh = -1) => {
    el.innerHTML = tasks.map((t, i) => `<li class="task ${i === fresh ? 'new' : ''}">
      <label>${withCheck ? `<input type="checkbox" data-i="${i}" ${t.erledigt ? 'checked' : ''}>` : '•'} <span>${esc(t.text)}</span></label>
      <button type="button" class="icon-btn" data-del="${i}" aria-label="Entfernen">✕</button></li>`).join('')
      + `<li class="task add"><input type="text" class="task-new" placeholder="Aufgabe hinzufügen…" enterkeyhint="done"><button type="button" class="btn small" data-add>+</button></li>`;
  };
  const add = () => {
    const v = $('.task-new', el).value.trim();
    if (!v) return;
    tasks.push({ text: v, erledigt: true });
    draw(tasks.length - 1);
    $('.task-new', el).focus();
  };
  el.addEventListener('change', (e) => { if (e.target.dataset.i !== undefined) tasks[e.target.dataset.i].erledigt = e.target.checked; });
  el.addEventListener('click', (e) => {
    const d = e.target.closest('[data-del]');
    if (d) {
      d.closest('.task').classList.add('leaving');
      setTimeout(() => { tasks.splice(Number(d.dataset.del), 1); draw(); }, 200);
    }
    if (e.target.closest('[data-add]')) add();
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList.contains('task-new')) { e.preventDefault(); add(); }
  });
  draw();
  return { set(list) { tasks.splice(0, tasks.length, ...list); draw(); } };
}

// Aufgaben mit Häufigkeit bearbeiten, dazu Vorschläge zum Antippen
function planTaskEditor(el, suggestEl, tasks) {
  const freqSelect = (val, attrs) => `<select ${attrs}>${FREQS.map(([v, l]) => `<option value="${v}" ${Number(val) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const draw = (fresh = -1) => {
    el.innerHTML = tasks.map((t, i) => `<li class="task ${i === fresh ? 'new' : ''} ${t.alleTage > 0 ? 'periodic' : ''}">
      <input class="t-text" data-i="${i}" value="${esc(t.text)}" aria-label="Aufgabe">
      ${freqSelect(t.alleTage, `class="t-freq" data-i="${i}" aria-label="Wie oft"`)}
      <button type="button" class="icon-btn" data-del="${i}" aria-label="Entfernen">✕</button></li>`).join('')
      + `<li class="task add"><input class="t-new" placeholder="Neue Aufgabe…" enterkeyhint="done">${freqSelect(0, 'class="t-newfreq" aria-label="Wie oft"')}<button type="button" class="btn small" data-add>+</button></li>`;
    const free = TASK_SUGGESTIONS.filter(([text]) => !tasks.some((t) => t.text === text));
    suggestEl.innerHTML = free.length ? `<div class="muted small">Vorschläge antippen:</div>${free.map(([text, d]) => `<button type="button" class="chip" data-s="${TASK_SUGGESTIONS.findIndex(([x]) => x === text)}">+ ${esc(text)} <span>${freqLabel(d)}</span></button>`).join('')}` : '';
  };
  const add = () => {
    const text = $('.t-new', el).value.trim();
    if (!text) return;
    tasks.push({ text, alleTage: Number($('.t-newfreq', el).value) });
    draw(tasks.length - 1);
    $('.t-new', el).focus();
  };
  el.addEventListener('input', (e) => { if (e.target.classList.contains('t-text')) tasks[e.target.dataset.i].text = e.target.value; });
  el.addEventListener('change', (e) => {
    if (!e.target.classList.contains('t-freq')) return;
    tasks[e.target.dataset.i].alleTage = Number(e.target.value);
    e.target.closest('.task').classList.toggle('periodic', Number(e.target.value) > 0);
  });
  el.addEventListener('click', (e) => {
    const d = e.target.closest('[data-del]');
    if (d) {
      d.closest('.task').classList.add('leaving');
      setTimeout(() => { tasks.splice(Number(d.dataset.del), 1); draw(); }, 200);
    }
    if (e.target.closest('[data-add]')) add();
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList.contains('t-new')) { e.preventDefault(); add(); } });
  suggestEl.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-s]');
    if (!chip) return;
    const [text, alleTage] = TASK_SUGGESTIONS[chip.dataset.s];
    tasks.push({ text, alleTage });
    draw(tasks.length - 1);
  });
  draw();
}

// Zusatzleistungen aus dem Katalog abhaken, Menge angeben
function extrasEditor(el, extras) {
  const catalog = [...S.leistungen];
  for (const x of extras) if (!catalog.some((l) => l.name === x.name)) catalog.push(x);
  const draw = () => {
    el.innerHTML = catalog.map((l, i) => {
      const x = extras.find((e) => e.name === l.name);
      return `<li class="task ${x ? 'on' : ''}">
        <label><input type="checkbox" data-x="${i}" ${x ? 'checked' : ''}>
          <span>${esc(l.name)}<br><span class="muted small">${unitPrice(x || l)}</span></span></label>
        ${x ? `<input type="number" class="qty" data-q="${i}" min="0" step="0.5" inputmode="decimal" value="${esc(x.menge)}" aria-label="Menge">` : ''}
      </li>`;
    }).join('') || '<li class="task muted small">Keine Zusatzleistungen im Katalog.</li>';
  };
  el.addEventListener('change', (e) => {
    const i = e.target.dataset.x;
    if (i === undefined) return;
    const l = catalog[i];
    if (e.target.checked) extras.push({ name: l.name, preis: l.preis, einheit: l.einheit, art: l.art || 'arbeit', menge: 1 });
    else extras.splice(extras.findIndex((x) => x.name === l.name), 1);
    draw();
  });
  el.addEventListener('input', (e) => {
    const i = e.target.dataset.q;
    if (i === undefined) return;
    extras.find((x) => x.name === catalog[i].name).menge = e.target.value;
  });
  draw();
  return { set(list) { extras.splice(0, extras.length, ...list.map((x) => ({ ...x }))); draw(); } };
}

// Fotos aufnehmen/auswählen. Neue Fotos bleiben bis zum Speichern in "pending".
function photoEditor(el, existing, pending, groups = [['vorher', 'Vorher'], ['nachher', 'Nachher']], opts = {}) {
  const thumb = (p, kind) => `<div class="thumb">
    <img src="${p.url || (p.url = objUrl(p.blob))}" alt="Foto" data-view>
    <button type="button" class="thumb-del" data-${kind}="${p.id}" aria-label="Foto entfernen">✕</button></div>`;
  const draw = () => {
    el.innerHTML = groups.map(([typ, label]) => `<div class="photo-group">
      ${groups.length > 1 ? `<div class="small muted">${label}</div>` : ''}
      <div class="thumbs">
        ${existing.filter((p) => p.typ === typ).map((p) => thumb(p, 'ex')).join('')}
        ${pending.filter((p) => p.typ === typ).map((p) => thumb(p, 'pe')).join('')}
        <label class="thumb add">📷<span>Kamera</span><input type="file" accept="image/*" capture="environment" data-typ="${typ}" hidden></label>
        <label class="thumb add">🖼️<span>Galerie</span><input type="file" accept="image/*" multiple data-typ="${typ}" hidden></label>
      </div></div>`).join('');
  };
  el.addEventListener('change', async (e) => {
    const input = e.target;
    if (!input.files?.length) return;
    toast('Fotos werden verarbeitet…');
    const stempeln = opts.stempel && S.fotoStempel !== false;
    for (const file of input.files) pending.push({ id: DB.uid(), typ: input.dataset.typ, blob: await compressImage(file, 1600, 0.8, stempeln ? stempelText(file, el.closest('form')) : '') });
    draw();
  });
  el.addEventListener('click', async (e) => {
    const img = e.target.closest('[data-view]');
    if (img) return lightbox(img.src);
    const ex = e.target.closest('[data-ex]');
    if (ex && await frage('Foto löschen?')) {
      await fotoLoeschen(await DB.get('photos', ex.dataset.ex));
      existing.splice(existing.findIndex((p) => p.id === ex.dataset.ex), 1);
      draw();
    }
    const pe = e.target.closest('[data-pe]');
    if (pe) {
      pending.splice(pending.findIndex((p) => p.id === pe.dataset.pe), 1);
      draw();
    }
  });
  draw();
}

const gallery = (photos, label = '') => (photos.length
  ? `${label ? `<div class="small muted mt">${label}</div>` : ''}<div class="thumbs">${photos.map((p) => `<div class="thumb"><img src="${objUrl(p.blob)}" alt="Foto" data-view></div>`).join('')}</div>`
  : '');

// Kopf für Druckdokumente (Rechnung, Angebot, Nachweis, Aushang)
function docHeader(a = absender()) {
  const [first, ...rest] = (a.firma || '').split(' ');
  const slogan = a.slogan ?? S.slogan;
  return `<header class="inv-head">
      <img class="inv-logo" src="icons/icon.svg" alt="">
      <div class="inv-brandbox">
        <div class="inv-brand"><b>${esc(first)}</b> ${esc(rest.join(' '))}</div>
        ${slogan ? `<div class="inv-slogan">${esc(slogan)}</div>` : ''}
      </div>
      <div class="inv-contact">${esc(a.inhaber)}<br>${esc(a.strasse)}<br>${esc(a.plzOrt)}
        ${a.telefon ? `<br>Tel. ${esc(a.telefon)}` : ''}${a.email ? `<br>${esc(a.email)}` : ''}</div>
    </header>
    <div class="inv-accent"></div>`;
}

/* ---------- QR-Code zum Überweisen (GiroCode, Norm EPC069-12) ---------- */
function ibanOk(iban) {
  const s = String(iban || '').replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s) || (s.startsWith('DE') && s.length !== 22)) return false;
  let rest = 0;
  for (const c of s.slice(4) + s.slice(0, 4)) for (const d of String(parseInt(c, 36))) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
}
// Inhalt des Codes, oder null wenn Angaben fehlen. betrag in Cent.
function giroDaten(a, betrag, zweck) {
  const eine = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const name = eine(a.kontoinhaber || a.inhaber || a.firma, 70);
  if (!name || !ibanOk(a.iban) || !(betrag >= 1 && betrag <= 99999999999)) return null;
  const bic = String(a.bic || '').replace(/\s/g, '').toUpperCase();
  return ['BCD', '002', '1', 'SCT', /^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(bic) ? bic : '', name,
    a.iban.replace(/\s/g, '').toUpperCase(), `EUR${(betrag / 100).toFixed(2)}`, '', '', eine(zweck, 140)].join('\n');
}
// Fertiges Bild als Data-URL. Vorher muss js/vendor/qrcode.js geladen sein.
function giroBild(daten) {
  if (!daten || !window.qrcode) return '';
  const qr = window.qrcode(0, 'M');
  // Umlaute als UTF-8-Bytes übergeben
  qr.addData(String.fromCharCode(...new TextEncoder().encode(daten)), 'Byte');
  qr.make();
  return qr.createDataURL(6, 0);
}

function docFooter(a = absender()) {
  return `<footer class="inv-foot">
      <div>${esc(a.firma)}<br>Inh. ${esc(a.inhaber)}<br>${esc(a.strasse)}, ${esc(a.plzOrt)}</div>
      <div>${a.telefon ? `Tel. ${esc(a.telefon)}<br>` : ''}${esc(a.email)}<br>Steuernr.: ${esc(a.steuernummer)}</div>
      <div>${esc(a.bank)}<br>IBAN: ${esc(a.iban)}${a.bic ? `<br>BIC: ${esc(a.bic)}` : ''}</div>
    </footer>`;
}

const recipientBlock = (k, a = absender()) => `<div class="inv-recipient">
    <div class="inv-sender">${esc([a.firma, a.inhaber, a.strasse, a.plzOrt].filter(Boolean).join(' · '))}</div>
    ${esc(k.name)}${k.ansprechpartner ? `<br>z. Hd. ${esc(k.ansprechpartner)}` : ''}<br>${esc(k.strasse)}<br>${esc(k.plzOrt)}
  </div>`;

/* ---------- PDF direkt erzeugen & teilen ---------- */
const loadedScripts = {};
function loadScript(src) {
  loadedScripts[src] ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = res;
    s.onerror = () => rej(new Error(`${src} konnte nicht geladen werden`));
    document.head.appendChild(s);
  });
  return loadedScripts[src];
}

// Rendert ein Dokument (.invoice-doc) als A4-PDF. Lange Dokumente werden auf mehrere Seiten verteilt.
async function docToPdf(docEl) {
  await Promise.all([loadScript('js/vendor/html2canvas.min.js'), loadScript('js/vendor/jspdf.umd.min.js')]);
  const holder = document.createElement('div');
  holder.className = 'pdf-render';
  const clone = docEl.cloneNode(true);
  clone.querySelectorAll('.no-print').forEach((el) => el.remove());
  // html2canvas kann SVG-Verläufe nicht zuverlässig zeichnen → PNG-Logo verwenden
  clone.querySelectorAll('img[src="icons/icon.svg"]').forEach((img) => { img.src = 'icons/icon-512.png'; });
  holder.appendChild(clone);
  document.body.appendChild(holder);
  // CSS-Großschreibung macht aus „ß“ zwei Zeichen („SS“) – daran scheitert html2canvas.
  // Deshalb den Text selbst in Großbuchstaben setzen und die CSS-Umwandlung abschalten.
  // Erst alle Stile erfassen, dann ändern – sonst erben Kinder schon das „none“ des Elternelements.
  const umwandeln = { uppercase: (t) => t.toUpperCase(), lowercase: (t) => t.toLowerCase() };
  [clone, ...clone.querySelectorAll('*')]
    .map((el) => [el, umwandeln[getComputedStyle(el).textTransform]])
    .filter(([, fn]) => fn)
    .forEach(([el, fn]) => {
      for (const n of el.childNodes) if (n.nodeType === 3) n.textContent = fn(n.textContent);
      el.style.textTransform = 'none';
    });
  try {
    await Promise.all([...clone.querySelectorAll('img')].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
    const top = clone.getBoundingClientRect().top;
    const blockRects = [...clone.querySelectorAll('p, li, h2, h3, tr, figure, .giro, .sign-row, .parties, .inv-row, .inv-head, .inv-foot, .aushang-dates, .aushang-contact')]
      .map((el) => { const r = el.getBoundingClientRect(); return [r.top - top, r.bottom - top]; });
    const headRects = [...clone.querySelectorAll('h2, h3, thead')].map((el) => { const r = el.getBoundingClientRect(); return [r.top - top, r.bottom - top]; });
    const canvas = await window.html2canvas(clone, { scale: 2, backgroundColor: '#ffffff', logging: false });
    const k = canvas.width / clone.offsetWidth;
    const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
    const pageH = Math.floor((canvas.width * 297) / 210);
    const topPad = Math.round(44 * k);
    let y = 0;
    for (let page = 0; y < canvas.height - 2; page++) {
      const avail = page ? pageH - topPad : pageH;
      let end = Math.min(y + avail, canvas.height);
      // Nicht mitten durch eine Zeile, einen Absatz oder eine Tabellenzeile schneiden
      if (end < canvas.height) {
        const cut = blockRects.filter(([t, b]) => t * k < end && b * k > end && t * k > y + avail * 0.3).map(([t]) => t * k);
        if (cut.length) end = Math.floor(Math.min(...cut)) - 4;
        // Überschrift und Tabellenkopf nicht allein am Seitenende stehen lassen (auch nicht beide zusammen)
        for (let i = 0; i < 3; i++) {
          const orphan = headRects.filter(([t, b]) => b * k <= end + 6 && b * k > end - (i ? 24 : 60) * k && t * k > y + avail * 0.3).map(([t]) => t * k);
          if (!orphan.length) break;
          end = Math.floor(Math.min(...orphan)) - 4;
        }
      }
      const slice = document.createElement('canvas');
      slice.width = canvas.width;
      slice.height = end - y;
      slice.getContext('2d').drawImage(canvas, 0, y, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
      if (page) pdf.addPage();
      pdf.addImage(slice.toDataURL('image/jpeg', 0.9), 'JPEG', 0, page ? (topPad * 210) / canvas.width : 0, 210, (slice.height * 210) / canvas.width);
      y = end;
    }
    return pdf.output('blob');
  } finally {
    holder.remove();
  }
}

async function sharePdf(docEl, fileBase, text = '') {
  toast('📄 PDF wird erstellt…');
  try {
    const blob = await docToPdf(docEl);
    const name = `${fileBase.replace(/[^\wäöüÄÖÜß.-]+/g, '_')}.pdf`;
    if (!(await shareFiles([{ blob, name }], fileBase, text))) download(blob, name);
  } catch (e) {
    toast('PDF fehlgeschlagen: ' + e.message);
  }
}

// Knöpfe „Drucken“ und „Als PDF senden“ unter einem Dokument verdrahten
function wireDocButtons(fileBase, text = '') {
  $('#print')?.addEventListener('click', () => printPage(fileBase));
  $('#sendPdf')?.addEventListener('click', () => sharePdf($('.invoice-doc'), fileBase, text));
}
const docActionButtons = (extra = '') => `<div class="quick">
    <button class="btn" id="sendPdf">📤 Als PDF senden</button>
    <button class="btn ghost" id="print">🖨️ Drucken</button>${extra}</div>`;

/* ---------- Unterschrift auf dem Display ---------- */
function signaturePad(title, defaultName = '') {
  return new Promise((resolve) => {
    const sheet = document.createElement('div');
    sheet.className = 'sheet-backdrop';
    sheet.innerHTML = `<div class="sheet">
      <h3>${esc(title)}</h3>
      <input class="sig-name" placeholder="Name in Druckbuchstaben" value="${esc(defaultName)}">
      <div class="sig-box"><canvas></canvas><span class="sig-hint">Hier mit dem Finger unterschreiben</span></div>
      <div class="row gap"><button class="btn ghost" data-act="clear">Löschen</button><button class="btn ghost" data-act="cancel">Abbrechen</button><button class="btn" data-act="ok">✓ Übernehmen</button></div>
    </div>`;
    document.body.appendChild(sheet);
    const canvas = $('canvas', sheet);
    const box = $('.sig-box', sheet);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = box.clientWidth * dpr;
    canvas.height = box.clientHeight * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 2.4;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0b2545';
    let drawing = false;
    let empty = true;
    let last = null;
    const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    canvas.addEventListener('pointerdown', (e) => { drawing = true; last = pos(e); canvas.setPointerCapture(e.pointerId); $('.sig-hint', sheet).hidden = true; });
    canvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const p = pos(e);
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.quadraticCurveTo(last.x, last.y, (last.x + p.x) / 2, (last.y + p.y) / 2);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      last = p;
      empty = false;
    });
    const stop = () => { drawing = false; };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
    const close = (result) => { sheet.classList.add('closing'); setTimeout(() => sheet.remove(), 200); resolve(result); };
    sheet.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'clear') { ctx.clearRect(0, 0, canvas.width, canvas.height); empty = true; $('.sig-hint', sheet).hidden = false; }
      if (act === 'cancel') close(null);
      if (act === 'ok') {
        if (empty) return toast('Bitte zuerst unterschreiben');
        close({ name: $('.sig-name', sheet).value.trim(), png: canvas.toDataURL('image/png'), datum: today() });
      }
    });
  });
}

// Unterschriftsfeld im Dokument: zeigt eine gespeicherte Unterschrift oder eine leere Linie
const signSlot = (sig, label) => `<div class="sign-slot">
    ${sig ? `<img src="${sig.png}" alt="Unterschrift"><div>${esc(sig.name || '')}${sig.name ? ', ' : ''}${fmtDate(sig.datum)}</div>` : '<div class="sign-empty"></div>'}
    <div class="sign-label">${label}</div></div>`;

/* ---------- Preise ---------- */
// Monatspauschale für einen Monat – berücksichtigt eine angekündigte Preisanpassung
function priceFor(o, month) {
  if (o.neuerPreis && month >= o.neuerPreis.ab.slice(0, 7)) return o.neuerPreis.betrag;
  // Für Monate vor einer bereits übernommenen Anpassung gilt der damalige Preis
  const later = (o.preisHistorie || []).filter((h) => month < h.ab.slice(0, 7)).sort((a, b) => a.ab.localeCompare(b.ab));
  return later.length ? later[0].alt : o.monatspauschale || 0;
}
const KM_SATZ = 30; // 0,30 € je gefahrenem Kilometer (Fahrten mit dem Privat-Pkw)
