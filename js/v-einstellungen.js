'use strict';

/* ---------- Einstellungen ---------- */
route('/einstellungen', async () => {
  const field = (name, label, attrs = '') => `<label>${label}<input name="${name}" value="${esc(S[name])}" ${attrs}></label>`;
  const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : false;
  const gruppe = (titel, inhalt, { offen = false, klasse = '' } = {}) => `<details class="card grp ${klasse}" ${offen ? 'open' : ''}>
      <summary>${titel}</summary>
      <div class="grp-body">${inhalt}</div>
    </details>`;
  const unter = (titel) => `<div class="grp-sub">${titel}</div>`;

  const komplett = settingsComplete();
  render('Einstellungen', `
    <div class="card profil">
      <img src="icons/icon.svg" alt="">
      <div class="grow"><b>${esc(S.firma || 'Firma')}</b><small>${esc(S.inhaber || 'Inhaber fehlt')}${S.plzOrt ? ` · ${esc(S.plzOrt.replace(/^\d{5}\s*/, ''))}` : ''}</small>
        <span class="badge ${komplett ? 'ok' : 'warn'}">${komplett ? '✓ Rechnungsdaten vollständig' : 'Firmendaten unvollständig'}</span></div>
    </div>
    <div class="card menue">
      ${menueZeile('#/leistungen', 'tag', 'c-gruen', 'Leistungen & Preise', `${S.leistungen.length} Zusatzleistungen`)}
      ${menueZeile('#/buchhaltung/tipps', 'bulb', 'c-orange', 'Tipps & Infos', 'Steuer, ELSTER, Fristen')}
    </div>

    <form id="f" class="form">
      ${gruppe('🏷️ Firma & Rechnungen', `
        ${unter('Firma (erscheint auf Rechnungen)')}
        ${field('firma', 'Firmenname *', 'required')}
        ${field('slogan', 'Slogan (unter dem Namen)')}
        ${field('inhaber', 'Inhaber (Vor- und Nachname) *')}
        ${field('strasse', 'Straße & Hausnr. *')}
        ${field('plzOrt', 'PLZ & Ort *')}
        <div class="grid2">${field('telefon', 'Telefon', 'type="tel"')}${field('email', 'E-Mail', 'type="email"')}</div>
        ${field('steuernummer', 'Steuernummer (vom Finanzamt) *')}
        ${unter('Bankverbindung')}
        ${field('bank', 'Bank')}
        <div class="grid2">${field('iban', 'IBAN')}${field('bic', 'BIC')}</div>
        <label>Kontoinhaber, genau wie bei der Bank<input name="kontoinhaber" value="${esc(S.kontoinhaber || '')}" placeholder="${esc(S.inhaber || '')}"></label>
        <label class="check"><input type="checkbox" name="giroCode" ${S.giroCode !== false ? 'checked' : ''}> QR-Code zum Überweisen auf Rechnungen</label>
        ${unter('Rechnungen & neue Häuser')}
        <div class="grid2">
          <label>Standard-Abrechnung
            <select name="abrechnung">
              <option value="monat" ${S.abrechnung === 'monat' ? 'selected' : ''}>Monatspauschale</option>
              <option value="stunde" ${S.abrechnung === 'monat' ? '' : 'selected'}>Nach Stunden</option>
            </select>
          </label>
          <label>Standard-Monatspauschale (€)<input name="monatspauschale" type="number" step="0.01" min="0" inputmode="decimal" value="${centsInput(S.monatspauschale)}"></label>
        </div>
        <div class="grid2">
          <label>Standard-Stundensatz (€)<input name="stundensatz" type="number" step="0.01" min="0" inputmode="decimal" value="${centsInput(S.stundensatz)}"></label>
          <label>Zahlungsziel (Tage)<input name="zahlungsziel" type="number" min="0" value="${esc(S.zahlungsziel)}"></label>
        </div>
        <div class="grid2">
          ${field('nrPrefix', 'Nummernkreis-Präfix')}
          <label>Erste Rechnungsnr. im Jahr<input name="nrStart" type="number" min="1" value="${esc(S.nrStart)}"></label>
        </div>
        <label>Steuer-Rücklage (% vom Gewinn, Richtwert)<input name="steuerRuecklage" type="number" min="0" max="100" inputmode="numeric" value="${esc(S.steuerRuecklage ?? 25)}"></label>
        <p class="muted small">Format: ${esc(S.nrPrefix)}-${new Date().getFullYear()}-001. Die Nummern werden lückenlos fortlaufend vergeben. Als Kleinunternehmer musst du keine E-Rechnung ausstellen – die PDF reicht.</p>
        <button class="btn block" type="submit">Speichern</button>
      `)}
    </form>

    ${gruppe('🔔 Erinnerungen & Wetter', `
      ${NATIVE ? `<label class="check"><input type="checkbox" id="notif" ${S.benachrichtigungen !== false ? 'checked' : ''}> Am Vorabend an die Häuser von morgen erinnern</label>
      <label>Uhrzeit der Erinnerung<input type="time" id="notifTime" value="${esc(S.erinnerungUhrzeit || '19:00')}"></label>
      <p class="muted small">Bei Häusern mit Winterdienst warnt die App zusätzlich am Vorabend vor Schnee und Glätte.${S.geplanteErinnerungen != null ? ` Aktuell geplant: ${S.geplanteErinnerungen} Erinnerungen.` : ''}</p>
      <button class="btn ghost small" type="button" id="testNotif">Test-Benachrichtigung</button>` : '<p class="muted small">Erinnerungen und Glätte-Warnungen gibt es in der Android-App.</p>'}
      <label class="mt">Ort für die Wettervorhersage
        <div class="row gap"><input id="wOrt" value="${esc(S.wetterOrt?.name || '')}" placeholder="z. B. Mannheim"><button class="btn small" type="button" id="wSearch">Suchen</button></div>
      </label>
    `)}

    ${NATIVE ? gruppe('📱 Widget', `
      <p>Zeigt auf dem Startbildschirm das nächste Haus und startet mit einem Tipp die Zeitmessung.</p>
      <button class="btn block" type="button" id="widgetNeu">${icon('smartphone')} Widget hinzufügen</button>
      <p class="muted small">Klappt das nicht: lange auf eine freie Stelle im Startbildschirm drücken, „Widgets“ wählen und PURE TOTH suchen. Den Namen des Hauses sieht dort jeder, der dein entsperrtes Handy in der Hand hat. Türcodes zeigt das Widget nie.</p>
    `) : ''}

    ${gruppe('💾 Datensicherung', `
      ${NATIVE ? (S.cloud ? `<div class="info-zeile"><span class="liste-av c-${S.cloud.fehler || S.cloud.lokal ? 'rot' : 'gruen'}">${icon(S.cloud.fehler || S.cloud.lokal ? 'alertCircle' : 'cloud')}</span>
          <span class="grow"><b>${esc(S.cloud.ort || 'Speicherort gewählt')}</b><small>${S.cloud.letzte ? `Zuletzt ${esc(whenLabel(S.cloud.letzte))}${S.cloud.bytes ? ` · ${fmtNum(Math.max(0.1, Math.round(S.cloud.bytes / 104857.6) / 10))} MB` : ''}` : 'Noch nicht gesichert'}</small></span></div>
        ${S.cloud.fehler ? `<p class="small danger-text">${esc(S.cloud.fehler)}</p>` : ''}
        ${S.cloud.lokal ? '<p class="small danger-text">Dieser Ort liegt auf dem Handy. Geht das Handy verloren, ist auch die Sicherung weg. Wähle besser Google Drive.</p>' : ''}
        <label>Automatisch sichern<select id="cloudTakt"><option value="">jeden Tag beim Öffnen der App</option><option value="1" ${S.cloud.woechentlich ? 'selected' : ''}>jede Woche</option></select></label>
        <div class="quick"><button class="btn" type="button" id="cloudJetzt">${icon('cloud')} Jetzt sichern</button><button class="btn ghost" type="button" id="cloudWahl">Ort ändern</button></div>
        <button class="btn ghost small mt" type="button" id="cloudAus">Ausschalten</button>`
      : `<p class="small">Alle Daten und Fotos liegen <b>nur auf diesem Handy</b>. Wähle einmal einen Ort in Google Drive, danach sichert die App dort jeden Tag von selbst.</p>
        <button class="btn block" type="button" id="cloudWahl">${icon('cloud')} In Google Drive sichern</button>
        <p class="muted small">Im nächsten Fenster links oben auf das Menü ☰ tippen, „Drive“ wählen und dann „Speichern“.</p>`)
      : '<p class="small">Alle Daten und Fotos liegen <b>nur auf diesem Gerät</b>. Erstelle regelmäßig eine Sicherung und speichere sie z. B. in Google Drive. Rechnungen musst du aufbewahren.</p>'}
      ${unter('Zusätzlich')}
      ${NATIVE ? `<label class="check"><input type="checkbox" id="autoBk" ${S.autoSicherung !== false ? 'checked' : ''}> Jede Woche auch auf dem Handy sichern</label>
      <p class="muted small">${S.letzteAutoSicherung ? `Letzte automatische Sicherung: ${fmtDateLong(S.letzteAutoSicherung)} · ${esc(S.autoSicherungOrt || '')}` : 'Noch keine automatische Sicherung.'}${S.autoSicherungFehler ? ` <span class="danger-text">Fehler: ${esc(S.autoSicherungFehler)}</span>` : ''}</p>
      <button class="btn ghost small" type="button" id="autoNow">Jetzt auf dem Handy sichern</button>` : ''}
      <p class="muted small">Letzte Sicherung zum Teilen: ${S.letzteSicherung ? fmtDateLong(S.letzteSicherung) : 'noch nie'}${est ? ` · Speicher: ${(est.usage / 1048576).toFixed(1)} MB` : ''}${persisted ? ' · dauerhaft gespeichert ✓' : ''}</p>
      <div class="quick">
        <button class="btn" id="export">⬇️ Sicherung erstellen</button>
        <label class="btn ghost">⬆️ Wiederherstellen<input type="file" id="import" accept="application/json,.json" hidden></label>
      </div>
    `)}

    ${gruppe('📷 Fotos', `
      <label class="check"><input type="checkbox" id="fotoStempel" ${S.fotoStempel !== false ? 'checked' : ''}> Datum, Uhrzeit und Haus ins Foto schreiben</label>
      <label class="check"><input type="checkbox" id="vibration" ${S.vibration !== false ? 'checked' : ''}> Beim Tippen leicht vibrieren</label>
      <p class="muted small">Gilt für Fotos bei Einsätzen, Mängeln und Winterdienst. Gut als Nachweis gegenüber Hausverwaltungen.</p>
    `)}

    ${gruppe('🔒 Sicherheit', `
      ${NATIVE ? `<label class="check"><input type="checkbox" id="appSperre" ${S.appSperre ? 'checked' : ''}> App mit Fingerabdruck sperren</label>
      <p class="muted small">Nach 30 Sekunden im Hintergrund fragt die App nach Fingerabdruck oder Gerätesperre.</p>` : '<p class="muted small">Die Sperre gibt es in der Android-App.</p>'}
    `)}

    ${gruppe('⚠️ Gefahrenbereich', `
      <p>Setzt die App auf null zurück: Kunden, Objekte, Einsätze, Fotos, Rechnungen, Angebote, Finanzen, Material und Einstellungen werden auf diesem Handy gelöscht.</p>
      <p class="danger-text">Das lässt sich nicht rückgängig machen. Erstelle vorher eine Sicherung.</p>
      <button class="btn danger block" type="button" id="factoryReset">Alles löschen und neu beginnen</button>
    `, { klasse: 'gefahr' })}

    <p class="muted small center">PURE TOTH · Version 4.7.2</p>
  `);

  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    for (const key of ['firma', 'slogan', 'inhaber', 'strasse', 'plzOrt', 'telefon', 'email', 'steuernummer', 'bank', 'iban', 'bic', 'kontoinhaber', 'nrPrefix']) S[key] = fd.get(key).trim();
    S.iban = S.iban.toUpperCase();
    S.giroCode = !!fd.get('giroCode');
    S.stundensatz = toCents(fd.get('stundensatz'));
    S.abrechnung = fd.get('abrechnung');
    S.monatspauschale = toCents(fd.get('monatspauschale'));
    S.zahlungsziel = Number(fd.get('zahlungsziel')) || 0;
    S.nrStart = Math.max(1, Number(fd.get('nrStart')) || 1);
    S.steuerRuecklage = Math.min(100, Math.max(0, Number(fd.get('steuerRuecklage')) || 0));
    await saveSettings();
    toast('✓ Einstellungen gespeichert');
    if (S.iban && !ibanOk(S.iban)) hinweis('Bitte die IBAN prüfen. Die Prüfziffer passt nicht, wahrscheinlich ist ein Zeichen falsch. Bis dahin erscheint kein QR-Code auf den Rechnungen.');
  });
  $('#export').addEventListener('click', exportBackup);
  $('#widgetNeu')?.addEventListener('click', async () => {
    const r = await native('Widget', 'anheften', {}).catch(() => null);
    if (!r?.ok) hinweis('Dein Startbildschirm erlaubt das nicht direkt. Drücke lange auf eine freie Stelle, wähle „Widgets“ und suche PURE TOTH.');
  });
  const cloudStart = async () => {
    toast('Sicherung läuft…');
    const ok = await cloudSicherung(true);
    toast(ok ? `✓ Gesichert: ${S.cloud.ort}` : S.cloud?.fehler ? 'Sicherung fehlgeschlagen' : 'Noch keine Häuser angelegt, es gibt nichts zu sichern');
    if (location.hash.startsWith('#/einstellungen')) router();
  };
  $('#cloudWahl')?.addEventListener('click', async () => {
    try {
      const r = await native('Backup', 'choose', { name: CLOUD_DATEI });
      await cloudLaeuft; // läuft noch eine Sicherung an den alten Ort, erst abwarten
      S.cloud = { ort: r.place, lokal: r.local, woechentlich: S.cloud?.woechentlich || false };
      await saveSettings();
      await cloudStart();
    } catch (e) { if (!isCancel(e)) hinweis(e.message); }
  });
  $('#cloudJetzt')?.addEventListener('click', cloudStart);
  $('#cloudTakt')?.addEventListener('change', async (e) => { S.cloud.woechentlich = !!e.target.value; await saveSettings(); toast('✓ Gespeichert'); });
  $('#cloudAus')?.addEventListener('click', async () => {
    if (!await frage('Automatische Sicherung ausschalten? Die vorhandene Datei bleibt erhalten.', { ja: 'Ausschalten' })) return;
    await native('Backup', 'forget', {}).catch(() => {});
    S.cloud = null;
    await saveSettings();
    router();
  });
  $('#notif')?.addEventListener('change', async (e) => { S.benachrichtigungen = e.target.checked; await saveSettings(); scheduleNotifications(true); });
  $('#notifTime')?.addEventListener('change', async (e) => { S.erinnerungUhrzeit = e.target.value || '19:00'; await saveSettings(); scheduleNotifications(true); toast('✓ Gespeichert'); });
  $('#testNotif')?.addEventListener('click', testNotification);
  $('#autoBk')?.addEventListener('change', async (e) => { S.autoSicherung = e.target.checked; await saveSettings(); });
  $('#autoNow')?.addEventListener('click', async () => { toast('Sicherung läuft…'); toast((await autoBackup(true)) ? '✓ Gesichert in ' + S.autoSicherungOrt : 'Sicherung fehlgeschlagen'); });
  $('#wSearch').addEventListener('click', async () => {
    const name = $('#wOrt').value.trim();
    if (!name) return;
    try {
      const hit = await geocode(name);
      if (!hit) return toast('Ort nicht gefunden');
      S.wetterOrt = hit;
      await saveSettings();
      $('#wOrt').value = hit.name;
      toast(`✓ Wetter für ${hit.name}`);
    } catch {
      toast('Keine Internetverbindung');
    }
  });
  $('#import').addEventListener('change', (e) => e.target.files[0] && importBackup(e.target.files[0]));
  $('#factoryReset').addEventListener('click', factoryReset);
  $('#fotoStempel')?.addEventListener('change', async (e) => { S.fotoStempel = e.target.checked; await saveSettings(); });
  $('#vibration')?.addEventListener('change', async (e) => { S.vibration = e.target.checked; await saveSettings(); haptik('mittel'); });
  $('#appSperre')?.addEventListener('change', async (e) => { S.appSperre = e.target.checked; await saveSettings(); toast(S.appSperre ? '🔒 Sperre aktiv' : 'Sperre aus'); });
});

