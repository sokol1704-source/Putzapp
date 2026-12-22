'use strict';

/* ---------- Monatsbericht für den Auftraggeber: alle Häuser in einer PDF ---------- */
const BERICHT_STANDARD = { fotos: 4, zeiten: false };

// Alles, was im Monat bei den Häusern eines Auftraggebers passiert ist
function berichtDaten(data, kundeId, m) {
  const ende = lastOfMonth(m);
  const haeuser = data.objects.filter((o) => o.kundeId === kundeId).map((o) => {
    const nachDatum = (a, b) => a.datum.localeCompare(b.datum) || (a.von || '').localeCompare(b.von || '');
    return {
      o,
      visits: data.visits.filter((v) => v.objektId === o.id && v.datum.startsWith(m)).sort(nachDatum),
      winter: data.winter.filter((w) => w.objektId === o.id && w.datum.startsWith(m)).sort(nachDatum),
      // Neu gemeldet, in diesem Monat behoben oder am Monatsende noch offen
      maengel: data.maengel.filter((x) => x.objektId === o.id && x.datum <= ende
        && (x.datum.startsWith(m) || (x.status === 'erledigt' ? (x.erledigtAm || '') >= `${m}-01` : true))).sort(nachDatum)
        .map((x) => ({ ...x, behoben: x.status === 'erledigt' && (!x.erledigtAm || x.erledigtAm <= ende) })),
    };
  }).filter((h) => h.visits.length || h.winter.length || h.maengel.length).sort((a, b) => objLabel(a.o).localeCompare(objLabel(b.o), 'de'));
  const summe = (fn) => haeuser.reduce((s, h) => s + fn(h), 0);
  return { haeuser, reinigungen: summe((h) => h.visits.length), winter: summe((h) => h.winter.length),
    behoben: summe((h) => h.maengel.filter((x) => x.behoben).length), offen: summe((h) => h.maengel.filter((x) => !x.behoben).length) };
}

// Bilder gleichmäßig über den Monat verteilen: erst von jedem Einsatz eins, dann auffüllen. Nachher-Fotos zuerst.
function berichtFotos(proEinsatz, anzahl) {
  const stapel = proEinsatz.map((ps) => [...ps].sort((a, b) => (b.typ === 'nachher') - (a.typ === 'nachher')));
  const wahl = [];
  for (let i = 0; wahl.length < anzahl && stapel.some((s) => s[i]); i++) for (const s of stapel) if (s[i] && wahl.length < anzahl) wahl.push(s[i]);
  return wahl.sort((a, b) => a.datum.localeCompare(b.datum));
}

