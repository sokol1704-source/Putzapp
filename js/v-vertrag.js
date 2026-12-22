'use strict';

/* ---------- Vertragsfristen ---------- */
// o.vertrag:     beginn, frist (Monate), laufzeit, ende, extern (unterschrieben auf Papier)
//   laufzeit '' = unbefristet · '0' = endet automatisch · '1'…'12' = verlängert sich um so viele Monate
// o.kuendigung:  { zum, von: 'kunde' | 'ich', am }
// o.preisSeit:   Datum der letzten Preisänderung, wenn sie nicht über die Preisanpassung lief
const FRIST_WARNUNG = 45; // Tage vor dem letzten Kündigungstag
const ENDE_WARNUNG = 60; // Tage vor dem Vertragsende
const LAUFZEITEN = { '': 'Unbefristet', 0: 'Befristet, endet automatisch', 1: 'Befristet, dann je 1 Monat weiter', 3: 'Befristet, dann je 3 Monate weiter', 6: 'Befristet, dann je 6 Monate weiter', 12: 'Befristet, dann je 1 Jahr weiter' };

// Monate dazuzählen. Ein Monatsletzter bleibt ein Monatsletzter (28.2. + 1 Monat = 31.3.).
function monatePlus(iso, n) {
  const [j, m, t] = iso.split('-').map(Number);
  const ziel = lastOfMonth(isoDate(new Date(j, m - 1 + n, 1)).slice(0, 7));
  const letzter = iso === lastOfMonth(iso.slice(0, 7));
  return letzter || t > Number(ziel.slice(8)) ? ziel : `${ziel.slice(0, 8)}${pad(t)}`;
}

// Stand des Vertrags: wann er endet, bis wann gekündigt werden kann und ob gerade etwas zu tun ist
function fristInfo(o, heute = today()) {
  const k = o.kuendigung;
  const v = o.vertrag;
  if (k?.zum) {
    const tage = daysBetween(heute, k.zum);
    return tage < 0
      ? { art: 'beendet', ende: k.zum, warnung: o.aktiv !== false, titel: `Beendet am ${fmtDate(k.zum)}`, unter: 'Gekündigt' }
      : { art: 'gekuendigt', ende: k.zum, warnung: tage <= 30, titel: `Endet am ${fmtDate(k.zum)}`, unter: k.von === 'ich' ? 'Von dir gekündigt' : 'Vom Auftraggeber gekündigt' };
  }
  if (!v) return { art: 'keiner', warnung: false, titel: 'Kein Vertrag eingetragen', unter: 'Beginn und Kündigungsfrist eintragen' };
  // Aus einem angenommenen Angebot: Der Vertrag ist vorgemerkt, aber noch nicht ausgefüllt
  if (!v.beginn && !v.laufzeit) return { art: 'keiner', warnung: false, titel: 'Vertrag noch offen', unter: 'Beginn und Kündigungsfrist eintragen' };
  const frist = Number(v.frist ?? DEFAULT_VERTRAG.frist);
  if (!v.laufzeit || !v.ende) {
    const ab = v.beginn && v.beginn > heute ? v.beginn : heute;
    const ende = lastOfMonth(monatePlus(`${ab.slice(0, 7)}-01`, frist).slice(0, 7));
    return { art: 'offen', ende, warnung: false, titel: 'Läuft unbefristet', unter: `Heute gekündigt, endet er am ${fmtDate(ende)}` };
  }
  const plus = Number(v.laufzeit);
  if (!plus) {
    const tage = daysBetween(heute, v.ende);
    return tage < 0
      ? { art: 'beendet', ende: v.ende, warnung: o.aktiv !== false, titel: `Ausgelaufen am ${fmtDate(v.ende)}`, unter: 'Befristeter Vertrag' }
      : { art: 'befristet', ende: v.ende, warnung: tage <= ENDE_WARNUNG && o.fristGesehen !== v.ende, titel: `Läuft am ${fmtDate(v.ende)} aus`, unter: 'Endet ohne Kündigung' };
  }
  // Verlängerungen durchgehen, bis der letzte Kündigungstag noch vor uns liegt. Immer vom ersten Ende aus gerechnet.
  let n = 0;
  let ende = v.ende;
  while (monatePlus(ende, -frist) < heute && n < 1200) ende = monatePlus(v.ende, plus * ++n);
  const bis = monatePlus(ende, -frist);
  return { art: 'verlaengert', ende, bis, warnung: daysBetween(heute, bis) <= FRIST_WARNUNG && o.fristGesehen !== bis,
    titel: `Kündbar bis ${fmtDate(bis)}`, unter: `Sonst läuft er nach dem ${fmtDate(ende)} ${plus === 12 ? 'ein Jahr' : plus === 1 ? 'einen Monat' : `${plus} Monate`} weiter` };
}

