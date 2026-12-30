'use strict';

/* ---------- Globale Suche: Auftraggeber, Häuser, Rechnungen, Angebote, Ausgaben, Material ---------- */
const SUCHE_GRUPPEN = [['alle', 'Alle'], ['kunden', 'Auftraggeber'], ['haeuser', 'Häuser'], ['rechnungen', 'Rechnungen'], ['angebote', 'Angebote'], ['ausgaben', 'Ausgaben'], ['einnahmen', 'Einnahmen'], ['material', 'Material'], ['aufgaben', 'Aufgaben']];

route('/suche', async (_, q) => {
  const [customers, objects, invoices, angebote, ausgaben, material, aufgaben, einnahmen] = await Promise.all(
    ['customers', 'objects', 'invoices', 'angebote', 'ausgaben', 'material', 'aufgaben', 'einnahmen'].map((s) => DB.all(s)),
  );
  const kmap = Object.fromEntries(customers.map((c) => [c.id, c]));
  const norm = (v) => String(v ?? '').toLowerCase();
  let term = (q.q || '').trim();
  let gruppe = 'alle';
  let nurOffen = false;

  // Nur die Trefferliste wird neu gezeichnet, damit das Eingabefeld den Fokus behält
  const results = () => {
    const hit = (...fields) => fields.some((f) => norm(f).includes(norm(term)));
    if (term.length < 2) {
      const offen = invoices.filter((i) => i.status === 'offen').length;
      return `<h3 class="section">Schnell finden</h3><div class="card">
        ${menueZeile('#/objekte', 'building', 'c-gruen', 'Alle Häuser', `${objects.length} angelegt`)}
        ${menueZeile('#/kunden', 'users', 'c-lila', 'Alle Auftraggeber', `${customers.length} angelegt`)}
        ${menueZeile('#/rechnungen?filter=offen', 'receipt', 'c-gold', 'Offene Rechnungen', offen ? `${offen} offen` : 'alles bezahlt')}
        ${menueZeile('#/fotos', 'camera', 'c-blau', 'Fotos', 'nach Haus und Monat')}
      </div><p class="muted small center">Tippe mindestens zwei Buchstaben, z. B. einen Namen, eine Straße oder eine Rechnungsnummer.</p>`;
    }
    const show = (key) => gruppe === 'alle' || gruppe === key;
    const groups = [
      ['kunden', '👥 Auftraggeber', customers.filter((c) => hit(c.name, c.ansprechpartner, c.strasse, c.plzOrt, c.email, c.telefon)).map((c) => ({
        href: `#/kunde/${c.id}`, title: c.name, sub: [c.ansprechpartner, c.plzOrt].filter(Boolean).join(' · ') }))],
      ['haeuser', '🏢 Häuser', objects.filter((o) => hit(o.name, o.strasse, o.plzOrt, o.zugang, o.vorOrtName, o.notizen, kundeName(kmap, o.kundeId))).map((o) => ({
        href: `#/objekt/${o.id}`, title: objLabel(o), sub: `${objAddress(o)} · ${kundeName(kmap, o.kundeId)}` }))],
      ['rechnungen', '🧾 Rechnungen', invoices.filter((i) => (!nurOffen || i.status === 'offen') && hit(i.nummer, i.kunde?.name, i.objekte?.map((o) => o.name).join(' '), i.notiz)).map((i) => ({
        href: `#/rechnung/${i.id}`, title: i.nummer, sub: `${i.kunde?.name ?? ''} · ${fmtDate(i.datum)} · ${money(i.summe)}` }))],
      ['angebote', '📝 Angebote', angebote.filter((a) => (!nurOffen || a.status === 'offen') && hit(a.nummer, a.empfaenger?.name, a.objekt?.strasse)).map((a) => ({
        href: `#/angebot/${a.id}`, title: a.nummer, sub: `${a.empfaenger?.name ?? ''} · ${money(a.monatspreis)}/Monat` }))],
      ['ausgaben', '💸 Ausgaben', ausgaben.filter((a) => hit(a.beschreibung, a.kategorie)).map((a) => ({
        href: `#/ausgabe/${a.id}`, title: a.beschreibung || a.kategorie, sub: `${fmtDate(a.datum)} · ${money(a.betrag)}` }))],
      ['einnahmen', '💶 Andere Einnahmen', einnahmen.filter((e) => hit(e.beschreibung, einnahmeArt(e).name)).map((e) => ({
        href: `#/einnahme/${e.id}`, title: e.beschreibung || einnahmeArt(e).name, sub: `${fmtDate(e.datum)} · ${money(e.betrag)}` }))],
      ['material', '🧴 Material', material.filter((m) => hit(m.name, m.notiz, m.kategorie)).map((m) => ({
        href: '#/material?tab=lager', title: m.name, sub: `${fmtNum(m.bestand)} ${m.einheit} auf Lager` }))],
      ['aufgaben', '📋 Aufgaben', aufgabenSort(aufgaben).filter((a) => hit(a.titel, a.notiz)).map((a) => ({
        href: `#/aufgabe/${a.id}`, title: a.titel, sub: a.erledigt ? `erledigt am ${fmtDate(a.erledigt)}` : fristText(a) }))],
    ].filter(([key, , list]) => show(key) && list.length);
    const total = groups.reduce((sum, [, , l]) => sum + l.length, 0);
    if (!total) return `<div class="empty">Keine Treffer für „${esc(term)}“${gruppe !== 'alle' || nurOffen ? '. Versuche, den Filter zu ändern.' : '.'}</div>`;
    const STIL = { kunden: ['users', 'c-lila'], haeuser: ['building', 'c-gruen'], rechnungen: ['receipt', 'c-gold'], angebote: ['fileEdit', 'c-orange'], ausgaben: ['euro', 'c-rot'], einnahmen: ['euro', 'c-gruen'], material: ['package', 'c-blau'], aufgaben: ['clipboard', 'c-orange'] };
    return `<p class="muted small">${total} Treffer für „${esc(term)}“</p>` + groups.map(([key, title, list]) => `<h3 class="section">${title} (${list.length})</h3>
      <div class="card treffer-karte">${list.slice(0, 20).map((r) => `<a class="info-zeile search-hit" href="${r.href}"><span class="liste-av ${STIL[key][1]}">${icon(STIL[key][0])}</span><span class="grow"><b>${hl(r.title, term)}</b><small>${hl(r.sub, term)}</small></span><span class="muted">›</span></a>`).join('')}</div>`).join('');
  };

  render('Suche', `
    <form id="sf" class="search-bar" role="search" onsubmit="return false">
      <input type="search" value="${esc(term)}" placeholder="Name, Adresse, Rechnungsnummer …" enterkeyhint="search" aria-label="Suchen">
    </form>
    <div class="chips mt" id="chips">${SUCHE_GRUPPEN.map(([key, label]) => `<button type="button" data-g="${key}" class="${key === gruppe ? 'active' : ''}">${label}</button>`).join('')}</div>
    <label class="check small mt"><input type="checkbox" id="nurOffen" ${nurOffen ? 'checked' : ''}> Nur offene Rechnungen & Angebote</label>
    <div id="res">${results()}</div>
  `, { tab: '', back: true });
  const input = $('#sf input');
  if (!term) input.focus();
  const update = () => { $('#res').innerHTML = results(); };
  input.addEventListener('input', (e) => { term = e.target.value.trim(); update(); });
  $('#chips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-g]');
    if (!chip) return;
    gruppe = chip.dataset.g;
    $('#chips').querySelectorAll('[data-g]').forEach((x) => x.classList.toggle('active', x === chip));
    update();
  });
  $('#nurOffen').addEventListener('change', (e) => { nurOffen = e.target.checked; update(); });
});

