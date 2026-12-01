'use strict';
/* ============================================================
   CONTENT: case generator, comparative clues, dialogue,
   English challenges, map, lights and levels
   ============================================================ */

/* ---------- case generator ----------
   Every decoy breaks exactly ONE clue, so the player needs ALL clues
   to be sure, and every clue removes at least one suspect.
   With a liar: one attribute gets a true clue, a second confirming
   clue, and a LIE. One decoy matches the lie (a trap).                */
function makeClue(attr, culprit, notChance) {
  const v = culprit[attr];
  const targets = NOT_TARGETS[attr];
  if (targets && Math.random() < notChance) {
    let opts = targets.filter((x) => x !== v);
    // "His hair is not red" is confusing for a bald man -> avoid
    if (attr === 'hair' && v === 'bald') opts = [];
    if (attr === 'hair' && v !== 'bald') opts = opts.filter((x) => x !== 'bald' || Math.random() < 0.5);
    if (opts.length) return { attr, type: 'not', value: pick(opts) };
  }
  return { attr, type: 'is', value: v };
}

function satisfy(d, clue, culprit) {
  const k = clue.attr;
  if (clue.type === 'is') { d[k] = clue.value; return; }
  if (d[k] === clue.value) d[k] = culprit[k];
  if (k === 'hair' && clue.value !== 'bald' && d.hair === 'bald') d.hair = culprit.hair;
}
function violate(d, clue, culprit) {
  const k = clue.attr;
  if (clue.type === 'is') d[k] = pick(ATTR_VALUES[k].filter((x) => x !== culprit[k]));
  else d[k] = clue.value;
}

const LIE_ATTRS = ['height', 'hair', 'top', 'pants', 'hat', 'mark', 'facial'];

function generateCase(lv) {
  const nSuspects = lv.suspects, nClues = lv.clues;
  for (let tries = 0; tries < 3000; tries++) {
    const culprit = randomPerson();
    const attrs = shuffle(ATTR_KEYS).slice(0, nClues);
    const clues = attrs.map((a) => makeClue(a, culprit, lv.notChance));

    // which clue each decoy breaks (every clue used at least once)
    let assign = shuffle(clues.map((_, i) => i));
    while (assign.length < nSuspects - 1) assign.push(rand(nClues));
    assign = shuffle(assign).slice(0, nSuspects - 1);
    if (new Set(assign).size < Math.min(nClues, nSuspects - 1)) continue;

    const decoys = [];
    let ok = true;
    for (const bi of assign) {
      const d = randomPerson();
      clues.forEach((c, i) => { if (i !== bi) satisfy(d, c, culprit); });
      violate(d, clues[bi], culprit);
      if (!validPerson(d)) {
        if (!attrs.includes('hat')) d.hat = 'none';
        else if (!attrs.includes('hair')) d.hair = pick(['black', 'brown', 'blond', 'red', 'gray']);
      }
      if (!validPerson(d)) { ok = false; break; }
      if (clues.filter((c) => !matchesClue(d, c)).length !== 1) { ok = false; break; }
      decoys.push(d);
    }
    if (!ok) continue;

    const statements = clues.map((c) => ({ ...c, kind: 'true' }));

    if (lv.liar) {
      let done = false;
      for (const i of shuffle(clues.map((_, k) => k))) {
        const c = clues[i];
        if (c.type !== 'is' || !LIE_ATTRS.includes(c.attr)) continue;
        if (c.attr === 'hair' && c.value === 'bald') continue;
        const ws = NOT_TARGETS[c.attr].filter((x) => x !== c.value);
        if (!ws.length) continue;
        const w = pick(ws);
        const trapIdx = assign.indexOf(i);
        const trap = { ...decoys[trapIdx], [c.attr]: w };
        if (!validPerson(trap)) continue;
        decoys[trapIdx] = trap;
        statements.push({ attr: c.attr, type: 'not', value: w, kind: 'confirm' });
        statements.push({ attr: c.attr, type: 'is', value: w, kind: 'lie' });
        done = true;
        break;
      }
      if (!done) continue;
    }

    const everyone = [culprit, ...decoys];
    let dup = false;
    for (let i = 0; i < everyone.length && !dup; i++)
      for (let j = i + 1; j < everyone.length; j++) if (sameLook(everyone[i], everyone[j])) { dup = true; break; }
    if (dup) continue;
    const truths = statements.filter((s) => s.kind !== 'lie');
    if (!truths.every((c) => matchesClue(culprit, c))) continue;
    if (everyone.filter((p) => truths.every((c) => matchesClue(p, c))).length !== 1) continue;

    const suspects = shuffle(everyone);
    return { culprit, clues, statements, suspects, culpritIndex: suspects.indexOf(culprit) };
  }
  throw new Error('Could not generate case');
}

/* ---------- comparative clues ("He is taller than me") ----------
   The informant's own look is changed so the comparison is exact. */
const HEIGHT_CM = { short: 153, medium: 175, tall: 197 };

