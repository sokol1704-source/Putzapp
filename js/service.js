'use strict';

/* ---------- Sicherung ---------- */
async function buildBackupJson() {
  const data = { app: 'toths-reinigung', version: 3, exportiert: new Date().toISOString() };
  for (const s of DB.stores) data[s] = await DB.all(s);
  data.photos = await Promise.all(data.photos.map(async (p) => ({ ...p, blob: await blobToDataUrl(p.blob) })));
  return JSON.stringify(data);
}

// Speichert in der Android-App einmal pro Woche selbstständig eine Sicherung im Ordner
// „Dokumente/TothsReinigung“ (die letzten 4 bleiben erhalten). Dort überlebt sie auch ein Deinstallieren der App.
async function autoBackup(force = false) {
  if (!NATIVE || S.autoSicherung === false) return false;
  if (!force && S.letzteAutoSicherung && daysBetween(S.letzteAutoSicherung, today()) < 7) return false;
  if (!(await DB.all('objects')).length) return false;
  const dir = 'TothsReinigung';
  const path = `${dir}/toths-sicherung-${today()}.json`;
  let where = 'DOCUMENTS';
  try {
    const data = await buildBackupJson();
    try {
      await native('Filesystem', 'writeFile', { path, data, directory: where, encoding: 'utf8', recursive: true });
    } catch {
      where = 'EXTERNAL';
      await native('Filesystem', 'writeFile', { path, data, directory: where, encoding: 'utf8', recursive: true });
    }
    try {
      const { files } = await native('Filesystem', 'readdir', { path: dir, directory: where });
      const names = files.map((f) => f.name || f).filter((n) => n.startsWith('toths-sicherung-')).sort();
      for (const n of names.slice(0, -4)) await native('Filesystem', 'deleteFile', { path: `${dir}/${n}`, directory: where });
    } catch { /* Aufräumen ist nicht wichtig */ }
    S.letzteAutoSicherung = today();
    S.autoSicherungOrt = where === 'DOCUMENTS' ? 'Dokumente › TothsReinigung' : 'App-Speicher (wird beim Deinstallieren gelöscht!)';
    S.autoSicherungFehler = '';
    await saveSettings();
    return true;
  } catch (e) {
    S.autoSicherungFehler = e.message;
    await saveSettings();
    return false;
  }
}

// Sicherung außerhalb vom Handy (z. B. Google Drive): Den Speicherort wählt man einmal im Android-Dateidialog,
// danach wird dieselbe Datei täglich beim Öffnen der App (oder wöchentlich) überschrieben.
const CLOUD_DATEI = 'PureToth-Sicherung.json';
const cloudFaellig = () => S.cloud && (S.cloud.fehler || !S.cloud.letzte || daysBetween(S.cloud.letzte, today()) >= (S.cloud.woechentlich ? 7 : 1));
// In Stücken schreiben, damit auch viele Fotos durchpassen. Emojis (zwei Zeichen) nicht zerschneiden.
function* stuecke(text, laenge = 2000000) {
  for (let i = 0; i < text.length;) {
    let ende = Math.min(i + laenge, text.length);
    const c = text.charCodeAt(ende - 1);
    if (ende < text.length && c >= 0xd800 && c <= 0xdbff) ende--;
    yield text.slice(i, ende);
    i = ende;
  }
}
let cloudLaeuft = null;
function cloudSicherung(force = false) {
  if (!NATIVE || !S.cloud) return Promise.resolve(false);
  if (cloudLaeuft) return cloudLaeuft;
  if (!force && !cloudFaellig()) return Promise.resolve(false);
  cloudLaeuft = (async () => {
    const tmp = { path: 'sicherung-cloud.json', directory: 'CACHE' };
    try {
      // Eine leere App darf die gute Sicherung niemals überschreiben
      if (!(await DB.all('objects')).length) return false;
      let erstes = true;
      for (const data of stuecke(await buildBackupJson())) {
        await native('Filesystem', erstes ? 'writeFile' : 'appendFile', { ...tmp, data, encoding: 'utf8' });
        erstes = false;
      }
      const r = await native('Backup', 'write', { file: tmp.path });
      S.cloud = { ...S.cloud, ort: r.place, lokal: r.local, letzte: today(), bytes: r.bytes, fehler: '' };
      return true;
    } catch (e) {
      if (S.cloud) S.cloud = { ...S.cloud, fehler: e.message || 'Unbekannter Fehler' };
      return false;
    } finally {
      native('Filesystem', 'deleteFile', tmp).catch(() => {});
      await saveSettings();
      cloudLaeuft = null;
    }
  })();
  return cloudLaeuft;
}
// Nach dem Wiederherstellen auf einem neuen Handy gilt der alte Speicherort nicht mehr
async function cloudAbgleichen() {
  if (!NATIVE) return;
  const r = await native('Backup', 'status', {}).catch(() => null);
  if (!r) return;
  if (!r.active && S.cloud) { S.cloud = null; await saveSettings(); }
  if (r.active && !S.cloud) { S.cloud = { ort: r.place, lokal: r.local }; await saveSettings(); }
}

