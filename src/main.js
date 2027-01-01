// Browser bootstrap: fixed-timestep loop, letterboxed pixel-perfect scaling.

import { VIEW_W, VIEW_H } from './core/constants.js';
import { Game } from './game/game.js';

const view = document.getElementById('view');
view.width = VIEW_W;
view.height = VIEW_H;

const game = new Game(view);

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const s = Math.min(w / VIEW_W, h / VIEW_H);
  view.style.width = `${Math.floor(VIEW_W * s)}px`;
  view.style.height = `${Math.floor(VIEW_H * s)}px`;
}
window.addEventListener('resize', resize);
resize();

// Audio unlocks on the first gesture.
window.addEventListener('keydown', () => game.audio.unlock());
view.addEventListener('mousedown', () => game.audio.unlock());

const STEP = 1 / 60;
let last = performance.now();
let acc = 0;

function frame(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.25) dt = 0.25;
  acc += dt;
  let n = 0;
  while (acc >= STEP && n < 5) {
    game.step(STEP);
    acc -= STEP;
    n++;
  }
  if (n === 5) acc = 0;
  game.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