function relSupported(s) {
  return s.kind !== 'lie' && ['height', 'hair', 'glasses', 'facial'].includes(s.attr);
}
// returns { en, id, look } - look = changes to the informant's appearance
function relClue(s) {
  const v = s.value, not = s.type === 'not';
  switch (s.attr) {
    case 'height': {
      const look = { height: 'medium' };
      if (!not) return {
        tall:   { look, en: 'He is <b>taller than me</b>.', id: 'Dia <b>lebih tinggi dariku</b>.' },
        short:  { look, en: 'He is <b>shorter than me</b>.', id: 'Dia <b>lebih pendek dariku</b>.' },
        medium: { look, en: 'He is <b>the same height as me</b>.', id: 'Tingginya <b>sama denganku</b>.' },
      }[v];
      return {
        tall:  { look, en: 'He is <b>not taller than me</b>.', id: 'Dia <b>tidak lebih tinggi dariku</b>.' },
        short: { look, en: 'He is <b>not shorter than me</b>.', id: 'Dia <b>tidak lebih pendek dariku</b>.' },
      }[v];
    }
    case 'hair':
      if (!not) {
        if (v === 'bald') return { look: { hair: 'bald', hat: 'none' }, en: 'He is <b>bald</b>, <b>just like me</b>.', id: 'Dia <b>botak</b>, <b>sama sepertiku</b>.' };
        return { look: { hair: v, hat: 'none' }, en: 'His hair is <b>the same color as mine</b>.', id: 'Warna rambutnya <b>sama dengan rambutku</b>.' };
      }
      if (v === 'bald') return { look: { hair: 'bald', hat: 'none' }, en: "<b>I am bald</b>, but <b>he isn't</b>.", id: '<b>Aku botak</b>, tapi <b>dia tidak</b>.' };
      return { look: { hair: v, hat: 'none' }, en: 'His hair is <b>a different color from mine</b>.', id: 'Warna rambutnya <b>berbeda dari rambutku</b>.' };
    case 'glasses':
      if (v === 'yes') return { look: { glasses: 'yes' }, en: 'He wears <b>glasses</b>, <b>just like me</b>.', id: 'Dia memakai <b>kacamata</b>, <b>sama sepertiku</b>.' };
      return { look: { glasses: 'yes' }, en: "<b>I wear glasses</b>, but <b>he doesn't</b>.", id: '<b>Aku memakai kacamata</b>, tapi <b>dia tidak</b>.' };
    case 'facial':
      if (not) return { look: { facial: 'beard' }, en: "<b>I have a beard</b>, but <b>he doesn't</b>.", id: '<b>Aku berjanggut</b>, tapi <b>dia tidak</b>.' };
      return {
        beard:    { look: { facial: 'beard' }, en: 'He has a <b>beard</b>, <b>just like me</b>.', id: 'Dia punya <b>janggut</b>, <b>sama sepertiku</b>.' },
        mustache: { look: { facial: 'mustache' }, en: 'He has a <b>mustache like mine</b>, but no beard.', id: 'Dia punya <b>kumis seperti punyaku</b>, tapi tidak berjanggut.' },
        none:     { look: { facial: 'none' }, en: 'His face is <b>clean-shaven</b>, <b>just like mine</b>.', id: 'Wajahnya <b>bercukur bersih</b>, <b>sama seperti wajahku</b>.' },
      }[v];
  }
  return null;
}

/* ---------- dialogue ---------- */
const PRISONER_NAMES = ['Big Tony', 'Slim Joe', 'Old Pete', 'Lucky Sam', 'Rusty', 'Mumbles', 'Doc', 'Ziggy',
  'Hector', 'Moose', 'Shorty', 'Professor', 'Knuckles', 'Benny', 'Grumpy Gus', 'Fingers'];

const INTROS = [
  ['Psst... Warden! Come here. I saw the guy who escaped.', 'Psst... Sipir! Sini. Aku melihat orang yang kabur itu.'],
  ["Okay, okay, I'll talk. But you didn't hear it from me.", 'Oke, oke, aku akan bicara. Tapi jangan bilang dari aku.'],
  ['I saw him last night, through the bars of my cell.', 'Aku melihatnya semalam, dari jeruji selku.'],
  ['He sat at my table at dinner yesterday.', 'Kemarin dia duduk di mejaku saat makan malam.'],
  ['Hmm... let me think. Yes! I remember something.', 'Hmm... biar kuingat. Ya! Aku ingat sesuatu.'],
  ['He borrowed a book from me last week. He never gave it back!', 'Minggu lalu dia meminjam buku dariku. Tidak pernah dikembalikan!'],
  ['Can I get extra dessert if I tell you? No? Fine.', 'Boleh dapat makanan penutup tambahan kalau aku cerita? Tidak? Ya sudah.'],
  ['I saw him in the laundry room. He changed his clothes there.', 'Aku melihatnya di ruang cuci. Dia ganti baju di sana.'],
  ['Good evening, Warden. I notice everything, you know.', 'Selamat malam, Sipir. Aku memperhatikan semuanya, lho.'],
];
const QUIZ_INTROS = [
  ["I'll tell you... but first, answer my question!", 'Aku akan cerita... tapi jawab dulu pertanyaanku!'],
  ['Nothing is free in here, boss. Answer this:', 'Tidak ada yang gratis di sini, bos. Jawab ini:'],
  ['My teacher says English is important. Let me test you!', 'Guruku bilang bahasa Inggris itu penting. Aku tes kamu ya!'],
  ['Show me your English first, Warden.', 'Tunjukkan dulu bahasa Inggrismu, Sipir.'],
  ["I'm bored. Play a game with me first!", 'Aku bosan. Main tebak-tebakan dulu denganku!'],
];
const OUTROS = [
  ["That's all I know.", 'Cuma itu yang aku tahu.'],
  ['Now go and catch him, boss!', 'Sekarang pergi dan tangkap dia, bos!'],
  ["I'm sure about that. One hundred percent.", 'Aku yakin soal itu. Seratus persen.'],
  ['Talk to the others. They know more.', 'Tanya yang lain. Mereka tahu lebih banyak.'],
];
const LIAR_INTROS = [
  ['Trust me, boss. I <b>never</b> lie. Heh heh...', 'Percayalah, bos. Aku <b>tidak pernah</b> bohong. Heh heh...'],
  ['Me? I am the most honest man in this prison. Really!', 'Aku? Aku orang paling jujur di penjara ini. Sungguh!'],
];
const LIAR_OUTROS = [
  ['Would I lie to you? Ha ha!', 'Masa aku bohong padamu? Ha ha!'],
  ["Don't listen to the others. Only to me!", 'Jangan dengarkan yang lain. Dengarkan aku saja!'],
];
const FLAVOR = [
  [["Zzz... What? I didn't see anything, boss. I was sleeping.", 'Zzz... Apa? Aku tidak lihat apa-apa, bos. Aku sedang tidur.']],
  [["The food here is terrible. Maybe that's why he ran away.", 'Makanan di sini parah. Mungkin itu sebabnya dia kabur.'],
   ['Sorry, I have no information.', 'Maaf, aku tidak punya informasi.']],
  [["I don't talk to wardens. Go away!", 'Aku tidak bicara dengan sipir. Pergi sana!']],
  [['Escape? What escape? I was reading all night.', 'Kabur? Kabur apa? Aku membaca semalaman.'],
   ['Ask the others. Somebody saw something.', 'Tanya yang lain. Pasti ada yang melihat sesuatu.']],
  [['I want to escape too... but I am afraid of the storm.', 'Aku juga ingin kabur... tapi aku takut badai.']],
];
const REPEAT = ['I already told you, Warden:', 'Aku sudah bilang, Sipir:'];