/* ---------- Wetter & Glätte (Open-Meteo, kostenlos, ohne Konto) ---------- */
let weatherCache = null;

async function geocode(name) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=de&countryCode=DE`);
  const hit = (await r.json()).results?.[0];
  return hit ? { name: hit.name, lat: hit.latitude, lon: hit.longitude } : null;
}

function glaetteRisiko(d) {
  if (d.schnee >= 0.5) return 'Schnee';
  if (d.tmin <= 0.5 && d.regen >= 0.3) return 'Glatteis';
  if (d.tmin <= -1) return 'Frost / Reifglätte';
  return null;
}

async function weatherForecast(force = false) {
  try {
    if (!S.wetterOrt) {
      const city = (S.plzOrt || '').replace(/^\d{4,5}\s*/, '').trim();
      if (!city) return null;
      S.wetterOrt = await geocode(city);
      if (!S.wetterOrt) return null;
      await saveSettings();
    }
    if (!force && weatherCache && Date.now() - weatherCache.t < 3 * 3600e3) return weatherCache.days;
    const { lat, lon } = S.wetterOrt;
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_min,temperature_2m_max,snowfall_sum,precipitation_sum&timezone=Europe%2FBerlin&forecast_days=4`);
    const j = await r.json();
    const days = j.daily.time.map((datum, i) => {
      const d = { datum, tmin: j.daily.temperature_2m_min[i], tmax: j.daily.temperature_2m_max[i], schnee: j.daily.snowfall_sum[i] || 0, regen: j.daily.precipitation_sum[i] || 0 };
      d.risiko = glaetteRisiko(d);
      return d;
    });
    weatherCache = { t: Date.now(), days };
    return days;
  } catch {
    return null;
  }
}

const streuHint = (material) => {
  const low = material.filter((m) => m.kategorie === 'Streumittel' && isLow(m));
  return low.length ? `<a class="small danger-text mt block-link" href="#/material?tab=einkauf">⚠️ Streumittel knapp: ${esc(low.map((m) => `${m.name} (${matNum(m.bestand)} ${m.einheit})`).join(', '))} – jetzt einkaufen</a>` : '';
};

const winterObjects = (objects) => objects.filter((o) => o.aktiv !== false && o.winterAbrechnung && o.winterAbrechnung !== 'keiner');