// Trefferwort hervorheben (nur sicher escapt)
function hl(text, term) {
  const s = String(text ?? '');
  if (!term) return esc(s);
  const i = s.toLowerCase().indexOf(term.toLowerCase());
  if (i < 0) return esc(s);
  return `${esc(s.slice(0, i))}<mark>${esc(s.slice(i, i + term.length))}</mark>${esc(s.slice(i + term.length))}`;
}

/* ---------- Fotosuche: alle Fotos nach Haus und Monat ---------- */
route('/fotos', async (_, q) => {
  const [photos, visits, maengel, ausgaben, objects, zaehler, einnahmen] = await Promise.all(['photos', 'visits', 'maengel', 'ausgaben', 'objects', 'zaehler', 'einnahmen'].map((s) => DB.all(s)));
  // Wem gehört ein Foto? Einsatz, Mangel oder Ausgabe (mit Datum und Haus)
  const herkunft = new Map();
  visits.forEach((v) => herkunft.set(v.id, { datum: v.datum, objektId: v.objektId, href: `#/einsatz/${v.id}` }));
  maengel.forEach((m) => herkunft.set(m.id, { datum: m.datum, objektId: m.objektId, href: `#/mangel/${m.id}` }));
  ausgaben.forEach((a) => herkunft.set(a.id, { datum: a.datum, objektId: '', href: `#/ausgabe/${a.id}` }));
  einnahmen.forEach((e) => herkunft.set(e.id, { datum: e.datum, objektId: '', href: `#/einnahme/${e.id}` }));
  const zaehlerVon = new Map(zaehler.map((z) => [z.id, z]));
  const fotoVon = (p) => {
    const z = zaehlerVon.get(p.visitId); // Zählerfoto: typ ist der Stichtag
    return z ? { datum: z.staende?.[p.typ]?.datum || p.typ, objektId: z.objektId, href: `#/zaehler/${z.id}?stichtag=${p.typ}` } : herkunft.get(p.visitId);
  };
  const haus = q.haus || '';
  const monat = q.monat || '';
  const treffer = photos
    .map((p) => ({ p, h: fotoVon(p) }))
    .filter((x) => x.h && (!haus || x.h.objektId === haus) && (!monat || x.h.datum.startsWith(monat)))
    .sort((a, b) => b.h.datum.localeCompare(a.h.datum));
  const gruppen = new Map();
  treffer.forEach((x) => { if (!gruppen.has(x.h.datum)) gruppen.set(x.h.datum, []); gruppen.get(x.h.datum).push(x); });

  render('Fotos', `
    <form class="card form" id="ff">
      <div class="grid2">
        <label>Haus<select name="haus"><option value="">Alle Häuser</option>${objects.map((o) => `<option value="${o.id}" ${o.id === haus ? 'selected' : ''}>${esc(objLabel(o))}</option>`).join('')}</select></label>
        <label>Monat<input type="month" name="monat" value="${esc(monat)}"></label>
      </div>
    </form>
    <p class="muted small">${treffer.length} Foto${treffer.length === 1 ? '' : 's'}${treffer.length > 300 ? ' – die ersten 300 werden angezeigt' : ''}</p>
    ${[...gruppen].slice(0, 40).map(([datum, liste]) => `<h3 class="section">${fmtDateLong(datum)}</h3>
      <div class="foto-grid">${liste.slice(0, 12).map(({ p, h }) => `<a href="${h.href}"><img src="${p.url || (p.url = objUrl(p.blob))}" alt="" loading="lazy"></a>`).join('')}</div>`).join('')
      || '<div class="empty">Keine Fotos für diese Auswahl.</div>'}
  `, { tab: '', back: true });
  $('#ff').addEventListener('change', () => {
    const fd = new FormData($('#ff'));
    go(`#/fotos?haus=${fd.get('haus')}&monat=${fd.get('monat')}`, true);
  });
});
