// Procedural pixel-art factory. Every sprite in the game is painted here in
// code (no external assets), which keeps the palette coherent and the look
// consistent between the browser and the headless renderer.
//
// Anchor convention: decor sprites are drawn with their bottom-centre (or, for
// hanging things, top-centre) at the position stored in the level.

import { makeCanvas, getCtx } from './gfx.js';
import { C } from './theme.js';

// ---------------------------------------------------------------- tiles ---

function stoneTile(rng, { top = false, moss = false } = {}) {
  const s = makeCanvas(16, 16);
  const x = getCtx(s);
  // varied base value per tile so big stone masses don't read as a grid
  const bases = [C.stone2, C.stone2, C.stone1, C.stone3, C.stoneDark];
  x.fillStyle = bases[rng.int(0, bases.length - 1)];
  x.fillRect(0, 0, 16, 16);

  // soft bevel: light top-left only, shadow only in patches (no full outline)
  x.fillStyle = top ? C.stoneEdge : C.stone3;
  x.globalAlpha = top ? 1 : 0.55;
  x.fillRect(0, 0, 16, 1);
  x.fillRect(0, 0, 1, 16);
  x.globalAlpha = 1;
  x.fillStyle = C.stoneDark;
  if (rng.chance(0.6)) x.fillRect(rng.int(0, 8), 15, rng.int(4, 12), 1);
  if (rng.chance(0.6)) x.fillRect(15, rng.int(0, 8), 1, rng.int(4, 12));

  // mottling: small soft patches instead of single dots
  for (let i = 0; i < 7; i++) {
    x.fillStyle = rng.chance(0.5) ? C.stone1 : C.stone3;
    x.globalAlpha = rng.range(0.15, 0.4);
    x.fillRect(rng.int(0, 14), rng.int(1, 14), rng.int(1, 2), rng.int(1, 2));
  }
  x.globalAlpha = 1;

  // broad tonal blotches so large stone masses break into weathered zones
  for (let i = 0; i < 3; i++) {
    x.fillStyle = rng.chance(0.55) ? C.stoneDark : C.stone3;
    x.globalAlpha = rng.range(0.10, 0.22);
    x.fillRect(rng.int(0, 10), rng.int(0, 11), rng.int(3, 6), rng.int(2, 4));
  }
  x.globalAlpha = 1;

  // chisel specks + occasional carved ward glyph
  for (let i = 0; i < 9; i++) {
    x.fillStyle = rng.chance(0.5) ? C.stoneEdge : C.stoneDark;
    x.globalAlpha = rng.range(0.25, 0.6);
    x.fillRect(rng.int(0, 15), rng.int(0, 15), 1, 1);
  }
  x.globalAlpha = 1;
  if (rng.chance(0.13)) {
    const gx = rng.int(4, 10), gy = rng.int(4, 9);
    x.fillStyle = C.stoneDark;
    x.globalAlpha = 0.7;
    x.fillRect(gx, gy, 1, 4);
    x.fillRect(gx - 1, gy + 1, 3, 1);
    x.fillRect(gx, gy + 4, 1, 1);
    x.globalAlpha = 1;
  }

  // occasional partial horizontal seam (ashlar joints, offset per tile)
  if (rng.chance(0.45)) {
    x.fillStyle = C.stoneDark;
    x.globalAlpha = 0.55;
    const sy = rng.int(4, 12);
    x.fillRect(rng.int(0, 4), sy, rng.int(9, 16), 1);
    x.globalAlpha = 1;
  }

  // cracks
  if (rng.chance(0.35)) {
    x.fillStyle = C.stoneDark;
    let cx = rng.int(3, 12), cy = rng.int(1, 4);
    for (let i = 0; i < 4; i++) {
      x.fillRect(cx, cy, 1, 2);
      cx += rng.int(-1, 1); cy += 2;
      if (cx < 1 || cx > 14) break;
    }
  }

  if (top) {
    x.fillStyle = moss ? C.moss : C.stone3;
    x.fillRect(0, 0, 16, 2);
    if (moss) {
      x.fillStyle = C.mossLight;
      for (let i = 0; i < 6; i++) x.fillRect(rng.int(0, 15), rng.int(0, 1), 1, 1);
      x.fillStyle = C.moss;
      for (let i = 0; i < 4; i++) x.fillRect(rng.int(0, 14), 2, 2, 1);
    }
    x.fillStyle = C.stoneEdge;
    x.fillRect(0, 0, 16, 1);
    // damp streaks bleeding down from the lip
    for (let i = 0; i < 3; i++) {
      x.fillStyle = C.stoneDark;
      x.globalAlpha = rng.range(0.25, 0.5);
      x.fillRect(rng.int(0, 15), 1, 1, rng.int(2, 5));
    }
    x.globalAlpha = 1;
  }
  return s;
}

