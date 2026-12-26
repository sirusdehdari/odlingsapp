// The shell: the store, the tabs, the date, and what happens between screens.
//
// Each tab is a section of its own that stays in the page, so that it keeps its scroll position.
// Only the tab on screen is redrawn when something changes; the others are redrawn when shown.
//
// ctx, given to the screens: { store, today(), statusFor(object), go(tab), redraw(), toTop(),
// openBox(objectId), openCard(id, section), openSetup() }. today() is a Date at midnight.
//
// Addresses: ?datum=YYYY-MM-DD uses another date, ?demo=uppland|tom|utan-odling|v2 shows sample data
// that is never saved, and ?test=1 runs the self-test in js/sjalvtest.js.
const App = (() => { // KARTA:app
  const TABS = [['idag', 'Idag', 'idag'], ['tomt', 'Tomt', 'karta'], ['grodor', 'Grödor', 'blad'], ['dagbok', 'Dagbok', 'bok']];
  const $ = id => document.getElementById(id);
  const screen = tab => $(`flik-${tab}`), scroller = tab => screen(tab).querySelector('.scroll');
  const params = new URLSearchParams(location.search);

  let storage = null, mapOptions = {}, store = null, unsubscribe = () => {}, override = null, shownDate = '', tab = 'idag', saveFailed = false, sample = false;
  let map = null, mapModule = () => (typeof PlotMap === 'undefined' ? null : PlotMap);
  let boxSheet = null;
  const stale = new Set();

  // ---------- Date ----------

  const today = () => override || Season.toDate(new Date());
  function parseDate(text) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text || '')) return null;
    const d = Season.toDate(text);
    return Season.dateStr(d) === text ? d : null;
  }

  function banners() { // KARTA:app-remsor
    const parts = [];
    if (sample || override) parts.push(`<p>${sample ? 'Exempeldata, inget sparas.' : ''} ${override ? `Visar ${Ui.fullDate(override)}, inte dagens datum.${sample ? '' : ' Det du ändrar sparas.'}` : ''}</p>`);
    if (saveFailed) parts.push('<p class="bad">Den senaste ändringen kunde inte sparas på enheten och försvinner när appen stängs. Exportera en säkerhetskopia under Inställningar.</p>');
    $('remsor').innerHTML = parts.join('');
  }

  // ---------- Screens ----------

  const ctx = {
    get store() { return store; },
    today,
    statusFor: object => Season.boxStatus(store.state, object.id, today()),
    go, openBox, openSetup,
    openCard: (id, section) => CropCard.open(id, { store, today, openBox, section }),
    redraw: () => draw(tab),
    toTop: () => { const el = scroller(tab); if (el) el.scrollTop = 0; }
  };

  const RENDER = {
    idag(el) { el.querySelector('.hdr .tx').outerHTML = TodayView.header(ctx); TodayView.render(el.querySelector('.pad'), ctx); },
    grodor(el) { CropList.render(el.querySelector('.tools'), el.querySelector('.pad'), ctx); },
    dagbok(el) { Diary.render(el.querySelector('.chips'), el.querySelector('.pad'), ctx); },
    tomt: drawMap
  };
  function draw(name) {
    stale.delete(name);
    const el = scroller(name), top = el ? el.scrollTop : 0;
    RENDER[name](screen(name));
    if (el) el.scrollTop = top;
  }
  function changed() {
    TABS.forEach(([name]) => stale.add(name));
    // The map listens to the store itself.
    if (tab === 'tomt') stale.delete('tomt'); else draw(tab);
    if (boxSheet) boxSheet.setContent();
  }

  function build() {
    const settings = `<button type="button" class="iconbtn" data-act="settings" aria-label="Inställningar">${Ui.icon('kugg')}</button>`;
    const page = (name, title, tools, body) => `<section class="screen" id="flik-${name}" aria-label="${title}"><header class="hdr"><div class="tx"><h1>${title}</h1></div>${settings}</header>${tools}${body}</section>`;
    const scroll = '<main class="scroll"><div class="pad"></div></main>';
    $('skarmar').innerHTML = page('idag', 'Idag', '', scroll) + page('tomt', 'Tomt', '', '<main class="maphost"></main>')
      + page('grodor', 'Grödor', `<div class="tools">${CropList.tools()}</div>`, scroll) + page('dagbok', 'Dagbok', '<div class="tools chips"></div>', scroll);
    $('flikar').innerHTML = TABS.map(([name, label, icon]) => `<button type="button" data-act="tab" data-v="${name}">${Ui.icon(icon)}${label}</button>`).join('');
    document.querySelectorAll('.hdr').forEach(h => Ui.wire(h, { settings: () => Settings.open(ctx) }));
    Ui.wire(screen('idag').querySelector('.scroll'), TodayView.handlers(ctx));
    [screen('grodor').querySelector('.tools'), scroller('grodor')].forEach(el => Ui.wire(el, CropList.handlers(ctx)));
    screen('grodor').querySelector('input').addEventListener('input', e => { CropList.search(e.target.value); draw('grodor'); ctx.toTop(); });
    const diary = { get store() { return store; }, today, openBox };
    Ui.wire(scroller('dagbok'), Diary.handlers(diary, () => draw('dagbok')));
    Diary.keepDrafts(scroller('dagbok'), diary);
    Ui.wire(screen('dagbok').querySelector('.chips'), { filter: id => { Diary.setFilter(id); draw('dagbok'); ctx.toTop(); } });
  }

  function go(name) { // KARTA:app-flikar
    if (name === tab && screen(name).classList.contains('on')) { if (scroller(name)) scroller(name).scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (tab === 'tomt' && map) map.deselect();
    Sheet.closeAll(); // the map's own sheets are not modal and would stay over the other tabs
    tab = name;
    TABS.forEach(([n]) => { screen(n).classList.toggle('on', n === name); screen(n).inert = n !== name; });
    document.querySelectorAll('#flikar button').forEach(b => { if (b.dataset.v === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (name === 'idag') { TodayView.enter(); stale.add('idag'); }
    if (stale.has(name) || name === 'tomt') draw(name);
  }

  // ---------- The map ----------

  function drawMap(el) { // KARTA:app-karta
    if (map) { map.refresh(); return; }
    const host = el.querySelector('.maphost'), module = mapModule();
    if (!module) {
      host.innerHTML = '<div class="pad"><div class="card emptycard"><h2>Kartan saknas</h2><p>Kartan kunde inte läsas in. Kontrollera uppkopplingen och starta om appen. Dina odlingar finns kvar under Idag.</p></div></div>';
      return;
    }
    host.innerHTML = '';
    map = module.mount(host, {
      store, today,
      statusFor: ctx.statusFor,
      renderGrowing: (bodyEl, objectId, api) => BoxPanel.render(bodyEl, objectId, { store, today, api }),
      bottomOffset: $('flikar').offsetHeight,
      onSelect: () => BoxPanel.reset(),
      storage, ...mapOptions // where the map keeps its view, so that samples and tests have their own
    });
  }
  function unmountMap() {
    if (map) map.destroy();
    map = null;
    screen('tomt').querySelector('.maphost').innerHTML = '';
  }
  function openSetup() { go('tomt'); if (map) map.openSetup(); }

  // ---------- The box panel in a sheet ----------

  function openBox(objectId) { // KARTA:app-lada
    const object = Model.getObject(store.state, objectId);
    if (!object) return null;
    BoxPanel.reset();
    const sheet = Sheet.open({
      id: 'lada', title: Model.displayName(object),
      render(body, handle) {
        if (!body.querySelector('.boxhost')) body.innerHTML = `<div class="boxhost"></div><div class="sheet-foot"><button type="button" class="btn sec wide" data-act="show">${Ui.icon('karta')}Visa på kartan</button></div>`;
        BoxPanel.render(body.querySelector('.boxhost'), objectId, { store, today, api: { refresh: () => handle.setContent(), close: () => handle.close() } });
      },
      onClose: () => { if (boxSheet === sheet) boxSheet = null; }
    });
    boxSheet = sheet;
    Ui.wire(sheet.body, { show: () => { go('tomt'); if (map) map.select(objectId); } });
    return sheet;
  }

  // ---------- Start ----------

  // Every change in the app passes here, also those made in the map, so a failed save is always shown.
  function watchSaving(s) { // KARTA:app-sparfel
    ['commit', 'undo'].forEach(name => {
      const original = s[name];
      s[name] = (...args) => {
        const out = original(...args);
        if ('saved' in out && saveFailed !== !out.saved) { saveFailed = !out.saved; banners(); }
        return out;
      };
    });
    return s;
  }

  // Starts, or starts again, on a storage: window.localStorage or something with the same methods.
  // options: { date, tab, sample, map }, where map holds extra options for PlotMap.mount.
  function start(source, options = {}) { // KARTA:app-start
    storage = source; mapOptions = options.map || {};
    unsubscribe();
    Sheet.closeAll(); Ui.hideToast();
    if (screen('tomt')) unmountMap(); else build();
    store = watchSaving(Model.createStore(storage));
    unsubscribe = store.subscribe(changed);
    if ('date' in options) override = parseDate(options.date);
    sample = !!options.sample; saveFailed = false; shownDate = Season.dateStr(today());
    CropList.reset(); Diary.setFilter(null); TodayView.enter();
    TABS.forEach(([name]) => stale.add(name));
    banners();
    screen(tab).classList.remove('on');
    go(options.tab || 'idag');
  }

  function setDate(text) {
    override = parseDate(text);
    shownDate = Season.dateStr(today());
    banners(); changed();
    if (tab === 'tomt' && map) map.refresh();
  }

  // The app may have been in the background for days, or have been changed in another window.
  function wake() {
    if (!saveFailed) store.reload(); // tells the listeners if something differed
    if (Season.dateStr(today()) !== shownDate) setDate(override ? Season.dateStr(override) : null);
  }

  function watchPage() {
    const bar = $('flikar'), root = document.documentElement;
    new ResizeObserver(() => { if (bar.offsetHeight) root.style.setProperty('--sheet-bottom-offset', `${bar.offsetHeight}px`); }).observe(bar);
    Ui.wire(bar, { tab: go });
    window.addEventListener('storage', e => { if (e.key === Model.STORAGE_KEY && !sample) wake(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !sample) wake(); });
    // iOS pinches the page although the viewport forbids it (B13).
    document.addEventListener('gesturestart', e => e.preventDefault());
    // iOS lays the keyboard over the page. A field in a tab gets the room above it; sheets handle this
    // themselves.
    const vv = window.visualViewport;
    const keyboard = () => {
      const typing = $('app').contains(document.activeElement) && document.activeElement.matches('input, textarea'), covered = vv ? Math.round(window.innerHeight - vv.height) : 0;
      const open = typing && covered > 80;
      root.classList.toggle('typing', open);
      $('app').style.bottom = open ? `${covered}px` : '';
      if (open) document.activeElement.scrollIntoView({ block: 'nearest' });
      if (!typing && !Sheet.top()) window.scrollTo(0, 0);
    };
    if (vv) vv.addEventListener('resize', keyboard);
    document.addEventListener('focusout', () => setTimeout(keyboard, 60));
  }

  const loadScript = src => new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src; el.onload = resolve; el.onerror = () => reject(new Error(`Kunde inte ladda ${src}`));
    document.head.appendChild(el);
  });

  // Private browsing may forbid localStorage altogether. The app then works until it is closed.
  function realStorage() {
    try { window.localStorage.getItem('x'); return window.localStorage; } catch (e) { return { getItem: () => null, setItem() { throw e; } }; }
  }

  async function boot() {
    watchPage();
    if (params.get('test') === '1') { await loadScript('js/exempel.js'); await loadScript('js/sjalvtest.js'); return SelfTest.run(); }
    const date = params.get('datum');
    if (params.has('demo')) {
      await loadScript('js/exempel.js');
      return start(await Samples.storage(params.get('demo'), date), { date, sample: true, map: { photoDb: 'odling_karta_exempel' } });
    }
    start(realStorage(), { date });
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }

  return {
    boot, start, go, openBox, openSetup, setDate, ctx,
    openCard: ctx.openCard,
    openSettings: () => Settings.open(ctx),
    openFilter: () => CropList.openFilter(ctx),
    get store() { return store; }, get tab() { return tab; }, get map() { return map; },
    scroller: () => scroller(tab),
    // Replaces the map for tests. Takes effect at the next start().
    setMapModule(fn) { mapModule = fn; },
    // Ends transitions and puts away messages, for screenshots and tests.
    settle() { Sheet.settle(); Ui.hideToast(); }
  };
})();

// For scripted states. `ready` is fulfilled when the app has started.
window.__app = App;
App.ready = App.boot();
