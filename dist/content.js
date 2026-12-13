// Expanded Roguelike Content Catalog, RoR2 Stack Math & Exact Stat-Diff Engine for DUSKWARD (extended: true only).
// Zero DOM dependencies. Imported by dist/sim.js, dist/sprites.js, dist/renderer.js, dist/app.js.

export const STAGE_ORDER = Object.freeze(["forest", "crypt", "tundra"]);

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
  Object.freeze({ id: "DUSK", from: 0, color: "#9AA7B8" }),
  Object.freeze({ id: "GLOAMING", from: 90, color: "#5EEAD4" }),
  Object.freeze({ id: "DREAD", from: 180, color: "#F5C451" }),
  Object.freeze({ id: "TORMENT", from: 270, color: "#FF7A3D" }),
  Object.freeze({ id: "ABYSSAL", from: 390, color: "#E03E4F" }),
  Object.freeze({ id: "ECLIPSE", from: 540, color: "#C056FF" }),
]);

export function getNightEscalation(totalTimeSec = 0) {
  const t = Math.max(0, totalTimeSec || 0);
  const steps30 = Math.floor(t / 30);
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
    // +14% HP & +7% DMG per minute, stepping cleanly every 30s
    hpMult: 1 + steps30 * 0.07,
    dmgMult: 1 + steps30 * 0.035,
    championChance: Math.min(0.26, 0.04 + steps30 * 0.014),
  };
}

// ---------------------------------------------------------------------------
// RoR2 Weapon Proc Coefficients (0.25 - 1.0)
// ---------------------------------------------------------------------------
export const WEAPON_PROC_COEFFS = Object.freeze({
  // Heavy / deliberate hits -> 1.0
  whip: 1.0,
  crossbow: 1.0,
  mortar: 1.0,
  guillotine: 1.0,
  railgun: 1.0,
  mine: 0.9,
  bell: 0.9,
  censer: 0.85,
  // Medium cadence -> 0.6 - 0.8
  lightning: 0.8,
  frost_nova: 0.8,
  magic_wand: 0.75,
  boomerang: 0.75,
  sawblade: 0.75,
  knife: 0.7,
  tome: 0.7,
  chains: 0.65,
  familiar: 0.6,
  // Rapid ticks / auras / beams -> 0.25 - 0.45
  totem: 0.45,
  retro_blaster: 0.4,
  mirror: 0.4,
  orbit: 0.35,
  plague: 0.35,
  soul_drain: 0.3,
  garlic: 0.25,
  // Proc-born / utility hits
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
  Object.freeze({ id: "D", name: "DISMAL", min: 0, max: 100, color: "#8E9AAB", decay: 16, xpMult: 1.0, soulMult: 1.0, speedMult: 1.0, atkSpeedMult: 1.0, bonusText: "" }),
  Object.freeze({ id: "C", name: "CRUEL", min: 100, max: 230, color: "#D8DEE9", decay: 22, xpMult: 1.0, soulMult: 1.0, speedMult: 1.0, atkSpeedMult: 1.0, bonusText: "" }),
  Object.freeze({ id: "B", name: "BRUTAL", min: 230, max: 400, color: "#4FD1C5", decay: 30, xpMult: 1.05, soulMult: 1.0, speedMult: 1.0, atkSpeedMult: 1.0, bonusText: "+5% XP" }),
  Object.freeze({ id: "A", name: "ANARCHIC", min: 400, max: 620, color: "#E03E4F", decay: 40, xpMult: 1.1, soulMult: 1.1, speedMult: 1.04, atkSpeedMult: 1.0, bonusText: "+10% XP · +10% ✦ · +4% SPD" }),
  Object.freeze({ id: "S", name: "SAVAGE!", min: 620, max: 900, color: "#FF5A36", decay: 54, xpMult: 1.15, soulMult: 1.2, speedMult: 1.06, atkSpeedMult: 1.0, bonusText: "+15% XP · +20% ✦ · +6% SPD" }),
  Object.freeze({ id: "SS", name: "SADISTIC!!", min: 900, max: 1250, color: "#C056FF", decay: 72, xpMult: 1.22, soulMult: 1.3, speedMult: 1.09, atkSpeedMult: 1.0, bonusText: "+22% XP · +30% ✦ · +9% SPD" }),
  Object.freeze({ id: "SSS", name: "SOVEREIGN OF DUSK!!!", min: 1250, max: 1600, color: "#FFD166", decay: 95, xpMult: 1.3, soulMult: 1.4, speedMult: 1.12, atkSpeedMult: 1.1, bonusText: "+30% XP · +40% ✦ · +12% SPD · +10% HASTE" }),
]);

