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
  letter:  { en: 'Letter', id: 'Surat', icon: '\u{1F4C4}', verb: 'Read the letter',
    ok: (s) => ['top', 'pants', 'hat', 'glasses', 'hair'].includes(s.attr) },
  laundry: { en: 'Laundry list', id: 'Daftar cucian', icon: '\u{1F9FA}', verb: 'Check the laundry list',
    ok: (s) => s.attr === 'top' || s.attr === 'pants' || (s.attr === 'hat' && s.value !== 'none') },
  cctv:    { en: 'Security camera', id: 'Kamera CCTV', icon: '\u{1F4F9}', verb: 'Watch the camera',
    ok: (s) => ['hat', 'glasses', 'facial', 'height'].includes(s.attr) },
  archive: { en: 'Prisoner file', id: 'Arsip napi', icon: '\u{1F5C2}️', verb: 'Open the prisoner file',
    ok: (s) => ['height', 'mark', 'hair'].includes(s.attr) },
  // HARD: hidden torn notes (no sparkle until you find them)
  scrap:   { en: 'Torn note', id: 'Sobekan catatan', icon: '\u{1F4DD}', verb: 'Pick up the torn note', hidden: true,
    ok: () => true },
};

// the torn note: the shortest way to say the clue, first sentence only
const stripTags = (t) => t.replace(/<[^>]+>/g, '');
function scrapPhrase(s) {
  const opts = clueOptions(s);
  const len = (o) => stripTags(o[0]).split(/\.\s/)[0].split(' ').length;
  return opts.slice().sort((a, b) => len(a) - len(b))[0];
}
function scrapKey(phrase) {
  let text = stripTags(phrase[0]);
  const m = text.match(/^.*?[.!?](?=\s|$)/);
  if (m) text = m[0];
  const words = text.split(' ');
  let mixed = shuffle(words.map((_, i) => i));
  for (let k = 0; k < 10 && mixed.every((v, i) => v === i); k++) mixed = shuffle(words.map((_, i) => i));
  return { text, words, mixed };
}

// HARD: some prisoners run away when you talk to them
const RUN_LINES = [
  ["Questions? No way! You can't catch me!", 'Pertanyaan? Tidak mau! Kamu tidak bisa menangkapku!'],
  ['Talk to you? Ha! Catch me first, Warden!', 'Bicara denganmu? Ha! Tangkap aku dulu, Sipir!'],
  ["I'm not telling you anything! Bye bye!", 'Aku tidak akan bilang apa-apa! Dadah!'],
];
const CAUGHT_LINES = [
  ["OK, OK! You caught me. I'm so tired...", 'Oke, oke! Kamu menangkapku. Aku capek sekali...'],
  ['Phew... you are fast, Warden. Fine, I will talk.', 'Fiuh... kamu cepat, Sipir. Baiklah, aku akan bicara.'],
  ["Stop, stop! I can't run anymore. What do you want?", 'Berhenti, berhenti! Aku tidak kuat lari lagi. Kamu mau apa?'],
];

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