function wallTile(rng) {
  const s = makeCanvas(16, 16);
  const x = getCtx(s);
  x.fillStyle = C.brick1;
  x.fillRect(0, 0, 16, 16);
  x.fillStyle = C.brickLine;
  for (let ry = 3; ry < 16; ry += 5) x.fillRect(0, ry, 16, 1);
  for (let ry = 0; ry < 16; ry += 5) {
    const off = (ry / 5) % 2 === 0 ? 4 : 12;
    x.fillRect(off, ry, 1, 5);
    x.fillRect((off + 8) % 16, ry, 1, 5);
  }
  for (let i = 0; i < 5; i++) {
    x.fillStyle = rng.chance(0.5) ? C.brick0 : C.stone1;
    x.globalAlpha = rng.range(0.2, 0.5);
    x.fillRect(rng.int(0, 15), rng.int(0, 15), 1, 1);
  }
  x.globalAlpha = 1;
  // damp vertical streaks + a faint bevel light on each brick course
  for (let i = 0; i < 4; i++) {
    x.fillStyle = C.brickLine;
    x.globalAlpha = rng.range(0.3, 0.6);
    x.fillRect(rng.int(1, 14), rng.int(0, 8), 1, rng.int(3, 8));
  }
  x.fillStyle = C.stone1;
  x.globalAlpha = 0.35;
  for (let ry = 2; ry < 16; ry += 5) x.fillRect(rng.int(0, 6), ry, rng.int(3, 9), 1);
  x.globalAlpha = 1;
  return s;
}

function platformTile(rng) {
  const s = makeCanvas(16, 16);
  const x = getCtx(s);
  x.fillStyle = C.stone2;
  x.fillRect(0, 0, 16, 6);
  x.fillStyle = C.stoneEdge;
  x.fillRect(0, 0, 16, 2);
  x.fillStyle = C.stoneDark;
  x.fillRect(0, 4, 16, 2);
  x.fillStyle = C.stone3;
  x.fillRect(2, 2, 1, 2);
  x.fillRect(13, 2, 1, 2);
  if (rng.chance(0.5)) { x.fillStyle = C.moss; x.fillRect(rng.int(1, 10), 0, 4, 1); }
  return s;
}

export function buildTiles(rng) {
  const stone = [], stoneTop = [], wall = [];
  for (let i = 0; i < 6; i++) stone.push(stoneTile(rng));
  for (let i = 0; i < 4; i++) stoneTop.push(stoneTile(rng, { top: true }));
  for (let i = 0; i < 2; i++) stoneTop.push(stoneTile(rng, { top: true, moss: true }));
  for (let i = 0; i < 3; i++) wall.push(wallTile(rng));
  return { stone, stoneTop, wall, platform: platformTile(rng) };
}

// --------------------------------------------------------------- decor -----

