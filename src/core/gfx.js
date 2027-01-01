// Small graphics helpers shared by every module.

export function makeCanvas(w, h) {
  if (globalThis.__makeCanvas) return globalThis.__makeCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function getCtx(c) {
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  return x;
}

export function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function damp(a, b, k, dt) { return lerp(a, b, 1 - Math.exp(-k * dt)); }
export function dist(x0, y0, x1, y1) { return Math.hypot(x1 - x0, y1 - y0); }

// Rounded-rect path (avoids relying on ctx.roundRect support).
export function rr(x, px, py, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  x.beginPath();
  x.moveTo(px + r, py);
  x.arcTo(px + w, py, px + w, py + h, r);
  x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r);
  x.arcTo(px, py, px + w, py, r);
  x.closePath();
}

export function poly(x, pts) {
  x.beginPath();
  x.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) x.lineTo(pts[i][0], pts[i][1]);
  x.closePath();
}

export function circle(x, cx, cy, r) {
  x.beginPath();
  x.arc(cx, cy, r, 0, Math.PI * 2);
}

// Fill a polygon given points.
export function fillPoly(x, pts, color) {
  poly(x, pts);
  x.fillStyle = color;
  x.fill();
}

export function strokePoly(x, pts, color, lw) {
  poly(x);
  x.strokeStyle = color;
  x.lineWidth = lw || 1;
  x.stroke();
}

// Lighten (amt > 0) or darken (amt < 0) a #rrggbb color.
export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amt >= 0) {
    r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt;
  } else {
    r *= 1 + amt; g *= 1 + amt; b *= 1 + amt;
  }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export function withAlpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// Hex color -> "r,g,b" string for building rgba() literals.
export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

export const TAU = Math.PI * 2;