// Wetterkarte auf der Startseite (wird nachgeladen, wenn Internet da ist)
async function fillWeatherCard(el, objects) {
  const days = await weatherForecast();
  if (!days || !document.body.contains(el)) return;
  const wobjs = winterObjects(objects);
  const next = days.slice(0, 3);
  const risk = next.find((d) => d.risiko && d.datum >= today());
  if (!risk && !isWinter()) return;
  const label = (d) => (d.datum === today() ? 'Heute' : d.datum === addDays(today(), 1) ? 'Morgen' : fmtDateLong(d.datum).slice(0, 3));
  el.innerHTML = `<div class="card weather ${risk ? 'risk' : ''}">
    <div class="row between"><b>${risk ? `❄️ ${esc(risk.risiko)} ${label(risk).toLowerCase()}` : '🌤️ Wetter'}</b><span class="muted small">${esc(S.wetterOrt?.name || '')}</span></div>
    <div class="weather-days">${next.map((d) => `<div class="${d.risiko ? 'risk' : ''}"><span>${label(d)}</span><b>${Math.round(d.tmin)}° / ${Math.round(d.tmax)}°</b><small>${d.schnee >= 0.5 ? `🌨️ ${fmtNum(Math.round(d.schnee * 10) / 10)} cm` : d.regen >= 0.3 ? `🌧️ ${fmtNum(Math.round(d.regen))} mm` : '–'}</small></div>`).join('')}</div>
    ${risk && wobjs.length ? streuHint(await DB.all('material')) : ''}
    ${risk && wobjs.length ? `<div class="small mt">Winterdienst bei <b>${wobjs.length} ${wobjs.length === 1 ? 'Haus' : 'Häusern'}</b>: ${esc(wobjs.map(objLabel).join(', '))}</div>
      <a class="btn small winter-btn mt" href="#/winter/neu">❄️ Einsatz eintragen</a>` : ''}
  </div>`;
}

/* ---------- Benachrichtigungen (nur Android-App) ---------- */
async function notificationsAllowed(ask = true) {
  if (!NATIVE) return false;
  try {
    let p = await native('LocalNotifications', 'checkPermissions');
    if (p.display !== 'granted' && ask) p = await native('LocalNotifications', 'requestPermissions');
    return p.display === 'granted';
  } catch {
    return false;
  }
}

// Plant die Erinnerungen der nächsten Tage neu: am Vorabend die Häuser für morgen, bei Glättegefahr eine Warnung.
let lastSchedule = 0;
// Solange die Zeitmessung läuft: Vordergrunddienst mit laufender Zeit (Minuten, aktualisiert sich jede Minute).
// Schlägt der Dienst fehl, bleibt die feste Benachrichtigung mit Startzeit.
const TIMER_NOTIFICATION_ID = 4001;
let timerUpdate = null;
/* ---------- Knöpfe in Benachrichtigungen ---------- */
// „Starten“ in der Erinnerung kurz vor einem Einsatz, „Fertig“ in der laufenden Zeitmessung.
const FERTIG_KNOPF = 1;
let aktionenBereit = false;
async function setupNotificationActions() {
  if (!NATIVE || aktionenBereit) return;
  aktionenBereit = true;
  const P = window.Capacitor?.Plugins || {};
  try {
    await native('LocalNotifications', 'registerActionTypes', { types: [{ id: 'EINSATZ', actions: [{ id: 'start', title: '▶️ Starten' }] }] });
    P.LocalNotifications?.addListener('localNotificationActionPerformed', (a) => {
      const x = a.notification?.extra || {};
      if (a.actionId === 'start' && x.objektId && !S.timer) startTimer(x.objektId, x.terminId || '');
    });
  } catch (e) {
    console.warn('Benachrichtigungs-Aktionen', e);
  }
  try {
    P.ForegroundService?.addListener('buttonClicked', (e) => { if (e.buttonId === FERTIG_KNOPF && S.timer) stopTimer(); });
  } catch (e) {
    console.warn('Fertig-Knopf', e);
  }
}

