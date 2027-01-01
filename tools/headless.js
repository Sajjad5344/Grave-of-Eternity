// Headless renderer: runs the real game in Node with a canvas shim and dumps
// frames to shots/*.png so the visuals can be inspected without a browser.
//
//   node tools/headless.js

import { createCanvas } from '@napi-rs/canvas';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

globalThis.__makeCanvas = (w, h) => createCanvas(w, h);

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const shotsDir = path.join(root, 'shots');
fs.mkdirSync(shotsDir, { recursive: true });

const { Game } = await import('../src/game/game.js');
const { VIEW_W, VIEW_H } = await import('../src/core/constants.js');

const view = createCanvas(VIEW_W, VIEW_H);
const game = new Game(view);

const STEP = 1 / 60;
const stepN = (n) => { for (let i = 0; i < n; i++) game.step(STEP); };
const shot = (name) => {
  game.render();
  fs.writeFileSync(path.join(shotsDir, `${name}.png`), view.toBuffer('image/png'));
  const p = game.player;
  console.log(`shot ${name}  state=${game.state} pos=${p.x.toFixed(0)},${p.y.toFixed(0)} hp=${p.hp} st=${p.st.toFixed(0)}`);
};
const key = (code) => { game.input.keyDown(code); stepN(1); game.input.keyUp(code); };
const hold = (code, n) => { game.input.keyDown(code); stepN(n); game.input.keyUp(code); };

// --- title / start menu
stepN(40);
shot('01-title');

// --- start menu: down to Settings, shot, Esc back to the start menu
key('ArrowDown');
key('Space');
stepN(5);
shot('01b-title-settings');
key('Escape');
stepN(5);

// --- start game (Begin the Pilgrimage is selected again)
key('Space');
stepN(50);
shot('02-spawn');

// --- walk right
hold('KeyD', 80);
shot('03-walk');

// --- sprint
hold('ShiftLeft', 1);
hold('KeyD', 50);
shot('04-sprint');

// --- jump
key('Space');
stepN(10);
shot('05-jump');
stepN(30);

// --- sword combo
key('KeyJ');
stepN(19);
shot('06-attack1');
stepN(6);
key('KeyJ');
stepN(11);
shot('07-attack2');
stepN(40);

// --- roll
key('KeyC');
stepN(9);
shot('08-roll');
stepN(30);

// --- longbow: hold to draw, release to loose
game.input.mouse.x = VIEW_W * 0.8;
game.input.mouse.y = VIEW_H * 0.35;
game.input.keyDown('KeyK');
stepN(48); // full draw: gold trajectory = full range
shot('09-draw');
game.input.keyUp('KeyK');
stepN(8);
shot('10-arrow');
hold('KeyD', 30);

// --- area tour (teleport)
const spots = [
  ['11-terrace', 34 * 16, 23 * 16],
  ['12-chasm', 63 * 16, 27 * 16],
  ['13-graveyard', 75 * 16, 27 * 16],
  ['14-crypt', 93 * 16, 31 * 16],
  ['15-gate', 114 * 16, 27 * 16],
];
for (const [name, x, y] of spots) {
  game.player.x = x;
  game.player.y = y;
  game.player.vx = 0; game.player.vy = 0;
  game.camera.snap(x, y - 8);
  stepN(30);
  shot(name);
}

// --- combat on effigy
const e = game.effigies[0];
game.player.x = e.x - 24;
game.player.y = e.y;
game.player.vx = 0; game.player.vy = 0;
game.camera.snap(game.player.x, game.player.y - 8);
stepN(10);
key('KeyJ');
stepN(8);
shot('16-effigy-hit');
stepN(30);

// --- sitting at the shrine (altars[0] at tx=4)
{
  const a = game.level.altars[0];
  game.player.x = a.x; game.player.y = a.y;
  game.player.vx = 0; game.player.vy = 0;
  game.camera.snap(a.x, a.y - 8);
  stepN(15);
  key('KeyE');
  stepN(45);
  shot('17-sit');
  hold('KeyD', 25);
}

// --- air attacks: down (S) and up (W)
{
  game.player.x = 150; game.player.y = 432;
  game.player.vx = 0; game.player.vy = 0;
  game.camera.snap(150, 420);
  stepN(10);
  key('Space');
  stepN(9);
  game.input.keyDown('KeyS');
  key('KeyJ');
  stepN(18);
  shot('18-air-down');
  game.input.keyUp('KeyS');
  stepN(45);
  game.player.x = 150; game.player.y = 432;
  game.player.vx = 0; game.player.vy = 0;
  game.camera.snap(150, 420);
  stepN(10);
  key('Space');
  stepN(9);
  game.input.keyDown('KeyW');
  key('KeyJ');
  stepN(18);
  shot('19-air-up');
  game.input.keyUp('KeyW');
  stepN(45);
}

// --- breaking a candle cluster
{
  const it = game.level.decor.find(d => d.breakable && !d.broken);
  game.player.x = it.px - 20; game.player.y = it.py;
  game.player.vx = 0; game.player.vy = 0;
  game.player.facing = 1;
  game.camera.snap(it.px - 10, it.py - 8);
  stepN(12);
  key('KeyJ');
  stepN(9);
  shot('20-candle-break');
  stepN(30);
}

// --- heavy charge + spin specials
game.input.keyDown('KeyJ');
stepN(40);
shot('25-charge');
game.input.keyUp('KeyJ');
stepN(20);
shot('26-heavy');
stepN(60);
game.input.keyDown('ControlLeft');
key('KeyJ');
stepN(24);
shot('27-spin');
game.input.keyUp('ControlLeft');
stepN(60);

// --- dash strike: sprint, then attack out of the run
game.input.keyDown('KeyD');
game.input.keyDown('ShiftLeft');
stepN(40);
key('KeyJ');
stepN(9);
shot('28-dashstrike');
game.input.keyUp('KeyD');
game.input.keyUp('ShiftLeft');
stepN(50);

// --- pause + settings menus
key('Escape');
stepN(5);
shot('21-pause');
key('KeyS');
key('Enter');
stepN(5);
shot('22-settings');
// into the Controls page and start rebinding Jump
for (let i = 0; i < 5; i++) key('KeyS');
key('Enter');
stepN(3);
shot('23-controls');
key('KeyS'); key('KeyS'); // left column down twice -> Jump row
key('Enter');
stepN(3);
shot('24-rebinding');
key('Escape'); // cancel the capture
key('Escape'); // controls page -> main settings
key('Escape'); // settings -> pause
key('Escape'); // resume play
stepN(5);

console.log('done');