/* ---------- maps ---------- */
// # wall  . concrete  , grass  = cafeteria  _ library wood  o office carpet  - white tiles  D door
// B bars  b bed  T table  S shelf  W desk  K counter  N bench  H hoop
// L washing machine  M hospital bed  G generator  C crate  X locked door (keypad)
const MAPS = {
  small: {
    grid: [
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
    ],
    // where prisoners can stand (tile coords), spread over the rooms
    spawns: [
      [2, 2], [6, 2], [10, 2], [14, 2],         // cells
      [4, 6], [12, 7], [8, 8],                  // corridor
      [20, 4], [25, 3], [22, 7],                // yard
      [2, 12], [8, 14], [5, 16],                // cafeteria
      [16, 11], [19, 13], [14, 15],             // library
    ],
    evSpots: {
      letter: [[3, 3], [7, 3], [11, 3], [15, 3]],
      laundry: [[10, 15], [7, 12]],
      cctv: [[15, 5]],
      archive: [[20, 11]],
    },
    // light sources (tile coords). c = RGB colour, a = strength
    lights: [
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
    ],
    yard: { x0: 17, y0: 1, x1: 29, y1: 9 },   // tiles, outdoors (rain)
    windows: [2, 6, 10, 14],                  // barred moon windows in the top wall (tile x)
    desk: { x: 23, y: 12, w: 3 },             // the warden's desk (W tiles)
    start: [25.5, 14.7],
    beacon: [8.5, 5.2],                       // red alarm light
    searchlights: 1,
    rooms: [
      { en: 'CELL BLOCK', id: 'Blok sel', x0: 1, y0: 1, x1: 16, y1: 9 },
      { en: 'YARD', id: 'Halaman', x0: 17, y0: 1, x1: 29, y1: 9 },
      { en: 'CAFETERIA', id: 'Kantin', x0: 1, y0: 10, x1: 12, y1: 17 },
      { en: 'LIBRARY', id: 'Perpustakaan', x0: 12, y0: 10, x1: 21, y1: 17 },
      { en: 'OFFICE', id: 'Kantor', x0: 21, y0: 10, x1: 29, y1: 17 },
    ],
    labels: [['CELL BLOCK', 8.5, 8.6], ['YARD', 23, 8.6], ['CAFETERIA', 6.5, 16.7], ['LIBRARY', 19, 16.7], ['OFFICE', 25.5, 10.6]],
  },

  big: {
    grid: [
      '##############################################',
      '#b..#b..#b..#b..#b..#,,,,,,,,,,,,,,,,,,,H,,,,#',
      '#...#...#...#...#...#,NN,,,,,,,,,,,,,,,,,,,,,#',
      '#...#...#...#...#...#,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#BDB#BDB#BDB#BDB#BDB#,,,,,,,,,CC,,,,,,,,,,,,,#',
      '#...................#,,,,,,,,,CC,,,,,,,,,,,,,#',
      '#...................D,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#...................#,,,,,,,,,,,,,,,,,,,,,NN,#',
      '#...................#,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#####DD#######DD#####,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#...................#,,,,NN,,,,,,,,,,,,,,,,,,#',
      '#...................D,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#...................#,,,,,,,,,,,,,,,,,,,,,,,,#',
      '####DD########D########D#######DD########D####',
      '#KK===KKKK#LLL-LLL#M--M--MS#SS___SS_S#.......#',
      '#=========#-------#--------#_________#..GG...#',
      '#=TTT=TTT=#-------#--------#_SS___SS_#..GG...#',
      '#=========#-NN----#--------#_________#.......#',
      '#=========D-------D--------D_SS___SS_D.......#',
      '#=TTT=TTT=#-------#M--M----#_________#.......#',
      '#=========#-----NN#--------#___TT____#.....CC#',
      '#=========#-------#-------S#_________#.....CC#',
      '###D#################D#############D#####D####',
      '#...............D.........#SS__SS#ooooooooooo#',
      '#...............#.CC...KK.#______#ooooWWWoooo#',
      '#BDB#BDB#BDB#BDB#.........#______Xooooooooooo#',
      '#...#...#...#...#.KK...CC.#_SS_SS#ooooooooooo#',
      '#...#...#...#...#.........#______#ooooooooooo#',
      '#b..#b..#b..#b..#CC.......#SS____#SoooooooooS#',
      '##############################################',
    ],
    spawns: [
      [2, 2], [6, 2], [10, 2], [14, 2], [18, 2],     // cell block A
      [4, 6], [12, 7], [17, 5],                      // corridor A
      [24, 4], [36, 3], [27, 9], [40, 9], [33, 7],   // yard
      [8, 11], [16, 11],                             // hallway
      [2, 17], [8, 20],                              // cafeteria
      [14, 18],                                      // laundry
      [20, 17], [25, 20],                            // infirmary
      [29, 17], [34, 21],                            // library
      [39, 20],                                      // power room
      [6, 24], [2, 27], [10, 27],                    // cell block B
      [20, 27], [24, 25],                            // workshop
    ],
    // locked doors with a keypad. A prisoner with a clue waits behind each one.
    doors: [{ at: [33, 25], en: 'Records Room', id: 'ruang arsip', spawns: [[30, 24], [28, 27]] }],
    evSpots: {
      letter: [[2, 2], [6, 2], [10, 2], [14, 2], [18, 2], [2, 27], [6, 27], [10, 27], [14, 27]],
      laundry: [[13, 16], [16, 19], [12, 20]],
      cctv: [[10, 11], [3, 11], [17, 11], [8, 7]],
      archive: [[29, 25], [31, 27]],
    },
    lights: [
      { tx: 2.5, ty: 1.6, r: 105, c: [150, 185, 255], a: 0.62 },
      { tx: 6.5, ty: 1.6, r: 105, c: [150, 185, 255], a: 0.62 },
      { tx: 10.5, ty: 1.6, r: 105, c: [150, 185, 255], a: 0.62 },
      { tx: 14.5, ty: 1.6, r: 105, c: [150, 185, 255], a: 0.62 },
      { tx: 18.5, ty: 1.6, r: 105, c: [150, 185, 255], a: 0.62 },
      { tx: 5, ty: 6.2, r: 175, c: [190, 215, 255], a: 0.85 },
      { tx: 15, ty: 6.6, r: 175, c: [190, 215, 255], a: 0.85, flicker: true },
      { tx: 5, ty: 11, r: 170, c: [190, 215, 255], a: 0.8 },
      { tx: 15, ty: 11, r: 170, c: [190, 215, 255], a: 0.8 },
      { tx: 3.5, ty: 15.3, r: 175, c: [255, 205, 140], a: 0.9 },
      { tx: 7, ty: 19, r: 175, c: [255, 205, 140], a: 0.9 },
      { tx: 14.5, ty: 17.5, r: 170, c: [205, 235, 255], a: 0.85 },
      { tx: 21, ty: 16, r: 160, c: [215, 245, 255], a: 0.9 },
      { tx: 24.5, ty: 19.8, r: 150, c: [215, 245, 255], a: 0.8 },
      { tx: 30.5, ty: 15.5, r: 150, c: [255, 220, 150], a: 0.85 },
      { tx: 33.5, ty: 19.6, r: 150, c: [255, 220, 150], a: 0.85 },
      { tx: 42.5, ty: 18.5, r: 150, c: [255, 165, 90], a: 0.85 },
      { tx: 4, ty: 23.6, r: 160, c: [190, 215, 255], a: 0.8 },
      { tx: 12, ty: 23.6, r: 160, c: [190, 215, 255], a: 0.8 },
      { tx: 2.5, ty: 27.2, r: 95, c: [150, 185, 255], a: 0.55 },
      { tx: 10.5, ty: 27.2, r: 95, c: [150, 185, 255], a: 0.55 },
      { tx: 21, ty: 25.5, r: 180, c: [255, 210, 150], a: 0.85 },
      { tx: 30, ty: 25.5, r: 120, c: [255, 220, 160], a: 0.6 },
      { tx: 36.6, ty: 24.4, r: 150, c: [255, 190, 110], a: 0.95 },
      { tx: 42, ty: 27, r: 130, c: [255, 190, 110], a: 0.75 },
      { tx: 44.2, ty: 1.3, r: 260, c: [200, 220, 255], a: 0.55, fixture: 'flood' },
      { tx: 32.5, ty: 12.3, r: 150, c: [200, 220, 255], a: 0.5 },
    ],
    yard: { x0: 21, y0: 1, x1: 45, y1: 13 },
    windows: [2, 6, 10, 14, 18],
    desk: { x: 38, y: 24, w: 3 },
    start: [39.5, 26.7],
    beacon: [10, 5.2],
    searchlights: 2,
    generator: [40, 15],                             // top-left tile of the 2x2 generator
    minimap: true,
    rooms: [
      { en: 'CELL BLOCK A', id: 'Blok sel A', x0: 1, y0: 1, x1: 20, y1: 9 },
      { en: 'YARD', id: 'Halaman', x0: 21, y0: 1, x1: 45, y1: 13 },
      { en: 'HALLWAY', id: 'Lorong', x0: 1, y0: 10, x1: 20, y1: 13 },
      { en: 'CAFETERIA', id: 'Kantin', x0: 1, y0: 14, x1: 10, y1: 22 },
      { en: 'LAUNDRY ROOM', id: 'Ruang cuci', x0: 10.5, y0: 14, x1: 18, y1: 22 },
      { en: 'INFIRMARY', id: 'Ruang kesehatan', x0: 18.5, y0: 14, x1: 27, y1: 22 },
      { en: 'LIBRARY', id: 'Perpustakaan', x0: 27.5, y0: 14, x1: 37, y1: 22 },
      { en: 'POWER ROOM', id: 'Ruang generator', x0: 37.5, y0: 14, x1: 45, y1: 22 },
      { en: 'CELL BLOCK B', id: 'Blok sel B', x0: 1, y0: 23, x1: 16, y1: 29 },
      { en: 'WORKSHOP', id: 'Bengkel', x0: 16.5, y0: 23, x1: 26, y1: 29 },
      { en: 'RECORDS ROOM', id: 'Ruang arsip', x0: 27, y0: 23, x1: 33, y1: 29 },
      { en: 'OFFICE', id: 'Kantor', x0: 33.5, y0: 23, x1: 45, y1: 29 },
    ],
    labels: [['CELL BLOCK A', 10, 8.6], ['YARD', 33, 12.6], ['HALLWAY', 10, 12.6], ['CAFETERIA', 5.5, 21.6], ['LAUNDRY', 14.5, 21.6],
      ['INFIRMARY', 22.5, 21.6], ['LIBRARY', 32.5, 21.6], ['POWER', 41.5, 21.6], ['CELL BLOCK B', 8.5, 23.6], ['WORKSHOP', 21.5, 28.6],
      ['RECORDS', 30, 28.6], ['OFFICE', 39.5, 28.6]],
  },
  huge: {
    grid: [
      '################################################################',
      '#b..#b..#b..#b..#b..#---#--#--#-#,,,,,H,,,,,,,,,,,,,,,,,H,,,,,,#',
      '#...#...#...#...#...#---#--#--#-#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#...#...#...#...#...#-----------#,,,,,,,,,,,,,,,,,,,,,,,,,,,CC,#',
      '#BDB#BDB#BDB#BDB#BDB#-----------#,,NN,,,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#...................#-----------#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#...................#--NNN--NN--#,,,,,,,,,,,,,,,,,,,,NN,,,,,,,,#',
      '#...................D-----------#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#...................#-----------#,,,,,,,,,,,,,###,,,,,,,,,,,,,,#',
      '#...................#-----------#,,,,,,,,,,,,,###,,,,,,,,,,,,,,#',
      '#####DD#######DD##########D######,,,,,,,,,,,,,###,,,,,,,,,,,,,,#',
      '#...............................#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#...............................D,,,NN,,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#...............................#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
      '######D###########D########D#####,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#____________#ooooooKKK#--------#,,,,,,,,,,,,,,,,,,,,,,,,,NN,,,#',
      '#_CC______CC_#ooooooooo#--------#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
      '#____________#oNNNoNNNo#-TT--TT-#,,,,,,,,CC,,,,,,,,,,,,,,,,,,,,#',
      '#_CC___C_____#ooooooooo#--------#,,,,,,,,CC,,,,,,,,,,,,,,,,,,,,#',
      '#____________#oNNNoNNNo#--------#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
      '######D###########D#########D###########DD#############DD#######',
      '#..............................................................#',
      '#..............................................................#',
      '#..............................................................#',
      '######D##########D########D#########D##########D##########D#####',
      '#============#KKK=KKKK#LLL-LLLL#M-M---M-M#___________#.........#',
      '#============#========#--------#---------#_SSS___SSS_#.........#',
      '#=TTT===TTT==#========#--------#---------#___________#...GG....#',
      '#============#==KKKK==#--------#---------#_SSS___SSS_#...GG....#',
      '#============D========#-NN-----D---------D___________D.........#',
      '#=TTT===TTT==#========#--------#---------#_SSS___SSS_#.........#',
      '#============#========#--------#M--M--M--#___________#......CC.#',
      '#============#KK======#--------#--------S#____TT_____#......CC.#',
      '######D#####################D##########D###################D####',
      '#...............#........#...........#......#SS__SS#ooooooooooS#',
      '#...............X........#...........#......#______#ooooooooooo#',
      '#...............#........#....CC.....#...CCC#______#ooooWWWoooo#',
      '#BDB#BDB#BDB#BDB#........#...........#......#_SS_S_#ooooooooooo#',
      '#...#...#...#...###D###D##...........D......#______Xooooooooooo#',
      '#...#...#...#...#....#...#.KK....KK..#CC....#______#ooooooooooo#',
      '#...#...#...#...#....#...#...........#......#______#ooooooooooo#',
      '#...#...#...#...#....#...#...........#...CC.#______#ooooooooooo#',
      '#b..#b..#b..#b..#b...#..b#C........CC#...CCC#SS__SS#SoooooooooS#',
      '################################################################',
    ],
    spawns: [
      [2, 2], [6, 2], [10, 2], [14, 2], [18, 2], [4, 6], [12, 8], [17, 6],   // cell block A
      [22, 4], [29, 8],                                                    // showers
      [8, 12], [22, 12],                                                   // hallway
      [5, 17], [9, 18], [18, 16], [27, 18],                                // gym, chapel, visiting room
      [36, 7], [44, 4], [52, 12], [58, 9], [39, 15], [50, 17], [60, 17],   // yard
      [10, 22], [30, 22], [50, 22],                                        // main corridor
      [6, 26], [5, 31], [17, 30], [27, 31], [36, 28], [47, 27], [47, 31], [55, 30],
      [8, 35], [2, 40], [10, 40],                                          // cell block B
      [29, 38], [33, 41], [40, 37],                                        // workshop, storage
    ],
    doors: [
      { at: [51, 38], en: 'Records Room', id: 'ruang arsip', spawns: [[47, 35], [48, 40]] },
      { at: [16, 35], en: 'Solitary', id: 'sel isolasi', spawns: [[20, 36], [19, 40]] },
    ],
    evSpots: {
      letter: [[3, 3], [7, 3], [11, 3], [15, 3], [19, 3], [2, 39], [6, 39], [10, 39], [14, 39], [23, 41]],
      laundry: [[24, 28], [29, 27], [27, 32]],
      cctv: [[3, 12], [16, 12], [30, 12], [25, 22], [45, 22]],
      archive: [[46, 39], [49, 36]],
    },
    lights: [
      { tx: 2.5, ty: 1.6, r: 105, c: [150, 185, 255], a: 0.62 },
      { tx: 6.5, ty: 1.6, r: 105, c: [150, 185, 255], a: 0.62 },
      { tx: 10.5, ty: 1.6, r: 105, c: [150, 185, 255], a: 0.62 },
      { tx: 14.5, ty: 1.6, r: 105, c: [150, 185, 255], a: 0.62 },
      { tx: 18.5, ty: 1.6, r: 105, c: [150, 185, 255], a: 0.62 },
      { tx: 5, ty: 6.4, r: 175, c: [190, 215, 255], a: 0.85 },
      { tx: 15, ty: 6.6, r: 175, c: [190, 215, 255], a: 0.85, flicker: true },
      { tx: 26, ty: 5, r: 170, c: [210, 240, 255], a: 0.8 },
      { tx: 6, ty: 12, r: 170, c: [190, 215, 255], a: 0.8 },
      { tx: 16, ty: 12, r: 170, c: [190, 215, 255], a: 0.8 },
      { tx: 26, ty: 12, r: 170, c: [190, 215, 255], a: 0.8 },
      { tx: 6.5, ty: 17, r: 170, c: [255, 220, 170], a: 0.85 },
      { tx: 18.5, ty: 17, r: 160, c: [255, 190, 110], a: 0.9 },
      { tx: 28, ty: 17, r: 150, c: [210, 240, 255], a: 0.8 },
      { tx: 8, ty: 22, r: 170, c: [190, 215, 255], a: 0.75 },
      { tx: 22, ty: 22, r: 170, c: [190, 215, 255], a: 0.75 },
      { tx: 36, ty: 22, r: 170, c: [190, 215, 255], a: 0.75 },
      { tx: 50, ty: 22, r: 170, c: [190, 215, 255], a: 0.75 },
      { tx: 4, ty: 27, r: 175, c: [255, 205, 140], a: 0.9 },
      { tx: 9, ty: 31, r: 175, c: [255, 205, 140], a: 0.9 },
      { tx: 18, ty: 27, r: 165, c: [255, 205, 140], a: 0.85 },
      { tx: 27, ty: 28, r: 165, c: [210, 240, 255], a: 0.85 },
      { tx: 36, ty: 28, r: 165, c: [210, 240, 255], a: 0.85 },
      { tx: 47, ty: 27, r: 150, c: [255, 220, 150], a: 0.85 },
      { tx: 47, ty: 31, r: 150, c: [255, 220, 150], a: 0.85 },
      { tx: 60, ty: 26, r: 150, c: [255, 165, 90], a: 0.85 },
      { tx: 4, ty: 35, r: 160, c: [190, 215, 255], a: 0.8 },
      { tx: 12, ty: 35, r: 160, c: [190, 215, 255], a: 0.8 },
      { tx: 2.5, ty: 40, r: 95, c: [150, 185, 255], a: 0.55 },
      { tx: 10.5, ty: 40, r: 95, c: [150, 185, 255], a: 0.55 },
      { tx: 20.5, ty: 35.5, r: 120, c: [255, 90, 70], a: 0.55 },
      { tx: 31, ty: 37, r: 180, c: [255, 210, 150], a: 0.85 },
      { tx: 41, ty: 38, r: 120, c: [255, 210, 150], a: 0.6 },
      { tx: 47.5, ty: 38, r: 120, c: [255, 220, 160], a: 0.6 },
      { tx: 55, ty: 35.5, r: 150, c: [255, 190, 110], a: 0.95 },
      { tx: 60, ty: 40, r: 130, c: [255, 190, 110], a: 0.75 },
      { tx: 62.2, ty: 1.3, r: 260, c: [200, 220, 255], a: 0.55, fixture: 'flood' },
      { tx: 40, ty: 18.8, r: 150, c: [200, 220, 255], a: 0.5 },
      { tx: 55, ty: 18.8, r: 150, c: [200, 220, 255], a: 0.5 },
      { tx: 47, ty: 11.4, r: 140, c: [200, 220, 255], a: 0.5 },
    ],
    yard: { x0: 33, y0: 1, x1: 63, y1: 20 },
    windows: [2, 6, 10, 14, 18],
    desk: { x: 56, y: 36, w: 3 },
    start: [57.5, 39.7],
    beacon: [10, 6.5],
    searchlights: 3,
    generator: [57, 27],
    minimap: true,
    rooms: [
      { en: 'CELL BLOCK A', id: 'Blok sel A', x0: 1, y0: 1, x1: 20, y1: 10 },
      { en: 'SHOWERS', id: 'Kamar mandi', x0: 20.5, y0: 1, x1: 32, y1: 10 },
      { en: 'HALLWAY', id: 'Lorong', x0: 1, y0: 11, x1: 32, y1: 14 },
      { en: 'GYM', id: 'Ruang olahraga', x0: 1, y0: 15, x1: 13, y1: 20 },
      { en: 'CHAPEL', id: 'Kapel', x0: 13.5, y0: 15, x1: 23, y1: 20 },
      { en: 'VISITING ROOM', id: 'Ruang kunjungan', x0: 23.5, y0: 15, x1: 32, y1: 20 },
      { en: 'YARD', id: 'Halaman', x0: 33, y0: 1, x1: 63, y1: 20 },
      { en: 'MAIN CORRIDOR', id: 'Koridor utama', x0: 1, y0: 21, x1: 63, y1: 24 },
      { en: 'CAFETERIA', id: 'Kantin', x0: 1, y0: 25, x1: 13, y1: 33 },
      { en: 'KITCHEN', id: 'Dapur', x0: 13.5, y0: 25, x1: 22, y1: 33 },
      { en: 'LAUNDRY ROOM', id: 'Ruang cuci', x0: 22.5, y0: 25, x1: 31, y1: 33 },
      { en: 'INFIRMARY', id: 'Ruang kesehatan', x0: 31.5, y0: 25, x1: 41, y1: 33 },
      { en: 'LIBRARY', id: 'Perpustakaan', x0: 41.5, y0: 25, x1: 53, y1: 33 },
      { en: 'POWER ROOM', id: 'Ruang generator', x0: 53.5, y0: 25, x1: 63, y1: 33 },
      { en: 'CELL BLOCK B', id: 'Blok sel B', x0: 1, y0: 34, x1: 16, y1: 43 },
      { en: 'SOLITARY', id: 'Sel isolasi', x0: 16.5, y0: 34, x1: 25, y1: 43 },
      { en: 'WORKSHOP', id: 'Bengkel', x0: 25.5, y0: 34, x1: 37, y1: 43 },
      { en: 'STORAGE', id: 'Gudang', x0: 37.5, y0: 34, x1: 44, y1: 43 },
      { en: 'RECORDS ROOM', id: 'Ruang arsip', x0: 44.5, y0: 34, x1: 51, y1: 43 },
      { en: 'OFFICE', id: 'Kantor', x0: 51.5, y0: 34, x1: 63, y1: 43 },
    ],
    labels: [['CELL BLOCK A', 10, 9.6], ['SHOWERS', 26, 9.6], ['HALLWAY', 16, 13.6], ['GYM', 6.5, 19.6], ['CHAPEL', 18.5, 14.8],
      ['VISITING', 27.5, 19.6], ['YARD', 47, 19.6], ['CAFETERIA', 6.5, 32.6], ['KITCHEN', 18, 31.6], ['LAUNDRY', 27, 32.6],
      ['INFIRMARY', 36, 32.6], ['LIBRARY', 47.5, 29.6], ['POWER', 58, 30.2], ['CELL BLOCK B', 8, 36.6], ['SOLITARY', 20.5, 37.6],
      ['WORKSHOP', 31, 42.6], ['STORAGE', 41, 34.6], ['RECORDS', 47.5, 41.6], ['OFFICE', 57.5, 42.6]],
  },
};

