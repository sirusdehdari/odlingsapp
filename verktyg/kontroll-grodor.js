// Kontrollerar innehållet i js/crops.js, js/berries.js och js/trees.js, och att etiketterna i
// js/etiketter.js täcker dem.
// Kör från webapp/:  node verktyg/kontroll-grodor.js
// Skriver ut varje fel och en sammanfattning. Avslutar med kod 1 om något är fel.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JS_DIR = path.join(__dirname, '..', 'js');
const read = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');

// Filerna är vanliga skript med globala const. De körs i samma sammanhang, och
// det sista uttrycket plockar ut värdena (const hamnar inte på sandlådeobjektet).
const context = vm.createContext({});
['crops.js', 'berries.js', 'trees.js', 'etiketter.js'].forEach(f => vm.runInContext(read(f), context, { filename: f }));
const { CROPS, BERRIES, FRUIT_TREES } = vm.runInContext('({ CROPS, BERRIES, FRUIT_TREES })', context);

const { FAMILY_LABEL, CATEGORIES, CATEGORY_CROPS, FAMILY_CATEGORY, categoryOf } = vm.runInContext('({ FAMILY_LABEL, CATEGORIES, CATEGORY_CROPS, FAMILY_CATEGORY, categoryOf })', context);
const FAMILIES = Object.keys(FAMILY_LABEL);

const ALLOWED_CLS = ['så', 'plantera', 'vårda', 'skörda', 'vila', 'så-skörda', 'vårda-skörda'];
const ALLOWED = {
  zone: ['sol', 'skugga', 'valfri'],
  maintenance: ['latt', 'medel', 'krav'],
  feederType: ['heavy', 'light', 'builder'],
  family: FAMILIES,
  harvestMode: ['continuous', 'once']
};
const CALENDAR_KINDS = ['beskara', 'plantera', 'godsla', 'skydda', 'skorda', 'ovrigt'];
// Finns i berries.js men får användas som kompanjon bland grödorna.
const COMPANION_EXCEPTIONS = ['jordgubbar'];

// Överensstämmelse mellan growth och perioder (B19.6).
// Startdatum är mitten av grödans första period med cls 'plantera', annars 'så'/'så-skörda'.
// 'plantera' går före eftersom dagarna räknas från utplanteringen när en gröda förodlas inne.
// Regel 1: varje period som skördefönstret (start + harvestDays) berör ska vara en skördeperiod.
//   För fönster som slutar ett år eller mer efter planteringen (fleråriga: rabarber, pepparrot)
//   prövas bara fönstrets första och sista dag, annars skulle hela året behöva vara skörd.
// Regel 2: den första skördeperioden får inte ta slut före den tidigaste möjliga skördedagen
//   (periodens första dag, eller datumet i PLANT_DATE, + harvestDays[0]). Den prövas inte när
//   första skörden kommer efter ett år eller mer, för då visar perioder en etablerad planta.
const HARVEST_CLS = ['skörda', 'så-skörda', 'vårda-skörda'];
const PERIOD_NAMES = ['apr–maj', 'jun', 'jul', 'aug', 'sep–okt', 'nov–mar'];
const PERIOD_START = [[3, 1], [5, 1], [6, 1], [7, 1], [8, 1], [10, 1]]; // [månad från 0, dag]
// Undantag: grödor vars planteringstext anger ett smalare fönster än perioden, eller som saknar såperiod.
const PLANT_DATE = {
  kalrot: [4, 25],     // sås mitten av maj till midsommar
  kalrabbi: [4, 20],   // sås ute från mitten av maj, förodlade plantor sätts ut då
  buskbona: [4, 28],   // sås från sista veckan i maj
  sellerirot: [5, 1],  // planteras ut i slutet av maj eller i juni
  rabarber: [4, 1]     // planteras på våren, perioder visar en etablerad planta
};
const DAY = 86400000;
const YEAR = 2025; // Startår för beräkningen. Varken 2025 eller 2026 är skottår.

let errorCount = 0;
function error(id, msg) {
  errorCount++;
  console.log(`FEL  ${id}: ${msg}`);
}

const isText = v => typeof v === 'string' && v.trim() !== '';

function checkText(id, field, value) {
  if (!isText(value)) error(id, `${field} saknas eller är inte en ifylld text`);
}

function checkRange(id, field, value) {
  const ok = Array.isArray(value) && value.length === 2
    && value.every(n => Number.isFinite(n) && n > 0) && value[0] <= value[1];
  if (!ok) error(id, `${field} ska vara [min, max] med min ≤ max, är ${JSON.stringify(value)}`);
}

function checkProblems(id, list) {
  if (!Array.isArray(list) || !list.length) {
    error(id, 'problem saknas eller är tom');
    return;
  }
  list.forEach((p, i) => ['symptom', 'orsak', 'atgard'].forEach(key => checkText(id, `problem[${i}].${key}`, p?.[key])));
}

