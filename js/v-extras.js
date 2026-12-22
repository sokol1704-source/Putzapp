'use strict';

/* ---------- Reinigungsvertrag ---------- */
const DEFAULT_VERTRAG = { beginn: '', frist: 3, werktags: '07:00', sonntags: '09:00', schluessel: 1, versicherung: '', haftpflicht: false, zyklus: 'monat', laufzeit: '', ende: '' };

// Vergütungssatz je nach Abrechnungsart: monatlich, oder Pauschale als Jahresbetrag
function verguetungPauschal(o, v) {
  const monat = money(o.monatspauschale || 0);
  const z = (v && v.zyklus) || 'monat';
  if (z === 'monat') return `pauschal <b>${monat} pro Monat</b>`;
  const jahr = money((o.monatspauschale || 0) * 12);
  const zeitpunkt = z === 'voraus'
    ? 'Die Jahresrechnung wird jeweils im Voraus für das folgende Kalenderjahr gestellt.'
    : 'Die Jahresrechnung wird nachträglich für das vergangene Kalenderjahr gestellt.';
  return `pauschal <b>${monat} pro Monat</b>, das sind <b>${jahr} pro Jahr</b>. ${zeitpunkt} Auf Wunsch ist die Zahlung in zwölf monatlichen Raten möglich`;
}

// Satz zur Laufzeit, passend zu den Fristen in v-vertrag.js
function laufzeitText(v) {
  const frist = `<b>${v.frist} Monat${Number(v.frist) === 1 ? '' : 'en'}`;
  if (!v.laufzeit) return `läuft auf unbestimmte Zeit. Er kann von beiden Seiten mit einer Frist von ${frist} zum Monatsende</b> in Textform gekündigt werden.`;
  const ende = `<b>${v.ende ? fmtDate(v.ende) : '____________'}</b>`;
  const n = Number(v.laufzeit);
  if (!n) return `endet am ${ende}, ohne dass es einer Kündigung bedarf.`;
  return `läuft zunächst bis zum ${ende}. Er verlängert sich jeweils um <b>${n === 12 ? 'ein Jahr' : n === 1 ? 'einen Monat' : `${n} Monate`}</b>, wenn er nicht von einer Seite mit einer Frist von ${frist}</b> zum Ende der Laufzeit in Textform gekündigt wird.`;
}

