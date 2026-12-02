'use strict';
/* ============================================================
   NIGHT WARDEN - main game
   ============================================================ */

const $ = (id) => document.getElementById(id);
let COLS, ROWS, W, H, DESK;          // set by applyMap()
const SOLID = new Set('#BbTSWKNHLMGCX');
const OPAQUE = new Set('#SX');
const TAU = Math.PI * 2;

const canvas = $('game');
const ctx = canvas.getContext('2d');
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
let lightCv, lctx, mapCv;
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (COLS) mapCv = renderMap(mapScale()); });
function mapScale() { return Math.min(2, Math.sqrt(6.5e6 / (W * H))); }

/* ---------- screen + camera ----------
   The canvas fills the whole screen. The camera follows the warden and
   only shows part of the prison (about 120 tiles of area).          */
const IS_TOUCH = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
if (IS_TOUCH) document.body.classList.add('touch');
const NEXT_HINT = IS_TOUCH ? 'Tap &#9654;' : 'E / Space &#9654;';
$('dlg-next').innerHTML = NEXT_HINT;
if (IS_TOUCH) $('btn-translate').textContent = 'Terjemahkan';
let VW = 960, VH = 576, DPR = 1, ZOOM = 1;
const cam = { x: 0, y: 0 };
function resize() {
  const r = canvas.getBoundingClientRect();
  VW = Math.max(1, r.width); VH = Math.max(1, r.height);
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(VW * DPR); canvas.height = Math.round(VH * DPR);
  // show about 110 tiles of area, and never more than 14 tiles along the long side
  ZOOM = Math.sqrt((VW * VH) / (TILE * TILE * 110));
  ZOOM = Math.max(ZOOM, Math.max(VW, VH) / (TILE * 14), VW / W, VH / H);
  buildVignette();
  updateCamera(0, true);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 250));
function updateCamera(dt, snap) {
  const vw = VW / ZOOM, vh = VH / ZOOM;
  let tx, ty;
  if (G.player && G.state !== 'title') {
    tx = G.player.x - vw / 2; ty = G.player.y - 16 - vh / 2;
  } else {   // slow cinematic pan on the title screen
    tx = (W - vw) / 2 + Math.sin(G.t * 0.06) * (W - vw) / 2;
    ty = (H - vh) / 2 + Math.sin(G.t * 0.045 + 1) * (H - vh) / 2;
  }
  tx = Math.max(0, Math.min(W - vw, tx)); ty = Math.max(0, Math.min(H - vh, ty));
  const k = snap ? 1 : Math.min(1, dt * 6);
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
}
function worldTransform() { const k = DPR * ZOOM; ctx.setTransform(k, 0, 0, k, -cam.x * k, -cam.y * k); }
function screenTransform() { ctx.setTransform(DPR, 0, 0, DPR, 0, 0); }

let ROOMS = [];
let roomNow = null, roomTimer = 0;
function roomAt(e) {
  const tx = e.x / TILE, ty = (e.y - 4) / TILE;
  return ROOMS.find((r) => tx >= r.x0 && tx < r.x1 && ty >= r.y0 && ty < r.y1) || null;
}
function showRoom(r) {
  const el = $('room-label');
  el.innerHTML = `${r.en}<i>${r.id}</i>`;
  el.classList.remove('hidden');
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  clearTimeout(roomTimer);
  roomTimer = setTimeout(() => el.classList.add('hidden'), 2000);
}

/* ---------- state ---------- */
const G = {
  state: 'title',
  level: 0,
  cs: null,             // current case
  player: null,
  npcs: [],
  evidence: [],         // clue objects around the map
  found: [],            // statement indices found, in order
  foundFrom: {},        // statement index -> npc
  doubt: new Set(),     // statements the player marked as "lie?"
  timeLeft: 0,
  keys: {},
  translate: false,
  dlg: null,
  crossed: new Set(),
  selected: null,
  t: 0,
  alarmT: 0,
  escapeeNo: '4127',
  timeUp: false,
  usedQ: new Set(),
  wrongAnswers: 0,
  flash: 0,
  storm: { next: 4, second: 0 },
  ambT: 3, stepT: 0, beatT: 0,
  power: true,          // false during a power cut (Medium)
  bo: { pending: false, done: false },
  doors: [],           // locked keypad doors (Medium / Hard)
  mapDirty: false,      // the map was changed (door opened): reload it next level
};

/* ---------- save ---------- */
const SAVE_KEY = 'night-warden-progress';
let progress = { stars: LEVELS.map(() => 0), sound: true, translate: false };
try {
  const s = JSON.parse(localStorage.getItem(SAVE_KEY));
  if (s && Array.isArray(s.stars)) { progress = Object.assign(progress, s); while (progress.stars.length < LEVELS.length) progress.stars.push(0); progress.stars = progress.stars.map((x) => x || 0); }
} catch (e) { /* ignore */ }
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(progress)); } catch (e) { /* ignore */ } }
G.translate = !!progress.translate;

/* ============================================================
   SOUND (all synthesized with WebAudio)
   ============================================================ */
const Sound = {
  ctx: null, master: null, noise: null, amb: null,
  init() {
    if (!this.ctx) {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.master = this.ctx.createGain();
        this.master.gain.value = progress.sound ? 1 : 0;
        this.master.connect(this.ctx.destination);
        const len = this.ctx.sampleRate * 2;
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { this.ctx = null; return; }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },
  setOn(on) { if (this.master) this.master.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.05); },
  tone(freq, dur, type = 'square', vol = 0.05, when = 0, slideTo = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + dur + 0.05);
  },
  burst(dur, ftype, freq, vol, when = 0, q = 1, attack = 0.005) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter(); f.type = ftype; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t0, Math.random()); s.stop(t0 + dur + 0.05);
  },
  startAmbience() {
    if (!this.ctx || this.amb) return;
    const c = this.ctx, now = c.currentTime;
    // rain
    const rs = c.createBufferSource(); rs.buffer = this.noise; rs.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 250;
    const rg = c.createGain(); rg.gain.value = 0;
    rs.connect(lp); lp.connect(hp); hp.connect(rg); rg.connect(this.master); rs.start();
    rg.gain.setTargetAtTime(0.03, now, 1.5);
    // low drone
    const dg = c.createGain(); dg.gain.value = 0;
    const dlp = c.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 240;
    for (const f of [55, 55.6, 82.4]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(dlp); o.start(); }
    dlp.connect(dg); dg.connect(this.master);
    dg.gain.setTargetAtTime(0.018, now, 2);
    const lfo = c.createOscillator(), lg = c.createGain();
    lfo.frequency.value = 0.09; lg.gain.value = 0.008; lfo.connect(lg); lg.connect(dg.gain); lfo.start();
    this.amb = { rg, lp, dg };
  },
  setRain(outside) {
    if (!this.amb) return;
    const t = this.ctx.currentTime;
    this.amb.rg.gain.setTargetAtTime(outside ? 0.085 : 0.03, t, 0.5);
    this.amb.lp.frequency.setTargetAtTime(outside ? 2600 : 700, t, 0.5);
  },
  blip() { this.tone(420 + Math.random() * 120, 0.035, 'square', 0.018); },
  clue() { [660, 880, 1175].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.07, i * 0.09)); },
  click() { this.tone(300, 0.05, 'triangle', 0.05); },
  right() { [784, 1046].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.08, i * 0.1)); },
  wrong() { this.tone(180, 0.4, 'square', 0.06, 0, 90); },
  alarm() { for (let i = 0; i < 3; i++) this.tone(520, 0.38, 'sawtooth', 0.035, i * 0.42, 880); },
  win() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.08, i * 0.13)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.3, 'sawtooth', 0.04, i * 0.18)); },
  thunder(near) {
    this.burst(near ? 3.2 : 4, 'lowpass', near ? 260 : 140, near ? 0.7 : 0.45, 0, 0.7, 0.05);
    this.burst(near ? 0.5 : 1.5, 'lowpass', 900, near ? 0.35 : 0.12, 0.02, 0.7, 0.01);
  },
  step(outside) { this.burst(0.06, 'bandpass', outside ? 900 : 1600 + Math.random() * 300, outside ? 0.05 : 0.035, 0, 1.5, 0.003); },
  drip() { this.tone(1500 + Math.random() * 400, 0.09, 'sine', 0.035, 0, 600); },
  clank() { this.burst(0.35, 'bandpass', 500 + Math.random() * 300, 0.09, 0, 9); this.tone(140, 0.3, 'triangle', 0.025); },
  door() { this.burst(0.8, 'lowpass', 300, 0.12, 0, 1, 0.01); this.tone(70, 0.5, 'sine', 0.06); },
  buzz() { this.tone(100, 0.25, 'sawtooth', 0.012); },
  powerDown() {
    this.tone(220, 1.6, 'sawtooth', 0.06, 0, 30);
    this.burst(0.5, 'lowpass', 400, 0.4, 0, 1, 0.005);
    this.tone(60, 0.5, 'square', 0.05, 0.05, 40);
  },
  powerUp() {
    this.tone(40, 1.4, 'sawtooth', 0.05, 0, 180);
    this.tone(90, 1.2, 'square', 0.02, 0.4, 120);
    [523, 784, 1046].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.06, 1.1 + i * 0.1));
  },
  lever() { this.burst(0.12, 'bandpass', 700, 0.25, 0, 3); this.tone(120, 0.12, 'square', 0.04); },
  beep() { this.tone(1180, 0.06, 'square', 0.03); },
  glint() { this.tone(1760, 0.12, 'sine', 0.05); this.tone(2637, 0.25, 'sine', 0.045, 0.09); },
  run() { this.burst(0.35, 'bandpass', 1200, 0.18, 0, 1.2, 0.02); [600, 500, 420].forEach((f, i) => this.tone(f, 0.1, 'square', 0.03, i * 0.08)); },
  heartbeat() { this.tone(62, 0.14, 'sine', 0.22); this.tone(55, 0.14, 'sine', 0.18, 0.2); },
};

/* ---------- helpers ---------- */
const tileAt = (tx, ty) => (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) ? '#' : MAP[ty][tx];
const solidPx = (x, y) => SOLID.has(tileAt(Math.floor(x / TILE), Math.floor(y / TILE)));
function tileFree(x, y) {
  const hw = 7, hh = 7;
  return !solidPx(x - hw, y - hh) && !solidPx(x + hw, y - hh) && !solidPx(x - hw, y - 1) && !solidPx(x + hw, y - 1);
}
function overlaps(x, y, b) { return Math.abs(b.x - x) < 15 && Math.abs(b.y - y) < 10; }
function canMove(ent, x, y) {
  if (!tileFree(x, y)) return false;
  for (const o of [G.player, ...G.npcs]) {
    if (!o || o === ent) continue;
    if (overlaps(x, y, o) && !overlaps(ent.x, ent.y, o)) return false;
  }
  return true;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const inYard = (e) => e && e.x > YARD.x0 * TILE && e.x < YARD.x1 * TILE && e.y > YARD.y0 * TILE && e.y < YARD.y1 * TILE;
function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function showScreen(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.add('hidden');
  if (id) $(id).classList.remove('hidden');
}
function setState(s) {
  G.state = s; G.keys = {};
  joyEnd();
  const showMm = s === 'play' && !!MAPDEF.minimap;
  $('minimap').classList.toggle('hidden', !showMm);
  if (!showMm && mm.big) toggleMinimap(false);
  $('touch').classList.toggle('hidden', !(IS_TOUCH && s === 'play'));
}
const stmts = () => G.cs.statements;

let toastTimer = 0;
function toast(msg, ms = 2200, bad = false) {
  const el = $('toast');
  el.textContent = msg; el.classList.remove('hidden');
  el.classList.toggle('bad', bad);
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

/* ---------- title ---------- */
function renderTitle() {
  const box = $('day-select');
  box.innerHTML = '';
  let group = null;
  LEVELS.forEach((lv, i) => {
    if (i === 0 || LEVELS[i - 1].tier !== lv.tier) {
      const T = TIERS[lv.tier];
      const head = document.createElement('div');
      head.className = 'tier-head ' + lv.tier;
      head.innerHTML = `<b>${T.en}</b> <span>${T.sub}</span><i>${T.id} &middot; ${T.subId}</i>`;
      box.appendChild(head);
      group = document.createElement('div');
      group.className = 'tier-days';
      box.appendChild(group);
    }
    const first = i === 0 || LEVELS[i - 1].tier !== lv.tier;
    const unlocked = first || progress.stars[i - 1] > 0;
    const b = document.createElement('button');
    b.className = 'day-btn ' + lv.tier + (lv.liar ? ' liar' : '');
    b.disabled = !unlocked;
    const st = progress.stars[i] || 0;
    b.innerHTML = `<span class="d">DAY ${lv.day}</span>
      <span class="info">${lv.suspects} suspects &middot; ${lv.clues + (lv.liar ? 2 : 0)} clues${lv.liar ? '<br><em>+ one liar!</em>' : ''}</span>
      <span class="st">${unlocked ? [0, 1, 2].map((k) => k < st ? '&#9733;' : '<span class="off">&#9733;</span>').join('') : '&#128274;'}</span>`;
    b.onclick = () => {
      Sound.init(); Sound.startAmbience(); Sound.click();
      // on phones, go full screen to hide the browser bars
      if (IS_TOUCH && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      startLevel(i);
    };
    group.appendChild(b);
  });
  $('btn-sound').textContent = 'Sound: ' + (progress.sound ? 'ON' : 'OFF');
  $('hud').classList.add('hidden');
  showScreen('screen-title');
  setState('title');
}
$('btn-sound').onclick = () => {
  progress.sound = !progress.sound; save();
  Sound.init(); Sound.setOn(progress.sound); Sound.click(); renderTitle();
};

/* ---------- level setup ---------- */
function startLevel(i) {
  G.level = i;
  const lv = LEVELS[i];
  if (MAPKEY !== lv.map || G.mapDirty || !COLS) { useMap(lv.map); applyMap(); G.mapDirty = false; }
  G.power = true; G.bo = { done: 0, fixedAt: -99 };
  G.doors = lv.keypad && MAPDEF.doors ? MAPDEF.doors.map((d, k) => {
    const lvl = nth(lv.keypad, k);
    return { tx: d.at[0], ty: d.at[1], en: d.en, id: d.id, spawns: d.spawns, locked: true, lvl, code: makeDoorCode(lvl) };
  }) : [];
  G.cs = generateCase(lv);
  G.found = []; G.foundFrom = {}; G.doubt = new Set();
  G.crossed = new Set(); G.selected = null;
  G.timeLeft = lv.time; G.timeUp = false; G.wrongAnswers = 0;
  G.escapeeNo = String(1000 + rand(9000));

  G.player = { x: MAPDEF.start[0] * TILE, y: MAPDEF.start[1] * TILE, facing: 'up', ang: -Math.PI / 2, walk: 0, moving: false,
    look: { height: 'tall', hair: 'brown', facial: 'mustache', glasses: 'no', hat: 'none', skin: '#e6b48c' } };

  let spots = shuffle(SPAWNS);
  const names = shuffle(PRISONER_NAMES);
  const intros = shuffle(INTROS), outros = shuffle(OUTROS), flavors = shuffle(FLAVOR), qi = shuffle(QUIZ_INTROS);
  const S = stmts();

  // evidence hidden around the prison (only true "is" clues, one of each type)
  G.evidence = [];
  const evUsed = new Set();
  for (const si of shuffle(S.map((_, k) => k))) {
    if (G.evidence.length >= (lv.evidence || 0)) break;
    const s = S[si];
    if (s.kind !== 'true' || s.type !== 'is') continue;
    const type = shuffle(Object.keys(EVIDENCE_TYPES)).find((t) => !evUsed.has(t) && !EVIDENCE_TYPES[t].hidden && EVIDENCE_TYPES[t].ok(s));
    if (!type) continue;
    evUsed.add(type);
    const [ex, ey] = pick(MAPDEF.evSpots[type]);
    G.evidence.push({ type, clue: si, x: (ex + 0.5) * TILE, y: (ey + 0.6) * TILE, solved: false, phrase: clueOptions(s)[0] });
  }
  // HARD: torn notes hidden next to furniture, far apart and far from the office
  if (lv.hidden) {
    const cand = hideSpots(), used = [];
    for (const si of shuffle(S.map((_, k) => k))) {
      if (used.length >= lv.hidden) break;
      if (S[si].kind !== 'true' || G.evidence.some((e) => e.clue === si)) continue;
      const spot = cand.find(([x, y]) => used.every(([a, b]) => Math.hypot(a - x, b - y) > 12) &&
        Math.hypot(x - MAPDEF.start[0], y - MAPDEF.start[1]) > 10 &&
        !G.evidence.some((e) => Math.hypot(e.x / TILE - x, e.y / TILE - y) < 4));
      if (!spot) break;
      used.push(spot);
      G.evidence.push({ type: 'scrap', hidden: true, found: false, clue: si, x: (spot[0] + 0.5) * TILE, y: (spot[1] + 0.6) * TILE,
        solved: false, phrase: scrapPhrase(S[si]) });
    }
  }
  const evClues = new Set(G.evidence.map((e) => e.clue));
  // keep prisoners away from the evidence
  spots = spots.filter(([sx, sy]) => !G.evidence.some((e) => Math.abs(e.x / TILE - 0.5 - sx) < 1.5 && Math.abs(e.y / TILE - 0.6 - sy) < 1.5));
  // Medium: one prisoner with a clue waits behind the locked door
  for (const d of G.doors) spots.unshift(pick(d.spawns));
  const nLocked = G.doors.length;

  const order = shuffle(S.map((_, k) => k).filter((k) => !evClues.has(k)));
  const total = order.length + lv.extras;
  G.npcs = [];
  for (let k = 0; k < total; k++) {
    const [tx, ty] = spots[k];
    const look = randomPerson();
    const si = k < order.length ? order[k] : null;
    const npc = {
      x: (tx + 0.5) * TILE, y: (ty + 0.75) * TILE,
      home: { x: (tx + 0.5) * TILE, y: (ty + 0.75) * TILE },
      tx: 0, ty: 0, wait: Math.random() * 2, facing: 'down', walk: 0, moving: false,
      name: names[k], look, number: String(10 + rand(89)),
      clue: si, liar: si != null && S[si].kind === 'lie', rel: false, phrase: null,
      intro: intros[k % intros.length], outro: outros[k % outros.length],
      quizIntro: qi[k % qi.length],
      flavor: flavors[k % flavors.length],
      talked: false, solved: false,
      wander: !!lv.wander && k >= nLocked && Math.random() < lv.wander, path: null,
      runner: false, fleeing: false, fled: false,
    };
    if (npc.liar) { npc.intro = pick(LIAR_INTROS); npc.outro = pick(LIAR_OUTROS); }
    if (si != null) {
      const s = S[si];
      if (relSupported(s) && Math.random() < lv.relChance) {
        const r = relClue(s);
        if (r) { Object.assign(npc.look, r.look); npc.rel = true; npc.phrase = [r.en, r.id]; }
      }
      if (!npc.phrase) { const opts = clueOptions(s); npc.phrase = i === 0 ? opts[0] : pick(opts); }
      if (npc.look.hair === 'bald') npc.look.hat = 'none';
    }
    npc.tx = npc.x; npc.ty = npc.y;
    G.npcs.push(npc);
  }
  // HARD: some prisoners with a clue run away (not the ones behind locked doors)
  if (lv.runners) {
    const can = shuffle(G.npcs.filter((n, k) => k >= nLocked && n.clue != null));
    can.slice(0, lv.runners).forEach((n) => { n.runner = true; n.wander = false; });
  }
  showBriefing();
}
// places to hide a torn note: floor next to furniture, not in a doorway, not where prisoners stand
function hideSpots() {
  const FURN = 'bTSKCLMNW', FLOOR = '.,=_o-', N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]], out = [];
  for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) {
    if (!FLOOR.includes(MAP[y][x])) continue;
    if (!N4.some(([dx, dy]) => FURN.includes(MAP[y + dy][x + dx]))) continue;
    if (N4.some(([dx, dy]) => 'DX'.includes(MAP[y + dy][x + dx]))) continue;
    if (SPAWNS.some(([a, b]) => Math.abs(a - x) <= 1 && Math.abs(b - y) <= 1)) continue;
    out.push([x, y]);
  }
  return shuffle(out);
}

