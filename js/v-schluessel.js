'use strict';

/* ---------- Schlüsselliste ---------- */
// Ein Eintrag je Schlüsselart und Haus: welche Schlüssel du hast, woher sie kommen und wo sie liegen
const SCHLUESSEL_ARTEN = ['Haustür', 'Keller', 'Putzraum', 'Generalschlüssel', 'Mülltonnenplatz', 'Transponder / Chip'];
const beiDir = (s) => !s.zurueckAm;
const schluesselZahl = (liste) => liste.reduce((n, s) => n + (Number(s.anzahl) || 0), 0);
const schluesselText = (n) => `${n} Schlüssel`;

route('/schluessel', async (_, q) => {
  const [alle, objects, customers] = await Promise.all(['schluessel', 'objects', 'customers'].map((s) => DB.all(s)));
  const kmap = Object.fromEntries(customers.map((c) => [c.id, c]));
  const nur = q.objekt && objects.find((o) => o.id === q.objekt);
  const haeuser = (nur ? [nur] : objects).sort((a, b) => objLabel(a).localeCompare(objLabel(b), 'de'));
  const von = (o) => alle.filter((s) => s.objektId === o.id).sort((a, b) => (beiDir(b) - beiDir(a)) || a.art.localeCompare(b.art, 'de'));
  const mit = haeuser.filter((o) => von(o).length);
  const ohne = haeuser.filter((o) => !von(o).length && o.aktiv !== false);
  const hier = alle.filter((s) => beiDir(s) && haeuser.some((o) => o.id === s.objektId));
  const zurueck = alle.filter((s) => !beiDir(s) && haeuser.some((o) => o.id === s.objektId));
  const karte = (o) => {
    const liste = von(o);
    const n = schluesselZahl(liste.filter(beiDir));
    return `<div class="card schluessel-haus">
      <div class="row between"><a class="karte-titel" href="#/objekt/${o.id}">${esc(objLabel(o))}</a><span class="badge ${n ? 'ok' : 'soft'}">${n ? schluesselText(n) : 'zurückgegeben'}</span></div>
      <div class="muted small">${esc(kundeName(kmap, o.kundeId))}</div>
      ${o.aktiv === false && n ? `<p class="small danger-text">${icon('alert')} Dieses Haus betreust du nicht mehr. Gib die Schlüssel zurück.</p>` : ''}
      ${liste.map((s) => `<a class="info-zeile ${beiDir(s) ? '' : 'erledigt'}" href="#/schluessel/${s.id}"><span class="liste-av ${beiDir(s) ? 'c-gold' : 'c-gruen'}">${icon(beiDir(s) ? 'key' : 'check')}</span>
        <span class="grow"><b>${s.anzahl} × ${esc(s.art)}${s.nummer ? ` · Nr. ${esc(s.nummer)}` : ''}</b><small>${beiDir(s) ? [s.ort && `Liegt: ${esc(s.ort)}`, s.erhaltenAm && `seit ${fmtDate(s.erhaltenAm)}`].filter(Boolean).join(' · ') || 'Ort eintragen' : `Zurück am ${fmtDate(s.zurueckAm)}${s.zurueckAn ? ` an ${esc(s.zurueckAn)}` : ''}`}</small></span><span class="muted">›</span></a>`).join('')}
      <div class="quick"><a class="btn ghost" href="#/schluessel/neu?objekt=${o.id}">+ Schlüssel</a><a class="btn ghost" href="#/objekt/${o.id}/schluesselprotokoll?art=${n ? 'erhalt' : 'rueckgabe'}">${icon('fileEdit')} Protokoll</a></div>
    </div>`;
  };
  render(nur ? 'Schlüssel' : 'Schlüsselliste', `
    <a class="btn block" href="#/schluessel/neu${nur ? `?objekt=${nur.id}` : ''}">${icon('key')} Schlüssel eintragen</a>
    <div class="card haus-stats mt">
      <div><small>Bei dir</small><b>${schluesselZahl(hier)}</b></div>
      <div><small>Häuser</small><b>${new Set(hier.map((s) => s.objektId)).size}</b></div>
      <div><small>Zurück</small><b>${schluesselZahl(zurueck)}</b></div>
    </div>
    ${mit.map(karte).join('')}
    ${ohne.length ? `<h3 class="section">Ohne Eintrag</h3><div class="card">
      ${ohne.map((o) => `<a class="info-zeile" href="#/schluessel/neu?objekt=${o.id}"><span class="liste-av">${icon('building')}</span><span class="grow"><b>${esc(objLabel(o))}</b><small>${o.zugang ? `Zugang: ${esc(o.zugang)}` : 'Kein Zugang eingetragen'}</small></span><span class="muted">+</span></a>`).join('')}</div>` : ''}
    ${!haeuser.length ? '<div class="empty">Lege zuerst ein Haus an, dann kannst du die Schlüssel eintragen.<br><a class="btn small mt" href="#/objekt/neu">Haus anlegen</a></div>' : ''}
    ${hier.length ? '<p class="muted small">Schreibe auf den Schlüsselanhänger nur eine Nummer, nie die Adresse. Geht ein Schlüssel verloren, weiß niemand, wohin er gehört.</p>' : ''}
  `);
});