// the current map (swapped by useMap when a level starts)
let MAPDEF, MAP, SPAWNS, LIGHTS, YARD, WINDOWS, MAPKEY;
function useMap(key) {
  MAPKEY = key;
  MAPDEF = MAPS[key];
  MAP = MAPDEF.grid.slice();          // copy: doors can be opened during play
  SPAWNS = MAPDEF.spawns; LIGHTS = MAPDEF.lights; YARD = MAPDEF.yard; WINDOWS = MAPDEF.windows;
}
useMap('small');

/* ---------- levels ----------
   tier 'easy'   = small prison, Day 1-4
   tier 'medium' = big prison with a minimap, a locked door (number code)
                   and a power cut (fix the generator)                    */
const LEVELS = [
  { tier: 'easy', day: 1, map: 'small', suspects: 4, clues: 3, extras: 1, evidence: 1, time: 120, notChance: 0,    relChance: 0,    liar: false,
    quiz: ['vocab', 'grammar', 'picture', 'odd'] },
  { tier: 'easy', day: 2, map: 'small', suspects: 6, clues: 4, extras: 2, evidence: 2, time: 130, notChance: 0.25, relChance: 0.35, liar: false,
    quiz: ['vocab', 'grammar', 'order', 'picture', 'listen', 'odd'] },
  { tier: 'easy', day: 3, map: 'small', suspects: 8, clues: 5, extras: 2, evidence: 2, time: 130, notChance: 0.35, relChance: 0.5,  liar: false,
    quiz: ['vocab', 'grammar', 'order', 'compare', 'picture', 'diff', 'listen', 'odd'] },
  { tier: 'easy', day: 4, map: 'small', suspects: 8, clues: 5, extras: 1, evidence: 2, time: 150, notChance: 0.3,  relChance: 0.4,  liar: true,
    quiz: ['grammar', 'order', 'compare', 'picture', 'diff', 'listen'] },

  { tier: 'medium', day: 1, map: 'big', suspects: 8, clues: 5, extras: 3, evidence: 3, time: 210, notChance: 0.3,  relChance: 0.4,  liar: false,
    keypad: 1, blackout: 1, quiz: ['vocab', 'grammar', 'order', 'compare', 'picture', 'diff', 'listen', 'odd'] },
  { tier: 'medium', day: 2, map: 'big', suspects: 10, clues: 6, extras: 2, evidence: 3, time: 220, notChance: 0.35, relChance: 0.45, liar: true,
    keypad: 2, blackout: 2, quiz: ['grammar', 'order', 'compare', 'picture', 'diff', 'listen', 'odd'] },
  { tier: 'medium', day: 3, map: 'big', suspects: 12, clues: 6, extras: 3, evidence: 3, time: 220, notChance: 0.4,  relChance: 0.5,  liar: true,
    keypad: 3, blackout: 3, quiz: ['grammar', 'order', 'compare', 'picture', 'diff', 'listen'] },

  // HARD: huge prison, two locked doors, two power cuts, prisoners walk around
  { tier: 'hard', day: 1, map: 'huge', suspects: 10, clues: 6, extras: 3, evidence: 2, hidden: 2, runners: 1, time: 300, notChance: 0.4,  relChance: 0.5,  liar: true,
    keypad: [4, 2], blackout: [4, 4], cuts: [2, 5], wander: 0.4, quiz: ['grammar', 'order', 'compare', 'picture', 'diff', 'listen', 'odd'] },
  { tier: 'hard', day: 2, map: 'huge', suspects: 12, clues: 7, extras: 3, evidence: 2, hidden: 3, runners: 2, time: 300, notChance: 0.4,  relChance: 0.55, liar: true,
    keypad: [4, 3], blackout: [4, 5], cuts: [2, 5], wander: 0.5, quiz: ['grammar', 'order', 'compare', 'picture', 'diff', 'listen'] },
  { tier: 'hard', day: 3, map: 'huge', suspects: 14, clues: 7, extras: 3, evidence: 2, hidden: 3, runners: 2, time: 300, notChance: 0.45, relChance: 0.6,  liar: true,
    keypad: [4, 3], blackout: [5, 5], cuts: [2, 5], wander: 0.65, quiz: ['grammar', 'order', 'compare', 'diff', 'listen'] },
];
const TIERS = {
  easy: { en: 'EASY', id: 'Mudah', sub: 'Small prison', subId: 'Penjara kecil' },
  medium: { en: 'MEDIUM', id: 'Sedang', sub: 'Big prison &middot; locked door &middot; power cut', subId: 'Penjara besar, pintu berkode, listrik padam' },
  hard: { en: 'HARD', id: 'Sulit', sub: 'Huge prison &middot; hidden notes &middot; prisoners run away &middot; 2 locked doors &middot; 2 power cuts',
    subId: 'Penjara raksasa, catatan tersembunyi, napi kabur, 2 pintu berkode, 2x listrik padam' },
};
// a level setting can be one number or a list (one value per door / power cut)
const nth = (v, i) => (Array.isArray(v) ? v[Math.min(i, v.length - 1)] : v);
const levelName = (i) => (LEVELS[i].tier === 'easy' ? '' : TIERS[LEVELS[i].tier].en + ' ') + 'DAY ' + LEVELS[i].day;

