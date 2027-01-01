// Gameplay QA: drives the real game with scripted input.
//   1. walk-only test  — the spawn stairs must be climbable on foot (step-up)
//   2. traversal bot   — sprint/jump from spawn to the sealed gate
//   3. mechanics       — shrine rest, roll, sword vs effigy, crossbow, death
//
//   node tools/qa.js     (exit code 0 = all checks passed)

import { createCanvas } from '@napi-rs/canvas';

globalThis.__makeCanvas = (w, h) => createCanvas(w, h);

const { Game } = await import('../src/game/game.js');
const { BIND, resetBindings, primaryBinding } = await import('../src/core/input.js');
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
function angleInSweepQA(a, a0, a1) {
  const TAU = Math.PI * 2;
  const n = (v) => ((v % TAU) + TAU) % TAU;
  return a1 >= a0 ? n(a - a0) <= n(a1 - a0) : n(a0 - a) <= n(a0 - a1);
}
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
  check('resting walks to the bench (no teleport)',
    game.resting && game.resting.phase === 'walk' && p.sitting === false && Math.abs(p.x - (altar.x - 22)) > 2,
    `phase=${game.resting && game.resting.phase} x=${p.x.toFixed(0)} seat=${altar.x - 22}`);
  step(45);
  check('arrives and sits at the shrine (no fade to black)',
    p.sitting === true && game.fade === 0 && game.prompt === null,
    `sitting=${p.sitting} fade=${game.fade.toFixed(2)} prompt=${game.prompt}`);
  step(120);
  check('sitting restores hp/stamina/arrows and sets respawn',
    p.hp === p.maxhp && p.st === p.maxst && p.arrows === 40 && game.respawnPoint.x === altar.x,
    `hp=${p.hp} arrows=${p.arrows} respawn.x=${game.respawnPoint.x}`);
  step(80); // still seated: sitting must be quiet — no golden sparkles
  check('no golden sparkle particles while sitting',
    !game.particles.list.some(pt => pt.color === '#ffc46b'),
    `golden=${game.particles.list.filter(pt => pt.color === '#ffc46b').length}`);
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

  // the tumble must never sink the feet below the ground surface
  teleport(lvl.spawnPx.x + 60, lvl.spawnPx.y);
  const groundY = p.y;
  let maxSink = 0;
  setKey('KeyC', true);
  for (let i = 0; i < 30; i++) { step(1); maxSink = Math.max(maxSink, p.y - groundY); }
  setKey('KeyC', false);
  check('roll never sinks below the ground', maxSink <= 0.6, `maxSink=${maxSink.toFixed(2)}px`);
  step(30);

  // air roll/dash: one per jump
  teleport(lvl.spawnPx.x + 40, lvl.spawnPx.y);
  setKey('Space', true); step(9); setKey('Space', false);
  step(5);
  tap('KeyC');
  check('roll works in the air (air dash)', p.action === 'roll' && Math.abs(p.vx) > 80,
    `action=${p.action} vx=${p.vx.toFixed(0)} airDashUsed=${p.airDashUsed}`);
  step(70);
  check('air dash recharges on landing', p.airDashUsed === false && p.onGround,
    `airDashUsed=${p.airDashUsed} onGround=${p.onGround}`);
}

// ------------------------------------------------- E: sword hits the effigy
{
  const e = game.effigies[0];
  teleport(e.x - 22, e.y);
  p.facing = 1;
  const swingBefore = p.swingId;
  const xBeforeSwing = p.x;
  tap('KeyJ');
  step(25);
  check('sword swing does not drag the player forward', Math.abs(p.x - xBeforeSwing) < 4,
    `moved=${(p.x - xBeforeSwing).toFixed(1)}px`);
  // (the tap above already swung; teleport back and swing at the effigy)
  teleport(e.x - 22, e.y);
  p.facing = 1;
  const swingBefore2 = p.swingId;
  tap('KeyJ');
  step(28);
  check('sword swing registers a hit on the effigy', p.swingId > swingBefore2 && e.lastSwing === p.swingId,
    `swing=${p.swingId} effigy.lastSwing=${e.lastSwing}`);

  // Flowing-swing kinematics: a blade-tip ribbon is recorded while the blade
  // whips through the strike (high angular velocity mid-cut).
  teleport(e.x - 22, e.y);
  p.facing = 1;
  tap('KeyJ');
  let trailPeak = 0, angPeak = 0;
  for (let i = 0; i < 40; i++) {
    game.step(STEP); game.render();
    trailPeak = Math.max(trailPeak, p.tipTrail ? p.tipTrail.length : 0);
    angPeak = Math.max(angPeak, Math.abs(p._angVel || 0));
  }
  check('blade-tip ribbon trails the swing', trailPeak >= 3, `peak=${trailPeak}`);
  check('blade whips through the strike', angPeak > 4, `peak=${angPeak.toFixed(1)}rad/s`);

  // Swinging while running must keep the player moving (no planted stop).
  teleport(lvl.spawnPx.x + 40, lvl.spawnPx.y);
  p.facing = 1;
  setKey('KeyD', true);
  step(30);
  const mx0 = p.x;
  tap('KeyJ');
  step(24);
  const movedDuringSwing = p.x - mx0;
  setKey('KeyD', false);
  check('swing while moving keeps moving', movedDuringSwing > 12, `moved=${movedDuringSwing.toFixed(0)}px`);
  step(40);
}

