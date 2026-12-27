// The box panel: the crops of one growing object, harvesting, advice, suggestions and its diary.
//
//   BoxPanel.render(bodyEl, objectId, { store, today, api })
//     api.refresh()   optional; called after every saved change, so that the owner can redraw itself
//     api.close()     optional; called when the object no longer exists
//   BoxPanel.reset()  forgets which crop was being edited; call it when a panel is opened
//
// The panel fills bodyEl with one element of its own and can be rendered again at any time. Unsaved
// harvests and notes survive that. Every change goes through Model and the store. Used by the map
// and by the Idag tab. Depends on Ui, Diary, CropCard, Advice, Season, Model and Sheet.
const BoxPanel = (() => { // KARTA:ui-lada
  const { esc, icon } = Ui;
  // Harvests that wait for "Spara skörd" (B8), keyed by the crop's entry in the state: { date, note }.
  const pending = new WeakMap();
  let editing = null; // the entry whose date is being changed

  const LATER = 400; // days; a longer way to the harvest says nothing in a progress bar

  function render(bodyEl, objectId, ctx) {
    const { store, today, api } = ctx, object = Model.getObject(store.state, objectId);
    const root = document.createElement('div');
    root.className = 'boxpanel';
    if (!object || !Model.isGrowing(object.type)) {
      root.innerHTML = '<p class="empty">Den här odlingen finns inte längre på kartan.</p>';
      bodyEl.replaceChildren(root);
      if (api && api.close) api.close();
      return;
    }
    const state = store.state, date = today(), { active } = Model.getEntry(state, objectId), left = active.filter(e => !pending.has(e));
    const advice = Advice.boxAdvice(state, objectId, left, date), full = active.length >= Model.MAX_CROPS_PER_BOX;
    root.innerHTML = `
      <p class="note">${Ui.sizeText(object)} · ${Ui.sunText(state, object)}</p>
      ${advice.warnings.map(w => `<p class="advice warn">${esc(w.text)}</p>`).join('')}
      ${active.map((entry, i) => cropHtml(state, object, entry, i, date)).join('')}
      ${active.length ? '' : freeHtml(state, object, date)}
      <button type="button" class="btn ${active.length ? 'sec' : 'prim'} wide" data-act="add"${full ? ' disabled' : ''}>Lägg till gröda</button>
      ${full ? `<p class="note">Högst ${Model.MAX_CROPS_PER_BOX} grödor får plats.</p>` : ''}
      ${advice.tips.map(t => `<p class="advice tip">${esc(t.text)}</p>`).join('')}
      ${diaryHtml(state, objectId, date)}`;
    bodyEl.replaceChildren(root);

    const redraw = () => render(bodyEl, objectId, ctx);
    const save = (result, text) => {
      const out = Ui.commit(store, result, text);
      if (api && api.refresh) api.refresh(); else redraw();
      return out;
    };
    const cardCtx = { store, today, openBox: null }, entryAt = i => Model.getEntry(store.state, objectId).active[Number(i)];
    const field = (el, name) => el.closest('.pl').querySelector(`[data-field="${name}"]`);
    Ui.wire(root, {
      ...Diary.handlers(cardCtx, redraw),
      crop: id => CropCard.open(id, cardCtx),
      add: () => openPicker(objectId, { store, today, save }),
      suggest: id => openPicker(objectId, { store, today, save }, id),
      edit(i) { editing = entryAt(i); redraw(); },
      editCancel() { editing = null; redraw(); },
      editSave(i, el) {
        const value = field(el, 'date').value || null, name = Ui.cropName(entryAt(i).cropId);
        editing = null;
        save(Model.updateCrop(store.state, objectId, Number(i), { plantedDate: value }), `Nytt datum för ${Ui.lower(name)}.`);
      },
      remove(i) {
        const name = Ui.cropName(entryAt(i).cropId);
        editing = null;
        save(Model.removeCrop(store.state, objectId, Number(i)), `${name} togs bort.`);
      },
      harvest(i) { pending.set(entryAt(i), { date: Season.dateStr(Season.toDate(today())), note: '' }); editing = null; redraw(); },
      harvestCancel(i) { pending.delete(entryAt(i)); redraw(); },
      harvestSave(i) {
        const entry = entryAt(i), draft = pending.get(entry);
        pending.delete(entry);
        save(Model.harvestCrop(store.state, objectId, Number(i), draft.date || Season.dateStr(Season.toDate(today())), draft.note.trim()), `${Ui.cropName(entry.cropId)} skördades och sparades i dagboken.`);
      }
    });
    Diary.keepDrafts(root, cardCtx);
    root.addEventListener('input', e => {
      const el = e.target.closest('[data-harvest]');
      if (el) Object.assign(pending.get(entryAt(el.dataset.v)), { [el.dataset.harvest]: el.value });
    });
  }

  // ---------- One crop ----------

  function cropHtml(state, object, entry, i, date) {
    const s = Season.stage(CROPS[entry.cropId], entry.plantedDate, date, Season.objectSunFactor(state, object)), name = esc(Ui.cropName(entry.cropId));
    const started = entry.plantedDate ? (s && s.key === 'planned' ? '' : `${Ui.startedWord(entry.cropId, entry.plantedDate)} ${Ui.dateNear(entry.plantedDate, date)}${s ? `, dag ${s.day}` : ''}`) : 'Datum saknas. Lägg till det för att se stadium och skörd.';
    const head = `<button type="button" class="pl-h" data-act="crop" data-v="${esc(entry.cropId)}">${Ui.cropIcon(entry.cropId)}<span class="txt"><span class="t">${name}${Ui.stagePill(s)}</span><span class="m">${started}</span></span>${icon('chev', 'chev')}</button>`;
    const act = (name2, label, cls) => `<button type="button" class="btn ${cls}" data-act="${name2}" data-v="${i}">${label}</button>`;
    if (pending.has(entry)) {
      const draft = pending.get(entry);
      return `<section class="pl waiting">${head}<p class="note"><b>Skörden är inte sparad ännu.</b> När du sparar flyttas grödan till dagboken.</p>
        <label class="flabel">Skördad<input class="field" type="date" data-harvest="date" data-v="${i}" value="${esc(draft.date)}"></label>
        <label class="flabel">Anteckning (valfritt)<textarea class="field" rows="2" data-harvest="note" data-v="${i}" placeholder="Till exempel hur skörden blev">${esc(draft.note)}</textarea></label>
        <div class="btnrow">${act('harvestCancel', 'Ångra', 'sec')}${act('harvestSave', 'Spara skörd', 'prim')}</div></section>`;
    }
    if (editing === entry) {
      return `<section class="pl">${head}<label class="flabel">Sådd eller planterad<input class="field" type="date" data-field="date" value="${esc(entry.plantedDate || '')}"></label>
        <div class="btnrow">${act('editCancel', 'Avbryt', 'sec')}${act('editSave', 'Spara datum', 'prim')}</div>${act('remove', 'Ta bort grödan', 'danger wide')}</section>`;
    }
    const ripe = s && ['ready', 'continuous', 'late'].includes(s.key);
    return `<section class="pl">${head}${progress(s, entry, date)}<div class="btnrow">${act('edit', 'Ändra', 'sec')}${act('harvest', 'Skörda', ripe ? 'prim' : 'sec')}</div></section>`;
  }

  // From sowing to the end of the harvest window. Left out for perennials past their first season.
  function progress(s, entry, date) {
    if (!s) return '';
    const last = Math.max(s.to, s.day), text = `Skörd ungefär ${Ui.longDate(s.fromDate)}–${Ui.dateNear(s.toDate, date)}`;
    if (s.day < 0) return `<p class="note">${text}</p>`;
    if (['over', 'resting'].includes(s.key) || (s.day > s.to && s.key !== 'late') || last > LATER) return s.day <= s.to ? `<p class="note">${text}</p>` : '';
    const pc = v => `${Math.min(100, v / last * 100).toFixed(1)}%`;
    return `<div class="prog" aria-hidden="true"><s style="left:${pc(s.from)};right:${(100 - s.to / last * 100).toFixed(1)}%"></s><u style="width:${pc(s.day)}"></u><i style="left:${pc(s.day)}"></i></div><p class="note">${text}</p>`;
  }

  // ---------- A free object ----------

  function freeHtml(state, object, date) {
    const { history } = Model.getEntry(state, object.id), after = Advice.rotation(state, object.id), now = Advice.sowCandidates(state, object.id, date).filter(id => !after.some(r => r.id === id));
    const chip = (id, sub) => `<button type="button" class="chip tall" data-act="suggest" data-v="${id}">${esc(Ui.cropName(id))}<small>${sub}</small></button>`;
    const when = id => {
      const crop = CROPS[id], p = Season.nextStartPeriod(crop, date);
      return Season.canStartNow(crop, date) ? 'går att starta nu' : p === null ? '' : Season.PERIOD_LABELS[p].toLowerCase();
    };
    return `<div class="card free"><h3>Ledig</h3>
      ${after.length ? `<p class="lead">Passar i växtföljden efter ${esc(Ui.lower(Ui.cropName(history[history.length - 1].cropId)))}</p><div class="chiprow">${after.map(r => chip(r.id, when(r.id))).join('')}</div>` : ''}
      ${now.length ? `<p class="lead">Går att så eller plantera nu</p><div class="chiprow">${now.map(id => chip(id, ZONE_LABEL[CROPS[id].zone].toLowerCase())).join('')}</div>` : ''}
      ${after.length || now.length ? '' : '<p>Inget behöver sås ute just nu. Du kan ändå lägga till en gröda och välja ett senare datum.</p>'}</div>`;
  }

  function diaryHtml(state, objectId, date) {
    const list = Diary.entries(state, objectId);
    return `<h3>Dagbok</h3>${list.length ? list.map(e => Diary.row(e, { showObject: false, today: date })).join('') : '<p class="note">Inget skördat här ännu.</p>'}`;
  }

  // ---------- Adding a crop ----------

  // Two steps in one sheet: choose the crop, then the date with the advice that follows from it.
  function openPicker(objectId, ctx, cropId = null) { // KARTA:ui-lada-valj
    const { store, today, save } = ctx, name = Model.displayName(Model.getObject(store.state, objectId));
    const groups = Object.keys(CATEGORIES).filter(c => Ui.ITEMS.some(it => it.kind === 'gronsak' && it.cat === c));
    let body = null, query = '', cat = '', chosen = cropId, plantedDate = Season.dateStr(Season.toDate(today()));
    const sheet = Sheet.open({ id: 'valj-groda', title: `Lägg till i ${name}`, snaps: ['full'], render: el => { body = el; if (chosen) drawDate(); else drawList(); body.scrollTop = 0; } });

    function drawList() {
      body.innerHTML = `<div class="sheet-sticky"><label class="search">${icon('sok')}<input type="search" placeholder="Sök gröda" aria-label="Sök gröda" autocomplete="off" enterkeyhint="search" value="${esc(query)}"></label>
        <div class="chips cats" role="group" aria-label="Grödgrupp">${['', ...groups].map(c => `<button type="button" data-act="cat" data-v="${c}"><span>${c ? CATEGORIES[c][0] : 'Alla'}</span></button>`).join('')}</div></div><div class="picklist">${listHtml()}</div>`;
      markCat();
    }
    // Shows which group is chosen, with its button in the middle of the row where there is room.
    function markCat() {
      const row = body.querySelector('.cats');
      row.querySelectorAll('button').forEach(b => {
        const on = b.dataset.v === cat; b.setAttribute('aria-pressed', on);
        if (on) { const r = row.getBoundingClientRect(), k = b.getBoundingClientRect(); row.scrollLeft += k.left + k.width / 2 - r.left - r.width / 2; }
      });
    }
    function redrawList() { body.querySelector('.picklist').innerHTML = listHtml(); body.scrollTop = 0; }
    function listHtml() {
      const state = store.state, date = today(), sun = Sun.seasonFor(state, Model.getObject(state, objectId));
      const best = Advice.sowCandidates(state, objectId, date), dark = it => Advice.sunConflict(it.data, sun);
      // Within each group, crops that want more sun than the place gives come last.
      const found = Ui.ITEMS.filter(it => it.kind === 'gronsak' && Ui.matches(it, query)), hits = found.filter(it => !cat || it.cat === cat).sort((a, b) => dark(a) - dark(b));
      const now = it => Season.canStartNow(it.data, date);
      const line = it => {
        const p = Season.nextStartPeriod(it.data, date), when = now(it) ? `${Season.startVerb(it.data, date)} nu` : p === null ? it.periods[Season.currentPeriodIndex(date)].label : `${it.periods[p].label}, ${Season.PERIOD_LABELS[p].toLowerCase()}`;
        return `<button type="button" class="crow" data-act="choose" data-v="${it.id}">${Ui.categoryIcon(it.cat)}<span class="txt"><span class="t">${esc(it.name)}</span><span class="m">${when}${dark(it) ? ' · vill ha mer sol' : ''}</span></span>${icon('chev', 'chev')}</button>`;
      };
      const group = (title, items) => (items.length ? `<h3 class="sub">${title}</h3><div class="card">${items.map(line).join('')}</div>` : '');
      if (!hits.length && found.length) return `<div class="empty"><p>Ingen träff bland ${Ui.lower(CATEGORIES[cat][0])}.</p><button type="button" class="btn sec" data-act="cat" data-v="">Visa alla grupper</button></div>`;
      if (!hits.length) return '<p class="empty">Ingen gröda matchar sökningen.</p>';
      return group('Förslag för den här platsen', best.map(Ui.item).filter(it => hits.includes(it)))
        + group('Går att så eller plantera nu', hits.filter(it => now(it) && !best.includes(it.id)))
        + group('Övriga grödor', hits.filter(it => !now(it) && !best.includes(it.id)));
    }
    function drawDate() {
      body.innerHTML = `<div class="card"><button type="button" class="crow" data-act="card" data-v="${chosen}">${Ui.cropIcon(chosen)}<span class="txt"><span class="t">${esc(CROPS[chosen].name)}</span><span class="m">${CROPS[chosen].sub}</span></span>${icon('chev', 'chev')}</button></div>
        <label class="flabel">Sådd eller planterad<input class="field" type="date" value="${esc(plantedDate)}"></label><div class="outcome">${outcomeHtml()}</div>
        <div class="sheet-foot btnrow"><button type="button" class="btn sec" data-act="back">Byt gröda</button><button type="button" class="btn prim" data-act="confirm">Lägg till</button></div>`;
    }
    function outcomeHtml() {
      const state = store.state, crop = CROPS[chosen], added = { cropId: chosen, plantedDate: plantedDate || null }, others = Model.getEntry(state, objectId).active.filter(e => !pending.has(e));
      const s = Season.stage(crop, added.plantedDate, today(), Season.objectSunFactor(state, Model.getObject(state, objectId))), advice = Advice.boxAdvice(state, objectId, [...others, added], today()), mine = l => l.filter(a => a.cropIds.includes(chosen));
      return `${s ? `<p class="note">Skörd ungefär ${Ui.longDate(s.fromDate)}–${Ui.dateNear(s.toDate, today())} (uppskattning)</p>` : '<p class="note">Utan datum visas varken stadium eller beräknad skörd.</p>'}
        ${mine(advice.warnings).map(w => `<p class="advice warn">${esc(w.text)}</p>`).join('')}${mine(advice.tips).map(t => `<p class="advice tip">${esc(t.text)}</p>`).join('')}`;
    }
    body.addEventListener('input', e => {
      if (e.target.type === 'search') { query = e.target.value; redrawList(); }
      if (e.target.type === 'date') { plantedDate = e.target.value; body.querySelector('.outcome').innerHTML = outcomeHtml(); }
    });
    // Choosing a group leaves the focus, and with it the keyboard, in the search field.
    body.addEventListener('mousedown', e => { if (e.target.closest('[data-act="cat"]')) e.preventDefault(); });
    Ui.wire(body, {
      cat: c => { cat = cat === c ? '' : c; markCat(); redrawList(); },
      choose: id => { chosen = id; sheet.setContent(); },
      back: () => { chosen = null; sheet.setContent(); },
      card: id => CropCard.open(id, { store, today }),
      confirm: () => {
        sheet.close();
        save(Model.addCrop(store.state, objectId, chosen, plantedDate || null), `${Ui.cropName(chosen)} lades till i ${name}.`);
      }
    });
    return sheet;
  }

  return { render, openPicker, reset() { editing = null; } };
})();
// Also as a property, for code that looks for it on window.
window.BoxPanel = BoxPanel;