function checkCompanions(id, c) {
  ['companionGood', 'companionBad'].forEach(field => {
    const list = c[field];
    if (!Array.isArray(list)) {
      error(id, `${field} ska vara en lista`);
      return;
    }
    list.forEach(other => {
      if (other === id) error(id, `${field} innehåller grödan själv`);
      else if (!Object.hasOwn(CROPS, other) && !COMPANION_EXCEPTIONS.includes(other)) error(id, `${field}: okänd gröda "${other}"`);
    });
    if (new Set(list).size !== list.length) error(id, `${field} innehåller dubbletter`);
  });
  if (Array.isArray(c.companionGood) && Array.isArray(c.companionBad)) {
    c.companionGood.filter(x => c.companionBad.includes(x))
      .forEach(x => error(id, `"${x}" står i både companionGood och companionBad`));
  }
}

function checkCareSteps(id, steps) {
  if (!Array.isArray(steps)) {
    error(id, 'careSteps ska vara en lista (tom om inget behövs)');
    return;
  }
  const seen = new Set();
  steps.forEach((s, i) => {
    const at = `careSteps[${i}]`;
    if (typeof s?.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(s.id)) error(id, `${at}.id ska vara en kort nyckel med a–z, är ${JSON.stringify(s?.id)}`);
    else if (seen.has(s.id)) error(id, `${at}.id "${s.id}" finns redan`);
    seen.add(s?.id);
    checkText(id, `${at}.text`, s?.text);
    if (!Number.isInteger(s?.fromDay) || s.fromDay < 0) error(id, `${at}.fromDay ska vara ett heltal ≥ 0, är ${JSON.stringify(s?.fromDay)}`);
    if (s?.toDay !== undefined && !(Number.isInteger(s.toDay) && s.fromDay <= s.toDay)) error(id, `${at}.toDay ska vara ett heltal ≥ fromDay, är ${JSON.stringify(s.toDay)}`);
    if (s?.everyDays !== undefined && !(Number.isInteger(s.everyDays) && s.everyDays > 0)) error(id, `${at}.everyDays ska vara ett heltal > 0, är ${JSON.stringify(s.everyDays)}`);
    if (s?.toDay === undefined && s?.everyDays === undefined) error(id, `${at} behöver toDay eller everyDays`);
  });
}

function isMonthDay(value) {
  const m = typeof value === 'string' && value.match(/^(\d\d)-(\d\d)$/);
  if (!m) return false;
  const d = new Date(Date.UTC(YEAR, m[1] - 1, +m[2]));
  return d.getUTCMonth() === m[1] - 1 && d.getUTCDate() === +m[2];
}

function checkCalendar(id, list) {
  if (!Array.isArray(list) || !list.length) {
    error(id, 'calendar saknas eller är tom');
    return;
  }
  list.forEach((e, i) => {
    ['from', 'to'].forEach(key => {
      if (!isMonthDay(e?.[key])) error(id, `calendar[${i}].${key} ska vara ett datum 'MM-DD', är ${JSON.stringify(e?.[key])}`);
    });
    if (!CALENDAR_KINDS.includes(e?.kind)) error(id, `calendar[${i}].kind har otillåtet värde ${JSON.stringify(e?.kind)}`);
    checkText(id, `calendar[${i}].text`, e?.text);
  });
}

const periodStart = n => Date.UTC(YEAR + Math.floor(n / 6), ...PERIOD_START[n % 6]);
// Löpande periodnummer: 0–5 första året från april, 6–11 nästa år och så vidare.
function periodNumber(time) {
  let n = 0;
  while (periodStart(n + 1) <= time) n++;
  return n;
}
const dateText = time => new Date(time).toISOString().slice(5, 10);

