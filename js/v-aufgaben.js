'use strict';

/* ---------- Aufgaben: Anfragen der Hausverwaltung mit Frist ---------- */
// aufgaben: { titel, objektId ('' = ohne Haus), faellig ('' = ohne Frist), notiz, erstellt, erledigt ('' oder Datum) }
// Fotos (z. B. Bildschirmfoto der E-Mail) hängen wie überall über visitId an der Aufgabe.
const AUFGABE_VORLAUF = 7; // so viele Tage vor der Frist steht sie einzeln auf der Startseite

const aufgabenSort = (liste) => [...liste].sort((a, b) => (a.faellig || '9').localeCompare(b.faellig || '9') || a.erstellt.localeCompare(b.erstellt));
const aufgabenOffen = async () => aufgabenSort((await DB.all('aufgaben')).filter((a) => !a.erledigt));
const aufgabeSpaet = (a) => !a.erledigt && !!a.faellig && a.faellig < today();
function fristText(a) {
  if (!a.faellig) return 'ohne Frist';
  const d = daysBetween(today(), a.faellig);
  if (d < 0) return `${-d} ${d === -1 ? 'Tag' : 'Tage'} überfällig`;
  if (d === 0) return 'heute fällig';
  if (d === 1) return 'bis morgen';
  return `bis ${fmtDate(a.faellig)}${d <= 14 ? `, noch ${d} Tage` : ''}`;
}

// Hinweise für die Startseite: Dringendes einzeln, der Rest in einer Zeile
function aufgabenPunkte(offen, omap) {
  const nah = offen.filter((a) => a.faellig && daysBetween(today(), a.faellig) <= AUFGABE_VORLAUF);
  const rest = offen.length - nah.length;
  return [
    ...nah.map((a) => ['📋', `${esc(a.titel)}${omap[a.objektId] ? `, ${esc(objLabel(omap[a.objektId]))}` : ''} (${fristText(a)})`, `#/aufgabe/${a.id}`]),
    rest > 0 && ['📋', `${rest} ${nah.length ? 'weitere ' : ''}${rest === 1 ? 'Aufgabe' : 'Aufgaben'} offen`, '#/aufgaben'],
  ].filter(Boolean);
}

const aufgabeZeile = (a, omap, mitHaus = true) => `<div class="heute-zeile aufgabe-zeile ${aufgabeSpaet(a) ? 'spaet' : ''} ${a.erledigt ? 'fertig' : ''}">
  <button class="rund hell" type="button" data-haken="${a.id}" aria-label="${a.erledigt ? 'Wieder öffnen' : 'Erledigt'}: ${esc(a.titel)}">${icon(a.erledigt ? 'repeat' : 'check')}</button>
  <a class="heute-info" href="#/aufgabe/${a.id}"><span class="grow"><b>${esc(a.titel)}</b><small>${a.erledigt ? `erledigt am ${fmtDate(a.erledigt)}` : `<span class="aufgabe-frist">${fristText(a)}</span>`}${mitHaus && a.objektId ? ` · ${esc(objLabel(omap[a.objektId]))}` : ''}</small></span><span class="muted">›</span></a>
</div>`;

async function aufgabeHaken(id, erledigt) {
  const a = await DB.get('aufgaben', id);
  if (!a) return;
  await DB.put('aufgaben', { ...a, erledigt: erledigt ? today() : '' });
  scheduleNotifications(true);
  if (erledigt) { haptik('erfolg'); toast('✓ Erledigt', { knopf: 'Rückgängig', fn: () => aufgabeHaken(id, false) }); } else toast('Aufgabe ist wieder offen');
  router();
}
// Haken in Listen (Aufgabenseite und Hausseite)
const aufgabenKlick = (e) => {
  const b = e.target.closest('[data-haken]');
  if (!b || b.disabled) return;
  b.disabled = true;
  aufgabeHaken(b.dataset.haken, !b.closest('.fertig'));
};

route('/aufgaben', async () => {
  const [alle, objects] = await Promise.all([DB.all('aufgaben'), DB.all('objects')]);
  const omap = Object.fromEntries(objects.map((o) => [o.id, o]));
  const offen = aufgabenSort(alle.filter((a) => !a.erledigt));
  const fertig = alle.filter((a) => a.erledigt).sort((a, b) => b.erledigt.localeCompare(a.erledigt));
  render('Aufgaben', `
    <a class="btn block" href="#/aufgabe/neu">${icon('plus')} Neue Aufgabe</a>
    ${offen.length ? `<h3 class="section">Offen (${offen.length})</h3><div class="card">${offen.map((a) => aufgabeZeile(a, omap)).join('')}</div>`
    : `<div class="empty">Nichts offen.<br><span class="small">Schreibt dir die Hausverwaltung, trag hier ein, was sie bis wann braucht. Die App erinnert dich daran.</span></div>`}
    ${fertig.length ? `<details class="card grp"><summary>${icon('checkSquare')}<span class="grow"><b>Erledigt (${fertig.length})</b></span></summary><div class="grp-body">${fertig.slice(0, 50).map((a) => aufgabeZeile(a, omap)).join('')}</div></details>` : ''}
  `, { tab: 'mehr', back: true });
  onView('click', aufgabenKlick);
});