async function factoryReset() {
  if (!await frage('Alle Daten auf diesem Gerät löschen und die App auf Werkseinstellungen zurücksetzen?')) return;
  if ((await frage('Zur Bestätigung bitte LÖSCHEN eingeben', { eingabe: 'LÖSCHEN', ja: 'Endgültig löschen', gefahr: true })) !== 'LÖSCHEN') return toast('Nichts gelöscht');
  if (NATIVE) await native('Backup', 'forget', {}).catch(() => {});
  for (const s of DB.stores) await DB.clear(s);
  toast('✓ Alles gelöscht – die App startet neu');
  location.hash = '#/';
  setTimeout(() => location.reload(), 600);
}

route('/leistungen', () => {
  const list = S.leistungen.map((l) => ({ ...l }));
  const draw = () => {
    $('#items').innerHTML = list.map((l, i) => `<div class="card pos" data-i="${i}">
      <div class="row between"><input data-k="name" value="${esc(l.name)}" placeholder="Bezeichnung" aria-label="Bezeichnung">
        <button type="button" class="icon-btn" data-rm="${i}" aria-label="Leistung entfernen">✕</button></div>
      <div class="grid3">
        <label>Preis (€)<input type="number" step="0.01" min="0" inputmode="decimal" data-k="preis" value="${centsInput(l.preis)}"></label>
        <label>pro<input data-k="einheit" list="units" value="${esc(l.einheit)}"></label>
        <label>Art<select data-k="art">
          ${[['arbeit', 'Arbeit'], ['fahrt', 'Fahrt'], ['material', 'Material']].map(([v, t]) => `<option value="${v}" ${l.art === v ? 'selected' : ''}>${t}</option>`).join('')}
        </select></label>
      </div>
    </div>`).join('') || '<div class="empty small">Noch keine Leistungen.</div>';
  };
  render('Leistungen & Preise', `
    <p class="muted small">Diese Zusatzleistungen kannst du beim Einsatz abhaken. Sie werden dann automatisch zusätzlich zur Pauschale bzw. zu den Stunden berechnet.</p>
    ${unitsDatalist()}
    <div id="items" class="form"></div>
    <button type="button" class="btn ghost block" id="add">+ Leistung hinzufügen</button>
    <button type="button" class="btn block" id="save">Speichern</button>
    <a class="btn ghost block" href="#/leistungsverzeichnis">📄 Leistungsverzeichnis als PDF</a>
    <button type="button" class="btn ghost block" id="reset">Vorlagen für Mehrfamilienhäuser laden</button>
    <details class="mt"><summary>💡 Woher kommen die Vorschlagspreise?</summary>
      <div class="card small mt">Richtwerte für ein Kleingewerbe ohne Umsatzsteuer. Treppenhausreinigung kostet bei Firmen meist 25–80 € pro Etage und Monat (wöchentlich), für ein kleines Mehrfamilienhaus 80–250 € im Monat – zzgl. 19 % USt. Mülltonnen-Service ca. 2–4 € pro Tonne und Leerung. Passe die Preise an deine Region an.</div>
    </details>
  `);
  draw();
  $('#items').addEventListener('input', (e) => {
    const key = e.target.dataset.k;
    if (!key) return;
    const l = list[e.target.closest('[data-i]').dataset.i];
    l[key] = key === 'preis' ? toCents(e.target.value) : e.target.value;
  });
  $('#items').addEventListener('change', (e) => { if (e.target.dataset.k === 'art') list[e.target.closest('[data-i]').dataset.i].art = e.target.value; });
  $('#items').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm]');
    if (!rm) return;
    rm.closest('.pos').classList.add('leaving');
    setTimeout(() => { list.splice(Number(rm.dataset.rm), 1); draw(); }, 200);
  });
  $('#add').addEventListener('click', () => {
    list.push({ id: DB.uid(), name: '', preis: 0, einheit: 'pauschal', art: 'arbeit' });
    draw();
    $('#items .pos:last-child input').focus();
  });
  $('#reset').addEventListener('click', async () => {
    if (!await frage('Liste durch die Vorlagen für Mehrfamilienhäuser ersetzen?')) return;
    list.splice(0, list.length, ...DEFAULT_LEISTUNGEN.map((l) => ({ ...l })));
    draw();
  });
  $('#save').addEventListener('click', async () => {
    S.leistungen = list.filter((l) => l.name.trim()).map((l) => ({ ...l, name: l.name.trim(), einheit: l.einheit.trim() || 'pauschal' }));
    await saveSettings();
    toast('✓ Leistungen gespeichert');
    history.back();
  });
});

