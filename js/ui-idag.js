// The Idag tab: the week's tasks, the growing objects and a small picture of the plot.
// Depends on Ui, Season, Model and Geo. ctx is described in app.js.
const TodayView = (() => { // KARTA:ui-idag
  const { esc, icon, count } = Ui;
  const LIMIT = 4; // rows per group before "Visa fler"
  const GROUP_ICON = { skord: 'korg', sa: 'grodd', skot: 'kanna' };
  const expanded = new Set();  // groups shown in full
  let showDone = false;
  // Tasks ticked since the tab was opened stay in place, struck through, so that a mistake is easy
  // to take back. The next time the tab is opened they are behind "Visa avklarade".
  const justDone = new Set();
  function enter() { justDone.clear(); expanded.clear(); showDone = false; }

  function header(ctx) {
    const d = ctx.today();
    return `<div class="tx"><h1>${Ui.weekday(d)} ${Ui.longDate(d)}</h1><p>${SEASON_NOTE[Season.currentPeriodIndex(d)]}</p></div>`;
  }

  // ---------- Tasks ----------

  // Estimated times get a sign, unless the text says so itself or it is a suggestion without a time.
  const marked = t => t.estimate && t.kind !== 'ledig' && !/ungefär|omkring/.test(t.reason);
  function taskRow(t, state) {
    const lead = t.cropId && t.kind !== 'ledig' ? Ui.cropIcon(t.cropId) : t.speciesId ? Ui.cropIcon(t.speciesId) : `<span class="ci ci-free">${icon('grodd')}</span>`;
    const where = t.speciesId ? `data-act="care" data-v="${t.speciesId}" data-section="${t.group === 'skord' ? 'skord' : 'skotsel'}"`
      : t.group === 'skot' ? `data-act="care" data-v="${t.cropId}" data-section="skotsel"` : `data-act="box" data-v="${esc(t.objectId)}"`;
    const estimate = marked(t) ? '&nbsp;<span class="est" title="Uppskattad tid" aria-label="uppskattad tid">≈</span>' : '';
    return `<div class="task${t.done ? ' done' : ''}"><button type="button" class="check" data-act="tick" data-v="${esc(t.key)}" aria-pressed="${!!t.done}" aria-label="Klar: ${esc(t.title)}, ${esc(t.reason)}"><i>${icon('check')}</i></button>
      <button type="button" class="open" ${where}>${lead}<span class="txt"><span class="t">${esc(t.title)}</span><span class="m">${esc(t.reason)}${estimate}</span></span>${icon('chev', 'chev')}</button></div>`;
  }

  // "Näst på tur är ...", or '' if nothing is on its way.
  function nextText(ctx) {
    const state = ctx.store.state, date = ctx.today(), next = Season.nextHarvest(state, date);
    return next ? `Näst på tur är ${esc(Ui.lower(Ui.cropName(next.cropId)))} i ${esc(Model.displayName(Model.getObject(state, next.objectId)))}, omkring ${Ui.dateNear(next.date, date)}.` : '';
  }
  function emptyText(group, ctx) {
    if (group === 'skord') return `Inget att skörda. ${nextText(ctx)}`;
    if (group === 'sa') return Season.currentPeriodIndex(ctx.today()) === 5 ? 'Inget att så ute förrän i april.' : 'Inget att så eller plantera.';
    return 'Inget som behöver skötas.';
  }

  function groupHtml(group, tasks, ctx) {
    const state = ctx.store.state, visible = tasks.filter(t => !t.done || showDone || justDone.has(t.key));
    const all = expanded.has(group) || visible.length <= LIMIT + 1, shown = all ? visible : visible.slice(0, LIMIT), left = tasks.filter(t => !t.done).length;
    return `<section class="card grp g-${group}"><h3 class="grp-h">${icon(GROUP_ICON[group])}${Season.TASK_GROUPS[group]}<b>${tasks.length ? (left ? (left < tasks.length ? `${left} kvar` : `${left} st`) : 'Klart') : ''}</b></h3>
      ${shown.map(t => taskRow(t, state)).join('')}
      ${visible.length ? '' : `<p class="empty">${tasks.length ? 'Allt är avbockat.' : emptyText(group, ctx)}</p>`}
      ${all ? '' : `<button type="button" class="more" data-act="expand" data-v="${group}">Visa ${visible.length - shown.length} till</button>`}</section>`;
  }

  function tasksHtml(ctx) {
    const lists = Season.tasks(ctx.store.state, ctx.today()), all = Object.values(lists).flat(), done = all.filter(t => t.done && !justDone.has(t.key)).length;
    const body = all.length ? Object.entries(lists).map(([g, l]) => groupHtml(g, l, ctx)).join('')
      : `<div class="card emptycard"><h2>Inget att göra</h2><p>${Season.currentPeriodIndex(ctx.today()) === 5 ? 'Såsäsongen ute börjar i april. Då kommer förslag på vad som passar i dina lediga odlingar.' : 'Det finns inga uppgifter för den här veckan.'} ${nextText(ctx)}</p></div>`;
    return `<div class="h2row"><h2>Att göra den här veckan</h2><span>v. ${Ui.weekNumber(ctx.today())}</span></div>${body}
      ${done || showDone ? `<button type="button" class="textbtn" data-act="showDone">${showDone ? 'Dölj avklarade' : `Visa avklarade (${done})`}</button>` : ''}
      ${all.some(marked) ? '<p class="note foot">≈ betyder att tiden är uppskattad utifrån sådatum, sol och ort.</p>' : ''}`;
  }

  // ---------- The growing objects ----------

  function boxCard(o, ctx) {
    const state = ctx.store.state, names = Model.getEntry(state, o.id).active.map(e => Ui.cropName(e.cropId)), sun = Sun.seasonFor(state, o);
    return `<button type="button" class="boxcard" data-act="box" data-v="${esc(o.id)}"><span class="bn">${esc(Model.displayName(o))}</span>
      <span class="bc${names.length ? '' : ' none'}">${names.length ? esc(names.join(', ')) : 'Inget odlas'}</span>
      <span class="bf">${Ui.statusPill(ctx.statusFor(o))}${sun ? `<span class="sun">${Sun.BUCKET_LABEL[sun.bucket]}</span>` : ''}</span></button>`;
  }

  // ---------- The plot ----------

  const FILL = { grusgang: '#DAD3C7', altan: '#CDB08C', byggnad: '#C9A183', hack: '#7F9F6A', buske: '#8FB07A', trad: '#7F9F6A', sten: '#B5AEA3' };
  // North is up. The y axis is turned, because SVG counts downwards.
  function thumbnail(ctx) { // KARTA:ui-idag-tomtbild
    const state = ctx.store.state, points = state.plot ? state.plot.outline : [], b = Geo.boundsOf([...points, ...state.objects.flatMap(o => { const q = Geo.bbox(o); return [[q.x0, q.y0], [q.x1, q.y1]]; })]);
    const pad = 1, w = b.x1 - b.x0 + 2 * pad, h = b.y1 - b.y0 + 2 * pad, scale = Math.max(w / 128, h / 172), n = v => v.toFixed(2);
    const at = p => `${n(p[0] - b.x0 + pad)},${n(b.y1 - p[1] + pad)}`, poly = (pts, attrs) => `<polygon points="${pts.map(at).join(' ')}" ${attrs}/>`;
    // Boxes are drawn at least 4 px wide, otherwise their colour cannot be seen.
    const big = o => (o.shape === 'rect' ? { ...o, w: Math.max(o.w, 4 * scale), l: Math.max(o.l, 4 * scale) } : o);
    const objects = [...state.objects].sort((a, c) => Model.DRAW_ORDER.indexOf(a.type) - Model.DRAW_ORDER.indexOf(c.type)).map(o => (Model.isGrowing(o.type)
      ? poly(Geo.footprint(big(o)), `class="st-${ctx.statusFor(o).key}" stroke="#6B4F2C" stroke-width="${n(scale * 0.8)}" stroke-linejoin="round"`)
      : Geo.parts(o).map(part => poly(part, `fill="${FILL[o.type] || '#C9C1B4'}"${o.type === 'trad' ? ' opacity=".75"' : ''}`)).join('')));
    return `<svg class="plot" viewBox="0 0 ${n(w)} ${n(h)}" aria-hidden="true">${points.length ? poly(points, `fill="#DCE8CB" stroke="#8C7A5C" stroke-width="${n(scale * 1.2)}" stroke-linejoin="round"`) : ''}${objects.join('')}</svg>`;
  }

  function teaser(ctx, boxes) {
    const n = boxes.filter(o => ['skorda', 'sen'].includes(ctx.statusFor(o).key)).length;
    return `<button type="button" class="card teaser" data-act="map">${thumbnail(ctx)}<span class="tx"><span class="th">Tomten</span>${boxes.length ? (n ? `${n} av ${count(boxes.length, 'odling', 'odlingar')} har något att skörda.` : 'Inget att skörda just nu.') : 'Se och ändra tomten på kartan.'} Öppna kartan för att se var allt ligger.</span>${icon('chev', 'chev')}</button>`;
  }

  const start = (title, text, label) => `<div class="card emptycard"><h2>${title}</h2><p>${text}</p><button type="button" class="btn prim wide" data-act="map">${label}</button></div>`;

  function render(body, ctx) {
    const state = ctx.store.state, boxes = Ui.growing(state), hasObjects = state.objects.length > 0;
    if (!state.plot && !hasObjects) {
      body.innerHTML = start('Börja med din tomt', 'Rita tomten och placera dina lådor på kartan. Sedan visar den här sidan vad som behöver göras varje vecka. Grödorna kan du läsa om direkt under fliken Grödor.', 'Till Tomt');
      return;
    }
    body.innerHTML = `${boxes.length || Season.tasks(state, ctx.today()).skot.length ? tasksHtml(ctx) : ''}
      ${boxes.length ? `<div class="h2row"><h2>Mina odlingar</h2><span>${boxes.length} st</span></div><div class="boxgrid">${boxes.map(o => boxCard(o, ctx)).join('')}</div><p class="note foot">Stadium och sol är uppskattningar.</p>`
    : start('Inga odlingar ännu', 'Lägg till en odlingslåda, pallkrage eller bädd på kartan. Då kan du fylla den med grödor och få förslag på vad som passar.', 'Till kartan')}
      ${teaser(ctx, boxes)}`;
  }

  const handlers = ctx => ({
    tick(key) {
      const done = !!ctx.store.state.done[key];
      if (done) justDone.delete(key); else justDone.add(key);
      Ui.commit(ctx.store, Model.setDone(ctx.store.state, key, done ? null : Season.dateStr(ctx.today())));
    },
    expand(group) { expanded.add(group); ctx.redraw(); },
    showDone() { showDone = !showDone; ctx.redraw(); },
    care: (id, el) => ctx.openCard(id, el.dataset.section),
    box: id => ctx.openBox(id),
    map: () => ctx.go('tomt')
  });

  return { enter, header, render, handlers };
})();
