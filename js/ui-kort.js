// The card of a crop, berry or fruit tree: a full-height sheet with one long text and a row of
// sections at the top that jumps in it. Depends on Ui, Season, Model and Sheet.
//
//   CropCard.open(id, { section, store, today, openBox })
//     section   oversikt | skotsel | problem | skord
//     openBox   called with an object id from "Hos dig nu"; the rows are plain text without it
const CropCard = (() => { // KARTA:ui-kort
  const SECTIONS = [['oversikt', 'Översikt'], ['skotsel', 'Skötsel'], ['problem', 'Problem'], ['skord', 'Skörd']];
  const { esc, count } = Ui;
  const list = items => `<ul>${items.map(x => `<li>${x}</li>`).join('')}</ul>`;

  // ---------- Where it grows ----------

  // Every planting of the crop: { object, entry, stage }.
  function plantings(id, state, date) {
    return Ui.growing(state).flatMap(object => Model.getEntry(state, object.id).active.filter(e => e.cropId === id)
      .map(entry => ({ object, entry, stage: Season.stage(CROPS[id], entry.plantedDate, date, Season.objectSunFactor(state, object)) })));
  }

  // Bushes and trees of the species on the map, by name when they have names of their own.
  function ownPlants(it, state) {
    const names = state.objects.filter(o => o.species === it.id && o.type === (it.kind === 'bar' ? 'buske' : 'trad')).map(Model.displayName);
    return names.length ? [['På din tomt', new Set(names).size === names.length ? esc(names.join(', ')) : `${names.length} st`]] : [];
  }

  function mineHtml(it, ctx) {
    const state = ctx.store.state, today = ctx.today();
    const row = (id, title, sub, pill) => {
      const inner = `<span class="txt"><span class="t">${title}</span><span class="m">${sub}</span></span>${pill}`;
      return ctx.openBox ? `<button type="button" class="crow" data-act="box" data-v="${esc(id)}">${inner}${Ui.icon('chev', 'chev')}</button>` : `<div class="crow">${inner}</div>`;
    };
    const rows = plantings(it.id, state, today).map(({ object, entry, stage }) => {
      const when = entry.plantedDate ? `${Ui.startedWord(it.id, entry.plantedDate)} ${Ui.dateNear(entry.plantedDate, today)}${stage && stage.day >= 0 ? `, dag ${stage.day}` : ''}` : 'Datum saknas';
      return row(object.id, esc(Model.displayName(object)), when, Ui.stagePill(stage));
    });
    return rows.length ? `<h3>Hos dig nu</h3><div class="card">${rows.join('')}</div>` : '';
  }

  // ---------- Sections ----------

  const fact = ([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  const range = ([a, b], unit) => (a === b ? `${a} ${unit}` : `${a}–${b} ${unit}`);
  // Long spans are easier to read as years.
  const harvestAfter = days => (days[0] >= 365 ? `${Math.round(days[0] / 365)}–${Math.round(days[1] / 365)} år` : range(days, 'dagar'));
  const harvestPeriods = it => it.periods.map((p, i) => (p.cls.includes('skörda') ? Season.PERIOD_LABELS[i] : null)).filter(Boolean).join(', ');

  function seasonHtml(it, date) {
    const now = Season.currentPeriodIndex(date);
    return `<h3>Säsong</h3><div class="season">${it.periods.map((p, i) => `<div class="t-${p.cls.split('-').pop()}${i === now ? ' now' : ''}"><small>${Season.PERIOD_LABELS[i]}${i === now ? ' · nu' : ''}</small>${p.label}<span class="bar">${p.cls.split('-').map(c => `<b class="s-${c}"></b>`).join('')}</span></div>`).join('')}</div>`;
  }

  function companionsHtml(data) {
    const chips = ids => `<div class="chiprow">${ids.map(id => (Ui.item(id) ? `<button type="button" class="chip" data-act="card" data-v="${id}">${esc(Ui.cropName(id))}</button>` : '')).join('')}</div>`;
    const good = data.companionGood || [], bad = data.companionBad || [];
    return good.length || bad.length ? `<h3>Grannar</h3>${good.length ? `<p class="lead">Trivs med</p>${chips(good)}` : ''}${bad.length ? `<p class="lead">Undvik nära</p>${chips(bad)}` : ''}` : '';
  }

  function overview(it, ctx) {
    const d = it.data, crop = it.kind === 'gronsak', g = d.growth;
    const facts = crop
      ? [['Läge', ZONE_LABEL[d.zone]], ['Skötselnivå', MAINTENANCE_LABEL[d.maintenance]], ['Gror efter', g.germinateDays ? `ca ${range(g.germinateDays, 'dagar')}` : 'Sätts som planta, lök eller knöl'], ['Skörd efter', `ca ${harvestAfter(g.harvestDays)}`]]
      : [['Skötselnivå', MAINTENANCE_LABEL[d.maintenance]], ['Skörd', harvestPeriods(it)], ...ownPlants(it, ctx.store.state)];
    const planting = crop ? d.plantering : { titel: 'Plantering', text: d.plantering };
    return `${crop ? mineHtml(it, ctx) : ''}<dl class="facts">${facts.map(fact).join('')}</dl>${seasonHtml(it, ctx.today())}
      <h3>${planting.titel}</h3><p>${planting.text}</p>
      ${d.sorter ? `<h3>Sorter</h3>${list(d.sorter.map(s => `<b>${s.namn}</b>: ${s.beskrivning}`))}` : ''}
      ${companionsHtml(d)}
      ${d.family ? `<h3>Växtföljd</h3><p>${FAMILY_LABEL[d.family]}. ${FEEDER_LABEL[d.feederType]}</p>` : ''}
      <p class="tip"><b>Tips.</b> ${d.tips}</p>`;
  }

  // Yearly steps are counted from planting in spring, so they can be given as a month.
  const yearly = s => s.everyDays >= 365, monthOf = s => Season.addDays(new Date(2026, 4, 1), s.fromDay).getMonth();
  function stepWhen(s) {
    if (yearly(s)) return `Varje år, omkring ${Ui.MONTHS[monthOf(s)]}`;
    return s.toDay ? (s.toDay === s.fromDay ? `Dag ${s.fromDay}` : `Dag ${s.fromDay}–${s.toDay}`) : `Från dag ${s.fromDay}`;
  }

  function timeline(it, ctx) { // KARTA:ui-kort-tidslinje
    const steps = it.data.careSteps;
    if (!steps.length) return '<h3>Tidslinje</h3><p>Inga tidsbestämda skötselsteg för den här grödan.</p>';
    const state = ctx.store.state, due = Season.tasks(state, ctx.today()).skot.filter(t => t.cropId === it.id && t.stepId && !t.done);
    const rows = [...steps].sort((a, b) => yearly(a) - yearly(b) || (yearly(a) ? monthOf(a) - monthOf(b) : a.fromDay - b.fromDay)).map(s => {
      const where = [...new Set(due.filter(t => t.stepId === s.id).map(t => Model.displayName(Model.getObject(state, t.objectId))))];
      const often = s.everyDays && !yearly(s) ? `, ungefär ${Season.intervalText(s.everyDays)}` : '';
      return `<li${where.length ? ' class="now"' : ''}><span class="when">${stepWhen(s)}${often}</span>${s.text}${where.length ? `<span class="due">Aktuellt nu: ${esc(where.join(', '))}</span>` : ''}</li>`;
    });
    return `<h3>Tidslinje</h3><p class="note">${steps.every(yearly) ? 'Tiderna är uppskattningar.' : 'Dagarna räknas från sådd eller plantering och är uppskattningar.'}</p><ol class="timeline">${rows.join('')}</ol>`;
  }

  function yearCalendar(it, ctx) {
    const now = Season.calendarNow(it.data.calendar, ctx.today());
    const rows = [...it.data.calendar].sort((a, b) => a.from.localeCompare(b.from)).map(w => `<li class="k-${w.kind}${now.includes(w) ? ' now' : ''}"><span class="when">${Season.windowDate(w.from)}–${Season.windowDate(w.to)}</span>${w.text}${now.includes(w) ? '<span class="due">Aktuellt nu</span>' : ''}</li>`);
    return `<h3>Under året</h3><p class="note">Ungefärliga tider för Uppland.</p><ol class="timeline">${rows.join('')}</ol>`;
  }

  function care(it, ctx) {
    const d = it.data;
    return `${list(d.skotsel)}${it.kind === 'gronsak' ? timeline(it, ctx) : yearCalendar(it, ctx)}<h3>Vattning</h3><p>${d.vattning}</p>`;
  }

  const problems = it => `${it.data.problem.map(p => `<article class="prob"><h3>${p.symptom}</h3><dl><dt>Orsak</dt><dd>${p.orsak}</dd><dt>Gör så här</dt><dd class="fix">${p.atgard}</dd></dl></article>`).join('')}${it.kind === 'gronsak' ? '' : `<article class="prob"><h3>Skydd mot rådjur</h3><p>${DEER_GENERAL_TIP}</p></article>`}`;

  function harvest(it, ctx) {
    const today = ctx.today(), own = it.kind === 'gronsak' ? plantings(it.id, ctx.store.state, today).filter(p => p.stage && !['over', 'resting'].includes(p.stage.key) && p.stage.toDate >= Season.dateStr(today)) : [];
    return `<p>${it.data.skörd}</p>${own.length ? `<h3>Beräknad skörd hos dig</h3><p class="note">Uppskattat från sådatum och lådans sol.</p>${list(own.map(p => `<b>${esc(Model.displayName(p.object))}:</b> ${Ui.longDate(p.stage.fromDate)}–${Ui.dateNear(p.stage.toDate, today)}`))}` : ''}`;
  }

  // ---------- The sheet ----------

  function open(id, ctx) {
    const it = Ui.item(id);
    if (!it) { Ui.toast('Det finns inget kort för den här grödan i den här versionen av appen.'); return null; }
    const title = document.createElement('div');
    title.className = 'cardtitle';
    title.innerHTML = `${Ui.categoryIcon(it.cat)}<div><h2 class="sheet-h">${esc(it.name)}</h2><p>${it.data.sub}</p></div>`;
    const text = { oversikt: overview(it, ctx), skotsel: care(it, ctx), problem: problems(it), skord: harvest(it, ctx) };
    const sheet = Sheet.open({
      id: 'kort', label: it.name, title, snaps: ['full'],
      content: `<nav class="sheet-sticky secnav" aria-label="Avsnitt">${SECTIONS.map(([k, l]) => `<button type="button" data-act="section" data-v="${k}">${l}</button>`).join('')}</nav>${SECTIONS.map(([k, l]) => `<section class="dsec" data-section="${k}"><h2>${l}</h2>${text[k]}</section>`).join('')}`
    });
    const body = sheet.body, nav = body.querySelector('.secnav'), part = k => body.querySelector(`[data-section="${k}"]`);
    const mark = k => nav.querySelectorAll('button').forEach(b => { if (b.dataset.v === k) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    const goTo = k => { body.scrollTop = k === SECTIONS[0][0] ? 0 : part(k).offsetTop - nav.offsetHeight; mark(k); };
    body.addEventListener('scroll', () => {
      const edge = body.scrollTop + nav.offsetHeight + 60;
      mark(SECTIONS.map(s => s[0]).filter(k => part(k).offsetTop <= edge).pop());
    }, { passive: true });
    Ui.wire(body, {
      section: goTo,
      card: other => open(other, { ...ctx, section: null }),
      box: objectId => { sheet.close(); ctx.openBox(objectId); }
    });
    // The last section is made tall enough to reach the top as well.
    part('skord').style.minHeight = `${body.clientHeight - nav.offsetHeight}px`;
    const first = ctx.section || 'oversikt';
    goTo(first);
    // Text that changes size when the fonts arrive would leave the card at the wrong place.
    let touched = false;
    sheet.el.addEventListener('pointerdown', () => { touched = true; }, { once: true });
    if (document.fonts && document.fonts.status === 'loading') document.fonts.ready.then(() => { if (sheet.isOpen() && !touched) goTo(first); });
    return sheet;
  }

  return { open, SECTIONS };
})();