function vertragDoc(o, k, v, sigAG, sigAN) {
  const tl = taskList(o);
  const every = { 7: 'wöchentlich', 14: 'alle zwei Wochen', 21: 'alle drei Wochen', 28: 'alle vier Wochen' }[o.intervallTage] || 'nach Vereinbarung';
  const day = o.wochentag !== '' && o.wochentag != null ? `, in der Regel am ${WEEKDAYS[o.wochentag]}` : '';
  const facts = [o.etagen ? `${o.etagen} Etagen` : '', `${o.eingaenge || 1} Eingang${o.eingaenge > 1 ? 'e' : ''}`, o.aufzug ? 'Aufzug' : ''].filter(Boolean).join(', ');
  const winter = o.winterAbrechnung && o.winterAbrechnung !== 'keiner';
  let n = 0;
  const para = (title, body) => `<h3 class="doc-h3">§ ${++n} ${title}</h3>${body}`;
  return `<article class="invoice-doc vertrag">
    ${docHeader()}
    <h2 class="inv-title">Reinigungsvertrag <span>Treppenhausreinigung</span></h2>
    <div class="parties">
      <div><span class="doc-muted">zwischen</span><br><b>${esc(k.name)}</b>${k.ansprechpartner ? `<br>vertreten durch ${esc(k.ansprechpartner)}` : ''}<br>${esc(k.strasse || '')}<br>${esc(k.plzOrt || '')}<br><span class="doc-muted">– nachfolgend „Auftraggeber“ –</span></div>
      <div><span class="doc-muted">und</span><br><b>${esc(S.firma)}</b><br>Inh. ${esc(S.inhaber)}<br>${esc(S.strasse)}<br>${esc(S.plzOrt)}<br><span class="doc-muted">– nachfolgend „Auftragnehmer“ –</span></div>
    </div>
    ${para('Vertragsgegenstand', `<p>Der Auftragnehmer übernimmt die regelmäßige Reinigung des Objekts <b>${esc(objAddress(o) || objLabel(o))}</b> (${esc(facts)}).</p>`)}
    ${para('Leistungsumfang und Rhythmus', `<p>Die Reinigung erfolgt <b>${every}</b>${day}. Sie umfasst:</p>
      <ul class="doc-list two-col">${tl.map((t) => `<li>${esc(t.text)}${t.alleTage > 0 ? ` <span class="doc-muted">(${freqLabel(t.alleTage)})</span>` : ''}</li>`).join('')}</ul>
      <p>Weitere Leistungen (z. B. Grundreinigung, Entfernen von Sperrmüll) werden nur nach gesonderter Beauftragung gemäß aktueller Preisliste ausgeführt. Festgestellte Mängel im Objekt meldet der Auftragnehmer dem Auftraggeber zeitnah, nach Möglichkeit mit Foto.</p>`)}
    ${para('Vergütung', `<p>${isMonthly(o) ? `Die Vergütung beträgt ${verguetungPauschal(o, v)}.` : `Die Vergütung erfolgt nach Aufwand mit <b>${money(o.stundensatz || 0)} pro Stunde</b>.`}
      Gemäß § 19 UStG wird keine Umsatzsteuer berechnet (Kleinunternehmerregelung). Die Abrechnung erfolgt ${(ZYKLEN[v.zyklus] || ZYKLEN.monat).vertrag}; Rechnungen sind innerhalb von ${S.zahlungsziel || 14} Tagen ohne Abzug zahlbar. Auf Wunsch erhält der Auftraggeber einen monatlichen Leistungsnachweis.</p>`)}
    ${winter ? para('Winterdienst', `<p>Der Auftragnehmer übernimmt das Räumen und Streuen des Gehwegs vor dem Haus, des Hauseingangs und der Zugänge sowie des Wegs zu den Mülltonnen. Geräumt und gestreut wird bei Schnee- und Eisglätte werktags ab ${esc(v.werktags)} Uhr, sonn- und feiertags ab ${esc(v.sonntags)} Uhr bis 20 Uhr, soweit die örtliche Satzung nichts anderes bestimmt. Verwendet werden abstumpfende Streumittel; jeder Einsatz wird in einem Räum- und Streuprotokoll dokumentiert.
      Vergütung: ${o.winterAbrechnung === 'einsatz' ? `<b>${money(o.winterPreis || 0)} je Einsatz</b>` : 'in der monatlichen Pauschale enthalten'}.</p>`) : ''}
    ${para('Mitwirkung des Auftraggebers', `<p>Der Auftraggeber stellt den Zugang zum Objekt sowie Wasser und Strom unentgeltlich zur Verfügung. Dem Auftragnehmer werden ${Number(v.schluessel) || 1} Schlüssel bzw. die Zugangscodes übergeben; der Auftragnehmer verwahrt sie sorgfältig und meldet einen Verlust unverzüglich.</p>`)}
    ${para('Haftung und Versicherung', `<p>Der Auftragnehmer haftet für Schäden, die er bei der Ausführung schuldhaft verursacht, nach den gesetzlichen Bestimmungen.</p>${v.haftpflicht ? `<p>Der Auftragnehmer unterhält eine Betriebshaftpflichtversicherung${v.versicherung ? ` (${esc(v.versicherung)})` : ''}.</p>` : ''}`)}
    ${para('Laufzeit und Kündigung', `<p>Der Vertrag beginnt am <b>${v.beginn ? fmtDate(v.beginn) : '____________'}</b> und ${laufzeitText(v)} Das Recht zur außerordentlichen Kündigung bleibt unberührt.</p>`)}
    ${para('Preisanpassung', '<p>Ändern sich die Kosten des Auftragnehmers (z. B. Löhne, Material, Energie), kann er die Vergütung mit einer Ankündigungsfrist von sechs Wochen angemessen anpassen. Der Auftraggeber kann in diesem Fall zum Zeitpunkt des Wirksamwerdens außerordentlich kündigen.</p>')}
    ${para('Schlussbestimmungen', '<p>Änderungen und Ergänzungen bedürfen der Textform. Sollte eine Bestimmung unwirksam sein, bleibt die Wirksamkeit der übrigen Bestimmungen unberührt.</p>')}
    <div class="sign-row">${signSlot(sigAG, 'Ort, Datum, Unterschrift Auftraggeber')}${signSlot(sigAN, `Ort, Datum, Unterschrift ${esc(S.firma)}`)}</div>
  </article>`;
}