export function getStyleRankIndex(pts) {
  for (let i = STYLE_RANKS.length - 1; i >= 0; i--) {
    if (pts >= STYLE_RANKS[i].min) return i;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// 13 Extended Weapons (+ 11 Base = 24 Weapons Total)
// ---------------------------------------------------------------------------
export const EXT_WEAPON_DEFS = Object.freeze([
  Object.freeze({
    id: "censer",
    name: "Cinder Censer",
    evolveName: "Purgatory Thurible",
    shortHook: "Flaming chain arc leaving burning hellfire pools.",
    desc: "Swings a blazing brass censer leaving burning ground pools (3.0s) that sear foes.",
    evolveBullets: ["Twin 360° counter-swinging censers", "3 roaring blue-gold hellfire pools", "Pools slow foes by 30%"],
    baseDamage: 18,
    baseCooldown: 1.65,
    baseRange: 112,
    projectileCount: 1,
    piercing: true,
    type: "censer",
    burnDuration: 3.0,
    evolveLevel: 5,
    procCoeff: 0.85,
  }),
  Object.freeze({
    id: "crossbow",
    name: "Spectral Crossbow",
    evolveName: "Phantom Ballista",
    shortHook: "Sniper bolt ricocheting off cover walls.",
    desc: "Targets the highest-HP enemy with silver bolts that bounce off arena walls (+25% crit dmg).",
    evolveBullets: ["Heavy piercing rail-bolts", "Ricochets up to 4× off walls", "Crimson starburst explosion on end"],
    baseDamage: 26,
    baseCooldown: 1.35,
    baseRange: 520,
    projectileCount: 1,
    piercing: false,
    type: "crossbow",
    speed: 740,
    bounces: 2,
    evolveLevel: 5,
    evolveBonusCrit: 0.12,
    procCoeff: 1.0,
  }),
  Object.freeze({
    id: "bell",
    name: "Graveyard Bells",
    evolveName: "Cathedral Requiem",
    shortHook: "Sonic bell toll that stuns & clears bullets.",
    desc: "Manifests a ghostly bell above clusters that stuns foes (0.4s) and vaporizes enemy bullets.",
    evolveBullets: ["Triple cascading golden bell tolls", "Massive intersecting sonic waves", "Executes non-boss foes below 15% HP"],
    baseDamage: 28,
    baseCooldown: 2.6,
    baseRange: 148,
    projectileCount: 1,
    piercing: true,
    type: "bell",
    stunDuration: 0.4,
    evolveLevel: 5,
    procCoeff: 0.9,
  }),
  Object.freeze({
    id: "mortar",
    name: "Brimstone Mortar",
    evolveName: "Abyssal Bombard",
    shortHook: "High-arc firebombs lobbed straight over walls.",
    desc: "Lobs volatile gothic shells in a parabolic arc over arena cover for heavy AoE blasts.",
    evolveBullets: ["Staggered 3-shell meteor barrage", "Scatters burning shrapnel pools", "Expanded crater shockwaves"],
    baseDamage: 40,
    baseCooldown: 2.35,
    baseRange: 440,
    blastRadius: 92,
    projectileCount: 1,
    piercing: true,
    type: "mortar",
    evolveLevel: 5,
    procCoeff: 1.0,
  }),
  Object.freeze({
    id: "familiar",
    name: "Shadow Familiar",
    evolveName: "Murder of Dusk",
    shortHook: "Autonomous hunting raven ignoring walls.",
    desc: "Summons a spectral Shadow Raven that dives through cultists and weakened targets across cover.",
    evolveBullets: ["Coordinated flock of 3 phantom ravens", "+25% faster dive speed", "Blazing crimson feather trails"],
    baseDamage: 15,
    baseCooldown: 0.35,
    baseRange: 480,
    projectileCount: 1,
    piercing: true,
    type: "familiar",
    evolveLevel: 5,
    procCoeff: 0.6,
  }),
  Object.freeze({
    id: "guillotine",
    name: "Spectral Guillotine",
    evolveName: "Sovereign Verdict",
    shortHook: "Colossal blade drop executing wounded foes.",
    desc: "Locks a frame above the strongest foe and slams down for massive damage (+60% vs <40% HP).",
    evolveBullets: ["Executions chain up to 3 free drops", "Blinding crimson-gold shockwaves", "Massive boss-chunking burst"],
    baseDamage: 62,
    baseCooldown: 2.45,
    baseRange: 380,
    blastRadius: 56,
    projectileCount: 1,
    piercing: true,
    type: "guillotine",
    evolveLevel: 5,
    procCoeff: 1.0,
  }),
  Object.freeze({
    id: "chains",
    name: "Sanguine Chains",
    evolveName: "Binding of Agony",
    shortHook: "Harpoons foes to share 40% of all damage.",
    desc: "Links up to 3 nearby enemies with crimson chains (4.0s); 40% of any hit echoes to linked foes.",
    evolveBullets: ["Links up to 6 enemies in a hex-web", "Slows linked foes by 30% & echoes 65% dmg", "Linked deaths detonate all chained corpses"],
    baseDamage: 16,
    baseCooldown: 2.8,
    baseRange: 320,
    linkCount: 3,
    linkDuration: 4.0,
    sharePct: 0.4,
    projectileCount: 1,
    piercing: true,
    type: "chains",
    evolveLevel: 5,
    procCoeff: 0.65,
  }),
  Object.freeze({
    id: "mirror",
    name: "Phantom Mirrors",
    evolveName: "Hall of Reflections",
    shortHook: "Laser turrets that duplicate passing bolts.",
    desc: "Conjures 2 ornate mirrors (8.0s) firing laser rays between them and duplicating passing projectiles.",
    evolveBullets: ["Conjures 4 rotating prism mirrors", "Geometric crimson-gold laser cathedral", "Doubles refraction & duplication coverage"],
    baseDamage: 20,
    baseCooldown: 4.2,
    baseRange: 250,
    mirrorCount: 2,
    mirrorDuration: 8.0,
    projectileCount: 2,
    piercing: true,
    type: "mirror",
    evolveLevel: 5,
    procCoeff: 0.4,
  }),
  Object.freeze({
    id: "plague",
    name: "Plague Lantern",
    evolveName: "Blight Apothecary",
    shortHook: "Alchemical flasks spreading contagious Blight.",
    desc: "Lobs emerald flasks over walls into miasma pools (3.5s); Blighted deaths spread fresh clouds.",
    evolveBullets: ["Golden-emerald volatile inferno clouds", "Blighted deaths trigger toxic micro-explosions", "Cascading swarm contagion"],
    baseDamage: 19,
    baseCooldown: 2.1,
    baseRange: 380,
    blastRadius: 72,
    cloudDuration: 3.5,
    projectileCount: 1,
    piercing: true,
    type: "plague",
    evolveLevel: 5,
    procCoeff: 0.35,
  }),
  // --- 4 Brand-New v1.0 Weapons ---
  Object.freeze({
    id: "railgun",
    name: "Witchfire Arquebus",
    evolveName: "Judgment Cannon",
    shortHook: "Piercing rail-shot through foes & haze.",
    desc: "Locks a brief 0.22s crimson sightline on the strongest foe, then blasts an instant piercing rail-slug.",
    evolveBullets: ["Blinding golden-crimson Judgment beam", "Pierces infinite foes & shatters shields", "Massive beam width & +15% Crit Chance"],
    baseDamage: 48,
    baseCooldown: 1.95,
    baseRange: 720,
    projectileCount: 1,
    piercing: true,
    type: "railgun",
    evolveLevel: 5,
    evolveBonusCrit: 0.15,
    procCoeff: 1.0,
  }),
  Object.freeze({
    id: "sawblade",
    name: "Rusted Chakram",
    evolveName: "Bloodmill Gyre",
    shortHook: "Wall-bouncing buzzsaw that shreds armor.",
    desc: "Launches a serrated sawblade bouncing up to 3× off walls and applying +15% vulnerability (3s).",
    evolveBullets: ["Each wall bounce splits a fast mini-saw", "Bounces up to 5× off cover walls", "Shreds foe armor for +25% dmg taken"],
    baseDamage: 24,
    baseCooldown: 1.55,
    baseRange: 640,
    speed: 520,
    bounces: 3,
    projectileCount: 1,
    piercing: true,
    type: "sawblade",
    evolveLevel: 5,
    procCoeff: 0.75,
  }),
  Object.freeze({
    id: "tome",
    name: "Grimoire of Swarm",
    evolveName: "Legion of Ash",
    shortHook: "Homing salvo of explosive ink-skulls.",
    desc: "Fires curving homing spectral skulls at elites and wounded foes that burst in dark splash rings.",
    evolveBullets: ["Rapid salvo of crimson-gold crowned skulls", "+2 bonus skulls per cast", "Expanded splash detonation radius"],
    baseDamage: 21,
    baseCooldown: 1.45,
    baseRange: 500,
    speed: 400,
    explodeRadius: 54,
    projectileCount: 2,
    piercing: false,
    type: "tome",
    evolveLevel: 5,
    procCoeff: 0.7,
  }),
  Object.freeze({
    id: "totem",
    name: "Pyre Conduit",
    evolveName: "Cathedral Spire",
    shortHook: "Deploys linked lightning-flame spires.",
    desc: "Plants glowing iron spires (10s, max 3) that zap nearby foes and stretch searing laser fences between pairs.",
    evolveBullets: ["Up to 4 overcharged Cathedral Spires", "Pulsing shockwaves along connecting fences", "+30% beam thickness & zap cadence"],
    baseDamage: 16,
    baseCooldown: 3.4,
    baseRange: 360,
    duration: 10.0,
    maxSpires: 3,
    projectileCount: 1,
    piercing: true,
    type: "totem",
    evolveLevel: 5,
    procCoeff: 0.45,
  }),
]);

// ---------------------------------------------------------------------------
// 8 Extended Charms (+ 13 Base = 21 Charms Total in extended: true)
// ---------------------------------------------------------------------------
export const EXT_CHARM_DEFS = Object.freeze([
  Object.freeze({
    id: "multishot",
    name: "Split Sigil",
    maxStack: 4,
    shortHook: "+10% proj speed · +1 Projectile at Lv.2 & Lv.4.",
    description: "Boosts projectile speed by +10% per rank and grants +1 bonus projectile/strike at Lv.2 and Lv.4.",
    effect: Object.freeze({ projSpeedMult: 0.1, multishotThresholds: true }),
  }),
  Object.freeze({
    id: "execution",
    name: "Executioner's Mark",
    maxStack: 5,
    shortHook: "+14% dmg vs Bosses & wounded (<50% HP) foes.",
    description: "Deals +14% increased damage per rank against Bosses, Mini-Bosses, and any enemy below 50% HP.",
    effect: Object.freeze({ executeDmg: 0.14 }),
  }),
  Object.freeze({
    id: "rift_treads",
    name: "Rift Treads",
    maxStack: 5,
    shortHook: "-10% Dash CD & burning spectral dash wake.",
    description: "Reduces Shadowstep Dash cooldown by 10% per rank and leaves a blazing wake that damages & slows foes.",
    effect: Object.freeze({ dashCdMult: -0.1, dashWake: 1 }),
  }),
  Object.freeze({
    id: "gilded_tether",
    name: "Gilded Tether",
    maxStack: 5,
    shortHook: "+16% Souls & +12% XP/Soul magnet range.",
    description: "Increases Souls gained by +16% and extends XP & Soul pickup pull radius by +12% per rank.",
    effect: Object.freeze({ soulMult: 0.16, magnetMult: 0.12 }),
  }),
  // --- 4 Brand-New v1.0 Charms ---
  Object.freeze({
    id: "proc_tome",
    name: "Resonance Seal",
    maxStack: 5,
    shortHook: "+12% Relic proc chance & +15% proc damage.",
    description: "Amplifies all on-hit Relic proc chances by +12% and Relic proc damage by +15% per rank.",
    effect: Object.freeze({ procChanceMult: 0.12, procDmgMult: 0.15 }),
  }),
  Object.freeze({
    id: "momentum",
    name: "Gale Sigil",
    maxStack: 5,
    shortHook: "Moving builds up to +12% weapon damage.",
    description: "Continuous movement charges momentum up to +12% weapon damage per rank (decays when still).",
    effect: Object.freeze({ momentumDmg: 0.12 }),
  }),
  Object.freeze({
    id: "greed",
    name: "Tollkeeper's Coin",
    maxStack: 4,
    shortHook: "+10% Souls & -7% Chest / Market prices.",
    description: "Grants +10% Souls gained and discounts all Arena Chests, Shrines, and Hollow Market prices by 7% per rank.",
    effect: Object.freeze({ soulMult: 0.1, shopDiscount: 0.07 }),
  }),
  Object.freeze({
    id: "overkill",
    name: "Cinder Wake",
    maxStack: 5,
    shortHook: "22% of overkill dmg erupts in a 75px blast.",
    description: "Excess killing-blow damage erupts as a crimson explosion (22% per rank in a 75px radius).",
    effect: Object.freeze({ overkillPct: 0.22 }),
  }),
]);

// ---------------------------------------------------------------------------
// 31 Infinite-Stackable Relics (14 Common, 11 Rare, 2 Cursed, 4 Boss Mythics)
// Zero filler tags! Concise 1-line shortHook + explicit stack formula in tooltip.
// ---------------------------------------------------------------------------
export const RELIC_DEFS = Object.freeze([
  // --- COMMON RELICS (14) ---
  Object.freeze({
    id: "obsidian_buckler",
    name: "Obsidian Buckler",
    rarity: "common",
    price: 95,
    shortHook: "Blocks 1 incoming hit every 22s.",
    stackNote: "Additional stacks shorten recharge hyperbolically.",
  }),
  Object.freeze({
    id: "vampire_fang",
    name: "Vampire Fang",
    rarity: "common",
    price: 90,
    shortHook: "Every 14th kill restores +4 HP.",
    stackNote: "Stacks lower kill threshold & add +2 HP healed.",
  }),
  Object.freeze({
    id: "gilded_lantern",
    name: "Gilded Lantern",
    rarity: "common",
    price: 85,
    shortHook: "+25% Souls & +20% wider lantern radius.",
    stackNote: "Soft-linear Souls gain & √n lantern expansion.",
  }),
  Object.freeze({
    id: "iron_bulwark",
    name: "Iron Bulwark",
    rarity: "common",
    price: 90,
    shortHook: "Near cover walls: +2 Armor & +15% haste.",
    stackNote: "Soft-linear Armor & attack haste near walls.",
  }),
  Object.freeze({
    id: "ashen_hourglass",
    name: "Ashen Hourglass",
    rarity: "common",
    price: 85,
    shortHook: "Altars channel 40% faster & last 25% longer.",
    stackNote: "Hyperbolic channel speed & soft-linear duration.",
  }),
  Object.freeze({
    id: "quicksilver_spur",
    name: "Quick-Silver Spur",
    rarity: "common",
    price: 100,
    shortHook: "-20% Dash cooldown & +15% dash distance.",
    stackNote: "Hyperbolic Dash cooldown reduction & extra reach.",
  }),
  Object.freeze({
    id: "alchemist_coin",
    name: "Alchemist's Coin",
    rarity: "common",
    price: 95,
    shortHook: "Soul pickups stack +3% haste for 5s (up to 8×).",
    stackNote: "Each stack adds +4 max haste stacks & deeper haste.",
  }),
  Object.freeze({
    id: "gargoyle_heart",
    name: "Gargoyle Heart",
    rarity: "common",
    price: 90,
    shortHook: "Stand still 1s: +4 Armor & +22% Area.",
    stackNote: "Soft-linear Armor & √n Area while stationary.",
  }),
  Object.freeze({
    id: "gravedigger_shovel",
    name: "Gravedigger's Shovel",
    rarity: "common",
    price: 90,
    shortHook: "+1 extra Arena Chest per stage & +40% Chest Souls.",
    stackNote: "Adds extra chests (up to +4) & more bonus Souls.",
  }),
  // --- 5 New Common RoR2 Relics ---
  Object.freeze({
    id: "wisp_lantern",
    name: "Wisp Lantern",
    rarity: "common",
    price: 105,
    shortHook: "Slain foes erupt in a 115% spectral flame blast.",
    stackNote: "+45% blast dmg & √n radius per additional stack.",
  }),
  Object.freeze({
    id: "lute_of_ruin",
    name: "Lute of Ruin",
    rarity: "common",
    price: 110,
    shortHook: "18% on-hit arcs chain-lightning to 2 nearby foes.",
    stackNote: "Hyperbolic proc chance & +1 chain target per stack.",
  }),
  Object.freeze({
    id: "crows_talons",
    name: "Crow's Talons",
    rarity: "common",
    price: 95,
    shortHook: "+35% damage against foes above 85% HP.",
    stackNote: "+25% soft-linear opener damage per extra stack.",
  }),
  Object.freeze({
    id: "barbed_halo",
    name: "Barbed Halo",
    rarity: "common",
    price: 95,
    shortHook: "Taking damage fires 5 piercing bone needles radially.",
    stackNote: "+2 bone needles & +30% needle damage per stack.",
  }),
  Object.freeze({
    id: "hunters_glass",
    name: "Hunter's Glass",
    rarity: "common",
    price: 100,
    shortHook: "+18% damage to Champions, Mini-Bosses & Bosses.",
    stackNote: "+14% soft-linear boss damage per extra stack.",
  }),

  // --- RARE RELICS (11) ---
  Object.freeze({
    id: "shatterglass_lens",
    name: "Shatterglass Lens",
    rarity: "rare",
    price: 195,
    shortHook: "Crits deal +35% dmg & splash 30% in 65px.",
    stackNote: "+15% splash & soft-linear crit power (0.25s ICD).",
  }),
  Object.freeze({
    id: "frostbite_signet",
    name: "Frostbite Signet",
    rarity: "rare",
    price: 175,
    shortHook: "+25% damage against slowed or stunned foes.",
    stackNote: "+25% soft-linear bonus per stack vs chilled/stunned.",
  }),
  Object.freeze({
    id: "shadow_decoy_bell",
    name: "Shadow Decoy Bell",
    rarity: "rare",
    price: 180,
    shortHook: "Dash leaves exploding decoy (2.5s, 8s ICD).",
    stackNote: "Shorter ICD & +45% blast damage per stack.",
  }),
  Object.freeze({
    id: "blood_pact_chalice",
    name: "Blood Pact Chalice",
    rarity: "rare",
    price: 190,
    shortHook: "+22% weapon damage, -15% Max HP.",
    stackNote: "Soft-linear damage boost; compounds -15% Max HP.",
  }),
  Object.freeze({
    id: "soul_prism",
    name: "Soul Prism",
    rarity: "rare",
    price: 170,
    shortHook: "Every 6th XP gem gives +1 ✦ & homing spark.",
    stackNote: "Fewer XP gems needed & +45% spark dmg per stack.",
  }),
  Object.freeze({
    id: "mirror_cloak",
    name: "Mirror Cloak",
    rarity: "rare",
    price: 190,
    shortHook: "Perfect Dodge fires 320% spectral counter-lance.",
    stackNote: "Faster ICD & +140% counter-lance dmg per stack.",
  }),
  Object.freeze({
    id: "bloodied_metronome",
    name: "Bloodied Metronome",
    rarity: "rare",
    price: 185,
    shortHook: "Every 4s beat window: +35% Crit Damage.",
    stackNote: "Soft-linear crit & hit surge during 1.0s beat.",
  }),
  Object.freeze({
    id: "cursed_dice",
    name: "Cursed Dice",
    rarity: "rare",
    price: 205,
    shortHook: "+11% Crit & +1 Free Level-Up Reroll [R].",
    stackNote: "Hyperbolic Crit Chance & +1 Reroll per stack.",
  }),
  // --- 3 New Rare RoR2 Relics ---
  Object.freeze({
    id: "atg_bone_pod",
    name: "AtG Bone-Pod",
    rarity: "rare",
    price: 215,
    shortHook: "10% on-hit fires a homing missile for 240% dmg.",
    stackNote: "Hyperbolic chance & +120% missile damage per stack.",
  }),
  Object.freeze({
    id: "executioners_bell",
    name: "Executioner's Bell",
    rarity: "rare",
    price: 210,
    shortHook: "Instantly executes non-boss foes below 12% HP.",
    stackNote: "Hyperbolic execute threshold (asymptote 28% HP).",
  }),
  Object.freeze({
    id: "ember_signet",
    name: "Ember Signet",
    rarity: "rare",
    price: 200,
    shortHook: "Heavy hits (>=180% dmg) summon a roaring fire vortex.",
    stackNote: "+65% vortex dmg & faster ICD per stack (8s base).",
  }),

  // --- CURSED / LUNAR RELICS (2 — Sold ONLY on Cursed Offering pedestal or rare Shrine of Chance!) ---
  Object.freeze({
    id: "obsidian_glass",
    name: "Shaped Obsidian Glass",
    rarity: "cursed",
    price: 165,
    shortHook: "+100% Weapon Damage, but cuts Max HP in HALF.",
    stackNote: "+100% dmg per stack; Max HP × 0.5^n.",
  }),
  Object.freeze({
    id: "gamblers_pact",
    name: "Pact of the Gambler",
    rarity: "cursed",
    price: 150,
    shortHook: "-25% Chest & Market prices; +20% foe aggression.",
    stackNote: "Hyperbolic price discount; +20% foe speed/spawns.",
  }),

  // --- MAIN BOSS EXCLUSIVE MYTHIC RELICS (4 — Main Boss Vault drops ONLY, stackable in Endless!) ---
  Object.freeze({
    id: "pale_scythe",
    name: "Pale Scythe of the Reaper",
    rarity: "mythic",
    bossId: "reaper",
    bossSource: "The Reaper (Whisperwood)",
    price: 0,
    shortHook: "Every 8th attack: 140% harvest wave & +12% Crit.",
    stackNote: "Fewer attacks per wave, +45% wave dmg & hyperbolic Crit.",
  }),
  Object.freeze({
    id: "ash_crown",
    name: "Crown of the Ash Sovereign",
    rarity: "mythic",
    bossId: "necromancer",
    bossSource: "The Necromancer (Bone Crypt)",
    price: 0,
    shortHook: "14% on-kill chance to raise hunting spectral wisps.",
    stackNote: "Hyperbolic raise chance & +2 max active wisps per stack.",
  }),
  Object.freeze({
    id: "void_heart",
    name: "Heart of the Void",
    rarity: "mythic",
    bossId: "void_lord",
    bossSource: "Void Lord (Frost Tundra)",
    price: 0,
    shortHook: "11s gravity well pull & permanent +18% Area.",
    stackNote: "Faster gravity pulse & √n Area scaling per stack.",
  }),
  Object.freeze({
    id: "chrono_pendulum",
    name: "Chrono Pendulum",
    rarity: "mythic",
    bossId: "chrono_lich",
    bossSource: "Chrono Lich (Endless Descent)",
    price: 0,
    shortHook: "Fatal hit triggers Temporal Rewind & -12% CD.",
    stackNote: "+1 Rewind per stage & hyperbolic cooldown reduction.",
  }),
]);

export const RELIC_BY_ID = Object.freeze(Object.fromEntries(RELIC_DEFS.map((r) => [r.id, r])));
export const BOSS_MYTHIC_BY_BOSS = Object.freeze({
  reaper: "pale_scythe",
  necromancer: "ash_crown",
  void_lord: "void_heart",
  ice_queen: "void_heart",
  chrono_lich: "chrono_pendulum",
});

// Exact current stacked math & next-stack preview for tooltips & chest reveals
export function getRelicStackSummary(id, count = 1) {
  const n = Math.max(1, count || 1);
  const nxt = n + 1;
  const pct = (x) => `${Math.round(x * 100)}%`;
  switch (id) {
    case "obsidian_buckler": {
      const cd = (k) => (22 / (1 + 0.35 * (k - 1))).toFixed(1);
      return { current: `Blocks 1 hit every ${cd(n)}s`, next: `Next stack (×${nxt}): ${cd(nxt)}s recharge` };
    }
    case "vampire_fang": {
      const req = (k) => Math.max(4, Math.round(14 / (1 + 0.3 * (k - 1))));
      const heal = (k) => 4 + (k - 1) * 2;
      return { current: `Every ${req(n)} kills: +${heal(n)} HP`, next: `Next stack (×${nxt}): Every ${req(nxt)} kills (+${heal(nxt)} HP)` };
    }
    case "gilded_lantern": {
      const s = (k) => pct(softLinear(k, 0.25));
      const r = (k) => pct(sqrtScale(k, 0.2) - 1);
      return { current: `+${s(n)} Souls · +${r(n)} Lantern`, next: `Next stack (×${nxt}): +${s(nxt)} Souls · +${r(nxt)} Lantern` };
    }
    case "iron_bulwark": {
      const arm = (k) => Math.round(softLinear(k, 2));
      const h = (k) => pct(softLinear(k, 0.15));
      return { current: `Near cover: +${arm(n)} Armor · +${h(n)} Haste`, next: `Next stack (×${nxt}): +${arm(nxt)} Armor · +${h(nxt)} Haste` };
    }
    case "ashen_hourglass": {
      const ch = (k) => (2.0 / (1 + 0.65 * k)).toFixed(2);
      const dur = (k) => pct(softLinear(k, 0.25));
      return { current: `Channel ${ch(n)}s · +${dur(n)} Altar duration`, next: `Next stack (×${nxt}): ${ch(nxt)}s · +${dur(nxt)} duration` };
    }
    case "quicksilver_spur": {
      const cd = (k) => pct(hyperbolic(k, 0.25));
      const d = (k) => pct(softLinear(k, 0.15));
      return { current: `-${cd(n)} Dash CD · +${d(n)} Dash reach`, next: `Next stack (×${nxt}): -${cd(nxt)} CD · +${d(nxt)} reach` };
    }
    case "alchemist_coin": {
      const cap = (k) => 8 + (k - 1) * 4;
      return { current: `Up to ${cap(n)} stacks (+${pct(hyperbolic(cap(n), 0.045))} max haste)`, next: `Next stack (×${nxt}): up to ${cap(nxt)} stacks` };
    }
    case "gargoyle_heart": {
      const arm = (k) => Math.round(softLinear(k, 4));
      const area = (k) => pct(sqrtScale(k, 0.22) - 1);
      return { current: `Stationary: +${arm(n)} Armor · +${area(n)} Area`, next: `Next stack (×${nxt}): +${arm(nxt)} Armor · +${area(nxt)} Area` };
    }
    case "gravedigger_shovel": {
      const ex = (k) => Math.min(4, k);
      const bonus = (k) => pct(softLinear(k, 0.4));
      return { current: `+${ex(n)} Chest/stage · +${bonus(n)} Chest Souls`, next: `Next stack (×${nxt}): +${ex(nxt)} Chest · +${bonus(nxt)} Souls` };
    }
    case "wisp_lantern": {
      const d = (k) => Math.round((1.15 + 0.45 * (k - 1)) * 100);
      const r = (k) => Math.round(76 * sqrtScale(k, 0.24));
      return { current: `On-kill blast: ${d(n)}% dmg (${r(n)}px)`, next: `Next stack (×${nxt}): ${d(nxt)}% dmg (${r(nxt)}px)` };
    }
    case "lute_of_ruin": {
      const p = (k) => pct(hyperbolic(k, 0.22));
      const tg = (k) => 2 + (k - 1);
      return { current: `${p(n)} proc → arcs to ${tg(n)} foes`, next: `Next stack (×${nxt}): ${p(nxt)} proc → ${tg(nxt)} foes` };
    }
    case "crows_talons": {
      const d = (k) => pct(0.35 + softLinear(k - 1, 0.25));
      return { current: `+${d(n)} dmg vs >85% HP foes`, next: `Next stack (×${nxt}): +${d(nxt)} opener dmg` };
    }
    case "barbed_halo": {
      const cnt = (k) => 5 + (k - 1) * 2;
      const mul = (k) => Math.round((1 + 0.3 * (k - 1)) * 100);
      return { current: `On hit: ${cnt(n)} needles (${mul(n)}% power)`, next: `Next stack (×${nxt}): ${cnt(nxt)} needles (${mul(nxt)}%)` };
    }
    case "hunters_glass": {
      const d = (k) => pct(0.18 + softLinear(k - 1, 0.14));
      return { current: `+${d(n)} dmg vs Champions & Bosses`, next: `Next stack (×${nxt}): +${d(nxt)} boss dmg` };
    }
    case "shatterglass_lens": {
      const c = (k) => pct(softLinear(k, 0.35));
      const sp = (k) => Math.round((0.3 + 0.15 * (k - 1)) * 100);
      return { current: `+${c(n)} Crit dmg · ${sp(n)}% splash`, next: `Next stack (×${nxt}): +${c(nxt)} Crit · ${sp(nxt)}% splash` };
    }
    case "frostbite_signet": {
      const d = (k) => pct(softLinear(k, 0.25));
      return { current: `+${d(n)} dmg vs chilled/stunned`, next: `Next stack (×${nxt}): +${d(nxt)} dmg` };
    }
    case "shadow_decoy_bell": {
      const cd = (k) => (8 / (1 + 0.35 * (k - 1))).toFixed(1);
      const pw = (k) => Math.round((1 + softLinear(k - 1, 0.45)) * 100);
      return { current: `Decoy blast ${pw(n)}% (${cd(n)}s ICD)`, next: `Next stack (×${nxt}): ${pw(nxt)}% (${cd(nxt)}s ICD)` };
    }
    case "blood_pact_chalice": {
      const d = (k) => pct(softLinear(k, 0.22));
      const hp = (k) => pct(1 - Math.pow(0.85, k));
      return { current: `+${d(n)} Weapon DMG · -${hp(n)} Max HP`, next: `Next stack (×${nxt}): +${d(nxt)} DMG · -${hp(nxt)} HP` };
    }
    case "soul_prism": {
      const req = (k) => Math.max(2, 7 - k);
      const pw = (k) => Math.round((1 + 0.45 * (k - 1)) * 100);
      return { current: `Every ${req(n)} XP gems: +1 ✦ & ${pw(n)}% spark`, next: `Next stack (×${nxt}): Every ${req(nxt)} gems (${pw(nxt)}%)` };
    }
    case "mirror_cloak": {
      const pw = (k) => Math.round((3.2 + 1.4 * (k - 1)) * 100);
      const cd = (k) => (2.0 / (1 + 0.35 * (k - 1))).toFixed(1);
      return { current: `Counter-lance ${pw(n)}% (${cd(n)}s ICD)`, next: `Next stack (×${nxt}): ${pw(nxt)}% (${cd(nxt)}s ICD)` };
    }
    case "bloodied_metronome": {
      const c = (k) => pct(softLinear(k, 0.35));
      return { current: `4s beat window: +${c(n)} Crit dmg`, next: `Next stack (×${nxt}): +${c(nxt)} beat Crit dmg` };
    }
    case "cursed_dice": {
      const cr = (k) => pct(hyperbolic(k, 0.12));
      return { current: `+${cr(n)} Crit · +${n} Reroll${n > 1 ? "s" : ""}`, next: `Next stack (×${nxt}): +${cr(nxt)} Crit · +${nxt} Rerolls` };
    }
    case "atg_bone_pod": {
      const ch = (k) => pct(hyperbolic(k, 0.11));
      const d = (k) => Math.round((2.4 + 1.2 * (k - 1)) * 100);
      return { current: `${ch(n)} proc → ${d(n)}% homing missile`, next: `Next stack (×${nxt}): ${ch(nxt)} proc → ${d(nxt)}% dmg` };
    }
    case "executioners_bell": {
      const th = (k) => (28 * hyperbolic(k, 0.75)).toFixed(1);
      return { current: `Executes non-boss foes < ${th(n)}% HP`, next: `Next stack (×${nxt}): < ${th(nxt)}% HP (cap 28%)` };
    }
    case "ember_signet": {
      const d = (k) => Math.round((1 + 0.65 * (k - 1)) * 100);
      const cd = (k) => (8 / (1 + 0.25 * (k - 1))).toFixed(1);
      return { current: `Fire vortex ${d(n)}% power (${cd(n)}s ICD)`, next: `Next stack (×${nxt}): ${d(nxt)}% (${cd(nxt)}s ICD)` };
    }
    case "obsidian_glass": {
      const d = (k) => `${k * 100}%`;
      const hp = (k) => `${Math.max(1, Math.round(Math.pow(0.5, k) * 100))}%`;
      return { current: `+${d(n)} Weapon DMG · Max HP reduced to ${hp(n)}`, next: `Next stack (×${nxt}): +${d(nxt)} DMG · Max HP ${hp(nxt)}` };
    }
    case "gamblers_pact": {
      const disc = (k) => pct(0.55 * hyperbolic(k, 0.85));
      const agg = (k) => `${k * 20}%`;
      return { current: `-${disc(n)} Shop/Chest prices · +${agg(n)} foe aggression`, next: `Next stack (×${nxt}): -${disc(nxt)} prices · +${agg(nxt)} aggression` };
    }
    case "pale_scythe": {
      const req = (k) => Math.max(4, 9 - k);
      const pw = (k) => Math.round((1.4 + 0.45 * (k - 1)) * 100);
      const cr = (k) => pct(hyperbolic(k, 0.14));
      return { current: `Every ${req(n)}th atk: ${pw(n)}% wave · +${cr(n)} Crit`, next: `Next stack (×${nxt}): ${req(nxt)}th atk · ${pw(nxt)}% · +${cr(nxt)} Crit` };
    }
    case "ash_crown": {
      const ch = (k) => pct(hyperbolic(k, 0.16));
      const max = (k) => 4 + (k - 1) * 2;
      return { current: `${ch(n)} wisp on kill (max ${max(n)})`, next: `Next stack (×${nxt}): ${ch(nxt)} chance (max ${max(nxt)})` };
    }
    case "void_heart": {
      const cd = (k) => (11 / (1 + 0.25 * (k - 1))).toFixed(1);
      const ar = (k) => pct(sqrtScale(k, 0.18) - 1);
      return { current: `Gravity pulse ${cd(n)}s · +${ar(n)} Area`, next: `Next stack (×${nxt}): ${cd(nxt)}s pulse · +${ar(nxt)} Area` };
    }
    case "chrono_pendulum": {
      const cd = (k) => pct(0.45 * hyperbolic(k, 0.36));
      return { current: `${n} Rewind${n > 1 ? "s" : ""}/stage · -${cd(n)} Cooldowns`, next: `Next stack (×${nxt}): ${nxt} Rewinds · -${cd(nxt)} CD` };
    }
    default: {
      const r = RELIC_BY_ID[id];
      return { current: r?.shortHook || "", next: r?.stackNote || "" };
    }
  }
}

// Concise weapon short hooks + evolution bullets for the base 11 weapons (for hover-expand cards)
export const BASE_WEAPON_UI_META = Object.freeze({
  whip: Object.freeze({
    shortHook: "Dual horizontal crimson whip-crack.",
    evolveBullets: ["Full 360° crimson hurricane slash ring", "Serrated dual-layer shockwaves"],
  }),
  magic_wand: Object.freeze({
    shortHook: "Homing spectral comet bolt.",
    evolveBullets: ["+2 bonus bolts (triple volley)", "Twin-helix golden-teal comets"],
  }),
  knife: Object.freeze({
    shortHook: "Rapid piercing silver dagger.",
    evolveBullets: ["5-blade crimson fan volley", "Permanent +10% Crit Chance"],
  }),
  orbit: Object.freeze({
    shortHook: "Rotating runic blades circling you.",
    evolveBullets: ["Counter-rotating Twin Ring (2× shards)", "+10% base shard damage"],
  }),
  lightning: Object.freeze({
    shortHook: "Instant sky bolt chaining at Lv.3+.",
    evolveBullets: ["3 simultaneous storm pillars", "+2 chain hops & +15% Crit Chance"],
  }),
  mine: Object.freeze({
    shortHook: "Timed runic floor blast trap.",
    evolveBullets: ["Dual linked cluster mines", "Cascading double blast radius"],
  }),
  garlic: Object.freeze({
    shortHook: "Steady spectral aura searing nearby foes.",
    evolveBullets: [],
  }),
  frost_nova: Object.freeze({
    shortHook: "Chilling crystal ring that slows foes.",
    evolveBullets: ["Delayed 0.4s diamond shatter echo", "Double freeze wave burst"],
  }),
  soul_drain: Object.freeze({
    shortHook: "Tether beam draining life & healing 25%.",
    evolveBullets: ["Dual braided gold-crimson tethers", "2× target lifesteal sustain"],
  }),
  boomerang: Object.freeze({
    shortHook: "Spinning piercing glaive that returns.",
    evolveBullets: ["Blazing golden-crimson reaper glaive", "-5% faster attack cooldown"],
  }),
  retro_blaster: Object.freeze({
    shortHook: "Paired piercing revolver rounds.",
    evolveBullets: ["Heavy arcane-gold rail tracers", "Piercing shock-rings on impact"],
  }),
});

// Exact Next-Level Stat-Diff Engine (Zero duplicate prose; hover reveals evolution/details)
export function getUpgradePreview(sim, choice, allWeaponById, allPassiveById, gothicWeapons, gothicPassives) {
  const isWeapon = choice.type === "weapon";
  if (isWeapon) {
    const def = allWeaponById[choice.id];
    const meta = gothicWeapons[choice.id];
    const baseUi = BASE_WEAPON_UI_META[choice.id];
    const existing = sim.player.weapons.find((w) => w.id === choice.id);
    const curLv = existing ? existing.level : 0;
    const nextLv = curLv + 1;
    const isEvolve = Boolean(def?.evolveLevel && nextLv === def.evolveLevel && !choice.maxed);
    const shortHook = def?.shortHook || baseUi?.shortHook || meta?.desc || "";
    const evolveBullets = def?.evolveBullets || baseUi?.evolveBullets || [];
    const evolveName = meta?.evolveName || def?.evolveName || null;
    const procCoeff = getWeaponProcCoeff(choice.id);

    const dmgAt = (lv) => Math.round(def.baseDamage * (1 + (lv - 1) * 0.2));
    const cdAt = (lv) => {
      let c = def.baseCooldown * Math.pow(0.92, lv - 1);
      if (lv >= (def.evolveLevel || 99) && def.evolveCooldownMult) c *= def.evolveCooldownMult;
      return c;
    };
    const rangeAt = (lv) => Math.round(def.baseRange * (1 + (lv - 1) * 0.1));
    const projAt = (lv) => {
      if (def.type === "orbit") {
        let n = def.projectileCount + Math.floor((lv - 1) / 2);
        if (lv >= 5) n *= 2;
        return n;
      }
      if (def.type === "projectile") {
        let n = def.projectileCount + Math.floor((lv - 1) / 2);
        if (lv >= 5 && def.id === "knife") n = Math.max(n, 5);
        if (lv >= 5 && def.id === "magic_wand") n += 2;
        return n;
      }
      if (def.id === "crossbow") return 1 + Math.floor((lv - 1) / 3);
      if (def.id === "mortar") return lv >= 5 ? 3 : 1 + Math.floor((lv - 1) / 3);
      if (def.id === "familiar") return lv >= 5 ? 3 : 1;
      if (def.id === "bell") return lv >= 5 ? 3 : 1;
      if (def.id === "chains") return lv >= 5 ? 6 : 3 + Math.floor((lv - 1) / 2);
      if (def.id === "mirror") return lv >= 5 ? 4 : 2;
      if (def.id === "lightning") return lv >= 5 ? 3 : 1;
      if (def.id === "sawblade") return 1 + Math.floor((lv - 1) / 2);
      if (def.id === "tome") return (lv >= 5 ? 4 : 2) + Math.floor((lv - 1) / 2);
      if (def.id === "totem") return lv >= 5 ? 4 : 3;
      return 1;
    };

    const chips = [];
    if (curLv === 0) {
      chips.push({ label: `DMG ${dmgAt(1)}`, tone: "base" });
      if (def.type !== "orbit" && def.type !== "familiar") {
        chips.push({ label: `CD ${cdAt(1).toFixed(2)}s`, tone: "base" });
      }
      chips.push({ label: `PROC ${procCoeff.toFixed(2)}×`, tone: "teal" });
    } else if (!choice.maxed) {
      const d0 = dmgAt(curLv), d1 = dmgAt(nextLv);
      if (d1 !== d0) chips.push({ label: `DMG ${d0} → ${d1}`, tone: "up" });
      if (def.type !== "orbit" && def.type !== "familiar") {
        const c0 = cdAt(curLv), c1 = cdAt(nextLv);
        if (Math.abs(c1 - c0) >= 0.01) chips.push({ label: `CD ${c0.toFixed(2)}s → ${c1.toFixed(2)}s`, tone: "up" });
      }
      const r0 = rangeAt(curLv), r1 = rangeAt(nextLv);
      if (r1 !== r0 && chips.length < 3) chips.push({ label: `RNG ${r0} → ${r1}`, tone: "up" });

      const p0 = projAt(curLv), p1 = projAt(nextLv);
      if (p1 > p0) {
        const noun = def.id === "orbit" ? "SHARDS" : def.id === "chains" ? "LINKS" : def.id === "familiar" ? "RAVENS" : def.id === "mirror" ? "MIRRORS" : def.id === "totem" ? "SPIRES" : "PROJ";
        chips.push({ label: `${noun} ${p0} → ${p1} (+${p1 - p0})`, tone: "highlight" });
      }
      if (def.id === "lightning" && nextLv === 3) {
        chips.push({ label: "CHAINS 0 → 3", tone: "highlight" });
      }
      if ((def.id === "crossbow" || def.id === "sawblade") && isEvolve) {
        chips.push({ label: def.id === "crossbow" ? "BOUNCES 2 → 4" : "BOUNCES 3 → 5", tone: "highlight" });
      }
    }

    return {
      shortHook,
      hoverDetail: evolveName ? `Proc Coeff ${procCoeff.toFixed(2)}× · Evolves at Lv.5 → ${evolveName}` : `Proc Coeff ${procCoeff.toFixed(2)}×`,
      chips,
      isEvolve,
      evolveName,
      evolveBullets,
      curLv,
      nextLv,
      procCoeff,
    };
  }

  // Charm (Passive) exact total stat diff
  const def = allPassiveById[choice.id];
  const meta = gothicPassives[choice.id];
  const existing = sim.player.passives[choice.id];
  const curLv = existing ? existing.count : 0;
  const nextLv = curLv + 1;
  const eff = def?.effect || {};
  const chips = [];

  const pctDiff = (label, step) => {
    const a = Math.round((Math.pow(1 + step, curLv) - 1) * 100);
    const b = Math.round((Math.pow(1 + step, nextLv) - 1) * 100);
    chips.push({ label: `${label} ${a >= 0 ? "+" : ""}${a}% → ${b >= 0 ? "+" : ""}${b}%`, tone: "up" });
  };
  const linPctDiff = (label, step) => {
    const a = Math.round(step * curLv * 100);
    const b = Math.round(step * nextLv * 100);
    chips.push({ label: `${label} ${a >= 0 ? "+" : ""}${a}% → ${b >= 0 ? "+" : ""}${b}%`, tone: "up" });
  };

  if (eff.maxHpMult) pctDiff("MAX HP", eff.maxHpMult);
  if (eff.hpRegen) chips.push({ label: `REGEN +${(eff.hpRegen * curLv).toFixed(1)} → +${(eff.hpRegen * nextLv).toFixed(1)}/s`, tone: "up" });
  if (eff.armor) chips.push({ label: `ARMOR +${eff.armor * curLv} → +${eff.armor * nextLv}`, tone: "up" });
  if (eff.speedMult) pctDiff("SPEED", eff.speedMult);
  if (eff.damageMult) pctDiff("DMG", eff.damageMult);
  if (eff.areaMult) pctDiff("AREA", eff.areaMult);
  if (eff.cooldownMult) pctDiff("CD", eff.cooldownMult);
  if (eff.magnetMult) pctDiff("MAGNET", eff.magnetMult);
  if (eff.expMult) pctDiff("XP", eff.expMult);
  if (eff.critChance) linPctDiff("CRIT", eff.critChance);
  if (eff.dodgeChance) linPctDiff("DODGE", eff.dodgeChance);
  if (eff.damageReduction) linPctDiff("MITIGATE", eff.damageReduction);
  if (eff.projSpeedMult) linPctDiff("PROJ SPD", eff.projSpeedMult);
  if (eff.multishotThresholds) {
    const p0 = curLv >= 4 ? 2 : curLv >= 2 ? 1 : 0;
    const p1 = nextLv >= 4 ? 2 : nextLv >= 2 ? 1 : 0;
    if (p1 > p0) chips.push({ label: `PROJ +${p0} → +${p1}`, tone: "highlight" });
  }
  if (eff.executeDmg) linPctDiff("EXEC DMG", eff.executeDmg);
  if (eff.dashCdMult) linPctDiff("DASH CD", eff.dashCdMult);
  if (eff.soulMult) linPctDiff("SOULS", eff.soulMult);
  if (eff.procChanceMult) linPctDiff("PROC %", eff.procChanceMult);
  if (eff.procDmgMult) linPctDiff("PROC DMG", eff.procDmgMult);
  if (eff.momentumDmg) linPctDiff("MOMENTUM", eff.momentumDmg);
  if (eff.shopDiscount) {
    const a = Math.round((1 - Math.pow(1 - eff.shopDiscount, curLv)) * 100);
    const b = Math.round((1 - Math.pow(1 - eff.shopDiscount, nextLv)) * 100);
    chips.push({ label: `PRICES -${a}% → -${b}%`, tone: "up" });
  }
  if (eff.overkillPct) linPctDiff("OVERKILL", eff.overkillPct);

  return {
    shortHook: def?.shortHook || meta?.desc || "",
    hoverDetail: `Max Rank ${def?.maxStack || 5}`,
    chips,
    isEvolve: false,
    evolveName: null,
    evolveBullets: [],
    curLv,
    nextLv,
  };
}

// ---------------------------------------------------------------------------
// Wave 5 & Wave 8 Mini-Bosses & 10-Wave Stage Schedule
// ---------------------------------------------------------------------------
export const MINIBOSS_DEFS = Object.freeze({
  briar_warden: Object.freeze({
    id: "briar_warden", name: "Briar Warden", stage: "forest", wave: 5,
    hp: 680, speed: 88, damage: 24, exp: 160, size: 34, miniboss: true,
    ability: "briar_lunge", soulsMin: 35, soulsMax: 42, rarityDrop: "common", color: "#5EEAD4",
  }),
  bone_colossus: Object.freeze({
    id: "bone_colossus", name: "Bone Colossus", stage: "crypt", wave: 5,
    hp: 740, speed: 68, damage: 26, exp: 170, size: 36, miniboss: true,
    shielded: true, shieldHp: 220, damageReduction: 0.45,
    ability: "bone_slam", soulsMin: 35, soulsMax: 42, rarityDrop: "common", color: "#F2EAD8",
  }),
  rime_stalker: Object.freeze({
    id: "rime_stalker", name: "Rime Stalker", stage: "tundra", wave: 5,
    hp: 710, speed: 122, damage: 25, exp: 175, size: 32, miniboss: true,
    ability: "rime_dash", soulsMin: 35, soulsMax: 42, rarityDrop: "common", color: "#9AE6FF",
  }),
  blood_inquisitor: Object.freeze({
    id: "blood_inquisitor", name: "Blood Inquisitor", stage: "forest", wave: 8,
    hp: 1180, speed: 84, damage: 30, exp: 260, size: 34, miniboss: true,
    ability: "blood_spiral", soulsMin: 40, soulsMax: 45, rarityDrop: "rare", color: "#E03E4F",
  }),
  cinder_archon: Object.freeze({
    id: "cinder_archon", name: "Cinder Archon", stage: "crypt", wave: 8,
    hp: 1240, speed: 78, damage: 32, exp: 270, size: 36, miniboss: true, ghost: true,
    ability: "cinder_mortar", soulsMin: 40, soulsMax: 45, rarityDrop: "rare", color: "#FF7A3D",
  }),
  glacial_juggernaut: Object.freeze({
    id: "glacial_juggernaut", name: "Glacial Juggernaut", stage: "tundra", wave: 8,
    hp: 1420, speed: 62, damage: 34, exp: 280, size: 38, miniboss: true,
    shielded: true, shieldHp: 340, damageReduction: 0.5,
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
  Object.freeze({ wave: 1, from: 0, to: 30, pool: ["bat", "zombie"], spawnMult: 1.0, label: "Wave 1 · Duskfall" }),
  Object.freeze({ wave: 2, from: 30, to: 60, pool: ["bat", "zombie", "skeleton"], spawnMult: 1.1, label: "Wave 2 · Gathering" }),
  Object.freeze({ wave: 3, from: 60, to: 90, pool: ["zombie", "skeleton", "mage"], spawnMult: 1.18, label: "Wave 3 · Cultists" }),
  Object.freeze({ wave: 4, from: 90, to: 135, pool: ["skeleton", "wolf", "ghost", "mage"], spawnMult: 1.24, label: "Wave 4 · Night Pack" }),
  Object.freeze({ wave: 5, from: 135, to: 165, pool: ["wolf", "ghost", "slime", "mage"], spawnMult: 1.32, label: "Wave 5 · Warden" }),
  Object.freeze({ wave: 6, from: 165, to: 195, pool: ["wolf", "golem", "slime", "bomber"], spawnMult: 1.38, label: "Wave 6 · Siege" }),
  Object.freeze({ wave: 7, from: 195, to: 225, pool: ["golem", "ghost", "mage", "bomber", "illusionist"], spawnMult: 1.46, label: "Wave 7 · Dread" }),
  Object.freeze({ wave: 8, from: 225, to: 255, pool: ["wolf", "golem", "slime", "mage", "illusionist"], spawnMult: 1.54, label: "Wave 8 · Reckoning" }),
  Object.freeze({ wave: 9, from: 255, to: 285, pool: ["golem", "ghost", "bomber", "mage", "illusionist"], spawnMult: 1.66, label: "Wave 9 · Crescendo" }),
  Object.freeze({ wave: 10, from: 285, to: Infinity, pool: ["wolf", "golem", "ghost", "slime", "mage", "bomber", "illusionist"], spawnMult: 1.78, label: "Wave 10 · Sovereign" }),
]);

export const PEDDLER_QUIPS = Object.freeze([
  "Souls weigh heavy in the dark... lighten your pockets, hunter.",
  "Stack enough relics and even the Eclipse begins to sweat.",
  "Touch the Cursed Offering only if you welcome a sharper edge.",
  "Every wall casts a shadow; every shadow hides a bargain.",
  "Mythic relics? Ha! Those must be pried from dead Sovereigns.",
]);