async function schluesselForm(s, q = {}) {
  const [objects, customers] = await Promise.all([DB.all('objects'), DB.all('customers')]);
  const kmap = Object.fromEntries(customers.map((c) => [c.id, c]));
  const isNew = !s;
  s = s || { id: DB.uid(), objektId: q.objekt || '', art: 'Haustür', anzahl: 1, nummer: '', erhaltenAm: today(), von: '', ort: '', zurueckAm: '', zurueckAn: '', notiz: '' };
  const eigene = !SCHLUESSEL_ARTEN.includes(s.art);
  let anzahl = Number(s.anzahl) || 1;
  render(isNew ? 'Schlüssel eintragen' : 'Schlüssel', `
    ${isNew ? '' : beiDir(s) ? `<button class="btn block" type="button" id="zurueck">${icon('check')} Zurückgegeben</button>` : `<div class="card hint row between"><span>Zurückgegeben am <b>${fmtDate(s.zurueckAm)}</b></span><button class="btn small ghost" type="button" id="wieder">Doch noch da</button></div>`}
    <form id="f" class="form stufen ${isNew ? '' : 'mt'}">
      ${abschnitt(1, 'Welcher Schlüssel?', `
        ${objectSelect(objects.filter((o) => o.aktiv !== false || o.id === s.objektId), kmap, s.objektId)}
        <label>Art<select name="art">${SCHLUESSEL_ARTEN.map((a) => `<option ${a === s.art ? 'selected' : ''}>${a}</option>`).join('')}<option value="" ${eigene ? 'selected' : ''}>Andere …</option></select></label>
        <label id="eigeneArt" ${eigene ? '' : 'hidden'}>Bezeichnung<input name="eigene" value="${eigene ? esc(s.art) : ''}" placeholder="z. B. Garage"></label>
        <div class="zaehler-zeile"><span class="grow"><b>Anzahl</b></span><button type="button" data-n="-1" aria-label="Weniger">−</button><b id="anzahl" class="schluessel-anzahl">${anzahl}</b><button type="button" data-n="1" aria-label="Mehr">+</button></div>
        <label>Nummer (vom Schlüssel oder Anhänger)<input name="nummer" value="${esc(s.nummer)}" placeholder="z. B. 12" autocomplete="off"></label>`)}
      ${abschnitt(2, 'Woher und wohin?', `
        <div class="grid2"><label>Erhalten am<input type="date" name="erhaltenAm" value="${esc(s.erhaltenAm)}"></label>
        <label>Von wem<input name="von" value="${esc(s.von)}" placeholder="z. B. Hausverwaltung"></label></div>
        <label>Wo liegt er bei dir?<input name="ort" value="${esc(s.ort)}" placeholder="z. B. Schlüsselkasten, Haken 3" list="schluesselOrte"></label>
        <datalist id="schluesselOrte">${[...new Set((await DB.all('schluessel')).map((x) => x.ort).filter(Boolean))].map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
        ${beiDir(s) ? '' : `<div class="grid2"><label>Zurück am<input type="date" name="zurueckAm" required value="${esc(s.zurueckAm)}"></label><label>An wen<input name="zurueckAn" value="${esc(s.zurueckAn)}"></label></div>`}
        <label>Notiz<textarea name="notiz" rows="2">${esc(s.notiz)}</textarea></label>
        ${isNew ? '' : '<button class="btn danger ghost block" type="button" id="del">Eintrag löschen</button>'}`)}
      ${speicherLeiste('schluesselInfo', '<button class="btn" type="submit" id="save">Speichern</button>')}
    </form>
  `);
  const f = $('#f');
  const art = () => f.art.value || f.eigene.value.trim();
  const info = () => {
    $('#eigeneArt').hidden = !!f.art.value;
    $('#anzahl').textContent = anzahl;
    const o = objects.find((x) => x.id === f.objektId.value);
    $('#schluesselInfo').innerHTML = `<b>${anzahl} × ${esc(art() || 'Schlüssel')}</b><small>${o ? esc(objLabel(o)) : 'Haus fehlt'}</small>`;
  };
  f.addEventListener('input', info);
  f.addEventListener('change', info);
  f.addEventListener('click', (e) => {
    const b = e.target.closest('[data-n]');
    if (!b) return;
    anzahl = Math.min(50, Math.max(1, anzahl + Number(b.dataset.n)));
    haptik('auswahl');
    info();
  });
  info();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!art()) return toast('Bitte eintragen, wofür der Schlüssel ist');
    $('#save').disabled = true;
    const fd = new FormData(f);
    const t = (k) => (fd.get(k) || '').trim();
    Object.assign(s, { objektId: fd.get('objektId'), art: art(), anzahl, nummer: t('nummer'), erhaltenAm: t('erhaltenAm'), von: t('von'), ort: t('ort'), notiz: t('notiz') });
    if (!beiDir(s)) Object.assign(s, { zurueckAm: t('zurueckAm') || s.zurueckAm, zurueckAn: t('zurueckAn') });
    await DB.put('schluessel', s);
    toast('✓ Schlüssel gespeichert');
    go('#/schluessel', true);
  });
  $('#zurueck')?.addEventListener('click', async () => {
    const o = objects.find((x) => x.id === s.objektId);
    if (!await frage(`${s.anzahl} × ${s.art} heute zurückgegeben?`, { titel: 'Schlüssel zurückgegeben?', ja: 'Ja, zurück', gefahr: false })) return;
    Object.assign(s, { zurueckAm: today(), zurueckAn: kmap[o?.kundeId]?.ansprechpartner || kmap[o?.kundeId]?.name || '' });
    await DB.put('schluessel', s);
    toast('✓ Zurückgegeben. Du kannst jetzt das Protokoll unterschreiben lassen.');
    go(`#/objekt/${s.objektId}/schluesselprotokoll?art=rueckgabe`, true);
  });
  $('#wieder')?.addEventListener('click', async () => {
    Object.assign(s, { zurueckAm: '', zurueckAn: '' });
    await DB.put('schluessel', s);
    router();
  });
  $('#del')?.addEventListener('click', async () => {
    if (!await frage('Eintrag löschen?', { text: 'Hast du den Schlüssel abgegeben, tippe lieber auf „Zurückgegeben“. Dann bleibt der Nachweis erhalten.', gefahr: true, ja: 'Löschen' })) return;
    await inPapierkorb({ titel: `Schlüssel ${s.art}`, unter: objLabel(objects.find((x) => x.id === s.objektId)), eintraege: [{ store: 'schluessel', item: s }] });
    go('#/schluessel', true);
  });
}
route('/schluessel/neu', (_, q) => schluesselForm(null, q));
route('/schluessel/:id', async ({ id }) => {
  const s = await DB.get('schluessel', id);
  if (!s) return go('#/schluessel', true);
  return schluesselForm(s);
});