function candleCluster(rng, tall = false) {
  const w = 16, h = tall ? 16 : 22;
  const s = makeCanvas(w, h);
  const x = getCtx(s);
  const tips = [];
  // base plate
  x.fillStyle = C.stoneDark;
  x.fillRect(2, h - 2, w - 4, 2);
  const n = tall ? 1 : 3;
  for (let i = 0; i < n; i++) {
    const cx = tall ? 8 : 4 + i * 4 + rng.int(0, 1);
    const ch = tall ? 11 : rng.int(5, 9);
    const cy = h - 2 - ch;
    x.fillStyle = C.bone;
    x.fillRect(cx - 1, cy, 2, ch);
    x.fillStyle = C.boneDark;
    x.fillRect(cx, cy, 1, ch);
    // wax drip
    x.fillStyle = C.bone;
    x.fillRect(cx - 1, cy + 1, 1, 2);
    // wick
    x.fillStyle = C.woodDark;
    x.fillRect(cx, cy - 1, 1, 1);
    tips.push({ x: cx, y: cy - 1 });
  }
  return { img: s, tips };
}

function altar(rng) {
  const w = 30, h = 24;
  const s = makeCanvas(w, h);
  const x = getCtx(s);
  const tips = [];
  // stone base
  x.fillStyle = C.stone1;
  x.fillRect(1, h - 8, w - 2, 8);
  x.fillStyle = C.stoneEdge;
  x.fillRect(1, h - 8, w - 2, 1);
  x.fillStyle = C.stoneDark;
  x.fillRect(1, h - 1, w - 2, 1);
  // cloth
  x.fillStyle = C.cloth;
  x.fillRect(3, h - 12, w - 6, 5);
  x.fillStyle = C.clothDark;
  x.fillRect(3, h - 8, w - 6, 1);
  // gold emblem (cross)
  x.fillStyle = C.gold;
  x.fillRect(w / 2, h - 11, 1, 3);
  x.fillRect(w / 2 - 1, h - 10, 3, 1);
  // top slab
  x.fillStyle = C.stone2;
  x.fillRect(0, h - 14, w, 3);
  x.fillStyle = C.stoneEdge;
  x.fillRect(0, h - 14, w, 1);
  // two candles
  for (const cx of [5, w - 6]) {
    const ch = 7;
    const cy = h - 14 - ch;
    x.fillStyle = C.bone;
    x.fillRect(cx - 1, cy, 3, ch);
    x.fillStyle = C.boneDark;
    x.fillRect(cx + 1, cy, 1, ch);
    x.fillStyle = C.woodDark;
    x.fillRect(cx, cy - 1, 1, 1);
    tips.push({ x: cx, y: cy - 1 });
  }
  // open book
  x.fillStyle = C.bone;
  x.fillRect(w / 2 - 4, h - 16, 8, 2);
  x.fillStyle = C.boneDark;
  x.fillRect(w / 2, h - 16, 1, 2);
  return { img: s, tips };
}

function pillar(rng, hPx) {
  const s = makeCanvas(16, hPx);
  const x = getCtx(s);
  const top = 0, bot = hPx;
  // base
  x.fillStyle = C.stone1;
  x.fillRect(0, bot - 5, 16, 5);
  x.fillStyle = C.stoneEdge;
  x.fillRect(0, bot - 5, 16, 1);
  // shaft
  x.fillStyle = C.stone2;
  x.fillRect(2, 4, 12, bot - 9);
  x.fillStyle = C.stone3;
  x.fillRect(2, 4, 2, bot - 9);
  x.fillStyle = C.stoneDark;
  x.fillRect(12, 4, 2, bot - 9);
  // flutes
  x.fillStyle = C.stone1;
  for (let fx = 5; fx <= 10; fx += 2) x.fillRect(fx, 5, 1, bot - 11);
  // capital
  x.fillStyle = C.stone1;
  x.fillRect(0, 0, 16, 4);
  x.fillStyle = C.stoneEdge;
  x.fillRect(0, 0, 16, 1);
  x.fillStyle = C.stoneDark;
  x.fillRect(0, 3, 16, 1);
  return s;
}

