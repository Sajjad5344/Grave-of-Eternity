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

// ------------------------------------------------- C: rest at the shrine
{
  const altar = lvl.altars[0];
  teleport(altar.x, altar.y);
  p.hp = 35; p.st = 10;
  tap('KeyE');
  step(90);
  check('shrine restores hp/stamina and sets respawn',
    p.hp === p.maxhp && p.st === p.maxst && game.respawnPoint.x === altar.x,
    `hp=${p.hp} respawn.x=${game.respawnPoint.x}`);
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

// ------------------------------------------------- F: crossbow bolt hits it
{
  const e = game.effigies[0];
  teleport(e.x - 80, e.y);
  const cam = game.camera;
  game.input.mouse.x = e.x - cam.left;
  game.input.mouse.y = (e.y - 16) - cam.top;
  let maxWobble = 0;
  tap('KeyK');
  for (let i = 0; i < 40; i++) { step(1); maxWobble = Math.max(maxWobble, Math.abs(e.a), Math.abs(e.av)); }
  check('crossbow bolt strikes the effigy', maxWobble > 0.05, `maxWobble=${maxWobble.toFixed(2)}`);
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

// ------------------------------------------------- render smoke test
game.render();
check('render() completes without throwing', true);

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
