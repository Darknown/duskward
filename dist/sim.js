// Clean-room headless simulation core for Dead Channel (Stage 1-3, Normal/Easy/Hard/Nightmare).
// Zero DOM, Canvas, or Web Audio dependencies. Driven strictly by an injected RNG and explicit step inputs.
// All Roguelike Expansion features (walls, 5 new weapons, 15 relics, mini-bosses, chests, souls, shop)
// are strictly gated behind { extended: true } and draw exclusively from extRng.

import {
  circleHitsWall,
  findOpenSpot,
  generateArenaLayout,
  isNearAnyWall,
  resolveCircleWalls,
} from "./worldgen.js";
import {
  BOSS_MYTHIC_BY_BOSS,
  DUSK_PACTS,
  EXT_CHARM_DEFS,
  EXT_ENEMY_DEFS,
  EXT_MAX_WEAPON_LV,
  EXT_WAVE_DEFS,
  EXT_WEAPON_DEFS,
  HUNTER_BY_ID,
  MINIBOSS_DEFS,
  RELIC_BY_ID,
  RELIC_DEFS,
  STAGE_MAIN_BOSS,
  STAGE_MINIBOSSES,
  STAGE_ORDER,
  STARTER_WEAPON_POOL,
  STYLE_RANKS,
  getActivePacts,
  getNightEscalation,
  getStyleRankIndex,
  getWeaponProcCoeff,
  hyperbolic,
  softLinear,
  sqrtScale,
} from "./content.js";

export { EXT_MAX_WEAPON_LV };

export const RELIC_SALVAGE_BY_RARITY = Object.freeze({
  common: 15,
  rare: 35,
  cursed: 40,
  mythic: 65,
});

// Correctly-rounded double-double trig (matches Chromium's V8 14.x IEEE-754 correctly-rounded sin/cos/atan2
// across runtimes where Node's V8 13.x libm differs by 1 ULP).
const DD_SPLIT = 134217729; // 2^27 + 1
const PIO2 = [
  1.57079632673412561417e+00,
  6.07710050630396597660e-11,
  2.02226624871116645580e-21,
  8.47842766036889956997e-32,
];
const DD_PI_HI = 3.141592653589793;
const DD_PI_LO = 1.2246467991473532e-16;
const DD_PIO2_HI = 1.5707963267948966;
const DD_PIO2_LO = 6.123233995736766e-17;

function ddProd(a, b) {
  const p = a * b;
  let t = DD_SPLIT * a;
  const ah = t - (t - a), al = a - ah;
  t = DD_SPLIT * b;
  const bh = t - (t - b), bl = b - bh;
  return [p, ((ah * bh - p) + ah * bl + al * bh) + al * bl];
}
function ddSum(ah, al, bh, bl) {
  const s = ah + bh, v = s - ah, e = (ah - (s - v)) + (bh - v) + al + bl;
  const h = s + e;
  return [h, e - (h - s)];
}
function ddMul(ah, al, bh, bl) {
  const [p, e] = ddProd(ah, bh);
  const lo = e + (ah * bl + al * bh);
  const h = p + lo;
  return [h, lo - (h - p)];
}
function ddDivScalar(ah, al, b) {
  const q = ah / b;
  const [p, e] = ddProd(q, b);
  const r = (ah - p - e + al) / b;
  const h = q + r;
  return [h, r - (h - q)];
}
function ddDiv(ah, al, bh, bl) {
  const q1 = ah / bh;
  const [ph, pl] = ddMul(q1, 0, bh, bl);
  const [rh, rl] = ddSum(ah, al, -ph, -pl);
  const q2 = rh / bh;
  const [p2h, p2l] = ddMul(q2, 0, bh, bl);
  const [r2h, r2l] = ddSum(rh, rl, -p2h, -p2l);
  const q3 = r2h / bh;
  let [sh, sl] = ddSum(q1, 0, q2, 0);
  return ddSum(sh, sl, q3, 0);
}
function ddSqrt(ah, al) {
  if (ah <= 0) return [0, 0];
  const s = Math.sqrt(ah);
  const [ph, pl] = ddProd(s, s);
  const [rh, rl] = ddSum(ah, al, -ph, -pl);
  const c = (rh + rl) / (2 * s);
  return ddSum(s, 0, c, 0);
}
function ddTrigSeries(rh, rl, odd) {
  const [x2h, x2l] = ddMul(rh, rl, rh, rl);
  let th = odd ? rh : 1, tl = odd ? rl : 0, sh = th, sl = tl;
  for (let k = odd ? 1 : 0; k < 40; k += 2) {
    [th, tl] = ddMul(th, tl, x2h, x2l);
    [th, tl] = ddDivScalar(-th, -tl, (k + 1) * (k + 2));
    [sh, sl] = ddSum(sh, sl, th, tl);
    if (Math.abs(th) < 1e-40) break;
  }
  return sh + sl;
}
function crTrig(x, wantSin) {
  if (x === 0) return wantSin ? x : 1;
  const k = Math.round(x / PIO2[0]);
  let [rh, rl] = ddSum(x, 0, -k * PIO2[0], 0);
  [rh, rl] = ddSum(rh, rl, -k * PIO2[1], 0);
  [rh, rl] = ddSum(rh, rl, -k * PIO2[2], 0);
  [rh, rl] = ddSum(rh, rl, -k * PIO2[3], 0);
  const q = ((k % 4) + 4) % 4;
  const useSin = wantSin ? q % 2 === 0 : q % 2 === 1;
  const v = ddTrigSeries(rh, rl, useSin);
  const neg = wantSin ? q >= 2 : q === 1 || q === 2;
  return neg ? -v : v;
}
function crSin(x) { return crTrig(x, true); }
function crCos(x) { return crTrig(x, false); }

function ddAtanUnit(th, tl) {
  // Half-angle reduction twice: atan(t) = 4 * atan(u), |u| <= tan(pi/16) ~ 0.199
  let uh = th, ul = tl;
  for (let s = 0; s < 2; s++) {
    const [u2h, u2l] = ddMul(uh, ul, uh, ul);
    const [s1h, s1l] = ddSum(1, 0, u2h, u2l);
    const [rqh, rql] = ddSqrt(s1h, s1l);
    const [dh, dl] = ddSum(1, 0, rqh, rql);
    [uh, ul] = ddDiv(uh, ul, dh, dl);
  }
  const [u2h, u2l] = ddMul(uh, ul, uh, ul);
  let ph = uh, pl = ul, sh = uh, sl = ul;
  for (let k = 1; k < 28; k++) {
    [ph, pl] = ddMul(ph, pl, -u2h, -u2l);
    const [termH, termL] = ddDivScalar(ph, pl, 2 * k + 1);
    [sh, sl] = ddSum(sh, sl, termH, termL);
    if (Math.abs(termH) < 1e-36) break;
  }
  return [sh * 4, sl * 4];
}
function crAtan2(y, x) {
  if (y === 0) return x < 0 || Object.is(x, -0) ? (Object.is(y, -0) ? -Math.PI : Math.PI) : y;
  if (x === 0) return y > 0 ? DD_PIO2_HI : -DD_PIO2_HI;
  const ax = Math.abs(x), ay = Math.abs(y);
  let ah, al;
  if (ay <= ax) {
    const [th, tl] = ddDiv(ay, 0, ax, 0);
    [ah, al] = ddAtanUnit(th, tl);
  } else {
    const [th, tl] = ddDiv(ax, 0, ay, 0);
    const [bh, bl] = ddAtanUnit(th, tl);
    [ah, al] = ddSum(DD_PIO2_HI, DD_PIO2_LO, -bh, -bl);
  }
  if (x < 0) [ah, al] = ddSum(DD_PI_HI, DD_PI_LO, -ah, -al);
  const res = ah + al;
  return y < 0 ? -res : res;
}

export const SIM_CONFIG = Object.freeze({
  CANVAS_WIDTH: 1200,
  CANVAS_HEIGHT: 800,
  ARENA_WIDTH: 2400,
  ARENA_HEIGHT: 1600,
  PLAYER_SPEED: 240,
  PLAYER_SIZE: 20,
  MAX_ENEMIES: 300,
  SPAWN_RADIUS: 900,
  DESPAWN_RADIUS: 1200,
  EXP_ORB_LIFETIME: 30,
  INVINCIBILITY_TIME: 0.5,
  PICKUP_DISTANCE: 24,
  MAGNET_BASE: 120,
  MAX_WEAPONS: 6,
  MAX_PASSIVES: 6,
  WEAPON_MAX_LEVEL: 5,
  WEAPON_EVOLVE_LEVEL: 5,
  PASSIVE_MAX_STACK: 5,
  SPATIAL_CELL_SIZE: 64,
  DT_CLAMP: 0.05,
  NOVA_SLOW_DEFAULT: 0.5,
  BOMBER_DEFAULT_RADIUS: 120,
});

// Exact catalogue ordering matching the verified upgrade pool order.
export const WEAPON_DEFS = Object.freeze([
  Object.freeze({
    id: "whip",
    name: "PHASE LASH",
    code: "WHIP",
    description: "Dual horizontal sweep. Lv5: full 360-degree pulse.",
    baseDamage: 20,
    baseCooldown: 1.5,
    baseRange: 90,
    projectileCount: 1,
    piercing: false,
    type: "melee",
    evolveLevel: 5,
    evolveName: "RADIAL SWEEP",
  }),
  Object.freeze({
    id: "magic_wand",
    name: "SEEKER BOLT",
    code: "WAND",
    description: "Homing vector bolt locks onto nearest contact. Lv5: triple volley.",
    baseDamage: 15,
    baseCooldown: 1.2,
    baseRange: 320,
    projectileCount: 1,
    piercing: false,
    type: "projectile",
    speed: 420,
    homing: true,
    evolveLevel: 5,
    evolveName: "SEEKER STORM",
  }),
  Object.freeze({
    id: "knife",
    name: "VECTOR DART",
    code: "KNIFE",
    description: "High-velocity piercing spike. Lv5: 5-dart fan +10% crit.",
    baseDamage: 12,
    baseCooldown: 0.4,
    baseRange: 420,
    projectileCount: 1,
    piercing: true,
    type: "projectile",
    speed: 620,
    evolveLevel: 5,
    evolveName: "SPREAD ARRAY",
    evolveBonusCrit: 0.1,
  }),
  Object.freeze({
    id: "orbit",
    name: "ORBIT NODES",
    code: "ORBIT",
    description: "Rotating satellite shards around core. Lv5: twin ring +10% dmg.",
    baseDamage: 16,
    baseCooldown: 0.4,
    baseRange: 120,
    projectileCount: 2,
    piercing: true,
    type: "orbit",
    evolveLevel: 5,
    evolveName: "TWIN HALO",
    evolveDamageMult: 1.1,
  }),
  Object.freeze({
    id: "lightning",
    name: "ARC DISCHARGE",
    code: "ARC",
    description: "Instant high-voltage strike. Lv3+ chains. Lv5: multi-arc +15% crit.",
    baseDamage: 35,
    baseCooldown: 3.0,
    baseRange: 420,
    piercing: true,
    type: "instant",
    chain: true,
    chainCount: 3,
    evolveLevel: 5,
    evolveName: "STORM BUS",
    evolveBonusCrit: 0.15,
  }),
  Object.freeze({
    id: "mine",
    name: "PROX CHARGE",
    code: "MINE",
    description: "Drops timed detonation node. Lv5: dual cluster charge.",
    baseDamage: 45,
    baseCooldown: 2.2,
    baseRange: 100,
    projectileCount: 1,
    piercing: true,
    type: "mine",
    fuse: 1.2,
    evolveLevel: 5,
    evolveName: "CLUSTER NODE",
  }),
  Object.freeze({
    id: "garlic",
    name: "STATIC FIELD",
    code: "FIELD",
    description: "Continuous damaging interference field around core.",
    baseDamage: 5,
    baseCooldown: 0.2,
    baseRange: 110,
    piercing: true,
    type: "aura",
    continuous: true,
  }),
  Object.freeze({
    id: "frost_nova",
    name: "CRYO PULSE",
    code: "NOVA",
    description: "Expanding ring damages and slows targets. Lv5: echo ring.",
    baseDamage: 28,
    baseCooldown: 3.2,
    baseRange: 200,
    projectileCount: 1,
    piercing: true,
    type: "nova",
    slowPct: 0.5,
    slowDuration: 1.2,
    evolveLevel: 5,
    evolveName: "ECHO CASCADE",
  }),
  Object.freeze({
    id: "soul_drain",
    name: "SIPHON BEAM",
    code: "DRAIN",
    description: "Tethers nearest target and restores 25% HP on tick. Lv5: dual beam.",
    baseDamage: 8,
    baseCooldown: 0.25,
    baseRange: 260,
    projectileCount: 1,
    piercing: true,
    type: "drain",
    lifestealPct: 0.25,
    evolveLevel: 5,
    evolveName: "DUAL SIPHON",
  }),
  Object.freeze({
    id: "boomerang",
    name: "RETURN DISC",
    code: "DISC",
    description: "Piercing disc rebounds back to core. Lv5: -5% cooldown.",
    baseDamage: 18,
    baseCooldown: 1.1,
    baseRange: 340,
    projectileCount: 1,
    piercing: true,
    type: "projectile",
    speed: 380,
    boomerang: true,
    evolveLevel: 5,
    evolveName: "TWIN RETURN",
    evolveCooldownMult: 0.95,
  }),
  Object.freeze({
    id: "retro_blaster",
    name: "PULSE RAIL",
    code: "RAIL",
    description: "Rapid twin-beam piercing rail volley.",
    baseDamage: 14,
    baseCooldown: 0.5,
    baseRange: 480,
    projectileCount: 2,
    piercing: true,
    type: "projectile",
    speed: 700,
    evolveLevel: 5,
    evolveName: "RASTER STORM",
  }),
]);

export const PASSIVE_DEFS = Object.freeze([
  Object.freeze({ id: "max_hp", name: "CAPACITOR", description: "Max integrity +20%", effect: Object.freeze({ maxHpMult: 0.2 }) }),
  Object.freeze({ id: "recovery", name: "TRICKLE CHARGE", description: "Regen +0.5 HP/s", effect: Object.freeze({ hpRegen: 0.5 }) }),
  Object.freeze({ id: "armor", name: "SHIELDING", description: "Incoming damage -1", effect: Object.freeze({ armor: 1 }) }),
  Object.freeze({ id: "movespeed", name: "OVERDRIVE", description: "Move speed +10%", effect: Object.freeze({ speedMult: 0.1 }) }),
  Object.freeze({ id: "might", name: "GAIN AMP", description: "Weapon output +10%", effect: Object.freeze({ damageMult: 0.1 }) }),
  Object.freeze({ id: "area", name: "APERTURE", description: "Weapon range +10%", effect: Object.freeze({ areaMult: 0.1 }) }),
  Object.freeze({ id: "cooldown", name: "OVERCLOCK", description: "Cycle rate +8%", effect: Object.freeze({ cooldownMult: -0.08 }) }),
  Object.freeze({ id: "magnet", name: "FLUX COIL", description: "Pickup radius +25%", effect: Object.freeze({ magnetMult: 0.25 }) }),
  Object.freeze({ id: "growth", name: "SIGNAL BOOST", description: "XP gain +10%", effect: Object.freeze({ expMult: 0.1 }) }),
  Object.freeze({ id: "luck", name: "NOISE FLOOR", description: "Crit chance +5%", effect: Object.freeze({ critChance: 0.05 }) }),
  Object.freeze({ id: "dodge", name: "PHASE SHIFT", description: "Dodge chance +5%", effect: Object.freeze({ dodgeChance: 0.05 }) }),
  Object.freeze({ id: "magnet_plus", name: "FLUX COIL+", description: "Pickup radius +35%", effect: Object.freeze({ magnetMult: 0.35 }) }),
  Object.freeze({ id: "damage_reduction", name: "ATTENUATOR", description: "Damage taken -8%", effect: Object.freeze({ damageReduction: 0.08 }) }),
]);

export const ENEMY_DEFS = Object.freeze({
  bat: Object.freeze({ id: "bat", name: "Bat", archetype: "chaser", hp: 15, speed: 110, damage: 10, exp: 10, size: 12 }),
  zombie: Object.freeze({ id: "zombie", name: "Zombie", archetype: "chaser", hp: 30, speed: 70, damage: 15, exp: 15, size: 18 }),
  skeleton: Object.freeze({ id: "skeleton", name: "Skeleton", archetype: "chaser", hp: 25, speed: 95, damage: 12, exp: 12, size: 14 }),
  wolf: Object.freeze({
    id: "wolf", name: "Dire Wolf", archetype: "dasher", dasher: true,
    dashSpeed: 320, dashInterval: 3.5, dashDuration: 0.6,
    hp: 40, speed: 150, damage: 20, exp: 20, size: 16,
  }),
  golem: Object.freeze({
    id: "golem", name: "Golem", archetype: "shielded", shielded: true,
    shieldHp: 60, damageReduction: 0.5,
    hp: 120, speed: 45, damage: 30, exp: 50, size: 28,
  }),
  ghost: Object.freeze({ id: "ghost", name: "Ghost", archetype: "chaser", hp: 20, speed: 130, damage: 18, exp: 18, size: 15, ghost: true }),
  mage: Object.freeze({
    id: "mage", name: "Cultist", archetype: "ranged", ranged: true,
    firingRange: 360, keepDistance: 260, projectileSpeed: 220, projectileDamage: 14, fireCooldown: 2.4,
    hp: 28, speed: 70, damage: 8, exp: 22, size: 14,
  }),
  slime: Object.freeze({
    id: "slime", name: "Slime", archetype: "splitter", splitter: true,
    splitCount: 2, splitInto: "slimeling",
    hp: 55, speed: 65, damage: 14, exp: 24, size: 20,
  }),
  slimeling: Object.freeze({ id: "slimeling", name: "Slimeling", archetype: "chaser", hp: 18, speed: 105, damage: 8, exp: 6, size: 10 }),
  bomber: Object.freeze({
    id: "bomber", name: "Bomber", archetype: "bomber", bomber: true,
    fuseRange: 80, fuseTime: 1.4, blastRadius: 120, blastDamage: 40,
    hp: 35, speed: 120, damage: 10, exp: 28, size: 14,
  }),
  illusionist: Object.freeze({
    id: "illusionist", name: "Illusionist", archetype: "illusionist", illusionist: true,
    cloneCooldown: 5.5, cloneCount: 2,
    hp: 42, speed: 95, damage: 12, exp: 30, size: 15,
  }),
});

export const DIFFICULTY_DEFS = Object.freeze({
  easy: Object.freeze({ id: "easy", label: "EASY", hpMult: 0.75, dmgMult: 0.75, spawnMult: 0.8 }),
  normal: Object.freeze({ id: "normal", label: "NORMAL", hpMult: 1.0, dmgMult: 1.0, spawnMult: 1.0 }),
  hard: Object.freeze({ id: "hard", label: "HARD", hpMult: 1.3, dmgMult: 1.25, spawnMult: 1.25 }),
  nightmare: Object.freeze({ id: "nightmare", label: "NIGHTMARE", hpMult: 1.75, dmgMult: 1.5, spawnMult: 1.6 }),
});

export const STAGE_DEFS = Object.freeze({
  forest: Object.freeze({
    id: "forest",
    name: "FOREST",
    label: "CH-01 // FOREST",
    description: "Balanced hostile spectrum; standard boss timetable (Reaper 05:00).",
    playerSpeedMult: 1,
    enemyHpMult: 1,
    coldTickInterval: 0,
    coldTickDamage: 0,
    poolOverrides: Object.freeze({}),
    extraEnemies: Object.freeze([]),
    bossOffsets: Object.freeze({}),
    bossOverrides: Object.freeze({}),
  }),
  crypt: Object.freeze({
    id: "crypt",
    name: "CRYPT",
    label: "CH-02 // CRYPT",
    description: "Ranged-heavy hostiles from Wave 1; Reaper rushes at 04:00.",
    playerSpeedMult: 1,
    enemyHpMult: 1,
    coldTickInterval: 0,
    coldTickDamage: 0,
    poolOverrides: Object.freeze({
      mage: 1.8,
      illusionist: 1.6,
      ghost: 1.4,
      skeleton: 1.2,
      bat: 0.6,
      zombie: 0.5,
      wolf: 0.7,
    }),
    extraEnemies: Object.freeze(["mage"]),
    bossOffsets: Object.freeze({ reaper: -60, necromancer: -30 }),
    bossOverrides: Object.freeze({}),
  }),
  tundra: Object.freeze({
    id: "tundra",
    name: "TUNDRA",
    label: "CH-03 // TUNDRA",
    description: "-10% move speed, +20% enemy HP, -1 HP cold tick every 10s.",
    playerSpeedMult: 0.9,
    enemyHpMult: 1.2,
    coldTickInterval: 10,
    coldTickDamage: 1,
    poolOverrides: Object.freeze({
      wolf: 1.5,
      golem: 1.4,
      zombie: 1.1,
      skeleton: 1.1,
      bat: 0.5,
      mage: 0.7,
    }),
    extraEnemies: Object.freeze([]),
    bossOffsets: Object.freeze({}),
    bossOverrides: Object.freeze({ void_lord: "ice_queen" }),
  }),
});

export const BOSS_DEFS = Object.freeze([
  Object.freeze({ id: "reaper", name: "The Reaper", hp: 2500, speed: 80, damage: 40, exp: 500, size: 48, boss: true, ability: "summon", spawnAt: 300 }),
  Object.freeze({ id: "void_lord", name: "Void Lord", hp: 6000, speed: 60, damage: 60, exp: 1200, size: 64, boss: true, ability: "charge", spawnAt: 600 }),
  Object.freeze({ id: "necromancer", name: "Necromancer", hp: 4200, speed: 70, damage: 50, exp: 850, size: 54, boss: true, ability: "summon", spawnAt: 450 }),
  Object.freeze({ id: "chrono_lich", name: "Chrono Lich", hp: 10000, speed: 55, damage: 75, exp: 2000, size: 72, boss: true, ability: "charge", spawnAt: 720 }),
  Object.freeze({ id: "ice_queen", name: "The Ice Queen", hp: 6200, speed: 55, damage: 60, exp: 1300, size: 66, boss: true, ability: "charge", spawnAt: 660, iceQueen: true, overrideOnly: true }),
]);

export const WAVE_DEFS = Object.freeze([
  Object.freeze({ from: 0, to: 30, pool: ["bat", "zombie"], spawnMult: 1.0, label: "Opening" }),
  Object.freeze({ from: 30, to: 60, pool: ["bat", "zombie", "skeleton"], spawnMult: 1.1, label: "Wave 2" }),
  Object.freeze({ from: 60, to: 90, pool: ["zombie", "skeleton", "mage"], spawnMult: 1.15, label: "Cultists" }),
  Object.freeze({ from: 90, to: 120, pool: ["skeleton", "wolf", "ghost", "mage"], spawnMult: 1.2, label: "Pack" }),
  Object.freeze({ from: 120, to: 180, pool: ["wolf", "ghost", "slime", "mage", "bomber"], spawnMult: 1.3, label: "Splitters" }),
  Object.freeze({ from: 180, to: 240, pool: ["wolf", "golem", "ghost", "slime", "bomber"], spawnMult: 1.4, label: "Vanguard" }),
  Object.freeze({ from: 240, to: 300, pool: ["golem", "ghost", "slime", "mage", "illusionist"], spawnMult: 1.5, label: "Pressure" }),
  Object.freeze({ from: 300, to: 420, pool: ["wolf", "golem", "ghost", "slime", "mage", "bomber", "illusionist"], spawnMult: 1.6, label: "Post-Reaper" }),
  Object.freeze({ from: 420, to: 600, pool: ["golem", "slime", "mage", "ghost", "wolf", "illusionist"], spawnMult: 1.75, label: "Escalation" }),
  Object.freeze({ from: 600, to: Infinity, pool: ["golem", "slime", "mage", "ghost", "wolf", "skeleton", "bomber", "illusionist"], spawnMult: 2.0, label: "Endgame" }),
]);

export const WEAPON_BY_ID = Object.freeze(Object.fromEntries(WEAPON_DEFS.map((w) => [w.id, w])));
export const ALL_WEAPON_DEFS = Object.freeze([...WEAPON_DEFS, ...EXT_WEAPON_DEFS]);
export const ALL_WEAPON_BY_ID = Object.freeze(Object.fromEntries(ALL_WEAPON_DEFS.map((w) => [w.id, w])));
export const PASSIVE_BY_ID = Object.freeze(Object.fromEntries(PASSIVE_DEFS.map((p) => [p.id, p])));
export const ALL_PASSIVE_DEFS = Object.freeze([...PASSIVE_DEFS, ...EXT_CHARM_DEFS]);
export const ALL_PASSIVE_BY_ID = Object.freeze(Object.fromEntries(ALL_PASSIVE_DEFS.map((p) => [p.id, p])));

class SpatialHash {
  constructor(cell = SIM_CONFIG.SPATIAL_CELL_SIZE) {
    this.cell = cell;
    this.map = new Map();
  }
  clear() {
    this.map.clear();
  }
  insert(item) {
    const key = `${Math.floor(item.x / this.cell)},${Math.floor(item.y / this.cell)}`;
    let bucket = this.map.get(key);
    if (!bucket) {
      bucket = [];
      this.map.set(key, bucket);
    }
    bucket.push(item);
  }
  insertAll(items) {
    this.clear();
    for (let i = 0; i < items.length; i++) this.insert(items[i]);
  }
  queryRect(x, y, r) {
    const c = this.cell;
    const x0 = Math.floor((x - r) / c);
    const x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c);
    const y1 = Math.floor((y + r) / c);
    const out = [];
    for (let gx = x0; gx <= x1; gx++) {
      for (let gy = y0; gy <= y1; gy++) {
        const b = this.map.get(`${gx},${gy}`);
        if (b) {
          for (let i = 0; i < b.length; i++) out.push(b[i]);
        }
      }
    }
    return out;
  }
  findNearest(x, y, maxRange) {
    let best = null;
    let bestD = maxRange;
    const list = this.queryRect(x, y, maxRange);
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }
}

// Zero-Allocation Integer-Indexed Spatial Grid (used strictly when extended === true)
class FastSpatialHash {
  constructor(cellSize = 100, width = 2400, height = 1600) {
    this.cell = cellSize;
    this.invCell = 1 / cellSize;
    this.pad = 4;
    this.cols = Math.ceil(width / cellSize) + this.pad * 2 + 2;
    this.rows = Math.ceil(height / cellSize) + this.pad * 2 + 2;
    this.total = this.cols * this.rows;
    this.buckets = new Array(this.total);
    for (let i = 0; i < this.total; i++) this.buckets[i] = [];
    this.dirty = [];
    // Small ring of reusable query output buffers so nested queries inside damageEnemy never collide
    this._qPool = [];
    for (let i = 0; i < 8; i++) this._qPool.push([]);
    this._qCursor = 0;
  }
  clear() {
    const d = this.dirty;
    for (let i = 0; i < d.length; i++) this.buckets[d[i]].length = 0;
    d.length = 0;
  }
  _idx(gx, gy) {
    const cx = gx + this.pad;
    const cy = gy + this.pad;
    const clx = cx < 0 ? 0 : cx >= this.cols ? this.cols - 1 : cx;
    const cly = cy < 0 ? 0 : cy >= this.rows ? this.rows - 1 : cy;
    return cly * this.cols + clx;
  }
  insert(item) {
    const gx = Math.floor(item.x * this.invCell);
    const gy = Math.floor(item.y * this.invCell);
    const idx = this._idx(gx, gy);
    const b = this.buckets[idx];
    if (b.length === 0) this.dirty.push(idx);
    b.push(item);
  }
  insertAll(items) {
    this.clear();
    for (let i = 0; i < items.length; i++) this.insert(items[i]);
  }
  queryRect(x, y, r) {
    const inv = this.invCell;
    const x0 = Math.max(0, Math.floor((x - r) * inv) + this.pad);
    const x1 = Math.min(this.cols - 1, Math.floor((x + r) * inv) + this.pad);
    const y0 = Math.max(0, Math.floor((y - r) * inv) + this.pad);
    const y1 = Math.min(this.rows - 1, Math.floor((y + r) * inv) + this.pad);
    const out = this._qPool[this._qCursor];
    this._qCursor = (this._qCursor + 1) & 7;
    out.length = 0;
    const cols = this.cols;
    const buckets = this.buckets;
    for (let gy = y0; gy <= y1; gy++) {
      const rowOff = gy * cols;
      for (let gx = x0; gx <= x1; gx++) {
        const b = buckets[rowOff + gx];
        const bl = b.length;
        for (let i = 0; i < bl; i++) out.push(b[i]);
      }
    }
    return out;
  }
  findNearest(x, y, maxRange) {
    let best = null;
    let bestD2 = maxRange * maxRange;
    const list = this.queryRect(x, y, maxRange);
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const dx = e.x - x;
      const dy = e.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = e;
      }
    }
    return best;
  }
}

function swapRemove(arr, i) {
  const last = arr.length - 1;
  if (i !== last) arr[i] = arr[last];
  arr.pop();
}

const MAX_EXT_PLAYER_PROJ = 240;
const MAX_EXT_ENEMY_PROJ = 220;

function makeOrbitShard(weapon, index, total, radius, damage) {
  return {
    weapon,
    index,
    total,
    radius,
    damage,
    angle: (index / total) * Math.PI * 2,
    hitTimers: new Map(),
    x: 0,
    y: 0,
  };
}

function makeWeapon(def) {
  return {
    def,
    id: def.id,
    level: 1,
    cooldown: 0,
    shards: null,
  };
}

function isWeaponEvolved(w) {
  return Boolean(w.def.evolveLevel) && w.level >= w.def.evolveLevel;
}

export function createSim({
  rng = Math.random,
  clock0 = 1000,
  stage = "forest",
  difficulty = "normal",
  extended = false,
  extRng = Math.random,
  carryOver = null,
  descentLevel = 0,
  starterDraft = false,
  coop = false,
  hunterId = "lanternward",
  p2HunterId = "astral_arcanist",
  dailyMutators = null,
  dailyDateKey = null,
} = {}) {
  const maxWeaponLv = extended ? EXT_MAX_WEAPON_LV : SIM_CONFIG.WEAPON_MAX_LEVEL;
  const evolveLvOf = (def) => (def?.evolveLevel ? (extended ? EXT_MAX_WEAPON_LV : def.evolveLevel) : 0);
  function isWeaponEvolved(w) {
    const def = w?.def || ALL_WEAPON_BY_ID[w?.id];
    const elv = evolveLvOf(def);
    return Boolean(elv) && w.level >= elv;
  }

  const stageDef = STAGE_DEFS[stage] || STAGE_DEFS.forest;
  const diffDef = DIFFICULTY_DEFS[difficulty] || DIFFICULTY_DEFS.normal;

  const baseWaves = extended ? EXT_WAVE_DEFS : WAVE_DEFS;
  const stageWaves = baseWaves.map((w) => {
    const extra = stageDef.extraEnemies;
    const pool = extra.length ? Array.from(new Set(w.pool.concat(extra))) : w.pool.slice();
    return { ...w, pool };
  });

  const bossesById = Object.fromEntries(BOSS_DEFS.map((b) => [b.id, b]));
  const replacementTargets = new Set(Object.values(stageDef.bossOverrides));
  const stageBosses = [];
  if (extended) {
    // Cohesive 10-wave Stage Main Boss schedule for extended Descent
    const mainSpec = STAGE_MAIN_BOSS[stageDef.id] || STAGE_MAIN_BOSS.forest;
    const bossId = descentLevel >= 3 ? "chrono_lich" : mainSpec.id;
    const bDef = bossesById[bossId] || bossesById.reaper;
    stageBosses.push({ ...bDef, spawnAt: descentLevel >= 3 ? 270 : mainSpec.spawnAt, sourceId: bDef.id });
  } else {
    for (let i = 0; i < BOSS_DEFS.length; i++) {
      const b = BOSS_DEFS[i];
      if (b.overrideOnly && !replacementTargets.has(b.id)) continue;
      if (replacementTargets.has(b.id) && !stageDef.bossOverrides[b.id]) continue;
      let def = b;
      if (stageDef.bossOverrides[b.id] && bossesById[stageDef.bossOverrides[b.id]]) {
        def = bossesById[stageDef.bossOverrides[b.id]];
      }
      const off = stageDef.bossOffsets[b.id] || 0;
      const spawnAt = Math.max(30, b.spawnAt + off);
      stageBosses.push({ ...def, spawnAt, sourceId: b.id });
    }
  }

  let nextUid = 1;
  let now = clock0;
  let lastTime = clock0;
  let heldKeys = "";
  let analogVec = { x: 0, y: 0 };

  const spatial = extended
    ? new FastSpatialHash(SIM_CONFIG.SPATIAL_CELL_SIZE, SIM_CONFIG.ARENA_WIDTH, SIM_CONFIG.ARENA_HEIGHT)
    : new SpatialHash(SIM_CONFIG.SPATIAL_CELL_SIZE);
  const bossesSpawned = new Set();
  const delays = [];

  let player = {
    x: SIM_CONFIG.ARENA_WIDTH / 2,
    y: SIM_CONFIG.ARENA_HEIGHT / 2,
    size: SIM_CONFIG.PLAYER_SIZE,
    baseMaxHp: 100,
    maxHp: 100,
    hp: 100,
    level: 1,
    exp: 0,
    expToNext: extended ? 55 : 50,
    weapons: [makeWeapon(WEAPON_BY_ID.whip)],
    passives: Object.create(null),
    invincible: false,
    invincibleTimer: 0,
    dead: false,
  };
  const p1 = player;

  const sim = {
    state: "playing",
    stageId: stageDef.id,
    difficultyId: diffDef.id,
    gameTime: 0,
    kills: 0,
    currentWave: stageWaves[0],
    spawnAccumulator: 0,
    pendingLevelUps: 0,
    enemyDmgMult: 1,
    coldTickAccum: 0,
    coldTickCount: 0,
    camera: { worldX: 0, worldY: 0 },
    player,
    levelUpChoices: null,
    enemies: [],
    projectiles: [],
    enemyProjectiles: [],
    mines: [],
    expOrbs: [],
    ext: null,
  };

  // --- Extended Gameplay State (strictly inactive when extended === false) ---
  const ALTAR_TYPES = ["blood", "soul", "sanctuary", "storm"];
  let ext = null;
  if (extended) {
    const layout = generateArenaLayout(stageDef.id, extRng);
    ext = {
      coop: Boolean(coop),
      p2: null,
      players: [p1],
      p2Input: { moveVec: { x: 0, y: 0 }, dash: false, interact: false },
      p2NearbyInteractable: null,
      p2LevelUpChoices: null,
      coopLevelUp: null,
      // v2.0 Pillars: Hunter Classes, Dusk Pacts, World Events, Co-op Resonance, Daily Mutators, Banish
      hunterId: carryOver?.hunterId || (HUNTER_BY_ID[hunterId] ? hunterId : "lanternward"),
      p2HunterId: carryOver?.p2HunterId || (HUNTER_BY_ID[p2HunterId] ? p2HunterId : "astral_arcanist"),
      activePacts: new Set(),
      worldEvent: null,
      nextWorldEventTime: 76,
      worldEventIdx: 0,
      resonanceActive: false,
      reviveFuryTimer: 0,
      dailyDateKey: carryOver?.dailyDateKey || dailyDateKey || null,
      dailyMutators: new Set(carryOver?.dailyMutators || dailyMutators || []),
      banishedIds: new Set(carryOver?.banishedIds || []),
      banishesLeft: (carryOver?.banishesLeft ?? 0) + 1,
      enemyKillsById: carryOver?.enemyKillsById ? { ...carryOver.enemyKillsById } : Object.create(null),
      descentLevel,
      stagesCleared: carryOver ? (carryOver.stagesCleared || 0) : 0,
      totalRunTime: carryOver ? (carryOver.totalRunTime || 0) : 0,
      bossesSlain: carryOver ? (carryOver.bossesSlain || 0) : 0,
      miniBossesSlain: carryOver ? (carryOver.miniBossesSlain || 0) : 0,
      walls: layout.walls,
      alcoves: layout.alcoves,
      nearWall: false,
      dashCooldown: 0,
      dashMaxCooldown: 2.6,
      dashTimer: 0,
      dashDuration: 0.22,
      dashDirX: 1,
      dashDirY: 0,
      dashSpeed: 700,
      sustainHealIcd: 0,
      playerVelX: 0,
      playerVelY: 0,
      wardenLinks: [],
      lobberFlasks: [],
      enemyPools: [],
      bossDreadRing: null,
      eclipseDarkness: 0,
      perfectDodgeTriggered: false,
      perfectDodges: carryOver ? (carryOver.perfectDodges || 0) : 0,
      // DMC Gothic Style Rank System (replaces old kill-streak system)
      stylePoints: 0,
      styleRankIdx: 0,
      stylePeakRankIdx: carryOver ? (carryOver.stylePeakRankIdx || 0) : 0,
      styleTotalScore: carryOver ? (carryOver.styleTotalScore || 0) : 0,
      styleGraceTimer: 0,
      styleDropFlash: 0,
      recentWeapons: new Map(),
      wallBaitIcd: 0,
      altars: [],
      altarSpawnTimer: 0,
      altarsClaimed: carryOver ? (carryOver.altarsClaimed || 0) : 0,
      nextAltarUid: 1,
      buffs: { blood: 0, sanctuary: 0, storm: 0 },
      // Souls, RoR2 Paid Interactables & Infinite Stackable Relics
      souls: carryOver ? (carryOver.souls || 0) : 0,
      totalSoulsEarned: carryOver ? (carryOver.totalSoulsEarned || 0) : 0,
      soulOrbs: [],
      chests: [],
      nextChestUid: 1,
      pendingChest: null,
      nearbyInteractable: null,
      relics: [],
      relicCounts: Object.create(null),
      relicSet: new Set(),
      maxRelics: Infinity,
      // Continuous Night Escalation
      nightTier: getNightEscalation(carryOver ? (carryOver.totalRunTime || 0) : 0, diffDef.id === "nightmare"),
      // Relic & Charm internal cooldowns / states
      bucklerTimer: 0,
      vampireKills: 0,
      shatterIcd: 0,
      decoyIcd: 0,
      prismXpCount: 0,
      prismIcd: 0,
      attackCount: 0,
      wispIcd: 0,
      voidPulseTimer: 4.5,
      chronoUsedThisStage: false,
      chronoRewindsUsed: 0,
      alchemistStacks: 0,
      alchemistTimer: 0,
      stillTimer: 0,
      gargoyleActive: false,
      mirrorCloakIcd: 0,
      metronomePhase: 0,
      levelUpRerollsLeft: 0,
      momentumCharge: 0,
      whipMomentumTimer: 0,
      whipFlip: 1,
      starterDraft: null,
      emberIcd: 0,
      procBudgetLeft: 18,
      // Dynamic extended entities
      burnZones: [],
      bells: [],
      mortars: [],
      familiars: [],
      guillotines: [],
      chainLinks: [],
      mirrors: [],
      plagueFlasks: [],
      plagueClouds: [],
      railLocks: [],
      railFissures: [],
      totems: [],
      // v1.2 Expansion Dynamic Entities
      blackholes: [],
      katanaSlashes: [],
      flameTrails: [],
      aegisCharges: 0,
      aegisMax: 0,
      aegisAngle: 0,
      aegisRechargeTimer: 0,
      daggers: [],
      starfalls: [],
      turrets: [],
      nanobombs: [],
      diceCritBonus: 0,
      flameDistAccum: 0,
      lastPlayerX: player.x,
      lastPlayerY: player.y,
      emberVortices: [],
      dashWakes: [],
      decoys: [],
      wisps: [],
      bossHazards: [],
      bossEffects: [],
      // Mini-bosses, Portal & End-of-Level Shopkeeper
      miniBossesSpawned: new Set(),
      portal: null,
      inShop: false,
      shop: null,
      // Telemetry & events
      damageByWeapon: carryOver ? { ...carryOver.damageByWeapon } : Object.create(null),
      events: [],
      lastFacingX: 1,
      lastFacingY: 0,
      channelingAltarUid: null,
    };
    sim.ext = ext;
  }

  function relicCount(id) {
    return ext ? (ext.relicCounts[id] || 0) : 0;
  }

  function hasRelic(id) {
    return relicCount(id) > 0;
  }

  function pushExtProj(arr, item, cap) {
    if (ext && arr.length >= cap) {
      swapRemove(arr, 0);
    }
    arr.push(item);
  }

  function getPriceDiscountMult() {
    if (!ext) return 1;
    let mult = 1;
    const greedCnt = player.passives.greed?.count || 0;
    if (greedCnt > 0) mult *= Math.pow(0.93, greedCnt);
    const pactCnt = relicCount("gamblers_pact");
    if (pactCnt > 0) mult *= (1 - 0.55 * hyperbolic(pactCnt, 0.85));
    return Math.max(0.25, mult);
  }

  function getInteractablePrice(basePrice) {
    if (!ext || basePrice <= 0) return 0;
    const dl = ext.descentLevel || 0;
    const stageMult = dl <= 0 ? 1.0 : dl === 1 ? 1.65 : dl === 2 ? 2.55 : 2.55 * Math.pow(1.45, dl - 2);
    const timeMult = 1 + Math.floor(sim.gameTime / 120) * 0.15;
    return round5(basePrice * stageMult * timeMult * getPriceDiscountMult());
  }

  function emitExt(ev) {
    if (ext) ext.events.push(ev);
  }

  function getStyleRank() {
    if (!ext) return STYLE_RANKS[0];
    return STYLE_RANKS[ext.styleRankIdx] || STYLE_RANKS[0];
  }

  function getHunterDef(h = player) {
    if (!ext) return null;
    const id = h?.hunterId || (h === ext.p2 ? ext.p2HunterId : ext.hunterId) || "lanternward";
    return HUNTER_BY_ID[id] || HUNTER_BY_ID.lanternward;
  }

  function hasMutator(id) {
    return Boolean(ext && ext.dailyMutators && ext.dailyMutators.has(id));
  }

  function hasPact(id) {
    return Boolean(ext && ext.activePacts && ext.activePacts.has(id));
  }

  function syncActivePacts(targetH = player) {
    if (!ext) return;
    const run = () => {
      const prev = ext.activePacts;
      const list = getActivePacts(player.weapons);
      const next = new Set(list.map((p) => p.id));
      for (const p of list) {
        if (!prev.has(p.id)) {
          emitExt({ type: "pact_unlock", pact: p, playerIdx: (ext.coop && player === ext.p2) ? 1 : 0, x: player.x, y: player.y });
        }
      }
      ext.activePacts = next;
    };
    if (ext.coop && targetH && targetH !== player) withActiveHunter(targetH, run);
    else run();
  }

  function addStylePoints(rawPts, { weaponId = null, reason = null } = {}) {
    if (!ext || rawPts <= 0) return 0;
    let mult = 1;
    if (weaponId) {
      ext.recentWeapons.set(weaponId, 2.5);
      let activeCount = 0;
      for (const [, rem] of ext.recentWeapons) if (rem > 0) activeCount++;
      if (activeCount >= 2) mult = 1.35; // DMC Weapon Variety Bonus!
    }
    if (ext.resonanceActive) mult *= 1.15;
    const gained = rawPts * mult;
    const prevIdx = ext.styleRankIdx;
    ext.stylePoints = Math.min(1600, ext.stylePoints + gained);
    ext.styleTotalScore += Math.round(gained);
    ext.styleGraceTimer = Math.max(ext.styleGraceTimer, 1.1);
    const nextIdx = getStyleRankIndex(ext.stylePoints);
    ext.styleRankIdx = nextIdx;
    if (nextIdx > ext.stylePeakRankIdx) ext.stylePeakRankIdx = nextIdx;
    if (nextIdx > prevIdx) {
      emitExt({ type: "style_rank_up", rankIdx: nextIdx, rank: STYLE_RANKS[nextIdx], reason });
    }
    return gained;
  }

  function dropStyleOnDamage() {
    if (!ext) return;
    const prevIdx = ext.styleRankIdx;
    const curRank = STYLE_RANKS[prevIdx];
    const span = Math.max(1, curRank.max - curRank.min);
    const frac = Math.max(0, Math.min(0.99, (ext.stylePoints - curRank.min) / span));
    const droppedFloat = Math.max(0, prevIdx + frac - 1.5);
    const targetIdx = Math.floor(droppedFloat);
    const targetFrac = droppedFloat - targetIdx;
    const targetRank = STYLE_RANKS[targetIdx] || STYLE_RANKS[0];
    ext.stylePoints = Math.max(0, targetRank.min + targetFrac * (targetRank.max - targetRank.min));
    ext.styleRankIdx = getStyleRankIndex(ext.stylePoints);
    ext.styleGraceTimer = 0.4;
    ext.styleDropFlash = 0.65;
    if (prevIdx > 0 || ext.stylePoints > 20) {
      emitExt({ type: "style_drop", fromIdx: prevIdx, toIdx: ext.styleRankIdx });
    }
  }

  function addSouls(rawAmount) {
    if (!ext || rawAmount <= 0) return 0;
    let mult = 1;
    const lanCnt = relicCount("gilded_lantern");
    if (lanCnt > 0) mult *= (1 + softLinear(lanCnt, 0.25));
    const tetherCnt = player.passives.gilded_tether?.count || 0;
    if (tetherCnt > 0) mult *= (1 + 0.16 * tetherCnt);
    const greedCnt = player.passives.greed?.count || 0;
    if (greedCnt > 0) mult *= (1 + 0.10 * greedCnt);
    mult *= (getStyleRank().soulMult || 1);
    if (ext.worldEvent?.kind === "blood_moon") mult *= 2.0;
    if (hasMutator("gilded_night")) mult *= 2.0;
    const gained = Math.max(1, Math.round(rawAmount * mult));
    ext.souls += gained;
    ext.totalSoulsEarned += gained;
    return gained;
  }

  function spawnSoulBurst(x, y, totalValue, orbCount = 1) {
    if (!ext || totalValue <= 0) return;
    const n = Math.max(1, Math.min(orbCount, totalValue));
    const per = Math.floor(totalValue / n);
    let rem = totalValue - per * n;
    for (let i = 0; i < n; i++) {
      const a = extRng() * Math.PI * 2;
      const dist = n === 1 ? 4 : 10 + extRng() * 24;
      const val = per + (rem-- > 0 ? 1 : 0);
      ext.soulOrbs.push({
        uid: nextUid++,
        x: Math.max(24, Math.min(SIM_CONFIG.ARENA_WIDTH - 24, x + Math.cos(a) * dist)),
        y: Math.max(24, Math.min(SIM_CONFIG.ARENA_HEIGHT - 24, y + Math.sin(a) * dist)),
        value: val,
        magnetSpeed: 0,
        life: 36,
      });
    }
  }

  function rollRelic(rarityFilter = null, { allowCursed = false, excludeIds = null } = {}) {
    if (!ext) return null;
    const pool = RELIC_DEFS.filter((r) => {
      if (r.rarity === "mythic") return false; // Mythics NEVER roll from chests, shrines, or shop!
      if (r.rarity === "cursed" && !allowCursed) return false;
      if (excludeIds && excludeIds.has(r.id)) return false;
      if (rarityFilter && r.rarity !== rarityFilter) return false;
      return true;
    });
    if (pool.length) return pool[Math.floor(extRng() * pool.length)];
    const anyPool = RELIC_DEFS.filter((r) => r.rarity !== "mythic" && (allowCursed || r.rarity !== "cursed"));
    if (!anyPool.length) return null;
    return anyPool[Math.floor(extRng() * anyPool.length)];
  }

  function grantRelic(relicId) {
    if (!ext) return null;
    const def = RELIC_BY_ID[relicId];
    if (!def) return null;
    const prevCount = ext.relicCounts[def.id] || 0;
    const nextCount = prevCount + 1;
    ext.relicCounts[def.id] = nextCount;
    if (!ext.relicSet.has(def.id)) {
      ext.relics.push(def.id);
      ext.relicSet.add(def.id);
    }
    if (def.id === "blood_pact_chalice" || def.id === "obsidian_glass") {
      recalculateStats();
      if (ext.coop && ext.p2) withActiveHunter(ext.p2, () => recalculateStats());
    } else if (def.id === "quicksilver_spur") {
      ext.dashMaxCooldown = getDashMaxCooldown();
      ext.dashSpeed = 700 * (1 + softLinear(nextCount, 0.15) * 0.7);
    } else if (def.id === "obsidian_buckler" && prevCount === 0) {
      ext.bucklerTimer = 0;
    }
    emitExt({ type: "relic_acquired", relicId: def.id, rarity: def.rarity, count: nextCount });
    return def;
  }

  function spawnChestAt(x, y, {
    kind = "free_boss_chest",
    tier = "standard",
    baseCost = 0,
    fixedRelicId = null,
    bonusSouls = 0,
    alwaysVisible = false,
    slots = null,
  } = {}) {
    if (!ext) return null;
    let cx = x;
    let cy = y;
    const clearance = kind === "multishop" ? 56 : 28;
    if (circleHitsWall(cx, cy, clearance, ext.walls)) {
      const open = findOpenSpot({
        x0: Math.max(150, x - 160),
        x1: Math.min(SIM_CONFIG.ARENA_WIDTH - 150, x + 160),
        y0: Math.max(150, y - 160),
        y1: Math.min(SIM_CONFIG.ARENA_HEIGHT - 150, y + 160),
        clearance: clearance + 6,
        walls: ext.walls,
        avoid: [],
        rng: extRng,
      });
      if (open) { cx = open.x; cy = open.y; }
    }
    const chest = {
      uid: ext.nextChestUid++,
      x: Math.round(cx),
      y: Math.round(cy),
      kind, // "small_chest" | "large_chest" | "multishop" | "chance_shrine" | "free_boss_chest"
      tier, // "standard" | "gilded" | "mythic"
      baseCost,
      fixedRelicId,
      bonusSouls,
      opened: false,
      discovered: alwaysVisible,
      alwaysVisible,
      slots: slots || null,
      usesLeft: kind === "chance_shrine" ? 2 : 1,
      rollsMade: 0,
      shrineCostMult: 1,
    };
    ext.chests.push(chest);
    emitExt({ type: "chest_spawn", x: chest.x, y: chest.y, tier, kind });
    return chest;
  }

  function spawnAltar(preferredQuadrant = -1) {
    if (!ext || ext.altars.length >= 3) return;
    const W = SIM_CONFIG.ARENA_WIDTH;
    const H = SIM_CONFIG.ARENA_HEIGHT;
    const margin = 200;
    const quadrants = [
      { x0: margin, x1: W * 0.5 - 80, y0: margin, y1: H * 0.5 - 80 },
      { x0: W * 0.5 + 80, x1: W - margin, y0: margin, y1: H * 0.5 - 80 },
      { x0: margin, x1: W * 0.5 - 80, y0: H * 0.5 + 80, y1: H - margin },
      { x0: W * 0.5 + 80, x1: W - margin, y0: H * 0.5 + 80, y1: H - margin },
    ];

    const avoid = [
      { x: player.x, y: player.y, minDist: 400 },
      ...ext.altars.map((a) => ({ x: a.x, y: a.y, minDist: 420 })),
      ...ext.chests.map((c) => ({ x: c.x, y: c.y, minDist: 160 })),
    ];

    let placed = null;
    for (let attempt = 0; attempt < 10; attempt++) {
      const qIdx = preferredQuadrant >= 0 && attempt < 5
        ? preferredQuadrant % 4
        : Math.floor(extRng() * 4);
      const q = quadrants[qIdx];
      placed = findOpenSpot({
        x0: q.x0, x1: q.x1, y0: q.y0, y1: q.y1,
        clearance: 66,
        walls: ext.walls,
        avoid,
        rng: extRng,
        attempts: 16,
      });
      if (placed) break;
    }
    if (!placed) return;

    const usedTypes = new Set(ext.altars.map((a) => a.type));
    const avail = ALTAR_TYPES.filter((t) => !usedTypes.has(t));
    const pool = avail.length ? avail : ALTAR_TYPES;
    const type = pool[Math.floor(extRng() * pool.length)];

    const altar = {
      uid: ext.nextAltarUid++,
      type,
      x: placed.x,
      y: placed.y,
      radius: 68,
      progress: 0,
    };
    ext.altars.push(altar);
    emitExt({ type: "altar_spawn", altarType: type, x: altar.x, y: altar.y, uid: altar.uid });
  }

  function getShopInflation() {
    if (!ext) return 1;
    const dl = ext.descentLevel || 0;
    return dl <= 0 ? 1.0 : dl === 1 ? 1.35 : dl === 2 ? 1.85 : 1.85 * Math.pow(1.3, dl - 2);
  }

  function round5(n) {
    return Math.max(5, Math.round(n / 5) * 5);
  }

  function rollShopRelics() {
    if (!ext) return [];
    const infl = getShopInflation();
    const disc = getPriceDiscountMult();
    const chosen = [];
    const usedInShop = new Set();
    const pickRarity = (rar) => {
      // Infinite stacking: Market can roll owned Relics too, never mythic or cursed here!
      const pool = RELIC_DEFS.filter((r) => r.rarity === rar && !usedInShop.has(r.id));
      if (!pool.length) return null;
      const pick = pool[Math.floor(extRng() * pool.length)];
      usedInShop.add(pick.id);
      return pick;
    };
    const c1 = pickRarity("common") || pickRarity("rare");
    const c2 = pickRarity("common") || pickRarity("rare");
    const r1 = pickRarity("rare") || pickRarity("common");
    for (const item of [c1, c2, r1]) {
      if (item) chosen.push({ relicId: item.id, price: round5(item.price * infl * disc), sold: false });
    }
    return chosen;
  }

  function rollShopCursed() {
    if (!ext) return null;
    const infl = getShopInflation();
    const disc = getPriceDiscountMult();
    const cursedPool = RELIC_DEFS.filter((r) => r.rarity === "cursed");
    if (!cursedPool.length) return null;
    const pick = cursedPool[Math.floor(extRng() * cursedPool.length)];
    return { relicId: pick.id, price: round5(pick.price * infl * disc), sold: false };
  }

  function openHollowMarket() {
    if (!ext) return;
    const infl = getShopInflation();
    const disc = getPriceDiscountMult();
    ext.inShop = true;
    ext.shop = {
      inflation: infl,
      relics: rollShopRelics(),
      cursed: rollShopCursed(),
      healBought: false,
      healPrice: round5(85 * infl * disc),
      whetstonePrice: round5(175 * infl * disc),
      whetstoneCount: 0,
      lastUpgradedWeapon: null,
      rerollPrice: round5(65 * infl * disc),
      rerollStep: round5(45 * infl * disc),
      rerollCount: 0,
    };
    emitExt({ type: "enter_shop" });
  }

  // Restore multi-stage descent carryOver if descending from Hollow Market
  if (ext && carryOver) {
    player.level = carryOver.level || 1;
    player.exp = carryOver.exp || 0;
    player.expToNext = carryOver.expToNext || 50;
    player.weapons = (carryOver.weapons || []).map((w) => {
      const def = ALL_WEAPON_BY_ID[w.id] || WEAPON_BY_ID.whip;
      const mw = makeWeapon(def);
      mw.level = w.level || 1;
      return mw;
    });
    if (!player.weapons.length) player.weapons.push(makeWeapon(WEAPON_BY_ID.whip));
    player.passives = Object.create(null);
    for (const [pid, count] of Object.entries(carryOver.passives || {})) {
      const def = ALL_PASSIVE_BY_ID[pid];
      if (def && count > 0) player.passives[pid] = { def, count };
    }
    const savedCounts = carryOver.relicCounts || {};
    for (const rid of (carryOver.relics || [])) {
      const def = RELIC_BY_ID[rid];
      if (def && !ext.relicSet.has(rid)) {
        ext.relics.push(rid);
        ext.relicSet.add(rid);
        ext.relicCounts[rid] = Math.max(1, savedCounts[rid] || 1);
      }
    }
    const qsCnt = relicCount("quicksilver_spur");
    if (qsCnt > 0) {
      ext.dashMaxCooldown = getDashMaxCooldown();
      ext.dashSpeed = 700 * (1 + softLinear(qsCnt, 0.15) * 0.7);
    }
    sim.kills = carryOver.kills || 0;
  }

  // Spawn starting Altars & RoR2 Paid Arena Interactables
  if (ext) {
    const startQ = Math.floor(extRng() * 4);
    spawnAltar(startQ);
    spawnAltar((startQ + 2) % 4);

    const shuffledAlcoves = ext.alcoves.slice();
    for (let i = shuffledAlcoves.length - 1; i > 0; i--) {
      const j = Math.floor(extRng() * (i + 1));
      const tmp = shuffledAlcoves[i];
      shuffledAlcoves[i] = shuffledAlcoves[j];
      shuffledAlcoves[j] = tmp;
    }

    const pickInteractableSpot = (minChestDist = 300, clearance = 36, minPlayerDist = 380) => {
      for (let i = 0; i < shuffledAlcoves.length; i++) {
        const al = shuffledAlcoves[i];
        if (!al || al._used) continue;
        if (Math.hypot(al.x - player.x, al.y - player.y) < minPlayerDist) continue;
        if (circleHitsWall(al.x, al.y, clearance, ext.walls)) continue;
        let ok = true;
        for (const c of ext.chests) if (Math.hypot(al.x - c.x, al.y - c.y) < minChestDist) { ok = false; break; }
        for (const a of ext.altars) if (Math.hypot(al.x - a.x, al.y - a.y) < 170) { ok = false; break; }
        if (ok) {
          al._used = true;
          return al;
        }
      }
      const avoid = [
        { x: player.x, y: player.y, minDist: minPlayerDist },
        ...ext.chests.map((c) => ({ x: c.x, y: c.y, minDist: minChestDist })),
        ...ext.altars.map((a) => ({ x: a.x, y: a.y, minDist: 170 })),
      ];
      return findOpenSpot({ clearance, walls: ext.walls, avoid, rng: extRng, attempts: 24 });
    };

    // 1. Ironbound Coffers (4-5 Small Chests, base 35 Souls, +Gravedigger's Shovel up to +4, +3 for Gilded Night mutator!)
    const shovelBonus = Math.min(4, relicCount("gravedigger_shovel")) + (hasMutator("gilded_night") ? 3 : 0);
    const smallCount = 4 + (extRng() < 0.5 ? 1 : 0) + shovelBonus;
    for (let i = 0; i < smallCount; i++) {
      const pt = pickInteractableSpot(290, 32, 360);
      if (!pt) break;
      spawnChestAt(pt.x, pt.y, { kind: "small_chest", tier: "standard", baseCost: 35, bonusSouls: 0 });
    }

    // 2. Gilded Reliquaries (1-2 Large Chests, base 85 Souls, 100% Rare)
    const largeCount = 1 + (extRng() < 0.5 ? 1 : 0);
    for (let i = 0; i < largeCount; i++) {
      const pt = pickInteractableSpot(320, 34, 460);
      if (!pt) break;
      spawnChestAt(pt.x, pt.y, { kind: "large_chest", tier: "gilded", baseCost: 85, bonusSouls: 0 });
    }

    // 3. Tri-Pedestal Caches (1-2 Multishop Terminals, base 45 Souls, 2 revealed + 1 '?' mystery)
    const shopCount = 1 + (extRng() < 0.45 ? 1 : 0);
    for (let i = 0; i < shopCount; i++) {
      const pt = pickInteractableSpot(350, 62, 420);
      if (!pt) break;
      const usedShop = new Set();
      const mkSlot = (offsetX, hidden) => {
        const pref = extRng() < 0.28 ? "rare" : "common";
        const r = rollRelic(pref, { excludeIds: usedShop }) || rollRelic(null);
        if (r) usedShop.add(r.id);
        return { relicId: r ? r.id : "wisp_lantern", hidden, offsetX, bought: false };
      };
      const slots = [mkSlot(-54, false), mkSlot(0, false), mkSlot(54, true)];
      spawnChestAt(pt.x, pt.y, { kind: "multishop", tier: "standard", baseCost: 45, slots });
    }

    // 4. Shrine of Chance (1 per stage, starts 30 Souls, x1.4 per roll, max 2 payouts)
    const shrinePt = pickInteractableSpot(320, 42, 420);
    if (shrinePt) {
      spawnChestAt(shrinePt.x, shrinePt.y, { kind: "chance_shrine", tier: "standard", baseCost: 30 });
    }
  }

  // --- Player stat helpers ---
  function passiveSum(key) {
    let total = 0;
    for (const id in player.passives) {
      const p = player.passives[id];
      if (p.def.effect[key] !== undefined) total += p.def.effect[key] * p.count;
    }
    return total;
  }

  function passiveMult(key) {
    let mult = 1;
    for (const id in player.passives) {
      const p = player.passives[id];
      if (p.def.effect[key] !== undefined) mult *= Math.pow(1 + p.def.effect[key], p.count);
    }
    return mult;
  }

  function recalculateStats() {
    const prevMaxHp = player.maxHp;
    const hDef = getHunterDef(player);
    let nextMax = (player.baseMaxHp + (hDef ? hDef.hpBonus : 0)) * passiveMult("maxHpMult");
    if (hasMutator("glass_cannon")) nextMax *= 0.65;
    const bpCnt = relicCount("blood_pact_chalice");
    if (bpCnt > 0) nextMax *= Math.pow(0.85, bpCnt);
    const glassCnt = relicCount("obsidian_glass");
    if (glassCnt > 0) nextMax *= Math.pow(0.5, glassCnt);
    player.maxHp = Math.max(glassCnt > 0 ? 1 : 20, Math.round(nextMax * 10) / 10);
    if (player.maxHp < prevMaxHp) {
      player.hp = Math.min(player.hp, player.maxHp);
    } else {
      player.hp += player.maxHp - prevMaxHp;
    }
    player.hp = Math.max(1, Math.min(player.hp, player.maxHp));
  }

  if (ext) {
    p1.hunterId = ext.hunterId;
    recalculateStats();
    if (!carryOver) {
      player.hp = player.maxHp;
      if (hasMutator("cursed_oath")) {
        const cursedPool = RELIC_DEFS.filter((r) => r.rarity === "cursed");
        if (cursedPool.length) {
          const pick = cursedPool[Math.floor(extRng() * cursedPool.length)];
          grantRelic(pick.id);
        }
      }
    } else if (typeof carryOver.hp === "number" && carryOver.hp > 0) {
      player.hp = Math.min(player.maxHp, carryOver.hp);
    }
    syncActivePacts(p1);
  }

  // --- 2-Player Local Co-op Hunter II Setup & Context Swapper (strictly extended && coop!) ---
  const PER_HUNTER_EXT_KEYS = [
    "dashCooldown", "dashMaxCooldown", "dashTimer", "dashDirX", "dashDirY",
    "lastFacingX", "lastFacingY", "playerVelX", "playerVelY", "perfectDodgeTriggered",
    "aegisCharges", "aegisAngle", "aegisCd", "whipMomentumTimer", "bucklerTimer",
    "sustainHealIcd", "stillTimer", "gargoyleActive", "momentumCharge", "nearWall",
    "flameTrailTimer", "frostWalkerTimer", "walkDist", "activePacts",
  ];
  let p2ExtState = null;
  if (ext && ext.coop) {
    p1.x = SIM_CONFIG.ARENA_WIDTH / 2 - 42;
    p1.downed = false;
    p1.reviveProgress = 0;
    p1.playerIdx = 0;

    const p2 = {
      x: SIM_CONFIG.ARENA_WIDTH / 2 + 42,
      y: SIM_CONFIG.ARENA_HEIGHT / 2,
      size: SIM_CONFIG.PLAYER_SIZE,
      baseMaxHp: 100,
      maxHp: 100,
      hp: 100,
      level: p1.level,
      exp: p1.exp,
      expToNext: p1.expToNext,
      weapons: [makeWeapon(WEAPON_BY_ID.whip)],
      passives: Object.create(null),
      invincible: false,
      invincibleTimer: 0,
      dead: false,
      downed: false,
      reviveProgress: 0,
      playerIdx: 1,
      hunterId: ext.p2HunterId,
    };
    p2ExtState = {
      dashCooldown: 0, dashMaxCooldown: 2.6, dashTimer: 0, dashDirX: -1, dashDirY: 0,
      lastFacingX: -1, lastFacingY: 0, playerVelX: 0, playerVelY: 0, perfectDodgeTriggered: false,
      aegisCharges: 0, aegisAngle: 0, aegisCd: 0, whipMomentumTimer: 0, bucklerTimer: 0,
      sustainHealIcd: 0, stillTimer: 0, gargoyleActive: false, momentumCharge: 0, nearWall: false,
      flameTrailTimer: 0, frostWalkerTimer: 0, walkDist: 0, activePacts: new Set(),
    };
    ext.p2 = p2;
    ext.p2Ext = p2ExtState;
    ext.players = [p1, p2];
    if (carryOver && carryOver.p2) {
      const cp2 = carryOver.p2;
      if (Array.isArray(cp2.weapons) && cp2.weapons.length) {
        p2.weapons = cp2.weapons.map((w) => {
          const def = ALL_WEAPON_BY_ID[w.id];
          if (!def) return null;
          const mw = makeWeapon(def);
          mw.level = Math.max(1, Math.min(maxWeaponLv, w.level || 1));
          return mw;
        }).filter(Boolean);
      }
      if (cp2.passives) {
        for (const [pid, cnt] of Object.entries(cp2.passives)) {
          const pDef = ALL_PASSIVE_BY_ID[pid];
          if (pDef && cnt > 0) p2.passives[pid] = { def: pDef, count: cnt };
        }
      }
      withActiveHunter(p2, () => {
        recalculateStats();
        p2.hp = cp2.hp > 0 ? Math.min(p2.maxHp, cp2.hp) : Math.max(1, Math.round(p2.maxHp * 0.4));
        syncActivePacts(p2);
      });
    } else {
      withActiveHunter(p2, () => {
        recalculateStats();
        p2.hp = p2.maxHp;
        syncActivePacts(p2);
      });
    }
  }

  function withActiveHunter(h, fn) {
    if (!ext || !ext.coop || !h || h === player) return fn();
    const prevPlayer = player;
    const prevBag = prevPlayer === ext.p2 ? p2ExtState : null;
    const nextBag = h === ext.p2 ? p2ExtState : null;
    const saved = {};
    for (let i = 0; i < PER_HUNTER_EXT_KEYS.length; i++) {
      const k = PER_HUNTER_EXT_KEYS[i];
      saved[k] = ext[k];
      if (prevBag) prevBag[k] = ext[k];
    }
    player = h;
    if (nextBag) {
      for (let i = 0; i < PER_HUNTER_EXT_KEYS.length; i++) {
        const k = PER_HUNTER_EXT_KEYS[i];
        ext[k] = nextBag[k];
      }
    }
    try {
      return fn();
    } finally {
      if (nextBag) {
        for (let i = 0; i < PER_HUNTER_EXT_KEYS.length; i++) {
          const k = PER_HUNTER_EXT_KEYS[i];
          nextBag[k] = ext[k];
        }
      }
      for (let i = 0; i < PER_HUNTER_EXT_KEYS.length; i++) {
        const k = PER_HUNTER_EXT_KEYS[i];
        ext[k] = saved[k];
      }
      player = prevPlayer;
    }
  }

  function getAliveHunters() {
    if (!ext || !ext.coop) return [p1];
    const out = [];
    if (!p1.dead && !p1.downed) out.push(p1);
    if (ext.p2 && !ext.p2.dead && !ext.p2.downed) out.push(ext.p2);
    return out;
  }

  function nearestAliveHunter(x, y) {
    if (!ext || !ext.coop) return p1;
    const p2 = ext.p2;
    const a1 = !p1.dead && !p1.downed;
    const a2 = Boolean(p2 && !p2.dead && !p2.downed);
    if (a1 && !a2) return p1;
    if (a2 && !a1) return p2;
    if (!a1 && !a2) return p1;
    const d1 = (p1.x - x) * (p1.x - x) + (p1.y - y) * (p1.y - y);
    const d2 = (p2.x - x) * (p2.x - x) + (p2.y - y) * (p2.y - y);
    return d2 < d1 ? p2 : p1;
  }

  // --- In-Game Starter Weapon Draft (extended: true Stage 1 fresh run only) ---
  function rollStarterChoices(playerIdx = 0) {
    if (!ext || !ext.starterDraft) return [];
    const isP2 = ext.coop && playerIdx === 1;
    const seen = isP2 ? ext.starterDraft.p2Seen : ext.starterDraft.seen;
    let pool = STARTER_WEAPON_POOL.filter((id) => !seen.has(id) && ALL_WEAPON_BY_ID[id]);
    if (pool.length < 3) {
      seen.clear();
      pool = STARTER_WEAPON_POOL.filter((id) => ALL_WEAPON_BY_ID[id]);
    }
    const copy = pool.slice();
    const out = [];
    while (out.length < 3 && copy.length) {
      const idx = Math.floor(extRng() * copy.length);
      const id = copy.splice(idx, 1)[0];
      seen.add(id);
      out.push({ type: "weapon", id, data: ALL_WEAPON_BY_ID[id], maxed: false });
    }
    if (isP2) ext.starterDraft.p2Choices = out;
    else ext.starterDraft.choices = out;
    return out;
  }

  function shuffleStarterDraft(playerIdx = 0) {
    if (!ext || !ext.starterDraft || !ext.starterDraft.active) return { ok: false };
    if (ext.coop && playerIdx === 1 && ext.starterDraft.p2Picked) return { ok: false };
    if (ext.coop && playerIdx === 0 && ext.starterDraft.p1Picked) return { ok: false };
    const choices = rollStarterChoices(playerIdx);
    return { ok: true, choices, playerIdx };
  }

  function pickStarterWeapon(index, playerIdx = 0) {
    if (!ext || !ext.starterDraft || !ext.starterDraft.active) return { ok: false };
    if (ext.coop) {
      const isP2 = playerIdx === 1;
      const list = isP2 ? ext.starterDraft.p2Choices : ext.starterDraft.choices;
      const ch = list[index];
      if (!ch || !ALL_WEAPON_BY_ID[ch.id]) return { ok: false };
      const target = isP2 ? ext.p2 : p1;
      target.weapons = [makeWeapon(ALL_WEAPON_BY_ID[ch.id])];
      target.weapons[0].cooldown = 0.15;
      if (isP2) ext.starterDraft.p2Picked = true;
      else ext.starterDraft.p1Picked = true;
      if (ext.starterDraft.p1Picked && ext.starterDraft.p2Picked) {
        ext.starterDraft.active = false;
        ext.starterDraft.choices = [];
        ext.starterDraft.p2Choices = [];
      }
      return { ok: true, weaponId: ch.id, playerIdx, done: !ext.starterDraft.active };
    }
    const ch = ext.starterDraft.choices[index];
    if (!ch || !ALL_WEAPON_BY_ID[ch.id]) return { ok: false };
    player.weapons = [makeWeapon(ALL_WEAPON_BY_ID[ch.id])];
    player.weapons[0].cooldown = 0.15;
    ext.starterDraft.active = false;
    ext.starterDraft.choices = [];
    return { ok: true, weaponId: ch.id, done: true };
  }

  if (ext && starterDraft && !carryOver) {
    p1.weapons = [];
    if (ext.coop && ext.p2) ext.p2.weapons = [];
    ext.starterDraft = {
      active: true,
      choices: [],
      seen: new Set(),
      p2Choices: [],
      p2Seen: new Set(),
      p1Picked: false,
      p2Picked: !ext.coop,
    };
    rollStarterChoices(0);
    if (ext.coop) rollStarterChoices(1);
  }

  function getProcChanceMult() {
    if (!ext) return 1;
    const cnt = player.passives.proc_tome?.count || 0;
    return 1 + 0.12 * cnt;
  }

  function getProcDmgMult() {
    if (!ext) return 1;
    const cnt = player.passives.proc_tome?.count || 0;
    return 1 + 0.15 * cnt;
  }

  function getDamageMult() {
    let m = passiveMult("damageMult");
    if (ext) {
      if (ext.buffs.blood > 0) m *= 1.45;
      if (ext.reviveFuryTimer > 0) m *= 1.3;
      if (hasMutator("glass_cannon")) m *= 1.55;
      const bpCnt = relicCount("blood_pact_chalice");
      if (bpCnt > 0) m *= (1 + softLinear(bpCnt, 0.22));
      const glassCnt = relicCount("obsidian_glass");
      if (glassCnt > 0) m *= (1 + glassCnt);
      const momCnt = player.passives.momentum?.count || 0;
      if (momCnt > 0 && ext.momentumCharge > 0) {
        m *= (1 + 0.12 * momCnt * ext.momentumCharge);
      }
    }
    return m;
  }
  function getAreaMult() {
    let m = passiveMult("areaMult");
    if (ext) {
      const hDef = getHunterDef(player);
      if (hDef && hDef.meleeAreaMult > 1) m *= hDef.meleeAreaMult;
      const vhCnt = relicCount("void_heart");
      if (vhCnt > 0) m *= sqrtScale(vhCnt, 0.18);
      const garCnt = relicCount("gargoyle_heart");
      if (garCnt > 0 && ext.gargoyleActive) m *= sqrtScale(garCnt, 0.22);
    }
    return m;
  }
  function getCooldownMult() {
    let mult = 1;
    for (const id in player.passives) {
      const p = player.passives[id];
      const v = p.def.effect.cooldownMult;
      if (v !== undefined) mult *= Math.pow(1 + v, p.count);
    }
    if (ext) {
      const hDef = getHunterDef(player);
      if (hDef && hDef.cdMult < 1) mult *= hDef.cdMult;
      if (hasMutator("short_fuses")) mult *= 0.8;
      if (ext.resonanceActive) mult /= 1.12;
      if (ext.buffs.blood > 0) mult *= 0.75;
      const bulCnt = relicCount("iron_bulwark");
      if (bulCnt > 0 && ext.nearWall) mult /= (1 + softLinear(bulCnt, 0.15));
      const chCnt = relicCount("chrono_pendulum");
      if (chCnt > 0) mult *= (1 - 0.45 * hyperbolic(chCnt, 0.36));
      if (ext.alchemistStacks > 0 && ext.alchemistTimer > 0) {
        mult *= (1 - hyperbolic(ext.alchemistStacks, 0.045));
      }
      const atkSpd = getStyleRank().atkSpeedMult || 1;
      if (atkSpd > 1) mult /= atkSpd;
      if (ext.whipMomentumTimer > 0) mult /= 1.12;
    }
    return Math.max(0.2, mult);
  }
  function getSpeedMult() {
    let m = passiveMult("speedMult");
    if (ext) {
      const hDef = getHunterDef(player);
      if (hDef && hDef.speedMult) m *= hDef.speedMult;
      if (hasMutator("blood_frenzy")) m *= 1.22;
      if (ext.reviveFuryTimer > 0) m *= 1.3;
      m *= (getStyleRank().speedMult || 1);
      if (ext.buffs.storm > 0) m *= 1.3;
    }
    return m;
  }
  function getExpMult() {
    let m = passiveMult("expMult");
    if (ext) {
      m *= (getStyleRank().xpMult || 1);
      if (ext.worldEvent?.kind === "blood_moon") m *= 2.0;
      if (hasMutator("elite_tide")) m *= 1.35;
    }
    return m;
  }
  function getMagnetRange() {
    let mult = 1;
    for (const id in player.passives) {
      const p = player.passives[id];
      const v = p.def.effect.magnetMult;
      if (v !== undefined) mult *= Math.pow(1 + v, p.count);
    }
    return SIM_CONFIG.MAGNET_BASE * mult;
  }
  function getArmor() {
    let a = passiveSum("armor");
    if (ext) {
      const hDef = getHunterDef(player);
      if (hDef && hDef.armorBonus) a += hDef.armorBonus;
      const bulCnt = relicCount("iron_bulwark");
      if (bulCnt > 0 && ext.nearWall) a += Math.round(softLinear(bulCnt, 2));
      const garCnt = relicCount("gargoyle_heart");
      if (garCnt > 0 && ext.gargoyleActive) a += Math.round(softLinear(garCnt, 4));
    }
    return a;
  }
  function getCritChance() {
    let c = passiveSum("critChance");
    if (ext) {
      const psCnt = relicCount("pale_scythe");
      if (psCnt > 0) c += hyperbolic(psCnt, 0.14);
      const cdCnt = relicCount("cursed_dice");
      if (cdCnt > 0) c += hyperbolic(cdCnt, 0.12);
      return Math.min(0.95, c);
    }
    return c;
  }
  function getProjSpeedMult() {
    return ext ? (1 + passiveSum("projSpeedMult")) : 1;
  }
  function getBonusProjectiles() {
    if (!ext) return 0;
    const hDef = getHunterDef(player);
    const classBonus = (hDef && hDef.bonusProjAtLv5 && player.level >= 5) ? hDef.bonusProjAtLv5 : 0;
    return Math.floor((player.passives.multishot?.count || 0) / 2) + classBonus;
  }
  function getDashMaxCooldown() {
    if (!ext) return 3.0;
    const qsCnt = relicCount("quicksilver_spur");
    const base = 2.6 * (1 - hyperbolic(qsCnt, 0.25));
    const riftCnt = player.passives.rift_treads?.count || 0;
    return Math.max(0.75, base * Math.pow(0.9, riftCnt));
  }
  function getDodgeChance() {
    const raw = passiveSum("dodgeChance");
    if (ext) return Math.min(0.65, hyperbolic(raw * 10, 0.11));
    return Math.min(0.6, raw);
  }
  function getDamageReduction() {
    const raw = passiveSum("damageReduction");
    if (ext) return Math.min(0.65, hyperbolic(raw * 10, 0.11));
    return Math.min(0.6, raw);
  }

  function healPlayer(amount, source = null) {
    if (ext && (source === "vampire_fang" || source === "drain")) {
      if (ext.sustainHealIcd > 0) return;
      amount = Math.min(amount, player.maxHp * 0.06);
      ext.sustainHealIcd = 0.6;
    }
    const prev = player.hp;
    player.hp = Math.min(player.hp + amount, player.maxHp);
    if (ext && player.hp - prev >= 0.9 && source && source !== "regen") {
      emitExt({ type: "heal", amount: player.hp - prev, x: player.x, y: player.y, source });
    }
  }

  function gainExp(amount) {
    p1.exp += amount * getExpMult();
    let ups = 0;
    while (p1.exp >= p1.expToNext) {
      p1.exp -= p1.expToNext;
      p1.level++;
      p1.expToNext = ext
        ? Math.floor(p1.expToNext * (p1.level < 14 ? 1.14 : 1.115))
        : Math.floor(p1.expToNext * 1.2);
      if (!p1.downed && !p1.dead) p1.hp = Math.min(p1.hp + (ext ? 14 : 20), p1.maxHp);
      if (ext && ext.coop && ext.p2) {
        ext.p2.level = p1.level;
        ext.p2.exp = p1.exp;
        ext.p2.expToNext = p1.expToNext;
        if (!ext.p2.downed && !ext.p2.dead) ext.p2.hp = Math.min(ext.p2.hp + 14, ext.p2.maxHp);
      }
      ups++;
    }
    if (ext && ext.coop && ext.p2) {
      ext.p2.exp = p1.exp;
      ext.p2.expToNext = p1.expToNext;
    }
    if (ups > 0) sim.pendingLevelUps += ups;
  }

  function damagePlayer(damage, sourceProj = null) {
    if (player.invincible || player.dead) return;
    if (ext && (ext.dashTimer > 0 || ext.buffs.sanctuary > 0)) return;
    // Sovereign Aegis: orbiting iron shield absorbs hit completely + blasts retaliatory shockwave!
    if (ext && ext.aegisCharges > 0) {
      const aegisW = player.weapons.find((w) => w.id === "aegis");
      const evolved = Boolean(aegisW && isWeaponEvolved(aegisW));
      ext.aegisCharges--;
      player.invincible = true;
      player.invincibleTimer = 0.45;
      const shockR = (aegisW ? getWeaponRange(aegisW) : 145) * (evolved ? 1.32 : 1.0);
      const shockDmg = aegisW ? getWeaponDamage(aegisW) * (evolved ? 1.45 : 1.0) : 42;
      const cands = spatial.queryRect(player.x, player.y, shockR);
      for (let i = 0; i < cands.length; i++) {
        const e = cands[i];
        const dx = e.x - player.x, dy = e.y - player.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= shockR) {
          const hitDmg = aegisW ? rollWeaponCrit(aegisW, shockDmg) : shockDmg;
          damageEnemy(e, hitDmg, "aegis", lastRollWasCrit);
          const kb = (e.boss ? 18 : e.miniboss ? 36 : 95) * (evolved ? 1.35 : 1.0) * (e.wardedBy ? 0.35 : 1);
          const nx = dist > 1 ? dx / dist : 1;
          const ny = dist > 1 ? dy / dist : 0;
          e.x = Math.max(24, Math.min(SIM_CONFIG.ARENA_WIDTH - 24, e.x + nx * kb));
          e.y = Math.max(24, Math.min(SIM_CONFIG.ARENA_HEIGHT - 24, e.y + ny * kb));
          if (evolved && !e.boss) e.stunTimer = Math.max(e.stunTimer || 0, 1.1);
        }
      }
      // Lv.5 Bastion of Dusk: reflect blocked enemy projectile back as a piercing golden bolt!
      if (evolved && sourceProj) {
        const revAng = Math.atan2(-sourceProj.vy, -sourceProj.vx);
        const rSpd = 620;
        pushExtProj(sim.projectiles, {
          uid: nextUid++, x: player.x, y: player.y, startX: player.x, startY: player.y,
          angle: revAng, def: aegisW?.def || ALL_WEAPON_BY_ID.aegis, damage: shockDmg * 1.25,
          level: 5, size: 11, speed: rSpd, piercing: true, homing: false, arc: false, boomerang: false,
          explode: false, explodeRadius: 0, vx: Math.cos(revAng) * rSpd, vy: Math.sin(revAng) * rSpd,
          life: 2.2, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: 900,
          id: "aegis_bolt", isDuplicate: true,
        }, MAX_EXT_PLAYER_PROJ);
      }
      emitExt({ type: "aegis_block", x: player.x, y: player.y, radius: shockR, evolved, reflected: Boolean(evolved && sourceProj) });
      return;
    }
    // Obsidian Buckler: stone ward negates 1 incoming hit (hyperbolic recharge)
    const buckCnt = relicCount("obsidian_buckler");
    if (ext && buckCnt > 0 && ext.bucklerTimer <= 0) {
      ext.bucklerTimer = 22 / (1 + 0.35 * (buckCnt - 1));
      player.invincible = true;
      player.invincibleTimer = 0.45;
      emitExt({ type: "buckler_block", x: player.x, y: player.y });
      return;
    }
    const dodge = getDodgeChance();
    if (dodge > 0 && rng() < dodge) {
      if (ext) emitExt({ type: "dodge", x: player.x, y: player.y });
      return;
    }
    const afterArmor = Math.max(1, damage - getArmor());
    const taken = Math.max(1, afterArmor * (1 - getDamageReduction()));
    player.hp -= taken;
    player.invincible = true;
    player.invincibleTimer = SIM_CONFIG.INVINCIBILITY_TIME;
    if (ext) {
      emitExt({ type: "player_hurt", amount: taken, x: player.x, y: player.y, playerIdx: (ext.coop && player === ext.p2) ? 1 : 0 });
      dropStyleOnDamage();
      // Barbed Halo (Razorwire): taking damage fires 5 (+2/stack) piercing bone needles radially!
      const haloCnt = relicCount("barbed_halo");
      if (haloCnt > 0) {
        const needleCount = 5 + (haloCnt - 1) * 2;
        const needleDmg = 26 * getDamageMult() * (1 + 0.3 * (haloCnt - 1)) * getProcDmgMult();
        const baseAng = extRng() * Math.PI * 2;
        for (let k = 0; k < needleCount; k++) {
          const a = baseAng + (k / needleCount) * Math.PI * 2;
          pushExtProj(sim.projectiles, {
            uid: nextUid++, x: player.x, y: player.y, startX: player.x, startY: player.y,
            angle: a, def: { id: "bone_needle" }, damage: needleDmg, level: 1,
            size: 7, speed: 560, piercing: true, homing: false, arc: false, boomerang: false,
            explode: false, explodeRadius: 0, vx: Math.cos(a) * 560, vy: Math.sin(a) * 560,
            life: 0.9, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: 420,
            id: "bone_needle", isDuplicate: true,
          }, MAX_EXT_PLAYER_PROJ);
        }
        emitExt({ type: "barbed_halo", x: player.x, y: player.y, count: needleCount });
      }
    }
    if (player.hp <= 0) {
      // Chrono Pendulum (Mythic): N Temporal Rewinds per stage (stackable!)
      const chronoCnt = relicCount("chrono_pendulum");
      if (ext && chronoCnt > 0 && ext.chronoRewindsUsed < chronoCnt) {
        ext.chronoRewindsUsed++;
        ext.chronoUsedThisStage = true;
        player.hp = Math.max(1, player.maxHp * 0.5);
        player.dead = false;
        player.invincible = true;
        player.invincibleTimer = 2.0;
        for (let i = 0; i < sim.enemies.length; i++) {
          sim.enemies[i].stunTimer = Math.max(sim.enemies[i].stunTimer || 0, 3.0);
          sim.enemies[i].slowTimer = Math.max(sim.enemies[i].slowTimer || 0, 3.0);
          sim.enemies[i].slowPct = 0.95;
        }
        emitExt({ type: "chrono_rewind", x: player.x, y: player.y });
        return;
      }
      player.hp = 0;
      if (ext && ext.coop) {
        player.downed = true;
        player.reviveProgress = 0;
        const other = player === ext.p2 ? p1 : ext.p2;
        if (!other || other.downed || other.dead) {
          p1.dead = true;
          if (ext.p2) ext.p2.dead = true;
        } else {
          player.dead = false;
          emitExt({ type: "hunter_downed", playerIdx: player === ext.p2 ? 1 : 0, x: player.x, y: player.y });
        }
      } else {
        player.dead = true;
      }
    }
  }

  // --- Enemy helpers ---
  function createEnemy(x, y, type, hpMult, dmgMult) {
    const maxHp = type.hp * hpMult;
    const fireTimer = type.fireCooldown ? type.fireCooldown * (0.5 + rng() * 0.5) : 0;
    const dashTimer = type.dashInterval ? type.dashInterval * (0.3 + rng() * 0.7) : 0;
    const cloneTimer = type.cloneCooldown ? type.cloneCooldown * (0.6 + rng() * 0.8) : 0;
    const extSpdMult = ext ? (diffDef.id === "nightmare" ? 1.18 : 1.1) : 1;
    return {
      uid: nextUid++,
      x,
      y,
      type,
      size: type.size,
      maxHp,
      hp: maxHp,
      speed: type.speed * extSpdMult,
      damage: type.damage * dmgMult,
      expValue: type.exp,
      id: type.id,
      boss: Boolean(type.boss),
      miniboss: Boolean(type.miniboss),
      flashTimer: 0,
      ability: type.ability,
      abilityTimer: extended ? (type.miniboss ? 2.1 : 2.3) : 3,
      telegraphTimer: 0,
      telegraphAngle: 0,
      telegraphKind: null,
      spiralPhase: 0,
      archetype: type.archetype || "chaser",
      ranged: Boolean(type.ranged),
      sniper: Boolean(type.sniper),
      warden: Boolean(type.warden),
      lobber: Boolean(type.lobber),
      rusher: Boolean(type.rusher),
      splitter: Boolean(type.splitter),
      dasher: Boolean(type.dasher),
      shielded: Boolean(type.shielded),
      bomber: Boolean(type.bomber),
      illusionist: Boolean(type.illusionist),
      fireTimer,
      dashTimer,
      dashActive: 0,
      dashAngle: 0,
      lungeWindup: 0,
      sniperLockTimer: 0,
      sniperAngle: 0,
      sniperFrozen: false,
      rushing: false,
      wardedBy: 0,
      shieldHp: type.shieldHp ? type.shieldHp * hpMult : 0,
      fuseTimer: 0,
      fuseArmed: false,
      cloneTimer,
      slowTimer: 0,
      slowPct: 0,
      stunTimer: 0,
      blightTimer: 0,
      blightDmg: 0,
      blightTick: 0,
      blightEvolved: false,
      vulnTimer: 0,
      vulnPct: 0,
      whipTagTimer: 0,
      whipTagDmg: 0,
      whipTagCrit: 0,
      whipTagEvolved: false,
      whipTagBurstIcd: 0,
      procIcd: 0,
      champion: false,
      lastExcessDmg: 0,
      deathChainDepth: 0,
      phase: 1,
      bossAttackIdx: 0,
      bossSubTimer: 0,
      bossChainLeft: 0,
      bossDpsAccum: 0,
      bossOverlapTimer: 2.4,
      staggerTimer: 0,
      boneWardTimer: 0,
      miniChainLeft: 0,
      miniBurstLeft: 0,
      miniBurstTimer: 0,
      slamPending: false,
      isBossEcho: false,
      isClone: false,
    };
  }

  function damageEnemy(enemy, damage, weaponId = null, isCrit = false, fromSplash = false, fromEcho = false, chainDepth = 0) {
    let dmg = damage;
    let effectiveCrit = Boolean(isCrit);
    if (ext) {
      // Terraria Whip Tag Synergy: flat bonus DMG & bonus Crit Chance from all other weapons/summons/procs!
      if (enemy.whipTagTimer > 0 && weaponId !== "whip") {
        dmg += enemy.whipTagDmg || 0;
        if (!effectiveCrit && enemy.whipTagCrit > 0 && extRng() < enemy.whipTagCrit) {
          effectiveCrit = true;
          dmg *= 2;
        }
      }
      // Rusted Chakram vulnerability shred
      if (enemy.vulnTimer > 0 && enemy.vulnPct > 0) {
        dmg *= (1 + enemy.vulnPct);
      }
      // Plague Doctor passive: +28% DoT & Fire/Blight status damage
      const hDefDmg = getHunterDef(player);
      if (hDefDmg && hDefDmg.statusDmgMult && (
        weaponId === "plague" || weaponId === "censer" || weaponId === "mortar" ||
        weaponId === "ember_fan" || weaponId === "phoenix_feather" || weaponId === "hellfire_meteor" ||
        enemy.blightTimer > 0
      )) {
        dmg *= hDefDmg.statusDmgMult;
      }
      // Executioner's Mark Charm: +14%/stack vs Bosses, Mini-Bosses, or enemies < 50% HP
      const execCnt = player.passives.execution?.count || 0;
      if (execCnt > 0 && (enemy.boss || enemy.miniboss || enemy.hp < enemy.maxHp * 0.5)) {
        dmg *= (1 + 0.14 * execCnt);
      }
      // Crow's Talons (Crowbar): +35% (+25% soft-linear/stack) vs enemies > 85% HP
      const crowCnt = relicCount("crows_talons");
      if (crowCnt > 0 && enemy.hp > enemy.maxHp * 0.85) {
        dmg *= (1 + 0.35 + softLinear(crowCnt - 1, 0.25));
      }
      // Hunter's Glass (Armor-Piercing): +18% (+14% soft-linear/stack) vs Champions, Mini-Bosses, Bosses
      const huntCnt = relicCount("hunters_glass");
      if (huntCnt > 0 && (enemy.champion || enemy.miniboss || enemy.boss)) {
        dmg *= (1 + 0.18 + softLinear(huntCnt - 1, 0.14));
      }
      // Frostbite Signet: +25% soft-linear/stack vs slowed or stunned enemies
      const frostCnt = relicCount("frostbite_signet");
      if (frostCnt > 0 && ((enemy.slowTimer > 0) || (enemy.stunTimer > 0))) {
        dmg *= (1 + softLinear(frostCnt, 0.25));
      }
      // Shatterglass Lens: +35% soft-linear crit bonus
      const shatCnt = relicCount("shatterglass_lens");
      if (effectiveCrit && shatCnt > 0) {
        dmg *= (1 + softLinear(shatCnt, 0.175));
      }
      // Bloodied Metronome: beat window crit/hit surge
      const metCnt = relicCount("bloodied_metronome");
      if (metCnt > 0 && ext.metronomePhase < 1.0) {
        if (effectiveCrit) dmg *= (1 + softLinear(metCnt, 0.175));
        else dmg *= (1 + softLinear(metCnt, 0.12));
      }
      // Hex Warden Aegis Tether: 38% damage reduction while linked to a live Hex Warden!
      if (enemy.wardedBy && !enemy.boss && !enemy.miniboss) {
        dmg *= 0.62;
      }
      // Staggered Boss vulnerability bonus (+35% damage taken when Bone Ward shattered!)
      if (enemy.staggerTimer > 0) {
        dmg *= 1.35;
      }
      // Anti-Melt Adaptive Boss Armor: 4.5% single-hit cap + rolling 1.0s DPS dampening above 11% Max HP/s
      if (enemy.boss && !enemy.isBossEcho && enemy.maxHp > 0) {
        const hitCap = enemy.maxHp * 0.045;
        if (dmg > hitCap) dmg = hitCap;
        const dpsCap = enemy.maxHp * 0.11;
        if (enemy.bossDpsAccum > dpsCap) {
          const over = enemy.bossDpsAccum / dpsCap - 1;
          dmg *= Math.max(0.22, 1 / (1 + over * 1.8));
        }
        enemy.bossDpsAccum += dmg;
      }
    }
    isCrit = effectiveCrit;
    let totalApplied = 0;
    if (enemy.shielded && enemy.shieldHp > 0) {
      const reduction = enemy.type.damageReduction ?? 0.5;
      const origDmg = dmg;
      dmg = origDmg * (1 - reduction);
      const shieldHit = Math.min(enemy.shieldHp, origDmg * reduction);
      enemy.shieldHp -= origDmg * reduction;
      totalApplied += shieldHit;
      if (enemy.shieldHp <= 0) {
        enemy.shieldHp = 0;
        enemy.shielded = false;
        // Shattering Necromancer's Breakable Bone Ward within 5s staggers him for 1.8s (+35% DMG taken)!
        if (ext && enemy.boss && enemy.id === "necromancer" && enemy.boneWardTimer > 0) {
          enemy.boneWardTimer = 0;
          enemy.staggerTimer = 1.8;
          enemy.telegraphTimer = 0;
          enemy.telegraphKind = null;
          emitExt({ type: "boss_stagger", x: enemy.x, y: enemy.y, name: enemy.type.name });
        }
      }
    }
    const hpBefore = Math.max(0, enemy.hp);
    enemy.hp -= dmg;
    totalApplied += Math.min(hpBefore, dmg);
    enemy.flashTimer = 0.08;
    if (ext) {
      if (enemy.hp <= 0) {
        enemy.lastExcessDmg = Math.max(0, -enemy.hp);
        enemy.deathChainDepth = chainDepth;
      } else {
        // Executioner's Bell (Old Guillotine): instantly executes non-bosses below hyperbolic threshold (asymptote 28%)
        const bellCnt = relicCount("executioners_bell");
        if (bellCnt > 0 && !enemy.boss && enemy.maxHp > 0) {
          const thresh = 0.28 * hyperbolic(bellCnt, 0.75);
          if (enemy.hp / enemy.maxHp < thresh) {
            totalApplied += enemy.hp;
            enemy.hp = 0;
            enemy.lastExcessDmg = 0;
            enemy.deathChainDepth = chainDepth;
            emitExt({ type: "exec_bell", x: enemy.x, y: enemy.y });
          }
        }
      }
    }
    if (ext && totalApplied > 0) {
      // Shooting the real Chrono Lich shatters its golden Echo Mirages!
      if (enemy.boss && enemy.id === "chrono_lich" && !enemy.isBossEcho) {
        for (let k = sim.enemies.length - 1; k >= 0; k--) {
          if (sim.enemies[k].isBossEcho) {
            emitExt({ type: "shatter_burst", x: sim.enemies[k].x, y: sim.enemies[k].y, radius: 50 });
            sim.enemies.splice(k, 1);
          }
        }
      }
      if (weaponId) {
        ext.damageByWeapon[weaponId] = (ext.damageByWeapon[weaponId] || 0) + totalApplied;
      }
      if (isCrit && !fromSplash && !fromEcho) {
        addStylePoints(8, { weaponId, reason: "crit" });
      }
      emitExt({
        type: "enemy_hit",
        uid: enemy.uid,
        x: enemy.x,
        y: enemy.y,
        damage: totalApplied,
        crit: Boolean(isCrit),
        weaponId,
        fromX: player.x,
        fromY: player.y,
        metronome: hasRelic("bloodied_metronome") && ext.metronomePhase < 1.0,
      });
      // Sanguine Chains shared damage echo (guarded by fromEcho to prevent infinite recursion!)
      if (!fromEcho && chainDepth < 3 && ext.chainLinks.length) {
        for (let ci = 0; ci < ext.chainLinks.length; ci++) {
          const link = ext.chainLinks[ci];
          if (link.enemies.includes(enemy)) {
            const echoDmg = totalApplied * link.echoPct;
            for (let m = 0; m < link.enemies.length; m++) {
              const peer = link.enemies[m];
              if (peer !== enemy && peer.hp > 0) {
                damageEnemy(peer, echoDmg, "chains", false, true, true, chainDepth + 1);
              }
            }
            break;
          }
        }
      }
      // Shatterglass Lens splash (0.25s ICD, stacked splash & sqrt radius)
      const shatCnt2 = relicCount("shatterglass_lens");
      if (isCrit && !fromSplash && !fromEcho && chainDepth < 3 && shatCnt2 > 0 && ext.shatterIcd <= 0) {
        ext.shatterIcd = 0.25;
        const sr = 65 * sqrtScale(shatCnt2, 0.12);
        const sr2 = sr * sr;
        const splashDmg = totalApplied * (0.3 + 0.15 * (shatCnt2 - 1));
        const cands = spatial.queryRect(enemy.x, enemy.y, sr);
        for (let i = 0; i < cands.length; i++) {
          const o = cands[i];
          if (o === enemy) continue;
          const dx = o.x - enemy.x, dy = o.y - enemy.y;
          if (dx * dx + dy * dy < sr2) {
            damageEnemy(o, splashDmg, weaponId, false, true, fromEcho, chainDepth + 1);
          }
        }
        emitExt({ type: "shatter_burst", x: enemy.x, y: enemy.y, radius: sr });
      }

      // Lv.5 Dusk Kaleidoscope Prismatic Tag Burst (70px, 85% dmg, 0.25s per-target ICD)
      if (enemy.whipTagTimer > 0 && enemy.whipTagEvolved && weaponId !== "whip" && !fromSplash && !fromEcho && chainDepth < 3 && enemy.whipTagBurstIcd <= 0) {
        enemy.whipTagBurstIcd = 0.25;
        const br = 70;
        const br2 = br * br;
        const burstDmg = totalApplied * 0.85;
        const cands = spatial.queryRect(enemy.x, enemy.y, br);
        for (let i = 0; i < cands.length; i++) {
          const o = cands[i];
          if (o === enemy) continue;
          const dx = o.x - enemy.x, dy = o.y - enemy.y;
          if (dx * dx + dy * dy <= br2) {
            damageEnemy(o, burstDmg, "whip", false, true, true, chainDepth + 1);
          }
        }
        if (hasPact("sanguine_tether")) {
          healPlayer(2, "drain");
        }
        emitExt({ type: "whip_tag_burst", x: enemy.x, y: enemy.y, radius: br });
      }

      // --- Pillar 2: Dusk Pact On-Hit Synergies (chainDepth < 3, guarded against recursion!) ---
      if (!fromSplash && !fromEcho && chainDepth < 3 && ext.procBudgetLeft > 0) {
        // 1. Frostfire Cataclysm: Igniting chilled foes detonates a Thermal Shatter AoE (+45% DMG)
        if (hasPact("frostfire_cataclysm") && enemy.slowTimer > 0 && (weaponId === "flamewalker" || weaponId === "censer" || weaponId === "mortar") && enemy.procIcd <= 0) {
          ext.procBudgetLeft--;
          enemy.procIcd = 0.25;
          const r = 92 * getAreaMult();
          const cands = spatial.queryRect(enemy.x, enemy.y, r);
          for (let i = 0; i < cands.length; i++) {
            const o = cands[i];
            if (o !== enemy && o.hp > 0 && Math.hypot(o.x - enemy.x, o.y - enemy.y) <= r) {
              damageEnemy(o, totalApplied * 0.45, weaponId, false, true, true, chainDepth + 1);
            }
          }
          emitExt({ type: "wisp_lantern_blast", x: enemy.x, y: enemy.y, radius: r });
        }
        // 2. Blighted Swarm: Shadow Familiar swoops spread Blight & boost status DMG
        if (hasPact("blighted_swarm") && weaponId === "familiar") {
          enemy.blightTimer = Math.max(enemy.blightTimer || 0, 3.2);
          enemy.blightDmg = Math.max(enemy.blightDmg || 0, 14 * getDamageMult());
        }
        // 3. Executioner's Choir: Bell hits auto-drop Guillotines on enemies below 30% HP
        if (hasPact("executioners_choir") && weaponId === "bell" && !enemy.boss && enemy.hp > 0 && (enemy.hp / enemy.maxHp) <= 0.30 && ext.guillotines.length < 10) {
          ext.procBudgetLeft--;
          ext.guillotines.push({
            uid: nextUid++, x: enemy.x, y: enemy.y, radius: 52, damage: totalApplied * 1.4,
            hangTimer: 0.16, maxHang: 0.16, evolved: false,
          });
        }
        // 4. Blade Tempest: Katana blink-slashes spray 4 piercing spectral daggers
        if (hasPact("blade_tempest") && weaponId === "katana" && enemy.procIcd <= 0) {
          ext.procBudgetLeft--;
          enemy.procIcd = 0.18;
          const baseA = extRng() * Math.PI * 2;
          for (let k = 0; k < 4; k++) {
            const a = baseA + (k / 4) * Math.PI * 2;
            pushExtProj(sim.projectiles, {
              uid: nextUid++, x: enemy.x, y: enemy.y, startX: enemy.x, startY: enemy.y,
              angle: a, def: ALL_WEAPON_BY_ID.knife, damage: totalApplied * 0.42, level: 4,
              size: 8, speed: 580, piercing: true, homing: false, arc: false, boomerang: false,
              explode: false, explodeRadius: 0, vx: Math.cos(a) * 580, vy: Math.sin(a) * 580,
              life: 0.65, hitEnemies: new Set([enemy]), shouldRemove: false, travelDist: 0, maxDist: 340,
              id: "knife", isDuplicate: true,
            }, MAX_EXT_PLAYER_PROJ);
          }
        }
        // 5. Voltaic Conduit: Lightning hits arc bonus bolts from active Conduits & Turrets
        if (hasPact("voltaic_conduit") && weaponId === "lightning" && enemy.procIcd <= 0) {
          enemy.procIcd = 0.22;
          const relays = [...ext.totems, ...ext.turrets];
          for (let ri = 0; ri < relays.length && ri < 3; ri++) {
            const rl = relays[ri];
            const tgt = spatial.findNearest(rl.x, rl.y, 260);
            if (tgt && tgt.hp > 0) {
              damageEnemy(tgt, totalApplied * 0.5, "lightning", false, true, true, chainDepth + 1);
              emitExt({ type: "totem_zap", x1: rl.x, y1: rl.y, x2: tgt.x, y2: tgt.y, evolved: true });
            }
          }
        }
        // 6. Refracted Judgment: Railgun hits while Mirrors are active fire a bonus refracted lance
        if (hasPact("refracted_judgment") && weaponId === "railgun" && ext.mirrors.length > 0 && enemy.procIcd <= 0) {
          enemy.procIcd = 0.25;
          const m = ext.mirrors[0];
          const tgt = spatial.findNearest(m.x, m.y, 420);
          if (tgt && tgt !== enemy && tgt.hp > 0) {
            const ang = Math.atan2(tgt.y - m.y, tgt.x - m.x);
            damageEnemy(tgt, totalApplied * 0.65, "railgun", true, true, true, chainDepth + 1);
            emitExt({ type: "railgun_fire", sx: m.x, sy: m.y, ex: tgt.x, ey: tgt.y, angle: ang, evolved: true, weakpoint: { x: tgt.x, y: tgt.y }, wallHits: [] });
          }
        }
        // 7. Astral Singularity: Black Hole ticks call down accelerated Starfall meteors
        if (hasPact("astral_singularity") && weaponId === "blackhole" && ext.starfalls.length < 4 && extRng() < 0.28) {
          ext.starfalls.push({
            uid: nextUid++, x: enemy.x, y: enemy.y, radius: 118 * getAreaMult(),
            timer: 0.45, maxTimer: 0.45, damage: totalApplied * 2.2, evolved: true,
            aftershocksLeft: 1, aftershockTimer: 0, landed: false, weapon: null, weaponId: "starfall",
          });
        }
      }

      // --- RoR2 On-Hit Relic Proc Chain Engine (chainDepth < 3, 40ms per-target micro-ICD, per-frame budget) ---
      if (!fromSplash && !fromEcho && chainDepth < 3 && ext.procBudgetLeft > 0 && enemy.procIcd <= 0) {
        const coeff = getWeaponProcCoeff(weaponId);
        if (coeff > 0) {
          const pChanceMult = getProcChanceMult();
          const pDmgMult = getProcDmgMult();
          let procced = false;

          // 1. Lute of Ruin (Ukulele): hyperbolic chance -> arcs lightning to 2+(n-1) nearby foes
          const luteCnt = relicCount("lute_of_ruin");
          if (luteCnt > 0 && ext.procBudgetLeft > 0) {
            const p = hyperbolic(luteCnt, 0.22) * coeff * pChanceMult;
            if (extRng() < p) {
              ext.procBudgetLeft--;
              procced = true;
              const maxArcs = Math.min(8, 2 + (luteCnt - 1));
              const arcR = 175 * sqrtScale(luteCnt, 0.1);
              const arcR2 = arcR * arcR;
              const arcDmg = totalApplied * 0.8 * pDmgMult;
              const cands = spatial.queryRect(enemy.x, enemy.y, arcR);
              const pts = [{ x: enemy.x, y: enemy.y }];
              let hits = 0;
              for (let i = 0; i < cands.length && hits < maxArcs; i++) {
                const o = cands[i];
                if (o === enemy || o.hp <= 0) continue;
                const dx = o.x - enemy.x, dy = o.y - enemy.y;
                if (dx * dx + dy * dy <= arcR2) {
                  damageEnemy(o, arcDmg, weaponId, false, true, false, chainDepth + 1);
                  pts.push({ x: o.x, y: o.y });
                  hits++;
                }
              }
              if (hits > 0) emitExt({ type: "lute_arc", pts });
            }
          }

          // 2. AtG Bone-Pod (AtG Missile Mk. 1): hyperbolic chance -> homing missile for 240% (+120%/stack) dmg
          const atgCnt = relicCount("atg_bone_pod");
          if (atgCnt > 0 && ext.procBudgetLeft > 0) {
            const p = hyperbolic(atgCnt, 0.11) * coeff * pChanceMult;
            if (extRng() < p) {
              ext.procBudgetLeft--;
              procced = true;
              const mDmg = Math.max(18 * getDamageMult(), totalApplied * (2.4 + 1.2 * (atgCnt - 1)) * pDmgMult);
              const ang = Math.atan2(enemy.y - player.y, enemy.x - player.x) + (extRng() - 0.5) * 1.1;
              const spd = 460;
              pushExtProj(sim.projectiles, {
                uid: nextUid++, x: player.x, y: player.y, startX: player.x, startY: player.y,
                angle: ang, def: { id: "atg_missile" }, damage: mDmg, level: 1,
                size: 8, speed: spd, piercing: false, homing: true, arc: false, boomerang: false,
                explode: true, explodeRadius: 46, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
                life: 2.6, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: 780,
                id: "atg_missile", isDuplicate: true, chainDepth: chainDepth + 1,
              }, MAX_EXT_PLAYER_PROJ);
              emitExt({ type: "atg_launch", x: player.x, y: player.y, angle: ang });
            }
          }

          // 3. Ember Signet (Kjaro's Band): heavy hits (>=180% weapon base dmg) summon roaring fire vortex (8s ICD)
          const emberCnt = relicCount("ember_signet");
          if (emberCnt > 0 && ext.emberIcd <= 0 && ext.procBudgetLeft > 0) {
            const wDef = weaponId ? ALL_WEAPON_BY_ID[weaponId] : null;
            const threshold = wDef ? wDef.baseDamage * 1.8 * getDamageMult() : 50 * getDamageMult();
            if (totalApplied >= Math.max(36, threshold)) {
              ext.procBudgetLeft--;
              procced = true;
              ext.emberIcd = 8.0 / (1 + 0.25 * (emberCnt - 1));
              if (ext.emberVortices.length < 6) {
                ext.emberVortices.push({
                  uid: nextUid++, x: enemy.x, y: enemy.y,
                  radius: 76 * sqrtScale(emberCnt, 0.14),
                  damage: (32 + 21 * (emberCnt - 1)) * getDamageMult() * pDmgMult,
                  life: 3.4, maxLife: 3.4, tickAccum: 0.2,
                  weaponId, chainDepth: chainDepth + 1,
                });
              }
              emitExt({ type: "ember_vortex", x: enemy.x, y: enemy.y, radius: 76 });
            }
          }

          if (procced) enemy.procIcd = 0.04;
        }
      }
    }
  }

  function triggerBossAbility(boss) {
    if (boss.ability === "summon") {
      const childDef = ENEMY_DEFS.skeleton;
      for (let i = 0; i < 3; i++) {
        const a = rng() * Math.PI * 2;
        sim.enemies.push(createEnemy(boss.x + crCos(a) * 80, boss.y + crSin(a) * 80, childDef, 2, 1.5));
      }
    } else if (boss.ability === "charge") {
      const dx = player.x - boss.x;
      const dy = player.y - boss.y;
      const d = Math.hypot(dx, dy) || 1;
      boss.x += (dx / d) * 120;
      boss.y += (dy / d) * 120;
    }
  }

  function updateMiniBoss(e, dt, dx, dy, d, tx, ty, slowMult) {
    const ab = e.ability;
    const dmgBase = 17 * (sim.enemyDmgMult || 1);

    // Chained multi-burst (Blood Inquisitor triple censer sweep)
    if (e.miniBurstLeft > 0) {
      e.miniBurstTimer -= dt;
      if (e.miniBurstTimer <= 0) {
        e.miniBurstLeft--;
        e.miniBurstTimer = 0.36;
        e.spiralPhase = (e.spiralPhase || 0) + 0.42;
        for (let k = 0; k < 10; k++) {
          const a = e.spiralPhase + (k / 10) * Math.PI * 2;
          sim.enemyProjectiles.push({
            uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * 235, vy: Math.sin(a) * 235,
            damage: dmgBase, life: 3.4, size: 7, shouldRemove: false,
          });
        }
      }
    }

    // Active telegraphed windup -> execute!
    if (e.telegraphTimer > 0) {
      e.telegraphTimer -= dt;
      if (e.telegraphTimer <= 0) {
        if (ab === "briar_lunge") {
          e.dashAngle = e.telegraphAngle;
          e.dashActive = 0.52;
          e.slamPending = true;
          // 8-way radial thorn bolts (blockable by walls!) + thorny root-wave slam at takeoff
          for (let k = 0; k < 8; k++) {
            const a = e.telegraphAngle + (k / 8) * Math.PI * 2;
            sim.enemyProjectiles.push({
              uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * 250, vy: Math.sin(a) * 250,
              damage: dmgBase, life: 3.2, size: 7, shouldRemove: false,
            });
          }
          emitExt({ type: "miniboss_ring", x: e.x, y: e.y, radius: 135, color: "#5EEAD4" });
        } else if (ab === "bone_slam") {
          // Cleaver leap toward player -> shockwave slam on landing!
          e.dashAngle = e.telegraphAngle;
          e.dashActive = 0.34;
          e.slamPending = true;
        } else if (ab === "rime_dash") {
          e.dashAngle = e.telegraphAngle;
          e.dashActive = 0.42;
          // Triple frost-pounce chain!
          if (e.miniChainLeft <= 0) e.miniChainLeft = 2;
          for (let k = -2; k <= 2; k++) {
            const a = e.telegraphAngle + k * 0.2;
            sim.enemyProjectiles.push({
              uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * 275, vy: Math.sin(a) * 275,
              damage: dmgBase, life: 3.0, size: 6, shouldRemove: false,
            });
          }
        } else if (ab === "blood_spiral") {
          e.spiralPhase = (e.spiralPhase || 0) + 0.45;
          for (let k = 0; k < 10; k++) {
            const a = e.spiralPhase + (k / 10) * Math.PI * 2;
            sim.enemyProjectiles.push({
              uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * 235, vy: Math.sin(a) * 235,
              damage: dmgBase, life: 3.4, size: 7, shouldRemove: false,
            });
          }
          e.miniBurstLeft = 2;
          e.miniBurstTimer = 0.36;
          if (sim.enemies.length < SIM_CONFIG.MAX_ENEMIES - 2) {
            for (let m = 0; m < 2; m++) {
              const a = extRng() * Math.PI * 2;
              sim.enemies.push(createEnemy(e.x + Math.cos(a) * 60, e.y + Math.sin(a) * 60, ENEMY_DEFS.mage, 1.4, sim.enemyDmgMult || 1));
            }
          }
        } else if (ab === "cinder_mortar") {
          // 4 predicted brimstone mortar rings leaving scorched ground pools!
          for (let m = 0; m < 4; m++) {
            const a = extRng() * Math.PI * 2;
            const dist = m === 0 ? 12 : 68 + extRng() * 82;
            const px = Math.max(50, Math.min(SIM_CONFIG.ARENA_WIDTH - 50, player.x + (ext.playerVelX || 0) * 0.35 + Math.cos(a) * dist));
            const py = Math.max(50, Math.min(SIM_CONFIG.ARENA_HEIGHT - 50, player.y + (ext.playerVelY || 0) * 0.35 + Math.sin(a) * dist));
            ext.bossHazards.push({
              uid: nextUid++, x: px, y: py, radius: 78, fuse: 1.05, maxFuse: 1.05,
              damage: dmgBase * 1.4, color: "#FF7A3D", leavePool: true,
            });
          }
        } else if (ab === "glacial_wave") {
          // Dual-speed 10-orb frost wave + frost shockwave
          for (let k = 0; k < 10; k++) {
            const a = (e.spiralPhase || 0) + (k / 10) * Math.PI * 2;
            const spd = k % 2 === 0 ? 235 : 175;
            sim.enemyProjectiles.push({
              uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
              damage: dmgBase * 1.15, life: 3.6, size: 8, shouldRemove: false,
            });
          }
          e.spiralPhase = (e.spiralPhase || 0) + 0.35;
          emitExt({ type: "miniboss_ring", x: e.x, y: e.y, radius: 170, color: "#9AE6FF" });
          if (Math.hypot(player.x - e.x, player.y - e.y) < 170 && !player.invincible) damagePlayer(dmgBase * 1.3);
        }
        e.telegraphKind = null;
      }
      if (e.flashTimer > 0) e.flashTimer -= dt;
      return;
    }

    let vx = tx * e.speed * slowMult;
    let vy = ty * e.speed * slowMult;
    if (e.dashActive > 0) {
      e.dashActive -= dt;
      const rushV = ab === "bone_slam" ? 410 : ab === "rime_dash" ? 400 : 365;
      vx = Math.cos(e.dashAngle) * rushV * slowMult;
      vy = Math.sin(e.dashAngle) * rushV * slowMult;
      if (e.dashActive <= 0) {
        if (e.slamPending) {
          e.slamPending = false;
          const r = ab === "bone_slam" ? 185 : 130;
          if (Math.hypot(player.x - e.x, player.y - e.y) < r && !player.invincible) {
            damagePlayer(dmgBase * 1.4);
          }
          if (ab === "bone_slam") {
            e.shielded = true;
            e.shieldHp = Math.min(e.maxHp * 0.3, (e.shieldHp || 0) + 125);
          }
          emitExt({ type: "miniboss_ring", x: e.x, y: e.y, radius: r, color: ab === "bone_slam" ? "#F2EAD8" : "#5EEAD4" });
        }
        if (ab === "rime_dash" && e.miniChainLeft > 0) {
          e.miniChainLeft--;
          e.telegraphAngle = Math.atan2(player.y - e.y, player.x - e.x);
          e.telegraphTimer = 0.36;
          e.telegraphKind = "lane";
        }
      }
    }
    e.x += vx * dt;
    e.y += vy * dt;
    if (ext && ext.walls.length && !e.type.ghost) {
      const hit = resolveCircleWalls(e, e.size * 0.82, ext.walls);
      if (hit && e.dashActive > 0) e.dashActive = 0;
    }
    e.x = Math.max(e.size, Math.min(SIM_CONFIG.ARENA_WIDTH - e.size, e.x));
    e.y = Math.max(e.size, Math.min(SIM_CONFIG.ARENA_HEIGHT - e.size, e.y));
    if (e.flashTimer > 0) e.flashTimer -= dt;

    e.abilityTimer -= dt;
    if (e.abilityTimer <= 0 && d < 580 && e.dashActive <= 0) {
      e.abilityTimer = ab === "blood_spiral" ? 2.8 : ab === "rime_dash" ? 2.6 : 3.1;
      e.telegraphAngle = Math.atan2(dy, dx);
      e.telegraphTimer = 0.56;
      e.telegraphKind = ab === "briar_lunge" || ab === "rime_dash" || ab === "bone_slam" ? "lane" : "ring";
    }
  }

  function updateMainBoss(e, dt, dx, dy, d, tx, ty, slowMult) {
    const dmgBase = 19 * (sim.enemyDmgMult || 1);
    e.bossDpsAccum *= Math.exp(-dt * 1.15);

    // Phase 2 Enrage Transition (< 50% HP)
    if (e.phase !== 2 && e.hp <= e.maxHp * 0.5) {
      e.phase = 2;
      e.abilityTimer = Math.min(e.abilityTimer, 0.75);
      e.bossOverlapTimer = 1.6;
      if (e.id === "necromancer") {
        e.shielded = true;
        e.shieldHp = e.maxHp * 0.18;
        e.boneWardTimer = 5.0;
      } else if (e.id === "reaper") {
        ext.eclipseDarkness = 0.25;
      } else if (e.id === "chrono_lich") {
        // Final Hour: Clock Rewind Surge accelerates all active enemy bullets by +30%!
        for (let k = 0; k < sim.enemyProjectiles.length; k++) {
          sim.enemyProjectiles[k].vx *= 1.3;
          sim.enemyProjectiles[k].vy *= 1.3;
        }
        emitExt({ type: "miniboss_ring", x: e.x, y: e.y, radius: 280, color: "#F5C451" });
      }
      emitExt({ type: "boss_phase2", bossId: e.id, name: e.type.name, x: e.x, y: e.y });
    }
    const p2 = e.phase === 2;
    if (e.id === "reaper" && p2) ext.eclipseDarkness = 0.25;
    const tempo = (e.id === "chrono_lich" && p2) ? 1.25 : 1.0;

    // Stagger state (from shattering Necromancer's Bone Ward!)
    if (e.staggerTimer > 0) {
      e.staggerTimer = Math.max(0, e.staggerTimer - dt);
      e.flashTimer = Math.max(e.flashTimer, 0.04);
      return;
    }

    // Necromancer Breakable Bone Ward 5s countdown -> Necrotic Nova if unbroken!
    if (e.boneWardTimer > 0) {
      e.boneWardTimer -= dt;
      if (e.boneWardTimer <= 0) {
        if (e.shielded && e.shieldHp > 0) {
          e.shielded = false;
          e.shieldHp = 0;
          const novaR = 240;
          if (Math.hypot(player.x - e.x, player.y - e.y) < novaR && !player.invincible) {
            damagePlayer(dmgBase * 1.65);
          }
          emitExt({ type: "miniboss_ring", x: e.x, y: e.y, radius: novaR, color: "#C056FF" });
        }
      }
    }

    // Phase II Overlapping Secondary Cadence!
    if (p2 && e.telegraphTimer <= 0 && e.dashActive <= 0) {
      e.bossOverlapTimer -= dt * tempo;
      if (e.bossOverlapTimer <= 0) {
        e.bossOverlapTimer = 3.8;
        if (e.id === "reaper") {
          // P2 Dusk Eclipse: 360° Reaping Spiral with crisp dash-through gaps
          const n = 14;
          for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2 + (e.spiralPhase || 0) * 0.3;
            sim.enemyProjectiles.push({
              uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * 235, vy: Math.sin(a) * 235,
              damage: dmgBase, life: 3.5, size: 8, shouldRemove: false, curveRate: 0.28, kind: "scythe",
            });
          }
          e.spiralPhase = (e.spiralPhase || 0) + 1;
        } else if (e.id === "necromancer") {
          // P2 Sovereign's Dirge: tracking Twin Skeletal Claw Slams
          for (let c = 0; c < 2; c++) {
            const lead = 0.25 + c * 0.35;
            const cx = Math.max(70, Math.min(SIM_CONFIG.ARENA_WIDTH - 70, player.x + (ext.playerVelX || 0) * lead + (c === 0 ? -36 : 36)));
            const cy = Math.max(70, Math.min(SIM_CONFIG.ARENA_HEIGHT - 70, player.y + (ext.playerVelY || 0) * lead));
            ext.bossHazards.push({
              uid: nextUid++, x: cx, y: cy, radius: 84, fuse: 0.72 + c * 0.22, maxFuse: 0.72 + c * 0.22,
              damage: dmgBase * 1.45, color: "#C056FF",
            });
          }
        } else if (e.id === "void_lord" || e.id === "ice_queen") {
          // P2 Event Horizon: crisscrossing Void Rift Lasers + chilling frost-void pool
          for (let rl = 0; rl < 2; rl++) {
            const ang = (rl === 0 ? 0.35 : -0.35) + Math.atan2(dy, dx);
            ext.bossEffects.push({
              uid: nextUid++, kind: "rift_laser",
              x: player.x + (rl === 0 ? -40 : 40), y: player.y + (rl === 0 ? 35 : -35),
              angle: ang, length: 520, chargeTimer: 0.75, maxCharge: 0.75, activeTimer: 0.35,
              damage: dmgBase * 1.35, hitIcd: 0,
            });
          }
          ext.enemyPools.push({
            uid: nextUid++, x: player.x, y: player.y, radius: 68,
            life: 3.4, maxLife: 3.4, tickAccum: 0.35, damage: dmgBase * 0.55, kind: "frost_void",
          });
        } else {
          // Chrono Lich P2 Final Hour: Clock Rewind Surge (+30% active enemy bullet speed!)
          for (let k = 0; k < sim.enemyProjectiles.length; k++) {
            sim.enemyProjectiles[k].vx *= 1.3;
            sim.enemyProjectiles[k].vy *= 1.3;
          }
          emitExt({ type: "miniboss_ring", x: e.x, y: e.y, radius: 220, color: "#F5C451" });
        }
      }
    }

    // Active telegraph windup -> execute attack
    if (e.telegraphTimer > 0) {
      e.telegraphTimer -= dt * tempo;
      if (e.telegraphTimer <= 0) {
        const atk = e.telegraphKind;
        e.telegraphKind = null;

        if (atk === "reaper_rush") {
          e.dashAngle = e.telegraphAngle;
          e.dashActive = 0.42;
          // 2 rapid angled rushes in P1, 3 blistering cross-slashes in P2!
          if (!e.bossChainInProgress) {
            e.bossChainInProgress = true;
            e.bossChainLeft = p2 ? 2 : 1;
          }
          emitExt({ type: "boss_slash", x: e.x, y: e.y, angle: e.dashAngle, length: 300 });
        } else if (atk === "reaper_fan") {
          // 5 Returning Harvester Boomerangs: fly out 0.65s -> pause 0.35s at apex -> snap straight back at player!
          const n = 5;
          for (let k = 0; k < n; k++) {
            const off = (k - (n - 1) / 2) * 0.24;
            const a = e.telegraphAngle + off;
            sim.enemyProjectiles.push({
              uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * 320, vy: Math.sin(a) * 320,
              damage: dmgBase * 1.1, life: 3.8, size: 10, shouldRemove: false,
              kind: "reaper_boom", boomState: "out", boomTimer: 0.65,
            });
          }
          if (p2 && sim.enemies.length < SIM_CONFIG.MAX_ENEMIES - 2) {
            for (let m = 0; m < 2; m++) {
              const a = extRng() * Math.PI * 2;
              sim.enemies.push(createEnemy(e.x + Math.cos(a) * 85, e.y + Math.sin(a) * 85, ENEMY_DEFS.ghost, 1.35, sim.enemyDmgMult || 1));
            }
          }
        } else if (atk === "reaper_ring") {
          // 4 staggered Soul Toll execution death-sigil blasts
          for (let m = 0; m < 4; m++) {
            const a = (m / 4) * Math.PI * 2 + extRng() * 0.4;
            const dist = m === 0 ? 10 : 78 + extRng() * 64;
            const fuse = 0.72 + m * 0.14;
            ext.bossHazards.push({
              uid: nextUid++,
              x: Math.max(60, Math.min(SIM_CONFIG.ARENA_WIDTH - 60, player.x + Math.cos(a) * dist)),
              y: Math.max(60, Math.min(SIM_CONFIG.ARENA_HEIGHT - 60, player.y + Math.sin(a) * dist)),
              radius: 78, fuse, maxFuse: fuse, damage: dmgBase * 1.4, color: "#E03E4F",
            });
          }
        } else if (atk === "necro_spiral") {
          // Dual-Speed Counter-Rotating Bone Spirals (wall-blockable!)
          const dir = (e.spiralPhase || 0) % 2 === 0 ? 1 : -1;
          e.spiralPhase = (e.spiralPhase || 0) + 1;
          const rings = [
            { cnt: p2 ? 12 : 9, spd: 240, spin: dir },
            { cnt: p2 ? 10 : 8, spd: 165, spin: -dir },
          ];
          for (let rIdx = 0; rIdx < rings.length; rIdx++) {
            const rg = rings[rIdx];
            for (let k = 0; k < rg.cnt; k++) {
              const a = (k / rg.cnt) * Math.PI * 2 + e.spiralPhase * 0.32 * rg.spin;
              sim.enemyProjectiles.push({
                uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * rg.spd, vy: Math.sin(a) * rg.spd,
                damage: dmgBase, life: 4.0, size: 7, shouldRemove: false,
                curveRate: rg.spin * 0.2, kind: "bone",
              });
            }
          }
        } else if (atk === "necro_cage") {
          // Grave Cage (68° escape gap!) + Inner Crimson Curse blast forcing dash-out!
          const cx = player.x, cy = player.y;
          ext.bossEffects.push({
            uid: nextUid++, kind: "grave_cage", x: cx, y: cy, radius: 138,
            gapAngle: extRng() * Math.PI * 2, gapHalf: (68 * Math.PI) / 360,
            fuse: 0.95, maxFuse: 0.95, damage: dmgBase * 1.5,
          });
          ext.bossHazards.push({
            uid: nextUid++, x: cx, y: cy, radius: 106, fuse: 1.05, maxFuse: 1.05,
            damage: dmgBase * 1.35, color: "#E03E4F",
          });
        } else if (atk === "necro_choir") {
          // Breakable 18% Bone Ward (5s) + 3 Shielded Ossuary Knights!
          e.shielded = true;
          e.shieldHp = Math.max(e.shieldHp || 0, e.maxHp * 0.18);
          e.boneWardTimer = 5.0;
          if (sim.enemies.length < SIM_CONFIG.MAX_ENEMIES - 3) {
            for (let m = 0; m < 3; m++) {
              const a = (m / 3) * Math.PI * 2 + extRng() * 0.35;
              const kgt = createEnemy(e.x + Math.cos(a) * 80, e.y + Math.sin(a) * 80, ENEMY_DEFS.skeleton, 1.6, sim.enemyDmgMult || 1);
              kgt.shielded = true;
              kgt.shieldHp = kgt.maxHp * 0.6;
              sim.enemies.push(kgt);
            }
          }
        } else if (atk === "void_singularity") {
          // Singularity Pull + Collapsing Void Ring (250px -> 36px, forcing clean Shadowstep Dash through!)
          const sx = Math.max(120, Math.min(SIM_CONFIG.ARENA_WIDTH - 120, (e.x + player.x) * 0.5));
          const sy = Math.max(120, Math.min(SIM_CONFIG.ARENA_HEIGHT - 120, (e.y + player.y) * 0.5));
          ext.bossEffects.push({
            uid: nextUid++, kind: "singularity", x: sx, y: sy, radius: 175,
            life: 1.8, maxLife: 1.8, damage: dmgBase * 1.45,
          });
          ext.bossEffects.push({
            uid: nextUid++, kind: "collapsing_ring", x: sx, y: sy,
            startR: 255, endR: 34, radius: 255, life: 1.65, maxLife: 1.65,
            damage: dmgBase * 1.35, hitIcd: 0,
          });
        } else if (atk === "void_beams") {
          // Reversing Abyssal Beams (4 P1 / 6 P2): mid-sweep 0.45s gold warning flash -> reverses direction!
          const dir = ((e.spiralPhase || 0) % 2 === 1 ? -1 : 1);
          ext.bossEffects.push({
            uid: nextUid++, kind: "abyssal_beams", bossUid: e.uid, x: e.x, y: e.y,
            count: p2 ? 6 : 4, angle: e.telegraphAngle,
            rotSpeed: dir * (40 * Math.PI) / 180,
            chargeTimer: 0.85, maxCharge: 0.85, activeTimer: 2.8, maxActive: 2.8,
            reverseWarn: 0, reversed: false, reverseAt: 1.45,
            length: 480, damage: dmgBase * 1.2, hitIcd: 0,
          });
          e.spiralPhase = (e.spiralPhase || 0) + 1;
        } else if (atk === "void_rifts") {
          // Dimensional Blink Ambush: 0.7s violet rift ahead of player movement -> teleport + diamond shard burst!
          const bx = Math.max(100, Math.min(SIM_CONFIG.ARENA_WIDTH - 100, player.x + (ext.playerVelX || ext.lastFacingX * 160) * 0.65));
          const by = Math.max(100, Math.min(SIM_CONFIG.ARENA_HEIGHT - 100, player.y + (ext.playerVelY || ext.lastFacingY * 160) * 0.65));
          ext.bossEffects.push({
            uid: nextUid++, kind: "void_blink", bossUid: e.uid, x: bx, y: by,
            fuse: 0.7, maxFuse: 0.7, damage: dmgBase * 1.15,
          });
        } else if (atk === "chrono_fracture") {
          // 4 Expanding Golden Temporal Fracture slow zones (-50% speed) -> heavy shatter!
          for (let m = 0; m < 4; m++) {
            const a = (m / 4) * Math.PI * 2 + extRng() * 0.45;
            const dist = m === 0 ? 14 : 102 + extRng() * 58;
            ext.bossEffects.push({
              uid: nextUid++, kind: "chrono_zone",
              x: Math.max(80, Math.min(SIM_CONFIG.ARENA_WIDTH - 80, player.x + Math.cos(a) * dist)),
              y: Math.max(80, Math.min(SIM_CONFIG.ARENA_HEIGHT - 80, player.y + Math.sin(a) * dist)),
              radius: 96, fuse: 0.9, maxFuse: 0.9, damage: dmgBase * 1.5,
            });
          }
        } else if (atk === "chrono_pendulum") {
          // Staggered Time-Stop Volley: 2 waves that freeze mid-air and RE-AIM toward player's NEW position!
          const cnt = p2 ? 14 : 10;
          for (let wv = 0; wv < 2; wv++) {
            for (let k = 0; k < cnt; k++) {
              const a = (k / cnt) * Math.PI * 2 + (e.spiralPhase || 0) * 0.25 + wv * 0.16;
              const spd = (195 + wv * 35) * tempo;
              sim.enemyProjectiles.push({
                uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
                damage: dmgBase, life: 4.4, size: 7, shouldRemove: false,
                freezeAt: 0.36 + wv * 0.18, frozenTimer: 0.65 + wv * 0.15,
                burstSpeed: 335 * tempo, reaimOnUnfreeze: true,
                pendulumState: "flying", kind: "chrono",
              });
            }
          }
          e.spiralPhase = (e.spiralPhase || 0) + 1;
        } else if (atk === "chrono_mirage") {
          // True Echo Trio (1 Real Lich with crimson-gold cracked mask gleam + 2 Echoes)
          let existingEchoes = 0;
          for (let k = 0; k < sim.enemies.length; k++) if (sim.enemies[k].isBossEcho) existingEchoes++;
          if (existingEchoes < 2) {
            for (let m = 0; m < 2 - existingEchoes; m++) {
              const a = extRng() * Math.PI * 2;
              const echo = createEnemy(
                Math.max(80, Math.min(SIM_CONFIG.ARENA_WIDTH - 80, e.x + Math.cos(a) * 145)),
                Math.max(80, Math.min(SIM_CONFIG.ARENA_HEIGHT - 80, e.y + Math.sin(a) * 145)),
                e.type, 0.2, sim.enemyDmgMult || 1
              );
              echo.boss = false;
              echo.isBossEcho = true;
              echo.hp = Math.max(90, e.maxHp * 0.08);
              echo.maxHp = echo.hp;
              echo.ranged = true;
              echo.fireTimer = 1.0;
              sim.enemies.push(echo);
            }
          }
        }
      }
      if (e.flashTimer > 0) e.flashTimer -= dt;
      return;
    }

    // Movement (including Reaper Scythe Rush leaving 2.5s burning crimson slash rifts!)
    let vx = tx * e.speed * slowMult * tempo;
    let vy = ty * e.speed * slowMult * tempo;
    if (e.dashActive > 0) {
      e.dashActive -= dt;
      const rushSpd = p2 ? 590 : 520;
      vx = Math.cos(e.dashAngle) * rushSpd;
      vy = Math.sin(e.dashAngle) * rushSpd;
      // Drop 2.5s burning crimson slash rifts along Reaper's rush path!
      if (e.id === "reaper") {
        e.bossSubTimer = (e.bossSubTimer || 0) - dt;
        if (e.bossSubTimer <= 0 && ext.enemyPools.length < 28) {
          e.bossSubTimer = 0.095;
          ext.enemyPools.push({
            uid: nextUid++, x: e.x, y: e.y, radius: 42,
            life: 2.5, maxLife: 2.5, tickAccum: 0.25, damage: dmgBase * 0.65, kind: "slash_rift",
          });
        }
      }
      if (e.dashActive <= 0) {
        if (e.bossChainLeft > 0) {
          e.bossChainLeft--;
          e.telegraphAngle = Math.atan2(player.y - e.y, player.x - e.x);
          e.telegraphTimer = p2 ? 0.34 : 0.4;
          e.telegraphKind = "reaper_rush";
        } else {
          e.bossChainInProgress = false;
        }
      }
    }
    e.x = Math.max(e.size + 10, Math.min(SIM_CONFIG.ARENA_WIDTH - e.size - 10, e.x + vx * dt));
    e.y = Math.max(e.size + 10, Math.min(SIM_CONFIG.ARENA_HEIGHT - e.size - 10, e.y + vy * dt));
    if (e.flashTimer > 0) e.flashTimer -= dt;

    // Cycle through the boss's signature attacks (-28% tighter recovery!)
    e.abilityTimer -= dt * tempo;
    if (e.abilityTimer <= 0 && e.dashActive <= 0) {
      const idx = e.bossAttackIdx % 3;
      e.bossAttackIdx++;
      e.telegraphAngle = Math.atan2(dy, dx);
      if (e.id === "reaper") {
        const seq = ["reaper_rush", "reaper_fan", "reaper_ring"];
        e.telegraphKind = seq[idx];
        e.telegraphTimer = idx === 0 ? 0.62 : 0.56;
        e.abilityTimer = p2 ? 1.95 : 2.45;
      } else if (e.id === "necromancer") {
        const seq = ["necro_spiral", "necro_cage", "necro_choir"];
        e.telegraphKind = seq[idx];
        e.telegraphTimer = 0.6;
        e.abilityTimer = p2 ? 2.1 : 2.6;
      } else if (e.id === "void_lord" || e.id === "ice_queen") {
        const seq = ["void_singularity", "void_beams", "void_rifts"];
        e.telegraphKind = seq[idx];
        e.telegraphTimer = idx === 1 ? 0.4 : 0.62;
        e.abilityTimer = p2 ? 2.4 : 2.95;
      } else {
        const seq = ["chrono_fracture", "chrono_pendulum", "chrono_mirage"];
        e.telegraphKind = seq[idx];
        e.telegraphTimer = 0.62;
        e.abilityTimer = p2 ? 2.05 : 2.6;
      }
    }
  }

  function updateEnemy(e, dt) {
    if (ext && ext.coop) {
      const tgt = nearestAliveHunter(e.x, e.y);
      if (tgt !== player) return withActiveHunter(tgt, () => updateEnemy(e, dt));
    }
    const dx = player.x - e.x;
    const dy = player.y - e.y;
    const d = Math.hypot(dx, dy);
    let vx = 0;
    let vy = 0;
    const tx = d > 0.01 ? dx / d : 0;
    const ty = d > 0.01 ? dy / d : 0;

    if (e.slowTimer > 0) e.slowTimer -= dt;
    if (ext) {
      if (e.vulnTimer > 0) e.vulnTimer = Math.max(0, e.vulnTimer - dt);
      if (e.whipTagTimer > 0) {
        e.whipTagTimer = Math.max(0, e.whipTagTimer - dt);
        if (e.whipTagTimer <= 0) { e.whipTagDmg = 0; e.whipTagCrit = 0; e.whipTagEvolved = false; }
      }
      if (e.whipTagBurstIcd > 0) e.whipTagBurstIcd = Math.max(0, e.whipTagBurstIcd - dt);
      if (e.procIcd > 0) e.procIcd = Math.max(0, e.procIcd - dt);
    }
    if (ext && e.blightTimer > 0) {
      e.blightTimer -= dt;
      e.blightTick += dt;
      if (e.blightTick >= 0.45) {
        e.blightTick -= 0.45;
        damageEnemy(e, e.blightDmg, "plague", false, true, false);
      }
    }
    if (ext && (e.isObelisk || e.isMimic)) {
      if (e.flashTimer > 0) e.flashTimer -= dt;
      return;
    }
    if (ext && e.stunTimer > 0) {
      e.stunTimer -= dt;
      if (e.flashTimer > 0) e.flashTimer -= dt;
      return;
    }
    const slowMult = e.slowTimer > 0 ? 1 - (e.slowPct || 0) : 1;

    if (ext && e.miniboss) {
      updateMiniBoss(e, dt, dx, dy, d, tx, ty, slowMult);
      return;
    }
    if (ext && e.boss && !e.isBossEcho) {
      updateMainBoss(e, dt, dx, dy, d, tx, ty, slowMult);
      return;
    }
    if (ext && e.isBossEcho) {
      e.x += tx * e.speed * 0.7 * dt;
      e.y += ty * e.speed * 0.7 * dt;
      e.fireTimer -= dt;
      if (e.fireTimer <= 0) {
        e.fireTimer = 1.9;
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + Math.atan2(dy, dx);
          sim.enemyProjectiles.push({
            uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * 215, vy: Math.sin(a) * 215,
            damage: 14 * (sim.enemyDmgMult || 1), life: 2.8, size: 6, shouldRemove: false, kind: "chrono",
          });
        }
      }
      if (e.flashTimer > 0) e.flashTimer -= dt;
      return;
    }

    if (e.bomber) {
      const fuseRange = e.type.fuseRange || 80;
      if (d < fuseRange) e.fuseArmed = true;
      if (e.fuseArmed) {
        e.fuseTimer += dt;
        if (e.fuseTimer >= (e.type.fuseTime || 1.4)) {
          const br = e.type.blastRadius || SIM_CONFIG.BOMBER_DEFAULT_RADIUS;
          const bd = (e.type.blastDamage || 40) * (sim.enemyDmgMult || 1);
          const pd = Math.hypot(player.x - e.x, player.y - e.y);
          if (pd < br && !player.invincible) damagePlayer(bd);
          e.hp = 0;
          return;
        }
      }
      vx = tx * e.speed * slowMult;
      vy = ty * e.speed * slowMult;
      e.x += vx * dt;
      e.y += vy * dt;
      if (e.flashTimer > 0) e.flashTimer -= dt;
      return;
    }

    if (e.illusionist && !e.isClone) {
      e.cloneTimer -= dt;
      if (e.cloneTimer <= 0 && sim.enemies.length < SIM_CONFIG.MAX_ENEMIES) {
        e.cloneTimer = e.type.cloneCooldown || 5.5;
        const n = e.type.cloneCount || 2;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + rng() * 0.4;
          const clone = createEnemy(
            e.x + crCos(a) * 24,
            e.y + crSin(a) * 24,
            e.type,
            e.maxHp / Math.max(1, e.type.hp),
            (sim.enemyDmgMult || 1) * 0.6
          );
          clone.isClone = true;
          clone.hp = Math.max(8, e.type.hp * 0.4);
          clone.maxHp = clone.hp;
          sim.enemies.push(clone);
        }
      }
    }

    // --- 5 New Tactical Extended Enemy Behaviors (strictly extended: true!) ---
    if (ext && e.sniper) {
      // Dusk Marksman: halts at 240-360px, projects 0.85s crimson laser sight, fires fast 440px/s wall-blockable sniper bolt!
      if (e.sniperLockTimer > 0) {
        e.sniperLockTimer -= dt;
        if (e.sniperLockTimer > 0.23) {
          e.sniperAngle = Math.atan2(dy, dx);
          e.sniperFrozen = false;
        } else {
          if (!e.sniperFrozen) {
            e.sniperFrozen = true;
            emitExt({ type: "sniper_lock", x: e.x, y: e.y });
          }
        }
        if (e.sniperLockTimer <= 0) {
          const pspeed = e.type.projectileSpeed || 440;
          sim.enemyProjectiles.push({
            uid: nextUid++, x: e.x, y: e.y,
            vx: Math.cos(e.sniperAngle) * pspeed, vy: Math.sin(e.sniperAngle) * pspeed,
            damage: (e.type.projectileDamage || 22) * (sim.enemyDmgMult || 1),
            life: 2.2, size: 6, shouldRemove: false, kind: "sniper",
          });
          e.fireTimer = e.type.fireCooldown || 3.1;
          e.sniperFrozen = false;
        }
        if (e.flashTimer > 0) e.flashTimer -= dt;
        return;
      }
      const dir = d > 360 ? 1 : d < 240 ? -1 : 0;
      vx = tx * e.speed * dir * slowMult;
      vy = ty * e.speed * dir * slowMult;
      e.fireTimer -= dt;
      if (e.fireTimer <= 0 && d < (e.type.firingRange || 440)) {
        e.sniperLockTimer = 0.85;
        e.sniperAngle = Math.atan2(dy, dx);
        e.sniperFrozen = false;
      }
    } else if (ext && e.warden) {
      // Hex Warden: stays near mid-range allies (165-250px) while projecting Aegis Tethers
      const dir = d > 250 ? 1 : d < 165 ? -1 : 0;
      vx = tx * e.speed * dir * slowMult;
      vy = ty * e.speed * dir * slowMult;
    } else if (ext && e.lobber) {
      // Cinder Lobber: lobs high-arcing cursed fire flasks OVER cover walls onto player's predicted spot!
      const dir = d > 330 ? 1 : d < 210 ? -1 : 0;
      vx = tx * e.speed * dir * slowMult;
      vy = ty * e.speed * dir * slowMult;
      e.fireTimer -= dt;
      if (e.fireTimer <= 0 && d < (e.type.firingRange || 400)) {
        e.fireTimer = e.type.fireCooldown || 3.7;
        const txp = Math.max(55, Math.min(SIM_CONFIG.ARENA_WIDTH - 55, player.x + (ext.playerVelX || 0) * 0.45));
        const typ = Math.max(55, Math.min(SIM_CONFIG.ARENA_HEIGHT - 55, player.y + (ext.playerVelY || 0) * 0.45));
        if (ext.lobberFlasks.length < 18) {
          ext.lobberFlasks.push({
            uid: nextUid++, sx: e.x, sy: e.y, x: e.x, y: e.y, tx: txp, ty: typ,
            elapsed: 0, dur: 0.85, radius: 56,
            damage: (e.type.projectileDamage || 18) * (sim.enemyDmgMult || 1),
          });
        }
      }
    } else if (ext && e.rusher) {
      // Volatile Rusher: accelerates 1.55x within 170px, primes 0.55s amber blast ring on proximity!
      e.rushing = d < (e.type.surgeRange || 170);
      const mult = e.rushing ? 1.55 : 1.0;
      vx = tx * e.speed * mult * slowMult;
      vy = ty * e.speed * mult * slowMult;
      if (d < 54 && !e.fuseArmed) {
        e.fuseArmed = true;
        e.hp = 0; // Triggers immediate 0.55s amber detonation blast ring on death!
      }
    } else if (e.ranged && e.type.keepDistance) {
      const keep = e.type.keepDistance;
      const dir = d > keep + 30 ? 1 : d < keep - 30 ? -1 : 0;
      vx = tx * e.speed * dir * slowMult;
      vy = ty * e.speed * dir * slowMult;
      e.fireTimer -= dt;
      if (e.fireTimer <= 0 && d < e.type.firingRange) {
        const ang = crAtan2(dy, dx);
        const pspeed = e.type.projectileSpeed || 220;
        sim.enemyProjectiles.push({
          uid: nextUid++,
          x: e.x,
          y: e.y,
          vx: crCos(ang) * pspeed,
          vy: crSin(ang) * pspeed,
          damage: e.type.projectileDamage * (sim.enemyDmgMult || 1),
          life: 3,
          size: 6,
          shouldRemove: false,
        });
        e.fireTimer = e.type.fireCooldown || 2;
      }
    } else if (e.dasher) {
      if (ext) {
        // Predictive Flank-Lunger: leads player velocity (0.55s), pauses 0.38s crimson eye-gleam crouch -> directional lunge!
        e.dashTimer -= dt;
        if (e.dashActive > 0) {
          e.dashActive -= dt;
          vx = Math.cos(e.dashAngle) * 365 * slowMult;
          vy = Math.sin(e.dashAngle) * 365 * slowMult;
        } else if (e.lungeWindup > 0) {
          e.lungeWindup -= dt;
          vx = 0;
          vy = 0;
          if (e.lungeWindup <= 0) {
            e.dashActive = 0.52;
            e.dashTimer = (e.type.dashInterval || 3.5) * 0.85;
          }
        } else if (e.dashTimer <= 0 && d < 330) {
          const predX = player.x + (ext.playerVelX || 0) * 0.55;
          const predY = player.y + (ext.playerVelY || 0) * 0.55;
          e.dashAngle = Math.atan2(predY - e.y, predX - e.x);
          e.lungeWindup = 0.38;
          vx = 0;
          vy = 0;
        } else {
          // Predictive flanking pursuit
          const predX = player.x + (ext.playerVelX || 0) * 0.45;
          const predY = player.y + (ext.playerVelY || 0) * 0.45;
          const pdx = predX - e.x, pdy = predY - e.y;
          const pd = Math.hypot(pdx, pdy) || 1;
          vx = (pdx / pd) * e.speed * slowMult;
          vy = (pdy / pd) * e.speed * slowMult;
        }
      } else {
        e.dashTimer -= dt;
        if (e.dashActive > 0) {
          e.dashActive -= dt;
          vx = crCos(e.dashAngle) * (e.type.dashSpeed || 300) * slowMult;
          vy = crSin(e.dashAngle) * (e.type.dashSpeed || 300) * slowMult;
        } else if (e.dashTimer <= 0) {
          e.dashAngle = crAtan2(dy, dx);
          e.dashActive = e.type.dashDuration || 0.5;
          e.dashTimer = e.type.dashInterval || 3.5;
        } else {
          vx = tx * e.speed * slowMult;
          vy = ty * e.speed * slowMult;
        }
      }
    } else {
      vx = tx * e.speed * slowMult;
      vy = ty * e.speed * slowMult;
    }

    e.x += vx * dt;
    e.y += vy * dt;

    // Ground enemies smoothly flank around procedural arena walls in extended mode
    if (ext && ext.walls.length && !e.boss && !e.type.ghost && e.id !== "bat" && e.id !== "illusionist") {
      const blocked = resolveCircleWalls(e, e.size * 0.85, ext.walls);
      if (blocked) {
        const nl = Math.hypot(blocked.nx, blocked.ny) || 1;
        const nx = blocked.nx / nl;
        const ny = blocked.ny / nl;
        // Pick tangent direction that points closer to player
        const t1x = -ny, t1y = nx;
        const dot = t1x * tx + t1y * ty;
        const sign = dot >= 0 ? 1 : -1;
        e.x += t1x * sign * e.speed * slowMult * 0.72 * dt;
        e.y += t1y * sign * e.speed * slowMult * 0.72 * dt;
        resolveCircleWalls(e, e.size * 0.85, ext.walls);
      }
    }

    if (e.flashTimer > 0) e.flashTimer -= dt;

    if (e.boss) {
      e.abilityTimer -= dt;
      if (e.abilityTimer <= 0) {
        e.abilityTimer = e.ability === "summon" ? 6 : 4.5;
        triggerBossAbility(e);
      }
    }
  }

  // --- Weapon helpers ---
  function findPreferredTarget(x, y, maxDist) {
    if (!ext) return spatial.findNearest(x, y, maxDist);
    const cands = spatial.queryRect(x, y, maxDist);
    const max2 = maxDist * maxDist;
    let bestTagged = null, bestTaggedD2 = max2;
    let bestAny = null, bestAnyD2 = max2;
    for (let i = 0; i < cands.length; i++) {
      const e = cands[i];
      if (e.hp <= 0) continue;
      const dx = e.x - x, dy = e.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 > max2) continue;
      if (e.whipTagTimer > 0 && d2 < bestTaggedD2) {
        bestTaggedD2 = d2;
        bestTagged = e;
      }
      if (d2 < bestAnyD2) {
        bestAnyD2 = d2;
        bestAny = e;
      }
    }
    return bestTagged || bestAny;
  }

  function getWeaponDamage(w) {
    if (ext) {
      if (w.id === "whip") {
        let d = 22 * (1 + (w.level - 1) * 0.115) * getDamageMult();
        if (isWeaponEvolved(w) && w.def.evolveDamageMult) d *= w.def.evolveDamageMult;
        return d;
      }
      let base = w.def.baseDamage * (1 + (w.level - 1) * 0.11) * getDamageMult();
      if (isWeaponEvolved(w) && w.def.evolveDamageMult) base *= w.def.evolveDamageMult;
      return base;
    }
    let base = w.def.baseDamage * (1 + (w.level - 1) * 0.2) * getDamageMult();
    if (isWeaponEvolved(w) && w.def.evolveDamageMult) base *= w.def.evolveDamageMult;
    return base;
  }

  function getWeaponCooldown(w) {
    if (ext) {
      const baseCd = w.id === "whip" ? 1.05 : w.def.baseCooldown;
      let cd = baseCd * Math.pow(0.96, w.level - 1) * getCooldownMult();
      if (isWeaponEvolved(w) && w.def.evolveCooldownMult) cd *= w.def.evolveCooldownMult;
      return cd;
    }
    let cd = w.def.baseCooldown * Math.pow(0.92, w.level - 1) * getCooldownMult();
    if (isWeaponEvolved(w) && w.def.evolveCooldownMult) cd *= w.def.evolveCooldownMult;
    return cd;
  }

  function getWeaponRange(w) {
    if (ext) {
      if (w.id === "whip") return 175 * (1 + (w.level - 1) * 0.055) * getAreaMult();
      return w.def.baseRange * (1 + (w.level - 1) * 0.045) * getAreaMult();
    }
    return w.def.baseRange * (1 + (w.level - 1) * 0.1) * getAreaMult();
  }

  let lastRollWasCrit = false;
  function rollWeaponCrit(w, baseDamage) {
    let chance = getCritChance();
    if (isWeaponEvolved(w) && w.def.evolveBonusCrit) chance += w.def.evolveBonusCrit;
    if (chance > 0 && rng() < chance) {
      lastRollWasCrit = true;
      return baseDamage * 2;
    }
    lastRollWasCrit = false;
    return baseDamage;
  }

  function getOrbitShardCount(w) {
    let n = w.def.projectileCount + (ext ? Math.floor(w.level / 3) : Math.floor((w.level - 1) / 2));
    if (isWeaponEvolved(w)) n = n * 2;
    const extra = Math.floor((player.passives.cooldown?.count || 0) / 2);
    return Math.min(12, n + extra);
  }

  function ensureOrbitShards(w) {
    const count = getOrbitShardCount(w);
    const radius = getWeaponRange(w);
    const dmg = getWeaponDamage(w);
    if (!w.shards || w.shards.length !== count) {
      w.shards = [];
      for (let i = 0; i < count; i++) w.shards.push(makeOrbitShard(w, i, count, radius, dmg));
    } else {
      for (let i = 0; i < w.shards.length; i++) {
        w.shards[i].radius = radius;
        w.shards[i].damage = dmg;
        w.shards[i].total = count;
      }
    }
  }

  function updateOrbitShard(s, dt) {
    s.angle += dt * 2.4;
    s.x = player.x + crCos(s.angle) * s.radius;
    s.y = player.y + crSin(s.angle) * s.radius;
    for (const [enemy, t] of s.hitTimers) {
      const nt = t - dt;
      if (nt <= 0) s.hitTimers.delete(enemy);
      else s.hitTimers.set(enemy, nt);
    }
    const SHARD_HIT = 10;
    const queryR = SHARD_HIT + 64;
    const cands = spatial.queryRect(s.x, s.y, queryR);
    for (let i = 0; i < cands.length; i++) {
      const e = cands[i];
      if (s.hitTimers.has(e)) continue;
      const d = Math.hypot(e.x - s.x, e.y - s.y);
      if (d < (e.size || 12) + SHARD_HIT) {
        damageEnemy(e, s.damage, s.weapon.id, false);
        if (ext) emitExt({ type: "orbit_hit", x: s.x, y: s.y, evolved: isWeaponEvolved(s.weapon) });
        s.hitTimers.set(e, 0.5);
      }
    }
  }

  function fireWeapon(w) {
    const type = w.def.type;
    if (type === "melee") {
      const range = getWeaponRange(w);
      const baseDmg = getWeaponDamage(w);
      const hit = new Set();
      const evolved = isWeaponEvolved(w);
      if (ext && w.id === "whip") {
        // Terraria-Inspired Whip Rework: 360° smart snap-arc, outer 35% sweet-spot crack, Whip Tag & Dusk Kaleidoscope!
        const reach = evolved ? Math.max(240 * getAreaMult(), range * 1.18) : range;
        const halfArc = evolved ? 1.135 : 0.665; // ±65° (130° twin prismatic) vs ±38° snap arc
        const nearest = spatial.findNearest(player.x, player.y, reach * 1.18);
        const aimAngle = nearest
          ? Math.atan2(nearest.y - player.y, nearest.x - player.x)
          : Math.atan2(ext.lastFacingY, ext.lastFacingX);
        ext.whipFlip = -(ext.whipFlip || 1);
        const cands = spatial.queryRect(player.x, player.y, reach + 32);
        let anyHit = false;
        let anyCrack = false;
        let crackX = player.x + Math.cos(aimAngle) * reach;
        let crackY = player.y + Math.sin(aimAngle) * reach;
        const tagFlat = evolved ? 20 : (6 + Math.round(w.level * 1.4));
        const tagCrit = evolved ? 0.18 : 0.08;
        for (let i = 0; i < cands.length; i++) {
          const enemy = cands[i];
          if (hit.has(enemy)) continue;
          const dx = enemy.x - player.x;
          const dy = enemy.y - player.y;
          const dist = Math.hypot(dx, dy);
          if (dist > reach + (enemy.size || 12) * 0.65) continue;
          if (dist > 34) {
            let diff = Math.atan2(dy, dx) - aimAngle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) > halfArc) continue;
          }
          hit.add(enemy);
          anyHit = true;
          const isSweetSpot = dist >= reach * 0.65;
          let dmg = rollWeaponCrit(w, baseDmg * (isSweetSpot ? 1.35 : 1.0));
          if (isSweetSpot) {
            anyCrack = true;
            crackX = enemy.x;
            crackY = enemy.y;
            const kb = (enemy.boss ? 12 : 28) * (enemy.wardedBy ? 0.35 : 1);
            const nx = dist > 0.01 ? dx / dist : Math.cos(aimAngle);
            const ny = dist > 0.01 ? dy / dist : Math.sin(aimAngle);
            enemy.x = Math.max(20, Math.min(SIM_CONFIG.ARENA_WIDTH - 20, enemy.x + nx * kb));
            enemy.y = Math.max(20, Math.min(SIM_CONFIG.ARENA_HEIGHT - 20, enemy.y + ny * kb));
            if (ext.walls.length && !enemy.boss && !enemy.type?.ghost && enemy.id !== "bat") {
              resolveCircleWalls(enemy, (enemy.size || 12) * 0.85, ext.walls);
            }
          }
          damageEnemy(enemy, dmg, "whip", lastRollWasCrit);
          enemy.whipTagTimer = 4.5;
          enemy.whipTagDmg = Math.max(enemy.whipTagDmg || 0, tagFlat);
          enemy.whipTagCrit = Math.max(enemy.whipTagCrit || 0, tagCrit);
          if (evolved) enemy.whipTagEvolved = true;
        }
        if (anyHit) ext.whipMomentumTimer = 2.4;
        emitExt({
          type: "weapon_fire",
          weaponId: "whip",
          x: player.x,
          y: player.y,
          angle: aimAngle,
          range: reach,
          arcHalf: halfArc,
          evolved,
          crack: anyCrack,
          crackX,
          crackY,
          flip: ext.whipFlip,
        });
        return;
      }
      if (ext) emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, range, evolved });
      const cands = spatial.queryRect(player.x, player.y, Math.max(range, 40));
      for (let i = 0; i < cands.length; i++) {
        const enemy = cands[i];
        const dx = enemy.x - player.x;
        const dy = enemy.y - player.y;
        if (evolved) {
          if (Math.hypot(dx, dy) > range) continue;
        } else {
          if (Math.abs(dx) > range) continue;
          if (Math.abs(dy) > 40) continue;
        }
        if (hit.has(enemy)) continue;
        hit.add(enemy);
        const dmg = rollWeaponCrit(w, baseDmg);
        damageEnemy(enemy, dmg, w.id, lastRollWasCrit);
      }
      return;
    }

    if (type === "projectile") {
      let count = w.def.projectileCount + (ext ? Math.floor(w.level / 3) : Math.floor((w.level - 1) / 2)) + getBonusProjectiles();
      if (isWeaponEvolved(w) && w.id === "knife") count = Math.max(count, (ext ? 6 : 5) + getBonusProjectiles());
      if (isWeaponEvolved(w) && w.id === "magic_wand") count += 2;
      const spreadDeg = count > 1 ? (isWeaponEvolved(w) ? 24 : 14) : 0;
      const target = (ext && w.id === "magic_wand")
        ? findPreferredTarget(player.x, player.y, getWeaponRange(w))
        : spatial.findNearest(player.x, player.y, getWeaponRange(w));
      if (!target) return;
      const base = crAtan2(target.y - player.y, target.x - player.x);
      if (ext) emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, angle: base, count, evolved: isWeaponEvolved(w) });
      for (let i = 0; i < count; i++) {
        const offset = ((i - (count - 1) / 2) * spreadDeg * Math.PI) / 180;
        const angle = base + offset;
        const speed = (w.def.speed || 300) * getProjSpeedMult();
        sim.projectiles.push({
          uid: nextUid++,
          x: player.x,
          y: player.y,
          startX: player.x,
          startY: player.y,
          angle,
          def: w.def,
          damage: getWeaponDamage(w),
          level: w.level,
          size: 8,
          speed,
          piercing: Boolean(w.def.piercing),
          homing: Boolean(w.def.homing),
          arc: Boolean(w.def.arc),
          boomerang: Boolean(w.def.boomerang),
          explode: Boolean(w.def.explode),
          explodeRadius: w.def.explodeRadius || 60,
          vx: crCos(angle) * speed,
          vy: crSin(angle) * speed,
          life: 4,
          hitEnemies: new Set(),
          shouldRemove: false,
          travelDist: 0,
          maxDist: (w.def.baseRange || 300) * getAreaMult(),
          id: w.def.id,
        });
      }
      return;
    }

    if (type === "instant") {
      const range = getWeaponRange(w);
      const baseDmg = getWeaponDamage(w);
      const cands = spatial.queryRect(player.x, player.y, range);
      const targets = [];
      for (let i = 0; i < cands.length; i++) {
        if (Math.hypot(cands[i].x - player.x, cands[i].y - player.y) < range) targets.push(cands[i]);
      }
      if (!targets.length) return;
      const evolved = isWeaponEvolved(w);
      const strikes = Math.min(targets.length, (evolved ? 3 : 1) + getBonusProjectiles());
      const picked = new Set();
      const bolts = ext ? [] : null;
      for (let i = 0; i < strikes; i++) {
        let target = null;
        while (picked.size < targets.length) {
          const cand = targets[Math.floor(rng() * targets.length)];
          if (!picked.has(cand)) {
            target = cand;
            picked.add(cand);
            break;
          }
        }
        if (!target) break;
        const dmg = rollWeaponCrit(w, baseDmg);
        const crit = lastRollWasCrit;
        damageEnemy(target, dmg, w.id, crit);
        const chainPts = ext ? [{ x: target.x, y: target.y }] : null;
        if (w.def.chain && w.level >= 3) {
          let current = target;
          const chained = new Set([current]);
          const chainCount = evolved
            ? w.def.chainCount + (ext ? 4 : 2)
            : (ext ? w.def.chainCount + Math.max(0, Math.floor(w.level / 3) - 1) : w.def.chainCount);
          for (let c = 0; c < chainCount; c++) {
            let nearest = null;
            let minD = Infinity;
            const hopCands = spatial.queryRect(current.x, current.y, 180);
            for (let j = 0; j < hopCands.length; j++) {
              const e = hopCands[j];
              if (chained.has(e)) continue;
              const d = Math.hypot(e.x - current.x, e.y - current.y);
              if (d < 180 && d < minD) {
                minD = d;
                nearest = e;
              }
            }
            if (!nearest) break;
            damageEnemy(nearest, dmg * 0.7, w.id, false);
            if (chainPts) chainPts.push({ x: nearest.x, y: nearest.y });
            chained.add(nearest);
            current = nearest;
          }
        }
        if (bolts && chainPts) bolts.push(chainPts);
      }
      if (bolts && bolts.length) {
        emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, range, evolved, bolts });
      }
      return;
    }

    if (type === "aura") {
      const range = getWeaponRange(w);
      const dmg = getWeaponDamage(w);
      const cands = spatial.queryRect(player.x, player.y, range);
      let anyAuraHit = false;
      for (let i = 0; i < cands.length; i++) {
        const enemy = cands[i];
        if (Math.hypot(enemy.x - player.x, enemy.y - player.y) < range) {
          damageEnemy(enemy, dmg, w.id, false);
          anyAuraHit = true;
        }
      }
      if (ext && anyAuraHit) emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, range, evolved: false });
      return;
    }

    if (type === "mine") {
      const radius = getWeaponRange(w);
      const dmg = getWeaponDamage(w);
      const fuse = w.def.fuse || 1.2;
      const evolved = isWeaponEvolved(w);
      const m1 = { uid: nextUid++, x: player.x, y: player.y, radius, damage: dmg, fuse, maxFuse: fuse, shouldRemove: false, evolved, pairUid: null };
      sim.mines.push(m1);
      if (evolved) {
        const a = rng() * Math.PI * 2;
        const m2 = {
          uid: nextUid++,
          x: player.x + crCos(a) * 60,
          y: player.y + crSin(a) * 60,
          radius: radius * 0.8,
          damage: dmg,
          fuse,
          maxFuse: fuse,
          shouldRemove: false,
          evolved: true,
          pairUid: m1.uid,
        };
        m1.pairUid = m2.uid;
        sim.mines.push(m2);
      }
      if (ext) emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, range: radius, evolved });
      return;
    }

    if (type === "nova") {
      const range = getWeaponRange(w);
      const baseDmg = getWeaponDamage(w);
      const slowPct = w.def.slowPct ?? SIM_CONFIG.NOVA_SLOW_DEFAULT;
      const slowDur = w.def.slowDuration ?? 1.2;
      const evolved = isWeaponEvolved(w);
      if (ext) emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, range, evolved, echo: false });
      const cands = spatial.queryRect(player.x, player.y, range);
      for (let i = 0; i < cands.length; i++) {
        const enemy = cands[i];
        if (Math.hypot(enemy.x - player.x, enemy.y - player.y) < range) {
          const dmg = rollWeaponCrit(w, baseDmg);
          damageEnemy(enemy, dmg, w.id, lastRollWasCrit);
          if (!enemy.slowTimer || enemy.slowTimer < slowDur) {
            enemy.slowTimer = slowDur;
            enemy.slowPct = slowPct;
          }
        }
      }
      if (evolved) {
        const r = range;
        const d2 = baseDmg * 0.6;
        delays.push({
          t: 0.4,
          fn: () => {
            if (player.dead) return;
            if (ext) emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, range: r, evolved: true, echo: true });
            const c2 = spatial.queryRect(player.x, player.y, r);
            for (let i = 0; i < c2.length; i++) {
              if (Math.hypot(c2[i].x - player.x, c2[i].y - player.y) < r) damageEnemy(c2[i], d2, w.id, false);
            }
          },
        });
      }
      return;
    }

    if (type === "drain") {
      const range = getWeaponRange(w);
      const baseDmg = getWeaponDamage(w);
      const steal = w.def.lifestealPct ?? 0.25;
      const evolved = isWeaponEvolved(w);
      const targetCount = evolved ? 2 : 1;
      const nearby = sim.enemies
        .filter((e) => Math.hypot(e.x - player.x, e.y - player.y) < range)
        .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y));
      const count = Math.min(targetCount, nearby.length);
      if (!count) return;
      let totalDmg = 0;
      const targets = ext ? [] : null;
      for (let i = 0; i < count; i++) {
        const dmg = rollWeaponCrit(w, baseDmg);
        damageEnemy(nearby[i], dmg, w.id, lastRollWasCrit);
        totalDmg += dmg;
        if (targets) targets.push({ x: nearby[i].x, y: nearby[i].y });
      }
      if (targets) emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, range, evolved, targets });
      healPlayer(totalDmg * steal, "drain");
      return;
    }

    // --- 5 Brand-New Extended Weapons (strictly extended: true only) ---
    if (!ext) return;

    if (type === "censer") {
      const range = getWeaponRange(w);
      const baseDmg = getWeaponDamage(w);
      const evolved = isWeaponEvolved(w);
      const faceAng = Math.atan2(ext.lastFacingY, ext.lastFacingX);
      emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, range, angle: faceAng, evolved });

      // Direct sweeping arc hit
      const cands = spatial.queryRect(player.x, player.y, range + 24);
      for (let i = 0; i < cands.length; i++) {
        const e = cands[i];
        const dist = Math.hypot(e.x - player.x, e.y - player.y);
        if (dist > range + e.size) continue;
        if (!evolved) {
          let diff = Math.atan2(e.y - player.y, e.x - player.x) - faceAng;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) > 1.35) continue;
        }
        const dmg = rollWeaponCrit(w, baseDmg);
        damageEnemy(e, dmg, w.id, lastRollWasCrit);
      }
      // Leave burning hellfire ground pool(s) (Lv.5: 3 roaring blue-gold pools that also slow!)
      const poolCount = evolved ? 3 : 1;
      for (let p = 0; p < poolCount; p++) {
        const a = evolved ? faceAng + (p / 3) * Math.PI * 2 : faceAng;
        const dist = evolved ? range * 0.65 : range * 0.62;
        ext.burnZones.push({
          uid: nextUid++,
          x: Math.max(40, Math.min(SIM_CONFIG.ARENA_WIDTH - 40, player.x + Math.cos(a) * dist)),
          y: Math.max(40, Math.min(SIM_CONFIG.ARENA_HEIGHT - 40, player.y + Math.sin(a) * dist)),
          radius: evolved ? 62 : 48,
          damage: baseDmg * (evolved ? 0.52 : 0.42),
          life: w.def.burnDuration || 3.0,
          maxLife: w.def.burnDuration || 3.0,
          tickAccum: 0,
          evolved,
          weaponId: w.id,
        });
      }
      return;
    }

    if (type === "crossbow") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      // Target highest-HP or elite enemy in range
      const cands = spatial.queryRect(player.x, player.y, range);
      let best = null;
      let bestScore = -1;
      for (let i = 0; i < cands.length; i++) {
        const e = cands[i];
        const dist = Math.hypot(e.x - player.x, e.y - player.y);
        if (dist > range) continue;
        const score = (e.boss || e.miniboss ? 10000 : 0) + e.hp - dist * 0.15;
        if (score > bestScore) { bestScore = score; best = e; }
      }
      if (!best) return;
      const angle = Math.atan2(best.y - player.y, best.x - player.x);
      const speed = (w.def.speed || 740) * getProjSpeedMult();
      const count = 1 + Math.floor(w.level / 3) + getBonusProjectiles();
      emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, angle, evolved });
      for (let i = 0; i < count; i++) {
        const off = (i - (count - 1) / 2) * 0.1;
        const a = angle + off;
        sim.projectiles.push({
          uid: nextUid++,
          x: player.x,
          y: player.y,
          startX: player.x,
          startY: player.y,
          angle: a,
          def: w.def,
          damage: getWeaponDamage(w),
          level: w.level,
          size: evolved ? 10 : 8,
          speed,
          piercing: evolved,
          homing: false,
          arc: false,
          boomerang: false,
          explode: evolved,
          explodeRadius: 72,
          bouncesLeft: evolved ? 4 : (w.def.bounces || 2),
          critBonusMult: 1.25, // +25% crit damage!
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          life: 3.6,
          hitEnemies: new Set(),
          shouldRemove: false,
          travelDist: 0,
          maxDist: range * (evolved ? 2.4 : 1.7),
          id: w.id,
        });
      }
      return;
    }

    if (type === "bell") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      // Manifest ghostly cathedral bell above densest nearby enemy cluster
      let bx = player.x;
      let by = player.y;
      const cands = spatial.queryRect(player.x, player.y, 380);
      if (cands.length) {
        let bestE = cands[0];
        let bestCnt = -1;
        for (let i = 0; i < Math.min(18, cands.length); i++) {
          const e = cands[i];
          const near = spatial.queryRect(e.x, e.y, 110).length;
          if (near > bestCnt) { bestCnt = near; bestE = e; }
        }
        bx = bestE.x;
        by = bestE.y;
      }
      const tolls = evolved ? 3 : 1;
      for (let t = 0; t < tolls; t++) {
        const ang = (t / 3) * Math.PI * 2;
        const ox = t === 0 ? 0 : Math.cos(ang) * 76;
        const oy = t === 0 ? 0 : Math.sin(ang) * 76;
        ext.bells.push({
          uid: nextUid++,
          x: Math.max(50, Math.min(SIM_CONFIG.ARENA_WIDTH - 50, bx + ox)),
          y: Math.max(50, Math.min(SIM_CONFIG.ARENA_HEIGHT - 50, by + oy)),
          delay: 0.35 + t * 0.24,
          maxDelay: 0.35 + t * 0.24,
          radius: range,
          damage: getWeaponDamage(w),
          stun: w.def.stunDuration || 0.4,
          evolved,
          weaponId: w.id,
        });
      }
      emitExt({ type: "weapon_fire", weaponId: w.id, x: bx, y: by, range, evolved });
      return;
    }

    if (type === "mortar") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const cands = spatial.queryRect(player.x, player.y, range);
      const shells = (evolved ? 4 : (1 + Math.floor(w.level / 3))) + getBonusProjectiles();
      const blastR = (w.def.blastRadius || 92) * getAreaMult();
      emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, range, evolved });
      for (let s = 0; s < shells; s++) {
        let tx = player.x + ext.lastFacingX * 190 + (extRng() - 0.5) * 90;
        let ty = player.y + ext.lastFacingY * 190 + (extRng() - 0.5) * 90;
        if (cands.length) {
          const pick = cands[Math.floor(extRng() * cands.length)];
          tx = pick.x + (extRng() - 0.5) * 44;
          ty = pick.y + (extRng() - 0.5) * 44;
        }
        tx = Math.max(50, Math.min(SIM_CONFIG.ARENA_WIDTH - 50, tx));
        ty = Math.max(50, Math.min(SIM_CONFIG.ARENA_HEIGHT - 50, ty));
        ext.mortars.push({
          uid: nextUid++,
          sx: player.x,
          sy: player.y,
          tx,
          ty,
          t: -s * 0.14,
          flightTime: 0.72,
          blastRadius: blastR,
          damage: getWeaponDamage(w),
          evolved,
          weaponId: w.id,
        });
      }
      return;
    }

    // --- 4 Creative New Weapons (Style, Spectacle & Depth Expansion — extended: true only) ---
    if (type === "guillotine") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const strikes = 1 + getBonusProjectiles();
      const cands = spatial.queryRect(player.x, player.y, range)
        .filter((e) => Math.hypot(e.x - player.x, e.y - player.y) <= range)
        .sort((a, b) => ((b.boss || b.miniboss ? 5000 : 0) + b.hp) - ((a.boss || a.miniboss ? 5000 : 0) + a.hp));
      if (!cands.length) return;
      const baseDmg = getWeaponDamage(w);
      emitExt({ type: "weapon_fire", weaponId: w.id, x: cands[0].x, y: cands[0].y, range, evolved });
      for (let i = 0; i < Math.min(strikes, cands.length); i++) {
        const tgt = cands[i];
        ext.guillotines.push({
          uid: nextUid++,
          targetUid: tgt.uid,
          x: tgt.x,
          y: tgt.y,
          hangTimer: 0.35,
          maxHang: 0.35,
          damage: baseDmg,
          radius: 58 * getAreaMult(),
          evolved,
          chainsLeft: evolved ? 3 : 0,
          weaponId: w.id,
        });
      }
      return;
    }

    if (type === "chains") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const maxLinks = (evolved ? 6 : 3) + getBonusProjectiles();
      const cands = spatial.queryRect(player.x, player.y, range)
        .filter((e) => Math.hypot(e.x - player.x, e.y - player.y) <= range)
        .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y));
      if (!cands.length) return;
      const linked = cands.slice(0, maxLinks);
      const baseDmg = getWeaponDamage(w);
      for (let i = 0; i < linked.length; i++) {
        const dmg = rollWeaponCrit(w, baseDmg);
        damageEnemy(linked[i], dmg, w.id, lastRollWasCrit);
        if (evolved) {
          linked[i].slowTimer = Math.max(linked[i].slowTimer || 0, 4.0);
          linked[i].slowPct = Math.max(linked[i].slowPct || 0, 0.3);
        }
      }
      if (linked.length >= 2) {
        ext.chainLinks.push({
          uid: nextUid++,
          enemies: linked,
          life: w.def.linkDuration || 4.0,
          maxLife: w.def.linkDuration || 4.0,
          echoPct: evolved ? 0.65 : 0.40,
          evolved,
          weaponId: w.id,
        });
        if (ext.chainLinks.length > 6) ext.chainLinks.shift();
      }
      emitExt({ type: "weapon_fire", weaponId: w.id, x: linked[0].x, y: linked[0].y, range, evolved, count: linked.length });
      return;
    }

    if (type === "mirror") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const count = evolved ? 4 : 2;
      const baseAng = Math.atan2(ext.lastFacingY, ext.lastFacingX) + 0.5;
      const dist = Math.min(130, range * 0.45);
      // Replace previous mirror formation cleanly with fresh mirrors around hunter
      ext.mirrors.length = 0;
      for (let i = 0; i < count; i++) {
        const a = baseAng + (i / count) * Math.PI * 2;
        const mx = Math.max(48, Math.min(SIM_CONFIG.ARENA_WIDTH - 48, player.x + Math.cos(a) * dist));
        const my = Math.max(48, Math.min(SIM_CONFIG.ARENA_HEIGHT - 48, player.y + Math.sin(a) * dist));
        ext.mirrors.push({
          uid: nextUid++,
          x: mx,
          y: my,
          angle: a,
          life: w.def.mirrorDuration || 8.0,
          maxLife: w.def.mirrorDuration || 8.0,
          beamAccum: 0.12,
          dupIcd: 0,
          damage: getWeaponDamage(w),
          evolved,
          weaponId: w.id,
        });
      }
      emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, range, evolved, count });
      return;
    }

    if (type === "plague") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const flasks = (evolved ? 2 : 1) + getBonusProjectiles();
      const cands = spatial.queryRect(player.x, player.y, range);
      const poolR = 68 * getAreaMult();
      const baseDmg = getWeaponDamage(w);
      emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, range, evolved });
      for (let i = 0; i < flasks; i++) {
        let tx = player.x + ext.lastFacingX * 165 + (extRng() - 0.5) * 90;
        let ty = player.y + ext.lastFacingY * 165 + (extRng() - 0.5) * 90;
        if (cands.length) {
          const pick = cands[Math.floor(extRng() * cands.length)];
          tx = pick.x + (extRng() - 0.5) * 36;
          ty = pick.y + (extRng() - 0.5) * 36;
        }
        tx = Math.max(50, Math.min(SIM_CONFIG.ARENA_WIDTH - 50, tx));
        ty = Math.max(50, Math.min(SIM_CONFIG.ARENA_HEIGHT - 50, ty));
        ext.plagueFlasks.push({
          uid: nextUid++,
          sx: player.x,
          sy: player.y,
          tx,
          ty,
          t: -i * 0.1,
          flightTime: 0.54,
          radius: poolR,
          damage: baseDmg,
          duration: w.def.poolDuration || 3.5,
          evolved,
          weaponId: w.id,
        });
      }
      return;
    }

    // --- Reworked Witchfire Arquebus (Hitscan Sniper Lance — RoR2 Railgunner caliber) ---
    if (type === "railgun") {
      const evolved = isWeaponEvolved(w);
      const shots = 1 + getBonusProjectiles();
      const baseDmg = getWeaponDamage(w) * (evolved ? 1.4 : 1.0);
      const usedUids = new Set();
      let firstTarget = null;
      let firstAng = Math.atan2(ext.lastFacingY, ext.lastFacingX);
      for (let s = 0; s < shots; s++) {
        const tgt = pickRailgunTarget(usedUids);
        if (tgt) usedUids.add(tgt.uid);
        if (s === 0) firstTarget = tgt;
        const spread = (!tgt && shots > 1) ? (s - (shots - 1) * 0.5) * 0.14 : 0;
        const ang = tgt
          ? Math.atan2(tgt.y - player.y, tgt.x - player.x)
          : (firstAng + spread);
        if (s === 0) firstAng = ang;
        ext.railLocks.push({
          uid: nextUid++,
          targetUid: tgt ? tgt.uid : null,
          tx: tgt ? tgt.x : (player.x + Math.cos(ang) * 420),
          ty: tgt ? tgt.y : (player.y + Math.sin(ang) * 420),
          angle: ang,
          spread,
          range: 1100,
          timer: 0.26,
          maxTimer: 0.26,
          damage: baseDmg,
          evolved,
          weaponId: w.id,
          weapon: w,
        });
      }
      emitExt({
        type: "railgun_lock",
        x: player.x,
        y: player.y,
        tx: firstTarget ? firstTarget.x : (player.x + Math.cos(firstAng) * 420),
        ty: firstTarget ? firstTarget.y : (player.y + Math.sin(firstAng) * 420),
        angle: firstAng,
        evolved,
      });
      return;
    }

    if (type === "sawblade") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const count = 1 + Math.floor(w.level / 3) + getBonusProjectiles();
      const baseDmg = getWeaponDamage(w);
      const spd = (w.def.speed || 520) * getProjSpeedMult();
      const target = spatial.findNearest(player.x, player.y, range);
      const baseAng = target
        ? Math.atan2(target.y - player.y, target.x - player.x)
        : Math.atan2(ext.lastFacingY, ext.lastFacingX);
      for (let i = 0; i < count; i++) {
        const off = count === 1 ? 0 : (i - (count - 1) * 0.5) * 0.22;
        const ang = baseAng + off;
        pushExtProj(sim.projectiles, {
          uid: nextUid++, x: player.x, y: player.y, startX: player.x, startY: player.y,
          angle: ang, def: w.def, damage: baseDmg, level: w.level,
          size: evolved ? 15 : 12, speed: spd, piercing: true, homing: false, arc: false, boomerang: false,
          explode: false, explodeRadius: 0, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
          life: 3.4, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: range * 2.2,
          id: w.id, bouncesLeft: evolved ? 5 : 3, isMiniSaw: false,
        }, MAX_EXT_PLAYER_PROJ);
      }
      emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, angle: baseAng, range, evolved, count });
      return;
    }

    if (type === "tome") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const count = (evolved ? 4 : 2) + Math.floor(w.level / 3) + getBonusProjectiles();
      const baseDmg = getWeaponDamage(w);
      const spd = (w.def.speed || 400) * getProjSpeedMult();
      const cands = spatial.queryRect(player.x, player.y, range);
      let target = null;
      let bestScore = -1e9;
      for (let i = 0; i < cands.length; i++) {
        const e = cands[i];
        const sc = (e.whipTagTimer > 0 ? 320 : 0) + (e.boss || e.miniboss || e.champion ? 240 : 0) + (1 - e.hp / Math.max(1, e.maxHp)) * 120 - Math.hypot(e.x - player.x, e.y - player.y) * 0.4;
        if (sc > bestScore) { bestScore = sc; target = e; }
      }
      const baseAng = target
        ? Math.atan2(target.y - player.y, target.x - player.x)
        : Math.atan2(ext.lastFacingY, ext.lastFacingX);
      for (let i = 0; i < count; i++) {
        const off = count === 1 ? 0 : (i - (count - 1) * 0.5) * 0.34;
        const ang = baseAng + off;
        pushExtProj(sim.projectiles, {
          uid: nextUid++, x: player.x, y: player.y, startX: player.x, startY: player.y,
          angle: ang, def: w.def, damage: baseDmg, level: w.level,
          size: evolved ? 10 : 8, speed: spd, piercing: false, homing: true, arc: false, boomerang: false,
          explode: true, explodeRadius: (evolved ? 72 : 54) * getAreaMult(),
          vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
          life: 2.5, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: range * 1.4,
          id: w.id,
        }, MAX_EXT_PLAYER_PROJ);
      }
      emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, angle: baseAng, range, evolved, count });
      return;
    }

    if (type === "totem") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const maxSpires = evolved ? 4 : 3;
      const baseDmg = getWeaponDamage(w);
      const ang = extRng() * Math.PI * 2;
      const dist = 54 + extRng() * 58;
      let tx = Math.max(60, Math.min(SIM_CONFIG.ARENA_WIDTH - 60, player.x + Math.cos(ang) * dist));
      let ty = Math.max(60, Math.min(SIM_CONFIG.ARENA_HEIGHT - 60, player.y + Math.sin(ang) * dist));
      if (circleHitsWall(tx, ty, 18, ext.walls)) { tx = player.x; ty = player.y; }
      if (ext.totems.length >= maxSpires) ext.totems.shift();
      ext.totems.push({
        uid: nextUid++,
        x: tx,
        y: ty,
        life: w.def.duration || 10.0,
        maxLife: w.def.duration || 10.0,
        zapAccum: 0.25,
        fenceAccum: 0.15,
        damage: baseDmg,
        evolved,
        weaponId: w.id,
      });
      emitExt({ type: "totem_plant", x: tx, y: ty, evolved });
      return;
    }

    // --- 15 v1.2 Expansion Weapons (Megabonk & RoR2 inspired, extended: true only) ---
    if (type === "dice") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const count = (evolved ? 2 : 1) + getBonusProjectiles();
      const baseDmg = getWeaponDamage(w);
      const spd = (w.def.speed || 440) * getProjSpeedMult();
      const target = spatial.findNearest(player.x, player.y, range);
      const baseAng = target
        ? Math.atan2(target.y - player.y, target.x - player.x)
        : Math.atan2(ext.lastFacingY, ext.lastFacingX);
      const faces = [];
      for (let i = 0; i < count; i++) {
        // Weighted toward 4-6 when Lv.5 Loaded Ossuary!
        const face = evolved
          ? [4, 4, 5, 5, 6, 6][Math.floor(extRng() * 6)]
          : (1 + Math.floor(extRng() * 6));
        faces.push(face);
      }
      const isDoubleSix = evolved && faces.filter((f) => f === 6).length >= 2;
      for (let i = 0; i < count; i++) {
        const off = count === 1 ? 0 : (i - (count - 1) * 0.5) * 0.24;
        const ang = baseAng + off;
        pushExtProj(sim.projectiles, {
          uid: nextUid++, x: player.x, y: player.y, startX: player.x, startY: player.y,
          angle: ang, def: w.def, damage: baseDmg, level: w.level,
          size: evolved ? 12 : 10, speed: spd, piercing: false, homing: false, arc: false, boomerang: false,
          explode: false, explodeRadius: 0, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
          life: 2.2, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: range * 1.35,
          id: w.id, bouncesLeft: 1, diceFace: faces[i], diceDoubleSix: isDoubleSix && i === 0,
        }, MAX_EXT_PLAYER_PROJ);
      }
      emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, angle: baseAng, range, evolved, count });
      return;
    }

    if (type === "blackhole") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const baseDmg = getWeaponDamage(w);
      const count = evolved ? 2 : 1;
      const target = spatial.findNearest(player.x, player.y, 440);
      const baseAng = target
        ? Math.atan2(target.y - player.y, target.x - player.x)
        : Math.atan2(ext.lastFacingY, ext.lastFacingX);
      for (let i = 0; i < count; i++) {
        const ang = baseAng + (i === 1 ? Math.PI * 0.5 : 0);
        if (ext.blackholes.length >= (evolved ? 4 : 2)) ext.blackholes.shift();
        ext.blackholes.push({
          uid: nextUid++,
          x: player.x + Math.cos(ang) * 48,
          y: player.y + Math.sin(ang) * 48,
          vx: Math.cos(ang) * (evolved ? 72 : 85),
          vy: Math.sin(ang) * (evolved ? 72 : 85),
          radius: range * (evolved ? 1.15 : 1.0),
          life: (w.def.duration || 3.6) * (evolved ? 1.12 : 1.0),
          maxLife: (w.def.duration || 3.6) * (evolved ? 1.12 : 1.0),
          tickAccum: 0.14,
          orbitPhase: i * Math.PI,
          damage: baseDmg,
          evolved,
          weapon: w,
          weaponId: w.id,
        });
      }
      emitExt({ type: "blackhole_cast", x: player.x, y: player.y, angle: baseAng, evolved });
      return;
    }

    if (type === "katana") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const count = (evolved ? 10 : 3 + Math.floor(w.level / 2)) + getBonusProjectiles();
      const baseDmg = getWeaponDamage(w) * (evolved ? 1.25 : 1.0);
      const cands = spatial.queryRect(player.x, player.y, range).slice();
      cands.sort((a, b) => {
        const sa = (a.whipTagTimer > 0 ? -240 : 0) + Math.hypot(a.x - player.x, a.y - player.y);
        const sb = (b.whipTagTimer > 0 ? -240 : 0) + Math.hypot(b.x - player.x, b.y - player.y);
        return sa - sb;
      });
      const hits = cands.slice(0, count);
      if (hits.length > 0) {
        const snapTimer = evolved ? 0.30 : 0.35;
        for (let i = 0; i < hits.length; i++) {
          const e = hits[i];
          const ang = (extRng() - 0.5) * Math.PI * 1.4;
          ext.katanaSlashes.push({
            uid: nextUid++,
            targetUid: e.uid,
            x: e.x,
            y: e.y,
            angle: ang,
            timer: snapTimer,
            maxTimer: snapTimer,
            damage: baseDmg,
            evolved,
            weapon: w,
            weaponId: w.id,
          });
        }
        emitExt({ type: "katana_mark", x: player.x, y: player.y, count: hits.length, evolved });
      }
      return;
    }

    if (type === "flamewalker") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const baseDmg = getWeaponDamage(w);
      // Drop blazing pool on current position (wider during Shadowstep Dash!)
      const isDashing = ext.dashTimer > 0;
      const rad = range * (isDashing ? 1.55 : 1.0) * (evolved ? 1.2 : 1.0);
      if (ext.flameTrails.length >= 26) ext.flameTrails.shift();
      ext.flameTrails.push({
        uid: nextUid++,
        x: player.x,
        y: player.y,
        radius: rad,
        life: (w.def.duration || 3.2) * (isDashing ? 1.2 : 1.0),
        maxLife: (w.def.duration || 3.2) * (isDashing ? 1.2 : 1.0),
        tickAccum: 0.12,
        geyserTimer: evolved ? (0.45 + extRng() * 0.45) : 99,
        damage: baseDmg * (isDashing ? 1.35 : 1.0),
        evolved,
        dashBoost: isDashing,
        weaponId: w.id,
      });
      return;
    }

    if (type === "aegis") {
      const evolved = isWeaponEvolved(w);
      const maxCharges = evolved ? 3 : Math.min(3, 1 + Math.floor(w.level / 3));
      ext.aegisMax = maxCharges;
      if (ext.aegisCharges < maxCharges) {
        ext.aegisCharges++;
        emitExt({ type: "aegis_charge", x: player.x, y: player.y, charges: ext.aegisCharges, evolved });
      }
      return;
    }

    if (type === "frostwalker") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const baseDmg = getWeaponDamage(w);
      const doFrostPulse = (rad, dmgMult) => {
        const cands = spatial.queryRect(player.x, player.y, rad);
        for (let i = 0; i < cands.length; i++) {
          const e = cands[i];
          if (Math.hypot(e.x - player.x, e.y - player.y) <= rad) {
            e.slowTimer = Math.max(e.slowTimer || 0, 2.5);
            e.slowPct = Math.max(e.slowPct || 0, 0.4);
            e.chilledByFrost = true;
            e.frostEvolved = Boolean(evolved);
            const hitDmg = rollWeaponCrit(w, baseDmg * dmgMult);
            damageEnemy(e, hitDmg, w.id, lastRollWasCrit);
          }
        }
        emitExt({ type: "frostwalker_ring", x: player.x, y: player.y, radius: rad, evolved });
      };
      doFrostPulse(range, 1.0);
      if (evolved) {
        // Twin staggered blizzard ring
        ext.bossEffects.push({
          kind: "frostwalker_echo",
          x: player.x,
          y: player.y,
          radius: range * 1.28,
          damage: baseDmg * 0.85,
          timer: 0.34,
          evolved: true,
          weapon: w,
          weaponId: w.id,
        });
      }
      return;
    }

    if (type === "ossuary_arc") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const count = (evolved ? 5 : 1 + Math.floor(w.level / 3)) + getBonusProjectiles();
      const baseDmg = getWeaponDamage(w) * (evolved ? 1.22 : 1.0);
      const spd = (w.def.speed || 440) * getProjSpeedMult();
      const target = spatial.findNearest(player.x, player.y, range * 1.2);
      const baseAng = target
        ? Math.atan2(target.y - player.y, target.x - player.x)
        : Math.atan2(ext.lastFacingY, ext.lastFacingX);
      for (let i = 0; i < count; i++) {
        const off = evolved ? (i / count) * Math.PI * 2 : (count === 1 ? 0 : (i - (count - 1) * 0.5) * 0.42);
        const ang = baseAng + off;
        pushExtProj(sim.projectiles, {
          uid: nextUid++, x: player.x, y: player.y, startX: player.x, startY: player.y,
          angle: ang, def: w.def, damage: baseDmg, level: w.level,
          size: evolved ? 18 : 14, speed: spd, piercing: true, homing: false, arc: false, boomerang: true,
          explode: false, explodeRadius: 0, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
          life: 2.6, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: range * 1.15,
          id: w.id, returnClearsHits: true, hasTurned: false, curveSpin: (i % 2 === 0 ? 1 : -1) * 1.35,
        }, MAX_EXT_PLAYER_PROJ);
      }
      emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, angle: baseAng, range, evolved, count });
      return;
    }

    if (type === "daggers") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const count = (evolved ? 8 : 3 + Math.floor(w.level / 2)) + getBonusProjectiles();
      const baseDmg = getWeaponDamage(w);
      const cands = spatial.queryRect(player.x, player.y, range).slice();
      cands.sort((a, b) => {
        const sa = (a.whipTagTimer > 0 ? -300 : 0) + (a.boss || a.miniboss ? -200 : 0) + Math.hypot(a.x - player.x, a.y - player.y);
        const sb = (b.whipTagTimer > 0 ? -300 : 0) + (b.boss || b.miniboss ? -200 : 0) + Math.hypot(b.x - player.x, b.y - player.y);
        return sa - sb;
      });
      for (let i = 0; i < count; i++) {
        const fanAng = (i / Math.max(1, count)) * Math.PI * 2 + (extRng() - 0.5) * 0.25;
        const tgt = cands.length ? cands[i % cands.length] : null;
        if (ext.daggers.length >= 24) ext.daggers.shift();
        ext.daggers.push({
          uid: nextUid++,
          x: player.x + Math.cos(fanAng) * 34,
          y: player.y + Math.sin(fanAng) * 34,
          hoverOffsetAngle: fanAng,
          angle: tgt ? Math.atan2(tgt.y - player.y, tgt.x - player.x) : fanAng,
          targetUid: tgt ? tgt.uid : null,
          hoverTimer: 0.22 + i * 0.035,
          damage: baseDmg,
          evolved,
          chainsLeft: evolved ? 1 : 0,
          weapon: w,
          weaponId: w.id,
        });
      }
      emitExt({ type: "daggers_summon", x: player.x, y: player.y, count, evolved });
      return;
    }

    if (type === "glaive") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const count = 1 + getBonusProjectiles();
      const baseDmg = getWeaponDamage(w);
      const spd = (w.def.speed || 620) * getProjSpeedMult() * (evolved ? 1.2 : 1.0);
      const target = spatial.findNearest(player.x, player.y, range);
      const baseAng = target
        ? Math.atan2(target.y - player.y, target.x - player.x)
        : Math.atan2(ext.lastFacingY, ext.lastFacingX);
      const maxBounces = evolved ? 12 : (4 + Math.floor(w.level * 0.7));
      for (let i = 0; i < count; i++) {
        const off = count === 1 ? 0 : (i - (count - 1) * 0.5) * 0.22;
        const ang = baseAng + off;
        pushExtProj(sim.projectiles, {
          uid: nextUid++, x: player.x, y: player.y, startX: player.x, startY: player.y,
          angle: ang, def: w.def, damage: baseDmg, level: w.level,
          size: evolved ? 15 : 12, speed: spd, piercing: true, homing: false, arc: false, boomerang: false,
          explode: false, explodeRadius: 0, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
          life: 3.4, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: range * 3.2,
          id: w.id, glaiveBouncesLeft: maxBounces, glaiveBounceCount: 0, lastHitUid: null,
        }, MAX_EXT_PLAYER_PROJ);
      }
      emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, angle: baseAng, range, evolved, count });
      return;
    }

    if (type === "starfall") {
      const radius = getWeaponRange(w) * (isWeaponEvolved(w) ? 1.28 : 1.0);
      const evolved = isWeaponEvolved(w);
      const baseDmg = getWeaponDamage(w) * (evolved ? 1.35 : 1.0);
      // Lock onto densest enemy cluster within 460px
      const cands = spatial.queryRect(player.x, player.y, 460);
      let bestX = player.x + ext.lastFacingX * 160;
      let bestY = player.y + ext.lastFacingY * 160;
      let bestScore = -1;
      for (let i = 0; i < cands.length; i += Math.max(1, Math.floor(cands.length / 14))) {
        const e = cands[i];
        let sc = (e.boss ? 8 : e.miniboss ? 5 : e.champion ? 3 : 1);
        const near = spatial.queryRect(e.x, e.y, radius * 0.85);
        sc += near.length;
        if (sc > bestScore) { bestScore = sc; bestX = e.x; bestY = e.y; }
      }
      const lockDur = evolved ? 1.2 : 1.8;
      ext.starfalls.push({
        uid: nextUid++,
        x: Math.max(80, Math.min(SIM_CONFIG.ARENA_WIDTH - 80, bestX)),
        y: Math.max(80, Math.min(SIM_CONFIG.ARENA_HEIGHT - 80, bestY)),
        radius,
        timer: lockDur,
        maxTimer: lockDur,
        damage: baseDmg,
        evolved,
        aftershocksLeft: evolved ? 3 : 0,
        aftershockTimer: 0,
        landed: false,
        weapon: w,
        weaponId: w.id,
      });
      emitExt({ type: "starfall_mark", x: bestX, y: bestY, radius, evolved });
      return;
    }

    if (type === "epidemic") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const baseDmg = getWeaponDamage(w);
      const spd = (w.def.speed || 480) * getProjSpeedMult();
      const target = spatial.findNearest(player.x, player.y, range);
      const ang = target
        ? Math.atan2(target.y - player.y, target.x - player.x)
        : Math.atan2(ext.lastFacingY, ext.lastFacingX);
      const jumps = evolved ? 20 : (8 + w.level);
      pushExtProj(sim.projectiles, {
        uid: nextUid++, x: player.x, y: player.y, startX: player.x, startY: player.y,
        angle: ang, def: w.def, damage: baseDmg, level: w.level,
        size: evolved ? 12 : 10, speed: spd, piercing: true, homing: false, arc: false, boomerang: false,
        explode: false, explodeRadius: 0, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        life: 3.2, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: range * 3.0,
        id: w.id, epidemicJumpsLeft: jumps,
      }, MAX_EXT_PLAYER_PROJ);
      emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, angle: ang, range, evolved, count: 1 });
      return;
    }

    if (type === "rocket") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const count = (evolved ? 4 : 1 + Math.floor(w.level / 3)) + getBonusProjectiles();
      const baseDmg = getWeaponDamage(w);
      const initSpd = (w.def.speed || 240) * getProjSpeedMult();
      const target = spatial.findNearest(player.x, player.y, range);
      const baseAng = target
        ? Math.atan2(target.y - player.y, target.x - player.x)
        : Math.atan2(ext.lastFacingY, ext.lastFacingX);
      for (let i = 0; i < count; i++) {
        const off = count === 1 ? 0 : (i - (count - 1) * 0.5) * 0.28;
        const ang = baseAng + off;
        pushExtProj(sim.projectiles, {
          uid: nextUid++, x: player.x, y: player.y, startX: player.x, startY: player.y,
          angle: ang, def: w.def, damage: baseDmg, level: w.level,
          size: evolved ? 11 : 9, speed: initSpd, maxSpeed: 640 * getProjSpeedMult(), accel: 580,
          piercing: false, homing: true, arc: false, boomerang: false,
          explode: true, explodeRadius: (evolved ? 96 : 76) * getAreaMult(),
          vx: Math.cos(ang) * initSpd, vy: Math.sin(ang) * initSpd,
          life: 2.6, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: range * 1.4,
          id: w.id, knockback: evolved ? 110 : 80,
        }, MAX_EXT_PLAYER_PROJ);
      }
      emitExt({ type: "weapon_fire", weaponId: w.id, x: player.x, y: player.y, angle: baseAng, range, evolved, count });
      return;
    }

    if (type === "gauntlet") {
      const range = getWeaponRange(w) * (isWeaponEvolved(w) ? 1.55 : 1.0);
      const evolved = isWeaponEvolved(w);
      const baseDmg = getWeaponDamage(w) * (evolved ? 1.35 : 1.0);
      // Aim into densest nearby pack
      const cands = spatial.queryRect(player.x, player.y, range + 80);
      let bestAng = Math.atan2(ext.lastFacingY, ext.lastFacingX);
      if (cands.length > 0) {
        const nearest = spatial.findNearest(player.x, player.y, range + 80);
        if (nearest) bestAng = Math.atan2(nearest.y - player.y, nearest.x - player.x);
      }
      const coneHalf = evolved ? 0.62 : 0.52;
      let wallSlams = 0;
      for (let i = 0; i < cands.length; i++) {
        const e = cands[i];
        const dx = e.x - player.x, dy = e.y - player.y;
        const dist = Math.hypot(dx, dy);
        if (dist > range + e.size) continue;
        let diff = Math.atan2(dy, dx) - bestAng;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) > coneHalf && dist > 48) continue;

        const hitDmg = rollWeaponCrit(w, baseDmg);
        damageEnemy(e, hitDmg, w.id, lastRollWasCrit);
        // Hurl enemy violently backward — wall collision deals +50% bonus Wall-Slam DMG!
        const kb = (e.boss ? 22 : e.miniboss ? 52 : 128) * (evolved ? 1.25 : 1.0) * (e.wardedBy ? 0.35 : 1);
        const nx = Math.cos(bestAng), ny = Math.sin(bestAng);
        const destX = Math.max(24, Math.min(SIM_CONFIG.ARENA_WIDTH - 24, e.x + nx * kb));
        const destY = Math.max(24, Math.min(SIM_CONFIG.ARENA_HEIGHT - 24, e.y + ny * kb));
        const hitWall = circleHitsWall(destX, destY, e.size + 4, ext.walls)
          || destX <= 26 || destX >= SIM_CONFIG.ARENA_WIDTH - 26
          || destY <= 26 || destY >= SIM_CONFIG.ARENA_HEIGHT - 26;
        if (hitWall) {
          wallSlams++;
          damageEnemy(e, baseDmg * 0.5, w.id, true);
          if (!e.boss) e.stunTimer = Math.max(e.stunTimer || 0, 0.85);
          emitExt({ type: "wall_slam", x: e.x, y: e.y, evolved });
        } else {
          e.x = destX;
          e.y = destY;
        }
      }
      emitExt({ type: "gauntlet_punch", x: player.x, y: player.y, angle: bestAng, range, evolved, wallSlams });
      return;
    }

    if (type === "turret") {
      const evolved = isWeaponEvolved(w);
      const maxTurrets = evolved ? 3 : 2;
      const baseDmg = getWeaponDamage(w);
      const ang = extRng() * Math.PI * 2;
      const dist = 44 + extRng() * 42;
      let tx = Math.max(60, Math.min(SIM_CONFIG.ARENA_WIDTH - 60, player.x + Math.cos(ang) * dist));
      let ty = Math.max(60, Math.min(SIM_CONFIG.ARENA_HEIGHT - 60, player.y + Math.sin(ang) * dist));
      if (circleHitsWall(tx, ty, 18, ext.walls)) { tx = player.x; ty = player.y; }
      if (ext.turrets.length >= maxTurrets) ext.turrets.shift();
      ext.turrets.push({
        uid: nextUid++,
        x: tx,
        y: ty,
        angle: Math.atan2(ext.lastFacingY, ext.lastFacingX),
        life: w.def.duration || 14.0,
        maxLife: w.def.duration || 14.0,
        fireAccum: 0.1,
        recoil: 0,
        muzzleFlash: 0,
        damage: baseDmg,
        range: getWeaponRange(w),
        evolved,
        weapon: w,
        weaponId: w.id,
      });
      emitExt({ type: "turret_plant", x: tx, y: ty, evolved });
      return;
    }

    if (type === "nanobomb") {
      const range = getWeaponRange(w);
      const evolved = isWeaponEvolved(w);
      const baseDmg = getWeaponDamage(w);
      const spd = (w.def.speed || 145) * getProjSpeedMult();
      const target = spatial.findNearest(player.x, player.y, 480);
      const ang = target
        ? Math.atan2(target.y - player.y, target.x - player.x)
        : Math.atan2(ext.lastFacingY, ext.lastFacingX);
      if (ext.nanobombs.length >= (evolved ? 4 : 3)) ext.nanobombs.shift();
      ext.nanobombs.push({
        uid: nextUid++,
        x: player.x + Math.cos(ang) * 24,
        y: player.y + Math.sin(ang) * 24,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        radius: range * (evolved ? 1.25 : 1.0),
        maxTargets: evolved ? 6 : 3,
        life: 3.8,
        maxLife: 3.8,
        zapAccum: 0.1,
        damage: baseDmg,
        evolved,
        weapon: w,
        weaponId: w.id,
      });
      emitExt({ type: "nanobomb_cast", x: player.x, y: player.y, angle: ang, evolved });
      return;
    }
  }

  // Viewport-first high-priority target selector for Witchfire Arquebus (never shoots blindly offscreen!)
  function pickRailgunTarget(excludeUids = null) {
    if (!ext) return null;
    const halfW = 500;
    const halfH = 330;
    const camCx = Math.max(halfW - 40, Math.min(SIM_CONFIG.ARENA_WIDTH - (halfW - 40), player.x));
    const camCy = Math.max(halfH - 40, Math.min(SIM_CONFIG.ARENA_HEIGHT - (halfH - 40), player.y));
    const minX = camCx - halfW;
    const maxX = camCx + halfW;
    const minY = camCy - halfH;
    const maxY = camCy + halfH;
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < sim.enemies.length; i++) {
      const e = sim.enemies[i];
      if (e.hp <= 0) continue;
      if (excludeUids && excludeUids.has(e.uid)) continue;
      if (e.x < minX || e.x > maxX || e.y < minY || e.y > maxY) continue;
      const dist = Math.hypot(e.x - player.x, e.y - player.y);
      let score = e.hp / (1 + dist / 240);
      if (e.whipTagTimer > 0 || e.boss || e.miniboss) score += 100000;
      else if (e.champion || e.shielded || e.bomber || e.illusionist) score += 50000;
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  function updateFamiliars(w, dt) {
    if (!ext) return;
    const evolved = isWeaponEvolved(w);
    const desired = evolved ? 3 : 1;
    while (ext.familiars.length < desired) {
      const idx = ext.familiars.length;
      ext.familiars.push({
        uid: nextUid++,
        x: player.x + (idx - 1) * 28,
        y: player.y - 26,
        vx: 0,
        vy: 0,
        angle: 0,
        evolved,
        hitTimers: new Map(),
      });
    }
    const dmg = getWeaponDamage(w);
    const range = getWeaponRange(w);
    for (let i = 0; i < ext.familiars.length; i++) {
      const f = ext.familiars[i];
      f.evolved = evolved;
      for (const [en, rem] of f.hitTimers) {
        if (rem - dt <= 0) f.hitTimers.delete(en);
        else f.hitTimers.set(en, rem - dt);
      }
      // Prioritize ranged cultists & weakened targets (ignoring walls!)
      let target = null;
      let bestScore = -1e9;
      for (let j = 0; j < sim.enemies.length; j++) {
        const e = sim.enemies[j];
        if (f.hitTimers.has(e)) continue;
        const dPlayer = Math.hypot(e.x - player.x, e.y - player.y);
        if (dPlayer > range) continue;
        const dRav = Math.hypot(e.x - f.x, e.y - f.y);
        const score = (e.whipTagTimer > 0 ? 320 : 0) + (e.ranged ? 220 : 0) + (1 - e.hp / Math.max(1, e.maxHp)) * 140 - dRav;
        if (score > bestScore) { bestScore = score; target = e; }
      }
      const spd = evolved ? 430 : 345;
      let goalX, goalY;
      if (target) {
        goalX = target.x;
        goalY = target.y;
      } else {
        const orbAng = sim.gameTime * 2.8 + (i / desired) * Math.PI * 2;
        goalX = player.x + Math.cos(orbAng) * 76;
        goalY = player.y + Math.sin(orbAng) * 58;
      }
      const dx = goalX - f.x;
      const dy = goalY - f.y;
      const dist = Math.hypot(dx, dy) || 1;
      const desiredVx = (dx / dist) * spd;
      const desiredVy = (dy / dist) * spd;
      f.vx += (desiredVx - f.vx) * Math.min(1, 7.5 * dt);
      f.vy += (desiredVy - f.vy) * Math.min(1, 7.5 * dt);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.angle = Math.atan2(f.vy, f.vx);

      const cands = spatial.queryRect(f.x, f.y, 44);
      for (let j = 0; j < cands.length; j++) {
        const e = cands[j];
        if (f.hitTimers.has(e)) continue;
        if (Math.hypot(e.x - f.x, e.y - f.y) < e.size + 15) {
          const hitDmg = rollWeaponCrit(w, dmg);
          damageEnemy(e, hitDmg, w.id, lastRollWasCrit);
          f.hitTimers.set(e, 0.42);
          emitExt({ type: "familiar_hit", x: f.x, y: f.y, evolved });
        }
      }
    }
  }

  function updateWeapon(w, dt) {
    if (w.def.type === "orbit") {
      ensureOrbitShards(w);
      for (let i = 0; i < w.shards.length; i++) updateOrbitShard(w.shards[i], dt);
      return;
    }
    if (ext && w.def.type === "familiar") {
      updateFamiliars(w, dt);
      return;
    }
    w.cooldown -= dt;
    if (w.cooldown <= 0) {
      fireWeapon(w);
      w.cooldown = getWeaponCooldown(w);
      // Pale Scythe of the Reaper (Boss Mythic): every 8th (scales down with stacks) attack unleashes spectral harvest crescent!
      const psCnt = relicCount("pale_scythe");
      if (ext && w.id !== "garlic" && psCnt > 0) {
        ext.attackCount++;
        const req = Math.max(4, 9 - psCnt);
        if (ext.attackCount >= req) {
          ext.attackCount = 0;
          const scRange = 170 * getAreaMult();
          const scDmg = getWeaponDamage(w) * (1.4 + 0.45 * (psCnt - 1));
          const faceAng = Math.atan2(ext.lastFacingY, ext.lastFacingX);
          const cands = spatial.queryRect(player.x, player.y, scRange + 24);
          for (let i = 0; i < cands.length; i++) {
            const e = cands[i];
            if (Math.hypot(e.x - player.x, e.y - player.y) <= scRange + e.size) {
              damageEnemy(e, scDmg, w.id, true);
            }
          }
          emitExt({ type: "scythe_wave", x: player.x, y: player.y, range: scRange, angle: faceAng });
        }
      }
    }
  }

  // --- Level-up pool & upgrades ---
  function buildUpgradePool() {
    const live = [];
    const maxed = [];
    const weaponList = ext ? ALL_WEAPON_DEFS : WEAPON_DEFS;
    for (let i = 0; i < weaponList.length; i++) {
      const def = weaponList[i];
      if (ext && ext.banishedIds.has(def.id)) continue;
      const existing = player.weapons.find((w) => w.id === def.id);
      if (existing) {
        if (existing.level < maxWeaponLv) live.push({ type: "weapon", id: def.id, data: def, maxed: false });
        else maxed.push({ type: "weapon", id: def.id, data: def, maxed: true });
      } else if (player.weapons.length < SIM_CONFIG.MAX_WEAPONS) {
        live.push({ type: "weapon", id: def.id, data: def, maxed: false });
      }
    }
    const passiveList = ext ? ALL_PASSIVE_DEFS : PASSIVE_DEFS;
    for (let i = 0; i < passiveList.length; i++) {
      const def = passiveList[i];
      if (ext && ext.banishedIds.has(def.id)) continue;
      const maxStack = def.maxStack || SIM_CONFIG.PASSIVE_MAX_STACK;
      const existing = player.passives[def.id];
      if (!existing) {
        if (Object.keys(player.passives).length < SIM_CONFIG.MAX_PASSIVES) {
          live.push({ type: "passive", id: def.id, data: def, maxed: false });
        }
      } else if (existing.count < maxStack) {
        live.push({ type: "passive", id: def.id, data: def, maxed: false });
      } else {
        maxed.push({ type: "passive", id: def.id, data: def, maxed: true });
      }
    }
    return { live, maxed };
  }

  function banishLevelUpChoice(index, playerIdx = 0) {
    if (!ext || sim.state !== "levelup" || ext.banishesLeft <= 0) return { ok: false };
    const isP2 = ext.coop && playerIdx === 1;
    const list = isP2 ? ext.p2LevelUpChoices : sim.levelUpChoices;
    const ch = list && list[index];
    if (!ch || ch.maxed) return { ok: false };
    ext.banishesLeft--;
    ext.banishedIds.add(ch.id);
    const replaceOnHunter = () => {
      const { live, maxed } = buildUpgradePool();
      const existingIds = new Set(list.map((c) => c.id));
      const fresh = live.filter((c) => !existingIds.has(c.id));
      const pool = fresh.length ? fresh : (live.length ? live : maxed);
      if (pool.length) {
        const rep = pickWeightedUpgrades(pool, 1)[0] || pool[0];
        list[index] = rep;
      } else {
        list.splice(index, 1);
      }
    };
    if (isP2 && ext.p2) withActiveHunter(ext.p2, replaceOnHunter);
    else replaceOnHunter();
    emitExt({ type: "banish", id: ch.id, playerIdx });
    return { ok: true, banishedId: ch.id, banishesLeft: ext.banishesLeft };
  }

  function pickN(arr, n, randFn = rng) {
    const out = [];
    const copy = arr.slice();
    while (out.length < n && copy.length) {
      const idx = Math.floor(randFn() * copy.length);
      out.push(copy.splice(idx, 1)[0]);
    }
    return out;
  }

  function applyUpgradeChoice(choice, targetHunter = null) {
    const applyOnCurrent = () => {
      if (choice && !choice.maxed) {
        if (choice.type === "weapon") {
          const existing = player.weapons.find((w) => w.id === choice.id);
          if (existing) existing.level++;
          else player.weapons.push(makeWeapon(choice.data));
          if (ext) syncActivePacts(player);
        } else {
          const maxStack = choice.data.maxStack || SIM_CONFIG.PASSIVE_MAX_STACK;
          player.passives[choice.id] ??= { def: choice.data, count: 0 };
          if (player.passives[choice.id].count < maxStack) {
            player.passives[choice.id].count++;
            recalculateStats();
          }
        }
      }
    };
    if (ext && ext.coop && targetHunter) {
      withActiveHunter(targetHunter, applyOnCurrent);
      return;
    }
    applyOnCurrent();
    sim.levelUpChoices = null;
    if (ext) {
      ext.levelUpRerollsLeft = 0;
      ext.p2LevelUpChoices = null;
      ext.coopLevelUp = null;
    }
    sim.state = "playing";
    lastTime = now;
  }

  function pickCoopUpgrade(playerIdx, index) {
    if (!ext || !ext.coop || sim.state !== "levelup" || !ext.coopLevelUp) return { ok: false };
    const isP2 = playerIdx === 1;
    if (isP2 ? ext.coopLevelUp.p2Picked : ext.coopLevelUp.p1Picked) return { ok: false };
    const list = isP2 ? ext.p2LevelUpChoices : sim.levelUpChoices;
    const ch = list && list[index];
    if (!ch) return { ok: false };
    applyUpgradeChoice(ch, isP2 ? ext.p2 : p1);
    if (isP2) ext.coopLevelUp.p2Picked = true;
    else ext.coopLevelUp.p1Picked = true;
    if (ext.coopLevelUp.p1Picked && ext.coopLevelUp.p2Picked) {
      sim.levelUpChoices = null;
      ext.p2LevelUpChoices = null;
      ext.coopLevelUp = null;
      ext.levelUpRerollsLeft = 0;
      sim.state = "playing";
      lastTime = now;
      if (sim.pendingLevelUps > 0) {
        triggerLevelUp();
      }
    }
    const allDone = sim.state === "playing";
    return { ok: true, done: allDone, allDone };
  }

  // Smart Blessing upgrade weighting for 39-weapon Lv.10 sandbox (extended: true only)
  function pickWeightedUpgrades(live, n) {
    if (!live.length) return [];
    const ownedWepMap = new Map(player.weapons.map((w) => [w.id, w.level]));
    const hasManyWeps = player.weapons.length >= 3;
    const ownedBoost = hasManyWeps ? 1.35 : 1.0;
    const isOwnedWeapon = (c) => c.type === "weapon" && ownedWepMap.has(c.id);
    const isOwned = (c) => (c.type === "weapon" ? ownedWepMap.has(c.id) : Boolean(player.passives[c.id]));
    const weightOf = (c) => {
      if (c.type === "weapon" && ownedWepMap.has(c.id)) {
        const lv = ownedWepMap.get(c.id) || 1;
        const base = lv >= 9 ? 5.6 : lv >= 6 ? 3.8 : 2.8;
        return base * ownedBoost;
      }
      if (c.type === "passive" && player.passives[c.id]) return 2.0 * ownedBoost;
      return 1.0;
    };

    const chosen = [];
    const pool = live.slice();
    const pickWeightedFrom = (subPool) => {
      let totalW = 0;
      for (let i = 0; i < subPool.length; i++) totalW += weightOf(subPool[i]);
      let r = extRng() * totalW;
      for (let i = 0; i < subPool.length; i++) {
        r -= weightOf(subPool[i]);
        if (r <= 0) return subPool[i];
      }
      return subPool[subPool.length - 1];
    };

    // Slot 1: Guarantee at least 1 upgrade for an already-equipped non-maxed Weapon (or Charm if all weapons maxed)
    const ownedWepPool = pool.filter(isOwnedWeapon);
    const ownedPool = ownedWepPool.length > 0 ? ownedWepPool : pool.filter(isOwned);
    if (ownedPool.length > 0 && chosen.length < n) {
      const first = pickWeightedFrom(ownedPool);
      chosen.push(first);
      const rmIdx = pool.indexOf(first);
      if (rmIdx >= 0) pool.splice(rmIdx, 1);
    }

    // Remaining slots: gentle weighted roll across owned & new items
    while (chosen.length < n && pool.length > 0) {
      const pick = pickWeightedFrom(pool);
      chosen.push(pick);
      const rmIdx = pool.indexOf(pick);
      if (rmIdx >= 0) pool.splice(rmIdx, 1);
    }
    // Shuffle order lightly so the guaranteed upgrade isn't always stuck in slot 1
    for (let i = chosen.length - 1; i > 0; i--) {
      const j = Math.floor(extRng() * (i + 1));
      const tmp = chosen[i]; chosen[i] = chosen[j]; chosen[j] = tmp;
    }
    return chosen;
  }

  function maybeTriggerLevelUp() {
    if (sim.pendingLevelUps > 0 && sim.state === "playing") {
      sim.pendingLevelUps--;
      sim.state = "levelup";
      const { live, maxed } = buildUpgradePool();
      const picks = ext ? pickWeightedUpgrades(live, 3) : pickN(live, 3);
      while (picks.length < 3 && maxed.length) {
        const idx = Math.floor((ext ? extRng : rng)() * maxed.length);
        picks.push(maxed.splice(idx, 1)[0]);
      }
      if (picks.length === 0) {
        player.hp = player.maxHp;
        applyUpgradeChoice(null);
      } else {
        sim.levelUpChoices = picks;
        if (ext) ext.levelUpRerollsLeft = relicCount("cursed_dice");
        if (ext && ext.coop && ext.p2) {
          const p2Picks = withActiveHunter(ext.p2, () => {
            const { live: l2, maxed: m2 } = buildUpgradePool();
            const pk = pickWeightedUpgrades(l2, 3);
            while (pk.length < 3 && m2.length) {
              const idx = Math.floor(extRng() * m2.length);
              pk.push(m2.splice(idx, 1)[0]);
            }
            return pk;
          });
          ext.p2LevelUpChoices = p2Picks.length ? p2Picks : picks.slice();
          ext.coopLevelUp = {
            p1Picked: false,
            p2Picked: false,
            p1Rerolls: relicCount("cursed_dice"),
            p2Rerolls: relicCount("cursed_dice"),
          };
        }
      }
    }
  }

  function rerollLevelUpChoices(playerIdx = 0) {
    if (!ext || sim.state !== "levelup") return { ok: false };
    if (ext.coop && ext.coopLevelUp) {
      const isP2 = playerIdx === 1;
      if (isP2 ? ext.coopLevelUp.p2Picked : ext.coopLevelUp.p1Picked) return { ok: false };
      const rem = isP2 ? ext.coopLevelUp.p2Rerolls : ext.coopLevelUp.p1Rerolls;
      if (rem <= 0) return { ok: false };
      if (isP2) ext.coopLevelUp.p2Rerolls--;
      else ext.coopLevelUp.p1Rerolls--;
      const curList = (isP2 ? ext.p2LevelUpChoices : sim.levelUpChoices) || [];
      const prevIds = new Set(curList.map((c) => `${c.type}:${c.id}`));
      const nextPicks = withActiveHunter(isP2 ? ext.p2 : p1, () => {
        const { live, maxed } = buildUpgradePool();
        const fresh = live.filter((c) => !prevIds.has(`${c.type}:${c.id}`));
        const pool = fresh.length >= 3 ? fresh : live;
        const pk = pickWeightedUpgrades(pool, 3);
        while (pk.length < 3 && maxed.length) {
          const idx = Math.floor(extRng() * maxed.length);
          pk.push(maxed.splice(idx, 1)[0]);
        }
        return pk;
      });
      if (nextPicks.length > 0) {
        if (isP2) ext.p2LevelUpChoices = nextPicks;
        else sim.levelUpChoices = nextPicks;
      }
      emitExt({ type: "levelup_reroll", playerIdx });
      return { ok: true, choices: isP2 ? ext.p2LevelUpChoices : sim.levelUpChoices };
    }
    if (!sim.levelUpChoices || ext.levelUpRerollsLeft <= 0) {
      return { ok: false };
    }
    ext.levelUpRerollsLeft--;
    const prevIds = new Set(sim.levelUpChoices.map((c) => `${c.type}:${c.id}`));
    const { live, maxed } = buildUpgradePool();
    const freshLive = live.filter((c) => !prevIds.has(`${c.type}:${c.id}`));
    const pool = freshLive.length >= 3 ? freshLive : live;
    const picks = pickWeightedUpgrades(pool, 3);
    while (picks.length < 3 && maxed.length) {
      const idx = Math.floor(extRng() * maxed.length);
      picks.push(maxed.splice(idx, 1)[0]);
    }
    if (picks.length > 0) sim.levelUpChoices = picks;
    emitExt({ type: "levelup_reroll" });
    return { ok: true, choices: sim.levelUpChoices };
  }

  // --- Movement vector ---
  function getMoveVector() {
    let x = 0;
    let y = 0;
    if (heldKeys.includes("u")) y -= 1;
    if (heldKeys.includes("d")) y += 1;
    if (heldKeys.includes("l")) x -= 1;
    if (heldKeys.includes("r")) x += 1;
    if (x === 0 && y === 0) {
      x = analogVec.x;
      y = analogVec.y;
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  // --- Camera ---
  function updateCamera() {
    let wx = player.x - SIM_CONFIG.CANVAS_WIDTH / 2;
    let wy = player.y - SIM_CONFIG.CANVAS_HEIGHT / 2;
    if (wx < 0) wx = 0;
    if (wy < 0) wy = 0;
    if (wx > SIM_CONFIG.ARENA_WIDTH - SIM_CONFIG.CANVAS_WIDTH) wx = SIM_CONFIG.ARENA_WIDTH - SIM_CONFIG.CANVAS_WIDTH;
    if (wy > SIM_CONFIG.ARENA_HEIGHT - SIM_CONFIG.CANVAS_HEIGHT) wy = SIM_CONFIG.ARENA_HEIGHT - SIM_CONFIG.CANVAS_HEIGHT;
    sim.camera.worldX = wx;
    sim.camera.worldY = wy;
  }

  // --- Projectile end ---
  function onProjectileEnd(p) {
    if (p.explode) {
      const cands = spatial.queryRect(p.x, p.y, p.explodeRadius);
      for (let i = 0; i < cands.length; i++) {
        const e = cands[i];
        const dx = e.x - p.x, dy = e.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist < p.explodeRadius) {
          damageEnemy(e, p.damage * 0.6, p.id, false);
          if (ext && p.knockback && !e.boss) {
            const kb = (e.miniboss ? 0.35 : 1) * (e.wardedBy ? 0.35 : 1) * p.knockback * (1 - dist / p.explodeRadius);
            const nx = dist > 1 ? dx / dist : 1, ny = dist > 1 ? dy / dist : 0;
            e.x = Math.max(24, Math.min(SIM_CONFIG.ARENA_WIDTH - 24, e.x + nx * kb));
            e.y = Math.max(24, Math.min(SIM_CONFIG.ARENA_HEIGHT - 24, e.y + ny * kb));
          }
        }
      }
      if (ext && p.id === "rocket") {
        emitExt({ type: "rocket_blast", x: p.x, y: p.y, radius: p.explodeRadius, evolved: p.level >= maxWeaponLv });
        // Siege Rockets Lv.10 (Hellfire Salvo): scatter 3 incendiary cluster bomblets on detonation!
        if (p.level >= maxWeaponLv && !p.isBomblet) {
          for (let b = 0; b < 3; b++) {
            const ba = (b / 3) * Math.PI * 2 + extRng() * 0.6;
            const bSpd = 180;
            pushExtProj(sim.projectiles, {
              uid: nextUid++, x: p.x, y: p.y, startX: p.x, startY: p.y,
              angle: ba, def: p.def, damage: p.damage * 0.55, level: 5,
              size: 7, speed: bSpd, piercing: false, homing: false, arc: false, boomerang: false,
              explode: true, explodeRadius: 56 * getAreaMult(), vx: Math.cos(ba) * bSpd, vy: Math.sin(ba) * bSpd,
              life: 0.42, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: 95,
              id: "rocket_bomblet", isBomblet: true, isDuplicate: true,
            }, MAX_EXT_PLAYER_PROJ);
          }
        }
      }
    }
  }

  function triggerPerfectDodge(attackerX = null, attackerY = null) {
    if (!ext || ext.perfectDodgeTriggered) return;
    ext.perfectDodgeTriggered = true;
    ext.perfectDodges++;
    ext.dashCooldown = Math.max(0, ext.dashCooldown - getDashMaxCooldown() * 0.5);
    addStylePoints(115, { reason: "perfect_dodge" });
    emitExt({ type: "perfect_dodge", x: player.x, y: player.y });
    // Mirror Cloak Relic: fire piercing 320% (+140%/stack) spectral counter-lance back at attacker
    const mcCnt = relicCount("mirror_cloak");
    if (mcCnt > 0 && ext.mirrorCloakIcd <= 0) {
      ext.mirrorCloakIcd = 2.0 / (1 + 0.35 * (mcCnt - 1));
      let tx = attackerX;
      let ty = attackerY;
      if (tx === null || ty === null) {
        const near = spatial.findNearest(player.x, player.y, 480);
        if (near) { tx = near.x; ty = near.y; }
        else { tx = player.x + ext.lastFacingX * 200; ty = player.y + ext.lastFacingY * 200; }
      }
      const ang = Math.atan2(ty - player.y, tx - player.x);
      const spd = 820;
      pushExtProj(sim.projectiles, {
        uid: nextUid++, x: player.x, y: player.y, startX: player.x, startY: player.y,
        angle: ang, def: { id: "mirror_lance" }, damage: (64 + 28 * (mcCnt - 1)) * getDamageMult(), level: 5,
        size: 10, speed: spd, piercing: true, homing: false, arc: false, boomerang: false,
        explode: false, explodeRadius: 0, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        life: 1.6, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: 620,
        id: "mirror_lance", isDuplicate: true,
      }, MAX_EXT_PLAYER_PROJ);
      emitExt({ type: "mirror_lance", x: player.x, y: player.y, angle: ang });
    }
  }

  function activateAltar(altar, timeDiff) {
    if (!ext) return;
    ext.altarsClaimed++;
    addStylePoints(95, { reason: "altar" });
    const ahCnt = relicCount("ashen_hourglass");
    const durMult = ahCnt > 0 ? (1 + softLinear(ahCnt, 0.25)) : 1;
    const ev = { type: "altar_complete", altarType: altar.type, x: altar.x, y: altar.y, bolts: null };

    if (altar.type === "blood") {
      ext.buffs.blood = 18 * durMult;
    } else if (altar.type === "soul") {
      for (let i = 0; i < sim.expOrbs.length; i++) {
        sim.expOrbs[i].harvested = true;
        sim.expOrbs[i].magnetSpeed = Math.max(sim.expOrbs[i].magnetSpeed, 320);
      }
      for (let i = 0; i < ext.soulOrbs.length; i++) {
        ext.soulOrbs[i].harvested = true;
        ext.soulOrbs[i].magnetSpeed = Math.max(ext.soulOrbs[i].magnetSpeed, 320);
      }
    } else if (altar.type === "sanctuary") {
      healPlayer(player.maxHp * 0.4, "sanctuary");
      ext.buffs.sanctuary = 3.5 * durMult;
      const blastR = 260;
      const cands = spatial.queryRect(player.x, player.y, blastR);
      for (let i = 0; i < cands.length; i++) {
        const e = cands[i];
        const dx = e.x - player.x;
        const dy = e.y - player.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < blastR) {
          const push = e.boss ? 55 : 155 * (1 - d / blastR) + 50;
          e.x = Math.max(20, Math.min(SIM_CONFIG.ARENA_WIDTH - 20, e.x + (dx / d) * push));
          e.y = Math.max(20, Math.min(SIM_CONFIG.ARENA_HEIGHT - 20, e.y + (dy / d) * push));
          damageEnemy(e, 24 * getDamageMult(), null, false);
        }
      }
    } else if (altar.type === "storm") {
      ext.buffs.storm = 14 * durMult;
      const nearby = sim.enemies
        .filter((e) => Math.hypot(e.x - player.x, e.y - player.y) < 620)
        .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y));
      const strikeDmg = 55 * timeDiff * getDamageMult();
      const bolts = [];
      const maxStrikes = Math.min(14, nearby.length);
      for (let i = 0; i < maxStrikes; i++) {
        const target = nearby[i];
        damageEnemy(target, strikeDmg, null, false);
        bolts.push([{ x: target.x, y: target.y }]);
      }
      ev.bolts = bolts;
    }

    emitExt(ev);
  }

  function updateExtendedWorld(dt, hpMult, dmgMult) {
    if (!ext) return;

    // 1. Burning Ground Pools (Cinder Censer & Lv.5 Mortar shrapnel)
    for (let i = ext.burnZones.length - 1; i >= 0; i--) {
      const bz = ext.burnZones[i];
      bz.life -= dt;
      if (bz.life <= 0) { ext.burnZones.splice(i, 1); continue; }
      bz.tickAccum += dt;
      if (bz.tickAccum >= 0.35) {
        bz.tickAccum -= 0.35;
        const cands = spatial.queryRect(bz.x, bz.y, bz.radius + 20);
        for (let j = 0; j < cands.length; j++) {
          const e = cands[j];
          if (Math.hypot(e.x - bz.x, e.y - bz.y) < bz.radius + e.size * 0.5) {
            damageEnemy(e, bz.damage, bz.weaponId, false);
            if (bz.evolved) {
              e.slowTimer = Math.max(e.slowTimer || 0, 0.65);
              e.slowPct = Math.max(e.slowPct || 0, 0.3);
            }
          }
        }
      }
    }

    // 2. Ghostly Graveyard Bells (delayed toll -> sonic shockwave + projectile clear + stun + Lv.5 execute)
    for (let i = ext.bells.length - 1; i >= 0; i--) {
      const b = ext.bells[i];
      b.delay -= dt;
      if (b.delay <= 0) {
        // Vaporize enemy projectiles inside wave!
        let cleared = 0;
        for (let p = sim.enemyProjectiles.length - 1; p >= 0; p--) {
          const ep = sim.enemyProjectiles[p];
          if (Math.hypot(ep.x - b.x, ep.y - b.y) <= b.radius) {
            sim.enemyProjectiles.splice(p, 1);
            cleared++;
          }
        }
        // Damage, stun, knockback, and Lv.5 execute <15% HP non-bosses
        const cands = spatial.queryRect(b.x, b.y, b.radius + 24);
        for (let j = 0; j < cands.length; j++) {
          const e = cands[j];
          const dx = e.x - b.x;
          const dy = e.y - b.y;
          const dist = Math.hypot(dx, dy) || 1;
          if (dist <= b.radius + e.size * 0.5) {
            const isExec = b.evolved && !e.boss && !e.miniboss && (e.hp / Math.max(1, e.maxHp)) < 0.15;
            damageEnemy(e, isExec ? e.hp + 999 : b.damage, b.weaponId, isExec);
            if (!e.boss) {
              e.stunTimer = Math.max(e.stunTimer || 0, b.stun);
              const bkb = e.wardedBy ? 10 : 28;
              e.x = Math.max(24, Math.min(SIM_CONFIG.ARENA_WIDTH - 24, e.x + (dx / dist) * bkb));
              e.y = Math.max(24, Math.min(SIM_CONFIG.ARENA_HEIGHT - 24, e.y + (dy / dist) * bkb));
            }
          }
        }
        emitExt({ type: "bell_toll", x: b.x, y: b.y, radius: b.radius, evolved: b.evolved, cleared });
        ext.bells.splice(i, 1);
      }
    }

    // 3. Brimstone Mortar parabolic shells arcing straight over walls
    for (let i = ext.mortars.length - 1; i >= 0; i--) {
      const m = ext.mortars[i];
      m.t += dt;
      if (m.t >= m.flightTime) {
        const cands = spatial.queryRect(m.tx, m.ty, m.blastRadius + 24);
        for (let j = 0; j < cands.length; j++) {
          const e = cands[j];
          if (Math.hypot(e.x - m.tx, e.y - m.ty) <= m.blastRadius + e.size * 0.4) {
            damageEnemy(e, m.damage, m.weaponId, false);
          }
        }
        if (m.evolved) {
          // Scatter burning shrapnel pool at impact zone
          ext.burnZones.push({
            uid: nextUid++, x: m.tx, y: m.ty, radius: m.blastRadius * 0.65,
            damage: m.damage * 0.28, life: 2.2, maxLife: 2.2, tickAccum: 0, evolved: false, weaponId: m.weaponId,
          });
        }
        emitExt({ type: "mortar_blast", x: m.tx, y: m.ty, radius: m.blastRadius, evolved: m.evolved });
        ext.mortars.splice(i, 1);
      }
    }

    // 4. Shadow Decoy Bell bombs
    for (let i = ext.decoys.length - 1; i >= 0; i--) {
      const dec = ext.decoys[i];
      dec.life -= dt;
      let detonate = dec.life <= 0;
      if (!detonate) {
        const near = spatial.queryRect(dec.x, dec.y, 44);
        for (let j = 0; j < near.length; j++) {
          if (Math.hypot(near[j].x - dec.x, near[j].y - dec.y) < near[j].size + 20) {
            detonate = true;
            break;
          }
        }
      }
      if (detonate) {
        const cands = spatial.queryRect(dec.x, dec.y, dec.radius);
        for (let j = 0; j < cands.length; j++) {
          if (Math.hypot(cands[j].x - dec.x, cands[j].y - dec.y) <= dec.radius + cands[j].size * 0.4) {
            damageEnemy(cands[j], dec.damage, null, false);
          }
        }
        emitExt({ type: "decoy_blast", x: dec.x, y: dec.y, radius: dec.radius });
        ext.decoys.splice(i, 1);
      }
    }

    // 5. Crown of the Ash Sovereign hunting spectral wisps
    for (let i = ext.wisps.length - 1; i >= 0; i--) {
      const wisp = ext.wisps[i];
      wisp.life -= dt;
      if (wisp.life <= 0) { ext.wisps.splice(i, 1); continue; }
      const target = findPreferredTarget(wisp.x, wisp.y, 520);
      if (target) {
        const dx = target.x - wisp.x;
        const dy = target.y - wisp.y;
        const d = Math.hypot(dx, dy) || 1;
        wisp.x += (dx / d) * 330 * dt;
        wisp.y += (dy / d) * 330 * dt;
        if (d < target.size + 14) {
          const cands = spatial.queryRect(wisp.x, wisp.y, 54);
          for (let j = 0; j < cands.length; j++) {
            if (Math.hypot(cands[j].x - wisp.x, cands[j].y - wisp.y) <= 54) {
              damageEnemy(cands[j], wisp.damage, null, false);
            }
          }
          emitExt({ type: "wisp_blast", x: wisp.x, y: wisp.y });
          ext.wisps.splice(i, 1);
        }
      }
    }

    // 6. Heart of the Void (Boss Mythic): hyperbolic faster gravity well per stack
    const vhCnt = relicCount("void_heart");
    if (vhCnt > 0) {
      ext.voidPulseTimer -= dt;
      if (ext.voidPulseTimer <= 0) {
        ext.voidPulseTimer = 11.0 / (1 + 0.25 * (vhCnt - 1));
        const vr = 230 * getAreaMult();
        const vdmg = (52 + 24 * (vhCnt - 1)) * getDamageMult();
        const cands = spatial.queryRect(player.x, player.y, vr);
        for (let j = 0; j < cands.length; j++) {
          const e = cands[j];
          const dx = player.x - e.x;
          const dy = player.y - e.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d <= vr) {
            if (!e.boss) {
              const pull = Math.min(d - 42, 85);
              if (pull > 0) {
                e.x += (dx / d) * pull;
                e.y += (dy / d) * pull;
              }
            }
            e.slowTimer = Math.max(e.slowTimer || 0, 2.5);
            e.slowPct = Math.max(e.slowPct || 0, 0.4);
            damageEnemy(e, vdmg, null, false);
          }
        }
        emitExt({ type: "void_pulse", x: player.x, y: player.y, radius: vr });
      }
    }

    // 7. Mini-Boss, Main-Boss & Volatile Rusher Ground Hazards
    for (let i = ext.bossHazards.length - 1; i >= 0; i--) {
      const hz = ext.bossHazards[i];
      hz.fuse -= dt;
      if (hz.fuse <= 0) {
        const hs = getAliveHunters();
        for (let hi = 0; hi < hs.length; hi++) {
          const h = hs[hi];
          if (Math.hypot(h.x - hz.x, h.y - hz.y) < hz.radius) {
            withActiveHunter(h, () => {
              if (ext.dashTimer > 0) triggerPerfectDodge(hz.x, hz.y);
              else if (!player.invincible) damagePlayer(hz.damage);
            });
          }
        }
        if (hz.leavePool && ext.enemyPools.length < 24) {
          ext.enemyPools.push({
            uid: nextUid++, x: hz.x, y: hz.y, radius: Math.round(hz.radius * 0.78),
            life: 2.8, maxLife: 2.8, tickAccum: 0.35, damage: hz.damage * 0.42, kind: "scorch",
          });
        }
        emitExt({ type: "mortar_blast", x: hz.x, y: hz.y, radius: hz.radius, evolved: false });
        ext.bossHazards.splice(i, 1);
      }
    }

    // 7a2. Hex Warden Aegis Tethers (up to 4 nearest non-boss allies within 160px get 38% DR & knockback resist!)
    ext.wardenLinks.length = 0;
    for (let i = 0; i < sim.enemies.length; i++) sim.enemies[i].wardedBy = 0;
    for (let i = 0; i < sim.enemies.length; i++) {
      const w = sim.enemies[i];
      if (!w.warden || w.hp <= 0) continue;
      const tRange = w.type.tetherRange || 160;
      const near = spatial.queryRect(w.x, w.y, tRange);
      let linked = 0;
      for (let j = 0; j < near.length && linked < 4; j++) {
        const ally = near[j];
        if (ally === w || ally.hp <= 0 || ally.boss || ally.miniboss || ally.warden || ally.wardedBy) continue;
        if (Math.hypot(ally.x - w.x, ally.y - w.y) <= tRange) {
          ally.wardedBy = w.uid;
          ext.wardenLinks.push({ wx: w.x, wy: w.y, tx: ally.x, ty: ally.y, wUid: w.uid, tUid: ally.uid });
          linked++;
        }
      }
    }

    // 7a3. Cinder Lobber High-Arcing Cursed Fire Flasks (clear over cover walls -> 2.8s scorched pool!)
    for (let i = ext.lobberFlasks.length - 1; i >= 0; i--) {
      const fl = ext.lobberFlasks[i];
      fl.elapsed += dt;
      const p = Math.min(1, fl.elapsed / fl.dur);
      fl.x = fl.sx + (fl.tx - fl.sx) * p;
      fl.y = fl.sy + (fl.ty - fl.sy) * p;
      if (p >= 1) {
        const hs = getAliveHunters();
        for (let hi = 0; hi < hs.length; hi++) {
          const h = hs[hi];
          if (Math.hypot(h.x - fl.tx, h.y - fl.ty) < fl.radius) {
            withActiveHunter(h, () => {
              if (ext.dashTimer > 0) triggerPerfectDodge(fl.tx, fl.ty);
              else if (!player.invincible) damagePlayer(fl.damage);
            });
          }
        }
        if (ext.enemyPools.length < 26) {
          ext.enemyPools.push({
            uid: nextUid++, x: fl.tx, y: fl.ty, radius: fl.radius,
            life: 2.8, maxLife: 2.8, tickAccum: 0.35, damage: fl.damage * 0.55, kind: "scorch",
          });
        }
        emitExt({ type: "mortar_blast", x: fl.tx, y: fl.ty, radius: fl.radius, evolved: false });
        swapRemove(ext.lobberFlasks, i);
      }
    }

    // 7a4. Enemy Ground Hazard Pools (Cinder Lobber scorch, Reaper slash rifts, Void frost-void pools)
    for (let i = ext.enemyPools.length - 1; i >= 0; i--) {
      const ep = ext.enemyPools[i];
      ep.life -= dt;
      if (ep.life <= 0) { swapRemove(ext.enemyPools, i); continue; }
      ep.tickAccum += dt;
      if (ep.tickAccum >= 0.45) {
        ep.tickAccum -= 0.45;
        const hs = getAliveHunters();
        for (let hi = 0; hi < hs.length; hi++) {
          const h = hs[hi];
          if (Math.hypot(h.x - ep.x, h.y - ep.y) < ep.radius + h.size * 0.4) {
            withActiveHunter(h, () => {
              if (ext.dashTimer <= 0 && !player.invincible) damagePlayer(ep.damage);
            });
          }
        }
      }
    }

    // 7a5. Main Boss Dread Arena Perimeter (640px radius -> Abyssal Burn 8% Max HP/sec + inward pull if outside!)
    let activeMainBoss = null;
    for (let i = 0; i < sim.enemies.length; i++) {
      const e = sim.enemies[i];
      if (e.boss && !e.isBossEcho && e.hp > 0) { activeMainBoss = e; break; }
    }
    if (activeMainBoss) {
      if (!ext.bossDreadRing || ext.bossDreadRing.bossUid !== activeMainBoss.uid) {
        const cx = Math.max(640, Math.min(SIM_CONFIG.ARENA_WIDTH - 640, (player.x + activeMainBoss.x) * 0.5));
        const cy = Math.max(640, Math.min(SIM_CONFIG.ARENA_HEIGHT - 640, (player.y + activeMainBoss.y) * 0.5));
        ext.bossDreadRing = { x: cx, y: cy, radius: 640, bossUid: activeMainBoss.uid, burnAccum: 0 };
      }
      const ring = ext.bossDreadRing;
      const ringHunters = getAliveHunters();
      for (let hi = 0; hi < ringHunters.length; hi++) {
        const h = ringHunters[hi];
        const bKey = h === ext.p2 ? "burnAccumP2" : "burnAccum";
        const rdx = h.x - ring.x, rdy = h.y - ring.y;
        const rd = Math.hypot(rdx, rdy);
        if (rd > ring.radius) {
          const inv = rd > 1 ? 1 / rd : 0;
          h.x -= rdx * inv * 58 * dt;
          h.y -= rdy * inv * 58 * dt;
          ring[bKey] = (ring[bKey] || 0) + dt;
          if (ring[bKey] >= 0.5) {
            ring[bKey] -= 0.5;
            withActiveHunter(h, () => {
              const burnDmg = Math.max(3, player.maxHp * 0.04);
              player.hp -= burnDmg;
              emitExt({ type: "dread_burn", x: player.x, y: player.y, amount: burnDmg });
              if (player.hp <= 0) {
                player.hp = 0;
                if (ext.coop) {
                  player.downed = true;
                  player.reviveProgress = 0;
                  const other = player === ext.p2 ? p1 : ext.p2;
                  if (!other || other.downed || other.dead) { p1.dead = true; if (ext.p2) ext.p2.dead = true; }
                  else emitExt({ type: "hunter_downed", playerIdx: player === ext.p2 ? 1 : 0, x: player.x, y: player.y });
                } else {
                  player.dead = true;
                }
              }
            });
          }
        } else {
          ring[bKey] = 0;
        }
      }
    } else {
      ext.bossDreadRing = null;
      ext.eclipseDarkness = 0;
    }

    // 7b. Spectral Guillotines (0.35s dramatic hang -> colossal slam + Lv.5 chain execution!)
    for (let i = ext.guillotines.length - 1; i >= 0; i--) {
      const g = ext.guillotines[i];
      const liveTarget = sim.enemies.find((e) => e.uid === g.targetUid);
      if (liveTarget) { g.x = liveTarget.x; g.y = liveTarget.y; }
      g.hangTimer -= dt;
      if (g.hangTimer <= 0) {
        let executed = false;
        const cands = spatial.queryRect(g.x, g.y, g.radius + 24);
        for (let j = 0; j < cands.length; j++) {
          const e = cands[j];
          const dist = Math.hypot(e.x - g.x, e.y - g.y);
          if (dist <= g.radius + e.size * 0.5) {
            const lowHp = e.hp < e.maxHp * 0.4;
            const dmg = g.damage * (lowHp ? 1.6 : 1.0) * (e.uid === g.targetUid ? 1.0 : 0.65);
            const wasAlive = e.hp > 0;
            damageEnemy(e, dmg, g.weaponId, lowHp);
            if (wasAlive && e.hp <= 0) executed = true;
          }
        }
        emitExt({ type: "guillotine_slam", x: g.x, y: g.y, radius: g.radius, evolved: g.evolved, executed });
        if (g.evolved && executed && g.chainsLeft > 0) {
          const next = spatial.queryRect(g.x, g.y, 290)
            .filter((e) => e.hp > 0 && e.uid !== g.targetUid)
            .sort((a, b) => Math.hypot(a.x - g.x, a.y - g.y) - Math.hypot(b.x - g.x, b.y - g.y))[0];
          if (next) {
            ext.guillotines.push({
              uid: nextUid++, targetUid: next.uid, x: next.x, y: next.y,
              hangTimer: 0.22, maxHang: 0.22, damage: g.damage, radius: g.radius,
              evolved: true, chainsLeft: g.chainsLeft - 1, weaponId: g.weaponId,
            });
          }
        }
        ext.guillotines.splice(i, 1);
      }
    }

    // 7c. Sanguine Chains link lifetime maintenance
    for (let i = ext.chainLinks.length - 1; i >= 0; i--) {
      const link = ext.chainLinks[i];
      link.life -= dt;
      link.enemies = link.enemies.filter((e) => e.hp > 0);
      if (link.life <= 0 || link.enemies.length < 2) {
        ext.chainLinks.splice(i, 1);
      }
    }

    // 7d. Phantom Mirrors (hovering turrets firing paired refracted laser beams)
    for (let i = ext.mirrors.length - 1; i >= 0; i--) {
      const m = ext.mirrors[i];
      m.life -= dt;
      if (m.dupIcd > 0) m.dupIcd = Math.max(0, m.dupIcd - dt);
      if (m.life <= 0) { ext.mirrors.splice(i, 1); continue; }
    }
    if (ext.mirrors.length >= 2) {
      const lead = ext.mirrors[0];
      lead.beamAccum += dt;
      if (lead.beamAccum >= 0.42) {
        lead.beamAccum -= 0.42;
        const n = ext.mirrors.length;
        const pairs = n === 2 ? [[0, 1]] : [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
        for (let pi = 0; pi < pairs.length; pi++) {
          const a = ext.mirrors[pairs[pi][0]];
          const b = ext.mirrors[pairs[pi][1]];
          if (!a || !b) continue;
          const abx = b.x - a.x;
          const aby = b.y - a.y;
          const len2 = abx * abx + aby * aby || 1;
          const midX = (a.x + b.x) * 0.5;
          const midY = (a.y + b.y) * 0.5;
          const cands = spatial.queryRect(midX, midY, Math.sqrt(len2) * 0.5 + 36);
          for (let j = 0; j < cands.length; j++) {
            const e = cands[j];
            const t = Math.max(0, Math.min(1, ((e.x - a.x) * abx + (e.y - a.y) * aby) / len2));
            const px = a.x + abx * t;
            const py = a.y + aby * t;
            if (Math.hypot(e.x - px, e.y - py) <= e.size + 14) {
              damageEnemy(e, a.damage * 0.55, a.weaponId, false);
            }
          }
        }
        emitExt({ type: "mirror_beam", evolved: lead.evolved });
      }
    }

    // 7e. Plague Lantern flasks & spreading alchemical miasma clouds
    for (let i = ext.plagueFlasks.length - 1; i >= 0; i--) {
      const fl = ext.plagueFlasks[i];
      fl.t += dt;
      if (fl.t >= fl.flightTime) {
        if (ext.plagueClouds.length < 18) {
          ext.plagueClouds.push({
            uid: nextUid++, x: fl.tx, y: fl.ty, radius: fl.radius,
            damage: fl.damage * 0.42, life: fl.duration, maxLife: fl.duration,
            tickAccum: 0.25, evolved: fl.evolved, weaponId: fl.weaponId,
          });
        }
        emitExt({ type: "plague_shatter", x: fl.tx, y: fl.ty, radius: fl.radius, evolved: fl.evolved });
        ext.plagueFlasks.splice(i, 1);
      }
    }
    for (let i = ext.plagueClouds.length - 1; i >= 0; i--) {
      const cl = ext.plagueClouds[i];
      cl.life -= dt;
      if (cl.life <= 0) { ext.plagueClouds.splice(i, 1); continue; }
      cl.tickAccum += dt;
      if (cl.tickAccum >= 0.35) {
        cl.tickAccum -= 0.35;
        const cands = spatial.queryRect(cl.x, cl.y, cl.radius + 20);
        for (let j = 0; j < cands.length; j++) {
          const e = cands[j];
          if (Math.hypot(e.x - cl.x, e.y - cl.y) <= cl.radius + e.size * 0.4) {
            damageEnemy(e, cl.damage, cl.weaponId, false);
            e.blightTimer = Math.max(e.blightTimer || 0, 3.2);
            e.blightDmg = Math.max(e.blightDmg || 0, cl.damage * 0.72);
            if (cl.evolved) e.blightEvolved = true;
          }
        }
      }
    }

    // 7f. Rift Treads Charm blazing dash wake zones
    for (let i = ext.dashWakes.length - 1; i >= 0; i--) {
      const wk = ext.dashWakes[i];
      wk.life -= dt;
      if (wk.life <= 0) { ext.dashWakes.splice(i, 1); continue; }
      wk.tickAccum += dt;
      if (wk.tickAccum >= 0.25) {
        wk.tickAccum -= 0.25;
        const cands = spatial.queryRect(wk.x, wk.y, wk.radius + 16);
        for (let j = 0; j < cands.length; j++) {
          const e = cands[j];
          if (Math.hypot(e.x - wk.x, e.y - wk.y) <= wk.radius + e.size * 0.4) {
            damageEnemy(e, wk.damage, null, false);
            e.slowTimer = Math.max(e.slowTimer || 0, 0.8);
            e.slowPct = Math.max(e.slowPct || 0, 0.35);
          }
        }
      }
    }

    // 7g. Multi-Phase Main Boss Special Effects (Grave Cage, Singularity, Abyssal Beams, Chrono Zones)
    for (let i = ext.bossEffects.length - 1; i >= 0; i--) {
      const bf = ext.bossEffects[i];
      if (bf.kind === "grave_cage") {
        bf.fuse -= dt;
        if (bf.fuse <= 0) {
          const dp = Math.hypot(player.x - bf.x, player.y - bf.y);
          const ang = Math.atan2(player.y - bf.y, player.x - bf.x);
          let diff = ang - bf.gapAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          // Hits if near the closing bone spike ring and NOT inside the 75° escape gap!
          if (Math.abs(dp - bf.radius) < 34 && Math.abs(diff) > bf.gapHalf) {
            if (ext.dashTimer > 0) triggerPerfectDodge(bf.x, bf.y);
            else if (!player.invincible) damagePlayer(bf.damage);
          }
          emitExt({ type: "miniboss_ring", x: bf.x, y: bf.y, radius: bf.radius, color: "#F2EAD8" });
          ext.bossEffects.splice(i, 1);
        }
      } else if (bf.kind === "singularity") {
        bf.life -= dt;
        const dx = bf.x - player.x;
        const dy = bf.y - player.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < bf.radius * 1.45 && ext.dashTimer <= 0) {
          const pull = 120 * (1 - d / (bf.radius * 1.6));
          player.x = Math.max(player.size, Math.min(SIM_CONFIG.ARENA_WIDTH - player.size, player.x + (dx / d) * pull * dt));
          player.y = Math.max(player.size, Math.min(SIM_CONFIG.ARENA_HEIGHT - player.size, player.y + (dy / d) * pull * dt));
        }
        if (bf.life <= 0) {
          if (d < bf.radius) {
            if (ext.dashTimer > 0) triggerPerfectDodge(bf.x, bf.y);
            else if (!player.invincible) damagePlayer(bf.damage);
          }
          emitExt({ type: "void_pulse", x: bf.x, y: bf.y, radius: bf.radius });
          ext.bossEffects.splice(i, 1);
        }
      } else if (bf.kind === "abyssal_beams") {
        const owner = sim.enemies.find((e) => e.uid === bf.bossUid);
        if (!owner) { ext.bossEffects.splice(i, 1); continue; }
        bf.x = owner.x;
        bf.y = owner.y;
        if (bf.chargeTimer > 0) {
          bf.chargeTimer -= dt;
        } else {
          bf.activeTimer -= dt;
          // Mid-sweep 0.45s gold warning flash -> reverse rotation direction!
          if (!bf.reversed && bf.reverseAt && bf.activeTimer <= bf.reverseAt) {
            if (bf.reverseWarn <= 0) {
              bf.reverseWarn = 0.45;
            } else {
              bf.reverseWarn -= dt;
              if (bf.reverseWarn <= 0) {
                bf.reversed = true;
                bf.rotSpeed = -bf.rotSpeed * 1.15;
              }
            }
          }
          bf.angle += bf.rotSpeed * dt;
          if (bf.hitIcd > 0) bf.hitIcd -= dt;
          if (bf.hitIcd <= 0) {
            for (let k = 0; k < bf.count; k++) {
              const a = bf.angle + (k / bf.count) * Math.PI * 2;
              const bx = Math.cos(a) * bf.length;
              const by = Math.sin(a) * bf.length;
              const len2 = bx * bx + by * by;
              const t = Math.max(0, Math.min(1, ((player.x - bf.x) * bx + (player.y - bf.y) * by) / len2));
              const px = bf.x + bx * t;
              const py = bf.y + by * t;
              if (Math.hypot(player.x - px, player.y - py) < player.size + 11) {
                if (ext.dashTimer > 0) triggerPerfectDodge(bf.x, bf.y);
                else if (!player.invincible) { damagePlayer(bf.damage); bf.hitIcd = 0.45; }
                break;
              }
            }
          }
          if (bf.activeTimer <= 0) ext.bossEffects.splice(i, 1);
        }
      } else if (bf.kind === "collapsing_ring") {
        bf.life -= dt;
        const p = Math.max(0, Math.min(1, 1 - bf.life / bf.maxLife));
        bf.radius = bf.startR + (bf.endR - bf.startR) * p;
        if (bf.hitIcd > 0) bf.hitIcd -= dt;
        const dp = Math.hypot(player.x - bf.x, player.y - bf.y);
        if (bf.hitIcd <= 0 && Math.abs(dp - bf.radius) < 15) {
          if (ext.dashTimer > 0) { triggerPerfectDodge(bf.x, bf.y); bf.hitIcd = 0.35; }
          else if (!player.invincible) { damagePlayer(bf.damage); bf.hitIcd = 0.45; }
        }
        if (bf.life <= 0) ext.bossEffects.splice(i, 1);
      } else if (bf.kind === "void_blink") {
        bf.fuse -= dt;
        if (bf.fuse <= 0) {
          const owner = sim.enemies.find((e) => e.uid === bf.bossUid);
          if (owner) {
            owner.x = bf.x;
            owner.y = bf.y;
          }
          // Converging diamond shard burst from the blink ambush point!
          const aim = Math.atan2(player.y - bf.y, player.x - bf.x);
          for (let k = -3; k <= 3; k++) {
            const a = aim + k * 0.22;
            sim.enemyProjectiles.push({
              uid: nextUid++, x: bf.x, y: bf.y, vx: Math.cos(a) * 290, vy: Math.sin(a) * 290,
              damage: bf.damage, life: 2.8, size: 7, shouldRemove: false, kind: "void",
            });
          }
          emitExt({ type: "void_pulse", x: bf.x, y: bf.y, radius: 110 });
          ext.bossEffects.splice(i, 1);
        }
      } else if (bf.kind === "rift_laser") {
        if (bf.chargeTimer > 0) {
          bf.chargeTimer -= dt;
        } else {
          bf.activeTimer -= dt;
          if (bf.hitIcd > 0) bf.hitIcd -= dt;
          if (bf.hitIcd <= 0) {
            const hx = Math.cos(bf.angle) * bf.length * 0.5;
            const hy = Math.sin(bf.angle) * bf.length * 0.5;
            const x1 = bf.x - hx, y1 = bf.y - hy;
            const bx = hx * 2, by = hy * 2;
            const len2 = bx * bx + by * by || 1;
            const t = Math.max(0, Math.min(1, ((player.x - x1) * bx + (player.y - y1) * by) / len2));
            const px = x1 + bx * t, py = y1 + by * t;
            if (Math.hypot(player.x - px, player.y - py) < player.size + 12) {
              if (ext.dashTimer > 0) triggerPerfectDodge(px, py);
              else if (!player.invincible) { damagePlayer(bf.damage); bf.hitIcd = 0.4; }
            }
          }
          if (bf.activeTimer <= 0) ext.bossEffects.splice(i, 1);
        }
      } else if (bf.kind === "chrono_zone") {
        bf.fuse -= dt;
        if (bf.fuse <= 0) {
          if (Math.hypot(player.x - bf.x, player.y - bf.y) < bf.radius) {
            if (ext.dashTimer > 0) triggerPerfectDodge(bf.x, bf.y);
            else if (!player.invincible) damagePlayer(bf.damage);
          }
          emitExt({ type: "miniboss_ring", x: bf.x, y: bf.y, radius: bf.radius, color: "#F5C451" });
          ext.bossEffects.splice(i, 1);
        }
      } else if (bf.kind === "frostwalker_echo") {
        bf.timer -= dt;
        if (bf.timer <= 0) {
          const cands = spatial.queryRect(player.x, player.y, bf.radius);
          for (let j = 0; j < cands.length; j++) {
            const e = cands[j];
            if (Math.hypot(e.x - player.x, e.y - player.y) <= bf.radius) {
              e.slowTimer = Math.max(e.slowTimer || 0, 2.8);
              e.slowPct = Math.max(e.slowPct || 0, 0.45);
              e.chilledByFrost = true;
              e.frostEvolved = true;
              const hitDmg = bf.weapon ? rollWeaponCrit(bf.weapon, bf.damage) : bf.damage;
              damageEnemy(e, hitDmg, bf.weaponId, lastRollWasCrit);
            }
          }
          emitExt({ type: "frostwalker_ring", x: player.x, y: player.y, radius: bf.radius, evolved: true });
          ext.bossEffects.splice(i, 1);
        }
      }
    }

    // 7h. Reworked Witchfire Arquebus (Live-Tracking Lock -> Instant Hitscan Sniper Lance + Weakpoint Crit!)
    for (let i = ext.railLocks.length - 1; i >= 0; i--) {
      const rl = ext.railLocks[i];
      // Actively track live target position during lock-on; snap-transfer if target died!
      let lockedEnemy = null;
      if (rl.targetUid !== null) {
        for (let k = 0; k < sim.enemies.length; k++) {
          if (sim.enemies[k].uid === rl.targetUid && sim.enemies[k].hp > 0) {
            lockedEnemy = sim.enemies[k];
            break;
          }
        }
      }
      if (!lockedEnemy) {
        lockedEnemy = pickRailgunTarget();
        rl.targetUid = lockedEnemy ? lockedEnemy.uid : null;
      }
      if (lockedEnemy) {
        rl.tx = lockedEnemy.x;
        rl.ty = lockedEnemy.y;
        rl.angle = Math.atan2(lockedEnemy.y - player.y, lockedEnemy.x - player.x) + (rl.spread || 0);
      } else {
        rl.tx = player.x + Math.cos(rl.angle) * 420;
        rl.ty = player.y + Math.sin(rl.angle) * 420;
      }

      rl.timer -= dt;
      if (rl.timer <= 0) {
        const sx = player.x;
        const sy = player.y;
        const dxRay = Math.cos(rl.angle);
        const dyRay = Math.sin(rl.angle);
        const ex = sx + dxRay * rl.range;
        const ey = sy + dyRay * rl.range;
        const abx = ex - sx;
        const aby = ey - sy;
        const len2 = abx * abx + aby * aby || 1;
        const beamHalf = rl.evolved ? 23 : 13; // 26px standard, 46px Lv.5 Judgment Cannon!

        // Compute wall-spark intersections along the beam (beam punches cleanly through cover!)
        const wallHits = [];
        if (ext.walls.length) {
          for (let stepD = 48; stepD < rl.range; stepD += 44) {
            const wx = sx + dxRay * stepD;
            const wy = sy + dyRay * stepD;
            if (circleHitsWall(wx, wy, 6, ext.walls)) {
              wallHits.push({ x: wx, y: wy });
              if (wallHits.length >= 4) break;
            }
          }
        }

        let weakpoint = null;
        const cands = spatial.queryRect((sx + ex) * 0.5, (sy + ey) * 0.5, rl.range * 0.52 + 40);
        for (let j = 0; j < cands.length; j++) {
          const e = cands[j];
          if (e.hp <= 0) continue;
          const t = Math.max(0, Math.min(1, ((e.x - sx) * abx + (e.y - sy) * aby) / len2));
          const px = sx + abx * t;
          const py = sy + aby * t;
          const dx = e.x - px, dy = e.y - py;
          const hitR = e.size + beamHalf;
          if (dx * dx + dy * dy <= hitR * hitR) {
            if (rl.evolved && e.shielded && e.shieldHp > 0) {
              e.shieldHp = 0;
              e.shielded = false;
            }
            const isWeakpoint = (rl.targetUid !== null && e.uid === rl.targetUid);
            let hitDmg;
            let isCrit;
            if (isWeakpoint) {
              // Railgunner Weakpoint Crit: guaranteed crit + 45% bonus weakpoint damage!
              hitDmg = rl.damage * 1.45 * 2 * (1 + 0.35 * relicCount("shatterglass_lens"));
              isCrit = true;
              weakpoint = { x: e.x, y: e.y };
            } else {
              hitDmg = rollWeaponCrit(rl.weapon, rl.damage);
              isCrit = lastRollWasCrit;
            }
            damageEnemy(e, hitDmg, rl.weaponId, isCrit);

            // Lv.5 Judgment Cannon: chain detonation along every pierced enemy!
            if (rl.evolved) {
              const detR = 68 * getAreaMult();
              const near = spatial.queryRect(e.x, e.y, detR);
              for (let m = 0; m < near.length; m++) {
                const o = near[m];
                if (o !== e && o.hp > 0 && Math.hypot(o.x - e.x, o.y - e.y) <= detR) {
                  damageEnemy(o, rl.damage * 0.4, rl.weaponId, false, true, false);
                }
              }
            }
          }
        }
        // Lv.5 Judgment Cannon: leave a 1.4s sizzling scorched ground fissure along the shot line!
        if (rl.evolved) {
          if (ext.railFissures.length >= 4) ext.railFissures.shift();
          ext.railFissures.push({
            uid: nextUid++,
            sx, sy, ex, ey,
            angle: rl.angle,
            life: 1.4,
            maxLife: 1.4,
            tickAccum: 0.15,
            damage: rl.damage * 0.28,
            weaponId: rl.weaponId,
          });
        }
        emitExt({
          type: "railgun_fire",
          sx, sy, ex, ey,
          angle: rl.angle,
          evolved: rl.evolved,
          weakpoint,
          wallHits,
        });
        swapRemove(ext.railLocks, i);
      }
    }

    // 7h2. Judgment Cannon Lv.5 scorched ground fissures (1.4s burn zone along the beam)
    for (let i = ext.railFissures.length - 1; i >= 0; i--) {
      const f = ext.railFissures[i];
      f.life -= dt;
      if (f.life <= 0) { swapRemove(ext.railFissures, i); continue; }
      f.tickAccum += dt;
      if (f.tickAccum >= 0.28) {
        f.tickAccum -= 0.28;
        const abx = f.ex - f.sx, aby = f.ey - f.sy;
        const len2 = abx * abx + aby * aby || 1;
        const cands = spatial.queryRect((f.sx + f.ex) * 0.5, (f.sy + f.ey) * 0.5, 580);
        for (let j = 0; j < cands.length; j++) {
          const e = cands[j];
          const t = Math.max(0, Math.min(1, ((e.x - f.sx) * abx + (e.y - f.sy) * aby) / len2));
          const px = f.sx + abx * t, py = f.sy + aby * t;
          const dx = e.x - px, dy = e.y - py;
          const hr = e.size + 22;
          if (dx * dx + dy * dy <= hr * hr) {
            damageEnemy(e, f.damage, f.weaponId, false);
          }
        }
      }
    }

    // 7i. Pyre Conduit (Totem) spires: periodic zap + searing inter-spire laser fences!
    for (let i = ext.totems.length - 1; i >= 0; i--) {
      const sp = ext.totems[i];
      sp.life -= dt;
      if (sp.life <= 0) { ext.totems.splice(i, 1); continue; }
      sp.zapAccum += dt;
      const zapCd = sp.evolved ? 0.56 : 0.75;
      if (sp.zapAccum >= zapCd) {
        sp.zapAccum -= zapCd;
        const tgt = spatial.findNearest(sp.x, sp.y, sp.evolved ? 230 : 185);
        if (tgt) {
          damageEnemy(tgt, sp.damage * (sp.evolved ? 1.25 : 1.0), sp.weaponId, false);
          emitExt({ type: "totem_zap", x1: sp.x, y1: sp.y, x2: tgt.x, y2: tgt.y, evolved: sp.evolved });
        }
      }
    }
    if (ext.totems.length >= 2) {
      const lead = ext.totems[0];
      lead.fenceAccum += dt;
      const fenceCd = lead.evolved ? 0.28 : 0.36;
      if (lead.fenceAccum >= fenceCd) {
        lead.fenceAccum -= fenceCd;
        for (let a = 0; a < ext.totems.length; a++) {
          for (let b = a + 1; b < ext.totems.length; b++) {
            const ta = ext.totems[a];
            const tb = ext.totems[b];
            const abx = tb.x - ta.x;
            const aby = tb.y - ta.y;
            const len2 = abx * abx + aby * aby;
            if (len2 > 360 * 360 || len2 < 1) continue;
            const halfR = Math.sqrt(len2) * 0.5 + 30;
            const cands = spatial.queryRect((ta.x + tb.x) * 0.5, (ta.y + tb.y) * 0.5, halfR);
            const thick = (ta.evolved || tb.evolved) ? 18 : 13;
            for (let j = 0; j < cands.length; j++) {
              const e = cands[j];
              const t = Math.max(0, Math.min(1, ((e.x - ta.x) * abx + (e.y - ta.y) * aby) / len2));
              const px = ta.x + abx * t;
              const py = ta.y + aby * t;
              const dx = e.x - px, dy = e.y - py;
              const hr = e.size + thick;
              if (dx * dx + dy * dy <= hr * hr) {
                damageEnemy(e, ta.damage * 0.65, ta.weaponId, false);
              }
            }
          }
        }
      }
    }

    // 7j. Ember Signet (Kjaro's Band) roaring fire vortices
    // --- 7k-7q: 15 v1.2 Expansion Active Entity Updates ---
    // 7k. Abyssal Singularity (Blackhole): pulls enemies inward + crush ticks + implosion burst
    for (let i = ext.blackholes.length - 1; i >= 0; i--) {
      const bh = ext.blackholes[i];
      bh.life -= dt;
      if (bh.evolved) {
        bh.orbitPhase += dt * 1.8;
        bh.x += (bh.vx + Math.cos(bh.orbitPhase) * 34) * dt;
        bh.y += (bh.vy + Math.sin(bh.orbitPhase) * 34) * dt;
      } else {
        bh.x += bh.vx * dt;
        bh.y += bh.vy * dt;
      }
      bh.vx *= Math.pow(0.65, dt);
      bh.vy *= Math.pow(0.65, dt);
      bh.x = Math.max(40, Math.min(SIM_CONFIG.ARENA_WIDTH - 40, bh.x));
      bh.y = Math.max(40, Math.min(SIM_CONFIG.ARENA_HEIGHT - 40, bh.y));

      const cands = spatial.queryRect(bh.x, bh.y, bh.radius);
      for (let j = 0; j < cands.length; j++) {
        const e = cands[j];
        const dx = bh.x - e.x, dy = bh.y - e.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 10 && dist <= bh.radius) {
          const pullMult = e.boss ? 0.2 : e.miniboss ? 0.45 : 1.0;
          const pull = (135 * pullMult * (bh.evolved ? 1.25 : 1.0)) * dt;
          e.x += (dx / dist) * pull;
          e.y += (dy / dist) * pull;
        }
      }
      bh.tickAccum += dt;
      if (bh.tickAccum >= 0.28) {
        bh.tickAccum -= 0.28;
        for (let j = 0; j < cands.length; j++) {
          const e = cands[j];
          if (Math.hypot(e.x - bh.x, e.y - bh.y) <= bh.radius * 0.85) {
            damageEnemy(e, bh.damage, bh.weaponId, false);
          }
        }
      }
      if (bh.life <= 0) {
        const impR = bh.radius * 0.92;
        const impCands = spatial.queryRect(bh.x, bh.y, impR);
        for (let j = 0; j < impCands.length; j++) {
          const e = impCands[j];
          if (Math.hypot(e.x - bh.x, e.y - bh.y) <= impR) {
            const hitDmg = bh.weapon ? rollWeaponCrit(bh.weapon, bh.damage * 2.6) : bh.damage * 2.6;
            damageEnemy(e, hitDmg, bh.weaponId, lastRollWasCrit);
          }
        }
        emitExt({ type: "blackhole_implode", x: bh.x, y: bh.y, radius: impR, evolved: bh.evolved });
        swapRemove(ext.blackholes, i);
      }
    }

    // 7l. Phantom Katana: delayed crimson sheathe-snap burst
    for (let i = ext.katanaSlashes.length - 1; i >= 0; i--) {
      const ks = ext.katanaSlashes[i];
      let tgt = null;
      for (let k = 0; k < sim.enemies.length; k++) {
        if (sim.enemies[k].uid === ks.targetUid && sim.enemies[k].hp > 0) {
          tgt = sim.enemies[k];
          ks.x = tgt.x;
          ks.y = tgt.y;
          break;
        }
      }
      ks.timer -= dt;
      if (ks.timer <= 0) {
        if (tgt) {
          const hitDmg = ks.weapon ? rollWeaponCrit(ks.weapon, ks.damage) : ks.damage;
          damageEnemy(tgt, hitDmg, ks.weaponId, lastRollWasCrit);
          if (ks.evolved) {
            const near = spatial.queryRect(ks.x, ks.y, 64);
            for (let m = 0; m < near.length; m++) {
              if (near[m] !== tgt && Math.hypot(near[m].x - ks.x, near[m].y - ks.y) <= 64) {
                damageEnemy(near[m], ks.damage * 0.55, ks.weaponId, false, true, false);
              }
            }
          }
        }
        emitExt({ type: "katana_snap", x: ks.x, y: ks.y, angle: ks.angle, evolved: ks.evolved });
        swapRemove(ext.katanaSlashes, i);
      }
    }

    // 7m. Cinder Stride (Flamewalker): blazing hellfire wake + Lv.5 fire geysers
    for (let i = ext.flameTrails.length - 1; i >= 0; i--) {
      const ft = ext.flameTrails[i];
      ft.life -= dt;
      if (ft.life <= 0) { swapRemove(ext.flameTrails, i); continue; }
      ft.tickAccum += dt;
      if (ft.tickAccum >= 0.35) {
        ft.tickAccum -= 0.35;
        const cands = spatial.queryRect(ft.x, ft.y, ft.radius);
        for (let j = 0; j < cands.length; j++) {
          const e = cands[j];
          if (Math.hypot(e.x - ft.x, e.y - ft.y) <= ft.radius + e.size) {
            damageEnemy(e, ft.damage, ft.weaponId, false);
          }
        }
      }
      if (ft.evolved) {
        ft.geyserTimer -= dt;
        if (ft.geyserTimer <= 0) {
          ft.geyserTimer = 0.85;
          const gR = ft.radius * 1.45;
          const cands = spatial.queryRect(ft.x, ft.y, gR);
          for (let j = 0; j < cands.length; j++) {
            if (Math.hypot(cands[j].x - ft.x, cands[j].y - ft.y) <= gR) {
              damageEnemy(cands[j], ft.damage * 1.4, ft.weaponId, false);
            }
          }
          emitExt({ type: "flame_geyser", x: ft.x, y: ft.y, radius: gR });
        }
      }
    }

    // 7n. Sovereign Aegis: smooth shield orbit rotation & initial charge sync
    const aegisWep = player.weapons.find((w) => w.id === "aegis");
    if (aegisWep) {
      const evo = isWeaponEvolved(aegisWep);
      ext.aegisMax = evo ? 3 : Math.min(3, 1 + Math.floor(aegisWep.level / 3));
      ext.aegisAngle += dt * (evo ? 2.6 : 1.9);
      if (ext.aegisCharges > ext.aegisMax) ext.aegisCharges = ext.aegisMax;
    } else {
      ext.aegisMax = 0;
      ext.aegisCharges = 0;
    }

    // 7o. Whispering Blades (Daggers): hover lock -> instant ambush snap-dart (+20% crit & Lv.5 kill re-chain!)
    for (let i = ext.daggers.length - 1; i >= 0; i--) {
      const dg = ext.daggers[i];
      dg.hoverTimer -= dt;
      dg.x = player.x + Math.cos(dg.hoverOffsetAngle + sim.gameTime * 1.4) * 34;
      dg.y = player.y + Math.sin(dg.hoverOffsetAngle + sim.gameTime * 1.4) * 34;
      let tgt = null;
      if (dg.targetUid !== null) {
        for (let k = 0; k < sim.enemies.length; k++) {
          if (sim.enemies[k].uid === dg.targetUid && sim.enemies[k].hp > 0) { tgt = sim.enemies[k]; break; }
        }
      }
      if (!tgt) {
        tgt = spatial.findNearest(player.x, player.y, 460);
        dg.targetUid = tgt ? tgt.uid : null;
      }
      if (tgt) dg.angle = Math.atan2(tgt.y - dg.y, tgt.x - dg.x);

      if (dg.hoverTimer <= 0) {
        if (tgt) {
          const sx = dg.x, sy = dg.y;
          const ex = tgt.x, ey = tgt.y;
          const critChance = getCritChance() + 0.2 + (dg.evolved ? 0.15 : 0);
          const isCrit = extRng() < critChance;
          const hitDmg = dg.damage * (isCrit ? 2 * (1 + 0.35 * relicCount("shatterglass_lens")) : 1);
          damageEnemy(tgt, hitDmg, dg.weaponId, isCrit);
          emitExt({ type: "dagger_dart", sx, sy, ex, ey, evolved: dg.evolved, isCrit });
          // Lv.5 Thousand Cuts: on kill, re-teleport straight to a second nearby victim!
          if (dg.evolved && dg.chainsLeft > 0 && tgt.hp <= 0) {
            const nextTgt = spatial.findNearest(ex, ey, 340);
            if (nextTgt && nextTgt !== tgt) {
              const c2 = extRng() < critChance;
              damageEnemy(nextTgt, dg.damage * (c2 ? 2 : 1), dg.weaponId, c2);
              emitExt({ type: "dagger_dart", sx: ex, sy: ey, ex: nextTgt.x, ey: nextTgt.y, evolved: true, isCrit: c2 });
            }
          }
        }
        swapRemove(ext.daggers, i);
      }
    }

    // 7p. Diablo Starfall: countdown mark -> cataclysmic orbital strike (+ Lv.5 3 burning aftershocks)
    for (let i = ext.starfalls.length - 1; i >= 0; i--) {
      const sf = ext.starfalls[i];
      if (!sf.landed) {
        sf.timer -= dt;
        if (sf.timer <= 0) {
          sf.landed = true;
          const cands = spatial.queryRect(sf.x, sf.y, sf.radius);
          for (let j = 0; j < cands.length; j++) {
            const e = cands[j];
            if (Math.hypot(e.x - sf.x, e.y - sf.y) <= sf.radius + e.size) {
              const hitDmg = sf.weapon ? rollWeaponCrit(sf.weapon, sf.damage) : sf.damage;
              damageEnemy(e, hitDmg, sf.weaponId, lastRollWasCrit);
              if (!e.boss) e.stunTimer = Math.max(e.stunTimer || 0, 0.7);
            }
          }
          emitExt({ type: "starfall_impact", x: sf.x, y: sf.y, radius: sf.radius, evolved: sf.evolved });
          if (sf.aftershocksLeft <= 0) {
            swapRemove(ext.starfalls, i);
          } else {
            sf.aftershockTimer = 0.55;
          }
        }
      } else {
        sf.aftershockTimer -= dt;
        if (sf.aftershockTimer <= 0) {
          sf.aftershocksLeft--;
          sf.aftershockTimer = 0.55;
          const r = sf.radius * 0.88;
          const cands = spatial.queryRect(sf.x, sf.y, r);
          for (let j = 0; j < cands.length; j++) {
            if (Math.hypot(cands[j].x - sf.x, cands[j].y - sf.y) <= r) {
              damageEnemy(cands[j], sf.damage * 0.42, sf.weaponId, false);
            }
          }
          emitExt({ type: "starfall_aftershock", x: sf.x, y: sf.y, radius: r });
          if (sf.aftershocksLeft <= 0) swapRemove(ext.starfalls, i);
        }
      }
    }

    // 7q. Clockwork Turrets: autonomous repeating turrets inheriting player Attack Speed & Crit Chance
    for (let i = ext.turrets.length - 1; i >= 0; i--) {
      const tu = ext.turrets[i];
      tu.life -= dt;
      if (tu.life <= 0) { swapRemove(ext.turrets, i); continue; }
      if (tu.recoil > 0) tu.recoil = Math.max(0, tu.recoil - dt * 6.5);
      if (tu.muzzleFlash > 0) tu.muzzleFlash = Math.max(0, tu.muzzleFlash - dt);
      tu.fireAccum += dt;
      const fireCd = Math.max(0.16, (tu.evolved ? 0.30 : 0.48) * getCooldownMult());
      const tgt = spatial.findNearest(tu.x, tu.y, tu.range);
      if (tgt) {
        // Smooth live target tracking on the rotating brass head
        const wantAng = Math.atan2(tgt.y - tu.y, tgt.x - tu.x);
        let diff = wantAng - tu.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        tu.angle += diff * Math.min(1, dt * 14);
      }
      if (tu.fireAccum >= fireCd) {
        if (tgt) {
          tu.fireAccum = 0;
          tu.angle = Math.atan2(tgt.y - tu.y, tgt.x - tu.x);
          tu.recoil = 1;
          tu.muzzleFlash = 0.09;
          const barrels = tu.evolved ? 2 : 1;
          const spd = 640 * getProjSpeedMult();
          for (let b = 0; b < barrels; b++) {
            const perp = (b === 0 ? -1 : 1) * (barrels === 2 ? 5 : 0);
            const bx = tu.x + Math.cos(tu.angle) * 14 - Math.sin(tu.angle) * perp;
            const by = tu.y - 3 + Math.sin(tu.angle) * 14 + Math.cos(tu.angle) * perp;
            pushExtProj(sim.projectiles, {
              uid: nextUid++, x: bx, y: by, startX: bx, startY: by,
              angle: tu.angle, def: tu.weapon?.def || ALL_WEAPON_BY_ID.turret,
              damage: tu.damage, level: tu.weapon?.level || (tu.evolved ? EXT_MAX_WEAPON_LV : 1),
              size: tu.evolved ? 8 : 6, speed: spd, piercing: tu.evolved, homing: false, arc: false, boomerang: false,
              explode: false, explodeRadius: 0, vx: Math.cos(tu.angle) * spd, vy: Math.sin(tu.angle) * spd,
              life: 1.4, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: tu.range * 1.2,
              id: "turret", isDuplicate: true,
            }, MAX_EXT_PLAYER_PROJ);
          }
          emitExt({ type: "turret_fire", x: tu.x, y: tu.y, angle: tu.angle, evolved: tu.evolved });
        } else {
          tu.fireAccum = fireCd;
        }
      }
    }

    // 7r. Tempest Orb (Nanobomb): slow drifting storm sphere zapping nearby foes -> thunder detonation
    for (let i = ext.nanobombs.length - 1; i >= 0; i--) {
      const nb = ext.nanobombs[i];
      nb.life -= dt;
      nb.x += nb.vx * dt;
      nb.y += nb.vy * dt;
      const hitWall = ext.walls.length && circleHitsWall(nb.x, nb.y, 16, ext.walls);
      const outBounds = nb.x < 30 || nb.x > SIM_CONFIG.ARENA_WIDTH - 30 || nb.y < 30 || nb.y > SIM_CONFIG.ARENA_HEIGHT - 30;
      nb.zapAccum += dt;
      if (nb.zapAccum >= 0.28) {
        nb.zapAccum -= 0.28;
        const cands = spatial.queryRect(nb.x, nb.y, nb.radius).slice();
        cands.sort((a, b) => Math.hypot(a.x - nb.x, a.y - nb.y) - Math.hypot(b.x - nb.x, b.y - nb.y));
        const arcs = [];
        for (let k = 0; k < Math.min(nb.maxTargets, cands.length); k++) {
          const e = cands[k];
          if (Math.hypot(e.x - nb.x, e.y - nb.y) <= nb.radius) {
            damageEnemy(e, nb.damage * 0.55, nb.weaponId, false);
            arcs.push({ x: e.x, y: e.y });
          }
        }
        if (arcs.length > 0) {
          emitExt({ type: "nanobomb_zap", x: nb.x, y: nb.y, targets: arcs, evolved: nb.evolved });
        }
      }
      if (nb.life <= 0 || hitWall || outBounds) {
        const detR = nb.radius * 0.95;
        const cands = spatial.queryRect(nb.x, nb.y, detR);
        for (let j = 0; j < cands.length; j++) {
          if (Math.hypot(cands[j].x - nb.x, cands[j].y - nb.y) <= detR) {
            const hitDmg = nb.weapon ? rollWeaponCrit(nb.weapon, nb.damage * 2.2) : nb.damage * 2.2;
            damageEnemy(cands[j], hitDmg, nb.weaponId, lastRollWasCrit);
          }
        }
        emitExt({ type: "nanobomb_detonate", x: nb.x, y: nb.y, radius: detR, evolved: nb.evolved });
        swapRemove(ext.nanobombs, i);
      }
    }

    // 7j. Ember Signet (Kjaro's Band) roaring fire vortices
    for (let i = ext.emberVortices.length - 1; i >= 0; i--) {
      const vx = ext.emberVortices[i];
      vx.life -= dt;
      if (vx.life <= 0) { swapRemove(ext.emberVortices, i); continue; }
      vx.tickAccum += dt;
      if (vx.tickAccum >= 0.32) {
        vx.tickAccum -= 0.32;
        const r2 = (vx.radius + 14) * (vx.radius + 14);
        const cands = spatial.queryRect(vx.x, vx.y, vx.radius + 18);
        for (let j = 0; j < cands.length; j++) {
          const e = cands[j];
          const dx = e.x - vx.x, dy = e.y - vx.y;
          if (dx * dx + dy * dy <= r2) {
            damageEnemy(e, vx.damage * 0.35, vx.weaponId, false, true, false, vx.chainDepth || 1);
          }
        }
      }
    }

    // 8. Soul Shards pickup, magnet pull (squared-dist + swap-and-pop) & condensation
    const mag = getMagnetRange() * 1.15;
    const mag2 = mag * mag;
    const pickR = SIM_CONFIG.PICKUP_DISTANCE + 4;
    const pickR2 = pickR * pickR;
    const alchCnt = relicCount("alchemist_coin");
    const alchCap = 8 + Math.max(0, alchCnt - 1) * 4;
    for (let i = ext.soulOrbs.length - 1; i >= 0; i--) {
      const s = ext.soulOrbs[i];
      s.life -= dt;
      if (s.life <= 0) { swapRemove(ext.soulOrbs, i); continue; }
      const tgtH = ext.coop ? nearestAliveHunter(s.x, s.y) : player;
      const dx = tgtH.x - s.x;
      const dy = tgtH.y - s.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < pickR2) {
        const gained = addSouls(s.value);
        if (alchCnt > 0) {
          ext.alchemistStacks = Math.min(alchCap, ext.alchemistStacks + 1);
          ext.alchemistTimer = 5.0;
        }
        emitExt({ type: "soul_pickup", x: s.x, y: s.y, amount: gained });
        swapRemove(ext.soulOrbs, i);
        continue;
      }
      if (d2 < mag2 || s.harvested) {
        const d = Math.sqrt(d2) || 1;
        const maxPull = s.harvested ? 840 : 600;
        s.magnetSpeed = Math.min(s.magnetSpeed + 900 * dt, maxPull);
        s.x += (dx / d) * s.magnetSpeed * dt;
        s.y += (dy / d) * s.magnetSpeed * dt;
      }
    }
    if (ext.soulOrbs.length > 75) {
      condenseOrbArray(ext.soulOrbs, 180, 380);
    }

    // 9. RoR2 Interactables discovery (550px), Free Boss Chest auto-open (44px) & minimal [E]/[X] proximity prompt (115px)
    const scanNearbyForHunter = (h) => {
      if (!h || h.downed || h.dead) return null;
      let best = null;
      let bestDist = 115;
      for (let i = 0; i < ext.chests.length; i++) {
        const c = ext.chests[i];
        if (c.opened) continue;
        const d = Math.hypot(h.x - c.x, h.y - c.y);
        if (!c.discovered && d <= 550) c.discovered = true;
        if (c.kind === "free_boss_chest" && d <= 44 && !ext.pendingChest && !ext.inShop) {
          openInteractable(c, -1);
          return null;
        }
        if (c.kind === "free_boss_chest" && d <= 115 && d < bestDist) {
          bestDist = d;
          best = { uid: c.uid, kind: c.kind, slotIdx: -1, x: c.x, y: c.y, cost: 0, affordable: true, dist: d };
        } else if (c.kind === "multishop" && c.slots) {
          for (let si = 0; si < c.slots.length; si++) {
            const sl = c.slots[si];
            const sx = c.x + sl.offsetX;
            const sy = c.y;
            const sd = Math.hypot(h.x - sx, h.y - sy);
            if (sd <= 115 && sd < bestDist) {
              bestDist = sd;
              const cost = getInteractablePrice(c.baseCost);
              best = { uid: c.uid, kind: c.kind, slotIdx: si, x: sx, y: sy, cost, affordable: ext.souls >= cost, dist: sd };
            }
          }
        } else if (c.kind !== "free_boss_chest" && d <= 115 && d < bestDist) {
          bestDist = d;
          const base = c.kind === "chance_shrine" ? Math.round(c.baseCost * c.shrineCostMult) : c.baseCost;
          const cost = getInteractablePrice(base);
          best = { uid: c.uid, kind: c.kind, slotIdx: -1, x: c.x, y: c.y, cost, affordable: ext.souls >= cost, dist: d };
        }
      }
      return best;
    };
    ext.nearbyInteractable = scanNearbyForHunter(p1);
    if (ext.coop && ext.p2) {
      ext.p2NearbyInteractable = scanNearbyForHunter(ext.p2);
    }

    // 10. Sanctum Portal entry -> The Hollow Market (End-of-Level Shopkeeper; auto-revives downed partner in Co-op!)
    if (ext.portal && !ext.inShop && !ext.pendingChest) {
      const hs = getAliveHunters();
      let entered = false;
      for (let hi = 0; hi < hs.length; hi++) {
        if (Math.hypot(hs[hi].x - ext.portal.x, hs[hi].y - ext.portal.y) <= 46) { entered = true; break; }
      }
      if (entered) {
        if (ext.coop && ext.p2) {
          if (p1.downed) { p1.downed = false; p1.reviveProgress = 0; p1.hp = Math.max(1, Math.round(p1.maxHp * 0.4)); }
          if (ext.p2.downed) { ext.p2.downed = false; ext.p2.reviveProgress = 0; ext.p2.hp = Math.max(1, Math.round(ext.p2.maxHp * 0.4)); }
        }
        openHollowMarket();
      }
    }

    // 11. Wave 5 (135s) & Wave 8 (225s) Mini-Boss Spawns
    const mbSpec = STAGE_MINIBOSSES[stageDef.id] || STAGE_MINIBOSSES.forest;
    const spawnMB = (key, mbId, spawnTime) => {
      if (sim.gameTime >= spawnTime && !ext.miniBossesSpawned.has(key)) {
        ext.miniBossesSpawned.add(key);
        const mbDef = MINIBOSS_DEFS[mbId];
        if (!mbDef) return;
        const angle = extRng() * Math.PI * 2;
        const dist = 540;
        let mx = Math.max(80, Math.min(SIM_CONFIG.ARENA_WIDTH - 80, player.x + Math.cos(angle) * dist));
        let my = Math.max(80, Math.min(SIM_CONFIG.ARENA_HEIGHT - 80, player.y + Math.sin(angle) * dist));
        if (circleHitsWall(mx, my, mbDef.size, ext.walls)) {
          const open = findOpenSpot({
            x0: Math.max(100, player.x - 560), x1: Math.min(SIM_CONFIG.ARENA_WIDTH - 100, player.x + 560),
            y0: Math.max(100, player.y - 560), y1: Math.min(SIM_CONFIG.ARENA_HEIGHT - 100, player.y + 560),
            clearance: mbDef.size + 12, walls: ext.walls, avoid: [{ x: player.x, y: player.y, minDist: 340 }], rng: extRng,
          });
          if (open) { mx = open.x; my = open.y; }
        }
        const mbHpMult = ext.coop ? (hpMult * (1.65 / 1.55)) : hpMult;
        const mb = createEnemy(mx, my, mbDef, mbHpMult, dmgMult);
        sim.enemies.push(mb);
        emitExt({ type: "miniboss_spawn", id: mbDef.id, name: mbDef.name, x: mx, y: my, color: mbDef.color });
      }
    };
    spawnMB("w5", mbSpec.w5, 135);
    spawnMB("w8", mbSpec.w8, 225);
  }

  // --- XP & Soul Orb Condensation (extended: true only — prevents 500-orb lag while keeping 100% value) ---
  function condenseOrbArray(arr, cellSize = 180, minDist = 380) {
    const minD2 = minDist * minDist;
    const buckets = new Map();
    for (let i = arr.length - 1; i >= 0; i--) {
      const o = arr[i];
      if (o.harvested) continue;
      const dx = o.x - player.x;
      const dy = o.y - player.y;
      if (dx * dx + dy * dy < minD2) continue;
      const key = ((Math.floor(o.y / cellSize) & 0xFFFF) << 16) | (Math.floor(o.x / cellSize) & 0xFFFF);
      const leader = buckets.get(key);
      if (!leader) {
        buckets.set(key, o);
      } else {
        leader.value += o.value;
        leader.condensed = true;
        leader.life = Math.max(leader.life, o.life);
        if (leader.size !== undefined) {
          leader.size = Math.min(13, 4.5 + Math.log(leader.value + 1) * 1.7);
        }
        swapRemove(arr, i);
      }
    }
  }

  // --- RoR2 Interactable Opening Logic (Small/Large Chest, Tri-Pedestal Multishop, Shrine of Chance, Free Boss Vault) ---
  function openInteractable(c, slotIdx = -1) {
    if (!ext || !c || c.opened || ext.pendingChest || ext.inShop) return { ok: false, reason: "busy" };
    const shovelCnt = relicCount("gravedigger_shovel");
    const shovelMult = shovelCnt > 0 ? (1 + softLinear(shovelCnt, 0.4)) : 1;

    if (c.kind === "free_boss_chest") {
      c.opened = true;
      const prevSouls = ext.souls;
      const baseSouls = Math.round((c.bonusSouls || 16) * shovelMult);
      const soulsGained = baseSouls > 0 ? addSouls(baseSouls) : 0;
      let rolledRelic = null;
      if (c.fixedRelicId) {
        rolledRelic = RELIC_BY_ID[c.fixedRelicId] || null;
      } else {
        const pref = c.tier === "gilded" ? (extRng() < 0.72 ? "rare" : "common") : (extRng() < 0.25 ? "rare" : "common");
        rolledRelic = rollRelic(pref);
      }
      ext.pendingChest = {
        uid: c.uid, x: c.x, y: c.y, tier: c.tier, kind: c.kind,
        prevSouls, soulsGained, relic: rolledRelic, jackpot: false, jackpotWeapon: null,
        nextCount: rolledRelic ? (relicCount(rolledRelic.id) + 1) : 1,
      };
      emitExt({ type: "chest_open", x: c.x, y: c.y, tier: c.tier, soulsGained, relicId: rolledRelic?.id || null, jackpot: false });
      return { ok: true, kind: c.kind, relic: rolledRelic };
    }

    // Paid interactables: verify Souls!
    const baseCost = c.kind === "chance_shrine" ? Math.round(c.baseCost * c.shrineCostMult) : c.baseCost;
    const cost = getInteractablePrice(baseCost);
    if (ext.souls < cost) {
      emitExt({ type: "interact_deny", x: c.x, y: c.y, cost, kind: c.kind });
      return { ok: false, reason: "souls", cost };
    }
    ext.souls -= cost;

    if (c.kind === "multishop" && c.slots) {
      const idx = slotIdx >= 0 && slotIdx < c.slots.length ? slotIdx : 0;
      const chosen = c.slots[idx];
      c.opened = true;
      chosen.bought = true;
      const relic = RELIC_BY_ID[chosen.relicId] || rollRelic("common");
      const granted = relic ? grantRelic(relic.id) : null;
      addStylePoints(85, { reason: "multishop" });
      emitExt({
        type: "multishop_buy", x: c.x + chosen.offsetX, y: c.y, cx: c.x, cy: c.y,
        relicId: granted?.id || null, rarity: granted?.rarity || "common",
        count: granted ? relicCount(granted.id) : 1, cost,
        shatteredOffsets: c.slots.filter((_, i) => i !== idx).map((s) => s.offsetX),
      });
      return { ok: true, kind: "multishop", relic: granted, cost };
    }

    if (c.kind === "chance_shrine") {
      c.rollsMade++;
      c.shrineCostMult *= 1.4;
      const win = extRng() < 0.55;
      if (win) {
        c.usesLeft--;
        if (c.usesLeft <= 0) c.opened = true;
        // 10% rare Cursed relic, 28% Rare, 62% Common
        const roll = extRng();
        const pref = roll < 0.10 ? "cursed" : roll < 0.38 ? "rare" : "common";
        const relic = rollRelic(pref, { allowCursed: pref === "cursed" });
        const granted = relic ? grantRelic(relic.id) : null;
        addStylePoints(95, { reason: "shrine_win" });
        emitExt({
          type: "shrine_chance_win", x: c.x, y: c.y,
          relicId: granted?.id || null, rarity: granted?.rarity || "common",
          count: granted ? relicCount(granted.id) : 1, cost, usesLeft: c.usesLeft,
        });
        return { ok: true, kind: "chance_shrine", win: true, relic: granted, cost };
      } else {
        emitExt({ type: "shrine_chance_fail", x: c.x, y: c.y, cost });
        return { ok: true, kind: "chance_shrine", win: false, cost };
      }
    }

    // Paid Small Chest (78% Common / 22% Rare) or Large Reliquary Chest (100% Rare)
    c.opened = true;
    const prevSouls = ext.souls;
    const isLarge = c.kind === "large_chest";
    const isJackpot = !isLarge && extRng() < 0.14;
    const bonusBase = (shovelCnt > 0 ? Math.round(12 * softLinear(shovelCnt, 0.4)) : 0) + (isJackpot ? (22 + Math.floor(extRng() * 14)) : 0);
    const soulsGained = bonusBase > 0 ? addSouls(bonusBase) : 0;
    const prefRarity = isLarge ? "rare" : (extRng() < 0.22 ? "rare" : "common");
    const rolledRelic = rollRelic(prefRarity);
    let jackpotWeapon = null;
    if (isJackpot) {
      const upgradable = player.weapons.filter((w) => w.level < maxWeaponLv);
      if (upgradable.length) {
        const pick = upgradable[Math.floor(extRng() * upgradable.length)];
        jackpotWeapon = { id: pick.id, fromLevel: pick.level, toLevel: pick.level + 1 };
      }
    }
    ext.pendingChest = {
      uid: c.uid, x: c.x, y: c.y, tier: isLarge ? "gilded" : "standard", kind: c.kind,
      prevSouls, soulsGained, costPaid: cost, relic: rolledRelic, jackpot: isJackpot, jackpotWeapon,
      nextCount: rolledRelic ? (relicCount(rolledRelic.id) + 1) : 1,
    };
    emitExt({
      type: "chest_open", x: c.x, y: c.y, tier: isLarge ? "gilded" : "standard",
      soulsGained, costPaid: cost, relicId: rolledRelic?.id || null, jackpot: isJackpot,
    });
    return { ok: true, kind: c.kind, relic: rolledRelic, cost };
  }

  function interact(playerIdx = 0) {
    if (!ext || sim.state !== "playing" || ext.pendingChest || ext.inShop) {
      return { ok: false, reason: "inactive" };
    }
    const isP2 = ext.coop && playerIdx === 1;
    const h = isP2 ? ext.p2 : p1;
    if (!h || h.dead || h.downed) return { ok: false, reason: "downed" };
    const nb = isP2 ? ext.p2NearbyInteractable : ext.nearbyInteractable;
    if (!nb) return { ok: false, reason: "none" };
    const c = ext.chests.find((ch) => ch.uid === nb.uid && !ch.opened);
    if (!c) return { ok: false, reason: "missing" };
    return openInteractable(c, nb.slotIdx);
  }

  // --- Main fixed-step update ---
  function update(dt) {
    sim.gameTime += dt;
    if (ext) {
      ext.totalRunTime += dt;
      ext.procBudgetLeft = 18;
      ext.nightTier = getNightEscalation(ext.totalRunTime, diffDef.id === "nightmare");
    }

    const timeDiff = 1 + Math.floor(sim.gameTime / 60) * 0.3;
    const isNightmare = diffDef.id === "nightmare";
    // Rebalanced Hard (+25% HP / +30% DMG) & Nightmare (+55% HP / +65% DMG) multipliers strictly under extended: true!
    const extDiffHp = ext ? (isNightmare ? (1.55 / diffDef.hpMult) : (1.25 / diffDef.hpMult)) : 1;
    const extDiffDmg = ext ? (isNightmare ? (1.65 / diffDef.dmgMult) : (1.30 / diffDef.dmgMult)) : 1;
    const descentHp = ext ? (1 + ext.descentLevel * 0.38) * ext.nightTier.hpMult * extDiffHp : 1;
    const descentDmg = ext ? (1 + ext.descentLevel * 0.22) * ext.nightTier.dmgMult * extDiffDmg : 1;
    const coopHpBoost = (ext && ext.coop) ? 1.55 : 1;
    const hpMult = diffDef.hpMult * timeDiff * stageDef.enemyHpMult * descentHp * coopHpBoost;
    const dmgMult = diffDef.dmgMult * timeDiff * descentDmg;
    sim.enemyDmgMult = dmgMult;

    // Select wave
    let wave = stageWaves[stageWaves.length - 1];
    for (let i = 0; i < stageWaves.length; i++) {
      if (sim.gameTime >= stageWaves[i].from && sim.gameTime < stageWaves[i].to) {
        wave = stageWaves[i];
        break;
      }
    }
    sim.currentWave = wave;

    // 1. Player update
    const mv = getMoveVector();
    if (ext) {
      if (mv.x !== 0 || mv.y !== 0) {
        const ml = Math.hypot(mv.x, mv.y) || 1;
        ext.lastFacingX = mv.x / ml;
        ext.lastFacingY = mv.y / ml;
      }
      if (ext.dashCooldown > 0) ext.dashCooldown = Math.max(0, ext.dashCooldown - dt);
      if (ext.sustainHealIcd > 0) ext.sustainHealIcd = Math.max(0, ext.sustainHealIcd - dt);
      if (ext.bucklerTimer > 0) ext.bucklerTimer = Math.max(0, ext.bucklerTimer - dt);
      if (ext.shatterIcd > 0) ext.shatterIcd = Math.max(0, ext.shatterIcd - dt);
      if (ext.decoyIcd > 0) ext.decoyIcd = Math.max(0, ext.decoyIcd - dt);
      if (ext.prismIcd > 0) ext.prismIcd = Math.max(0, ext.prismIcd - dt);
      if (ext.wispIcd > 0) ext.wispIcd = Math.max(0, ext.wispIcd - dt);
      if (ext.mirrorCloakIcd > 0) ext.mirrorCloakIcd = Math.max(0, ext.mirrorCloakIcd - dt);
      if (ext.emberIcd > 0) ext.emberIcd = Math.max(0, ext.emberIcd - dt);
      if (ext.whipMomentumTimer > 0) ext.whipMomentumTimer = Math.max(0, ext.whipMomentumTimer - dt);
      if (ext.wallBaitIcd > 0) ext.wallBaitIcd = Math.max(0, ext.wallBaitIcd - dt);
      if (ext.styleDropFlash > 0) ext.styleDropFlash = Math.max(0, ext.styleDropFlash - dt);
      if (ext.alchemistTimer > 0) {
        ext.alchemistTimer -= dt;
        if (ext.alchemistTimer <= 0) { ext.alchemistTimer = 0; ext.alchemistStacks = 0; }
      }
      // Gale Sigil Charm: moving charges momentum up to 1.0 over 2.5s; decays when still
      if ((mv.x !== 0 || mv.y !== 0) || ext.dashTimer > 0) {
        ext.momentumCharge = Math.min(1, ext.momentumCharge + dt / 2.5);
      } else {
        ext.momentumCharge = Math.max(0, ext.momentumCharge - dt / 1.5);
      }
      // Gargoyle Heart: standing still 1.0s grants stone runes (+4 Armor, +22% Area)
      if (mv.x === 0 && mv.y === 0 && ext.dashTimer <= 0) {
        ext.stillTimer += dt;
      } else {
        ext.stillTimer = 0;
      }
      ext.gargoyleActive = hasRelic("gargoyle_heart") && ext.stillTimer >= 1.0;

      // Bloodied Metronome: crisp 4.0s pulse beat
      if (hasRelic("bloodied_metronome")) {
        const prevPhase = ext.metronomePhase;
        ext.metronomePhase = (ext.metronomePhase + dt) % 4.0;
        if (ext.metronomePhase < prevPhase) {
          emitExt({ type: "metronome_beat", x: player.x, y: player.y });
        }
      }

      if (ext.buffs.blood > 0) ext.buffs.blood = Math.max(0, ext.buffs.blood - dt);
      if (ext.buffs.sanctuary > 0) ext.buffs.sanctuary = Math.max(0, ext.buffs.sanctuary - dt);
      if (ext.buffs.storm > 0) ext.buffs.storm = Math.max(0, ext.buffs.storm - dt);

      // DMC Style Meter decay & recent weapon variety expiry
      for (const [wid, rem] of ext.recentWeapons) {
        if (rem - dt <= 0) ext.recentWeapons.delete(wid);
        else ext.recentWeapons.set(wid, rem - dt);
      }
      if (ext.styleGraceTimer > 0) {
        ext.styleGraceTimer = Math.max(0, ext.styleGraceTimer - dt);
      } else if (ext.stylePoints > 0) {
        const decayRate = STYLE_RANKS[ext.styleRankIdx]?.decay || 18;
        ext.stylePoints = Math.max(0, ext.stylePoints - decayRate * dt);
        ext.styleRankIdx = getStyleRankIndex(ext.stylePoints);
      }
    }
    let chronoSlow = 1;
    if (ext && ext.bossEffects.length) {
      for (let i = 0; i < ext.bossEffects.length; i++) {
        const bf = ext.bossEffects[i];
        if (bf.kind === "chrono_zone" && Math.hypot(player.x - bf.x, player.y - bf.y) < bf.radius) {
          chronoSlow = 0.5; // -50% speed inside Temporal Fracture Zone
          break;
        }
      }
    }
    if (ext && ext.enemyPools.length && chronoSlow === 1) {
      for (let i = 0; i < ext.enemyPools.length; i++) {
        const ep = ext.enemyPools[i];
        if (ep.kind === "frost_void" && Math.hypot(player.x - ep.x, player.y - ep.y) < ep.radius) {
          chronoSlow = 0.68;
          break;
        }
      }
    }
    const prevPx = player.x, prevPy = player.y;
    const speed = SIM_CONFIG.PLAYER_SPEED * getSpeedMult() * stageDef.playerSpeedMult * chronoSlow;
    if (!(ext && ext.coop && player.downed)) {
      if (ext && ext.dashTimer > 0) {
        ext.dashTimer = Math.max(0, ext.dashTimer - dt);
        player.x += ext.dashDirX * ext.dashSpeed * dt;
        player.y += ext.dashDirY * ext.dashSpeed * dt;
        // Rift Treads Charm: leave blazing spectral wake along dash path!
        const riftCnt = player.passives.rift_treads?.count || 0;
        if (riftCnt > 0 && ext.dashWakes.length < 18) {
          const lastW = ext.dashWakes[ext.dashWakes.length - 1];
          if (!lastW || Math.hypot(lastW.x - player.x, lastW.y - player.y) > 26) {
            ext.dashWakes.push({
              uid: nextUid++, x: player.x, y: player.y, radius: 34,
              damage: (14 + riftCnt * 7) * getDamageMult(),
              life: 2.2, maxLife: 2.2, tickAccum: 0.2,
            });
          }
        }
      } else {
        player.x += mv.x * speed * dt;
        player.y += mv.y * speed * dt;
      }
      if (ext && ext.walls.length) {
        resolveCircleWalls(player, player.size * 0.85, ext.walls);
        ext.nearWall = isNearAnyWall(player.x, player.y, 95, ext.walls);
      }
      const r = player.size;
      if (player.x < r) player.x = r;
      else if (player.x > SIM_CONFIG.ARENA_WIDTH - r) player.x = SIM_CONFIG.ARENA_WIDTH - r;
      if (player.y < r) player.y = r;
      else if (player.y > SIM_CONFIG.ARENA_HEIGHT - r) player.y = SIM_CONFIG.ARENA_HEIGHT - r;
      if (ext && dt > 0.001) {
        const ivx = (player.x - prevPx) / dt;
        const ivy = (player.y - prevPy) / dt;
        ext.playerVelX = ext.playerVelX * 0.65 + ivx * 0.35;
        ext.playerVelY = ext.playerVelY * 0.65 + ivy * 0.35;
      }

      for (let i = 0; i < player.weapons.length; i++) updateWeapon(player.weapons[i], dt);

      if (player.invincible) {
        player.invincibleTimer -= dt;
        if (player.invincibleTimer <= 0) player.invincible = false;
      }

      const regen = passiveSum("hpRegen");
      if (regen) healPlayer(regen * dt, "regen");
    }

    // 1b. Co-op Hunter II full simulation pass + Stand-to-Revive (strictly extended && coop!)
    if (ext && ext.coop && ext.p2) {
      const p2 = ext.p2;
      if (!p2.downed && !p2.dead) {
        withActiveHunter(p2, () => {
          const mv2 = ext.p2Input?.moveVec || { x: 0, y: 0 };
          const ml2 = Math.hypot(mv2.x, mv2.y);
          const mx2 = ml2 > 1 ? mv2.x / ml2 : mv2.x;
          const my2 = ml2 > 1 ? mv2.y / ml2 : mv2.y;
          if (ml2 > 0.05) {
            ext.lastFacingX = mx2 / (ml2 > 1 ? 1 : ml2);
            ext.lastFacingY = my2 / (ml2 > 1 ? 1 : ml2);
          }
          if (ext.dashCooldown > 0) ext.dashCooldown = Math.max(0, ext.dashCooldown - dt);
          if (ext.bucklerTimer > 0) ext.bucklerTimer = Math.max(0, ext.bucklerTimer - dt);
          if (ext.sustainHealIcd > 0) ext.sustainHealIcd = Math.max(0, ext.sustainHealIcd - dt);
          if (ext.whipMomentumTimer > 0) ext.whipMomentumTimer = Math.max(0, ext.whipMomentumTimer - dt);
          if ((mx2 !== 0 || my2 !== 0) || ext.dashTimer > 0) ext.momentumCharge = Math.min(1, ext.momentumCharge + dt / 2.5);
          else ext.momentumCharge = Math.max(0, ext.momentumCharge - dt / 1.5);
          if (mx2 === 0 && my2 === 0 && ext.dashTimer <= 0) ext.stillTimer += dt;
          else ext.stillTimer = 0;
          ext.gargoyleActive = hasRelic("gargoyle_heart") && ext.stillTimer >= 1.0;

          let slow2 = 1;
          for (let i = 0; i < ext.bossEffects.length; i++) {
            const bf = ext.bossEffects[i];
            if (bf.kind === "chrono_zone" && Math.hypot(player.x - bf.x, player.y - bf.y) < bf.radius) { slow2 = 0.5; break; }
          }
          if (slow2 === 1) {
            for (let i = 0; i < ext.enemyPools.length; i++) {
              const ep = ext.enemyPools[i];
              if (ep.kind === "frost_void" && Math.hypot(player.x - ep.x, player.y - ep.y) < ep.radius) { slow2 = 0.68; break; }
            }
          }
          const prev2X = player.x, prev2Y = player.y;
          const spd2 = SIM_CONFIG.PLAYER_SPEED * getSpeedMult() * stageDef.playerSpeedMult * slow2;
          if (ext.dashTimer > 0) {
            ext.dashTimer = Math.max(0, ext.dashTimer - dt);
            player.x += ext.dashDirX * ext.dashSpeed * dt;
            player.y += ext.dashDirY * ext.dashSpeed * dt;
          } else {
            player.x += mx2 * spd2 * dt;
            player.y += my2 * spd2 * dt;
          }
          if (ext.walls.length) {
            resolveCircleWalls(player, player.size * 0.85, ext.walls);
            ext.nearWall = isNearAnyWall(player.x, player.y, 95, ext.walls);
          }
          const r2 = player.size;
          if (player.x < r2) player.x = r2; else if (player.x > SIM_CONFIG.ARENA_WIDTH - r2) player.x = SIM_CONFIG.ARENA_WIDTH - r2;
          if (player.y < r2) player.y = r2; else if (player.y > SIM_CONFIG.ARENA_HEIGHT - r2) player.y = SIM_CONFIG.ARENA_HEIGHT - r2;
          if (dt > 0.001) {
            ext.playerVelX = ext.playerVelX * 0.65 + ((player.x - prev2X) / dt) * 0.35;
            ext.playerVelY = ext.playerVelY * 0.65 + ((player.y - prev2Y) / dt) * 0.35;
          }
          for (let i = 0; i < player.weapons.length; i++) updateWeapon(player.weapons[i], dt);
          if (player.invincible) {
            player.invincibleTimer -= dt;
            if (player.invincibleTimer <= 0) player.invincible = false;
          }
          const reg2 = passiveSum("hpRegen");
          if (reg2) healPlayer(reg2 * dt, "regen");
        });
      }

      // Stand-to-Revive (3.0s inside 72px circle around Fallen Spirit!)
      const checkRevive = (downedH, aliveH) => {
        if (!downedH.downed || downedH.dead || aliveH.downed || aliveH.dead) return;
        const dist = Math.hypot(aliveH.x - downedH.x, aliveH.y - downedH.y);
        if (dist <= 72) {
          downedH.reviveProgress = Math.min(1, (downedH.reviveProgress || 0) + dt / 3.0);
          if (downedH.reviveProgress >= 1) {
            downedH.downed = false;
            downedH.reviveProgress = 0;
            downedH.hp = Math.max(1, Math.round(downedH.maxHp * 0.4));
            downedH.invincible = true;
            downedH.invincibleTimer = 2.0;
            // Protective knockback wave clearing nearby non-boss mobs + Heroic Revive Surge (+30% DMG & Speed for 2.5s!)
            ext.reviveFuryTimer = Math.max(ext.reviveFuryTimer || 0, 2.5);
            for (let ei = 0; ei < sim.enemies.length; ei++) {
              const en = sim.enemies[ei];
              if (en.boss) continue;
              const edx = en.x - downedH.x, edy = en.y - downedH.y;
              const ed = Math.hypot(edx, edy);
              if (ed > 0.5 && ed < 160) {
                en.x = Math.max(24, Math.min(SIM_CONFIG.ARENA_WIDTH - 24, en.x + (edx / ed) * 110));
                en.y = Math.max(24, Math.min(SIM_CONFIG.ARENA_HEIGHT - 24, en.y + (edy / ed) * 110));
              }
            }
            emitExt({ type: "hunter_revived", playerIdx: downedH === ext.p2 ? 1 : 0, x: downedH.x, y: downedH.y });
          }
        } else if (downedH.reviveProgress > 0) {
          downedH.reviveProgress = Math.max(0, downedH.reviveProgress - dt * 0.22);
        }
      };
      checkRevive(p1, p2);
      checkRevive(p2, p1);

      // Co-op Twin-Lantern Resonance: within 260px grants +12% Cooldown Haste & +15% Style Gain!
      const wasRes = ext.resonanceActive;
      ext.resonanceActive = !p1.downed && !p2.downed && !p1.dead && !p2.dead && (Math.hypot(p1.x - p2.x, p1.y - p2.y) <= 260);
      if (ext.resonanceActive && !wasRes) {
        emitExt({ type: "resonance_start", x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 });
      }
    }
    if (ext && ext.reviveFuryTimer > 0) {
      ext.reviveFuryTimer = Math.max(0, ext.reviveFuryTimer - dt);
    }

    // 1c. Dynamic Mid-Run World Events (Blood Moon Eclipse, Gilded Mimic Hunt, Obelisk Siege)
    if (ext && sim.state === "playing") {
      updateWorldEvents(dt);
    }

    // 2. Death gate (matches original 1-frame delay quirk)
    if (player.dead) {
      sim.state = "gameover";
      return;
    }

    // 2b. Stage modifier cold tick (tundra: drains 1 HP / 10s, clamped at 1 HP)
    if (stageDef.coldTickInterval > 0) {
      sim.coldTickAccum += dt;
      while (sim.coldTickAccum >= stageDef.coldTickInterval) {
        sim.coldTickAccum -= stageDef.coldTickInterval;
        const coldDmg = stageDef.coldTickDamage || 1;
        const nextHp = Math.max(1, player.hp - coldDmg);
        if (nextHp < player.hp) {
          player.hp = nextHp;
          sim.coldTickCount++;
        }
      }
    }

    // 3. Spatial hash rebuild
    spatial.insertAll(sim.enemies);

    // 4. Enemies
    for (let i = sim.enemies.length - 1; i >= 0; i--) {
      const e = sim.enemies[i];
      updateEnemy(e, dt);

      const aliveH = getAliveHunters();
      let minHunterD = Infinity;
      for (let hi = 0; hi < aliveH.length; hi++) {
        const h = aliveH[hi];
        const dx = e.x - h.x;
        const dy = e.y - h.y;
        const d = Math.hypot(dx, dy);
        if (d < minHunterD) minHunterD = d;
        if (d < e.size + h.size) {
          withActiveHunter(h, () => {
            if (ext && ext.dashTimer > 0) {
              const hDef = getHunterDef(h);
              if (hDef && hDef.dashKind === "bull_rush" && !e.isObelisk) {
                // Blood Knight Iron Bull-Rush: slam foes violently into cover walls for bonus Wall-Slam DMG!
                if (e.procIcd <= 0) {
                  e.procIcd = 0.24;
                  const slamDmg = 38 * getDamageMult();
                  const nx = ext.dashDirX, ny = ext.dashDirY;
                  const kb = e.boss ? 16 : e.miniboss ? 42 : 120;
                  const dx2 = Math.max(24, Math.min(SIM_CONFIG.ARENA_WIDTH - 24, e.x + nx * kb));
                  const dy2 = Math.max(24, Math.min(SIM_CONFIG.ARENA_HEIGHT - 24, e.y + ny * kb));
                  const hitW = circleHitsWall(dx2, dy2, e.size + 4, ext.walls) || dx2 <= 26 || dx2 >= SIM_CONFIG.ARENA_WIDTH - 26 || dy2 <= 26 || dy2 >= SIM_CONFIG.ARENA_HEIGHT - 26;
                  damageEnemy(e, hitW ? slamDmg * 1.5 : slamDmg, null, hitW);
                  if (hitW) {
                    if (!e.boss) e.stunTimer = Math.max(e.stunTimer || 0, 0.9);
                    emitExt({ type: "wall_slam", x: e.x, y: e.y, evolved: true });
                  } else {
                    e.x = dx2; e.y = dy2;
                  }
                }
              } else {
                triggerPerfectDodge(e.x, e.y);
              }
            } else if (!player.invincible && !e.isMimic && !e.isObelisk) {
              damagePlayer(e.damage);
            }
          });
        }
      }

      if (e.hp <= 0) {
        sim.kills++;
        if (ext) {
          ext.enemyKillsById[e.id] = (ext.enemyKillsById[e.id] || 0) + 1;
          // Handle World Event kills: Gilded Mimic drops FREE Rare Gilded Chest + 75 Souls!
          if (e.isMimic) {
            spawnChestAt(e.x, e.y, { kind: "large_chest", tier: "gilded", baseCost: 0, bonusSouls: 75, alwaysVisible: true });
            spawnSoulBurst(e.x, e.y, 75, 10);
            if (ext.worldEvent?.kind === "gilded_mimic") ext.worldEvent = null;
            emitExt({ type: "world_event_complete", kind: "gilded_mimic", x: e.x, y: e.y });
          } else if (e.isObelisk) {
            emitExt({ type: "obelisk_break", x: e.x, y: e.y });
            const remaining = sim.enemies.filter((o) => o !== e && o.isObelisk && o.hp > 0).length;
            if (remaining === 0 && ext.worldEvent?.kind === "obelisk_siege") {
              ext.worldEvent = null;
              for (const hh of getAliveHunters()) {
                withActiveHunter(hh, () => healPlayer(hh.maxHp * 0.4, "altar"));
              }
              for (let k = 0; k < 14; k++) {
                const a = (k / 14) * Math.PI * 2;
                sim.expOrbs.push({ uid: nextUid++, x: e.x + Math.cos(a) * 52, y: e.y + Math.sin(a) * 52, value: 24, life: 45, magnetSpeed: 0 });
              }
              emitExt({ type: "world_event_complete", kind: "obelisk_siege", x: e.x, y: e.y });
            }
          }
          // DMC Style Score on kill + lightweight kill FX event!
          const styleBase = e.boss ? 400 : e.miniboss ? 180 : (e.id === "golem" || e.id === "bomber" || e.id === "illusionist" ? 35 : 14);
          addStylePoints(styleBase, { reason: e.boss ? "boss_kill" : "kill" });
          emitExt({
            type: "enemy_kill", x: e.x, y: e.y,
            elite: e.champion || e.miniboss || e.id === "golem" || e.id === "bomber" || e.id === "illusionist",
            boss: Boolean(e.boss),
          });

          // Sanguine Chains Lv.5: corpse detonation on all linked peers!
          if (ext.chainLinks.length) {
            for (let ci = 0; ci < ext.chainLinks.length; ci++) {
              const link = ext.chainLinks[ci];
              if (link.evolved && link.enemies.includes(e)) {
                for (let m = 0; m < link.enemies.length; m++) {
                  const peer = link.enemies[m];
                  if (peer !== e && peer.hp > 0) {
                    const blastCands = spatial.queryRect(peer.x, peer.y, 75);
                    for (let b = 0; b < blastCands.length; b++) {
                      if (Math.hypot(blastCands[b].x - peer.x, blastCands[b].y - peer.y) <= 75) {
                        damageEnemy(blastCands[b], 34 * getDamageMult(), "chains", false, true, true);
                      }
                    }
                    emitExt({ type: "shatter_burst", x: peer.x, y: peer.y, radius: 75 });
                  }
                }
                break;
              }
            }
          }

          // Plague Lantern: Blighted enemy death pops into a fresh spreading Blight cloud (+ Lv.5 toxic blast!)
          if (e.blightTimer > 0) {
            if (ext.plagueClouds.length < 18) {
              ext.plagueClouds.push({
                uid: nextUid++, x: e.x, y: e.y, radius: 56 * getAreaMult(),
                damage: Math.max(8, e.blightDmg), life: 2.8, maxLife: 2.8,
                tickAccum: 0.25, evolved: Boolean(e.blightEvolved), weaponId: "plague",
              });
            }
            if (e.blightEvolved) {
              const blastCands = spatial.queryRect(e.x, e.y, 68);
              for (let b = 0; b < blastCands.length; b++) {
                const o = blastCands[b];
                if (o !== e && Math.hypot(o.x - e.x, o.y - e.y) <= 68) {
                  damageEnemy(o, 26 * getDamageMult(), "plague", false, true, false);
                  o.blightTimer = Math.max(o.blightTimer || 0, 2.8);
                  o.blightDmg = Math.max(o.blightDmg || 0, e.blightDmg);
                  o.blightEvolved = true;
                }
              }
            }
            emitExt({ type: "plague_shatter", x: e.x, y: e.y, radius: 56, evolved: Boolean(e.blightEvolved) });
          }

          // Rimequake Boots (Frostwalker): slain chilled enemy shatters into 4 piercing ice splinters!
          if (e.chilledByFrost && e.slowTimer > 0) {
            const splDmg = (e.frostEvolved ? 26 : 18) * getDamageMult();
            const baseA = extRng() * Math.PI * 2;
            for (let s = 0; s < 4; s++) {
              const sa = baseA + (s / 4) * Math.PI * 2;
              const spd = 480;
              pushExtProj(sim.projectiles, {
                uid: nextUid++, x: e.x, y: e.y, startX: e.x, startY: e.y,
                angle: sa, def: ALL_WEAPON_BY_ID.frostwalker, damage: splDmg, level: e.frostEvolved ? 5 : 1,
                size: 8, speed: spd, piercing: true, homing: false, arc: false, boomerang: false,
                explode: false, explodeRadius: 0, vx: Math.cos(sa) * spd, vy: Math.sin(sa) * spd,
                life: 0.75, hitEnemies: new Set([e]), shouldRemove: false, travelDist: 0, maxDist: 280,
                id: "frost_splinter", isDuplicate: true,
              }, MAX_EXT_PLAYER_PROJ);
            }
            emitExt({ type: "frost_shatter", x: e.x, y: e.y, evolved: Boolean(e.frostEvolved) });
          }

          // Wisp Lantern (Will-o'-the-Wisp): slain foes erupt in spectral flame blast (chainDepth < 3)
          const wispLanCnt = relicCount("wisp_lantern");
          const deathDepth = e.deathChainDepth || 0;
          if (wispLanCnt > 0 && deathDepth < 3 && ext.procBudgetLeft > 0) {
            ext.procBudgetLeft--;
            const wr = 76 * sqrtScale(wispLanCnt, 0.24);
            const wr2 = wr * wr;
            const wdmg = 26 * getDamageMult() * (1.15 + 0.45 * (wispLanCnt - 1)) * getProcDmgMult();
            const cands = spatial.queryRect(e.x, e.y, wr);
            for (let b = 0; b < cands.length; b++) {
              const o = cands[b];
              if (o === e || o.hp <= 0) continue;
              const bdx = o.x - e.x, bdy = o.y - e.y;
              if (bdx * bdx + bdy * bdy <= wr2) {
                damageEnemy(o, wdmg, null, false, true, false, deathDepth + 1);
              }
            }
            emitExt({ type: "wisp_lantern_blast", x: e.x, y: e.y, radius: wr });
          }

          // Cinder Wake (Overkill Charm): 22%/stack of excess killing-blow damage erupts in 75px blast
          const okCnt = player.passives.overkill?.count || 0;
          if (okCnt > 0 && e.lastExcessDmg > 2 && deathDepth < 3 && ext.procBudgetLeft > 0) {
            ext.procBudgetLeft--;
            const okDmg = e.lastExcessDmg * 0.22 * okCnt;
            const okR = 75;
            const okR2 = okR * okR;
            const cands = spatial.queryRect(e.x, e.y, okR);
            for (let b = 0; b < cands.length; b++) {
              const o = cands[b];
              if (o === e || o.hp <= 0) continue;
              const bdx = o.x - e.x, bdy = o.y - e.y;
              if (bdx * bdx + bdy * bdy <= okR2) {
                damageEnemy(o, okDmg, null, false, true, false, deathDepth + 1);
              }
            }
            emitExt({ type: "shatter_burst", x: e.x, y: e.y, radius: okR });
          }

          // Vampire Fang: stacked kill threshold & heal scaling
          const vfCnt = relicCount("vampire_fang");
          if (vfCnt > 0) {
            ext.vampireKills++;
            const req = Math.max(4, Math.round(14 / (1 + 0.3 * (vfCnt - 1))));
            if (ext.vampireKills >= req) {
              ext.vampireKills = 0;
              healPlayer(4 + (vfCnt - 1) * 2, "vampire_fang");
            }
          }
          // Crown of the Ash Sovereign (Boss Mythic): hyperbolic raise chance & stacked max wisps
          const acCnt = relicCount("ash_crown");
          if (acCnt > 0 && ext.wisps.length < (4 + (acCnt - 1) * 2) && ext.wispIcd <= 0 && extRng() < hyperbolic(acCnt, 0.16)) {
            ext.wispIcd = 0.5;
            ext.wisps.push({
              uid: nextUid++, x: e.x, y: e.y, life: 4.5, maxLife: 4.5, damage: (42 + (acCnt - 1) * 18) * getDamageMult(),
            });
          }

          // Dual-Sink Economy Souls & FREE Boss Vault / Gilded Chest drops
          if (e.boss) {
            ext.bossesSlain++;
            const bossSouls = 70 + Math.floor(extRng() * 21);
            spawnSoulBurst(e.x, e.y, bossSouls, 10);
            const mythicId = BOSS_MYTHIC_BY_BOSS[e.id] || "pale_scythe";
            spawnChestAt(e.x, e.y, {
              kind: "free_boss_chest",
              tier: "mythic",
              baseCost: 0,
              fixedRelicId: mythicId,
              bonusSouls: 20,
              alwaysVisible: true,
            });
            // Open swirling golden-crimson Sanctum Portal nearby!
            const pSpot = findOpenSpot({
              x0: Math.max(180, e.x - 240), x1: Math.min(SIM_CONFIG.ARENA_WIDTH - 180, e.x + 240),
              y0: Math.max(180, e.y - 240), y1: Math.min(SIM_CONFIG.ARENA_HEIGHT - 180, e.y + 240),
              clearance: 56, walls: ext.walls, avoid: [{ x: e.x, y: e.y, minDist: 95 }], rng: extRng,
            }) || { x: Math.max(160, Math.min(SIM_CONFIG.ARENA_WIDTH - 160, e.x + 110)), y: e.y };
            ext.portal = { x: pSpot.x, y: pSpot.y, radius: 44, openedAt: sim.gameTime };
            emitExt({ type: "boss_kill", bossId: e.id, x: e.x, y: e.y, portalX: pSpot.x, portalY: pSpot.y });
          } else if (e.miniboss) {
            const mbSouls = (e.type.soulsMin || 35) + Math.floor(extRng() * ((e.type.soulsMax || 45) - (e.type.soulsMin || 35) + 1));
            spawnSoulBurst(e.x, e.y, mbSouls, 7);
            spawnChestAt(e.x, e.y, {
              kind: "free_boss_chest",
              tier: "gilded",
              baseCost: 0,
              bonusSouls: 15,
              alwaysVisible: true,
            });
            ext.miniBossesSlain = (ext.miniBossesSlain || 0) + 1;
            emitExt({ type: "miniboss_kill", id: e.id, name: e.type.name, x: e.x, y: e.y });
          } else if (e.champion || e.id === "golem" || e.id === "bomber" || e.id === "illusionist") {
            spawnSoulBurst(e.x, e.y, 4 + Math.floor(extRng() * 3), 2);
          } else if (extRng() < 0.11) {
            spawnSoulBurst(e.x, e.y, 1 + (extRng() < 0.4 ? 1 : 0), 1);
          }

          if (e.bomber && e.fuseArmed && e.fuseTimer >= (e.type.fuseTime || 1.4)) {
            emitExt({ type: "bomber_blast", x: e.x, y: e.y, radius: e.type.blastRadius || SIM_CONFIG.BOMBER_DEFAULT_RADIUS });
          }
        }
        sim.expOrbs.push({
          uid: nextUid++,
          x: e.x,
          y: e.y,
          value: e.expValue,
          size: 4 + Math.log(e.expValue + 1) * 1.5,
          shouldRemove: false,
          magnetSpeed: 0,
          life: SIM_CONFIG.EXP_ORB_LIFETIME,
        });
        // Volatile Rusher: on death or proximity contact, primes crisp 0.55s amber blast ring (78px)!
        if (ext && e.rusher) {
          ext.bossHazards.push({
            uid: nextUid++, x: e.x, y: e.y,
            radius: e.type.blastRadius || 78,
            fuse: e.type.fuseTime || 0.55, maxFuse: e.type.fuseTime || 0.55,
            damage: (e.type.blastDamage || 30) * (sim.enemyDmgMult || 1),
            color: "#FF9F1C", kind: "rusher_blast",
          });
        }
        if (e.splitter && e.type.splitInto) {
          const childDef = ENEMY_DEFS[e.type.splitInto];
          if (childDef) {
            const n = e.type.splitCount || 2;
            for (let k = 0; k < n; k++) {
              const a = (k / n) * Math.PI * 2;
              sim.enemies.push(createEnemy(e.x + crCos(a) * 14, e.y + crSin(a) * 14, childDef, hpMult, dmgMult));
            }
          }
        }
        sim.enemies.splice(i, 1);
        continue;
      }

      if (minHunterD > SIM_CONFIG.DESPAWN_RADIUS && !e.boss && !e.miniboss && !e.isObelisk && !e.isMimic) {
        sim.enemies.splice(i, 1);
      }
    }

    // 5. Projectiles
    for (let i = sim.projectiles.length - 1; i >= 0; i--) {
      const p = sim.projectiles[i];
      if (p.homing && p.hitEnemies.size === 0) {
        const target = ext ? findPreferredTarget(p.x, p.y, 9999) : spatial.findNearest(p.x, p.y, 9999);
        if (target) {
          const ta = crAtan2(target.y - p.y, target.x - p.x);
          let diff = ta - p.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          p.angle += diff * Math.min(1, 6 * dt);
          p.vx = crCos(p.angle) * p.speed;
          p.vy = crSin(p.angle) * p.speed;
        }
      }
      if (ext && p.accel && p.maxSpeed && p.speed < p.maxSpeed) {
        p.speed = Math.min(p.maxSpeed, p.speed + p.accel * dt);
        p.vx = Math.cos(p.angle) * p.speed;
        p.vy = Math.sin(p.angle) * p.speed;
      }
      if (p.arc) p.vy += 420 * dt;
      if (p.boomerang) {
        const d = Math.hypot(p.x - p.startX, p.y - p.startY);
        if (d > p.maxDist * 0.5) {
          if (ext && p.returnClearsHits && !p.hasTurned) {
            p.hasTurned = true;
            p.hitEnemies.clear();
            p.speed *= 1.25;
          }
          const ra = crAtan2(player.y - p.y, player.x - p.x);
          p.vx = crCos(ra) * p.speed;
          p.vy = crSin(ra) * p.speed;
        } else if (ext && p.curveSpin) {
          p.angle += p.curveSpin * dt;
          p.vx = Math.cos(p.angle) * p.speed;
          p.vy = Math.sin(p.angle) * p.speed;
        }
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.travelDist += Math.hypot(p.vx, p.vy) * dt;
      p.life -= dt;
      // Extended wall interactions: Crossbow, Sawblade & Dice ricochet off walls; aerial/ethereal pass over
      if (ext && ext.walls.length && !p.boomerang && p.id !== "soul_spark" && p.id !== "mirror_lance" && p.id !== "atg_missile" && p.id !== "tome" && p.id !== "bone_needle" && p.id !== "glaive" && p.id !== "epidemic" && p.id !== "aegis_bolt" && p.id !== "frost_splinter" && p.id !== "rocket_bomblet") {
        const wHit = circleHitsWall(p.x, p.y, p.size * 0.65, ext.walls);
        if (wHit) {
          if ((p.id === "crossbow" || p.id === "sawblade" || p.id === "dice") && p.bouncesLeft > 0) {
            p.bouncesLeft--;
            const dot = p.vx * wHit.nx + p.vy * wHit.ny;
            p.vx -= 2 * dot * wHit.nx;
            p.vy -= 2 * dot * wHit.ny;
            p.angle = Math.atan2(p.vy, p.vx);
            p.x += wHit.nx * (p.size + 4);
            p.y += wHit.ny * (p.size + 4);
            p.hitEnemies.clear();
            emitExt({ type: "wall_ricochet", x: p.x, y: p.y, angle: p.angle, evolved: p.level >= maxWeaponLv });
            // Rusted Chakram Lv.10 (Bloodmill Gyre): each wall bounce splits off a fast mini-saw!
            if (p.id === "sawblade" && p.level >= maxWeaponLv && !p.isMiniSaw) {
              const splitAng = p.angle + (extRng() < 0.5 ? 0.36 : -0.36);
              const mSpd = p.speed * 1.18;
              pushExtProj(sim.projectiles, {
                uid: nextUid++, x: p.x, y: p.y, startX: p.x, startY: p.y,
                angle: splitAng, def: p.def, damage: p.damage * 0.65, level: p.level,
                size: 9, speed: mSpd, piercing: true, homing: false, arc: false, boomerang: false,
                explode: false, explodeRadius: 0, vx: Math.cos(splitAng) * mSpd, vy: Math.sin(splitAng) * mSpd,
                life: 1.4, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: 420,
                id: "sawblade", bouncesLeft: 1, isMiniSaw: true, isDuplicate: true,
              }, MAX_EXT_PLAYER_PROJ);
            }
          } else {
            onProjectileEnd(p);
            emitExt({ type: "wall_hit", x: p.x, y: p.y, weaponId: p.id });
            p.shouldRemove = true;
          }
        }
      }
      // Phantom Mirrors: duplicate any passing player projectile within 36px (0.5s ICD per mirror)
      if (ext && ext.mirrors.length && !p.isDuplicate && !p.shouldRemove) {
        for (let mi = 0; mi < ext.mirrors.length; mi++) {
          const mir = ext.mirrors[mi];
          const mdx = p.x - mir.x, mdy = p.y - mir.y;
          if (mir.dupIcd <= 0 && mdx * mdx + mdy * mdy <= 1296) {
            mir.dupIcd = 0.5;
            const dupAng = p.angle + (extRng() < 0.5 ? 0.14 : -0.14);
            pushExtProj(sim.projectiles, {
              ...p,
              uid: nextUid++,
              x: mir.x,
              y: mir.y,
              angle: dupAng,
              vx: Math.cos(dupAng) * p.speed,
              vy: Math.sin(dupAng) * p.speed,
              hitEnemies: new Set(),
              isDuplicate: true,
              travelDist: 0,
            }, MAX_EXT_PLAYER_PROJ);
            emitExt({ type: "mirror_dup", x: mir.x, y: mir.y });
            break;
          }
        }
      }
      if (p.travelDist > p.maxDist || p.life <= 0) {
        onProjectileEnd(p);
        p.shouldRemove = true;
      }
      if (p.boomerang) {
        const bdx = p.x - player.x, bdy = p.y - player.y;
        if (bdx * bdx + bdy * bdy < 576 && p.travelDist > 60) {
          onProjectileEnd(p);
          p.shouldRemove = true;
        }
      }
      if (p.shouldRemove) {
        if (ext) swapRemove(sim.projectiles, i);
        else sim.projectiles.splice(i, 1);
        continue;
      }

      const range = p.size + 32;
      const cands = spatial.queryRect(p.x, p.y, range);
      for (let j = 0; j < cands.length; j++) {
        const enemy = cands[j];
        if (p.hitEnemies.has(enemy)) continue;
        const hdx = p.x - enemy.x, hdy = p.y - enemy.y;
        const hitR = enemy.size + p.size;
        if (ext ? (hdx * hdx + hdy * hdy < hitR * hitR) : (Math.hypot(hdx, hdy) < hitR)) {
          let dmg = p.damage;
          let chance = getCritChance() + (p.def?.evolveBonusCrit && p.level >= maxWeaponLv ? p.def.evolveBonusCrit : 0);
          if (ext && p.id === "dice") chance += (ext.diceCritBonus || 0);
          let isCrit = false;

          // Cursed Dice (Megabonk): damage scales 0.6x..2.2x by die face; rolling 6 super-crits + permanent +1% crit!
          if (ext && p.id === "dice") {
            const face = p.diceFace || (1 + Math.floor(extRng() * 6));
            const faceMult = [0.6, 0.85, 1.05, 1.35, 1.7, 2.2][face - 1] || 1.0;
            dmg *= faceMult;
            if (face === 6) {
              isCrit = true;
              dmg *= 1.85;
              ext.diceCritBonus = Math.min(0.25, (ext.diceCritBonus || 0) + 0.01);
              const splashR = (p.diceDoubleSix ? 150 : 72) * getAreaMult();
              const sc = spatial.queryRect(enemy.x, enemy.y, splashR);
              for (let k = 0; k < sc.length; k++) {
                if (sc[k] !== enemy && Math.hypot(sc[k].x - enemy.x, sc[k].y - enemy.y) <= splashR) {
                  damageEnemy(sc[k], dmg * (p.diceDoubleSix ? 0.85 : 0.45), "dice", true, true, false);
                }
              }
            } else if (chance > 0 && extRng() < chance) {
              dmg *= 2;
              isCrit = true;
            }
            emitExt({ type: "dice_roll", x: enemy.x, y: enemy.y, face, superCrit: face === 6, jackpot: Boolean(p.diceDoubleSix) });
          } else if (chance > 0 && rng() < chance) {
            dmg *= 2 * (p.critBonusMult || 1);
            isCrit = true;
          }

          if (ext && p.id === "sawblade") {
            enemy.vulnTimer = Math.max(enemy.vulnTimer || 0, 3.0);
            enemy.vulnPct = Math.max(enemy.vulnPct || 0, p.level >= maxWeaponLv ? 0.25 : 0.15);
          }
          if (ext && p.id === "epidemic") {
            enemy.vulnTimer = Math.max(enemy.vulnTimer || 0, 4.0);
            enemy.vulnPct = Math.max(enemy.vulnPct || 0, 0.12);
            enemy.blightTimer = Math.max(enemy.blightTimer || 0, 4.0);
            enemy.blightDmg = Math.max(enemy.blightDmg || 0, p.damage * 0.48);
            if (p.level >= maxWeaponLv) enemy.blightEvolved = true;
          }
          damageEnemy(enemy, dmg, p.id, isCrit, false, false, p.chainDepth || 0);
          if (ext) emitExt({ type: "proj_hit", weaponId: p.id, x: p.x, y: p.y, angle: p.angle, evolved: p.level >= maxWeaponLv });
          p.hitEnemies.add(enemy);

          // Hunting Glaive: snap rapidly to next enemy with +14% compounding DMG per bounce!
          if (ext && p.id === "glaive") {
            if (p.glaiveBouncesLeft > 0) {
              p.glaiveBouncesLeft--;
              p.glaiveBounceCount = (p.glaiveBounceCount || 0) + 1;
              p.damage *= 1.14;
              const bounceR = p.level >= maxWeaponLv ? 360 : 280;
              const near = spatial.queryRect(enemy.x, enemy.y, bounceR);
              let nextTgt = null;
              let bestScore = -1e9;
              for (let k = 0; k < near.length; k++) {
                const o = near[k];
                if (o.uid === enemy.uid || o.hp <= 0) continue;
                const d = Math.hypot(o.x - enemy.x, o.y - enemy.y);
                if (d > bounceR) continue;
                const sc = (p.level >= maxWeaponLv && (o.boss || o.miniboss) ? 400 : 0) + (!p.hitEnemies.has(o) ? 200 : 0) - d;
                if (sc > bestScore) { bestScore = sc; nextTgt = o; }
              }
              if (nextTgt) {
                p.hitEnemies.delete(nextTgt);
                p.angle = Math.atan2(nextTgt.y - enemy.y, nextTgt.x - enemy.x);
                p.vx = Math.cos(p.angle) * p.speed;
                p.vy = Math.sin(p.angle) * p.speed;
                p.x = enemy.x;
                p.y = enemy.y;
                p.travelDist = 0;
                emitExt({ type: "glaive_bounce", x1: enemy.x, y1: enemy.y, x2: nextTgt.x, y2: nextTgt.y, evolved: p.level >= maxWeaponLv });
                break;
              } else {
                p.shouldRemove = true;
                break;
              }
            } else {
              p.shouldRemove = true;
              break;
            }
          }

          // Blight Contagion (Epidemic): exponential snap-leap across enemy pack!
          if (ext && p.id === "epidemic") {
            if (p.epidemicJumpsLeft > 0) {
              p.epidemicJumpsLeft--;
              const jumpR = 260;
              const near = spatial.queryRect(enemy.x, enemy.y, jumpR);
              let nextTgt = null;
              let bestD = Infinity;
              for (let k = 0; k < near.length; k++) {
                const o = near[k];
                if (o.hp <= 0 || p.hitEnemies.has(o)) continue;
                const d = Math.hypot(o.x - enemy.x, o.y - enemy.y);
                if (d < bestD && d <= jumpR) { bestD = d; nextTgt = o; }
              }
              if (nextTgt) {
                p.angle = Math.atan2(nextTgt.y - enemy.y, nextTgt.x - enemy.x);
                p.vx = Math.cos(p.angle) * p.speed;
                p.vy = Math.sin(p.angle) * p.speed;
                p.x = enemy.x;
                p.y = enemy.y;
                p.travelDist = 0;
                emitExt({ type: "epidemic_jump", x1: enemy.x, y1: enemy.y, x2: nextTgt.x, y2: nextTgt.y, evolved: p.level >= maxWeaponLv });
                break;
              } else {
                p.shouldRemove = true;
                break;
              }
            } else {
              p.shouldRemove = true;
              break;
            }
          }

          // Cursed Dice: bounce once onto a nearby second enemy!
          if (ext && p.id === "dice" && p.bouncesLeft > 0) {
            p.bouncesLeft--;
            const near = spatial.queryRect(enemy.x, enemy.y, 220);
            let nextTgt = null;
            for (let k = 0; k < near.length; k++) {
              if (near[k] !== enemy && near[k].hp > 0) { nextTgt = near[k]; break; }
            }
            if (nextTgt) {
              p.angle = Math.atan2(nextTgt.y - enemy.y, nextTgt.x - enemy.x);
              p.vx = Math.cos(p.angle) * p.speed;
              p.vy = Math.sin(p.angle) * p.speed;
              p.diceFace = p.level >= maxWeaponLv ? [4, 4, 5, 5, 6, 6][Math.floor(extRng() * 6)] : (1 + Math.floor(extRng() * 6));
              break;
            }
          }

          if (!p.piercing) {
            onProjectileEnd(p);
            p.shouldRemove = true;
            break;
          }
        }
      }
    }

    // 6. Enemy projectiles (extended: Hard/Nightmare speed boost, Reaper Boomerangs, Chrono Re-Aim, swap-and-pop & 220 cap)
    const extProjSpdMult = ext ? (diffDef.id === "nightmare" ? 1.25 : 1.14) : 1;
    const pactSpdMult = ext ? (1 + 0.2 * relicCount("gamblers_pact")) * extProjSpdMult : 1;
    if (ext && sim.enemyProjectiles.length > MAX_EXT_ENEMY_PROJ) {
      sim.enemyProjectiles.length = MAX_EXT_ENEMY_PROJ;
    }
    for (let i = sim.enemyProjectiles.length - 1; i >= 0; i--) {
      const ep = sim.enemyProjectiles[i];
      if (ext && ep.boomState) {
        ep.boomTimer -= dt;
        if (ep.boomState === "out" && ep.boomTimer <= 0) {
          ep.boomState = "pause";
          ep.boomTimer = 0.35;
          ep.vx = 0;
          ep.vy = 0;
        } else if (ep.boomState === "pause" && ep.boomTimer <= 0) {
          ep.boomState = "return";
          const ra = Math.atan2(player.y - ep.y, player.x - ep.x);
          ep.vx = Math.cos(ra) * 380;
          ep.vy = Math.sin(ra) * 380;
        }
      }
      if (ext && ep.pendulumState) {
        if (ep.pendulumState === "flying") {
          ep.freezeAt -= dt;
          if (ep.freezeAt <= 0) {
            ep.pendulumState = "frozen";
            ep.vx = 0;
            ep.vy = 0;
            ep.reaimAngle = Math.atan2(player.y - ep.y, player.x - ep.x);
          }
        } else if (ep.pendulumState === "frozen") {
          ep.reaimAngle = Math.atan2(player.y - ep.y, player.x - ep.x);
          ep.frozenTimer -= dt;
          if (ep.frozenTimer <= 0) {
            ep.pendulumState = "burst";
            if (ep.reaimOnUnfreeze) {
              const spd = ep.burstSpeed || 335;
              ep.vx = Math.cos(ep.reaimAngle) * spd;
              ep.vy = Math.sin(ep.reaimAngle) * spd;
            } else {
              ep.vx = ep.origVx;
              ep.vy = ep.origVy;
            }
          }
        }
      }
      if (ext && ep.curveRate && ep.pendulumState !== "frozen") {
        const ang = Math.atan2(ep.vy, ep.vx) + ep.curveRate * dt;
        const spd = Math.hypot(ep.vx, ep.vy);
        ep.vx = Math.cos(ang) * spd;
        ep.vy = Math.sin(ang) * spd;
      }
      ep.x += ep.vx * dt * pactSpdMult;
      ep.y += ep.vy * dt * pactSpdMult;
      ep.life -= dt;
      if (ep.life <= 0) {
        ep.shouldRemove = true;
      } else if (ext && ext.walls.length && circleHitsWall(ep.x, ep.y, ep.size * 0.8, ext.walls)) {
        // TRUE TACTICAL COVER: Enemy projectiles shatter against procedural walls!
        emitExt({ type: "wall_block", x: ep.x, y: ep.y });
        const bdx = ep.x - player.x, bdy = ep.y - player.y;
        if (ext.wallBaitIcd <= 0 && bdx * bdx + bdy * bdy < 32400) {
          ext.wallBaitIcd = 0.65;
          addStylePoints(18, { reason: "wall_bait" });
        }
        ep.shouldRemove = true;
      } else {
        const hs = getAliveHunters();
        for (let hi = 0; hi < hs.length; hi++) {
          const h = hs[hi];
          const pdx = ep.x - h.x, pdy = ep.y - h.y;
          const hitR = h.size + ep.size;
          if (ext ? (pdx * pdx + pdy * pdy < hitR * hitR) : (Math.hypot(pdx, pdy) < hitR)) {
            withActiveHunter(h, () => {
              if (ext && ext.dashTimer > 0) {
                triggerPerfectDodge(ep.x - ep.vx * 0.25, ep.y - ep.vy * 0.25);
              } else {
                if (!player.invincible) damagePlayer(ep.damage, ep);
                ep.shouldRemove = true;
              }
            });
            if (ep.shouldRemove) break;
          }
        }
      }
      if (ep.shouldRemove) {
        if (ext) swapRemove(sim.enemyProjectiles, i);
        else sim.enemyProjectiles.splice(i, 1);
      }
    }

    // 7. Mines
    for (let i = sim.mines.length - 1; i >= 0; i--) {
      const m = sim.mines[i];
      m.fuse -= dt;
      if (m.fuse <= 0) {
        const cands = spatial.queryRect(m.x, m.y, m.radius);
        for (let j = 0; j < cands.length; j++) {
          if (Math.hypot(cands[j].x - m.x, cands[j].y - m.y) < m.radius) {
            damageEnemy(cands[j], m.damage, "mine", false);
          }
        }
        if (ext) emitExt({ type: "mine_detonate", x: m.x, y: m.y, radius: m.radius, evolved: Boolean(m.evolved) });
        m.shouldRemove = true;
      }
      if (m.shouldRemove) sim.mines.splice(i, 1);
    }

    // 8. XP Orbs (extended: squared-dist, swap-and-pop, stacked Soul Prism, and >90 Orb Condensation)
    const magOrb = getMagnetRange();
    const magOrb2 = magOrb * magOrb;
    const pickOrb2 = SIM_CONFIG.PICKUP_DISTANCE * SIM_CONFIG.PICKUP_DISTANCE;
    const prismCnt = relicCount("soul_prism");
    const prismReq = Math.max(2, 7 - prismCnt);
    for (let i = sim.expOrbs.length - 1; i >= 0; i--) {
      const o = sim.expOrbs[i];
      o.life -= dt;
      if (o.life <= 0) {
        if (ext) swapRemove(sim.expOrbs, i);
        else sim.expOrbs.splice(i, 1);
        continue;
      }
      const tgtOrb = (ext && ext.coop) ? nearestAliveHunter(o.x, o.y) : player;
      const dx = tgtOrb.x - o.x;
      const dy = tgtOrb.y - o.y;
      const d2 = dx * dx + dy * dy;
      if (ext ? (d2 < pickOrb2) : (Math.hypot(dx, dy) < SIM_CONFIG.PICKUP_DISTANCE)) {
        gainExp(o.value);
        if (ext && prismCnt > 0) {
          ext.prismXpCount++;
          if (ext.prismXpCount >= prismReq) {
            ext.prismXpCount = 0;
            const g = addSouls(1);
            emitExt({ type: "soul_pickup", x: player.x, y: player.y, amount: g });
            if (ext.prismIcd <= 0) {
              ext.prismIcd = 0.4;
              const tgt = spatial.findNearest(player.x, player.y, 480);
              const ang = tgt ? Math.atan2(tgt.y - player.y, tgt.x - player.x) : Math.atan2(ext.lastFacingY, ext.lastFacingX);
              pushExtProj(sim.projectiles, {
                uid: nextUid++, x: player.x, y: player.y, startX: player.x, startY: player.y,
                angle: ang, def: { id: "soul_spark" }, damage: 22 * (1 + 0.45 * (prismCnt - 1)) * getDamageMult(), level: 1,
                size: 7, speed: 500, piercing: false, homing: true, arc: false, boomerang: false,
                explode: false, explodeRadius: 0, vx: Math.cos(ang) * 500, vy: Math.sin(ang) * 500,
                life: 2.2, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: 520, id: "soul_spark",
              }, MAX_EXT_PLAYER_PROJ);
            }
          }
        }
        if (ext) swapRemove(sim.expOrbs, i);
        else sim.expOrbs.splice(i, 1);
        continue;
      }
      if (ext ? (d2 < magOrb2 || o.harvested) : (Math.hypot(dx, dy) < magOrb)) {
        const d = ext ? (Math.sqrt(d2) || 1) : Math.hypot(dx, dy);
        const maxPull = ext && o.harvested ? 820 : 560;
        const accel = ext && o.harvested ? 1200 : 600;
        o.magnetSpeed = Math.min(o.magnetSpeed + accel * dt, maxPull);
        o.x += (dx / d) * o.magnetSpeed * dt;
        o.y += (dy / d) * o.magnetSpeed * dt;
      }
    }
    if (ext && sim.expOrbs.length > 90) {
      condenseOrbArray(sim.expOrbs, 180, 380);
    }

    // 8b. Extended Buff Altars (strictly inactive when extended === false)
    if (ext) {
      ext.altarSpawnTimer += dt;
      if (ext.altarSpawnTimer >= 50) {
        ext.altarSpawnTimer -= 50;
        if (ext.altars.length < 3) {
          // Pick quadrant with fewest altars
          const counts = [0, 0, 0, 0];
          const hw = SIM_CONFIG.ARENA_WIDTH * 0.5;
          const hh = SIM_CONFIG.ARENA_HEIGHT * 0.5;
          for (let i = 0; i < ext.altars.length; i++) {
            const a = ext.altars[i];
            const qi = (a.x >= hw ? 1 : 0) + (a.y >= hh ? 2 : 0);
            counts[qi]++;
          }
          let minQ = 0;
          for (let q = 1; q < 4; q++) if (counts[q] < counts[minQ]) minQ = q;
          spawnAltar(minQ);
        }
      }

      ext.channelingAltarUid = null;
      const ahCnt = relicCount("ashen_hourglass");
      const channelSec = ahCnt > 0 ? (2.0 / (1 + 0.65 * ahCnt)) : 2.0;
      for (let i = ext.altars.length - 1; i >= 0; i--) {
        const a = ext.altars[i];
        const hs = getAliveHunters();
        let inCount = 0;
        for (let hi = 0; hi < hs.length; hi++) {
          if (Math.hypot(hs[hi].x - a.x, hs[hi].y - a.y) <= a.radius) inCount++;
        }
        if (inCount > 0) {
          const coopSpeed = inCount >= 2 ? 1.5 : 1.0;
          a.progress = Math.min(1, a.progress + (dt * coopSpeed) / channelSec);
          ext.channelingAltarUid = a.uid;
          if (a.progress >= 1) {
            ext.altars.splice(i, 1);
            activateAltar(a, timeDiff);
          }
        } else if (a.progress > 0) {
          a.progress = Math.max(0, a.progress - dt * 0.28);
        }
      }
      updateExtendedWorld(dt, hpMult, dmgMult);
    }

    // 9. Level-up trigger
    maybeTriggerLevelUp();

    // 10. Spawning
    const waveMult = sim.currentWave.spawnMult || 1;
    const pactAggro = ext ? (1 + 0.2 * relicCount("gamblers_pact")) : 1;
    const coopSpawnMult = (ext && ext.coop) ? 1.35 : 1;
    const mutSpawnMult = (ext && hasMutator("short_fuses")) ? 1.25 : 1;
    const bloodMoonSpawn = (ext && ext.worldEvent?.kind === "blood_moon") ? 1.22 : 1;
    const descentSpawn = ext ? (1 + ext.descentLevel * 0.15) * pactAggro * coopSpawnMult * mutSpawnMult * bloodMoonSpawn : 1;
    const maxEnemies = Math.min(SIM_CONFIG.MAX_ENEMIES, 20 + Math.floor(sim.gameTime / 10));
    const interval = Math.max(0.2, 1.2 - sim.gameTime / 200) / (diffDef.spawnMult * waveMult * descentSpawn);
    sim.spawnAccumulator += dt;
    while (sim.spawnAccumulator >= interval && sim.enemies.length < maxEnemies) {
      sim.spawnAccumulator -= interval;
      const pool = sim.currentWave.pool;
      const weights = stageDef.poolOverrides;
      let total = 0;
      const cum = new Array(pool.length);
      for (let i = 0; i < pool.length; i++) {
        const w = weights[pool[i]] ?? 1;
        total += Math.max(0, w);
        cum[i] = total;
      }
      let pick = pool[pool.length - 1];
      if (total <= 0) {
        pick = pool[Math.floor(rng() * pool.length)];
      } else {
        const r = rng() * total;
        for (let i = 0; i < pool.length; i++) {
          if (r < cum[i]) {
            pick = pool[i];
            break;
          }
        }
      }
      const def = (ext && EXT_ENEMY_DEFS[pick]) || ENEMY_DEFS[pick] || ENEMY_DEFS.bat;
      const angle = rng() * Math.PI * 2;
      const dist = SIM_CONFIG.SPAWN_RADIUS + rng() * 120;
      const spawned = createEnemy(player.x + crCos(angle) * dist, player.y + crSin(angle) * dist, def, hpMult, dmgMult);
      if (ext && hasMutator("blood_frenzy")) spawned.speed *= 1.22;
      // Cursed Champions: Stage 1 Wave 6 (165s, 8%->20% on Descent II+) on Hard; Wave 4 (90s) on Nightmare!
      const isBloodMoon = ext && ext.worldEvent?.kind === "blood_moon";
      const isEliteTide = ext && hasMutator("elite_tide");
      const champStartSec = (isBloodMoon || isEliteTide) ? 15 : (isNightmare ? 90 : 165);
      const baseChamp = (isNightmare ? 0.1 : 0.08) + (ext ? ext.descentLevel * 0.06 : 0) + Math.max(0, (sim.gameTime - champStartSec) / 180) * 0.04;
      const champChance = ext
        ? Math.min(0.42, baseChamp * (isBloodMoon ? 2.0 : 1) * (isEliteTide ? 2.0 : 1))
        : 0;
      if (ext && (sim.gameTime >= champStartSec || ext.descentLevel > 0) && extRng() < champChance) {
        spawned.champion = true;
        spawned.maxHp *= 1.8;
        spawned.hp = spawned.maxHp;
        spawned.damage *= 1.25;
        spawned.size = Math.round(spawned.size * 1.22);
        spawned.expValue = Math.round(spawned.expValue * 1.8);
      }
      sim.enemies.push(spawned);
    }

    // Boss schedule (per-stage offsets & overrides)
    for (let i = 0; i < stageBosses.length; i++) {
      const boss = stageBosses[i];
      if (sim.gameTime >= boss.spawnAt && !bossesSpawned.has(boss.id)) {
        bossesSpawned.add(boss.id);
        const angle = rng() * Math.PI * 2;
        const d = SIM_CONFIG.SPAWN_RADIUS * 0.8;
        let bx = player.x + crCos(angle) * d;
        let by = player.y + crSin(angle) * d;
        if (ext) {
          // Never spawn on top of player or outside arena bounds (minimum 340px away)
          bx = Math.max(120, Math.min(SIM_CONFIG.ARENA_WIDTH - 120, bx));
          by = Math.max(120, Math.min(SIM_CONFIG.ARENA_HEIGHT - 120, by));
          if (Math.hypot(bx - player.x, by - player.y) < 340) {
            const away = Math.atan2(SIM_CONFIG.ARENA_HEIGHT * 0.5 - player.y, SIM_CONFIG.ARENA_WIDTH * 0.5 - player.x);
            bx = Math.max(120, Math.min(SIM_CONFIG.ARENA_WIDTH - 120, player.x + Math.cos(away) * 420));
            by = Math.max(120, Math.min(SIM_CONFIG.ARENA_HEIGHT - 120, player.y + Math.sin(away) * 420));
          }
        }
        const bossHpMult = ext ? (hpMult * (ext.coop ? (1.55 * (1.65 / 1.55)) : 1.55)) : hpMult;
        const spawnedBoss = createEnemy(bx, by, boss, bossHpMult, dmgMult);
        sim.enemies.push(spawnedBoss);
        if (ext) {
          const cx = Math.max(640, Math.min(SIM_CONFIG.ARENA_WIDTH - 640, (player.x + bx) * 0.5));
          const cy = Math.max(640, Math.min(SIM_CONFIG.ARENA_HEIGHT - 640, (player.y + by) * 0.5));
          ext.bossDreadRing = { x: cx, y: cy, radius: 640, bossUid: spawnedBoss.uid, burnAccum: 0 };
        }
      }
    }

    // 11. Camera follow
    updateCamera();
  }

  // --- Pillar 3: Dynamic Mid-Run World Events Engine (Blood Moon, Gilded Mimic, Obelisk Siege) ---
  const WORLD_EVENT_CYCLE = ["blood_moon", "gilded_mimic", "obelisk_siege"];
  function spawnWorldEvent(forcedKind = null) {
    if (!ext || ext.worldEvent) return null;
    const kind = forcedKind || WORLD_EVENT_CYCLE[ext.worldEventIdx % WORLD_EVENT_CYCLE.length];
    ext.worldEventIdx++;
    const scale = (1 + sim.gameTime / 240) * (ext.coop ? 1.55 : 1.0);
    if (kind === "blood_moon") {
      ext.worldEvent = { kind: "blood_moon", timer: 22, maxTimer: 22, label: "BLOOD MOON ECLIPSE", sub: "2× XP & Souls · Elite Surge" };
      emitExt({ type: "world_event_start", kind, label: ext.worldEvent.label, sub: ext.worldEvent.sub });
      return ext.worldEvent;
    }
    if (kind === "gilded_mimic") {
      const ang = extRng() * Math.PI * 2;
      const mx = Math.max(120, Math.min(SIM_CONFIG.ARENA_WIDTH - 120, p1.x + Math.cos(ang) * 340));
      const my = Math.max(120, Math.min(SIM_CONFIG.ARENA_HEIGHT - 120, p1.y + Math.sin(ang) * 340));
      const mimic = {
        uid: nextUid++, x: mx, y: my, size: 22,
        maxHp: Math.round(360 * scale), hp: Math.round(360 * scale),
        speed: 132, damage: 0, expValue: 60, id: "gilded_mimic",
        type: { id: "gilded_mimic", name: "Gilded Mimic", hp: 360, speed: 132, damage: 0, exp: 60, size: 22 },
        boss: false, miniboss: false, champion: true, isMimic: true, coinDropAccum: 0,
        flashTimer: 0, slowTimer: 0, slowPct: 0, stunTimer: 0, procIcd: 0,
      };
      sim.enemies.push(mimic);
      ext.worldEvent = { kind: "gilded_mimic", timer: 20, maxTimer: 20, targetUid: mimic.uid, label: "GILDED MIMIC HUNT", sub: "Slay before it escapes for a Free Rare Chest!" };
      emitExt({ type: "world_event_start", kind, x: mx, y: my, label: ext.worldEvent.label, sub: ext.worldEvent.sub });
      return ext.worldEvent;
    }
    if (kind === "obelisk_siege") {
      const baseA = extRng() * Math.PI * 2;
      const cx = Math.max(260, Math.min(SIM_CONFIG.ARENA_WIDTH - 260, p1.x + Math.cos(baseA) * 260));
      const cy = Math.max(260, Math.min(SIM_CONFIG.ARENA_HEIGHT - 260, p1.y + Math.sin(baseA) * 260));
      const uids = [];
      for (let k = 0; k < 3; k++) {
        const a = baseA + (k / 3) * Math.PI * 2;
        let ox = Math.max(90, Math.min(SIM_CONFIG.ARENA_WIDTH - 90, cx + Math.cos(a) * 145));
        let oy = Math.max(90, Math.min(SIM_CONFIG.ARENA_HEIGHT - 90, cy + Math.sin(a) * 145));
        if (circleHitsWall(ox, oy, 26, ext.walls)) { ox = cx; oy = cy; }
        const ob = {
          uid: nextUid++, x: ox, y: oy, size: 24,
          maxHp: Math.round(260 * scale), hp: Math.round(260 * scale),
          speed: 0, damage: 0, expValue: 35, id: "blood_obelisk",
          type: { id: "blood_obelisk", name: "Blood Obelisk", hp: 260, speed: 0, damage: 0, exp: 35, size: 24 },
          boss: false, miniboss: false, champion: false, isObelisk: true,
          flashTimer: 0, slowTimer: 0, slowPct: 0, stunTimer: 0, procIcd: 0,
        };
        sim.enemies.push(ob);
        uids.push(ob.uid);
      }
      ext.worldEvent = { kind: "obelisk_siege", timer: 25, maxTimer: 25, obeliskUids: uids, x: cx, y: cy, label: "OBELISK SIEGE", sub: "Shatter all 3 Blood Obelisks for Team Heal + XP!" };
      emitExt({ type: "world_event_start", kind, x: cx, y: cy, label: ext.worldEvent.label, sub: ext.worldEvent.sub });
      return ext.worldEvent;
    }
    return null;
  }

  function updateWorldEvents(dt) {
    if (!ext) return;
    if (!ext.worldEvent && sim.gameTime >= ext.nextWorldEventTime) {
      ext.nextWorldEventTime = sim.gameTime + 112;
      spawnWorldEvent();
      return;
    }
    const ev = ext.worldEvent;
    if (!ev) return;
    ev.timer = Math.max(0, ev.timer - dt);
    if (ev.kind === "blood_moon") {
      ext.eclipseDarkness = Math.min(0.28, ext.eclipseDarkness + dt * 0.25);
      // Extra rapid enemy surge during Blood Moon
      if (sim.enemies.length < SIM_CONFIG.MAX_ENEMIES && extRng() < dt * 1.4) {
        spawnEnemy();
      }
    } else if (ev.kind === "gilded_mimic") {
      const m = sim.enemies.find((e) => e.uid === ev.targetUid && e.hp > 0);
      if (!m) {
        ext.worldEvent = null;
        return;
      }
      // Flee away from nearest alive hunter & drop golden Soul breadcrumbs!
      const nh = nearestAliveHunter(m.x, m.y);
      const dx = m.x - nh.x, dy = m.y - nh.y;
      const d = Math.hypot(dx, dy) || 1;
      const spd = m.speed * (m.slowTimer > 0 ? 0.65 : 1);
      m.x = Math.max(52, Math.min(SIM_CONFIG.ARENA_WIDTH - 52, m.x + (dx / d) * spd * dt));
      m.y = Math.max(52, Math.min(SIM_CONFIG.ARENA_HEIGHT - 52, m.y + (dy / d) * spd * dt));
      if (ext.walls.length) resolveCircleWalls(m, m.size, ext.walls);
      m.coinDropAccum = (m.coinDropAccum || 0) + dt;
      if (m.coinDropAccum >= 1.4) {
        m.coinDropAccum = 0;
        spawnSoulBurst(m.x, m.y, 4, 1);
      }
    }
    if (ev.timer <= 0) {
      if (ev.kind === "gilded_mimic") {
        const idx = sim.enemies.findIndex((e) => e.uid === ev.targetUid);
        if (idx >= 0) sim.enemies.splice(idx, 1);
      } else if (ev.kind === "obelisk_siege") {
        for (let i = sim.enemies.length - 1; i >= 0; i--) {
          if (sim.enemies[i].isObelisk) sim.enemies.splice(i, 1);
        }
      }
      emitExt({ type: "world_event_end", kind: ev.kind });
      ext.worldEvent = null;
    }
  }

  // Bespoke 4-Class Dash execution (Lanternward / Plague Doctor / Blood Knight / Astral Arcanist)
  function performHunterDash(playerIdx, moveVecIn) {
    if (!ext || ext.dashCooldown > 0 || ext.dashTimer > 0) return;
    const hDef = getHunterDef(player);
    const ml = moveVecIn ? Math.hypot(moveVecIn.x, moveVecIn.y) : 0;
    if (ml > 0.05) {
      ext.dashDirX = moveVecIn.x / ml;
      ext.dashDirY = moveVecIn.y / ml;
    } else {
      ext.dashDirX = ext.lastFacingX;
      ext.dashDirY = ext.lastFacingY;
    }
    ext.dashMaxCooldown = getDashMaxCooldown();
    ext.dashCooldown = ext.dashMaxCooldown;
    ext.perfectDodgeTriggered = false;

    const kind = hDef ? hDef.dashKind : "shadowstep";
    if (kind === "phase_warp") {
      // Astral Arcanist: Instant Phase Warp right THROUGH procedural cover walls + arrival arcane burst!
      const sx = player.x, sy = player.y;
      let destX = Math.max(player.size + 4, Math.min(SIM_CONFIG.ARENA_WIDTH - player.size - 4, player.x + ext.dashDirX * 165));
      let destY = Math.max(player.size + 4, Math.min(SIM_CONFIG.ARENA_HEIGHT - player.size - 4, player.y + ext.dashDirY * 165));
      if (ext.walls.length && circleHitsWall(destX, destY, player.size * 0.85, ext.walls)) {
        // Step slightly past thin wall or backtrack to nearest open spot
        for (const distTry of [205, 235, 130, 95]) {
          const tx = Math.max(player.size + 4, Math.min(SIM_CONFIG.ARENA_WIDTH - player.size - 4, sx + ext.dashDirX * distTry));
          const ty = Math.max(player.size + 4, Math.min(SIM_CONFIG.ARENA_HEIGHT - player.size - 4, sy + ext.dashDirY * distTry));
          if (!circleHitsWall(tx, ty, player.size * 0.85, ext.walls)) { destX = tx; destY = ty; break; }
        }
      }
      player.x = destX;
      player.y = destY;
      player.invincible = true;
      player.invincibleTimer = Math.max(player.invincibleTimer, 0.28);
      ext.dashTimer = 0.06;
      const r = 92 * getAreaMult();
      const cands = spatial.queryRect(destX, destY, r);
      for (let i = 0; i < cands.length; i++) {
        if (Math.hypot(cands[i].x - destX, cands[i].y - destY) <= r) {
          damageEnemy(cands[i], 34 * getDamageMult(), null, false, true);
        }
      }
      emitExt({ type: "phase_warp", sx, sy, x: destX, y: destY, radius: r, playerIdx });
    } else {
      ext.dashTimer = ext.dashDuration + (hDef?.dodgeWindowBonus || 0);
      if (kind === "miasma") {
        // Plague Doctor: Miasma Dash leaves a corrosive slowing smoke vial cloud!
        if (ext.plagueClouds.length < 22) {
          ext.plagueClouds.push({
            uid: nextUid++, x: player.x, y: player.y, radius: 74 * getAreaMult(),
            damage: 20 * getDamageMult() * (hDef.statusDmgMult || 1.28),
            life: 3.6, maxLife: 3.6, tickAccum: 0.15, evolved: false, weaponId: "plague_lantern",
          });
        }
      }
      if (kind === "bull_rush") {
        emitExt({ type: "bull_rush", x: player.x, y: player.y, dx: ext.dashDirX, dy: ext.dashDirY, playerIdx });
      }
    }

    const decCnt = relicCount("shadow_decoy_bell");
    if (decCnt > 0 && ext.decoyIcd <= 0) {
      ext.decoyIcd = 8.0 / (1 + 0.35 * (decCnt - 1));
      ext.decoys.push({
        uid: nextUid++, x: player.x, y: player.y, life: 2.5, maxLife: 2.5,
        radius: 78 * getAreaMult(), damage: 52 * (1 + softLinear(decCnt - 1, 0.45)) * getDamageMult(),
      });
    }
    emitExt({ type: "dash", x: player.x, y: player.y, dx: ext.dashDirX, dy: ext.dashDirY, playerIdx, kind });
  }

  // Initial camera snap at run start
  updateCamera();

  function step({ dt = 0, keys = "", moveVec = null, pick = null, dash = false, interact: doInteract = false, p2 = null, fast = false } = {}) {
    now = now + dt;
    heldKeys = keys || "";
    analogVec = moveVec ? { x: moveVec.x || 0, y: moveVec.y || 0 } : { x: 0, y: 0 };
    if (ext) ext.events.length = 0;

    if (ext && doInteract && sim.state === "playing" && !p1.dead && !p1.downed) {
      interact(0);
    }

    if (ext && dash && sim.state === "playing" && !p1.dead && !p1.downed && ext.dashCooldown <= 0 && ext.dashTimer <= 0) {
      performHunterDash(0, getMoveVector());
    }

    // Co-op Hunter II live input (movement, dash, interact)
    if (ext && ext.coop && ext.p2) {
      const p2In = p2 || { moveVec: null, dash: false, interact: false };
      ext.p2Input = {
        moveVec: p2In.moveVec ? { x: p2In.moveVec.x || 0, y: p2In.moveVec.y || 0 } : { x: 0, y: 0 },
        dash: Boolean(p2In.dash),
        interact: Boolean(p2In.interact),
      };
      if (ext.p2Input.interact && sim.state === "playing" && !ext.p2.dead && !ext.p2.downed) {
        interact(1);
      }
      if (ext.p2Input.dash && sim.state === "playing" && !ext.p2.dead && !ext.p2.downed) {
        withActiveHunter(ext.p2, () => {
          performHunterDash(1, ext.p2Input.moveVec);
        });
      }
    }

    if (pick !== undefined && pick !== null && sim.state === "levelup" && sim.levelUpChoices && sim.levelUpChoices[pick]) {
      applyUpgradeChoice(sim.levelUpChoices[pick]);
    }

    if (sim.state !== "playing" && sim.state !== "levelup") return (ext && fast) ? sim : snapshot();
    if (ext && (ext.pendingChest || ext.inShop || ext.starterDraft?.active)) {
      lastTime = now;
      return fast ? sim : snapshot();
    }
    const simDt = Math.min((now - lastTime) / 1000, SIM_CONFIG.DT_CLAMP);
    lastTime = now;

    if (sim.state === "playing") {
      update(simDt);
    }

    // Tick scheduled delayed callbacks (matches EffectLayer.update(dt) running during playing & levelup)
    if (delays.length) {
      for (let i = delays.length - 1; i >= 0; i--) {
        const d = delays[i];
        d.t -= simDt;
        if (d.t <= 0) {
          delays.splice(i, 1);
          d.fn();
        }
      }
    }

    return (ext && fast) ? sim : snapshot();
  }

  function snapshot() {
    const passives = {};
    for (const id of Object.keys(player.passives).sort()) {
      passives[id] = player.passives[id].count;
    }
    return {
      state: sim.state,
      gameTime: sim.gameTime,
      kills: sim.kills,
      waveLabel: sim.currentWave.label,
      spawnAccumulator: sim.spawnAccumulator,
      pendingLevelUps: sim.pendingLevelUps,
      camera: {
        worldX: sim.camera.worldX,
        worldY: sim.camera.worldY,
      },
      player: {
        x: player.x,
        y: player.y,
        hp: player.hp,
        maxHp: player.maxHp,
        level: player.level,
        exp: player.exp,
        expToNext: player.expToNext,
        invincible: player.invincible,
        invincibleTimer: player.invincibleTimer,
        dead: player.dead,
        weapons: player.weapons.map((w) => {
          const entry = { id: w.id, level: w.level, cooldown: w.cooldown };
          if (w.def.type === "orbit" && w.shards) {
            entry.shards = w.shards.map((s) => ({
              angle: s.angle,
              x: s.x,
              y: s.y,
              radius: s.radius,
              damage: s.damage,
            }));
          }
          return entry;
        }),
        passives,
      },
      levelUpChoices: sim.state === "levelup" && sim.levelUpChoices
        ? sim.levelUpChoices.map((c) => ({ type: c.type, id: c.id, maxed: c.maxed }))
        : null,
      enemies: sim.enemies.map((e) => ({
        id: e.id,
        x: e.x,
        y: e.y,
        hp: e.hp,
        maxHp: e.maxHp,
        size: e.size,
        speed: e.speed,
        damage: e.damage,
        expValue: e.expValue,
        boss: e.boss,
        shielded: e.shielded,
        shieldHp: e.shieldHp,
        slowTimer: e.slowTimer,
        slowPct: e.slowPct,
        fireTimer: e.fireTimer,
        dashTimer: e.dashTimer,
        dashActive: e.dashActive,
        dashAngle: e.dashAngle,
        fuseTimer: e.fuseTimer,
        fuseArmed: e.fuseArmed,
        cloneTimer: e.cloneTimer,
        isClone: e.isClone,
        abilityTimer: e.abilityTimer,
      })),
      projectiles: sim.projectiles.map((pr) => ({
        id: pr.id,
        x: pr.x,
        y: pr.y,
        vx: pr.vx,
        vy: pr.vy,
        angle: pr.angle,
        damage: pr.damage,
        life: pr.life,
        travelDist: pr.travelDist,
        maxDist: pr.maxDist,
        piercing: pr.piercing,
        homing: pr.homing,
        boomerang: pr.boomerang,
        hitCount: pr.hitEnemies.size,
      })),
      enemyProjectiles: sim.enemyProjectiles.map((ep) => ({
        x: ep.x,
        y: ep.y,
        vx: ep.vx,
        vy: ep.vy,
        damage: ep.damage,
        life: ep.life,
      })),
      mines: sim.mines.map((m) => ({
        x: m.x,
        y: m.y,
        radius: m.radius,
        damage: m.damage,
        fuse: m.fuse,
        maxFuse: m.maxFuse,
      })),
      expOrbs: sim.expOrbs.map((o) => ({
        x: o.x,
        y: o.y,
        value: o.value,
        life: o.life,
        magnetSpeed: o.magnetSpeed,
      })),
    };
  }

  // --- Extended Chest & Hollow Market Shopkeeper API (no-ops if extended === false) ---
  function claimPendingChest() {
    if (!ext || !ext.pendingChest) return null;
    const pc = ext.pendingChest;
    ext.pendingChest = null;
    let granted = null;
    if (pc.relic) {
      granted = grantRelic(pc.relic.id);
    }
    if (pc.jackpotWeapon) {
      const w = player.weapons.find((x) => x.id === pc.jackpotWeapon.id);
      if (w && w.level < maxWeaponLv) w.level++;
    }
    addStylePoints(pc.jackpot ? 130 : 90, { reason: "relic" });
    lastTime = now;
    return { ...pc, granted };
  }

  function discardPendingRelic() {
    if (!ext || !ext.pendingChest) return null;
    const pc = ext.pendingChest;
    ext.pendingChest = null;
    const relicDef = pc.relic?.id ? (RELIC_BY_ID[pc.relic.id] || pc.relic) : pc.relic;
    const rarity = relicDef?.rarity || "common";
    const salvageSouls = relicDef
      ? (RELIC_SALVAGE_BY_RARITY[rarity] || RELIC_SALVAGE_BY_RARITY.common)
      : 0;
    if (salvageSouls > 0) {
      // Flat salvage payout (intentionally bypasses Soul multiplier relics/charms to prevent buy-and-salvage exploits)
      ext.souls += salvageSouls;
      ext.totalSoulsEarned += salvageSouls;
    }
    if (pc.jackpotWeapon) {
      const w = player.weapons.find((x) => x.id === pc.jackpotWeapon.id);
      if (w && w.level < maxWeaponLv) w.level++;
    }
    emitExt({
      type: "relic_discarded",
      relicId: relicDef?.id || null,
      rarity,
      salvageSouls,
      jackpotWeapon: pc.jackpotWeapon || null,
    });
    lastTime = now;
    return { ...pc, discarded: true, salvageSouls, rarity };
  }

  function shopBuyRelic(idx) {
    if (!ext || !ext.inShop || !ext.shop) return { ok: false, reason: "closed" };
    const slot = ext.shop.relics[idx];
    if (!slot || slot.sold) return { ok: false, reason: "sold" };
    if (ext.souls < slot.price) return { ok: false, reason: "souls" };
    const def = RELIC_BY_ID[slot.relicId];
    if (!def || def.rarity === "mythic" || def.rarity === "cursed") return { ok: false, reason: "invalid" };
    ext.souls -= slot.price;
    slot.sold = true;
    grantRelic(def.id);
    return { ok: true, relic: def, count: relicCount(def.id) };
  }

  function shopBuyCursed() {
    if (!ext || !ext.inShop || !ext.shop || !ext.shop.cursed) return { ok: false, reason: "closed" };
    const slot = ext.shop.cursed;
    if (slot.sold) return { ok: false, reason: "sold" };
    if (ext.souls < slot.price) return { ok: false, reason: "souls" };
    const def = RELIC_BY_ID[slot.relicId];
    if (!def || def.rarity !== "cursed") return { ok: false, reason: "invalid" };
    ext.souls -= slot.price;
    slot.sold = true;
    grantRelic(def.id);
    // Refresh prices on remaining items if Pact of the Gambler was just purchased!
    if (def.id === "gamblers_pact") {
      const infl = ext.shop.inflation;
      const disc = getPriceDiscountMult();
      for (const s of ext.shop.relics) {
        if (!s.sold) {
          const r = RELIC_BY_ID[s.relicId];
          if (r) s.price = round5(r.price * infl * disc);
        }
      }
      if (!ext.shop.healBought) ext.shop.healPrice = round5(85 * infl * disc);
      ext.shop.whetstonePrice = round5(175 * infl * disc);
      ext.shop.rerollPrice = round5((65 + ext.shop.rerollCount * 45) * infl * disc);
    }
    return { ok: true, relic: def, count: relicCount(def.id) };
  }

  function shopBuyHeal() {
    if (!ext || !ext.inShop || !ext.shop) return { ok: false, reason: "closed" };
    if (ext.shop.healBought) return { ok: false, reason: "sold" };
    if (ext.souls < ext.shop.healPrice) return { ok: false, reason: "souls" };
    ext.souls -= ext.shop.healPrice;
    ext.shop.healBought = true;
    const prev = p1.hp;
    healPlayer(p1.maxHp * 0.5, "shop");
    if (ext.coop && ext.p2) {
      withActiveHunter(ext.p2, () => {
        if (player.downed) { player.downed = false; player.reviveProgress = 0; }
        healPlayer(player.maxHp * 0.5, "shop");
      });
    }
    return { ok: true, healed: Math.round(p1.hp - prev) };
  }

  function shopBuyWhetstone() {
    if (!ext || !ext.inShop || !ext.shop) return { ok: false, reason: "closed" };
    if (ext.souls < ext.shop.whetstonePrice) return { ok: false, reason: "souls" };
    const up1 = p1.weapons.filter((w) => w.level < maxWeaponLv);
    const up2 = (ext.coop && ext.p2) ? ext.p2.weapons.filter((w) => w.level < maxWeaponLv) : [];
    if (!up1.length && !up2.length) return { ok: false, reason: "maxed" };
    ext.souls -= ext.shop.whetstonePrice;
    let pick = null;
    if (up1.length) {
      pick = up1[Math.floor(extRng() * up1.length)];
      pick.level++;
    }
    if (up2.length) {
      const pick2 = up2[Math.floor(extRng() * up2.length)];
      pick2.level++;
      if (!pick) pick = pick2;
    }
    ext.shop.whetstoneCount++;
    ext.shop.lastUpgradedWeapon = { id: pick.id, level: pick.level };
    return { ok: true, weaponId: pick.id, level: pick.level };
  }

  function shopReroll() {
    if (!ext || !ext.inShop || !ext.shop) return { ok: false, reason: "closed" };
    if (ext.souls < ext.shop.rerollPrice) return { ok: false, reason: "souls" };
    ext.souls -= ext.shop.rerollPrice;
    ext.shop.rerollCount++;
    ext.shop.rerollPrice += (ext.shop.rerollStep || 40);
    ext.shop.relics = rollShopRelics();
    if (ext.shop.cursed && !ext.shop.cursed.sold) {
      ext.shop.cursed = rollShopCursed();
    }
    return { ok: true };
  }

  function exportCarryOver() {
    const passives = {};
    for (const id in player.passives) passives[id] = player.passives[id].count;
    const curIdx = STAGE_ORDER.indexOf(stageDef.id);
    const nextStage = STAGE_ORDER[(curIdx + 1) % STAGE_ORDER.length];
    return {
      nextStage,
      nextDescentLevel: (ext ? ext.descentLevel : 0) + 1,
      stagesCleared: (ext ? ext.stagesCleared : 0) + 1,
      totalRunTime: ext ? ext.totalRunTime : sim.gameTime,
      bossesSlain: ext ? ext.bossesSlain : 0,
      miniBossesSlain: ext ? (ext.miniBossesSlain || 0) : 0,
      level: player.level,
      exp: player.exp,
      expToNext: player.expToNext,
      hp: player.hp,
      maxHp: player.maxHp,
      kills: sim.kills,
      weapons: player.weapons.map((w) => ({ id: w.id, level: w.level })),
      passives,
      relics: ext ? ext.relics.slice() : [],
      relicCounts: ext ? { ...ext.relicCounts } : {},
      souls: ext ? ext.souls : 0,
      totalSoulsEarned: ext ? ext.totalSoulsEarned : 0,
      stylePeakRankIdx: ext ? ext.stylePeakRankIdx : 0,
      styleTotalScore: ext ? ext.styleTotalScore : 0,
      altarsClaimed: ext ? ext.altarsClaimed : 0,
      perfectDodges: ext ? ext.perfectDodges : 0,
      damageByWeapon: ext ? { ...ext.damageByWeapon } : {},
      coop: Boolean(ext && ext.coop),
      hunterId: ext ? ext.hunterId : "lanternward",
      p2HunterId: ext ? ext.p2HunterId : "astral_arcanist",
      dailyDateKey: ext ? ext.dailyDateKey : null,
      dailyMutators: ext ? Array.from(ext.dailyMutators) : [],
      banishedIds: ext ? Array.from(ext.banishedIds) : [],
      banishesLeft: ext ? ext.banishesLeft : 0,
      enemyKillsById: ext ? { ...ext.enemyKillsById } : {},
      p2: (ext && ext.coop && ext.p2) ? {
        hp: ext.p2.downed ? Math.max(1, Math.round(ext.p2.maxHp * 0.4)) : ext.p2.hp,
        maxHp: ext.p2.maxHp,
        weapons: ext.p2.weapons.map((w) => ({ id: w.id, level: w.level })),
        passives: Object.fromEntries(Object.entries(ext.p2.passives).map(([id, obj]) => [id, obj.count])),
      } : null,
    };
  }

  return {
    sim,
    step,
    snapshot,
    getWeaponRange,
    getWeaponCooldown,
    getWeaponDamage,
    getMagnetRange,
    getBonusProjectiles,
    getDashMaxCooldown,
    isWeaponEvolved,
    withActiveHunter,
    pickCoopUpgrade,
    claimPendingChest,
    claimPendingRelic: claimPendingChest,
    discardPendingRelic,
    interact,
    relicCount,
    getInteractablePrice,
    rerollLevelUpChoices,
    addStylePoints,
    dropStyleOnDamage,
    shopBuyRelic,
    shopBuyCursed,
    shopBuyHeal,
    shopBuyWhetstone,
    shopReroll,
    exportCarryOver,
    grantRelic,
    openHollowMarket,
    shuffleStarterDraft,
    pickStarterWeapon,
    banishLevelUpChoice,
    triggerWorldEventNow: spawnWorldEvent,
    getActivePacts: (h = p1) => getActivePacts(h.weapons),
  };
}