function briefingText() {
  const lv = LEVELS[G.level];
  const n = stmts().length - G.evidence.length;   // prisoners who know something
  let en = `<p><b>Prisoner #${G.escapeeNo}</b> has escaped from the prison during the storm!</p>
         <p>Before he ran, he stole normal clothes from the laundry room, so he is <b>not</b> wearing orange anymore.</p>
         <p>The police caught <b>${lv.suspects} men</b> near the prison. One of them is the escapee.</p>
         <p>Talk to the prisoners. <b>${n} of them</b> saw something, but they want you to <b>answer an English question</b> first. A wrong answer costs <b>10 seconds</b>.</p>
         <p>Then go to <b>your desk</b> in the office to see the line-up.</p>`;
  let id = `<p>Napi <b>#${G.escapeeNo}</b> kabur dari penjara saat badai!</p>
         <p>Sebelum kabur, dia mencuri pakaian biasa dari ruang cuci, jadi dia <b>tidak</b> memakai baju oranye lagi.</p>
         <p>Polisi menangkap <b>${lv.suspects} orang</b> di dekat penjara. Salah satunya adalah napi yang kabur.</p>
         <p>Bicaralah dengan para napi. <b>${n} orang</b> melihat sesuatu, tapi mereka minta kamu <b>menjawab soal bahasa Inggris</b> dulu. Jawaban salah = <b>-10 detik</b>.</p>
         <p>Lalu pergi ke <b>mejamu</b> di kantor untuk melihat barisan tersangka.</p>`;
  if (G.evidence.length) {
    en += `<p class="note">&#10024; Not every clue comes from a person! Look for <b>${G.evidence.length} sparkling piece${G.evidence.length > 1 ? 's' : ''} of evidence</b> around the prison: letters, lists, cameras and files.</p>`;
    id += `<p class="note">Tidak semua petunjuk dari orang! Cari <b>${G.evidence.length} barang bukti yang berkilau</b> di sekitar penjara: surat, daftar, kamera, dan arsip.</p>`;
  }
  if (lv.relChance > 0) {
    en += '<p class="note">&#128064; Some prisoners compare the escapee <b>with themselves</b> ("He is taller than me"). Look at them carefully! Your notebook shows their photo.</p>';
    id += '<p class="note">Beberapa napi membandingkan si buron dengan <b>diri mereka sendiri</b>. Perhatikan penampilan mereka! Foto mereka ada di notebook.</p>';
  }
  if (lv.tier === 'medium') {
    en += '<p class="note">&#128506; This prison is <b>big</b>! Use the <b>map</b> in the corner (tap it or press <b>M</b> to make it bigger).</p>';
    id += '<p class="note">Penjara ini <b>besar</b>! Pakai <b>peta</b> di pojok (ketuk atau tekan M untuk memperbesar).</p>';
  }
  if (G.doors.length === 1) {
    en += '<p class="note">&#128272; The <b>Records Room</b> is locked. A prisoner is inside! The door code is written in <b>English words</b>.</p>';
    id += '<p class="note"><b>Ruang arsip</b> terkunci. Ada napi di dalamnya! Kode pintunya ditulis dalam <b>kata bahasa Inggris</b>.</p>';
  } else if (G.doors.length > 1) {
    const names = G.doors.map((d) => `<b>${d.en}</b>`).join(' and '), namesId = G.doors.map((d) => `<b>${d.id}</b>`).join(' dan ');
    en += `<p class="note">&#128272; ${G.doors.length} rooms are locked: ${names}. A prisoner waits in each one! One code is a <b>time</b> (&ldquo;a quarter past six&rdquo;).</p>`;
    id += `<p class="note">${G.doors.length} ruangan terkunci: ${namesId}. Di tiap ruangan ada napi! Salah satu kodenya berupa <b>jam</b>.</p>`;
  }
  if (lv.hidden) {
    en += `<p class="note">&#128294; <b>${lv.hidden} torn notes</b> are hidden around the prison. They do <b>not</b> sparkle! Walk close to beds, shelves, tables and boxes, and point your flashlight at them.</p>`;
    id += `<p class="note"><b>${lv.hidden} sobekan catatan</b> tersembunyi di penjara. Catatan itu <b>tidak</b> berkilau! Berjalanlah dekat kasur, rak, meja, dan kotak, lalu sorotkan senter ke sana.</p>`;
  }
  if (lv.runners) {
    en += '<p class="note warn">&#127939; Some prisoners <b>run away</b> when you ask them questions. <b>Chase them</b> and catch them! The red dot on your map shows where they run.</p>';
    id += '<p class="note warn">Beberapa napi <b>kabur</b> saat kamu bertanya. <b>Kejar</b> dan tangkap mereka! Titik merah di petamu menunjukkan ke mana mereka lari.</p>';
  }
  if (lv.wander) {
    en += '<p class="note">&#128694; Some prisoners <b>walk around</b> the prison. Your map only shows prisoners <b>near you</b>.</p>';
    id += '<p class="note">Beberapa napi <b>berjalan-jalan</b> di penjara. Petamu hanya menunjukkan napi yang <b>dekat denganmu</b>.</p>';
  }
  if (lv.blackout) {
    const many = (lv.cuts || [2]).length > 1;
    en += `<p class="note warn">&#9889; The storm is very strong tonight. If the <b>power goes out</b>${many ? ' (it can happen <b>more than once</b>!)' : ''}, go to the <b>Power Room</b> and fix the generator. Your computer needs power!</p>`;
    id += `<p class="note warn">Badai sangat kuat malam ini. Kalau <b>listrik padam</b>${many ? ' (bisa terjadi <b>lebih dari sekali</b>!)' : ''}, pergi ke <b>ruang generator</b> dan perbaiki generatornya. Komputermu butuh listrik!</p>`;
  }
  if (lv.liar) {
    en += '<p class="note warn">&#9888; Be careful: <b>one prisoner is a liar!</b> If two clues don\'t agree, a third clue will tell you who is honest. Click a clue in the line-up to mark it as a lie.</p>';
    id += '<p class="note warn">Hati-hati: <b>satu napi berbohong!</b> Kalau dua petunjuk bertentangan, petunjuk ketiga akan menunjukkan siapa yang jujur. Klik petunjuk di line-up untuk menandainya sebagai bohong.</p>';
  }
  return { en, id };
}
function showBriefing() {
  setState('briefing');
  const bt = briefingText();
  $('brief-title').innerHTML = `${levelName(G.level)} &mdash; 02:00 AM`;
  $('brief-text').innerHTML = bt.en;
  $('brief-trans').innerHTML = G.translate ? bt.id : '';
  $('brief-translate').classList.toggle('on', G.translate);
  $('hud').classList.add('hidden');
  showScreen('screen-briefing');
  Sound.alarm();
}
$('brief-start').onclick = () => beginPlay();
$('brief-translate').onclick = () => toggleTranslate();

function beginPlay() {
  Sound.init(); Sound.startAmbience(); Sound.click();
  showScreen(null);
  $('hud').classList.remove('hidden');
  setState('play');
  G.alarmT = 6;
  G.storm.next = 5;
  roomNow = roomAt(G.player);
  if (roomNow) showRoom(roomNow);
  updateCamera(0, true);
  updateHud();
}

function updateHud() {
  $('hud-day').textContent = levelName(G.level);
  $('hud-clues').textContent = G.found.length + '/' + stmts().length;
  const tEl = $('hud-timer');
  tEl.textContent = '⏱ ' + fmtTime(G.timeLeft);
  tEl.classList.toggle('low', G.timeLeft < 20);
}

/* ---------- input ---------- */
const KEYMAP = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
window.addEventListener('keydown', (e) => {
  Sound.init();
  const k = KEYMAP[e.key];
  if (k) { if (G.state === 'play') G.keys[k] = true; e.preventDefault(); return; }
  const key = e.key.toLowerCase();
  if (G.state === 'dialogue' && G.dlg && G.dlg.quiz && !G.dlg.quiz.answered && /^[1-4]$/.test(key)) {
    const btn = document.querySelectorAll('#quiz .q-opt')[+key - 1];
    if (btn) btn.click();
    return;
  }
  if (G.state === 'evidence') {
    if (EV && EV.kind === 'keypad' && !EV.done) {
      if (/^[0-9]$/.test(key)) { kpPress(key); return; }
      if (key === 'backspace') { kpPress('<'); return; }
      if (key === 'enter') { e.preventDefault(); kpPress('OK'); return; }
    }
    if (/^[1-4]$/.test(key)) { const b = document.querySelectorAll('#ev-body .q-opt, #ev-body .lever')[+key - 1]; if (b) b.click(); return; }
    if (key === 'e' || key === 'enter' || key === ' ') {
      if (e.target.tagName === 'BUTTON' && key !== 'e') return;
      e.preventDefault();
      if (!$('ev-next').classList.contains('hidden')) $('ev-next').click();
      else if (EV && EV.check && !EV.check.disabled) EV.check.click();
      return;
    }
    if (key === 'escape') { closeEvidence(); return; }
  }
  if (key === 'e' || key === ' ' || key === 'enter') {
    if (e.target.tagName === 'BUTTON' && key !== 'e') return; // let buttons handle Enter/Space
    e.preventDefault();
    action();
  } else if (key === 'm') {
    if (G.state === 'play' && MAPDEF.minimap) toggleMinimap();
  } else if (key === 'n') {
    if (G.state === 'play') openNotebook();
    else if (G.state === 'notebook') closeNotebook();
  } else if (key === 't') {
    if (['dialogue', 'notebook', 'lineup', 'briefing', 'evidence'].includes(G.state)) toggleTranslate();
  } else if (key === 'escape') {
    if (G.state === 'notebook') closeNotebook();
    else if (G.state === 'confirm') closeConfirm();
  }
});
window.addEventListener('keyup', (e) => { const k = KEYMAP[e.key]; if (k) G.keys[k] = false; });
window.addEventListener('blur', () => { G.keys = {}; });

function action() {
  if (G.state === 'play') interact();
  else if (G.state === 'dialogue') advanceDialogue();
  else if (G.state === 'briefing') beginPlay();
}

