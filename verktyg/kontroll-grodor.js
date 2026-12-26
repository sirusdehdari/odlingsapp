// Kontrollerar innehållet i js/crops.js, js/berries.js och js/trees.js.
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
['crops.js', 'berries.js', 'trees.js'].forEach(f => vm.runInContext(read(f), context, { filename: f }));
const { CROPS, BERRIES, FRUIT_TREES } = vm.runInContext('({ CROPS, BERRIES, FRUIT_TREES })', context);

// app.js kräver en webbläsare, så bara objektet FAMILY_LABEL läses ut ur texten.
const familyMatch = read('app.js').match(/const FAMILY_LABEL = (\{[\s\S]*?\n\});/);
if (!familyMatch) {
  console.error('FEL  hittar inte FAMILY_LABEL i js/app.js');
  process.exit(1);
}
const FAMILIES = Object.keys(vm.runInNewContext(`(${familyMatch[1]})`));

const ALLOWED_CLS = ['så', 'plantera', 'vårda', 'skörda', 'vila', 'så-skörda', 'vårda-skörda'];
const ALLOWED = {
  zone: ['sol', 'skugga', 'valfri'],
  maintenance: ['latt', 'medel', 'krav'],
  feederType: ['heavy', 'light', 'builder'],
  family: FAMILIES
};
// Finns i berries.js men får användas som kompanjon bland grödorna.
const COMPANION_EXCEPTIONS = ['jordgubbar'];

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

function checkCrop(id, c) {
  ['name', 'sub', 'skörd', 'tips', 'vattning'].forEach(field => checkText(id, field, c[field]));

  Object.entries(ALLOWED).forEach(([field, values]) => {
    if (!values.includes(c[field])) error(id, `${field} har otillåtet värde ${JSON.stringify(c[field])}`);
  });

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
[['bärbuske', BERRIES], ['fruktträd', FRUIT_TREES]].forEach(([kind, bank]) => {
  Object.entries(bank).forEach(([id, entry]) => {
    checkText(`${kind} ${id}`, 'vattning', entry.vattning);
    checkProblems(`${kind} ${id}`, entry.problem);
  });
});

const count = bank => Object.keys(bank).length;
console.log(`Kontrollerade ${count(CROPS)} grödor, ${count(BERRIES)} bärbuskar och ${count(FRUIT_TREES)} fruktträd: ${errorCount} fel.`);
process.exitCode = errorCount ? 1 : 0;