/* ---------- English challenges ---------- */
const VOCAB = [
  ['glasses', 'kacamata'], ['beard', 'janggut'], ['mustache', 'kumis'], ['hat', 'topi'], ['bald', 'botak'],
  ['scar', 'bekas luka'], ['tattoo', 'tato'], ['earring', 'anting'], ['tall', 'tinggi'], ['short', 'pendek'],
  ['hair', 'rambut'], ['shirt', 'kemeja'], ['trousers', 'celana panjang'], ['warden', 'sipir'],
  ['prisoner', 'narapidana'], ['cell', 'sel penjara'], ['escape', 'kabur'], ['library', 'perpustakaan'],
  ['cafeteria', 'kantin'], ['yard', 'halaman'], ['clue', 'petunjuk'], ['suspect', 'tersangka'],
  ['blond', 'pirang'], ['purple', 'ungu'], ['yellow', 'kuning'], ['guard', 'penjaga'], ['wall', 'tembok'],
  ['key', 'kunci'], ['liar', 'pembohong'], ['storm', 'badai'], ['thief', 'pencuri'], ['chin', 'dagu'],
  ['cheek', 'pipi'], ['arm', 'lengan'], ['honest', 'jujur'], ['night', 'malam'],
];
// lvl = first day this question can appear (0-based)
const GRAMMAR = [
  { lvl: 0, q: 'He ___ a beard.', o: ['has', 'have', 'having', 'is'], a: 'has', exp: 'He / she / it memakai <b>has</b>.' },
  { lvl: 0, q: 'I ___ glasses.', o: ['wear', 'wears', 'wearing', 'am wear'], a: 'wear', exp: 'I / you / we / they memakai kata kerja tanpa -s: <b>wear</b>.' },
  { lvl: 0, q: 'His hair ___ red.', o: ['is', 'are', 'has', 'have'], a: 'is', exp: '"His hair" itu tunggal, jadi pakai <b>is</b>.' },
  { lvl: 0, q: 'He was wearing ___ blue shirt.', o: ['a', 'an', 'two', 'some'], a: 'a', exp: '"blue" diawali bunyi konsonan, jadi pakai <b>a</b>.' },
  { lvl: 0, q: 'He wears ___ earring.', o: ['an', 'a', 'two', 'many'], a: 'an', exp: '"earring" diawali bunyi vokal, jadi pakai <b>an</b>.' },
  { lvl: 0, q: 'I saw ___ near the library.', o: ['him', 'he', 'his', 'himself'], a: 'him', exp: 'Setelah kata kerja (saw) pakai bentuk objek: <b>him</b>.' },
  { lvl: 0, q: '___ shirt was green.', o: ['His', 'He', 'Him', "He's"], a: 'His', exp: 'Kepemilikan (bajunya) memakai <b>his</b>.' },
  { lvl: 1, q: 'He ___ wearing a cap last night.', o: ['was', 'were', 'is', 'be'], a: 'was', exp: 'Masa lampau (last night) + he = <b>was</b>.' },
  { lvl: 1, q: 'They ___ in the cafeteria yesterday.', o: ['were', 'was', 'are', 'is'], a: 'were', exp: 'Masa lampau + they = <b>were</b>.' },
  { lvl: 1, q: 'He ___ wear glasses.', o: ["doesn't", "don't", "isn't", 'not'], a: "doesn't", exp: "Kalimat negatif untuk he: <b>doesn't</b> + kata kerja dasar." },
  { lvl: 1, q: 'The prisoner ___ over the wall last night.', o: ['climbed', 'climbs', 'climb', 'climbing'], a: 'climbed', exp: 'Masa lampau: <b>climb + ed</b>.' },
  { lvl: 1, q: 'Did you ___ him?', o: ['see', 'saw', 'seen', 'seeing'], a: 'see', exp: 'Setelah <b>did</b> pakai kata kerja bentuk dasar: <b>see</b>.' },
  { lvl: 1, q: 'He is ___ than me.', o: ['taller', 'tall', 'more tall', 'tallest'], a: 'taller', exp: 'Membandingkan dua orang: <b>tall + er + than</b>.' },
  { lvl: 2, q: 'Big Tony is the ___ man in the prison.', o: ['tallest', 'taller', 'most tall', 'tall'], a: 'tallest', exp: 'Paling (superlatif): <b>the + tall + est</b>.' },
  { lvl: 2, q: 'He has ___ hair.', o: ['short brown', 'brown short', 'shorts brown', 'brown shorts'], a: 'short brown', exp: 'Urutan kata sifat: ukuran dulu, lalu warna: <b>short brown</b>.' },
  { lvl: 2, q: 'Where ___ you last night?', o: ['were', 'was', 'are', 'did'], a: 'were', exp: 'Masa lampau + you = <b>were</b>.' },
  { lvl: 2, q: 'I ___ sleeping when he escaped.', o: ['was', 'were', 'am', 'did'], a: 'was', exp: 'Past continuous: I <b>was</b> + kata kerja -ing.' },
  { lvl: 2, q: 'He ran away ___ the storm.', o: ['during', 'between', 'under', 'among'], a: 'during', exp: '<b>during</b> = selama / ketika.' },
];
const ORDER = [
  { lvl: 0, en: 'He has a beard', id: 'Dia punya janggut' },
  { lvl: 0, en: 'I saw him', id: 'Aku melihatnya' },
  { lvl: 0, en: 'His shirt is red', id: 'Bajunya merah' },
  { lvl: 0, en: 'He is very tall', id: 'Dia sangat tinggi' },
  { lvl: 1, en: 'He was wearing a cap', id: 'Dia memakai topi' },
  { lvl: 1, en: 'I saw him in the yard', id: 'Aku melihatnya di halaman' },
  { lvl: 1, en: "He doesn't wear glasses", id: 'Dia tidak memakai kacamata' },
  { lvl: 1, en: 'The prisoner escaped last night', id: 'Napi itu kabur semalam' },
  { lvl: 1, en: 'He is taller than me', id: 'Dia lebih tinggi dariku' },
  { lvl: 2, en: 'He climbed over the wall', id: 'Dia memanjat tembok' },
  { lvl: 2, en: 'I was sleeping in my cell', id: 'Aku sedang tidur di selku' },
  { lvl: 2, en: 'Please do not tell the guards', id: 'Tolong jangan bilang ke penjaga' },
  { lvl: 2, en: 'He ran away during the storm', id: 'Dia kabur saat badai' },
];

