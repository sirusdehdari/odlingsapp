// Dates, growth stages and the to-do list. The current date is always a parameter, either a Date
// or a 'YYYY-MM-DD' string. All timings are estimates and are meant to be shown as such.
// Depends on Geo, Model, Sun and Advice, and reads the data globals CROPS, BERRIES and FRUIT_TREES.
const Season = (() => { // KARTA:sasong
  const PERIOD_LABELS = ['Apr–Maj', 'Jun', 'Jul', 'Aug', 'Sep–Okt', 'Nov–Mar'];
  const PERIOD_OF_MONTH = [5, 5, 5, 0, 0, 1, 2, 3, 4, 4, 5, 5];
  const PERIOD_START = [[3, 1], [5, 1], [6, 1], [7, 1], [8, 1], [10, 1]]; // [month from 0, day]
  const PERIOD_END = [[4, 31], [5, 30], [6, 31], [7, 31], [9, 31], [2, 31]];
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const SOWING = ['så', 'så-skörda'];
  const LATE_SOWING_DAYS = 10;
  const SOON_DAYS = 6; // harvests and planned sowings this close are listed in advance
  const YEARLY = 365; // care steps with at least this interval belong to plants that come back
  const MAX_CARE_DAYS = 30; // how long a recurring step stays on the list if it is not ticked off
  const CARE_GRACE_DAYS = 6; // the last occurrence may start on toDay and stays listed this long after it
  // Growth takes longer with less sun. 1.15 for shade is the value the app has always used.
  const SUN_FACTOR = { sol: 1, halvskugga: 1.07, skugga: 1.15 }; // KARTA:sasong-solfaktor
  const TASK_GROUPS = { skord: 'Skörda', sa: 'Så och plantera', skot: 'Sköt om' };

  // ---------- Dates ----------

  function toDate(d) {
    if (typeof d !== 'string') return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const [y, m, day] = d.split('-').map(Number);
    return new Date(y, m - 1, day);
  }
  const pad = n => String(n).padStart(2, '0');
  const dateStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const daysBetween = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
  const formatDate = d => { const x = toDate(d); return `${x.getDate()} ${MONTHS[x.getMonth()]}`; };

  // ---------- Periods ----------

  // Index 0-5 in a crop's `perioder`.
  const currentPeriodIndex = date => PERIOD_OF_MONTH[toDate(date).getMonth()]; // KARTA:sasong-period
  // The growing year runs from April to March and is named after the year it starts.
  const growingYear = d => (d.getMonth() < 3 ? d.getFullYear() - 1 : d.getFullYear());
  const periodStart = (idx, year) => new Date(year, ...PERIOD_START[idx]);
  const periodEnd = (idx, year) => new Date(idx === 5 ? year + 1 : year, ...PERIOD_END[idx]);

  const periodCls = (crop, idx) => (crop.perioder && crop.perioder[idx] ? crop.perioder[idx].cls : '');
  const harvestPeriods = crop => [0, 1, 2, 3, 4, 5].filter(i => periodCls(crop, i).includes('skörda'));
  const canStartNow = (crop, date) => ['plantera', ...SOWING].includes(periodCls(crop, currentPeriodIndex(date)));

  // 'Så' or 'Plantera' for starting the crop at a date. Cloves, tubers and sets count as sowing in
  // `cls`; only the label tells that they are planted.
  function startVerb(crop, date) {
    const p = (crop.perioder || [])[currentPeriodIndex(date)];
    return p && (p.cls === 'plantera' || /^(Plantera|Sätt)/.test(p.label)) ? 'Plantera' : 'Så';
  }

  // Index of the first period from now on in which the crop can be sown or planted, or null.
  function nextStartPeriod(crop, date) {
    const now = currentPeriodIndex(date), i = [0, 1, 2, 3, 4, 5].find(n => ['plantera', ...SOWING].includes(periodCls(crop, (now + n) % 6)));
    return i === undefined ? null : (now + i) % 6;
  }

  // Plants that stay for years, recognised by their yearly care steps or by a first harvest after a year.
  function isPerennial(crop) { // KARTA:sasong-flerarig
    return (crop.careSteps || []).some(s => s.everyDays >= YEARLY) || !!(crop.growth && crop.growth.harvestDays[0] >= YEARLY);
  }

  // Warns only in the last sowing period of a run: if the next period is for sowing too, there is no hurry.
  function lateSowing(crop, plantedDate) { // KARTA:sasong-sen-sadd
    if (!plantedDate) return null;
    const d = toDate(plantedDate), idx = currentPeriodIndex(d);
    if (!SOWING.includes(periodCls(crop, idx)) || SOWING.includes(periodCls(crop, (idx + 1) % 6))) return null;
    const left = daysBetween(d, periodEnd(idx, growingYear(d)));
    if (left >= LATE_SOWING_DAYS) return null;
    const when = left === 0 ? 'samma dag som såperioden tar slut' : `bara ${left} ${left === 1 ? 'dag' : 'dagar'} innan såperioden tar slut`;
    return `${crop.name}: sådd ${formatDate(d)}, ${when}. Det kan vara i senaste laget.`;
  }

  // ---------- Growth stage ----------

  // Null without a planting date or growth data. Otherwise
  // { key, label, cls, day, from, to, fromDate, toDate }: day is days since planting, from-to the
  // harvest window in days. Keys: planned, sprouting, growing, ready, continuous, late, over, resting.
  function stage(crop, plantedDate, date, sunFactor = 1) { // KARTA:sasong-stadium
    if (!plantedDate || !crop || !crop.growth) return null;
    const planted = toDate(plantedDate), today = toDate(date), g = crop.growth;
    const day = daysBetween(planted, today);
    const from = Math.round(g.harvestDays[0] * sunFactor), first = addDays(planted, from);
    let to = Math.round(g.harvestDays[1] * sunFactor);
    const continuous = crop.harvestMode === 'continuous', periods = harvestPeriods(crop);
    // A season's harvest ends with its last harvest period, seen from the year of the first harvest day.
    if (continuous && periods.length) to = Math.max(from, daysBetween(planted, periodEnd(periods[periods.length - 1], growingYear(first))));
    const result = (key, label, cls) => ({ key, label, cls, day, from, to, fromDate: dateStr(first), toDate: dateStr(addDays(planted, to)) });

    if (day < 0) return result('planned', `Planerad ${formatDate(planted)}`, 'vila');
    if (g.germinateDays && day < g.germinateDays[0] * sunFactor) return result('sprouting', 'Gror', 'så');
    if (day < from) return result('growing', 'Växer', 'vårda');
    if (!continuous) return day <= to ? result('ready', 'Redo att skörda', 'skörda') : result('late', 'Försenad – kolla den', 'overdue');
    if (!periods.length || today <= periodEnd(periods[periods.length - 1], growingYear(first))) return result('continuous', 'Skördas löpande', 'skörda');

    const year = growingYear(today);
    if (year > growingYear(first) && today >= periodStart(periods[0], year) && today <= periodEnd(periods[periods.length - 1], year)) return result('continuous', 'Skördas löpande', 'skörda');
    if (!isPerennial(crop)) return result('over', 'Säsongen är över', 'vila');
    return currentPeriodIndex(today) === 5 ? result('resting', 'Vilar', 'vila') : result('growing', 'Växer', 'vårda');
  }

  // Status of a growing object for its card and its colour on the map: { key, label }, or null if the
  // object does not grow crops. Keys: ledig, vaxer, skorda, sen, vilar. The most urgent crop decides.
  const STATUS_OF_STAGE = {
    late: ['sen', 'Försenad'], ready: ['skorda', 'Redo att skörda'], continuous: ['skorda', 'Skördas löpande'],
    growing: ['vaxer', 'Växer'], sprouting: ['vaxer', 'Gror'], undated: ['vaxer', 'Datum saknas'],
    planned: ['vilar', 'Planerad'], over: ['vilar', 'Säsongen är över'], resting: ['vilar', 'Vilar']
  };
  function boxStatus(state, objectId, date) { // KARTA:sasong-ladstatus
    const object = Model.getObject(state, objectId);
    if (!object || !Model.isGrowing(object.type)) return null;
    const { active } = Model.getEntry(state, objectId);
    if (!active.length) return { key: 'ledig', label: 'Ledig' };
    const factor = objectSunFactor(state, object), order = Object.keys(STATUS_OF_STAGE);
    const stages = active.map(e => stage(CROPS[e.cropId], e.plantedDate, date, factor) || { key: 'undated' });
    // The next planned crop comes first among several.
    stages.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key) || (a.key === 'planned' ? b.day - a.day : 0));
    const [key, label] = STATUS_OF_STAGE[stages[0].key];
    return { key, label: stages[0].key === 'planned' ? stages[0].label : label };
  }

  // The first harvest that has not begun yet: { objectId, cropId, date } or null.
  function nextHarvest(state, date) {
    const today = dateStr(toDate(date)), found = [];
    state.objects.filter(o => Model.isGrowing(o.type)).forEach(o => Model.getEntry(state, o.id).active.forEach(e => {
      const s = stage(CROPS[e.cropId], e.plantedDate, date, objectSunFactor(state, o));
      if (s && s.fromDate > today) found.push({ objectId: o.id, cropId: e.cropId, date: s.fromDate });
    }));
    return found.sort((a, b) => a.date.localeCompare(b.date))[0] || null;
  }

  const sunFactor = bucket => SUN_FACTOR[bucket] || 1;
  // Factor from the object's computed sun; 1 without a plot.
  function objectSunFactor(state, object) {
    const sun = Sun.seasonFor(state, object);
    return sun ? sunFactor(sun.bucket) : 1;
  }

  // ---------- To-dos ----------

  const cropName = crop => crop.name.split(' / ')[0];
  const inBox = o => `i ${Model.displayName(o)}`;

  function intervalText(n) {
    if (n === 1) return 'varje dag';
    if (n === 2) return 'varannan dag';
    if (n === 7) return 'en gång i veckan';
    if (n === 14) return 'varannan vecka';
    if (n >= YEARLY) return 'en gång om året';
    const last = n % 10, ending = (last === 1 || last === 2) && n !== 11 && n !== 12 ? 'a' : 'e';
    return `var ${n}:${ending} dag`;
  }

  function harvestTasks(ctx, o, entry, crop, s) {
    const id = `${o.id}:${entry.cropId}:${entry.plantedDate}`, title = cropName(crop);
    const add = (kind, rank, reason, suffix = '') => ctx.add('skord', { key: `skord:${id}:${kind}${suffix}`, kind, rank, objectId: o.id, cropId: entry.cropId, title, reason: `${Model.displayName(o)} · ${reason}`, estimate: true });
    if (s.key === 'late') add('forsenad', 0, `försenad sedan ${formatDate(s.toDate)}`);
    else if (s.key === 'ready') add('redo', 1, `redo, bör skördas senast ${formatDate(s.toDate)}`);
    else if (s.key === 'over') add('avsluta', 2, 'säsongen är över, ta in det sista');
    // Comes back every week, so that ticking it off once does not hide the rest of the season.
    else if (s.key === 'continuous') add('lopande', 4, 'skördas löpande', `:${Math.floor((s.day - s.from) / 7)}`);
    else if (s.day >= 0 && s.day < s.from && s.from - s.day <= SOON_DAYS) add('snart', 3, `klar omkring ${formatDate(s.fromDate)}`);
  }

  function sowingTasks(ctx, o, entry, crop, s) {
    const start = toDate(entry.plantedDate), id = `${o.id}:${entry.cropId}:${entry.plantedDate}`;
    if (s.key === 'planned' && -s.day <= SOON_DAYS) {
      const verb = startVerb(crop, start);
      ctx.add('sa', { key: `sa:${id}:planerad`, kind: 'planerad', rank: 0, objectId: o.id, cropId: entry.cropId, title: `${verb} ${cropName(crop).toLowerCase()}`, reason: `${Model.displayName(o)} · planerad ${formatDate(start)}`, estimate: false });
    }
    if (['ready', 'continuous', 'late'].includes(s.key) && !isPerennial(crop) && SOWING.includes(periodCls(crop, currentPeriodIndex(ctx.date)))) {
      ctx.add('sa', { key: `sa:${id}:omgang`, kind: 'omgang', rank: 2, objectId: o.id, cropId: entry.cropId, title: `Så en ny omgång ${cropName(crop).toLowerCase()}`, reason: `Skörden är igång ${inBox(o)} och det går att så om nu`, estimate: true });
    }
  }

  // One suggestion per free object and period. Boxes later in the list get other crops where possible.
  function freeTask(ctx, o) {
    if (typeof Advice === 'undefined') return;
    const ids = Advice.sowCandidates(ctx.state, o.id, ctx.date, ctx.suggested);
    if (!ids.length) return;
    ids.forEach(id => { ctx.suggested[id] = (ctx.suggested[id] || 0) + 1; });
    const idx = currentPeriodIndex(ctx.date), sow = ids.some(id => startVerb(CROPS[id], ctx.date) === 'Så');
    ctx.add('sa', { key: `sa:${o.id}:ledig:${growingYear(ctx.date)}-${idx}`, kind: 'ledig', rank: 1, objectId: o.id, cropId: ids[0], cropIds: ids, title: `${sow ? 'Så' : 'Plantera'} ${inBox(o)}`, reason: `Ledig. Passar nu: ${ids.map(id => cropName(CROPS[id]).toLowerCase()).join(', ')}`, estimate: true });
  }

  // Steps of perennials are written for planting in spring. A plant set at another time of the year
  // follows the calendar from the next 1 May instead of its own date.
  function yearlyAnchor(planted) {
    const m = planted.getMonth();
    if (m >= 3 && m <= 5) return planted;
    return new Date(m > 5 ? planted.getFullYear() + 1 : planted.getFullYear(), 4, 1);
  }

  // Which occurrence of a care step is due, or null: { n, from }, days counted from planting.
  function dueStep(step, age, harvestEnd) { // KARTA:sasong-skotselsteg
    if (age < step.fromDay) return null;
    if (!step.everyDays) return age <= (step.toDay ?? harvestEnd) ? { n: 0, from: step.fromDay } : null;
    const last = step.toDay ?? (step.everyDays >= YEARLY ? Infinity : harvestEnd);
    const n = Math.floor((Math.min(age, last) - step.fromDay) / step.everyDays), from = step.fromDay + n * step.everyDays;
    const until = Math.min(from + Math.min(step.everyDays, MAX_CARE_DAYS) - 1, Math.max(last, from + CARE_GRACE_DAYS));
    return n >= 0 && age <= until ? { n, from } : null;
  }

  function careTasks(ctx, o, entry, crop, s) {
    if (s.day < 0) return;
    const planted = toDate(entry.plantedDate);
    (crop.careSteps || []).forEach(step => {
      const anchor = step.everyDays >= YEARLY ? yearlyAnchor(planted) : planted;
      const due = dueStep(step, daysBetween(anchor, ctx.date), s.to);
      if (!due) return;
      const often = step.everyDays ? ` · ungefär ${intervalText(step.everyDays)}` : '';
      ctx.add('skot', { key: `skot:${o.id}:${entry.cropId}:${entry.plantedDate}:${step.id}:${due.n}`, kind: 'steg', rank: 0, objectId: o.id, cropId: entry.cropId, stepId: step.id, title: step.text, reason: `${cropName(crop)} ${inBox(o)}${often}`, dueDate: dateStr(addDays(anchor, due.from)), estimate: true });
    });
  }

  const guideFor = o => {
    if (o.type === 'buske' && typeof BERRIES !== 'undefined') return BERRIES[o.species] || null;
    return o.type === 'trad' && typeof FRUIT_TREES !== 'undefined' ? FRUIT_TREES[o.species] || null : null;
  };

  // The window containing the date, as the year it started, or null. Windows may cross new year.
  function windowYear(w, date) {
    const today = `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`, year = date.getFullYear();
    if (w.from <= w.to) return today >= w.from && today <= w.to ? year : null;
    return today >= w.from ? year : today <= w.to ? year - 1 : null;
  }

  // A calendar of berries or fruit trees seen as the six periods of a crop: [{ cls, label }].
  const CALENDAR_CLS = { plantera: 'plantera', skorda: 'skörda' }; // the other kinds are care
  const CLS_ORDER = ['plantera', 'vårda', 'skörda'];
  function calendarPeriods(calendar) { // KARTA:sasong-kalenderperioder
    const md = ([m, d]) => `${pad(m + 1)}-${pad(d)}`, inside = (x, from, to) => (from <= to ? x >= from && x <= to : x >= from || x <= to);
    return PERIOD_LABELS.map((_, i) => {
      const from = md(PERIOD_START[i]), to = md(PERIOD_END[i]);
      const hit = (calendar || []).filter(w => inside(w.from, from, to) || inside(from, w.from, w.to)).map(w => CALENDAR_CLS[w.kind] || 'vårda');
      const cls = CLS_ORDER.filter(c => hit.includes(c)), text = cls.join(' + ');
      return cls.length ? { cls: cls.join('-'), label: text[0].toUpperCase() + text.slice(1) } : { cls: 'vila', label: 'Vila' };
    });
  }
  const calendarNow = (calendar, date) => (calendar || []).filter(w => windowYear(w, toDate(date)) !== null);

  // One task per species, however many bushes or trees of it there are. Planting is left out,
  // because the plant already stands there.
  function calendarTasks(ctx) { // KARTA:sasong-kalender
    const bySpecies = new Map();
    ctx.state.objects.filter(guideFor).forEach(o => bySpecies.set(`${o.type}:${o.species}`, [...(bySpecies.get(`${o.type}:${o.species}`) || []), o]));
    bySpecies.forEach(objects => {
      const guide = guideFor(objects[0]), species = objects[0].species;
      (guide.calendar || []).filter(w => w.kind !== 'plantera').forEach(w => {
        const year = windowYear(w, ctx.date);
        if (year === null) return;
        const group = w.kind === 'skorda' ? 'skord' : 'skot';
        ctx.add(group, { key: `${group}:art-${species}:${w.kind}:${w.from}:${year}`, kind: w.kind, rank: 1, objectId: objects[0].id, objectIds: objects.map(o => o.id), speciesId: species, title: w.text, reason: `${guide.name}${objects.length > 1 ? ` (${objects.length} st)` : ''} · ungefär ${windowDate(w.from)}–${windowDate(w.to)}`, dueDate: `${year}-${w.from}`, estimate: true });
      });
    });
  }
  const windowDate = md => { const [m, d] = md.split('-').map(Number); return `${d} ${MONTHS[m - 1]}`; };

  // { skord: [...], sa: [...], skot: [...] }, most urgent first. A task: { key, group, kind, title,
  // reason, estimate, done, objectId, objectIds?, cropId?, cropIds?, stepId?, speciesId?, dueDate? }. `done` is
  // the date it was ticked off or null; the caller decides whether to show it.
  function tasks(state, date) { // KARTA:sasong-att-gora
    const out = { skord: [], sa: [], skot: [] }, today = toDate(date);
    const ctx = {
      state, date: today, suggested: {},
      add: (group, task) => out[group].push({ ...task, group, done: state.done[task.key] || null })
    };
    state.objects.filter(o => Model.isGrowing(o.type)).forEach(o => {
      const { active } = Model.getEntry(state, o.id);
      if (!active.length) { freeTask(ctx, o); return; }
      const factor = objectSunFactor(state, o);
      active.forEach(entry => {
        const crop = CROPS[entry.cropId], s = stage(crop, entry.plantedDate, today, factor);
        if (!s) return;
        harvestTasks(ctx, o, entry, crop, s);
        sowingTasks(ctx, o, entry, crop, s);
        careTasks(ctx, o, entry, crop, s);
      });
    });
    calendarTasks(ctx);
    Object.values(out).forEach(list => list.sort((a, b) => a.rank - b.rank)); // stable: map order within a rank
    return out;
  }

  return {
    PERIOD_LABELS, TASK_GROUPS, SUN_FACTOR, SOWING,
    toDate, dateStr, addDays, daysBetween, formatDate,
    currentPeriodIndex, growingYear, periodCls, canStartNow, startVerb, nextStartPeriod, isPerennial, lateSowing, stage, sunFactor, objectSunFactor, guideFor, intervalText, dueStep, tasks, boxStatus, nextHarvest, calendarPeriods, calendarNow, windowDate
  };
})();