// touch controls: drag anywhere to walk (floating joystick), button to act
const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
const JOY_R = 52;
function joyEnd() {
  joy.id = null; joy.x = 0; joy.y = 0;
  $('joy').classList.add('hidden');
}
(function setupTouch() {
  const zone = $('touch-zone'), base = $('joy'), knob = $('joy-knob');
  zone.addEventListener('pointerdown', (e) => {
    if (G.state !== 'play' || joy.id !== null) return;
    e.preventDefault();
    Sound.init();
    joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.x = 0; joy.y = 0;
    try { zone.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    base.style.left = e.clientX + 'px'; base.style.top = e.clientY + 'px';
    knob.style.transform = 'translate(-50%, -50%)';
    base.classList.remove('hidden');
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joy.id) return;
    let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
    const d = Math.hypot(dx, dy);
    if (d > JOY_R) { dx *= JOY_R / d; dy *= JOY_R / d; }
    joy.x = dx / JOY_R; joy.y = dy / JOY_R;
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  });
  const end = (e) => { if (e.pointerId === joy.id) joyEnd(); };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
  $('touch-a').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); Sound.init(); action(); });
})();
// tap the dialogue box to continue
$('dialogue').addEventListener('click', (e) => {
  if (e.target.closest('button')) return;
  if (G.state === 'dialogue') advanceDialogue();
});
// unlock audio on the first touch (iOS / Android)
window.addEventListener('pointerdown', () => Sound.init(), { once: false, passive: true });
$('btn-full').classList.toggle('hidden', !(IS_TOUCH && document.documentElement.requestFullscreen));
$('btn-full').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
};

/* ---------- interaction ---------- */
function nearestNpc() {
  let best = null, bd = 44;
  for (const n of G.npcs) { const d = dist(n, G.player); if (d < bd) { bd = d; best = n; } }
  return best;
}
function nearDesk() {
  const p = G.player;
  const cx = Math.max(DESK.x0, Math.min(p.x, DESK.x1));
  const cy = Math.max(DESK.y0, Math.min(p.y - 6, DESK.y1));
  return Math.hypot(p.x - cx, p.y - 6 - cy) < 26;
}
function nearestEvidence() {
  let best = null, bd = 40;
  for (const e of G.evidence) { if (e.solved || (e.hidden && !e.found)) continue; const d = dist(e, G.player); if (d < bd) { bd = d; best = e; } }
  return best;
}
function nearDoor() {
  return G.doors.find((d) => d.locked && Math.hypot(G.player.x - (d.tx + 0.5) * TILE, G.player.y - 8 - (d.ty + 0.5) * TILE) < 46) || null;
}
function nearGenerator() {
  const g = MAPDEF.generator;
  if (!g || G.power) return false;
  return Math.hypot(G.player.x - (g[0] + 1) * TILE, G.player.y - (g[1] + 1.2) * TILE) < 62;
}
function interact() {
  const n = nearestNpc();
  if (n) { openDialogue(n); return; }
  const e = nearestEvidence();
  if (e) { openEvidence(e); return; }
  const dr = nearDoor();
  if (dr) { openKeypad(dr); return; }
  if (nearGenerator()) { openGenerator(); return; }
  if (nearDesk()) {
    if (!G.power) { Sound.wrong(); toast('No power! Fix the generator in the Power Room.', 2800, true); return; }
    openConfirm();
  }
}
// Medium / Hard: the storm cuts the power after some clues (lv.cuts, default: after the 2nd clue)
function checkPowerCut() {
  const lv = LEVELS[G.level];
  if (!lv.blackout || !G.power) return;
  const cuts = lv.cuts || [2];
  if (G.bo.done < cuts.length && G.found.length >= cuts[G.bo.done] && G.t - G.bo.fixedAt > 25) powerCut();
}
function powerCut() {
  G.bo.done++; G.power = false;
  G.flash = 1; G.alarmT = 5;
  Sound.thunder(true); Sound.powerDown();
  setTimeout(() => Sound.alarm(), 700);
  toast(G.bo.done > 1 ? 'POWER CUT again! Fix the generator.' : 'POWER CUT! Fix the generator in the Power Room.', 4200, true);
}

/* ============================================================
   DIALOGUE + ENGLISH CHALLENGE
   ============================================================ */
function buildLines(npc) {
  if (npc.clue == null) return npc.flavor.map(([en, id]) => ({ en, id }));
  if (npc.runner && !npc.fled && !npc.solved) { const [en, id] = pick(RUN_LINES); return [{ en, id, run: true }]; }
  const [cen, cid] = npc.phrase;
  if (npc.solved) return [{ en: REPEAT[0], id: REPEAT[1] }, { en: cen, id: cid, clue: npc.clue }];
  return [
    { en: npc.intro[0], id: npc.intro[1] },
    { en: npc.quizIntro[0], id: npc.quizIntro[1] },
    { quiz: true },
    { en: cen, id: cid, clue: npc.clue },
    { en: npc.outro[0], id: npc.outro[1] },
  ];
}
function openDialogue(npc) {
  setState('dialogue');
  const p = G.player;
  const dx = p.x - npc.x, dy = p.y - npc.y;
  npc.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  p.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'left' : 'right') : (dy > 0 ? 'up' : 'down');
  p.moving = false; npc.moving = false;
  G.dlg = { npc, lines: buildLines(npc), idx: 0, chars: 0, typing: true, spans: [], quiz: null };
  drawPortrait($('portrait'), npc.look, { uniform: 'prisoner', number: npc.number });
  $('dlg-name').textContent = npc.name;
  $('prompt').classList.add('hidden');
  $('dialogue').classList.remove('hidden');
  $('btn-translate').classList.toggle('on', G.translate);
  showLine();
}
function showLine() {
  const d = G.dlg;
  const line = d.lines[d.idx];
  const box = $('dlg-text');
  const quizEl = $('quiz');
  d.quiz = null;
  quizEl.classList.add('hidden');
  quizEl.innerHTML = '';
  $('dialogue').classList.remove('quizzing');
  if (line.quiz) { startQuiz(); return; }

  box.innerHTML = '';
  d.spans = [];
  const parts = line.en.split(/(<b>.*?<\/b>)/g);
  for (const part of parts) {
    if (!part) continue;
    const bold = part.startsWith('<b>');
    const text = bold ? part.slice(3, -4) : part;
    const parent = bold ? document.createElement('b') : box;
    for (const ch of text) {
      const sp = document.createElement('span');
      sp.className = 'c'; sp.textContent = ch;
      parent.appendChild(sp); d.spans.push(sp);
    }
    if (bold) box.appendChild(parent);
  }
  d.chars = 0; d.typing = true;
  $('dlg-trans').innerHTML = G.translate ? line.id : '';
  if (line.clue != null && !G.found.includes(line.clue)) {
    G.found.push(line.clue);
    G.foundFrom[line.clue] = d.npc;
    d.newClue = true;
    d.npc.solved = true;
    Sound.clue();
    updateHud();
    const nb = $('btn-notebook');
    nb.classList.remove('flash'); void nb.offsetWidth; nb.classList.add('flash');
  }
}

function startQuiz() {
  const d = G.dlg;
  const q = makeQuestion(G.level, G.usedQ);
  d.quiz = { q, answered: false, correct: false, picked: [] };
  d.typing = false;
  $('dialogue').classList.add('quizzing');
  $('dlg-text').innerHTML = '<span class="q-tag">ENGLISH CHALLENGE</span> ' + q.q;
  $('dlg-trans').innerHTML = G.translate ? q.qid : '';
  renderQuiz();
}
function renderQuiz() {
  const d = G.dlg, qz = d.quiz, q = qz.q;
  const el = $('quiz');
  el.classList.remove('hidden');
  el.innerHTML = '';
  if (q.kind === 'choice' || q.kind === 'listen') {
    if (q.media && q.media.faces) {          // spot the difference: two photos
      const m = document.createElement('div');
      m.className = 'q-media';
      q.media.faces.forEach((p, k) => {
        const fig = document.createElement('figure');
        const cv = document.createElement('canvas'); cv.width = 160; cv.height = 160;
        drawPortrait(cv, p, {});
        const cap = document.createElement('figcaption'); cap.textContent = 'Man ' + q.media.labels[k];
        fig.append(cv, cap); m.appendChild(fig);
      });
      el.appendChild(m);
    }
    if (q.kind === 'listen') {               // listening: play the sentence
      const play = document.createElement('button');
      play.className = 'btn small q-play';
      play.innerHTML = '&#128266; Play again';
      play.onclick = () => speak(q.say);
      el.appendChild(play);
      setTimeout(() => speak(q.say), 250);
    }
    const wrap = document.createElement('div');
    wrap.className = 'q-opts';
    q.options.forEach((opt, i) => {
      const b = document.createElement('button');
      b.className = 'q-opt';
      b.dataset.ok = opt === q.answer ? '1' : '0';
      b.innerHTML = `<span class="k">${i + 1}</span>${opt}`;
      b.onclick = () => answerQuiz(opt === q.answer, b);
      wrap.appendChild(b);
    });
    el.appendChild(wrap);
  } else if (q.kind === 'pics') {            // choose the right picture
    const wrap = document.createElement('div');
    wrap.className = 'q-opts q-pics';
    q.people.forEach((p, i) => {
      const b = document.createElement('button');
      b.className = 'q-opt pic';
      b.dataset.ok = i === q.answerIdx ? '1' : '0';
      const cv = document.createElement('canvas'); cv.width = 160; cv.height = 160;
      drawPortrait(cv, p, {});
      b.innerHTML = `<span class="k">${i + 1}</span>`;
      b.appendChild(cv);
      b.onclick = () => answerQuiz(i === q.answerIdx, b);
      wrap.appendChild(b);
    });
    el.appendChild(wrap);
  } else {
    const ans = document.createElement('div');
    ans.className = 'q-answer';
    const pool = document.createElement('div');
    pool.className = 'q-words';
    const draw = () => {
      ans.innerHTML = ''; pool.innerHTML = '';
      if (!qz.picked.length) ans.innerHTML = '<span class="ph">Click the words in order&hellip;</span>';
      qz.picked.forEach((wi, k) => {
        const b = document.createElement('button');
        b.className = 'chip on'; b.textContent = q.words[wi];
        b.onclick = () => { if (qz.answered) return; qz.picked.splice(k, 1); Sound.click(); draw(); };
        ans.appendChild(b);
      });
      q.words.forEach((w, wi) => {
        const b = document.createElement('button');
        b.className = 'chip'; b.textContent = w;
        b.disabled = qz.picked.includes(wi);
        b.onclick = () => { if (qz.answered) return; qz.picked.push(wi); Sound.blip(); draw(); };
        pool.appendChild(b);
      });
      check.disabled = qz.picked.length !== q.words.length || qz.answered;
    };
    const check = document.createElement('button');
    check.className = 'btn small primary q-check'; check.textContent = IS_TOUCH ? 'Check' : 'Check (E)';
    check.onclick = () => {
      if (qz.picked.length !== q.words.length || qz.answered) return;
      const said = qz.picked.map((wi) => q.words[wi]).join(' ');
      answerQuiz(said === q.answer, null);
      ans.classList.add(qz.correct ? 'right' : 'wrong');
    };
    qz.check = check;
    el.append(ans, pool, check);
    draw();
  }
  const fb = document.createElement('div');
  fb.id = 'q-feedback';
  el.appendChild(fb);
}
function answerQuiz(correct, btn) {
  const d = G.dlg, qz = d.quiz;
  if (!qz || qz.answered) return;
  qz.answered = true; qz.correct = correct;
  for (const b of document.querySelectorAll('#quiz .q-opt')) {
    b.disabled = true;
    if (b.dataset.ok === '1') b.classList.add('right');
  }
  if (btn && !correct) btn.classList.add('wrong');
  const fb = $('q-feedback');
  if (correct) {
    Sound.right();
    fb.className = 'ok';
    fb.innerHTML = `&#10004; <b>Correct!</b> ${['order', 'listen', 'pics'].includes(qz.q.kind) ? qz.q.exp : ''} <span class="hint">${NEXT_HINT}</span>`;
  } else {
    Sound.wrong();
    G.timeLeft = Math.max(0, G.timeLeft - 10);
    G.wrongAnswers++;
    updateHud();
    toast('Wrong answer: -10 seconds', 1800, true);
    fb.className = 'bad';
    fb.innerHTML = `&#10008; <b>Wrong!</b> Answer: <b>${qz.q.answer}</b>. <span class="exp">${qz.q.exp}</span> <span class="hint">${IS_TOUCH ? 'Tap' : 'E / Space'}: try another question &#9654;</span>`;
  }
  $('dialogue').classList.remove('quizzing');
}
function advanceDialogue() {
  const d = G.dlg;
  if (!d) return;
  if (d.quiz) {
    if (!d.quiz.answered) { if (d.quiz.check) d.quiz.check.click(); return; }
    if (!d.quiz.correct) { Sound.click(); startQuiz(); return; }
  }
  if (d.typing) {
    d.spans.forEach((s) => s.classList.add('on'));
    d.chars = d.spans.length; d.typing = false;
    return;
  }
  d.idx++;
  if (d.idx >= d.lines.length) { closeDialogue(); return; }
  Sound.click();
  showLine();
}
function closeDialogue() {
  const d = G.dlg;
  d.npc.talked = true;
  $('dialogue').classList.add('hidden');
  $('dialogue').classList.remove('quizzing');
  setState('play');
  if (d.lines.some((l) => l.run)) startFlee(d.npc);
  if (d.newClue) {
    const n = G.found.length, t = stmts().length;
    toast(n >= t ? `All ${t} clues found! Go to your desk in the office.` : `New clue in your notebook! (${n}/${t})`, 2800);
  }
  G.dlg = null;
}
$('btn-translate').onclick = () => toggleTranslate();

function toggleTranslate() {
  G.translate = !G.translate;
  progress.translate = G.translate; save();
  Sound.click();
  for (const id of ['btn-translate', 'nb-translate', 'lu-translate', 'brief-translate', 'ev-translate']) $(id).classList.toggle('on', G.translate);
  if (G.state === 'evidence' && EV) renderEvidence();
  if (G.state === 'dialogue' && G.dlg) {
    const line = G.dlg.lines[G.dlg.idx];
    $('dlg-trans').innerHTML = G.translate ? (line.quiz ? G.dlg.quiz.q.qid : line.id) : '';
  }
  if (G.state === 'notebook') renderNotebook();
  if (G.state === 'lineup') renderLineupClues();
  if (G.state === 'briefing') $('brief-trans').innerHTML = G.translate ? briefingText().id : '';
}

/* ---------- text to speech (listening questions) ---------- */
function speak(text) {
  if (!HAS_TTS) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US'; u.rate = 0.85;
    const voices = speechSynthesis.getVoices();
    const v = voices.find((x) => /^en[-_](US|GB)/i.test(x.lang)) || voices.find((x) => /^en/i.test(x.lang));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch (e) { /* ignore */ }
}
if (HAS_TTS) { try { speechSynthesis.getVoices(); } catch (e) { /* ignore */ } }

/* ============================================================
   EVIDENCE MINI GAMES
   ============================================================ */
let EV = null;   // { ev, step, key, q, fill, letters, picked, done }

