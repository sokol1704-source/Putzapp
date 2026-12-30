'use strict';

/* ---------- Zählerablesung zum Stichtag (meist 31.12.) für die Hausverwaltung ---------- */
// zaehler: { objektId, bereich: 'allgemein' | 'einzel', art, nummer, standort, einheit,
//            staende: { [stichtag]: { stand, datum, notiz, grund } } }
//   stand bleibt genau so stehen, wie er eingetippt wurde. Mit „grund“ war der Zähler nicht ablesbar.
//   Fotos gehören über visitId zum Zähler, ihr „typ“ ist der Stichtag.
// Am Haus: objektNr (Nummer bei der Hausverwaltung), ablesung: { [stichtag]: { notiz, gesendet } }
const ZAEHLER_ARTEN = [
  ['Strom', 'kWh'], ['Strom HT (Tag)', 'kWh'], ['Strom NT (Nacht)', 'kWh'], ['Kaltwasser', 'm³'], ['Warmwasser', 'm³'], ['Gas', 'm³'],
  ['Wärme / Heizung', 'kWh'], ['Gartenwasser', 'm³'], ['Heizöl (Tankstand)', 'Liter'], ['Photovoltaik', 'kWh'],
];
const ZAEHLER_EINHEITEN = ['kWh', 'MWh', 'm³', 'Liter', 'Einheiten'];
const ZAEHLER_BEREICH = { allgemein: 'Allgemeinzähler', einzel: 'Einzelzähler' };
const ZAEHLER_GRUENDE = ['Kein Zugang', 'Zähler nicht gefunden', 'Anzeige nicht lesbar'];
// Im ersten Halbjahr geht es noch um das letzte Jahresende
const standardStichtag = () => `${Number(today().slice(0, 4)) - (today().slice(5, 7) <= '06' ? 1 : 0)}-12-31`;
// Stichtag, mit dem an diesem Haus wirklich abgelesen wird: Wer den 30.12. statt des 31.12. nimmt, soll überall den 30.12. sehen.
// Zählt nur rund um das übliche Datum (45 Tage). Es gewinnt der Tag mit den meisten Ständen, bei Gleichstand der übliche.
function hausStichtag(o, zaehler) {
  const st = standardStichtag();
  const zs = zaehler.filter((z) => z.objektId === o.id);
  const punkte = (d) => 2 * zs.filter((z) => zaehlerFertig(z, d)).length + (o.ablesung?.[d]?.gesendet ? 1 : 0);
  const tage = [...new Set([...zs.flatMap((z) => Object.keys(z.staende || {})), ...Object.keys(o.ablesung || {})])]
    .filter((d) => d >= addDays(st, -45) && d <= addDays(st, 45)).sort();
  return tage.reduce((best, d) => (punkte(d) > punkte(best) ? d : best), st);
}
const zaehlerStand = (z, stichtag) => z.staende?.[stichtag] || {};
const zaehlerFertig = (z, stichtag) => { const s = zaehlerStand(z, stichtag); return !!(s.stand || s.grund); };
const vorigerStand = (z, stichtag) => {
  const d = Object.keys(z.staende || {}).filter((x) => x < stichtag && z.staende[x].stand).sort().pop();
  return d ? z.staende[d] : null;
};
// Nur zum Vergleichen: „12.345,6“, „12345,6“ und „12345.6“ meinen dasselbe
const standZahl = (s) => {
  const t = String(s).replace(/\s/g, '');
  return parseFloat(t.includes(',') || /^[1-9]\d{0,2}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t);
};
const zaehlerSortiert = (liste) => [...liste].sort((a, b) => a.bereich.localeCompare(b.bereich) || (a.standort || '').localeCompare(b.standort || '', 'de', { numeric: true }) || a.art.localeCompare(b.art, 'de') || a.nummer.localeCompare(b.nummer));