route('/objekt/:id/vertrag', async ({ id }) => {
  const o = await DB.get('objects', id);
  if (!o) return go('#/objekte', true);
  const k = (await DB.get('customers', o.kundeId)) || { name: '' };
  const v = { ...DEFAULT_VERTRAG, beginn: addDays(lastOfMonth(today().slice(0, 7)), 1), ...o.vertrag };
  if (!v.versicherung) v.versicherung = S.versicherung || '';
  const keyAG = `vertrag_${id}_ag`;
  const keyAN = `vertrag_${id}_an`;
  const [sigAG, sigAN] = await Promise.all([DB.get('unterschriften', keyAG), DB.get('unterschriften', keyAN)]);
  render('Reinigungsvertrag', `
    <form class="card no-print form" id="vf">
      <div class="grid2">
        <label>Vertragsbeginn<input type="date" name="beginn" value="${esc(v.beginn)}"></label>
        <label>Kündigungsfrist<select name="frist">${[1, 2, 3, 6].map((m) => `<option value="${m}" ${Number(v.frist) === m ? 'selected' : ''}>${m} Monat${m === 1 ? '' : 'e'} zum Monatsende</option>`).join('')}</select></label>
      </div>
      ${laufzeitFelder(v)}
      <p class="muted small" id="laufzeitTipp" hidden>Bei Privatpersonen darf sich ein Vertrag nicht um feste Zeiträume verlängern. Nimm hier besser „Unbefristet“ mit 1 Monat Frist.</p>
      <label>Abrechnung<select name="zyklus">${Object.entries(ZYKLEN).map(([k, z]) => `<option value="${k}" ${(v.zyklus || 'monat') === k ? 'selected' : ''}>${z.label}</option>`).join('')}</select></label>
      <div class="grid3">
        <label>Schlüssel<input type="number" name="schluessel" min="0" value="${esc(v.schluessel)}"></label>
        <label>Winter werktags ab<input type="time" name="werktags" value="${esc(v.werktags)}"></label>
        <label>sonntags ab<input type="time" name="sonntags" value="${esc(v.sonntags)}"></label>
      </div>
      <label class="check"><input type="checkbox" name="haftpflicht" ${v.haftpflicht ? 'checked' : ''}> Ich habe eine Betriebshaftpflicht</label>
      ${v.haftpflicht ? '' : '<p class="danger-text small">Ohne Betriebshaftpflicht steht das nicht im Vertrag. Bei mehreren Aufträgen solltest du sie abschließen.</p>'}
      <label>Betriebshaftpflicht bei (optional)<input name="versicherung" value="${esc(v.versicherung)}" placeholder="z. B. Versicherung XY, Nr. 123"></label>
      ${docActionButtons(`<button type="button" class="btn ghost" id="signAG">✍️ ${sigAG ? 'Neu: ' : ''}Auftraggeber</button><button type="button" class="btn ghost" id="signAN">✍️ ${sigAN ? 'Neu: ' : ''}Ich</button>`)}
      <a class="btn ghost block no-print" href="#/objekt/${id}/zusatz">🧾 Zusätzliche Arbeit abrechnen</a>
      <p class="muted small">Muster nach bestem Wissen – keine Rechtsberatung. Leistungen, Preis und Winterdienst kommen aus den Angaben beim Haus.</p>
    </form>
    <div class="doc-wrap" id="docWrap">${vertragDoc(o, k, v, sigAG, sigAN)}</div>
  `);
  const laufzeitZeigen = () => {
    $('#vf [data-ende]').hidden = !v.laufzeit;
    $('#laufzeitTipp').hidden = !(k.privat && Number(v.laufzeit) > 0);
  };
  laufzeitZeigen();
  $('#vf').addEventListener('change', async () => {
    const fd = new FormData($('#vf'));
    Object.assign(v, { laufzeit: fd.get('laufzeit'), ende: fd.get('laufzeit') ? fd.get('ende') : '', beginn: fd.get('beginn'), zyklus: fd.get('zyklus') || 'monat', frist: Number(fd.get('frist')), schluessel: Number(fd.get('schluessel')), werktags: fd.get('werktags'), sonntags: fd.get('sonntags'), versicherung: fd.get('versicherung').trim(), haftpflicht: fd.has('haftpflicht') });
    o.vertrag = v;
    laufzeitZeigen();
    await DB.put('objects', o);
    $('#docWrap').innerHTML = vertragDoc(o, k, v, sigAG, sigAN);
  });
  $('#vf').addEventListener('submit', (e) => e.preventDefault());
  const sign = (key, title, name) => async () => {
    const sig = await signaturePad(title, name);
    if (!sig) return;
    await DB.put('unterschriften', { id: key, ...sig });
    toast('✍️ Unterschrift gespeichert');
    router();
  };
  $('#signAG').addEventListener('click', sign(keyAG, 'Unterschrift Auftraggeber', k.ansprechpartner || ''));
  $('#signAN').addEventListener('click', sign(keyAN, 'Deine Unterschrift', S.inhaber));
  wireDocButtons(`Reinigungsvertrag ${objLabel(o)}`, `Guten Tag${k.ansprechpartner ? ` ${k.ansprechpartner}` : ''},\n\nanbei der Reinigungsvertrag für ${objLabel(o)}. Bitte unterschreiben und an mich zurücksenden.\n\nViele Grüße\n${S.inhaber}\n${S.firma}`);
});