function openEvidence(ev) {
  setState('evidence');
  const s = stmts()[ev.clue];
  EV = { ev, step: 0, key: null, q: null, picked: [], done: false };
  if (ev.type === 'letter') { EV.key = letterKey(s); EV.fill = shuffle(LETTER_FILL).slice(0, 2); }
  else if (ev.type === 'laundry') { EV.key = laundryKey(s); EV.fill = shuffle(LAUNDRY_FILL).slice(0, 3); }
  else if (ev.type === 'scrap') { EV.key = scrapKey(ev.phrase); }
  else if (ev.type === 'cctv') { EV.key = cctvKey(s); EV.q = makeQuestion(G.level, G.usedQ, ['vocab', 'grammar', 'odd']); }
  else {
    EV.key = archiveKey(s, HEIGHT_CM[G.cs.culprit.height]);
    const w = EV.key.word.split('');
    let mixed = shuffle(w);
    for (let k = 0; k < 10 && mixed.join('') === EV.key.word; k++) mixed = shuffle(w);
    EV.letters = mixed;
  }
  const E = EVIDENCE_TYPES[ev.type];
  $('ev-icon').textContent = E.icon;
  $('ev-title').textContent = E.en.toUpperCase();
  $('ev-next').classList.add('hidden');
  $('ev-close').classList.remove('hidden');
  $('ev-feedback').className = ''; $('ev-feedback').innerHTML = '';
  renderEvidence();
  showScreen('screen-evidence');
  $('screen-evidence').scrollTop = 0;
  Sound.click();
}
function closeEvidence() {
  showScreen(null);
  setState('play');
  if (EV && EV.kind) {
    if (EV.done) toast(EV.kind === 'keypad' ? `The ${EV.door.en} is open!` : 'The power is back!', 2600);
  } else if (EV && EV.done) {
    const n = G.found.length, t = stmts().length;
    toast(n >= t ? `All ${t} clues found! Go to your desk in the office.` : `New clue in your notebook! (${n}/${t})`, 2800);
  }
  EV = null;
}
$('ev-close').onclick = () => { Sound.click(); closeEvidence(); };
$('ev-next').onclick = () => { Sound.click(); closeEvidence(); };
$('ev-translate').onclick = () => toggleTranslate();

const tr = (id) => (G.translate ? `<span class="tr">${id}</span>` : '');

function evChoices(options, answer, onRight, exp) {
  const wrap = document.createElement('div');
  wrap.className = 'q-opts ev-opts';
  options.forEach((opt, i) => {
    const b = document.createElement('button');
    b.className = 'q-opt';
    b.dataset.ok = opt === answer ? '1' : '0';
    b.innerHTML = `<span class="k">${i + 1}</span>${opt}`;
    b.onclick = () => {
      if (b.disabled) return;
      if (opt === answer) {
        b.classList.add('right');
        wrap.querySelectorAll('button').forEach((x) => { x.disabled = true; });
        Sound.right();
        onRight();
      } else {
        b.classList.add('wrong'); b.disabled = true;
        evWrong(exp);
      }
    };
    wrap.appendChild(b);
  });
  return wrap;
}
function evWrong(exp) {
  Sound.wrong();
  G.timeLeft = Math.max(0, G.timeLeft - 10);
  G.wrongAnswers++;
  updateHud();
  toast('Wrong answer: -10 seconds', 1800, true);
  const fb = $('ev-feedback');
  fb.className = 'bad';
  fb.innerHTML = `&#10008; <b>Not quite. Try again!</b> ${exp || ''}`;
}
function evSolved() {
  const ev = EV.ev;
  EV.done = true;
  ev.solved = true;
  if (!G.found.includes(ev.clue)) { G.found.push(ev.clue); G.foundFrom[ev.clue] = true; }
  Sound.clue();
  updateHud();
  const nb = $('btn-notebook');
  nb.classList.remove('flash'); void nb.offsetWidth; nb.classList.add('flash');
  showSolved();
}
function showSolved() {
  const ev = EV.ev;
  const fb = $('ev-feedback');
  fb.className = 'ok';
  fb.innerHTML = `&#10004; <b>Clue found!</b> ${ev.phrase[0]}${tr(ev.phrase[1])}`;
  $('ev-next').classList.remove('hidden');
  $('ev-close').classList.add('hidden');
}

// CCTV picture: a night-vision image that only shows ONE feature of the escapee
function drawCctv(cv, attr, value) {
  const p = { height: 'medium', hair: 'black', facial: 'none', glasses: 'no', hat: 'none', top: 'white', pants: 'black', mark: 'none', skin: '#c98d60' };
  p[attr] = value;
  drawLineupCard(cv, p, '');
  const c = cv.getContext('2d');
  c.globalCompositeOperation = 'color';
  c.fillStyle = '#2bff6a'; c.fillRect(0, 0, cv.width, cv.height);
  c.globalCompositeOperation = 'multiply';
  c.fillStyle = '#4a7a55'; c.fillRect(0, 0, cv.width, cv.height);
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = 'rgba(0,0,0,0.25)';
  for (let y = 0; y < cv.height; y += 4) c.fillRect(0, y, cv.width, 1.5);
  for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(200,255,200,${Math.random() * 0.15})`; c.fillRect(Math.random() * cv.width, Math.random() * cv.height, 2, 2); }
  c.fillStyle = '#b9ffc8'; c.font = 'bold 15px monospace'; c.textAlign = 'left';
  c.fillText('CAM 03  02:14 AM', 10, 22);
  c.fillStyle = '#ff4a4a'; c.beginPath(); c.arc(cv.width - 18, 17, 6, 0, TAU); c.fill();
}

function renderEvidence() {
  if (EV.kind) { renderMachine(); return; }
  const ev = EV.ev, k = EV.key, body = $('ev-body');
  body.innerHTML = '';
  const sub = $('ev-sub');
  if (ev.type === 'letter') {
    sub.innerHTML = 'You found a letter under the escapee\'s bed. Read it carefully!' + tr('Kamu menemukan surat di bawah kasur si buron. Baca dengan teliti!');
    const paper = document.createElement('div');
    paper.className = 'paper letter';
    paper.innerHTML = `<p class="hand">Dear Mom,</p>
      <p>${EV.fill[0][0]}${tr(EV.fill[0][1])}</p>
      <p>${k.en}${tr(k.id)}</p>
      <p>${EV.fill[1][0]}${tr(EV.fill[1][1])}</p>
      <p class="hand sign">Love, your son</p>`;
    body.appendChild(paper);
    const q = document.createElement('div');
    q.className = 'ev-q';
    q.innerHTML = `<b>Question:</b> ${k.q}${tr(k.qid)}`;
    body.appendChild(q);
    if (!EV.done) body.appendChild(evChoices(k.options, k.answer, evSolved, 'Read the letter again. / Baca suratnya lagi.'));
  } else if (ev.type === 'laundry') {
    sub.innerHTML = 'The laundry guard wrote a list of missing clothes. One word is missing!' + tr('Penjaga ruang cuci menulis daftar pakaian yang hilang. Ada satu kata yang hilang!');
    const lines = EV.fill.slice();
    const target = `<li class="target">${k.line.replace('___', `<span class="blank">${EV.done ? k.answer : '_____'}</span>`)}${tr(k.id)}</li>`;
    const paper = document.createElement('div');
    paper.className = 'paper list';
    paper.innerHTML = `<div class="list-title">LAUNDRY ROOM &mdash; MISSING ITEMS</div>
      <ul><li>${lines[0]}</li>${target}<li>${lines[1]}</li><li>${lines[2]}</li></ul>
      <div class="hand sign">&mdash; Guard Miller</div>`;
    body.appendChild(paper);
    const q = document.createElement('div');
    q.className = 'ev-q';
    q.innerHTML = '<b>Which word is missing?</b>' + tr('Kata apa yang hilang?');
    body.appendChild(q);
    if (!EV.done) body.appendChild(evChoices(k.options, k.answer, () => { EV.done = true; renderEvidence(); evSolved(); }, k.exp));
  } else if (ev.type === 'scrap') {
    sub.innerHTML = 'You found a torn note! The words are mixed up. Put them in the right order.' + tr('Kamu menemukan sobekan catatan! Kata-katanya teracak. Susun dengan urutan yang benar.');
    const paper = document.createElement('div');
    paper.className = 'paper torn';
    if (EV.done) {
      paper.innerHTML = `<p class="hand">${k.text}</p>${tr(ev.phrase[1].replace(/<[^>]+>/g, ''))}`;
      body.appendChild(paper);
    } else {
      paper.innerHTML = '<div class="list-title">TORN NOTE</div>';
      const slots = document.createElement('div'); slots.className = 'q-answer scrap-words';
      const pool = document.createElement('div'); pool.className = 'q-words scrap-words';
      const check = document.createElement('button');
      check.className = 'btn primary q-check';
      check.textContent = IS_TOUCH ? 'Read the note' : 'Read the note (E)';
      const draw = () => {
        slots.innerHTML = ''; pool.innerHTML = '';
        if (!EV.picked.length) slots.innerHTML = '<span class="muted small">Tap the words in order / Ketuk kata sesuai urutan</span>';
        EV.picked.forEach((wi, i) => {
          const b = document.createElement('button');
          b.className = 'chip on'; b.textContent = k.words[wi];
          b.onclick = () => { EV.picked.splice(i, 1); Sound.click(); draw(); };
          slots.appendChild(b);
        });
        k.mixed.forEach((wi) => {
          const b = document.createElement('button');
          b.className = 'chip'; b.textContent = k.words[wi];
          b.disabled = EV.picked.includes(wi);
          b.onclick = () => { EV.picked.push(wi); Sound.blip(); draw(); };
          pool.appendChild(b);
        });
        check.disabled = EV.picked.length !== k.words.length;
      };
      check.onclick = () => {
        const said = EV.picked.map((wi) => k.words[wi]).join(' ');
        if (said === k.text) { Sound.right(); EV.done = true; renderEvidence(); evSolved(); }
        else { EV.picked = []; draw(); evWrong(`"${said}" is not right.`); }
      };
      EV.check = check;
      paper.append(slots, pool);
      body.append(paper, check);
      draw();
    }
  } else if (ev.type === 'cctv') {
    sub.innerHTML = 'The security camera saw the escapee last night.' + tr('Kamera keamanan merekam si buron semalam.');
    const screen = document.createElement('div');
    screen.className = 'cctv';
    const cv = document.createElement('canvas'); cv.width = 280; cv.height = 520;
    drawCctv(cv, stmts()[ev.clue].attr, stmts()[ev.clue].value);
    if (EV.step === 0) cv.classList.add('blur');
    screen.appendChild(cv);
    body.appendChild(screen);
    const q = document.createElement('div');
    q.className = 'ev-q';
    if (EV.step === 0) {
      q.innerHTML = `<b>The picture is not clear!</b> Answer to fix the camera:<br>${EV.q.q}${tr(EV.q.qid)}`;
      body.appendChild(q);
      body.appendChild(evChoices(EV.q.options, EV.q.answer, () => {
        EV.step = 1;
        setTimeout(() => { $('ev-feedback').className = ''; $('ev-feedback').innerHTML = ''; renderEvidence(); }, 500);
      }, EV.q.exp));
    } else {
      q.innerHTML = '<b>Now the picture is clear. What can you see?</b>' + tr('Sekarang gambarnya jelas. Apa yang kamu lihat?');
      body.appendChild(q);
      if (!EV.done) body.appendChild(evChoices(k.options, k.answer, evSolved, 'Look at the picture again. / Lihat gambarnya lagi.'));
    }
  } else {
    sub.innerHTML = 'The escapee\'s file is in a locked drawer. Unscramble the word to open it!' + tr('Arsip si buron ada di laci terkunci. Susun hurufnya untuk membukanya!');
    if (EV.step === 0) {
      const hint = document.createElement('div');
      hint.className = 'ev-q';
      hint.innerHTML = `<b>Hint:</b> the English word for "<b>${k.hint}</b>"` + tr(`Petunjuk: bahasa Inggris dari "${k.hint}"`);
      body.appendChild(hint);
      const slots = document.createElement('div'); slots.className = 'q-answer letters';
      const pool = document.createElement('div'); pool.className = 'q-words letters';
      const check = document.createElement('button');
      check.className = 'btn primary q-check';
      check.textContent = IS_TOUCH ? 'Open the drawer' : 'Open the drawer (E)';
      const draw = () => {
        slots.innerHTML = ''; pool.innerHTML = '';
        for (let i = 0; i < k.word.length; i++) {
          const b = document.createElement('button');
          const li = EV.picked[i];
          b.className = 'chip slot' + (li != null ? ' on' : '');
          b.textContent = li != null ? EV.letters[li] : '';
          b.onclick = () => { if (li == null) return; EV.picked.splice(i, 1); Sound.click(); draw(); };
          slots.appendChild(b);
        }
        EV.letters.forEach((ch, li) => {
          const b = document.createElement('button');
          b.className = 'chip';
          b.textContent = ch;
          b.disabled = EV.picked.includes(li);
          b.onclick = () => { if (EV.picked.length >= k.word.length) return; EV.picked.push(li); Sound.blip(); draw(); };
          pool.appendChild(b);
        });
        check.disabled = EV.picked.length !== k.word.length;
      };
      check.onclick = () => {
        const word = EV.picked.map((li) => EV.letters[li]).join('');
        if (word === k.word) {
          Sound.right(); Sound.door();
          EV.step = 1; renderEvidence(); evSolved();
        } else {
          EV.picked = []; draw();
          evWrong(`"${word}" is not right.`);
        }
      };
      EV.check = check;
      body.append(slots, pool, check);
      draw();
    } else {
      EV.check = null;
      const f = document.createElement('div');
      f.className = 'paper file';
      const row = (label, val) => `<div class="frow"><span>${label}</span><b>${val}</b></div>`;
      const hidden = '<i class="ink">&#9608;&#9608;&#9608;&#9608;&#9608;&#9608;</i>';
      f.innerHTML = `<div class="list-title">PRISONER FILE #${G.escapeeNo}</div>
        ${row('Name:', hidden)}
        ${row('Height:', k.field === 'Height' ? k.value : hidden)}
        ${row('Hair:', k.field === 'Hair' ? k.value : hidden)}
        ${row('Marks:', k.field === 'Marks' ? k.value : hidden)}
        <div class="muted small">Coffee spilled on the rest of the file.${tr('Kopi tumpah di bagian lain arsip.')}</div>`;
      body.appendChild(f);
    }
  }
  $('ev-translate').classList.toggle('on', G.translate);
  if (EV.done) showSolved();
}

/* ============================================================
   MEDIUM: KEYPAD DOOR + GENERATOR (use the evidence screen)
   ============================================================ */
function openMachine(kind, door) {
  setState('evidence');
  const lv = LEVELS[G.level];
  EV = { kind, done: false, typed: '', pulled: [], spoken: false };
  if (kind === 'keypad') {
    EV.door = door;
    EV.key = door.code;
    EV.listen = door.lvl === 3 && HAS_TTS && progress.sound;
  } else {
    EV.key = makeLeverTask(nth(lv.blackout, G.bo.done - 1) || 1);
  }
  $('ev-icon').innerHTML = kind === 'keypad' ? '&#128272;' : '&#9889;';
  $('ev-title').textContent = kind === 'keypad' ? 'LOCKED DOOR' : 'GENERATOR';
  $('ev-next').classList.add('hidden');
  $('ev-close').classList.remove('hidden');
  $('ev-feedback').className = ''; $('ev-feedback').innerHTML = '';
  renderEvidence();
  showScreen('screen-evidence');
  $('screen-evidence').scrollTop = 0;
  Sound.click();
  if (EV.listen) setTimeout(() => sayCode(), 350);
}
const openKeypad = (door) => openMachine('keypad', door);
const openGenerator = () => openMachine('generator');
function sayCode() { if (EV && EV.kind === 'keypad') speak(`The code is: ${EV.key.say}.`); }

function machineDone(msg) {
  EV.done = true;
  const fb = $('ev-feedback');
  fb.className = 'ok';
  fb.innerHTML = msg;
  $('ev-next').classList.remove('hidden');
  $('ev-close').classList.add('hidden');
}

function kpPress(k) {
  if (!EV || EV.kind !== 'keypad' || EV.done) return;
  if (k === 'C') EV.typed = '';
  else if (k === '<') EV.typed = EV.typed.slice(0, -1);
  else if (k === 'OK') {
    if (EV.typed.length < 4) return;
    if (EV.typed === EV.key.code) {
      Sound.right(); Sound.door();
      unlockDoor(EV.door);
      machineDone(`&#10004; <b>The door is open!</b> &ldquo;${EV.key.time ? EV.key.say : EV.key.words}&rdquo; = <b>${EV.key.code}</b>`);
      renderMachine();
      return;
    }
    const t = EV.typed;
    EV.typed = '';
    renderMachine();
    evWrong(`<b>${t}</b> is not the code. ${EV.listen ? 'Listen again.' : 'Read the note again.'}`);
    return;
  } else if (EV.typed.length < 4) EV.typed += k;
  Sound.beep();
  renderMachine();
}
function unlockDoor(d) {
  d.locked = false;
  MAP[d.ty] = MAP[d.ty].slice(0, d.tx) + 'D' + MAP[d.ty].slice(d.tx + 1);
  G.mapDirty = true;
  mapCv = renderMap(mapScale());
  bakeLights();
  if (mm.seen) { mm.seen[d.ty * COLS + d.tx] = 0; }
}

