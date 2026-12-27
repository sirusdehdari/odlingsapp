// Self-test of the shell and the screens, at /?test=1. Runs the real app on localStorage behind the
// prefix "test_", so the saved data is never read or written; the last checks prove that.
// Uses the app the way a finger does: it taps buttons, fills in fields and reads the page.
const SelfTest = (() => { // KARTA:sjalvtest
  const PREFIX = 'test_', DATES = ['2026-04-20', '2026-06-15', '2026-07-20', '2026-09-10', '2026-12-26'];
  // &karta=nej runs everything without js/map.js, as if it were missing.
  const realMap = () => (typeof PlotMap === 'undefined' || new URLSearchParams(location.search).get('karta') === 'nej' ? null : PlotMap);
  const MAP = { photoDb: 'odling_karta_test', instant: true };
  const results = [], problems = [], foreignKeys = new Set();
  let part = '';

  const raw = { get: Storage.prototype.getItem, set: Storage.prototype.setItem, remove: Storage.prototype.removeItem };
  const storage = { getItem: k => raw.get.call(localStorage, PREFIX + k), setItem: (k, v) => raw.set.call(localStorage, PREFIX + k, v) };
  const testKeys = () => Object.keys(localStorage).filter(k => k.startsWith(PREFIX));
  const realData = () => JSON.stringify(Object.keys(localStorage).filter(k => !k.startsWith(PREFIX)).sort().map(k => [k, raw.get.call(localStorage, k)]));

  function ok(name, condition, info = '') { results.push({ name: `${part}: ${name}`, pass: !!condition, info: condition ? '' : typeof info === 'string' ? info : JSON.stringify(info) }); }
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const act = (name, value, root = document) => $$(`[data-act="${name}"]`, root).find(el => value === undefined || el.dataset.v === String(value));
  const tap = el => { if (!el) throw new Error('knappen finns inte'); el.click(); };
  const type = (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const sheet = () => Sheet.top(), body = () => sheet().body, screen = () => document.querySelector('.screen.on');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const state = () => App.store.state, saved = () => JSON.parse(storage.getItem(Model.STORAGE_KEY));
  const objectId = name => state().objects.find(o => o.name === name).id, entry = id => Model.getEntry(state(), id);
  const toast = () => document.querySelector('.toast'), undo = () => tap(toast().querySelector('button'));

  async function start(seed, date, options = {}) {
    testKeys().forEach(k => raw.remove.call(localStorage, k));
    Object.entries(await Samples.seeds(seed, date)).forEach(([k, v]) => storage.setItem(k, v));
    App.start(storage, { date, map: MAP, ...options });
  }
  const restart = date => App.start(storage, { date, map: MAP });

  // What must hold for everything that is on the screen.
  function sound(name) {
    const areas = [screen(), ...$$('.sheet-in .sheet-panel'), document.getElementById('flikar')], width = window.innerWidth;
    const bad = areas.map(a => a.innerHTML.match(/.{0,30}(undefined|NaN|\[object|\bnull\b).{0,20}/)).find(Boolean);
    const own = el => !el.closest('.maphost') && el.getClientRects().length && getComputedStyle(el).visibility === 'visible' && !el.disabled;
    // The handle of a sheet is low, but the whole heading around it reacts in the same way.
    const small = areas.flatMap(a => $$('button:not(.sheet-grab), input, textarea, select, a', a)).filter(own).map(el => [el, el.getBoundingClientRect()]).filter(([, r]) => r.width < 43.5 || r.height < 43.5);
    const wide = areas.flatMap(a => $$('*', a)).filter(el => own(el) && !el.closest('.chips') && !el.closest('svg')).find(el => { const r = el.getBoundingClientRect(); return r.right > width + 1 || r.left < -1; });
    const clipped = areas.flatMap(a => $$('.scroll, .sheet-body', a)).find(el => el.scrollWidth > el.clientWidth + 1);
    const describe = el => `${el.tagName} ${el.className} ”${(el.textContent || '').trim().slice(0, 30)}”`;
    const issues = [bad && `text: ${bad[0]}`, small[0] && `under 44 px: ${describe(small[0][0])} ${Math.round(small[0][1].width)}×${Math.round(small[0][1].height)}`, wide && `utanför skärmen: ${describe(wide)}`, clipped && `rullar i sidled: ${describe(clipped)}`].filter(Boolean);
    ok(name, !issues.length, issues.join('; '));
  }

  // ---------- The tests ----------

  const TESTS = {
    async 'Alla flikar'() {
      for (const seed of ['tom', 'utan-odling', 'uppland', 'v2']) {
        for (const date of DATES) {
          await start(seed, date);
          for (const tab of ['idag', 'tomt', 'grodor', 'dagbok']) { App.go(tab); App.settle(); sound(`${seed} ${date} ${tab}`); }
        }
      }
    },

    async 'Första starten'() {
      await start('tom', '2026-06-15');
      ok('Idag visar vägen till Tomt', /Börja med din tomt/.test(screen().textContent));
      tap(act('map', undefined, screen()));
      ok('Knappen öppnar Tomt', App.tab === 'tomt' && screen().id === 'flik-tomt');
      await start('utan-odling', '2026-06-15');
      ok('Tomt utan odlingar: förklaring', /Inga odlingar ännu/.test(screen().textContent));
      await start('uppland', '2026-12-26');
      ok('Vinter: inget att så', /Inget att så ute förrän i april|Såsäsongen ute börjar i april/.test(screen().textContent));
      App.go('dagbok');
      await start('tom', '2026-12-26'); App.go('dagbok');
      ok('Tom dagbok: förklaring', /Inget skördat ännu/.test(screen().textContent));
    },

    async 'Data från rutnätsversionen'() {
      await start('v2', '2026-06-01');
      ok('Räknas om vid start', saved().version === 3 && saved().objects.length === 4 && entry('obj-1').active[0].cropId === 'radisor');
      ok('Den gamla nyckeln är orörd', storage.getItem(Model.OLD_STORAGE_KEY) === JSON.stringify(Samples.v2()));
      ok('Lådorna syns på Idag', $$('.boxcard').length === 2 && /Låda 1/.test(screen().textContent));
      App.go('dagbok');
      ok('Dagboken följer med', /Spenat/.test(screen().textContent) && /Bra skörd/.test(screen().textContent));
    },

    async 'Datum'() {
      await start('uppland', '2026-07-20');
      ok('Rubrik och remsa visar det valda datumet', /Måndag 20 juli/.test(screen().textContent) && /20 juli 2026/.test(document.getElementById('remsor').textContent));
      App.setDate(null);
      ok('Utan datum visas dagens', new RegExp(Ui.longDate(new Date())).test(screen().querySelector('h1').textContent) && !document.getElementById('remsor').textContent);
      restart('2026-02-31');
      ok('Ett datum som inte finns hoppas över', !document.getElementById('remsor').textContent);
    },

    async 'Att göra'() {
      await start('uppland', '2026-06-15');
      const key = $$('.check')[0].dataset.v, title = $$('.task .t')[0].textContent;
      tap($$('.check')[0]);
      ok('Uppgiften stryks men ligger kvar', act('tick', key).getAttribute('aria-pressed') === 'true' && act('tick', key).closest('.task').classList.contains('done'));
      ok('Sparas med datum', saved().done[key] === '2026-06-15');
      restart('2026-06-15');
      ok('Avbockad efter omstart och dold', !!state().done[key] && !act('tick', key), title);
      tap(act('showDone'));
      ok('Visa avklarade', act('tick', key).getAttribute('aria-pressed') === 'true');
      tap(act('tick', key));
      ok('Går att ta tillbaka', !saved().done[key] && act('tick', key).getAttribute('aria-pressed') === 'false');
      const more = act('expand'), before = $$('.task').length;
      if (more) { tap(more); ok('Visa fler', $$('.task').length > before); }
      tap(document.querySelector('.g-skord .open')); App.settle();
      ok('En skörd öppnar lådan', !!body().querySelector('.boxpanel')); sound('Lådan från Idag');
      sheet().close(); App.settle();
      const care = document.querySelector('.g-skot .open');
      tap(care); App.settle();
      ok('Skötsel öppnar kortet vid Skötsel', body().querySelector('[aria-current]').dataset.v === 'skotsel' && body().scrollTop > 0);
      Sheet.closeAll();
      ok('Alla odlingar har kort', $$('.boxcard').length === 11 && $$('.boxcard .pill').length === 11);
      tap($$('.boxcard')[0]); App.settle();
      ok('Kortet öppnar lådan', document.querySelector('.sheet-h').textContent === 'Häcken 1');
      ok('Solen är märkt som uppskattning', /uppskattning/.test(body().querySelector('.note').textContent));
      Sheet.closeAll();
    },

    async 'Grödor i lådan'() {
      await start('uppland', '2026-06-15');
      const id = objectId('Häcken 7');
      Ui.commit(App.store, Model.removeCrop(state(), id, 0));
      const add = (query, date) => {
        tap(act('add', undefined, body())); App.settle();
        type(body().querySelector('input[type=search]'), query);
        sound(`Sökning efter ${query}`);
        tap(act('choose', undefined, body())); App.settle();
        type(body().querySelector('input[type=date]'), date);
        sound(`Datum för ${query}`);
        tap(act('confirm', undefined, body()));
      };
      App.openBox(id); App.settle();
      ok('Ledig låda ger förslag', $$('[data-act="suggest"]', body()).length > 0);
      tap(act('add', undefined, body())); App.settle();
      const rows = $$('[data-act="choose"]', body()), best = Advice.sowCandidates(state(), id, '2026-06-15');
      ok('Väljaren har alla grödor och börjar med förslagen', rows.length === Object.keys(CROPS).length && best.length > 0 && rows.slice(0, best.length).map(r => r.dataset.v).join() === best.join());
      ok('Det som går att så nu kommer före resten', rows.findIndex(r => !Season.canStartNow(CROPS[r.dataset.v], '2026-06-15')) >= rows.filter(r => Season.canStartNow(CROPS[r.dataset.v], '2026-06-15')).length);
      const picks = () => $$('[data-act="choose"]', body()).map(r => r.dataset.v), field = () => body().querySelector('input[type=search]');
      const chosen = () => $$('.cats [aria-pressed="true"]', body()).map(b => b.dataset.v).join(), inGroup = c => Object.keys(CROPS).filter(k => categoryOf(k, CROPS[k]) === c);
      const group = c => { const b = act('cat', c, body().querySelector('.cats')); if (b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))) b.focus(); tap(b); };
      ok('Raden med grödgrupper', $$('.cats button', body()).map(b => b.textContent).join() === 'Alla,Rotfrukter,Bladgrönt,Kål,Fruktgrönsaker,Baljväxter,Lök,Örter' && chosen() === '');
      ok('Varje gröda finns i en av grupperna', $$('.cats button', body()).slice(1).reduce((n, b) => n + inGroup(b.dataset.v).length, 0) === Object.keys(CROPS).length);
      const input = field(); input.focus(); body().scrollTop = 300; group('rot');
      ok('Rotfrukter ger bara rotfrukter', chosen() === 'rot' && picks().sort().join() === inGroup('rot').sort().join(), picks());
      ok('Listan börjar om från toppen och sökrutan har kvar fokus', body().scrollTop === 0 && field() === input && document.activeElement === input);
      group('ort');
      const row = body().querySelector('.cats').getBoundingClientRect(), last = act('cat', 'ort', body()).getBoundingClientRect();
      ok('Den valda gruppen rullas fram', last.left >= row.left && last.right <= row.right + 1, [last.left, last.right, row.right]);
      group('ort'); ok('Samma grupp igen visar alla', chosen() === '' && picks().length === Object.keys(CROPS).length);
      group('rot'); type(field(), 'kål');
      ok('Sökning och grupp gäller tillsammans', picks().length > 0 && picks().every(c => inGroup('rot').includes(c) && /kål/i.test(CROPS[c].name)), picks());
      type(field(), 'tomat');
      ok('Träff i en annan grupp förklaras', !picks().length && /Ingen träff bland rotfrukter/.test(body().textContent)); sound('Ingen träff i gruppen');
      tap(act('cat', '', body().querySelector('.picklist')));
      ok('Visa alla grupper', chosen() === '' && picks().includes('tomat') && field().value === 'tomat');
      group('rot'); type(field(), 'xyz'); ok('Ingen träff alls', /Ingen gröda matchar/.test(body().textContent) && !act('cat', '', body().querySelector('.picklist')));
      type(field(), ''); tap(act('choose', undefined, body())); App.settle(); tap(act('back', undefined, body())); App.settle();
      ok('Gruppen finns kvar efter Byt gröda', chosen() === 'rot' && picks().length === inGroup('rot').length); sound('Vald grupp');
      sheet().close(); App.settle();
      tap(act('add', undefined, body())); App.settle(); ok('Alla är förvald när bladet öppnas igen', chosen() === '');
      sheet().close();
      add('rädis', '2026-06-10');
      ok('Lägg till sparas', entry(id).active.length === 1 && saved().boxes[id].active[0].cropId === 'radisor' && saved().boxes[id].active[0].plantedDate === '2026-06-10');
      ok('Panelen och kortet på Idag uppdateras', /Rädisor/.test(body().textContent) && /Rädisor/.test($$('.boxcard').find(c => c.dataset.v === id).textContent));
      undo();
      ok('Ångra tar bort den igen', !entry(id).active.length && !saved().boxes[id].active.length && !$$('.pl', body()).length);
      add('radis', '2026-06-10');
      tap(act('edit', 0, body()));
      type(body().querySelector('[data-field="date"]'), '2026-06-01'); sound('Ändra datum');
      tap(act('editSave', 0, body()));
      ok('Nytt datum', saved().boxes[id].active[0].plantedDate === '2026-06-01' && /1 juni/.test(body().textContent));
      undo();
      ok('Ångra datumet', saved().boxes[id].active[0].plantedDate === '2026-06-10');
      tap(act('edit', 0, body())); tap(act('remove', 0, body()));
      ok('Ta bort', !saved().boxes[id].active.length);
      undo();
      ok('Ångra borttagning', saved().boxes[id].active.length === 1);
      ['spenat', 'dill', 'ruccola'].forEach(q => add(q, '2026-06-10'));
      ok('Fyra grödor är högst', entry(id).active.length === 4 && act('add', undefined, body()).disabled && /Högst 4/.test(body().textContent));
      sound('Full låda');
      Sheet.closeAll(); App.settle();
    },

    async 'Skörd'() {
      await start('uppland', '2026-06-15');
      const id = objectId('Häcken 1'), index = entry(id).active.findIndex(e => e.cropId === 'radisor'), before = JSON.stringify(state());
      App.openBox(id); App.settle();
      tap(act('harvest', index, body()));
      const note = () => body().querySelector('[data-harvest="note"]');
      ok('Väntar på att sparas', /inte sparad/.test(body().textContent) && JSON.stringify(state()) === before);
      type(note(), 'Fina <b>rädisor</b> & "stora"'); sound('Väntande skörd');
      sheet().setContent();
      ok('Anteckningen överlever att panelen ritas om', note().value === 'Fina <b>rädisor</b> & "stora"');
      tap(act('harvestCancel', index, body()));
      ok('Ångra före sparning', !note() && JSON.stringify(state()) === before);
      tap(act('harvest', index, body()));
      type(note(), 'Fina <b>rädisor</b>');
      tap(act('harvestSave', index, body()));
      const last = saved().boxes[id].history.slice(-1)[0];
      ok('Flyttas till dagboken', !saved().boxes[id].active.some(e => e.cropId === 'radisor') && last.cropId === 'radisor' && last.harvestedDate === '2026-06-15' && last.note === 'Fina <b>rädisor</b>', last);
      ok('Syns i lådans dagbok, som text', /Fina <b>rädisor<\/b>/.test(body().textContent) && !body().querySelector('.n b'));
      undo();
      ok('Ångra efter sparning', JSON.stringify(saved()) === before);
      Sheet.closeAll();
    },

    async 'Råd'() {
      await start('uppland', '2026-06-15');
      const id = objectId('Soliga 3');
      App.openBox(id); App.settle();
      ok('Tips om goda grannar', $$('.advice.tip', body()).length > 0);
      BoxPanel.openPicker(id, { store: App.store, today: App.ctx.today, save: r => Ui.commit(App.store, r) }, 'potatis'); App.settle();
      ok('Varning innan grödan läggs till', $$('.advice.warn', body()).some(e => /Tomat och Potatis|Potatis och Tomat/.test(e.textContent)));
      tap(act('confirm', undefined, body()));
      ok('Varning i lådan', $$('.advice.warn', body()).some(e => /trivs inte bra ihop/.test(e.textContent))); App.settle(); sound('Låda med varning');
      Sheet.closeAll();
      await start('uppland', '2026-04-20');
      const free = objectId('Soliga 1');
      App.openBox(free); App.settle();
      const wanted = Advice.rotation(state(), free).map(r => r.id);
      ok('Växtföljd efter förra skörden', /efter potatis/.test(body().textContent) && wanted.length > 0 && wanted.every(c => act('suggest', c, body())));
      tap(act('suggest', wanted[0], body())); App.settle(); tap(act('confirm', undefined, body()));
      ok('Förslaget läggs till', entry(free).active[0].cropId === wanted[0]);
      Sheet.closeAll();
    },

    async 'Grödlistan'() {
      await start('uppland', '2026-06-15'); App.go('grodor');
      const rows = () => $$('.crow', screen()), input = screen().querySelector('input'), kinds = { gronsak: CROPS, bar: BERRIES, trad: FRUIT_TREES };
      Object.entries(kinds).forEach(([k, data]) => {
        tap(act('kind', k));
        ok(`${k}: alla rader med remsa`, rows().length === Object.keys(data).length && rows().every(r => r.querySelectorAll('.strip i').length === 6 && r.querySelectorAll('.now').length === 1));
      });
      tap(act('kind', 'gronsak'));
      ok('Visar var grödan växer', /Soliga 3/.test(act('card', 'tomat', screen()).textContent));
      type(input, 'KÅL');
      ok('Sök', rows().length > 3 && rows().every(r => /kål/i.test(r.textContent)));
      type(input, 'rodbet'); ok('Sök utan prickar', rows().length === 1 && rows()[0].dataset.v === 'rodbetor');
      type(input, 'xyz'); ok('Ingen träff förklaras', !rows().length && /Inget matchar/.test(screen().textContent)); sound('Ingen träff');
      type(input, '');
      tap(screen().querySelector('.fbtn')); App.settle(); sound('Filter');
      const set = (key, v) => tap($$('[data-act="set"]', body()).find(b => b.dataset.key === key && b.dataset.v === v));
      set('zone', 'skugga'); ok('Läge', rows().length > 0 && rows().every(r => CROPS[r.dataset.v].zone !== 'sol'));
      set('maintenance', 'latt'); ok('Skötselnivå', rows().length > 0 && rows().every(r => CROPS[r.dataset.v].maintenance === 'latt'));
      tap(act('now', undefined, body())); ok('Så eller plantera nu', rows().length > 0 && rows().every(r => Season.canStartNow(CROPS[r.dataset.v], '2026-06-15')));
      ok('Antal filter och träffar visas', screen().querySelector('.fbtn em').textContent === '3' && new RegExp(`Visa ${rows().length} träff`).test(body().textContent));
      tap(act('clear', undefined, body())); ok('Rensa', rows().length === Object.keys(CROPS).length && screen().querySelector('.fbtn em').hidden);
      tap(act('done', undefined, body())); App.settle();
      App.setDate('2026-09-10'); tap(act('kind', 'bar')); App.openFilter(); App.settle(); tap(act('now', undefined, body()));
      ok('Bär som går att plantera nu', rows().length > 0 && rows().every(r => Season.calendarNow(BERRIES[r.dataset.v].calendar, '2026-09-10').some(w => w.kind === 'plantera')));
      Sheet.closeAll();
    },

    async 'Kort'() {
      await start('uppland', '2026-06-15'); App.go('grodor');
      const expected = { gronsak: Object.keys(CROPS), bar: Object.keys(BERRIES), trad: Object.keys(FRUIT_TREES) };
      ok('Varje kort har sin egen nyckel', new Set(Object.values(expected).flat()).size === Object.values(expected).flat().length);
      Object.values(expected).flat().forEach(id => {
        App.openCard(id); App.settle();
        const it = Ui.item(id), part = k => body().querySelector(`[data-section="${k}"]`), count = $$('.timeline li', part('skotsel')).length;
        const full = CropCard.SECTIONS.every(([k]) => part(k) && part(k).textContent.trim().length > 40);
        const steps = count === (it.kind === 'gronsak' ? it.data.careSteps : it.data.calendar).length, all = part('problem').querySelectorAll('.fix').length === it.data.problem.length;
        ok(`${it.name}: alla avsnitt`, full && steps && all, { full, steps, all });
        sound(`${it.name}: text och mått`);
      });
      App.openCard('tomat', 'problem'); App.settle();
      const top = body().scrollTop, current = () => body().querySelector('.secnav [aria-current]').dataset.v;
      ok('Öppnas vid ett avsnitt', top > 0 && current() === 'problem');
      tap(act('section', 'oversikt', body())); ok('Tillbaka till Översikt', body().scrollTop === 0 && current() === 'oversikt');
      tap(act('section', 'skord', body())); await wait(60); ok('Sista avsnittet markeras', current() === 'skord');
      ok('Hos dig nu', /Soliga 3/.test(body().textContent));
      tap(act('card', undefined, body().querySelector('[data-section="oversikt"]'))); App.settle();
      ok('En granne öppnar sitt kort', sheet().el.getAttribute('aria-label') !== 'Tomat' && $$('.sheet-in').length === 1);
      App.openCard('tomat'); App.settle(); tap(act('box', undefined, body())); App.settle();
      ok('Lådan öppnas från kortet', document.querySelector('.sheet-in .sheet-h').textContent === 'Soliga 3');
      Sheet.closeAll();
      App.openCard('finnsinte'); ok('Okänd gröda ger ett meddelande', !sheet() && /inget kort/.test(toast().textContent)); App.settle();
    },

    async 'Dagbok'() {
      await start('uppland', '2026-09-10'); App.go('dagbok');
      const all = Object.values(state().boxes).reduce((n, e) => n + e.history.length, 0), rows = () => $$('.ev', screen());
      ok('Alla skördar', all > 5 && rows().length === all);
      const months = $$('.month').map(m => m.textContent);
      ok('Månader i fallande ordning', months[0] === 'September 2026' && months[months.length - 1] === 'Augusti 2025', months);
      const id = objectId('Häcken 6');
      tap(act('filter', id, screen()));
      ok('Filter per låda', rows().length === entry(id).history.length && rows().length > 0 && act('filter', id, screen()).getAttribute('aria-pressed') === 'true');
      tap(act('noteEdit', id, screen()));
      const field = () => screen().querySelector('textarea'), index = Number(field().dataset.i);
      type(field(), 'Ny text <i>här</i>'); sound('Anteckning som skrivs');
      Ui.commit(App.store, Model.setDone(state(), 'annat', '2026-09-10'));
      ok('Texten överlever andra ändringar', field().value === 'Ny text <i>här</i>');
      tap(act('noteSave', undefined, screen()));
      ok('Sparas', saved().boxes[id].history[index].note === 'Ny text <i>här</i>' && !field() && /Ny text <i>här<\/i>/.test(screen().textContent));
      restart('2026-09-10'); App.go('dagbok');
      ok('Kvar efter omstart, filtret nollställt', rows().length === all && /Ny text/.test(screen().textContent));
      App.settle();
    },

    async 'Säkerhetskopia'() {
      await start('uppland', '2026-07-20');
      const text = Settings.backupFile(state()).text, original = JSON.stringify(state());
      ok('Filnamn med datum', /^odlingsapp-sakerhetskopia-\d{4}-\d\d-\d\d\.json$/.test(Settings.backupFile(state()).name));
      Ui.commit(App.store, Model.removeCrop(state(), objectId('Soliga 2'), 0));
      Ui.commit(App.store, Model.setLatitude(state(), 65));
      const changed = JSON.stringify(state());
      App.openSettings(); App.settle(); sound('Inställningar');
      Settings.importText(text, App.ctx); App.settle(); sound('Fråga före inläsning');
      ok('Säger vad som ersätts och erbjuder export', /Det här ersätts:/.test(body().textContent) && /skördar i dagboken/.test(body().textContent) && /Exportera det nuvarande först/.test(body().textContent));
      ok('Inget ändras före svaret', JSON.stringify(saved()) === changed);
      tap(act('pick', 2, body())); ok('Avbryt', JSON.stringify(saved()) === changed);
      Settings.importText(text, App.ctx); tap(act('pick', 1, body()));
      ok('Ersätt ger tillbaka allt', JSON.stringify(saved()) === original && !sheet());
      undo(); ok('Inläsningen går att ångra', JSON.stringify(saved()) === changed);
      ok('Fel fil', !Settings.importText('{"a":1}', App.ctx).ok && /kunde inte läsas/.test(toast().textContent) && JSON.stringify(saved()) === changed);
      Settings.importText(JSON.stringify(Samples.v2()), App.ctx); tap(act('pick', 1, body()));
      ok('En gammal kopia räknas om', saved().version === 3 && saved().objects.length === 4);
      await start('tom', '2026-07-20');
      Settings.importText(text, App.ctx); tap(act('pick', 0, body()));
      ok('Till en tom app', JSON.stringify(saved()) === original); App.settle();
    },

    async 'Latitud'() {
      await start('uppland', '2026-07-20');
      const field = () => body().querySelector('[data-latitude]');
      App.openSettings(); App.settle();
      type(field(), '60,5'); tap(act('latitude', undefined, body()));
      ok('Skrivs för hand med komma', saved().plot.latitude === 60.5 && field().value === '60,5');
      type(field(), 'norr'); tap(act('latitude', undefined, body()));
      ok('Fel värde avvisas med förklaring', saved().plot.latitude === 60.5 && /ska vara ett tal/.test(toast().textContent));
      const gps = getCurrentPosition => Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });
      gps(good => good({ coords: { latitude: 59.8586 } })); tap(act('locate', undefined, body()));
      ok('Från platsen', saved().plot.latitude === 59.9 && field().value === '59,9');
      gps((good, bad) => bad()); tap(act('locate', undefined, body()));
      ok('Nekad plats förklaras', /för hand/.test(body().querySelector('[data-say]').textContent) && saved().plot.latitude === 59.9);
      delete navigator.geolocation;
      ok('Versionen visas', body().textContent.includes(APP_VERSION));
      await start('tom', '2026-07-20'); App.openSettings(); App.settle();
      ok('Utan tomt finns inget fält', !field() && /när tomten är ritad/.test(body().textContent)); sound('Inställningar utan tomt');
      Sheet.closeAll();
    },

    async 'Karta'() {
      App.setMapModule(() => null);
      await start('uppland', '2026-07-20'); App.go('tomt');
      ok('Utan karta visas en förklaring', /Kartan saknas/.test(screen().textContent)); sound('Tomt utan karta');
      App.openBox(objectId('Soliga 1')); tap(act('show', undefined, body())); ok('Visa på kartan ger inget fel utan karta', App.tab === 'tomt');

      const calls = [], note = name => (...a) => calls.push([name, ...a]);
      let options = null, host = null;
      App.setMapModule(() => ({ mount(el, o) { host = el; options = o; return { select: note('select'), deselect: note('deselect'), fit: note('fit'), refresh: note('refresh'), openSetup: note('openSetup'), destroy: note('destroy') }; } }));
      await start('uppland', '2026-07-20'); App.go('tomt');
      const id = objectId('Soliga 1'), size = host.getBoundingClientRect(), bar = document.getElementById('flikar');
      ok('Kartan får sina val', options.store === App.store && Season.dateStr(options.today()) === '2026-07-20' && options.bottomOffset === bar.offsetHeight && typeof options.onSelect === 'function');
      ok('Kartan fyller ytan mellan huvudet och flikarna', Math.abs(size.bottom - bar.getBoundingClientRect().top) < 1 && size.width === window.innerWidth && Math.abs(size.top - screen().querySelector('.hdr').getBoundingClientRect().bottom) < 1);
      ok('Läget är detsamma som på Idag', ['ledig', 'vaxer', 'skorda', 'sen', 'vilar'].includes(options.statusFor(Model.getObject(state(), id)).key));
      const box = document.createElement('div'); let refreshed = 0; host.appendChild(box);
      options.renderGrowing(box, id, { refresh: () => { refreshed++; options.renderGrowing(box, id, { refresh() {}, close() {} }); }, close() {} });
      tap(act('edit', 0, box)); tap(act('remove', 0, box));
      ok('Lådan ritas i kartans blad och säger till vid ändring', refreshed === 1 && !entry(id).active.length && !box.querySelector('.pl'));
      App.go('idag'); ok('Markeringen släpps när fliken lämnas', calls.some(c => c[0] === 'deselect'));
      App.openBox(id); tap(act('show', undefined, body()));
      ok('Visa på kartan', App.tab === 'tomt' && calls[calls.length - 1].join() === `select,${id}` && !sheet());
      App.openSettings(); tap(act('setup', undefined, body())); ok('Tomt och mått', calls[calls.length - 1][0] === 'openSetup');
      App.setMapModule(realMap);
      await start('uppland', '2026-07-20'); App.go('tomt'); await wait(100);
      ok(realMap() ? 'Den riktiga kartan startar' : 'Utan js/map.js visas platshållaren', !realMap() ? /Kartan saknas/.test(screen().textContent) : !!App.map && screen().querySelector('.maphost').childElementCount > 0);
      if (App.map) {
        App.map.select(id); await wait(100); App.settle();
        ok('Lådan visas från kartan', !!document.querySelector('.boxpanel'));
        const panel = () => document.querySelector('.boxpanel'), crop = entry(id).active[0].cropId, count = entry(id).history.length;
        tap(act('harvest', 0, panel())); type(panel().querySelector('[data-harvest="note"]'), 'Från kartan'); tap(act('harvestSave', 0, panel())); await wait(100);
        ok('Skörd i kartans blad', saved().boxes[id].history.length === count + 1 && saved().boxes[id].history[count].note === 'Från kartan' && /Från kartan/.test(panel().textContent));
        undo(); await wait(100);
        ok('Ångra i kartans blad', entry(id).active[0].cropId === crop && !/Från kartan/.test(panel().textContent));
        App.settle(); sound('Lådan i kartans blad');
        App.go('idag'); App.settle(); ok('Kartans blad stängs när fliken lämnas', !document.querySelector('.boxpanel'));
        const drawn = () => screen().querySelectorAll('svg.plot polygon').length, before = drawn();
        App.go('tomt'); App.map.debug.act('add'); App.settle(); tap(document.querySelector('[data-map-add=grusgang]')); App.settle(); ok('Ritläget öppnas i appen', App.map.debug.mode === 'brush');
        App.go('idag'); App.settle(); ok('Ritläget stängs när fliken lämnas', App.map.debug.mode === 'select' && !document.querySelector('.map-sheet'));
        App.store.commit(Model.addPath(state(), 'grusgang', [[0, 0], [4, 0], [4, 5]], 1)); await wait(100); App.settle();
        ok('En ritad gång syns i bilden på Idag', drawn() === before + 2 && ![...screen().querySelectorAll('svg.plot polygon')].some(q => /NaN/.test(q.getAttribute('points'))));
      }
    },

    async 'Skalet'() {
      await start('uppland', '2026-06-15');
      App.scroller().scrollTop = 300; App.go('grodor'); App.scroller().scrollTop = 500; App.go('idag');
      ok('Varje flik behåller sin plats', App.scroller().scrollTop === 300);
      App.go('grodor'); ok('Även Grödor', App.scroller().scrollTop === 500);
      ok('Sidan rullar inte', document.documentElement.scrollHeight <= window.innerHeight && window.scrollY === 0);
      ok('Bladen får flikradens höjd', getComputedStyle(document.documentElement).getPropertyValue('--sheet-bottom-offset') === `${document.getElementById('flikar').offsetHeight}px`);
      const full = { getItem: storage.getItem, setItem() { throw new Error('full'); } };
      App.start(full, { date: '2026-06-15', map: MAP }); tap($$('.check')[0]);
      ok('Misslyckad sparning syns', /kunde inte sparas/.test(document.querySelector('#remsor .bad').textContent)); sound('Remsa om sparning');
      App.settle();
      showError('Prov av felremsan');
      const strip = document.getElementById('felremsa');
      ok('Felremsan visar meddelandet', strip.textContent.includes('Prov av felremsan')); strip.remove();
    }
  };

  // ---------- Running and showing ----------

  function show(done) {
    let el = document.getElementById('testresultat');
    if (!el) { el = document.createElement('div'); el.id = 'testresultat'; el.style.cssText = 'position:fixed;inset:0;z-index:900;overflow:auto;background:#fff;padding:16px;font:15px/1.4 system-ui,sans-serif'; document.body.appendChild(el); }
    const failed = results.filter(r => !r.pass), line = r => `<li style="padding:3px 0;border-top:1px solid #ddd"><b style="color:${r.pass ? '#2F6B22' : '#B3261E'}">${r.pass ? 'PASS' : 'FAIL'}</b> ${Ui.esc(r.name)}${r.info ? `<br><code>${Ui.esc(r.info)}</code>` : ''}</li>`;
    el.innerHTML = `<p id="testsumma" style="font-weight:700;margin-bottom:10px">${done ? '' : 'Testar … '}${results.length} kontroller, ${failed.length} fel</p><ul>${[...failed, ...results.filter(r => r.pass)].map(line).join('')}</ul>`;
    document.title = `${done ? (failed.length ? 'FAIL' : 'PASS') : '…'} ${results.length} kontroller, ${failed.length} fel`;
  }

  async function run() {
    const before = realData(), watched = (name, original) => function (key, ...rest) { if (!String(key).startsWith(PREFIX)) foreignKeys.add(`${name} ${key}`); return original.call(this, key, ...rest); };
    Storage.prototype.getItem = watched('läser', raw.get); Storage.prototype.setItem = watched('skriver', raw.set); Storage.prototype.removeItem = watched('tar bort', raw.remove);
    window.addEventListener('error', e => problems.push(e.message || `laddning av ${e.target.src || e.target.href}`));
    window.addEventListener('unhandledrejection', e => problems.push(String(e.reason && e.reason.message || e.reason)));
    App.setMapModule(realMap);
    for (const [name, fn] of Object.entries(TESTS)) {
      part = name;
      try { await fn(); } catch (e) { ok('gick att köra klart', false, `${e.message} ${(e.stack || '').split('\n')[1] || ''}`); Sheet.closeAll(); App.settle(); }
      await wait(0);
    }
    part = 'Allmänt';
    ok('Inga skriptfel', !problems.length && !document.getElementById('felremsa'), problems.join('; '));
    testKeys().forEach(k => raw.remove.call(localStorage, k));
    ok('Rör inga andra nycklar i lagringen', !foreignKeys.size, [...foreignKeys].join(', '));
    ok('Sparad data är oförändrad', realData() === before);
    Object.assign(Storage.prototype, { getItem: raw.get, setItem: raw.set, removeItem: raw.remove });
    ok('Bredden är en telefons', window.innerWidth <= 430, `${window.innerWidth} px`);
    show(true);
    return results.filter(r => !r.pass).length;
  }

  return { run, results };
})();