/* ---------- Urlaub & Krankheit ---------- */
route('/abwesenheit', async () => {
  const data = await loadAll();
  render('Urlaub & Krankheit', `
    <form id="f" class="form">
      <div class="grid2">
        <label>Von<input type="date" name="von" required value="${today()}"></label>
        <label>Bis<input type="date" name="bis" required value="${addDays(today(), 6)}"></label>
      </div>
      <label>Grund<select name="grund"><option>Urlaub</option><option>Krankheit</option><option>Sonstiges</option></select></label>
      <div class="label">Was passiert mit den Terminen?</div>
      <div class="chip-row">
        <label class="chip toggle on"><input type="radio" name="aktion" value="nachholen" checked hidden>🔁 Nach der Abwesenheit nachholen</label>
        <label class="chip toggle"><input type="radio" name="aktion" value="ausfallen" hidden>✖️ Ausfallen lassen</label>
      </div>
      <div id="preview"></div>
      <button class="btn block" type="submit" id="apply">Termine anpassen</button>
    </form>
    <div id="result"></div>
  `);
  const f = $('#f');
  const affected = () => data.appointments.filter((a) => !a.erledigt && a.datum >= f.von.value && a.datum <= f.bis.value).sort((a, b) => a.datum.localeCompare(b.datum));
  // Wiederkehrende Häuser, deren fälliger Termin in den Zeitraum fällt (noch kein eingetragener Termin)
  const affectedHouses = () => planning(data).filter((p) => p.type === 'faellig' && p.datum >= f.von.value && p.datum <= f.bis.value);
  const betroffen = () => [...affected(), ...affectedHouses()];
  const newDate = (a) => { const o = data.omap[a.objektId]; return snapWeekday(addDays(f.bis.value, 1), o?.wochentag); };
  const preview = () => {
    const list = betroffen();
    const nach = f.aktion.value === 'nachholen';
    $('#preview').innerHTML = list.length
      ? `<div class="card"><b>${list.length} Termin${list.length === 1 ? '' : 'e'} betroffen</b>${list.map((a) => `<div class="small">🏢 ${esc(objLabel(data.omap[a.objektId]))}: ${fmtDateLong(a.datum)} ${nach ? `→ <b>${fmtDateLong(newDate(a))}</b>` : '→ <span class="danger-text">entfällt</span>'}</div>`).join('')}</div>`
      : '<p class="muted small">In diesem Zeitraum sind keine Termine eingetragen.</p>';
  };
  f.addEventListener('change', (e) => {
    if (e.target.name === 'aktion') $$('.chip', f).forEach((c) => c.classList.toggle('on', $('input', c).checked));
    preview();
  });
  preview();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const list = betroffen();
    if (!list.length) return toast('Keine Termine im Zeitraum');
    const nach = f.aktion.value === 'nachholen';
    const grund = f.grund.value;
    const changes = [];
    for (const a of list) {
      const target = newDate(a);
      if (a.type === 'faellig') {
        const o = data.omap[a.objektId];
        o.uebersprungen = [...(o.uebersprungen || []), a.datum];
        if (nach) {
          await DB.put('appointments', { kundeId: o.kundeId, objektId: o.id, datum: target, uhrzeit: o.uhrzeit || '', aufgaben: a.aufgaben || [], notiz: `Nachholtermin (${grund})`, erledigt: false, typ: 'reinigung', dauer: 0, fahrzeit: 20, ort: '' });
          changes.push({ a, alt: a.datum, neu: target });
        } else {
          changes.push({ a, alt: a.datum, neu: null });
        }
        await DB.put('objects', o);
        continue;
      }
      const clash = data.appointments.some((x) => x !== a && !x.erledigt && x.objektId === a.objektId && Math.abs(daysBetween(x.datum, target)) < 3);
      if (nach && !clash) {
        changes.push({ a, alt: a.datum, neu: target });
        a.datum = target;
        a.notiz = [a.notiz, `Nachholtermin (${grund})`].filter(Boolean).join(' · ');
        await DB.put('appointments', a);
      } else {
        changes.push({ a, alt: a.datum, neu: null });
        await DB.del('appointments', a.id);
      }
    }
    scheduleNotifications(true);
    const byCustomer = {};
    changes.forEach((c) => { const kid = data.omap[c.a.objektId]?.kundeId; (byCustomer[kid] ||= []).push(c); });
    const messages = Object.entries(byCustomer).map(([kid, cs]) => {
      const k = data.kmap[kid] || { name: 'Auftraggeber' };
      const text = [`Guten Tag${k.ansprechpartner ? ` ${k.ansprechpartner}` : ''},`, '',
        `wegen ${grund === 'Krankheit' ? 'Krankheit' : grund === 'Urlaub' ? 'Urlaub' : 'einer Abwesenheit'} bin ich vom ${fmtDate(f.von.value)} bis ${fmtDate(f.bis.value)} nicht im Einsatz.`, '',
        ...cs.map((c) => `• ${objLabel(data.omap[c.a.objektId])}: Reinigung vom ${fmtDate(c.alt)} ${c.neu ? `wird am ${fmtDateLong(c.neu)} nachgeholt` : 'entfällt'}.`), '',
        'Vielen Dank für Ihr Verständnis!', '', 'Viele Grüße', S.inhaber, S.firma].join('\n');
      return { k, text };
    });
    $('#result').innerHTML = `<h3 class="section">📣 Auftraggeber informieren</h3>${messages.map((m, i) => `<div class="card"><b>👥 ${esc(m.k.name)}</b><pre class="msg">${esc(m.text)}</pre><button class="btn small" data-msg="${i}">📤 Nachricht senden</button></div>`).join('')}`;
    $('#result').addEventListener('click', (ev) => { const b = ev.target.closest('[data-msg]'); if (b) shareText(messages[b.dataset.msg].text, 'Terminänderung'); });
    $('#apply').disabled = true;
    toast(`✓ ${changes.length} Termine angepasst`);
    $('#result').scrollIntoView({ behavior: 'smooth' });
  });
});