// Seit wann der heutige Preis gilt: letzte Anpassung, sonst Vertragsbeginn oder erster Einsatz
function preisSeit(o, visits) {
  const angepasst = [...(o.preisHistorie || []).map((h) => h.ab), o.preisSeit].filter(Boolean).sort().pop();
  if (angepasst) return angepasst;
  const erster = visits.filter((v) => v.objektId === o.id).map((v) => v.datum).sort()[0];
  return erster || (o.vertrag?.beginn && o.vertrag.beginn <= today() ? o.vertrag.beginn : '');
}
const preisIstAlt = (o, visits) => {
  const seit = preisSeit(o, visits);
  return o.aktiv !== false && isMonthly(o) && !o.neuerPreis && !o.kuendigung?.zum && !!seit && monatePlus(seit, 12) <= today();
};
function dauerText(seit) {
  const [j, m, t] = seit.split('-').map(Number);
  const [J, M, T] = today().split('-').map(Number);
  const monate = (J - j) * 12 + M - m - (T < t ? 1 : 0);
  if (monate < 1) return 'gerade erst';
  if (monate < 12) return `seit ${monate} ${monate === 1 ? 'Monat' : 'Monaten'}`;
  const jahre = Math.floor(monate / 12);
  return `seit ${monate % 12 ? 'über ' : ''}${jahre} ${jahre === 1 ? 'Jahr' : 'Jahren'}`;
}

// Zeilen für „Zu erledigen“ auf der Startseite
const fristPunkte = (objects) => objects.filter((o) => o.aktiv !== false).map((o) => ({ o, f: fristInfo(o) })).filter(({ f }) => f.warnung)
  .map(({ o, f }) => ['📜', `${esc(objLabel(o))}: ${{
    verlaengert: `Vertrag kündbar bis ${fmtDate(f.bis)}`, befristet: `Vertrag läuft am ${fmtDate(f.ende)} aus`,
    gekuendigt: `Vertrag endet am ${fmtDate(f.ende)}`, beendet: `Vertrag ist seit ${fmtDate(f.ende)} beendet`,
  }[f.art]}`, `#/objekt/${o.id}/fristen`]);

// Erinnerungen fürs Handy: Termine in der Zukunft, auch wenn die App lange nicht geöffnet wird
function fristErinnerungen(objects, visits) {
  const liste = [];
  const dazu = (datum, titel, text) => { if (datum >= today()) liste.push({ datum, titel, text }); };
  for (const o of objects.filter((x) => x.aktiv !== false)) {
    const f = fristInfo(o);
    const name = objLabel(o);
    if (f.art === 'verlaengert' && o.fristGesehen !== f.bis) for (const tage of [30, 7]) dazu(addDays(f.bis, -tage), `Vertrag kündbar bis ${fmtDate(f.bis)}`, `${name}: ${f.unter}.`);
    if (f.art === 'befristet' && o.fristGesehen !== f.ende) for (const tage of [60, 14]) dazu(addDays(f.ende, -tage), `Vertrag läuft am ${fmtDate(f.ende)} aus`, `${name}: Sprich die Verlängerung an.`);
    if (f.art === 'gekuendigt') dazu(addDays(f.ende, -7), `Vertrag endet am ${fmtDate(f.ende)}`, `${name}: Schlüssel zurückgeben und letzte Rechnung schreiben.`);
    const seit = preisSeit(o, visits);
    if (seit && isMonthly(o) && !o.neuerPreis && !o.kuendigung?.zum) dazu(monatePlus(seit, 12), 'Preis prüfen', `${name}: Der Preis gilt jetzt seit einem Jahr.`);
  }
  return liste.sort((a, b) => a.datum.localeCompare(b.datum)).slice(0, 40);
}