async function zeigeTimerBenachrichtigung(objektId) {
  if (!NATIVE) return;
  clearInterval(timerUpdate);
  timerUpdate = null;
  if (!S.timer) {
    await native('ForegroundService', 'stopForegroundService', {}).catch(() => {});
    await native('LocalNotifications', 'cancel', { notifications: [{ id: TIMER_NOTIFICATION_ID }] }).catch(() => {});
    return;
  }
  const o = await DB.get('objects', objektId || S.timer.objektId);
  if (!S.timer) return; // inzwischen beendet, z. B. über „Fertig“ im Widget
  const start = new Date(S.timer.start);
  const titel = 'Zeitmessung läuft';
  const text = () => {
    const min = Math.max(0, Math.floor((Date.now() - start) / 60000));
    return `${objLabel(o)} · seit ${pad(start.getHours())}:${pad(start.getMinutes())} · ${min} Min.`;
  };
  try {
    // serviceType 1 = Datensynchronisierung (passt zum Eintrag im Manifest)
    const optionen = () => ({ id: TIMER_NOTIFICATION_ID, title: titel, body: text(), smallIcon: 'ic_stat_toths', silent: true, serviceType: 1, buttons: [{ id: FERTIG_KNOPF, title: '✓ Fertig – Einsatz erfassen' }] });
    await native('ForegroundService', 'startForegroundService', optionen());
    timerUpdate = setInterval(() => native('ForegroundService', 'updateForegroundService', optionen()).catch(() => {}), 60000);
  } catch {
    // Rückfall: feste Benachrichtigung mit Startzeit
    try {
      await native('LocalNotifications', 'schedule', { notifications: [{
        id: TIMER_NOTIFICATION_ID,
        title: `${titel} seit ${pad(start.getHours())}:${pad(start.getMinutes())}`,
        body: `${objLabel(o)} – zum Beenden in der App auf „Fertig“ tippen`,
        schedule: { at: new Date(Date.now() + 500).toISOString() },
        ongoing: true,
        autoCancel: false,
      }] });
    } catch {
      // ohne Benachrichtigungs-Erlaubnis läuft die Zeitmessung trotzdem weiter
    }
  }
}

