'use strict';
/* ============================================================
   DRAWING: people (map sprites + big portraits) and the prison map
   ============================================================ */

const HAIR_COLORS = { black: '#1d1a1a', brown: '#5b3a20', blond: '#e2bd62', red: '#b9461d', gray: '#a8a8ac' };
const TOP_COLORS = { red: '#cf3138', blue: '#2f62cc', green: '#2c9a4c', yellow: '#ecc531', purple: '#7d48bd', white: '#eeeeee', orange: '#ec7a2c', navy: '#22355d' };
const PANTS_COLORS = { jeans: '#3d5f95', black: '#24242a', brown: '#6d4a2c', orange: '#d9692a', navy: '#1c2946' };
const HEIGHT_F = { short: 0.8, medium: 1, tall: 1.2 };

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) + amt, g = ((n >> 8) & 255) + amt, b = (n & 255) + amt;
  r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b));
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

/**
 * Draw a person standing with feet at (x, y).
 * p: { height, hair, facial, glasses, hat, top, pants, mark, skin }
 * o: { facing: 'down'|'up'|'left'|'right', walk: phase, uniform: 'prisoner'|'warden', number }
 */
function drawPerson(ctx, x, y, s, p, o = {}) {
  const hf = HEIGHT_F[p.height] || 1;
  const legH = 9 * hf, torsoH = 9 * hf;
  const facing = o.facing || 'down';
  const back = facing === 'up';
  const look = facing === 'left' ? -0.8 : facing === 'right' ? 0.8 : 0;
  const topC = TOP_COLORS[o.uniform === 'prisoner' ? 'orange' : o.uniform === 'warden' ? 'navy' : p.top];
  const pantsC = PANTS_COLORS[o.uniform === 'prisoner' ? 'orange' : o.uniform === 'warden' ? 'navy' : p.pants];
  const hairC = HAIR_COLORS[p.hair] || '#4a3020';
  const skin = p.skin || SKINS[1];
  const ink = 'rgba(20,14,10,0.55)';
  const sw = Math.sin(o.walk || 0);
  const bob = o.walk ? Math.abs(Math.cos(o.walk)) * 0.6 : 0;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';

  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(0, 0, 7.5, 2.2, 0, 0, Math.PI * 2); ctx.fill();

  ctx.translate(0, -bob);

  // legs
  const lA = sw * 1.4, lB = -sw * 1.4;
  ctx.fillStyle = pantsC;
  rr(ctx, -4.6, -legH, 4.1, legH - 1 + lA * 0.3, 1); ctx.fill();
  rr(ctx, 0.5, -legH, 4.1, legH - 1 + lB * 0.3, 1); ctx.fill();
  if (p.pants === 'jeans' && !o.uniform) { // seams
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 0.35;
    ctx.beginPath(); ctx.moveTo(-2.5, -legH + 1); ctx.lineTo(-2.5, -1.5); ctx.moveTo(2.5, -legH + 1); ctx.lineTo(2.5, -1.5); ctx.stroke();
  }
  // shoes
  ctx.fillStyle = '#1a1612';
  rr(ctx, -5.2, -1.6 + lA * 0.3, 4.8, 1.8, 0.8); ctx.fill();
  rr(ctx, 0.4, -1.6 + lB * 0.3, 4.8, 1.8, 0.8); ctx.fill();

  // torso
  const tY = -legH - torsoH;
  ctx.fillStyle = topC;
  rr(ctx, -6, tY, 12, torsoH + 1.2, 2.2); ctx.fill();
  ctx.strokeStyle = ink; ctx.lineWidth = 0.45; ctx.stroke();
  // collar
  ctx.fillStyle = shade(topC, -35);
  ctx.beginPath(); ctx.moveTo(-2.2, tY); ctx.lineTo(0, tY + 2); ctx.lineTo(2.2, tY); ctx.closePath(); ctx.fill();
  if (o.uniform === 'prisoner') {
    ctx.fillStyle = '#fff'; rr(ctx, 1, tY + 2.8, 3.6, 2, 0.4); ctx.fill();
    ctx.fillStyle = '#222'; ctx.font = 'bold 1.6px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(o.number || '00', 2.8, tY + 4.4);
  }
  if (o.uniform === 'warden') {
    ctx.fillStyle = '#f2c94c'; ctx.beginPath(); ctx.arc(-3, tY + 3.4, 1.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111'; ctx.fillRect(-6, tY + torsoH - 1.2, 12, 1.4);
  }

  // arms
  const armSw = sw * 1.2;
  for (const side of [-1, 1]) {
    const ax = side < 0 ? -8.6 : 5.6;
    const ay = tY + 0.6 + (side < 0 ? armSw : -armSw) * 0.4;
    ctx.fillStyle = topC; rr(ctx, ax, ay, 3, 4, 1.2); ctx.fill();
    ctx.fillStyle = skin; rr(ctx, ax + 0.2, ay + 3.6, 2.6, torsoH - 3.2, 1.2); ctx.fill();
    if (side > 0 && p.mark === 'tattoo' && !back) {
      ctx.strokeStyle = '#1f3f7a'; ctx.lineWidth = 0.55;
      ctx.beginPath();
      const ty0 = ay + 4.3;
      ctx.moveTo(ax + 0.6, ty0); ctx.quadraticCurveTo(ax + 2.6, ty0 + 0.9, ax + 1.2, ty0 + 1.8);
      ctx.quadraticCurveTo(ax + 0.2, ty0 + 2.6, ax + 2.2, ty0 + 3.4);
      ctx.stroke();
      ctx.fillStyle = '#1f3f7a'; ctx.beginPath(); ctx.arc(ax + 0.7, ty0, 0.45, 0, Math.PI * 2); ctx.fill();
    }
  }

  // neck + head
  ctx.fillStyle = shade(skin, -20); ctx.fillRect(-1.6, tY - 1.6, 3.2, 2);
  const hY = tY - 11;
  // ears
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(-5.1, hY + 5.8, 1.4, 0, Math.PI * 2); ctx.arc(5.1, hY + 5.8, 1.4, 0, Math.PI * 2); ctx.fill();
  rr(ctx, -5, hY, 10, 11, 4.2); ctx.fill();
  ctx.strokeStyle = ink; ctx.lineWidth = 0.4; ctx.stroke();
  if (p.mark === 'earring' && !o.uniform) {
    ctx.fillStyle = '#ffd34a'; ctx.strokeStyle = '#a07a10'; ctx.lineWidth = 0.25;
    ctx.beginPath(); ctx.arc(back ? -5.3 : 5.3, hY + 7.4, 0.75, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  const hatOn = p.hat && p.hat !== 'none';
  const bald = p.hair === 'bald';

  if (back) {
    // back of head
    if (!bald) { ctx.fillStyle = hairC; rr(ctx, -5.3, hY - 0.6, 10.6, 9.5, 4); ctx.fill(); }
    else { ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.ellipse(-1.5, hY + 2.5, 2, 1.2, 0, 0, Math.PI * 2); ctx.fill(); }
  } else {
    // face
    const ex = look;
    ctx.fillStyle = '#1b1410';
    ctx.beginPath(); ctx.arc(-2.1 + ex, hY + 5.6, 0.75, 0, Math.PI * 2); ctx.arc(2.1 + ex, hY + 5.6, 0.75, 0, Math.PI * 2); ctx.fill();
    // brows
    ctx.fillStyle = bald ? shade(skin, -60) : shade(hairC, -10);
    ctx.fillRect(-3.1 + ex, hY + 3.9, 2.1, 0.55); ctx.fillRect(1.0 + ex, hY + 3.9, 2.1, 0.55);
    // nose & mouth
    ctx.fillStyle = shade(skin, -28); ctx.fillRect(-0.45 + ex, hY + 6.2, 0.9, 1.5);
    ctx.fillStyle = '#7a3a30'; rr(ctx, -1.5 + ex, hY + 8.6, 3, 0.65, 0.3); ctx.fill();
    // cheeks
    ctx.fillStyle = 'rgba(220,90,80,0.18)';
    ctx.beginPath(); ctx.arc(-3.2, hY + 7.4, 1, 0, Math.PI * 2); ctx.arc(3.2, hY + 7.4, 1, 0, Math.PI * 2); ctx.fill();

    if (p.mark === 'scar' && !o.uniform) {
      ctx.strokeStyle = '#9e3a33'; ctx.lineWidth = 0.45;
      ctx.beginPath(); ctx.moveTo(2.4, hY + 3.6); ctx.lineTo(3.9, hY + 8.4); ctx.stroke();
      ctx.lineWidth = 0.3; ctx.beginPath();
      for (let i = 0; i < 3; i++) { const t = 0.25 + i * 0.25; const sx = 2.4 + 1.5 * t, sy = hY + 3.6 + 4.8 * t; ctx.moveTo(sx - 0.7, sy + 0.15); ctx.lineTo(sx + 0.7, sy - 0.15); }
      ctx.stroke();
    }

    const fhC = bald ? '#4a3220' : hairC;
    if (p.facial === 'beard') {
      ctx.fillStyle = fhC;
      ctx.beginPath();
      ctx.moveTo(-5, hY + 6.2);
      ctx.lineTo(-4.6, hY + 9.5);
      ctx.quadraticCurveTo(0, hY + 14, 4.6, hY + 9.5);
      ctx.lineTo(5, hY + 6.2);
      ctx.lineTo(3.6, hY + 7.6);
      ctx.quadraticCurveTo(0, hY + 9.9, -3.6, hY + 7.6);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7a3a30'; rr(ctx, -1.4 + ex, hY + 8.7, 2.8, 0.6, 0.3); ctx.fill();
    } else if (p.facial === 'mustache') {
      ctx.fillStyle = fhC;
      ctx.beginPath();
      ctx.moveTo(-2.9 + ex, hY + 8.5); ctx.quadraticCurveTo(0 + ex, hY + 6.9, 2.9 + ex, hY + 8.5);
      ctx.quadraticCurveTo(0 + ex, hY + 7.9, -2.9 + ex, hY + 8.5); ctx.fill();
      rr(ctx, -2.4 + ex, hY + 7.5, 4.8, 1, 0.5); ctx.fill();
    }

    if (p.glasses === 'yes') {
      ctx.strokeStyle = '#151515'; ctx.lineWidth = 0.5;
      ctx.fillStyle = 'rgba(190,225,255,0.25)';
      rr(ctx, -3.9 + ex, hY + 4.5, 3.1, 2.4, 0.6); ctx.fill(); ctx.stroke();
      rr(ctx, 0.8 + ex, hY + 4.5, 3.1, 2.4, 0.6); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-0.8 + ex, hY + 5.3); ctx.lineTo(0.8 + ex, hY + 5.3);
      ctx.moveTo(-3.9 + ex, hY + 5.2); ctx.lineTo(-5, hY + 4.9); ctx.moveTo(3.9 + ex, hY + 5.2); ctx.lineTo(5, hY + 4.9); ctx.stroke();
    }

    // hair (front)
    if (!bald) {
      ctx.fillStyle = hairC;
      if (!hatOn) {
        rr(ctx, -5.4, hY - 0.9, 10.8, 4.4, 3.8); ctx.fill();
        ctx.fillRect(-5.4, hY + 1.2, 1.4, 3.6); ctx.fillRect(4, hY + 1.2, 1.4, 3.6);
        // fringe
        ctx.beginPath(); ctx.moveTo(-4, hY + 3); ctx.lineTo(-2.4, hY + 4.1); ctx.lineTo(-1, hY + 3);
        ctx.lineTo(0.8, hY + 3.9); ctx.lineTo(2.4, hY + 3); ctx.lineTo(4, hY + 3.6); ctx.lineTo(4, hY + 2); ctx.lineTo(-4, hY + 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.14)'; rr(ctx, -3, hY - 0.2, 4, 1, 0.5); ctx.fill();
      } else {
        // hair visible under the hat (sides), so the colour can still be seen
        ctx.fillRect(-5.7, hY + 2.3, 2, 4.4); ctx.fillRect(3.7, hY + 2.3, 2, 4.4);
      }
    } else if (!hatOn) {
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath(); ctx.ellipse(-1.6, hY + 1.6, 1.8, 0.9, -0.3, 0, Math.PI * 2); ctx.fill();
    }
  }

  // hats (drawn front & back)
  if (o.uniform === 'warden') {
    ctx.fillStyle = '#1b2a4a'; rr(ctx, -5.8, hY - 2.4, 11.6, 4.8, [3, 3, 0.5, 0.5]); ctx.fill();
    ctx.fillStyle = '#0e1628'; if (!back) { ctx.beginPath(); ctx.ellipse(0, hY + 2.6, 6.2, 1.3, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#f2c94c'; if (!back) { ctx.beginPath(); ctx.arc(0, hY + 0.2, 1, 0, Math.PI * 2); ctx.fill(); }
  } else if (p.hat === 'cap') {
    ctx.fillStyle = '#39445e';
    rr(ctx, -5.6, hY - 1.7, 11.2, 5, [4.5, 4.5, 0.5, 0.5]); ctx.fill();
    ctx.fillStyle = '#e8e8e8'; ctx.beginPath(); ctx.arc(0, hY - 1.5, 0.6, 0, Math.PI * 2); ctx.fill();
    if (!back) { ctx.fillStyle = '#2a3348'; ctx.beginPath(); ctx.ellipse(0.4 + look, hY + 3.2, 6.4, 1.3, 0, 0, Math.PI * 2); ctx.fill(); }
  } else if (p.hat === 'beanie') {
    ctx.fillStyle = '#8c3b2c';
    rr(ctx, -5.7, hY - 2.6, 11.4, 6.2, [5, 5, 0.6, 0.6]); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 0.4; ctx.beginPath();
    for (let i = -4; i <= 4; i += 2) { ctx.moveTo(i, hY - 1.6); ctx.lineTo(i, hY + 2); }
    ctx.stroke();
    ctx.fillStyle = '#6e2c20'; rr(ctx, -5.9, hY + 2, 11.8, 2, 0.8); ctx.fill();
    ctx.fillStyle = '#e9e1d2'; ctx.beginPath(); ctx.arc(0, hY - 2.9, 1.6, 0, Math.PI * 2); ctx.fill();
  }

  ctx.restore();
}

/* ---------- map pre-render ---------- */
const TILE = 32;
const FLOOR_OF = { b: '.', B: '.', T: '=', W: 'o', N: ',', H: ',', L: '-', M: '-', G: '.' };
const FLOORS = '.,=_o-';

function hashN(x, y, k = 0) {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// scale > 1 renders a sharper map for zoomed-in cameras
function renderMap(scale = 1) {
  const cols = MAP[0].length, rows = MAP.length;
  const cv = document.createElement('canvas');
  cv.width = cols * TILE * scale; cv.height = rows * TILE * scale;
  const c = cv.getContext('2d');
  c.scale(scale, scale);
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows) ? '#' : MAP[y][x];

  function floorChar(x, y) {
    const t = at(x, y);
    if (FLOORS.includes(t)) return t;
    if (FLOOR_OF[t]) return FLOOR_OF[t];
    // doors, shelves, counters, crates...: use the floor next to them
    const order = t === 'D' || t === 'X' ? [[0, 1], [0, -1], [1, 0], [-1, 0]] : [[0, 1], [-1, 0], [1, 0], [0, -1]];
    for (const [dx, dy] of order) {
      const n = at(x + dx, y + dy);
      if (FLOORS.includes(n)) return n;
    }
    for (const [dx, dy] of [[0, 2], [-2, 0], [2, 0], [0, -2]]) {
      const n = at(x + dx, y + dy);
      if (FLOORS.includes(n)) return n;
    }
    return '.';
  }

  function drawFloor(f, x, y) {
    const px = x * TILE, py = y * TILE;
    switch (f) {
      case '.': {
        c.fillStyle = '#6a6f78'; c.fillRect(px, py, TILE, TILE);
        c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(px, py + TILE - 1, TILE, 1); c.fillRect(px + TILE - 1, py, 1, TILE);
        for (let i = 0; i < 4; i++) { c.fillStyle = 'rgba(0,0,0,0.08)'; c.fillRect(px + hashN(x, y, i) * 30, py + hashN(y, x, i) * 30, 2, 2); }
        break;
      }
      case ',': {
        c.fillStyle = (x + y) % 2 ? '#3e6b39' : '#41703b'; c.fillRect(px, py, TILE, TILE);
        for (let i = 0; i < 7; i++) {
          c.fillStyle = hashN(x, y, i + 9) > 0.5 ? '#518a47' : '#335c30';
          c.fillRect(px + hashN(x, y, i) * 30, py + hashN(y, x, i + 3) * 29, 1.5, 3);
        }
        break;
      }
      case '=': {
        c.fillStyle = (x + y) % 2 ? '#c4bca9' : '#aaa290'; c.fillRect(px, py, TILE, TILE);
        break;
      }
      case '_': {
        c.fillStyle = '#7a5532'; c.fillRect(px, py, TILE, TILE);
        c.fillStyle = 'rgba(0,0,0,0.18)';
        for (let i = 0; i < 4; i++) c.fillRect(px, py + i * 8 + 7, TILE, 1);
        c.fillRect(px + ((y * 13) % 32), py, 1, TILE);
        break;
      }
      case '-': {
        c.fillStyle = (x + y) % 2 ? '#b9c4cc' : '#aab6bf'; c.fillRect(px, py, TILE, TILE);
        c.fillStyle = 'rgba(40,60,80,0.18)'; c.fillRect(px, py + TILE - 1, TILE, 1); c.fillRect(px + TILE - 1, py, 1, TILE);
        c.fillRect(px, py + 15, TILE, 1); c.fillRect(px + 15, py, 1, TILE);
        break;
      }
      case 'o': {
        c.fillStyle = '#5a2e36'; c.fillRect(px, py, TILE, TILE);
        c.fillStyle = 'rgba(255,220,180,0.07)';
        if ((x + y) % 2) c.fillRect(px + 12, py + 12, 8, 8);
        break;
      }
    }
  }

  const gens = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const t = at(x, y), px = x * TILE, py = y * TILE;
    if (t === '#') continue;
    drawFloor(floorChar(x, y), x, y);
    switch (t) {
      case 'X': {   // locked steel door with a keypad
        const horiz = at(x, y - 1) === '#' || at(x, y + 1) === '#';
        c.fillStyle = '#4a5260'; c.fillRect(px + (horiz ? 4 : 0), py + (horiz ? 0 : 4), horiz ? 24 : TILE, horiz ? TILE : 24);
        c.fillStyle = '#2b313b';
        if (horiz) { c.fillRect(px + 4, py, 2, TILE); c.fillRect(px + 26, py, 2, TILE); } else { c.fillRect(px, py + 4, TILE, 2); c.fillRect(px, py + 26, TILE, 2); }
        c.fillStyle = '#d8a13a'; for (let i = 0; i < 4; i++) c.fillRect(px + (horiz ? 7 : 3 + i * 7), py + (horiz ? 3 + i * 7 : 7), horiz ? 18 : 4, horiz ? 4 : 18);
        c.fillStyle = '#1a1d22'; c.fillRect(px + 22, py + 9, 9, 13);
        c.fillStyle = '#ff4a3a'; c.fillRect(px + 25, py + 11, 3, 2);
        c.fillStyle = '#9aa3b0'; for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) c.fillRect(px + 23.5 + j * 3.5, py + 14.5 + i * 2.4, 2, 1.6);
        break;
      }
      case 'L':   // washing machine
        c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(px + 2, py + 26, 28, 5);
        c.fillStyle = '#e8ecef'; c.fillRect(px + 2, py + 1, 28, 27);
        c.fillStyle = '#c9cfd4'; c.fillRect(px + 2, py + 1, 28, 6);
        c.fillStyle = '#5a6470'; c.fillRect(px + 22, py + 3, 5, 2);
        c.fillStyle = '#7d8892'; c.beginPath(); c.arc(px + 16, py + 17, 8.5, 0, Math.PI * 2); c.fill();
        c.fillStyle = hashN(x, y) > 0.5 ? '#3f6fa8' : '#5a86b8'; c.beginPath(); c.arc(px + 16, py + 17, 6.5, 0, Math.PI * 2); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(px + 12, py + 13, 3, 2);
        break;
      case 'M':   // hospital bed
        c.fillStyle = '#9aa4ae'; c.fillRect(px + 3, py + 2, 26, 29);
        c.fillStyle = '#f4f6f8'; c.fillRect(px + 5, py + 3, 22, 7);
        c.fillStyle = '#7fc7c0'; c.fillRect(px + 5, py + 11, 22, 18);
        c.fillStyle = '#a3dbd5'; c.fillRect(px + 5, py + 11, 22, 3);
        c.fillStyle = '#d84a4a'; c.fillRect(px + 14, py + 18, 4, 9); c.fillRect(px + 11.5, py + 20.5, 9, 4);
        break;
      case 'G':   // generator: drawn after the floor pass
        if (at(x - 1, y) !== 'G' && at(x, y - 1) !== 'G') gens.push([px, py]);
        break;
      case 'C':   // wooden crate
        c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(px + 2, py + 25, 29, 6);
        c.fillStyle = '#8a6438'; c.fillRect(px + 2, py + 2, 28, 26);
        c.fillStyle = '#a57b48'; c.fillRect(px + 2, py + 2, 28, 4);
        c.strokeStyle = '#5e4222'; c.lineWidth = 2; c.strokeRect(px + 3, py + 3, 26, 24);
        c.beginPath(); c.moveTo(px + 4, py + 4); c.lineTo(px + 28, py + 26); c.stroke();
        break;
      case 'D':
        c.fillStyle = 'rgba(0,0,0,0.25)';
        if (at(x - 1, y) === '#' || at(x + 1, y) === '#' || at(x - 1, y) === 'D' || at(x + 1, y) === 'D') { c.fillRect(px, py + 2, TILE, 3); c.fillRect(px, py + TILE - 5, TILE, 3); }
        else { c.fillRect(px + 2, py, 3, TILE); c.fillRect(px + TILE - 5, py, 3, TILE); }
        break;
      case 'B':
        c.fillStyle = '#2b2f36'; c.fillRect(px, py + 22, TILE, 4);
        c.fillStyle = '#3b4049';
        for (let i = 2; i < TILE; i += 6) { c.fillRect(px + i, py - 14, 3, 40); }
        c.fillStyle = 'rgba(255,255,255,0.25)';
        for (let i = 2; i < TILE; i += 6) { c.fillRect(px + i, py - 14, 1, 40); }
        c.fillStyle = '#2b2f36'; c.fillRect(px, py - 14, TILE, 3);
        break;
      case 'b':
        c.fillStyle = '#4d535e'; c.fillRect(px + 3, py + 2, 26, 29);
        c.fillStyle = '#c9ccd4'; c.fillRect(px + 5, py + 3, 22, 7);
        c.fillStyle = '#5d6f8f'; c.fillRect(px + 5, py + 11, 22, 18);
        c.fillStyle = '#6f82a3'; c.fillRect(px + 5, py + 11, 22, 3);
        break;
      case 'T':
        c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(px, py + 22, TILE, 6);
        c.fillStyle = '#8b6a45'; c.fillRect(px - 1, py + 6, TILE + 2, 18);
        c.fillStyle = '#a5815a'; c.fillRect(px - 1, py + 6, TILE + 2, 3);
        c.fillStyle = '#d7d9de'; c.fillRect(px + 9, py + 11, 14, 9);
        c.fillStyle = '#c9a24a'; c.fillRect(px + 12, py + 13, 4, 4);
        c.fillStyle = '#7fa65a'; c.fillRect(px + 17, py + 13, 4, 4);
        break;
      case 'K':
        c.fillStyle = '#8d97a3'; c.fillRect(px, py + 2, TILE, 28);
        c.fillStyle = '#b6bfca'; c.fillRect(px, py + 2, TILE, 5);
        c.fillStyle = '#5b636e'; c.beginPath(); c.arc(px + 16, py + 17, 7, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#c2884d'; c.beginPath(); c.arc(px + 16, py + 17, 5, 0, Math.PI * 2); c.fill();
        break;
      case 'S': {
        c.fillStyle = '#3e2a1a'; c.fillRect(px + 1, py, 30, 30);
        const cols2 = ['#b6382f', '#2f6eb6', '#e0b73c', '#3d9a52', '#8a4cb5', '#d8d0c0'];
        for (let r = 0; r < 3; r++) {
          c.fillStyle = '#2a1c10'; c.fillRect(px + 1, py + r * 10 + 8, 30, 2);
          for (let i = 0; i < 6; i++) {
            c.fillStyle = cols2[Math.floor(hashN(x * 7 + i, y * 3 + r) * cols2.length)];
            c.fillRect(px + 3 + i * 4.5, py + r * 10 + 1 + hashN(i, r, x) * 2, 3.5, 7);
          }
        }
        break;
      }
      case 'W':
        c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(px, py + 24, TILE, 6);
        c.fillStyle = '#6b4526'; c.fillRect(px - 1, py + 4, TILE + 2, 22);
        c.fillStyle = '#87593a'; c.fillRect(px - 1, py + 4, TILE + 2, 4);
        if (at(x - 1, y) !== 'W') { c.fillStyle = '#f1efe6'; c.fillRect(px + 8, py + 11, 12, 9); c.fillStyle = '#9aa'; c.fillRect(px + 10, py + 13, 8, 1); c.fillRect(px + 10, py + 16, 6, 1); }
        else if (at(x + 1, y) === 'W') {
          c.fillStyle = '#222'; c.fillRect(px + 7, py + 6, 18, 12); c.fillStyle = '#3ad16b'; c.fillRect(px + 9, py + 8, 14, 8);
          c.fillStyle = '#222'; c.fillRect(px + 14, py + 18, 4, 4);
        } else { c.fillStyle = '#c0392b'; c.fillRect(px + 9, py + 12, 12, 7); c.fillStyle = '#222'; c.fillRect(px + 10, py + 10, 10, 3); }
        break;
      case 'N':
        c.fillStyle = '#6b4a2c'; c.fillRect(px, py + 10, TILE, 12);
        c.fillStyle = '#8a643d'; c.fillRect(px, py + 10, TILE, 3);
        c.fillStyle = '#3a2a1a'; c.fillRect(px + 3, py + 22, 3, 6); c.fillRect(px + 26, py + 22, 3, 6);
        break;
      case 'H':
        c.fillStyle = '#555'; c.fillRect(px + 14, py + 6, 4, 26);
        c.fillStyle = '#eee'; c.fillRect(px + 4, py - 8, 24, 16);
        c.strokeStyle = '#d84a2a'; c.lineWidth = 2; c.strokeRect(px + 11, py - 2, 10, 7);
        c.beginPath(); c.ellipse(px + 16, py + 9, 6, 2, 0, 0, Math.PI * 2); c.stroke();
        break;
    }
  }

  for (const [px, py] of gens) {
        c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(px - 2, py + 52, 68, 10);
        c.fillStyle = '#5b6470'; rr(c, px - 2, py + 2, 68, 54, 5); c.fill();
        c.fillStyle = '#6e7885'; rr(c, px - 2, py + 2, 68, 12, 5); c.fill();
        c.fillStyle = '#c99a2e'; for (let i = 0; i < 7; i++) c.fillRect(px + 2 + i * 9, py + 46, 5, 6);
        c.fillStyle = '#2a2f36'; c.fillRect(px + 6, py + 18, 30, 22);
        c.fillStyle = '#3d444e'; for (let i = 0; i < 5; i++) c.fillRect(px + 8, py + 20 + i * 4, 26, 2);
        c.fillStyle = '#1b1f25'; c.beginPath(); c.arc(px + 50, py + 28, 9, 0, Math.PI * 2); c.fill();
        c.strokeStyle = '#d8dde3'; c.lineWidth = 1.5; c.beginPath(); c.arc(px + 50, py + 28, 7, Math.PI, Math.PI * 2); c.stroke();
        c.beginPath(); c.moveTo(px + 50, py + 28); c.lineTo(px + 54, py + 23); c.stroke();
        c.fillStyle = '#ffd34a'; c.beginPath(); c.moveTo(px + 47, py + 42); c.lineTo(px + 53, py + 42); c.lineTo(px + 50, py + 37); c.fill();
        c.fillStyle = '#222'; c.fillRect(px + 49.5, py + 39, 1, 2);
  }

  // walls (3/4 view: top + front face)
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (at(x, y) !== '#') continue;
    const px = x * TILE, py = y * TILE;
    const below = at(x, y + 1);
    const front = below !== '#' && y < rows - 1;
    c.fillStyle = '#2a2f3a'; c.fillRect(px, py, TILE, TILE);
    c.fillStyle = '#3a4150'; c.fillRect(px, py, TILE, front ? 14 : TILE);
    c.fillStyle = 'rgba(255,255,255,0.05)'; c.fillRect(px, py, TILE, 2);
    if (front) {
      c.fillStyle = '#4b5263'; c.fillRect(px, py + 14, TILE, 18);
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.fillRect(px, py + 22, TILE, 1); c.fillRect(px, py + 30, TILE, 2);
      const off = (x % 2) * 10;
      c.fillRect(px + 6 + off, py + 14, 1, 8); c.fillRect(px + 16 + off / 2, py + 23, 1, 7);
      c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(px, py + 32, TILE, 0);
    }
  }
  // barred moon windows in the top wall of the cells
  for (const wx of WINDOWS) {
    const px = wx * TILE, py = 0;
    const g = c.createLinearGradient(0, py + 15, 0, py + 30);
    g.addColorStop(0, '#8fb0e8'); g.addColorStop(1, '#3d5687');
    c.fillStyle = '#1b1f27'; c.fillRect(px + 6, py + 14, 20, 16);
    c.fillStyle = g; c.fillRect(px + 8, py + 16, 16, 12);
    c.fillStyle = '#20242c';
    for (let i = 0; i < 4; i++) c.fillRect(px + 9 + i * 4.2, py + 16, 1.6, 12);
    c.fillRect(px + 8, py + 21, 16, 1.4);
  }
  // puddles in the yard
  const nPud = Math.round((YARD.x1 - YARD.x0) * (YARD.y1 - YARD.y0) / 10);
  for (let i = 0; i < nPud; i++) {
    const x = (YARD.x0 + 0.5 + hashN(i, 3) * (YARD.x1 - YARD.x0 - 1)) * TILE;
    const y = (YARD.y0 + 0.5 + hashN(5, i) * (YARD.y1 - YARD.y0 - 1)) * TILE;
    if ('NHC#'.includes(at(Math.floor(x / TILE), Math.floor(y / TILE)))) continue;
    c.fillStyle = 'rgba(30,50,70,0.55)';
    c.beginPath(); c.ellipse(x, y, 14 + hashN(i, i) * 14, 5 + hashN(i, 9) * 4, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(160,190,230,0.12)';
    c.beginPath(); c.ellipse(x - 3, y - 1, 7, 1.5, 0, 0, Math.PI * 2); c.fill();
  }
  // yard floodlight tower
  const tw = (YARD.x1 - 1.1) * TILE;
  c.fillStyle = '#2a2e36'; c.fillRect(tw, 0.6 * TILE, 12, 16);
  c.fillStyle = '#cfd8e6'; c.fillRect(tw + 1, 0.6 * TILE + 2, 10, 6);
  // room labels
  c.font = 'bold 10px "Press Start 2P", monospace'; c.textAlign = 'center';
  const label = (txt, x, y) => { c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillText(txt, x + 1, y + 1); c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillText(txt, x, y); };
  for (const [txt, lx, ly] of MAPDEF.labels) label(txt, lx * TILE, ly * TILE);
  return cv;
}

/* ---------- portraits ---------- */
// Head-and-shoulders portrait for the dialogue box
function drawPortrait(canvas, p, opts) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#3a4560'); g.addColorStop(1, '#1d2433');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const s = w / 15;
  const hf = HEIGHT_F[p.height] || 1;
  // head center should be around 40% from top
  const headCenterFromFeet = (18 * hf + 5.5) * s;
  drawPerson(ctx, w / 2, h * 0.42 + headCenterFromFeet, s, p, opts);
}

// Full-body line-up card with height chart
function drawLineupCard(canvas, p, num, opts = {}) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.fillStyle = '#cfc9b8'; ctx.fillRect(0, 0, w, h);
  const floorY = h * 0.9;
  const s = w / 23;                    // units -> px
  const pxPerCm = (29 * s) / 175;      // medium person = 175 cm
  ctx.font = `bold ${Math.round(w / 14)}px Nunito, sans-serif`;
  ctx.textAlign = 'left';
  for (let cm = 100; cm <= 210; cm += 10) {
    const y = floorY - cm * pxPerCm;
    if (y < 0) continue;
    const major = cm % 20 === 0;
    ctx.fillStyle = major ? 'rgba(40,40,50,0.55)' : 'rgba(40,40,50,0.22)';
    ctx.fillRect(0, y, w, major ? 2 : 1);
    if (major) { ctx.fillStyle = 'rgba(40,40,50,0.7)'; ctx.fillText(cm, 4, y - 3); }
  }
  ctx.fillStyle = '#5a554b'; ctx.fillRect(0, floorY, w, h - floorY);
  drawPerson(ctx, w * 0.55, floorY, s, p, opts);
  if (!num) return;
  // placard
  ctx.fillStyle = '#111'; const pw = w * 0.36, ph = w * 0.15;
  ctx.fillRect(w * 0.55 - pw / 2, floorY + (h - floorY - ph) / 2 + 1, pw, ph);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = `bold ${Math.round(ph * 0.75)}px "Press Start 2P", monospace`;
  ctx.fillText(num, w * 0.55, floorY + (h - floorY - ph) / 2 + ph * 0.85);
}