/* ---------- Preisanpassung ---------- */
route('/preise', async () => {
  const data = await loadAll();
  const objs = data.objects.filter((o) => o.aktiv !== false && isMonthly(o));
  const pending = data.objects.filter((o) => o.neuerPreis);
  const firstAfter = (days) => addDays(lastOfMonth(addDays(today(), days).slice(0, 7)), 1);
  render('Preisanpassung', `
    ${pending.length ? `<h3 class="section">Angekündigt</h3>${[...new Set(pending.map((o) => o.kundeId))].map((kid) => `<div class="card">
      <b>👥 ${esc(kundeName(data.kmap, kid))}</b>
      ${pending.filter((o) => o.kundeId === kid).map((o) => `<div class="small">🏢 ${esc(objLabel(o))}: ${money(o.monatspauschale)} → <b>${money(o.neuerPreis.betrag)}</b> ab ${fmtDate(o.neuerPreis.ab)} <button class="icon-btn" data-cancel="${o.id}" aria-label="Zurücknehmen">✕</button></div>`).join('')}
      <a class="btn small mt" href="#/preise/schreiben/${kid}">📄 Anschreiben</a></div>`).join('')}` : ''}
    <form id="f" class="form">
      <h3 class="section">Neue Anpassung</h3>
      <div class="grid2">
        <label>Erhöhung (%)<input name="prozent" type="number" step="0.5" value="5" inputmode="decimal"></label>
        <label>Runden auf<select name="rund"><option value="100">1 €</option><option value="500" selected>5 €</option></select></label>
      </div>
      <label>Gültig ab<input type="date" name="ab" value="${firstAfter(42)}"></label>
      <p class="muted small">Tipp: Mindestens 6 Wochen vorher ankündigen. Bis zum Stichtag wird der alte Preis berechnet, danach automatisch der neue.</p>
      <div id="rows"></div>
      <button class="btn block" type="submit">Preise ankündigen</button>
    </form>
  `);
  const f = $('#f');
  const draw = () => {
    const pct = num(f.prozent.value);
    const r = Number(f.rund.value);
    $('#rows').innerHTML = objs.map((o) => {
      const neu = Math.ceil(((o.monatspauschale || 0) * (1 + pct / 100)) / r) * r;
      return `<label class="card price-row"><input type="checkbox" name="obj" value="${o.id}" checked>
        <span><b>🏢 ${esc(objLabel(o))}</b><br><span class="muted small">${esc(kundeName(data.kmap, o.kundeId))} · bisher ${money(o.monatspauschale || 0)}</span></span>
        <input type="number" step="0.01" class="neu" data-o="${o.id}" value="${centsInput(neu)}" aria-label="Neuer Preis"></label>`;
    }).join('') || '<div class="empty small">Keine Häuser mit Monatspauschale.</div>';
  };
  f.prozent.addEventListener('input', draw);
  f.rund.addEventListener('change', draw);
  draw();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ids = new FormData(f).getAll('obj');
    if (!ids.length) return;
    if (!await frage(`Neue Preise für ${ids.length} ${ids.length === 1 ? 'Haus' : 'Häuser'} ab ${fmtDate(f.ab.value)} ankündigen?`)) return;
    for (const id of ids) {
      const o = data.omap[id];
      o.neuerPreis = { ab: f.ab.value, betrag: toCents($(`.neu[data-o="${id}"]`).value), alt: o.monatspauschale };
      await DB.put('objects', o);
    }
    toast('✓ Preisanpassung angekündigt');
    router();
  });
  onView('click', async (e) => {
    const c = e.target.closest('[data-cancel]');
    if (!c) return;
    const o = data.omap[c.dataset.cancel];
    delete o.neuerPreis;
    await DB.put('objects', o);
    router();
  });
});