function checkGrowthPeriods(id, c) {
  const isHarvest = n => HARVEST_CLS.includes(c.perioder[n % 6].cls);
  const [min, max] = c.growth.harvestDays;
  let start, earliest;
  if (Object.hasOwn(PLANT_DATE, id)) {
    start = earliest = Date.UTC(YEAR, ...PLANT_DATE[id]);
  } else {
    let first = c.perioder.findIndex(p => p.cls === 'plantera');
    if (first < 0) first = c.perioder.findIndex(p => ['så', 'så-skörda'].includes(p.cls));
    if (first < 0) {
      error(id, 'perioder har ingen så- eller planteringsperiod, och grödan saknas i PLANT_DATE');
      return;
    }
    earliest = periodStart(first);
    start = earliest + Math.floor((periodStart(first + 1) - earliest) / DAY / 2) * DAY;
  }

  const from = start + min * DAY;
  const to = start + max * DAY;
  let touched = [];
  for (let n = periodNumber(from); n <= periodNumber(to); n++) touched.push(n);
  if (max >= 365) touched = [...new Set([touched[0], touched[touched.length - 1]])];
  touched.filter(n => !isHarvest(n)).forEach(n => {
    error(id, `growth ger skörd ${dateText(from)} till ${dateText(to)} vid start ${dateText(start)}, men perioden ${PERIOD_NAMES[n % 6]} är "${c.perioder[n % 6].cls}"`);
  });

  if (min >= 365) return;
  const startNumber = periodNumber(start);
  const firstHarvest = [0, 1, 2, 3, 4, 5].map(i => startNumber + i).find(isHarvest);
  if (firstHarvest === undefined) error(id, 'perioder har ingen skördeperiod');
  else if (periodStart(firstHarvest + 1) <= earliest + min * DAY) {
    error(id, `skörd anges från ${PERIOD_NAMES[firstHarvest % 6]}, men tidigaste möjliga skördedag är ${dateText(earliest + min * DAY)}`);
  }
}

function checkCrop(id, c) { // KARTA:kontroll-grodor
  ['name', 'sub', 'skörd', 'tips', 'vattning'].forEach(field => checkText(id, field, c[field]));

  Object.entries(ALLOWED).forEach(([field, values]) => {
    if (!values.includes(c[field])) error(id, `${field} har otillåtet värde ${JSON.stringify(c[field])}`);
  });

  const before = errorCount;
  checkRange(id, 'growth.harvestDays', c.growth?.harvestDays);
  if (c.growth?.germinateDays !== undefined) checkRange(id, 'growth.germinateDays', c.growth.germinateDays);

  if (!Array.isArray(c.perioder) || c.perioder.length !== 6) {
    error(id, `perioder ska ha sex poster, har ${c.perioder?.length}`);
  } else {
    c.perioder.forEach((p, i) => {
      if (!ALLOWED_CLS.includes(p?.cls)) error(id, `perioder[${i}].cls har otillåtet värde ${JSON.stringify(p?.cls)}`);
      checkText(id, `perioder[${i}].label`, p?.label);
    });
  }

  // Kräver giltiga growth och perioder, så hoppa över den om något ovan redan är fel.
  if (errorCount === before) checkGrowthPeriods(id, c);
  checkCareSteps(id, c.careSteps);

  checkText(id, 'plantering.titel', c.plantering?.titel);
  checkText(id, 'plantering.text', c.plantering?.text);

  if (!Array.isArray(c.skotsel) || !c.skotsel.length) error(id, 'skotsel saknas eller är tom');
  else c.skotsel.forEach((s, i) => checkText(id, `skotsel[${i}]`, s));

  if (c.sorter !== undefined) {
    if (!Array.isArray(c.sorter) || !c.sorter.length) error(id, 'sorter ska vara en ifylld lista eller utelämnas');
    else c.sorter.forEach((s, i) => ['namn', 'beskrivning'].forEach(key => checkText(id, `sorter[${i}].${key}`, s?.[key])));
  }

  checkCompanions(id, c);
  checkProblems(id, c.problem);
}

Object.entries(CROPS).forEach(([id, c]) => checkCrop(id, c));

// Varje växtfamilj hör till en grupp med symbol och färg, och undantagen gäller grödor som finns.
FAMILIES.forEach(f => { if (!CATEGORIES[FAMILY_CATEGORY[f]]) error(`etiketter.js ${f}`, 'familjen saknar giltig grupp i FAMILY_CATEGORY'); });
Object.entries(CATEGORY_CROPS).forEach(([group, ids]) => ids.forEach(id => {
  if (!CATEGORIES[group]) error(`etiketter.js ${group}`, 'gruppen finns inte i CATEGORIES');
  if (!CROPS[id]) error(`etiketter.js ${id}`, 'grödan i CATEGORY_CROPS finns inte');
  else if (categoryOf(id, CROPS[id]) !== group) error(`etiketter.js ${id}`, 'grödan står i flera grupper');
}));
[['bärbuske', BERRIES], ['fruktträd', FRUIT_TREES]].forEach(([kind, bank]) => {
  Object.entries(bank).forEach(([id, entry]) => {
    checkText(`${kind} ${id}`, 'vattning', entry.vattning);
    checkCalendar(`${kind} ${id}`, entry.calendar);
    checkProblems(`${kind} ${id}`, entry.problem);
  });
});

const count = bank => Object.keys(bank).length;
console.log(`Kontrollerade ${count(CROPS)} grödor, ${count(BERRIES)} bärbuskar och ${count(FRUIT_TREES)} fruktträd: ${errorCount} fel.`);
process.exitCode = errorCount ? 1 : 0;
