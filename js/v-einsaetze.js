'use strict';

/* ---------- Termine ---------- */
route('/termine', async () => {
  const data = await loadAll();
  const plan = planning(data);
  const done = data.appointments.filter((a) => a.erledigt).sort((a, b) => b.datum.localeCompare(a.datum)).slice(0, 20);
  // Nach Woche gruppieren
  const weeks = [];
  for (const p of plan) {
    const d = parseISO(p.datum);
    const monday = addDays(p.datum, -((d.getDay() + 6) % 7));
    let w = weeks.find((x) => x.monday === monday);
    if (!w) weeks.push(w = { monday, items: [] });
    w.items.push(p);
  }
  const weekTitle = (m) => {
    const diff = daysBetween(addDays(today(), -((new Date().getDay() + 6) % 7)), m) / 7;
    const range = `${fmtDay(m)}–${fmtDay(addDays(m, 6))}`;
    return diff < 0 ? `Überfällig` : diff === 0 ? `Diese Woche · ${range}` : diff === 1 ? `Nächste Woche · ${range}` : `KW ${range}`;
  };
  const t = today();
  const sonntag = addDays(t, 6 - ((new Date().getDay() + 6) % 7));
  const nurHaus = plan.filter((p) => p.objektId);
  const ueberAnz = nurHaus.filter((p) => p.datum < t).length;
  const heuteAnz = nurHaus.filter((p) => p.datum === t).length;
  const wocheAnz = nurHaus.filter((p) => p.datum >= t && p.datum <= sonntag).length;
  const streifen = Array.from({ length: 7 }, (_, i) => {
    const dt = addDays(t, i);
    const n = nurHaus.filter((p) => p.datum === dt || (i === 0 && p.datum < t)).length;
    const d = parseISO(dt);
    return `<a class="tag-chip ${i === 0 ? 'heute' : ''} ${n ? 'voll' : ''}" href="#/tour?datum=${dt}">
      <small>${d.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')}</small><b>${d.getDate()}</b><i>${n || ''}</i></a>`;
  }).join('');
  render('Termine', `
    <div class="card haus-stats">
      <div class="${ueberAnz ? 'rot' : ''}"><small>Überfällig</small><b>${ueberAnz}</b></div>
      <div><small>Heute</small><b>${heuteAnz}</b></div>
      <div><small>Bis Sonntag</small><b>${wocheAnz}</b></div>
    </div>
    <div class="wochen-streifen mt">${streifen}</div>
    <div class="qa termine-qa">
      <a href="#/termin/neu"><span>${icon('plus')}</span>Termin</a>
      <a href="#/tour"><span>🚐</span>Tour</a>
      <a href="#/termin/neu?typ=besichtigung"><span>📝</span>Besichtigung</a>
      <a href="#/termin/neu?typ=gespraech"><span>🤝</span>Gespräch</a>
    </div>
    ${data.objects.filter((o) => o.aktiv !== false && o.startdatum && o.startdatum > today()).length ? `<h3 class="section">Noch nicht gestartet</h3>
      ${data.objects.filter((o) => o.aktiv !== false && o.startdatum && o.startdatum > today()).sort((a, b) => a.startdatum.localeCompare(b.startdatum)).map((o) => `<a class="card link" href="#/objekt/${o.id}">
        <div class="row between"><b>🏢 ${esc(objLabel(o))}</b><span class="badge soft">ab ${fmtDate(o.startdatum)}</span></div>
        <div class="muted small">${esc(kundeName(data.kmap, o.kundeId))}</div></a>`).join('')}` : ''}
    ${weeks.map((w) => `<h3 class="section">${weekTitle(w.monday)}</h3>${w.items.map((p) => planCard(p, data)).join('')}`).join('')
      || '<div class="empty mt">Keine anstehenden Termine.<br><span class="small">Tipp: Beim Haus unter „Plan“ alle Termine auf einmal eintragen.</span></div>'}
    ${done.length ? `<details class="mt"><summary>Erledigte Termine</summary>
      ${done.map((a) => `<a class="card link" href="${a.visitId ? `#/einsatz/${a.visitId}` : `#/termin/${a.id}`}">
        <b>🏢 ${esc(objLabel(data.omap[a.objektId]))}</b>
        <div class="muted small">${fmtDateLong(a.datum)} ✓</div></a>`).join('')}
    </details>` : ''}
  `, { tab: 'termine', back: false });
});

route('/bestaetigen', async () => {
  const data = await loadAll();
  const morgen = addDays(today(), 1);
  const items = planning(data).filter((p) => p.datum === morgen && p.objektId).sort((a, b) => (a.uhrzeit || '99').localeCompare(b.uhrzeit || '99'));
  render('Bestätigungen', `
    <p class="muted small">Schick deinen Auftraggebern eine kurze Nachricht für morgen. Eine Antwort kommt nicht automatisch in die App – sie kommt per WhatsApp oder Mail zurück.</p>
    <h3 class="section">Morgen, ${fmtDateLong(morgen)}</h3>
    ${items.map((p, i) => {
      const o = data.omap[p.objektId];
      return `<div class="card">
        <div class="row between"><b>🏢 ${esc(objLabel(o))}</b><span class="muted">${p.uhrzeit ? `${esc(p.uhrzeit)} Uhr` : ''}</span></div>
        <div class="muted small">${esc(kundeName(data.kmap, o?.kundeId))}</div>
        <button class="btn small mt" type="button" data-bestaetigen="${i}">📨 Bestätigung senden</button>
      </div>`;
    }).join('') || '<div class="empty">Morgen ist nichts geplant.</div>'}
  `, { tab: '', back: true });
  document.querySelectorAll('[data-bestaetigen]').forEach((btn) => btn.addEventListener('click', () => {
    const p = items[Number(btn.dataset.bestaetigen)];
    const o = data.omap[p.objektId];
    const k = data.kmap[o?.kundeId];
    const text = `Guten Tag${k?.ansprechpartner ? ` ${k.ansprechpartner}` : ''},\n\nich bestätige Ihnen den Termin morgen, ${WEEKDAYS[parseISO(morgen).getDay()]}, den ${fmtDate(morgen)}${p.uhrzeit ? ` um ${p.uhrzeit} Uhr` : ''} für die Reinigung von ${objLabel(o)}.\n\nBitte geben Sie kurz Bescheid, falls etwas dazwischenkommt.\n\nViele Grüße\n${S.inhaber}\n${S.firma}`;
    shareText(text, 'Terminbestätigung');
  }));
});

route('/termin/neu', (_, q) => appointmentForm(null, q));
route('/termin/:id', async ({ id }) => appointmentForm(await DB.get('appointments', id), {}));

async function appointmentForm(a, q) {
  const [allObjects, customers, visits] = await Promise.all([DB.all('objects'), DB.all('customers'), DB.all('visits')]);
  const objects = allObjects.filter((o) => o.aktiv !== false || o.id === a?.objektId).sort((x, y) => objLabel(x).localeCompare(objLabel(y), 'de'));
  if (!objects.length && !q.typ) return noObjects();
  const isNew = !a;
  const omap = Object.fromEntries(objects.map((o) => [o.id, o]));
  const kmap = Object.fromEntries(customers.map((c) => [c.id, c]));
  if (!a) {
    const o = omap[q.objekt];
    const typ = q.typ || 'reinigung';
    const datum = q.datum || (o ? snapWeekday(nextPlanStart(o, visits), o.wochentag) : addDays(today(), 1));
    a = { objektId: q.objekt || '', typ, ort: '', dauer: 0, fahrzeit: 20, datum, uhrzeit: o?.uhrzeit || '', aufgaben: typ === 'reinigung' ? dueTasks(o, visits, datum) : [], notiz: '', erledigt: false };
  }
  a.typ ||= 'reinigung';
  const tasks = a.aufgaben.map((text) => ({ text }));
  const typKnoepfe = Object.entries(TERMIN_TYPEN).map(([k, t]) => `<label class="typ-knopf ${a.typ === k ? 'on' : ''}"><input type="radio" name="typ" value="${k}" ${a.typ === k ? 'checked' : ''} hidden><span>${t.icon}</span>${esc(t.label)}</label>`).join('');
  const schnellTage = [[0, 'Heute'], [1, 'Morgen'], [2, 'Übermorgen'], [7, '+1 Woche']];

  render(isNew ? 'Termin planen' : 'Termin', `
    <form id="f" class="form stufen">
      ${abschnitt(1, 'Was & wo', `
      <div class="typ-knoepfe" id="typen">${typKnoepfe}</div>
      <div id="objBox">${objectSelect(objects, kmap, a.objektId, 'Haus <span class="muted small">(optional bei Gespräch im Büro)</span>').replace(' required', '')}</div>
      <label id="ortField">Ort <span class="muted small">(z. B. Kundenbüro, Adresse)</span><input name="ort" value="${esc(a.ort)}" placeholder="z. B. Büro Schmidt, Hauptstraße 1"></label>`)}
      ${abschnitt(2, 'Wann?', `
      <div class="dauer-chips tag-schnell" id="tage">${schnellTage.map(([n, l]) => `<button type="button" data-tag="${addDays(today(), n)}">${l}</button>`).join('')}</div>
      <div class="grid2">
        <label>Datum *<input type="date" name="datum" required value="${esc(a.datum)}"></label>
        <label>Uhrzeit<input type="time" name="uhrzeit" value="${esc(a.uhrzeit)}"></label>
      </div>
      <div class="grid2">
        <label>Dauer (Min.)<input type="number" name="dauer" min="0" step="5" inputmode="numeric" value="${esc(a.dauer || '')}" placeholder="auto"></label>
        <label>Fahrzeit (Min.)<input type="number" name="fahrzeit" min="0" step="5" inputmode="numeric" value="${esc(a.fahrzeit ?? 20)}"></label>
      </div>
      <p class="muted small" id="dauerHint"></p>`)}
      ${abschnitt(3, 'Aufgaben & Notiz', `
      <div id="reinigungBox">
      <div class="label">Was ist zu tun?</div>
      <ul class="tasks" id="tasks"></ul></div>
      <label>Notiz<textarea name="notiz" rows="2">${esc(a.notiz)}</textarea></label>`)}
      ${isNew ? '' : abschnitt(4, 'Aktionen', `
        ${a.erledigt ? '' : `<a class="info-zeile" href="#/einsatz/neu?objekt=${a.objektId}&termin=${a.id}"><span class="liste-av c-gruen">${icon('check')}</span><span class="grow"><b>Erledigt</b><small>Einsatz erfassen</small></span><span class="muted">›</span></a>`}
        <button class="info-zeile knopf-zeile" type="button" id="ics"><span class="liste-av c-blau">${icon('calendar')}</span><span class="grow"><b>In Handy-Kalender</b><small>als Kalendereintrag speichern</small></span></button>
        <button class="info-zeile knopf-zeile" type="button" id="absage"><span class="liste-av c-gold">${icon('message')}</span><span class="grow"><b>Absage vorbereiten</b><small>Nachricht an den Auftraggeber</small></span></button>
        <button class="info-zeile knopf-zeile" type="button" id="del"><span class="liste-av c-rot">${icon('trash')}</span><span class="grow"><b class="danger-text">Termin löschen</b></span></button>`)}
      ${speicherLeiste('terminInfo', '<button class="btn" type="submit">Speichern</button>')}
    </form>
  `);
  const f = $('#f');
  const editor = taskEditor($('#tasks'), tasks, false);
  const syncType = () => {
    const reinig = f.typ.value === 'reinigung';
    $('#reinigungBox').hidden = !reinig;
    const def = TERMIN_TYPEN[f.typ.value];
    $('#dauerHint').textContent = reinig
      ? 'Dauer wird automatisch aus deinen letzten Einsätzen im Haus geschätzt.'
      : `Standard: ${def.dauer} Min. – leer lassen für diesen Wert.`;
  };
  const terminInfo = () => {
    const d = f.datum.value;
    const t = TERMIN_TYPEN[f.typ.value] || TERMIN_TYPEN.reinigung;
    const o = omap[f.objektId.value];
    $('#terminInfo').innerHTML = `<b>${d ? esc(whenLabel(d)) : 'Datum fehlt'}${f.uhrzeit.value ? ` · ${esc(f.uhrzeit.value)}` : ''}</b><small>${t.icon} ${esc(t.label)}${o ? ` · ${esc(objLabel(o))}` : f.ort.value ? ` · ${esc(f.ort.value)}` : ''}</small>`;
    $('#tage').querySelectorAll('[data-tag]').forEach((x) => x.classList.toggle('on', x.dataset.tag === d));
    $('#typen').querySelectorAll('.typ-knopf').forEach((x) => x.classList.toggle('on', x.querySelector('input').checked));
  };
  $('#tage').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tag]');
    if (!b) return;
    f.datum.value = b.dataset.tag;
    vibrate(8);
    terminInfo();
  });
  $('#typen').addEventListener('change', syncType);
  f.addEventListener('input', terminInfo);
  f.addEventListener('change', terminInfo);
  syncType();
  terminInfo();
  f.objektId.addEventListener('change', () => {
    const o = omap[f.objektId.value];
    if (o?.uhrzeit && !f.uhrzeit.value) f.uhrzeit.value = o.uhrzeit;
    if (f.typ.value === 'reinigung') editor.set(dueTasks(o, visits, f.datum.value || today()).map((text) => ({ text })));
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(f);
    const typ = fd.get('typ');
    const objektId = fd.get('objektId');
    if (typ === 'reinigung' && !objektId) return hinweis('Für eine Reinigung bitte ein Haus wählen.');
    if (!objektId && !fd.get('ort').trim()) return hinweis('Bitte einen Ort eintragen, z. B. das Kundenbüro.');
    Object.assign(a, {
      typ,
      objektId,
      kundeId: omap[objektId]?.kundeId || '',
      ort: fd.get('ort').trim(),
      datum: fd.get('datum'),
      uhrzeit: fd.get('uhrzeit'),
      dauer: Number(fd.get('dauer')) || 0,
      fahrzeit: Number(fd.get('fahrzeit')) || 0,
      aufgaben: typ === 'reinigung' ? tasks.map((t) => t.text) : [],
      notiz: fd.get('notiz').trim(),
      // Nur wenn du die Fahrzeit selbst geändert hast, gilt sie statt der echten Route
      fahrzeitManuell: Number(fd.get('fahrzeit')) !== 20 && fd.get('fahrzeit') !== '',
    });
    await DB.put('appointments', a);
    toast('✓ Termin gespeichert');
    scheduleNotifications(true);
    go('#/termine', true);
  });
  $('#ics')?.addEventListener('click', () => downloadIcs(a, omap[a.objektId]));
  $('#absage')?.addEventListener('click', () => {
    const k = kmap[a.kundeId];
    const text = `Guten Tag${k?.ansprechpartner ? ` ${k.ansprechpartner}` : ''},\n\nleider muss ich unseren Termin am ${fmtDateLong(a.datum)}${a.uhrzeit ? ` um ${a.uhrzeit} Uhr` : ''} für ${objLabel(omap[a.objektId])} absagen. Ich melde mich zeitnah mit einem neuen Termin.\n\nEntschuldigen Sie die Umstände.\n\nViele Grüße\n${S.inhaber}\n${S.firma}`;
    shareText(text, 'Terminabsage');
  });
  $('#del')?.addEventListener('click', async () => {
    if (!await frage('Termin löschen?')) return;
    await inPapierkorb({ titel: 'Termin', unter: `${fmtDate(a.datum)}${a.objektId ? ` · ${objLabel(omap[a.objektId])}` : ''}`, eintraege: [{ store: 'appointments', item: a }] });
    go('#/termine', true);
  });
}

function downloadIcs(a, o) {
  const icsEsc = (s) => String(s || '').replace(/[\\;,]/g, (m) => '\\' + m).replace(/\n/g, '\\n');
  const d = a.datum.replace(/-/g, '');
  let dt;
  if (a.uhrzeit) {
    const [h, m] = a.uhrzeit.split(':').map(Number);
    const end = parseISO(a.datum);
    end.setHours(h + 2, m);
    dt = `DTSTART:${d}T${a.uhrzeit.replace(':', '')}00\r\nDTEND:${isoDate(end).replace(/-/g, '')}T${pad(end.getHours())}${pad(end.getMinutes())}00`;
  } else {
    dt = `DTSTART;VALUE=DATE:${d}\r\nDTEND;VALUE=DATE:${addDays(a.datum, 1).replace(/-/g, '')}`;
  }
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PURE TOTH//DE', 'BEGIN:VEVENT',
    `UID:${a.id}@toths-reinigung`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
    dt,
    `SUMMARY:${icsEsc(isReinigung(a) ? 'Reinigung ' + objLabel(o) : `${terminTyp(a).label}${a.ort ? ` – ${a.ort}` : o ? ` – ${objLabel(o)}` : ''}`)}`,
    `LOCATION:${icsEsc(o ? objAddress(o) : a.ort || '')}`,
    `DESCRIPTION:${icsEsc([...(a.aufgaben || []), a.notiz].filter(Boolean).join('\n'))}`,
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  saveFile(new Blob([ics], { type: 'text/calendar' }), `termin-${a.datum}.ics`);
}

/* ---------- Einsätze ---------- */
route('/einsaetze', async (_, q) => {
  const data = await loadAll();
  const filter = q.filter || 'alle';
  const visits = data.visits
    .filter((v) => filter !== 'offen' || einsatzOffen(data, v))
    .sort((a, b) => b.datum.localeCompare(a.datum));
  const monat = today().slice(0, 7);
  const imMonat = data.visits.filter((v) => v.datum.startsWith(monat));
  const offenAnz = data.visits.filter((v) => einsatzOffen(data, v)).length;
  render('Einsätze', `
    ${data.visits.length ? `<div class="card haus-stats">
      <div><small>${esc(monthLabel(monat).split(' ')[0])}</small><b>${imMonat.length}</b></div>
      <div><small>Stunden</small><b>${fmtNum(Math.round(imMonat.reduce((s, v) => s + num(v.stunden), 0) * 10) / 10)}</b></div>
      <div class="${offenAnz ? 'rot' : ''}"><small>Offen</small><b>${offenAnz}</b></div>
    </div>` : ''}
    <a class="btn block mt" href="#/einsatz/neu">+ Einsatz erfassen</a>
    <div class="seg mt">
      <a href="#/einsaetze" class="${filter === 'alle' ? 'active' : ''}">Alle</a>
      <a href="#/einsaetze?filter=offen" class="${filter === 'offen' ? 'active' : ''}">Nicht abgerechnet</a>
    </div>
    <div class="mt">${(() => {
      const monate = [];
      for (const v of visits.slice(0, 150)) {
        const m = v.datum.slice(0, 7);
        let g = monate.find((x) => x.m === m);
        if (!g) monate.push(g = { m, list: [] });
        g.list.push(v);
      }
      return monate.map((g) => `<h3 class="section monat-kopf">${esc(monthLabel(g.m))}<span>${g.list.length} · ${fmtNum(Math.round(g.list.reduce((s, v) => s + num(v.stunden), 0) * 10) / 10)} Std.</span></h3>${g.list.map((v) => visitCard(v, data)).join('')}`).join('');
    })() || '<div class="empty">Noch keine Einsätze.<br><span class="small">Nach jeder Reinigung erfasst du den Einsatz hier oder direkt aus dem Haus.</span><br><a class="btn small mt" href="#/einsatz/neu">+ Einsatz erfassen</a></div>'}</div>
  `);
});

route('/einsatz/neu', (_, q) => visitForm(null, q));
route('/einsatz/:id/bearbeiten', async ({ id }) => visitForm(await DB.get('visits', id), {}));

// Offene Reinigungstermine, die zu einem Einsatz ohne Termin passen: der vom selben Tag, sonst alle überfälligen,
// sonst der nächste, wenn die Reinigung nur etwas vorgezogen wurde
function passendeTermine(termine, datum, intervall) {
  const offen = termine.filter((a) => !a.erledigt && (a.typ || 'reinigung') === 'reinigung').sort((a, b) => a.datum.localeCompare(b.datum));
  const bisher = offen.filter((a) => a.datum <= datum);
  if (bisher.length) return bisher;
  const spielraum = Math.max(1, Math.min(7, Math.floor((intervall || 0) / 2)));
  return offen.filter((a) => daysBetween(datum, a.datum) <= spielraum).slice(0, 1);
}

async function visitForm(v, q) {
  const [allObjects, customers, allVisits] = await Promise.all([DB.all('objects'), DB.all('customers'), DB.all('visits')]);
  const objects = allObjects.filter((o) => o.aktiv !== false || o.id === v?.objektId).sort((x, y) => objLabel(x).localeCompare(objLabel(y), 'de'));
  if (!objects.length) return noObjects();
  const omap = Object.fromEntries(objects.map((o) => [o.id, o]));
  const kmap = Object.fromEntries(customers.map((c) => [c.id, c]));
  const isNew = !v;
  const termin = q.termin ? await DB.get('appointments', q.termin) : null;
  if (isNew) {
    const objektId = q.objekt || termin?.objektId || '';
    const datum = q.datum || today();
    const vorlage = termin?.aufgaben || dueTasks(omap[objektId], allVisits, datum);
    v = {
      id: DB.uid(), objektId, datum, von: q.von || termin?.uhrzeit || '', bis: q.bis || '',
      stunden: q.von && q.bis ? hoursBetween(q.von, q.bis) : '',
      aufgaben: vorlage.map((text) => ({ text, erledigt: true })), extras: [], notiz: '', rechnungId: null,
      // Beginn per QR-Code am Haus bestätigt
      qrCheckin: q.qr === '1',
    };
  }
  const tasks = v.aufgaben.map((t) => ({ ...t }));
  const extras = (v.extras || []).map((x) => ({ ...x }));
  // Letzter Einsatz im selben Haus (für „Wie beim letzten Mal“)
  const lastOfObjekt = isNew && v.objektId ? allVisits.filter((x) => x.objektId === v.objektId).sort((a, b) => b.datum.localeCompare(a.datum))[0] : null;
  const existing = isNew ? [] : await DB.by('photos', 'visitId', v.id);
  const pending = [];

  const qualiAnz = (v.qualitaet || []).filter((x) => x.ok).length;
  render(isNew ? 'Einsatz erfassen' : 'Einsatz bearbeiten', `
    <form id="f" class="form stufen">
      ${abschnitt(1, 'Wann & wo', `
      ${objectSelect(objects, kmap, v.objektId)}
      <label>Datum *<input type="date" name="datum" required value="${esc(v.datum)}"></label>
      <div class="grid3">
        <label>Von<input type="time" name="von" value="${esc(v.von)}"></label>
        <label>Bis<input type="time" name="bis" value="${esc(v.bis)}"></label>
        <label>Stunden<input type="number" name="stunden" step="0.25" min="0" inputmode="decimal" value="${esc(v.stunden)}"></label>
      </div>
      <div class="dauer-chips" id="dauer">${[1, 1.5, 2, 2.5, 3].map((h) => `<button type="button" data-h="${h}">${fmtNum(h)} h</button>`).join('')}</div>
      ${q.von && q.bis ? `<div class="card ok-note small">⏱️ Zeit aus der Stoppuhr übernommen: ${esc(q.von)}–${esc(q.bis)} Uhr</div>` : ''}
      ${isNew && lastOfObjekt ? `<button type="button" class="btn ghost block" id="sameAsLast">🔁 Wie beim letzten Mal (${fmtDateLong(lastOfObjekt.datum)})</button>` : ''}`)}
      ${abschnitt(2, 'Was wurde gemacht?', `
      <ul class="tasks" id="tasks"></ul>
      <details class="grp form-grp" ${qualiAnz ? 'open' : ''}><summary>${icon('checkSquare')}<span class="grow">Qualitätscheck</span><small id="qualiZahl">${qualiAnz} von ${QUALITAET_PUNKTE.length}</small></summary>
        <div class="form" id="quali">${QUALITAET_PUNKTE.map((text, i) => `<label class="check"><input type="checkbox" data-q="${i}" ${(v.qualitaet || []).some((q) => q.text === text && q.ok) ? 'checked' : ''}> ${esc(text)}</label>`).join('')}</div>
      </details>
      <details class="grp form-grp" ${extras.length ? 'open' : ''}><summary>${icon('plus')}<span class="grow">Zusatzleistungen</span><small id="extraZahl">${extras.length ? `${extras.length} gewählt` : 'extra berechnet'}</small></summary>
        <ul class="tasks extras" id="extras"></ul>
      </details>`)}
      ${abschnitt(3, 'Fotos & Notiz', `
      <p class="small" id="fotoHint"></p>
      <div id="photos"></div>
      <label>Notiz <span class="muted small">🎤 Diktieren: Mikrofon-Taste der Tastatur</span><textarea name="notiz" rows="3" placeholder="z. B. Besonderheiten, Verschmutzungen, Material verbraucht…">${esc(v.notiz)}</textarea></label>
      ${v.rechnungId ? '<p class="muted small">Dieser Einsatz ist bereits abgerechnet.</p>' : ''}`)}
      ${speicherLeiste('einsatzInfo', '<button class="btn" type="submit" id="save">Speichern</button>')}
    </form>
  `);

  const editor = taskEditor($('#tasks'), tasks, true);
  const extrasCtl = extrasEditor($('#extras'), extras);
  $('#sameAsLast')?.addEventListener('click', () => {
    const f = $('#f');
    f.von.value = lastOfObjekt.von || '';
    f.bis.value = lastOfObjekt.bis || '';
    f.stunden.value = lastOfObjekt.stunden || '';
    editor.set((lastOfObjekt.aufgaben || []).map((t) => ({ text: t.text, erledigt: true })));
    extrasCtl.set(lastOfObjekt.extras || []);
    f.notiz.value = '';
    vibrate(10);
    toast('✓ Vom letzten Einsatz übernommen – bitte prüfen');
    $('#sameAsLast').remove();
  });
  photoEditor($('#photos'), existing, pending, undefined, { stempel: true });
  // Fotopflicht: zeigt, wie viele Nachher-Fotos noch fehlen
  const fotoPflicht = () => omap[$('#f').objektId.value]?.fotoPflicht || 0;
  const nachherCount = () => [...existing, ...pending].filter((p) => p.typ === 'nachher').length;
  const updateFotoHint = () => {
    const n = fotoPflicht();
    const hint = $('#fotoHint');
    if (!n) { hint.textContent = ''; return; }
    const have = nachherCount();
    hint.innerHTML = have >= n
      ? `<span class="ok-text">✓ Fotopflicht erfüllt (${have} von ${n} Nachher-Fotos)</span>`
      : `<span class="danger-text">📷 Pflicht: noch ${n - have} von ${n} Nachher-Fotos fehlen</span>`;
  };
  new MutationObserver(updateFotoHint).observe($('#photos'), { childList: true, subtree: true });
  $('#f').objektId.addEventListener('change', updateFotoHint);
  updateFotoHint();

  const f = $('#f');
  f.objektId.addEventListener('change', () => {
    if (!termin) editor.set(dueTasks(omap[f.objektId.value], allVisits, f.datum.value || today()).map((text) => ({ text, erledigt: true })));
  });
  const calcHours = () => { if (f.von.value && f.bis.value) f.stunden.value = hoursBetween(f.von.value, f.bis.value); };
  f.von.addEventListener('change', calcHours);
  f.bis.addEventListener('change', calcHours);
  // Dauer per Tipp: setzt die Stunden und – wenn „Von“ da ist – auch „Bis“
  $('#dauer').addEventListener('click', (e) => {
    const b = e.target.closest('[data-h]');
    if (!b) return;
    const h = Number(b.dataset.h);
    f.stunden.value = h;
    if (f.von.value) { const [hh, mm] = f.von.value.split(':').map(Number); const t = hh * 60 + mm + Math.round(h * 60); f.bis.value = `${pad(Math.floor(t / 60) % 24)}:${pad(t % 60)}`; }
    vibrate(8);
    info();
  });
  // Zusammenfassung in der Speichern-Leiste
  const info = () => {
    const h = num(f.stunden.value);
    const erledigt = tasks.filter((t) => t.erledigt).length;
    const fotos = existing.length + pending.length;
    $('#einsatzInfo').innerHTML = `<b>${h ? `${fmtNum(h)} Std.` : 'Zeit fehlt'}</b><small>${erledigt} ${erledigt === 1 ? 'Aufgabe' : 'Aufgaben'}${fotos ? ` · ${fotos} ${fotos === 1 ? 'Foto' : 'Fotos'}` : ''}</small>`;
    $('#dauer').querySelectorAll('[data-h]').forEach((x) => x.classList.toggle('on', Number(x.dataset.h) === h));
    const qn = f.querySelectorAll('[data-q]:checked').length;
    $('#qualiZahl').textContent = `${qn} von ${QUALITAET_PUNKTE.length}`;
    const xn = extras.filter((x) => num(x.menge) > 0).length;
    $('#extraZahl').textContent = xn ? `${xn} gewählt` : 'extra berechnet';
  };
  f.addEventListener('input', info);
  f.addEventListener('change', info);
  f.addEventListener('click', () => setTimeout(info, 0));
  new MutationObserver(info).observe($('#photos'), { childList: true, subtree: true });
  info();

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#save').disabled = true;
    const fd = new FormData(f);
    const o = omap[fd.get('objektId')];
    if (o?.fotoPflicht && nachherCount() < o.fotoPflicht) {
      $('#save').disabled = false;
      return hinweis(`Für ${objLabel(o)} sind ${o.fotoPflicht} Nachher-Fotos Pflicht – du hast ${nachherCount()}. Bitte ergänzen.`);
    }
    Object.assign(v, {
      objektId: o.id,
      kundeId: o.kundeId,
      datum: fd.get('datum'),
      von: fd.get('von'),
      bis: fd.get('bis'),
      stunden: num(fd.get('stunden')) || '',
      aufgaben: tasks,
      extras: extras.filter((x) => num(x.menge) > 0).map((x) => ({ ...x, menge: num(x.menge) })),
      notiz: fd.get('notiz').trim(),
      qualitaet: [...f.querySelectorAll('[data-q]')].map((c) => ({ text: QUALITAET_PUNKTE[c.dataset.q], ok: c.checked })),
    });
    await savePhotos(v.id, pending);
    v.fotoAnzahl = existing.length + pending.length;
    await DB.put('visits', v);

    if (termin && !termin.erledigt) {
      Object.assign(termin, { erledigt: true, visitId: v.id });
      await DB.put('appointments', termin);
    }
    // Einsatz ohne Termin erfasst (Plus-Knopf, QR-Code): Der passende offene Termin ist damit meist auch erledigt
    if (isNew && !termin) {
      const passend = passendeTermine(await DB.by('appointments', 'objektId', o.id), v.datum, o.intervallTage);
      if (passend.length && (passend.every((a) => a.datum === v.datum) || await frage(passend.length === 1 ? `Ist damit auch der Termin vom ${fmtDateLong(passend[0].datum)} erledigt?` : `Sind damit auch die ${passend.length} offenen Termine seit ${fmtDateLong(passend[0].datum)} erledigt?`, { ja: 'Ja, erledigt', nein: 'Nein, offen lassen', gefahr: false }))) {
        for (const a of passend) await DB.put('appointments', { ...a, erledigt: true, visitId: v.id });
      }
    }
    if (isNew && o.intervallTage > 0) {
      const openAppts = (await DB.by('appointments', 'objektId', o.id)).filter((a) => !a.erledigt);
      const nextDate = snapWeekday(addDays(v.datum, o.intervallTage), o.wochentag);
      const vorbei = o.kuendigung?.zum && nextDate > o.kuendigung.zum;
      if (!openAppts.length && !vorbei && await frage(`Nächste Reinigung in ${objLabel(o)} am ${fmtDateLong(nextDate)} als Termin eintragen?`)) {
        await DB.put('appointments', { kundeId: o.kundeId, objektId: o.id, datum: nextDate, uhrzeit: o.uhrzeit || v.von || '', aufgaben: dueTasks(o, await DB.all('visits'), nextDate), notiz: '', erledigt: false });
      }
    }
    if (isNew) await consumeMaterial('reinigung');
    vibrate(15);
    toast('✓ Einsatz gespeichert');
    go(`#/einsatz/${v.id}`, true);
  });
}

route('/einsatz/:id', async ({ id }) => {
  const v = await DB.get('visits', id);
  if (!v) return go('#/einsaetze', true);
  const [o, photos, inv] = await Promise.all([
    DB.get('objects', v.objektId),
    DB.by('photos', 'visitId', id),
    v.rechnungId ? DB.get('invoices', v.rechnungId) : null,
  ]);
  const aufg = v.aufgaben || [];
  const erledigt = aufg.filter((t) => t.erledigt).length;
  const qOk = (v.qualitaet || []).filter((x) => x.ok).length;
  const zusatz = (v.extras || []).reduce((s, x) => s + Math.round(num(x.menge) * (x.preis || 0)), 0);
  const k = o ? await DB.get('customers', o.kundeId) : null;
  render('Einsatz', `
    <div class="card einsatz-hero ${inv ? 'abgerechnet' : ''}">
      <div class="row between"><small>${esc(fmtDateLong(v.datum))}</small>
        ${inv ? `<a class="einsatz-status" href="#/rechnung/${inv.id}">${icon('checkCircle')} ${esc(inv.nummer)}</a>` : '<span class="einsatz-status offen">nicht abgerechnet</span>'}</div>
      <a class="einsatz-haus" href="#/objekt/${v.objektId}">${esc(objLabel(o))}</a>
      <span>${esc(k?.name || '')}</span>
      <div class="tour-zahlen">
        <div><small>Zeit</small><b>${v.von ? `${esc(v.von)}${v.bis ? `–${esc(v.bis)}` : ''}` : '–'}</b></div>
        <div><small>Stunden</small><b>${v.stunden ? fmtNum(v.stunden) : '–'}</b></div>
        <div><small>Fotos</small><b>${photos.length}</b></div>
      </div>
      ${v.qrCheckin ? `<div class="small einsatz-qr">${icon('qr')} Vor Ort per QR-Code bestätigt${v.von ? ` (Beginn ${esc(v.von)} Uhr)` : ''}</div>` : ''}
    </div>
    ${aufg.length ? `<div class="card">
      <div class="row between karten-kopf"><b>Aufgaben</b><span class="badge ${erledigt === aufg.length ? 'ok' : 'warn'}">${erledigt} von ${aufg.length}</span></div>
      <ul class="haken-liste">${aufg.map((t) => `<li class="${t.erledigt ? 'ok' : 'no'}"><span>${icon(t.erledigt ? 'check' : 'x')}</span>${esc(t.text)}</li>`).join('')}</ul>
    </div>` : ''}
    ${v.extras?.length ? `<div class="card">
      <div class="row between karten-kopf"><b>Zusatzleistungen</b><span class="badge">${money(zusatz)}</span></div>
      ${v.extras.map((x) => `<div class="info-zeile"><span class="liste-av c-gold">${icon('plus')}</span><span class="grow"><b>${esc(x.name)}</b><small>${fmtNum(x.menge)} ${esc(x.einheit)} à ${money(x.preis)}</small></span></div>`).join('')}
    </div>` : ''}
    ${v.notiz || v.qualitaet?.length ? `<div class="card">
      ${v.notiz ? `<div class="info-zeile"><span class="liste-av c-orange">${icon('fileEdit')}</span><span class="grow"><b>${nl2br(v.notiz)}</b><small>Notiz</small></span></div>` : ''}
      ${v.qualitaet?.length ? `<div class="info-zeile"><span class="liste-av c-lila">${icon('search')}</span><span class="grow"><b>Qualitätscheck: ${qOk} von ${v.qualitaet.length} geprüft</b><small>${v.qualitaet.some((q) => !q.ok) ? `nicht geprüft: ${esc(v.qualitaet.filter((q) => !q.ok).map((q) => q.text).join(', '))}` : 'alles geprüft'}</small></span></div>` : ''}
    </div>` : ''}
    ${photos.length ? `<div class="card">${gallery(photos.filter((p) => p.typ === 'vorher'), 'Vorher')}${gallery(photos.filter((p) => p.typ === 'nachher'), 'Nachher')}</div>` : ''}
    <div class="qa kunde-qa">
      <a href="#/einsatz/${id}/bearbeiten"><span>${icon('edit')}</span>Bearbeiten</a>
      ${photos.length && (NATIVE || navigator.canShare) ? `<button type="button" id="share"><span>${icon('share')}</span>Fotos teilen</button>` : `<a href="#/objekt/${v.objektId}"><span>${icon('building')}</span>Zum Haus</a>`}
      <a href="#/mangel/neu?objekt=${v.objektId}"><span>⚠️</span>Mangel</a>
    </div>
    ${v.rechnungId ? '' : `<div class="card">
      <a class="info-zeile" href="#/rechnung/neu?kunde=${v.kundeId}&monat=${v.datum.slice(0, 7)}"><span class="liste-av c-gruen">${icon('receipt')}</span><span class="grow"><b>Mit der Rechnung für ${esc(monthLabel(v.datum.slice(0, 7)))}</b><small>zusammen mit dem ganzen Monat</small></span><span class="muted">›</span></a>
      <a class="info-zeile" href="#/rechnung/neu?kunde=${v.kundeId}&monat=${v.datum.slice(0, 7)}&einsatz=${id}"><span class="liste-av c-blau">${icon('file')}</span><span class="grow"><b>Eigene Rechnung</b><small>nur für diesen Einsatz</small></span><span class="muted">›</span></a>
      <button class="info-zeile knopf-zeile" type="button" id="del"><span class="liste-av c-rot">${icon('trash')}</span><span class="grow"><b class="danger-text">Einsatz löschen</b><small>inklusive Fotos</small></span></button>
    </div>`}
  `);
  onView('click', (e) => { const img = e.target.closest('[data-view]'); if (img) lightbox(img.src); });
  $('#share')?.addEventListener('click', async () => {
    if (!(await shareFiles(photoFiles(photos, v.datum), `Reinigung ${objLabel(o)} ${fmtDate(v.datum)}`))) toast('Teilen wird auf diesem Gerät nicht unterstützt');
  });
  $('#del')?.addEventListener('click', async () => {
    if (!await frage('Einsatz inkl. Fotos löschen?')) return;
    await inPapierkorb({ titel: 'Einsatz', unter: `${fmtDate(v.datum)} · ${objLabel(o)}`, eintraege: [{ store: 'visits', item: v }], fotos: await fotoIds(v.id), wieder: await termineLoesen(v) });
    go('#/einsaetze', true);
  });
});

// Der Termin zum gelöschten Einsatz ist wieder offen. Gibt zurück, was beim Wiederherstellen zu verknüpfen ist.
async function termineLoesen(v) {
  const wieder = [];
  for (const a of await DB.by('appointments', 'objektId', v.objektId)) {
    if (a.visitId === v.id) { wieder.push({ store: 'appointments', id: a.id, felder: { erledigt: true, visitId: v.id } }); a.erledigt = false; delete a.visitId; await DB.put('appointments', a); }
  }
  return wieder;
}