async function scheduleNotifications(force = false) {
  if (!NATIVE || S.benachrichtigungen === false) return;
  if (!force && Date.now() - lastSchedule < 10 * 60e3) return;
  lastSchedule = Date.now();
  if (!(await notificationsAllowed())) return;
  try {
    const pending = await native('LocalNotifications', 'getPending');
    if (pending.notifications?.length) await native('LocalNotifications', 'cancel', { notifications: pending.notifications.map((n) => ({ id: n.id })) });
    const data = await loadAll();
    const plan = planning(data);
    const [hh, mm] = (S.erinnerungUhrzeit || '19:00').split(':').map(Number);
    const eveningBefore = (datum) => { const d = parseISO(addDays(datum, -1)); d.setHours(hh, mm, 0, 0); return d; };
    const notes = [];
    const lowMat = (await DB.all('material')).filter(isLow).map((m) => m.name);
    for (let i = 1; i <= 14; i++) {
      const datum = addDays(today(), i);
      const items = plan.filter((p) => p.datum === datum).sort((a, b) => (a.uhrzeit || '99').localeCompare(b.uhrzeit || '99'));
      const at = eveningBefore(datum);
      if (!items.length || at < new Date()) continue;
      const names = items.map((p) => objLabel(data.omap[p.objektId]));
      notes.push({
        id: 1000 + i,
        title: `Morgen: ${items.length} ${items.length === 1 ? 'Haus' : 'Häuser'} 🧽`,
        body: `${items[0].uhrzeit ? `Los geht's um ${items[0].uhrzeit} Uhr: ` : ''}${names.join(', ')}${i === 1 && lowMat.length ? ` · 🛒 Fast leer: ${lowMat.join(', ')}` : ''}`,
        schedule: { at: at.toISOString(), allowWhileIdle: true },
      });
    }
    const wobjs = winterObjects(data.objects);
    const days = wobjs.length ? await weatherForecast(true) : null;
    for (const d of (days || []).filter((x) => x.risiko && x.datum > today())) {
      let at = eveningBefore(d.datum);
      if (at < new Date()) at = new Date(Date.now() + 60e3);
      notes.push({
        id: 2000 + daysBetween(today(), d.datum),
        title: `❄️ ${d.risiko} – morgen früh ${Math.round(d.tmin)} °C`,
        body: `Winterdienst bei ${wobjs.length} ${wobjs.length === 1 ? 'Haus' : 'Häusern'}: ${wobjs.map(objLabel).join(', ')}. Wecker stellen!`,
        schedule: { at: at.toISOString(), allowWhileIdle: true },
      });
    }
    // Heute Abend an offene Mängel und unbeantwortete Angebote erinnern
    // Offene Punkte (Mängel, Angebote, überfällige Rechnungen): täglich wiederholt, auch wenn die App geschlossen ist.
    // Der Stand im Text ist der vom letzten Öffnen der App.
    const overdueM = data.maengel.filter((m) => m.status !== 'erledigt' && daysBetween(m.datum, today()) >= NACHFASS_TAGE).length;
    const overdueA = data.angebote.filter(angebotNachfassen).length;
    const overdueR = data.invoices.filter((i) => i.status === 'offen' && i.faellig < today()).length;
    const aufgaben = await aufgabenOffen();
    const overdueT = aufgaben.filter(aufgabeSpaet).length;
    if (overdueM || overdueA || overdueR || overdueT) {
      const body = [overdueT && `${overdueT} überfällige ${overdueT === 1 ? 'Aufgabe' : 'Aufgaben'}`, overdueM && `${overdueM} ${overdueM === 1 ? 'offener Mangel' : 'offene Mängel'}`, overdueA && `${overdueA} ${overdueA === 1 ? 'Angebot' : 'Angebote'} ohne Antwort`, overdueR && `${overdueR} ${overdueR === 1 ? 'überfällige Rechnung' : 'überfällige Rechnungen'}`].filter(Boolean).join(' · ');
      const at = parseISO(today());
      at.setHours(hh, mm, 0, 0);
      if (at <= new Date()) at.setDate(at.getDate() + 1);
      notes.push({ id: 3001, title: '⏰ Offene Punkte nachhaken', body: `${body} (Stand beim letzten Öffnen)`, schedule: { at: at.toISOString(), repeats: true, every: 'day', allowWhileIdle: true } });
    }
    // Kurz vor jedem Reinigungseinsatz (15 Min. vor der Uhrzeit, sonst 8 Uhr) mit Knopf „Starten“
    plan.filter((p) => p.objektId && (p.type === 'faellig' || p.typ === 'reinigung') && p.datum >= today() && daysBetween(today(), p.datum) <= 14)
      .slice(0, 30)
      .forEach((p, n) => {
        const at = parseISO(p.datum);
        const [h, mi] = (p.uhrzeit || '08:15').split(':').map(Number);
        at.setHours(h, mi - 15, 0, 0);
        if (at < new Date()) return;
        notes.push({
          id: 6000 + n,
          title: `🧽 Gleich: ${objLabel(data.omap[p.objektId])}`,
          body: p.uhrzeit ? `Um ${p.uhrzeit} Uhr – mit „Starten“ läuft die Zeitmessung` : 'Heute fällig – mit „Starten“ läuft die Zeitmessung',
          actionTypeId: 'EINSATZ',
          extra: { objektId: p.objektId, terminId: p.type === 'termin' ? p.id : '' },
          schedule: { at: at.toISOString(), allowWhileIdle: true },
        });
      });
    // Ratenzahlungen: am Fälligkeitstag erinnern, und am Monatsende, wenn noch Zahlungen abzuhaken sind
    const ratenOffen = data.invoices.filter((i) => i.raten && i.status !== 'storniert')
      .flatMap((i) => i.raten.filter((r) => !r.bezahltAm).map((r) => ({ i, r })))
      .filter(({ r }) => r.faellig >= today() && daysBetween(today(), r.faellig) <= 60)
      .sort((a, b) => a.r.faellig.localeCompare(b.r.faellig));
    ratenOffen.slice(0, 40).forEach(({ i, r }, n) => {
      const at = parseISO(r.faellig);
      at.setHours(hh, mm, 0, 0);
      if (at < new Date()) return;
      notes.push({ id: 5000 + n, title: `💶 Rate fällig: ${i.kunde?.name || i.nummer}`, body: `${i.nummer} · Rate ${r.nr}/${i.raten.length} · ${money(r.betrag)}`, schedule: { at: at.toISOString(), allowWhileIdle: true } });
    });
    const monate = [...new Set(ratenOffen.map(({ r }) => r.faellig.slice(0, 7)))];
    monate.forEach((ym, n) => {
      const ende = lastOfMonth(ym);
      const at = parseISO(ende);
      at.setHours(hh, mm, 0, 0);
      const anzahl = ratenOffen.filter(({ r }) => r.faellig <= ende).length;
      if (at < new Date() || !anzahl) return;
      notes.push({ id: 5500 + n, title: `🗓️ Monatsende: ${anzahl} Zahlungseingänge abhaken`, body: 'Im Monatsabschluss unter Buchhaltung → Zahlungseingänge', schedule: { at: at.toISOString(), allowWhileIdle: true } });
    });
    fristErinnerungen(data.objects, data.visits).forEach((f, n) => {
      const at = parseISO(f.datum);
      at.setHours(hh, mm, 0, 0);
      if (at > new Date()) notes.push({ id: 7000 + n, title: f.titel, body: f.text, schedule: { at: at.toISOString(), allowWhileIdle: true } });
    });
    notes.push(...aufgabenErinnerungen(aufgaben, data.omap, hh, mm));
    notes.forEach((n) => { n.title = ohneEmoji(n.title); n.body = ohneEmoji(n.body); });
    if (notes.length) await native('LocalNotifications', 'schedule', { notifications: notes });
    S.geplanteErinnerungen = notes.length;
    await saveSettings();
  } catch (e) {
    console.warn('Benachrichtigungen', e);
  }
}