function pullLever(color) {
  if (!EV || EV.kind !== 'generator' || EV.done || EV.pulled.includes(color)) return;
  const want = EV.key.order[EV.pulled.length];
  if (color === want) {
    EV.pulled.push(color);
    Sound.lever();
    if (EV.pulled.length === EV.key.order.length) {
      G.power = true; G.bo.fixedAt = G.t;
      Sound.powerUp();
      machineDone('&#10004; <b>The generator is running. The lights are back on!</b>' + tr('Generator menyala. Lampu menyala lagi!'));
    }
  } else {
    EV.pulled = [];
    Sound.lever();
    evWrong('The generator stopped. Read the instructions again and start from the beginning.' + tr('Generator mati. Baca lagi instruksinya dan mulai dari awal.'));
  }
  renderMachine();
}

function renderMachine() {
  const body = $('ev-body'), sub = $('ev-sub'), k = EV.key;
  body.innerHTML = '';
  if (EV.kind === 'keypad') {
    sub.innerHTML = `The door to the <b>${EV.door.en}</b> is locked. Type the code to open it!` + tr(`Pintu ${EV.door.id} terkunci. Ketik kodenya untuk membukanya!`);
    const note = document.createElement('div');
    note.className = 'paper sticky';
    if (EV.listen) {
      note.innerHTML = `<div class="list-title">GUARD RADIO &#128251;</div>
        <p>The guard says the code on the radio. Listen carefully!${tr('Penjaga menyebutkan kode lewat radio. Dengarkan baik-baik!')}</p>`;
      const play = document.createElement('button');
      play.className = 'btn small q-play';
      play.innerHTML = '&#128266; Listen again';
      play.onclick = () => { Sound.click(); sayCode(); };
      note.appendChild(play);
      if (EV.done) note.insertAdjacentHTML('beforeend', `<div class="code-words">${EV.key.words}</div>`);
    } else {
      note.innerHTML = k.time
        ? `<div class="hand">Door code = the time (4 numbers)</div><div class="code-words small">${k.words}</div><div class="hand sign">&mdash; Guard Miller</div>`
        : `<div class="hand">Door code:</div><div class="code-words">${k.words}</div><div class="hand sign">&mdash; Guard Miller</div>`;
    }
    body.appendChild(note);
    const disp = document.createElement('div');
    disp.className = 'kp-display' + (EV.done ? ' open' : '');
    for (let i = 0; i < 4; i++) disp.insertAdjacentHTML('beforeend', `<span>${EV.typed[i] || (EV.done ? k.code[i] : '')}</span>`);
    body.appendChild(disp);
    if (!EV.done) {
      const grid = document.createElement('div');
      grid.className = 'kp-grid';
      for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK']) {
        const b = document.createElement('button');
        b.className = 'kp-key' + (key === 'OK' ? ' ok' : key === 'C' ? ' clr' : '');
        b.textContent = key;
        if (key === 'OK') { b.disabled = EV.typed.length < 4; EV.check = b; }
        b.onclick = () => kpPress(key);
        grid.appendChild(b);
      }
      body.appendChild(grid);
      const tip = document.createElement('div');
      tip.className = 'muted small kp-tip';
      tip.innerHTML = `&#128161; ${k.tip}` + tr(k.tipId);
      body.appendChild(tip);
    } else EV.check = null;
  } else {
    sub.innerHTML = 'The storm broke the power! Read the instructions and pull the levers in the right order.' + tr('Badai memutus listrik! Baca instruksinya dan tarik tuas dengan urutan yang benar.');
    const plate = document.createElement('div');
    plate.className = 'paper plate';
    plate.innerHTML = `<div class="list-title">GENERATOR &mdash; HOW TO RESTART</div><p>${k.en}</p>${tr(k.id)}`;
    body.appendChild(plate);
    const row = document.createElement('div');
    row.className = 'levers';
    Object.keys(LEVER_COLORS).forEach((c, i) => {
      const b = document.createElement('button');
      b.className = 'lever' + (EV.pulled.includes(c) ? ' pulled' : '');
      b.style.setProperty('--c', LEVER_COLORS[c][0]);
      b.setAttribute('aria-label', c + ' lever');
      b.innerHTML = IS_TOUCH ? '' : `<span class="n">${i + 1}</span>`;
      b.onclick = () => pullLever(c);
      row.appendChild(b);
    });
    body.appendChild(row);
    const prog = document.createElement('div');
    prog.className = 'lever-progress';
    prog.innerHTML = 'Levers: ' + k.order.map((_, i) => (i < EV.pulled.length ? '&#9679;' : '&#9675;')).join(' ');
    body.appendChild(prog);
    EV.check = null;
  }
  $('ev-translate').classList.toggle('on', G.translate);
}

// blinking keypad light and a broken generator on the map
function drawMachineMarkers() {
  for (const d of G.doors) {
    if (!d.locked) continue;
    const x = (d.tx + 0.85) * TILE, y = (d.ty + 0.35) * TILE;
    const k = 0.5 + 0.5 * Math.sin(G.t * 5);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = radial(ctx, x, y, 14, '255,60,40', 0.5 * k, 0.5);
    ctx.beginPath(); ctx.arc(x, y, 14, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  const g = MAPDEF.generator;
  if (g && !G.power) {
    const x = (g[0] + 1) * TILE, y = (g[1] + 0.2) * TILE;
    if (Math.random() < 0.35) {
      ctx.strokeStyle = `rgba(255,230,120,${0.6 + Math.random() * 0.4})`; ctx.lineWidth = 1.5;
      ctx.beginPath();
      let sx = x - 20 + Math.random() * 40, sy = y + 10 + Math.random() * 30;
      ctx.moveTo(sx, sy);
      for (let i = 0; i < 3; i++) { sx += -6 + Math.random() * 12; sy += -7 + Math.random() * 5; ctx.lineTo(sx, sy); }
      ctx.stroke();
    }
    const bob = Math.sin(G.t * 4) * 2;
    ctx.fillStyle = '#ff5a4a'; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y - 10 + bob, 8, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('!', x, y - 9.5 + bob);
  }
}

/* ============================================================
   MINIMAP (Medium): shows the places you have already seen
   ============================================================ */
const MM = 4;   // minimap pixels per tile
const mm = { cv: $('minimap'), ctx: $('minimap').getContext('2d'), seen: null, base: null, bctx: null, t: 0, big: false };
const MM_COL = { '#': '#7c8698', D: '#d9b878', X: '#ff8a3a', ',': '#2f5a34', '.': '#3d4552', '=': '#4d4839', _: '#4d3c2b', o: '#4d2c34', '-': '#4a5862' };
function resetMinimap() {
  mm.seen = new Uint8Array(COLS * ROWS);
  mm.rooms = new Set();
  mm.base = makeCanvas(COLS * MM, ROWS * MM); mm.bctx = mm.base.getContext('2d');
  mm.cv.width = COLS * MM; mm.cv.height = ROWS * MM;
  mm.t = 0;
  toggleMinimap(false);
}
function toggleMinimap(force) {
  mm.big = force === undefined ? !mm.big : force;
  mm.cv.classList.toggle('big', mm.big);
  if (force === undefined) Sound.click();
}
mm.cv.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); Sound.init(); toggleMinimap(); });
function mmTile(x, y) {
  const t = MAP[y][x];
  mm.bctx.fillStyle = MM_COL[t] || (SOLID.has(t) ? '#262b35' : '#3d4552');
  mm.bctx.fillRect(x * MM, y * MM, MM, MM);
}
const mmSeen = (x, y) => mm.seen[Math.floor(y / TILE) * COLS + Math.floor(x / TILE)];
function updateMinimap(dt) {
  if (!MAPDEF.minimap) return;
  mm.t -= dt;
  if (mm.t > 0) return;
  mm.t = 0.12;
  const p = G.player, px = p.x / TILE, py = (p.y - 8) / TILE, R = 6;
  // entering a room shows the whole room
  const r = roomAt(p);
  if (r && !mm.rooms.has(r)) {
    mm.rooms.add(r);
    for (let y = Math.max(0, Math.floor(r.y0) - 1); y <= Math.min(ROWS - 1, Math.ceil(r.y1)); y++) {
      for (let x = Math.max(0, Math.floor(r.x0) - 1); x <= Math.min(COLS - 1, Math.ceil(r.x1)); x++) {
        if (!mm.seen[y * COLS + x]) { mm.seen[y * COLS + x] = 1; mmTile(x, y); }
      }
    }
  }
  for (let y = Math.max(0, Math.floor(py - R)); y <= Math.min(ROWS - 1, Math.ceil(py + R)); y++) {
    for (let x = Math.max(0, Math.floor(px - R)); x <= Math.min(COLS - 1, Math.ceil(px + R)); x++) {
      const i = y * COLS + x;
      if (mm.seen[i] || Math.hypot(x + 0.5 - px, y + 0.5 - py) > R) continue;
      mm.seen[i] = 1; mmTile(x, y);
    }
  }
  drawMinimap();
}
function drawMinimap() {
  const c = mm.ctx, w = mm.cv.width, h = mm.cv.height;
  c.clearRect(0, 0, w, h);
  c.fillStyle = 'rgba(6,9,15,0.9)'; c.fillRect(0, 0, w, h);
  c.drawImage(mm.base, 0, 0);
  const dot = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x / TILE * MM, y / TILE * MM, r, 0, TAU); c.fill(); };
  // your desk
  c.fillStyle = G.power ? '#f2b33d' : '#7a6a40';
  c.fillRect(DESK.x0 / TILE * MM, DESK.y0 / TILE * MM, (DESK.x1 - DESK.x0) / TILE * MM, MM);
  // broken generator
  const g = MAPDEF.generator;
  if (g && !G.power && Math.sin(G.t * 8) > -0.3) { c.fillStyle = '#ff3b30'; c.fillRect(g[0] * MM - 1, g[1] * MM - 1, 2 * MM + 2, 2 * MM + 2); }
  // locked doors
  for (const d of G.doors) if (d.locked && mm.seen[d.ty * COLS + d.tx]) { c.fillStyle = '#ff8a3a'; c.fillRect(d.tx * MM - 1, d.ty * MM - 1, MM + 2, MM + 2); }
  // walkers only show up when they are near you
  const radar = 10 * TILE;
  if (LEVELS[G.level].wander) { c.strokeStyle = 'rgba(120,200,255,0.25)'; c.lineWidth = 1; c.beginPath(); c.arc(G.player.x / TILE * MM, G.player.y / TILE * MM, radar / TILE * MM, 0, TAU); c.stroke(); }
  // evidence + prisoners you have seen
  for (const e of G.evidence) if (!e.solved && (!e.hidden || e.found) && mmSeen(e.x, e.y)) dot(e.x, e.y, 2.2, '#5ad1ff');
  for (const n of G.npcs) {
    if (n.fleeing) { if (Math.sin(G.t * 10) > -0.4) dot(n.x, n.y, 3, '#ff4a3a'); continue; }
    if (n.wander ? dist(n, G.player) > radar : !mmSeen(n.x, n.y)) continue;
    dot(n.x, n.y, 2.4, n.solved ? '#4cc46a' : n.talked && n.clue == null ? '#8a93a6' : '#f2b33d');
  }
  // you
  const p = G.player;
  c.strokeStyle = '#000'; c.lineWidth = 1.5;
  c.beginPath(); c.arc(p.x / TILE * MM, (p.y - 6) / TILE * MM, 3.2, 0, TAU); c.fillStyle = '#fff'; c.fill(); c.stroke();
}

