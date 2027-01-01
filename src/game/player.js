// The Penitent — movement, sword combo (with air up/down attacks), bow &
// arrows, roll, sitting at shrines, and the code-drawn character renderer
// (a hooded, tattered figure with a sword, a longbow and a quiver).

import { clamp, damp, lerp, TAU, withAlpha } from '../core/gfx.js';
import * as K from '../core/constants.js';
import { C } from '../core/theme.js';
import { Arrow } from './arrow.js';

const IDLE_SWORD = 0.15; // blade rests pointing forward, horizontal
const BLADE_LEN = 19;    // long, tapering blade (drawn length in px)

export class Player {
  constructor(game) {
    this.g = game;
    this.w = 9;
    this.h = 24;
    this.maxhp = K.MAX_HP;
    this.maxst = K.MAX_ST;
    this.reset(game.level.spawnPx.x, game.level.spawnPx.y);
  }

  reset(x, y) {
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.facing = 1;
    this.onGround = false;
    this.groundTile = 1;
    this.coyote = 0;
    this.jbuf = 0;
    this.dropT = 0;
    this.action = null;           // null | 'roll' | 'attack'
    this.rollT = 0; this.rollDir = 1; this.rollCd = 0;
    this.airDashUsed = false;     // one air roll/dash until landing
    this.attackT = 0; this.combo = 0; this.queued = false; this.didSwing = false;
    this.atkKind = 'light'; // 'light' | 'heavy' | 'spin'
    this.atkHeld = false; this.atkCharge = 0; this.atkCharged = false;
    this.atkDrawSoundPlayed = false;
    this.swordDrawn = 0;        // 0 = sheathed on back, 1 = in hand
    this.sheathing = false;
    this.attackSwordFrom = 0;   // drawn amount when current swing began
    this.swordDrewFx = false;
    this.bowCd = 0; this.bowPose = 0;
    this.arrows = K.ARROW_MAX;
    this.drawing = false; this.drawCharge = 0;
    this.lastShotSpeed = 0; this.lastShotCharge = 0;
    this.atkDir = 'side';
    this.sitting = false;
    this.ifr = 0;
    this.hp = this.maxhp; this.st = this.maxst;
    this.stDelay = 0;
    this.walkCycle = 0;
    this.stepT = 0;
    this.animState = 'idle';
    this.aimAng = 0;
    this.flash = 0;
    this.dead = false;
    this.landDip = 0;
    this.swingId = 0;
    this._prevTheta = IDLE_SWORD;
    this._angVel = 0;
    this._bladeLag = 0;
    this.tipTrail = []; // blade-tip ribbon points {x,y,t} in player-local space
  }

  get mx() { return this.x; }
  get my() { return this.y - 14; } // torso height, used for fx / aim

  // ------------------------------------------------------------- update ---

