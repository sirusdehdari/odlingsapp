// The Grödor tab: vegetables, berries and fruit trees as compact rows, with search and a filter.
// Depends on Ui, Season, Model and Sheet.
const CropList = (() => { // KARTA:ui-grodor
  const { esc, icon, count } = Ui;
  const KINDS = [['gronsak', 'Grönsaker'], ['bar', 'Bär'], ['trad', 'Fruktträd']];
  const NO_FILTER = { zone: 'alla', maintenance: 'alla', now: false };
  let kind = 'gronsak', query = '', filter = { ...NO_FILTER };

  // The guides for berries and trees say nothing about sun or shade, so that filter applies to
  // vegetables only.
  const zoneApplies = () => kind === 'gronsak';
  const activeFilters = () => (zoneApplies() && filter.zone !== 'alla' ? 1 : 0) + (filter.maintenance !== 'alla' ? 1 : 0) + (filter.now ? 1 : 0);

  function hits(ctx) { // KARTA:ui-grodor-filter
    return Ui.ITEMS.filter(it => it.kind === kind && Ui.matches(it, query)
      && (filter.maintenance === 'alla' || it.data.maintenance === filter.maintenance)
      && (!zoneApplies() || filter.zone === 'alla' || it.data.zone === filter.zone || it.data.zone === 'valfri')
      && (!filter.now || Ui.canStartNow(it, ctx.today())));
  }

  function whereText(it, state) {
    if (it.kind === 'gronsak') return Ui.growing(state).filter(o => Model.getEntry(state, o.id).active.some(e => e.cropId === it.id)).map(o => Model.displayName(o)).join(', ');
    const n = state.objects.filter(o => o.type === (it.kind === 'bar' ? 'buske' : 'trad') && o.species === it.id).length;
    return n ? `${n} på tomten` : '';
  }

  function row(it, ctx) {
    const date = ctx.today(), where = whereText(it, ctx.store.state);
    return `<button type="button" class="crow" data-act="card" data-v="${it.id}">${Ui.categoryIcon(it.cat)}<span class="txt"><span class="t">${esc(it.name)}</span><span class="m">${it.periods[Season.currentPeriodIndex(date)].label}${where ? `&nbsp;· <b>${esc(where)}</b>` : ''}</span></span>${Ui.strip(it.periods, date)}</button>`;
  }

  // The search field stays as it is while the list changes, so that typing is not interrupted.
  function tools() {
    return `<div class="seg" role="group" aria-label="Typ">${KINDS.map(([v, l]) => `<button type="button" data-act="kind" data-v="${v}">${l}</button>`).join('')}</div>
      <div class="srow"><label class="search">${icon('sok')}<input type="search" placeholder="Sök" aria-label="Sök" autocomplete="off" enterkeyhint="search"></label><button type="button" class="fbtn" data-act="filter">${icon('kugg')}Filter<em hidden></em></button></div>`;
  }

  function render(toolsEl, body, ctx) {
    toolsEl.querySelectorAll('[data-act="kind"]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === kind));
    const n = activeFilters(), badge = toolsEl.querySelector('.fbtn em'), input = toolsEl.querySelector('input');
    badge.hidden = !n; badge.textContent = n;
    if (input.value !== query) input.value = query;
    const list = hits(ctx);
    body.innerHTML = `${Ui.LEGEND}${list.length ? `<div class="card">${list.map(it => row(it, ctx)).join('')}</div><p class="note foot">Remsan visar ${Season.PERIOD_LABELS.map(p => p.toLowerCase()).join(', ')}.</p>`
      : `<div class="card emptycard"><p>Inget matchar${query.trim() ? ` ”${esc(query.trim())}”` : ''}${n ? ' med det valda filtret' : ''}.</p>${n ? '<button type="button" class="btn sec wide" data-act="clear">Rensa filtret</button>' : ''}</div>`}`;
  }

  function openFilter(ctx) {
    const options = (key, list) => `<div class="chiprow">${list.map(([v, l]) => `<button type="button" class="chip" data-act="set" data-key="${key}" data-v="${v}" aria-pressed="${filter[key] === v}">${l}</button>`).join('')}</div>`;
    const sheet = Sheet.open({
      id: 'filter', title: 'Filter',
      render(body) {
        const n = hits(ctx).length;
        body.innerHTML = `${zoneApplies() ? `<h3 class="sub first">Läge</h3>${options('zone', [['alla', 'Alla'], ['sol', 'Sol'], ['skugga', 'Halvskugga']])}` : ''}
          <h3 class="sub${zoneApplies() ? '' : ' first'}">Skötselnivå</h3>${options('maintenance', [['alla', 'Alla'], ...Object.entries(MAINTENANCE_LABEL)])}
          <button type="button" class="switch" role="switch" aria-checked="${filter.now}" data-act="now"><span>${kind === 'gronsak' ? 'Så eller plantera nu' : 'Plantera nu'}<small>Visar det som går att starta i ${Ui.MONTHS[Season.toDate(ctx.today()).getMonth()]}</small></span><i></i></button>
          <div class="sheet-foot btnrow"><button type="button" class="btn sec" data-act="clear">Rensa</button><button type="button" class="btn prim" data-act="done">Visa ${count(n, 'träff', 'träffar')}</button></div>`;
      }
    });
    const change = next => { filter = { ...filter, ...next }; ctx.redraw(); sheet.setContent(); };
    Ui.wire(sheet.body, {
      set: (v, el) => change({ [el.dataset.key]: v }),
      now: () => change({ now: !filter.now }),
      clear: () => change(NO_FILTER),
      done: () => sheet.close()
    });
    return sheet;
  }

  const handlers = ctx => ({
    kind(v) { kind = v; ctx.redraw(); ctx.toTop(); },
    filter: () => openFilter(ctx),
    clear() { filter = { ...NO_FILTER }; ctx.redraw(); },
    card: id => ctx.openCard(id)
  });

  return {
    tools, render, handlers, openFilter,
    search(text) { query = text; },
    reset() { kind = 'gronsak'; query = ''; filter = { ...NO_FILTER }; }
  };
})();