/* ---------- evidence on the map ---------- */
function drawEvidenceSprite(e) {
  ctx.save();
  ctx.translate(e.x, e.y);
  switch (e.type) {
    case 'letter':
      ctx.rotate(-0.25);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-6, -7, 14, 11);
      ctx.fillStyle = '#f3ead2'; ctx.fillRect(-7, -9, 14, 11);
      ctx.fillStyle = 'rgba(60,60,110,0.6)';
      for (let i = 0; i < 3; i++) ctx.fillRect(-5, -7 + i * 3, 10 - i * 2, 0.9);
      break;
    case 'laundry':
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 0, 12, 3, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ec7a2c'; ctx.fillRect(-8, -16, 9, 6);
      ctx.fillStyle = '#e8e8e8'; ctx.fillRect(0, -15, 8, 5);
      ctx.fillStyle = '#8a6a3c'; rr(ctx, -11, -12, 22, 12, 3); ctx.fill();
      ctx.strokeStyle = '#6a4f2a'; ctx.lineWidth = 1;
      for (let i = -7; i <= 7; i += 4) { ctx.beginPath(); ctx.moveTo(i, -11); ctx.lineTo(i, -1); ctx.stroke(); }
      ctx.fillStyle = '#f3ead2'; ctx.save(); ctx.rotate(0.2); ctx.fillRect(4, -20, 8, 7); ctx.restore();
      break;
    case 'cctv':
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 0, 10, 3, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#2b2f38'; ctx.fillRect(-2, -10, 4, 10); ctx.fillRect(-7, -2, 14, 2);
      ctx.fillStyle = '#16191f'; rr(ctx, -12, -27, 24, 18, 2); ctx.fill();
      ctx.fillStyle = `rgba(70,230,120,${0.55 + 0.25 * Math.sin(G.t * 9)})`; ctx.fillRect(-10, -25, 20, 14);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; for (let i = 0; i < 4; i++) ctx.fillRect(-10, -24 + i * 4, 20, 1);
      break;
    case 'scrap':
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 0, 10, 2.5, 0, 0, TAU); ctx.fill();
      ctx.rotate(0.35);
      ctx.fillStyle = '#e8dfc6'; ctx.beginPath(); ctx.moveTo(-7, -8); ctx.lineTo(2, -9); ctx.lineTo(0, -5); ctx.lineTo(3, -1); ctx.lineTo(-6, 0); ctx.fill();
      ctx.rotate(-0.7);
      ctx.fillStyle = '#d9cfb2'; ctx.beginPath(); ctx.moveTo(1, -6); ctx.lineTo(9, -7); ctx.lineTo(8, 0); ctx.lineTo(2, 1); ctx.lineTo(4, -3); ctx.fill();
      ctx.fillStyle = 'rgba(40,50,100,0.6)'; ctx.fillRect(-5, -6, 5, 0.8); ctx.fillRect(3, -4, 4, 0.8);
      break;
    case 'archive':
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 0, 11, 3, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7d8591'; rr(ctx, -9, -28, 18, 28, 2); ctx.fill();
      ctx.fillStyle = '#5d6470';
      for (let i = 0; i < 3; i++) { ctx.fillRect(-7, -26 + i * 9, 14, 7); }
      ctx.fillStyle = '#d9c27a';
      for (let i = 0; i < 3; i++) ctx.fillRect(-2, -23 + i * 9, 4, 1.6);
      break;
  }
  ctx.restore();
}
function drawSparkle(e) {
  const bob = Math.sin(G.t * 2.5 + e.x) * 2;
  const y = e.y - (e.type === 'letter' ? 18 : 36) + bob;
  ctx.save();
  ctx.translate(e.x, y);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = radial(ctx, 0, 0, 18, '255,220,120', 0.45);
  ctx.beginPath(); ctx.arc(0, 0, 18, 0, TAU); ctx.fill();
  ctx.rotate(G.t * 1.5);
  const s = 6 + Math.sin(G.t * 5 + e.y) * 1.5;
  ctx.fillStyle = 'rgba(255,240,190,0.95)';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? s * 0.28 : s;
    const a = i * Math.PI / 4;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

/* ---------- clue list items (notebook, line-up, result) ---------- */
// full body with height chart for height clues, a face photo for everything else
function mugshot(npc, attr) {
  const cv = document.createElement('canvas');
  if (attr === 'height') {
    cv.width = 112; cv.height = 208; cv.className = 'mug';
    drawLineupCard(cv, npc.look, '', { uniform: 'prisoner', number: npc.number });
  } else {
    cv.width = 128; cv.height = 128; cv.className = 'mug face';
    drawPortrait(cv, npc.look, { uniform: 'prisoner', number: npc.number });
  }
  return cv;
}
function clueLi(i, extra = '') {
  const s = stmts()[i];
  const npc = G.npcs.find((n) => n.clue === i);
  const ev = npc ? null : G.evidence.find((e) => e.clue === i);
  const [en, id] = npc ? npc.phrase : ev.phrase;
  const li = document.createElement('li');
  li.dataset.idx = i;
  const srcName = npc ? npc.name : `${EVIDENCE_TYPES[ev.type].icon} ${EVIDENCE_TYPES[ev.type].en}`;
  const who = G.foundFrom[i] ? `<span class="who">&mdash; ${srcName}${npc && npc.rel && s.attr === 'height' ? ` &middot; ${HEIGHT_CM[npc.look.height]} cm` : ''}</span>` : '';
  li.innerHTML = `<span class="ic">${ATTR_ICON[s.attr]}</span><span class="txt">${en}${G.translate ? `<span class="tr">${id}</span>` : ''}${who}</span>${extra}`;
  if (npc && (npc.rel || G.cs.statements.some((x) => x.kind === 'lie'))) li.insertBefore(mugshot(npc, npc.rel ? s.attr : null), li.firstChild);
  if (npc && npc.rel) li.classList.add('rel');
  if (ev) li.classList.add('ev');
  return li;
}

/* ---------- notebook ---------- */
function renderNotebook() {
  const ul = $('notebook-list');
  ul.innerHTML = '';
  G.found.forEach((i) => ul.appendChild(clueLi(i)));
  for (let k = G.found.length; k < stmts().length; k++) {
    const li = document.createElement('li');
    li.className = 'missing';
    li.innerHTML = `<span class="ic">?</span><span>Unknown clue. Talk to prisoners or search for evidence.${G.translate ? '<span class="tr">Petunjuk belum diketahui. Bicara dengan napi atau cari barang bukti.</span>' : ''}</span>`;
    ul.appendChild(li);
  }
  $('nb-translate').classList.toggle('on', G.translate);
}
function openNotebook() {
  setState('notebook');
  renderNotebook();
  showScreen('screen-notebook');
  Sound.click();
}
function closeNotebook() { showScreen(null); setState('play'); Sound.click(); }
$('btn-notebook').onclick = () => { if (G.state === 'play') openNotebook(); };
$('nb-close').onclick = closeNotebook;
$('nb-translate').onclick = () => toggleTranslate();

/* ---------- confirm ---------- */
function openConfirm() {
  const n = G.found.length, t = stmts().length;
  if (n >= t) { openLineup(); return; }
  setState('confirm');
  $('confirm-text').innerHTML = `You have <b>${n} of ${t}</b> clues. With missing clues you may choose the wrong man.<br><i>Kamu baru punya ${n} dari ${t} petunjuk. Kamu bisa salah pilih.</i>`;
  showScreen('screen-confirm');
  Sound.click();
}
function closeConfirm() { showScreen(null); setState('play'); }
$('confirm-no').onclick = closeConfirm;
$('confirm-yes').onclick = () => openLineup();

/* ---------- line-up ---------- */
function openLineup() {
  setState('lineup');
  G.selected = null;
  Sound.door();
  const box = $('lineup-cards');
  box.innerHTML = '';
  G.cs.suspects.forEach((p, i) => {
    const card = document.createElement('div');
    card.className = 'card' + (G.crossed.has(i) ? ' crossed' : '');
    const cv = document.createElement('canvas');
    cv.width = 280; cv.height = 520;
    drawLineupCard(cv, p, String(i + 1));
    const num = document.createElement('div');
    num.className = 'num'; num.textContent = 'Suspect ' + (i + 1);
    const x = document.createElement('button');
    x.className = 'x'; x.innerHTML = '&#10005;'; x.title = 'Cross out / coret';
    x.onclick = (e) => {
      e.stopPropagation(); Sound.click();
      if (G.crossed.has(i)) G.crossed.delete(i); else G.crossed.add(i);
      card.classList.toggle('crossed', G.crossed.has(i));
      if (G.selected === i && G.crossed.has(i)) selectSuspect(null);
    };
    card.onclick = () => { Sound.click(); selectSuspect(i); };
    card.append(cv, num, x);
    box.appendChild(card);
  });
  renderLineupClues();
  selectSuspect(null);
  $('lu-back').classList.toggle('hidden', G.timeUp);
  showScreen('screen-lineup');
  $('screen-lineup').scrollTop = 0;
}
function selectSuspect(i) {
  G.selected = i;
  [...$('lineup-cards').children].forEach((c, k) => c.classList.toggle('selected', k === i));
  const b = $('lu-arrest');
  b.disabled = i == null;
  b.textContent = i == null ? 'Choose a suspect' : `Arrest suspect ${i + 1}!`;
}
function renderLineupClues() {
  const ul = $('lineup-clue-list');
  ul.innerHTML = '';
  const liar = LEVELS[G.level].liar;
  G.found.forEach((i) => {
    const li = clueLi(i, liar ? '<span class="lie-tag">LIE?</span>' : '');
    if (liar) {
      li.classList.add('clickable');
      li.classList.toggle('doubt', G.doubt.has(i));
      li.title = 'Click to mark as a lie / klik untuk tandai bohong';
      li.onclick = () => {
        Sound.click();
        if (G.doubt.has(i)) G.doubt.delete(i); else G.doubt.add(i);
        li.classList.toggle('doubt', G.doubt.has(i));
      };
    }
    ul.appendChild(li);
  });
  const missing = stmts().length - G.found.length;
  if (missing > 0) {
    const li = document.createElement('li');
    li.className = 'missing';
    li.innerHTML = `<span class="ic">?</span><span>${missing} clue${missing > 1 ? 's' : ''} not found${G.translate ? `<span class="tr">${missing} petunjuk belum ditemukan</span>` : ''}</span>`;
    ul.appendChild(li);
  }
  $('lu-translate').classList.toggle('on', G.translate);
  $('lu-liar-tip').classList.toggle('hidden', !liar);
}
$('lu-translate').onclick = () => toggleTranslate();
$('lu-back').onclick = () => { Sound.click(); showScreen(null); setState('play'); };
$('lu-arrest').onclick = () => { if (G.selected != null) finish(G.selected); };

/* ---------- result ---------- */
function finish(chosen) {
  setState('result');
  const lv = LEVELS[G.level];
  const correct = chosen === G.cs.culpritIndex;
  let stars = 0;
  if (correct) {
    const frac = G.timeLeft / lv.time;
    stars = frac >= 0.5 ? 3 : frac >= 0.25 ? 2 : 1;
    progress.stars[G.level] = Math.max(progress.stars[G.level] || 0, stars);
    save();
    Sound.win();
  } else Sound.lose();

  const title = $('res-title');
  title.className = correct ? 'win' : 'lose';
  title.textContent = correct ? 'GOT HIM! CASE CLOSED' : 'WRONG MAN!';
  $('res-stars').innerHTML = correct ? [0, 1, 2].map((k) => k < stars ? '&#9733;' : '<span class="off">&#9733;</span>').join('') : '';

  const ci = G.cs.culpritIndex;
  drawLineupCard($('res-canvas'), G.cs.culprit, String(ci + 1));
  $('res-cap').innerHTML = `The escapee: <b>Suspect ${ci + 1}</b><br>Prisoner #${G.escapeeNo}`;

  let text = correct
    ? `Great work, Warden! <b>Suspect ${ci + 1}</b> is Prisoner #${G.escapeeNo}. He is back in his cell now.<br><i>Kerja bagus! Dia sudah kembali ke selnya.</i>`
    : `Oh no! You arrested <b>Suspect ${chosen + 1}</b>, but he is innocent. The real escapee was <b>Suspect ${ci + 1}</b>.<br><i>Kamu menangkap orang yang salah. Napi yang asli adalah tersangka ${ci + 1}.</i>`;
  const liarNpc = G.npcs.find((n) => n.liar);
  if (liarNpc) text += `<br><br>&#129317; The liar was <b>${liarNpc.name}</b>!<br><i>Pembohongnya adalah ${liarNpc.name}!</i>`;
  text += `<br><br>English challenges: <b>${G.wrongAnswers}</b> wrong answer${G.wrongAnswers === 1 ? '' : 's'}.`;
  $('res-text').innerHTML = text;

  $('res-check-title').textContent = `Suspect ${chosen + 1} vs. the clues`;
  const ul = $('res-check');
  ul.innerHTML = '';
  const p = G.cs.suspects[chosen];
  stmts().forEach((s, i) => {
    const foundIt = G.found.includes(i);
    let li;
    if (s.kind === 'lie') {
      li = clueLi(i, '<span class="mark">&#129317;</span>');
      li.classList.add('lie');
      li.querySelector('.txt').insertAdjacentHTML('beforeend', '<span class="who"><b>LIE!</b> This clue was not true / petunjuk ini bohong</span>');
    } else {
      const ok = matchesClue(p, s);
      li = clueLi(i, `<span class="mark">${ok ? '&#10003;' : '&#10007;'}</span>`);
      li.classList.add(ok ? 'ok' : 'bad');
    }
    if (!foundIt) li.querySelector('.txt').insertAdjacentHTML('beforeend', '<span class="who">(you did not find this clue / petunjuk ini belum kamu temukan)</span>');
    ul.appendChild(li);
  });

  const lvNow = LEVELS[G.level], nxt = LEVELS[G.level + 1];
  const lastOfTier = !nxt || nxt.tier !== lvNow.tier;
  $('res-next').classList.toggle('hidden', !correct || !nxt);
  $('res-next').innerHTML = lastOfTier && nxt ? `Try ${TIERS[nxt.tier].en} &#9654;` : 'Next day &#9654;';
  if (correct && lastOfTier) {
    const nDays = LEVELS.filter((l) => l.tier === lvNow.tier).length;
    $('res-text').insertAdjacentHTML('beforeend', `<br><br><b>You finished all ${nDays} ${TIERS[lvNow.tier].en} days!</b>` +
      (nxt ? ` Now try the <b>${TIERS[nxt.tier].en}</b> level: a bigger prison!` : ' You are the best warden in town.'));
  }
  $('hud').classList.add('hidden');
  showScreen('screen-result');
}
$('res-menu').onclick = () => { Sound.click(); renderTitle(); };
$('res-retry').onclick = () => { Sound.click(); startLevel(G.level); };
$('res-next').onclick = () => { Sound.click(); startLevel(G.level + 1); };

/* ============================================================
   LIGHTING
   ============================================================ */
// ray-cast a visibility polygon (walls and shelves block light)
function castPoly(x, y, r, a0, a1, rays) {
  const pts = [];
  for (let i = 0; i <= rays; i++) {
    const a = a0 + (a1 - a0) * i / rays;
    const dx = Math.cos(a), dy = Math.sin(a);
    let d = 0, hit = false;
    while (d < r) {
      d += 4;
      if (OPAQUE.has(tileAt(Math.floor((x + dx * d) / TILE), Math.floor((y + dy * d) / TILE)))) { hit = true; break; }
    }
    if (hit) d = Math.min(r, d + 12);   // light the wall face a little
    pts.push(x + dx * d, y + dy * d);
  }
  return pts;
}
function tracePoly(c, pts, cx, cy) {
  c.beginPath();
  if (cx != null) c.moveTo(cx, cy); else c.moveTo(pts[0], pts[1]);
  for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath();
}
function radial(c, x, y, r, rgb, a, mid = 0.6) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(0.45, `rgba(${rgb},${a * mid})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  return g;
}

let LIGHT_SRC = [], SHAFTS = [];
let holesCv, colorCv, vignetteCv, grainCv;
function buildLightSources() {
  LIGHT_SRC = LIGHTS.map((L) => ({ ...L, x: L.tx * TILE, y: L.ty * TILE, rgb: L.c.join(',') }));
  SHAFTS = WINDOWS.map((wx) => {
    const x0 = wx * TILE + 8, x1 = wx * TILE + 24, y0 = 30, len = 92, sk = 30;
    return [x0, y0, x1, y0, x1 + sk, y0 + len, x0 + sk, y0 + len];
  });
}

function bakeLights() {
  holesCv = makeCanvas(W, H); colorCv = makeCanvas(W, H);
  const h = holesCv.getContext('2d'), c = colorCv.getContext('2d');
  for (const L of LIGHT_SRC) {
    L.poly = castPoly(L.x, L.y, L.r, 0, TAU, 260);
    if (L.flicker) continue;
    h.fillStyle = radial(h, L.x, L.y, L.r, '0,0,0', L.a); tracePoly(h, L.poly); h.fill();
    c.fillStyle = radial(c, L.x, L.y, L.r, L.rgb, 0.2, 0.45); tracePoly(c, L.poly); c.fill();
  }
  // moonlight shafts through the cell windows
  for (const s of SHAFTS) {
    const g = h.createLinearGradient(0, s[1], 0, s[5]);
    g.addColorStop(0, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    h.fillStyle = g; tracePoly(h, s); h.fill();
    const g2 = c.createLinearGradient(0, s[1], 0, s[5]);
    g2.addColorStop(0, 'rgba(120,150,255,0.16)'); g2.addColorStop(1, 'rgba(120,150,255,0)');
    c.fillStyle = g2; tracePoly(c, s); c.fill();
  }
  // cloudy moonlight over the yard
  h.fillStyle = 'rgba(0,0,0,0.2)';
  h.fillRect(YARD.x0 * TILE, YARD.y0 * TILE, (YARD.x1 - YARD.x0) * TILE, (YARD.y1 - YARD.y0) * TILE);

}
function makeGrain() {
  // film grain
  grainCv = makeCanvas(192, 192);
  const gc = grainCv.getContext('2d');
  const img = gc.createImageData(192, 192);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = n; img.data[i + 3] = 255;
  }
  gc.putImageData(img, 0, 0);
}
makeGrain();
const grainPattern = ctx.createPattern(grainCv, 'repeat');

// screen-sized vignette, rebuilt when the screen changes size
function buildVignette() {
  const w = Math.max(1, Math.round(VW)), h = Math.max(1, Math.round(VH));
  vignetteCv = makeCanvas(w, h);
  const v = vignetteCv.getContext('2d');
  const r = Math.hypot(w, h) / 2;
  const vg = v.createRadialGradient(w / 2, h / 2, r * 0.45, w / 2, h / 2, r);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.65)');
  v.fillStyle = vg; v.fillRect(0, 0, w, h);
}

function flickerLevel(t) {
  const s = Math.sin(t * 13) + Math.sin(t * 31.7) * 0.6 + Math.sin(t * 2.3) * 0.8;
  if (s > 1.2) return 0.15;           // drops out
  return 0.85 + Math.sin(t * 50) * 0.05;
}
function searchPos(k) {
  const ph = k * 2.3;
  return {
    x: (YARD.x0 + 0.8 + (Math.sin(G.t * 0.45 + ph) + 1) / 2 * (YARD.x1 - YARD.x0 - 2)) * TILE,
    y: (YARD.y0 + 0.8 + (Math.sin(G.t * 0.31 + 1 + ph * 1.3) + 1) / 2 * (YARD.y1 - YARD.y0 - 1.8)) * TILE,
  };
}
// the part of the world that is on screen (lighting only works there)
function viewRect() {
  const x = Math.max(0, Math.floor(cam.x) - 2), y = Math.max(0, Math.floor(cam.y) - 2);
  return { x, y, w: Math.min(W - x, Math.ceil(VW / ZOOM) + 4), h: Math.min(H - y, Math.ceil(VH / ZOOM) + 4) };
}

function renderLighting() {
  const flash = Math.min(1, G.flash);
  const on = G.power;
  const sps = on ? Array.from({ length: MAPDEF.searchlights || 1 }, (_, k) => searchPos(k)) : [];
  const fl = LIGHT_SRC.find((L) => L.flicker);
  const flk = on ? flickerLevel(G.t) : 0;
  const v = viewRect();
  if (v.w <= 0 || v.h <= 0) return;
  const inView = (L, r) => L.x + r > v.x && L.x - r < v.x + v.w && L.y + r > v.y && L.y - r < v.y + v.h;
  const pulse = 0.7 + 0.3 * Math.sin(G.t * 3);
  const [bxT, byT] = MAPDEF.beacon;
  const bx = bxT * TILE, by = byT * TILE;

  lctx.save();
  lctx.beginPath(); lctx.rect(v.x, v.y, v.w, v.h); lctx.clip();
  lctx.globalCompositeOperation = 'source-over';
  lctx.clearRect(v.x, v.y, v.w, v.h);
  lctx.fillStyle = `rgba(2,5,16,${(on ? 0.88 : 0.95) * (1 - flash * 0.75)})`;
  lctx.fillRect(v.x, v.y, v.w, v.h);
  lctx.globalCompositeOperation = 'destination-out';
  if (on) {
    lctx.drawImage(holesCv, v.x, v.y, v.w, v.h, v.x, v.y, v.w, v.h);
    // flickering corridor lamp
    if (fl) { lctx.fillStyle = radial(lctx, fl.x, fl.y, fl.r, '0,0,0', fl.a * flk); tracePoly(lctx, fl.poly); lctx.fill(); }
    // searchlight spots (outdoors, no walls)
    for (const sp of sps) {
      lctx.fillStyle = radial(lctx, sp.x, sp.y, 72, '0,0,0', 0.95, 0.9);
      lctx.beginPath(); lctx.arc(sp.x, sp.y, 72, 0, TAU); lctx.fill();
    }
  } else {
    // power cut: only weak red emergency lamps
    for (const L of LIGHT_SRC) {
      if (L.fixture || !inView(L, 70)) continue;
      lctx.fillStyle = radial(lctx, L.x, L.y, 70, '0,0,0', 0.42 * pulse); tracePoly(lctx, L.poly); lctx.fill();
    }
  }

  let cone = null, glow = null, beacon = null;
  const p = G.player;
  if (p && G.state !== 'title') {
    const px = p.x, py = p.y - 12;
    glow = castPoly(px, py, 70, 0, TAU, 72);
    lctx.fillStyle = radial(lctx, px, py, 70, '0,0,0', 0.6); tracePoly(lctx, glow); lctx.fill();
    cone = castPoly(px, py, 240, p.ang - 0.5, p.ang + 0.5, 70);
    lctx.fillStyle = radial(lctx, px, py, 240, '0,0,0', 0.98, 0.75); tracePoly(lctx, cone, px, py); lctx.fill();
  }
  if (G.alarmT > 0 && inView({ x: bx, y: by }, 230)) {
    const ba = G.t * 5;
    beacon = castPoly(bx, by, 220, ba - 0.38, ba + 0.38, 40);
    const k = Math.min(1, G.alarmT / 1.5);
    lctx.fillStyle = radial(lctx, bx, by, 220, '0,0,0', 0.55 * k); tracePoly(lctx, beacon, bx, by); lctx.fill();
  }
  lctx.restore();
  ctx.drawImage(lightCv, v.x, v.y, v.w, v.h, v.x, v.y, v.w, v.h);

  // coloured light (additive)
  ctx.globalCompositeOperation = 'lighter';
  if (on) {
    ctx.drawImage(colorCv, v.x, v.y, v.w, v.h, v.x, v.y, v.w, v.h);
    if (fl) { ctx.fillStyle = radial(ctx, fl.x, fl.y, fl.r, fl.rgb, 0.2 * flk, 0.45); tracePoly(ctx, fl.poly); ctx.fill(); }
    const tx = (YARD.x1 - 0.85) * TILE, ty = 0.8 * TILE;
    for (const sp of sps) {
      ctx.fillStyle = radial(ctx, sp.x, sp.y, 72, '215,230,255', 0.2, 0.7);
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 72, 0, TAU); ctx.fill();
      // beam from the tower
      const ang = Math.atan2(sp.y - ty, sp.x - tx);
      const nx = -Math.sin(ang) * 60, ny = Math.cos(ang) * 60;
      const bg = ctx.createLinearGradient(tx, ty, sp.x, sp.y);
      bg.addColorStop(0, 'rgba(200,220,255,0.16)'); bg.addColorStop(1, 'rgba(200,220,255,0.03)');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.moveTo(tx - 3, ty); ctx.lineTo(sp.x + nx, sp.y + ny); ctx.lineTo(sp.x - nx, sp.y - ny); ctx.lineTo(tx + 3, ty); ctx.fill();
    }
  } else {
    for (const L of LIGHT_SRC) {
      if (L.fixture || !inView(L, 70)) continue;
      ctx.fillStyle = radial(ctx, L.x, L.y, 70, '255,40,30', 0.2 * pulse, 0.5); tracePoly(ctx, L.poly); ctx.fill();
    }
  }
  if (cone) {
    ctx.fillStyle = radial(ctx, p.x, p.y - 12, 240, '255,225,170', 0.13, 0.6); tracePoly(ctx, cone, p.x, p.y - 12); ctx.fill();
  }
  if (beacon) {
    const k = Math.min(1, G.alarmT / 1.5);
    ctx.fillStyle = radial(ctx, bx, by, 220, '255,40,30', 0.5 * k, 0.6);
    tracePoly(ctx, beacon, bx, by); ctx.fill();
  }
  // lamp fixtures
  for (const L of LIGHT_SRC) {
    if (!inView(L, 20)) continue;
    if (!on) {
      if (L.fixture) continue;
      ctx.fillStyle = `rgba(255,60,40,${0.8 * pulse})`;
      ctx.beginPath(); ctx.arc(L.x, L.y, 2, 0, TAU); ctx.fill();
      continue;
    }
    const lit = L.flicker ? flk : 1;
    const r = L.fixture === 'flood' ? 18 : 11;
    ctx.fillStyle = radial(ctx, L.x, L.y, r, L.rgb, 0.55 * lit, 0.4);
    ctx.beginPath(); ctx.arc(L.x, L.y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = `rgba(255,255,240,${0.85 * lit})`;
    ctx.beginPath(); ctx.arc(L.x, L.y, 1.8, 0, TAU); ctx.fill();
  }
  if (beacon) {
    ctx.fillStyle = 'rgba(255,60,40,0.9)';
    ctx.beginPath(); ctx.arc(bx, by, 3, 0, TAU); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}

/* ---------- weather & particles ---------- */
let RAIN = [], MOTES = [], FOG = [];
const SPLASH = [];
function initWeather() {
  const yw = YARD.x1 - YARD.x0, yh = YARD.y1 - YARD.y0;
  RAIN = []; SPLASH.length = 0;
  const n = Math.round(170 * Math.min(2.6, (yw * yh) / 96));
  for (let i = 0; i < n; i++) RAIN.push(newDrop(true));
  MOTES = [];
  SHAFTS.forEach((sh, k) => { for (let i = 0; i < 7; i++) MOTES.push({ k, u: Math.random(), v: Math.random(), ph: Math.random() * TAU }); });
  FOG = Array.from({ length: Math.max(4, Math.round(yw / 3)) }, (_, i) => ({
    x: (YARD.x0 + i * 3) * TILE, y: (YARD.y0 + 1 + (i % 3) * (yh - 2) / 2) * TILE, r: 90 + (i % 4) * 15, sp: 6 + (i % 4) * 3 }));
}
function newDrop(anyY) {
  return {
    x: (YARD.x0 - 1.5 + Math.random() * (YARD.x1 - YARD.x0 + 1.5)) * TILE,
    y: anyY ? Math.random() * YARD.y1 * TILE : -20 - Math.random() * 60,
    ground: (YARD.y0 + 0.3 + Math.random() * (YARD.y1 - YARD.y0 - 0.3)) * TILE,
    sp: 520 + Math.random() * 220, len: 9 + Math.random() * 8,
  };
}

/* ---------- load a map: rebuild everything that depends on it ---------- */
function applyMap() {
  COLS = MAP[0].length; ROWS = MAP.length; W = COLS * TILE; H = ROWS * TILE;
  const d = MAPDEF.desk;
  DESK = { x0: d.x * TILE, x1: (d.x + d.w) * TILE, y0: d.y * TILE, y1: (d.y + 1) * TILE };
  ROOMS = MAPDEF.rooms; roomNow = null;
  lightCv = makeCanvas(W, H); lctx = lightCv.getContext('2d');
  mapCv = renderMap(mapScale());
  buildLightSources(); bakeLights(); initWeather(); resetMinimap();
  document.body.classList.toggle('has-mm', !!MAPDEF.minimap);
}

function updateWeather(dt) {
  for (const d of RAIN) {
    d.y += d.sp * dt; d.x += d.sp * 0.15 * dt;
    if (d.y >= d.ground) {
      if (d.x > YARD.x0 * TILE && d.x < YARD.x1 * TILE && !SOLID.has(tileAt(Math.floor(d.x / TILE), Math.floor(d.y / TILE)))) SPLASH.push({ x: d.x, y: d.y, t: 0 });
      Object.assign(d, newDrop(false));
    }
  }
  for (let i = SPLASH.length - 1; i >= 0; i--) { SPLASH[i].t += dt; if (SPLASH[i].t > 0.28) SPLASH.splice(i, 1); }
  for (const f of FOG) { f.x += f.sp * dt; if (f.x > YARD.x1 * TILE + f.r) f.x = YARD.x0 * TILE - f.r; }
  for (const m of MOTES) { m.v += dt * 0.04; if (m.v > 1) m.v = 0; }

  // storm
  const st = G.storm;
  st.next -= dt;
  if (st.next <= 0) {
    G.flash = 1;
    st.second = 0.12 + Math.random() * 0.15;
    st.next = 9 + Math.random() * 15;
    const near = Math.random() < 0.5;
    setTimeout(() => Sound.thunder(near), (near ? 250 : 900) + Math.random() * 700);
  }
  if (st.second > 0) { st.second -= dt; if (st.second <= 0) G.flash = 0.8; }
  G.flash = Math.max(0, G.flash - dt * 3.2);
}

function renderWeather() {
  // fog drifting in the yard
  ctx.save();
  ctx.beginPath(); ctx.rect(YARD.x0 * TILE, 0, (YARD.x1 - YARD.x0) * TILE, YARD.y1 * TILE); ctx.clip();
  for (const f of FOG) {
    ctx.fillStyle = radial(ctx, f.x, f.y, f.r, '180,195,225', 0.07, 0.6);
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill();
  }
  // rain
  const ra = 0.28 + G.flash * 0.5;
  ctx.strokeStyle = `rgba(175,200,240,${ra})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const d of RAIN) { ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - d.len * 0.15, d.y - d.len); }
  ctx.stroke();
  ctx.strokeStyle = `rgba(185,210,245,${0.35 + G.flash * 0.4})`;
  for (const s of SPLASH) {
    const k = s.t / 0.28;
    ctx.globalAlpha = 1 - k;
    ctx.beginPath(); ctx.ellipse(s.x, s.y, 1 + k * 5, 0.5 + k * 1.6, 0, 0, TAU); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // dust motes in the moonlight
  ctx.fillStyle = 'rgba(200,215,255,0.45)';
  for (const m of MOTES) {
    const s = SHAFTS[m.k];
    const x = s[0] + (s[2] - s[0]) * m.u + (s[6] - s[0]) * m.v + Math.sin(G.t + m.ph) * 2;
    const y = s[1] + (s[5] - s[1]) * m.v;
    ctx.globalAlpha = Math.sin(m.v * Math.PI) * 0.8;
    ctx.fillRect(x, y, 1.4, 1.4);
  }
  ctx.globalAlpha = 1;

  // lightning flash
  if (G.flash > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(170,190,255,${G.flash * 0.16})`;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = `rgba(210,225,255,${G.flash * 0.22})`;
    ctx.fillRect(YARD.x0 * TILE, 0, (YARD.x1 - YARD.x0) * TILE, YARD.y1 * TILE);
    ctx.globalCompositeOperation = 'source-over';
  }
}

// screen-space effects (drawn with screenTransform)
function renderPost() {
  if (vignetteCv) ctx.drawImage(vignetteCv, 0, 0, VW, VH);
  if (!IS_TOUCH) {   // film grain is too costly for phones
    ctx.save();
    ctx.globalAlpha = 0.045;
    ctx.globalCompositeOperation = 'overlay';
    ctx.translate(-rand(192), -rand(192));
    ctx.fillStyle = grainPattern;
    ctx.fillRect(0, 0, VW + 192, VH + 192);
    ctx.restore();
  }
  if (G.state !== 'title' && G.alarmT > 0) {
    ctx.fillStyle = `rgba(255,20,20,${0.1 * Math.abs(Math.sin(G.t * 5)) * Math.min(1, G.alarmT / 1.5)})`;
    ctx.fillRect(0, 0, VW, VH);
  }
  if (G.state === 'play' && G.timeLeft < 20) {
    const k = 0.5 + 0.5 * Math.sin(G.t * 6);
    const r = Math.hypot(VW, VH) / 2;
    const g = ctx.createRadialGradient(VW / 2, VH / 2, r * 0.5, VW / 2, VH / 2, r);
    g.addColorStop(0, 'rgba(180,0,0,0)'); g.addColorStop(1, `rgba(180,0,0,${0.3 * k})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);
  }
}