/* ---------- describing people (picture / difference questions) ---------- */
const PIC_ATTRS = ['hair', 'facial', 'glasses', 'hat', 'top', 'mark'];   // visible in a face photo
function portraitPerson() {
  const p = randomPerson();
  if (p.mark === 'tattoo') p.mark = 'none';    // tattoo is on the arm, not in a face photo
  return p;
}
// short noun phrase for a feature, or null when the value is "nothing"
function featureNoun(attr, v) {
  switch (attr) {
    case 'hair': return v === 'bald' ? null : `${v} hair`;
    case 'facial': return v === 'beard' ? 'a beard' : v === 'mustache' ? 'a mustache' : null;
    case 'glasses': return v === 'yes' ? 'glasses' : null;
    case 'hat': return v === 'cap' ? 'a cap' : v === 'beanie' ? 'a beanie' : null;
    case 'top': return `a ${v} shirt`;
    case 'mark': return v === 'scar' ? 'a scar' : v === 'earring' ? 'an earring' : null;
  }
  return null;
}
function featureSentence(attr, v, S) {
  switch (attr) {
    case 'hair': return v === 'bald' ? `${S} is bald.` : `${S} has ${v} hair.`;
    case 'facial': return v === 'beard' ? `${S} has a beard.` : v === 'mustache' ? `${S} has a mustache.` : `${S} has no beard and no mustache.`;
    case 'glasses': return v === 'yes' ? `${S} wears glasses.` : `${S} doesn't wear glasses.`;
    case 'hat': return v === 'cap' ? `${S} wears a cap.` : v === 'beanie' ? `${S} wears a beanie.` : `${S} doesn't wear a hat.`;
    case 'top': return `${S} wears a ${v} shirt.`;
    case 'mark': return v === 'scar' ? `${S} has a scar.` : v === 'earring' ? `${S} wears an earring.` : `${S} has no scar and no earring.`;
    case 'height': return v === 'medium' ? `${S} is medium height.` : `${S} is ${v}.`;
  }
  return '';
}
function changedCopy(p, attr) {
  for (let k = 0; k < 20; k++) {
    let vals = ATTR_VALUES[attr].filter((x) => x !== p[attr]);
    if (attr === 'mark') vals = vals.filter((x) => x !== 'tattoo');
    const q = { ...p, [attr]: pick(vals) };
    if (validPerson(q)) return q;
  }
  return null;
}