async function aufgabeForm(a, q) {
  const isNew = !a;
  const data = await loadAll();
  a = a || { id: DB.uid(), titel: '', objektId: data.omap[q.objekt] ? q.objekt : '', faellig: '', notiz: '', erstellt: new Date().toISOString(), erledigt: '' };
  const existing = isNew ? [] : await DB.by('photos', 'visitId', a.id);
  const pending = [];
  const haeuser = data.objects.filter((o) => o.aktiv !== false || o.id === a.objektId);
  const zurueck = () => (q.objekt && isNew ? `#/objekt/${q.objekt}` : '#/aufgaben');
  const schnell = [['Heute', 0], ['Morgen', 1], ['1 Woche', 7], ['2 Wochen', 14]];
  render(isNew ? 'Neue Aufgabe' : 'Aufgabe', `
    <form id="f" class="form stufen">
      ${abschnitt(1, 'Was ist zu tun?', `
        <label>Aufgabe *<input name="titel" required maxlength="120" value="${esc(a.titel)}" placeholder="z. B. Zählerstände schicken" autocomplete="off"></label>
        <label>Haus<select name="objektId"><option value="">Kein bestimmtes Haus</option>${haeuser.map((o) => `<option value="${o.id}" ${o.id === a.objektId ? 'selected' : ''}>${esc(objLabel(o))}</option>`).join('')}</select></label>`)}
      ${abschnitt(2, 'Bis wann?', `
        <label>Frist (freiwillig)<input type="date" name="faellig" value="${esc(a.faellig)}"></label>
        <div class="chips" id="fristen">${schnell.map(([t, n]) => `<button type="button" data-frist="${addDays(today(), n)}">${t}</button>`).join('')}<button type="button" data-frist="">Keine</button></div>`)}
      ${abschnitt(3, 'Notiz und Foto', `
        <label>Notiz (freiwillig)<textarea name="notiz" rows="3" placeholder="z. B. wer es braucht und was genau">${esc(a.notiz)}</textarea></label>
        <div id="photos"></div>`, 'z. B. ein Bildschirmfoto der E-Mail')}
      ${isNew ? '' : `<button class="btn ghost block" type="button" id="haken">${icon(a.erledigt ? 'repeat' : 'check')} ${a.erledigt ? 'Wieder öffnen' : 'Als erledigt abhaken'}</button>
      <button class="btn danger ghost block" type="button" id="del">Aufgabe löschen</button>`}
      ${speicherLeiste('aufgabeInfo', '<button class="btn" type="submit" id="save">Speichern</button>')}
    </form>
  `);
  photoEditor($('#photos'), existing, pending, [['aufgabe', 'Fotos']]);
  const f = $('#f');
  const info = () => {
    const wert = { ...a, faellig: f.faellig.value };
    $('#aufgabeInfo').innerHTML = `<b>${esc(f.titel.value.trim() || 'Aufgabe fehlt')}</b><small>${a.erledigt ? `erledigt am ${fmtDate(a.erledigt)}` : fristText(wert)}</small>`;
    $('#fristen').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.frist === f.faellig.value));
  };
  f.addEventListener('input', info);
  f.addEventListener('change', info);
  $('#fristen').addEventListener('click', (e) => { const b = e.target.closest('[data-frist]'); if (b) { f.faellig.value = b.dataset.frist; info(); } });
  info();
  const speichern = async (extra = {}) => {
    Object.assign(a, { titel: f.titel.value.trim(), objektId: f.objektId.value, faellig: f.faellig.value, notiz: f.notiz.value.trim() }, extra);
    await savePhotos(a.id, pending);
    await DB.put('aufgaben', a);
    scheduleNotifications(true);
  };
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!f.titel.value.trim()) return toast('Bitte eintragen, was zu tun ist');
    if ($('#save').disabled) return;
    $('#save').disabled = true;
    await speichern();
    toast('✓ Aufgabe gespeichert');
    go(zurueck(), true);
  });
  // Abhaken nimmt auch gerade geänderte Angaben mit
  $('#haken')?.addEventListener('click', async (e) => {
    if (!f.titel.value.trim()) return toast('Bitte eintragen, was zu tun ist');
    e.currentTarget.disabled = true;
    const auf = !!a.erledigt;
    await speichern({ erledigt: auf ? '' : today() });
    if (!auf) haptik('erfolg');
    toast(auf ? 'Aufgabe ist wieder offen' : '✓ Erledigt');
    go('#/aufgaben', true);
  });
  $('#del')?.addEventListener('click', async () => {
    if (!await frage('Aufgabe löschen?', { gefahr: true, ja: 'Löschen' })) return;
    await inPapierkorb({ titel: 'Aufgabe', unter: a.titel, eintraege: [{ store: 'aufgaben', item: await DB.get('aufgaben', a.id) }], fotos: await fotoIds(a.id) });
    scheduleNotifications(true);
    go('#/aufgaben', true);
  });
}
route('/aufgabe/neu', (_, q) => aufgabeForm(null, q));
route('/aufgabe/:id', async ({ id }, q) => {
  const a = await DB.get('aufgaben', id);
  if (!a) return go('#/aufgaben', true);
  return aufgabeForm(a, q);
});

// Erinnerungen auf dem Handy: am Abend vorher und am Tag der Frist um 8 Uhr
function aufgabenErinnerungen(offen, omap, hh, mm) {
  const wann = (datum, h, m) => { const d = parseISO(datum); d.setHours(h, m, 0, 0); return d; };
  return offen.filter((a) => a.faellig && a.faellig >= today()).slice(0, 20).flatMap((a, n) => {
    const text = [a.titel, omap[a.objektId] && objLabel(omap[a.objektId])].filter(Boolean).join(' · ');
    return [[8000 + n, 'Aufgabe bis morgen', wann(addDays(a.faellig, -1), hh, mm)], [8100 + n, 'Aufgabe heute fällig', wann(a.faellig, 8, 0)]]
      .filter(([, , at]) => at > new Date())
      .map(([id, title, at]) => ({ id, title, body: text, schedule: { at: at.toISOString(), allowWhileIdle: true } }));
  });
}