// ------------------------------------------------- F: bow — draw, loose, hit
{
  const e = game.effigies[0];
  teleport(e.x - 80, e.y);
  const cam = game.camera;
  game.input.mouse.x = (e.x - cam.left) * cam.zoom;
  game.input.mouse.y = ((e.y - 16) - cam.top) * cam.zoom;
  // temporarily clear the candle lane between player and effigy
  const lane = lvl.decor.find(d => d.breakable && d.px > p.x && d.px < e.x);
  const laneWas = lane ? lane.broken : true;
  if (lane) lane.broken = true;
  const arrowsBefore = p.arrows;
  setKey('KeyK', true);
  step(54); // ~0.9s draw -> full charge (BOW_DRAW_TIME = 0.8s)
  const wasDrawing = p.drawing === true && p.drawCharge > 0.95;
  setKey('KeyK', false); // release -> loose
  step(2);
  check('holding the bow key draws it (charge builds)', wasDrawing, `charge=${p.drawCharge.toFixed(2)}`);
  check('loosing consumes exactly one arrow', p.arrows === arrowsBefore - 1, `arrows=${p.arrows}`);
  let maxWobble = 0;
  for (let i = 0; i < 40; i++) { step(1); maxWobble = Math.max(maxWobble, Math.abs(e.a), Math.abs(e.av)); }
  check('arrow strikes the effigy', maxWobble > 0.05, `maxWobble=${maxWobble.toFixed(2)}`);
  if (lane) lane.broken = laneWas;
  step(20);
  // empty quiver refuses to draw
  p.arrows = 0;
  setKey('KeyK', true); step(3); setKey('KeyK', false); step(2);
  check('empty quiver cannot draw', p.drawing === false && p.arrows === 0);
  p.arrows = 40;
  step(20);

  // Arrow range must follow the draw: short hold = short lob, full hold = long shot.
  const shootTravel = (frames) => {
    teleport(470, 23 * 16);
    p.arrows = 40; p.st = p.maxst; p.bowCd = 0; p.drawing = false;
    game.arrows.length = 0;
    const e0 = game.effigies[0];
    const e0x = e0.x;
    e0.x = -9999; // keep the training effigy out of the flight path
    const cam2 = game.camera;
    game.input.mouse.x = ((p.x + 220) - cam2.left) * cam2.zoom;
    game.input.mouse.y = ((p.my - 47) - cam2.top) * cam2.zoom; // aim ~12 degrees up
    setKey('KeyK', true); step(frames); setKey('KeyK', false); step(1);
    const a = game.arrows[game.arrows.length - 1];
    if (!a) { e0.x = e0x; return { travel: 0, speed: 0 }; }
    const startX = a.x;
    let maxX = a.x;
    for (let i = 0; i < 150 && !a.dead; i++) { step(1); if (a.x > maxX) maxX = a.x; }
    e0.x = e0x;
    return { travel: maxX - startX, speed: p.lastShotSpeed };
  };
  const weak = shootTravel(12);
  const mid = shootTravel(24);
  const full = shootTravel(48);
  check('arrow speed grows with the draw',
    weak.speed < mid.speed && mid.speed < full.speed && full.speed > mid.speed * 1.5,
    `weak=${weak.speed.toFixed(0)} mid=${mid.speed.toFixed(0)} full=${full.speed.toFixed(0)} px/s`);
  check('arrow range grows with the draw',
    weak.travel > 5 && mid.travel > weak.travel * 1.25 && full.travel > mid.travel * 1.25,
    `travel weak=${weak.travel.toFixed(0)} mid=${mid.travel.toFixed(0)} full=${full.travel.toFixed(0)} px`);
  p.arrows = 40; p.st = p.maxst;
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
  const dAng = p.attackAngles();
  check('down slash sweep stays in the lower hemisphere (never forward)',
    dAng.a0 > 0 && !angleInSweepQA(0, dAng.a0, dAng.a1) && angleInSweepQA(Math.PI / 2, dAng.a0, dAng.a1),
    `a0=${dAng.a0.toFixed(2)} a1=${dAng.a1.toFixed(2)}`);
  setKey('KeyS', false);
  step(50);
  teleport(lvl.spawnPx.x + 40, lvl.spawnPx.y);
  setKey('Space', true); step(9); setKey('Space', false);
  setKey('KeyW', true);
  tap('KeyJ');
  check('airborne + W + attack = upward slash', p.atkDir === 'up', `atkDir=${p.atkDir}`);
  const uAng = p.attackAngles();
  check('up slash sweep stays in the upper hemisphere (never forward)',
    uAng.a1 < 0 && !angleInSweepQA(0, uAng.a0, uAng.a1) && angleInSweepQA(-Math.PI / 2, uAng.a0, uAng.a1),
    `a0=${uAng.a0.toFixed(2)} a1=${uAng.a1.toFixed(2)}`);
  setKey('KeyW', false);
  step(50);
}

