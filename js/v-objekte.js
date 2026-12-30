'use strict';

/* ---------- Häuser ---------- */
route('/objekte', async (_, q) => {
  const data = await loadAll();
  const plan = planning(data);
  const t = today();
  const naechste = (o) => plan.find((p) => p.objektId === o.id);
  const aktiv = data.objects.filter((o) => o.aktiv !== false);
  const imMonat = aktiv.filter(isMonthly).reduce((s, o) => s + (o.monatspauschale || 0), 0);
  const faelligAnz = aktiv.filter((o) => { const n = naechste(o); return n && n.datum <= t; }).length;
  let filter = q.filter || 'alle';
  const kurz = (dt) => { const d = daysBetween(t, dt); return d < 0 ? 'überfällig' : d === 0 ? 'heute' : d === 1 ? 'morgen' : d < 7 ? new Date(`${dt}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'long' }) : fmtDate(dt).slice(0, 6); };
  const list = (search) => data.objects
    .filter((o) => !search || [objLabel(o), o.strasse, o.plzOrt, kundeName(data.kmap, o.kundeId)].join(' ').toLowerCase().includes(search.toLowerCase()))
    .filter((o) => filter === 'alle' ? true : filter === 'pausiert' ? o.aktiv === false : filter === 'faellig' ? o.aktiv !== false && naechste(o)?.datum <= t : true)
    .sort((a, b) => (a.aktiv === false) - (b.aktiv === false) || (naechste(a)?.datum || '9').localeCompare(naechste(b)?.datum || '9') || objLabel(a).localeCompare(objLabel(b)))
    .map((o) => {
      const n = naechste(o);
      const mg = data.maengel.filter((m) => m.objektId === o.id && m.status !== 'erledigt').length;
      const w = effectiveWage(o, data.visits);
      const st = o.aktiv === false ? 'pausiert' : !n ? '' : n.datum < t ? 'ueber' : n.datum === t ? 'heute' : '';
      return `<a class="card link obj-card haus-card ${n && n.datum <= t ? 'faellig' : ''} ${o.aktiv === false ? 'inaktiv' : ''}" href="#/objekt/${o.id}">
        <span class="liste-av ${st === 'ueber' ? 'c-rot' : st === 'heute' ? 'c-orange' : ''}">${icon('building')}</span>
        <div class="grow">
        <div class="row between"><b>${esc(objLabel(o))}</b>
          ${o.aktiv === false ? '<span class="badge soft">pausiert</span>' : n ? `<span class="haus-wann ${st}">${esc(kurz(n.datum))}</span>` : ''}</div>
        <div class="muted small">${esc(kundeName(data.kmap, o.kundeId))} · ${esc(rhythmLabel(o))}</div>
        <div class="haus-chips">
          <span>${priceLabel(o)}</span>
          ${w && isMonthly(o) ? `<span class="${wageClass(w.wage)}">≈ ${money(w.wage)}/Std.</span>` : ''}
          ${mg ? `<span class="bad">⚠️ ${mg} ${mg === 1 ? 'Mangel' : 'Mängel'}</span>` : ''}
        </div>
        </div>
      </a>`;
    }).join('') || (data.objects.length ? '<div class="empty">Keine Häuser gefunden.</div>' : '<div class="empty">Noch kein Haus angelegt.<br><span class="small">Ein Haus gehört zu einem Auftraggeber und bekommt den Reinigungsplan.</span><br><a class="btn small mt" href="#/objekt/neu">+ Haus anlegen</a></div>');

  const pausiert = data.objects.length - aktiv.length;
  render('Häuser', `
    ${data.objects.length ? `<div class="card haus-stats">
      <div><small>Aktiv</small><b>${aktiv.length}</b></div>
      <div><small>Im Monat</small><b>${money(imMonat).replace(',00', '')}</b></div>
      <div class="${faelligAnz ? 'rot' : ''}"><small>Fällig</small><b>${faelligAnz}</b></div>
    </div>` : ''}
    <div class="row gap mt">
      <input type="search" id="search" placeholder="Häuser suchen…" value="${esc(q.q || '')}">
      <a class="btn" href="#/objekt/neu">+ Haus</a>
    </div>
    ${data.objects.length > 2 || pausiert ? `<div class="seg mt" id="hf">
      <a href="#" data-f="alle" class="${filter === 'alle' ? 'active' : ''}">Alle</a>
      <a href="#" data-f="faellig" class="${filter === 'faellig' ? 'active' : ''}">Fällig${faelligAnz ? ` (${faelligAnz})` : ''}</a>
      ${pausiert ? `<a href="#" data-f="pausiert" class="${filter === 'pausiert' ? 'active' : ''}">Pausiert</a>` : ''}
    </div>` : ''}
    <div id="list" class="mt">${list(q.q || '')}</div>
  `, { tab: 'objekte', back: false });
  $('#search').addEventListener('input', (e) => { $('#list').innerHTML = list(e.target.value); });
  $('#hf')?.addEventListener('click', (e) => {
    const a = e.target.closest('[data-f]');
    if (!a) return;
    e.preventDefault();
    filter = a.dataset.f;
    $('#hf').querySelectorAll('[data-f]').forEach((x) => x.classList.toggle('active', x === a));
    $('#list').innerHTML = list($('#search').value);
  });
});

route('/objekt/neu', async (_, q) => objectForm(null, q));
route('/objekt/:id/bearbeiten', async ({ id }) => objectForm(await DB.get('objects', id), {}));

async function objectForm(o, q) {
  const customers = (await DB.all('customers')).sort(byName);
  const isNew = !o;
  o = o || {
    kundeId: q.kunde || (customers.length === 1 ? customers[0].id : ''), name: '', strasse: '', plzOrt: '', etagen: 3, eingaenge: 1, aufzug: false,
    zugang: '', vorOrtName: '', vorOrtTelefon: '', intervallTage: 7, wochentag: '', uhrzeit: '',
    abrechnung: S.abrechnung, monatspauschale: S.monatspauschale, stundensatz: S.stundensatz,
    winterAbrechnung: 'keiner', winterPreis: 2500, notizen: '', aktiv: true,
    aufgaben: TASK_SUGGESTIONS.slice(0, 6).map(([text, alleTage]) => ({ text, alleTage })).concat([{ text: 'Kellergänge fegen & wischen', alleTage: 28 }, { text: 'Treppenhausfenster putzen', alleTage: 91 }]),
  };
  const oldTasks = taskList(o);
  const tasks = oldTasks.map((t) => ({ ...t }));

  render(isNew ? 'Neues Haus' : 'Haus bearbeiten', `
    <form id="f" class="form stufen">
      ${abschnitt(1, 'Adresse & Auftraggeber', `
      ${customerSelect(customers, o.kundeId, { allowNew: true })}
      <label id="newCustomer" hidden>Name des neuen Auftraggebers<input name="neuerKunde" placeholder="z. B. Hausverwaltung Schmidt GmbH"></label>
      <label>Straße & Hausnr. *<input name="strasse" required value="${esc(o.strasse)}" placeholder="Musterstraße 5"></label>
      <label>Startdatum <span class="muted small">(optional: vorher wird nichts geplant)</span><input type="date" name="startdatum" value="${esc(o.startdatum || '')}"></label>
      <div class="grid2">
        <label>PLZ & Ort<input name="plzOrt" value="${esc(o.plzOrt)}"></label>
        <label>Kurzname (optional)<input name="name" value="${esc(o.name)}" placeholder="z. B. Haus A"></label>
      </div>`)}
      ${abschnitt(2, 'Gebäude & Zugang', `
      <div class="grid3">
        <label>Etagen<input name="etagen" type="number" min="0" inputmode="numeric" value="${esc(o.etagen)}"></label>
        <label>Eingänge<input name="eingaenge" type="number" min="1" inputmode="numeric" value="${esc(o.eingaenge)}"></label>
        <label class="check-col">Aufzug<input type="checkbox" name="aufzug" ${o.aufzug ? 'checked' : ''}></label>
      </div>
      <label>🔑 Zugang <span class="muted small">(Schlüssel, Türcode, Schlüsselbox)</span><input name="zugang" value="${esc(o.zugang)}"></label>
      <label>📷 Fotopflicht <span class="muted small">(Nachher-Fotos je Einsatz, z. B. 4 für eins pro Etage · 0 = aus)</span><input name="fotoPflicht" type="number" min="0" max="30" inputmode="numeric" value="${esc(o.fotoPflicht || 0)}"></label>
      <div class="grid2">
        <label>👤 Ansprechpartner vor Ort<input name="vorOrtName" value="${esc(o.vorOrtName)}" placeholder="z. B. Hausmeister"></label>
        <label>Telefon<input name="vorOrtTelefon" type="tel" value="${esc(o.vorOrtTelefon)}"></label>
      </div>`)}
      ${abschnitt(3, 'Abrechnung', `
      <div class="grid2">
        <label>Abrechnung
          <select name="abrechnung">
            <option value="monat" ${isMonthly(o) ? 'selected' : ''}>Monatspauschale</option>
            <option value="stunde" ${isMonthly(o) ? '' : 'selected'}>Nach Stunden</option>
          </select>
        </label>
        <label id="pauschaleField" ${isMonthly(o) ? '' : 'hidden'}>Monatspauschale (€)<input name="monatspauschale" type="number" step="0.01" min="0" inputmode="decimal" value="${centsInput(o.monatspauschale)}"></label>
      </div>
      <label>Stundensatz (€) <span class="muted small">(für Stunden- und Extra-Arbeiten)</span><input name="stundensatz" type="number" step="0.01" min="0" inputmode="decimal" value="${centsInput(o.stundensatz)}"></label>
      <div class="grid2">
        <label>❄️ Winterdienst
          <select name="winterAbrechnung">
            <option value="keiner" ${o.winterAbrechnung === 'keiner' ? 'selected' : ''}>kein Winterdienst</option>
            <option value="einsatz" ${o.winterAbrechnung === 'einsatz' ? 'selected' : ''}>pro Einsatz abrechnen</option>
            <option value="pauschal" ${o.winterAbrechnung === 'pauschal' ? 'selected' : ''}>in Pauschale enthalten</option>
          </select>
        </label>
        <label id="winterPreisField" ${o.winterAbrechnung === 'einsatz' ? '' : 'hidden'}>Preis je Einsatz (€)<input name="winterPreis" type="number" step="0.01" min="0" inputmode="decimal" value="${centsInput(o.winterPreis)}"></label>
      </div>`)}
      ${abschnitt(4, 'Reinigungsplan', `
      <div class="grid3">
        <label>Wie oft?
          <select name="intervallTage">
            ${[[0, 'kein fester Rhythmus'], [7, 'jede Woche'], [14, 'alle 2 Wochen'], [21, 'alle 3 Wochen'], [28, 'alle 4 Wochen']]
              .map(([v, l]) => `<option value="${v}" ${Number(o.intervallTage) === v ? 'selected' : ''}>${l}</option>`).join('')}
            ${[0, 7, 14, 21, 28].includes(Number(o.intervallTage)) ? '' : `<option value="${o.intervallTage}" selected>alle ${o.intervallTage} Tage</option>`}
          </select>
        </label>
        <label>Wochentag
          <select name="wochentag">
            <option value="">egal</option>
            ${[1, 2, 3, 4, 5, 6, 0].map((d) => `<option value="${d}" ${String(o.wochentag) === String(d) ? 'selected' : ''}>${WEEKDAYS[d]}</option>`).join('')}
          </select>
        </label>
        <label>Uhrzeit<input type="time" name="uhrzeit" value="${esc(o.uhrzeit || '')}"></label>
      </div>
      <div class="label">Aufgaben & wie oft</div>
      <ul class="tasks plan-tasks" id="planTasks"></ul>
      <div class="chips" id="suggest"></div>`)}
      ${abschnitt(5, 'Notizen & Status', `
      <label>Notizen<textarea name="notizen" rows="3" placeholder="Besonderheiten, Reinigungsmittel, Wasseranschluss…">${esc(o.notizen)}</textarea></label>
      <label class="check"><input type="checkbox" name="aktiv" ${o.aktiv !== false ? 'checked' : ''}> Haus wird aktuell betreut</label>
      ${isNew ? '' : '<button class="btn danger ghost block" type="button" id="del">Haus löschen</button>'}`)}
      ${speicherLeiste('hausInfo', '<button class="btn" type="submit">Speichern</button>')}
    </form>
  `);
  const f = $('#f');
  planTaskEditor($('#planTasks'), $('#suggest'), tasks);
  f.kundeId.addEventListener('change', () => { $('#newCustomer').hidden = f.kundeId.value !== '__neu'; });
  f.abrechnung.addEventListener('change', () => { $('#pauschaleField').hidden = f.abrechnung.value !== 'monat'; });
  f.winterAbrechnung.addEventListener('change', () => { $('#winterPreisField').hidden = f.winterAbrechnung.value !== 'einsatz'; });
  const hausInfo = () => {
    const monatlich = f.abrechnung.value === 'monat';
    const preis = monatlich ? `${money(Math.round(num(f.monatspauschale.value) * 100))}/Monat` : `${money(Math.round(num(f.stundensatz.value) * 100))}/Std.`;
    const rhythmus = f.intervallTage.selectedOptions[0]?.textContent || '';
    $('#hausInfo').innerHTML = `<b>${esc(f.strasse.value.trim() || 'Neues Haus')}</b><small>${esc(preis)} · ${esc(rhythmus)}</small>`;
  };
  f.addEventListener('input', hausInfo);
  f.addEventListener('change', hausInfo);
  hausInfo();

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(f);
    let kundeId = fd.get('kundeId');
    if (kundeId === '__neu') {
      const name = fd.get('neuerKunde').trim();
      if (!name) return hinweis('Bitte den Namen des neuen Auftraggebers eintragen.');
      kundeId = (await DB.put('customers', { name, ansprechpartner: '', strasse: '', plzOrt: '', telefon: '', email: '', privat: false, notizen: '' })).id;
    }
    // Preis von Hand geändert? Dann gilt er ab heute als neu (für die jährliche Erinnerung)
    if (!isNew && o.monatspauschale && toCents(fd.get('monatspauschale')) !== o.monatspauschale) o.preisSeit = today();
    Object.assign(o, {
      kundeId,
      name: fd.get('name').trim(),
      strasse: fd.get('strasse').trim(),
      plzOrt: fd.get('plzOrt').trim(),
      etagen: Number(fd.get('etagen')) || 0,
      eingaenge: Number(fd.get('eingaenge')) || 1,
      aufzug: fd.has('aufzug'),
      zugang: fd.get('zugang').trim(),
      fotoPflicht: Number(fd.get('fotoPflicht')) || 0,
      vorOrtName: fd.get('vorOrtName').trim(),
      vorOrtTelefon: fd.get('vorOrtTelefon').trim(),
      abrechnung: fd.get('abrechnung'), startdatum: fd.get('startdatum') || '',
      monatspauschale: toCents(fd.get('monatspauschale')),
      stundensatz: toCents(fd.get('stundensatz')),
      winterAbrechnung: fd.get('winterAbrechnung'),
      winterPreis: toCents(fd.get('winterPreis')),
      intervallTage: Number(fd.get('intervallTage')) || 0,
      wochentag: fd.get('wochentag'),
      uhrzeit: fd.get('uhrzeit'),
      aufgaben: tasks.filter((t) => t.text.trim()).map((t) => ({ text: t.text.trim(), alleTage: Number(t.alleTage) || 0 })),
      notizen: fd.get('notizen').trim(),
      aktiv: fd.has('aktiv'),
    });
    assignStarts(o, isNew ? [] : await DB.by('visits', 'objektId', o.id), oldTasks);
    await DB.put('objects', o);
    toast('✓ Haus gespeichert');
    go(`#/objekt/${o.id}`, true);
  });

  $('#del')?.addEventListener('click', async () => {
    const visits = await DB.by('visits', 'objektId', o.id);
    if (visits.some((v) => v.rechnungId)) return hinweis('Für dieses Haus gibt es abgerechnete Einsätze. Es kann nicht gelöscht werden – setze es stattdessen auf „nicht betreut“.');
    const nochDa = schluesselZahl((await DB.by('schluessel', 'objektId', o.id)).filter(beiDir));
    if (!await frage(`„${objLabel(o)}“ löschen?`, { text: `${nochDa ? `Du hast noch ${schluesselText(nochDa)} für dieses Haus.\n` : ''}${visits.length} Einsätze, Mängel, Winterdienst, Schlüssel, Zähler und alle Fotos kommen mit in den Papierkorb.`, gefahr: true, ja: 'Löschen' })) return;
    const eintraege = [{ store: 'objects', item: await DB.get('objects', o.id) }];
    for (const store of ['visits', 'appointments', 'maengel', 'winter', 'schluessel', 'zaehler']) {
      for (const item of await DB.by(store, 'objektId', o.id)) eintraege.push({ store, item });
    }
    await inPapierkorb({ titel: objLabel(o), unter: `Haus mit ${visits.length} Einsätzen`, eintraege, fotos: await fotoIds(...eintraege.map((e) => e.item.id)) });
    go('#/objekte', true);
  });
}

// „Alle Angaben“ bleibt so auf- oder zugeklappt, wie es zuletzt war (z. B. nach „Zurück“)
let hausDetailsOffen = false;
route('/objekt/:id', async ({ id }) => {
  const data = await loadAll();
  const o = data.omap[id];
  if (!o) return go('#/objekte', true);
  const k = data.kmap[o.kundeId];
  const plan = planning(data).filter((p) => p.objektId === id);
  const visits = data.visits.filter((v) => v.objektId === id).sort((a, b) => b.datum.localeCompare(a.datum));
  const maengel = data.maengel.filter((m) => m.objektId === id && m.status !== 'erledigt');
  const season = seasonOf(today());
  const winter = data.winter.filter((w) => w.objektId === id && seasonOf(w.datum) === season);
  const tl = taskList(o);
  const regular = tl.filter((t) => !(t.alleTage > 0)).map((t) => t.text);
  const periodic = tl.filter((t) => t.alleTage > 0);
  const w = effectiveWage(o, data.visits);
  const addr = objAddress(o);
  const facts = [o.etagen ? `${o.etagen} Etagen` : '', o.eingaenge > 1 ? `${o.eingaenge} Eingänge` : '', o.aufzug ? 'Aufzug' : '', o.startdatum && o.startdatum > today() ? `Start ${fmtDate(o.startdatum)}` : ''].filter(Boolean);

  const naechste = plan[0];
  const letzte = visits[0];
  const vertrag = fristInfo(o);
  const schluesselAlle = await DB.by('schluessel', 'objektId', id);
  const schluesselDa = schluesselZahl(schluesselAlle.filter(beiDir));
  const seit = letzte ? daysBetween(letzte.datum, today()) : null;
  const zeile = (ic, farbe, titel, unter, href = '', extern = false) => `<${href ? `a href="${href}"${extern ? ' target="_blank" rel="noopener"' : ''}` : 'div'} class="info-zeile"><span class="liste-av ${farbe}">${icon(ic)}</span><span class="grow"><b>${titel}</b><small>${unter}</small></span>${href ? '<span class="muted">›</span>' : ''}</${href ? 'a' : 'div'}>`;
  const vertragZeile = zeile('clipboard', vertrag.warnung ? 'c-rot' : 'c-blau', vertrag.titel, vertrag.unter, `#/objekt/${id}/fristen`);
  const laeuft = S.timer?.objektId === id;
  const termId = naechste?.type === 'termin' ? naechste.id : '';
  const heroWann = naechste ? (() => {
    const d = daysBetween(today(), naechste.datum);
    const tag = parseISO(naechste.datum).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long' });
    return d === 0 ? 'Heute' : d === 1 ? 'Morgen' : d < 0 ? `Überfällig seit ${-d} ${d === -1 ? 'Tag' : 'Tagen'}` : tag;
  })() : '';
  render(objLabel(o), `
    <div class="card haus-hero ${naechste && naechste.datum < today() ? 'ueber' : ''}">
      ${naechste ? `<small>Nächste Reinigung</small>
      <b>${esc(heroWann)}</b>
      <span>${naechste.datum >= addDays(today(), 2) ? '' : `${esc(fmtDateLong(naechste.datum))} · `}${naechste.uhrzeit ? `${esc(naechste.uhrzeit)} Uhr` : 'ohne feste Uhrzeit'}${naechste.type === 'termin' ? '' : ' · nach Rhythmus'}</span>
      <div class="haus-hero-knoepfe">
        ${laeuft ? '<a class="btn light" href="#/">⏱️ Läuft gerade</a>' : `<button class="btn light" type="button" data-start="${id}" data-termin="${termId}">▶️ Start</button>`}
        <a class="btn glass" href="#/einsatz/neu?objekt=${id}${termId ? `&termin=${termId}` : ''}">✓ Erledigt</a>
      </div>` : `<small>${o.aktiv === false ? 'Pausiert' : 'Nächste Reinigung'}</small><b>${o.aktiv === false ? 'Nicht betreut' : 'Nichts geplant'}</b>
      <span>${o.aktiv === false ? 'Dieses Haus wird gerade nicht gereinigt.' : 'Lege einen Rhythmus oder Termin fest.'}</span>
      ${o.aktiv === false ? '' : `<div class="haus-hero-knoepfe"><a class="btn light" href="#/objekt/${id}/plan">🗓️ Plan einrichten</a></div>`}`}
    </div>
    <div class="card haus-stats">
      <div><small>Zuletzt</small><b>${seit === null ? '–' : seit === 0 ? 'Heute' : `vor ${seit} T.`}</b></div>
      <div><small>${w && isMonthly(o) ? 'Pro Stunde' : 'Preis'}</small><b>${w && isMonthly(o) ? `≈ ${money(w.wage).replace(',00', '')}` : priceLabel(o)}</b></div>
      <div class="${maengel.length ? 'rot' : ''}"><small>Mängel</small><b>${maengel.length}</b></div>
    </div>
    <div class="qa qa-3">
      <a href="#/termin/neu?objekt=${id}"><span>${icon('calendar')}</span>Termin</a>
      <a href="#/einsatz/neu?objekt=${id}"><span>🧽</span>Einsatz</a>
      <a href="#/mangel/neu?objekt=${id}"><span>⚠️</span>Mangel</a>
      <a href="#/objekt/${id}/plan"><span>${icon('repeat')}</span>Plan</a>
      ${(o.vorOrtTelefon || k?.telefon) ? `<a href="tel:${esc((o.vorOrtTelefon || k.telefon).replace(/\s/g, ''))}"><span>📞</span>Anrufen</a>` : `<a href="#/objekt/${id}/bearbeiten"><span>📞</span>Nummer</a>`}
      <button type="button" id="qaMehr"><span>${icon('grid')}</span>Mehr</button>
    </div>
    <div class="qa qa-3" id="qaWeitere" hidden>
      <a href="#/winter/neu?objekt=${id}"><span>❄️</span>Winter</a>
      <a href="#/objekt/${id}/nachweis"><span>📄</span>Nachweis</a>
      <a href="#/objekt/${id}/vertrag"><span>📜</span>Vertrag</a>
      <a href="#/rechnung/neu?kunde=${o.kundeId}&objekt=${id}"><span>🧾</span>Rechnung</a>
      <a href="#/objekt/${id}/aushang"><span>📌</span>Aushang</a>
      <a href="#/objekt/${id}/qr"><span>${icon('qr')}</span>QR</a>
      <a href="#/objekt/${id}/zaehler"><span>${icon('gauge')}</span>Zähler</a>
    </div>
    ${addr || o.zugang || o.vorOrtName || o.vorOrtTelefon || o.notizen || vertrag.warnung ? `<div class="card obj-head">
      ${addr ? zeile('navigation', 'c-blau', esc(addr), 'Navigation starten', mapsUrl(addr), true) : ''}
      ${o.zugang ? zeile('key', 'c-gold', esc(o.zugang), 'Zugang') : ''}
      ${o.vorOrtName || o.vorOrtTelefon ? zeile('phone', 'c-gruen', esc(o.vorOrtName || 'Ansprechpartner'), o.vorOrtTelefon ? esc(o.vorOrtTelefon) : 'vor Ort', o.vorOrtTelefon ? `tel:${esc(o.vorOrtTelefon.replace(/\s/g, ''))}` : '') : ''}
      ${vertrag.warnung ? vertragZeile : ''}
      ${o.notizen ? zeile('fileEdit', 'c-lila', 'Notiz', nl2br(o.notizen)) : ''}
    </div>` : ''}
    <details class="card grp haus-details" id="hausDetails" ${hausDetailsOffen ? 'open' : ''}>
      <summary>${icon('clipboard')}<span class="grow"><b>Alle Angaben</b><small>Auftraggeber, Vertrag, Schlüssel, Aufgaben</small></span></summary>
      <div class="grp-body">
        ${zeile('users', 'c-lila', esc(k?.name || 'Auftraggeber fehlt'), k?.ansprechpartner ? esc(k.ansprechpartner) : 'Auftraggeber', `#/kunde/${o.kundeId}`)}
        ${zeile('key', 'c-orange', schluesselDa ? `${schluesselText(schluesselDa)} bei dir` : 'Schlüssel eintragen', schluesselDa ? 'Schlüssel und Protokoll' : 'Anzahl, Nummer und Ablageort', schluesselAlle.length ? `#/schluessel?objekt=${id}` : `#/schluessel/neu?objekt=${id}`)}
        ${vertrag.warnung ? '' : vertragZeile}
        <dl class="fakten">
          ${[['Rhythmus', esc(rhythmLabel(o))], ['Preis', priceLabel(o)],
            ['Arbeitszeit', w && isMonthly(o) ? `${fmtNum(Math.round(w.hoursPerMonth * 10) / 10)} Std. im Monat (letzte 90 Tage)` : ''],
            ['Gebäude', facts.join(' · ')], ['Winterdienst', o.winterAbrechnung && o.winterAbrechnung !== 'keiner' ? 'Ja' : ''],
            ['Jedes Mal', esc(regular.join(' · '))], ['Extras', periodic.map((t) => `${esc(t.text)} (${freqLabel(t.alleTage)})`).join('<br>')],
          ].filter(([, x]) => x).map(([name, x]) => `<div><dt>${name}</dt><dd>${x}</dd></div>`).join('')}
        </dl>
        <a class="btn ghost block" href="#/objekt/${id}/bearbeiten">✏️ Haus bearbeiten</a>
      </div>
    </details>
    ${o.aktiv === false ? `<button class="btn ghost block" id="danke">💌 Dankeschön an ${esc(k?.ansprechpartner || k?.name || 'den Auftraggeber')}</button>` : ''}
    ${plan.length > 1 ? `<h3 class="section">Danach</h3>
    ${plan.slice(1, 4).map((p) => planCard(p, data)).join('')}
    ${plan.length > 4 ? `<a class="btn ghost block" href="#/objekt/${id}/plan">Alle ${plan.length} Termine anzeigen</a>` : ''}` : ''}
    ${maengel.length ? `<h3 class="section">⚠️ Offene Mängel (${maengel.length})</h3>${maengel.map((m) => mangelCard(m, data)).join('')}` : ''}
    ${winter.length ? `<h3 class="section">❄️ Winterdienst ${season} (${winter.length})</h3>
      <a class="card link" href="#/winter/protokoll/${id}?saison=${encodeURIComponent(season)}"><b>Räum- & Streuprotokoll ansehen</b><div class="muted small">Letzter Einsatz: ${fmtDateLong(winter.map((x) => x.datum).sort().pop())}</div></a>` : ''}
    <h3 class="section">Einsätze (${visits.length})</h3>
    ${visits.slice(0, 15).map((v) => visitCard(v, data, false)).join('') || '<div class="empty small">Noch keine Einsätze.</div>'}
  `);
  $('#hausDetails').addEventListener('toggle', (e) => { hausDetailsOffen = e.target.open; });
  $('#qaMehr')?.addEventListener('click', () => {
    const w = $('#qaWeitere');
    w.hidden = !w.hidden;
    $('#qaMehr').lastChild.textContent = w.hidden ? 'Mehr' : 'Weniger';
  });
  $('#danke')?.addEventListener('click', () => shareText(`Guten Tag${k?.ansprechpartner ? ` ${k.ansprechpartner}` : ''},\n\nich möchte mich herzlich für die gute Zusammenarbeit bedanken. Die Reinigung von ${objLabel(o)} endet hiermit. Vielen Dank für Ihr Vertrauen.\n\nSollten Sie jemanden kennen, der eine zuverlässige Reinigung sucht, würde ich mich über eine Empfehlung freuen.\n\nViele Grüße\n${S.inhaber}\n${S.firma}`, 'Dankeschön'));
});

/* ---------- Reinigungsplan ---------- */
route('/objekt/:id/plan', async ({ id }, q) => {
  const [o, visits, appts] = await Promise.all([DB.get('objects', id), DB.all('visits'), DB.by('appointments', 'objektId', id)]);
  if (!o) return go('#/objekte', true);
  const monate = Number(q.monate) || 3;
  if (!(o.intervallTage > 0)) {
    return render('Reinigungsplan', `<div class="card hint"><p><b>Für ${esc(objLabel(o))} ist noch kein Rhythmus festgelegt.</b></p>
      <p class="small">Lege beim Haus fest, wie oft (z. B. jede Woche), an welchem Wochentag und welche Aufgaben wie oft anfallen – dann erstelle ich daraus den Plan.</p>
      <a class="btn" href="#/objekt/${id}/bearbeiten">Plan einrichten</a></div>`);
  }
  const start = nextPlanStart(o, visits);
  const end = addDays(start, Math.round(monate * 30.4));
  const dates = planDates(o, start, 400).filter((d) => d <= end && !(o.kuendigung?.zum && d > o.kuendigung.zum));
  const entries = buildPlan(o, visits, dates);
  const manual = appts.filter((a) => !a.erledigt && !a.ausPlan);
  const immer = taskList(o).filter((t) => !(t.alleTage > 0)).map((t) => t.text);
  const counts = {};
  entries.forEach((e) => e.aufgaben.forEach((t) => { if (t.alleTage > 0) counts[t.text] = (counts[t.text] || 0) + 1; }));
  const sonder = Object.values(counts).reduce((x, n) => x + n, 0);
  const eigene = (e) => manual.find((a) => Math.abs(daysBetween(a.datum, e.datum)) < 3);
  const neu = entries.filter((e) => !eigene(e)).length;
  const schonDrin = appts.filter((a) => a.ausPlan && !a.erledigt).length;
  const monateListe = [...new Set(entries.map((e) => e.datum.slice(0, 7)))];

  render('Reinigungsplan', `
    <div class="card einsatz-hero plan-hero">
      <div class="row between"><small>${esc(rhythmLabel(o))}</small><a class="einsatz-status offen" href="#/objekt/${id}/bearbeiten">${icon('edit')} Ändern</a></div>
      <a class="einsatz-haus" href="#/objekt/${id}">${esc(objLabel(o))}</a>
      <span>bis ${fmtDate(end)}</span>
      <div class="tour-zahlen">
        <div><small>Termine</small><b>${entries.length}</b></div>
        <div><small>Extras</small><b>${sonder}</b></div>
        <div><small>Eingetragen</small><b>${schonDrin}</b></div>
      </div>
    </div>
    <div class="seg">${[1, 3, 6, 12].map((m) => `<a href="#/objekt/${id}/plan?monate=${m}" class="${m === monate ? 'active' : ''}">${m} ${m === 1 ? 'Monat' : 'Monate'}</a>`).join('')}</div>
    <div class="card mt">
      ${immer.length ? `<div class="karten-kopf"><b>Jedes Mal</b></div><p class="plan-immer">${esc(immer.join(' · '))}</p>` : ''}
      ${sonder ? `<div class="karten-kopf ${immer.length ? 'mt' : ''}"><b>Extras im Zeitraum</b></div><div class="plan-extras">${Object.entries(counts).map(([t, n]) => `<span class="chip static">${esc(t)} <span>${n}×</span></span>`).join('')}</div>` : ''}
      ${immer.length || sonder ? '' : '<p class="muted small">Beim Haus sind noch keine Aufgaben hinterlegt.</p>'}
    </div>
    ${monateListe.map((m) => {
      const liste = entries.filter((e) => e.datum.startsWith(m));
      return `<h3 class="section">${monthLabel(m)} <span class="muted small">${liste.length} Termin${liste.length === 1 ? '' : 'e'}</span></h3>
      <div class="card plan-monat">${liste.map((e) => {
        const per = e.aufgaben.filter((t) => t.alleTage > 0);
        const eigen = eigene(e);
        return `<div class="plan-zeile ${eigen ? 'eigen' : ''}">${datumKachel(e.datum)}
          <span class="grow"><b>${per.length ? per.map((t) => esc(t.text)).join(', ') : 'Normale Reinigung'}</b>
          <small>${eigen ? `Eigener Termin am ${fmtDate(eigen.datum)}, wird nicht doppelt eingetragen` : `${o.uhrzeit ? `${esc(o.uhrzeit)} Uhr · ` : ''}${daysBetween(today(), e.datum) === 0 ? 'heute' : daysBetween(today(), e.datum) === 1 ? 'morgen' : `in ${daysBetween(today(), e.datum)} Tagen`}`}</small></span>
          ${per.length ? `<span class="plan-stern">${icon('spark')}</span>` : ''}</div>`;
      }).join('')}</div>`;
    }).join('')}
    <div class="qa kunde-qa mt">
      <button type="button" id="share"><span>${icon('message')}</span>Plan schicken</button>
      <a href="#/objekt/${id}/aushang"><span>${icon('printer')}</span>Aushang</a>
      <a href="#/termin/neu?objekt=${id}"><span>${icon('calendar')}</span>Einzeltermin</a>
    </div>
    <p class="muted small">Termine aus einem früheren Plan werden ersetzt. Selbst angelegte Termine bleiben.</p>
    ${speicherLeiste('planInfo', '<button class="btn" type="button" id="create">Eintragen</button>')}
  `);
  $('#planInfo').innerHTML = `<b>${neu} Termin${neu === 1 ? '' : 'e'}</b><small>${schonDrin ? `ersetzt ${schonDrin} aus dem alten Plan` : `bis ${fmtDate(end)}`}</small>`;

  $('#create').addEventListener('click', async () => {
    if (!await frage(`${neu} Termin${neu === 1 ? '' : 'e'} eintragen?`, { text: `${objLabel(o)}, bis ${fmtDate(end)}.${schonDrin ? ` ${schonDrin} Termin${schonDrin === 1 ? '' : 'e'} aus dem alten Plan ${schonDrin === 1 ? 'wird' : 'werden'} ersetzt.` : ''}`, ja: 'Eintragen' })) return;
    for (const a of appts) if (a.ausPlan && !a.erledigt) await DB.del('appointments', a.id);
    let n = 0;
    for (const e of entries) {
      if (manual.some((a) => Math.abs(daysBetween(a.datum, e.datum)) < 3)) continue;
      await DB.put('appointments', { kundeId: o.kundeId, objektId: id, datum: e.datum, uhrzeit: o.uhrzeit || '', aufgaben: e.aufgaben.map((t) => t.text), notiz: '', erledigt: false, ausPlan: true });
      n++;
    }
    vibrate(15);
    toast(`✓ ${n} ${n === 1 ? 'Termin' : 'Termine'} eingetragen`);
    scheduleNotifications(true);
    navDirection = 'tab';
    go('#/termine');
  });
  $('#share').addEventListener('click', () => {
    const text = [`Reinigungsplan ${S.firma}`, `${objLabel(o)}${objAddress(o) && objAddress(o) !== objLabel(o) ? `, ${objAddress(o)}` : ''}`, '', ...entries.map((e) => {
      const per = e.aufgaben.filter((t) => t.alleTage > 0).map((t) => t.text);
      return `• ${fmtDateLong(e.datum)}${o.uhrzeit ? `, ${o.uhrzeit} Uhr` : ''}${per.length ? ` – zusätzlich: ${per.join(', ')}` : ''}`;
    }), '', `Viele Grüße${S.inhaber ? `\n${S.inhaber}` : ''}`].join('\n');
    shareText(text, 'Reinigungsplan');
  });
});

/* ---------- Auftraggeber ---------- */
// Umschalter oben: Auftraggeber | Akquise
const kundenSeg = (aktiv) => `<div class="seg mt">
  <a href="#/kunden" class="${aktiv === 'kunden' ? 'active' : ''}">👥 Auftraggeber</a>
  <a href="#/akquise" class="${aktiv === 'akquise' ? 'active' : ''}">🎯 Akquise</a>
</div>`;

const kundeInitialen = (name) => (name || '').replace(/^(Hausverwaltung|HV|Immobilien(verwaltung)?|WEG)\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

route('/kunden', async () => {
  const data = await loadAll();
  const aktiv = data.objects.filter((o) => o.aktiv !== false);
  const pauschaleVon = (kid) => aktiv.filter((o) => o.kundeId === kid && isMonthly(o)).reduce((s, o) => s + (o.monatspauschale || 0), 0);
  const offenVon = (kid) => data.invoices.filter((i) => i.kundeId === kid && i.status === 'offen').reduce((s, i) => s + restBetrag(i), 0);
  const kunden = [...data.customers].sort((a, b) => pauschaleVon(b.id) - pauschaleVon(a.id) || a.name.localeCompare(b.name));
  const pauschaleGesamt = kunden.reduce((s, c) => s + pauschaleVon(c.id), 0);
  const offenGesamt = kunden.reduce((s, c) => s + offenVon(c.id), 0);
  render('Auftraggeber', `
    ${kundenSeg('kunden')}
    ${kunden.length ? `<div class="card haus-stats mt">
      <div><small>Kunden</small><b>${kunden.length}</b></div>
      <div><small>Im Monat</small><b>${money(pauschaleGesamt).replace(',00', '')}</b></div>
      <div class="${offenGesamt ? 'rot' : ''}"><small>Offen</small><b>${money(offenGesamt).replace(',00', '')}</b></div>
    </div>` : ''}
    <a class="btn block mt" href="#/kunde/neu">+ Auftraggeber</a>
    <div class="mt">${kunden.map((c) => {
      const objs = data.objects.filter((o) => o.kundeId === c.id);
      const offen = offenVon(c.id);
      const pauschale = pauschaleVon(c.id);
      const anteil = pauschaleGesamt ? Math.round((pauschale / pauschaleGesamt) * 100) : 0;
      return `<a class="card link obj-card kunde-card" href="#/kunde/${c.id}">
        <span class="liste-av initialen">${esc(kundeInitialen(c.name))}</span>
        <div class="grow">
        <div class="row between"><b>${esc(c.name)}</b>${offen ? `<span class="badge warn">${money(offen)} offen</span>` : ''}</div>
        <div class="muted small">${objs.length} ${objs.length === 1 ? 'Haus' : 'Häuser'}${pauschale ? ` · ${money(pauschale)}/Monat` : ''}${c.ansprechpartner ? ` · ${esc(c.ansprechpartner)}` : ''}</div>
        ${pauschale && kunden.length > 1 ? `<div class="anteil" title="Anteil am Monatsumsatz"><div style="width:${anteil}%"></div></div>` : ''}
        </div>
      </a>`;
    }).join('') || '<div class="empty">Noch keine Auftraggeber.<br><span class="small">Lege zuerst die Hausverwaltung oder den Eigentümer an, danach das Haus.</span><br><a class="btn small mt" href="#/kunde/neu">+ Auftraggeber anlegen</a></div>'}</div>
  `);
});

route('/kunde/neu', () => customerForm(null));
route('/kunde/:id/bearbeiten', async ({ id }) => customerForm(await DB.get('customers', id)));

function customerForm(c) {
  const isNew = !c;
  c = c || { name: '', ansprechpartner: '', strasse: '', plzOrt: '', telefon: '', email: '', privat: false, notizen: '' };
  render(isNew ? 'Neuer Auftraggeber' : 'Auftraggeber bearbeiten', `
    <form id="f" class="form stufen">
      ${abschnitt(1, 'Wer?', `
      <label>Name / Firma *<input name="name" required value="${esc(c.name)}" placeholder="z. B. Hausverwaltung Schmidt GmbH" autocomplete="off"></label>
      <label>Ansprechpartner<input name="ansprechpartner" value="${esc(c.ansprechpartner)}" placeholder="z. B. Frau Meier"></label>
      <label class="check schalter-zeile ${c.privat ? 'on' : ''}"><input type="checkbox" name="privat" ${c.privat ? 'checked' : ''}><span class="grow"><b>Privatperson</b><small>z. B. Eigentümer, nicht Hausverwaltung</small></span></label>`)}
      ${abschnitt(2, 'Adresse & Kontakt', `
      <label>Straße & Hausnr. <span class="muted small">(Rechnungsadresse)</span><input name="strasse" value="${esc(c.strasse)}"></label>
      <label>PLZ & Ort<input name="plzOrt" value="${esc(c.plzOrt)}"></label>
      <div class="grid2">
        <label>Telefon<input name="telefon" type="tel" value="${esc(c.telefon)}"></label>
        <label>E-Mail<input name="email" type="email" value="${esc(c.email)}"></label>
      </div>`, 'die Adresse steht auf der Rechnung')}
      ${abschnitt(3, 'Notizen', `
      <label>Notizen<textarea name="notizen" rows="3">${esc(c.notizen)}</textarea></label>
      ${isNew ? '' : '<button class="btn danger ghost block" type="button" id="del">Auftraggeber löschen</button>'}`)}
      ${speicherLeiste('kundeInfo', '<button class="btn" type="submit">Speichern</button>')}
    </form>
  `);
  const kundeInfo = () => {
    const f = $('#f');
    f.querySelector('.schalter-zeile').classList.toggle('on', f.privat.checked);
    const adresse = f.strasse.value.trim() && f.plzOrt.value.trim();
    $('#kundeInfo').innerHTML = `<b>${esc(f.name.value.trim() || 'Neuer Auftraggeber')}</b><small>${adresse ? 'Rechnungsadresse vollständig' : 'Rechnungsadresse fehlt noch'}</small>`;
  };
  $('#f').addEventListener('input', kundeInfo);
  $('#f').addEventListener('change', kundeInfo);
  kundeInfo();
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    for (const key of ['name', 'ansprechpartner', 'strasse', 'plzOrt', 'telefon', 'email', 'notizen']) c[key] = fd.get(key).trim();
    c.privat = fd.has('privat');
    await DB.put('customers', c);
    toast('✓ Auftraggeber gespeichert');
    go(`#/kunde/${c.id}`, true);
  });
  $('#del')?.addEventListener('click', async () => {
    const [objs, invoices] = await Promise.all([DB.by('objects', 'kundeId', c.id), DB.by('invoices', 'kundeId', c.id)]);
    if (invoices.length) return hinweis('Dieser Auftraggeber hat Rechnungen und kann nicht gelöscht werden (Aufbewahrungspflicht).');
    if (objs.length) return hinweis('Bitte zuerst die Häuser dieses Auftraggebers löschen oder einem anderen Auftraggeber zuordnen.');
    if (!await frage(`„${c.name}“ wirklich löschen?`)) return;
    await inPapierkorb({ titel: c.name, unter: 'Auftraggeber', eintraege: [{ store: 'customers', item: c }] });
    go('#/kunden', true);
  });
}

route('/kunde/:id', async ({ id }) => {
  const data = await loadAll();
  const c = data.kmap[id];
  if (!c) return go('#/kunden', true);
  const objs = data.objects.filter((o) => o.kundeId === id);
  const invoices = data.invoices.filter((i) => i.kundeId === id).sort((a, b) => b.nummer.localeCompare(a.nummer));
  const addr = [c.strasse, c.plzOrt].filter(Boolean).join(', ');
  // Überblick für Gespräche
  const offen = invoices.filter((i) => i.status === 'offen');
  const pauschale = objs.filter((o) => o.aktiv !== false && isMonthly(o)).reduce((s, o) => s + (o.monatspauschale || 0), 0);
  const letzterEinsatz = data.visits.filter((v) => objs.some((o) => o.id === v.objektId)).map((v) => v.datum).sort().pop();
  const maengelOffen = data.maengel.filter((m) => objs.some((o) => o.id === m.objektId) && m.status !== 'erledigt').length;
  const tel = (c.telefon || '').replace(/\s/g, '');
  const zeile = (ic, farbe, titel, unter, href = '', extern = false) => `<${href ? `a href="${href}"${extern ? ' target="_blank" rel="noopener"' : ''}` : 'div'} class="info-zeile"><span class="liste-av ${farbe}">${icon(ic)}</span><span class="grow"><b>${titel}</b><small>${unter}</small></span>${href ? '<span class="muted">›</span>' : ''}</${href ? 'a' : 'div'}>`;
  const offenSumme = offen.reduce((s, i) => s + restBetrag(i), 0);
  render(c.name, `
    <div class="card kunde-hero">
      <span class="kunde-hero-av">${esc(kundeInitialen(c.name))}</span>
      <div class="grow"><small>${c.privat ? 'Privatperson' : 'Hausverwaltung / Firma'}</small><b>${money(pauschale)}<i>/Monat</i></b>
        <span>${objs.length} ${objs.length === 1 ? 'Haus' : 'Häuser'}${letzterEinsatz ? ` · zuletzt ${fmtDate(letzterEinsatz)}` : ''}</span></div>
      <div class="kunde-hero-knoepfe">
        ${tel ? `<a class="rund" href="tel:${esc(tel)}">${icon('phone')}Anrufen</a>` : ''}
        ${c.email ? `<a class="rund" href="mailto:${esc(c.email)}">${icon('mail')}E-Mail</a>` : ''}
        <a class="rund" href="#/kunde/${id}/bearbeiten">${icon('edit')}Bearbeiten</a>
      </div>
    </div>
    <div class="card haus-stats">
      <div><small>Häuser</small><b>${objs.length}</b></div>
      <div class="${offenSumme ? 'rot' : ''}"><small>${offen.length} offen</small><b>${money(offenSumme).replace(',00', '')}</b></div>
      <div class="${maengelOffen ? 'rot' : ''}"><small>Mängel</small><b>${maengelOffen}</b></div>
    </div>
    <div class="card">
      ${c.ansprechpartner ? zeile('user', 'c-lila', esc(c.ansprechpartner), 'Ansprechpartner') : ''}
      ${addr ? zeile('pin', 'c-blau', esc(addr), 'Rechnungsadresse') : ''}
      ${c.telefon ? zeile('phone', 'c-gruen', esc(c.telefon), 'Anrufen', `tel:${esc(tel)}`) : ''}
      ${c.email ? zeile('mail', 'c-gold', esc(c.email), 'E-Mail schreiben', `mailto:${esc(c.email)}`) : ''}
      ${c.notizen ? zeile('fileEdit', 'c-orange', nl2br(c.notizen), 'Notiz') : ''}
      ${!c.ansprechpartner && !addr && !c.telefon && !c.email && !c.notizen ? `<a class="info-zeile" href="#/kunde/${id}/bearbeiten"><span class="liste-av c-gold">${icon('edit')}</span><span class="grow"><b>Kontaktdaten ergänzen</b><small>Telefon, E-Mail, Adresse</small></span><span class="muted">›</span></a>` : ''}
    </div>
    <div class="qa kunde-qa">
      <a href="#/objekt/neu?kunde=${id}"><span>${icon('building')}</span>Neues Haus</a>
      <a href="#/rechnung/neu?kunde=${id}"><span>${icon('receipt')}</span>Rechnung</a>
      <a href="#/angebot/neu?kunde=${id}"><span>${icon('fileEdit')}</span>Angebot</a>
      <a href="#/kunde/${id}/monatsbericht"><span>${icon('clipboard')}</span>Bericht</a>
    </div>
    <h3 class="section">Häuser (${objs.length})</h3>
    ${objs.map((o) => `<a class="card link obj-card kunde-card ${o.aktiv === false ? 'inaktiv' : ''}" href="#/objekt/${o.id}"><span class="liste-av">${icon('building')}</span>
      <div class="grow"><b>${esc(objLabel(o))}</b><div class="muted small">${esc(rhythmLabel(o))} · ${priceLabel(o)}${o.aktiv === false ? ' · pausiert' : ''}</div></div></a>`).join('') || '<div class="empty small">Noch keine Häuser.<br><a class="btn small mt" href="#/objekt/neu">+ Haus anlegen</a></div>'}
    <h3 class="section">Rechnungen (${invoices.length})</h3>
    ${invoices.map((i) => invoiceCard(i)).join('') || '<div class="empty small">Noch keine Rechnungen. Sie entstehen aus abgerechneten Einsätzen.</div>'}
  `);
});

/* ---------- Akquise: Verwaltungen, die noch kein Auftraggeber sind ---------- */
const AKQ_STATUS = { neu: ['neu', 'soft'], kontaktiert: ['kontaktiert', 'warn'], termin: ['Termin', 'ok'], gewonnen: ['gewonnen', 'ok'], abgesagt: ['abgesagt', 'soft'] };
const akquiseFaellig = (a) => ['neu', 'kontaktiert'].includes(a.status) && daysBetween(a.letzterKontakt || a.erstellt, today()) >= NACHFASS_TAGE;

route('/akquise', async (_, q) => {
  const liste = (await DB.all('akquise')).sort((a, b) => (a.letzterKontakt || a.erstellt).localeCompare(b.letzterKontakt || b.erstellt));
  const filter = q.filter || 'offen';
  const gezeigt = liste.filter((a) => (filter === 'offen' ? !['gewonnen', 'abgesagt'].includes(a.status) : a.status === filter));
  const faellig = liste.filter(akquiseFaellig).length;
  render('Akquise', `
    ${kundenSeg('akquise')}
    <a class="btn block mt" href="#/akquise/neu">+ Interessent</a>
    <div class="seg mt">
      <a href="#/akquise?filter=offen" class="${filter === 'offen' ? 'active' : ''}">Offen</a>
      <a href="#/akquise?filter=gewonnen" class="${filter === 'gewonnen' ? 'active' : ''}">Gewonnen</a>
      <a href="#/akquise?filter=abgesagt" class="${filter === 'abgesagt' ? 'active' : ''}">Abgesagt</a>
    </div>
    ${faellig && filter === 'offen' ? `<div class="card hint mt">⏰ <b>${faellig} ${faellig === 1 ? 'Verwaltung wartet' : 'Verwaltungen warten'} auf Nachfassen.</b> Die Karten sind oben markiert.</div>` : ''}
    <div class="mt">${gezeigt.map((a) => `<a class="card link ${akquiseFaellig(a) ? 'urgent' : ''}" href="#/akquise/${a.id}">
      <div class="row between"><b>🎯 ${esc(a.name)}</b><span class="badge ${AKQ_STATUS[a.status][1]}">${AKQ_STATUS[a.status][0]}</span></div>
      <div class="muted small">${esc(a.ort || '')}${a.letzterKontakt ? ` · letzter Kontakt ${fmtDate(a.letzterKontakt)}` : ' · noch nicht kontaktiert'}${akquiseFaellig(a) ? ' · <b>nachfassen</b>' : ''}</div>
    </a>`).join('') || `<div class="empty">Keine Interessenten ${filter === 'offen' ? 'offen' : filter}.<br><span class="small">Trag Hausverwaltungen ein, die du gern als Kunden hättest.</span></div>`}</div>
  `, { tab: '', back: true });
});

route('/akquise/neu', () => akquiseForm(null));
route('/akquise/:id', async ({ id }) => akquiseForm(await DB.get('akquise', id)));

async function akquiseForm(a) {
  const isNew = !a;
  a = a || { id: DB.uid(), name: '', ansprechpartner: '', ort: '', telefon: '', email: '', status: 'neu', letzterKontakt: '', notiz: '', erstellt: today() };
  render(isNew ? 'Neuer Interessent' : a.name, `
    <form id="f" class="form">
      <label>Name der Verwaltung *<input name="name" required value="${esc(a.name)}" placeholder="z. B. Hausverwaltung Schmidt"></label>
      <div class="grid2">
        <label>Ansprechpartner<input name="ansprechpartner" value="${esc(a.ansprechpartner)}"></label>
        <label>Ort<input name="ort" value="${esc(a.ort)}" placeholder="z. B. Mannheim"></label>
      </div>
      <div class="grid2">
        <label>Telefon<input name="telefon" type="tel" value="${esc(a.telefon)}"></label>
        <label>E-Mail<input name="email" type="email" value="${esc(a.email)}"></label>
      </div>
      <label>Status<select name="status">${Object.entries(AKQ_STATUS).map(([k, [l]]) => `<option value="${k}" ${k === a.status ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Letzter Kontakt<input type="date" name="letzterKontakt" value="${esc(a.letzterKontakt)}"></label>
      <label>Notiz<textarea name="notiz" rows="3">${esc(a.notiz)}</textarea></label>
      <button class="btn block" type="submit">Speichern</button>
      ${isNew ? '' : `
        ${a.status !== 'gewonnen' ? '<button class="btn ghost block" type="button" id="gewonnen">🎉 Gewonnen – als Auftraggeber übernehmen</button>' : (a.kundeId ? `<a class="btn ghost block" href="#/kunde/${a.kundeId}">👥 Zum Auftraggeber</a>` : '')}
        ${a.telefon ? `<a class="btn ghost block" href="tel:${esc(a.telefon.replace(/\s/g, ''))}">📞 Anrufen</a>` : ''}
        <button class="btn danger ghost block" type="button" id="del">Löschen</button>`}
    </form>
  `, { tab: '', back: true });
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const alt = a.status;
    Object.assign(a, { name: fd.get('name').trim(), ansprechpartner: fd.get('ansprechpartner').trim(), ort: fd.get('ort').trim(), telefon: fd.get('telefon').trim(), email: fd.get('email').trim(), status: fd.get('status'), letzterKontakt: fd.get('letzterKontakt') || '', notiz: fd.get('notiz').trim() });
    if (alt !== a.status && a.status !== 'neu') a.letzterKontakt = a.letzterKontakt || today();
    await DB.put('akquise', a);
    toast('✓ Gespeichert');
    go('#/akquise', true);
  });
  $('#gewonnen')?.addEventListener('click', async () => {
    if (!await frage(`${a.name} als Auftraggeber übernehmen? Der Eintrag wird in die Auftraggeber verschoben.`)) return;
    const k = await DB.put('customers', { name: a.name, ansprechpartner: a.ansprechpartner || '', strasse: '', plzOrt: a.ort || '', telefon: a.telefon || '', email: a.email || '', privat: false, notizen: a.notiz || '' });
    Object.assign(a, { status: 'gewonnen', kundeId: k.id, letzterKontakt: today() });
    await DB.put('akquise', a);
    toast('🎉 Auftraggeber angelegt');
    go(`#/kunde/${k.id}`, true);
  });
  $('#del')?.addEventListener('click', async () => {
    if (!await frage(`„${a.name}“ löschen?`)) return;
    await inPapierkorb({ titel: a.name, unter: 'Akquise', eintraege: [{ store: 'akquise', item: a }] });
    go('#/akquise', true);
  });
}

/* ---------- QR-Aufkleber für den Check-in am Haus ---------- */
route('/objekt/:id/qr', async ({ id }) => {
  const o = await DB.get('objects', id);
  if (!o) return go('#/objekte', true);
  await loadScript('js/vendor/qrcode.js');
  const qr = window.qrcode(0, 'M');
  qr.addData(QR_PREFIX + id);
  qr.make();
  render('QR-Code', `
    ${docButtons()}
    <div class="doc-wrap"><article class="invoice-doc qr-doc">
      ${docHeader()}
      <h2 class="inv-title">Check-in <span>${esc(objLabel(o))}</span></h2>
      <div class="qr-box"><img src="${qr.createDataURL(10, 2)}" alt="QR-Code für ${esc(objLabel(o))}"></div>
      <p class="qr-text">Reinigungsdienst ${esc(S.firma)} – bitte nicht entfernen.</p>
      <p class="doc-muted center">${esc(objAddress(o))}</p>
    </article></div>
    <div class="card no-print"><p class="small">Ausdrucken und geschützt im Haus anbringen, z. B. im Hausflur oder am Kellerabgang. Beim Ankommen tippst du auf der Startseite auf „QR-Check-in“ und scannst den Code. Dann läuft die Zeitmessung, und der Einsatz wird als „vor Ort per QR-Code bestätigt“ gespeichert.</p></div>
  `);
  wireDocButtons(`QR-Code ${objLabel(o)}`);
});