route('/preise/schreiben/:kid', async ({ kid }) => {
  const [k, objects] = await Promise.all([DB.get('customers', kid), DB.by('objects', 'kundeId', kid)]);
  const objs = objects.filter((o) => o.neuerPreis);
  if (!k || !objs.length) return go('#/preise', true);
  const ab = objs.map((o) => o.neuerPreis.ab).sort()[0];
  render('Anschreiben', `
    <div class="card no-print">${docActionButtons()}</div>
    <div class="doc-wrap"><article class="invoice-doc">
      ${docHeader()}
      <div class="inv-row">${recipientBlock(k)}<table class="inv-meta"><tr><td>Datum</td><td>${fmtDate(today())}</td></tr></table></div>
      <h2 class="inv-title">Anpassung der Vergütung <span>ab ${fmtDate(ab)}</span></h2>
      <p>Sehr geehrte Damen und Herren${k.ansprechpartner ? `, sehr geehrte/r ${esc(k.ansprechpartner)}` : ''},</p>
      <p>vielen Dank für die gute Zusammenarbeit. Gestiegene Kosten für Löhne, Reinigungsmittel und Fahrten machen eine Anpassung der monatlichen Vergütung notwendig. Ab dem ${fmtDate(ab)} gelten folgende Preise:</p>
      <table class="inv-items">
        <thead><tr><th>Objekt</th><th class="r">bisher / Monat</th><th class="r">neu / Monat</th></tr></thead>
        <tbody>${objs.map((o) => `<tr><td>${esc(objAddress(o) || objLabel(o))}</td><td class="r">${money(o.monatspauschale || 0)}</td><td class="r"><b>${money(o.neuerPreis.betrag)}</b></td></tr>`).join('')}</tbody>
      </table>
      <p>Der Leistungsumfang bleibt unverändert. Gemäß § 19 UStG wird weiterhin keine Umsatzsteuer berechnet.</p>
      <p>Sollten Sie mit der Anpassung nicht einverstanden sein, können Sie den Vertrag zum Zeitpunkt des Wirksamwerdens kündigen. Über eine kurze Bestätigung freue ich mich – und auf die weitere Zusammenarbeit!</p>
      <p>Mit freundlichen Grüßen<br>${esc(S.inhaber)}</p>
      ${docFooter()}
    </article></div>
  `);
  wireDocButtons(`Preisanpassung ${k.name}`, `Guten Tag${k.ansprechpartner ? ` ${k.ansprechpartner}` : ''},\n\nanbei meine Mitteilung zur Anpassung der Vergütung ab ${fmtDate(ab)}.\n\nViele Grüße\n${S.inhaber}\n${S.firma}`);
});