// arrow at the screen edge: to the generator during a power cut, to the desk once all clues are found
function renderDeskArrow() {
  if (G.state !== 'play') return;
  let wx, wy, label, col;
  if (!G.power && MAPDEF.generator) {
    wx = (MAPDEF.generator[0] + 1) * TILE; wy = (MAPDEF.generator[1] + 1) * TILE; label = 'POWER'; col = '#ff5a4a';
  } else if (G.found.length >= stmts().length) {
    wx = (DESK.x0 + DESK.x1) / 2; wy = DESK.y0 + TILE / 2; label = 'DESK'; col = '#f2b33d';
  } else return;
  const dx = (wx - cam.x) * ZOOM, dy = (wy - cam.y) * ZOOM;
  const m = 44;
  if (dx > m && dx < VW - m && dy > m && dy < VH - m) return;   // target is on screen
  const cx = VW / 2, cy = VH / 2;
  const a = Math.atan2(dy - cy, dx - cx);
  const k = Math.min((VW / 2 - m) / Math.abs(Math.cos(a) || 1e-6), (VH / 2 - m) / Math.abs(Math.sin(a) || 1e-6));
  const x = cx + Math.cos(a) * k, y = cy + Math.sin(a) * k;
  const pulse = 1 + Math.sin(G.t * 6) * 0.08;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(10,14,22,0.85)'; ctx.strokeStyle = col; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 22 * pulse, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.rotate(a);
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(2, -8); ctx.lineTo(2, 8); ctx.fill();
  ctx.rotate(-a);
  ctx.font = 'bold 10px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 33);
  ctx.restore();
}

