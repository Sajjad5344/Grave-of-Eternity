// Global tuning constants for Grave of Eternity.

// Internal render resolution (16:9). The world is drawn through a zoomed
// camera (see Camera.zoom), so the Penitent reads bigger while the higher
// pixel count keeps edges and details cleaner than the old 480x270 buffer.
export const VIEW_W = 640;
export const VIEW_H = 360;
export const TILE = 16;

// Physics (units: world pixels, seconds)
export const GRAV = 950;
export const MAX_FALL = 360;

export const WALK_SPEED = 78;
export const SPRINT_SPEED = 134;
export const GROUND_ACCEL = 1100;
export const GROUND_FRICTION = 1400;
export const AIR_ACCEL = 620;

export const JUMP_VEL = 335;
export const COYOTE_TIME = 0.09;
export const JUMP_BUFFER = 0.12;

// Roll / dodge
export const ROLL_SPEED = 205;
export const ROLL_TIME = 0.42;
export const ROLL_COST = 24;
export const ROLL_IFRAMES = 0.36;
export const ROLL_COOLDOWN = 0.12;

// Sword combo
export const ATTACK_COST = 13;
// Side swings are HORIZONTAL slashes: the blade sweeps across the front
// in a shallow cone around "forward" (±~30-40°), never chopping top-down.
export const COMBO = [
  { windup: 0.10, active: 0.11, recover: 0.16, lunge: 55, a0: -0.50, a1: 0.50, r: 17, shake: 0.12 },
  { windup: 0.08, active: 0.11, recover: 0.17, lunge: 65, a0: 0.55, a1: -0.55, r: 17, shake: 0.14 },
  { windup: 0.14, active: 0.12, recover: 0.24, lunge: 90, a0: -0.70, a1: 0.70, r: 19, shake: 0.26 },
];

// Special moves (heavier stamina than a light swing):
// - Heavy: hold attack to charge, release for a powerful overhead chop.
export const HEAVY_COST = 30;
export const HEAVY_CHARGE_TIME = 0.55; // hold time for a full charge
export const HEAVY = { windup: 0.26, active: 0.14, recover: 0.34, r: 23, shake: 0.34 };
// - Spin: Ctrl (special binding) + attack — a full 360° whirl hitting all round.
export const SPIN_COST = 28;
export const SPIN = { windup: 0.16, active: 0.34, recover: 0.30, r: 21, shake: 0.22 };
// - Dash strike: attack out of a roll/dash, or while sprinting — a fast
//   lunging cut that rides the momentum (not a free auto-lunge).
export const DASH_COST = 18;
export const DASH_STRIKE = { windup: 0.06, active: 0.18, recover: 0.26, r: 19, shake: 0.2 };
// Extra windup while the blade is being drawn from its scabbard (first swing).
export const SWORD_DRAW_TIME = 0.17;

// Bow & arrows (finite ammo, refilled at shrines). The loose speed follows
// the draw closely: a quick tap lobs a weak, short arrow, while a full draw
// sends the arrow flying — with a trajectory preview while drawing.
export const BOW_COST = 8;
export const BOW_COOLDOWN = 0.28;
export const ARROW_MAX = 40;
export const ARROW_SPEED_MIN = 95;
export const ARROW_SPEED_MAX = 560;
export const ARROW_GRAV = 240;
export const BOW_DRAW_TIME = 0.8;    // seconds of holding for a full draw

export function arrowSpeedForCharge(charge) {
  const t = Math.min(1, Math.max(0, charge));
  return ARROW_SPEED_MIN + (ARROW_SPEED_MAX - ARROW_SPEED_MIN) * Math.pow(t, 1.35);
}
// Legacy aliases (older code paths)
export const BOLT_SPEED = ARROW_SPEED_MAX;
export const BOLT_GRAV = ARROW_GRAV;

// Vitality
export const MAX_HP = 100;
export const MAX_ST = 100;
export const ST_REGEN = 26;
export const ST_REGEN_DELAY = 0.55;
