// Labels and groupings shown in the interface, and the version of the app.

// The same as CACHE_NAME in sw.js; verktyg/test.js checks that they agree.
const APP_VERSION = 'odlingsapp-v14'; // KARTA:version

const FAMILY_LABEL = { // KARTA:etiketter
  kal: 'Kålväxter', lok: 'Lökväxter', baljvaxt: 'Baljväxter',
  nattskatta: 'Potatis- och nattskatteväxter', gurkvaxt: 'Gurkväxter',
  flockblommig: 'Flockblommiga växter', korgblommig: 'Korgblommiga växter',
  spenatvaxt: 'Spenatväxter', kransblommig: 'Kransblommiga växter (myntafamiljen)',
  syravaxt: 'Syraväxter (rabarberfamiljen)'
};
const FEEDER_LABEL = {
  heavy: 'Tär mycket på jorden. Vänta några år innan samma familj odlas på samma plats igen.',
  light: 'Tär måttligt på jorden.',
  builder: 'Binder kväve i jorden och passar före näringskrävande grödor.'
};
const MAINTENANCE_LABEL = { latt: 'Lättskött', medel: 'Medel', krav: 'Kräver omsorg' };
const ZONE_LABEL = { sol: 'Full sol', skugga: 'Klarar halvskugga', valfri: 'Sol eller halvskugga' };

// What is worth knowing outdoors in each of the six periods.
const SEASON_NOTE = [
  'Risk för nattfrost. Tåliga grödor kan sås ute, värmekrävande väntar till juni.',
  'Frostrisken är i regel över. Värmekrävande grödor kan stå ute.',
  'Vattna vid torka. Dags att så höstgrödor som pak choi och hösträttika.',
  'Skördetid. Så de sista snabba bladgrödorna.',
  'Skördetid. Ta in värmekrävande grödor före första frosten.',
  'Vintervila. Såsäsongen ute börjar i april.'
];

// Groups that decide the symbol and colour of a crop: [name, background, colour].
// In the order that the crop picker shows them.
const CATEGORIES = { // KARTA:kategorier
  rot: ['Rotfrukter', '#FBE4D0', '#A5500F'], blad: ['Bladgrönt', '#E3F0D8', '#3F6B2B'], kal: ['Kål', '#DDEDE3', '#2F6650'],
  frukt: ['Fruktgrönsaker', '#F9DCD5', '#A8361F'], balj: ['Baljväxter', '#EAF0C9', '#59690F'], lok: ['Lök', '#F3E8CE', '#7A5A12'],
  ort: ['Örter', '#DFEBDD', '#3C6A45'], bar: ['Bär', '#EFDDEA', '#7E3468'], trad: ['Fruktträd', '#E6E6D2', '#5A5A22']
};
const CATEGORY_CROPS = {
  blad: ['spenat', 'ruccola', 'sallat', 'mangold', 'pakchoi', 'rabarber'],
  rot: ['radisor', 'hostrattika', 'morotter', 'rodbetor', 'palsternacka', 'jordartskocka', 'potatis', 'sellerirot', 'kalrot', 'majrova', 'svartrot', 'haverrot', 'rotpersilja', 'pepparrot'],
  ort: ['persilja', 'dill']
};
// Everything not listed above follows its plant family.
const FAMILY_CATEGORY = { kal: 'kal', lok: 'lok', baljvaxt: 'balj', nattskatta: 'frukt', gurkvaxt: 'frukt', flockblommig: 'rot', korgblommig: 'blad', spenatvaxt: 'blad', kransblommig: 'ort', syravaxt: 'blad' };
const categoryOf = (id, crop) => Object.keys(CATEGORY_CROPS).find(k => CATEGORY_CROPS[k].includes(id)) || FAMILY_CATEGORY[crop.family] || 'blad';