function berichtDoc(k, m, d, fotos, notiz, zeiten) {
  const zahl = (n, eins, viele) => `<div><b>${n}</b><span>${n === 1 ? eins : viele}</span></div>`;
  return `<article class="invoice-doc bericht">
    ${docHeader()}
    <div class="inv-row">${recipientBlock(k)}
      <table class="inv-meta"><tr><td>Zeitraum</td><td>${fmtDate(`${m}-01`)} – ${fmtDate(lastOfMonth(m))}</td></tr><tr><td>Erstellt am</td><td>${fmtDate(today())}</td></tr></table></div>
    <h2 class="inv-title">Monatsbericht <span>${esc(monthLabel(m))}</span></h2>
    <p>Guten Tag${k.ansprechpartner ? ` ${esc(k.ansprechpartner)}` : ''},</p>
    <p>hier ist der Überblick über meine Arbeit im ${esc(monthLabel(m))}.</p>
    <div class="bericht-zahlen">
      ${zahl(d.haeuser.length, 'Haus', 'Häuser')}${zahl(d.reinigungen, 'Reinigung', 'Reinigungen')}
      ${d.winter ? zahl(d.winter, 'Winterdienst', 'Winterdienste') : ''}
      ${zahl(d.behoben, 'Mangel behoben', 'Mängel behoben')}${zahl(d.offen, 'Mangel offen', 'Mängel offen')}
    </div>
    ${notiz ? `<p class="bericht-notiz">${nl2br(notiz)}</p>` : ''}
    ${d.haeuser.map((h) => `
      <h3 class="bericht-haus">${esc(objAddress(h.o) || objLabel(h.o))}</h3>
      ${h.visits.length ? `<table class="inv-items small-table"><thead><tr><th>Reinigung am</th><th>Erledigte Arbeiten</th>${zeiten ? '<th class="r">Dauer</th>' : ''}</tr></thead>
        <tbody>${h.visits.map((v) => `<tr><td class="nowrap">${fmtDateLong(v.datum)}</td>
          <td>${esc((v.aufgaben || []).filter((t) => t.erledigt).map((t) => t.text).join(', ')) || 'Reinigung'}${v.extras?.length ? `<br><i>Zusätzlich: ${esc(v.extras.map((x) => x.name).join(', '))}</i>` : ''}</td>
          ${zeiten ? `<td class="r nowrap">${v.stunden ? `${fmtNum(v.stunden)} Std.` : '–'}</td>` : ''}</tr>`).join('')}</tbody></table>` : ''}
      ${h.winter.length ? `<table class="inv-items small-table"><thead><tr><th>Winterdienst am</th><th>Uhrzeit</th><th>Maßnahmen</th></tr></thead>
        <tbody>${h.winter.map((w) => `<tr><td class="nowrap">${fmtDateLong(w.datum)}</td><td class="nowrap">${esc(w.von)}${w.bis ? `–${esc(w.bis)}` : ''}</td><td>${esc((w.massnahmen || []).join(', '))}${w.streumittel ? ` (${esc(w.streumittel)})` : ''}</td></tr>`).join('')}</tbody></table>` : ''}
      ${h.maengel.length ? `<table class="inv-items small-table"><thead><tr><th>Mangel</th><th>Gemeldet</th><th>Stand</th></tr></thead>
        <tbody>${h.maengel.map((x) => `<tr><td><b>${esc(x.ort)}:</b> ${esc(x.text)}</td><td class="nowrap">${fmtDate(x.datum)}</td><td class="nowrap">${x.behoben ? `<b class="bericht-ok">behoben${x.erledigtAm ? ` ${fmtDate(x.erledigtAm)}` : ''}</b>` : `<b class="bericht-offen">${x.dringend ? 'offen, dringend' : 'offen'}</b>`}</td></tr>`).join('')}</tbody></table>` : ''}
      ${fotos[h.o.id]?.length ? `<div class="doc-photos">${fotos[h.o.id].map((p) => `<figure><img src="${p.url}" alt=""><figcaption>${p.mangel ? 'Mangel, ' : ''}${fmtDate(p.datum)}</figcaption></figure>`).join('')}</div>` : ''}`).join('')}
    <p>Bei Fragen melden Sie sich gern${S.telefon ? ` unter ${esc(S.telefon)}` : ''}.</p>
    <p>Mit freundlichen Grüßen<br>${esc(S.inhaber)}</p>
    ${docFooter()}
  </article>`;
}