const ODD = [
  { o: ['cap', 'beanie', 'hat', 'shoe'], a: 'shoe', exp: 'cap, beanie, hat = jenis <b>topi</b>. shoe = sepatu.' },
  { o: ['red', 'green', 'purple', 'tall'], a: 'tall', exp: 'red, green, purple = <b>warna</b>. tall = tinggi.' },
  { o: ['beard', 'mustache', 'hair', 'shirt'], a: 'shirt', exp: 'beard, mustache, hair = <b>rambut</b>. shirt = baju.' },
  { o: ['library', 'cafeteria', 'yard', 'prisoner'], a: 'prisoner', exp: 'library, cafeteria, yard = <b>tempat</b>. prisoner = orang.' },
  { o: ['tall', 'short', 'medium', 'yellow'], a: 'yellow', exp: 'tall, short, medium = <b>tinggi badan</b>. yellow = warna.' },
  { o: ['shirt', 'trousers', 'jeans', 'scar'], a: 'scar', exp: 'shirt, trousers, jeans = <b>pakaian</b>. scar = bekas luka.' },
  { o: ['warden', 'guard', 'prisoner', 'storm'], a: 'storm', exp: 'warden, guard, prisoner = <b>orang</b>. storm = badai.' },
  { o: ['run', 'escape', 'climb', 'blond'], a: 'blond', exp: 'run, escape, climb = <b>kata kerja</b>. blond = kata sifat.' },
  { o: ['scar', 'tattoo', 'earring', 'kitchen'], a: 'kitchen', exp: 'scar, tattoo, earring = <b>ciri di tubuh</b>. kitchen = dapur.' },
  { o: ['was', 'were', 'is', 'cap'], a: 'cap', exp: 'was, were, is = bentuk <b>to be</b>. cap = topi.' },
];
// listening: the first sentence is spoken, the others sound similar
const LISTEN = [
  ['He is tall.', 'He is small.', 'She is tall.', 'He was tall.'],
  ['He has a red cap.', 'He has a bad cap.', 'He had a red cap.', 'She has a red cap.'],
  ['I saw him in the yard.', 'I saw them in the yard.', 'I see him in the yard.', 'I saw him in the car.'],
  ['He wears glasses.', 'He wore glasses.', 'She wears glasses.', 'He wears classes.'],
  ['The prisoner escaped.', 'The prisoners escaped.', 'The prisoner escapes.', 'The prisoner is scared.'],
  ['His shirt is green.', 'His skirt is green.', 'His shirt is clean.', 'Her shirt is green.'],
  ['He has a beard.', 'He has a bird.', 'He had a beard.', 'We have a beard.'],
  ['Lock the door.', 'Look at the door.', 'Lock the floor.', 'Knock on the door.'],
  ['He was hiding in the library.', 'He is hiding in the library.', 'He was riding in the library.', 'She was hiding in the library.'],
  ['The guard is sleeping.', 'The guards are sleeping.', 'The guard was sleeping.', 'The card is sleeping.'],
];
const HAS_TTS = typeof window !== 'undefined' && 'speechSynthesis' in window;

