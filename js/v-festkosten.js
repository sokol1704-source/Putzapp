'use strict';

/* ---------- Feste Kosten: Handy, Versicherung … kommen von selbst wieder ---------- */
// S.festeKosten: [{ id, start (Datum der ersten Ausgabe), rhythmus (Monate), ab, beschreibung, kategorie, betrag, privat, objektId, zahlung, fertig: [Datum] }]
// Die App schlägt jede fällige Zahlung vor. Eingetragen wird sie erst nach einem Tipp, weil Beträge sich ändern können.
const FK_RHYTHMEN = { 1: 'jeden Monat', 3: 'alle 3 Monate', 6: 'jedes halbe Jahr', 12: 'jedes Jahr' };

// k-te Wiederholung ab dem Startdatum. Den 31. gibt es nicht überall, dann gilt der letzte Tag des Monats.
function fkTermin(f, k) {
  const [j, m, t] = f.start.split('-').map(Number);
  const ym = isoDate(new Date(j, m - 1 + k * f.rhythmus, 1)).slice(0, 7);
  const ende = lastOfMonth(ym);
  const tag = `${ym}-${pad(t)}`;
  return tag > ende ? ende : tag;
}
function fkTermine(f, bis) {
  const out = [];
  for (let k = 0; k < 600; k++) {
    const d = fkTermin(f, k);
    if (d > bis) break;
    if (d >= f.ab && !f.fertig.includes(d)) out.push(d);
  }
  return out;
}
const festkostenFaellig = () => (S.festeKosten || []).flatMap((f) => fkTermine(f, today()).map((datum) => ({ f, datum }))).sort((a, b) => a.datum.localeCompare(b.datum));
function fkNaechste(f) {
  for (let k = 0; k < 600; k++) { const d = fkTermin(f, k); if (d > today() && d >= f.ab) return d; }
  return '';
}
const fkName = (f) => f.beschreibung || f.kategorie;

async function festkostenAnlegen(a, rhythmus) {
  const f = { id: DB.uid(), start: a.datum, ab: a.datum, rhythmus, beschreibung: a.beschreibung, kategorie: a.kategorie, betrag: a.betrag, privat: a.privat || 0, objektId: a.objektId || '', zahlung: a.zahlung, fertig: [a.datum] };
  S.festeKosten = [...(S.festeKosten || []), f];
  await saveSettings();
  return f;
}
// Als Ausgabe eintragen. Die feste Kennung verhindert, dass ein Doppeltipp zwei Ausgaben anlegt.
async function festkostenBuchen(f, datum, betrag = f.betrag) {
  const id = `fest-${f.id}-${datum}`;
  if (!await DB.get('ausgaben', id)) {
    await DB.put('ausgaben', { id, festId: f.id, datum, betrag, kategorie: f.kategorie, beschreibung: f.beschreibung, zahlung: f.zahlung, privat: f.privat, objektId: f.objektId, faellig: datum, fotoAnzahl: 0 });
  }
  if (!f.fertig.includes(datum)) f.fertig.push(datum);
}

// Hinweis oben auf Buchhaltung und Ausgaben
function festkostenHinweis() {
  const n = festkostenFaellig().length;
  return n ? `<a class="card hint" href="#/festkosten">🔁 <b>${n} feste ${n === 1 ? 'Zahlung' : 'Zahlungen'}</b> ${n === 1 ? 'wartet' : 'warten'} aufs Eintragen.</a>` : '';
}