/* ============================================================
   UPDATE
   ============================================================ */
function angleLerp(a, b, k) {
  let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + d * k;
}
const FACE_ANG = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };

function update(dt) {
  G.t += dt;
  updateCamera(dt, false);
  if (G.alarmT > 0 && G.state === 'play') G.alarmT -= dt;
  updateWeather(dt);

  if (G.state === 'play') {
    const p = G.player;
    let vx = (G.keys.right ? 1 : 0) - (G.keys.left ? 1 : 0);
    let vy = (G.keys.down ? 1 : 0) - (G.keys.up ? 1 : 0);
    let speed = 1;
    const jm = Math.hypot(joy.x, joy.y);
    if (joy.id !== null && jm > 0.18) {
      vx = joy.x; vy = joy.y; speed = Math.min(1, jm * 1.25);
      $('touch-hint').classList.add('hidden');
    }
    p.moving = !!(vx || vy);
    if (p.moving) {
      const len = Math.hypot(vx, vy); vx /= len; vy /= len;
      const sp = 135 * speed * dt;
      if (canMove(p, p.x + vx * sp, p.y)) p.x += vx * sp;
      if (canMove(p, p.x, p.y + vy * sp)) p.y += vy * sp;
      p.facing = Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 'right' : 'left') : (vy > 0 ? 'down' : 'up');
      p.walk += dt * 12;
      G.timeLeft -= dt;
      G.stepT -= dt;
      if (G.stepT <= 0) { Sound.step(inYard(p)); G.stepT = 0.29; }
      if (G.timeLeft < 20) { G.beatT -= dt; if (G.beatT <= 0) { Sound.heartbeat(); G.beatT = 0.85; } }
      p.ang = angleLerp(p.ang, Math.atan2(vy, vx), Math.min(1, dt * 10));
    } else {
      p.walk = 0;
      p.ang = angleLerp(p.ang, FACE_ANG[p.facing], Math.min(1, dt * 8));
    }
    Sound.setRain(inYard(p));
    if (G.timeLeft <= 0) {
      G.timeLeft = 0; G.timeUp = true;
      updateHud();
      toast("Time's up! The sun is rising. Choose now!", 3000, true);
      openLineup();
      return;
    }
    updateHud();

    // random ambient sounds
    G.ambT -= dt;
    if (G.ambT <= 0) {
      G.ambT = 3 + Math.random() * 6;
      pick([() => Sound.drip(), () => Sound.drip(), () => Sound.clank(), () => Sound.door(), () => Sound.buzz()])();
    }

    checkPowerCut();
    findHidden();
    updateMinimap(dt);

    // room banner
    const rm = roomAt(p);
    if (rm && rm !== roomNow) { roomNow = rm; showRoom(rm); }

    // prompt + touch action button
    const n = nearestNpc();
    const pr = $('prompt'), btn = $('touch-a');
    const key = IS_TOUCH ? '' : '<kbd>E</kbd> ';
    const ev = n ? null : nearestEvidence();
    if (n) {
      pr.innerHTML = `${key}Talk to ${n.name}`; pr.classList.remove('hidden');
      btn.textContent = 'TALK'; btn.classList.remove('dim');
    } else if (ev) {
      pr.innerHTML = `${key}${EVIDENCE_TYPES[ev.type].icon} ${EVIDENCE_TYPES[ev.type].verb}`; pr.classList.remove('hidden');
      btn.textContent = 'LOOK'; btn.classList.remove('dim');
    } else if (nearDoor()) {
      pr.innerHTML = `${key}&#128272; Enter the door code`; pr.classList.remove('hidden');
      btn.textContent = 'CODE'; btn.classList.remove('dim');
    } else if (nearGenerator()) {
      pr.innerHTML = `${key}&#9889; Fix the generator`; pr.classList.remove('hidden');
      btn.textContent = 'FIX'; btn.classList.remove('dim');
    } else if (nearDesk()) {
      pr.innerHTML = G.power ? `${key}Open the line-up (${G.found.length}/${stmts().length} clues)` : '&#9889; No power! Fix the generator first.';
      pr.classList.remove('hidden');
      btn.textContent = 'DESK'; btn.classList.remove('dim');
    } else {
      pr.classList.add('hidden');
      btn.textContent = 'E'; btn.classList.add('dim');
    }
  } else {
    $('prompt').classList.add('hidden');
  }

  // NPCs wander
  if (G.state === 'play' || G.state === 'briefing') {
    for (const n of G.npcs) {
      if (n.fleeing) { updateRunner(n, dt); continue; }
      const near = G.player && dist(n, G.player) < 70;
      if (near) {
        n.moving = false; n.walk = 0;
        const dx = G.player.x - n.x, dy = G.player.y - n.y;
        n.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
        continue;
      }
      if (n.wait > 0) { n.wait -= dt; n.moving = false; n.walk = 0; continue; }
      if (n.path) { followPath(n, dt); continue; }
      const dx = n.tx - n.x, dy = n.ty - n.y, d = Math.hypot(dx, dy);
      if (d < 2) {
        n.wait = 1 + Math.random() * 3;
        // walkers sometimes go to another room
        if (n.wander && G.state === 'play' && Math.random() < 0.45) {
          n.path = findPath(n, pick(SPAWNS));
          if (n.path) { n.wait = 0.4; continue; }
        }
        const a = Math.random() * TAU, r = Math.random() * 40;
        n.tx = n.home.x + Math.cos(a) * r; n.ty = n.home.y + Math.sin(a) * r;
        if (!tileFree(n.tx, n.ty)) { n.tx = n.home.x; n.ty = n.home.y; }
        continue;
      }
      const sp = 32 * dt;
      const mx = (dx / d) * Math.min(sp, d), my = (dy / d) * Math.min(sp, d);
      let moved = false;
      if (canMove(n, n.x + mx, n.y)) { n.x += mx; moved = true; }
      if (canMove(n, n.x, n.y + my)) { n.y += my; moved = true; }
      if (!moved) { n.tx = n.home.x; n.ty = n.home.y; n.wait = 1; }
      n.moving = moved;
      n.walk += dt * 9;
      n.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    }
  }

  // typewriter
  if (G.state === 'dialogue' && G.dlg && G.dlg.typing) {
    const d = G.dlg;
    const before = Math.floor(d.chars);
    d.chars += dt * 48;
    const now = Math.min(d.spans.length, Math.floor(d.chars));
    for (let i = before; i < now; i++) d.spans[i].classList.add('on');
    if (now > before && now % 3 === 0) Sound.blip();
    if (now >= d.spans.length) d.typing = false;
  }
}

// shortest walk on the tile grid (breadth-first search); returns a list of points
function findPath(n, [gx, gy]) {
  const sx = Math.floor(n.x / TILE), sy = Math.floor((n.y - 4) / TILE);
  if (sx === gx && sy === gy) return null;
  const prev = new Int32Array(COLS * ROWS).fill(-1);
  const start = sy * COLS + sx, goal = gy * COLS + gx;
  prev[start] = start;
  const q = [start];
  for (let qi = 0; qi < q.length; qi++) {
    const cur = q[qi];
    if (cur === goal) break;
    const cx = cur % COLS, cy = (cur - cx) / COLS;
    for (const [ddx, ddy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + ddx, ny = cy + ddy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const ni = ny * COLS + nx;
      if (prev[ni] !== -1 || SOLID.has(MAP[ny][nx])) continue;
      prev[ni] = cur; q.push(ni);
    }
  }
  if (prev[goal] === -1) return null;
  const pts = [];
  for (let c = goal; c !== start; c = prev[c]) pts.push([(c % COLS + 0.5) * TILE, (Math.floor(c / COLS) + 0.75) * TILE]);
  pts.push([(sx + 0.5) * TILE, (sy + 0.75) * TILE]);
  return pts.reverse();
}
function startFlee(n) {
  const p = G.player;
  // run to a far place
  const far = SPAWNS.map((s) => ({ s, d: Math.hypot(s[0] * TILE - p.x, s[1] * TILE - p.y) })).sort((a, b) => b.d - a.d).slice(0, 10);
  for (const { s } of shuffle(far)) {
    const path = findPath(n, s);
    if (path && path.length > 12) { n.path = path; break; }
  }
  if (!n.path) { n.fled = true; return; }
  n.fleeing = true; n.wait = 0;
  Sound.run();
  toast(`${n.name} is running away! Catch him!`, 2600, true);
}
function updateRunner(n, dt) {
  if (G.state === 'play' && dist(n, G.player) < 30) {   // caught!
    n.fleeing = false; n.fled = true; n.path = null;
    n.intro = pick(CAUGHT_LINES);
    n.home = { x: n.x, y: n.y }; n.tx = n.x; n.ty = n.y; n.wait = 2; n.moving = false; n.walk = 0;
    Sound.right();
    toast(`You caught ${n.name}! Now talk to him.`, 2400);
    return;
  }
  if (G.state !== 'play') { n.moving = false; return; }
  if (n.path) followPath(n, dt, 112);
  if (!n.path) {   // he reached his hiding place and gives up
    n.fleeing = false; n.fled = true;
    n.intro = pick(CAUGHT_LINES);
    n.wait = 2;
  }
}
// HARD: torn notes appear when you are very close, or when your flashlight points at them
function lineOfSight(x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0), steps = Math.ceil(d / 8);
  for (let i = 1; i < steps; i++) {
    const x = x0 + (x1 - x0) * i / steps, y = y0 + (y1 - y0) * i / steps;
    if (OPAQUE.has(tileAt(Math.floor(x / TILE), Math.floor(y / TILE)))) return false;
  }
  return true;
}
function findHidden() {
  const p = G.player, px = p.x, py = p.y - 12;
  for (const e of G.evidence) {
    if (!e.hidden || e.found) continue;
    const d = Math.hypot(e.x - px, e.y - py);
    if (d > 4.3 * TILE) continue;
    let seen = d < 1.9 * TILE;
    if (!seen) {
      const a = Math.atan2(e.y - py, e.x - px);
      const diff = Math.abs(((a - p.ang + Math.PI) % TAU + TAU) % TAU - Math.PI);
      seen = diff < 0.42 && lineOfSight(px, py, e.x, e.y);
    }
    if (seen) {
      e.found = true;
      Sound.glint();
      toast('\u{1F526} You found a hidden note!', 2200);
    }
  }
}
function followPath(n, dt, speed = 46) {
  const [wx, wy] = n.path[0];
  const dx = wx - n.x, dy = wy - n.y, d = Math.hypot(dx, dy);
  if (d < 1.5) {
    n.x = wx; n.y = wy; n.path.shift();
    if (!n.path.length) {   // arrived: stay here for a while
      n.path = null; n.home = { x: wx, y: wy }; n.tx = wx; n.ty = wy;
      n.wait = 5 + Math.random() * 7; n.moving = false; n.walk = 0;
    }
    return;
  }
  const sp = speed * dt;
  n.x += (dx / d) * Math.min(sp, d); n.y += (dy / d) * Math.min(sp, d);
  n.moving = true; n.walk += dt * (speed > 60 ? 16 : 10);
  n.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
}

/* ============================================================
   RENDER
   ============================================================ */
function drawBubble(n) {
  const hf = HEIGHT_F[n.look.height] || 1;
  const s = 1.05;
  const y = n.y - (18 * hf + 15) * s - 9;
  const bob = Math.sin(G.t * 3 + n.x) * 1.5;
  ctx.save();
  ctx.translate(n.x, y + bob);
  const col = n.fleeing ? '255,80,60' : n.solved ? '76,196,106' : n.talked && n.clue == null ? '150,160,180' : '242,179,61';
  ctx.fillStyle = radial(ctx, 0, 0, 16, col, 0.35);
  ctx.beginPath(); ctx.arc(0, 0, 16, 0, TAU); ctx.fill();
  ctx.fillStyle = `rgba(${col},0.95)`;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-3, 5); ctx.lineTo(0, 10); ctx.lineTo(3, 5); ctx.fill();
  ctx.fillStyle = '#1a1205'; ctx.font = 'bold 10px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(n.fleeing ? '!' : n.solved ? '✓' : n.talked && n.clue == null ? '…' : '?', 0, 0.5);
  ctx.restore();
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#05070c';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  worldTransform();
  ctx.drawImage(mapCv, 0, 0, W, H);
  const showPeople = G.player && G.state !== 'title';
  if (showPeople) {
    for (const e of G.evidence) if (!e.hidden || e.found) drawEvidenceSprite(e);
    const ents = [...G.npcs.map((n) => ({ n, y: n.y })), { p: G.player, y: G.player.y }].sort((a, b) => a.y - b.y);
    for (const e of ents) {
      if (e.n) drawPerson(ctx, e.n.x, e.n.y, 1.05, e.n.look, { facing: e.n.facing, walk: e.n.moving ? e.n.walk : 0, uniform: 'prisoner', number: e.n.number });
      else drawPerson(ctx, e.p.x, e.p.y, 1.1, e.p.look, { facing: e.p.facing, walk: e.p.moving ? e.p.walk : 0, uniform: 'warden' });
    }
  }
  renderLighting();
  renderWeather();
  screenTransform();
  renderPost();
  worldTransform();
  if (showPeople) {
    for (const e of G.evidence) if (!e.solved && (!e.hidden || e.found)) drawSparkle(e);
    for (const n of G.npcs) drawBubble(n);
    drawMachineMarkers();
    if (G.state === 'play' || G.state === 'confirm') {
      const ready = G.found.length >= stmts().length && G.power;
      const bx = (DESK.x0 + DESK.x1) / 2, by = DESK.y0 - 0.4 * TILE + Math.sin(G.t * 4) * 2;
      ctx.fillStyle = ready ? 'rgba(242,179,61,0.95)' : 'rgba(255,255,255,0.4)';
      ctx.beginPath(); ctx.moveTo(bx - 7, by - 8); ctx.lineTo(bx + 7, by - 8); ctx.lineTo(bx, by); ctx.fill();
    }
  }
  screenTransform();
  renderDeskArrow();
}

/* ---------- loop ---------- */
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}
applyMap();
renderTitle();
resize();
requestAnimationFrame(frame);