/* ---------- Zusätzliche Arbeit: sofort eine Rechnung für gewählte Leistungen ---------- */
route('/objekt/:id/zusatz', async ({ id }) => {
  const o = await DB.get('objects', id);
  if (!o) return go('#/objekte', true);
  const k = await DB.get('customers', o.kundeId) || { name: '' };
  const heute = today();
  const aktiv = (l) => !o.katalogIds || o.katalogIds.includes(l.id);
  const katalogItems = () => S.leistungen.filter(aktiv);
  render('Zusätzliche Arbeit', `
    <h3 class="doc-h3">📋 Katalog als PDF</h3>
    <form id="kf" class="card form">
      <p class="muted small">Haken setzen, welche Leistungen im PDF für ${esc(k.name)} stehen.</p>
      ${S.leistungen.map((l) => `<label class="check"><input type="checkbox" name="${esc(l.id)}" ${aktiv(l) ? 'checked' : ''}> ${esc(l.name)} <span class="muted small">${unitPrice(l)}</span></label>`).join('') || '<div class="empty small">Noch keine Leistungen.</div>'}
    </form>
    <details class="card no-print">
      <summary>＋ Neue Leistung hinzufügen</summary>
      <form id="neuLs" class="form mt">
        <label>Bezeichnung<input name="name" required placeholder="z. B. Fassade säubern"></label>
        <div class="grid2">
          <label>Preis (€)<input type="number" step="0.01" min="0" name="preis" inputmode="decimal" required></label>
          <label>Einheit<input name="einheit" value="Std." placeholder="Std., pauschal, Sack …"></label>
        </div>
        <label>Art<select name="art"><option value="arbeit">Arbeit</option><option value="material">Material</option><option value="fahrt">Anfahrt</option></select></label>
        <button class="btn block" type="submit">＋ Hinzufügen</button>
      </form>
    </details>
    ${docButtons()}
    <div class="doc-wrap" id="katDoc">${zusatzKatalogDoc(o, k, katalogItems())}</div>
    <h3 class="doc-h3">🧾 Rechnung für eine Arbeit</h3>
    <form id="zf" class="form">
      <p class="muted small">🏢 ${esc(objLabel(o))} · ${esc(k.name)}</p>
      <label>Datum der Arbeit<input type="date" name="datum" required value="${heute}"></label>
      <div class="label">Leistungen</div>
      ${S.leistungen.map((l, i) => `<div class="card pos">
        <div class="row between"><b>${esc(l.name)}</b><span class="muted small">${unitPrice(l)}</span></div>
        <label>Menge<input type="number" min="0" step="0.5" inputmode="decimal" name="m${i}" value="0"></label>
      </div>`).join('') || '<div class="empty">Noch keine Leistungen. Lege sie unter Einstellungen → Leistungen & Preise an.</div>'}
      <label>Notiz für die Rechnung (optional)<textarea name="notiz" rows="2" placeholder="z. B. Graffiti am Eingang entfernt"></textarea></label>
      <div class="total" id="zTotal"></div>
      <button class="btn block" type="button" id="zSenden">📤 An Kunden senden</button>
      <button class="btn ghost block" type="submit" id="zSave">🧾 Rechnung erstellen</button>
    </form>
  `, { tab: '', back: true });
  // Katalog: Haken ändern → Vorschau und Auswahl aktualisieren
  $('#kf').addEventListener('change', async () => {
    o.katalogIds = [...$('#kf').querySelectorAll('input[type=checkbox]')].filter((c) => c.checked).map((c) => c.name);
    await DB.put('objects', o);
    $('#katDoc').innerHTML = zusatzKatalogDoc(o, k, katalogItems());
  });
  // Neue Leistung: in die Leistungsliste aufnehmen und für dieses Objekt auswählen
  $('#neuLs').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = fd.get('name').trim();
    if (!name) return;
    const bisher = katalogItems().map((l) => l.id);
    const l = { id: DB.uid(), name, preis: toCents(fd.get('preis')), einheit: fd.get('einheit').trim() || 'pauschal', art: fd.get('art') };
    S.leistungen = [...S.leistungen, l];
    await saveSettings();
    o.katalogIds = [...bisher, l.id];
    await DB.put('objects', o);
    toast(`✓ „${name}“ hinzugefügt`);
    router();
  });
  wireDocButtons(`Leistungskatalog ${objLabel(o)}`, `Guten Tag${k.ansprechpartner ? ` ${k.ansprechpartner}` : ''},\n\nanbei mein Leistungskatalog mit den zusätzlichen Leistungen für ${objLabel(o)}.\n\nViele Grüße\n${S.inhaber}\n${S.firma}`);
  const f = $('#zf');
  const summe = () => S.leistungen.reduce((s, l, i) => s + Math.round((l.preis || 0) * num(f[`m${i}`].value)), 0);
  const zeigeSumme = () => { $('#zTotal').innerHTML = `Gesamt: <b>${money(summe())}</b> <span class="muted small">(ohne Umsatzsteuer, Kleinunternehmer)</span>`; };
  f.addEventListener('input', zeigeSumme);
  zeigeSumme();
  // Nachricht an den Kunden: Leistungen, Preise, Summe und Zahlungsziel
  const gewaehlte = () => S.leistungen
    .map((l, i) => ({ beschreibung: l.name, menge: num(f[`m${i}`].value), einheit: l.einheit, preis: l.preis || 0 }))
    .filter((p) => p.menge > 0)
    .map((p) => ({ ...p, betrag: Math.round(p.preis * p.menge) }));
  $('#zSenden').addEventListener('click', () => {
    const positionen = gewaehlte();
    if (!positionen.length) return toast('Bitte mindestens eine Menge eintragen');
    const datum = f.datum.value;
    const faellig = fmtDate(addDays(datum, Number(S.zahlungsziel) || 0));
    const zeilen = positionen.map((p) => `• ${fmtNum(p.menge)} ${p.einheit} ${p.beschreibung} – ${money(p.betrag)}`);
    const text = [
      `Guten Tag${k.ansprechpartner ? ` ${k.ansprechpartner}` : ''},`, '',
      `für die Arbeiten am ${fmtDate(datum)} an ${objLabel(o)} berechne ich folgende Zusatzleistungen:`, '',
      ...zeilen, '',
      `Gesamt: ${money(positionen.reduce((s, p) => s + p.betrag, 0))} (ohne Umsatzsteuer, Kleinunternehmer gemäß § 19 UStG)`,
      `Zahlbar bis ${faellig} (Zahlungsziel ${S.zahlungsziel || 0} Tage).`,
      S.iban ? `Bitte überweisen Sie den Betrag auf IBAN ${S.iban}${S.bank ? ` (${S.bank})` : ''}.` : '',
      '', 'Viele Grüße', S.inhaber, S.firma,
    ].join('\n');
    shareText(text, 'Zusätzliche Leistungen');
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(f);
    const positionen = S.leistungen
      .map((l, i) => ({ beschreibung: l.name, menge: num(fd.get(`m${i}`)), einheit: l.einheit, preis: l.preis || 0, art: l.art || 'arbeit' }))
      .filter((p) => p.menge > 0)
      .map((p) => ({ ...p, betrag: Math.round(p.preis * p.menge) }));
    if (!positionen.length) return toast('Bitte mindestens eine Menge eintragen');
    $('#zSave').disabled = true;
    const datum = fd.get('datum');
    const inv = {
      nummer: await nextNumber('invoices', S.nrPrefix || 'RE', datum, S.nrStart),
      datum,
      faellig: addDays(datum, Number(S.zahlungsziel) || 0),
      monat: '',
      kundeId: o.kundeId,
      kunde: { name: k.name, ansprechpartner: k.ansprechpartner || '', strasse: k.strasse || '', plzOrt: k.plzOrt || '', privat: !!k.privat },
      objekte: [{ id: o.id, name: objLabel(o), adresse: objAddress(o) }],
      absender: absender(),
      positionen,
      summe: positionen.reduce((s, p) => s + p.betrag, 0),
      arbeitskosten: positionen.filter((p) => p.art !== 'material').reduce((s, p) => s + p.betrag, 0),
      notiz: fd.get('notiz').trim(),
      status: 'offen',
      erstellt: new Date().toISOString(),
    };
    await DB.put('invoices', inv);
    toast(`✓ Rechnung ${inv.nummer} erstellt`);
    go(`#/rechnung/${inv.id}`, true);
  });
});