// ------------------------------------------------- L: specials — ground-up, heavy charge, spin, sheath
{
  teleport(lvl.spawnPx.x + 40, lvl.spawnPx.y);
  p.st = p.maxst;
  step(40); // let any sheathing finish
  check('sword rests sheathed on the back', p.swordDrawn === 0, `swordDrawn=${p.swordDrawn}`);

  setKey('KeyW', true);
  tap('KeyJ');
  check('grounded + W + attack = upward slash', p.atkDir === 'up' && p.onGround,
    `atkDir=${p.atkDir} onGround=${p.onGround}`);
  setKey('KeyW', false);
  step(60);

  setKey('KeyS', true);
  tap('KeyJ');
  check('grounded + S + attack stays a side swing (not into the dirt)', p.atkDir === 'side',
    `atkDir=${p.atkDir}`);
  const sAng = p.attackAngles();
  check('side swings sweep horizontally (shallow cone around forward)',
    Math.abs(sAng.a0) <= 0.8 && Math.abs(sAng.a1) <= 0.8,
    `a0=${sAng.a0.toFixed(2)} a1=${sAng.a1.toFixed(2)}`);
  setKey('KeyS', false);
  step(60);

  // Heavy: hold attack to full charge, release.
  p.st = p.maxst;
  setKey('KeyJ', true);
  step(40);
  const wasCharged = p.atkCharged === true;
  setKey('KeyJ', false);
  step(2);
  check('holding attack charges a heavy strike (extra stamina)',
    wasCharged && p.atkKind === 'heavy' && p.st < 80,
    `charged=${wasCharged} kind=${p.atkKind} st=${p.st.toFixed(0)}`);
  step(80);

  // Spin: Ctrl + attack whirls 360° and hits behind the Penitent.
  const e2 = game.effigies[0];
  teleport(e2.x + 22, e2.y);
  p.facing = 1;
  p.st = p.maxst;
  const spinSwing = p.swingId;
  setKey('ControlLeft', true);
  tap('KeyJ');
  const kindAfterTap = p.atkKind;
  setKey('ControlLeft', false);
  step(55);
  check('Ctrl + attack spins and hits all around (incl. behind)',
    kindAfterTap === 'spin' && e2.lastSwing === p.swingId && p.swingId > spinSwing,
    `kind=${kindAfterTap} effigy.lastSwing=${e2.lastSwing} swing=${p.swingId}`);
  step(40);
  check('blade returns to the scabbard after swinging', p.swordDrawn === 0,
    `swordDrawn=${p.swordDrawn.toFixed(2)}`);

  // Dash strike: attack out of a roll lunges into a strike that reaches a
  // distant effigy; attack while sprinting also dash-strikes.
  p.st = p.maxst;
  teleport(e2.x - 58, e2.y);
  p.facing = 1;
  const dashSwing = p.swingId;
  tap('KeyC');            // roll toward the effigy
  step(7);
  const wasRolling = p.action === 'roll';
  tap('KeyJ');            // attack mid-roll
  const dashKindRoll = p.atkKind;
  const dashVx = Math.abs(p.vx);
  step(50);
  check('attack out of a roll becomes a dash strike', wasRolling && dashKindRoll === 'dash',
    `wasRolling=${wasRolling} kind=${dashKindRoll} vx=${dashVx.toFixed(0)}`);
  check('dash strike lunges and hits at range', p.swingId > dashSwing && e2.lastSwing === p.swingId,
    `effigy.lastSwing=${e2.lastSwing} swing=${p.swingId}`);

  p.st = p.maxst;
  teleport(lvl.spawnPx.x + 20, lvl.spawnPx.y);
  p.facing = 1;
  setKey('ShiftLeft', true);
  setKey('KeyD', true);
  step(45);
  const sprintVx = Math.abs(p.vx);
  tap('KeyJ');            // attack while sprinting
  const dashKindSprint = p.atkKind;
  setKey('KeyD', false);
  setKey('ShiftLeft', false);
  step(40);
  check('attack while sprinting becomes a dash strike', sprintVx > 88 /* WALK_SPEED 78 + 10 */ && dashKindSprint === 'dash',
    `sprintVx=${sprintVx.toFixed(0)} kind=${dashKindSprint}`);
}