function zaehlerDoc(o, k, stichtag, liste, fotos, notiz) {
  const gelesen = liste.filter((z) => zaehlerStand(z, stichtag).stand);
  const ohne = liste.filter((z) => !zaehlerStand(z, stichtag).stand);
  const tage = [...new Set(gelesen.map((z) => zaehlerStand(z, stichtag).datum))].sort();
  const kachel = (n, eins, viele) => `<div><b>${n}</b><span>${n === 1 ? eins : viele}</span></div>`;
  const vorher = gelesen.some((z) => vorigerStand(z, stichtag));
  const tabelle = (bereich) => {
    const zs = gelesen.filter((z) => z.bereich === bereich);
    if (!zs.length) return '';
    return `<h3 class="bericht-haus">${ZAEHLER_BEREICH[bereich]}</h3>
      <table class="inv-items zaehler-tabelle ${vorher ? 'mit-vorher' : ''}"><thead><tr><th>Zählerart</th><th>Zählernummer</th><th>Standort</th>${vorher ? '<th class="r">Vorher</th>' : ''}<th class="r">Zählerstand</th><th class="r">Abgelesen am</th></tr></thead>
      <tbody>${zs.map((z) => {
        const s = zaehlerStand(z, stichtag);
        const v = vorigerStand(z, stichtag);
        return `<tr><td><b>${esc(z.art)}</b>${s.notiz ? `<br><span class="doc-muted">${esc(s.notiz)}</span>` : ''}</td><td>${esc(z.nummer) || '–'}</td><td>${esc(z.standort)}</td>
          ${vorher ? `<td class="r">${v ? `${esc(v.stand)}<br><span class="doc-muted">${fmtDate(v.datum)}</span>` : '–'}</td>` : ''}
          <td class="r nowrap"><b class="zaehler-stand">${esc(s.stand)}</b> ${esc(z.einheit)}</td><td class="r nowrap">${fmtDate(s.datum)}</td></tr>`;
      }).join('')}</tbody></table>`;
  };
  const bilder = liste.flatMap((z) => (fotos[z.id] || []).map((p) => ({ z, p })));
  return `<article class="invoice-doc bericht zaehler-doc">
    ${docHeader()}
    <div class="inv-row">${recipientBlock(k)}
      <table class="inv-meta">
        ${o.objektNr ? `<tr><td>Objekt-Nr.</td><td><b>${esc(o.objektNr)}</b></td></tr>` : ''}
        <tr><td>Stichtag</td><td><b>${fmtDate(stichtag)}</b></td></tr>
        ${tage.length ? `<tr><td>Abgelesen am</td><td>${fmtDate(tage[0])}${tage.length > 1 ? ` – ${fmtDate(tage[tage.length - 1])}` : ''}</td></tr>` : ''}
        <tr><td>Abgelesen von</td><td>${esc(S.inhaber)}</td></tr>
      </table></div>
    <h2 class="inv-title">Zählerablesung <span>zum ${fmtDate(stichtag)}</span></h2>
    <p class="zaehler-haus"><b>Liegenschaft:</b> ${esc(objAddress(o) || objLabel(o))}${o.objektNr ? ` · Objekt-Nr. ${esc(o.objektNr)}` : ''}</p>
    <p>Guten Tag${k.ansprechpartner ? ` ${esc(k.ansprechpartner)}` : ''},</p>
    <p>hier sind die Zählerstände der Liegenschaft zum Stichtag ${fmtDate(stichtag)}.${tage.some((d) => d !== stichtag) ? ' Das tatsächliche Ablesedatum steht bei jedem Zähler.' : ''}</p>
    <div class="bericht-zahlen">
      ${kachel(gelesen.length, 'Zähler abgelesen', 'Zähler abgelesen')}
      ${Object.keys(ZAEHLER_BEREICH).map((b) => [gelesen.filter((z) => z.bereich === b).length, ZAEHLER_BEREICH[b]]).filter(([n]) => n).map(([n, t]) => kachel(n, t, t)).join('')}
      ${ohne.length ? kachel(ohne.length, 'nicht abgelesen', 'nicht abgelesen') : ''}
    </div>
    ${tabelle('allgemein')}${tabelle('einzel')}
    ${ohne.length ? `<h3 class="bericht-haus">Nicht abgelesen</h3>
      <table class="inv-items"><thead><tr><th>Zählerart</th><th>Zählernummer</th><th>Standort</th><th>Grund</th></tr></thead>
      <tbody>${ohne.map((z) => { const s = zaehlerStand(z, stichtag); return `<tr><td><b>${esc(z.art)}</b></td><td>${esc(z.nummer) || '–'}</td><td>${esc(z.standort)}</td><td><b class="bericht-offen">${esc(s.grund || 'noch offen')}</b>${s.notiz ? `<br>${esc(s.notiz)}` : ''}</td></tr>`; }).join('')}</tbody></table>` : ''}
    ${notiz ? `<p class="bericht-notiz">${nl2br(notiz)}</p>` : ''}
    <p>Bei Fragen melden Sie sich gern${S.telefon ? ` unter ${esc(S.telefon)}` : ''}.</p>
    <p>Mit freundlichen Grüßen<br>${esc(S.inhaber)}</p>
    ${bilder.length ? `<h3 class="bericht-haus">Fotos der Zähler</h3>
      <div class="zaehler-fotos">${bilder.map(({ z, p }) => { const s = zaehlerStand(z, stichtag); return `<figure><img src="${p.url ||= objUrl(p.blob)}" alt=""><figcaption><b>${esc(z.art)}${z.nummer ? ` · ${esc(z.nummer)}` : ''}</b><br>${esc(z.standort)}${s.stand ? ` · ${esc(s.stand)} ${esc(z.einheit)}` : ''}</figcaption></figure>`; }).join('')}</div>` : ''}
    ${docFooter()}
  </article>`;
}

