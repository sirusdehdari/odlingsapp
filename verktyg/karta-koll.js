// Kontrollerar att KARTA.md och koden stämmer överens, åt båda hållen.
// Kör från webapp/:  node verktyg/karta-koll.js
// Skriver ut varje fel och en sammanfattning. Avslutar med kod 1 om något är fel.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const exists = file => fs.existsSync(path.join(ROOT, file));
const TAG = /KARTA:([a-z0-9-]+)/g;
const CODE_DIRS = ['js', 'css', 'verktyg'], CODE_FILES = ['index.html', 'sw.js'];

const errors = [];
const error = msg => errors.push(msg);

function codeFiles() {
  const inDirs = CODE_DIRS.filter(exists).flatMap(dir => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).map(f => `${dir}/${String(f).replace(/\\/g, '/')}`));
  return [...inDirs.filter(f => /\.(js|css|html)$/.test(f)), ...CODE_FILES.filter(exists)];
}

// Tag -> { file, line, code } for every tag in the code.
const inCode = new Map();
codeFiles().forEach(file => read(file).split('\n').forEach((text, i) => {
  for (const [, tag] of text.matchAll(TAG)) {
    const where = `${file} rad ${i + 1}`, code = text.split(/\/\/|\/\*|<!--/)[0].trim();
    if (inCode.has(tag)) error(`märket ${tag} finns på två ställen: ${inCode.get(tag).file} och ${where}`);
    else inCode.set(tag, { file, code });
    if (!code) error(`märket ${tag} (${where}) står inte på raden där något definieras`);
  }
}));

const map = read('KARTA.md'), decisions = read('BESLUT.md');
const inMap = new Set([...map.matchAll(TAG)].map(m => m[1]));

inMap.forEach(tag => { if (!inCode.has(tag)) error(`kartan pekar på märket ${tag}, som inte finns i koden`); });
inCode.forEach(({ file }, tag) => { if (!inMap.has(tag)) error(`märket ${tag} (${file}) saknas i kartan`); });

// Table rows with tag, file and name: the tag must be in that file, on the line with that name.
for (const [, tag, file, name] of map.matchAll(/^\| `KARTA:([a-z0-9-]+)` \| `([^`]+)` \| `([^`]+)` \|/gm)) {
  const found = inCode.get(tag);
  if (!found) continue;
  if (found.file !== file) error(`märket ${tag} finns i ${found.file}, men kartan säger ${file}`);
  const last = name.split('.').pop();
  if (!new RegExp(`(^|[^\\w$])${last.replace(/\$/g, '\\$')}($|[^\\w$])`).test(found.code)) error(`märket ${tag}: raden i ${found.file} definierar inte ${name}`);
}

const tokens = [...map.matchAll(/`([^`\n]+)`/g)].map(m => m[1]);
tokens.forEach(token => {
  if (token.startsWith('test:')) { // a test group in verktyg/test.js
    if (!read('verktyg/test.js').includes(`test('${token.slice(5)}'`)) error(`testgruppen "${token.slice(5)}" finns inte i verktyg/test.js`);
    return;
  }
  const [file, heading] = token.replace(/^node /, '').split('#');
  if (!/^[\w./-]+(\.(md|js|css|html|json|png)|\/)$/.test(file)) return;
  if (!exists(file)) error(`filen eller mappen ${file} finns inte`);
  else if (heading && !read(file).split('\n').some(l => /^#+ /.test(l) && l.replace(/^#+ /, '').trim() === heading)) error(`rubriken "${heading}" finns inte i ${file}`);
});

const known = new Set([...decisions.matchAll(/\*\*B(\d+)\./g)].map(m => m[1]));
new Set([...map.matchAll(/\bB(\d+)(?:\.\d+)?\b/g)].map(m => m[1])).forEach(n => { if (!known.has(n)) error(`beslut B${n} finns inte i BESLUT.md`); });

errors.forEach(e => console.log(`FEL  ${e}`));
console.log(`Kontrollerade ${inMap.size} märken i kartan och ${inCode.size} i koden: ${errors.length} fel.`);
process.exitCode = errors.length ? 1 : 0;