function statue(rng, big = false) {
  const w = big ? 34 : 20;
  const h = big ? 74 : 46;
  const s = makeCanvas(w, h);
  const x = getCtx(s);
  const cx = w / 2;
  // pedestal
  x.fillStyle = C.stone1;
  x.fillRect(0, h - 6, w, 6);
  x.fillStyle = C.stoneEdge;
  x.fillRect(0, h - 6, w, 1);
  x.fillStyle = C.stoneDark;
  x.fillRect(0, h - 1, w, 1);
  // robed body
  x.fillStyle = C.stone2;
  x.beginPath();
  x.moveTo(cx - w * 0.32, h - 6);
  x.quadraticCurveTo(cx - w * 0.36, h * 0.35, cx - w * 0.12, h * 0.22);
  x.lineTo(cx + w * 0.12, h * 0.22);
  x.quadraticCurveTo(cx + w * 0.36, h * 0.35, cx + w * 0.32, h - 6);
  x.closePath();
  x.fill();
  // hood head
  x.beginPath();
  x.moveTo(cx - w * 0.16, h * 0.24);
  x.quadraticCurveTo(cx - w * 0.18, h * 0.10, cx, h * 0.06);
  x.quadraticCurveTo(cx + w * 0.18, h * 0.10, cx + w * 0.16, h * 0.24);
  x.closePath();
  x.fill();
  // praying hands
  x.fillStyle = C.stone3;
  x.fillRect(cx - 1, h * 0.34, 2, 6);
  // moon rim light on the left
  x.fillStyle = C.stoneEdge;
  x.fillRect(cx - w * 0.30, h * 0.5, 1, h * 0.42);
  x.fillRect(cx - w * 0.155, h * 0.12, 1, h * 0.10);
  // shadow side
  x.fillStyle = C.stoneDark;
  x.globalAlpha = 0.55;
  x.fillRect(cx + w * 0.10, h * 0.24, w * 0.2, h * 0.68);
  x.globalAlpha = 1;
  // base shadow
  x.fillStyle = 'rgba(0,0,0,0.35)';
  x.fillRect(0, h - 1, w, 1);
  return s;
}

function gravestone(rng, variant) {
  const s = makeCanvas(12, 14);
  const x = getCtx(s);
  const tilt = variant - 1; // -1, 0, 1
  x.save();
  x.translate(6, 13);
  x.rotate(tilt * 0.09);
  x.fillStyle = C.stone1;
  x.fillRect(-4, -12, 8, 12);
  x.beginPath();
  x.arc(0, -12, 4, Math.PI, 0);
  x.fill();
  x.fillStyle = C.stoneEdge;
  x.fillRect(-4, -12, 8, 1);
  x.fillStyle = C.stoneDark;
  x.fillRect(-4, -1, 8, 1);
  // engraving
  x.fillStyle = C.stoneDark;
  if (variant === 1) {
    x.fillRect(-1, -10, 2, 6);
    x.fillRect(-2, -8, 4, 1);
  } else if (variant === 2) {
    x.fillRect(-2, -9, 4, 1);
    x.fillRect(-2, -7, 3, 1);
    x.fillRect(-2, -5, 4, 1);
  } else {
    x.fillRect(-1, -9, 2, 2);
  }
  x.restore();
  return s;
}

