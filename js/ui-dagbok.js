// The diary: harvested crops by month, with a filter per growing object and notes that can be
// edited. The rows are also used in the box panel. Depends on Ui, Model, Season and CropCard.
const Diary = (() => { // KARTA:ui-dagbok
  const { esc } = Ui;
  // Notes being edited: history entry -> text. States are never changed in place, so an entry keeps
  // its identity until it is edited itself, and a draft survives everything else that is redrawn.
  const drafts = new WeakMap();

  // Newest first; entries without a date last. { object, index, entry }, index in the object's history.
  function entries(state, objectId = null) { // KARTA:ui-dagbok-poster
    return state.objects.filter(o => Model.isGrowing(o.type) && (!objectId || o.id === objectId))
      .flatMap(object => Model.getEntry(state, object.id).history.map((entry, index) => ({ object, index, entry })))
      .sort((a, b) => (b.entry.harvestedDate || '').localeCompare(a.entry.harvestedDate || '') || b.index - a.index);
  }

  function row({ object, index, entry }, { showObject, today }) {
    const ref = `data-v="${esc(object.id)}" data-i="${index}"`, days = entry.plantedDate && entry.harvestedDate ? Season.daysBetween(Season.toDate(entry.plantedDate), Season.toDate(entry.harvestedDate)) : null;
    const meta = [
      entry.harvestedDate ? `Skördad ${Ui.dateNear(entry.harvestedDate, today)}` : 'Skördedatum saknas',
      showObject ? esc(Model.displayName(object)) : null,
      entry.plantedDate ? `${Ui.lower(Ui.startedWord(entry.cropId, entry.plantedDate))} ${Ui.dateNear(entry.plantedDate, entry.harvestedDate || today)}${days > 0 ? ` (${days} dagar)` : ''}` : null
    ].filter(Boolean).join(' · ');
    const editing = drafts.has(entry);
    return `<article class="ev">${Ui.cropIcon(entry.cropId)}<div class="tx">
      <button type="button" class="evname" data-act="card" data-v="${esc(entry.cropId)}">${esc(Ui.cropName(entry.cropId))}</button>
      <p class="m">${meta}</p>
      ${editing ? `<textarea class="field" rows="3" data-note ${ref} aria-label="Anteckning om ${esc(Ui.cropName(entry.cropId))}" placeholder="Till exempel hur skörden blev">${esc(drafts.get(entry))}</textarea>
        <div class="btnrow"><button type="button" class="btn sec" data-act="noteCancel" ${ref}>Avbryt</button><button type="button" class="btn prim" data-act="noteSave" ${ref}>Spara</button></div>`
    : `${entry.note ? `<p class="n">${esc(entry.note)}</p>` : ''}<button type="button" class="textbtn" data-act="noteEdit" ${ref}>${Ui.icon('penna')}${entry.note ? 'Ändra anteckning' : 'Lägg till anteckning'}</button>`}
    </div></article>`;
  }

  // Handlers for Ui.wire, and the input listener that keeps drafts. redraw runs after each change.
  function handlers(ctx, redraw) {
    const entryOf = el => Model.getEntry(ctx.store.state, el.dataset.v).history[Number(el.dataset.i)];
    return {
      card: id => CropCard.open(id, ctx),
      noteEdit(id, el) {
        const entry = entryOf(el);
        drafts.set(entry, entry.note || '');
        redraw();
      },
      noteCancel(id, el) { drafts.delete(entryOf(el)); redraw(); },
      noteSave(id, el) {
        const entry = entryOf(el), text = drafts.get(entry).trim();
        drafts.delete(entry);
        Ui.commit(ctx.store, Model.setHistoryNote(ctx.store.state, id, Number(el.dataset.i), text));
        redraw();
      }
    };
  }
  function keepDrafts(root, ctx) {
    root.addEventListener('input', e => {
      const el = e.target.closest('[data-note]');
      if (el) drafts.set(Model.getEntry(ctx.store.state, el.dataset.v).history[Number(el.dataset.i)], el.value);
    });
  }

  // ---------- The tab ----------

  let filter = null;

  function render(tools, body, ctx) {
    const state = ctx.store.state, today = ctx.today(), all = entries(state);
    const objects = Ui.growing(state).filter(o => all.some(e => e.object.id === o.id));
    if (filter && !objects.some(o => o.id === filter)) filter = null;
    tools.hidden = objects.length < 2;
    const left = tools.scrollLeft;
    tools.innerHTML = [{ id: '', name: 'Alla' }, ...objects.map(o => ({ id: o.id, name: Model.displayName(o) }))].map(o => `<button type="button" class="chip" data-act="filter" data-v="${esc(o.id)}" aria-pressed="${(filter || '') === o.id}">${esc(o.name)}</button>`).join('');
    tools.scrollLeft = left;
    const shown = all.filter(e => !filter || e.object.id === filter), months = new Map();
    shown.forEach(e => { const k = e.entry.harvestedDate ? Ui.monthTitle(e.entry.harvestedDate) : 'Utan datum'; months.set(k, [...(months.get(k) || []), e]); });
    body.innerHTML = shown.length
      ? [...months].map(([k, list]) => `<section><h2 class="month">${k}</h2>${list.map(e => row(e, { showObject: true, today })).join('')}</section>`).join('')
      : `<div class="card emptycard"><h2>Inget skördat ännu</h2><p>När du markerar en gröda som skördad i en låda hamnar den här, med datum och din anteckning.</p></div>`;
  }

  return { entries, row, handlers, keepDrafts, render, get filter() { return filter; }, setFilter(id) { filter = id || null; } };
})();