route('/kunde/:id/monatsbericht', async ({ id }, q) => {
  const data = await loadAll();
  const k = data.kmap[id];
  if (!k) return go('#/kunden', true);
  const m = q.monat || prevMonth();
  const d = berichtDaten(data, id, m);
  const prev = monatePlus(`${m}-01`, -1).slice(0, 7);
  const next = monatePlus(`${m}-01`, 1).slice(0, 7);
  const wahl = { ...BERICHT_STANDARD, ...S.bericht };
  const stand = k.berichte?.[m] || {};
  let notiz = stand.notiz || '';
  const rechnung = data.invoices.find((i) => i.kundeId === id && i.monat === m && i.status !== 'storniert');
  // Alle Bilder einmal laden, die Auswahl passiert beim Zeichnen
  const bilder = {};
  for (const h of d.haeuser) {
    const holen = (x, mangel) => DB.by('photos', 'visitId', x.id).then((ps) => ps.map((p) => ({ typ: p.typ, blob: p.blob, datum: x.datum, mangel })));
    bilder[h.o.id] = { einsatz: await Promise.all(h.visits.map((v) => holen(v, false))), mangel: (await Promise.all(h.maengel.map((x) => holen(x, true)))).map((ps) => ps.slice(0, 1)).flat() };
  }
  render('Monatsbericht', `
    <div class="card no-print row between">
      <a class="icon-btn" href="#/kunde/${id}/monatsbericht?monat=${prev}" aria-label="Vormonat">‹</a>
      <b>${esc(monthLabel(m))}</b>
      <a class="icon-btn" href="#/kunde/${id}/monatsbericht?monat=${next}" aria-label="Nächster Monat">›</a>
    </div>
    ${d.haeuser.length ? `<div class="card no-print form">
      ${rechnung ? `<button class="btn block" type="button" id="mitRechnung">${icon('share')} Mit Rechnung senden</button>` : ''}
      ${docActionButtons()}
      ${stand.gesendet ? `<p class="small">${icon('check')} Zuletzt geteilt am ${fmtDate(stand.gesendet)}</p>` : ''}
      <label>Persönlicher Satz (freiwillig)<textarea id="notiz" rows="2" placeholder="z. B. Die Kellertreppe habe ich diesen Monat gründlich gereinigt.">${esc(notiz)}</textarea></label>
      <label>Fotos je Haus<select id="fotos">${[0, 4, 8, 12].map((n) => `<option value="${n}" ${wahl.fotos === n ? 'selected' : ''}>${n ? `bis zu ${n}` : 'keine'}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" id="zeiten" ${wahl.zeiten ? 'checked' : ''}> Arbeitszeit zeigen</label>
      <p class="muted small">Bei einem Pauschalpreis lässt du die Arbeitszeit besser weg.</p>
    </div>
    <div class="doc-wrap" id="docWrap"></div>` : `<div class="empty">Im ${esc(monthLabel(m))} ist für ${esc(k.name)} nichts erfasst.</div>`}
  `);
  if (!d.haeuser.length) return;
  const url = (p) => (p.url ||= objUrl(p.blob));
  const zeichnen = () => {
    const fotos = {};
    for (const h of d.haeuser) {
      const b = bilder[h.o.id];
      const mangel = b.mangel.slice(0, Math.floor(wahl.fotos / 2));
      fotos[h.o.id] = wahl.fotos ? [...berichtFotos(b.einsatz, wahl.fotos - mangel.length), ...mangel] : [];
      fotos[h.o.id].forEach(url);
    }
    $('#docWrap').innerHTML = berichtDoc(k, m, d, fotos, notiz, wahl.zeiten);
  };
  zeichnen();
  const merken = async (neu) => {
    const kunde = await DB.get('customers', id);
    kunde.berichte = { ...kunde.berichte, [m]: { ...kunde.berichte?.[m], ...neu } };
    await DB.put('customers', kunde);
  };
  $('#notiz').addEventListener('input', (e) => { notiz = e.target.value.trim(); zeichnen(); });
  $('#notiz').addEventListener('change', () => merken({ notiz }));
  const einstellen = async () => {
    Object.assign(wahl, { fotos: Number($('#fotos').value), zeiten: $('#zeiten').checked });
    S.bericht = { ...wahl };
    zeichnen();
    await saveSettings();
  };
  $('#fotos').addEventListener('change', einstellen);
  $('#zeiten').addEventListener('change', einstellen);
  const name = `Monatsbericht ${k.name} ${monthLabel(m)}`;
  const text = (was) => `Guten Tag${k.ansprechpartner ? ` ${k.ansprechpartner}` : ''},\n\nanbei ${was} für ${monthLabel(m)}.\n\nViele Grüße\n${S.inhaber}\n${S.firma}`;
  $('#print').addEventListener('click', () => printPage(name));
  $('#sendPdf').addEventListener('click', async () => { await sharePdf($('.bericht'), name, text('der Monatsbericht')); await merken({ gesendet: today() }); });
  $('#mitRechnung')?.addEventListener('click', async (e) => {
    const knopf = e.currentTarget;
    knopf.disabled = true;
    toast('PDFs werden erstellt…');
    try {
      await loadScript('js/vendor/qrcode.js').catch(() => {});
      const huelle = document.createElement('div');
      huelle.innerHTML = invoiceDoc(rechnung);
      const datei = (s) => `${s.replace(/[^\wäöüÄÖÜß.-]+/g, '_')}.pdf`;
      const dateien = [
        { blob: await docToPdf(huelle.querySelector('.invoice-doc')), name: datei(`Rechnung ${rechnung.nummer}`) },
        { blob: await docToPdf($('.bericht')), name: datei(name) },
      ];
      if (!(await shareFiles(dateien, `Rechnung ${rechnung.nummer} und Monatsbericht`, text(`die Rechnung ${rechnung.nummer} über ${money(rechnung.summe)} und der Monatsbericht`)))) dateien.forEach((x) => download(x.blob, x.name));
      await merken({ gesendet: today() });
    } catch (err) {
      toast(`PDF fehlgeschlagen: ${err.message}`);
    } finally {
      knopf.disabled = false;
    }
  });
});