route('/festkosten', () => {
  const liste = S.festeKosten || [];
  const offen = festkostenFaellig();
  const imJahr = liste.reduce((s, f) => s + (f.betrag * 12) / f.rhythmus, 0);
  render('Feste Kosten', `
    ${offen.length ? `<h3 class="section">Jetzt eintragen (${offen.length})</h3>
    <p class="muted small">Stimmt der Betrag? Sonst änderst du ihn vorher.</p>
    ${offen.map(({ f, datum }) => `<div class="card fk-karte" data-fk="${f.id}" data-datum="${datum}">
      <div class="info-zeile ${katFarbe(f.kategorie)}"><span class="liste-av">${icon(katSymbol(f.kategorie))}</span><span class="grow"><b>${esc(fkName(f))}</b><small>${fmtDate(datum)}</small></span>
        <label class="fk-betrag"><input type="text" inputmode="decimal" value="${centsInput(f.betrag).replace('.', ',')}" aria-label="Betrag in Euro"><span>€</span></label></div>
      <div class="quick"><button class="btn" type="button" data-buchen>${icon('check')} Eintragen</button><button class="btn ghost" type="button" data-aus>Auslassen</button></div>
    </div>`).join('')}
    ${offen.length > 1 ? `<button class="btn block" type="button" id="alle">${icon('check')} Alle ${offen.length} eintragen</button>` : ''}` : ''}
    ${liste.length ? `<h3 class="section">Deine festen Kosten</h3>
    <div class="card">${liste.map((f) => `<a class="info-zeile menue-zeile" href="#/festkosten/${f.id}"><span class="liste-av ${katFarbe(f.kategorie)}">${icon(katSymbol(f.kategorie))}</span><span class="grow"><b>${esc(fkName(f))}</b><small>${money(f.betrag)} ${FK_RHYTHMEN[f.rhythmus]}, wieder am ${fmtDate(fkNaechste(f))}</small></span><span class="muted">›</span></a>`).join('')}</div>
    <p class="muted small center">Zusammen ${money(Math.round(imJahr))} im Jahr</p>`
    : '<div class="empty">Noch keine festen Kosten.<br><span class="small">Handy, Versicherung, Software: einmal eintragen, danach erinnert dich die App an jede Zahlung.</span></div>'}
    <a class="btn ${offen.length ? 'ghost ' : ''}block mt" href="#/ausgabe/neu?fest=1">${icon('plus')} Feste Kosten anlegen</a>
  `);
  const angabe = (karte) => ({ f: liste.find((x) => x.id === karte.dataset.fk), datum: karte.dataset.datum, betrag: toCents($('.fk-betrag input', karte).value.replace(',', '.')) });
  const fertig = async (text) => { await saveSettings(); toast(text); router(); };
  let laeuft = false;
  onView('click', async (e) => {
    const karte = e.target.closest('[data-fk]');
    const alle = e.target.closest('#alle');
    if (laeuft || !(alle || (karte && e.target.closest('[data-buchen], [data-aus]')))) return;
    if (karte && e.target.closest('[data-aus]')) {
      laeuft = true;
      const { f, datum } = angabe(karte);
      f.fertig.push(datum);
      return fertig('Ausgelassen');
    }
    const gewaehlt = (alle ? [...document.querySelectorAll('.fk-karte')] : [karte]).map(angabe);
    if (gewaehlt.some((x) => !(x.betrag > 0))) return hinweis('Bitte überall einen Betrag eintragen.');
    laeuft = true;
    for (const x of gewaehlt) await festkostenBuchen(x.f, x.datum, x.betrag);
    haptik('erfolg');
    await fertig(gewaehlt.length === 1 ? '✓ Ausgabe eingetragen' : `✓ ${gewaehlt.length} Ausgaben eingetragen`);
  });
});

route('/festkosten/:id', ({ id }) => {
  const f = (S.festeKosten || []).find((x) => x.id === id);
  if (!f) return go('#/festkosten', true);
  render('Feste Kosten ändern', `
    <form id="f" class="form stufen">
      ${abschnitt(1, 'Was und wie viel?', `
        <label>Bezeichnung<input name="beschreibung" value="${esc(f.beschreibung)}" placeholder="z. B. Handyvertrag"></label>
        <div class="grid2"><label>Betrag (€) *<input name="betrag" type="number" step="0.01" min="0.01" inputmode="decimal" required value="${centsInput(f.betrag)}"></label>
        <label>Wie oft?<select name="rhythmus">${Object.entries(FK_RHYTHMEN).map(([n, t]) => `<option value="${n}" ${Number(n) === f.rhythmus ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
        <label>Kategorie<select name="kategorie">${KATEGORIEN.map((k) => `<option ${k === f.kategorie ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
        <p class="muted small">Gilt für alle kommenden Zahlungen. Schon eingetragene Ausgaben bleiben, wie sie sind.</p>`, `seit ${fmtDate(f.start)}`)}
      <button class="btn danger ghost block" type="button" id="del">Beenden</button>
      ${speicherLeiste('fkInfo', '<button class="btn" type="submit">Speichern</button>')}
    </form>
  `);
  const form = $('#f');
  const info = () => { $('#fkInfo').innerHTML = `<b>${money(toCents(form.betrag.value))}</b><small>${FK_RHYTHMEN[form.rhythmus.value]}</small>`; };
  form.addEventListener('input', info);
  form.addEventListener('change', info);
  info();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const rhythmus = Number(form.rhythmus.value);
    // Neuer Rhythmus gilt ab heute, sonst kämen Zahlungen aus der Vergangenheit dazu
    if (rhythmus !== f.rhythmus) f.ab = today();
    Object.assign(f, { beschreibung: form.beschreibung.value.trim(), betrag: toCents(form.betrag.value), rhythmus, kategorie: form.kategorie.value });
    await saveSettings();
    toast('✓ Gespeichert');
    go('#/festkosten', true);
  });
  $('#del').addEventListener('click', async () => {
    if (!await frage(`„${fkName(f)}“ beenden?`, { text: 'Die App schlägt diese Zahlung nicht mehr vor. Schon eingetragene Ausgaben bleiben.', ja: 'Beenden', gefahr: true })) return;
    S.festeKosten = S.festeKosten.filter((x) => x.id !== f.id);
    await saveSettings();
    toast('Beendet');
    go('#/festkosten', true);
  });
});