/* ---------- Datensicherung ---------- */
async function exportBackup() {
  toast('Sicherung wird erstellt…');
  const name = `toths-sicherung-${today()}.json`;
  await saveFile(new Blob([await buildBackupJson()], { type: 'application/json' }), name);
  S.letzteSicherung = today();
  await saveSettings();
}

async function importBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { return hinweis('Die Datei ist keine gültige Sicherung.'); }
  if (data.app !== 'toths-reinigung') return hinweis('Die Datei ist keine Sicherung dieser App.');
  if (!await frage(`Sicherung vom ${new Date(data.exportiert).toLocaleString('de-DE')} wiederherstellen?\nAlle aktuellen Daten auf diesem Gerät werden ersetzt!`, { ja: 'Wiederherstellen', gefahr: true })) return;
  // Erst alle Fotos umwandeln, dann löschen: Ist die Datei beschädigt, bleiben die jetzigen Daten erhalten
  try {
    for (const item of data.photos || []) item.blob = await (await fetch(item.blob)).blob();
  } catch { return hinweis('Die Sicherung ist beschädigt. Deine jetzigen Daten sind unverändert.'); }
  for (const s of DB.stores) {
    await DB.clear(s);
    for (const item of data[s] || []) await DB.put(s, item);
  }
  await loadSettings();
  await cloudAbgleichen();
  await migrate();
  toast('Sicherung wiederhergestellt');
  go('#/', true);
}