async function testNotification() {
  if (!(await notificationsAllowed())) return toast('Benachrichtigungen sind nicht erlaubt (Android-Einstellungen → Apps → PURE TOTH)');
  await native('LocalNotifications', 'schedule', { notifications: [{ id: 99, title: 'PURE TOTH', body: 'So sehen deine Erinnerungen aus.', schedule: { at: new Date(Date.now() + 3000).toISOString() } }] });
  toast('Test kommt in 3 Sekunden');
}

/* ---------- Angekündigte Preisanpassungen ab Stichtag übernehmen ---------- */
async function applyDuePrices() {
  for (const o of await DB.all('objects')) {
    if (!o.neuerPreis || o.neuerPreis.ab > today()) continue;
    (o.preisHistorie ||= []).push({ ab: o.neuerPreis.ab, alt: o.monatspauschale, neu: o.neuerPreis.betrag });
    o.monatspauschale = o.neuerPreis.betrag;
    delete o.neuerPreis;
    await DB.put('objects', o);
  }
}

/* ---------- Echte Fahrzeiten & Kilometer (OpenStreetMap, nur bei Internet) ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const geoFetch = (url) => fetch(url, { signal: AbortSignal.timeout(5000), headers: { 'Accept-Language': 'de' } }).then((r) => r.json());

// Adresse → Koordinaten. Ergebnis wird am Haus gespeichert, damit nur einmal gesucht wird.
async function ensureGeo(o) {
  const adresse = objAddress(o);
  if (!adresse) return null;
  if (o.geo?.adresse === adresse) return o.geo;
  const hit = (await geoFetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=de&q=${encodeURIComponent(adresse)}`))[0];
  await sleep(1100); // Nutzungsrichtlinie: höchstens eine Anfrage pro Sekunde
  if (!hit) return null;
  o.geo = { lat: Number(hit.lat), lon: Number(hit.lon), adresse };
  await DB.put('objects', o);
  return o.geo;
}

// Fahrt zwischen zwei Koordinaten: Minuten und Kilometer
async function drivingLeg(a, b) {
  const j = await geoFetch(`https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=false`);
  const r = j.routes?.[0];
  return r ? { min: Math.max(1, Math.round(r.duration / 60)), km: Math.round(r.distance / 100) / 10 } : null;
}

// Fahrten zwischen aufeinanderfolgenden Häusern. Gibt { [index]: {min, km} } zurück, leer ohne Internet.
async function travelLegs(objs) {
  const legs = {};
  try {
    const geos = [];
    for (const o of objs) geos.push(await ensureGeo(o));
    for (let i = 1; i < objs.length; i++) {
      if (!geos[i - 1] || !geos[i]) continue;
      const leg = await drivingLeg(geos[i - 1], geos[i]);
      if (leg) legs[i] = leg;
    }
  } catch {
    // offline oder Dienst nicht erreichbar: die Schätzwerte aus der Tagestour bleiben
  }
  return legs;
}

/* ---------- Widget auf dem Startbildschirm (nur Android) ---------- */
async function widgetDaten() {
  const data = await loadAll();
  const t = today();
  const erledigt = new Set(data.visits.filter((v) => v.datum === t).map((v) => v.objektId));
  const haus = S.timer && data.omap[S.timer.objektId];
  return {
    timer: haus ? { name: objLabel(haus), objektId: haus.id, start: new Date(S.timer.start).getTime() } : null,
    plan: planning(data).filter((p) => data.omap[p.objektId] && !(p.datum <= t && erledigt.has(p.objektId))).slice(0, 20).map((p) => {
      const o = data.omap[p.objektId];
      return { datum: p.datum, uhrzeit: p.uhrzeit || '', name: objLabel(o), adresse: objAddress(o) || '', objektId: o.id, terminId: p.type === 'termin' ? p.id : '' };
    }),
  };
}
let widgetStand = '';
let widgetWarten = null;
async function widgetAktualisieren() {
  clearTimeout(widgetWarten);
  widgetWarten = null;
  if (!NATIVE) return;
  try {
    const daten = JSON.stringify(await widgetDaten());
    if (daten === widgetStand) return;
    await native('Widget', 'update', { daten });
    widgetStand = daten;
  } catch (e) {
    console.warn('Widget', e);
  }
}
let ersteSeite = null; // wird beim Start der App gesetzt (main.js)
// Schnellstart: App-Symbol gedrückt halten (Einträge in Kurzwahl.java)
const KURZWAHL = { 'neu-einsatz': '#/einsatz/neu', 'neu-mangel': '#/mangel/neu', 'neu-aufgabe': '#/aufgabe/neu', 'neu-zaehler': '#/zaehler' };
async function kurzwahl(was) {
  let ziel = KURZWAHL[was];
  if (was === 'neu-zaehler') {
    const haeuser = (await DB.all('objects')).filter((o) => o.aktiv !== false);
    if (haeuser.length === 1) ziel = `#/objekt/${haeuser[0].id}/zaehler`;
  }
  document.querySelectorAll('.sheet-backdrop').forEach((x) => x.click()); // offene Auswahl schließen wie beim Tipp daneben
  go(ziel);
}