// ------------------------------------------------- I: sword breaks a candle
{
  const it = lvl.decor.find(d => d.breakable && !d.broken);
  teleport(it.px - 22, it.py);
  p.facing = 1;
  tap('KeyJ');
  step(34);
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

// ------------------------------------------------- K: rebindable controls (Settings -> Controls)
{
  tap('Escape'); // pause
  tap('KeyS');   // -> Settings row
  tap('Enter');  // settings main page
  for (let i = 0; i < 5; i++) tap('KeyS'); // -> Controls row (index 5)
  tap('Enter');
  check('settings has a Controls page', game.state === 'settings' && game.settingsPage === 'controls',
    `state=${game.state} page=${game.settingsPage}`);
  tap('KeyS'); tap('KeyS'); // left column twice -> Jump row
  tap('Enter');
  check('selecting Jump starts a key capture', game.rebinding === 'jump', `rebinding=${game.rebinding}`);
  game.input.keyDown('KeyL');
  step(2);
  check('pressed key becomes the new Jump binding', BIND.jump[0] === 'KeyL' && game.rebinding === null,
    `jump=${primaryBinding('jump')}`);
  tap('Escape'); // controls page -> main settings
  tap('Escape'); // settings -> pause
  tap('Escape'); // pause -> play
  teleport(lvl.spawnPx.x, lvl.spawnPx.y);
  tap('KeyL');
  check('rebound key (L) actually jumps', p.vy < -40 || !p.onGround, `vy=${p.vy.toFixed(0)} onGround=${p.onGround}`);
  step(40);
  resetBindings();
  check('reset restores default bindings', primaryBinding('jump') === 'Space' && BIND.attack.includes('MouseLeft'),
    `jump=${primaryBinding('jump')}`);
}

// --------------------------------------- start menu (title screen)
{
  game.state = 'title';
  game.menuSel = 0;
  step(2);
  tap('ArrowDown');
  const selDown = game.menuSel;
  tap('ArrowUp');
  const selUp = game.menuSel;
  check('start menu navigates with up/down', selDown === 1 && selUp === 0,
    `down=${selDown} up=${selUp}`);
  tap('Space'); // confirm "Begin the Pilgrimage"
  check('confirming the start menu begins the game', game.state === 'play');

  game.state = 'title';
  game.menuSel = 0;
  tap('Tab'); // open settings from the start menu
  const inSettings = game.state === 'settings';
  game.applySetting('back'); // Exit/Back in settings
  check('settings opened from start menu exits back to it', inSettings && game.state === 'title',
    `inSettings=${inSettings} state=${game.state}`);
  game.activateTitle('start');
  check('start menu Start activates gameplay', game.state === 'play');
  step(30);
}

// --------------------------------------- music scheduler (headless-safe)
// Without an AudioContext the occasional-music system must stay inert.
{
  let musicOk = true;
  try { game.audio.musicTick(true); game.audio.musicTick(false); } catch (e) { musicOk = false; }
  check('music tick is safe without an AudioContext', musicOk && !game.audio._musicSrc);
}

// ------------------------------------------------- render smoke test
game.render();
check('render() completes without throwing', true);

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
