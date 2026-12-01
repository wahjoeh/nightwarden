'use strict';
/* ============================================================
   DATA: attributes, clue sentences (EN + ID), dialogue, map, levels
   ============================================================ */

const ATTR_VALUES = {
  height:  ['short', 'medium', 'tall'],
  hair:    ['black', 'brown', 'blond', 'red', 'gray', 'bald'],
  facial:  ['none', 'beard', 'mustache'],
  glasses: ['yes', 'no'],
  hat:     ['none', 'cap', 'beanie'],
  top:     ['red', 'blue', 'green', 'yellow', 'purple', 'white'],
  pants:   ['jeans', 'black', 'brown'],
  mark:    ['none', 'scar', 'tattoo', 'earring'],
};
const ATTR_KEYS = Object.keys(ATTR_VALUES);

// Values that can be used in a "NOT" clue (e.g. "He doesn't have a beard").
const NOT_TARGETS = {
  height: ['tall', 'short'],
  hair:   ['black', 'brown', 'blond', 'red', 'gray', 'bald'],
  facial: ['beard'],
  hat:    ['cap', 'beanie'],
  top:    ['red', 'blue', 'green', 'yellow', 'purple', 'white'],
  pants:  ['jeans', 'black', 'brown'],
  mark:   ['scar', 'tattoo', 'earring'],
};

const ATTR_ICON = { height: '\u{1F4CF}', hair: '\u{1F487}', facial: '\u{1F9D4}', glasses: '\u{1F453}', hat: '\u{1F9E2}', top: '\u{1F455}', pants: '\u{1F456}', mark: '\u{1F50D}' };

const ID_COLOR = {
  black: 'hitam', brown: 'cokelat', blond: 'pirang', red: 'merah', gray: 'abu-abu',
  white: 'putih', blue: 'biru', green: 'hijau', yellow: 'kuning', purple: 'ungu',
};