/* ---------- Alle Häuser ---------- */
route('/zaehler', async () => {
  const [data, alle] = await Promise.all([loadAll(), DB.all('zaehler')]);
  const haeuser = data.objects.filter((o) => o.aktiv !== false || alle.some((z) => z.objektId === o.id));
  render('Zählerablesung', `
    <p class="muted">Zählerstände zum Jahresende eintragen und als PDF an die Hausverwaltung schicken.</p>
    ${haeuser.length ? `<div class="card">${haeuser.map((o) => {
      const zs = alle.filter((z) => z.objektId === o.id);
      const st = hausStichtag(o, alle);
      const fertig = zs.filter((z) => zaehlerFertig(z, st)).length;
      const gesendet = o.ablesung?.[st]?.gesendet;
      return menueZeile(`#/objekt/${o.id}/zaehler`, 'gauge', !zs.length ? 'c-indigo' : fertig === zs.length ? 'c-gruen' : 'c-gold', esc(objLabel(o)),
        !zs.length ? 'Noch keine Zähler eingetragen' : `${fertig} von ${zs.length} abgelesen zum ${fmtDate(st)}${gesendet ? ` · weitergegeben am ${fmtDate(gesendet)}` : ''}`);
    }).join('')}</div>` : '<div class="empty">Noch keine Häuser.<br><a class="btn small mt" href="#/objekt/neu">+ Haus anlegen</a></div>'}
  `);
});

