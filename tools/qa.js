// Gameplay QA: drives the real game with scripted input.
//   1. walk-only test  — the spawn stairs must be climbable on foot (step-up)
//   2. traversal bot   — sprint/jump from spawn to the sealed gate
//   3. mechanics       — shrine rest, roll, sword vs effigy, crossbow, death
//
//   node tools/qa.js     (exit code 0 = all checks passed)

import { createCanvas } from '@napi-rs/canvas';

globalThis.__makeCanvas = (w, h) => createCanvas(w, h);

const { Game } = await import('../src/game/game.js');
const { VIEW_W, VIEW_H } = await import('../src/core/constants.js');

const view = createCanvas(VIEW_W, VIEW_H);
const game = new Game(view);
const STEP = 1 / 60;

let failures = 0;
function check(name, cond, info = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`);
  if (!cond) failures++;
}

const held = new Set();
function setKey(code, down) {
  if (down && !held.has(code)) { held.add(code); game.input.keyDown(code); }
  if (!down && held.has(code)) { held.delete(code); game.input.keyUp(code); }
}
function clearKeys() { for (const c of [...held]) setKey(c, false); }
function step(n = 1) { for (let i = 0; i < n; i++) game.step(STEP); }
function tap(code) { setKey(code, true); step(1); setKey(code, false); step(1); }
function teleport(x, y) {
  const p = game.player;
  p.x = x; p.y = y; p.vx = 0; p.vy = 0;
  game.camera.snap(x, y - 8);
  step(15);
}

const p = game.player;
const lvl = game.level;

// ------------------------------------------------------------ start game
step(5);
tap('Space');
step(20);
check('game starts in play state', game.state === 'play');

// ------------------------------------------------- A: walk-only up stairs
{
  let maxX = p.x;
  setKey('KeyD', true);
  for (let i = 0; i < 60 * 9; i++) { step(1); if (p.x > maxX) maxX = p.x; }
  clearKeys();
  check('walk-only climbs spawn stairs to the terrace', maxX > 600,
    `maxX=${maxX.toFixed(0)} (tile ${(maxX / 16).toFixed(1)})`);
  step(20);
}

// ------------------------------------------------- B: traversal bot -> gate
{
  p.reset(lvl.spawnPx.x, lvl.spawnPx.y);
  game.camera.snap(p.x, p.y - 8);
  step(15);

  setKey('ShiftLeft', true);
  setKey('KeyD', true);
  let maxX = p.x;
  let lastProgress = 0;
  let arrived = false;
  const t0 = Date.now();
  for (let i = 0; i < 60 * 150 && !arrived; i++) {
    const wallAhead = lvl.solidAtPx(p.x + 13, p.y - 4) || lvl.solidAtPx(p.x + 13, p.y - 18);
    const gv = lvl.get(Math.floor((p.x + 15) / 16), Math.floor((p.y + 5) / 16));
    const groundAhead = gv === 1 || gv === 2;
    const platAhead = lvl.get(Math.floor((p.x + 16) / 16), Math.floor((p.y - 42) / 16)) === 2;
    if (p.onGround && (wallAhead || !groundAhead || platAhead)) {
      setKey('Space', true); step(1); setKey('Space', false);
    } else {
      step(1);
    }
    if (p.x > maxX) { maxX = p.x; lastProgress = i; }
    if (p.x > 1880) arrived = true;
    if (i - lastProgress > 60 * 8) break; // stuck for 8s
    if (game.state !== 'play') break;
  }
  clearKeys();
  step(90);
  check('bot traverses the whole level to the gate', arrived,
    `maxX=${maxX.toFixed(0)} (tile ${(maxX / 16).toFixed(1)}), player y=${p.y.toFixed(0)}, ${((Date.now() - t0) / 1000).toFixed(1)}s wall`);
  check('gate prompt appears at the sealed door', !!game.prompt && /Gate/.test(game.prompt.label),
    game.prompt ? game.prompt.label : 'no prompt');
}

// ------------------------------------------------- C: sit at the shrine
{
  const altar = lvl.altars[0];
  teleport(altar.x, altar.y);
  p.hp = 35; p.st = 10; p.arrows = 3;
  tap('KeyE');
  check('resting actually sits (no fade to black)', p.sitting === true && game.fade === 0,
    `sitting=${p.sitting} fade=${game.fade.toFixed(2)}`);
  step(90);
  check('sitting restores hp/stamina/arrows and sets respawn',
    p.hp === p.maxhp && p.st === p.maxst && p.arrows === 40 && game.respawnPoint.x === altar.x,
    `hp=${p.hp} arrows=${p.arrows} respawn.x=${game.respawnPoint.x}`);
  setKey('KeyD', true); step(3); setKey('KeyD', false);
  check('moving stands up from the shrine', p.sitting === false);
  step(20);
}

// ------------------------------------------------- D: roll costs stamina + iframes
{
  teleport(lvl.spawnPx.x + 60, lvl.spawnPx.y);
  p.facing = 1; p.ifr = 0;
  const stBefore = p.st;
  tap('KeyC');
  check('roll triggers and spends stamina', p.action === 'roll' && p.st < stBefore,
    `action=${p.action} st=${p.st.toFixed(0)} iframes=${p.ifr.toFixed(2)}`);
  step(40);
}

// ------------------------------------------------- E: sword hits the effigy
{
  const e = game.effigies[0];
  teleport(e.x - 22, e.y);
  p.facing = 1;
  const swingBefore = p.swingId;
  tap('KeyJ');
  step(20);
  check('sword swing registers a hit on the effigy', p.swingId > swingBefore && e.lastSwing === p.swingId,
    `swing=${p.swingId} effigy.lastSwing=${e.lastSwing}`);
}

// ------------------------------------------------- F: bow — draw, loose, hit
{
  const e = game.effigies[0];
  teleport(e.x - 80, e.y);
  const cam = game.camera;
  game.input.mouse.x = e.x - cam.left;
  game.input.mouse.y = (e.y - 16) - cam.top;
  const arrowsBefore = p.arrows;
  setKey('KeyK', true);
  step(36); // ~0.6s draw
  const wasDrawing = p.drawing === true && p.drawCharge > 0.8;
  setKey('KeyK', false); // release -> loose
  step(2);
  check('holding the bow key draws it (charge builds)', wasDrawing, `charge=${p.drawCharge.toFixed(2)}`);
  check('loosing consumes exactly one arrow', p.arrows === arrowsBefore - 1, `arrows=${p.arrows}`);
  let maxWobble = 0;
  for (let i = 0; i < 40; i++) { step(1); maxWobble = Math.max(maxWobble, Math.abs(e.a), Math.abs(e.av)); }
  check('arrow strikes the effigy', maxWobble > 0.05, `maxWobble=${maxWobble.toFixed(2)}`);
  step(20);
  // empty quiver refuses to draw
  p.arrows = 0;
  setKey('KeyK', true); step(3); setKey('KeyK', false); step(2);
  check('empty quiver cannot draw', p.drawing === false && p.arrows === 0);
  p.arrows = 40;
  step(20);
}

// ------------------------------------------------- G: death and respawn
{
  teleport(lvl.spawnPx.x, lvl.spawnPx.y);
  p.ifr = 0;
  p.damage(9999, 1);
  check('lethal damage enters dead state', game.state === 'dead' && p.dead);
  step(60);
  tap('KeyR');
  step(10);
  check('respawn restores play with full hp', game.state === 'play' && p.hp === p.maxhp && !p.dead,
    `state=${game.state} hp=${p.hp}`);
}

// ------------------------------------------------- H: air directional sword attacks
{
  teleport(lvl.spawnPx.x + 40, lvl.spawnPx.y);
  setKey('Space', true); step(9); setKey('Space', false);
  setKey('KeyS', true);
  tap('KeyJ');
  check('airborne + S + attack = downward slash', p.atkDir === 'down', `atkDir=${p.atkDir}`);
  setKey('KeyS', false);
  step(50);
  teleport(lvl.spawnPx.x + 40, lvl.spawnPx.y);
  setKey('Space', true); step(9); setKey('Space', false);
  setKey('KeyW', true);
  tap('KeyJ');
  check('airborne + W + attack = upward slash', p.atkDir === 'up', `atkDir=${p.atkDir}`);
  setKey('KeyW', false);
  step(50);
}

// ------------------------------------------------- I: sword breaks a candle
{
  const it = lvl.decor.find(d => d.breakable && !d.broken);
  teleport(it.px - 22, it.py);
  p.facing = 1;
  tap('KeyJ');
  step(18);
  check('sword swing smashes the candle cluster', it.broken === true,
    `broken=${it.broken} lightsLeft=${lvl.lights.filter(l => l.ref === it).length}`);
  step(20);
}

// ------------------------------------------------- J: pause + settings menus
{
  tap('Escape');
  check('Esc opens the pause menu', game.state === 'pause', `state=${game.state}`);
  tap('KeyS'); // -> Settings row
  tap('Enter');
  check('Enter opens settings', game.state === 'settings', `state=${game.state}`);
  tap('KeyS'); // -> Graphics row
  const q0 = game.settings.quality;
  tap('Enter');
  check('graphics quality cycles in settings', game.settings.quality !== q0, `quality=${game.settings.quality}`);
  tap('Escape');
  check('Esc in settings returns to pause', game.state === 'pause', `state=${game.state}`);
  tap('Escape');
  check('Esc in pause resumes play', game.state === 'play', `state=${game.state}`);
  step(10);
}

// ------------------------------------------------- render smoke test
game.render();
check('render() completes without throwing', true);

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
