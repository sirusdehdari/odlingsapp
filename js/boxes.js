// The species to choose between for trees and bushes on the plot. Those with a guide have the same id
// in trees.js and berries.js.

const TREE_SPECIES = {
  frukt: [
    { id: 'appel', name: 'Äppelträd' },
    { id: 'paron', name: 'Päronträd' },
    { id: 'plommon', name: 'Plommonträd' },
    { id: 'korsbar', name: 'Körsbärsträd' },
    { id: 'krikon', name: 'Krikonträd' },
    { id: 'hassel', name: 'Hasselnöt' }
  ],
  ickefrukt: [
    { id: 'bjork', name: 'Björk' },
    { id: 'gran', name: 'Gran' },
    { id: 'tall', name: 'Tall' },
    { id: 'lonn', name: 'Lönn' },
    { id: 'ek', name: 'Ek' },
    { id: 'valnot', name: 'Valnöt' },
    { id: 'ovrigt', name: 'Övrigt träd' }
  ]
};

// "ovrigt" covers purely ornamental bushes.
const BUSH_SPECIES = [
  { id: 'rodavinbar', name: 'Röda vinbär' },
  { id: 'svartavinbar', name: 'Svarta vinbär' },
  { id: 'vitavinbar', name: 'Vita vinbär' },
  { id: 'krusbar', name: 'Krusbär' },
  { id: 'hallon', name: 'Hallon' },
  { id: 'aronia', name: 'Aronia' },
  { id: 'blabar', name: 'Blåbär (odlad)' },
  { id: 'bjornbar', name: 'Björnbär' },
  { id: 'havtorn', name: 'Havtorn' },
  { id: 'ovrigt', name: 'Övrig/prydnadsbuske' }
];
