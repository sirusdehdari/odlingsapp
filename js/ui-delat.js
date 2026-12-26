// Helpers shared by the screens: text, icons, one catalogue of everything in the guides, messages.
// Depends on the data files, etiketter.js, Model, Season, Sun and Sheet.
const Ui = (() => { // KARTA:ui
  const ICONS = {
    idag: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17M8.5 15l2.3 2.2 4.5-4.4"/>',
    karta: '<path d="M9 4 3.5 6.5v13.5L9 17.5l6 2.5 5.5-2.5V4L15 6.5z M9 4v13.5M15 6.5V20"/>',
    blad: '<path d="M12 21C5 17 5 8 12 3c7 5 7 14 0 18zM12 21V9M12 14l-3-2.5M12 14l3-2.5"/>',
    bok: '<path d="M5 4.5h11a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8.5h6"/>',
    kugg: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
    chev: '<path d="m9 5 7 7-7 7"/>',
    back: '<path d="m15 5-7 7 7 7"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    sok: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    korg: '<path d="M4 10h16l-1.8 9.5H5.8zM8 10c0-7 8-7 8 0M9.5 13.5v3M14.5 13.5v3"/>',
    grodd: '<path d="M12 21v-9M12 12C12 7.5 9 5.5 4 5.5 4 10 7 12 12 12zM12 14c0-4 3-6 8-6 0 4-3 6-8 6z"/>',
    kanna: '<path d="M12 3.5c4 5 6 7.7 6 10.7a6 6 0 0 1-12 0c0-3 2-5.7 6-10.7z"/>',
    ner: '<path d="M12 4v11M7.5 11 12 15.5 16.5 11M4.5 20h15"/>',
    upp: '<path d="M12 16V5M7.5 9 12 4.5 16.5 9M4.5 20h15"/>',
    plats: '<path d="M12 21c-5-5.5-7-8.5-7-11.5a7 7 0 0 1 14 0c0 3-2 6-7 11.5z"/><circle cx="12" cy="9.5" r="2.5"/>',
    penna: '<path d="M4.5 19.5 5.5 15 16 4.5l3.5 3.5L9 18.5zM13.5 7l3.5 3.5"/>'
  };
  const CATEGORY_ICONS = {
    blad: ICONS.blad,
    rot: '<path d="M7.5 9.5h9c0 5-2.3 9.5-4.5 11.5-2.2-2-4.5-6.5-4.5-11.5zM12 9V3.5M12 8.5C9.5 8 8.5 6 8.5 4.5M12 8.5c2.5-.5 3.5-2.5 3.5-4M9 13h2.5M13 16h1.5"/>',
    kal: '<circle cx="12" cy="12.5" r="8.5"/><path d="M12 21v-9M12 16c-3 0-5-1.5-5.5-4.5M12 16c3 0 5-1.5 5.5-4.5M8.5 8c1.5 0 3 1.5 3.5 4 .5-2.5 2-4 3.5-4"/>',
    balj: '<g transform="rotate(-38 12 12)"><path d="M1.5 12C5 6.5 19 6.5 22.5 12 19 17.5 5 17.5 1.5 12z"/><circle cx="7.5" cy="12" r="1.9"/><circle cx="12" cy="12" r="2.1"/><circle cx="16.5" cy="12" r="1.9"/></g>',
    frukt: '<circle cx="12" cy="14" r="7.3"/><path d="M12 7.5V3.5M12 7.5C10.5 9.5 8.5 9.5 7.5 8.5M12 7.5c1.5 2 3.5 2 4.5 1"/>',
    lok: '<path d="M12 3v4c0 2.5-7 4-7 9 0 3 3 5 7 5s7-2 7-5c0-5-7-6.5-7-9M12 21c-2.5-2-2.5-7 0-10 2.5 3 2.5 8 0 10M9.5 3v2.5M14.5 3v2.5"/>',
    ort: '<path d="M12 21V8M12 8c-2-1.5-2-3.5 0-5.5 2 2 2 4 0 5.5zM12 13c-1 -3-3-4-6-3.5.5 3 2.5 4.5 6 3.5zM12 13c1-3 3-4 6-3.5-.5 3-2.5 4.5-6 3.5zM12 18.5c-1-3-3-4-6-3.5.5 3 2.5 4.5 6 3.5zM12 18.5c1-3 3-4 6-3.5-.5 3-2.5 4.5-6 3.5z"/>',
    bar: '<circle cx="8" cy="12.5" r="3.7"/><circle cx="16" cy="12.5" r="3.7"/><circle cx="12" cy="18" r="3.7"/><path d="M8 8.5 12 4l4 4.5M12 4V2.5"/>',
    trad: '<path d="M12 21.5V12M12 16l-3-2.5"/><path d="M12 2.5c3 0 5 1.8 5 4 2 .7 3 2.2 3 4 0 3-2.5 5-5.5 5h-5C6.5 15.5 4 13.5 4 10.5c0-1.8 1-3.3 3-4 0-2.2 2-4 5-4z"/>'
  };

  const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
  const WEEKDAYS = ['Söndag', 'Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag'];
  const TOAST_MS = 6000;

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (name, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  const categoryIcon = cat => `<span class="ci" style="--ct:${CATEGORIES[cat][1]};--cc:${CATEGORIES[cat][2]}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true">${CATEGORY_ICONS[cat]}</svg></span>`;
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const decimal = v => String(v).replace('.', ',');
  const lower = s => s[0].toLowerCase() + s.slice(1);

  // ---------- Dates ----------

  const longDate = d => { const x = Season.toDate(d); return `${x.getDate()} ${MONTHS[x.getMonth()]}`; };
  const fullDate = d => `${longDate(d)} ${Season.toDate(d).getFullYear()}`;
  // The year is left out when it is the current one.
  const dateNear = (d, today) => (Season.toDate(d).getFullYear() === Season.toDate(today).getFullYear() ? longDate(d) : fullDate(d));
  const monthTitle = d => { const x = Season.toDate(d), m = MONTHS[x.getMonth()]; return `${m[0].toUpperCase()}${m.slice(1)} ${x.getFullYear()}`; };
  const weekday = d => WEEKDAYS[Season.toDate(d).getDay()];
  function weekNumber(date) { // ISO 8601: the week belongs to the year of its Thursday
    const d = Season.toDate(date), thursday = Season.addDays(d, 3 - (d.getDay() + 6) % 7);
    return 1 + Math.floor(Season.daysBetween(new Date(thursday.getFullYear(), 0, 1), thursday) / 7);
  }

  // ---------- Catalogue ----------

  // Vegetables, berries and fruit trees in one form: { id, kind, cat, data, name, periods }.
  const guide = (kind, cat) => ([id, data]) => ({ id, kind, cat, data, name: data.name, periods: Season.calendarPeriods(data.calendar) });
  const ITEMS = [ // KARTA:ui-katalog
    ...Object.entries(CROPS).map(([id, data]) => ({ id, kind: 'gronsak', cat: categoryOf(id, data), data, name: data.name, periods: data.perioder })),
    ...Object.entries(BERRIES).map(guide('bar', 'bar')),
    ...Object.entries(FRUIT_TREES).map(guide('trad', 'trad'))
  ].sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  const byId = new Map(ITEMS.map(it => [it.id, it]));
  const item = id => byId.get(id) || null;
  // Saved data may hold a crop that this version does not know.
  const cropName = id => (item(id) ? item(id).name.split(' / ')[0] : `Okänd gröda (${id})`);
  const cropIcon = id => categoryIcon(item(id) ? item(id).cat : 'blad');
  // Also finds "rodbetor", for keyboards without å, ä and ö.
  const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const matches = (it, query) => { const q = query.trim().toLowerCase(); return it.name.toLowerCase().includes(q) || plain(it.name).includes(q); };
  const canStartNow = (it, date) => (it.kind === 'gronsak' ? Season.canStartNow(it.data, date) : Season.calendarNow(it.data.calendar, date).some(w => w.kind === 'plantera'));

  // 'Sådd' or 'Planterad'.
  const startedWord = (cropId, date) => (CROPS[cropId] && Season.startVerb(CROPS[cropId], date) === 'Så' ? 'Sådd' : 'Planterad');

  // Six coloured segments, one per period; a period with two activities is split.
  function strip(periods, date) { // KARTA:ui-remsa
    const now = Season.currentPeriodIndex(date);
    return `<span class="strip" aria-hidden="true">${periods.map((p, i) => `<i${i === now ? ' class="now"' : ''}>${p.cls.split('-').map(c => `<b class="s-${c}"></b>`).join('')}</i>`).join('')}</span>`;
  }
  const LEGEND = `<div class="legend">${[['så', 'Så'], ['plantera', 'Plantera'], ['vårda', 'Vårda'], ['skörda', 'Skörda'], ['vila', 'Vila']].map(([c, l]) => `<span><i class="s-${c}"></i>${l}</span>`).join('')}<span><i class="nowmark"></i>Nu</span></div>`;

  // ---------- Growing objects ----------

  const growing = state => state.objects.filter(o => Model.isGrowing(o.type)).sort((a, b) => Model.displayName(a).localeCompare(Model.displayName(b), 'sv', { numeric: true }));
  const statusPill = s => `<span class="pill p-${s.key}">${esc(s.label)}</span>`;
  const STAGE_KEY = { planned: 'vilar', sprouting: 'vaxer', growing: 'vaxer', ready: 'skorda', continuous: 'skorda', late: 'sen', over: 'vilar', resting: 'vilar' };
  const stagePill = s => (s ? statusPill({ key: STAGE_KEY[s.key], label: s.label }) : '');
  const sizeText = o => { const s = Geo.size(o), m = v => decimal(Math.round(v * 10) / 10); return o.shape === 'circle' ? `${m(o.r * 2)} m i diameter` : `${m(s.w)} × ${m(s.l)} m`; };
  function sunText(state, object) {
    const sun = Sun.seasonFor(state, object);
    return sun ? `${Sun.BUCKET_LABEL[sun.bucket]}, ungefär ${decimal(sun.approxHours)} soltimmar per dag april–september (uppskattning)` : 'Sol okänd tills tomten är ritad';
  }

  // ---------- Events and saving ----------

  // One listener per container. An element with data-act="x" and data-v="y" calls handlers.x('y', element).
  function wire(root, handlers) {
    root.addEventListener('click', e => {
      const el = e.target.closest('[data-act]');
      if (el && root.contains(el) && handlers[el.dataset.act]) handlers[el.dataset.act](el.dataset.v, el);
    });
  }

  // Commits an edit and tells the outcome. With `text`, the message offers to undo it.
  function commit(store, result, text) { // KARTA:ui-spara
    const out = store.commit(result);
    if (!out.ok) toast(out.message);
    else if (out.saved === false) toast('Ändringen kunde inte sparas på enheten. Den försvinner när appen stängs.');
    else if (text) toast(text, { undo: store });
    return out;
  }

  let hideToast = () => {};
  function toast(text, { undo } = {}) { // KARTA:ui-meddelande
    hideToast();
    const el = document.createElement('div');
    el.className = 'toast'; el.setAttribute('role', 'status');
    el.innerHTML = `<span>${esc(text)}</span>${undo ? '<button type="button">Ångra</button>' : ''}`;
    document.body.appendChild(el);
    el.offsetWidth; el.classList.add('on');
    // Undo takes back the latest change, so the offer ends as soon as something else is changed.
    const mine = undo && undo.state, unsubscribe = undo ? undo.subscribe(state => { if (state !== mine) hide(); }) : () => {};
    const timer = setTimeout(() => hide(), TOAST_MS);
    const hide = () => { clearTimeout(timer); unsubscribe(); el.remove(); hideToast = () => {}; };
    hideToast = hide;
    if (undo) el.querySelector('button').addEventListener('click', () => { hide(); undo.undo(); });
  }

  // A question with buttons: [{ label, cls, act }]. The sheet closes before act runs, unless keep is set.
  function ask({ title, html, buttons }) {
    const sheet = Sheet.open({ id: 'fraga', title, content: `<div class="ask">${html}</div><div class="sheet-foot stack">${buttons.map((b, i) => `<button type="button" class="btn ${b.cls || 'sec'}" data-act="pick" data-v="${i}">${b.label}</button>`).join('')}</div>` });
    wire(sheet.body, { pick: i => { const b = buttons[i]; if (!b.keep) sheet.close(); if (b.act) b.act(); } });
    return sheet;
  }

  return {
    MONTHS, ITEMS, LEGEND, esc, icon, categoryIcon, count, decimal, lower,
    longDate, fullDate, dateNear, monthTitle, weekday, weekNumber,
    item, cropName, cropIcon, matches, canStartNow, startedWord, strip,
    growing, statusPill, stagePill, sizeText, sunText,
    wire, commit, toast, hideToast: () => hideToast(), ask
  };
})();
