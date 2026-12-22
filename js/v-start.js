'use strict';

/* ---------- Start ---------- */
route('/', async () => {
  const data = await loadAll();
  const plan = planning(data);
  const t = today();
  const overdue = plan.filter((p) => p.datum < t);
  const heute = plan.filter((p) => p.datum === t);
  const unbilled = data.visits.filter((v) => !v.rechnungId).length;
  const offen = data.invoices.filter((i) => i.status === 'offen');
  const offenSumme = offen.reduce((s, i) => s + restBetrag(i), 0);
  const maengelOffen = data.maengel.filter((m) => m.status !== 'erledigt').length;
  const fastLeer = (await DB.all('material')).filter(isLow);
  const umsatzMonat = summeIn(zufluesse(data.invoices), t.slice(0, 7));
  // Kennzahlen des laufenden Monats (aus den gespeicherten Einsätzen und Rechnungen)
  const einsaetzeMonat = data.visits.filter((v) => v.datum.startsWith(t.slice(0, 7)));
  const stundenMonat = einsaetzeMonat.reduce((s, v) => s + num(v.stunden), 0);
  const naechster = plan.find((p) => p.datum >= t && p.objektId);
  // Monatsfortschritt: erledigte Einsätze gegenüber allen in diesem Monat (erledigt + noch geplant)
  const nochGeplant = plan.filter((p) => p.objektId && p.datum >= t && p.datum.startsWith(t.slice(0, 7))).length;
  const monatGesamt = einsaetzeMonat.length + nochGeplant;

  // Auftraggeber mit nicht abgerechneten Einsätzen im Vormonat → Monatsrechnung fällig
  const pm = prevMonth();
  const dueCustomers = data.customers.filter((c) => data.visits.some((v) => v.kundeId === c.id && !v.rechnungId && v.datum.startsWith(pm))
    || data.winter.some((w) => data.omap[w.objektId]?.kundeId === c.id && !w.rechnungId && w.datum.startsWith(pm) && data.omap[w.objektId]?.winterAbrechnung === 'einsatz'));

  // Mit automatischer Sicherung (Android-App) reicht es, ab und zu eine Kopie in die Cloud zu legen
  const cloudOk = S.cloud && !S.cloud.fehler && !S.cloud.lokal;
  const backupDue = data.visits.length > 0 && !cloudOk && !S.cloud?.fehler && (!S.letzteSicherung || daysBetween(S.letzteSicherung, t) > (S.letzteAutoSicherung ? 30 : 7));
  const ueberfaellig = data.invoices.filter((i) => i.status === 'offen' && i.faellig < t);
  const akquiseDue = (await DB.all('akquise')).filter(akquiseFaellig).length;
  const morgenPlan = plan.filter((p) => p.datum === addDays(t, 1) && p.objektId);
  const preisAlt = data.objects.filter((o) => o.aktiv !== false && isMonthly(o) && !o.neuerPreis && (() => {
    const letzte = o.preisHistorie?.length ? o.preisHistorie[o.preisHistorie.length - 1].ab : data.visits.filter((v) => v.objektId === o.id).map((v) => v.datum).sort()[0];
    return letzte && daysBetween(letzte, t) >= 365;
  })());
  const maengelAlt = data.maengel.filter((m) => m.status !== 'erledigt' && daysBetween(m.datum, t) >= NACHFASS_TAGE).length;
  const angeboteAlt = data.angebote.filter(angebotNachfassen).length;
  // Jahresrechnungen mit Frist: nachträglich bis Mitte Juni fürs Vorjahr, im Voraus ab November fürs Folgejahr
  const jahrJetzt = new Date().getFullYear();
  const monatJetzt = new Date().getMonth() + 1;
  const jahresrechnungen = data.objects.filter((o) => o.aktiv !== false && !monatlichAbgerechnet(o)).map((o) => {
    const z = zyklusOf(o);
    const job = z === 'jahr' && monatJetzt <= 6 ? { jahr: String(jahrJetzt - 1), modus: 'nach' }
      : z === 'voraus' && monatJetzt >= 11 ? { jahr: String(jahrJetzt + 1), modus: 'voraus' } : null;
    if (!job || data.invoices.some((i) => i.zeitraum === job.jahr && i.status !== 'storniert' && i.objekte?.some((x) => x.id === o.id))) return null;
    return { o, ...job };
  }).filter(Boolean);
  // Verträge, die vorbereitet, aber noch nicht vom Auftraggeber unterschrieben sind
  const unterschrieben = new Set((await DB.all('unterschriften')).map((u) => u.id));
  const vertragOffen = data.objects.filter((o) => o.aktiv !== false && o.vertrag && !unterschrieben.has(`vertrag_${o.id}_ag`));
  // Heute fällige Häuser (inkl. überfällige) zum direkten Starten
  const erledigtHeute = new Set(data.visits.filter((v) => v.datum === t).map((v) => v.objektId));
  const heuteHaeuser = [...overdue, ...heute].filter((p) => p.objektId && data.omap[p.objektId] && !erledigtHeute.has(p.objektId))
    .sort((a, b) => a.datum.localeCompare(b.datum) || (a.uhrzeit || '99').localeCompare(b.uhrzeit || '99'));
  // Der nächste Einsatz groß im Mittelpunkt: läuft gerade, sonst der erste von heute
  const jetztKarte = (() => {
    const lauf = S.timer && data.omap[S.timer.objektId];
    const p = lauf ? null : heuteHaeuser[0];
    const o = lauf || (p && data.omap[p.objektId]);
    if (!o) {
      const fertig = data.visits.some((v) => v.datum === t);
      return `<section class="jetzt">
        <div class="jetzt-oben"><span>Heute</span></div>
        <a class="jetzt-haus" href="#/termine">${fertig ? 'Alles geschafft' : 'Heute ist frei'}</a>
        <div class="jetzt-unter">${naechster ? `Als Nächstes: ${esc(objLabel(data.omap[naechster.objektId]))}, ${esc(whenLabel(naechster.datum))}` : 'Es steht kein Einsatz im Plan.'}</div>
        <div class="jetzt-knoepfe"><a class="btn light breit" href="${naechster ? `#/objekt/${naechster.objektId}` : '#/objekt/neu'}">${naechster ? 'Nächsten Einsatz ansehen' : 'Haus anlegen'}</a></div>
      </section>`;
    }
    const termin = p?.type === 'termin' ? p.id : '';
    const spaet = p && p.datum < t;
    const adresse = objAddress(o);
    return `<section class="jetzt ${spaet ? 'ueber' : ''}">
      <div class="jetzt-oben"><span>${lauf ? 'Läuft gerade' : spaet ? esc(whenLabel(p.datum)) : 'Heute dran'}</span>${lauf ? `<span class="jetzt-uhr" id="jetztUhr">${timerText()}</span>` : p.uhrzeit ? `<span>${esc(p.uhrzeit)} Uhr</span>` : ''}</div>
      <a class="jetzt-haus" href="#/objekt/${o.id}">${esc(objLabel(o))}</a>
      <div class="jetzt-unter">${esc([adresse !== objLabel(o) ? (o.name ? adresse : o.plzOrt) : '', kundeName(data.kmap, o.kundeId)].filter(Boolean).join(' · '))}</div>
      ${o.zugang ? `<div class="jetzt-zugang">${icon('key')}<span>${esc(o.zugang)}</span></div>` : ''}
      <div class="jetzt-knoepfe">
        ${lauf ? `<button class="btn light breit" type="button" id="jetztFertig" style="min-height:70px">${icon('stop')} Fertig</button>`
      : `<button class="btn light" type="button" data-start="${o.id}" data-termin="${termin}">${icon('play')} Start</button>
        <a class="btn glass" href="#/einsatz/neu?objekt=${o.id}${termin ? `&termin=${termin}` : ''}">${icon('check')} Erledigt</a>
        <a class="btn glass breit" href="${mapsUrl(adresse || objLabel(o))}" target="_blank" rel="noopener">${icon('navigation')} Hinfahren</a>`}
      </div>
    </section>`;
  })();
  const danach = S.timer ? heuteHaeuser.filter((p) => p.objektId !== S.timer.objektId) : heuteHaeuser.slice(1);
  const heuteKarte = danach.length ? `<div class="card heute-liste">
    <div class="row between"><span class="karte-titel">Danach heute</span><a href="#/tour">Tour ›</a></div>
    ${danach.map((p) => {
      const o = data.omap[p.objektId];
      const termin = p.type === 'termin' ? p.id : '';
      return `<div class="heute-zeile ${p.datum < t ? 'ueber' : ''}">
        <a class="heute-info" href="#/objekt/${o.id}"><span class="grow"><b>${esc(objLabel(o))}</b><small>${p.datum < t ? esc(whenLabel(p.datum)) : p.uhrzeit ? `${esc(p.uhrzeit)} Uhr` : 'heute'} · ${esc(kundeName(data.kmap, o.kundeId))}</small></span></a>
        <a class="rund hell" href="#/einsatz/neu?objekt=${o.id}${termin ? `&termin=${termin}` : ''}" aria-label="Erledigt">${icon('check')}</a>
        <button class="rund" type="button" data-start="${o.id}" data-termin="${termin}" aria-label="Start">${icon('play')}</button>
      </div>`;
    }).join('')}
  </div>` : '';
  // Wochenstreifen: die nächsten 7 Tage mit Anzahl geplanter Häuser
  const woche = Array.from({ length: 7 }, (_, i) => {
    const dt = addDays(t, i);
    const n = plan.filter((p) => p.objektId && (p.datum === dt || (i === 0 && p.datum < t))).length;
    const d = new Date(dt + 'T12:00:00');
    return `<a class="tag-chip ${i === 0 ? 'heute' : ''} ${n ? 'voll' : ''}" href="#/tour?datum=${dt}">
      <small>${d.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')}</small><b>${d.getDate()}</b><i>${n ? `${n}` : ''}</i></a>`;
  }).join('');
  const hour = new Date().getHours();
  const greet = hour < 11 ? 'Guten Morgen' : hour < 17 ? 'Hallo' : 'Guten Abend';
  const firstName = (S.inhaber || '').split(' ')[0];

  // Alle offenen Punkte in einer Karte zusammenfassen
  const punkte = [
    ueberfaellig.length && ['💶', `${ueberfaellig.length} ${ueberfaellig.length === 1 ? 'Rechnung ist' : 'Rechnungen sind'} überfällig`, '#/rechnungen'],
    morgenPlan.length && ['📨', `Morgen ${morgenPlan.length} ${morgenPlan.length === 1 ? 'Termin' : 'Termine'} – Auftraggeber Bescheid geben`, '#/bestaetigen'],
    ...jahresrechnungen.map((j) => ['📅', `Jahresrechnung ${j.jahr} für ${esc(objLabel(j.o))} ${j.modus === 'nach' ? `stellen – Frist Mitte Juni ${jahrJetzt}` : 'im Voraus stellen'}`, `#/objekt/${j.o.id}/jahresrechnung?jahr=${j.jahr}&modus=${j.modus}`]),
    monatJetzt <= 7 && data.invoices.some((i) => yearOf(i.datum) === String(jahrJetzt - 1)) && !S.jahresabschluss?.[jahrJetzt - 1] && ['✅', `Jahresabschluss ${jahrJetzt - 1} vorbereiten – Abgabe bis 31. Juli`, `#/jahresabschluss?jahr=${jahrJetzt - 1}`],
    vertragOffen.length && ['✍️', `${vertragOffen.length} ${vertragOffen.length === 1 ? 'Vertrag wartet' : 'Verträge warten'} auf die Unterschrift des Auftraggebers`, `#/objekt/${vertragOffen[0].id}/vertrag`],
    preisAlt.length && ['📈', `${preisAlt.length} ${preisAlt.length === 1 ? 'Haus ohne' : 'Häuser ohne'} Preisanpassung seit über einem Jahr`, '#/preise'],
    akquiseDue && ['🎯', `${akquiseDue} ${akquiseDue === 1 ? 'Interessent wartet' : 'Interessenten warten'} auf Nachfassen`, '#/akquise'],
    maengelAlt && ['⏰', `${maengelAlt} ${maengelAlt === 1 ? 'Mangel' : 'Mängel'} seit über ${NACHFASS_TAGE} Tagen offen`, '#/maengel'],
    angeboteAlt && ['✉️', `${angeboteAlt} ${angeboteAlt === 1 ? 'Angebot wartet' : 'Angebote warten'} auf Antwort`, '#/angebote'],
    S.cloud?.fehler && ['💾', 'Sicherung hat nicht geklappt – bitte prüfen', '#/einstellungen'],
    backupDue && ['💾', 'Zeit für eine Datensicherung', '#/einstellungen'],
    !settingsComplete() && ['⚠️', 'Firmendaten fehlen für korrekte Rechnungen', '#/einstellungen'],
  ].filter(Boolean);
  const hinweisZeile = ([ic, text, href]) => `<a class="hinweis" href="${href}"><span>${ic}</span><span class="grow">${text}</span><span class="muted">›</span></a>`;
  const hinweisKarte = punkte.length === 0 ? '' : `<div class="card hinweise">
    <div class="row between"><span class="karte-titel">Zu erledigen</span><span class="badge warn">${punkte.length}</span></div>
    ${punkte.slice(0, 4).map(hinweisZeile).join('')}
    ${punkte.length > 4 ? `<details class="mehr-hinweise"><summary>${punkte.length - 4} weitere anzeigen</summary>${punkte.slice(4).map(hinweisZeile).join('')}</details>` : ''}
  </div>`;

  render(S.firma, `
    <div class="gruss"><small>${new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</small>
      <h2>${greet}${firstName ? `, ${esc(firstName)}` : ''}</h2></div>
    ${jetztKarte}
    ${heuteKarte}
    <div class="gross-knoepfe">
      <a class="gross-knopf" href="#/einsatz/neu">${icon('checkSquare')}Einsatz erfassen</a>
      <a class="gross-knopf c-blau" href="#/tour">${icon('truck')}Tour ansehen</a>
      <a class="gross-knopf c-gold" href="#/rechnung/neu">${icon('receipt')}Rechnung schreiben</a>
      <a class="gross-knopf c-rot" href="#/mangel/neu">${icon('alert')}Mangel melden</a>
    </div>
    <div class="wochen-streifen">${woche}</div>
    ${hinweisKarte}
    ${fastLeer.length ? `<a class="card link shop-hint" href="#/material?tab=einkauf"><div class="row between"><b>🛒 ${fastLeer.length} ${fastLeer.length === 1 ? 'Sache' : 'Sachen'} fast leer</b><span class="muted">›</span></div>
      <div class="muted small">${esc(fastLeer.map((m) => m.name).join(', '))}</div></a>` : ''}
    <div id="weather"></div>
    <div class="qa qa-3">
      <a href="#/winter/neu"><span>${icon('snow')}</span>Winterdienst</a>
      <button type="button" id="qrCheckin"><span>${icon('qr')}</span>QR-Check-in</button>
      <button type="button" id="mehrErfassen"><span>${icon('plus')}</span>Mehr erfassen</button>
    </div>
    <h3 class="section">${new Date().toLocaleDateString('de-DE', { month: 'long' })}</h3>
    <div class="kpi-grid">
      <a class="kpi" href="#/rechnungen"><span class="kpi-label">Eingenommen</span><b data-count="${umsatzMonat}" data-money>${money(umsatzMonat)}</b></a>
      <a class="kpi" href="#/rechnungen?filter=offen"><span class="kpi-label">Noch offen</span><b data-count="${offenSumme}" data-money>${money(offenSumme)}</b></a>
      <a class="kpi" href="#/einsaetze"><span class="kpi-label">Einsätze erledigt</span><b>${einsaetzeMonat.length}${monatGesamt > einsaetzeMonat.length ? ` von ${monatGesamt}` : ''}</b></a>
      <a class="kpi" href="#/einsaetze"><span class="kpi-label">Arbeitszeit</span><b>${fmtNum(stundenMonat)} h</b></a>
      <a class="kpi" href="#/einsaetze?filter=offen"><span class="kpi-label">Nicht abgerechnet</span><b>${unbilled}</b></a>
      <a class="kpi" href="#/maengel"><span class="kpi-label">Offene Mängel</span><b>${maengelOffen}</b></a>
    </div>
    ${dueCustomers.length ? `<h3 class="section">🧾 Rechnungen für ${esc(monthLabel(pm))}</h3>
      <div class="card">${dueCustomers.map((c) => `<div class="heute-zeile">
        <a class="heute-info" href="#/kunde/${c.id}"><span class="liste-av initialen">${esc(kundeInitialen(c.name))}</span>
          <span class="grow"><b>${esc(c.name)}</b><small>Monatsrechnung fällig</small></span></a>
        <a class="btn small" href="#/rechnung/neu?kunde=${c.id}&monat=${pm}">Erstellen</a>
      </div>`).join('')}</div>` : ''}
    ${plan.length ? '' : `<div class="empty">
      <p>Noch keine anstehenden Reinigungen.</p>
      <p class="muted small">Lege Häuser mit Reinigungsplan an – dann siehst du hier, wann du wo putzen musst.</p>
      <a class="btn" href="#/objekt/neu">+ Erstes Haus anlegen</a>
    </div>`}
  `, { tab: 'start', back: false });
  fillWeatherCard($('#weather'), data.objects);
  $('#qrCheckin')?.addEventListener('click', qrCheckin);
  $('#mehrErfassen')?.addEventListener('click', schnellMenue);
  $('#jetztFertig')?.addEventListener('click', () => $('#timerPill').click());
  const uhr = setInterval(() => {
    const el = $('#jetztUhr');
    if (!el || !S.timer) return clearInterval(uhr);
    el.textContent = timerText();
  }, 1000);
});

/* ---------- Mehr ---------- */
route('/mehr', async () => {
  const data = await loadAll();
  const t = today();
  const maengelOffen = data.maengel.filter((m) => m.status !== 'erledigt').length;
  const season = seasonOf(t);
  const winterCount = data.winter.filter((w) => seasonOf(w.datum) === season).length;
  const angeboteOffen = data.angebote.filter((a) => a.status === 'offen').length;
  const unbilled = data.visits.filter((v) => !v.rechnungId).length;
  const material = await DB.all('material');
  const papierkorb = (await DB.all('papierkorb')).length;
  const overdue = data.invoices.filter((i) => i.status === 'offen' && i.faellig < t).length;
  const monat = t.slice(0, 7);
  const einnahmen = summeIn(zufluesse(data.invoices), monat);
  const ausgaben = (await DB.all('ausgaben')).filter((a) => a.datum.startsWith(monat) && !a.privat).reduce((s, a) => s + (a.betrag || 0), 0);
  const einsaetze = data.visits.filter((v) => v.datum.startsWith(monat)).length;
  const k = data.customers.length;
  render('Mehr', `
    <a class="card mehr-hero" href="#/buchhaltung">
      <small>${esc(monthLabel(monat))}</small>
      <div class="mehr-hero-zahlen">
        <div><span>Einnahmen</span><b>${money(einnahmen).replace(',00', '')}</b></div>
        <div><span>Ausgaben</span><b>${money(ausgaben).replace(',00', '')}</b></div>
        <div><span>Einsätze</span><b>${einsaetze}</b></div>
      </div>
      <i>Zur Buchhaltung ›</i>
    </a>
    <div class="tiles">
      ${tile('#/buchhaltung', '💰', 'Buchhaltung', 'Finanzen, Ausgaben, Fahrten, Auswertung', overdue || '')}
      ${tile('#/material', '🧴', 'Material', 'Lager & Einkaufsliste', material.filter(isLow).length || '')}
      ${tile('#/abwesenheit', '🏖️', 'Urlaub & Krankheit', 'Termine verschieben')}
      ${tile('#/angebote', '📝', 'Angebote', 'Preise berechnen & anbieten', angeboteOffen || '')}
      ${tile('#/kunden', '👥', 'Auftraggeber', `${k} ${k === 1 ? 'Hausverwaltung' : 'Hausverwaltungen'} & Eigentümer`)}
      ${tile('#/einsaetze', '🧽', 'Einsätze', `${data.visits.length} erfasst`, unbilled || '')}
      ${tile('#/maengel', '⚠️', 'Mängel', 'Schäden melden & verfolgen', maengelOffen || '')}
      ${tile('#/winter', '❄️', 'Winterdienst', `Saison ${season}: ${winterCount} Einsätze`)}
    </div>
    <h3 class="section">Weitere</h3>
    <div class="card">
      ${menueZeile('#/monatsabschluss', 'checkSquare', 'c-gruen', 'Monatsabschluss', 'Rechnungen für den Vormonat')}
      ${menueZeile('#/auswertung', 'barChart', 'c-blau', 'Auswertung', 'Umsatz und Stundenlohn je Haus')}
      ${menueZeile('#/fotos', 'camera', 'c-lila', 'Fotos', 'Alle Fotos nach Haus und Monat')}
      ${menueZeile('#/nachweise', 'clipboard', 'c-gold', 'Nachweise', 'Leistungsnachweise für Auftraggeber')}
      ${menueZeile('#/preise', 'trendUp', 'c-orange', 'Preisanpassung', 'Preise erhöhen und Briefe schreiben')}
      ${menueZeile('#/schluessel', 'key', 'c-gold', 'Schlüsselliste', 'Welche Schlüssel du hast und wo sie liegen')}
      ${menueZeile('#/papierkorb', 'trash', 'c-rot', 'Papierkorb', papierkorb ? `${papierkorb} ${papierkorb === 1 ? 'Eintrag' : 'Einträge'} zum Zurückholen` : 'Gelöschtes zurückholen')}
      ${menueZeile('#/einstellungen', 'settings', 'c-indigo', 'Einstellungen', 'Firmendaten, Sicherung, Version')}
    </div>
  `, { tab: 'mehr', back: false });
});

/* ---------- Tagestour ---------- */
const tourLegCache = {};

// Luftlinie in km zwischen zwei Koordinaten
const entfernung = (a, b) => {
  const rad = (x) => (x * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};

route('/tour', async (_, q) => {
  const data = await loadAll();
  const datum = q.datum || today();
  const items = planning(data)
    .filter((p) => p.datum === datum || (datum === today() && p.datum < datum))
    .sort((a, b) => (a.uhrzeit || '99').localeCompare(b.uhrzeit || '99'));
  const done = (oid) => data.visits.some((v) => v.objektId === oid && v.datum === datum);
  let stops = items.map((it) => ({ it, o: data.omap[it.objektId] })).filter((s) => s.o || (s.it.typ && s.it.typ !== 'reinigung') || s.it.ort);
  // Kürzeste Route: immer zum nächsten Haus mit Koordinaten (Luftlinie als Näherung); ohne Koordinaten ans Ende
  const optimiert = q.route === '1';
  let ohneKoordinaten = 0;
  if (optimiert) {
    const rest = stops.filter((s) => s.o?.geo);
    const reihe = rest.length ? [rest.shift()] : [];
    while (rest.length) {
      const last = reihe[reihe.length - 1].o.geo;
      let best = 0;
      rest.forEach((s, i) => { if (entfernung(last, s.o.geo) < entfernung(last, rest[best].o.geo)) best = i; });
      reihe.push(rest.splice(best, 1)[0]);
    }
    const ohne = stops.filter((s) => !s.o?.geo);
    ohneKoordinaten = ohne.filter((s) => s.o).length;
    stops = [...reihe, ...ohne];
  }
  // Zeitplan: Dauer je Haus aus den letzten Einsätzen, dazwischen 20 Min. Fahrt
  const avgHours = (oid) => {
    const hs = data.visits.filter((v) => v.objektId === oid && num(v.stunden) > 0).sort((a, b) => b.datum.localeCompare(a.datum)).slice(0, 3).map((v) => num(v.stunden));
    return hs.length ? hs.reduce((s, h) => s + h, 0) / hs.length : 2;
  };
  const addMin = (hhmm, mins) => { const [h, m] = hhmm.split(':').map(Number); const t = h * 60 + m + mins; return `${pad(Math.floor(t / 60) % 24)}:${pad(t % 60)}`; };
  // Pro Termin: Fahrzeit bis dorthin, Startzeit (frühestens feste Uhrzeit), Dauer (Art oder Erfahrung)
  // Echte Fahrzeiten zwischen den Häusern (wenn Internet da ist, sonst Schätzung)
  const objStops = stops.filter((s) => s.o);
  // Sofort mit den Schätzwerten zeichnen; echte Fahrzeiten werden nachgeladen und zwischengespeichert
  const legKey = objStops.map((s) => s.o.id).join('|');
  const legs = tourLegCache[legKey] || {};
  if (!tourLegCache[legKey]) {
    travelLegs(objStops.map((s) => s.o)).then((found) => {
      if (!Object.keys(found).length) return;
      tourLegCache[legKey] = found;
      if (location.hash.startsWith('#/tour')) router();
    });
  }
  let clock = stops.find((s) => s.it.uhrzeit)?.it.uhrzeit || '08:00';
  const plan = {};
  let fahrtGesamt = 0;
  let kmGesamt = 0;
  let arbeitGesamt = 0;
  stops.forEach(({ it, o }, idx) => {
    const key = o ? o.id : it.id;
    if (o && done(o.id)) return;
    const k = o ? objStops.findIndex((s) => s.o.id === o.id) : -1;
    const real = k > 0 ? legs[k] : null;
    const fahrt = idx === 0 ? 0 : (real && !it.fahrzeitManuell ? real.min : (it.fahrzeit ?? 20));
    const km = idx === 0 ? 0 : (real?.km || 0);
    fahrtGesamt += fahrt;
    kmGesamt += km;
    const arrival = addMin(clock, fahrt);
    const start = !optimiert && it.uhrzeit && it.uhrzeit > arrival ? it.uhrzeit : arrival;
    const dauer = it.dauer || terminTyp(it).dauer || (o ? Math.round(avgHours(o.id) * 60) : 60);
    arbeitGesamt += dauer;
    const end = addMin(start, dauer);
    plan[key] = { start, end, fahrt, dauer, km };
    clock = end;
  });
  const addrs = stops.map((s) => objAddress(s.o)).filter(Boolean);
  const routeUrl = addrs.length
    ? `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent(addrs[addrs.length - 1])}${addrs.length > 1 ? `&waypoints=${encodeURIComponent(addrs.slice(0, -1).join('|'))}` : ''}`
    : '';
  const doneCount = stops.filter((s) => s.o && done(s.o.id)).length;

  render('Tagestour', `
    <div class="card tour-head monat-hero">
      <div class="row between">
        <a class="icon-btn" href="#/tour?datum=${addDays(datum, -1)}" aria-label="Vorheriger Tag">‹</a>
        <div class="center"><b>${datum === today() ? 'Heute' : datum === addDays(today(), 1) ? 'Morgen' : esc(fmtDay(datum))}</b><div class="muted small">${esc(fmtDateLong(datum))}</div></div>
        <a class="icon-btn" href="#/tour?datum=${addDays(datum, 1)}" aria-label="Nächster Tag">›</a>
      </div>
      ${stops.length ? `<div class="hero-ring monat-ring" style="--p:${Math.round((doneCount / stops.length) * 100)}">
        <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27" class="ring-bg"/><circle cx="32" cy="32" r="27" class="ring-fg" pathLength="100"/></svg>
        <div><b>${doneCount}<small>/${stops.length}</small></b><span>erledigt</span></div>
      </div>
      <div class="tour-zahlen">
        <div><small>Fahrt</small><b>${fmtNum(fahrtGesamt / 60)} h</b>${kmGesamt ? `<i>${fmtNum(kmGesamt)} km</i>` : ''}</div>
        <div><small>Arbeit</small><b>${fmtNum(arbeitGesamt / 60)} h</b></div>
        <div><small>Fertig ca.</small><b>${esc(clock)}</b></div>
      </div>` : `<div class="tour-leer">${icon('coffee')}<span>Für diesen Tag ist nichts geplant.</span></div>`}
      <div class="bar"><div style="width:${stops.length ? (doneCount / stops.length) * 100 : 0}%"></div></div>
      <div class="muted small tour-info">${stops.length} ${stops.length === 1 ? 'Termin' : 'Termine'} · ${doneCount} erledigt · Fahrweg ca. ${fmtNum(fahrtGesamt / 60)} Std.${kmGesamt ? ` (${fmtNum(kmGesamt)} km)` : ''} · Arbeit ca. ${fmtNum(arbeitGesamt / 60)} Std.</div>
      ${routeUrl ? `<a class="btn light block" href="${routeUrl}" target="_blank" rel="noopener">🧭 Ganze Route in Google Maps</a>` : ''}
      ${stops.some((s) => s.o) ? `<div class="row gap tour-knoepfe">
        ${stops.filter((s) => s.o).length > 1 ? `<a class="btn glass" href="#/tour?datum=${datum}${optimiert ? '' : '&route=1'}">${optimiert ? '⏰ Nach Uhrzeit sortieren' : '🧭 Kürzeste Route berechnen'}</a>` : ''}
        ${stops.some((s) => s.o) ? `<a class="btn glass" href="#/fahrt/neu?datum=${datum}&km=${kmGesamt ? fmtNum(kmGesamt).replace(',', '.') : ''}&objekte=${stops.filter((s) => s.o).map((s) => s.o.id).join(',')}">🚗 Fahrt ins Fahrtenbuch</a>` : ''}
      </div>` : ''}
      ${optimiert && ohneKoordinaten ? `<p class="muted small">${ohneKoordinaten} ${ohneKoordinaten === 1 ? 'Haus hat' : 'Häuser haben'} noch keine Koordinaten und stehen deshalb am Ende. Mit Internet werden sie beim ersten Öffnen der Tour ergänzt.</p>` : ''}
    </div>
    <div class="timeline">
      ${stops.map(({ it, o }, i) => {
        const p = plan[o ? o.id : it.id];
        const isDone = o && done(o.id);
        const t = terminTyp(it);
        const titel = o ? objLabel(o) : (it.ort || t.label);
        const adresse = o ? objAddress(o) : it.ort;
        const ziel = adresse || it.ort;
        return `<div class="card plan-entry tour-stop ${isDone ? 'done' : ''} ${isReinigung(it) ? '' : 'termin-typ'}">
        <div class="row between"><b class="tour-titel"><span class="tour-nr">${isDone ? '✓' : i + 1}</span>${isReinigung(it) ? '' : `${t.icon} `}${esc(titel)}</b>${isDone ? '<span class="badge ok">✓ erledigt</span>' : p ? `<span class="badge">${esc(p.start)}–${esc(p.end)} Uhr</span>` : ''}</div>
        ${!isDone && p ? `<div class="small muted">${p.fahrt ? `🚗 ${p.fahrt} Min.${p.km ? ` · ${fmtNum(p.km)} km` : ''} Fahrt · ` : ''}${isReinigung(it) ? '🧽' : t.icon} ${esc(t.label)} · ca. ${p.dauer} Min.</div>` : ''}
        ${o && adresse ? `<div class="muted small">${esc(adresse)}${it.datum < datum ? ` · <span class="danger-text">${esc(whenLabel(it.datum))}</span>` : ''}</div>` : ''}
        ${o?.zugang ? `<div class="small">🔑 ${esc(o.zugang)}</div>` : ''}
        ${o && (o.vorOrtName || o.vorOrtTelefon) ? `<div class="small">👤 ${esc(o.vorOrtName || 'Ansprechpartner')}${o.vorOrtTelefon ? ` · <a href="tel:${esc(o.vorOrtTelefon.replace(/\s/g, ''))}">${esc(o.vorOrtTelefon)}</a>` : ''}</div>` : ''}
        ${o && isReinigung(it) ? taskSummary(o, it.aufgaben) : ''}
        ${it.notiz ? `<div class="small">📝 ${esc(it.notiz)}</div>` : ''}
        ${isDone ? '' : `<div class="row gap mt">
          ${ziel ? `<a class="btn small ghost" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ziel)}" target="_blank" rel="noopener">🧭 Hinfahren</a>` : ''}
          ${isReinigung(it) && o ? `<button class="btn small" data-start="${o.id}" data-termin="${it.id}">▶️ Start</button>` : ''}
          ${isReinigung(it) && o ? `<a class="btn small ghost" href="#/einsatz/neu?objekt=${o.id}&termin=${it.id}">✓ Erledigt</a>` : `<button class="btn small ghost" data-done="${it.id}">✓ Erledigt</button>`}
        </div>`}
      </div>`;
      }).join('')}
    </div>
  `);
});