/* ---------- Ein Haus: Zählerliste, Angaben und PDF ---------- */
route('/objekt/:id/zaehler', async ({ id }, q) => {
  const o = await DB.get('objects', id);
  if (!o) return go('#/zaehler', true);
  const k = (await DB.get('customers', o.kundeId)) || { name: '' };
  const liste = zaehlerSortiert(await DB.by('zaehler', 'objektId', id));
  const st = q.stichtag || hausStichtag(o, liste);
  const offen = liste.filter((z) => !zaehlerFertig(z, st));
  const angaben = o.ablesung?.[st] || {};
  const fotos = {};
  for (const z of liste) fotos[z.id] = (await DB.by('photos', 'visitId', z.id)).filter((p) => p.typ === st);
  const fotoZahl = liste.reduce((s, z) => s + fotos[z.id].length, 0);
  const neu = `#/zaehler/neu?objekt=${id}&stichtag=${st}`;
  const zeile = (z) => {
    const s = zaehlerStand(z, st);
    return `<a class="info-zeile zaehler-karte" href="#/zaehler/${z.id}?stichtag=${st}"><span class="liste-av ${s.stand ? 'c-gruen' : s.grund ? 'c-rot' : 'c-gold'}">${icon(s.stand ? 'check' : 'gauge')}</span>
      <span class="grow"><b>${esc(z.art)}</b><small>${esc([z.standort, z.nummer && `Nr. ${z.nummer}`].filter(Boolean).join(' · '))}</small>
        ${s.stand ? `<span class="zaehler-wert"><b>${esc(s.stand)} ${esc(z.einheit)}</b><small>${fmtDate(s.datum)}${fotos[z.id].length ? ' · mit Foto' : ''}</small></span>` : `<small class="zaehler-fehlt">${esc(s.grund || 'Stand fehlt')}</small>`}</span><span class="muted">›</span></a>`;
  };
  render('Zählerablesung', `
    <div class="card no-print form">
      <b>${esc(objLabel(o))}</b>
      <div class="grid2 mt">
        <label>Stichtag<input type="date" id="stichtag" value="${esc(st)}"></label>
        <label>Objekt-Nr.<input id="objektNr" value="${esc(o.objektNr || '')}" placeholder="z. B. 4711" autocomplete="off"></label>
      </div>
    </div>
    ${Object.entries(ZAEHLER_BEREICH).map(([b, t]) => { const zs = liste.filter((z) => z.bereich === b); return zs.length ? `<h3 class="section no-print">${t}</h3><div class="card no-print">${zs.map(zeile).join('')}</div>` : ''; }).join('')}
    ${liste.length ? '' : `<div class="empty">Noch keine Zähler.<br><span class="small">Trage jeden Zähler einmal ein. Nächstes Jahr fehlt dann nur noch der neue Stand.</span></div>`}
    <div class="no-print">
      ${offen.length ? `<a class="btn block" href="#/zaehler/${offen[0].id}?stichtag=${st}">${icon('gauge')} Weiter ablesen (${offen.length} offen)</a>` : ''}
      <a class="btn ${liste.length ? 'ghost' : ''} block" href="${neu}">+ Zähler hinzufügen</a>
    </div>
    ${liste.length ? `<h3 class="section no-print">PDF für die Hausverwaltung</h3>
    <div class="card no-print form">
      <label>Hinweis (freiwillig)<textarea id="notiz" rows="2" placeholder="z. B. Wohnung 3 war nicht zugänglich.">${esc(angaben.notiz || '')}</textarea></label>
      <div class="quick"><button class="btn ${offen.length ? 'ghost' : ''}" id="sendPdf">📤 Als PDF senden</button><button class="btn ghost" id="print">🖨️ Drucken</button></div>
      ${angaben.gesendet ? `<p class="small">${icon('check')} Weitergegeben am ${fmtDate(angaben.gesendet)}</p>` : ''}
      <button class="btn ghost block" type="button" id="gegeben">${angaben.gesendet ? 'Doch noch nicht weitergegeben' : `${icon('check')} Schon weitergegeben`}</button>
      ${fotoZahl ? `<p class="muted small">${fotoZahl} ${fotoZahl === 1 ? 'Foto ist' : 'Fotos sind'} in der PDF.</p>` : ''}
    </div>
    <div class="doc-wrap" id="docWrap"></div>` : ''}
  `);
  // Frisch laden und der Reihe nach speichern, sonst überschreiben sich zwei schnelle Eingaben
  let schlange = Promise.resolve();
  const merken = (fn) => (schlange = schlange.then(async () => { const h = await DB.get('objects', id); fn(h); await DB.put('objects', h); }).catch((e) => toast(`Nicht gespeichert: ${e.message}`)));
  const merkeAngabe = (neueWerte) => merken((h) => { h.ablesung = { ...h.ablesung, [st]: { ...h.ablesung?.[st], ...neueWerte } }; });
  const zeichnen = () => { const w = $('#docWrap'); if (w) w.innerHTML = zaehlerDoc(o, k, st, liste, fotos, $('#notiz').value.trim()); };
  zeichnen();
  $('#stichtag').addEventListener('change', (e) => { if (e.target.value) go(`#/objekt/${id}/zaehler?stichtag=${e.target.value}`, true); });
  // Schon beim Tippen speichern: Mit der Zurück-Taste geht sonst die letzte Eingabe verloren
  $('#objektNr').addEventListener('input', (e) => { const nr = e.target.value.trim(); o.objektNr = nr; zeichnen(); merken((h) => { h.objektNr = nr; }); });
  $('#notiz')?.addEventListener('input', (e) => { zeichnen(); merkeAngabe({ notiz: e.target.value.trim() }); });
  const adresse = objAddress(o) || objLabel(o);
  const name = `Zählerablesung ${fmtDate(st)} ${objLabel(o)}${o.objektNr ? ` Objekt ${o.objektNr}` : ''}`;
  $('#print')?.addEventListener('click', () => printPage(name));
  $('#sendPdf')?.addEventListener('click', async () => {
    if (offen.length && !await frage(`${offen.length} ${offen.length === 1 ? 'Zähler hat' : 'Zähler haben'} noch keinen Stand. Trotzdem senden?`, { titel: 'Noch nicht fertig', ja: 'Trotzdem senden' })) return;
    const nr = o.objektNr ? ` (Objekt-Nr. ${o.objektNr})` : '';
    await sharePdf($('.zaehler-doc'), `Zählerablesung ${fmtDate(st)} ${objLabel(o)}${o.objektNr ? ` Objekt ${o.objektNr}` : ''}`,
      `Guten Tag${k.ansprechpartner ? ` ${k.ansprechpartner}` : ''},\n\nanbei die Zählerablesung zum ${fmtDate(st)} für die Liegenschaft ${adresse}${nr}.\n\nViele Grüße\n${S.inhaber}\n${S.firma}`);
    await merkeAngabe({ gesendet: today() });
    router();
  });
  $('#gegeben')?.addEventListener('click', async () => {
    await merkeAngabe({ gesendet: angaben.gesendet ? '' : today() });
    if (!angaben.gesendet) haptik('erfolg');
    toast(angaben.gesendet ? 'Steht wieder auf der Startseite' : '✓ Als weitergegeben gemerkt');
    router();
  });
});