  update(dt) {
    const g = this.g, input = g.input, lvl = g.level;
    if (this.dead) {
      this.vy = Math.min(this.vy + K.GRAV * dt, K.MAX_FALL);
      this.moveAndCollide(dt);
      return;
    }

    this.t = (this.t || 0) + dt;
    this.coyote -= dt; this.jbuf -= dt; this.rollCd -= dt;
    this.bowCd -= dt; this.bowPose -= dt; this.ifr -= dt; this.dropT -= dt;
    this.stDelay -= dt; this.flash -= dt;

    const ax = input.axis();
    const sprint = input.isDown('sprint');

    // Sheathing after a swing ends (blade slides home over ~0.22s), and
    // drawing the sword while an attack is being charged.
    if (this.sheathing && this.action !== 'attack') {
      this.swordDrawn = Math.max(0, this.swordDrawn - dt / 0.22);
      if (this.swordDrawn <= 0) this.sheathing = false;
    }
    if (this.atkHeld && this.swordDrawn < 1) {
      this.swordDrawn = Math.min(1, this.swordDrawn + dt / 0.18);
      if (this.swordDrawn > 0.03 && !this.atkDrawSoundPlayed) {
        this.atkDrawSoundPlayed = true;
        g.audio.drawSword();
      }
    }

    // ---------------- action state machines
    if (this.action === 'roll') {
      this.rollT -= dt;
      const k = Math.max(0, this.rollT / K.ROLL_TIME);
      this.vx = this.rollDir * K.ROLL_SPEED * (0.5 + 0.5 * k);
      // Air rolls hang briefly (reduced gravity) so the dash feels like a
      // dodge through the air instead of a faster fall.
      const gravK = this.onGround || this.coyote > 0 ? 1 : 0.32;
      this.vy = Math.min(this.vy + K.GRAV * gravK * dt, K.MAX_FALL);
      if (Math.random() < 0.5) {
        g.particles.add({
          x: this.x - this.rollDir * 4, y: this.y - 2,
          vx: -this.rollDir * 14 + (Math.random() - 0.5) * 12, vy: -8 - Math.random() * 10,
          g: 60, drag: 2, life: 0.5, size: 1.6, color: '#3a4058', alpha: 0.5,
        });
      }
      if (this.rollT <= 0) { this.action = null; this.rollCd = K.ROLL_COOLDOWN; }
    } else if (this.action === 'attack') {
      this.attackT += dt;
      const c = this.attackSpec();
      const w = this.attackWindup();
      // Blade slides out of the scabbard during an extended first windup.
      if (this.combo === 0 && this.attackSwordFrom < 1) {
        const dp = clamp(this.attackT / Math.max(0.01, w * 0.72), 0, 1);
        this.swordDrawn = lerp(this.attackSwordFrom, 1, easeOut(dp));
        if (this.swordDrawn >= 0.55 && !this.swordDrewFx) {
          this.swordDrewFx = true;
          g.particles.burst(this.x + this.facing * 2, this.y - 19, 6, {
            speed: 26, life: 0.35, size: 1.1, color: '#ffd98a', g: 60, spread: TAU, glow: true,
          });
        }
      } else {
        this.swordDrawn = 1;
      }
      // Movement continues while swinging if a direction is held (capped,
      // slower for heavy/spin); with no input the Penitent plants his feet
      // instead of lunging forward.
      const moveCap = this.atkKind === 'dash' ? 320 :
        (sprint ? K.SPRINT_SPEED : K.WALK_SPEED) *
        (this.atkKind === 'heavy' ? 0.45 : this.atkKind === 'spin' ? 0.65 : 1);
      if (ax !== 0) {
        const acc = this.onGround ? K.GROUND_ACCEL * 0.85 : K.AIR_ACCEL;
        this.vx += ax * acc * dt;
        this.vx = clamp(this.vx, -moveCap, moveCap);
        this.facing = ax;
      } else {
        // Dash strikes glide on their momentum instead of planting instantly.
        const dashGlide = this.atkKind === 'dash' && this.attackT < w + c.active + 0.12;
        this.vx = damp(this.vx, 0, dashGlide ? 3.5 : this.onGround ? 16 : 2, dt);
        if (Math.abs(this.vx) < 1) this.vx = 0;
      }
      this.vy = Math.min(this.vy + K.GRAV * dt, K.MAX_FALL);

      if (!this.didSwing && this.attackT >= w) {
        this.didSwing = true;
        g.spawnSlash(this);
        g.camera.shake(c.shake);
        if (this.atkDir === 'down') this.vy = Math.min(this.vy + 70, K.MAX_FALL);
        if (this.atkDir === 'up') this.vy -= 26;
      }
      if (this.queued && this.attackT >= w + c.active + c.recover * 0.45) {
        this.startAttack(this.combo + 1);
      } else if (this.attackT >= w + c.active + c.recover) {
        this.action = null;
        this.combo = 0;
        this.queued = false;
        this.atkKind = 'light';
        this.sheathing = true; // blade returns to the scabbard
      }
    } else {
      const sprintMax = sprint && !this.drawing;
      const max = (sprintMax ? K.SPRINT_SPEED : K.WALK_SPEED) *
        (this.drawing ? 0.5 : this.atkHeld ? 0.55 : 1);
      if (ax !== 0) {
        const acc = this.onGround ? K.GROUND_ACCEL : K.AIR_ACCEL;
        this.vx += ax * acc * dt;
        if (this.onGround) {
          this.vx = clamp(this.vx, -max, max);
        } else if (Math.abs(this.vx) > K.SPRINT_SPEED) {
          this.vx = clamp(this.vx, -K.SPRINT_SPEED, K.SPRINT_SPEED);
        }
        this.facing = ax;
      } else if (this.onGround) {
        this.vx = damp(this.vx, 0, 18, dt);
        if (Math.abs(this.vx) < 2) this.vx = 0;
      } else {
        this.vx = damp(this.vx, 0, 0.5, dt);
      }
      this.vy = Math.min(this.vy + K.GRAV * dt, K.MAX_FALL);
    }

    // ---------------- triggers
    if (input.pressed('jump')) this.jbuf = K.JUMP_BUFFER;

    if (this.jbuf > 0 && this.action !== 'roll') {
      if (input.isDown('down') && this.onGround && this.groundTile === 2) {
        this.dropT = 0.2;
        this.y += 2.5;
        this.onGround = false;
        this.coyote = 0;
        this.jbuf = 0;
      } else if (this.onGround || this.coyote > 0) {
        this.vy = -K.JUMP_VEL;
        this.onGround = false;
        this.coyote = 0;
        this.jbuf = 0;
        g.audio.jump();
        g.particles.burst(this.x, this.y, 6, {
          angle: -Math.PI / 2, spread: 1.6, speed: 22, life: 0.45,
          size: 1.5, color: '#39405c', g: 60,
        });
      }
    }

    const atkPressed = input.pressed('attack'); // LMB is part of the binding
    const atkReleased = input.released('attack');

    // Spin attack: attack while holding Ctrl (special binding) or the roll
    // key — a 360° whirl. Checked before roll so the chord wins over a roll.
    let spinStarted = false;
    if (atkPressed && !this.action && (input.isDown('special') || input.isDown('roll'))) {
      if (this.st >= K.SPIN_COST) {
        this.drawing = false;
        this.atkHeld = false; this.atkCharge = 0; this.atkCharged = false;
        this.startAttack(0, 'spin');
        spinStarted = true;
      } else {
        g.audio.denied();
      }
    }

    const canRoll = this.onGround || this.coyote > 0 || !this.airDashUsed;
    if (!spinStarted && input.pressed('roll') && !this.action && canRoll && this.rollCd <= 0 && this.st >= K.ROLL_COST) {
      this.drawing = false;
      this.atkHeld = false; this.atkCharge = 0; this.atkCharged = false;
      this.action = 'roll';
      this.rollT = K.ROLL_TIME;
      this.rollDir = ax !== 0 ? ax : this.facing;
      this.facing = this.rollDir;
      if (!this.onGround && this.coyote <= 0) {
        this.airDashUsed = true;      // one air dash per jump
        this.vy *= 0.25;               // flatten the arc for the dash
      }
      this.st -= K.ROLL_COST;
      this.stDelay = K.ST_REGEN_DELAY;
      this.ifr = Math.max(this.ifr, K.ROLL_IFRAMES);
      g.audio.roll();
      g.camera.shake(0.07);
    }

    if (atkPressed && this.drawing) this.drawing = false; // cancel the draw

    // Dash strike: attack out of a roll/dash, or while sprinting — a fast
    // lunging cut that rides the momentum (fires on the press, like spin).
    let dashStarted = false;
    const dashTrigger = atkPressed && !spinStarted && !this.drawing &&
      (this.action === 'roll' ||
        (!this.action && this.onGround && sprint && Math.abs(this.vx) > K.WALK_SPEED + 10));
    if (dashTrigger) {
      if (this.st >= K.DASH_COST) {
        this.atkHeld = false; this.atkCharge = 0; this.atkCharged = false;
        this.startAttack(0, 'dash');
        dashStarted = true;
      } else {
        g.audio.denied();
      }
    }

    if (!spinStarted && !dashStarted && atkPressed) {
      if (this.action === 'attack') {
        // Queue the next light combo swing (heavy/spin don't chain).
        if (this.atkKind === 'light') {
          const c = this.attackSpec();
          if (this.attackT > this.attackWindup() + c.active * 0.4 && this.combo < K.COMBO.length - 1) this.queued = true;
        }
      } else if (!this.action && this.st >= K.ATTACK_COST) {
        // Begin charging: tap-release = light swing, hold-release = heavy.
        this.atkHeld = true;
        this.atkCharge = 0;
        this.atkCharged = false;
        this.atkDrawSoundPlayed = false;
        this.sheathing = false;
      }
    }

    if (this.atkHeld) {
      if (atkReleased) {
        this.atkHeld = false;
        if (!this.action) {
          if (this.atkCharged && this.st >= K.HEAVY_COST) this.startAttack(0, 'heavy');
          else if (this.st >= K.ATTACK_COST) this.startAttack(0, 'light');
          else g.audio.denied();
        }
        this.atkCharge = 0;
        this.atkCharged = false;
      } else if (input.isDown('attack')) {
        this.atkCharge = clamp(this.atkCharge + dt / K.HEAVY_CHARGE_TIME, 0, 1);
        if (this.atkCharge >= 1 && !this.atkCharged) {
          this.atkCharged = true;
          g.audio.chargeFull();
          g.particles.burst(this.x + this.facing * 10, this.my - 4, 8, {
            speed: 30, life: 0.4, size: 1.2, color: '#ffd98a', g: 40, spread: TAU, glow: true,
          });
        }
      } else {
        // Release edge was missed (e.g. sat down mid-charge): cancel quietly.
        this.atkHeld = false;
        this.atkCharge = 0;
        this.atkCharged = false;
      }
    }

    const bowPressed = input.pressed('bow'); // RMB is part of the binding
    const bowReleased = input.released('bow');
    if (bowPressed && !this.drawing && this.action !== 'roll') {
      if (this.arrows <= 0) {
        this.bowCd = 0.3;
        g.audio.denied();
        g.hud.toast('No arrows — rest at a shrine.', 1.6);
      } else if (this.bowCd <= 0 && this.st >= K.BOW_COST) {
        this.drawing = true;
        this.drawCharge = 0;
        this.atkHeld = false; this.atkCharge = 0; this.atkCharged = false;
        this.sheathing = true; // sword goes back to its scabbard for the bow
        g.audio.draw();
      }
    }
    if (this.drawing) {
      this.drawCharge = clamp(this.drawCharge + dt / K.BOW_DRAW_TIME, 0, 1);
      const mw = g.mouseWorld();
      let ang = Math.atan2(mw.y - this.my, mw.x - this.x);
      if (Math.abs(mw.x - this.x) < 3) ang = this.facing > 0 ? 0 : Math.PI;
      this.aimAng = ang;
      this.facing = mw.x < this.x ? -1 : 1;
      if (bowReleased) {
        this.drawing = false;
        // The loose follows the draw exactly: a tap shoots a weak lob,
        // a long hold shoots at full speed.
        this.fireArrow(this.drawCharge);
        this.drawCharge = 0;
      }
    }

    // ---------------- integrate & collide
    const wasGround = this.onGround;
    const fallV = this.vy;
    this.moveAndCollide(dt);

    if (!wasGround && this.onGround) {
      const hard = fallV > 240;
      g.particles.burst(this.x, this.y, hard ? 12 : 6, {
        angle: -Math.PI / 2, spread: 2.2, speed: hard ? 34 : 20, life: 0.5,
        size: 1.6, color: '#39405c', g: 80,
      });
      if (hard) {
        g.audio.land();
        g.camera.shake(0.12);
        this.landDip = 0.12;
      }
    }
    if (this.onGround) { this.coyote = K.COYOTE_TIME; this.airDashUsed = false; }

    // ---------------- stamina
    if (this.stDelay <= 0 && this.action !== 'attack' && this.action !== 'roll') {
      this.st = Math.min(this.maxst, this.st + K.ST_REGEN * dt);
    }

    // ---------------- ambience / steps
    if (this.onGround && Math.abs(this.vx) > 20) {
      this.walkCycle += Math.abs(this.vx) * dt * 0.085;
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.stepT = 0.26;
        g.audio.step();
        g.particles.add({
          x: this.x - this.facing * 3, y: this.y - 1,
          vx: -this.facing * 6, vy: -6, g: 40, drag: 2,
          life: 0.4, size: 1.2, color: '#2c3350', alpha: 0.5,
        });
      }
    } else {
      this.walkCycle = damp(this.walkCycle, Math.round(this.walkCycle / Math.PI) * Math.PI, 8, dt);
    }
    this.landDip = Math.max(0, this.landDip - dt);