function makeQuestion(level, used, onlyTypes) {
  let types = onlyTypes || LEVELS[level].quiz;
  if (!HAS_TTS || (typeof progress !== 'undefined' && !progress.sound)) types = types.filter((t) => t !== 'listen');
  for (let tries = 0; tries < 40; tries++) {
    const t = pick(types);
    let q = null;
    if (t === 'vocab') {
      const [en, id] = pick(VOCAB);
      const others = shuffle(VOCAB.filter((v) => v[0] !== en)).slice(0, 3);
      if (Math.random() < 0.6) {
        q = { key: 'v' + en, kind: 'choice', q: `What is "<b>${id}</b>" in English?`, qid: `Apa bahasa Inggrisnya "${id}"?`,
          options: shuffle([en, ...others.map((o) => o[0])]), answer: en, exp: `"${id}" = <b>${en}</b>` };
      } else {
        q = { key: 'v' + en, kind: 'choice', q: `What does "<b>${en}</b>" mean?`, qid: `Apa arti "${en}"?`,
          options: shuffle([id, ...others.map((o) => o[1])]), answer: id, exp: `<b>${en}</b> = ${id}` };
      }
    } else if (t === 'grammar') {
      const g = pick(GRAMMAR.filter((x) => x.lvl <= level));
      q = { key: 'g' + g.q, kind: 'choice', q: 'Complete the sentence:<br><b>' + g.q + '</b>', qid: 'Lengkapi kalimatnya.',
        options: shuffle(g.o), answer: g.a, exp: g.exp };
    } else if (t === 'order') {
      const o = pick(ORDER.filter((x) => x.lvl <= level));
      const words = o.en.split(' ');
      let mixed = shuffle(words);
      for (let k = 0; k < 10 && mixed.join(' ') === o.en; k++) mixed = shuffle(words);
      q = { key: 'o' + o.en, kind: 'order', q: 'Put the words in the right order:', qid: `Susun kata-katanya. (Artinya: "${o.id}")`,
        words: mixed, answer: o.en, exp: `<b>${o.en}.</b>` };
    } else if (t === 'compare') {
      const names = shuffle(['Tony', 'Joe', 'Pete', 'Sam', 'Ziggy', 'Benny']);
      if (Math.random() < 0.5) {
        const a = 160 + rand(30), b = a + (8 + rand(15)) * (Math.random() < 0.5 ? 1 : -1);
        const ans = b > a ? 'taller' : 'shorter';
        q = { key: 'c' + a + b, kind: 'choice', q: `${names[0]} is <b>${a} cm</b>. ${names[1]} is <b>${b} cm</b>.<br>${names[1]} is ___ than ${names[0]}.`,
          qid: 'Bandingkan tinggi mereka.', options: shuffle(['taller', 'shorter', 'tallest', 'more tall']), answer: ans,
          exp: `${b} cm ${b > a ? '>' : '<'} ${a} cm, jadi ${names[1]} is <b>${ans}</b> than ${names[0]}.` };
      } else {
        const hs = shuffle([158, 171, 186]);
        const word = Math.random() < 0.5 ? 'tallest' : 'shortest';
        const idx = word === 'tallest' ? hs.indexOf(Math.max(...hs)) : hs.indexOf(Math.min(...hs));
        q = { key: 'c3' + word + hs.join(), kind: 'choice',
          q: `${names[0]}: <b>${hs[0]} cm</b> &middot; ${names[1]}: <b>${hs[1]} cm</b> &middot; ${names[2]}: <b>${hs[2]} cm</b><br>Who is the <b>${word}</b>?`,
          qid: word === 'tallest' ? 'Siapa yang paling tinggi?' : 'Siapa yang paling pendek?',
          options: shuffle(names.slice(0, 3).concat(['Nobody'])), answer: names[idx],
          exp: `<b>the ${word}</b> = paling ${word === 'tallest' ? 'tinggi' : 'pendek'} &rarr; ${names[idx]}.` };
      }
    } else if (t === 'picture') {
      const p = portraitPerson();
      const feats = shuffle(PIC_ATTRS.filter((a) => featureNoun(a, p[a])));
      if (feats.length < 2) continue;
      const [a1, a2] = feats;
      const d1 = changedCopy(p, a1), d2 = changedCopy(p, a2);
      if (!d1 || !d2) continue;
      const people = shuffle([p, d1, d2]);
      q = { key: 'p' + a1 + p[a1] + a2 + p[a2], kind: 'pics',
        q: `Find the man with <b>${featureNoun(a1, p[a1])}</b> and <b>${featureNoun(a2, p[a2])}</b>.`,
        qid: 'Temukan orang yang sesuai dengan deskripsi.',
        people, answerIdx: people.indexOf(p), answer: `picture ${people.indexOf(p) + 1}`,
        exp: `He has <b>${featureNoun(a1, p[a1])}</b> and <b>${featureNoun(a2, p[a2])}</b>.` };
    } else if (t === 'diff') {
      const A = portraitPerson();
      const attr = pick(PIC_ATTRS);
      const B = changedCopy(A, attr);
      if (!B) continue;
      const answer = featureSentence(attr, B[attr], 'Man B');
      const wrong = [];
      for (const a2 of shuffle(PIC_ATTRS.filter((x) => x !== attr))) {
        const vals = ATTR_VALUES[a2].filter((x) => x !== B[a2] && x !== 'none' && x !== 'no' && x !== 'tattoo');
        if (!vals.length) continue;
        const s = featureSentence(a2, pick(vals), 'Man B');
        if (s !== answer && !wrong.includes(s)) wrong.push(s);
        if (wrong.length === 3) break;
      }
      if (wrong.length < 3) continue;
      q = { key: 'd' + attr + B[attr], kind: 'choice', media: { faces: [A, B], labels: ['A', 'B'] },
        q: 'Spot the difference! What is different about <b>Man B</b>?', qid: 'Cari perbedaannya! Apa yang berbeda pada pria B?',
        options: shuffle([answer, ...wrong]), answer, exp: `<b>${answer}</b>` };
    } else if (t === 'odd') {
      const g = pick(ODD);
      q = { key: 'x' + g.a, kind: 'choice', q: 'Which word is <b>different</b>? (odd one out)', qid: 'Kata mana yang tidak satu kelompok?',
        options: shuffle(g.o), answer: g.a, exp: g.exp };
    } else if (t === 'listen') {
      const g = pick(LISTEN);
      q = { key: 'l' + g[0], kind: 'listen', say: g[0], q: '&#127911; <b>Listen</b> and choose what you hear.', qid: 'Dengarkan, lalu pilih kalimat yang kamu dengar.',
        options: shuffle(g.slice()), answer: g[0], exp: `You heard: <b>${g[0]}</b>` };
    }
    if (q && !used.has(q.key)) { used.add(q.key); return q; }
  }
  used.clear();
  return makeQuestion(level, used, onlyTypes);
}

/* ============================================================
   EVIDENCE: clues hidden around the prison, each with a mini game
   ============================================================ */
const EVIDENCE_TYPES = {
  letter:  { en: 'Letter', id: 'Surat', icon: '\u{1F4C4}', verb: 'Read the letter', spots: [[3, 3], [7, 3], [11, 3], [15, 3]],
    ok: (s) => ['top', 'pants', 'hat', 'glasses', 'hair'].includes(s.attr) },
  laundry: { en: 'Laundry list', id: 'Daftar cucian', icon: '\u{1F9FA}', verb: 'Check the laundry list', spots: [[10, 15], [7, 12]],
    ok: (s) => s.attr === 'top' || s.attr === 'pants' || (s.attr === 'hat' && s.value !== 'none') },
  cctv:    { en: 'Security camera', id: 'Kamera CCTV', icon: '\u{1F4F9}', verb: 'Watch the camera', spots: [[15, 5]],
    ok: (s) => ['hat', 'glasses', 'facial', 'height'].includes(s.attr) },
  archive: { en: 'Prisoner file', id: 'Arsip napi', icon: '\u{1F5C2}️', verb: 'Open the prisoner file', spots: [[20, 11]],
    ok: (s) => ['height', 'mark', 'hair'].includes(s.attr) },
};