route('/vertraege', async () => {
  const data = await loadAll();
  const zeilen = data.objects.filter((o) => o.aktiv !== false).map((o) => ({ o, f: fristInfo(o), seit: preisSeit(o, data.visits), alt: preisIstAlt(o, data.visits) }))
    .sort((a, b) => (b.f.warnung - a.f.warnung) || (b.alt - a.alt) || objLabel(a.o).localeCompare(objLabel(b.o), 'de'));
  const farbe = { keiner: '', offen: 'c-gruen', verlaengert: 'c-blau', befristet: 'c-gold', gekuendigt: 'c-orange', beendet: 'c-rot' };
  const karte = ({ o, f, seit, alt }) => `<a class="card link frist-karte" href="#/objekt/${o.id}/fristen">
    <div class="row between"><b class="karte-titel">${esc(objLabel(o))}</b>${f.warnung ? '<span class="badge bad">Handeln</span>' : ''}</div>
    <div class="muted small">${esc(kundeName(data.kmap, o.kundeId))}</div>
    <div class="info-zeile"><span class="liste-av ${f.warnung ? 'c-rot' : farbe[f.art]}">${icon('clipboard')}</span><span class="grow"><b>${f.titel}</b><small>${f.unter}</small></span></div>
    <div class="info-zeile"><span class="liste-av ${alt ? 'c-orange' : 'c-gruen'}">${icon('trendUp')}</span><span class="grow"><b>${priceLabel(o)}</b><small>${o.neuerPreis ? `Ab ${fmtDate(o.neuerPreis.ab)}: ${money(o.neuerPreis.betrag)}` : seit ? `Preis gilt ${dauerText(seit)}` : 'Noch keine Preisänderung'}</small></span></div>
  </a>`;
  const alte = zeilen.filter((z) => z.alt).length;
  render('Verträge', `
    <div class="card haus-stats">
      <div class="${zeilen.some((z) => z.f.warnung) ? 'rot' : ''}"><small>Handeln</small><b>${zeilen.filter((z) => z.f.warnung).length}</b></div>
      <div><small>Preis über 1 Jahr</small><b>${alte}</b></div>
      <div><small>Ohne Eintrag</small><b>${zeilen.filter((z) => z.f.art === 'keiner').length}</b></div>
    </div>
    ${alte ? `<a class="btn block mt" href="#/preise">${icon('trendUp')} Preise anpassen</a>` : ''}
    ${zeilen.map(karte).join('') || '<div class="empty">Noch keine Häuser.<br><a class="btn small mt" href="#/objekt/neu">+ Haus anlegen</a></div>'}
    ${zeilen.length ? '<p class="muted small">Die Daten kommen aus deinen Eintragungen. Im Zweifel gilt, was im unterschriebenen Vertrag steht.</p>' : ''}
  `);
});

// Eingabefelder für die Laufzeit, gemeinsam für Vertrag und Fristen
const laufzeitFelder = (v, gesperrt = false) => `
  <label>Laufzeit<select name="laufzeit" ${gesperrt ? 'disabled' : ''}>${['', '0', '1', '3', '6', '12'].map((w) => `<option value="${w}" ${String(v.laufzeit ?? '') === w ? 'selected' : ''}>${LAUFZEITEN[w]}</option>`).join('')}</select></label>
  <label data-ende ${v.laufzeit ? '' : 'hidden'}>Läuft zunächst bis<input type="date" name="ende" value="${esc(v.ende || '')}" ${gesperrt ? 'disabled' : ''}></label>`;