    // ---------------- animation state
    if (this.action === 'roll') this.animState = 'roll';
    else if (this.action === 'attack') this.animState = 'attack';
    else if (!this.onGround) this.animState = this.vy < 0 ? 'jump' : 'fall';
    else if (Math.abs(this.vx) > 12) this.animState = (sprint && Math.abs(this.vx) > K.WALK_SPEED + 10) ? 'sprint' : 'walk';
    else this.animState = 'idle';

    // Swing kinematics: the blade's angular velocity drives its whip flex
    // (see the bent-blade stations in draw()).
    const thNow = this.swordTheta();
    let dTh = thNow - this._prevTheta;
    dTh = Math.atan2(Math.sin(dTh), Math.cos(dTh));
    const instVel = dt > 0 ? clamp(dTh / dt, -45, 45) : 0;
    this._angVel = lerp(this._angVel, instVel, 0.45);
    this._bladeLag = clamp(this._angVel * 0.021, -0.5, 0.5);
    this._prevTheta = thNow;
  }

  // Current swing spec (light combo / heavy / spin).
  attackSpec() {
    if (this.atkKind === 'heavy') return K.HEAVY;
    if (this.atkKind === 'spin') return K.SPIN;
    if (this.atkKind === 'dash') return K.DASH_STRIKE;
    return K.COMBO[this.combo] || K.COMBO[0];
  }

  // Windup incl. the extra beat while the blade leaves the scabbard.
  attackWindup() {
    const sp = this.attackSpec();
    let w = sp.windup;
    if (this.combo === 0 && this.attackSwordFrom < 0.5) w += K.SWORD_DRAW_TIME * (this.atkKind === 'dash' ? 0.45 : 1);
    return w;
  }

  // Sword angles for the current swing. Local angles: 0 = facing,
  // -PI/2 = up, +PI/2 = down. Air up/down sweeps stay in their hemisphere
  // (never through "forward"); W also works as an up-slash from the ground,
  // while S from the ground stays a normal side swing (it would hit dirt).
  // `w0` is the windup pose the blade eases from.
  attackAngles() {
    const c = this.attackSpec();
    if (this.atkKind === 'spin') return { a0: -Math.PI, a1: Math.PI, w0: -Math.PI, r: c.r };
    if (this.atkKind === 'dash') return { a0: -0.35, a1: 0.45, w0: IDLE_SWORD, r: c.r };
    if (this.atkDir === 'up') return { a0: -0.55, a1: -2.25, w0: 1.05, r: c.r };
    if (this.atkDir === 'down') return { a0: 0.55, a1: 2.25, w0: -1.05, r: c.r };
    if (this.atkKind === 'heavy') return { a0: -0.8, a1: 0.8, w0: 0.45, r: c.r };
    return { a0: c.a0, a1: c.a1, w0: IDLE_SWORD, r: c.r };
  }

  // Blade angle for the current pose. Attack phases use flowing eases: the
  // windup draws back with easeInOut anticipation, the strike accelerates
  // through the cut like a whip, and the recover settles back to idle.
  swordTheta() {
    if (this.action === 'attack') {
      const c = this.attackSpec();
      const ang = this.attackAngles();
      const t = this.attackT;
      const w = this.attackWindup();
      // Recover to the idle angle nearest the swing's end (an up slash ends
      // at -2.25, so it eases to IDLE-TAU rather than sweeping back through
      // "forward" again).
      const idleEnd = IDLE_SWORD + TAU * Math.round((ang.a1 - IDLE_SWORD) / TAU);
      if (t < w) return lerp(ang.w0 !== undefined ? ang.w0 : IDLE_SWORD, ang.a0, easeInOut(t / Math.max(0.01, w)));
      if (t < w + c.active) return lerp(ang.a0, ang.a1, strikeEase((t - w) / c.active));
      return lerp(ang.a1, idleEnd, easeOut((t - w - c.active) / c.recover));
    }
    if (this.atkHeld) {
      // Charging pose: blade raised (or high with W held), trembling at full charge.
      let th = this.g.input.isDown('up') ? -1.85 : -0.55 + Math.sin(this.walkCycle) * 0.03;
      if (this.atkCharged) th += Math.sin(this.t * 45) * 0.035;
      return th;
    }
    if (!this.onGround) return 0.35;
    if (Math.abs(this.vx) > 12) return IDLE_SWORD + Math.sin(this.walkCycle) * 0.14;
    return IDLE_SWORD;
  }

  startAttack(i, kind = 'light') {
    const g = this.g;
    this.swingId++;
    if (kind === 'spin' || kind === 'dash') this.atkDir = 'side';
    else if (g.input.isDown('up')) this.atkDir = 'up'; // ground or air
    else if (!this.onGround && g.input.isDown('down')) this.atkDir = 'down';
    else this.atkDir = 'side';
    this.atkKind = kind;
    this.action = 'attack';
    this.combo = i;
    this.attackT = 0;
    this.queued = false;
    this.didSwing = false;
    // First swing of a sequence starts from the scabbard; combo follow-ups
    // already have the blade in hand.
    this.attackSwordFrom = i === 0 ? this.swordDrawn : 1;
    this.swordDrewFx = this.attackSwordFrom >= 0.55;
    this.sheathing = false;
    const cost = kind === 'heavy' ? K.HEAVY_COST : kind === 'spin' ? K.SPIN_COST : kind === 'dash' ? K.DASH_COST : K.ATTACK_COST;
    this.st -= cost;
    this.stDelay = K.ST_REGEN_DELAY;
    const ax = g.input.axis();
    if (ax !== 0) this.facing = ax;
    if (kind === 'dash') {
      // Ride the momentum: a burst of forward speed that decays through the
      // strike (see the attack movement code) — the one intentional lunge,
      // always triggered by the player's own roll/sprint.
      this.vx = this.facing * 240;
      if (!this.onGround) this.vy *= 0.35;
      g.particles.burst(this.x - this.facing * 6, this.my, 8, {
        speed: 30, life: 0.35, size: 1.4, color: '#39405c', g: 60, spread: TAU,
      });
    }
    if (this.attackSwordFrom < 1 && !this.atkDrawSoundPlayed) g.audio.drawSword();
    this.atkDrawSoundPlayed = false;
    g.audio.swing(kind === 'heavy' ? 2 : (kind === 'spin' || kind === 'dash') ? 1 : i);
  }

  arrowSpeed(charge) {
    return K.arrowSpeedForCharge(clamp(charge, 0, 1));
  }

  bowOrigin() {
    return {
      x: this.x + Math.cos(this.aimAng) * 12,
      y: this.my + Math.sin(this.aimAng) * 12,
    };
  }

  fireArrow(charge = 1) {
    const g = this.g;
    if (this.arrows <= 0) return;
    const c = clamp(charge, 0, 1);
    const speed = this.arrowSpeed(c);
    const o = this.bowOrigin();
    g.arrows.push(new Arrow(o.x, o.y, Math.cos(this.aimAng) * speed, Math.sin(this.aimAng) * speed, c));
    this.lastShotSpeed = speed;
    this.lastShotCharge = c;
    this.arrows--;
    this.bowCd = K.BOW_COOLDOWN;
    this.bowPose = 0.3;
    this.st -= K.BOW_COST;
    this.stDelay = K.ST_REGEN_DELAY;
    g.audio.bow(c);
    g.camera.shake(0.04 + c * 0.05);
  }

  // Walks (real physics + walk animation) toward a shrine seat point.
  // Returns true once arrived on the ground at the target. Used instead of
  // teleporting the Penitent onto the bench when resting is chosen.
  walkToSeat(dt, tx, ty) {
    const g = this.g;
    const dx = tx - this.x;
    const speed = 68;
    this.vx = clamp(dx * 5, -speed, speed);
    if (Math.abs(dx) < 1.2) this.vx = 0;
    if (dx < -0.5) this.facing = -1;
    else if (dx > 0.5) this.facing = 1;
    this.vy = Math.min(this.vy + K.GRAV * dt, K.MAX_FALL);
    this.moveAndCollide(dt);
    this.coyote = this.onGround ? K.COYOTE_TIME : Math.max(0, this.coyote - dt);
    if (this.onGround && Math.abs(this.vx) > 5) {
      this.walkCycle += Math.abs(this.vx) * dt * 0.085;
      this.animState = 'walk';
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.stepT = 0.26;
        g.audio.step();
        g.particles.add({
          x: this.x - this.facing * 3, y: this.y - 1,
          vx: -this.facing * 6, vy: -6, g: 40, drag: 2,
          life: 0.4, size: 1.2, color: '#2c3350', alpha: 0.5,
        });
      }
    } else {
      this.animState = this.onGround ? 'idle' : (this.vy < 0 ? 'jump' : 'fall');
    }
    return this.onGround && Math.abs(tx - this.x) <= 1.6 && Math.abs(ty - this.y) <= 2;
  }

  damage(n, dir) {
    if (this.ifr > 0 || this.dead) return;
    this.hp -= n;
    this.ifr = 0.8;
    this.flash = 0.2;
    this.vx = dir * 120;
    this.vy = -120;
    this.action = null;
    this.drawing = false;
    this.atkHeld = false; this.atkCharge = 0; this.atkCharged = false;
    this.atkKind = 'light';
    if (this.swordDrawn > 0) this.sheathing = true;
    this.g.audio.hurt();
    this.g.camera.shake(0.3);
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      this.g.onPlayerDeath();
    }
  }

  // ----------------------------------------------------------- physics ---

  moveAndCollide(dt) {
    const lvl = this.g.level;
    // X axis
    this.x += this.vx * dt;
    this.collide(true);
    // Y axis
    const prevBottom = this.y;
    this.y += this.vy * dt;
    this.onGround = false;
    const gt = this.groundTile;
    this.groundTile = 0;
    this.collide(false, prevBottom);
    if (this.onGround) this.groundTile = gt || 1;
  }

  // Step up onto a ledge at most one tile above the feet (stairs feel).
  tryStepUp(tileTop) {
    if (!this.onGround || this.vy < 0) return false;
    const lift = this.y - tileTop;
    if (lift <= 0 || lift > 16.5) return false;
    const lvl = this.g.level;
    const x0 = Math.floor((this.x - this.w / 2) / 16);
    const x1 = Math.floor((this.x + this.w / 2) / 16);
    const y0 = Math.floor((tileTop - this.h) / 16);
    const y1 = Math.floor((tileTop - 0.01) / 16);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (lvl.get(tx, ty) === 1) return false;
      }
    }
    this.y = tileTop;
    return true;
  }

  collide(isX, prevBottom) {
    const lvl = this.g.level;
    const w = this.w, h = this.h;
    const x0 = Math.floor((this.x - w / 2) / 16);
    const x1 = Math.floor((this.x + w / 2 - 0.01) / 16);
    const y0 = Math.floor((this.y - h) / 16);
    const y1 = Math.floor((this.y - 0.01) / 16);

    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const v = lvl.get(tx, ty);
        const tileTop = ty * 16;
        if (v === 1) {
          if (isX) {
            if (this.vx > 0 && this.x + w / 2 > tx * 16 && this.x < tx * 16) {
              if (!this.tryStepUp(tileTop)) {
                this.x = tx * 16 - w / 2;
                this.vx = 0;
              }
            } else if (this.vx < 0 && this.x - w / 2 < tx * 16 + 16 && this.x > tx * 16 + 16) {
              if (!this.tryStepUp(tileTop)) {
                this.x = tx * 16 + 16 + w / 2;
                this.vx = 0;
              }
            }
          } else {
            if (this.vy >= 0 && prevBottom <= tileTop + 8 && this.y > tileTop && this.y - h < tileTop) {
              this.y = tileTop;
              this.vy = 0;
              this.onGround = true;
            } else if (this.vy < 0 && this.y - h < tileTop + 16 && prevBottom - h >= tileTop + 16) {
              this.y = tileTop + 16 + h;
              this.vy = 0;
            }
          }
        } else if (v === 2 && !isX && this.dropT <= 0) {
          // one-way platform: land only when falling onto its top edge
          if (this.vy >= 0 && prevBottom <= tileTop + 0.6 && this.y >= tileTop && this.y - h < tileTop + 8) {
            this.y = tileTop;
            this.vy = 0;
            this.onGround = true;
            this.groundTile = 2;
          }
        }
      }
    }
  }

  // ------------------------------------------------------------- draw -----

  draw(ctx, time) {
    const x = ctx;
    const p = this;

    // shadow
    x.fillStyle = 'rgba(0,0,0,0.4)';
    x.beginPath();
    x.ellipse(p.x, p.y + 1.5, 8, 2.2, 0, 0, TAU);
    x.fill();

    x.save();
    x.translate(Math.round(p.x), Math.round(p.y));

    if (this.action === 'roll') {
      this.drawRoll(x, time);
      x.restore();
      return;
    }
    if (this.sitting) {
      this.drawSit(x, time);
      x.restore();
      return;
    }

    x.scale(p.facing, 1);

    // Air directional attacks lean the whole body into the swing: an up
    // slash arcs overhead with the body rearing back, a down slash dives
    // head-first toward the ground.
    if (this.action === 'attack' && this.atkDir !== 'side') {
      const c0 = this.attackSpec();
      const prog = clamp(this.attackT / Math.max(0.01, this.attackWindup() + c0.active), 0, 1);
      const amt = Math.sin(prog * Math.PI);
      x.rotate((this.atkDir === 'up' ? -0.1 : 0.17) * amt);
    } else if (this.action === 'attack' && this.atkKind !== 'spin') {
      // Side swings shift the whole body's weight: a slight counter-rotation
      // during the windup, then driving through the strike and settling.
      const c0 = this.attackSpec();
      const an = this.attackAngles();
      const sgn = Math.sign(an.a1 - an.a0) || 1;
      const w = this.attackWindup(), t = this.attackT;
      let lean = 0;
      if (t < w) lean = -0.035 * easeInOut(clamp(t / Math.max(0.01, w), 0, 1));
      else if (t < w + c0.active) lean = lerp(-0.035, 0.075, strikeEase((t - w) / c0.active));
      else lean = lerp(0.075, 0, easeOut((t - w - c0.active) / c0.recover));
      x.rotate(sgn * lean);
    }

    const st = this.animState;
    const walking = st === 'walk' || st === 'sprint';
    const ph = this.walkCycle;
    const bob = walking ? -Math.abs(Math.sin(ph)) * 1.1 : Math.sin(time * 2.1) * 0.45;
    const dip = this.landDip > 0 ? 1.5 : 0;
    const flash = this.flash > 0 && Math.floor(time * 30) % 2 === 0;
    const robeMain = flash ? '#e8e4da' : C.robe1;
    const robeDark = flash ? '#cfcaba' : C.robe0;
    const robeLite = flash ? '#ffffff' : C.robe2;

    const legSwing = walking ? Math.sin(ph) * 1.4 : 0;
    const airbone = !this.onGround && this.action === null;

    // ---- arrow quiver on the back (hidden while drawing)
    if (!this.drawing && this.bowPose <= 0) {
      this.drawQuiver(x, bob);
    }

    // ---- longbow carried low in the off hand (hidden while drawing)
    if (!this.drawing && this.bowPose <= 0) {
      x.save();
      x.translate(-4.5, -11 + bob * 0.4);
      x.rotate(1.15 + Math.sin(time * 2 + ph) * 0.05);
      x.scale(0.8, 0.8);
      this.drawBow(x, 0);
      x.restore();
    }

    // ---- cape
    const capeTx = -7.5 - clamp(Math.abs(this.vx) * 0.02, 0, 3.5) + Math.sin(time * 3.1) * 1.1;
    const capeTy = -2.5 + clamp(this.vy * 0.012, -2.5, 2);
    x.fillStyle = flash ? '#e8e4da' : C.cape;
    x.beginPath();
    x.moveTo(-1, -20 + bob);
    x.lineTo(-4.5, -19 + bob);
    x.lineTo(capeTx, capeTy);
    x.lineTo(capeTx + 2.5, capeTy + 1.5);
    x.lineTo(-1.5, -7);
    x.closePath();
    x.fill();
    x.fillStyle = flash ? '#cfcaba' : C.capeDark;
    x.beginPath();
    x.moveTo(-4.5, -19 + bob);
    x.lineTo(capeTx, capeTy);
    x.lineTo(capeTx + 1.5, capeTy + 1);
    x.lineTo(-3, -10);
    x.closePath();
    x.fill();
    // woven trim dots down the cape edge
    x.fillStyle = flash ? '#fff' : C.goldDim;
    x.globalAlpha = 0.8;
    for (let i = 0; i < 4; i++) {
      x.fillRect(-4.2 - i * 0.7, -16 + i * 3.4, 1, 1);
    }
    x.globalAlpha = 1;

    // ---- robe
    x.fillStyle = robeMain;
    x.beginPath();
    x.moveTo(-4, -20 + bob);
    x.lineTo(4, -20 + bob);
    x.lineTo(5, -13 + bob * 0.5);
    x.lineTo(6, -6);
    x.lineTo(7, -2);
    x.lineTo(5, -0.5 + dip);
    x.lineTo(3, -1.5);
    x.lineTo(1, -0.5 + dip);
    x.lineTo(-1, -1.5);
    x.lineTo(-3, -0.5 + dip);
    x.lineTo(-5, -1.5);
    x.lineTo(-6.5, -2);
    x.closePath();
    x.fill();
    // shaded side
    x.fillStyle = robeDark;
    x.beginPath();
    x.moveTo(1, -20 + bob);
    x.lineTo(4, -20 + bob);
    x.lineTo(5, -13 + bob * 0.5);
    x.lineTo(6, -6);
    x.lineTo(7, -2);
    x.lineTo(4, -1);
    x.lineTo(2.5, -7);
    x.lineTo(1.5, -14);
    x.closePath();
    x.fill();
    // folds
    x.fillStyle = robeDark;
    x.globalAlpha = 0.55;
    x.fillRect(-2.5, -16, 1, 11);
    x.fillRect(1.5, -15, 1, 9);
    x.globalAlpha = 1;
    // moonlit thread highlights on the folds
    x.fillStyle = robeLite;
    x.globalAlpha = 0.5;
    x.fillRect(-3.4, -15, 0.7, 7);
    x.fillRect(0.8, -14, 0.7, 6);
    x.globalAlpha = 1;
    // frayed hem points
    x.fillStyle = robeMain;
    for (const hx of [-4.5, -1.5, 1.5, 4.5]) {
      x.beginPath();
      x.moveTo(hx, -1.2);
      x.lineTo(hx + 0.9, -1.2);
      x.lineTo(hx + 0.45, 0.6);
      x.closePath();
      x.fill();
    }

    // ---- belt + buckle
    x.fillStyle = '#3a2c1e';
    x.fillRect(-4.5, -11 + bob * 0.5, 9, 1.6);
    x.fillStyle = C.gold;
    x.fillRect(1.5, -11 + bob * 0.5, 2, 1.6);
    // belt pouch on the hip
    x.fillStyle = '#4a3421';
    x.fillRect(-5.2, -10.6 + bob * 0.5, 3, 3.4);
    x.fillStyle = C.goldDim;
    x.fillRect(-5.2, -10.6 + bob * 0.5, 3, 0.8);
    // diagonal chest strap
    x.strokeStyle = '#3a2c1e';
    x.lineWidth = 1.4;
    x.beginPath();
    x.moveTo(-3, -19.5 + bob);
    x.lineTo(3, -13.5 + bob * 0.6);
    x.stroke();

    // ---- chest
    x.fillStyle = robeLite;
    x.beginPath();
    x.ellipse(0, -21 + bob, 5, 2.6, 0, 0, TAU);
    x.fill();
    x.fillRect(-4, -23 + bob, 8, 3);
    // emblem
    x.fillStyle = C.gold;
    x.globalAlpha = 0.85;
    x.fillRect(0, -19.5 + bob, 1, 3);
    x.fillRect(-1, -18.5 + bob, 3, 1);
    x.globalAlpha = 1;

    // ---- boots
    x.fillStyle = flash ? '#e8e4da' : C.boot;
    if (airbone) {
      x.fillRect(-3, -4.5, 3, 3);
      x.fillRect(0.5, -4.5, 3, 3);
    } else {
      const liftL = walking ? Math.max(0, Math.sin(ph)) * 1.2 : 0;
      const liftR = walking ? Math.max(0, -Math.sin(ph)) * 1.2 : 0;
      x.fillRect(-3 + legSwing, -3 - liftL, 3, 3);
      x.fillRect(0.5 - legSwing, -3 - liftR, 3, 3);
    }

    // ---- hood + face
    const headBob = bob + (walking ? Math.abs(Math.sin(ph)) * 0.4 : 0);
    x.fillStyle = robeLite;
    x.beginPath();
    x.moveTo(-4, -22 + headBob);
    x.lineTo(4, -22 + headBob);
    x.lineTo(3, -27 + headBob);
    x.lineTo(1, -31 + headBob);
    x.lineTo(-1, -28 + headBob);
    x.lineTo(-3, -26 + headBob);
    x.closePath();
    x.fill();
    // hood rim light
    x.fillStyle = flash ? '#fff' : C.stoneEdge;
    x.globalAlpha = 0.7;
    x.fillRect(-4, -22 + headBob, 8, 0.8);
    x.globalAlpha = 1;
    // gold stitching along the hood rim
    x.fillStyle = flash ? '#fff' : C.gold;
    x.globalAlpha = 0.9;
    for (const sx of [-3, -1, 1, 3]) x.fillRect(sx, -22.8 + headBob, 1, 1);
    x.globalAlpha = 1;
    // void face
    x.fillStyle = '#04050a';
    x.beginPath();
    x.moveTo(0, -22 + headBob);
    x.lineTo(3.5, -22 + headBob);
    x.lineTo(2.6, -26 + headBob);
    x.lineTo(0, -27 + headBob);
    x.closePath();
    x.fill();
    // eye
    x.fillStyle = C.eye;
    x.fillRect(1.6, -24.4 + headBob, 1.3, 1);

    // ---- sword arm (the blade lives in its back scabbard until drawn)
    const c = this.action === 'attack' ? this.attackSpec() : null;
    const ang = this.attackAngles();
    const theta = this.swordTheta();

    let handX = 4.5, handY = -12 + bob;
    if (this.action === 'attack' && this.atkDir === 'side' && c) {
      // The hand itself sweeps through the cut: the pivot orbits with the
      // blade direction and extends at the strike's heart, so the arm drives
      // a curved arc instead of the blade rotating on a fixed wrist pin.
      handX += Math.cos(theta) * 1.5;
      handY += Math.sin(theta) * 1.5;
      const w = this.attackWindup();
      if (this.attackT >= w && this.attackT < w + c.active) {
        handX += Math.sin(((this.attackT - w) / c.active) * Math.PI) * 1.6;
      }
    }
    if (this.action === 'attack' && this.atkDir !== 'side') {
      const prog = clamp(this.attackT / Math.max(0.01, this.attackWindup() + c.active), 0, 1);
      const e = easeOut(prog);
      if (this.atkDir === 'up') { handY = lerp(handY, -20.5 + bob, e); handX = lerp(handX, 3, e); }
      else { handY = lerp(handY, -4.5 + bob, e); handX = lerp(handX, 5.5, e); }
    }

    // Grip pose from the drawn amount: stage A slides the blade out of the
    // scabbard mouth, stage B carries grip+blade into the swinging hand.
    const mouth = { x: 2, y: -19 + bob };
    const sheatheAng = -1.05;
    let gripX = handX, gripY = handY, bladeAng = theta, bladeLen = BLADE_LEN;
    const pDraw = clamp(this.swordDrawn, 0, 1);
    if (pDraw < 0.999) {
      this.drawScabbard(x, bob);
      if (pDraw < 0.55) {
        const a = easeOut(pDraw / 0.55);
        gripX = mouth.x; gripY = mouth.y;
        bladeAng = sheatheAng;
        bladeLen = BLADE_LEN * a;
      } else {
        const a = easeOut((pDraw - 0.55) / 0.45);
        let endA = theta;
        while (endA - sheatheAng > Math.PI) endA -= TAU;
        while (endA - sheatheAng < -Math.PI) endA += TAU;
        gripX = lerp(mouth.x, handX, a);
        gripY = lerp(mouth.y, handY, a);
        bladeAng = lerp(sheatheAng, endA, a);
        bladeLen = BLADE_LEN;
      }
    }

    x.strokeStyle = robeLite;
    x.lineWidth = 2.2;
    x.beginPath();
    x.moveTo(3, -19 + bob);
    x.lineTo(gripX, gripY);
    x.stroke();
    if (pDraw < 0.5) {
      // hand resting on the hilt while sheathed
      x.fillStyle = robeLite;
      x.beginPath();
      x.arc(gripX, gripY, 1.6, 0, TAU);
      x.fill();
    }

    if (this.bowPose <= 0 && !this.drawing && bladeLen > 0.5) {
    x.save();
    x.translate(gripX, gripY);
    x.rotate(bladeAng);
    // Bent-blade stations: whip flex lags the tip behind the swing's
    // rotation, so the blade curves through the cut instead of rotating
    // like a rigid rod. Flex scales down while still sliding from the sheath.
    const lag = (pDraw >= 0.999 ? this._bladeLag : 0) * clamp(bladeLen / BLADE_LEN, 0, 1);
    const segHead = [0, -lag * 0.65, -lag * 1.35]; // blade heading leaving each station
    const stFrac = [0, 0.34, 0.66, 1];
    const stX = [0], stY = [0];
    for (let i = 1; i < 4; i++) {
      const segLen = bladeLen * (stFrac[i] - stFrac[i - 1]);
      stX.push(stX[i - 1] + Math.cos(segHead[i - 1]) * segLen);
      stY.push(stY[i - 1] + Math.sin(segHead[i - 1]) * segLen);
    }
    const halfW = [1.25, 1.02, 0.68, 0];
    const stDir = [segHead[0], (segHead[0] + segHead[1]) / 2, (segHead[1] + segHead[2]) / 2, segHead[2]];
    const nX = stDir.map(a => -Math.sin(a));
    const nY = stDir.map(a => Math.cos(a));
    const offPt = (i, s) => [stX[i] + nX[i] * s, stY[i] + nY[i] * s];
    const topE = stX.map((_, i) => offPt(i, -halfW[i]));
    const botE = stX.map((_, i) => offPt(i, halfW[i]));
    const pathOf = (pts) => {
      x.beginPath();
      pts.forEach((pt, i) => i ? x.lineTo(pt[0], pt[1]) : x.moveTo(pt[0], pt[1]));
    };
    // Record the tip's path (player-local space) and paint its flowing
    // ribbon behind the blade — a curved swoosh, not a geometric arc.
    {
      const ca = Math.cos(bladeAng), sa = Math.sin(bladeAng);
      const lx = gripX + ca * stX[3] - sa * stY[3];
      const ly = gripY + sa * stX[3] + ca * stY[3];
      const lastPt = this.tipTrail[this.tipTrail.length - 1];
      if (this.action === 'attack' && (!lastPt || (lx - lastPt.x) ** 2 + (ly - lastPt.y) ** 2 > 0.8)) {
        this.tipTrail.push({ x: lx, y: ly, t: this.t });
        if (this.tipTrail.length > 26) this.tipTrail.shift();
      }
    }
    this.tipTrail = this.tipTrail.filter(pt => this.t - pt.t < 0.16);
    if (this.tipTrail.length > 1) {
      const pts = this.tipTrail;
      const ca = Math.cos(bladeAng), sa = Math.sin(bladeAng);
      const bx = pts.map(pt => {
        const dx = pt.x - gripX, dy = pt.y - gripY;
        return [ca * dx + sa * dy, -sa * dx + ca * dy];
      });
      const rgb = this.atkKind === 'heavy' ? '255,214,140' : this.atkKind === 'spin' ? '175,205,255' : this.atkKind === 'dash' ? '255,196,130' : '225,238,244';
      x.lineCap = 'round';
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 1; i < bx.length; i++) {
          const f = i / (bx.length - 1);
          const ageA = clamp(1 - (this.t - pts[i].t) / 0.16, 0, 1);
          x.strokeStyle = `rgba(${rgb},${((pass === 0 ? 0.1 : 0.3) * f * ageA).toFixed(3)})`;
          x.lineWidth = (0.7 + 3.4 * f) * (pass === 0 ? 2 : 1);
          x.beginPath();
          x.moveTo(bx[i - 1][0], bx[i - 1][1]);
          x.lineTo(bx[i][0], bx[i][1]);
          x.stroke();
        }
      }
    }
    // tapered blade body ending in a sharp point
    x.fillStyle = flash ? '#fff' : C.steel1;
    pathOf([...topE, ...botE.slice().reverse()]);
    x.closePath(); x.fill();
    // bright upper bevel running to the point
    x.fillStyle = flash ? '#fff' : C.steelEdge;
    x.globalAlpha = 0.95;
    pathOf([...topE, ...stX.map((_, i) => offPt(i, -halfW[i] * 0.12)).reverse()]);
    x.closePath(); x.fill();
    // shadowed lower bevel
    x.fillStyle = flash ? '#eee' : C.steel0;
    x.globalAlpha = 0.85;
    pathOf([...stX.map((_, i) => offPt(i, halfW[i] * 0.3)), ...botE.slice().reverse()]);
    x.closePath(); x.fill();
    x.globalAlpha = 1;
    // fuller groove tapering toward the point
    if (bladeLen > 6) {
      x.strokeStyle = flash ? '#ddd' : '#67788c';
      x.lineWidth = 0.7;
      x.beginPath();
      for (let i = 0; i < 3; i++) {
        const fp = offPt(i, -0.12);
        i ? x.lineTo(fp[0], fp[1]) : x.moveTo(fp[0], fp[1]);
      }
      x.stroke();
    }
    // ornate crossguard: gold bar with deep-blue sapphires in both quillon ends
    x.fillStyle = flash ? '#fff' : C.gold;
    x.fillRect(-1.35, -3.4, 1.8, 6.8);
    for (const gy of [-3.4, 3.4]) {
      x.beginPath(); x.arc(-0.45, gy, 1.45, 0, TAU); x.fill();
      x.fillStyle = flash ? '#fff' : '#2447d6';
      x.beginPath();
      x.moveTo(-0.45, gy - 1.25);
      x.lineTo(0.45, gy);
      x.lineTo(-0.45, gy + 1.25);
      x.lineTo(-1.45, gy);
      x.closePath(); x.fill();
      x.fillStyle = flash ? '#fff' : '#5b82ff';
      x.beginPath();
      x.moveTo(-0.45, gy - 1.25);
      x.lineTo(0.45, gy);
      x.lineTo(-0.45, gy);
      x.closePath(); x.fill();
      x.fillStyle = '#ffffff';
      x.globalAlpha = 0.9;
      x.fillRect(-0.88, gy - 0.8, 0.42, 0.42);
      x.globalAlpha = 1;
      x.fillStyle = flash ? '#fff' : C.gold;
    }
    // wrapped grip
    x.fillStyle = C.woodDark;
    x.fillRect(-4.6, -1.05, 3.2, 2.1);
    x.fillStyle = flash ? '#fff' : '#8a6f4d';
    x.fillRect(-4.2, -1.05, 0.8, 2.1);
    x.fillRect(-3.1, -1.05, 0.8, 2.1);
    // pommel cap + big faceted red gem at the very butt of the grip
    x.fillStyle = flash ? '#fff' : C.gold;
    x.fillRect(-5.2, -1.5, 0.9, 3);
    x.fillStyle = flash ? '#fff' : C.bloodBright;
    x.beginPath();
    x.moveTo(-5.2, -1.5);
    x.lineTo(-6.9, -0.8);
    x.lineTo(-7.4, 0);
    x.lineTo(-6.9, 0.8);
    x.lineTo(-5.2, 1.5);
    x.closePath();
    x.fill();
    x.fillStyle = flash ? '#fff' : '#e86a70';
    x.fillRect(-6.6, -0.95, 1.1, 0.85);
    x.fillStyle = '#fff3cf';
    x.fillRect(-6.65, -1.05, 0.5, 0.5);
    x.restore();
    }

    // ---- drawing / just-loosed bow pose
    if (this.drawing || this.bowPose > 0) {
      const local = p.facing === 1 ? this.aimAng : Math.PI - this.aimAng;
      const gx = 4 + Math.cos(local) * 7;
      const gy = -17.5 + Math.sin(local) * 7;
      x.strokeStyle = robeLite;
      x.lineWidth = 2.1;
      x.beginPath();
      x.moveTo(2, -19 + bob); x.lineTo(gx, gy);            // bow arm
      x.moveTo(2, -18 + bob); x.lineTo(1 + Math.cos(local) * 2, -18.5 + Math.sin(local) * 2); // draw arm
      x.stroke();
      x.save();
      x.translate(gx, gy);
      x.rotate(local);
      x.scale(1.18, 1.18);
      this.drawBow(x, this.drawing ? this.drawCharge : 0);
      x.restore();
    }

    x.restore();
  }

  // Leather scabbard slung diagonally across the back: mouth (and hilt) at
  // the shoulder, tip at the hip. Drawn whenever the blade isn't fully out.
  drawScabbard(x, bob) {
    x.save();
    x.lineCap = 'round';
    x.strokeStyle = '#2e2015';
    x.lineWidth = 3.4;
    x.beginPath();
    x.moveTo(2, -19 + bob);
    x.lineTo(-6, -4.5 + bob);
    x.stroke();
    x.strokeStyle = '#57402a';
    x.lineWidth = 1.4;
    x.beginPath();
    x.moveTo(1.1, -17.4 + bob);
    x.lineTo(-5, -6 + bob);
    x.stroke();
    // gold bands
    x.fillStyle = C.goldDim;
    x.fillRect(-1.6, -14.6 + bob, 2, 1.6);
    x.fillRect(-4.1, -9.6 + bob, 2, 1.6);
    // hilt poking up from the mouth: grip, crossguard, pommel
    x.strokeStyle = C.woodDark;
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(2, -19 + bob);
    x.lineTo(4.2, -22.8 + bob);
    x.stroke();
    x.strokeStyle = C.gold;
    x.lineWidth = 1.4;
    x.beginPath();
    x.moveTo(0.2, -20.2 + bob);
    x.lineTo(3.8, -17.8 + bob);
    x.stroke();
    x.fillStyle = C.gold;
    x.fillRect(3.7, -24 + bob, 1.8, 1.8);
    x.fillStyle = '#2447c9';
    x.fillRect(4.15, -23.55 + bob, 0.9, 0.9);
    x.restore();
  }

  // Ornate longbow: laminated limbs with grain and a bright belly edge,
  // horn tip caps, cord wraps, a leather-laced grip with brass rings and
  // gold diamond inlays, and a served string with silencers. Origin = grip,
  // +x = aim direction. `pull` 0..1 (0 = string at rest).
  drawBow(x, pull = 0) {
    const H = 15;                  // half height — tips at ±15, taller than the archer
    const tipX = 1.1 - 2.8 * pull; // limb tips are drawn toward the archer
    const nx = -6.5 * pull;        // string nock point
    const ss = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
    // Limb centreline: brace curve + a recurve flick near the tips, bending
    // deeper (mid-limb) as the draw comes back while the grip stays planted.
    const center = (y) => {
      const u = Math.min(1, Math.abs(y) / H);
      const rest = 3.4 * Math.pow(1 - u * u, 0.75);
      const flick = 1.1 * ss((Math.abs(y) - 11) / 4);
      const bend = pull * (1.2 * (1 - u * u) - 2.8 * u * u);
      return rest + flick + bend;
    };
    // Limb half-thickness: stout riser at the grip tapering to fine tips.
    const halfT = (y) => {
      const u = Math.min(1, Math.abs(y) / H);
      return 0.55 + 1.35 * Math.pow(1 - u * u, 0.6) + 0.25 * Math.max(0, 1 - Math.abs(y) / 3.4);
    };
    const ys = [];
    for (let y = -H; y <= H + 0.01; y += 1.25) ys.push(y);
    const cx = ys.map(center);
    const ht = ys.map(halfT);
    const poly = (pts) => {
      x.beginPath();
      pts.forEach((pt, i) => i ? x.lineTo(pt[0], pt[1]) : x.moveTo(pt[0], pt[1]));
      x.closePath(); x.fill();
    };
    const band = (f0, f1) => ys.map((y, i) => [cx[i] + ht[i] * f0, y])
      .concat(ys.map((y, i) => [cx[i] + ht[i] * f1, y]).reverse());
    // laminated wood body
    x.fillStyle = '#7c552f';
    poly(band(-1, 1));
    // dark back (archer side) + bright sharpened belly edge (target side)
    x.fillStyle = '#54381d';
    poly(band(-1, -0.15));
    x.fillStyle = '#c39a63';
    poly(band(0.45, 1));
    // wood grain following the limbs
    x.strokeStyle = 'rgba(46,29,14,0.5)';
    x.lineWidth = 0.65;
    for (const off of [-0.45, 0.18]) {
      x.beginPath();
      ys.forEach((y, i) => {
        const gx = cx[i] + ht[i] * off;
        i ? x.lineTo(gx, y) : x.moveTo(gx, y);
      });
      x.stroke();
    }
    // cord wraps with gold thread along both limbs
    for (const wy of [-12, -9.8, -4.8, 4.8, 9.8, 12]) {
      const cxx = center(wy), hhh = halfT(wy) + 0.18;
      x.fillStyle = '#2e2015';
      x.fillRect(cxx - hhh, wy - 0.85, hhh * 2, 1.7);
      x.fillStyle = 'rgba(201,164,90,0.9)';
      x.fillRect(cxx - hhh, wy - 0.85, hhh * 2, 0.5);
      x.fillRect(cxx - hhh, wy + 0.35, hhh * 2, 0.5);
    }
    // horn tip caps with a nock groove
    for (const dir of [-1, 1]) {
      const y0 = dir * 12.3;
      const c0 = center(y0), h0 = halfT(y0);
      x.fillStyle = '#e7dab9';
      x.beginPath();
      x.moveTo(c0 - h0, y0);
      x.lineTo(tipX + 0.2, dir * (H + 0.9));
      x.lineTo(c0 + h0, y0);
      x.closePath(); x.fill();
      x.strokeStyle = '#8a6f4d';
      x.lineWidth = 0.8;
      x.beginPath();
      x.moveTo(c0 - h0 - 0.2, dir * 13.7);
      x.lineTo(c0 + h0 + 0.2, dir * 13.7);
      x.stroke();
    }
    // gold diamond inlays on the limb fades
    x.fillStyle = 'rgba(202,166,79,0.95)';
    for (const dy of [-6.4, 6.4]) {
      const dx = center(dy) + halfT(dy) * 0.3;
      x.beginPath();
      x.moveTo(dx, dy - 1.15);
      x.lineTo(dx + 0.75, dy);
      x.lineTo(dx, dy + 1.15);
      x.lineTo(dx - 0.75, dy);
      x.closePath(); x.fill();
    }
    // leather grip with criss-cross lacing and brass end rings
    const g0 = center(0);
    x.fillStyle = '#38220f';
    x.fillRect(g0 - 2.3, -3.4, 4.55, 6.8);
    x.strokeStyle = '#b28c58';
    x.lineWidth = 0.7;
    for (let ly = -3.4; ly < 2.55; ly += 1.7) {
      x.beginPath();
      x.moveTo(g0 - 2.08, ly); x.lineTo(g0 + 2.02, ly + 1.7);
      x.moveTo(g0 + 2.02, ly); x.lineTo(g0 - 2.08, ly + 1.7);
      x.stroke();
    }
    for (const ry of [-4.15, 3.2]) {
      x.fillStyle = C.gold;
      x.fillRect(g0 - 2.45, ry, 4.85, 0.95);
      x.fillStyle = '#ffe9b0';
      x.fillRect(g0 - 2.45, ry, 4.85, 0.3);
    }
    // arrow pass pad on the grip's front face
    x.fillStyle = '#241708';
    x.fillRect(g0 + halfT(0) - 0.35, -0.9, 0.9, 1.8);
    // string, served centre, and fuzzy silencers
    x.strokeStyle = 'rgba(226,215,186,0.95)';
    x.lineWidth = 0.9;
    x.beginPath();
    x.moveTo(tipX, -14.8); x.lineTo(nx, 0); x.lineTo(tipX, 14.8);
    x.stroke();
    x.strokeStyle = '#7a5c36';
    x.lineWidth = 2;
    for (const dir of [-1, 1]) {
      x.beginPath();
      x.moveTo(nx, 0);
      x.lineTo(nx + (tipX - nx) * 0.14, dir * 14.8 * 0.14);
      x.stroke();
    }
    x.strokeStyle = '#a58f63';
    x.lineWidth = 0.8;
    for (const dir of [-1, 1]) {
      const px = nx + (tipX - nx) * 0.45;
      const py = dir * 14.8 * 0.45;
      for (let s = -1; s <= 1; s++) {
        x.beginPath();
        x.moveTo(px, py);
        x.lineTo(px - 0.6 + s * 0.85, py + dir * (1.5 - Math.abs(s) * 0.45) + s * 0.35);
        x.stroke();
      }
    }
    // Nocked arrow seated on the bow: rear at the string nock, fixed length
    // (just under half the bow's height) so a full draw pulls it back until
    // only the bodkin head pokes past the grip.
    if (pull > 0.02) {
      const shaftEnd = nx + 11;
      const tipEnd = nx + 14.5;
      x.fillStyle = C.woodLight;
      x.fillRect(nx, -0.8, 11, 1.6);
      x.fillStyle = '#a97d4f';
      x.fillRect(nx, -0.8, 11, 0.6);
      x.fillStyle = '#5d3f24';
      x.fillRect(nx + 7.4, -0.85, 0.8, 1.7); // mid-shaft wrap
      // steel bodkin head — long tapered spike
      x.fillStyle = C.steelEdge;
      x.beginPath();
      x.moveTo(shaftEnd, -1.15);
      x.lineTo(tipEnd, 0);
      x.lineTo(shaftEnd, 1.15);
      x.closePath(); x.fill();
      x.fillStyle = C.steel0;
      x.beginPath();
      x.moveTo(shaftEnd, 0.3);
      x.lineTo(tipEnd, 0);
      x.lineTo(shaftEnd, 1.15);
      x.closePath(); x.fill();
      // feather fletching + red binding band at the rear
      x.fillStyle = '#d3ba8c';
      x.beginPath();
      x.moveTo(nx, 0); x.lineTo(nx + 3.8, -2.3); x.lineTo(nx + 4.1, 0);
      x.moveTo(nx, 0); x.lineTo(nx + 3.8, 2.3); x.lineTo(nx + 4.1, 0);
      x.fill();
      x.strokeStyle = '#8a6f4d';
      x.lineWidth = 0.6;
      x.beginPath();
      x.moveTo(nx + 0.3, 0); x.lineTo(nx + 3.9, -2.1);
      x.moveTo(nx + 0.3, 0); x.lineTo(nx + 3.9, 2.1);
      x.stroke();
      x.fillStyle = '#8a2f36';
      x.fillRect(nx + 3.85, -0.95, 0.9, 1.9);
      // nock slot plug at the very rear
      x.fillStyle = '#3a2a16';
      x.fillRect(nx, -0.5, 0.9, 1);
    }
  }

  // Quiver of arrows slung on the back.
  drawQuiver(x, bob) {
    x.save();
    x.translate(-3.5, -14 + bob * 0.3);
    x.rotate(-0.35);
    // arrow shafts + fletchings above the rim
    x.strokeStyle = C.woodLight;
    x.lineWidth = 1.1;
    for (const dx of [-1.6, 0, 1.6]) {
      x.beginPath();
      x.moveTo(dx, 0); x.lineTo(dx * 1.4, -7);
      x.stroke();
      x.fillStyle = '#b8a888';
      x.beginPath();
      x.moveTo(dx * 1.4, -7);
      x.lineTo(dx * 1.4 - 1.4, -8.6);
      x.lineTo(dx * 1.4 + 1.2, -8.2);
      x.closePath(); x.fill();
    }
    // leather cup
    x.fillStyle = '#4a3421';
    x.fillRect(-2.8, -1, 5.6, 8);
    x.fillStyle = '#2e2015';
    x.fillRect(-2.8, 5, 5.6, 2);
    x.fillStyle = C.goldDim;
    x.fillRect(-2.8, -1, 5.6, 1);
    x.restore();
  }

  // Seated at a shrine: legs folded out, head bowed, sword planted ahead.
  drawSit(x, time) {
    x.save();
    x.scale(this.facing, 1);
    const breathe = Math.sin(time * 1.5) * 0.4;
    // cape pooled behind
    x.fillStyle = C.capeDark;
    x.beginPath();
    x.moveTo(-3, -15);
    x.lineTo(-9, 0);
    x.lineTo(2, 0);
    x.closePath(); x.fill();
    // seated robe mass
    x.fillStyle = C.robe1;
    x.beginPath();
    x.moveTo(-5, -14 + breathe);
    x.lineTo(4, -14 + breathe);
    x.lineTo(6, -5);
    x.lineTo(9, -1);
    x.lineTo(4, 0);
    x.lineTo(-6, 0);
    x.lineTo(-7, -4);
    x.closePath(); x.fill();
    x.fillStyle = C.robe0;
    x.beginPath();
    x.moveTo(1, -14 + breathe);
    x.lineTo(4, -14 + breathe);
    x.lineTo(6, -5);
    x.lineTo(9, -1);
    x.lineTo(5, -1);
    x.lineTo(2, -6);
    x.closePath(); x.fill();
    // folded legs + boots pointing forward
    x.fillStyle = C.robe1;
    x.fillRect(-1, -3.5, 11, 3);
    x.fillStyle = C.boot;
    x.fillRect(9, -3.5, 3.4, 2.6);
    x.fillRect(7.5, -1.2, 3.4, 2);
    // bowed head inside the hood
    const hy = -14 + breathe;
    x.fillStyle = C.robe2;
    x.beginPath();
    x.moveTo(-4, hy);
    x.lineTo(4, hy);
    x.lineTo(3, hy - 6);
    x.lineTo(1, hy - 10);
    x.lineTo(-2, hy - 7);
    x.closePath(); x.fill();
    x.fillStyle = '#04050a';
    x.beginPath();
    x.moveTo(0, hy); x.lineTo(3.4, hy);
    x.lineTo(2.8, hy - 3.4);
    x.lineTo(0, hy - 4);
    x.closePath(); x.fill();
    x.fillStyle = C.eye;
    x.globalAlpha = 0.8;
    x.fillRect(1.7, hy - 2.2, 1.2, 0.9);
    x.globalAlpha = 1;
    // sword planted point-down in front, hands resting on the pommel
    x.fillStyle = C.steel1;
    x.fillRect(12.4, -13, 1.7, 12);
    x.fillStyle = C.steelEdge;
    x.fillRect(12.4, -13, 0.7, 12);
    x.fillStyle = C.gold;
    x.fillRect(10.6, -14.6, 5.2, 1.6);
    x.fillStyle = C.woodDark;
    x.fillRect(12.5, -18, 1.5, 3.4);
    x.fillStyle = C.gold;
    x.fillRect(12.2, -19.2, 2.1, 1.6);
    x.strokeStyle = C.robe2;
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(2, -11 + breathe); x.lineTo(12.8, -16.5);
    x.stroke();
    x.restore();
  }

  drawRoll(x, time) {
    const pr = 1 - this.rollT / K.ROLL_TIME;
    x.save();
    x.scale(this.facing, 1);
    // Tumble around the body's centre (11px above the feet), never around
    // the feet themselves — rotating about the feet swung the ball under
    // the floor mid-roll.
    x.translate(0, -11);
    x.rotate(pr * TAU);
    x.fillStyle = C.robe2;
    x.beginPath();
    x.arc(0, 0, 7.5, 0, TAU);
    x.fill();
    x.fillStyle = C.robe1;
    x.beginPath();
    x.arc(-2, 2, 4.5, 0, TAU);
    x.fill();
    // hood point sticking out of the ball
    x.fillStyle = C.robe2;
    x.beginPath();
    x.moveTo(-2, -5);
    x.lineTo(3, -5);
    x.lineTo(0.5, -11);
    x.closePath();
    x.fill();
    x.strokeStyle = C.robeTrim;
    x.lineWidth = 1;
    x.beginPath();
    x.arc(0, 0, 4.5, 0.4, 2.6);
    x.stroke();
    x.restore();
  }
}

function easeOut(t) { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t); }
function easeInOut(t) { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
// Whip strike: accelerates smoothly through the cut, fastest mid-strike —
// the blade flows instead of ticking through degrees at a steady rate.
function strikeEase(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