function deadTree(rng, big = true) {
  const w = big ? 44 : 30, h = big ? 58 : 40;
  const s = makeCanvas(w, h);
  const x = getCtx(s);
  x.strokeStyle = C.near;
  x.lineWidth = 3;
  const bx = w / 2, by = h;
  x.beginPath();
  x.moveTo(bx, by);
  x.quadraticCurveTo(bx + rng.range(-5, 5), by - h * 0.5, bx + rng.range(-3, 3), by - h);
  x.stroke();
  x.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const t = rng.range(0.35, 0.95);
    const bxp = bx + rng.range(-4, 4) * t;
    const byp = by - h * t;
    const dir = rng.chance(0.5) ? -1 : 1;
    const len = rng.range(6, 15);
    x.beginPath();
    x.moveTo(bxp, byp);
    x.quadraticCurveTo(bxp + dir * len * 0.5, byp - 3, bxp + dir * len, byp - rng.range(3, 8));
    x.stroke();
  }
  // faint moon rim on trunk
  x.strokeStyle = C.stone1;
  x.lineWidth = 1;
  x.beginPath();
  x.moveTo(bx - 1.5, by);
  x.quadraticCurveTo(bx - 1, by - h * 0.5, bx - 1, by - h * 0.9);
  x.stroke();
  return s;
}

function arch(rng, wPx = 52) {
  const h = 74;
  const s = makeCanvas(wPx, h);
  const x = getCtx(s);
  const cx = wPx / 2;
  x.fillStyle = C.stone1;
  x.fillRect(0, 10, 6, h - 10);
  x.fillRect(wPx - 6, 10, 6, h - 10);
  x.beginPath();
  x.moveTo(6, 12);
  x.quadraticCurveTo(cx, -14, wPx - 6, 12);
  x.lineTo(wPx - 6, 22);
  x.quadraticCurveTo(cx, -2, 6, 22);
  x.closePath();
  x.fill();
  // inner shadow
  x.fillStyle = C.stoneDark;
  x.globalAlpha = 0.6;
  x.beginPath();
  x.moveTo(8, 22);
  x.quadraticCurveTo(cx, 2, wPx - 8, 22);
  x.lineTo(wPx - 8, 26);
  x.quadraticCurveTo(cx, 8, 8, 26);
  x.closePath();
  x.fill();
  x.globalAlpha = 1;
  // rim light
  x.fillStyle = C.stoneEdge;
  x.fillRect(0, 10, 6, 1);
  x.fillRect(wPx - 6, 10, 6, 1);
  return s;
}

function banner(rng) {
  // Anchor: top-centre (rod). Cloth hangs below.
  const w = 18, h = 46;
  const s = makeCanvas(w, h);
  const x = getCtx(s);
  // rod
  x.fillStyle = C.woodDark;
  x.fillRect(0, 0, w, 2);
  x.fillStyle = C.gold;
  x.fillRect(0, 0, 2, 2);
  x.fillRect(w - 2, 0, 2, 2);
  // cloth
  x.fillStyle = C.cloth;
  x.fillRect(2, 2, w - 4, h - 8);
  x.fillStyle = C.clothDark;
  x.fillRect(2, 2, 2, h - 8);
  x.fillRect(w - 4, 2, 2, h - 8);
  // pointed bottom
  x.fillStyle = C.cloth;
  x.beginPath();
  x.moveTo(2, h - 8);
  x.lineTo(w / 2, h - 1);
  x.lineTo(w - 2, h - 8);
  x.closePath();
  x.fill();
  // gold emblem: pointed cross
  x.fillStyle = C.gold;
  x.fillRect(w / 2 - 1, 8, 2, 18);
  x.fillRect(w / 2 - 5, 13, 10, 2);
  x.fillRect(w / 2 - 1, 26, 2, 6);
  x.fillStyle = C.goldDim;
  x.fillRect(w / 2 - 1, 30, 2, 2);
  return s;
}