/* ---------- Leistungsverzeichnis als PDF für Kunden ---------- */
const LV_GRUPPEN = [['arbeit', 'Reinigungsleistungen'], ['material', 'Material'], ['fahrt', 'Anfahrt']];

// Gemeinsames Katalog-Layout (Vertragsstil) für Leistungsverzeichnis und Zusatzkatalog je Objekt
function katalogDoc({ titel, untertitel, rechts, intro, geltung = '', items }) {
  const art = (l) => (LV_GRUPPEN.some(([a]) => a === (l.art || 'arbeit')) ? (l.art || 'arbeit') : 'sonst');
  const zeilen = [...LV_GRUPPEN, ['sonst', 'Weitere Leistungen']].map(([a, t]) => {
    const rows = items.filter((l) => art(l) === a);
    if (!rows.length) return '';
    return `<tr class="lv-gruppe"><th colspan="3">${t}</th></tr>` + rows.map((l) => `<tr>
      <td>${esc(l.name)}</td><td>${l.einheit === 'pauschal' ? 'pauschal' : `je ${esc(l.einheit)}`}</td><td class="r">${money(l.preis)}</td></tr>`).join('');
  }).join('');
  let n = 0;
  const para = (t, body) => `<h3 class="doc-h3">§ ${++n} ${t}</h3>${body}`;
  return `<article class="invoice-doc vertrag">
    ${docHeader()}
    <h2 class="inv-title">${titel} <span>${untertitel}</span></h2>
    <div class="parties">
      <div><span class="doc-muted">Auftragnehmer</span><br><b>${esc(S.firma)}</b><br>Inh. ${esc(S.inhaber)}<br>${esc(S.strasse)}<br>${esc(S.plzOrt)}</div>
      <div>${rechts}</div>
    </div>
    ${geltung ? para('Geltungsbereich', `<p>${geltung}</p>`) : ''}
    ${para('Leistungen und Preise', `<p>${intro}</p>
      <table class="inv-items lv-tabelle">
        <thead><tr><th>Leistung</th><th>Einheit</th><th class="r">Preis</th></tr></thead>
        <tbody>${zeilen || '<tr><td colspan="3">Keine Leistungen ausgewählt.</td></tr>'}</tbody>
      </table>`)}
    ${para('Umsatzsteuer', '<p>Gemäß § 19 UStG wird keine Umsatzsteuer berechnet (Kleinunternehmerregelung). Alle Preise sind Endpreise.</p>')}
    ${para('Zusatzleistungen', '<p>Zusätzliche Arbeiten werden nur nach vorheriger Freigabe durch den Auftraggeber ausgeführt und nach Aufwand bzw. nach obigen Preisen abgerechnet.</p>')}
    ${para('Zahlungsziel', `<p>Rechnungen sind innerhalb von <b>${S.zahlungsziel || 0} Tagen</b> nach Rechnungsdatum ohne Abzug zahlbar.${S.iban ? ` Bankverbindung: IBAN ${esc(S.iban)}${S.bank ? `, ${esc(S.bank)}` : ''}.` : ''}</p>`)}
    ${para('Preisanpassung', '<p>Ändern sich die Kosten des Auftragnehmers, kann er die Preise mit einer Ankündigungsfrist von sechs Wochen angemessen anpassen.</p>')}
  </article>`;
}

function leistungsverzeichnisDoc() {
  return katalogDoc({
    titel: 'Leistungsverzeichnis', untertitel: 'Treppenhaus- und Objektreinigung',
    rechts: `<span class="doc-muted">Gültig ab</span><br><b>${fmtDate(today())}</b><br><span class="doc-muted">bis auf Weiteres</span>`,
    intro: 'Der Auftragnehmer bietet folgende Leistungen zu den nachstehenden Preisen an:',
    items: S.leistungen || [],
  });
}

function zusatzKatalogDoc(o, k, items) {
  return katalogDoc({
    titel: 'Leistungskatalog', untertitel: 'Zusätzliche Leistungen',
    rechts: `<span class="doc-muted">für</span><br><b>${esc(k.name)}</b>${k.ansprechpartner ? `<br>z. H. ${esc(k.ansprechpartner)}` : ''}<br>${esc(k.strasse || '')}<br>${esc(k.plzOrt || '')}<br><span class="doc-muted">– nachfolgend „Auftraggeber“ –</span>`,
    intro: 'Der Auftragnehmer bietet dem Auftraggeber folgende zusätzliche Leistungen zu den nachstehenden Preisen an:',
    geltung: `Die Leistungen beziehen sich auf das Objekt <b>${esc(objAddress(o) || objLabel(o))}</b>.`,
    items,
  });
}

route('/leistungsverzeichnis', () => {
  render('Leistungsverzeichnis', `
    ${docButtons()}
    <div class="doc-wrap">${leistungsverzeichnisDoc()}</div>
  `, { tab: '', back: true });
  wireDocButtons('Leistungsverzeichnis', `Guten Tag,\n\nanbei mein Leistungsverzeichnis mit den Preisen.\n\nViele Grüße\n${S.inhaber}\n${S.firma}`);
});