const LETTER_FILL = [
  ['The food here is terrible.', 'Makanan di sini parah.'],
  ['I miss your cooking, Mom.', 'Aku rindu masakanmu, Bu.'],
  ['The storm is very loud tonight.', 'Badai malam ini sangat keras.'],
  ["Don't tell anybody about my plan!", 'Jangan beri tahu siapa pun tentang rencanaku!'],
  ['The guards are sleeping now.', 'Para penjaga sedang tidur sekarang.'],
];
// the key sentence of the escapee's letter + a reading question about it
function letterKey(s) {
  const v = s.value, id = ID_COLOR[v];
  switch (s.attr) {
    case 'top': return { en: `Tonight I will wear my ${v} shirt, so nobody sees the orange uniform.`, id: `Malam ini aku akan memakai baju ${id}-ku, jadi tidak ada yang melihat seragam oranye.`,
      q: 'What colour is his shirt?', qid: 'Apa warna bajunya?', options: shuffle([v, ...shuffle(ATTR_VALUES.top.filter((x) => x !== v)).slice(0, 3)]), answer: v };
    case 'pants': {
      const en = { jeans: 'blue jeans', black: 'black trousers', brown: 'brown trousers' };
      return { en: `I found some ${en[v]} in the laundry room. They are perfect!`, id: `Aku menemukan ${{ jeans: 'celana jeans biru', black: 'celana panjang hitam', brown: 'celana panjang cokelat' }[v]} di ruang cuci. Pas sekali!`,
        q: 'What is he wearing on his legs?', qid: 'Apa yang dia pakai di kakinya?', options: shuffle(['blue jeans', 'black trousers', 'brown trousers', 'orange trousers']), answer: en[v] };
    }
    case 'hat': {
      const k = {
        cap: { en: 'I will hide my face under a cap.', id: 'Aku akan menyembunyikan wajahku di bawah topi pet.', a: 'Yes, a cap.' },
        beanie: { en: 'It is cold outside, so I will wear a warm beanie.', id: 'Di luar dingin, jadi aku akan memakai kupluk hangat.', a: 'Yes, a beanie.' },
        none: { en: 'I hate hats, so I will not wear one.', id: 'Aku benci topi, jadi aku tidak akan memakainya.', a: 'No, he will not wear a hat.' },
      }[v];
      return { en: k.en, id: k.id, q: 'Will he wear a hat?', qid: 'Apakah dia akan memakai topi?', options: shuffle(['Yes, a cap.', 'Yes, a beanie.', 'No, he will not wear a hat.']), answer: k.a };
    }
    case 'glasses':
      return v === 'yes'
        ? { en: "I can't see anything without my glasses.", id: 'Aku tidak bisa melihat apa pun tanpa kacamataku.', q: 'Does he wear glasses?', qid: 'Apakah dia memakai kacamata?', options: ['Yes, he does.', "No, he doesn't."], answer: 'Yes, he does.' }
        : { en: "My eyes are perfect. I don't need glasses.", id: 'Mataku sempurna. Aku tidak butuh kacamata.', q: 'Does he wear glasses?', qid: 'Apakah dia memakai kacamata?', options: ['Yes, he does.', "No, he doesn't."], answer: "No, he doesn't." };
    case 'hair': {
      const opts = shuffle([v, ...shuffle(ATTR_VALUES.hair.filter((x) => x !== v)).slice(0, 3)]).map((x) => x === 'bald' ? 'He is bald.' : `${x[0].toUpperCase()}${x.slice(1)} hair.`);
      const ans = v === 'bald' ? 'He is bald.' : `${v[0].toUpperCase()}${v.slice(1)} hair.`;
      return v === 'bald'
        ? { en: "I am bald, so the rain can't make my hair wet. Ha ha!", id: 'Aku botak, jadi hujan tidak bisa membasahi rambutku. Ha ha!', q: 'What about his hair?', qid: 'Bagaimana rambutnya?', options: opts, answer: ans }
        : { en: `I didn't cut my ${v} hair. I like it.`, id: `Aku tidak memotong rambut ${id}-ku. Aku suka rambutku.`, q: 'What colour is his hair?', qid: 'Apa warna rambutnya?', options: opts, answer: ans };
    }
  }
  return null;
}

// the laundry list line with a missing word
function laundryKey(s) {
  const v = s.value;
  if (s.attr === 'top') return { line: `1 ${v} ___`, id: `1 baju ${ID_COLOR[v]}`, answer: 'shirt', options: shuffle(['shirt', 'trousers', 'glasses', 'socks']),
    exp: '<b>1 + shirt</b>. "trousers" dan "socks" selalu jamak (pair of).' };
  if (s.attr === 'pants') {
    const a = v === 'jeans' ? 'jeans' : 'trousers';
    return { line: `1 pair of ${v === 'jeans' ? 'blue' : v} ___`, id: v === 'jeans' ? '1 celana jeans biru' : `1 celana panjang ${ID_COLOR[v]}`, answer: a,
      options: shuffle([a, 'shirt', 'cap', 'earring']), exp: `<b>a pair of ${a}</b>: celana selalu memakai "pair of".` };
  }
  if (v === 'cap') return { line: '1 baseball ___', id: '1 topi baseball', answer: 'cap', options: shuffle(['cap', 'trousers', 'glasses', 'socks']), exp: '<b>baseball cap</b> = topi baseball.' };
  return { line: '1 woolly ___ with a pom-pom', id: '1 topi rajut dengan bola bulu', answer: 'beanie', options: shuffle(['beanie', 'glasses', 'trousers', 'earring']), exp: '<b>beanie</b> = kupluk / topi rajut.' };
}
const LAUNDRY_FILL = ['2 white towels', '3 pairs of socks', '1 blanket', '4 orange uniforms'];