const rand = (n) => Math.floor(Math.random() * n);
const pick = (arr) => arr[rand(arr.length)];
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* ---------- clue sentences ---------- */
// Each option: [english, indonesian]. Option 0 is the simplest (used on Day 1).
function clueOptions(c) {
  const v = c.value, not = c.type === 'not', id = ID_COLOR[v];
  switch (c.attr) {
    case 'height':
      if (!not) return {
        tall:   [['He is very <b>tall</b>.', 'Dia sangat <b>tinggi</b>.'],
                 ['He is a really <b>tall</b> guy. <b>Taller</b> than me!', 'Dia orang yang sangat <b>tinggi</b>. <b>Lebih tinggi</b> dariku!']],
        short:  [['He is <b>short</b>.', 'Dia <b>pendek</b>.'],
                 ['He is quite <b>short</b>. <b>Shorter</b> than most of us.', 'Dia cukup <b>pendek</b>. <b>Lebih pendek</b> dari kebanyakan kami.']],
        medium: [['He is <b>medium height</b>. Not tall, not short.', 'Tingginya <b>sedang</b>. Tidak tinggi, tidak pendek.'],
                 ['He is of <b>average height</b>.', 'Tingginya <b>rata-rata</b>.']],
      }[v];
      return {
        tall:  [['He is <b>not tall</b>.', 'Dia <b>tidak tinggi</b>.'],
                ["He <b>isn't</b> a <b>tall</b> man, I'm sure.", 'Aku yakin dia <b>bukan</b> orang yang <b>tinggi</b>.']],
        short: [['He is <b>not short</b>.', 'Dia <b>tidak pendek</b>.'],
                ["He definitely <b>isn't short</b>.", 'Dia jelas <b>tidak pendek</b>.']],
      }[v];

    case 'hair':
      if (!not) {
        if (v === 'bald') return [['He is <b>bald</b>. He has no hair!', 'Dia <b>botak</b>. Tidak punya rambut!'],
                                  ['His head is <b>bald</b> and shiny.', 'Kepalanya <b>botak</b> dan mengkilap.']];
        return [[`He has <b>${v}</b> hair.`, `Rambutnya berwarna <b>${id}</b>.`],
                [`I remember his <b>${v}</b> hair.`, `Aku ingat rambutnya yang <b>${id}</b>.`]];
      }
      if (v === 'bald') return [['He is <b>not bald</b>. He has hair.', 'Dia <b>tidak botak</b>. Dia punya rambut.']];
      return [[`His hair is <b>not ${v}</b>.`, `Rambutnya <b>bukan ${id}</b>.`],
              [`He <b>doesn't</b> have <b>${v}</b> hair.`, `Rambutnya <b>tidak</b> berwarna <b>${id}</b>.`]];

    case 'facial':
      if (!not) return {
        none:     [['He has <b>no beard</b> and <b>no mustache</b>.', 'Dia <b>tidak berjanggut</b> dan <b>tidak berkumis</b>.'],
                   ['His face is <b>clean-shaven</b>. No beard, no mustache.', 'Wajahnya <b>bercukur bersih</b>. Tanpa janggut, tanpa kumis.']],
        beard:    [['He has a <b>beard</b>.', 'Dia punya <b>janggut</b>.'],
                   ['He has a big <b>beard</b> on his chin.', 'Dia punya <b>janggut</b> lebat di dagunya.']],
        mustache: [['He has a <b>mustache</b>, but no beard.', 'Dia punya <b>kumis</b>, tapi tidak berjanggut.'],
                   ['He has a <b>mustache</b> above his lip. No beard.', 'Dia punya <b>kumis</b> di atas bibirnya. Tanpa janggut.']],
      }[v];
      return [["He <b>doesn't</b> have a <b>beard</b>.", 'Dia <b>tidak</b> punya <b>janggut</b>.']];

    case 'glasses':
      return {
        yes: [['He wears <b>glasses</b>.', 'Dia memakai <b>kacamata</b>.'],
              ['He has <b>glasses</b> on his nose.', 'Ada <b>kacamata</b> di hidungnya.']],
        no:  [["He <b>doesn't</b> wear <b>glasses</b>.", 'Dia <b>tidak</b> memakai <b>kacamata</b>.'],
              ['His eyes are good. He has <b>no glasses</b>.', 'Matanya bagus. Dia <b>tidak berkacamata</b>.']],
      }[v];

    case 'hat':
      if (!not) return {
        none:   [["He <b>wasn't</b> wearing a <b>hat</b>.", 'Dia <b>tidak</b> memakai <b>topi</b>.'],
                 ['He had <b>nothing on his head</b>. No hat.', 'Tidak ada apa-apa di kepalanya. Tanpa topi.']],
        cap:    [['He was wearing a <b>cap</b>.', 'Dia memakai <b>topi pet (cap)</b>.'],
                 ['He had a <b>baseball cap</b> on his head.', 'Dia memakai <b>topi baseball</b> di kepalanya.']],
        beanie: [['He was wearing a <b>beanie</b> (a woolly hat).', 'Dia memakai <b>kupluk</b> (topi rajut).'],
                 ['He had a <b>woolly hat</b> with a pom-pom.', 'Dia memakai <b>topi rajut</b> dengan bola bulu.']],
      }[v];
      return {
        cap:    [["He <b>wasn't</b> wearing a <b>cap</b>.", 'Dia <b>tidak</b> memakai <b>topi pet</b>.']],
        beanie: [["He <b>wasn't</b> wearing a <b>beanie</b>.", 'Dia <b>tidak</b> memakai <b>kupluk</b>.']],
      }[v];

    case 'top':
      if (!not) return [[`He was wearing a <b>${v}</b> shirt.`, `Dia memakai baju berwarna <b>${id}</b>.`],
                        [`He stole a <b>${v}</b> shirt from the laundry.`, `Dia mencuri baju <b>${id}</b> dari ruang cuci.`]];
      return [[`His shirt was <b>not ${v}</b>.`, `Bajunya <b>bukan</b> berwarna <b>${id}</b>.`],
              [`He <b>wasn't</b> wearing a <b>${v}</b> shirt.`, `Dia <b>tidak</b> memakai baju <b>${id}</b>.`]];

    case 'pants': {
      const en = { jeans: 'blue jeans', black: 'black trousers', brown: 'brown trousers' }[v];
      const ind = { jeans: 'celana jeans biru', black: 'celana panjang hitam', brown: 'celana panjang cokelat' }[v];
      if (!not) return [[`He was wearing <b>${en}</b>.`, `Dia memakai <b>${ind}</b>.`],
                        [`He had <b>${en}</b> on.`, `Dia mengenakan <b>${ind}</b>.`]];
      if (v === 'jeans') return [["He <b>wasn't</b> wearing <b>jeans</b>.", 'Dia <b>tidak</b> memakai <b>celana jeans</b>.']];
      return [[`His trousers were <b>not ${v}</b>.`, `Celananya <b>bukan</b> berwarna <b>${ID_COLOR[v]}</b>.`]];
    }

    case 'mark':
      if (!not) return {
        none:    [['He has <b>no scar</b>, <b>no tattoo</b> and <b>no earring</b>.', 'Dia <b>tidak</b> punya bekas luka, tato, atau anting.']],
        scar:    [['He has a <b>scar</b> on his face.', 'Ada <b>bekas luka</b> di wajahnya.'],
                  ['There is a long <b>scar</b> on his cheek.', 'Ada <b>bekas luka</b> panjang di pipinya.']],
        tattoo:  [['He has a <b>tattoo</b> on his arm.', 'Ada <b>tato</b> di lengannya.'],
                  ['I saw a <b>tattoo</b> on his arm. A snake, I think.', 'Aku melihat <b>tato</b> di lengannya. Gambar ular, kurasa.']],
        earring: [['He wears an <b>earring</b>.', 'Dia memakai <b>anting</b>.'],
                  ['He has a gold <b>earring</b> in his ear.', 'Dia memakai <b>anting</b> emas di telinganya.']],
      }[v];
      return {
        scar:    [["He <b>doesn't</b> have a <b>scar</b>.", 'Dia <b>tidak</b> punya <b>bekas luka</b>.']],
        tattoo:  [["He <b>doesn't</b> have a <b>tattoo</b>.", 'Dia <b>tidak</b> punya <b>tato</b>.']],
        earring: [["He <b>doesn't</b> wear an <b>earring</b>.", 'Dia <b>tidak</b> memakai <b>anting</b>.']],
      }[v];
  }
  return [['...', '...']];
}

function matchesClue(person, clue) {
  return clue.type === 'is' ? person[clue.attr] === clue.value : person[clue.attr] !== clue.value;
}

/* ---------- people ---------- */
const SKINS = ['#f3cfae', '#e6b48c', '#c98d60', '#a06842', '#73492d'];

function validPerson(p) {
  return !(p.hair === 'bald' && p.hat !== 'none');
}
function randomPerson() {
  let p;
  do {
    p = {};
    for (const k of ATTR_KEYS) p[k] = pick(ATTR_VALUES[k]);
  } while (!validPerson(p));
  p.skin = pick(SKINS);
  return p;
}
function sameLook(a, b) { return ATTR_KEYS.every((k) => a[k] === b[k]); }