route('/objekt/:id/fristen', async ({ id }) => {
  const o = await DB.get('objects', id);
  if (!o) return go('#/vertraege', true);
  const [k, visits, sig, schluessel] = await Promise.all([DB.get('customers', o.kundeId), DB.by('visits', 'objektId', id), DB.get('unterschriften', `vertrag_${id}_ag`), DB.by('schluessel', 'objektId', id)]);
  const f = fristInfo(o);
  const v = { ...DEFAULT_VERTRAG, extern: !o.vertrag, ...o.vertrag };
  const seit = preisSeit(o, visits);
  const nochDa = schluesselZahl(schluessel.filter(beiDir));
  const kue = o.kuendigung;
  render('Vertrag', `
    <div class="card frist-stand ${f.warnung ? 'warn' : ''}">
      <small>${esc(objLabel(o))}</small><b>${f.titel}</b><span>${f.unter}</span>
      ${f.warnung && ['verlaengert', 'befristet'].includes(f.art) ? `<button class="btn light block" type="button" id="gesehen">${icon('check')} Gesehen, nicht mehr erinnern</button>` : ''}
      ${f.art === 'beendet' && o.aktiv !== false ? `<button class="btn light block" type="button" id="pause">Haus auf „pausiert“ stellen</button>` : ''}
    </div>
    ${['gekuendigt', 'beendet'].includes(f.art) && nochDa ? `<a class="card link row between" href="#/schluessel?objekt=${id}"><span>${icon('key')} Noch ${schluesselText(nochDa)} zurückgeben</span><span class="muted">›</span></a>` : ''}
    <form id="f" class="form stufen mt">
      ${abschnitt(1, 'Vertrag', `
        ${sig ? `<p class="muted small">Dieser Vertrag ist in der App unterschrieben. Laufzeit und Frist kannst du nur <a href="#/objekt/${id}/vertrag">im Vertrag</a> ändern, danach muss er neu unterschrieben werden.</p>` : ''}
        <label>Beginn<input type="date" name="beginn" value="${esc(v.beginn)}" ${sig ? 'disabled' : ''}></label>
        <label>Kündigungsfrist<select name="frist" ${sig ? 'disabled' : ''}>${[1, 2, 3, 6].map((m) => `<option value="${m}" ${Number(v.frist) === m ? 'selected' : ''}>${m} Monat${m === 1 ? '' : 'e'}</option>`).join('')}</select></label>
        ${laufzeitFelder(v, !!sig)}
        ${sig ? '' : `<label class="check"><input type="checkbox" name="extern" ${v.extern ? 'checked' : ''}> Vertrag ist schon unterschrieben (Papier oder PDF)</label>`}`)}
      ${abschnitt(2, 'Preis', `
        <label>Aktueller Preis gilt seit<input type="date" name="preisSeit" max="${today()}" value="${esc(seit)}"></label>
        <p class="muted small">Nach einem Jahr erinnert dich die App, den Preis zu prüfen.</p>`)}
      ${abschnitt(3, 'Kündigung', `
        <label class="check"><input type="checkbox" name="gekuendigt" ${kue ? 'checked' : ''}> Der Vertrag ist gekündigt</label>
        <div id="kueFelder" ${kue ? '' : 'hidden'}>
          <label>Von wem?<select name="von"><option value="kunde">Vom Auftraggeber</option><option value="ich" ${kue?.von === 'ich' ? 'selected' : ''}>Von mir</option></select></label>
          <div class="grid2"><label>Gekündigt am<input type="date" name="am" value="${esc(kue?.am || today())}"></label>
          <label>Letzter Vertragstag<input type="date" name="zum" value="${esc(kue?.zum || f.ende || '')}"></label></div>
          <p class="muted small">Danach plant die App keine Reinigungen mehr für dieses Haus.</p>
        </div>`)}
      ${speicherLeiste('fristInfo', '<button class="btn" type="submit" id="save">Speichern</button>')}
    </form>
    <a class="btn ghost block" href="#/objekt/${id}/vertrag">${icon('fileEdit')} Vertrag als PDF</a>
  `);
  const form = $('#f');
  const lesen = () => {
    const neu = structuredClone(o);
    if (!sig && (o.vertrag || form.beginn.value || form.laufzeit.value)) {
      neu.vertrag = { ...v, beginn: form.beginn.value, frist: Number(form.frist.value), laufzeit: form.laufzeit.value, ende: form.laufzeit.value ? form.ende.value : '', extern: form.extern.checked };
    }
    if (form.preisSeit.value && form.preisSeit.value !== seit) neu.preisSeit = form.preisSeit.value;
    if (form.gekuendigt.checked) neu.kuendigung = { von: form.von.value, am: form.am.value, zum: form.zum.value };
    else delete neu.kuendigung;
    return neu;
  };
  const zeigen = () => {
    form.querySelector('[data-ende]').hidden = !form.laufzeit.value;
    $('#kueFelder').hidden = !form.gekuendigt.checked;
    const n = fristInfo(lesen());
    $('#fristInfo').innerHTML = `<b>${n.titel}</b><small>${n.unter}</small>`;
  };
  form.addEventListener('input', zeigen);
  form.addEventListener('change', zeigen);
  zeigen();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.laufzeit.value && !form.ende.value) return toast('Bitte eintragen, bis wann der Vertrag läuft');
    if (form.gekuendigt.checked && !form.zum.value) return toast('Bitte den letzten Vertragstag eintragen');
    const neu = lesen();
    // Ein von Hand gesetztes früheres Datum darf nicht von der Preishistorie überdeckt werden
    if (form.preisSeit.value && form.preisSeit.value < seit && o.preisHistorie?.some((h) => h.ab > form.preisSeit.value)) return hinweis('Seit diesem Datum gab es schon eine Preisanpassung. Trage bitte ein späteres Datum ein.');
    await DB.put('objects', neu);
    if (neu.kuendigung) {
      const spaeter = (await DB.by('appointments', 'objektId', id)).filter((a) => !a.erledigt && a.datum > neu.kuendigung.zum);
      if (spaeter.length && await frage(`${spaeter.length === 1 ? 'Einen Termin' : `${spaeter.length} Termine`} nach dem Vertragsende löschen?`, { text: 'Du findest sie danach noch im Papierkorb.', ja: 'Löschen', nein: 'Behalten' })) {
        await inPapierkorb({ titel: `${spaeter.length} ${spaeter.length === 1 ? 'Termin' : 'Termine'}`, unter: objLabel(o), eintraege: spaeter.map((item) => ({ store: 'appointments', item })) });
      }
    }
    toast('✓ Vertrag gespeichert');
    scheduleNotifications(true);
    router();
  });
  $('#gesehen')?.addEventListener('click', async () => {
    o.fristGesehen = f.bis || f.ende;
    await DB.put('objects', o);
    toast('✓ Gemerkt');
    scheduleNotifications(true);
    router();
  });
  $('#pause')?.addEventListener('click', async () => {
    o.aktiv = false;
    await DB.put('objects', o);
    toast('✓ Haus pausiert');
    go(`#/objekt/${id}`);
  });
});
