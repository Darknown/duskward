// Expanded Roguelike Content Catalog, RoR2 Stack Math & Zero-Redundancy Diff Engine for DUSKWARD (extended: true only).
// Zero DOM dependencies. Imported by dist/sim.js, dist/sprites.js, dist/renderer.js, dist/app.js.

export const STAGE_ORDER = Object.freeze(["forest", "crypt", "tundra"]);
export const EXT_MAX_WEAPON_LV = 10;

// Curated starter-viable pool for the in-game 00:00 "CHOOSE YOUR ARMAMENT" draft
export const STARTER_WEAPON_POOL = Object.freeze([
  "whip",
  "retro_blaster",
  "crossbow",
  "sawblade",
  "tome",
  "familiar",
  "knife",
  "magic_wand",
  "boomerang",
  "railgun",
  "soul_drain",
  "censer",
  "glaive",
  "katana",
  "dice",
  "ossuary_arc",
  "daggers",
  "gauntlet",
  "nanobomb",
]);

// ---------------------------------------------------------------------------
// Risk of Rain 2 Anti-Breakage Scaling Helpers
// ---------------------------------------------------------------------------
export function hyperbolic(n, k) {
  if (!n || n <= 0) return 0;
  return 1 - 1 / (1 + k * n);
}

export function softLinear(n, perStack, tailRatio = 0.55) {
  if (!n || n <= 0) return 0;
  if (n <= 3) return n * perStack;
  return (3 + (n - 3) * tailRatio) * perStack;
}

export function sqrtScale(n, c) {
  if (!n || n <= 0) return 1;
  return 1 + c * Math.sqrt(n);
}

// ---------------------------------------------------------------------------
// Continuous "Night Escalation" Difficulty Tiers (RoR2 Timer Pressure)
// ---------------------------------------------------------------------------
export const NIGHT_ESCALATION_TIERS = Object.freeze([
  Object.freeze({ id: "Dusk", from: 0, color: "#9AA7B8" }),
  Object.freeze({ id: "Gloaming", from: 90, color: "#5EEAD4" }),
  Object.freeze({ id: "Dread", from: 180, color: "#F5C451" }),
  Object.freeze({ id: "Torment", from: 270, color: "#FF7A3D" }),
  Object.freeze({ id: "Abyssal", from: 390, color: "#E03E4F" }),
  Object.freeze({ id: "Eclipse", from: 540, color: "#C056FF" }),
]);

export function getNightEscalation(totalTimeSec = 0, isNightmare = false) {
  const t = Math.max(0, totalTimeSec || 0);
  const steps30 = Math.floor(t / 30);
  const mins = t / 60;
  let tier = NIGHT_ESCALATION_TIERS[0];
  for (let i = NIGHT_ESCALATION_TIERS.length - 1; i >= 0; i--) {
    if (t >= NIGHT_ESCALATION_TIERS[i].from) {
      tier = NIGHT_ESCALATION_TIERS[i];
      break;
    }
  }
  return {
    id: tier.id,
    color: tier.color,
    steps30,
    hpMult: isNightmare ? (1 + mins * 0.22) : (1 + steps30 * 0.08),
    dmgMult: isNightmare ? (1 + mins * 0.11) : (1 + steps30 * 0.04),
    championChance: Math.min(0.28, (isNightmare ? 0.08 : 0.05) + steps30 * 0.015),
  };
}

// ---------------------------------------------------------------------------
// Under-the-Hood RoR2 Weapon Proc Coefficients (never exposed as UI jargon)
// ---------------------------------------------------------------------------
export const WEAPON_PROC_COEFFS = Object.freeze({
  whip: 1.0,
  crossbow: 1.0,
  mortar: 1.0,
  guillotine: 1.0,
  railgun: 1.0,
  mine: 0.9,
  bell: 0.9,
  censer: 0.85,
  lightning: 0.8,
  frost_nova: 0.8,
  magic_wand: 0.75,
  boomerang: 0.75,
  sawblade: 0.75,
  knife: 0.7,
  tome: 0.7,
  chains: 0.65,
  familiar: 0.6,
  totem: 0.45,
  retro_blaster: 0.4,
  mirror: 0.4,
  orbit: 0.35,
  plague: 0.35,
  soul_drain: 0.3,
  garlic: 0.25,
  // 15 v1.2 Expansion Weapons
  dice: 0.85,
  blackhole: 0.35,
  katana: 0.8,
  flamewalker: 0.3,
  aegis: 0.7,
  frostwalker: 0.5,
  ossuary_arc: 0.75,
  daggers: 0.65,
  glaive: 0.8,
  starfall: 1.0,
  epidemic: 0.55,
  rocket: 0.9,
  gauntlet: 1.0,
  turret: 0.55,
  nanobomb: 0.5,
  // Sub-projectiles / Relic procs
  frost_splinter: 0.35,
  aegis_bolt: 0.6,
  rocket_bomblet: 0.45,
  atg_missile: 0.0,
  soul_spark: 0.35,
  mirror_lance: 0.8,
  bone_needle: 0.3,
});

export function getWeaponProcCoeff(weaponId) {
  if (!weaponId) return 0.5;
  const v = WEAPON_PROC_COEFFS[weaponId];
  return v !== undefined ? v : 0.65;
}

// ---------------------------------------------------------------------------
// Devil May Cry Gothic Style Ranks (D -> SSS)
// ---------------------------------------------------------------------------
export const STYLE_RANKS = Object.freeze([
  Object.freeze({ id: "D", name: "DISMAL", min: 0, max: 100, color: "#8E9AAB", decay: 16, xpMult: 1.0, soulMult: 1.0, speedMult: 1.0, atkSpeedMult: 1.0 }),
  Object.freeze({ id: "C", name: "CRUEL", min: 100, max: 230, color: "#D8DEE9", decay: 22, xpMult: 1.0, soulMult: 1.0, speedMult: 1.0, atkSpeedMult: 1.0 }),
  Object.freeze({ id: "B", name: "BRUTAL", min: 230, max: 400, color: "#4FD1C5", decay: 30, xpMult: 1.05, soulMult: 1.0, speedMult: 1.0, atkSpeedMult: 1.0 }),
  Object.freeze({ id: "A", name: "ANARCHIC", min: 400, max: 620, color: "#E03E4F", decay: 40, xpMult: 1.1, soulMult: 1.1, speedMult: 1.04, atkSpeedMult: 1.0 }),
  Object.freeze({ id: "S", name: "SAVAGE!", min: 620, max: 900, color: "#FF5A36", decay: 54, xpMult: 1.15, soulMult: 1.2, speedMult: 1.06, atkSpeedMult: 1.0 }),
  Object.freeze({ id: "SS", name: "SADISTIC!!", min: 900, max: 1250, color: "#C056FF", decay: 72, xpMult: 1.22, soulMult: 1.3, speedMult: 1.09, atkSpeedMult: 1.0 }),
  Object.freeze({ id: "SSS", name: "SOVEREIGN", min: 1250, max: 1600, color: "#FFD166", decay: 95, xpMult: 1.3, soulMult: 1.4, speedMult: 1.12, atkSpeedMult: 1.1 }),
]);