/* ---------- Übergabeprotokoll mit Unterschriften ---------- */
route('/objekt/:id/schluesselprotokoll', async ({ id }, q) => {
  const o = await DB.get('objects', id);
  if (!o) return go('#/schluessel', true);
  const k = (await DB.get('customers', o.kundeId)) || { name: '' };
  const alle = await DB.by('schluessel', 'objektId', id);
  const rueck = q.art === 'rueckgabe';
  // Rückgabe: alles vom letzten Rückgabetag. Empfang: alles, was gerade bei dir ist.
  const letzter = alle.map((s) => s.zurueckAm || '').sort().pop();
  const liste = alle.filter((s) => (rueck ? s.zurueckAm && s.zurueckAm === letzter : beiDir(s))).sort((a, b) => a.art.localeCompare(b.art, 'de'));
  // Die Unterschrift gilt nur für genau diese Liste. Ändert sich etwas, muss neu unterschrieben werden.
  const inhalt = JSON.stringify([id, rueck, liste.map((s) => [s.id, s.anzahl, s.art, s.nummer, s.erhaltenAm, s.zurueckAm])]);
  const pruef = [...inhalt].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36) + inhalt.length;
  const keyAG = `schluessel-${id}-${pruef}-ag`;
  const keyAN = `schluessel-${id}-${pruef}-an`;
  const [sigAG, sigAN] = await Promise.all([DB.get('unterschriften', keyAG), DB.get('unterschriften', keyAN)]);
  const a = absender();
  render('Schlüsselprotokoll', `
    <div class="seg no-print"><a href="#/objekt/${id}/schluesselprotokoll?art=erhalt" class="${rueck ? '' : 'active'}">Erhalten</a><a href="#/objekt/${id}/schluesselprotokoll?art=rueckgabe" class="${rueck ? 'active' : ''}">Zurückgegeben</a></div>
    ${liste.length ? `${docButtons(`<button class="btn ghost" id="signAG">✍️ ${sigAG ? 'Neu: ' : ''}Auftraggeber</button><button class="btn ghost" id="signAN">✍️ ${sigAN ? 'Neu: ' : ''}Ich</button>`)}
    <div class="doc-wrap"><article class="invoice-doc">
      ${docHeader(a)}
      <div class="inv-row">${recipientBlock({ name: k.name, ansprechpartner: k.ansprechpartner, strasse: k.strasse || '', plzOrt: k.plzOrt || '' }, a)}
        <table class="inv-meta"><tr><td>Datum</td><td>${fmtDate(rueck ? letzter : today())}</td></tr><tr><td>Schlüssel gesamt</td><td><b>${schluesselZahl(liste)}</b></td></tr></table></div>
      <h2 class="inv-title">Schlüsselprotokoll <span>${rueck ? 'Rückgabe' : 'Empfang'}</span></h2>
      <p class="inv-object"><b>Objekt:</b> ${esc([o.name, objAddress(o)].filter(Boolean).join(' · '))}</p>
      <p>${rueck ? `${esc(a.firma)} hat die folgenden Schlüssel an den Auftraggeber zurückgegeben:` : `${esc(a.firma)} hat für die Reinigung des Objekts die folgenden Schlüssel erhalten:`}</p>
      <table class="inv-items"><thead><tr><th>Anzahl</th><th>Schlüssel</th><th>Nummer</th><th>Erhalten am</th>${rueck ? '<th>Zurück am</th>' : ''}</tr></thead>
        <tbody>${liste.map((s) => `<tr><td>${s.anzahl}</td><td>${esc(s.art)}</td><td>${esc(s.nummer) || '–'}</td><td>${s.erhaltenAm ? fmtDate(s.erhaltenAm) : '–'}</td>${rueck ? `<td>${fmtDate(s.zurueckAm)}</td>` : ''}</tr>`).join('')}</tbody></table>
      <p>${rueck ? 'Der Auftraggeber bestätigt, dass er alle aufgeführten Schlüssel vollständig zurückerhalten hat.' : 'Die Schlüssel werden sorgfältig aufbewahrt, nicht an Unbefugte weitergegeben und nur für die vereinbarten Arbeiten benutzt. Ein Verlust wird dem Auftraggeber sofort gemeldet. Nach Ende des Auftrags werden alle Schlüssel zurückgegeben.'}</p>
      <div class="sign-row">${signSlot(sigAG, 'Datum, Unterschrift Auftraggeber')}${signSlot(sigAN, `Datum, Unterschrift ${esc(a.firma)}`)}</div>
      ${docFooter(a)}
    </article></div>
    <p class="muted small no-print">Änderst du danach etwas an diesen Schlüsseln, muss das Protokoll neu unterschrieben werden.</p>`
    : `<div class="empty">${rueck ? 'Für dieses Haus sind keine zurückgegebenen Schlüssel eingetragen.' : 'Für dieses Haus sind keine Schlüssel bei dir eingetragen.'}<br><a class="btn small mt" href="#/schluessel?objekt=${id}">Zu den Schlüsseln</a></div>`}
  `);
  if (!liste.length) return;
  const sign = (key, titel, name) => async () => {
    const sig = await signaturePad(titel, name);
    if (!sig) return;
    await DB.put('unterschriften', { id: key, ...sig });
    toast('✍️ Unterschrift gespeichert');
    router();
  };
  $('#signAG').addEventListener('click', sign(keyAG, 'Unterschrift Auftraggeber', k.ansprechpartner || ''));
  $('#signAN').addEventListener('click', sign(keyAN, 'Deine Unterschrift', S.inhaber));
  wireDocButtons(`Schlüsselprotokoll ${objLabel(o)}`, `Guten Tag${k.ansprechpartner ? ` ${k.ansprechpartner}` : ''},\n\nanbei das Schlüsselprotokoll für ${objLabel(o)}.\n\nViele Grüße\n${S.inhaber}\n${S.firma}`);
});
