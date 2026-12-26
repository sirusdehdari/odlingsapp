// The settings sheet: backup, latitude, the way to the plot's set-up, and the version.
// Depends on Ui, Model, Season and Sheet. ctx is described in app.js.
const Settings = (() => { // KARTA:ui-installningar
  const { esc, icon, count } = Ui;

  // ---------- Backup ----------

  const backupFile = state => ({ name: `odlingsapp-sakerhetskopia-${Season.dateStr(new Date())}.json`, text: Model.exportBackup(state) });

  // The share sheet where there is one (Save to Files on iPhone), otherwise an ordinary download.
  async function exportBackup(state) { // KARTA:ui-exportera
    const { name, text } = backupFile(state), blob = new Blob([text], { type: 'application/json' });
    const file = typeof File === 'function' ? new File([blob], name, { type: 'application/json' }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Odlingsappen, säkerhetskopia' }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function contents(state) {
    const sum = key => Object.values(state.boxes).reduce((n, e) => n + e[key].length, 0);
    return `${count(state.objects.length, 'objekt', 'objekt')} på tomten, ${count(sum('active'), 'gröda', 'grödor')} som växer eller är planerade och ${count(sum('history'), 'skörd', 'skördar')} i dagboken`;
  }
  const isEmpty = state => !state.plot && !state.objects.length && !Object.keys(state.boxes).length;

  function importText(text, ctx) { // KARTA:ui-importera
    const result = Model.importBackup(text);
    if (!result.ok) { Ui.toast(result.message); return result; }
    const replace = () => {
      const out = Ui.commit(ctx.store, result, 'Säkerhetskopian lästes in.');
      if (out.ok) Sheet.closeAll();
    };
    const now = ctx.store.state;
    Ui.ask({
      title: 'Läsa in säkerhetskopian?',
      html: `<p><b>Kopian innehåller</b> ${contents(result.state)}.</p>${isEmpty(now) ? '<p>Appen är tom nu, så inget går förlorat.</p>' : `<p><b>Det här ersätts:</b> ${contents(now)}, samt avbockade uppgifter.</p><p>Spara gärna en kopia av det som finns i appen nu innan du fortsätter.</p>`}`,
      buttons: [
        ...(isEmpty(now) ? [] : [{ label: 'Exportera det nuvarande först', cls: 'sec', keep: true, act: () => exportBackup(now) }]),
        { label: isEmpty(now) ? 'Läs in' : 'Ersätt med kopian', cls: isEmpty(now) ? 'prim' : 'danger', act: replace },
        { label: 'Avbryt', cls: 'sec' }
      ]
    });
    return result;
  }

  // ---------- Latitude ----------

  function saveLatitude(text, ctx) {
    const value = /^\s*-?\d+([.,]\d+)?\s*$/.test(text) ? Number(text.replace(',', '.')) : NaN;
    return Ui.commit(ctx.store, Model.setLatitude(ctx.store.state, value), `Latituden är ${Ui.decimal(value)}°.`);
  }

  function locate(ctx, say, done) { // KARTA:ui-latitud
    if (!navigator.geolocation) { say('Den här webbläsaren ger inte tillgång till platsen. Skriv latituden för hand.'); return; }
    say('Hämtar platsen …');
    navigator.geolocation.getCurrentPosition(
      pos => { const out = saveLatitude(pos.coords.latitude.toFixed(1), ctx); if (out.ok) done(); },
      () => say('Platsen kunde inte hämtas. Skriv latituden för hand.'),
      { timeout: 10000 }
    );
  }

  // ---------- The sheet ----------

  function open(ctx) {
    const row = (act, ic, title, sub) => `<button type="button" class="lrow" data-act="${act}">${icon(ic)}<span class="txt"><span class="t">${title}</span><span class="m">${sub}</span></span></button>`;
    const sheet = Sheet.open({
      id: 'installningar', title: 'Inställningar',
      render(body) {
        const { plot } = ctx.store.state;
        body.innerHTML = `<h3 class="sub first">Säkerhetskopia</h3>
          <div class="card">${row('export', 'ner', 'Exportera', 'Allt sparas bara på den här enheten. Spara en kopia då och då.')}${row('import', 'upp', 'Importera', 'Ersätter det som finns i appen. Du får bekräfta först.')}</div>
          <input type="file" accept="application/json,.json" hidden>
          <h3 class="sub">Plats</h3>
          <div class="card inset">${plot ? `<label class="flabel">Latitud, används för sol och skugga<input class="field" type="text" inputmode="decimal" autocomplete="off" data-latitude value="${Ui.decimal(plot.latitude)}"></label>
            <div class="btnrow"><button type="button" class="btn sec" data-act="locate">${icon('plats')}Min plats</button><button type="button" class="btn prim" data-act="latitude">Spara</button></div><p class="note" data-say role="status">Stockholm ligger på 59,3 och Uppsala på 59,9.</p>`
    : '<p>Latituden anges när tomten är ritad.</p>'}</div>
          <h3 class="sub">Tomt</h3>
          <div class="card">${row('setup', 'karta', 'Tomt och mått', plot ? `${Math.round(Model.plotArea(plot))} m². Form, mått och tomtkod.` : 'Rita tomten eller hämta den med en tomtkod.')}</div>
          <h3 class="sub">Om</h3>
          <p class="note about">Odlingsappen, version ${esc(APP_VERSION)}. Råd, tider och sol är uppskattningar för Uppland.</p>`;
      }
    });
    const say = text => { const el = sheet.body.querySelector('[data-say]'); if (el) el.textContent = text; };
    Ui.wire(sheet.body, {
      export: () => exportBackup(ctx.store.state),
      import: () => sheet.body.querySelector('input[type=file]').click(),
      latitude: () => { if (saveLatitude(sheet.body.querySelector('[data-latitude]').value, ctx).ok) sheet.setContent(); },
      locate: () => locate(ctx, say, () => sheet.setContent()),
      setup: () => { sheet.close(); ctx.openSetup(); }
    });
    sheet.body.addEventListener('change', async e => {
      if (e.target.type !== 'file' || !e.target.files[0]) return;
      const file = e.target.files[0];
      e.target.value = '';
      importText(await file.text(), ctx);
    });
    return sheet;
  }

  return { open, backupFile, exportBackup, importText };
})();