// what the camera shows: three sentences, one is right
function cctvKey(s) {
  const vals = ATTR_VALUES[s.attr];
  const options = vals.map((x) => featureSentence(s.attr, x, 'He'));
  return { options: shuffle(options), answer: featureSentence(s.attr, s.value, 'He'), all: options };
}

// the prisoner file: unscramble a word to open the drawer
function archiveKey(s, cm) {
  const v = s.value;
  if (s.attr === 'height') return { word: v.toUpperCase(), hint: { tall: 'tinggi', short: 'pendek', medium: 'sedang' }[v], field: 'Height', value: `${cm} cm (${v})` };
  if (s.attr === 'mark') return { word: v.toUpperCase(), hint: { none: 'tidak ada', scar: 'bekas luka', tattoo: 'tato', earring: 'anting' }[v], field: 'Marks', value: v === 'none' ? 'none' : v === 'tattoo' ? 'tattoo on the arm' : v === 'scar' ? 'scar on the face' : 'earring' };
  return { word: v.toUpperCase(), hint: v === 'bald' ? 'botak' : ID_COLOR[v], field: 'Hair', value: v };
}

/* ---------- map ---------- */
// # wall  . concrete  , grass  = cafeteria  _ library wood  o office carpet  D door
// B bars  b bed  T table  S shelf  W desk  K kitchen counter  N bench  H hoop
const MAP = [
  '##############################',
  '#b..#b..#b..#b..#,,,,,,,,,H,,#',
  '#...#...#...#...#,NN,,,,,,,,,#',
  '#...#...#...#...#,,,,,,,,,,,,#',
  '#BDB#BDB#BDB#BDB#,,,,,,,,,,,,#',
  '#...............#,,,,,,,,,,,,#',
  '#...............D,,,,,,,,,,NN#',
  '#...............#,,,,,,,,,,,,#',
  '#...............#,,,,,,,,,,,,#',
  '#####DD######DD###DD#####DD###',
  '#===========#__SS___S#Soooooo#',
  '#=TTT===TTT=#________#ooooooo#',
  '#===========#_SS__SS_#oWWWooo#',
  '#=TTT===TTT=D________#ooooooo#',
  '#===========#_SS__SS_Dooooooo#',
  '#KKKK=======#________#ooooooo#',
  '#===========#__TT____#ooooooS#',
  '##############################',
];

// Where prisoners can stand (tile coords), spread over the rooms
const SPAWNS = [
  [2, 2], [6, 2], [10, 2], [14, 2],         // cells
  [4, 6], [12, 7], [8, 8],                  // corridor
  [20, 4], [25, 3], [22, 7],                // yard
  [2, 12], [8, 14], [5, 16],                // cafeteria
  [16, 11], [19, 13], [14, 15],             // library
];

// Light sources (tile coords). c = RGB colour, a = strength
const LIGHTS = [
  { tx: 2.5, ty: 1.6, r: 105, c: [150, 185, 255], a: 0.62 },
  { tx: 6.5, ty: 1.6, r: 105, c: [150, 185, 255], a: 0.62 },
  { tx: 10.5, ty: 1.6, r: 105, c: [150, 185, 255], a: 0.62 },
  { tx: 14.5, ty: 1.6, r: 105, c: [150, 185, 255], a: 0.62 },
  { tx: 4, ty: 6.2, r: 175, c: [190, 215, 255], a: 0.85 },
  { tx: 12.5, ty: 6.6, r: 175, c: [190, 215, 255], a: 0.85, flicker: true },
  { tx: 3.5, ty: 12.3, r: 175, c: [255, 205, 140], a: 0.9 },
  { tx: 9, ty: 14.2, r: 175, c: [255, 205, 140], a: 0.9 },
  { tx: 16.5, ty: 11.5, r: 150, c: [255, 220, 150], a: 0.85 },
  { tx: 17.5, ty: 15.4, r: 150, c: [255, 220, 150], a: 0.85 },
  { tx: 25.6, ty: 12.4, r: 150, c: [255, 190, 110], a: 0.95 },
  { tx: 25.5, ty: 15.4, r: 120, c: [255, 190, 110], a: 0.7 },
  { tx: 28.2, ty: 1.3, r: 230, c: [200, 220, 255], a: 0.55, fixture: 'flood' },
];
const YARD = { x0: 17, y0: 1, x1: 29, y1: 9 };   // tiles, outdoors (rain)
const WINDOWS = [2, 6, 10, 14];                  // barred moon windows in the top wall (tile x)

const LEVELS = [
  { suspects: 4, clues: 3, extras: 1, evidence: 1, time: 120, notChance: 0,    relChance: 0,    liar: false,
    quiz: ['vocab', 'grammar', 'picture', 'odd'] },
  { suspects: 6, clues: 4, extras: 2, evidence: 2, time: 130, notChance: 0.25, relChance: 0.35, liar: false,
    quiz: ['vocab', 'grammar', 'order', 'picture', 'listen', 'odd'] },
  { suspects: 8, clues: 5, extras: 2, evidence: 2, time: 130, notChance: 0.35, relChance: 0.5,  liar: false,
    quiz: ['vocab', 'grammar', 'order', 'compare', 'picture', 'diff', 'listen', 'odd'] },
  { suspects: 8, clues: 5, extras: 1, evidence: 2, time: 150, notChance: 0.3,  relChance: 0.4,  liar: true,
    quiz: ['grammar', 'order', 'compare', 'picture', 'diff', 'listen'] },
];
