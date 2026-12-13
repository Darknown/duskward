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
  EXT_CHARM_DEFS,
  EXT_WAVE_DEFS,
  EXT_WEAPON_DEFS,
  MINIBOSS_DEFS,
  RELIC_BY_ID,
  RELIC_DEFS,
  STAGE_MAIN_BOSS,
  STAGE_MINIBOSSES,
  STAGE_ORDER,
  STYLE_RANKS,
  getStyleRankIndex,
} from "./content.js";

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
} = {}) {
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

  const spatial = new SpatialHash(SIM_CONFIG.SPATIAL_CELL_SIZE);
  const bossesSpawned = new Set();
  const delays = [];

  const player = {
    x: SIM_CONFIG.ARENA_WIDTH / 2,
    y: SIM_CONFIG.ARENA_HEIGHT / 2,
    size: SIM_CONFIG.PLAYER_SIZE,
    baseMaxHp: 100,
    maxHp: 100,
    hp: 100,
    level: 1,
    exp: 0,
    expToNext: 50,
    weapons: [makeWeapon(WEAPON_BY_ID.whip)],
    passives: Object.create(null),
    invincible: false,
    invincibleTimer: 0,
    dead: false,
  };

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
      descentLevel,
      stagesCleared: carryOver ? (carryOver.stagesCleared || 0) : 0,
      totalRunTime: carryOver ? (carryOver.totalRunTime || 0) : 0,
      bossesSlain: carryOver ? (carryOver.bossesSlain || 0) : 0,
      walls: layout.walls,
      alcoves: layout.alcoves,
      nearWall: false,
      dashCooldown: 0,
      dashMaxCooldown: 3.0,
      dashTimer: 0,
      dashDuration: 0.18,
      dashDirX: 1,
      dashDirY: 0,
      dashSpeed: 700,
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
      // Souls, Chests, Relics (3-tier, max 8)
      souls: carryOver ? (carryOver.souls || 0) : 0,
      totalSoulsEarned: carryOver ? (carryOver.totalSoulsEarned || 0) : 0,
      soulOrbs: [],
      chests: [],
      nextChestUid: 1,
      pendingChest: null,
      relics: [],
      relicSet: new Set(),
      maxRelics: 8,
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
      alchemistStacks: 0,
      alchemistTimer: 0,
      stillTimer: 0,
      gargoyleActive: false,
      mirrorCloakIcd: 0,
      metronomePhase: 0,
      levelUpRerollsLeft: 0,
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

  function hasRelic(id) {
    return Boolean(ext && ext.relicSet.has(id));
  }

  function emitExt(ev) {
    if (ext) ext.events.push(ev);
  }

  function getStyleRank() {
    if (!ext) return STYLE_RANKS[0];
    return STYLE_RANKS[ext.styleRankIdx] || STYLE_RANKS[0];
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
    if (hasRelic("gilded_lantern")) mult *= 1.25;
    const tetherCnt = player.passives.gilded_tether?.count || 0;
    if (tetherCnt > 0) mult *= (1 + 0.16 * tetherCnt);
    mult *= (getStyleRank().soulMult || 1);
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

  function rollRelic(rarityFilter = null) {
    if (!ext) return null;
    const pool = RELIC_DEFS.filter((r) => {
      if (ext.relicSet.has(r.id)) return false;
      if (r.rarity === "mythic") return false; // Mythics NEVER roll from chests or shop!
      if (rarityFilter && r.rarity !== rarityFilter) return false;
      return true;
    });
    if (pool.length) return pool[Math.floor(extRng() * pool.length)];
    // Fallback to any unowned non-mythic relic
    const anyPool = RELIC_DEFS.filter((r) => r.rarity !== "mythic" && !ext.relicSet.has(r.id));
    if (!anyPool.length) return null;
    return anyPool[Math.floor(extRng() * anyPool.length)];
  }

  function grantRelic(relicId) {
    if (!ext) return null;
    const def = RELIC_BY_ID[relicId];
    if (!def || ext.relicSet.has(def.id)) return null;
    if (ext.relics.length >= ext.maxRelics) return null;
    ext.relics.push(def.id);
    ext.relicSet.add(def.id);
    if (def.id === "blood_pact_chalice") {
      recalculateStats();
    } else if (def.id === "quicksilver_spur") {
      ext.dashMaxCooldown = 2.4;
      ext.dashSpeed = 840;
    } else if (def.id === "obsidian_buckler") {
      ext.bucklerTimer = 0;
    }
    emitExt({ type: "relic_acquired", relicId: def.id, rarity: def.rarity });
    return def;
  }

  function spawnChestAt(x, y, { tier = "standard", fixedRelicId = null, bonusSouls = 22, alwaysVisible = false } = {}) {
    if (!ext) return null;
    let cx = x;
    let cy = y;
    if (circleHitsWall(cx, cy, 26, ext.walls)) {
      const open = findOpenSpot({
        x0: Math.max(140, x - 140),
        x1: Math.min(SIM_CONFIG.ARENA_WIDTH - 140, x + 140),
        y0: Math.max(140, y - 140),
        y1: Math.min(SIM_CONFIG.ARENA_HEIGHT - 140, y + 140),
        clearance: 30,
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
      tier, // "standard" | "gilded" | "mythic"
      fixedRelicId,
      bonusSouls,
      opened: false,
      discovered: alwaysVisible,
      alwaysVisible,
    };
    ext.chests.push(chest);
    emitExt({ type: "chest_spawn", x: chest.x, y: chest.y, tier });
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
    if (ext.descentLevel <= 0) return 1.0;
    if (ext.descentLevel === 1) return 1.15;
    return 1.30;
  }

  function round5(n) {
    return Math.max(5, Math.round(n / 5) * 5);
  }

  function rollShopRelics() {
    if (!ext) return [];
    const infl = getShopInflation();
    const chosen = [];
    const used = new Set(ext.relicSet);
    const pickRarity = (rar) => {
      const pool = RELIC_DEFS.filter((r) => r.rarity === rar && r.rarity !== "mythic" && !used.has(r.id));
      if (!pool.length) return null;
      const pick = pool[Math.floor(extRng() * pool.length)];
      used.add(pick.id);
      return pick;
    };
    const c1 = pickRarity("common") || pickRarity("rare");
    const c2 = pickRarity("common") || pickRarity("rare");
    const r1 = pickRarity("rare") || pickRarity("common");
    for (const item of [c1, c2, r1]) {
      if (item) chosen.push({ relicId: item.id, price: round5(item.price * infl), sold: false });
    }
    return chosen;
  }

  function openHollowMarket() {
    if (!ext) return;
    const infl = getShopInflation();
    ext.inShop = true;
    ext.shop = {
      inflation: infl,
      relics: rollShopRelics(),
      healBought: false,
      healPrice: round5(65 * infl),
      whetstonePrice: round5(145 * infl),
      whetstoneCount: 0,
      lastUpgradedWeapon: null,
      rerollPrice: round5(50 * infl),
      rerollStep: round5(40 * infl),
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
    for (const rid of (carryOver.relics || [])) {
      const def = RELIC_BY_ID[rid];
      if (def && !ext.relicSet.has(rid)) {
        ext.relics.push(rid);
        ext.relicSet.add(rid);
      }
    }
    if (hasRelic("quicksilver_spur")) {
      ext.dashMaxCooldown = 2.4;
      ext.dashSpeed = 840;
    }
    sim.kills = carryOver.kills || 0;
  }

  // Spawn starting Altars & 3-4 (+1 with Gravedigger's Shovel) scattered Arena Treasure Chests
  if (ext) {
    const startQ = Math.floor(extRng() * 4);
    spawnAltar(startQ);
    spawnAltar((startQ + 2) % 4);

    const chestTarget = 3 + (extRng() < 0.55 ? 1 : 0) + (hasRelic("gravedigger_shovel") ? 1 : 0);
    const shuffledAlcoves = ext.alcoves.slice();
    for (let i = shuffledAlcoves.length - 1; i > 0; i--) {
      const j = Math.floor(extRng() * (i + 1));
      const tmp = shuffledAlcoves[i];
      shuffledAlcoves[i] = shuffledAlcoves[j];
      shuffledAlcoves[j] = tmp;
    }

    for (let i = 0; i < shuffledAlcoves.length && ext.chests.length < chestTarget; i++) {
      const al = shuffledAlcoves[i];
      if (Math.hypot(al.x - player.x, al.y - player.y) < 480) continue;
      if (circleHitsWall(al.x, al.y, 26, ext.walls)) continue;
      let tooClose = false;
      for (const c of ext.chests) if (Math.hypot(al.x - c.x, al.y - c.y) < 420) tooClose = true;
      for (const a of ext.altars) if (Math.hypot(al.x - a.x, al.y - a.y) < 180) tooClose = true;
      if (!tooClose) {
        spawnChestAt(al.x, al.y, { tier: "standard", bonusSouls: 18 + Math.floor(extRng() * 13) });
      }
    }
    while (ext.chests.length < chestTarget) {
      const avoid = [
        { x: player.x, y: player.y, minDist: 480 },
        ...ext.chests.map((c) => ({ x: c.x, y: c.y, minDist: 420 })),
        ...ext.altars.map((a) => ({ x: a.x, y: a.y, minDist: 180 })),
      ];
      const pt = findOpenSpot({ clearance: 34, walls: ext.walls, avoid, rng: extRng });
      if (!pt) break;
      spawnChestAt(pt.x, pt.y, { tier: "standard", bonusSouls: 18 + Math.floor(extRng() * 13) });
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
    let nextMax = player.baseMaxHp * passiveMult("maxHpMult");
    if (hasRelic("blood_pact_chalice")) nextMax *= 0.85;
    player.maxHp = Math.max(20, nextMax);
    player.hp += player.maxHp - prevMaxHp;
    player.hp = Math.max(1, Math.min(player.hp, player.maxHp));
  }

  if (ext && carryOver) {
    recalculateStats();
    if (typeof carryOver.hp === "number" && carryOver.hp > 0) {
      player.hp = Math.min(player.maxHp, carryOver.hp);
    }
  }

  function getDamageMult() {
    let m = passiveMult("damageMult");
    if (ext) {
      if (ext.buffs.blood > 0) m *= 1.45;
      if (hasRelic("blood_pact_chalice")) m *= 1.22;
    }
    return m;
  }
  function getAreaMult() {
    let m = passiveMult("areaMult");
    if (hasRelic("void_heart")) m *= 1.18;
    if (ext && ext.gargoyleActive) m *= 1.22;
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
      if (ext.buffs.blood > 0) mult *= 0.75;
      if (hasRelic("iron_bulwark") && ext.nearWall) mult *= 0.85;
      if (hasRelic("chrono_pendulum")) mult *= 0.88;
      if (ext.alchemistStacks > 0 && ext.alchemistTimer > 0) {
        mult *= Math.max(0.76, 1 - ext.alchemistStacks * 0.03);
      }
      const atkSpd = getStyleRank().atkSpeedMult || 1;
      if (atkSpd > 1) mult /= atkSpd;
    }
    return Math.max(0.2, mult);
  }
  function getSpeedMult() {
    let m = passiveMult("speedMult");
    if (ext) {
      m *= (getStyleRank().speedMult || 1);
      if (ext.buffs.storm > 0) m *= 1.3;
    }
    return m;
  }
  function getExpMult() {
    let m = passiveMult("expMult");
    if (ext) {
      m *= (getStyleRank().xpMult || 1);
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
    if (ext && hasRelic("iron_bulwark") && ext.nearWall) a += 2;
    if (ext && ext.gargoyleActive) a += 4;
    return a;
  }
  function getCritChance() {
    let c = passiveSum("critChance");
    if (hasRelic("pale_scythe")) c += 0.12;
    if (hasRelic("cursed_dice")) c += 0.10;
    return c;
  }
  function getProjSpeedMult() {
    return ext ? (1 + passiveSum("projSpeedMult")) : 1;
  }
  function getBonusProjectiles() {
    return ext ? Math.floor((player.passives.multishot?.count || 0) / 2) : 0;
  }
  function getDashMaxCooldown() {
    if (!ext) return 3.0;
    const base = hasRelic("quicksilver_spur") ? 2.4 : 3.0;
    const riftCnt = player.passives.rift_treads?.count || 0;
    return base * Math.pow(0.9, riftCnt);
  }
  function getDodgeChance() { return Math.min(0.6, passiveSum("dodgeChance")); }
  function getDamageReduction() { return Math.min(0.6, passiveSum("damageReduction")); }

  function healPlayer(amount, source = null) {
    const prev = player.hp;
    player.hp = Math.min(player.hp + amount, player.maxHp);
    if (ext && player.hp - prev >= 0.9 && source && source !== "regen") {
      emitExt({ type: "heal", amount: player.hp - prev, x: player.x, y: player.y, source });
    }
  }

  function gainExp(amount) {
    player.exp += amount * getExpMult();
    let ups = 0;
    while (player.exp >= player.expToNext) {
      player.exp -= player.expToNext;
      player.level++;
      player.expToNext = Math.floor(player.expToNext * 1.2);
      player.hp = Math.min(player.hp + 20, player.maxHp);
      ups++;
    }
    if (ups > 0) sim.pendingLevelUps += ups;
  }

  function damagePlayer(damage) {
    if (player.invincible || player.dead) return;
    if (ext && (ext.dashTimer > 0 || ext.buffs.sanctuary > 0)) return;
    // Obsidian Buckler: stone ward negates 1 incoming hit (22s recharge)
    if (ext && hasRelic("obsidian_buckler") && ext.bucklerTimer <= 0) {
      ext.bucklerTimer = 22;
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
      emitExt({ type: "player_hurt", amount: taken, x: player.x, y: player.y });
      dropStyleOnDamage();
    }
    if (player.hp <= 0) {
      // Chrono Pendulum (Mythic): once-per-stage Temporal Rewind!
      if (ext && hasRelic("chrono_pendulum") && !ext.chronoUsedThisStage) {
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
      player.dead = true;
    }
  }

  // --- Enemy helpers ---
  function createEnemy(x, y, type, hpMult, dmgMult) {
    const maxHp = type.hp * hpMult;
    const fireTimer = type.fireCooldown ? type.fireCooldown * (0.5 + rng() * 0.5) : 0;
    const dashTimer = type.dashInterval ? type.dashInterval * (0.3 + rng() * 0.7) : 0;
    const cloneTimer = type.cloneCooldown ? type.cloneCooldown * (0.6 + rng() * 0.8) : 0;
    return {
      uid: nextUid++,
      x,
      y,
      type,
      size: type.size,
      maxHp,
      hp: maxHp,
      speed: type.speed,
      damage: type.damage * dmgMult,
      expValue: type.exp,
      id: type.id,
      boss: Boolean(type.boss),
      miniboss: Boolean(type.miniboss),
      flashTimer: 0,
      ability: type.ability,
      abilityTimer: type.miniboss ? 2.4 : 3,
      telegraphTimer: 0,
      telegraphAngle: 0,
      telegraphKind: null,
      spiralPhase: 0,
      archetype: type.archetype || "chaser",
      ranged: Boolean(type.ranged),
      splitter: Boolean(type.splitter),
      dasher: Boolean(type.dasher),
      shielded: Boolean(type.shielded),
      bomber: Boolean(type.bomber),
      illusionist: Boolean(type.illusionist),
      fireTimer,
      dashTimer,
      dashActive: 0,
      dashAngle: 0,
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
      phase: 1,
      bossAttackIdx: 0,
      bossSubTimer: 0,
      bossChainLeft: 0,
      isBossEcho: false,
      isClone: false,
    };
  }

  function damageEnemy(enemy, damage, weaponId = null, isCrit = false, fromSplash = false, fromEcho = false) {
    let dmg = damage;
    if (ext) {
      // Executioner's Mark Charm: +14%/stack vs Bosses, Mini-Bosses, or enemies < 50% HP
      const execCnt = player.passives.execution?.count || 0;
      if (execCnt > 0 && (enemy.boss || enemy.miniboss || enemy.hp < enemy.maxHp * 0.5)) {
        dmg *= (1 + 0.14 * execCnt);
      }
      // Frostbite Signet: +25% damage vs slowed or stunned enemies
      if (hasRelic("frostbite_signet") && ((enemy.slowTimer > 0) || (enemy.stunTimer > 0))) {
        dmg *= 1.25;
      }
      // Shatterglass Lens: +35% bonus crit damage
      if (isCrit && hasRelic("shatterglass_lens")) {
        dmg *= 1.175;
      }
      // Bloodied Metronome: +35% crit damage during active 1.0s beat window
      if (hasRelic("bloodied_metronome") && ext.metronomePhase < 1.0) {
        if (isCrit) dmg *= 1.175;
        else dmg *= 1.12;
      }
    }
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
      }
    }
    const hpBefore = Math.max(0, enemy.hp);
    enemy.hp -= dmg;
    totalApplied += Math.min(hpBefore, dmg);
    enemy.flashTimer = 0.08;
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
      if (!fromEcho && ext.chainLinks.length) {
        for (let ci = 0; ci < ext.chainLinks.length; ci++) {
          const link = ext.chainLinks[ci];
          if (link.enemies.includes(enemy)) {
            const echoDmg = totalApplied * link.echoPct;
            for (let m = 0; m < link.enemies.length; m++) {
              const peer = link.enemies[m];
              if (peer !== enemy && peer.hp > 0) {
                damageEnemy(peer, echoDmg, "chains", false, true, true);
              }
            }
            break;
          }
        }
      }
      // Shatterglass Lens splash (0.25s ICD, 30% dmg in 65px)
      if (isCrit && !fromSplash && !fromEcho && hasRelic("shatterglass_lens") && ext.shatterIcd <= 0) {
        ext.shatterIcd = 0.25;
        const splashDmg = totalApplied * 0.3;
        const cands = spatial.queryRect(enemy.x, enemy.y, 65);
        for (let i = 0; i < cands.length; i++) {
          const o = cands[i];
          if (o !== enemy && Math.hypot(o.x - enemy.x, o.y - enemy.y) < 65) {
            damageEnemy(o, splashDmg, weaponId, false, true, fromEcho);
          }
        }
        emitExt({ type: "shatter_burst", x: enemy.x, y: enemy.y, radius: 65 });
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
    // Active telegraphed windup -> execute!
    if (e.telegraphTimer > 0) {
      e.telegraphTimer -= dt;
      if (e.telegraphTimer <= 0) {
        const dmgBase = 16 * (sim.enemyDmgMult || 1);
        if (ab === "briar_lunge") {
          e.dashAngle = e.telegraphAngle;
          e.dashActive = 0.55;
          // 6-way radial thorn bolts (blockable by walls!)
          for (let k = 0; k < 6; k++) {
            const a = e.telegraphAngle + (k / 6) * Math.PI * 2;
            sim.enemyProjectiles.push({
              uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * 235, vy: Math.sin(a) * 235,
              damage: dmgBase, life: 3.2, size: 7, shouldRemove: false,
            });
          }
        } else if (ab === "bone_slam") {
          // Ground-slam shockwave ring + regenerate bone shield
          const r = 165;
          if (Math.hypot(player.x - e.x, player.y - e.y) < r && !player.invincible) {
            damagePlayer(dmgBase * 1.35);
          }
          e.shielded = true;
          e.shieldHp = Math.min(e.maxHp * 0.3, (e.shieldHp || 0) + 95);
          emitExt({ type: "miniboss_ring", x: e.x, y: e.y, radius: r, color: "#F2EAD8" });
        } else if (ab === "rime_dash") {
          e.dashAngle = e.telegraphAngle;
          e.dashActive = 0.48;
          // Twin sweeping frost-shard spreads
          for (let k = -2; k <= 2; k++) {
            const a = e.telegraphAngle + k * 0.22;
            sim.enemyProjectiles.push({
              uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260,
              damage: dmgBase, life: 3.0, size: 6, shouldRemove: false,
            });
          }
        } else if (ab === "blood_spiral") {
          e.spiralPhase = (e.spiralPhase || 0) + 0.45;
          for (let k = 0; k < 10; k++) {
            const a = e.spiralPhase + (k / 10) * Math.PI * 2;
            sim.enemyProjectiles.push({
              uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * 215, vy: Math.sin(a) * 215,
              damage: dmgBase, life: 3.6, size: 7, shouldRemove: false,
            });
          }
          if (sim.enemies.length < SIM_CONFIG.MAX_ENEMIES - 2) {
            for (let m = 0; m < 2; m++) {
              const a = extRng() * Math.PI * 2;
              sim.enemies.push(createEnemy(e.x + Math.cos(a) * 60, e.y + Math.sin(a) * 60, ENEMY_DEFS.mage, 1.4, sim.enemyDmgMult || 1));
            }
          }
        } else if (ab === "cinder_mortar") {
          // 3 delayed telegraphed brimstone mortar rings around player
          for (let m = 0; m < 3; m++) {
            const a = extRng() * Math.PI * 2;
            const dist = m === 0 ? 14 : 75 + extRng() * 75;
            ext.bossHazards.push({
              uid: nextUid++,
              x: Math.max(50, Math.min(SIM_CONFIG.ARENA_WIDTH - 50, player.x + Math.cos(a) * dist)),
              y: Math.max(50, Math.min(SIM_CONFIG.ARENA_HEIGHT - 50, player.y + Math.sin(a) * dist)),
              radius: 78,
              fuse: 1.15,
              maxFuse: 1.15,
              damage: dmgBase * 1.4,
              color: "#FF7A3D",
            });
          }
        } else if (ab === "glacial_wave") {
          // Heavy frost-orb barrage + frost shockwave
          for (let k = 0; k < 8; k++) {
            const a = (e.spiralPhase || 0) + (k / 8) * Math.PI * 2;
            sim.enemyProjectiles.push({
              uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * 205, vy: Math.sin(a) * 205,
              damage: dmgBase * 1.1, life: 3.6, size: 8, shouldRemove: false,
            });
          }
          e.spiralPhase = (e.spiralPhase || 0) + 0.35;
          emitExt({ type: "miniboss_ring", x: e.x, y: e.y, radius: 150, color: "#9AE6FF" });
          if (Math.hypot(player.x - e.x, player.y - e.y) < 150 && !player.invincible) damagePlayer(dmgBase * 1.25);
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
      vx = Math.cos(e.dashAngle) * 340 * slowMult;
      vy = Math.sin(e.dashAngle) * 340 * slowMult;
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
    if (e.abilityTimer <= 0 && d < 560) {
      e.abilityTimer = ab === "blood_spiral" ? 3.2 : ab === "rime_dash" ? 2.8 : 3.6;
      e.telegraphAngle = Math.atan2(dy, dx);
      e.telegraphTimer = 0.62;
      e.telegraphKind = ab === "briar_lunge" || ab === "rime_dash" ? "lane" : "ring";
    }
  }

  function updateMainBoss(e, dt, dx, dy, d, tx, ty, slowMult) {
    const dmgBase = 18 * (sim.enemyDmgMult || 1);

    // Phase 2 Enrage Transition (< 50% HP)
    if (e.phase !== 2 && e.hp <= e.maxHp * 0.5) {
      e.phase = 2;
      e.abilityTimer = Math.min(e.abilityTimer, 1.0);
      if (e.id === "necromancer") {
        e.shielded = true;
        e.shieldHp = e.maxHp * 0.18;
      }
      emitExt({ type: "boss_phase2", bossId: e.id, name: e.type.name, x: e.x, y: e.y });
    }
    const p2 = e.phase === 2;
    const tempo = (e.id === "chrono_lich" && p2) ? 1.2 : 1.0;

    // Active telegraph windup -> execute attack
    if (e.telegraphTimer > 0) {
      e.telegraphTimer -= dt * tempo;
      if (e.telegraphTimer <= 0) {
        const atk = e.telegraphKind;
        e.telegraphKind = null;

        if (atk === "reaper_rush") {
          e.dashAngle = e.telegraphAngle;
          e.dashActive = 0.42;
          e.bossChainLeft = p2 ? 1 : 0; // Phase 2: back-and-forth double cross-slash!
          emitExt({ type: "boss_slash", x: e.x, y: e.y, angle: e.dashAngle, length: 280 });
        } else if (atk === "reaper_fan") {
          // 7-bolt crescent arc of curving spectral scythes (wall-blockable!)
          const n = 7;
          for (let k = 0; k < n; k++) {
            const off = (k - (n - 1) / 2) * 0.19;
            const a = e.telegraphAngle + off;
            sim.enemyProjectiles.push({
              uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * 245, vy: Math.sin(a) * 245,
              damage: dmgBase, life: 3.2, size: 8, shouldRemove: false,
              curveRate: -off * 0.55, kind: "scythe",
            });
          }
          if (p2 && sim.enemies.length < SIM_CONFIG.MAX_ENEMIES - 2) {
            for (let m = 0; m < 2; m++) {
              const a = extRng() * Math.PI * 2;
              sim.enemies.push(createEnemy(e.x + Math.cos(a) * 70, e.y + Math.sin(a) * 70, ENEMY_DEFS.ghost, 1.3, sim.enemyDmgMult || 1));
            }
          }
        } else if (atk === "reaper_ring") {
          // 3 delayed expanding death-sigil circles
          for (let m = 0; m < 3; m++) {
            const a = extRng() * Math.PI * 2;
            const dist = m === 0 ? 12 : 82 + extRng() * 64;
            ext.bossHazards.push({
              uid: nextUid++,
              x: Math.max(60, Math.min(SIM_CONFIG.ARENA_WIDTH - 60, player.x + Math.cos(a) * dist)),
              y: Math.max(60, Math.min(SIM_CONFIG.ARENA_HEIGHT - 60, player.y + Math.sin(a) * dist)),
              radius: 76, fuse: 0.85, maxFuse: 0.85, damage: dmgBase * 1.35, color: "#E03E4F",
            });
          }
        } else if (atk === "necro_spiral") {
          // Alternating CW/CCW wall-blockable bone orb curtains (Phase 2: twin cross-spirals)
          const dir = (e.spiralPhase || 0) % 2 === 0 ? 1 : -1;
          e.spiralPhase = (e.spiralPhase || 0) + 1;
          const streams = p2 ? 2 : 1;
          for (let s = 0; s < streams; s++) {
            const cnt = 10;
            const spinDir = s === 0 ? dir : -dir;
            for (let k = 0; k < cnt; k++) {
              const a = (k / cnt) * Math.PI * 2 + e.spiralPhase * 0.35 * spinDir;
              sim.enemyProjectiles.push({
                uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * 205, vy: Math.sin(a) * 205,
                damage: dmgBase, life: 3.8, size: 7, shouldRemove: false,
                curveRate: spinDir * 0.22, kind: "bone",
              });
            }
          }
        } else if (atk === "necro_cage") {
          // Grave Cage: circular ring of bone spikes with ONE clear 75° escape gap!
          ext.bossEffects.push({
            uid: nextUid++,
            kind: "grave_cage",
            x: player.x,
            y: player.y,
            radius: 135,
            gapAngle: extRng() * Math.PI * 2,
            gapHalf: (75 * Math.PI) / 360,
            fuse: 0.9,
            maxFuse: 0.9,
            damage: dmgBase * 1.45,
          });
        } else if (atk === "necro_choir") {
          if (sim.enemies.length < SIM_CONFIG.MAX_ENEMIES - 4) {
            for (let m = 0; m < 4; m++) {
              const a = (m / 4) * Math.PI * 2 + extRng() * 0.3;
              sim.enemies.push(createEnemy(e.x + Math.cos(a) * 75, e.y + Math.sin(a) * 75, ENEMY_DEFS.mage, 1.25, sim.enemyDmgMult || 1));
            }
          }
          if (p2) {
            e.shielded = true;
            e.shieldHp = Math.min(e.maxHp * 0.2, (e.shieldHp || 0) + 180);
          }
        } else if (atk === "void_singularity") {
          ext.bossEffects.push({
            uid: nextUid++,
            kind: "singularity",
            x: Math.max(100, Math.min(SIM_CONFIG.ARENA_WIDTH - 100, (e.x + player.x) * 0.5)),
            y: Math.max(100, Math.min(SIM_CONFIG.ARENA_HEIGHT - 100, (e.y + player.y) * 0.5)),
            radius: 175,
            life: 1.8,
            maxLife: 1.8,
            damage: dmgBase * 1.45,
          });
        } else if (atk === "void_beams") {
          // Rotating Abyssal Beams (4 in P1, 6 in P2), 0.9s telegraph then 2.4s sweep at 35°/s
          ext.bossEffects.push({
            uid: nextUid++,
            kind: "abyssal_beams",
            bossUid: e.uid,
            x: e.x,
            y: e.y,
            count: p2 ? 6 : 4,
            angle: e.telegraphAngle,
            rotSpeed: ((p2 && (e.spiralPhase || 0) % 2 === 1) ? -1 : 1) * (35 * Math.PI) / 180,
            chargeTimer: 0.9,
            maxCharge: 0.9,
            activeTimer: 2.4,
            length: 460,
            damage: dmgBase * 1.15,
            hitIcd: 0,
          });
          e.spiralPhase = (e.spiralPhase || 0) + 1;
        } else if (atk === "void_rifts") {
          // Fast converging diamond void shards from off-angle rifts (wall-blockable)
          for (let r = 0; r < 3; r++) {
            const ra = e.telegraphAngle + (r - 1) * 0.9;
            const rx = Math.max(60, Math.min(SIM_CONFIG.ARENA_WIDTH - 60, player.x + Math.cos(ra) * 280));
            const ry = Math.max(60, Math.min(SIM_CONFIG.ARENA_HEIGHT - 60, player.y + Math.sin(ra) * 280));
            const aim = Math.atan2(player.y - ry, player.x - rx);
            for (let k = -1; k <= 1; k++) {
              const a = aim + k * 0.14;
              sim.enemyProjectiles.push({
                uid: nextUid++, x: rx, y: ry, vx: Math.cos(a) * 275, vy: Math.sin(a) * 275,
                damage: dmgBase, life: 2.6, size: 7, shouldRemove: false, kind: "void",
              });
            }
          }
        } else if (atk === "chrono_fracture") {
          for (let m = 0; m < 3; m++) {
            const a = (m / 3) * Math.PI * 2 + extRng() * 0.5;
            const dist = m === 0 ? 15 : 105 + extRng() * 55;
            ext.bossEffects.push({
              uid: nextUid++,
              kind: "chrono_zone",
              x: Math.max(80, Math.min(SIM_CONFIG.ARENA_WIDTH - 80, player.x + Math.cos(a) * dist)),
              y: Math.max(80, Math.min(SIM_CONFIG.ARENA_HEIGHT - 80, player.y + Math.sin(a) * dist)),
              radius: 92,
              fuse: 0.85,
              maxFuse: 0.85,
              damage: dmgBase * 1.5,
            });
          }
        } else if (atk === "chrono_pendulum") {
          // Clockwork bullet ring that FREEZES mid-air for 0.6s then bursts outward!
          const cnt = p2 ? 16 : 12;
          for (let k = 0; k < cnt; k++) {
            const a = (k / cnt) * Math.PI * 2 + (e.spiralPhase || 0) * 0.2;
            const spd = 210 * tempo;
            sim.enemyProjectiles.push({
              uid: nextUid++, x: e.x, y: e.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
              damage: dmgBase, life: 4.0, size: 7, shouldRemove: false,
              freezeAt: 0.45, frozenTimer: 0.6, origVx: Math.cos(a) * spd * 1.65, origVy: Math.sin(a) * spd * 1.65,
              pendulumState: "flying", kind: "chrono",
            });
          }
          e.spiralPhase = (e.spiralPhase || 0) + 1;
        } else if (atk === "chrono_mirage") {
          // Spawn 2 translucent golden Echo Mirages
          let existingEchoes = 0;
          for (let k = 0; k < sim.enemies.length; k++) if (sim.enemies[k].isBossEcho) existingEchoes++;
          if (existingEchoes < 2) {
            for (let m = 0; m < 2 - existingEchoes; m++) {
              const a = extRng() * Math.PI * 2;
              const echo = createEnemy(
                Math.max(80, Math.min(SIM_CONFIG.ARENA_WIDTH - 80, e.x + Math.cos(a) * 140)),
                Math.max(80, Math.min(SIM_CONFIG.ARENA_HEIGHT - 80, e.y + Math.sin(a) * 140)),
                e.type, 0.2, sim.enemyDmgMult || 1
              );
              echo.boss = false;
              echo.isBossEcho = true;
              echo.hp = Math.max(80, e.maxHp * 0.08);
              echo.maxHp = echo.hp;
              echo.ranged = true;
              echo.fireTimer = 1.1;
              sim.enemies.push(echo);
            }
          }
        }
      }
      if (e.flashTimer > 0) e.flashTimer -= dt;
      return;
    }

    // Movement (including Reaper Scythe Rush dash & Phase 2 double cross-slash)
    let vx = tx * e.speed * slowMult * tempo;
    let vy = ty * e.speed * slowMult * tempo;
    if (e.dashActive > 0) {
      e.dashActive -= dt;
      const rushSpd = p2 ? 560 : 490;
      vx = Math.cos(e.dashAngle) * rushSpd;
      vy = Math.sin(e.dashAngle) * rushSpd;
      if (e.dashActive <= 0 && e.bossChainLeft > 0) {
        e.bossChainLeft--;
        e.telegraphAngle = Math.atan2(player.y - e.y, player.x - e.x);
        e.telegraphTimer = 0.42;
        e.telegraphKind = "reaper_rush";
      }
    }
    e.x = Math.max(e.size + 10, Math.min(SIM_CONFIG.ARENA_WIDTH - e.size - 10, e.x + vx * dt));
    e.y = Math.max(e.size + 10, Math.min(SIM_CONFIG.ARENA_HEIGHT - e.size - 10, e.y + vy * dt));
    if (e.flashTimer > 0) e.flashTimer -= dt;

    // Cycle through the boss's 3 signature attacks
    e.abilityTimer -= dt * tempo;
    if (e.abilityTimer <= 0 && e.dashActive <= 0) {
      const idx = e.bossAttackIdx % 3;
      e.bossAttackIdx++;
      e.telegraphAngle = Math.atan2(dy, dx);
      if (e.id === "reaper") {
        const seq = ["reaper_rush", "reaper_fan", "reaper_ring"];
        e.telegraphKind = seq[idx];
        e.telegraphTimer = idx === 0 ? 0.75 : 0.65;
        e.abilityTimer = p2 ? 2.8 : 3.4;
      } else if (e.id === "necromancer") {
        const seq = ["necro_spiral", "necro_cage", "necro_choir"];
        e.telegraphKind = seq[idx];
        e.telegraphTimer = 0.7;
        e.abilityTimer = p2 ? 3.0 : 3.6;
      } else if (e.id === "void_lord" || e.id === "ice_queen") {
        const seq = ["void_singularity", "void_beams", "void_rifts"];
        e.telegraphKind = seq[idx];
        e.telegraphTimer = idx === 1 ? 0.45 : 0.75; // void_beams has its own 0.9s laser charge
        e.abilityTimer = p2 ? 3.4 : 4.1;
      } else {
        // chrono_lich
        const seq = ["chrono_fracture", "chrono_pendulum", "chrono_mirage"];
        e.telegraphKind = seq[idx];
        e.telegraphTimer = 0.75;
        e.abilityTimer = p2 ? 2.9 : 3.6;
      }
    }
  }

  function updateEnemy(e, dt) {
    const dx = player.x - e.x;
    const dy = player.y - e.y;
    const d = Math.hypot(dx, dy);
    let vx = 0;
    let vy = 0;
    const tx = d > 0.01 ? dx / d : 0;
    const ty = d > 0.01 ? dy / d : 0;

    if (e.slowTimer > 0) e.slowTimer -= dt;
    if (ext && e.blightTimer > 0) {
      e.blightTimer -= dt;
      e.blightTick += dt;
      if (e.blightTick >= 0.45) {
        e.blightTick -= 0.45;
        damageEnemy(e, e.blightDmg, "plague", false, true, false);
      }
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

    if (e.ranged && e.type.keepDistance) {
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
  function getWeaponDamage(w) {
    let base = w.def.baseDamage * (1 + (w.level - 1) * 0.2) * getDamageMult();
    if (isWeaponEvolved(w) && w.def.evolveDamageMult) base *= w.def.evolveDamageMult;
    return base;
  }

  function getWeaponCooldown(w) {
    let cd = w.def.baseCooldown * Math.pow(0.92, w.level - 1) * getCooldownMult();
    if (isWeaponEvolved(w) && w.def.evolveCooldownMult) cd *= w.def.evolveCooldownMult;
    return cd;
  }

  function getWeaponRange(w) {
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
    let n = w.def.projectileCount + Math.floor((w.level - 1) / 2);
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
      let count = w.def.projectileCount + Math.floor((w.level - 1) / 2) + getBonusProjectiles();
      if (isWeaponEvolved(w) && w.id === "knife") count = Math.max(count, 5 + getBonusProjectiles());
      if (isWeaponEvolved(w) && w.id === "magic_wand") count += 2;
      const spreadDeg = count > 1 ? (isWeaponEvolved(w) ? 24 : 14) : 0;
      const target = spatial.findNearest(player.x, player.y, getWeaponRange(w));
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
          const chainCount = evolved ? w.def.chainCount + 2 : w.def.chainCount;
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
      const count = 1 + Math.floor((w.level - 1) / 3) + getBonusProjectiles();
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
      const shells = (evolved ? 3 : (1 + Math.floor((w.level - 1) / 3))) + getBonusProjectiles();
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
    }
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
        const score = (e.ranged ? 220 : 0) + (1 - e.hp / Math.max(1, e.maxHp)) * 140 - dRav;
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
      // Pale Scythe of the Reaper (Boss Mythic): every 8th attack unleashes wide spectral harvest crescent!
      if (ext && w.id !== "garlic" && hasRelic("pale_scythe")) {
        ext.attackCount++;
        if (ext.attackCount >= 8) {
          ext.attackCount = 0;
          const scRange = 170 * getAreaMult();
          const scDmg = getWeaponDamage(w) * 1.4;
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
      const existing = player.weapons.find((w) => w.id === def.id);
      if (existing) {
        if (existing.level < SIM_CONFIG.WEAPON_MAX_LEVEL) live.push({ type: "weapon", id: def.id, data: def, maxed: false });
        else maxed.push({ type: "weapon", id: def.id, data: def, maxed: true });
      } else if (player.weapons.length < SIM_CONFIG.MAX_WEAPONS) {
        live.push({ type: "weapon", id: def.id, data: def, maxed: false });
      }
    }
    const passiveList = ext ? ALL_PASSIVE_DEFS : PASSIVE_DEFS;
    for (let i = 0; i < passiveList.length; i++) {
      const def = passiveList[i];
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

  function pickN(arr, n, randFn = rng) {
    const out = [];
    const copy = arr.slice();
    while (out.length < n && copy.length) {
      const idx = Math.floor(randFn() * copy.length);
      out.push(copy.splice(idx, 1)[0]);
    }
    return out;
  }

  function applyUpgradeChoice(choice) {
    if (choice && !choice.maxed) {
      if (choice.type === "weapon") {
        const existing = player.weapons.find((w) => w.id === choice.id);
        if (existing) existing.level++;
        else player.weapons.push(makeWeapon(choice.data));
      } else {
        const maxStack = choice.data.maxStack || SIM_CONFIG.PASSIVE_MAX_STACK;
        player.passives[choice.id] ??= { def: choice.data, count: 0 };
        if (player.passives[choice.id].count < maxStack) {
          player.passives[choice.id].count++;
          recalculateStats();
        }
      }
    }
    sim.levelUpChoices = null;
    if (ext) ext.levelUpRerollsLeft = 0;
    sim.state = "playing";
    lastTime = now;
  }

  function maybeTriggerLevelUp() {
    if (sim.pendingLevelUps > 0 && sim.state === "playing") {
      sim.pendingLevelUps--;
      sim.state = "levelup";
      const { live, maxed } = buildUpgradePool();
      const picks = pickN(live, 3);
      while (picks.length < 3 && maxed.length) {
        const idx = Math.floor(rng() * maxed.length);
        picks.push(maxed.splice(idx, 1)[0]);
      }
      if (picks.length === 0) {
        player.hp = player.maxHp;
        applyUpgradeChoice(null);
      } else {
        sim.levelUpChoices = picks;
        if (ext) ext.levelUpRerollsLeft = hasRelic("cursed_dice") ? 1 : 0;
      }
    }
  }

  function rerollLevelUpChoices() {
    if (!ext || sim.state !== "levelup" || !sim.levelUpChoices || ext.levelUpRerollsLeft <= 0) {
      return { ok: false };
    }
    ext.levelUpRerollsLeft--;
    const prevIds = new Set(sim.levelUpChoices.map((c) => `${c.type}:${c.id}`));
    const { live, maxed } = buildUpgradePool();
    const freshLive = live.filter((c) => !prevIds.has(`${c.type}:${c.id}`));
    const pool = freshLive.length >= 3 ? freshLive : live;
    const picks = pickN(pool, 3, extRng);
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
        if (Math.hypot(cands[i].x - p.x, cands[i].y - p.y) < p.explodeRadius) {
          damageEnemy(cands[i], p.damage * 0.6, p.id, false);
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
    // Mirror Cloak Relic: fire piercing 320%-damage spectral counter-lance back at attacker (2.0s ICD)
    if (hasRelic("mirror_cloak") && ext.mirrorCloakIcd <= 0) {
      ext.mirrorCloakIcd = 2.0;
      let tx = attackerX;
      let ty = attackerY;
      if (tx === null || ty === null) {
        const near = spatial.findNearest(player.x, player.y, 480);
        if (near) { tx = near.x; ty = near.y; }
        else { tx = player.x + ext.lastFacingX * 200; ty = player.y + ext.lastFacingY * 200; }
      }
      const ang = Math.atan2(ty - player.y, tx - player.x);
      const spd = 820;
      sim.projectiles.push({
        uid: nextUid++, x: player.x, y: player.y, startX: player.x, startY: player.y,
        angle: ang, def: { id: "mirror_lance" }, damage: 64 * getDamageMult(), level: 5,
        size: 10, speed: spd, piercing: true, homing: false, arc: false, boomerang: false,
        explode: false, explodeRadius: 0, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        life: 1.6, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: 620,
        id: "mirror_lance", isDuplicate: true,
      });
      emitExt({ type: "mirror_lance", x: player.x, y: player.y, angle: ang });
    }
  }

  function activateAltar(altar, timeDiff) {
    if (!ext) return;
    ext.altarsClaimed++;
    addStylePoints(95, { reason: "altar" });
    const durMult = hasRelic("ashen_hourglass") ? 1.25 : 1;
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
              e.x = Math.max(24, Math.min(SIM_CONFIG.ARENA_WIDTH - 24, e.x + (dx / dist) * 28));
              e.y = Math.max(24, Math.min(SIM_CONFIG.ARENA_HEIGHT - 24, e.y + (dy / dist) * 28));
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
      const target = spatial.findNearest(wisp.x, wisp.y, 520);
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

    // 6. Heart of the Void (Boss Mythic): every 11s gravity well
    if (hasRelic("void_heart")) {
      ext.voidPulseTimer -= dt;
      if (ext.voidPulseTimer <= 0) {
        ext.voidPulseTimer = 11.0;
        const vr = 230 * getAreaMult();
        const vdmg = 52 * getDamageMult();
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

    // 7. Mini-Boss & Main-Boss Ground Hazards
    for (let i = ext.bossHazards.length - 1; i >= 0; i--) {
      const hz = ext.bossHazards[i];
      hz.fuse -= dt;
      if (hz.fuse <= 0) {
        if (Math.hypot(player.x - hz.x, player.y - hz.y) < hz.radius && !player.invincible) {
          damagePlayer(hz.damage);
        }
        emitExt({ type: "mortar_blast", x: hz.x, y: hz.y, radius: hz.radius, evolved: false });
        ext.bossHazards.splice(i, 1);
      }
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
      }
    }

    // 8. Soul Shards pickup & magnet pull
    const mag = getMagnetRange() * 1.15;
    for (let i = ext.soulOrbs.length - 1; i >= 0; i--) {
      const s = ext.soulOrbs[i];
      s.life -= dt;
      if (s.life <= 0) { ext.soulOrbs.splice(i, 1); continue; }
      const dx = player.x - s.x;
      const dy = player.y - s.y;
      const d = Math.hypot(dx, dy);
      if (d < SIM_CONFIG.PICKUP_DISTANCE + 4) {
        const gained = addSouls(s.value);
        // Alchemist's Coin Relic: collecting Soul Shards grants stacking +3% attack speed (max +24%, 5s)
        if (hasRelic("alchemist_coin")) {
          ext.alchemistStacks = Math.min(8, ext.alchemistStacks + 1);
          ext.alchemistTimer = 5.0;
        }
        emitExt({ type: "soul_pickup", x: s.x, y: s.y, amount: gained });
        ext.soulOrbs.splice(i, 1);
        continue;
      }
      if (d < mag || s.harvested) {
        const maxPull = s.harvested ? 840 : 600;
        s.magnetSpeed = Math.min(s.magnetSpeed + 900 * dt, maxPull);
        s.x += (dx / d) * s.magnetSpeed * dt;
        s.y += (dy / d) * s.magnetSpeed * dt;
      }
    }

    // 9. Treasure Chest discovery (550px) & opening (42px) — Casino Roulette + 15% Double Blessing Jackpot!
    for (let i = 0; i < ext.chests.length; i++) {
      const c = ext.chests[i];
      if (c.opened) continue;
      const d = Math.hypot(player.x - c.x, player.y - c.y);
      if (!c.discovered && d <= 550) c.discovered = true;
      if (d <= 42 && !ext.pendingChest && !ext.inShop) {
        c.opened = true;
        const prevSouls = ext.souls;
        const baseChestSouls = Math.round((c.bonusSouls || 22) * (hasRelic("gravedigger_shovel") ? 1.4 : 1));
        const isJackpot = c.tier === "standard" && extRng() < 0.15;
        const jackpotBonus = isJackpot ? (24 + Math.floor(extRng() * 15)) : 0;
        const soulsGained = addSouls(baseChestSouls + jackpotBonus);
        let rolledRelic = null;
        if (c.fixedRelicId && !ext.relicSet.has(c.fixedRelicId)) {
          rolledRelic = RELIC_BY_ID[c.fixedRelicId] || null;
        } else if (ext.relics.length < ext.maxRelics) {
          const prefRarity = c.tier === "gilded" ? (extRng() < 0.65 ? "rare" : "common") : (extRng() < 0.35 ? "rare" : "common");
          rolledRelic = rollRelic(prefRarity);
        }
        let jackpotWeapon = null;
        if (isJackpot) {
          const upgradable = player.weapons.filter((w) => w.level < SIM_CONFIG.WEAPON_MAX_LEVEL);
          if (upgradable.length) {
            const pick = upgradable[Math.floor(extRng() * upgradable.length)];
            jackpotWeapon = { id: pick.id, fromLevel: pick.level, toLevel: pick.level + 1 };
          }
        }
        ext.pendingChest = {
          uid: c.uid,
          x: c.x,
          y: c.y,
          tier: c.tier,
          prevSouls,
          soulsGained,
          relic: rolledRelic,
          jackpot: isJackpot,
          jackpotWeapon,
        };
        emitExt({
          type: "chest_open", x: c.x, y: c.y, tier: c.tier,
          soulsGained, relicId: rolledRelic?.id || null, jackpot: isJackpot,
        });
        break;
      }
    }

    // 10. Sanctum Portal entry -> The Hollow Market (End-of-Level Shopkeeper)
    if (ext.portal && !ext.inShop && !ext.pendingChest) {
      if (Math.hypot(player.x - ext.portal.x, player.y - ext.portal.y) <= 46) {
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
        const mb = createEnemy(mx, my, mbDef, hpMult, dmgMult);
        sim.enemies.push(mb);
        emitExt({ type: "miniboss_spawn", id: mbDef.id, name: mbDef.name, x: mx, y: my, color: mbDef.color });
      }
    };
    spawnMB("w5", mbSpec.w5, 135);
    spawnMB("w8", mbSpec.w8, 225);
  }

  // --- Main fixed-step update ---
  function update(dt) {
    sim.gameTime += dt;
    if (ext) ext.totalRunTime += dt;

    const timeDiff = 1 + Math.floor(sim.gameTime / 60) * 0.3;
    const descentHp = ext ? (1 + ext.descentLevel * 0.35) : 1;
    const descentDmg = ext ? (1 + ext.descentLevel * 0.2) : 1;
    const hpMult = diffDef.hpMult * timeDiff * stageDef.enemyHpMult * descentHp;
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
      if (ext.bucklerTimer > 0) ext.bucklerTimer = Math.max(0, ext.bucklerTimer - dt);
      if (ext.shatterIcd > 0) ext.shatterIcd = Math.max(0, ext.shatterIcd - dt);
      if (ext.decoyIcd > 0) ext.decoyIcd = Math.max(0, ext.decoyIcd - dt);
      if (ext.prismIcd > 0) ext.prismIcd = Math.max(0, ext.prismIcd - dt);
      if (ext.wispIcd > 0) ext.wispIcd = Math.max(0, ext.wispIcd - dt);
      if (ext.mirrorCloakIcd > 0) ext.mirrorCloakIcd = Math.max(0, ext.mirrorCloakIcd - dt);
      if (ext.wallBaitIcd > 0) ext.wallBaitIcd = Math.max(0, ext.wallBaitIcd - dt);
      if (ext.styleDropFlash > 0) ext.styleDropFlash = Math.max(0, ext.styleDropFlash - dt);
      if (ext.alchemistTimer > 0) {
        ext.alchemistTimer -= dt;
        if (ext.alchemistTimer <= 0) { ext.alchemistTimer = 0; ext.alchemistStacks = 0; }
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
          chronoSlow = 0.55; // 45% slow inside Temporal Fracture Zone
          break;
        }
      }
    }
    const speed = SIM_CONFIG.PLAYER_SPEED * getSpeedMult() * stageDef.playerSpeedMult * chronoSlow;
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

    for (let i = 0; i < player.weapons.length; i++) updateWeapon(player.weapons[i], dt);

    if (player.invincible) {
      player.invincibleTimer -= dt;
      if (player.invincibleTimer <= 0) player.invincible = false;
    }

    const regen = passiveSum("hpRegen");
    if (regen) healPlayer(regen * dt, "regen");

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

      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d < e.size + player.size) {
        if (ext && ext.dashTimer > 0) {
          triggerPerfectDodge(e.x, e.y);
        } else if (!player.invincible) {
          damagePlayer(e.damage);
        }
      }

      if (e.hp <= 0) {
        sim.kills++;
        if (ext) {
          // DMC Style Score on kill!
          const styleBase = e.boss ? 400 : e.miniboss ? 180 : (e.id === "golem" || e.id === "bomber" || e.id === "illusionist" ? 35 : 14);
          addStylePoints(styleBase, { reason: e.boss ? "boss_kill" : "kill" });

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

          // Vampire Fang: every 14th kill restores +4 HP
          if (hasRelic("vampire_fang")) {
            ext.vampireKills++;
            if (ext.vampireKills >= 14) {
              ext.vampireKills = 0;
              healPlayer(4, "vampire_fang");
            }
          }
          // Crown of the Ash Sovereign (Boss Mythic): 14% chance to raise hunting wisp (max 4, 0.5s ICD)
          if (hasRelic("ash_crown") && ext.wisps.length < 4 && ext.wispIcd <= 0 && extRng() < 0.14) {
            ext.wispIcd = 0.5;
            ext.wisps.push({
              uid: nextUid++, x: e.x, y: e.y, life: 4.5, maxLife: 4.5, damage: 42 * getDamageMult(),
            });
          }

          // Souls & Chest / Portal drops
          if (e.boss) {
            ext.bossesSlain++;
            const bossSouls = 120 + Math.floor(extRng() * 41);
            spawnSoulBurst(e.x, e.y, bossSouls, 12);
            const mythicId = BOSS_MYTHIC_BY_BOSS[e.id] || "pale_scythe";
            spawnChestAt(e.x, e.y, {
              tier: "mythic",
              fixedRelicId: mythicId,
              bonusSouls: 25,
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
            const mbSouls = (e.type.soulsMin || 45) + Math.floor(extRng() * ((e.type.soulsMax || 60) - (e.type.soulsMin || 45) + 1));
            spawnSoulBurst(e.x, e.y, mbSouls, 8);
            spawnChestAt(e.x, e.y, {
              tier: "gilded",
              bonusSouls: 18,
              alwaysVisible: true,
            });
            emitExt({ type: "miniboss_kill", id: e.id, name: e.type.name, x: e.x, y: e.y });
          } else if (e.id === "golem" || e.id === "bomber" || e.id === "illusionist") {
            spawnSoulBurst(e.x, e.y, 6 + Math.floor(extRng() * 5), 2);
          } else if (extRng() < 0.18) {
            spawnSoulBurst(e.x, e.y, 1 + (extRng() < 0.45 ? 1 : 0), 1);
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

      if (d > SIM_CONFIG.DESPAWN_RADIUS && !e.boss && !e.miniboss) {
        sim.enemies.splice(i, 1);
      }
    }

    // 5. Projectiles
    for (let i = sim.projectiles.length - 1; i >= 0; i--) {
      const p = sim.projectiles[i];
      if (p.homing && p.hitEnemies.size === 0) {
        const target = spatial.findNearest(p.x, p.y, 9999);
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
      if (p.arc) p.vy += 420 * dt;
      if (p.boomerang) {
        const d = Math.hypot(p.x - p.startX, p.y - p.startY);
        if (d > p.maxDist * 0.5) {
          const ra = crAtan2(player.y - p.y, player.x - p.x);
          p.vx = crCos(ra) * p.speed;
          p.vy = crSin(ra) * p.speed;
        }
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.travelDist += Math.hypot(p.vx, p.vy) * dt;
      p.life -= dt;
      // Extended wall interactions: Crossbow ricochets off walls; physical bolts impact walls
      if (ext && ext.walls.length && !p.boomerang && p.id !== "soul_spark" && p.id !== "mirror_lance") {
        const wHit = circleHitsWall(p.x, p.y, p.size * 0.65, ext.walls);
        if (wHit) {
          if (p.id === "crossbow" && p.bouncesLeft > 0) {
            p.bouncesLeft--;
            const dot = p.vx * wHit.nx + p.vy * wHit.ny;
            p.vx -= 2 * dot * wHit.nx;
            p.vy -= 2 * dot * wHit.ny;
            p.angle = Math.atan2(p.vy, p.vx);
            p.x += wHit.nx * (p.size + 4);
            p.y += wHit.ny * (p.size + 4);
            p.hitEnemies.clear();
            emitExt({ type: "wall_ricochet", x: p.x, y: p.y, angle: p.angle, evolved: p.level >= 5 });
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
          if (mir.dupIcd <= 0 && Math.hypot(p.x - mir.x, p.y - mir.y) <= 36) {
            mir.dupIcd = 0.5;
            const dupAng = p.angle + (extRng() < 0.5 ? 0.14 : -0.14);
            sim.projectiles.push({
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
            });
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
        const dp = Math.hypot(p.x - player.x, p.y - player.y);
        if (dp < 24 && p.travelDist > 60) {
          onProjectileEnd(p);
          p.shouldRemove = true;
        }
      }
      if (p.shouldRemove) {
        sim.projectiles.splice(i, 1);
        continue;
      }

      const range = p.size + 32;
      const cands = spatial.queryRect(p.x, p.y, range);
      for (let j = 0; j < cands.length; j++) {
        const enemy = cands[j];
        if (p.hitEnemies.has(enemy)) continue;
        const d = Math.hypot(p.x - enemy.x, p.y - enemy.y);
        if (d < enemy.size + p.size) {
          let dmg = p.damage;
          const chance = getCritChance() + (p.def?.evolveBonusCrit && p.level >= 5 ? p.def.evolveBonusCrit : 0);
          let isCrit = false;
          if (chance > 0 && rng() < chance) {
            dmg *= 2 * (p.critBonusMult || 1);
            isCrit = true;
          }
          damageEnemy(enemy, dmg, p.id, isCrit);
          if (ext) emitExt({ type: "proj_hit", weaponId: p.id, x: p.x, y: p.y, angle: p.angle, evolved: p.level >= 5 });
          p.hitEnemies.add(enemy);
          if (!p.piercing) {
            onProjectileEnd(p);
            p.shouldRemove = true;
            break;
          }
        }
      }
    }

    // 6. Enemy projectiles
    for (let i = sim.enemyProjectiles.length - 1; i >= 0; i--) {
      const ep = sim.enemyProjectiles[i];
      if (ext && ep.pendulumState) {
        if (ep.pendulumState === "flying") {
          ep.freezeAt -= dt;
          if (ep.freezeAt <= 0) {
            ep.pendulumState = "frozen";
            ep.vx = 0;
            ep.vy = 0;
          }
        } else if (ep.pendulumState === "frozen") {
          ep.frozenTimer -= dt;
          if (ep.frozenTimer <= 0) {
            ep.pendulumState = "burst";
            ep.vx = ep.origVx;
            ep.vy = ep.origVy;
          }
        }
      }
      if (ext && ep.curveRate && ep.pendulumState !== "frozen") {
        const ang = Math.atan2(ep.vy, ep.vx) + ep.curveRate * dt;
        const spd = Math.hypot(ep.vx, ep.vy);
        ep.vx = Math.cos(ang) * spd;
        ep.vy = Math.sin(ang) * spd;
      }
      ep.x += ep.vx * dt;
      ep.y += ep.vy * dt;
      ep.life -= dt;
      if (ep.life <= 0) {
        ep.shouldRemove = true;
      } else if (ext && ext.walls.length && circleHitsWall(ep.x, ep.y, ep.size * 0.8, ext.walls)) {
        // TRUE TACTICAL COVER: Enemy projectiles shatter against procedural walls!
        emitExt({ type: "wall_block", x: ep.x, y: ep.y });
        if (ext.wallBaitIcd <= 0 && Math.hypot(ep.x - player.x, ep.y - player.y) < 180) {
          ext.wallBaitIcd = 0.65;
          addStylePoints(18, { reason: "wall_bait" });
        }
        ep.shouldRemove = true;
      } else {
        const d = Math.hypot(ep.x - player.x, ep.y - player.y);
        if (d < player.size + ep.size) {
          if (ext && ext.dashTimer > 0) {
            triggerPerfectDodge(ep.x - ep.vx * 0.25, ep.y - ep.vy * 0.25);
          } else {
            if (!player.invincible) damagePlayer(ep.damage);
            ep.shouldRemove = true;
          }
        }
      }
      if (ep.shouldRemove) sim.enemyProjectiles.splice(i, 1);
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

    // 8. XP Orbs
    for (let i = sim.expOrbs.length - 1; i >= 0; i--) {
      const o = sim.expOrbs[i];
      o.life -= dt;
      if (o.life <= 0) {
        sim.expOrbs.splice(i, 1);
        continue;
      }
      const dx = player.x - o.x;
      const dy = player.y - o.y;
      const d = Math.hypot(dx, dy);
      const mag = getMagnetRange();
      if (d < SIM_CONFIG.PICKUP_DISTANCE) {
        gainExp(o.value);
        // Soul Prism Relic: every 6th XP crystal grants +1 Soul & releases a homing soul spark
        if (ext && hasRelic("soul_prism")) {
          ext.prismXpCount++;
          if (ext.prismXpCount >= 6) {
            ext.prismXpCount = 0;
            const g = addSouls(1);
            emitExt({ type: "soul_pickup", x: player.x, y: player.y, amount: g });
            if (ext.prismIcd <= 0) {
              ext.prismIcd = 0.4;
              const tgt = spatial.findNearest(player.x, player.y, 480);
              const ang = tgt ? Math.atan2(tgt.y - player.y, tgt.x - player.x) : Math.atan2(ext.lastFacingY, ext.lastFacingX);
              sim.projectiles.push({
                uid: nextUid++, x: player.x, y: player.y, startX: player.x, startY: player.y,
                angle: ang, def: { id: "soul_spark" }, damage: 22 * getDamageMult(), level: 1,
                size: 7, speed: 500, piercing: false, homing: true, arc: false, boomerang: false,
                explode: false, explodeRadius: 0, vx: Math.cos(ang) * 500, vy: Math.sin(ang) * 500,
                life: 2.2, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: 520, id: "soul_spark",
              });
            }
          }
        }
        sim.expOrbs.splice(i, 1);
        continue;
      }
      if (d < mag || (ext && o.harvested)) {
        const maxPull = ext && o.harvested ? 820 : 560;
        const accel = ext && o.harvested ? 1200 : 600;
        o.magnetSpeed = Math.min(o.magnetSpeed + accel * dt, maxPull);
        o.x += (dx / d) * o.magnetSpeed * dt;
        o.y += (dy / d) * o.magnetSpeed * dt;
      }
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
      const channelSec = hasRelic("ashen_hourglass") ? 1.2 : 2.0;
      for (let i = ext.altars.length - 1; i >= 0; i--) {
        const a = ext.altars[i];
        const d = Math.hypot(player.x - a.x, player.y - a.y);
        if (d <= a.radius) {
          a.progress = Math.min(1, a.progress + dt / channelSec);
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
    const descentSpawn = ext ? (1 + ext.descentLevel * 0.15) : 1;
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
      const def = ENEMY_DEFS[pick] || ENEMY_DEFS.bat;
      const angle = rng() * Math.PI * 2;
      const dist = SIM_CONFIG.SPAWN_RADIUS + rng() * 120;
      sim.enemies.push(createEnemy(player.x + crCos(angle) * dist, player.y + crSin(angle) * dist, def, hpMult, dmgMult));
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
        sim.enemies.push(createEnemy(bx, by, boss, hpMult, dmgMult));
      }
    }

    // 11. Camera follow
    updateCamera();
  }

  // Initial camera snap at run start
  updateCamera();

  function step({ dt = 0, keys = "", moveVec = null, pick = null, dash = false } = {}) {
    now = now + dt;
    heldKeys = keys || "";
    analogVec = moveVec ? { x: moveVec.x || 0, y: moveVec.y || 0 } : { x: 0, y: 0 };
    if (ext) ext.events.length = 0;

    if (ext && dash && sim.state === "playing" && !player.dead && ext.dashCooldown <= 0 && ext.dashTimer <= 0) {
      const mv = getMoveVector();
      const ml = Math.hypot(mv.x, mv.y);
      if (ml > 0.05) {
        ext.dashDirX = mv.x / ml;
        ext.dashDirY = mv.y / ml;
      } else {
        ext.dashDirX = ext.lastFacingX;
        ext.dashDirY = ext.lastFacingY;
      }
      ext.dashTimer = ext.dashDuration;
      ext.dashMaxCooldown = getDashMaxCooldown();
      ext.dashCooldown = ext.dashMaxCooldown;
      ext.perfectDodgeTriggered = false;
      // Shadow Decoy Bell Relic: leave exploding spectral decoy on dash (8s ICD)
      if (hasRelic("shadow_decoy_bell") && ext.decoyIcd <= 0) {
        ext.decoyIcd = 8.0;
        ext.decoys.push({
          uid: nextUid++, x: player.x, y: player.y, life: 2.5, maxLife: 2.5,
          radius: 78 * getAreaMult(), damage: 52 * getDamageMult(),
        });
      }
      emitExt({ type: "dash", x: player.x, y: player.y, dx: ext.dashDirX, dy: ext.dashDirY });
    }

    if (pick !== undefined && pick !== null && sim.state === "levelup" && sim.levelUpChoices && sim.levelUpChoices[pick]) {
      applyUpgradeChoice(sim.levelUpChoices[pick]);
    }

    if (sim.state !== "playing" && sim.state !== "levelup") return snapshot();
    if (ext && (ext.pendingChest || ext.inShop)) {
      lastTime = now;
      return snapshot();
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

    return snapshot();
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
      if (w && w.level < SIM_CONFIG.WEAPON_MAX_LEVEL) w.level++;
    }
    addStylePoints(pc.jackpot ? 130 : 90, { reason: "relic" });
    lastTime = now;
    return { ...pc, granted };
  }

  function shopBuyRelic(idx) {
    if (!ext || !ext.inShop || !ext.shop) return { ok: false, reason: "closed" };
    const slot = ext.shop.relics[idx];
    if (!slot || slot.sold) return { ok: false, reason: "sold" };
    if (ext.relics.length >= ext.maxRelics) return { ok: false, reason: "full" };
    if (ext.souls < slot.price) return { ok: false, reason: "souls" };
    const def = RELIC_BY_ID[slot.relicId];
    if (!def || def.rarity === "mythic") return { ok: false, reason: "invalid" };
    ext.souls -= slot.price;
    slot.sold = true;
    grantRelic(def.id);
    return { ok: true, relic: def };
  }

  function shopBuyHeal() {
    if (!ext || !ext.inShop || !ext.shop) return { ok: false, reason: "closed" };
    if (ext.shop.healBought) return { ok: false, reason: "sold" };
    if (ext.souls < ext.shop.healPrice) return { ok: false, reason: "souls" };
    ext.souls -= ext.shop.healPrice;
    ext.shop.healBought = true;
    const prev = player.hp;
    healPlayer(player.maxHp * 0.5, "shop");
    return { ok: true, healed: Math.round(player.hp - prev) };
  }

  function shopBuyWhetstone() {
    if (!ext || !ext.inShop || !ext.shop) return { ok: false, reason: "closed" };
    if (ext.souls < ext.shop.whetstonePrice) return { ok: false, reason: "souls" };
    const upgradable = player.weapons.filter((w) => w.level < SIM_CONFIG.WEAPON_MAX_LEVEL);
    if (!upgradable.length) return { ok: false, reason: "maxed" };
    ext.souls -= ext.shop.whetstonePrice;
    const pick = upgradable[Math.floor(extRng() * upgradable.length)];
    pick.level++;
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
      level: player.level,
      exp: player.exp,
      expToNext: player.expToNext,
      hp: player.hp,
      maxHp: player.maxHp,
      kills: sim.kills,
      weapons: player.weapons.map((w) => ({ id: w.id, level: w.level })),
      passives,
      relics: ext ? ext.relics.slice() : [],
      souls: ext ? ext.souls : 0,
      totalSoulsEarned: ext ? ext.totalSoulsEarned : 0,
      stylePeakRankIdx: ext ? ext.stylePeakRankIdx : 0,
      styleTotalScore: ext ? ext.styleTotalScore : 0,
      altarsClaimed: ext ? ext.altarsClaimed : 0,
      perfectDodges: ext ? ext.perfectDodges : 0,
      damageByWeapon: ext ? { ...ext.damageByWeapon } : {},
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
    claimPendingChest,
    rerollLevelUpChoices,
    addStylePoints,
    dropStyleOnDamage,
    shopBuyRelic,
    shopBuyHeal,
    shopBuyWhetstone,
    shopReroll,
    exportCarryOver,
    grantRelic,
    openHollowMarket,
  };
}