function chandelier(rng) {
  // Anchor: top-centre (hang point).
  const w = 34, h = 20;
  const s = makeCanvas(w, h);
  const x = getCtx(s);
  const cx = w / 2;
  // chain
  x.fillStyle = C.stoneDark;
  x.fillRect(cx - 1, 0, 2, 6);
  // ring
  x.fillStyle = C.woodDark;
  x.beginPath();
  x.ellipse(cx, h - 8, 12, 4, 0, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = C.wood;
  x.beginPath();
  x.ellipse(cx, h - 9, 12, 3, 0, 0, Math.PI * 2);
  x.fill();
  // candles around ring
  const tips = [];
  for (let i = -2; i <= 2; i++) {
    const px = cx + i * 5;
    const py = h - 12;
    x.fillStyle = C.bone;
    x.fillRect(px - 1, py, 2, 4);
    x.fillStyle = C.woodDark;
    x.fillRect(px, py - 1, 1, 1);
    tips.push({ x: px, y: py - 1 });
  }
  return { img: s, tips };
}

function door(rng) {
  const w = 54, h = 74;
  const s = makeCanvas(w, h);
  const x = getCtx(s);
  const cx = w / 2;
  // stone frame
  x.fillStyle = C.stone1;
  x.fillRect(0, 0, w, h);
  x.fillStyle = C.stoneEdge;
  x.fillRect(0, 0, w, 2);
  x.fillRect(0, 0, 2, h);
  x.fillRect(w - 2, 0, 2, h);
  // arched doorway (dark)
  x.fillStyle = C.stoneDark;
  x.beginPath();
  x.moveTo(6, h);
  x.lineTo(6, 26);
  x.quadraticCurveTo(cx, 2, w - 6, 26);
  x.lineTo(w - 6, h);
  x.closePath();
  x.fill();
  // wooden doors
  x.fillStyle = C.woodDark;
  x.beginPath();
  x.moveTo(9, h);
  x.lineTo(9, 28);
  x.quadraticCurveTo(cx, 8, w - 9, 28);
  x.lineTo(w - 9, h);
  x.closePath();
  x.fill();
  // planks
  x.fillStyle = C.wood;
  for (let i = 0; i < 5; i++) {
    const px = 12 + i * 8;
    x.fillRect(px, 30, 5, h - 32);
  }
  // centre seam
  x.fillStyle = C.woodDark;
  x.fillRect(cx - 1, 20, 2, h - 22);
  // gold banding
  x.fillStyle = C.goldDim;
  x.fillRect(9, 44, w - 18, 2);
  x.fillRect(9, 58, w - 18, 2);
  // chains across
  x.strokeStyle = C.stoneEdge;
  x.lineWidth = 2;
  x.beginPath();
  x.moveTo(10, 38); x.lineTo(w - 10, 52);
  x.moveTo(w - 10, 38); x.lineTo(10, 52);
  x.stroke();
  // padlock
  x.fillStyle = C.gold;
  x.fillRect(cx - 3, 44, 6, 7);
  x.fillStyle = C.goldDim;
  x.fillRect(cx - 1, 46, 2, 3);
  return s;
}

function effigy() {
  const w = 20, h = 30;
  const s = makeCanvas(w, h);
  const x = getCtx(s);
  const cx = w / 2;
  // post
  x.fillStyle = C.wood;
  x.fillRect(cx - 1.5, 8, 3, h - 8);
  // crossbar
  x.fillRect(2, 12, w - 4, 3);
  // straw head
  x.fillStyle = C.boneDark;
  x.beginPath();
  x.arc(cx, 6, 5, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = C.bone;
  x.beginPath();
  x.arc(cx - 1, 5, 3, 0, Math.PI * 2);
  x.fill();
  // bind
  x.fillStyle = C.clothDark;
  x.fillRect(cx - 5, 8, 10, 2);
  // base
  x.fillStyle = C.stoneDark;
  x.fillRect(cx - 5, h - 2, 10, 2);
  return s;
}

function rubble(rng) {
  const s = makeCanvas(12, 8);
  const x = getCtx(s);
  x.fillStyle = C.stone1;
  x.fillRect(1, 3, 5, 4);
  x.fillStyle = C.stone2;
  x.fillRect(6, 4, 4, 3);
  x.fillStyle = C.stoneEdge;
  x.fillRect(1, 3, 5, 1);
  x.fillRect(6, 4, 4, 1);
  x.fillStyle = C.stoneDark;
  x.fillRect(9, 6, 2, 2);
  return s;
}

function vine(rng) {
  const w = 26, h = 40;
  const s = makeCanvas(w, h);
  const x = getCtx(s);
  for (let v = 0; v < 4; v++) {
    let px = 3 + v * 6 + rng.int(0, 3);
    let py = 0;
    const len = rng.int(18, h);
    let path = '';
    x.strokeStyle = v % 2 ? C.moss : '#22382c';
    x.lineWidth = 1.4;
    x.beginPath();
    x.moveTo(px, py);
    while (py < len) {
      px += rng.int(-2, 2);
      py += rng.int(4, 8);
      x.lineTo(px, Math.min(py, len));
      x.fillStyle = C.mossLight;
      x.fillRect(px + (rng.chance(0.5) ? -2 : 1), Math.min(py, len), 2, 2);
    }
    x.stroke();
  }
  return s;
}

// Broken column drum lying on the ground (anchor: bottom-centre).
function fallenColumn(rng) {
  const w = 36, h = 12;
  const s = makeCanvas(w, h);
  const x = getCtx(s);
  x.fillStyle = C.stone1;
  x.fillRect(1, 3, w - 2, 8);
  x.fillStyle = C.stoneEdge;
  x.fillRect(1, 3, w - 2, 1);
  x.fillStyle = C.stoneDark;
  x.fillRect(1, 10, w - 2, 1);
  // flutes
  x.fillStyle = C.stoneDark;
  x.globalAlpha = 0.55;
  for (let fy = 5; fy <= 9; fy += 2) x.fillRect(3, fy, w - 8, 1);
  x.globalAlpha = 1;
  // band + jagged break
  x.fillStyle = C.stone2;
  x.fillRect(5, 3, 3, 8);
  x.fillStyle = C.stoneDark;
  x.beginPath();
  x.moveTo(w - 2, 3); x.lineTo(w - 6, 5); x.lineTo(w - 3, 7); x.lineTo(w - 6, 9); x.lineTo(w - 2, 11);
  x.closePath(); x.fill();
  // moss cap
  x.fillStyle = C.moss;
  x.fillRect(rng.int(8, 16), 2, rng.int(4, 8), 1);
  return s;
}

// Scattered bones on the ground (anchor: bottom-centre).
function bonePile(rng) {
  const w = 20, h = 8;
  const s = makeCanvas(w, h);
  const x = getCtx(s);
  x.fillStyle = C.boneDark;
  for (let i = 0; i < 5; i++) {
    const bx = rng.int(2, w - 6), by = rng.int(4, h - 2);
    x.fillRect(bx, by, rng.int(3, 5), 1);
    x.fillRect(bx, by - 1, 1, 1);
    x.fillRect(bx + 3, by + 1, 1, 1);
  }
  x.fillStyle = C.bone;
  x.globalAlpha = 0.8;
  x.fillRect(rng.int(4, 10), 2, 5, 1);
  x.fillRect(rng.int(8, 14), 5, 4, 1);
  x.globalAlpha = 1;
  return s;
}

// Hanging chain (anchor: top-centre). Drawn per-frame with a sway.
function chain(rng) {
  const w = 8, h = 36;
  const s = makeCanvas(w, h);
  const x = getCtx(s);
  for (let y = 1; y < h - 3; y += 4) {
    x.strokeStyle = (y / 4) % 2 ? C.stoneEdge : C.stone1;
    x.lineWidth = 1.2;
    x.beginPath();
    x.ellipse(w / 2, y + 2, 2.4, 2, (y / 4) % 2 ? 0.5 : -0.5, 0, Math.PI * 2);
    x.stroke();
  }
  // hook at the bottom
  x.strokeStyle = C.stoneEdge;
  x.beginPath();
  x.moveTo(w / 2, h - 4);
  x.quadraticCurveTo(w / 2 + 3, h - 1, w / 2 - 1, h - 1);
  x.stroke();
  return s;
}

// Wall torch (anchor: bottom-centre at the bracket). Flame tip near the top.
function torch(rng) {
  const w = 12, h = 24;
  const s = makeCanvas(w, h);
  const x = getCtx(s);
  // bracket
  x.fillStyle = C.woodDark;
  x.fillRect(1, h - 4, 6, 3);
  x.fillStyle = C.stoneDark;
  x.fillRect(0, h - 6, 3, 6);
  // handle rising to the cup
  x.strokeStyle = C.wood;
  x.lineWidth = 2;
  x.beginPath();
  x.moveTo(4, h - 3);
  x.lineTo(6, 8);
  x.stroke();
  // iron cup
  x.fillStyle = C.woodDark;
  x.beginPath();
  x.moveTo(3, 5); x.lineTo(9, 5); x.lineTo(7, 9); x.lineTo(5, 9);
  x.closePath(); x.fill();
  x.fillStyle = C.goldDim;
  x.fillRect(3, 5, 6, 1);
  return { img: s, tips: [{ x: 6, y: 4 }] };
}

export function buildDecor(rng) {
  return {
    candle: candleCluster(rng),
    candleTall: candleCluster(rng, true),
    altar: altar(rng),
    pillar: (hPx) => pillar(rng, hPx),
    statue: statue(rng, false),
    statueBig: statue(rng, true),
    gravestone: [gravestone(rng, 0), gravestone(rng, 1), gravestone(rng, 2)],
    deadTree: deadTree(rng, true),
    arch: (wPx) => arch(rng, wPx),
    banner: banner(rng),
    chandelier: chandelier(rng),
    door: door(rng),
    effigy: effigy(),
    rubble: [rubble(rng), rubble(rng)],
    vine: vine(rng),
    fallenColumn: fallenColumn(rng),
    bonePile: bonePile(rng),
    chain: chain(rng),
    torch: torch(rng),
  };
}

// ------------------------------------------------------------ flames -------

// Animated candle flame, drawn per-frame at a tip position.
export function drawFlame(x, px, py, time, seed, scale = 1) {
  const f = Math.sin(time * 11 + seed * 3.1) * 0.9 + Math.sin(time * 23 + seed * 7.7) * 0.5;
  const h = (4.2 + f) * scale;
  const w = (2.0 + f * 0.25) * scale;
  x.save();
  x.globalCompositeOperation = 'lighter';
  x.fillStyle = 'rgba(255,138,60,0.55)';
  x.beginPath();
  x.moveTo(px, py - h);
  x.quadraticCurveTo(px + w, py - h * 0.45, px + w * 0.7, py);
  x.quadraticCurveTo(px, py + 0.8, px - w * 0.7, py);
  x.quadraticCurveTo(px - w, py - h * 0.45, px, py - h);
  x.fill();
  x.fillStyle = 'rgba(255,220,150,0.85)';
  x.beginPath();
  x.moveTo(px, py - h * 0.62);
  x.quadraticCurveTo(px + w * 0.55, py - h * 0.3, px + w * 0.4, py);
  x.quadraticCurveTo(px, py + 0.5, px - w * 0.4, py);
  x.quadraticCurveTo(px - w * 0.55, py - h * 0.3, px, py - h * 0.62);
  x.fill();
  x.fillStyle = 'rgba(255,247,220,0.95)';
  x.fillRect(px - 0.5, py - h * 0.28, 1, h * 0.24);
  x.restore();
}

// Hanging banner with a gentle sway. Anchor = top-centre.
export function drawBanner(x, img, px, py, time, seed) {
  const sway = Math.sin(time * 1.4 + seed * 5) * 0.06;
  x.save();
  x.translate(px, py);
  x.rotate(sway);
  x.drawImage(img, -img.width / 2, 0);
  x.restore();
}