export function getStyleRankIndex(pts) {
  for (let i = STYLE_RANKS.length - 1; i >= 0; i--) {
    if (pts >= STYLE_RANKS[i].min) return i;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// 13 Extended Weapons (+ 11 Base = 24 Weapons Total)
// Ultra-tight 4-7 word mechanic hook + 1-line evolution summary
// ---------------------------------------------------------------------------
export const EXT_WEAPON_DEFS = Object.freeze([
  Object.freeze({
    id: "censer",
    name: "Cinder Censer",
    evolveName: "Purgatory Thurible",
    shortHook: "Swings fire arcs leaving burning pools.",
    evolveShort: "Twin 360° censers · slowing hellfire",
    baseDamage: 18,
    baseCooldown: 1.65,
    baseRange: 112,
    projectileCount: 1,
    piercing: true,
    type: "censer",
    burnDuration: 3.0,
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "crossbow",
    name: "Spectral Crossbow",
    evolveName: "Phantom Ballista",
    shortHook: "Ricochets sniper bolts off cover walls.",
    evolveShort: "Piercing rail-bolts · 4× wall bounces",
    baseDamage: 26,
    baseCooldown: 1.35,
    baseRange: 520,
    projectileCount: 1,
    piercing: false,
    type: "crossbow",
    speed: 740,
    bounces: 2,
    evolveLevel: EXT_MAX_WEAPON_LV,
    evolveBonusCrit: 0.12,
  }),
  Object.freeze({
    id: "bell",
    name: "Graveyard Bells",
    evolveName: "Cathedral Requiem",
    shortHook: "Stuns clusters and clears enemy bullets.",
    evolveShort: "Triple bell tolls · executes <15% HP",
    baseDamage: 28,
    baseCooldown: 2.6,
    baseRange: 148,
    projectileCount: 1,
    piercing: true,
    type: "bell",
    stunDuration: 0.4,
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "mortar",
    name: "Brimstone Mortar",
    evolveName: "Abyssal Bombard",
    shortHook: "Lobs explosive firebombs straight over walls.",
    evolveShort: "3-shell barrage · burning shrapnel",
    baseDamage: 40,
    baseCooldown: 2.35,
    baseRange: 440,
    blastRadius: 92,
    projectileCount: 1,
    piercing: true,
    type: "mortar",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "familiar",
    name: "Shadow Familiar",
    evolveName: "Murder of Dusk",
    shortHook: "Hunting raven that dives across walls.",
    evolveShort: "Flock of 3 ravens · +25% dive speed",
    baseDamage: 15,
    baseCooldown: 0.35,
    baseRange: 480,
    projectileCount: 1,
    piercing: true,
    type: "familiar",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "guillotine",
    name: "Spectral Guillotine",
    evolveName: "Sovereign Verdict",
    shortHook: "Drops a heavy blade executing wounded.",
    evolveShort: "Kills chain up to 3 free drops",
    baseDamage: 62,
    baseCooldown: 2.45,
    baseRange: 380,
    blastRadius: 56,
    projectileCount: 1,
    piercing: true,
    type: "guillotine",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "chains",
    name: "Sanguine Chains",
    evolveName: "Binding of Agony",
    shortHook: "Chains damage between linked foes.",
    evolveShort: "6-foe slowing web · corpse blasts",
    baseDamage: 16,
    baseCooldown: 2.8,
    baseRange: 320,
    linkCount: 3,
    linkDuration: 4.0,
    sharePct: 0.4,
    projectileCount: 1,
    piercing: true,
    type: "chains",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "mirror",
    name: "Phantom Mirrors",
    evolveName: "Hall of Reflections",
    shortHook: "Laser turrets that duplicate passing bolts.",
    evolveShort: "4 prism mirrors · twin crimson rays",
    baseDamage: 20,
    baseCooldown: 4.2,
    baseRange: 250,
    mirrorCount: 2,
    mirrorDuration: 8.0,
    projectileCount: 2,
    piercing: true,
    type: "mirror",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "plague",
    name: "Plague Lantern",
    evolveName: "Blight Apothecary",
    shortHook: "Lobs flasks spreading contagious Blight.",
    evolveShort: "Inferno clouds · toxic death blasts",
    baseDamage: 19,
    baseCooldown: 2.1,
    baseRange: 380,
    blastRadius: 72,
    cloudDuration: 3.5,
    projectileCount: 1,
    piercing: true,
    type: "plague",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "railgun",
    name: "Witchfire Arquebus",
    evolveName: "Judgment Cannon",
    shortHook: "Hitscan sniper lance with weakpoint crit.",
    evolveShort: "46px sovereign beam · shield-break · fissure",
    baseDamage: 54,
    baseCooldown: 1.9,
    baseRange: 1100,
    projectileCount: 1,
    piercing: true,
    type: "railgun",
    evolveLevel: EXT_MAX_WEAPON_LV,
    evolveBonusCrit: 0.18,
  }),
  Object.freeze({
    id: "sawblade",
    name: "Rusted Chakram",
    evolveName: "Bloodmill Gyre",
    shortHook: "Wall-bouncing buzzsaw shredding armor.",
    evolveShort: "Splits mini-saws on every bounce",
    baseDamage: 24,
    baseCooldown: 1.55,
    baseRange: 640,
    speed: 520,
    bounces: 3,
    projectileCount: 1,
    piercing: true,
    type: "sawblade",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "tome",
    name: "Grimoire of Swarm",
    evolveName: "Legion of Ash",
    shortHook: "Homing salvo of explosive ink-skulls.",
    evolveShort: "4 crowned skulls · wider splash",
    baseDamage: 21,
    baseCooldown: 1.45,
    baseRange: 500,
    speed: 400,
    explodeRadius: 54,
    projectileCount: 2,
    piercing: false,
    type: "tome",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "totem",
    name: "Pyre Conduit",
    evolveName: "Cathedral Spire",
    shortHook: "Deploys spires linked by laser fences.",
    evolveShort: "4 spires · surging shockwave fences",
    baseDamage: 16,
    baseCooldown: 3.4,
    baseRange: 360,
    duration: 10.0,
    maxSpires: 3,
    projectileCount: 1,
    piercing: true,
    type: "totem",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  // --- 15 v1.2 Arsenal Expansion Weapons (Megabonk & RoR2 inspired) ---
  Object.freeze({
    id: "dice",
    name: "Cursed Dice",
    evolveName: "Loaded Ossuary",
    shortHook: "Tumbling bone die; rolling 6 super-crits.",
    evolveShort: "Twin gilded dice weighted 4–6 · double-6 shockwave",
    baseDamage: 30,
    baseCooldown: 1.25,
    baseRange: 440,
    speed: 440,
    projectileCount: 1,
    piercing: false,
    type: "dice",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "blackhole",
    name: "Abyssal Singularity",
    evolveName: "Event Horizon",
    shortHook: "Drifting void orb pulling foes inward.",
    evolveShort: "Twin orbiting singularities · overlapping implosions",
    baseDamage: 18,
    baseCooldown: 3.3,
    baseRange: 165,
    duration: 3.6,
    projectileCount: 1,
    piercing: true,
    type: "blackhole",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "katana",
    name: "Phantom Katana",
    evolveName: "Judgement Cut",
    shortHook: "Blink-slashes foes with delayed crimson cuts.",
    evolveShort: "Dimensional slash sphere cleaving up to 9 foes",
    baseDamage: 34,
    baseCooldown: 1.65,
    baseRange: 300,
    projectileCount: 3,
    piercing: true,
    type: "katana",
    evolveLevel: EXT_MAX_WEAPON_LV,
    evolveBonusCrit: 0.15,
  }),
  Object.freeze({
    id: "flamewalker",
    name: "Cinder Stride",
    evolveName: "Ashen Pilgrimage",
    shortHook: "Blazing hellfire wake scorches pursuing hordes.",
    evolveShort: "Purgatory trail erupting with rising fire geysers",
    baseDamage: 15,
    baseCooldown: 0.32,
    baseRange: 46,
    duration: 3.2,
    projectileCount: 1,
    piercing: true,
    type: "flamewalker",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "aegis",
    name: "Sovereign Aegis",
    evolveName: "Bastion of Dusk",
    shortHook: "Orbiting shields block hits with shockwaves.",
    evolveShort: "Faster shields · reflects enemy bolts back",
    baseDamage: 42,
    baseCooldown: 9.0,
    baseRange: 145,
    projectileCount: 1,
    piercing: true,
    type: "aegis",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "frostwalker",
    name: "Rimequake Boots",
    evolveName: "Permafrost Shatter",
    shortHook: "Frost nova chills and shatters low-HP foes.",
    evolveShort: "Twin blizzard rings chain-shattering chilled packs",
    baseDamage: 24,
    baseCooldown: 2.35,
    baseRange: 155,
    projectileCount: 1,
    piercing: true,
    type: "frostwalker",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "ossuary_arc",
    name: "Bone Crescent",
    evolveName: "Reaper's Ribcage",
    shortHook: "Heavy looping rib-blade cleaving twice.",
    evolveShort: "Spiraling barrage of oversized crimson crescents",
    baseDamage: 28,
    baseCooldown: 1.45,
    baseRange: 360,
    speed: 440,
    projectileCount: 1,
    piercing: true,
    type: "ossuary_arc",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "daggers",
    name: "Whispering Blades",
    evolveName: "Thousand Cuts",
    shortHook: "Hovering daggers snap-dart from ambush angles.",
    evolveShort: "Storm of blinking blades chaining on every kill",
    baseDamage: 22,
    baseCooldown: 1.5,
    baseRange: 440,
    projectileCount: 3,
    piercing: true,
    type: "daggers",
    evolveLevel: EXT_MAX_WEAPON_LV,
    evolveBonusCrit: 0.2,
  }),
  Object.freeze({
    id: "glaive",
    name: "Hunting Glaive",
    evolveName: "Eclipse Glaive",
    shortHook: "Ricocheting blade growing stronger each bounce.",
    evolveShort: "10 blazing bounces · boss-rebound priority",
    baseDamage: 26,
    baseCooldown: 1.6,
    baseRange: 340,
    speed: 620,
    bounces: 5,
    projectileCount: 1,
    piercing: true,
    type: "glaive",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "starfall",
    name: "Diablo Starfall",
    evolveName: "Crimson Apocalypse",
    shortHook: "Marks an area for a cataclysmic meteor.",
    evolveShort: "1.2s orbital strike · 3 burning aftershocks",
    baseDamage: 125,
    baseCooldown: 4.1,
    baseRange: 120,
    projectileCount: 1,
    piercing: true,
    type: "starfall",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "epidemic",
    name: "Blight Contagion",
    evolveName: "Pale Pestilence",
    shortHook: "Virulent venom leaping exponentially across packs.",
    evolveShort: "Leaps 18 targets · slain hosts spread clouds",
    baseDamage: 19,
    baseCooldown: 2.1,
    baseRange: 380,
    speed: 480,
    bounces: 10,
    projectileCount: 1,
    piercing: true,
    type: "epidemic",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "rocket",
    name: "Siege Rockets",
    evolveName: "Hellfire Salvo",
    shortHook: "Accelerating iron rockets bursting in blasts.",
    evolveShort: "Staggered salvo scattering cluster bomblets",
    baseDamage: 38,
    baseCooldown: 1.75,
    baseRange: 520,
    speed: 240,
    explodeRadius: 76,
    projectileCount: 1,
    piercing: false,
    type: "rocket",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "gauntlet",
    name: "Charged Pilebunker",
    evolveName: "Titanbreaker",
    shortHook: "Thunderous spectral punch slamming foes back.",
    evolveShort: "Colossal shock-cone · brutal wall-slam cleave",
    baseDamage: 56,
    baseCooldown: 1.7,
    baseRange: 165,
    projectileCount: 1,
    piercing: true,
    type: "gauntlet",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "turret",
    name: "Clockwork Turret",
    evolveName: "Iron Bastion",
    shortHook: "Deploys autonomous brass turrets inheriting stats.",
    evolveShort: "3 twin-barrel turrets firing piercing rounds",
    baseDamage: 17,
    baseCooldown: 4.5,
    baseRange: 340,
    duration: 14.0,
    projectileCount: 2,
    piercing: true,
    type: "turret",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
  Object.freeze({
    id: "nanobomb",
    name: "Tempest Orb",
    evolveName: "Sovereign Tempest",
    shortHook: "Drifting storm sphere zapping nearby foes.",
    evolveShort: "Massive storm core chaining arcs to 6 foes",
    baseDamage: 24,
    baseCooldown: 2.3,
    baseRange: 150,
    speed: 145,
    projectileCount: 1,
    piercing: true,
    type: "nanobomb",
    evolveLevel: EXT_MAX_WEAPON_LV,
  }),
]);

// ---------------------------------------------------------------------------
// 8 Extended Charms (+ 13 Base = 21 Charms Total) — ZERO prose sentences!
// ---------------------------------------------------------------------------
export const EXT_CHARM_DEFS = Object.freeze([
  Object.freeze({
    id: "multishot",
    name: "Split Sigil",
    maxStack: 4,
    shortHook: "+10% Proj Speed · +1 Proj at Lv.2 & 4",
    effect: Object.freeze({ projSpeedMult: 0.1, multishotThresholds: true }),
  }),
  Object.freeze({
    id: "execution",
    name: "Executioner's Mark",
    maxStack: 5,
    shortHook: "+14% Boss & Wounded DMG",
    effect: Object.freeze({ executeDmg: 0.14 }),
  }),
  Object.freeze({
    id: "rift_treads",
    name: "Rift Treads",
    maxStack: 5,
    shortHook: "-10% Dash CD · Burning Wake",
    effect: Object.freeze({ dashCdMult: -0.1, dashWake: 1 }),
  }),
  Object.freeze({
    id: "gilded_tether",
    name: "Gilded Tether",
    maxStack: 5,
    shortHook: "+16% Souls · +12% Magnet",
    effect: Object.freeze({ soulMult: 0.16, magnetMult: 0.12 }),
  }),
  Object.freeze({
    id: "proc_tome",
    name: "Resonance Seal",
    maxStack: 5,
    shortHook: "+12% Relic Chance · +15% Relic DMG",
    effect: Object.freeze({ procChanceMult: 0.12, procDmgMult: 0.15 }),
  }),
  Object.freeze({
    id: "momentum",
    name: "Gale Sigil",
    maxStack: 5,
    shortHook: "Up to +12% Moving DMG",
    effect: Object.freeze({ momentumDmg: 0.12 }),
  }),
  Object.freeze({
    id: "greed",
    name: "Tollkeeper's Coin",
    maxStack: 4,
    shortHook: "+10% Souls · -7% Prices",
    effect: Object.freeze({ soulMult: 0.1, shopDiscount: 0.07 }),
  }),
  Object.freeze({
    id: "overkill",
    name: "Cinder Wake",
    maxStack: 5,
    shortHook: "22% Overkill Blast DMG",
    effect: Object.freeze({ overkillPct: 0.22 }),
  }),
]);

// ---------------------------------------------------------------------------
// 31 Infinite-Stackable Relics — ONE crisp stat line, ZERO filler tags!
// ---------------------------------------------------------------------------
export const RELIC_DEFS = Object.freeze([
  // --- COMMON (14 — Stage 1 Market base: 130-160) ---
  Object.freeze({ id: "obsidian_buckler", name: "Obsidian Buckler", rarity: "common", price: 140, shortHook: "Negates 1 hit every 22s" }),
  Object.freeze({ id: "vampire_fang", name: "Vampire Fang", rarity: "common", price: 135, shortHook: "+4 HP every 14th kill" }),
  Object.freeze({ id: "gilded_lantern", name: "Gilded Lantern", rarity: "common", price: 130, shortHook: "+25% Souls · +20% Lantern" }),
  Object.freeze({ id: "iron_bulwark", name: "Iron Bulwark", rarity: "common", price: 135, shortHook: "Near walls: +2 Armor · +15% Haste" }),
  Object.freeze({ id: "ashen_hourglass", name: "Ashen Hourglass", rarity: "common", price: 130, shortHook: "Altars: 40% faster · +25% duration" }),
  Object.freeze({ id: "quicksilver_spur", name: "Quick-Silver Spur", rarity: "common", price: 145, shortHook: "-20% Dash CD · +15% reach" }),
  Object.freeze({ id: "alchemist_coin", name: "Alchemist's Coin", rarity: "common", price: 140, shortHook: "Souls grant +3% Haste (max 8×)" }),
  Object.freeze({ id: "gargoyle_heart", name: "Gargoyle Heart", rarity: "common", price: 135, shortHook: "Still 1s: +4 Armor · +22% Area" }),
  Object.freeze({ id: "gravedigger_shovel", name: "Gravedigger's Shovel", rarity: "common", price: 135, shortHook: "+1 Chest · +40% Chest Souls" }),
  Object.freeze({ id: "wisp_lantern", name: "Wisp Lantern", rarity: "common", price: 155, shortHook: "Slain foes explode (115% DMG)" }),
  Object.freeze({ id: "lute_of_ruin", name: "Lute of Ruin", rarity: "common", price: 160, shortHook: "18% on-hit arcs lightning (2 foes)" }),
  Object.freeze({ id: "crows_talons", name: "Crow's Talons", rarity: "common", price: 145, shortHook: "+35% DMG vs >85% HP foes" }),
  Object.freeze({ id: "barbed_halo", name: "Barbed Halo", rarity: "common", price: 140, shortHook: "On hit taken: 5 piercing needles" }),
  Object.freeze({ id: "hunters_glass", name: "Hunter's Glass", rarity: "common", price: 150, shortHook: "+18% DMG vs Elites & Bosses" }),

  // --- RARE (11 — Stage 1 Market base: 220-275) ---
  Object.freeze({ id: "shatterglass_lens", name: "Shatterglass Lens", rarity: "rare", price: 255, shortHook: "+35% Crit DMG · 30% Crit splash" }),
  Object.freeze({ id: "frostbite_signet", name: "Frostbite Signet", rarity: "rare", price: 225, shortHook: "+25% DMG vs chilled or stunned" }),
  Object.freeze({ id: "shadow_decoy_bell", name: "Shadow Decoy Bell", rarity: "rare", price: 235, shortHook: "Dash drops exploding decoy (8s CD)" }),
  Object.freeze({ id: "blood_pact_chalice", name: "Blood Pact Chalice", rarity: "rare", price: 245, shortHook: "+22% Weapon DMG · -15% Max HP" }),
  Object.freeze({ id: "soul_prism", name: "Soul Prism", rarity: "rare", price: 220, shortHook: "Every 6th XP gem: +1✦ & spark" }),
  Object.freeze({ id: "mirror_cloak", name: "Mirror Cloak", rarity: "rare", price: 250, shortHook: "Perfect Dodge fires 320% lance" }),
  Object.freeze({ id: "bloodied_metronome", name: "Bloodied Metronome", rarity: "rare", price: 240, shortHook: "4s beat: +35% Crit DMG" }),
  Object.freeze({ id: "cursed_dice", name: "Cursed Dice", rarity: "rare", price: 260, shortHook: "+11% Crit · +1 Blessing Reroll" }),
  Object.freeze({ id: "atg_bone_pod", name: "AtG Bone-Pod", rarity: "rare", price: 275, shortHook: "10% on-hit fires 240% missile" }),
  Object.freeze({ id: "executioners_bell", name: "Executioner's Bell", rarity: "rare", price: 270, shortHook: "Executes non-bosses <12% HP" }),
  Object.freeze({ id: "ember_signet", name: "Ember Signet", rarity: "rare", price: 255, shortHook: "Heavy hits summon fire vortex" }),

  // --- CURSED (2) ---
  Object.freeze({ id: "obsidian_glass", name: "Shaped Obsidian Glass", rarity: "cursed", price: 215, shortHook: "+100% Weapon DMG · Max HP halved" }),
  Object.freeze({ id: "gamblers_pact", name: "Pact of the Gambler", rarity: "cursed", price: 195, shortHook: "-25% Prices · +20% Foe Aggression" }),

  // --- BOSS MYTHICS (4 — Main Boss Vaults ONLY) ---
  Object.freeze({ id: "pale_scythe", name: "Pale Scythe of the Reaper", rarity: "mythic", bossId: "reaper", bossSource: "The Reaper", price: 0, shortHook: "Every 8th attack: 140% wave · +12% Crit" }),
  Object.freeze({ id: "ash_crown", name: "Crown of the Ash Sovereign", rarity: "mythic", bossId: "necromancer", bossSource: "The Necromancer", price: 0, shortHook: "14% on-kill raises hunting wisps" }),
  Object.freeze({ id: "void_heart", name: "Heart of the Void", rarity: "mythic", bossId: "void_lord", bossSource: "Void Lord", price: 0, shortHook: "11s gravity pulse · +18% Area" }),
  Object.freeze({ id: "chrono_pendulum", name: "Chrono Pendulum", rarity: "mythic", bossId: "chrono_lich", bossSource: "Chrono Lich", price: 0, shortHook: "1 Fatal Rewind/stage · -12% CD" }),
]);

export const RELIC_BY_ID = Object.freeze(Object.fromEntries(RELIC_DEFS.map((r) => [r.id, r])));
export const BOSS_MYTHIC_BY_BOSS = Object.freeze({
  reaper: "pale_scythe",
  necromancer: "ash_crown",
  void_lord: "void_heart",
  ice_queen: "void_heart",
  chrono_lich: "chrono_pendulum",
});

// Concise live stacked value & +1 delta for tooltips / chest reveals
export function getRelicStackSummary(id, count = 1) {
  const n = Math.max(1, count || 1);
  const nxt = n + 1;
  const pct = (x) => `${Math.round(x * 100)}%`;
  switch (id) {
    case "obsidian_buckler": {
      const cd = (k) => (22 / (1 + 0.35 * (k - 1))).toFixed(1);
      return { current: `Negates 1 hit every ${cd(n)}s`, next: `×${nxt}: ${cd(nxt)}s recharge` };
    }
    case "vampire_fang": {
      const req = (k) => Math.max(4, Math.round(14 / (1 + 0.3 * (k - 1))));
      const heal = (k) => 4 + (k - 1) * 2;
      return { current: `+${heal(n)} HP every ${req(n)} kills`, next: `×${nxt}: +${heal(nxt)} HP / ${req(nxt)} kills` };
    }
    case "gilded_lantern": {
      const s = (k) => pct(softLinear(k, 0.25));
      const r = (k) => pct(sqrtScale(k, 0.2) - 1);
      return { current: `+${s(n)} Souls · +${r(n)} Lantern`, next: `×${nxt}: +${s(nxt)} Souls · +${r(nxt)} Lantern` };
    }
    case "iron_bulwark": {
      const arm = (k) => Math.round(softLinear(k, 2));
      const h = (k) => pct(softLinear(k, 0.15));
      return { current: `Near walls: +${arm(n)} Armor · +${h(n)} Haste`, next: `×${nxt}: +${arm(nxt)} Armor · +${h(nxt)} Haste` };
    }
    case "ashen_hourglass": {
      const ch = (k) => (2.0 / (1 + 0.65 * k)).toFixed(2);
      const dur = (k) => pct(softLinear(k, 0.25));
      return { current: `Altars: ${ch(n)}s · +${dur(n)} duration`, next: `×${nxt}: ${ch(nxt)}s · +${dur(nxt)} duration` };
    }
    case "quicksilver_spur": {
      const cd = (k) => pct(hyperbolic(k, 0.25));
      const d = (k) => pct(softLinear(k, 0.15));
      return { current: `-${cd(n)} Dash CD · +${d(n)} reach`, next: `×${nxt}: -${cd(nxt)} CD · +${d(nxt)} reach` };
    }
    case "alchemist_coin": {
      const cap = (k) => 8 + (k - 1) * 4;
      return { current: `Up to +${pct(hyperbolic(cap(n), 0.045))} Soul Haste`, next: `×${nxt}: up to ${cap(nxt)} stacks` };
    }
    case "gargoyle_heart": {
      const arm = (k) => Math.round(softLinear(k, 4));
      const area = (k) => pct(sqrtScale(k, 0.22) - 1);
      return { current: `Still 1s: +${arm(n)} Armor · +${area(n)} Area`, next: `×${nxt}: +${arm(nxt)} Armor · +${area(nxt)} Area` };
    }
    case "gravedigger_shovel": {
      const ex = (k) => Math.min(4, k);
      const bonus = (k) => pct(softLinear(k, 0.4));
      return { current: `+${ex(n)} Chest · +${bonus(n)} Chest Souls`, next: `×${nxt}: +${ex(nxt)} Chest · +${bonus(nxt)} Souls` };
    }
    case "wisp_lantern": {
      const d = (k) => Math.round((1.15 + 0.45 * (k - 1)) * 100);
      return { current: `On-kill blast: ${d(n)}% DMG`, next: `×${nxt}: ${d(nxt)}% Blast DMG` };
    }
    case "lute_of_ruin": {
      const p = (k) => pct(hyperbolic(k, 0.22));
      const tg = (k) => 2 + (k - 1);
      return { current: `${p(n)} arcs lightning (${tg(n)} foes)`, next: `×${nxt}: ${p(nxt)} (${tg(nxt)} foes)` };
    }
    case "crows_talons": {
      const d = (k) => pct(0.35 + softLinear(k - 1, 0.25));
      return { current: `+${d(n)} DMG vs >85% HP`, next: `×${nxt}: +${d(nxt)} opener DMG` };
    }
    case "barbed_halo": {
      const cnt = (k) => 5 + (k - 1) * 2;
      const mul = (k) => Math.round((1 + 0.3 * (k - 1)) * 100);
      return { current: `On hit: ${cnt(n)} needles (${mul(n)}%)`, next: `×${nxt}: ${cnt(nxt)} needles (${mul(nxt)}%)` };
    }
    case "hunters_glass": {
      const d = (k) => pct(0.18 + softLinear(k - 1, 0.14));
      return { current: `+${d(n)} DMG vs Champions & Bosses`, next: `×${nxt}: +${d(nxt)} boss DMG` };
    }
    case "shatterglass_lens": {
      const c = (k) => pct(softLinear(k, 0.35));
      const sp = (k) => Math.round((0.3 + 0.15 * (k - 1)) * 100);
      return { current: `+${c(n)} Crit DMG · ${sp(n)}% splash`, next: `×${nxt}: +${c(nxt)} Crit · ${sp(nxt)}% splash` };
    }
    case "frostbite_signet": {
      const d = (k) => pct(softLinear(k, 0.25));
      return { current: `+${d(n)} DMG vs chilled/stunned`, next: `×${nxt}: +${d(nxt)} DMG` };
    }
    case "shadow_decoy_bell": {
      const cd = (k) => (8 / (1 + 0.35 * (k - 1))).toFixed(1);
      const pw = (k) => Math.round((1 + softLinear(k - 1, 0.45)) * 100);
      return { current: `Dash decoy ${pw(n)}% (${cd(n)}s CD)`, next: `×${nxt}: ${pw(nxt)}% (${cd(nxt)}s CD)` };
    }
    case "blood_pact_chalice": {
      const d = (k) => pct(softLinear(k, 0.22));
      const hp = (k) => pct(1 - Math.pow(0.85, k));
      return { current: `+${d(n)} Weapon DMG · -${hp(n)} Max HP`, next: `×${nxt}: +${d(nxt)} DMG · -${hp(nxt)} HP` };
    }
    case "soul_prism": {
      const req = (k) => Math.max(2, 7 - k);
      const pw = (k) => Math.round((1 + 0.45 * (k - 1)) * 100);
      return { current: `Every ${req(n)} XP: +1✦ & ${pw(n)}% spark`, next: `×${nxt}: Every ${req(nxt)} XP (${pw(nxt)}%)` };
    }
    case "mirror_cloak": {
      const pw = (k) => Math.round((3.2 + 1.4 * (k - 1)) * 100);
      const cd = (k) => (2.0 / (1 + 0.35 * (k - 1))).toFixed(1);
      return { current: `Counter-lance ${pw(n)}% (${cd(n)}s CD)`, next: `×${nxt}: ${pw(nxt)}% (${cd(nxt)}s CD)` };
    }
    case "bloodied_metronome": {
      const c = (k) => pct(softLinear(k, 0.35));
      return { current: `4s beat: +${c(n)} Crit DMG`, next: `×${nxt}: +${c(nxt)} beat Crit DMG` };
    }
    case "cursed_dice": {
      const cr = (k) => pct(hyperbolic(k, 0.12));
      return { current: `+${cr(n)} Crit · +${n} Reroll${n > 1 ? "s" : ""}`, next: `×${nxt}: +${cr(nxt)} Crit · +${nxt} Rerolls` };
    }
    case "atg_bone_pod": {
      const ch = (k) => pct(hyperbolic(k, 0.11));
      const d = (k) => Math.round((2.4 + 1.2 * (k - 1)) * 100);
      return { current: `${ch(n)} missile (${d(n)}% DMG)`, next: `×${nxt}: ${ch(nxt)} (${d(nxt)}% DMG)` };
    }
    case "executioners_bell": {
      const th = (k) => (28 * hyperbolic(k, 0.75)).toFixed(1);
      return { current: `Executes non-bosses < ${th(n)}% HP`, next: `×${nxt}: < ${th(nxt)}% HP (cap 28%)` };
    }
    case "ember_signet": {
      const d = (k) => Math.round((1 + 0.65 * (k - 1)) * 100);
      const cd = (k) => (8 / (1 + 0.25 * (k - 1))).toFixed(1);
      return { current: `Fire vortex ${d(n)}% (${cd(n)}s CD)`, next: `×${nxt}: ${d(nxt)}% (${cd(nxt)}s CD)` };
    }
    case "obsidian_glass": {
      const d = (k) => `${k * 100}%`;
      const hp = (k) => `${Math.max(1, Math.round(Math.pow(0.5, k) * 100))}%`;
      return { current: `+${d(n)} Weapon DMG · ${hp(n)} Max HP`, next: `×${nxt}: +${d(nxt)} DMG · ${hp(nxt)} HP` };
    }
    case "gamblers_pact": {
      const disc = (k) => pct(0.55 * hyperbolic(k, 0.85));
      const agg = (k) => `${k * 20}%`;
      return { current: `-${disc(n)} Prices · +${agg(n)} Aggression`, next: `×${nxt}: -${disc(nxt)} Prices · +${agg(nxt)} Aggro` };
    }
    case "pale_scythe": {
      const req = (k) => Math.max(4, 9 - k);
      const pw = (k) => Math.round((1.4 + 0.45 * (k - 1)) * 100);
      const cr = (k) => pct(hyperbolic(k, 0.14));
      return { current: `${req(n)}th atk: ${pw(n)}% wave · +${cr(n)} Crit`, next: `×${nxt}: ${req(nxt)}th atk · ${pw(nxt)}% · +${cr(nxt)} Crit` };
    }
    case "ash_crown": {
      const ch = (k) => pct(hyperbolic(k, 0.16));
      const max = (k) => 4 + (k - 1) * 2;
      return { current: `${ch(n)} wisp on kill (max ${max(n)})`, next: `×${nxt}: ${ch(nxt)} (max ${max(nxt)})` };
    }
    case "void_heart": {
      const cd = (k) => (11 / (1 + 0.25 * (k - 1))).toFixed(1);
      const ar = (k) => pct(sqrtScale(k, 0.18) - 1);
      return { current: `Gravity pulse ${cd(n)}s · +${ar(n)} Area`, next: `×${nxt}: ${cd(nxt)}s · +${ar(nxt)} Area` };
    }
    case "chrono_pendulum": {
      const cd = (k) => pct(0.45 * hyperbolic(k, 0.36));
      return { current: `${n} Rewind${n > 1 ? "s" : ""}/stage · -${cd(n)} CD`, next: `×${nxt}: ${nxt} Rewinds · -${cd(nxt)} CD` };
    }
    default: {
      const r = RELIC_BY_ID[id];
      return { current: r?.shortHook || "", next: "" };
    }
  }
}

// Concise 4-7 word mechanic hooks & 1-line evolution summaries for base 11 weapons
export const BASE_WEAPON_UI_META = Object.freeze({
  whip: Object.freeze({ shortHook: "360° snap-lash · sweet-spot crack & tag.", evolveShort: "Twin prismatic lash · explosive tag bursts" }),
  magic_wand: Object.freeze({ shortHook: "Fires homing spectral comet bolts.", evolveShort: "Triple golden-teal comet volley" }),
  knife: Object.freeze({ shortHook: "Throws rapid piercing silver daggers.", evolveShort: "5-blade crimson fan · +10% Crit" }),
  orbit: Object.freeze({ shortHook: "Rotating runic blades circle you.", evolveShort: "Counter-rotating twin rings (2× blades)" }),
  lightning: Object.freeze({ shortHook: "Smites foes from above, chaining Lv.3+.", evolveShort: "3 storm pillars · +15% Crit" }),
  mine: Object.freeze({ shortHook: "Plants timed runic blast traps.", evolveShort: "Linked twin cluster mines" }),
  garlic: Object.freeze({ shortHook: "Sears every foe within range.", evolveShort: null }),
  frost_nova: Object.freeze({ shortHook: "Chilling crystal ring slowing foes.", evolveShort: "Delayed diamond shatter echo" }),
  soul_drain: Object.freeze({ shortHook: "Drains life from nearby foes.", evolveShort: "Twin beams · 2× lifesteal" }),
  boomerang: Object.freeze({ shortHook: "Spinning piercing glaive that returns.", evolveShort: "Blazing reaper glaive · faster CD" }),
  retro_blaster: Object.freeze({ shortHook: "Fires paired piercing revolver rounds.", evolveShort: "Arcane-gold piercing rail tracers" }),
});

// Zero-Redundancy Next-Level Diff Engine (NO Proc Coeff, NO duplicate prose!)
export function getUpgradePreview(sim, choice, allWeaponById, allPassiveById, gothicWeapons) {
  const isWeapon = choice.type === "weapon";
  if (isWeapon) {
    const def = allWeaponById[choice.id];
    const meta = gothicWeapons[choice.id];
    const baseUi = BASE_WEAPON_UI_META[choice.id];
    const existing = sim.player.weapons.find((w) => w.id === choice.id);
    const curLv = existing ? existing.level : 0;
    const nextLv = curLv + 1;
    const isExt = Boolean(sim.ext);
    const evolveLv = def?.evolveLevel ? (isExt ? EXT_MAX_WEAPON_LV : def.evolveLevel) : 0;
    const isEvolve = Boolean(evolveLv && nextLv === evolveLv && !choice.maxed);
    const shortHook = def?.shortHook || baseUi?.shortHook || "";
    const evolveShort = def?.evolveShort || baseUi?.evolveShort || "";
    const evolveName = meta?.evolveName || def?.evolveName || null;

    const isExtWhip = Boolean(isExt && def.id === "whip");
    const dmgAt = (lv) => {
      if (isExtWhip) return Math.round(22 * (1 + (lv - 1) * 0.115));
      const perLv = isExt ? 0.11 : 0.2;
      let d = def.baseDamage * (1 + (lv - 1) * perLv);
      if (evolveLv && lv >= evolveLv && def.evolveDamageMult) d *= def.evolveDamageMult;
      return Math.round(d);
    };
    const cdAt = (lv) => {
      const baseCd = isExtWhip ? 1.05 : def.baseCooldown;
      const decay = isExt ? 0.96 : 0.92;
      let c = baseCd * Math.pow(decay, lv - 1);
      if (evolveLv && lv >= evolveLv && def.evolveCooldownMult) c *= def.evolveCooldownMult;
      return c;
    };
    const rangeAt = (lv) => {
      if (isExtWhip) return Math.round(175 * (1 + (lv - 1) * 0.055));
      return Math.round(def.baseRange * (1 + (lv - 1) * (isExt ? 0.045 : 0.1)));
    };
    const tagAt = (lv) => (evolveLv && lv >= evolveLv ? 20 : (6 + Math.round(lv * 1.4)));
    const step3 = (lv) => (isExt ? Math.floor(lv / 3) : Math.floor((lv - 1) / 2));
    const evo = (lv) => Boolean(evolveLv && lv >= evolveLv);
    const projAt = (lv) => {
      if (def.type === "orbit") {
        let n = def.projectileCount + step3(lv);
        if (evo(lv)) n *= 2;
        return n;
      }
      if (def.type === "projectile") {
        let n = def.projectileCount + step3(lv);
        if (evo(lv) && def.id === "knife") n = Math.max(n, 6);
        if (evo(lv) && def.id === "magic_wand") n += 2;
        return n;
      }
      if (def.id === "crossbow") return 1 + step3(lv);
      if (def.id === "mortar") return evo(lv) ? 4 : 1 + step3(lv);
      if (def.id === "familiar") return evo(lv) ? 3 : 1;
      if (def.id === "bell") return evo(lv) ? 3 : 1;
      if (def.id === "chains") return evo(lv) ? 6 : 3 + step3(lv);
      if (def.id === "mirror") return evo(lv) ? 4 : 2;
      if (def.id === "lightning") return evo(lv) ? 3 : 1;
      if (def.id === "sawblade") return 1 + step3(lv);
      if (def.id === "tome") return (evo(lv) ? 4 : 2) + step3(lv);
      if (def.id === "totem") return evo(lv) ? 4 : 3;
      if (def.id === "dice") return evo(lv) ? 2 : 1;
      if (def.id === "blackhole") return evo(lv) ? 2 : 1;
      if (def.id === "katana") return evo(lv) ? 10 : 3 + Math.floor(lv / 2);
      if (def.id === "aegis") return evo(lv) ? 3 : Math.min(3, 1 + step3(lv));
      if (def.id === "ossuary_arc") return evo(lv) ? 5 : 1 + step3(lv);
      if (def.id === "daggers") return evo(lv) ? 8 : 3 + Math.floor(lv / 2);
      if (def.id === "glaive") return evo(lv) ? 12 : 4 + Math.floor(lv * 0.7);
      if (def.id === "epidemic") return evo(lv) ? 20 : 8 + lv;
      if (def.id === "rocket") return evo(lv) ? 4 : 1 + step3(lv);
      if (def.id === "turret") return evo(lv) ? 3 : 2;
      if (def.id === "nanobomb") return evo(lv) ? 6 : 3 + step3(lv);
      return 1;
    };

    if (curLv === 0) {
      const statItems = def.type === "orbit"
        ? [{ icon: "sword", text: String(dmgAt(1)) }, { icon: "volley", text: `${projAt(1)}` }]
        : def.type === "familiar"
        ? [{ icon: "sword", text: String(dmgAt(1)) }, { icon: "target", text: `${rangeAt(1)}` }]
        : isExtWhip
        ? [{ icon: "sword", text: String(dmgAt(1)) }, { icon: "hourglass", text: `${cdAt(1).toFixed(2)}s` }, { icon: "tag", text: `+${tagAt(1)}` }]
        : [{ icon: "sword", text: String(dmgAt(1)) }, { icon: "hourglass", text: `${cdAt(1).toFixed(2)}s` }];
      const statLine = statItems.map((s) => s.text).join(" · ");
      return {
        mode: "new_weapon",
        shortHook,
        statItems,
        statLine,
        evolveFooter: evolveName && evolveLv ? `Lv.${evolveLv} · ${evolveName}` : null,
        diffRows: [],
        isEvolve: false,
        evolveName,
        evolveShort,
        curLv,
        nextLv,
      };
    }

    if (isEvolve) {
      return {
        mode: "evolve_weapon",
        shortHook: "",
        statItems: [],
        statLine: evolveShort || `Ascends to ${evolveName}`,
        evolveFooter: null,
        diffRows: [],
        isEvolve: true,
        evolveName,
        evolveShort,
        curLv,
        nextLv,
      };
    }

    const diffRows = [];
    if (!choice.maxed) {
      const d0 = dmgAt(curLv), d1 = dmgAt(nextLv);
      if (d1 !== d0) diffRows.push({ icon: "sword", label: "", value: `${d0} → ${d1}` });
      if (def.type !== "orbit" && def.type !== "familiar") {
        const c0 = cdAt(curLv), c1 = cdAt(nextLv);
        if (Math.abs(c1 - c0) >= 0.01) diffRows.push({ icon: "hourglass", label: "", value: `${c0.toFixed(2)}s → ${c1.toFixed(2)}s` });
      }
      if (isExtWhip) {
        const t0 = tagAt(curLv), t1 = tagAt(nextLv);
        if (t1 !== t0) diffRows.push({ icon: "tag", label: "", value: `+${t0} → +${t1}`, highlight: true });
      } else {
        const p0 = projAt(curLv), p1 = projAt(nextLv);
        if (p1 > p0) {
          const delta = p1 - p0;
          diffRows.push({ icon: "volley", label: "", value: `+${delta}`, highlight: true });
        } else if (def.id === "lightning" && (nextLv === 3 || nextLv === 6 || nextLv === 9)) {
          diffRows.push({ icon: "volley", label: "", value: nextLv === 3 ? "+3 Chains" : "+1 Chain", highlight: true });
        } else {
          const r0 = rangeAt(curLv), r1 = rangeAt(nextLv);
          if (r1 !== r0 && diffRows.length < 3) diffRows.push({ icon: "target", label: "", value: `${r0} → ${r1}` });
        }
      }
    }

    return {
      mode: "upgrade_weapon",
      shortHook: "",
      statItems: [],
      statLine: "",
      evolveFooter: evolveName && evolveLv && nextLv < evolveLv ? `Lv.${evolveLv} · ${evolveName}` : null,
      diffRows,
      isEvolve: false,
      evolveName,
      evolveShort,
      curLv,
      nextLv,
    };
  }

  // Charm (Passive): Icon-driven crisp stat delta — ZERO prose sentences!
  const def = allPassiveById[choice.id];
  const existing = sim.player.passives[choice.id];
  const curLv = existing ? existing.count : 0;
  const nextLv = curLv + 1;
  const eff = def?.effect || {};
  const parts = [];
  const charmItems = [];

  const pctPart = (icon, label, step) => {
    const a = Math.round((Math.pow(1 + step, curLv) - 1) * 100);
    const b = Math.round((Math.pow(1 + step, nextLv) - 1) * 100);
    const fmt = (v) => `${v >= 0 ? "+" : ""}${v}%`;
    const val = curLv === 0 ? fmt(b) : `${fmt(a)} → ${fmt(b)}`;
    parts.push(`${val} ${label}`);
    charmItems.push({ icon, value: val, sub: label });
  };
  const linPart = (icon, label, step) => {
    const a = Math.round(step * curLv * 100);
    const b = Math.round(step * nextLv * 100);
    const fmt = (v) => `${v >= 0 ? "+" : ""}${v}%`;
    const val = curLv === 0 ? fmt(b) : `${fmt(a)} → ${fmt(b)}`;
    parts.push(`${val} ${label}`);
    charmItems.push({ icon, value: val, sub: label });
  };

  if (eff.maxHpMult) pctPart("heart", "HP", eff.maxHpMult);
  if (eff.hpRegen) {
    const val = curLv === 0 ? `+${eff.hpRegen.toFixed(1)}/s` : `+${(eff.hpRegen * curLv).toFixed(1)} → +${(eff.hpRegen * nextLv).toFixed(1)}/s`;
    parts.push(`${val} Regen`);
    charmItems.push({ icon: "heart", value: val, sub: "Regen" });
  }
  if (eff.armor) {
    const val = curLv === 0 ? `+${eff.armor}` : `+${eff.armor * curLv} → +${eff.armor * nextLv}`;
    parts.push(`${val} Armor`);
    charmItems.push({ icon: "shield", value: val, sub: "Armor" });
  }
  if (eff.speedMult) pctPart("boot", "Speed", eff.speedMult);
  if (eff.damageMult) pctPart("sword", "Damage", eff.damageMult);
  if (eff.areaMult) pctPart("target", "Area", eff.areaMult);
  if (eff.cooldownMult) pctPart("hourglass", "Cooldown", eff.cooldownMult);
  if (eff.magnetMult) pctPart("target", "Magnet", eff.magnetMult);
  if (eff.expMult) pctPart("star", "XP", eff.expMult);
  if (eff.critChance) linPart("star", "Crit", eff.critChance);
  if (eff.dodgeChance) linPart("dodge", "Dodge", eff.dodgeChance);
  if (eff.damageReduction) linPart("shield", "Mitigation", eff.damageReduction);
  if (eff.projSpeedMult) linPart("volley", "Velocity", eff.projSpeedMult);
  if (eff.multishotThresholds) {
    const p0 = curLv >= 4 ? 2 : curLv >= 2 ? 1 : 0;
    const p1 = nextLv >= 4 ? 2 : nextLv >= 2 ? 1 : 0;
    if (p1 > p0) {
      parts.push(`+1 Projectile`);
      charmItems.push({ icon: "volley", value: "+1", sub: "Volley", highlight: true });
    } else if (curLv === 0) {
      parts.push(`+1 at Lv.2 & 4`);
      charmItems.push({ icon: "volley", value: "Lv.2/4", sub: "+1 Volley" });
    }
  }
  if (eff.executeDmg) linPart("skull", "Boss/Low HP", eff.executeDmg);
  if (eff.dashCdMult) linPart("dodge", "Dash CD", eff.dashCdMult);
  if (eff.soulMult) linPart("soul", "Souls", eff.soulMult);
  if (eff.procChanceMult) linPart("star", "Relic Chance", eff.procChanceMult);
  if (eff.procDmgMult) linPart("sword", "Relic DMG", eff.procDmgMult);
  if (eff.momentumDmg) linPart("boot", "Moving DMG", eff.momentumDmg);
  if (eff.shopDiscount) {
    const a = Math.round((1 - Math.pow(1 - eff.shopDiscount, curLv)) * 100);
    const b = Math.round((1 - Math.pow(1 - eff.shopDiscount, nextLv)) * 100);
    const val = curLv === 0 ? `-${b}%` : `-${a}% → -${b}%`;
    parts.push(`${val} Prices`);
    charmItems.push({ icon: "soul", value: val, sub: "Prices" });
  }
  if (eff.overkillPct) linPart("flame", "Overkill", eff.overkillPct);

  return {
    mode: "charm",
    shortHook: "",
    statItems: [],
    charmItems,
    statLine: parts.join(" · "),
    evolveFooter: null,
    diffRows: [],
    isEvolve: false,
    evolveName: null,
    evolveShort: "",
    curLv,
    nextLv,
  };
}

// ---------------------------------------------------------------------------
// 4 New Tactical Extended Enemy Archetypes (extended: true only)
// ---------------------------------------------------------------------------
export const EXT_ENEMY_DEFS = Object.freeze({
  marksman: Object.freeze({
    id: "marksman", name: "Dusk Marksman", archetype: "sniper",
    hp: 36, speed: 78, damage: 14, exp: 24, size: 15,
    sniper: true, keepDistance: 300, firingRange: 440, fireCooldown: 3.1,
    projectileSpeed: 440, projectileDamage: 22,
  }),
  warden: Object.freeze({
    id: "warden", name: "Hex Warden", archetype: "warden",
    hp: 58, speed: 68, damage: 12, exp: 32, size: 16,
    warden: true, tetherRange: 160, maxTethers: 4,
  }),
  lobber: Object.freeze({
    id: "lobber", name: "Cinder Lobber", archetype: "lobber",
    hp: 44, speed: 66, damage: 13, exp: 26, size: 15,
    lobber: true, keepDistance: 270, firingRange: 400, fireCooldown: 3.7,
    projectileDamage: 18,
  }),
  rusher: Object.freeze({
    id: "rusher", name: "Volatile Rusher", archetype: "rusher",
    hp: 32, speed: 108, damage: 16, exp: 20, size: 14,
    rusher: true, surgeRange: 170, blastRadius: 78, blastDamage: 30, fuseTime: 0.55,
  }),
});

// ---------------------------------------------------------------------------
// Wave 5 & Wave 8 Mini-Bosses (+45% HP Rebalance) & Clean 10-Wave Schedule
// ---------------------------------------------------------------------------
export const MINIBOSS_DEFS = Object.freeze({
  briar_warden: Object.freeze({
    id: "briar_warden", name: "Briar Warden", stage: "forest", wave: 5,
    hp: 990, speed: 94, damage: 26, exp: 180, size: 34, miniboss: true,
    ability: "briar_lunge", soulsMin: 35, soulsMax: 42, rarityDrop: "common", color: "#5EEAD4",
  }),
  bone_colossus: Object.freeze({
    id: "bone_colossus", name: "Bone Colossus", stage: "crypt", wave: 5,
    hp: 1080, speed: 74, damage: 28, exp: 190, size: 36, miniboss: true,
    shielded: true, shieldHp: 320, damageReduction: 0.45,
    ability: "bone_slam", soulsMin: 35, soulsMax: 42, rarityDrop: "common", color: "#F2EAD8",
  }),
  rime_stalker: Object.freeze({
    id: "rime_stalker", name: "Rime Stalker", stage: "tundra", wave: 5,
    hp: 1030, speed: 128, damage: 27, exp: 195, size: 32, miniboss: true,
    ability: "rime_dash", soulsMin: 35, soulsMax: 42, rarityDrop: "common", color: "#9AE6FF",
  }),
  blood_inquisitor: Object.freeze({
    id: "blood_inquisitor", name: "Blood Inquisitor", stage: "forest", wave: 8,
    hp: 1710, speed: 90, damage: 32, exp: 280, size: 34, miniboss: true,
    ability: "blood_spiral", soulsMin: 40, soulsMax: 45, rarityDrop: "rare", color: "#E03E4F",
  }),
  cinder_archon: Object.freeze({
    id: "cinder_archon", name: "Cinder Archon", stage: "crypt", wave: 8,
    hp: 1800, speed: 84, damage: 34, exp: 290, size: 36, miniboss: true, ghost: true,
    ability: "cinder_mortar", soulsMin: 40, soulsMax: 45, rarityDrop: "rare", color: "#FF7A3D",
  }),
  glacial_juggernaut: Object.freeze({
    id: "glacial_juggernaut", name: "Glacial Juggernaut", stage: "tundra", wave: 8,
    hp: 2060, speed: 68, damage: 36, exp: 300, size: 38, miniboss: true,
    shielded: true, shieldHp: 460, damageReduction: 0.5,
    ability: "glacial_wave", soulsMin: 40, soulsMax: 45, rarityDrop: "rare", color: "#38BDF8",
  }),
});

export const STAGE_MINIBOSSES = Object.freeze({
  forest: Object.freeze({ w5: "briar_warden", w8: "blood_inquisitor" }),
  crypt: Object.freeze({ w5: "bone_colossus", w8: "cinder_archon" }),
  tundra: Object.freeze({ w5: "rime_stalker", w8: "glacial_juggernaut" }),
});

export const STAGE_MAIN_BOSS = Object.freeze({
  forest: Object.freeze({ id: "reaper", spawnAt: 300 }),
  crypt: Object.freeze({ id: "necromancer", spawnAt: 270 }),
  tundra: Object.freeze({ id: "void_lord", spawnAt: 300 }),
});

export const EXT_WAVE_DEFS = Object.freeze([
  Object.freeze({ wave: 1, from: 0, to: 30, pool: ["bat", "zombie"], spawnMult: 1.0, label: "Wave 1" }),
  Object.freeze({ wave: 2, from: 30, to: 60, pool: ["bat", "zombie", "skeleton", "wolf"], spawnMult: 1.18, label: "Wave 2" }),
  Object.freeze({ wave: 3, from: 60, to: 90, pool: ["zombie", "skeleton", "mage", "marksman"], spawnMult: 1.26, label: "Wave 3" }),
  Object.freeze({ wave: 4, from: 90, to: 135, pool: ["skeleton", "wolf", "ghost", "marksman", "warden", "rusher"], spawnMult: 1.34, label: "Wave 4" }),
  Object.freeze({ wave: 5, from: 135, to: 165, pool: ["wolf", "ghost", "slime", "marksman", "warden", "lobber", "rusher"], spawnMult: 1.44, label: "Wave 5" }),
  Object.freeze({ wave: 6, from: 165, to: 195, pool: ["wolf", "golem", "bomber", "marksman", "warden", "lobber", "rusher"], spawnMult: 1.52, label: "Wave 6" }),
  Object.freeze({ wave: 7, from: 195, to: 225, pool: ["golem", "ghost", "mage", "bomber", "illusionist", "marksman", "warden", "lobber"], spawnMult: 1.62, label: "Wave 7" }),
  Object.freeze({ wave: 8, from: 225, to: 255, pool: ["wolf", "golem", "slime", "illusionist", "marksman", "warden", "lobber", "rusher"], spawnMult: 1.72, label: "Wave 8" }),
  Object.freeze({ wave: 9, from: 255, to: 285, pool: ["golem", "ghost", "bomber", "illusionist", "marksman", "warden", "lobber", "rusher"], spawnMult: 1.84, label: "Wave 9" }),
  Object.freeze({ wave: 10, from: 285, to: Infinity, pool: ["wolf", "golem", "ghost", "bomber", "illusionist", "marksman", "warden", "lobber", "rusher"], spawnMult: 1.98, label: "Wave 10" }),
]);

export const PEDDLER_QUIPS = Object.freeze([
  "Souls weigh heavy in the dark.",
  "Every wall casts a shadow; every shadow hides a bargain.",
  "Touch the Cursed Offering only if you welcome a sharper edge.",
  "Mythic relics must be pried from dead Sovereigns.",
]);

// ============================================================================
// PILLAR 1: 4 PLAYABLE HUNTER CLASSES (Strictly under { extended: true })
// ============================================================================
export const HUNTER_ORDER = Object.freeze(["lanternward", "plague_doctor", "blood_knight", "astral_arcanist"]);

export const HUNTER_CLASSES = Object.freeze([
  Object.freeze({
    id: "lanternward",
    name: "Lanternward",
    epithet: "Keeper of the Dusk",
    accent: "#F5C451",
    scarfMain: "#E03E4F",
    scarfDark: "#8A1C2A",
    lanternGlow: "lanternWarm",
    lanternSparkle: "rgba(255, 240, 180, 0.36)",
    hpBonus: 0,
    armorBonus: 0,
    speedMult: 1.0,
    cdMult: 1.0,
    statusDmgMult: 1.0,
    meleeAreaMult: 1.0,
    lanternMult: 1.15,
    dodgeWindowBonus: 0.05,
    dashKind: "shadowstep",
    passiveShort: "+15% Lantern · Wider Perfect Dodge",
    dashShort: "Shadowstep: Blink + blinding flare on Perfect Dodge",
  }),
  Object.freeze({
    id: "plague_doctor",
    name: "Plague Doctor",
    epithet: "Apothecary of Ruin",
    accent: "#34D399",
    scarfMain: "#10B981",
    scarfDark: "#065F46",
    lanternGlow: "emerald",
    lanternSparkle: "rgba(110, 231, 183, 0.42)",
    hpBonus: 0,
    armorBonus: 0,
    speedMult: 1.04,
    cdMult: 1.0,
    statusDmgMult: 1.28,
    meleeAreaMult: 1.0,
    lanternMult: 1.0,
    dodgeWindowBonus: 0,
    dashKind: "miasma",
    passiveShort: "+28% Blight & Burn DMG · +4% Speed",
    dashShort: "Miasma Dash: Leaves corrosive slowing smoke vial",
  }),
  Object.freeze({
    id: "blood_knight",
    name: "Blood Knight",
    epithet: "Iron Vanguard",
    accent: "#FF4D6D",
    scarfMain: "#DC2626",
    scarfDark: "#7F1D1D",
    lanternGlow: "crimson",
    lanternSparkle: "rgba(255, 110, 130, 0.44)",
    hpBonus: 40,
    armorBonus: 2,
    speedMult: 0.98,
    cdMult: 1.0,
    statusDmgMult: 1.0,
    meleeAreaMult: 1.18,
    lanternMult: 0.96,
    dodgeWindowBonus: 0,
    dashKind: "bull_rush",
    passiveShort: "+40 Max HP · +2 Armor · +18% Melee Area",
    dashShort: "Iron Bull-Rush: Slams foes into walls for bonus DMG",
  }),
  Object.freeze({
    id: "astral_arcanist",
    name: "Astral Arcanist",
    epithet: "Weaver of the Void",
    accent: "#5EEAD4",
    scarfMain: "#38BDF8",
    scarfDark: "#0C4A6E",
    lanternGlow: "cyan",
    lanternSparkle: "rgba(125, 232, 248, 0.46)",
    hpBonus: -20,
    armorBonus: 0,
    speedMult: 1.05,
    cdMult: 0.85,
    statusDmgMult: 1.0,
    meleeAreaMult: 1.0,
    lanternMult: 1.06,
    dodgeWindowBonus: 0,
    bonusProjAtLv5: 1,
    dashKind: "phase_warp",
    passiveShort: "+15% Haste · +1 Proj at Lv.5 · -20 Max HP",
    dashShort: "Phase Warp: Teleports straight through cover walls",
  }),
]);

export const HUNTER_BY_ID = Object.freeze(Object.fromEntries(HUNTER_CLASSES.map((h) => [h.id, h])));

// ============================================================================
// PILLAR 2: 8 WEAPON SYNERGIES ("DUSK PACTS" — Hades Duo-Boon Payoffs)
// ============================================================================
export const DUSK_PACTS = Object.freeze([
  Object.freeze({
    id: "refracted_judgment",
    name: "Refracted Judgment",
    groupA: ["railgun"],
    groupB: ["mirror"],
    color: "#F5C451",
    hook: "Railgun beams passing through Mirrors split into twin lances (+35% DMG)",
  }),
  Object.freeze({
    id: "frostfire_cataclysm",
    name: "Frostfire Cataclysm",
    groupA: ["frost_nova", "frostwalker"],
    groupB: ["flamewalker", "censer", "mortar"],
    color: "#FF7A3D",
    hook: "Igniting chilled foes detonates a Thermal Shatter blast (+45% AoE DMG)",
  }),
  Object.freeze({
    id: "executioners_choir",
    name: "Executioner's Choir",
    groupA: ["guillotine"],
    groupB: ["bell"],
    color: "#E03E4F",
    hook: "Bell tolls auto-drop Guillotines on foes below 30% HP",
  }),
  Object.freeze({
    id: "voltaic_conduit",
    name: "Voltaic Conduit",
    groupA: ["lightning"],
    groupB: ["totem", "turret", "nanobomb"],
    color: "#5EEAD4",
    hook: "Stormcall arcs through every active Conduit & Turret (+50% range)",
  }),
  Object.freeze({
    id: "sanguine_tether",
    name: "Sanguine Tether",
    groupA: ["whip"],
    groupB: ["soul_drain", "chains"],
    color: "#FF4D6D",
    hook: "Whip-Tag bursts ripple across chained foes & restore +2 HP",
  }),
  Object.freeze({
    id: "astral_singularity",
    name: "Astral Singularity",
    groupA: ["blackhole"],
    groupB: ["starfall"],
    color: "#C056FF",
    hook: "Black Holes call down accelerated Starfall meteors (+55% radius)",
  }),
  Object.freeze({
    id: "blade_tempest",
    name: "Blade Tempest",
    groupA: ["katana"],
    groupB: ["knife", "orbit", "daggers"],
    color: "#7DD3FC",
    hook: "Every Katana blink-slash sprays 4 piercing spectral daggers",
  }),
  Object.freeze({
    id: "blighted_swarm",
    name: "Blighted Swarm",
    groupA: ["plague", "epidemic"],
    groupB: ["familiar"],
    color: "#34D399",
    hook: "Shadow Ravens spread Blight on swoops & burst dying infected foes",
  }),
]);

export const DUSK_PACT_BY_ID = Object.freeze(Object.fromEntries(DUSK_PACTS.map((p) => [p.id, p])));

export function getActivePacts(weapons = []) {
  const owned = new Set(weapons.map((w) => w.id));
  const out = [];
  for (let i = 0; i < DUSK_PACTS.length; i++) {
    const p = DUSK_PACTS[i];
    if (p.groupA.some((id) => owned.has(id)) && p.groupB.some((id) => owned.has(id))) {
      out.push(p);
    }
  }
  return out;
}

export function getCompletablePacts(weapons = [], candidateWeaponId) {
  if (!candidateWeaponId) return [];
  const owned = new Set(weapons.map((w) => w.id));
  if (owned.has(candidateWeaponId)) return [];
  const out = [];
  for (let i = 0; i < DUSK_PACTS.length; i++) {
    const p = DUSK_PACTS[i];
    const inA = p.groupA.includes(candidateWeaponId);
    const inB = p.groupB.includes(candidateWeaponId);
    if ((inA && p.groupB.some((id) => owned.has(id))) || (inB && p.groupA.some((id) => owned.has(id)))) {
      out.push(p);
    }
  }
  return out;
}

// ============================================================================
// PILLAR 5: DAILY SEEDED TRIALS & MUTATORS
// ============================================================================
export const DAILY_MUTATORS = Object.freeze([
  Object.freeze({ id: "glass_cannon", name: "Glass Cannon", short: "+55% DMG · -35% Max HP", color: "#E03E4F" }),
  Object.freeze({ id: "gilded_night", name: "Gilded Night", short: "2× Souls · +3 Arena Chests", color: "#F5C451" }),
  Object.freeze({ id: "blood_frenzy", name: "Swift Dusk", short: "+22% Move & Enemy Speed", color: "#FF7A3D" }),
  Object.freeze({ id: "cursed_oath", name: "Cursed Oath", short: "Start with 1 Cursed Relic", color: "#C056FF" }),
  Object.freeze({ id: "elite_tide", name: "Champion Tide", short: "2× Champions · +35% XP", color: "#5EEAD4" }),
  Object.freeze({ id: "short_fuses", name: "Overclocked", short: "-20% Cooldowns · +25% Swarm", color: "#7DD3FC" }),
]);

export const DAILY_MUTATOR_BY_ID = Object.freeze(Object.fromEntries(DAILY_MUTATORS.map((m) => [m.id, m])));

export function hashSeedString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

export function createSeededRng(seedInput) {
  let a = typeof seedInput === "number" ? (seedInput >>> 0) : hashSeedString(String(seedInput));
  if (a === 0) a = 0x6D2B79F5;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getUtcDateKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getDailyTrialConfig(dateKey = getUtcDateKey()) {
  const rng = createSeededRng(`duskward-daily-${dateKey}`);
  const stage = STAGE_ORDER[Math.floor(rng() * STAGE_ORDER.length)];
  const difficulty = rng() < 0.45 ? "nightmare" : "hard";
  const pool = DAILY_MUTATORS.slice();
  const mutators = [];
  for (let i = 0; i < 2 && pool.length; i++) {
    const idx = Math.floor(rng() * pool.length);
    mutators.push(pool.splice(idx, 1)[0]);
  }
  return {
    dateKey,
    seed: `daily:${dateKey}`,
    stage,
    difficulty,
    mutators,
  };
}

// ============================================================================
// PILLAR 6: CODEX BESTIARY ENTRIES
// ============================================================================
export const BESTIARY_ENTRIES = Object.freeze([
  Object.freeze({ id: "bat", name: "Dusk Bat", tier: "Horde", tip: "Fast fragile flanker; swarms early waves." }),
  Object.freeze({ id: "zombie", name: "Ash Ghoul", tier: "Horde", tip: "Relentless shambler with sturdy body block." }),
  Object.freeze({ id: "skeleton", name: "Bone Stalker", tier: "Horde", tip: "Agile skeletal raider that closes gaps quickly." }),
  Object.freeze({ id: "wolf", name: "Shadow Hound", tier: "Elite", tip: "Crouches with a red gleam before a predictive flank lunge." }),
  Object.freeze({ id: "mage", name: "Blood Cultist", tier: "Elite", tip: "Holds distance to fire crimson bolts—use cover walls." }),
  Object.freeze({ id: "ghost", name: "Wraith", tier: "Elite", tip: "Phases effortlessly through walls to ambush behind cover." }),
  Object.freeze({ id: "golem", name: "Obsidian Brute", tier: "Elite", tip: "Armored juggernaut protected by a breakable spectral ward." }),
  Object.freeze({ id: "slime", name: "Ichor Slime", tier: "Elite", tip: "Splits into fast slimelings upon death." }),
  Object.freeze({ id: "bomber", name: "Lantern Fiend", tier: "Elite", tip: "Arms a lethal fuse when near—dash out of its crimson ring." }),
  Object.freeze({ id: "illusionist", name: "Twin Phantom", tier: "Elite", tip: "Spawns flickering decoys to obscure its true body." }),
  Object.freeze({ id: "marksman", name: "Dusk Marksman", tier: "Tactical", tip: "Freezes its red laser sight for 0.23s before firing—duck behind walls!" }),
  Object.freeze({ id: "warden", name: "Hex Warden", tier: "Tactical", tip: "Tethers nearby allies with a 45% shield—slay the Warden first." }),
  Object.freeze({ id: "lobber", name: "Cinder Lobber", tier: "Tactical", tip: "Arches burning flasks over walls that leave scorched ground." }),
  Object.freeze({ id: "rusher", name: "Volatile Rusher", tier: "Tactical", tip: "Sprints wildly when wounded, detonating in a blast on death." }),
  Object.freeze({ id: "gilded_mimic", name: "Gilded Mimic", tier: "Event", tip: "Fleeing treasure fiend—slay it before it escapes for a free Rare Chest!" }),
  Object.freeze({ id: "briar_warden", name: "Briar Warden", tier: "Mini-Boss", tip: "Whisperwood Wave 5 guardian; unleashes thorny lane slams." }),
  Object.freeze({ id: "blood_inquisitor", name: "Blood Inquisitor", tier: "Mini-Boss", tip: "Whisperwood Wave 8 zealot; swings wide crimson censer arcs." }),
  Object.freeze({ id: "bone_colossus", name: "Bone Colossus", tier: "Mini-Boss", tip: "Bone Crypt Wave 5 titan; telegraphs shattering lane charges." }),
  Object.freeze({ id: "cinder_archon", name: "Cinder Archon", tier: "Mini-Boss", tip: "Bone Crypt Wave 8 pyromancer; rains burning mortar zones." }),
  Object.freeze({ id: "rime_stalker", name: "Rime Stalker", tier: "Mini-Boss", tip: "Frost Tundra Wave 5 hunter; blinks aggressively with ice trails." }),
  Object.freeze({ id: "glacial_juggernaut", name: "Glacial Juggernaut", tier: "Mini-Boss", tip: "Frost Tundra Wave 8 armored brute; fires freezing shockwaves." }),
  Object.freeze({ id: "reaper", name: "The Reaper", tier: "Sovereign", tip: "Whisperwood Boss: Crescent rush corridors & returning boomerang scythes." }),
  Object.freeze({ id: "necromancer", name: "The Necromancer", tier: "Sovereign", tip: "Bone Crypt Boss: Breakable Bone Ward & Grave Cages with a 75° escape gap." }),
  Object.freeze({ id: "void_lord", name: "Void Lord", tier: "Sovereign", tip: "Frost Tundra Boss: Reversing Abyssal Beams & collapsing void singularities." }),
  Object.freeze({ id: "chrono_lich", name: "Chrono Lich", tier: "Sovereign", tip: "Endless Sovereign: Frozen pendulum bullets & True Echoes (strike the gold-masked one!)." }),
]);