/* ---------- Ein Zähler: Angaben, Stand und Foto ---------- */
async function zaehlerForm(z, q) {
  const isNew = !z;
  const o = await DB.get('objects', (isNew ? q.objekt : z.objektId) || '');
  if (!o) return go('#/zaehler', true);
  const st = q.stichtag || hausStichtag(o, await DB.by('zaehler', 'objektId', o.id));
  const zurueck = `#/objekt/${o.id}/zaehler?stichtag=${st}`;
  z = z || { id: DB.uid(), objektId: o.id, bereich: q.bereich === 'einzel' ? 'einzel' : 'allgemein', art: ZAEHLER_ARTEN.some(([a]) => a === q.art) ? q.art : 'Strom', nummer: '', standort: '', einheit: '', staende: {} };
  const s = zaehlerStand(z, st);
  const vorher = vorigerStand(z, st);
  const andere = (await DB.by('zaehler', 'objektId', o.id)).filter((x) => x.id !== z.id);
  const eigene = !ZAEHLER_ARTEN.some(([a]) => a === z.art);
  const existing = isNew ? [] : (await DB.by('photos', 'visitId', z.id)).filter((p) => p.typ === st);
  const pending = [];
  const auswahl = (werte, wert) => werte.map((x) => `<option value="${esc(x)}" ${x === wert ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const einheitVon = (art) => ZAEHLER_ARTEN.find(([a]) => a === art)?.[1] || 'Einheiten';
  const orte = [...new Set(['Keller', 'Hausanschlussraum', 'Heizungsraum', 'Treppenhaus', 'Außenbereich', ...andere.map((x) => x.standort).filter(Boolean)])];
  render(isNew ? 'Neuer Zähler' : 'Zähler', `
    <form id="f" class="form stufen">
      ${abschnitt(1, 'Welcher Zähler?', `
        <div class="typ-knoepfe">${Object.entries({ allgemein: 'Allgemein', einzel: 'Wohnung' }).map(([v, t]) => `<label class="typ-knopf ${z.bereich === v ? 'on' : ''}"><input type="radio" name="bereich" value="${v}" ${z.bereich === v ? 'checked' : ''} hidden><span>${icon(v === 'einzel' ? 'home' : 'building')}</span>${t}</label>`).join('')}</div>
        <div class="zaehler-art"><label>Zählerart<select name="art">${auswahl(ZAEHLER_ARTEN.map(([a]) => a), z.art)}<option value="" ${eigene ? 'selected' : ''}>Anderer …</option></select></label>
        <label>Einheit<select name="einheit">${auswahl(ZAEHLER_EINHEITEN, z.einheit || einheitVon(z.art))}</select></label></div>
        <label id="eigeneArt" ${eigene ? '' : 'hidden'}>Bezeichnung<input name="eigene" value="${eigene ? esc(z.art) : ''}" placeholder="z. B. Aufzugstrom"></label>
        <label>Zählernummer<input name="nummer" value="${esc(z.nummer)}" placeholder="steht auf dem Zähler" autocomplete="off" autocapitalize="characters"></label>
        <label>Standort *<input name="standort" required list="zaehlerOrte" value="${esc(z.standort)}" placeholder="z. B. Keller oder Wohnung 2" autocomplete="off"></label>
        <datalist id="zaehlerOrte">${orte.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`, esc(objLabel(o)))}
      ${abschnitt(2, 'Zählerstand', `
        <label class="check schalter-zeile ${s.grund ? 'on' : ''}"><input type="checkbox" name="nicht" ${s.grund ? 'checked' : ''}><span class="grow"><b>Nicht ablesbar</b><small>z. B. kein Zugang zur Wohnung</small></span></label>
        <label id="grundFeld">Grund<select name="grund">${auswahl([...new Set([...ZAEHLER_GRUENDE, ...(s.grund ? [s.grund] : [])])], s.grund)}</select></label>
        <div class="grid2" id="standFeld"><label>Stand (<span id="einheitText"></span>)<input name="stand" class="zaehler-eingabe" inputmode="decimal" value="${esc(s.stand || '')}" placeholder="z. B. 12345,6" autocomplete="off"></label>
        <label>Abgelesen am<input type="date" name="datum" max="${today()}" value="${esc(s.datum || today())}"></label></div>
        ${vorher ? `<p class="muted small">Voriger Stand: ${esc(vorher.stand)} ${esc(z.einheit)} am ${fmtDate(vorher.datum)}</p>` : ''}
        <label>Bemerkung (freiwillig)<input name="notiz" value="${esc(s.notiz || '')}" placeholder="z. B. Zähler wurde getauscht"></label>`, `zum ${fmtDate(st)}`)}
      ${abschnitt(3, 'Foto vom Zähler', '<div id="photos"></div>', 'kommt mit in die PDF')}
      <button class="btn ghost block" type="submit" value="weiter">Speichern und nächster Zähler</button>
      ${isNew ? '' : '<button class="btn danger ghost block" type="button" id="del">Zähler löschen</button>'}
      ${speicherLeiste('zaehlerInfo', '<button class="btn" type="submit" id="save">Speichern</button>')}
    </form>
  `);
  photoEditor($('#photos'), existing, pending, [[st, 'Fotos']]);
  const f = $('#f');
  const art = () => f.art.value || f.eigene.value.trim();
  const info = () => {
    f.querySelectorAll('.typ-knopf').forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
    const nicht = f.nicht.checked;
    f.querySelector('.schalter-zeile').classList.toggle('on', nicht);
    $('#eigeneArt').hidden = !!f.art.value;
    $('#grundFeld').hidden = !nicht;
    $('#standFeld').hidden = nicht;
    $('#einheitText').textContent = f.einheit.value;
    $('#zaehlerInfo').innerHTML = `<b>${nicht ? esc(f.grund.value) : f.stand.value.trim() ? `${esc(f.stand.value.trim())} ${esc(f.einheit.value)}` : 'Stand fehlt'}</b><small>${esc([art() || 'Zähler', f.standort.value.trim()].filter(Boolean).join(' · '))}</small>`;
  };
  f.art.addEventListener('change', () => { if (f.art.value) f.einheit.value = einheitVon(f.art.value); });
  f.addEventListener('input', info);
  f.addEventListener('change', info);
  info();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const weiter = e.submitter?.value === 'weiter';
    const t = (n) => f[n].value.trim();
    const nicht = f.nicht.checked;
    if (!art()) return toast('Bitte eintragen, was für ein Zähler es ist');
    if (!nicht && t('stand') && !/^\d[\d.,\s]*$/.test(t('stand'))) return hinweis('Der Zählerstand darf nur Ziffern und ein Komma enthalten.');
    if (!nicht && t('stand') && !f.datum.value) return toast('Bitte das Ablesedatum eintragen');
    if (!nicht && vorher && t('stand') && standZahl(t('stand')) < standZahl(vorher.stand)
      && !await frage(`Der neue Stand ${t('stand')} ist kleiner als der vorige (${vorher.stand}). Stimmt das?`, { titel: 'Bitte nochmal schauen', ja: 'Ja, stimmt' })) return;
    if (t('nummer') && andere.some((x) => x.nummer === t('nummer') && x.art === art())
      && !await frage(`Den Zähler Nr. ${t('nummer')} (${art()}) gibt es bei diesem Haus schon. Trotzdem speichern?`, { titel: 'Doppelter Zähler?', ja: 'Trotzdem speichern' })) return;
    f.querySelectorAll('[type=submit]').forEach((b) => { b.disabled = true; });
    Object.assign(z, { bereich: f.bereich.value, art: art(), nummer: t('nummer'), standort: t('standort'), einheit: f.einheit.value });
    z.staende = { ...z.staende, [st]: nicht ? { grund: f.grund.value, notiz: t('notiz') } : { stand: t('stand'), datum: f.datum.value, notiz: t('notiz') } };
    await savePhotos(z.id, pending);
    await DB.put('zaehler', z);
    toast('✓ Zähler gespeichert');
    if (!weiter) return go(zurueck, true);
    const naechster = zaehlerSortiert(andere).find((x) => !zaehlerFertig(x, st));
    if (naechster) return go(`#/zaehler/${naechster.id}?stichtag=${st}`, true);
    if (!isNew) { toast('✓ Alle Zähler abgelesen'); return go(zurueck, true); }
    const ziel = `#/zaehler/neu?objekt=${o.id}&stichtag=${st}&bereich=${z.bereich}&art=${encodeURIComponent(z.art)}`;
    if (location.hash === ziel) router(); else go(ziel, true);
  });
  $('#del')?.addEventListener('click', async () => {
    if (!await frage('Zähler löschen?', { text: 'Alle Stände und Fotos dieses Zählers kommen mit in den Papierkorb.', gefahr: true, ja: 'Löschen' })) return;
    await inPapierkorb({ titel: `Zähler ${z.art}`, unter: `${z.standort} · ${objLabel(o)}`, eintraege: [{ store: 'zaehler', item: await DB.get('zaehler', z.id) }], fotos: await fotoIds(z.id) });
    go(zurueck, true);
  });
}
route('/zaehler/neu', (_, q) => zaehlerForm(null, q));
route('/zaehler/:id', async ({ id }, q) => {
  const z = await DB.get('zaehler', id);
  if (!z) return go('#/zaehler', true);
  return zaehlerForm(z, q);
});