/* ---------- numbers in words (keypad door) ---------- */
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function numWord(n) {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
}
// telling the time: "a quarter to eight" = 07:45
const TIME_WORDS = [[0, "o'clock"], [5, 'five past'], [10, 'ten past'], [15, 'a quarter past'], [20, 'twenty past'], [30, 'half past'],
  [40, 'twenty to'], [45, 'a quarter to'], [50, 'ten to'], [55, 'five to']];
function timeWords(h, m) {
  const w = TIME_WORDS.find((t) => t[0] === m)[1];
  if (m === 0) return `${ONES[h]} o'clock`;
  return `${w} ${ONES[m > 30 ? (h % 12) + 1 : h]}`;
}
// a 4-digit door code written in English words. Harder levels mix up -teen and -ty, level 4 is a time.
function makeDoorCode(level) {
  if (level >= 4) {
    const h = 1 + rand(12), m = pick(TIME_WORDS)[0];
    const code = String(h).padStart(2, '0') + String(m).padStart(2, '0');
    return { code, time: true, words: `The guards change at <b>${timeWords(h, m)}</b>.`, say: timeWords(h, m),
      tip: '<b>past</b> = after, <b>to</b> = before. <b>a quarter</b> = 15 minutes, <b>half</b> = 30 minutes. Example: <b>half past six</b> = 06:30 &rarr; <b>0630</b>.',
      tipId: 'past = lewat, to = kurang. a quarter = 15 menit, half = 30 menit. Tulis jamnya dengan 4 angka.' };
  }
  if (level <= 1) {
    const d = [1 + rand(9), rand(10), rand(10), rand(10)];
    return { code: d.join(''), words: d.map((x) => ONES[x]).join(' &ndash; '), say: d.map((x) => ONES[x]).join(', '),
      tip: 'Each word is one number.', tipId: 'Setiap kata adalah satu angka.' };
  }
  const tricky = () => (Math.random() < 0.5 ? 13 + rand(7) : (3 + rand(7)) * 10);   // 13-19 or 30-90
  const normal = () => 21 + rand(78);
  const a = level >= 3 ? tricky() : normal(), b = tricky();
  const parts = Math.random() < 0.5 ? [a, b] : [b, a];
  return { code: parts.map((x) => String(x).padStart(2, '0')).join(''), words: parts.map(numWord).join(', '), say: parts.join(', '),
    tip: '<b>-teen</b> = 13 to 19 (thirteen = 13). <b>-ty</b> = 20, 30, 40... (thirty = 30).', tipId: 'Dua angka, masing-masing dua digit.' };
}