// Tipp auf einen Knopf im Widget: Zeit starten, beenden oder das Haus öffnen
async function widgetAktion() {
  await ersteSeite; // sonst überschreibt die noch ladende Startseite das Ziel
  const a = await native('Widget', 'aktion', {}).catch(() => null);
  if (!a?.was) return;
  if (Object.hasOwn(KURZWAHL, a.was)) return kurzwahl(a.was);
  if (a.was === 'fertig' && S.timer) return stopTimer();
  const o = a.objektId && await DB.get('objects', a.objektId);
  if (a.was === 'haus' && o) return go(`#/objekt/${o.id}`);
  if (a.was === 'start' && o && S.timer?.objektId !== o.id) {
    const termin = a.terminId && await DB.get('appointments', a.terminId);
    await startTimer(o.id, termin && !termin.erledigt ? termin.id : '');
  }
  if (location.hash && location.hash !== '#/') go('#/');
  else router();
}
function setupWidget() {
  if (!NATIVE) return;
  DB.onChange = (store) => {
    if (!['objects', 'visits', 'appointments', 'settings'].includes(store)) return;
    clearTimeout(widgetWarten);
    widgetWarten = setTimeout(widgetAktualisieren, 600);
  };
  window.Capacitor?.Plugins?.Widget?.addListener('aktion', widgetAktion);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && widgetWarten) widgetAktualisieren(); });
  widgetAktion();
  widgetAktualisieren();
}
