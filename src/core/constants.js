// Global tuning constants for Grave of Eternity.

export const VIEW_W = 480;
export const VIEW_H = 270;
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
export const COMBO = [
  { windup: 0.10, active: 0.11, recover: 0.16, lunge: 55, a0: -1.15, a1: 1.05, r: 17, shake: 0.12 },
  { windup: 0.08, active: 0.11, recover: 0.17, lunge: 65, a0: 1.00, a1: -1.85, r: 17, shake: 0.14 },
  { windup: 0.14, active: 0.12, recover: 0.24, lunge: 90, a0: -1.55, a1: 1.25, r: 19, shake: 0.26 },
];

// Crossbow
export const BOW_COST = 10;
export const BOW_COOLDOWN = 0.32;
export const BOLT_SPEED = 330;
export const BOLT_GRAV = 240;

// Vitality
export const MAX_HP = 100;
export const MAX_ST = 100;
export const ST_REGEN = 26;
export const ST_REGEN_DELAY = 0.55;