/* ---------- generator instructions (power cut) ---------- */
const LEVER_COLORS = { red: ['#e04a3a', 'merah'], blue: ['#3a7be0', 'biru'], green: ['#3cb35a', 'hijau'], yellow: ['#f0c419', 'kuning'] };
function makeLeverTask(level) {
  const [a, b, c, d] = shuffle(Object.keys(LEVER_COLORS));
  const I = (x) => LEVER_COLORS[x][1];
  const T = [
    { en: `First, pull the <b>${a}</b> lever. Then pull the <b>${b}</b> lever. Finally, pull the <b>${c}</b> lever.`,
      id: `Pertama, tarik tuas ${I(a)}. Lalu tarik tuas ${I(b)}. Terakhir, tarik tuas ${I(c)}.` },
    { en: `Pull the <b>${b}</b> lever <b>after</b> the <b>${a}</b> lever. Pull the <b>${c}</b> lever <b>last</b>. Don't touch the <b>${d}</b> lever!`,
      id: `Tarik tuas ${I(b)} setelah tuas ${I(a)}. Tarik tuas ${I(c)} paling akhir. Jangan sentuh tuas ${I(d)}!` },
    { en: `Pull the <b>${c}</b> lever <b>last</b>. <b>Before</b> that, pull the <b>${b}</b> lever. But the <b>${a}</b> lever must be <b>first</b>. Don't touch the <b>${d}</b> lever!`,
      id: `Tarik tuas ${I(c)} paling akhir. Sebelumnya, tarik tuas ${I(b)}. Tapi tuas ${I(a)} harus yang pertama. Jangan sentuh tuas ${I(d)}!` },
    { en: `<b>Before</b> you pull the <b>${b}</b> lever, pull the <b>${a}</b> one. Pull the <b>${c}</b> lever <b>after</b> the <b>${b}</b> one. Don't touch the <b>${d}</b> lever!`,
      id: `Sebelum menarik tuas ${I(b)}, tarik tuas ${I(a)}. Tarik tuas ${I(c)} setelah tuas ${I(b)}. Jangan sentuh tuas ${I(d)}!` },
  ];
  if (level >= 4) {
    const H = level === 4 ? [
      { en: `The <b>${b}</b> lever is <b>second</b>. Pull the <b>${a}</b> lever <b>first</b>. Pull the <b>${d}</b> lever <b>last</b>, and the <b>${c}</b> lever <b>third</b>.`,
        id: `Tuas ${I(b)} yang kedua. Tarik tuas ${I(a)} pertama. Tarik tuas ${I(d)} terakhir, dan tuas ${I(c)} ketiga.` },
      { en: `Start with the <b>${a}</b> lever. The <b>${c}</b> lever comes <b>after</b> the <b>${b}</b> lever. The <b>${d}</b> lever is the <b>last</b> one.`,
        id: `Mulai dengan tuas ${I(a)}. Tuas ${I(c)} setelah tuas ${I(b)}. Tuas ${I(d)} yang terakhir.` },
    ] : [
      { en: `Pull the <b>${b}</b> lever <b>before</b> the <b>${c}</b> lever, but <b>after</b> the <b>${a}</b> lever. The <b>${d}</b> lever is the <b>last</b> one.`,
        id: `Tarik tuas ${I(b)} sebelum tuas ${I(c)}, tapi setelah tuas ${I(a)}. Tuas ${I(d)} yang terakhir.` },
      { en: `<b>Don't</b> start with the <b>${b}</b> lever: start with the <b>${a}</b> one. Pull the <b>${d}</b> lever <b>after</b> the <b>${c}</b> lever, and the <b>${c}</b> lever <b>after</b> the <b>${b}</b> lever.`,
        id: `Jangan mulai dengan tuas ${I(b)}: mulai dengan tuas ${I(a)}. Tarik tuas ${I(d)} setelah tuas ${I(c)}, dan tuas ${I(c)} setelah tuas ${I(b)}.` },
    ];
    return { ...pick(H), order: [a, b, c, d] };
  }
  const t = level <= 1 ? T[0] : level === 2 ? T[1 + rand(2)] : T[2 + rand(2)];
  return { ...t, order: [a, b, c] };
}
