// Procedural pixel-art sprite baker & unified gothic display catalog for DUSKWARD.
// Zero external image assets: every entity sprite, 28x28 Witch-Hunter, 64x64 multi-variant
// floor tile, environmental prop, buff shrine, projectile, and UI icon is baked onto
// offscreen canvases at startup and rendered with imageSmoothingEnabled = false.
import { bakeAllWeaponSprites, bakeUpgradedProjSprites } from "./weapon-sprites.js";

// ---------------------------------------------------------------------------
// Unified Gothic Display Catalog (single source of truth for HUD, Cards, Pause)
// ---------------------------------------------------------------------------
export const GOTHIC_STAGES = Object.freeze({
  forest: Object.freeze({
    id: "forest",
    name: "Whisperwood",
    chapter: "I. WHISPERWOOD",
    subtitle: "Where the lantern fades",
    pills: ["Balanced", "Reaper 5:00"],
    tagline: "Dead pines, pale mist, and a balanced tide of horrors.",
    floorBg: "#161E26",
    floorAccent: "#1D2833",
    floorDetail: "#263544",
    moteColor: "rgba(242, 234, 216, 0.30)",
    moteDrift: { vx: 8, vy: -6 },
    darknessAlpha: 0.58,
    darknessRgb: [8, 12, 18],
    lanternColor: "rgba(255, 224, 162, 0.16)",
  }),
  crypt: Object.freeze({
    id: "crypt",
    name: "Bone Crypt",
    chapter: "II. BONE CRYPT",
    subtitle: "The restless choir wakes",
    pills: ["Ranged Heavy", "Reaper 4:00"],
    tagline: "Cracked flagstones echoing with cultist fire. The Reaper comes early.",
    floorBg: "#17141F",
    floorAccent: "#221D2D",
    floorDetail: "#2E273D",
    moteColor: "rgba(224, 62, 79, 0.28)",
    moteDrift: { vx: 5, vy: -9 },
    darknessAlpha: 0.58,
    darknessRgb: [10, 8, 16],
    lanternColor: "rgba(255, 198, 148, 0.16)",
  }),
  tundra: Object.freeze({
    id: "tundra",
    name: "Frost Tundra",
    chapter: "III. FROST TUNDRA",
    subtitle: "Silence beneath the rime",
    pills: ["-10% Speed", "+20% Foe HP", "Frostbite"],
    tagline: "Bitter frozen slate that slows your stride and chills the blood.",
    floorBg: "#131D2B",
    floorAccent: "#1B2A3E",
    floorDetail: "#273C56",
    moteColor: "rgba(216, 243, 255, 0.42)",
    moteDrift: { vx: -18, vy: 20 },
    darknessAlpha: 0.52,
    darknessRgb: [7, 14, 24],
    lanternColor: "rgba(210, 238, 255, 0.15)",
  }),
});

export const GOTHIC_DIFFICULTIES = Object.freeze({
  hard: Object.freeze({ id: "hard", name: "Hard", hp: "1.3×", dmg: "1.25×", swarm: "1.15×" }),
  nightmare: Object.freeze({ id: "nightmare", name: "Nightmare", hp: "1.75×", dmg: "1.5×", swarm: "1.6×" }),
});

export const GOTHIC_WEAPONS = Object.freeze({
  whip: Object.freeze({ name: "Whip", evolveName: "Dusk Kaleidoscope", desc: "360° snap-lash · sweet-spot crack & tag." }),
  magic_wand: Object.freeze({ name: "Arcane Wand", evolveName: "Seeker Storm", desc: "Fires homing spectral comet bolts." }),
  knife: Object.freeze({ name: "Silver Knife", evolveName: "Blade Fan", desc: "Throws rapid piercing silver daggers." }),
  orbit: Object.freeze({ name: "Rune Orbs", evolveName: "Twin Ring", desc: "Rotating runic blades circle you." }),
  lightning: Object.freeze({ name: "Storm Sigil", evolveName: "Thunder Call", desc: "Smites foes from above, chaining Lv.3+." }),
  mine: Object.freeze({ name: "Hex Mine", evolveName: "Cluster Hex", desc: "Plants timed runic blast traps." }),
  garlic: Object.freeze({ name: "Warding Ring", evolveName: null, desc: "Sears every foe within range." }),
  frost_nova: Object.freeze({ name: "Frost Nova", evolveName: "Glacial Echo", desc: "Chilling crystal ring slowing foes." }),
  soul_drain: Object.freeze({ name: "Blood Siphon", evolveName: "Crimson Tether", desc: "Drains life from nearby foes." }),
  boomerang: Object.freeze({ name: "Bone Glaive", evolveName: "Phantom Reaper", desc: "Spinning piercing glaive that returns." }),
  retro_blaster: Object.freeze({ name: "Twin Revolver", evolveName: "Dawn Volley", desc: "Fires paired piercing revolver rounds." }),
  censer: Object.freeze({ name: "Cinder Censer", evolveName: "Purgatory Thurible", desc: "Swings fire arcs leaving burning pools." }),
  crossbow: Object.freeze({ name: "Spectral Crossbow", evolveName: "Phantom Ballista", desc: "Ricochets sniper bolts off cover walls." }),
  bell: Object.freeze({ name: "Graveyard Bells", evolveName: "Cathedral Requiem", desc: "Stuns clusters and clears enemy bullets." }),
  mortar: Object.freeze({ name: "Brimstone Mortar", evolveName: "Abyssal Bombard", desc: "Lobs explosive firebombs straight over walls." }),
  familiar: Object.freeze({ name: "Shadow Familiar", evolveName: "Murder of Dusk", desc: "Hunting raven that dives across walls." }),
  guillotine: Object.freeze({ name: "Spectral Guillotine", evolveName: "Sovereign Verdict", desc: "Drops a heavy blade executing wounded." }),
  chains: Object.freeze({ name: "Sanguine Chains", evolveName: "Binding of Agony", desc: "Chains damage between linked foes." }),
  mirror: Object.freeze({ name: "Phantom Mirrors", evolveName: "Hall of Reflections", desc: "Laser turrets that duplicate passing bolts." }),
  plague: Object.freeze({ name: "Plague Lantern", evolveName: "Blight Apothecary", desc: "Lobs flasks spreading contagious Blight." }),
  railgun: Object.freeze({ name: "Witchfire Arquebus", evolveName: "Judgment Cannon", desc: "Hitscan sniper lance with weakpoint crit." }),
  sawblade: Object.freeze({ name: "Rusted Chakram", evolveName: "Bloodmill Gyre", desc: "Wall-bouncing buzzsaw shredding armor." }),
  tome: Object.freeze({ name: "Grimoire of Swarm", evolveName: "Legion of Ash", desc: "Homing salvo of explosive ink-skulls." }),
  totem: Object.freeze({ name: "Pyre Conduit", evolveName: "Cathedral Spire", desc: "Deploys spires linked by laser fences." }),
  dice: Object.freeze({ name: "Cursed Dice", evolveName: "Loaded Ossuary", desc: "Tumbling bone die; rolling 6 super-crits." }),
  blackhole: Object.freeze({ name: "Abyssal Singularity", evolveName: "Event Horizon", desc: "Drifting void orb pulling foes inward." }),
  katana: Object.freeze({ name: "Phantom Katana", evolveName: "Judgement Cut", desc: "Blink-slashes foes with delayed crimson cuts." }),
  flamewalker: Object.freeze({ name: "Cinder Stride", evolveName: "Ashen Pilgrimage", desc: "Blazing hellfire wake scorches pursuing hordes." }),
  aegis: Object.freeze({ name: "Sovereign Aegis", evolveName: "Bastion of Dusk", desc: "Orbiting shields block hits with shockwaves." }),
  frostwalker: Object.freeze({ name: "Rimequake Boots", evolveName: "Permafrost Shatter", desc: "Frost nova chills and shatters low-HP foes." }),
  ossuary_arc: Object.freeze({ name: "Bone Crescent", evolveName: "Reaper's Ribcage", desc: "Heavy looping rib-blade cleaving twice." }),
  daggers: Object.freeze({ name: "Whispering Blades", evolveName: "Thousand Cuts", desc: "Hovering daggers snap-dart from ambush angles." }),
  glaive: Object.freeze({ name: "Hunting Glaive", evolveName: "Eclipse Glaive", desc: "Ricocheting blade growing stronger each bounce." }),
  starfall: Object.freeze({ name: "Diablo Starfall", evolveName: "Crimson Apocalypse", desc: "Marks an area for a cataclysmic meteor." }),
  epidemic: Object.freeze({ name: "Blight Contagion", evolveName: "Pale Pestilence", desc: "Virulent venom leaping exponentially across packs." }),
  rocket: Object.freeze({ name: "Siege Rockets", evolveName: "Hellfire Salvo", desc: "Accelerating iron rockets bursting in blasts." }),
  gauntlet: Object.freeze({ name: "Charged Pilebunker", evolveName: "Titanbreaker", desc: "Thunderous spectral punch slamming foes back." }),
  turret: Object.freeze({ name: "Clockwork Turret", evolveName: "Iron Bastion", desc: "Deploys autonomous brass turrets inheriting stats." }),
  nanobomb: Object.freeze({ name: "Tempest Orb", evolveName: "Sovereign Tempest", desc: "Drifting storm sphere zapping nearby foes." }),
});

export const GOTHIC_PASSIVES = Object.freeze({
  max_hp: Object.freeze({ name: "Crimson Heart", desc: "+20% Max HP" }),
  recovery: Object.freeze({ name: "Vital Chalice", desc: "+0.5 HP/s Regen" }),
  armor: Object.freeze({ name: "Iron Plate", desc: "+1 Armor" }),
  movespeed: Object.freeze({ name: "Swift Boots", desc: "+10% Move Speed" }),
  might: Object.freeze({ name: "Wrath Sigil", desc: "+10% Weapon DMG" }),
  area: Object.freeze({ name: "Wide Lantern", desc: "+10% Weapon Area" }),
  cooldown: Object.freeze({ name: "Haste Hourglass", desc: "-8% Cooldown" }),
  magnet: Object.freeze({ name: "Soul Magnet", desc: "+25% Magnet" }),
  growth: Object.freeze({ name: "Eldritch Tome", desc: "+10% XP Gain" }),
  luck: Object.freeze({ name: "Gilded Dice", desc: "+5% Crit Chance" }),
  dodge: Object.freeze({ name: "Shadow Cloak", desc: "+5% Dodge" }),
  magnet_plus: Object.freeze({ name: "Astral Magnet", desc: "+35% Magnet" }),
  damage_reduction: Object.freeze({ name: "Stone Aegis", desc: "+8% Damage Reduction" }),
  multishot: Object.freeze({ name: "Split Sigil", desc: "+10% Proj Speed · +1 Proj at Lv.2 & 4" }),
  execution: Object.freeze({ name: "Executioner's Mark", desc: "+14% Boss & Wounded DMG" }),
  rift_treads: Object.freeze({ name: "Rift Treads", desc: "-10% Dash CD · Burning Wake" }),
  gilded_tether: Object.freeze({ name: "Gilded Tether", desc: "+16% Souls · +12% Magnet" }),
  proc_tome: Object.freeze({ name: "Resonance Seal", desc: "+12% Relic Chance · +15% Relic DMG" }),
  momentum: Object.freeze({ name: "Gale Sigil", desc: "Up to +12% Moving DMG" }),
  greed: Object.freeze({ name: "Tollkeeper's Coin", desc: "+10% Souls · -7% Prices" }),
  overkill: Object.freeze({ name: "Cinder Wake", desc: "22% Overkill Blast DMG" }),
});

export const GOTHIC_BOSSES = Object.freeze({
  reaper: "The Reaper",
  necromancer: "The Necromancer",
  void_lord: "Void Lord",
  chrono_lich: "Chrono Lich",
  ice_queen: "The Ice Queen",
});

export const GOTHIC_BOSS_META = Object.freeze({
  reaper: Object.freeze({ title: "THE REAPER", subtitle: "Harvester of Dusk", color: "#E03E4F" }),
  necromancer: Object.freeze({ title: "THE NECROMANCER", subtitle: "Sovereign of Ash", color: "#C064F5" }),
  void_lord: Object.freeze({ title: "VOID LORD", subtitle: "Devourer of Light", color: "#E03E4F" }),
  chrono_lich: Object.freeze({ title: "CHRONO LICH", subtitle: "Warden of the Final Hour", color: "#F5C451" }),
  ice_queen: Object.freeze({ title: "THE ICE QUEEN", subtitle: "Monarch of Eternal Rime", color: "#9AE6FF" }),
});

export const GOTHIC_ALTARS = Object.freeze({
  blood: Object.freeze({
    id: "blood",
    name: "Blood Altar",
    blessing: "BLOOD FRENZY",
    desc: "+45% Damage · 25% Faster Cooldowns (18s)",
    color: "#E03E4F",
    glow: "rgba(224, 62, 79, 0.36)",
    duration: 18,
  }),
  soul: Object.freeze({
    id: "soul",
    name: "Soul Obelisk",
    blessing: "SOUL HARVEST",
    desc: "Every XP crystal across the arena drawn to your lantern",
    color: "#5EEAD4",
    glow: "rgba(94, 234, 212, 0.36)",
    duration: 0,
  }),
  sanctuary: Object.freeze({
    id: "sanctuary",
    name: "Sanctuary Shrine",
    blessing: "SANCTUARY AEGIS",
    desc: "+40% Max HP · 3.5s Golden Aegis · Radiant Shockwave",
    color: "#F5C451",
    glow: "rgba(245, 196, 81, 0.36)",
    duration: 3.5,
  }),
  storm: Object.freeze({
    id: "storm",
    name: "Storm Pillar",
    blessing: "TEMPEST SURGE",
    desc: "14 Chained Sky Bolts · +30% Move Speed (14s)",
    color: "#38BDF8",
    glow: "rgba(56, 189, 248, 0.38)",
    duration: 14,
  }),
});

export const GOTHIC_TROPHIES = Object.freeze([
  Object.freeze({ id: "first_blood", name: "First Blood", desc: "Slay your first creature of the night.", icon: "whip" }),
  Object.freeze({ id: "shadowstep_master", name: "Shadowstep Master", desc: "Trigger 3 Perfect Dodges in a single run.", icon: "dodge" }),
  Object.freeze({ id: "shrine_seeker", name: "Shrine Seeker", desc: "Claim 3 Ancient Buff Altars in one run.", icon: "altar_sanctuary" }),
  Object.freeze({ id: "ascended_armament", name: "Ascended Armament", desc: "Evolve any weapon to Level 10.", icon: "might" }),
  Object.freeze({ id: "sovereign_of_dusk", name: "Sovereign of Dusk", desc: "Reach SSS Style Rank in combat.", icon: "altar_blood" }),
  Object.freeze({ id: "reaper_slayer", name: "Reaper Slayer", desc: "Vanquish a Boss during the night.", icon: "ui_skull" }),
  Object.freeze({ id: "crypt_survivor", name: "Crypt Survivor", desc: "Survive 3 minutes inside the Bone Crypt.", icon: "soul_drain" }),
  Object.freeze({ id: "tundra_conqueror", name: "Tundra Conqueror", desc: "Survive 3 minutes on the Frost Tundra.", icon: "frost_nova" }),
  Object.freeze({ id: "blood_harvest", name: "Tide of Dusk", desc: "Slay 300 enemies in a single run.", icon: "lightning" }),
  Object.freeze({ id: "mythic_bearer", name: "Sovereign's Spoils", desc: "Claim a Main Boss exclusive Mythic Relic.", icon: "pale_scythe" }),
  Object.freeze({ id: "hollow_patron", name: "Hollow Patron", desc: "Purchase 3 wares from The Hollow Market.", icon: "ui_soul" }),
]);

// ---------------------------------------------------------------------------
// Pixel-Art Grid Compiler & Helper Utilities
// ---------------------------------------------------------------------------
function bakeGrid(rows, palette) {
  const h = rows.length;
  const w = rows[0].length;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch === "." || ch === " ") continue;
      const col = palette[ch];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

function bakeSolidMask(src, color) {
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

function bakeFlipX(src) {
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.translate(src.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(src, 0, 0);
  return c;
}

function makeAnimatedPair(gridA, gridB, palette) {
  const f0 = bakeGrid(gridA, palette);
  const f1 = bakeGrid(gridB, palette);
  const fl0 = bakeSolidMask(f0, "#FFFFFF");
  const fl1 = bakeSolidMask(f1, "#FFFFFF");
  return {
    frames: [f0, f1],
    framesL: [bakeFlipX(f0), bakeFlipX(f1)],
    flash: [fl0, fl1],
    flashL: [bakeFlipX(fl0), bakeFlipX(fl1)],
    w: f0.width,
    h: f0.height,
  };
}

function makeDetRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Shared Gothic Pixel Palette Codes
const P = {
  k: "#090C12", // deep ink outline
  d: "#18202C", // dark cloak / shadow slate
  s: "#2C394B", // mid slate
  m: "#4A5A70", // highlight slate
  b: "#F2EAD8", // bone white
  w: "#FFFFFF", // pure highlight
  c: "#C9BFB0", // shaded bone
  r: "#E03E4F", // crimson glow
  R: "#8F1E2E", // dark crimson
  t: "#5EEAD4", // spectral teal
  T: "#1F7A74", // deep teal
  g: "#F5C451", // pale gold
  G: "#9E7422", // antique gold
  p: "#5B3B6E", // muted occult plum
  i: "#9AE6FF", // frost ice
  z: "#38BDF8", // storm cyan
};

// ---------------------------------------------------------------------------
// 28x28 Iconic Animated Gothic Witch-Hunter (2-frame Idle + 4-frame Run Cycle)
// ---------------------------------------------------------------------------
function buildWitchHunterFrame(mode, step) {
  const c = document.createElement("canvas");
  c.width = 28;
  c.height = 28;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;

  const px = (x, y, w, h, col) => {
    g.fillStyle = col;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };

  const isRun = mode === "run";
  const bob = isRun ? (step === 1 || step === 3 ? -1 : 0) : (step === 1 ? 1 : 0);
  const lanternBob = isRun ? (step === 0 ? 0 : step === 1 ? -1 : step === 2 ? 1 : 0) : (step === 1 ? 1 : 0);
  const cloakSway = isRun ? (step === 0 ? -1 : step === 2 ? 1 : 0) : 0;

  // --- Tall Pointed Wide-Brimmed Hunter Hat ---
  // Bent tip curving left
  px(10, 2 + bob, 4, 2, "#090C12");
  px(11, 3 + bob, 3, 1, "#212A38");
  px(11, 4 + bob, 6, 3, "#090C12");
  px(12, 4 + bob, 4, 3, "#1A2230");
  px(13, 4 + bob, 2, 2, "#2E3C50"); // subtle slate highlight
  px(10, 6 + bob, 8, 3, "#090C12");
  px(11, 6 + bob, 6, 3, "#1A2230");
  // Bone-white hatband + brass buckle
  px(10, 8 + bob, 8, 1, "#F2EAD8");
  px(14, 8 + bob, 2, 1, "#F5C451");
  // Wide sweeping brim
  px(5, 9 + bob, 18, 2, "#090C12");
  px(6, 9 + bob, 16, 1, "#2A3648");
  px(7, 10 + bob, 14, 1, "#141A24");

  // --- Hooded Face & Glowing Pale Spectral Eyes ---
  px(10, 11 + bob, 8, 4, "#090C12");
  px(11, 11 + bob, 6, 3, "#0E131B");
  // Pale eyes (facing right: slightly right-shifted inside hood)
  px(13, 12 + bob, 2, 1, "#E8FFF9");
  px(14, 12 + bob, 1, 1, "#5EEAD4");
  px(16, 12 + bob, 1, 1, "#E8FFF9");

  // --- High Crimson Scarf Collar (visual anchor for physics scarf) ---
  px(9, 14 + bob, 10, 2, "#090C12");
  px(10, 14 + bob, 8, 2, "#E03E4F");
  px(10, 15 + bob, 5, 1, "#9B1D2E");

  // --- Layered Obsidian/Slate Trench Cloak + Shoulder Mantle ---
  // Shoulder mantle
  px(7, 15 + bob, 14, 4, "#090C12");
  px(8, 15 + bob, 12, 3, "#253143");
  px(9, 15 + bob, 10, 1, "#41526B"); // crisp top shoulder rim
  px(8, 17 + bob, 12, 1, "#F2EAD8"); // bone trim along mantle edge

  // Lower trench coat billowing behind movement
  px(7 + cloakSway, 18 + bob, 13, 6, "#090C12");
  px(8 + cloakSway, 18 + bob, 11, 5, "#18202C");
  px(9 + cloakSway, 19 + bob, 3, 4, "#243042"); // left coat fold highlight
  // Vertical bone/gold coat buttons & trim
  px(14, 18 + bob, 2, 5, "#2E3C50");
  px(14, 19 + bob, 1, 1, "#F5C451");
  px(14, 21 + bob, 1, 1, "#F5C451");
  // Flowing coat tail splits
  px(6 + cloakSway, 21 + bob, 3, 3, "#090C12");
  px(7 + cloakSway, 21 + bob, 2, 2, "#18202C");
  px(17 + Math.min(0, cloakSway), 21 + bob, 2, 3, "#090C12");

  // --- Boots & 4-Frame Alternating Leg Stride ---
  let leftLegX = 11, leftLegY = 23, rightLegX = 15, rightLegY = 23;
  if (isRun) {
    if (step === 0) { leftLegX = 9; leftLegY = 23; rightLegX = 16; rightLegY = 22; }
    else if (step === 1) { leftLegX = 11; leftLegY = 22; rightLegX = 14; rightLegY = 23; }
    else if (step === 2) { leftLegX = 16; leftLegY = 23; rightLegX = 10; rightLegY = 22; }
    else { leftLegX = 14; leftLegY = 22; rightLegX = 11; rightLegY = 23; }
  }
  // Back boot
  px(leftLegX, leftLegY, 3, 4, "#090C12");
  px(leftLegX + 1, leftLegY + 1, 2, 2, "#243042");
  // Front boot
  px(rightLegX, rightLegY, 3, 4, "#090C12");
  px(rightLegX + 1, rightLegY + 1, 2, 2, "#35455C");
  px(rightLegX + 2, rightLegY + 2, 1, 1, "#F2EAD8"); // boot toe glint

  // --- Outstretched Off-Hand & Warm Brass Lantern ---
  const lx = 21;
  const ly = 15 + lanternBob;
  // Gloved arm reaching forward
  px(18, 16 + bob, 4, 2, "#090C12");
  px(18, 16 + bob, 3, 1, "#2C394B");
  px(21, 16 + lanternBob, 2, 2, "#090C12");
  // Brass lantern handle & cap
  px(lx, ly - 1, 4, 1, "#9E7422");
  px(lx - 1, ly, 6, 7, "#090C12");
  px(lx, ly, 4, 1, "#F5C451");
  // Glowing glass chamber
  px(lx, ly + 1, 4, 4, "#F5C451");
  px(lx + 1, ly + 1, 2, 3, "#FFF7D6");
  px(lx + 1, ly + 2, 2, 1, "#FFFFFF");
  // Lantern brass base
  px(lx, ly + 5, 4, 1, "#9E7422");

  return c;
}

function buildPlagueDoctorFrame(mode, step) {
  const c = document.createElement("canvas");
  c.width = 28; c.height = 28;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const isRun = mode === "run";
  const bob = isRun ? (step === 1 || step === 3 ? -1 : 0) : (step === 1 ? 1 : 0);
  const censerBob = isRun ? (step === 0 ? 0 : step === 1 ? -1 : step === 2 ? 1 : 0) : (step === 1 ? 1 : 0);
  const sway = isRun ? (step === 0 ? -1 : step === 2 ? 1 : 0) : 0;

  // Wide low-crowned apothecary hat
  px(8, 3 + bob, 11, 5, "#090C12");
  px(9, 4 + bob, 9, 4, "#162A24");
  px(10, 4 + bob, 4, 2, "#24473D");
  px(9, 7 + bob, 9, 1, "#34D399"); // emerald hatband
  px(5, 8 + bob, 17, 2, "#090C12");
  px(6, 8 + bob, 15, 1, "#1F3C34");

  // Hood + iconic curved ivory plague mask & glowing emerald lens
  px(9, 10 + bob, 8, 5, "#090C12");
  px(10, 10 + bob, 6, 4, "#12211D");
  px(14, 11 + bob, 4, 3, "#F2EAD8"); // ivory mask cheek
  px(18, 12 + bob, 3, 2, "#D8CEBC"); // curved beak tip
  px(20, 13 + bob, 2, 1, "#090C12");
  px(15, 11 + bob, 2, 2, "#090C12");
  px(15, 11 + bob, 2, 1, "#34D399"); // glowing green goggle

  // Emerald scarf collar
  px(9, 14 + bob, 9, 2, "#090C12");
  px(10, 14 + bob, 7, 2, "#10B981");

  // Layered viridian apothecary coat + leather cross-strap
  px(7, 15 + bob, 13, 4, "#090C12");
  px(8, 15 + bob, 11, 3, "#1D3B32");
  px(9, 15 + bob, 9, 1, "#346355");
  px(8, 17 + bob, 11, 1, "#A7F3D0");
  px(7 + sway, 18 + bob, 13, 6, "#090C12");
  px(8 + sway, 18 + bob, 11, 5, "#122621");
  px(10 + sway, 19 + bob, 2, 4, "#1F3F36");
  // Brass potion vials on belt
  px(12, 19 + bob, 5, 2, "#5C4028");
  px(13, 19 + bob, 1, 2, "#34D399");
  px(15, 19 + bob, 1, 2, "#F5C451");

  // Boots
  let lx = 11, ly = 23, rx = 15, ry = 23;
  if (isRun) {
    if (step === 0) { lx = 9; ly = 23; rx = 16; ry = 22; }
    else if (step === 1) { lx = 11; ly = 22; rx = 14; ry = 23; }
    else if (step === 2) { lx = 16; ly = 23; rx = 10; ry = 22; }
    else { lx = 14; ly = 22; rx = 11; ry = 23; }
  }
  px(lx, ly, 3, 4, "#090C12"); px(lx + 1, ly + 1, 2, 2, "#1F352E");
  px(rx, ry, 3, 4, "#090C12"); px(rx + 1, ry + 1, 2, 2, "#2D4B42");

  // Outstretched hand with emerald plague censer
  const cx = 21, cy = 15 + censerBob;
  px(18, 16 + bob, 4, 2, "#090C12");
  px(18, 16 + bob, 3, 1, "#24473D");
  px(cx, cy - 1, 4, 1, "#F5C451");
  px(cx - 1, cy, 6, 7, "#090C12");
  px(cx, cy, 4, 1, "#D4AF37");
  px(cx, cy + 1, 4, 4, "#10B981");
  px(cx + 1, cy + 1, 2, 3, "#A7F3D0");
  px(cx + 1, cy + 2, 2, 1, "#FFFFFF");
  px(cx, cy + 5, 4, 1, "#9E7422");
  return c;
}

function buildBloodKnightFrame(mode, step) {
  const c = document.createElement("canvas");
  c.width = 28; c.height = 28;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const isRun = mode === "run";
  const bob = isRun ? (step === 1 || step === 3 ? -1 : 0) : (step === 1 ? 1 : 0);
  const lb = isRun ? (step === 0 ? 0 : step === 1 ? -1 : step === 2 ? 1 : 0) : (step === 1 ? 1 : 0);
  const sway = isRun ? (step === 0 ? -1 : step === 2 ? 1 : 0) : 0;

  // Twin curved wrought-iron helm horns
  px(8, 2 + bob, 2, 4, "#090C12"); px(9, 3 + bob, 1, 3, "#C9BFB0");
  px(18, 2 + bob, 2, 4, "#090C12"); px(18, 3 + bob, 1, 3, "#F2EAD8");
  // Greathelm dome
  px(9, 5 + bob, 10, 9, "#090C12");
  px(10, 6 + bob, 8, 7, "#2E3847");
  px(11, 6 + bob, 5, 2, "#55647B");
  px(13, 6 + bob, 2, 7, "#475569"); // vertical face ridge
  // Blazing crimson visor slit
  px(11, 10 + bob, 7, 2, "#090C12");
  px(12, 10 + bob, 5, 1, "#FF4D6D");
  px(14, 10 + bob, 2, 1, "#FFFFFF");

  // Spiked Iron Pauldrons & Scarlet Mantle
  px(6, 13 + bob, 16, 5, "#090C12");
  px(7, 14 + bob, 4, 3, "#4A5A70"); px(7, 14 + bob, 4, 1, "#9AA7B8");
  px(17, 14 + bob, 4, 3, "#4A5A70"); px(17, 14 + bob, 4, 1, "#F2EAD8");
  px(11, 14 + bob, 6, 3, "#B91C1C"); // scarlet surcoat collar

  // Armored Breastplate + Tattered Crimson Tabard
  px(7 + sway, 17 + bob, 14, 7, "#090C12");
  px(8 + sway, 17 + bob, 12, 6, "#1E2633");
  px(11 + sway, 17 + bob, 6, 6, "#991B1B");
  px(12 + sway, 18 + bob, 4, 4, "#E03E4F");
  px(13 + sway, 19 + bob, 2, 2, "#F5C451"); // gold blood crest

  // Heavy Iron Greaves
  let lx = 10, ly = 23, rx = 15, ry = 23;
  if (isRun) {
    if (step === 0) { lx = 8; ly = 23; rx = 16; ry = 22; }
    else if (step === 1) { lx = 10; ly = 22; rx = 14; ry = 23; }
    else if (step === 2) { lx = 16; ly = 23; rx = 9; ry = 22; }
    else { lx = 14; ly = 22; rx = 10; ry = 23; }
  }
  px(lx, ly, 4, 4, "#090C12"); px(lx + 1, ly + 1, 2, 2, "#4A5A70");
  px(rx, ry, 4, 4, "#090C12"); px(rx + 1, ry + 1, 2, 2, "#6B7C93");

  // Blood Brazier Lantern held in gauntlet
  const cx = 21, cy = 15 + lb;
  px(18, 16 + bob, 4, 2, "#090C12");
  px(cx - 1, cy, 6, 7, "#090C12");
  px(cx, cy, 4, 1, "#9AA7B8");
  px(cx, cy + 1, 4, 4, "#E03E4F");
  px(cx + 1, cy + 1, 2, 3, "#FF8C98");
  px(cx + 1, cy + 2, 2, 1, "#FFFFFF");
  px(cx, cy + 5, 4, 1, "#4A5A70");
  return c;
}

function buildAstralArcanistFrame(mode, step) {
  const c = document.createElement("canvas");
  c.width = 28; c.height = 28;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const isRun = mode === "run";
  const bob = isRun ? (step === 1 || step === 3 ? -1 : 0) : (step === 1 ? 1 : 0);
  const orbBob = Math.round(Math.sin((step + 1) * 1.4));
  const sway = isRun ? (step === 0 ? -1 : step === 2 ? 1 : 0) : 0;

  // Floating Antique-Gold Crescent Crown above hood
  px(11, 2 + bob, 6, 2, "#090C12");
  px(11, 2 + bob, 2, 2, "#F5C451");
  px(15, 2 + bob, 2, 2, "#F5C451");
  px(12, 3 + bob, 4, 1, "#FFF2C2");

  // Tall Void Hood
  px(9, 5 + bob, 10, 9, "#090C12");
  px(10, 6 + bob, 8, 7, "#241B4B");
  px(11, 6 + bob, 4, 3, "#3D2E7A");
  px(11, 9 + bob, 6, 4, "#0B081A");
  // Luminous cyan star-eyes
  px(13, 10 + bob, 2, 1, "#5EEAD4");
  px(16, 10 + bob, 1, 1, "#FFFFFF");

  // Celestial cyan scarf & starry mantle
  px(9, 13 + bob, 10, 2, "#090C12");
  px(10, 13 + bob, 8, 2, "#38BDF8");
  px(7, 15 + bob, 14, 4, "#090C12");
  px(8, 15 + bob, 12, 3, "#2B2058");
  px(9, 15 + bob, 10, 1, "#6D56B8");
  px(8, 17 + bob, 12, 1, "#5EEAD4");

  // Floating arcane robes (subtle hover hem)
  px(7 + sway, 18 + bob, 13, 7, "#090C12");
  px(8 + sway, 18 + bob, 11, 6, "#1B143B");
  px(10 + sway, 19 + bob, 2, 4, "#312466");
  px(14, 19 + bob, 1, 1, "#F5C451");
  px(15, 21 + bob, 1, 1, "#5EEAD4");
  px(11 + sway, 22 + bob, 1, 1, "#7DD3FC");

  // Hovering glowing Astral Orb in off-hand
  const ox = 22, oy = 16 + orbBob;
  px(18, 16 + bob, 3, 2, "#090C12");
  px(ox - 2, oy - 2, 6, 6, "#090C12");
  px(ox - 1, oy - 1, 4, 4, "#38BDF8");
  px(ox, oy - 1, 2, 3, "#A5F3FC");
  px(ox, oy, 2, 1, "#FFFFFF");
  return c;
}

function buildHunterClassSprite(classId) {
  if (classId === "lanternward") return buildWitchHunterSprite("p1");
  const fn = classId === "plague_doctor" ? buildPlagueDoctorFrame
    : classId === "blood_knight" ? buildBloodKnightFrame
    : buildAstralArcanistFrame;
  const idleFrames = [fn("idle", 0), fn("idle", 1)];
  const runFrames = [fn("run", 0), fn("run", 1), fn("run", 2), fn("run", 3)];
  const tintA = classId === "plague_doctor" ? "#34D399" : classId === "blood_knight" ? "#FF4D6D" : "#5EEAD4";
  const tintB = classId === "plague_doctor" ? "#065F46" : classId === "blood_knight" ? "#8A1C2A" : "#38BDF8";
  const ghostIdle = idleFrames.map((f) => bakeSolidMask(f, tintA));
  const ghostRun = runFrames.map((f) => bakeSolidMask(f, tintA));
  const crimsonGhostRun = runFrames.map((f) => bakeSolidMask(f, tintB));
  return {
    idleFrames, runFrames, ghostIdle, ghostRun, crimsonGhostRun,
    previewUrl: idleFrames[0].toDataURL(),
    w: 28, h: 28,
    lanternOffsetX: 9, lanternOffsetY: 3,
    scarfOffsetX: -3, scarfOffsetY: 1,
  };
}

function buildWitchHunterSprite(variant = "p1") {
  const isP2 = variant === "p2";
  const remapP2 = (src) => {
    if (!isP2) return src;
    const c = document.createElement("canvas");
    c.width = src.width; c.height = src.height;
    const g = c.getContext("2d");
    g.drawImage(src, 0, 0);
    const id = g.getImageData(0, 0, c.width, c.height);
    const d = id.data;
    // Remap crimson scarf collar & warm gold lantern/buttons -> spectral teal & astral silver-cyan!
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 10) continue;
      const r = d[i], gr = d[i + 1], b = d[i + 2];
      // Crimson tones -> Spectral Teal
      if (r > 130 && gr < 90 && b < 90) {
        d[i] = 45; d[i + 1] = 212; d[i + 2] = 191;
      } else if (r > 200 && gr > 160 && b < 120) {
        // Warm gold lantern/buttons -> Luminous Pale Cyan
        d[i] = 125; d[i + 1] = 232; d[i + 2] = 248;
      } else if (r > 20 && r < 60 && gr > 30 && gr < 75 && b > 45 && b < 105) {
        // Dark slate cloak -> Deep Indigo-Violet Cloak
        d[i] = Math.min(255, r + 14);
        d[i + 1] = Math.max(0, gr - 4);
        d[i + 2] = Math.min(255, b + 28);
      }
    }
    g.putImageData(id, 0, 0);
    return c;
  };
  const idleFrames = [
    remapP2(buildWitchHunterFrame("idle", 0)),
    remapP2(buildWitchHunterFrame("idle", 1)),
  ];
  const runFrames = [
    remapP2(buildWitchHunterFrame("run", 0)),
    remapP2(buildWitchHunterFrame("run", 1)),
    remapP2(buildWitchHunterFrame("run", 2)),
    remapP2(buildWitchHunterFrame("run", 3)),
  ];
  return {
    frames: idleFrames,
    idleFrames,
    runFrames,
    ghostIdle: idleFrames.map((f) => bakeSolidMask(f, isP2 ? "#5EEAD4" : "#F2EAD8")),
    ghostRun: runFrames.map((f) => bakeSolidMask(f, isP2 ? "#5EEAD4" : "#F2EAD8")),
    crimsonGhostRun: runFrames.map((f) => bakeSolidMask(f, isP2 ? "#38BDF8" : "#E03E4F")),
    w: 28,
    h: 28,
    lanternOffsetX: 9,
    lanternOffsetY: 3,
    scarfOffsetX: -3,
    scarfOffsetY: 1,
  };
}

// ---------------------------------------------------------------------------
// Enemy Sprites (bone-white / dark-slate bodies + glowing #E03E4F crimson eyes)
// ---------------------------------------------------------------------------
const BAT_F0 = [
  "................",
  ".kk..........kk.",
  "kssk..kkkk..kssk",
  "kddskkddddkkddsk",
  "kdddddkrrkdddddk",
  ".kdddkrrrrkdddk.",
  "..kkddkrrkddkk..",
  "....kkddddkk....",
  ".....kb..bk.....",
  "......kkkk......",
  "................",
  "................",
];

const BAT_F1 = [
  "................",
  "................",
  "......kkkk......",
  ".....kddddk.....",
  "....kdkrrkdk....",
  "..kkkdkrrkdkkk..",
  ".kdddkrrrrkdddk.",
  "kssdddssssdddssk",
  "kssk.kddddk.kssk",
  ".kk...k..k...kk.",
  "................",
  "................",
];

const ZOMBIE_F0 = [
  ".....kkkkk......",
  "....ksssssk.....",
  "...ksbbbbbsk....",
  "...ksrkkrbsk....",
  "...ksbkkbbsk....",
  "..kkkssssskk....",
  ".kdddsdddsddk...",
  "kddk.kdddsdsk...",
  ".kk..kddssddk...",
  ".....kddddddk...",
  ".....kddkkddk...",
  ".....kdk..kdk...",
  "....kdk....kdk..",
  "....kk......kk..",
];

const ZOMBIE_F1 = [
  "................",
  ".....kkkkk......",
  "....ksssssk.....",
  "...ksbbbbbsk....",
  "...ksrkkrbsk....",
  "..kkksbkkbsk....",
  ".kdddkssssskk...",
  "kddk.kdddsdddk..",
  ".kk..kddssdddk..",
  ".....kddddddk...",
  "....kddk..kddk..",
  "...kdk......kdk.",
  "...kk........kk.",
  "................",
];

const SKELETON_F0 = [
  ".....kkkkkk.....",
  "....kbbbbbbk....",
  "...kbbkbbkbbk...",
  "...kbrkbbkrbk...",
  "...kbbbbbbbbk...",
  "....kbbkkbbk....",
  ".....kbbbbk.....",
  "...kkkbkkbkkk...",
  "..kbbkbbbbkbbk..",
  "..kck.kbbk.kck..",
  "......kcck......",
  ".....kckkck.....",
  "....kck..kck....",
  "....kk....kk....",
];

const SKELETON_F1 = [
  "................",
  ".....kkkkkk.....",
  "....kbbbbbbk....",
  "...kbbkbbkbbk...",
  "...kbrkbbkrbk...",
  "...kbbbbbbbbk...",
  "....kbbkkbbk....",
  "..kkkkbbbbkkkk..",
  ".kbbk.kbbk.kbbk.",
  "..kk..kcck..kk..",
  ".....kckkck.....",
  "....kck..kck....",
  "...kck....kck...",
  "...kk......kk...",
];

const WOLF_F0 = [
  "................",
  "..........kk.kk.",
  ".........kddkddk",
  "...kkkkkkddddddk",
  "..kddddsddddrkdk",
  ".kdsddddsdddddk.",
  "kddkddddddddddbk",
  "kk..kddddddddkk.",
  "....kddk..kddk..",
  "...kdk......kdk.",
  "...kk........kk.",
  "................",
];

const WOLF_F1 = [
  "................",
  ".........kk.kk..",
  "........kddkddk.",
  "..kkkkkkddddddk.",
  ".kddddsddddrkdk.",
  "kdsddddsdddddk..",
  "kk.kddddddddddbk",
  "...kdddddddddkk.",
  "....kddk.kddk...",
  ".....kdk..kdk...",
  ".....kk....kk...",
  "................",
];

const GOLEM_F0 = [
  "......kkkkkkkk......",
  "....kksssssssskk....",
  "...kssmmmmmmmmssk...",
  "..ksmmkkkkkkkkmms...",
  "..ksmkrrkkkkrrkmsk..",
  "..ksmmkkkkkkkkmmsk..",
  ".kkssmmmmmmmmmmsskk.",
  "ksssmssmmbbmmssmsssk",
  "kssmkssmmttmmsskmssk",
  "kssmkssmmmmmmsskmssk",
  "kdddksssssssssskdddk",
  ".kkk.kssssssssk.kkk.",
  ".....kssskksssk.....",
  "....ksssk..ksssk....",
  "....kdddk..kdddk....",
  "....kkkk....kkkk....",
];

const GOLEM_F1 = [
  "....................",
  "......kkkkkkkk......",
  "....kksssssssskk....",
  "...kssmmmmmmmmssk...",
  "..ksmmkkkkkkkkmmsk..",
  "..ksmkrrkkkkrrkmsk..",
  ".kkssmmmmmmmmmmsskk.",
  "ksssmssmmbbmmssmsssk",
  "kssmkssmmttmmsskmssk",
  "kdddksssssssssskdddk",
  ".kkk.kssssssssk.kkk.",
  "....ksssk..ksssk....",
  "...ksssk....ksssk...",
  "...kdddk....kdddk...",
  "...kkkk......kkkk...",
  "....................",
];

const GHOST_F0 = [
  ".....kkkkkk.....",
  "....kbbbbbbk....",
  "...kbbccccbbk...",
  "...kbrbccbrbk...",
  "...kbbccccbbk...",
  "...kbbccccbbk...",
  "..kbbbccccbbbk..",
  "..kbbccccccbbk..",
  "..kbcbbccbbcsk..",
  "..kck.kbbk.kck..",
  "..kk..kck...kk..",
  ".......kk.......",
];

const GHOST_F1 = [
  "................",
  ".....kkkkkk.....",
  "....kbbbbbbk....",
  "...kbbccccbbk...",
  "...kbrbccbrbk...",
  "...kbbccccbbk...",
  "..kbbbccccbbbk..",
  "..kbbccccccbbk..",
  "...kbcbbccbbk...",
  "...kck.kck.kck..",
  "....kk..kk..kk..",
  "................",
];

const MAGE_F0 = [
  "...kk......kk...",
  "...kpk....kpk...",
  "....kppppppk....",
  "...kppddddppk...",
  "...kpdrkkrdpk...",
  "...kppddddppk...",
  "..kpppRRRRpppk..",
  ".kppkppRRppkppk.",
  ".kpk.kppppk.krrk",
  "..k..kppppk.krrk",
  "....kppddppk.kk.",
  "....kppddppk....",
  "....kddkkddk....",
  "....kkk..kkk....",
];

const MAGE_F1 = [
  "................",
  "...kk......kk...",
  "...kpk....kpk...",
  "....kppppppk....",
  "...kppddddppk...",
  "...kpdrkkrdpk...",
  "..kpppRRRRpppk..",
  ".kppkppRRppkppk.",
  ".kpk.kppppk.kRrk",
  "..k..kppppk.krrk",
  "....kppddppk.kk.",
  "...kppk..kppk...",
  "...kddk..kddk...",
  "...kkk....kkk...",
];

const SLIME_F0 = [
  "................",
  "....kkkkkkkk....",
  "..kkddddddddkk..",
  ".kddssddddssddk.",
  ".kdsddddddddsdk.",
  "kdddrkddddkrdddk",
  "kdddrrddddrrdddk",
  "kddddddddddssddk",
  "kddddddddddddsdk",
  ".kddddddddddddk.",
  "..kkkkkkkkkkkk..",
  "................",
];

const SLIME_F1 = [
  "................",
  "................",
  "...kkkkkkkkkk...",
  ".kkddddddddddkk.",
  "kddssddddddssddk",
  "kdddrkddddkrdddk",
  "kdddrrddddrrdddk",
  "kddddddddddssddk",
  "kddddddddddddsdk",
  ".kkkkkkkkkkkkkk.",
  "................",
  "................",
];

const SLIMELING_F0 = [
  "...kkkkkk...",
  ".kkddddddkk.",
  "kddrkddkrddk",
  "kddddddddddk",
  "kddssddddsdk",
  ".kkkkkkkkkk.",
];

const SLIMELING_F1 = [
  "............",
  "..kkkkkkkk..",
  "kddrkddkrddk",
  "kddssddddsdk",
  "kddddddddddk",
  ".kkkkkkkkkk.",
];

const BOMBER_F0 = [
  "......kgk.......",
  ".....kgrgk......",
  "....kkrrrkk.....",
  "...kRRRRRRRk....",
  "...kRrkkrRRk....",
  "...kRRRRRRRk....",
  "..kkddddddddkk..",
  ".kdddbddddbdddk.",
  "..kddddddddddk..",
  "...kdddkkdddk...",
  "...kddk..kddk...",
  "...kkk....kkk...",
];

const BOMBER_F1 = [
  "......kwk.......",
  ".....kgggk......",
  "....kkrrrkk.....",
  "...kRrrrrrRk....",
  "...kRrkkrRRk....",
  "..kkRRRRRRRkk...",
  ".kdddbddddbdddk.",
  "..kddddddddddk..",
  "..kdddk..kdddk..",
  "..kddk....kddk..",
  "..kkk......kkk..",
  "................",
];

const ILLUSIONIST_F0 = [
  "..kk........kk..",
  "..kpk..kk..kpk..",
  "...kppkppkppk...",
  "...kpddbbddpk...",
  "...kpdrkkrdpk...",
  "...kppddddppk...",
  "..kppptttpppk...",
  ".ktk.kppppk.ktk.",
  "..k..kppppk..k..",
  "....kppkkppk....",
  "....kpk..kpk....",
  "....kk....kk....",
];

const ILLUSIONIST_F1 = [
  "................",
  "..kk........kk..",
  "..kpk..kk..kpk..",
  "...kppkppkppk...",
  "...kpddbbddpk...",
  "...kpdrkkrdpk...",
  "..kppptttpppk...",
  "ktk..kppppk..ktk",
  ".k...kppppk...k.",
  "...kppk..kppk...",
  "...kpk....kpk...",
  "...kk......kk...",
];

// ---------------------------------------------------------------------------
// Towering 72x72 Main Bosses (Asymmetric, Menacing Gothic Monstrosities)
// + Articulated Secondary Parts for Live Multi-Part Rigs in renderer.js
// ---------------------------------------------------------------------------
function buildBossSprite(id, frame) {
  const c = document.createElement("canvas");
  c.width = 72;
  c.height = 72;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  const bob = frame === 1 ? 2 : 0;
  const sway = frame === 1 ? 1 : -1;

  const px = (x, y, w, h, col) => {
    g.fillStyle = col;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const diag = (x0, y0, x1, y1, thick, col) => {
    g.fillStyle = col;
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      g.fillRect(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), thick, thick);
    }
  };

  if (id === "reaper") {
    // THE REAPER: Towering gaunt hooded Death, jagged bone crown, exposed ivory ribs, billowing tattered shroud
    // Wide tattered shadow cloak mantle (tapered asymmetric silhouette, NOT a square!)
    for (let row = 0; row < 44; row++) {
      const y = 22 + row + bob;
      const halfW = row < 10 ? 11 + row * 1.15 : row < 28 ? 22 - (row - 10) * 0.25 : 18 + (row - 28) * 0.55;
      const shift = Math.sin(row * 0.18 + frame * 1.4) * (row > 26 ? 2.5 : 0.7);
      px(36 - halfW + shift - 1, y, halfW * 2 + 2, 1, "#07090F");
      px(36 - halfW + shift, y, halfW * 2, 1, row % 4 === 0 ? "#12131E" : "#191926");
      if (row > 6 && row < 38) {
        px(36 - halfW + shift + 2, y, 3, 1, "#27293D");
        px(36 + halfW + shift - 5, y, 2, 1, "#0D0E16");
      }
    }
    // Shredded cloak tendrils whipping at the bottom
    const tendrils = [14, 21, 28, 35, 42, 49, 55];
    for (let i = 0; i < tendrils.length; i++) {
      const tx = tendrils[i] + ((i + frame) % 2 === 0 ? sway : -sway);
      const len = 5 + ((i * 3) % 6);
      px(tx, 64 + bob, 3, len, "#07090F");
      px(tx + 1, 64 + bob, 1, len - 1, "#1F2133");
    }
    // Jagged asymmetrical bone pauldrons (spikes jutting outward)
    diag(14, 24 + bob, 26, 28 + bob, 4, "#07090F");
    diag(15, 24 + bob, 26, 27 + bob, 2, "#D8CEBC");
    diag(13, 21 + bob, 19, 25 + bob, 2, "#F2EAD8");
    diag(56, 23 + bob, 45, 28 + bob, 4, "#07090F");
    diag(55, 23 + bob, 45, 27 + bob, 2, "#D8CEBC");
    diag(58, 19 + bob, 51, 24 + bob, 2, "#F2EAD8");
    // Exposed skeletal sternum & jagged curved ivory ribs inside tattered chest cavity
    px(28, 31 + bob, 16, 20, "#090B11");
    px(35, 31 + bob, 2, 20, "#C9BFB0");
    for (let r = 0; r < 5; r++) {
      const ry = 33 + r * 3.5 + bob;
      const rw = 7 - Math.abs(r - 2);
      px(34 - rw, ry, rw, 2, "#E8DFCE");
      px(38, ry, rw, 2, "#E8DFCE");
      px(34 - rw, ry + 1, 2, 1, "#8A7E6E");
    }
    // Glowing crimson soul ember deep inside ribcage
    px(34, 37 + bob, 4, 5, "#8F1D2C");
    px(35, 38 + bob, 2, 3, "#FF4D6D");
    // Tall pointed cowl & deep shadow abyss hood
    for (let h = 0; h < 18; h++) {
      const hw = h < 5 ? 3 + h * 1.8 : 11 + (h - 5) * 0.35;
      px(36 - hw - 1, 8 + h + bob, hw * 2 + 2, 1, "#07090F");
      px(36 - hw, 8 + h + bob, hw * 2, 1, h < 4 ? "#27293D" : "#181926");
    }
    px(28, 14 + bob, 16, 12, "#06080D");
    // Horned bone crown piercing out of the hood
    diag(24, 5 + bob, 29, 13 + bob, 2, "#F2EAD8");
    diag(47, 4 + bob, 42, 13 + bob, 2, "#F2EAD8");
    px(34, 4 + bob, 4, 6, "#D8CEBC");
    px(35, 2 + bob, 2, 4, "#F2EAD8");
    // Gaunt skull cheekbones & blazing crimson fire eyes
    px(30, 21 + bob, 12, 4, "#C9BFB0");
    px(32, 24 + bob, 8, 3, "#9A8F80");
    px(31, 17 + bob, 3, 2, "#FF2E4C");
    px(38, 17 + bob, 3, 2, "#FF2E4C");
    px(32, 17 + bob, 1, 1, "#FFF2D6");
    px(39, 17 + bob, 1, 1, "#FFF2D6");
    // Wisp of crimson eye fire trailing upward
    px(30 + sway, 15 + bob, 2, 2, "#E03E4F");
    px(40 + sway, 15 + bob, 2, 2, "#E03E4F");
  } else if (id === "necromancer") {
    // THE NECROMANCER: Tall skeletal high-priest, towering twisted antler-crown, crimson-trimmed vestments, open soul-core ribcage
    // Funnel-shaped ceremonial funerary robes with crimson & gold vestments
    for (let row = 0; row < 44; row++) {
      const y = 24 + row + bob;
      const halfW = row < 12 ? 9 + row * 0.75 : 16 + (row - 12) * 0.28;
      px(36 - halfW - 1, y, halfW * 2 + 2, 1, "#08060E");
      px(36 - halfW, y, halfW * 2, 1, "#221329");
      if (row > 4) {
        px(36 - halfW + 1, y, 2, 1, "#6E182B");
        px(36 + halfW - 3, y, 2, 1, "#6E182B");
      }
    }
    // Hanging crimson stole with gold runic embroidery
    px(32, 44 + bob, 8, 22, "#591224");
    px(33, 45 + bob, 6, 20, "#8C1D35");
    for (let r = 0; r < 4; r++) {
      px(34, 48 + r * 4 + bob, 4, 2, "#F5C451");
    }
    // High spiked gothic collar framing the skull
    diag(21, 16 + bob, 28, 28 + bob, 3, "#4A1121");
    diag(50, 16 + bob, 43, 28 + bob, 3, "#4A1121");
    diag(22, 17 + bob, 28, 27 + bob, 1, "#F5C451");
    diag(49, 17 + bob, 43, 27 + bob, 1, "#F5C451");
    // Open ribcage glowing with pulsing violet-crimson soul core
    px(29, 30 + bob, 14, 15, "#0B0712");
    px(32, 33 + bob, 8, 9, "#7C2AE8");
    px(33, 34 + bob, 6, 7, "#C056FF");
    px(34, 35 + bob, 4, 5, frame === 1 ? "#FFF0FF" : "#FF4D6D");
    for (let r = 0; r < 4; r++) {
      px(29, 31 + r * 3.5 + bob, 4, 2, "#E8DFCE");
      px(39, 31 + r * 3.5 + bob, 4, 2, "#E8DFCE");
    }
    // Tall skeletal cranium
    px(30, 14 + bob, 12, 13, "#09070F");
    px(31, 15 + bob, 10, 11, "#EDE5D5");
    px(32, 23 + bob, 8, 4, "#C5B9A5");
    px(33, 25 + bob, 1, 2, "#09070F"); px(35, 25 + bob, 2, 2, "#09070F"); px(38, 25 + bob, 1, 2, "#09070F");
    // Blazing violet-crimson sockets
    px(32, 19 + bob, 3, 3, "#09070F"); px(37, 19 + bob, 3, 3, "#09070F");
    px(33, 20 + bob, 2, 2, "#C056FF"); px(37, 20 + bob, 2, 2, "#C056FF");
    px(33, 20 + bob, 1, 1, "#FFFFFF"); px(38, 20 + bob, 1, 1, "#FFFFFF");
    // Towering twisted bone antler-crown
    diag(31, 15 + bob, 20, 4 + bob, 2, "#EDE5D5");
    diag(24, 9 + bob, 25, 2 + bob, 2, "#D5C9B4");
    diag(27, 11 + bob, 18, 10 + bob, 2, "#C5B9A5");
    diag(41, 15 + bob, 52, 4 + bob, 2, "#EDE5D5");
    diag(48, 9 + bob, 47, 2 + bob, 2, "#D5C9B4");
    diag(45, 11 + bob, 54, 10 + bob, 2, "#C5B9A5");
    px(35, 8 + bob, 2, 7, "#F5C451");
    px(34, 6 + bob, 4, 3, "#FF4D6D");
  } else if (id === "void_lord") {
    // VOID LORD: Eldritch split obsidian monolith armor suspended around a light-warping black-hole Singularity Core!
    // Outer jagged floating obsidian shell halves (left & right split armor plates — asymmetric eldritch form)
    for (let i = 0; i < 34; i++) {
      const y = 16 + i + bob;
      const spread = 8 + Math.sin((i / 34) * Math.PI) * 7;
      const wL = 6 + Math.sin((i / 34) * Math.PI) * 6;
      const wR = 6 + Math.cos((i / 34 - 0.5) * Math.PI) * 6;
      px(36 - spread - wL - 1, y, wL + 2, 1, "#06040A");
      px(36 - spread - wL, y, wL, 1, i % 5 === 0 ? "#3A2254" : "#1D132B");
      px(36 - spread - 2, y, 2, 1, "#8A4FFF");
      px(36 + spread - 1, y, wR + 2, 1, "#06040A");
      px(36 + spread, y, wR, 1, i % 5 === 0 ? "#3A2254" : "#1D132B");
      px(36 + spread, y, 2, 1, "#8A4FFF");
    }
    // Floating lower monolith tail spike
    for (let t = 0; t < 16; t++) {
      const tw = Math.max(1, 8 - t * 0.5);
      px(36 - tw, 52 + t + bob, tw * 2, 1, "#181026");
      px(36 - Math.max(1, tw - 2), 52 + t + bob, Math.max(1, (tw - 2) * 2), 1, "#4C2678");
    }
    // Crown of 3 jagged inverted obsidian horns floating above
    diag(24, 6 + bob, 31, 18 + bob, 3, "#1D132B");
    diag(47, 5 + bob, 40, 18 + bob, 3, "#1D132B");
    diag(25, 7 + bob, 31, 17 + bob, 1, "#E03E4F");
    diag(46, 6 + bob, 40, 17 + bob, 1, "#E03E4F");
    px(34, 3 + bob, 4, 10, "#09060F");
    px(35, 4 + bob, 2, 8, "#C056FF");
    // Central light-warping Black-Hole Singularity Core + burning crimson-violet slit iris!
    for (let dy = -11; dy <= 11; dy++) {
      for (let dx = -11; dx <= 11; dx++) {
        const d = Math.hypot(dx, dy);
        if (d <= 11 && d >= 8.5) px(36 + dx, 33 + dy + bob, 1, 1, frame === 1 ? "#C056FF" : "#E03E4F");
        else if (d < 8.5) px(36 + dx, 33 + dy + bob, 1, 1, "#040208");
      }
    }
    // Blazing horizontal/vertical eldritch eye slit inside the singularity
    px(30, 32 + bob, 12, 3, "#E03E4F");
    px(32, 31 + bob, 8, 5, "#FF4D6D");
    px(35, 29 + bob, 2, 9, "#FFF2D6");
    px(34, 32 + bob, 4, 3, "#FFFFFF");
  } else {
    // CHRONO LICH: Regal decaying golden-obsidian skeletal emperor, half-shattered porcelain mask revealing golden flame
    // Tall imperial mantle with gold astronomical trim & tattered hem
    for (let row = 0; row < 44; row++) {
      const y = 24 + row + bob;
      const halfW = row < 10 ? 12 + row * 0.8 : 19 - Math.sin(row * 0.14) * 3;
      px(36 - halfW - 1, y, halfW * 2 + 2, 1, "#070A12");
      px(36 - halfW, y, halfW * 2, 1, "#162033");
      px(36 - halfW + 1, y, 2, 1, "#C9932B");
      px(36 + halfW - 3, y, 2, 1, "#C9932B");
    }
    // Ornate golden breastplate with glowing cyan-gold time core
    px(26, 28 + bob, 20, 18, "#0A0E18");
    px(27, 29 + bob, 18, 16, "#25344E");
    px(27, 29 + bob, 18, 2, "#F5C451");
    px(27, 43 + bob, 18, 2, "#F5C451");
    px(33, 33 + bob, 6, 8, "#5EEAD4");
    px(34, 34 + bob, 4, 6, "#FFF7D6");
    // Stepped royal obsidian-gold shoulder spaulders
    px(14, 24 + bob, 13, 8, "#070A12");
    px(15, 25 + bob, 11, 6, "#B98324");
    px(16, 26 + bob, 9, 2, "#F5C451");
    px(45, 24 + bob, 13, 8, "#070A12");
    px(46, 25 + bob, 11, 6, "#B98324");
    px(47, 26 + bob, 9, 2, "#F5C451");
    // Half-shattered porcelain mask + roaring golden flame pouring from broken right half!
    px(29, 12 + bob, 14, 14, "#070A12");
    px(30, 13 + bob, 7, 12, "#F2EAD8"); // intact porcelain left side
    px(31, 14 + bob, 5, 2, "#FFFFFF");
    px(32, 18 + bob, 3, 2, "#070A12");
    px(33, 18 + bob, 1, 1, "#5EEAD4");
    // Shattered right side ablaze with golden temporal fire
    px(37, 13 + bob, 5, 12, "#B9621A");
    px(38, 14 + bob, 4, 9, "#F5C451");
    px(39, 15 + bob, 2, 5, "#FFFFFF");
    px(39 + sway, 9 + bob, 3, 5, "#F5C451");
    px(41, 7 + bob, 2, 4, "#FFF7D6");
    // Imperial spiked golden crown
    px(28, 9 + bob, 16, 4, "#C9932B");
    px(29, 6 + bob, 2, 4, "#F5C451");
    px(35, 4 + bob, 2, 6, "#FFF7D6");
    px(41, 6 + bob, 2, 4, "#F5C451");
  }

  return c;
}

// Pre-baked Articulated Secondary Parts for Live Multi-Part Boss & Mini-Boss Rigs
function buildBossArticulatedParts() {
  const mk = (w, h, drawFn) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    const px = (x, y, pw, ph, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(pw), Math.round(ph)); };
    const diag = (x0, y0, x1, y1, thick, col) => {
      g.fillStyle = col;
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        g.fillRect(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), thick, thick);
      }
    };
    drawFn(px, diag);
    return c;
  };

  return {
    // Reaper's Colossal Curved Bone & Obsidian Scythe (pivot near base of haft)
    reaper_scythe: mk(54, 62, (px, diag) => {
      // Long bone-wrapped obsidian haft
      diag(26, 60, 34, 8, 3, "#07090F");
      diag(27, 59, 34, 9, 1, "#5C6878");
      for (let i = 0; i < 6; i++) px(28 + i, 48 - i * 6, 3, 2, "#C9BFB0");
      // Jagged crescent scythe blade curving far left with crimson blood edge
      diag(35, 8, 18, 4, 5, "#07090F");
      diag(18, 4, 4, 15, 5, "#07090F");
      diag(4, 15, 2, 26, 3, "#07090F");
      diag(34, 9, 18, 5, 3, "#D8CEBC");
      diag(18, 5, 5, 16, 3, "#F2EAD8");
      diag(5, 16, 3, 24, 2, "#FFFFFF");
      // Crimson edge & bone spine teeth
      diag(31, 12, 16, 9, 2, "#E03E4F");
      diag(16, 9, 7, 19, 2, "#FF4D6D");
      px(36, 6, 4, 5, "#F2EAD8");
    }),
    // Necromancer's Detached Skeletal Claw flaring with violet fire
    necro_claw: mk(20, 24, (px) => {
      px(5, 11, 10, 9, "#09070F");
      px(6, 12, 8, 7, "#EDE5D5");
      px(3, 5, 3, 8, "#EDE5D5");
      px(8, 3, 3, 9, "#F2EAD8");
      px(13, 5, 3, 8, "#EDE5D5");
      px(7, 1, 5, 5, "#C056FF");
      px(8, 2, 3, 3, "#FFF0FF");
    }),
    // Necromancer's Orbiting Flaming Skull
    necro_skull: mk(18, 20, (px) => {
      px(4, 2, 10, 6, "#C056FF");
      px(6, 0, 6, 5, "#FF4D6D");
      px(4, 7, 10, 10, "#09070F");
      px(5, 8, 8, 8, "#EDE5D5");
      px(6, 11, 2, 2, "#C056FF");
      px(10, 11, 2, 2, "#C056FF");
      px(6, 16, 6, 2, "#C5B9A5");
    }),
    // Void Lord's Jagged Obsidian Wing-Shard
    void_wing: mk(28, 34, (px, diag) => {
      diag(4, 28, 22, 4, 6, "#06040A");
      diag(6, 26, 21, 6, 4, "#1E132E");
      diag(10, 22, 20, 7, 2, "#4C2678");
      diag(14, 18, 22, 5, 1, "#C056FF");
      px(19, 4, 3, 4, "#E03E4F");
    }),
    // Void Lord's Orbiting Fractured Eye-Sigil
    void_eye: mk(16, 16, (px) => {
      px(2, 5, 12, 6, "#06040A");
      px(3, 6, 10, 4, "#C056FF");
      px(5, 6, 6, 4, "#E03E4F");
      px(7, 5, 2, 6, "#FFFFFF");
    }),
    // Chrono Lich's Hovering Fractured Brass Hourglass
    chrono_hourglass: mk(18, 24, (px) => {
      px(3, 2, 12, 3, "#F5C451");
      px(3, 19, 12, 3, "#F5C451");
      px(4, 5, 10, 5, "#1A2538");
      px(6, 6, 6, 3, "#5EEAD4");
      px(7, 10, 4, 4, "#FFF7D6");
      px(4, 14, 10, 5, "#1A2538");
      px(5, 16, 8, 3, "#F5C451");
    }),
    // Bone Colossus's Articulated Rusted Executioner Cleaver
    colossus_cleaver: mk(26, 44, (px) => {
      px(10, 30, 5, 13, "#090C12");
      px(11, 31, 3, 11, "#6E4A36");
      px(6, 4, 15, 27, "#090C12");
      px(7, 5, 13, 25, "#6E7B8C");
      px(7, 5, 4, 25, "#E8DFCE");
      px(15, 9, 4, 18, "#8F3B2B"); // rust streak
      px(12, 11, 2, 3, "#090C12"); // notch
    }),
    // Blood Inquisitor's Swinging Spiked Censer
    inquisitor_censer: mk(18, 26, (px) => {
      px(8, 0, 2, 10, "#9AA7B8");
      px(4, 10, 10, 12, "#090C12");
      px(5, 11, 8, 10, "#6E182B");
      px(6, 13, 6, 5, "#FF4D6D");
      px(7, 14, 4, 3, "#FFF2D6");
      px(2, 15, 2, 2, "#F5C451");
      px(14, 15, 2, 2, "#F5C451");
      px(8, 22, 2, 3, "#F5C451");
    }),
    // Cinder Archon's Floating Brimstone Brazier
    archon_brazier: mk(18, 20, (px) => {
      px(4, 11, 10, 6, "#090C12");
      px(5, 12, 8, 4, "#3A232D");
      px(5, 6, 8, 6, "#FF5A36");
      px(6, 3, 6, 6, "#F5C451");
      px(8, 1, 2, 4, "#FFFFFF");
    }),
    // Glacial Juggernaut's Orbiting Ice Shard
    glacial_shard: mk(14, 20, (px) => {
      px(6, 1, 2, 18, "#09131F");
      px(4, 5, 6, 10, "#38BDF8");
      px(5, 3, 4, 14, "#9AE6FF");
      px(6, 5, 2, 8, "#FFFFFF");
    }),
  };
}

// ---------------------------------------------------------------------------
// 32x32 Ancient Buff Altar Pixel-Art Shrines
// ---------------------------------------------------------------------------
function buildAltarSprite(type) {
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 32;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };

  // Stepped gothic stone plinth
  px(5, 25, 22, 5, "#090C12");
  px(6, 26, 20, 3, "#263242");
  px(7, 25, 18, 1, "#4A5A70");
  px(8, 21, 16, 5, "#090C12");
  px(9, 22, 14, 3, "#1D2634");
  px(10, 22, 12, 1, "#3B4B61");

  if (type === "blood") {
    // Iron crimson flame brazier
    px(10, 14, 12, 8, "#090C12");
    px(11, 15, 10, 6, "#2A2029");
    px(9, 13, 14, 3, "#090C12");
    px(10, 14, 12, 1, "#8F1E2E");
    // Blazing crimson flame
    px(11, 8, 10, 6, "#8F1E2E");
    px(12, 6, 8, 7, "#E03E4F");
    px(14, 4, 4, 7, "#FF7A88");
    px(15, 7, 2, 4, "#FFF2D6");
    // Skull carving on base
    px(14, 23, 4, 2, "#F2EAD8");
  } else if (type === "soul") {
    // Spectral teal monolith obelisk
    px(11, 4, 10, 19, "#090C12");
    px(12, 5, 8, 17, "#1C2936");
    px(13, 3, 6, 3, "#090C12");
    px(14, 4, 4, 2, "#5EEAD4");
    // Glowing vertical soul rune channel
    px(15, 7, 2, 13, "#1F7A74");
    px(15, 8, 2, 3, "#5EEAD4");
    px(14, 12, 4, 2, "#5EEAD4");
    px(15, 12, 2, 2, "#FFFFFF");
    px(15, 16, 2, 3, "#5EEAD4");
  } else if (type === "sanctuary") {
    // Pale-gold winged gothic angel shrine
    px(5, 10, 22, 8, "#090C12");
    px(6, 11, 6, 6, "#C9BFB0");
    px(7, 11, 4, 4, "#F2EAD8");
    px(20, 11, 6, 6, "#C9BFB0");
    px(21, 11, 4, 4, "#F2EAD8");
    // Central statue pillar + halo
    px(12, 6, 8, 16, "#090C12");
    px(13, 7, 6, 14, "#F2EAD8");
    px(14, 9, 4, 11, "#C9BFB0");
    px(12, 3, 8, 2, "#F5C451");
    px(14, 2, 4, 1, "#FFFFFF");
    px(14, 12, 4, 4, "#F5C451");
    px(15, 13, 2, 2, "#FFFFFF");
  } else {
    // Storm Pillar — jagged electric cyan crystal obelisk
    px(10, 5, 12, 18, "#090C12");
    px(11, 6, 10, 16, "#18283B");
    px(13, 2, 6, 6, "#090C12");
    px(14, 3, 4, 5, "#38BDF8");
    px(15, 4, 2, 3, "#FFFFFF");
    // Floating side crystal shards
    px(6, 10, 3, 6, "#090C12");
    px(7, 11, 1, 4, "#38BDF8");
    px(23, 10, 3, 6, "#090C12");
    px(24, 11, 1, 4, "#38BDF8");
    // Crackling rune core
    px(14, 11, 4, 8, "#38BDF8");
    px(15, 12, 2, 5, "#E0F7FF");
  }
  return c;
}

// ---------------------------------------------------------------------------
// 16x16 Pixel Icons for Weapons, Passives, Altars & UI
// ---------------------------------------------------------------------------
const ICON_GRIDS = {
  whip: [
    "................",
    "......rrrrk.....",
    "....rrbbbbbk....",
    "...rbbk...kbb...",
    "..rbb......kbb..",
    "..rb........kb..",
    "...rk.......kb..",
    "...........kbb..",
    "......kkkkkbb...",
    ".....kbbbbbk....",
    "....kggkk.......",
    "...kggk.........",
    "..kggk..........",
    ".kGGk...........",
    ".kkk............",
    "................",
  ],
  magic_wand: [
    "................",
    "...........ttt..",
    "..........twwwt.",
    "..........twtwt.",
    "...........ttt..",
    ".........kggk...",
    "........kggk....",
    ".......kGGk.....",
    "......kGGk......",
    ".....kGGk.......",
    "....kGGk........",
    "...kGGk.........",
    "..kggk..........",
    "..kkk...........",
    "................",
    "................",
  ],
  knife: [
    "................",
    ".............kk.",
    "............kwwk",
    "...........kwwbk",
    "..........kwwbk.",
    ".........kwwbk..",
    "........kwwbk...",
    ".......kbbck....",
    "......kbbck.....",
    "....kkbbck......",
    "....kggkk.......",
    "...krrggk.......",
    "..krrk.kk.......",
    "..kkk...........",
    "................",
    "................",
  ],
  orbit: [
    "................",
    "......kkkk......",
    ".....kttttk.....",
    ".....ktwwtk.....",
    "......kkkk......",
    "..tt........tt..",
    ".t..k......k..t.",
    ".t..k..gg..k..t.",
    ".t..k..gg..k..t.",
    ".t..k......k..t.",
    "..tt........tt..",
    "......kkkk......",
    ".....ktwwtk.....",
    ".....kttttk.....",
    "......kkkk......",
    "................",
  ],
  lightning: [
    "................",
    "........kkkk....",
    ".......kwwwk....",
    "......kwwtk.....",
    ".....kwwtk......",
    "....kwwtk.......",
    "...kwwtttkkk....",
    "...kkkkkwwtk....",
    ".......kwwtk....",
    "......kwwtk.....",
    ".....kwwtk......",
    "....kwwtk.......",
    "...kwwtk........",
    "...ktkk.........",
    "...kk...........",
    "................",
  ],
  mine: [
    "................",
    ".......rr.......",
    "......rggk......",
    "......kkkk......",
    "....kksssskk....",
    "...kssddddssk...",
    "..ksddrrrrddsk..",
    "..ksdrwwwwrdsk..",
    "..ksddrrrrddsk..",
    "...kssddddssk...",
    "....kksssskk....",
    "...kk..kk..kk...",
    "..kk........kk..",
    "................",
    "................",
    "................",
  ],
  garlic: [
    "................",
    ".....kkkkkk.....",
    "...kkttttttkk...",
    "..kttddddddttk..",
    ".ktddkbbbbkddtk.",
    ".ktdkbwwwwbkdtk.",
    ".ktdkbwwwwbkdtk.",
    ".ktdkbbwwbbkdtk.",
    ".ktddkbbbbkddtk.",
    "..kttddddddttk..",
    "...kkttttttkk...",
    ".....kkkkkk.....",
    "................",
    "................",
    "................",
    "................",
  ],
  frost_nova: [
    "................",
    ".......ii.......",
    "....i..ii..i....",
    ".....i.ii.i.....",
    "..i...iwwi...i..",
    "...ii.iwwi.ii...",
    "....iiwwwwii....",
    ".iiiiwwwwwwiiii.",
    "....iiwwwwii....",
    "...ii.iwwi.ii...",
    "..i...iwwi...i..",
    ".....i.ii.i.....",
    "....i..ii..i....",
    ".......ii.......",
    "................",
    "................",
  ],
  soul_drain: [
    "................",
    "................",
    "...........kk...",
    "..........krrk..",
    "..kk.....krrrk..",
    ".kttk...krrwrk..",
    ".ktwtk..krrrk...",
    "..kttttttrrk....",
    "...kktttrkk.....",
    ".....kkkk.......",
    "....krrk........",
    "...krrk.........",
    "...kkk..........",
    "................",
    "................",
    "................",
  ],
  boomerang: [
    "................",
    "....kkkkkkkk....",
    "...kbbbbbbbbk...",
    "..kbbwwwwbbbk...",
    "..kbbk....kbbk..",
    "..kbbk.....kbbk.",
    "...kk......kbbk.",
    "...........kbbk.",
    "..........kbbk..",
    ".........kbbk...",
    "........kbbk....",
    "......kkbbk.....",
    ".....krrbk......",
    ".....kkkk.......",
    "................",
    "................",
  ],
  retro_blaster: [
    "................",
    "................",
    "................",
    "..kkkkkkkkkkkk..",
    ".kmmmmmmmmbbbbk.",
    ".kmsssssssmbbbk.",
    "..kkkkksssmmkk..",
    "......ksssk.....",
    ".....kGGsk......",
    "....kGGsk.......",
    "....kGGk........",
    "...kGGk.........",
    "...kkk..........",
    "................",
    "................",
    "................",
  ],
  max_hp: [
    "................",
    "................",
    "...kkkk..kkkk...",
    "..krrrrkkrrrrk..",
    ".krwwrrrrrrrrrk.",
    ".krwrrrrrrrrrrk.",
    ".krrrrrrrrrrrrk.",
    "..krrrrrrrrrrk..",
    "...krrrrrrrrk...",
    "....krrrrrrk....",
    ".....krrrrk.....",
    "......krrk......",
    ".......kk.......",
    "................",
    "................",
    "................",
  ],
  recovery: [
    "................",
    "....kkkkkkkk....",
    "...kggggggggk...",
    "...kgrrrrrrgk...",
    "....kgrrrrgk....",
    ".....kggggk.....",
    "......kggk......",
    "......kggk......",
    ".....kggggk.....",
    "....kggggggk....",
    "...kGGGGGGGGk...",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
    "................",
  ],
  armor: [
    "................",
    "...kkkkkkkkkk...",
    "..kmmmmmmmmmmk..",
    ".kmbbmmmmmmbbmk.",
    ".kmssssssssssmk.",
    ".kmsssmbbmsssmk.",
    "..kmsssmmsssmk..",
    "..kmssssssssmk..",
    "...kmssssssmk...",
    "....kmssssmk....",
    ".....kmssmk.....",
    "......kmmk......",
    ".......kk.......",
    "................",
    "................",
    "................",
  ],
  movespeed: [
    "................",
    "......kkkkk.....",
    ".....kbbbbk.....",
    ".....kssssk.....",
    "....ksssssk.....",
    "....ksssssk.....",
    "...ksssssskk....",
    "..ksssssbbbbk...",
    ".kttttssssssbk..",
    ".kttttbbbbbbbk..",
    "..kkkkkkkkkkk...",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  might: [
    "................",
    ".......kk.......",
    "......krrk......",
    ".....krrrrk.....",
    "....krrwwrrk....",
    "...krrwwwwrrk...",
    "..krrwwrrwwrrk..",
    "..krrwrrrrwrrk..",
    "...krrrrrrrrk...",
    "....kkrrrrkk....",
    "......krrk......",
    ".....kggggk.....",
    "......kkkk......",
    "................",
    "................",
    "................",
  ],
  area: [
    "................",
    "......kkkk......",
    ".....kggggk.....",
    "....kgwwwwgk....",
    "...kgwggggwgk...",
    "...kgwggggwgk...",
    "...kgwggggwgk...",
    "....kgwwwwgk....",
    ".....kggggk.....",
    "....kGGGGGGk....",
    "....kkkkkkkk....",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  cooldown: [
    "................",
    "...kkkkkkkkkk...",
    "...kggggggggk...",
    "....kttwwttk....",
    ".....kttttk.....",
    "......kttk......",
    ".......kk.......",
    "......kttk......",
    ".....kttttk.....",
    "....kttggttk....",
    "...kggggggggk...",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
    "................",
  ],
  magnet: [
    "................",
    "...kkkk..kkkk...",
    "..krrrrkkrrrrk..",
    "..krrrrkkrrrrk..",
    "..ksssskkssssk..",
    "..ksssskkssssk..",
    "..ksssskkssssk..",
    "..kssssssssssk..",
    "...kssssssssk...",
    "....kssssssk....",
    ".....kkkkkk.....",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  growth: [
    "................",
    "...kkkkkkkkkk...",
    "..kppggggggppk..",
    "..kppgttttgppk..",
    "..kppgtwwtgppk..",
    "..kppgttttgppk..",
    "..kppggggggppk..",
    "..kppppppppppk..",
    "..kbbbbbbbbbbk..",
    "..kppppppppppk..",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  luck: [
    "................",
    "................",
    "...kkkkkkkkkk...",
    "..kggggggggggk..",
    "..kgkggkggkggk..",
    "..kggggggggggk..",
    "..kggggkkggggk..",
    "..kggggggggggk..",
    "..kgkggkggkggk..",
    "..kggggggggggk..",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  dodge: [
    "................",
    "......kkkk......",
    "....kkppppkk....",
    "...kppddddppk...",
    "..kppdttttdppk..",
    "..kpddttttddpk..",
    ".kppddddddddppk.",
    ".kppddssssddppk.",
    ".kppk.kddk.kppk.",
    "..kk..kddk..kk..",
    ".......kk.......",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  magnet_plus: [
    ".......tt.......",
    ".....tttttt.....",
    "...kkkk..kkkk...",
    "..kttttkkttttk..",
    "..kttttkkttttk..",
    "..kggggkkggggk..",
    "..kggggkkggggk..",
    "..kggggggggggk..",
    "...kggggggggk...",
    "....kggggggk....",
    ".....kkkkkk.....",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  damage_reduction: [
    "................",
    "....kkkkkkkk....",
    "..kkbbbbbbbbkk..",
    ".kbbssssssssbbk.",
    ".kbsmmggggmmsbk.",
    ".kbsmggggggmsbk.",
    ".kbsmmggggmmsbk.",
    "..kbsmmmmmmbsk..",
    "...kbssssssbk...",
    "....kbbssbbk....",
    ".....kbbbbk.....",
    "......kkkk......",
    "................",
    "................",
    "................",
    "................",
  ],
  altar_blood: [
    "................",
    ".......rr.......",
    "......rwwr......",
    ".....rrwwrr.....",
    ".....rrrrrr.....",
    "....kRRRRRRk....",
    "...kssssssssk...",
    "....kksssskk....",
    "......kssk......",
    ".....kssssk.....",
    "....kddddddk....",
    "...kssssssssk...",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
  ],
  altar_soul: [
    "................",
    ".......kk.......",
    "......kttk......",
    ".....ktwwtk.....",
    ".....kssssk.....",
    ".....ksttsk.....",
    ".....ksttsk.....",
    ".....kssssk.....",
    ".....ksttsk.....",
    "....kssssssk....",
    "....kddddddk....",
    "...kssssssssk...",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
  ],
  altar_sanctuary: [
    "................",
    ".....gggggg.....",
    "......kkkk......",
    ".....kbbbbk.....",
    "..kk.kbggbk.kk..",
    ".kbbkkbwwbkkbbk.",
    ".kbbk.kbbk.kbbk.",
    "..kk..kbbk..kk..",
    ".....kbbbbk.....",
    "....kcccccck....",
    "....kddddddk....",
    "...kssssssssk...",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
  ],
  altar_storm: [
    "................",
    ".......zz.......",
    "......zwwz......",
    ".....kzwwzk.....",
    ".....kzzzzk.....",
    "..z..kssssk..z..",
    "..z..kszzsk..z..",
    ".....kszzsk.....",
    ".....kssssk.....",
    "....kssssssk....",
    "....kddddddk....",
    "...kssssssssk...",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
  ],
  ui_heart: [
    "................",
    "...kkk....kkk...",
    "..krrrk..krrrk..",
    ".krwrrrkkrwrrrk.",
    ".krrrrrrrrrrrrk.",
    ".krrrrrrrrrrrrk.",
    "..krrrrrrrrrrk..",
    "...krrrrrrrrk...",
    "....krrrrrrk....",
    ".....krrrrk.....",
    "......krrk......",
    ".......kk.......",
    "................",
    "................",
    "................",
    "................",
  ],
  ui_skull: [
    "................",
    "....kkkkkkkk....",
    "...kbbbbbbbbk...",
    "..kbbbbbbbbbbk..",
    "..kbbkkbbkkbbk..",
    "..kbbkkbbkkbbk..",
    "..kbbbbbbbbbbk..",
    "...kbbbkkbbbk...",
    "....kbbbbbbk....",
    "....kbkbbkbk....",
    ".....kkkkkk.....",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  ui_soul: [
    "................",
    ".......kk.......",
    "......kggk......",
    ".....kgwwgk.....",
    "....kgwwwwgk....",
    "...kgwwggwwgk...",
    "....kgwwwwgk....",
    ".....kggggk.....",
    "......kGGk......",
    ".......kk.......",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  ui_chest: [
    "................",
    "................",
    "..kkkkkkkkkkkk..",
    ".kGGGGggggGGGGk.",
    ".kGggggggggggGk.",
    ".kkkkkkkkkkkkkk.",
    ".kGGddddggddGGk.",
    ".kGGddddwwddGGk.",
    ".kGGddddggddGGk.",
    ".kGGddddddddGGk.",
    ".kGGGGGGGGGGGGk.",
    "..kkkkkkkkkkkk..",
    "................",
    "................",
    "................",
    "................",
  ],
  // 5 New Weapon Icons
  censer: [
    "................",
    "......kkkk......",
    "......kggk......",
    ".......kk.......",
    "......kGGk......",
    ".....krrrrk.....",
    "....krwwwwrk....",
    "...kgggrrgggk...",
    "...kGGrrrrGGk...",
    "...kGGgwwgGGk...",
    "....kGGggGGk....",
    ".....kGGGGk.....",
    "......kkkk......",
    ".......rr.......",
    "................",
    "................",
  ],
  crossbow: [
    "................",
    "...........kk...",
    "....kkk...kwwk..",
    "...kbbk..kwwtk..",
    "..kbbk..kwwtk...",
    "..kbbkkttttk....",
    "..kGGGGttttk....",
    "...kkkkGttk.....",
    ".....kGGkbbk....",
    "....kGGk..kbbk..",
    "...kGGk....kbbk.",
    "..kGGk......kkk.",
    "..kkk...........",
    "................",
    "................",
    "................",
  ],
  bell: [
    "................",
    "......kkkk......",
    ".....kggggk.....",
    "....kGGggGGk....",
    "....kGggggGk....",
    "...kGGgwwgGGk...",
    "...kGGggggGGk...",
    "...kGGggggGGk..",
    "..kGGGggggGGGk..",
    "..kGGGGGGGGGGk..",
    ".kggggggggggggk.",
    "..kkkkkkkkkkkk..",
    "......kwwk......",
    "......kggk......",
    ".......kk.......",
    "................",
  ].map((r) => r.padEnd(16, ".").slice(0, 16)),
  mortar: [
    "................",
    "..........rr....",
    ".........rggk...",
    ".......kkrrk....",
    ".....kksssskk...",
    "....kssddddssk..",
    "...ksddmmmmddsk.",
    "...ksdmmmmddssk.",
    "...ksddddddddsk.",
    "....kssddddssk..",
    "...kksssssssskk.",
    "..kGGkkkkkkkkGGk",
    "..kGGk......kGGk",
    "...kk........kk.",
    "................",
    "................",
  ],
  familiar: [
    "................",
    "................",
    "..kk........kk..",
    ".kddkk....kkddk.",
    "kdddddkkkkdddddk",
    "kddssddppddssddk",
    ".kddddprrpddddk.",
    "..kkddpbbpddkk..",
    "....kkddddkk....",
    ".....kddddk.....",
    "....kddkkddk....",
    "...kdk....kdk...",
    "....k......k....",
    "................",
    "................",
    "................",
  ],
  // 15 Relic Icons
  obsidian_buckler: [
    "................",
    "....kkkkkkkk....",
    "..kkddddddddkk..",
    ".kddssssssssddk.",
    ".kdsddttttddsds.",
    ".kdsdtwwwwtdsdk.",
    ".kdsddttttddsdk.",
    "..kdsddddddsdk..",
    "...kdsddddsdk...",
    "....kdsddsdk....",
    ".....kddddk.....",
    "......kkkk......",
    "................",
    "................",
    "................",
    "................",
  ].map((r) => r.padEnd(16, ".").slice(0, 16)),
  vampire_fang: [
    "................",
    "....kk....kk....",
    "...kbbk..kbbk...",
    "...kwwk..kwwk...",
    "...kbbk..kbbk...",
    "....kbk..kbk....",
    "....kbk..kbk....",
    "....krk..krk....",
    ".....rk..rk.....",
    ".....rr..rr.....",
    "......r..r......",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  gilded_lantern: [
    "................",
    "......kkkk......",
    ".....kggggk.....",
    "....kGGggGGk....",
    "...kggwwwwggk...",
    "...kgwwggwwgk...",
    "...kgwwwwwwgk...",
    "...kgwwggwwgk...",
    "...kggwwwwggk...",
    "....kGGGGGGk....",
    "...kggggggggk...",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
    "................",
  ],
  iron_bulwark: [
    "................",
    "..kk..kkkk..kk..",
    "..kmmmmmmmmmmk..",
    "..kmssssssssmk..",
    "..kmssmmmmssmk..",
    "..kmssssssssmk..",
    "..kmbbssssbbmk..",
    "..kmssssssssmk..",
    "..kmssmmmmssmk..",
    "..kddddddddddk..",
    "..kkkkkkkkkkkk..",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  ashen_hourglass: [
    "................",
    "...kkkkkkkkkk...",
    "...kbbbbbbbbk...",
    "....ksswwssk....",
    ".....kssssk.....",
    "......krrk......",
    ".......kk.......",
    "......krrk......",
    ".....krrrrk.....",
    "....krrssrrk....",
    "...kbbbbbbbbk...",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
    "................",
  ],
  quicksilver_spur: [
    "................",
    "..........kk....",
    ".........kttk...",
    "....kk..ktwwtk..",
    "...kttk..kttk...",
    "..ktwwtk..kk....",
    "...kttkkkk......",
    "....kkwwwwkk....",
    ".....kttttwwk...",
    "......kkkkkk....",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  shatterglass_lens: [
    "................",
    ".....kkkkkk.....",
    "...kkppppppkk...",
    "..kppiiiiiiipk..",
    ".kppiiwwwwiiipk.",
    ".kppiwppppwiipk.",
    ".kppiiwwwwiiipk.",
    "..kppiiiiiiipk..",
    "...kkppppppkk...",
    ".....kkkkkk.....",
    ".......kggk.....",
    "........kggk....",
    ".........kkk....",
    "................",
    "................",
    "................",
  ].map((r) => r.padEnd(16, ".").slice(0, 16)),
  frostbite_signet: [
    "................",
    "......kkkk......",
    ".....kiiwwk.....",
    "....kiwwwwik....",
    "....kiiiiiik....",
    "...kksssssskk...",
    "..ksskk..kkssk..",
    "..ksk......ksk..",
    "..ksk......ksk..",
    "..ksskk..kkssk..",
    "...kksssssskk...",
    ".....kkkkkk.....",
    "................",
    "................",
    "................",
    "................",
  ],
  shadow_decoy_bell: [
    "................",
    "......kkkk......",
    ".....kppppk.....",
    "....kpddddpk....",
    "...kpddttddpk...",
    "...kpdtwwtdpk...",
    "...kpddttddpk...",
    "..kppddddddppk..",
    "..kppppppppppk..",
    "...kkkkkkkkkk...",
    "......kttk......",
    ".......kk.......",
    "................",
    "................",
    "................",
    "................",
  ],
  blood_pact_chalice: [
    "................",
    "...kkkkkkkkkk...",
    "...krrwwwwrrk...",
    "...krrrrrrrrk...",
    "....krrrrrrk....",
    ".....kRRRRk.....",
    "......kppk......",
    "......kppk......",
    ".....kppppk.....",
    "....kppggppk....",
    "...kppppppppk...",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
    "................",
  ],
  soul_prism: [
    "................",
    ".......kk.......",
    "......kttk......",
    ".....ktwwtk.....",
    "....ktwggwtk....",
    "...ktwgwwgwtk...",
    "....ktwggwtk....",
    ".....ktwwtk.....",
    "......kttk......",
    ".......kk.......",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  pale_scythe: [
    "................",
    "....kkkkkkkk....",
    "..kkbbbbbbbbkk..",
    ".kbbwwwwwwwwbbk.",
    ".kbrrkkkkkkkbbk.",
    "..kk.......kggk.",
    "..........kGGk..",
    ".........kGGk...",
    "........kGGk....",
    ".......kGGk.....",
    "......kGGk......",
    ".....kGGk.......",
    "....kggk........",
    "....kkk.........",
    "................",
    "................",
  ],
  ash_crown: [
    "................",
    "..kk...kk...kk..",
    "..kpk..kpk..kpk.",
    "..kggkkggkkggk..",
    "..kggrrgggrrgk..",
    "..kggwwgggwwgk..",
    "..kggggggggggk..",
    "..kGGggggggGGk..",
    "..kGGGGGGGGGGk..",
    "..kkkkkkkkkkkk..",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  void_heart: [
    "................",
    "....kkkkkkkk....",
    "..kkppppppppkk..",
    ".kppddddddddppk.",
    ".kpdrrddddrrdpk.",
    ".kpdrwwwwwwrdpk.",
    ".kpdrwkkkkwrdpk.",
    ".kpdrwwwwwwrdpk.",
    ".kpdrrddddrrdpk.",
    ".kppddddddddppk.",
    "..kkppppppppkk..",
    "....kkkkkkkk....",
    "................",
    "................",
    "................",
    "................",
  ],
  chrono_pendulum: [
    "................",
    "......kkkk......",
    "......kggk......",
    ".......kk.......",
    "....kkkggkkk....",
    "...kggttttggk...",
    "..kggtwwwwtggk..",
    "..kggtwggwtggk..",
    "..kggtwwwwtggk..",
    "...kggttttggk...",
    "....kkkggkkk....",
    "......kggk......",
    ".....kgwwgk.....",
    "......kggk......",
    ".......kk.......",
    "................",
  ],
  // 4 Creative New Weapon Icons
  guillotine: [
    "................",
    "..kkkkkkkkkkkk..",
    "..kmmssssssmmk..",
    "..kmskbbbbksmk..",
    "..kmskwwwwksmk..",
    "..kmskbbbbksmk..",
    "..kmskbbwwksmk..",
    "..kmskbrrrksmk..",
    "..kmskkrrkksmk..",
    "..kmsk.kk.ksmk..",
    "..kmsk....ksmk..",
    "..kmsk....ksmk..",
    "..kmmk....kmmk..",
    ".kmmmmmmmmmmmmk.",
    ".kkkkkkkkkkkkkk.",
    "................",
  ],
  chains: [
    "................",
    ".........kkkk...",
    "........krrwwk..",
    ".......krrkkrrk.",
    "......krrk..krrk",
    ".....krrk..krrk.",
    "....krrkkrrkk...",
    "...krrwwrrk.....",
    "..krrkkrrk......",
    ".krrk..krrk.....",
    ".krrk..krrk.....",
    "..krrkkrrk......",
    "...kwwrrk.......",
    "....kkkk........",
    "................",
    "................",
  ],
  mirror: [
    "................",
    "....kkkkkkkk....",
    "...kbbbbbbbbk...",
    "..kbttttttttbk..",
    "..kbtwwiiiitbk..",
    "..kbtwiiiiitbk..",
    "..kbtiitttitbk..",
    "..kbtiiiwwitbk..",
    "..kbtiiiiwttbk..",
    "..kbttttttttbk..",
    "...kbbbbbbbbk...",
    "....kkggggkk....",
    "......kggk......",
    ".....kggggk.....",
    ".....kkkkkk.....",
    "................",
  ],
  plague: [
    "................",
    "......kkkk......",
    ".....kggggk.....",
    "......kGGk......",
    ".....kttttk.....",
    "....ktwwwwtk....",
    "...ktwttttwtk...",
    "...kttggggttk...",
    "...kttgwwgttk...",
    "...kttggggttk...",
    "...kttttttttk...",
    "....kTTTTTTk....",
    ".....kggggk.....",
    "......kkkk......",
    "................",
    "................",
  ],
  // 4 New Charm Icons
  multishot: [
    "................",
    ".......kk.......",
    "......kwwk......",
    "..kk..kttk..kk..",
    ".kwwk.kttk.kwwk.",
    ".kttk.kggk.kttk.",
    "..kttkkggkkttk..",
    "...kttggggttk...",
    "....kggggggk....",
    ".....kkggkk.....",
    "......kggk......",
    "......kGGk......",
    "......kGGk......",
    ".......kk.......",
    "................",
    "................",
  ],
  execution: [
    "................",
    "......kkkk......",
    "....kkrrrrkk....",
    "...krrkwwkrrk...",
    "..krrk.ww.krrk..",
    "..krk.krrk.krk..",
    ".krrk.rwwr.krrk.",
    ".krrk.rwwr.krrk.",
    "..krk.krrk.krk..",
    "..krrk.ww.krrk..",
    "...krrkwwkrrk...",
    "....kkrrrrkk....",
    "......kkkk......",
    "................",
    "................",
    "................",
  ],
  rift_treads: [
    "................",
    "......kkkkk.....",
    ".....kppppk.....",
    "....kpddddpk....",
    "....kpddddpk....",
    "...kppddddpkk...",
    "..kpppddttttbk..",
    ".kttttppddddbbk.",
    ".kttttbbbbbbbbk.",
    "..kkkkkkkkkkkk..",
    "..tt..tttt..tt..",
    "....tt....tt....",
    "................",
    "................",
    "................",
    "................",
  ],
  gilded_tether: [
    "................",
    "......kkkk......",
    ".....kggggk.....",
    "....kgwwwwgk....",
    ".....kggggk.....",
    "..kk...gg...kk..",
    ".kggk..gg..kggk.",
    ".kgwkggggggkwgk.",
    ".kggk..gg..kggk.",
    "..kk...gg...kk..",
    ".....kggggk.....",
    "....kgwwwwgk....",
    ".....kggggk.....",
    "......kkkk......",
    "................",
    "................",
  ],
  // 6 New Relic Icons
  alchemist_coin: [
    "................",
    "....kkkkkkkk....",
    "..kkggggggggkk..",
    ".kggwwggggggggk.",
    ".kgwggkkkkggggk.",
    ".kgggkttttkgggk.",
    ".kggktwwwwtkggk.",
    ".kgggkttttkgggk.",
    ".kggggkkkkggggk.",
    ".kggggggggGGggk.",
    "..kkGGGGGGGGkk..",
    "....kkkkkkkk....",
    "................",
    "................",
    "................",
    "................",
  ],
  gargoyle_heart: [
    "................",
    "...kkk....kkk...",
    "..kmmmk..kmmmk..",
    ".kmbssmkkmssbmk.",
    ".kmssssmmssssmk.",
    ".kmssstwwtssssk.",
    "..kmssstttssmk..",
    "...kmssssssmk...",
    "....kmssssmk....",
    ".....kmssmk.....",
    "......kmmk......",
    ".......kk.......",
    "................",
    "................",
    "................",
    "................",
  ],
  gravedigger_shovel: [
    "................",
    "..........kkkk..",
    ".........kggggk.",
    ".........kgkkgk.",
    "........kGGkk...",
    ".......kGGk.....",
    "......kGGk......",
    ".....kGGk.......",
    "...kkmmk........",
    "..kmmwwmk.......",
    ".kmssmmmk.......",
    ".kmssssmk.......",
    ".kmmssmk........",
    "..kmmmk.........",
    "...kkk..........",
    "................",
  ],
  mirror_cloak: [
    "................",
    "......kkkk......",
    "....kkbbbbkk....",
    "...kbbiiiibbk...",
    "..kbiiwwwwiibk..",
    "..kbiittttiibk..",
    ".kbbiiwwwwiibbk.",
    ".kbbissssssibbk.",
    ".kbbk.ksskkbbk..",
    "..kk..kssk.kk...",
    "......kssk......",
    ".......kk.......",
    "................",
    "................",
    "................",
    "................",
  ].map((r) => r.padEnd(16, ".").slice(0, 16)),
  bloodied_metronome: [
    "................",
    ".......kk.......",
    "......kggk......",
    ".....kssssk.....",
    "....kssrrssk....",
    "....kssrrssk....",
    "...kssrrrrssk...",
    "...ksrrwwrrsk...",
    "..kssrrwwrrssk..",
    "..kssrrrrrrssk..",
    "..kssssssssssk..",
    "..kGGGGGGGGGGk..",
    "..kkkkkkkkkkkk..",
    "................",
    "................",
    "................",
  ],
  cursed_dice: [
    "................",
    "................",
    "...kkkkkkkkkk...",
    "..kppppppppppk..",
    "..kprrppprrppk..",
    "..kppppppppppk..",
    "..kpppprrppppk..",
    "..kppppppppppk..",
    "..kprrppprrppk..",
    "..kppppppppppk..",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  // --- 4 New Weapons ---
  railgun: [
    "................",
    "...........kk...",
    ".........kkrrk..",
    ".......kksswwrk.",
    ".....kkssrrwwk..",
    "....kssggsskk...",
    "...kssssskk.....",
    "..kGGsskk.......",
    ".kGGGGk.........",
    ".kGGkk..........",
    "..kk............",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  sawblade: [
    "......kk..kk....",
    "....kksskkssk...",
    "...ksswwwwssk...",
    "..ksswksskwssk..",
    ".ksswkrrrrkwssk.",
    "..kswkrwwrkwsk..",
    "..kswkrwwrkwsk..",
    ".ksswkrrrrkwssk.",
    "..ksswksskwssk..",
    "...ksswwwwssk...",
    "....kksskkssk...",
    "......kk..kk....",
    "................",
    "................",
    "................",
    "................",
  ],
  tome: [
    "................",
    "...kkkkkkkkkk...",
    "..kppggggggppk..",
    "..kppkwwwwkppk..",
    "..kppkwrwrkppk..",
    "..kppkwwwwkppk..",
    "..kppkkwwkkppk..",
    "..kppggggggppk..",
    "..kppppppppppk..",
    "..kppggggggppk..",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  totem: [
    ".......kk.......",
    "......kttk......",
    ".....ktwwtk.....",
    "......kttk......",
    ".....kkggkk.....",
    "....kssggssk....",
    ".....kssssk.....",
    ".....ksttsk.....",
    ".....kssssk.....",
    "....kssggssk....",
    "...kssssssssk...",
    "..kGGGGGGGGGGk..",
    "..kkkkkkkkkkkk..",
    "................",
    "................",
    "................",
  ],
  // --- 15 v1.2 Arsenal Expansion Weapon Icons ---
  dice: [
    "................",
    "....kkkkkkkk....",
    "...kbbbbbbbbk...",
    "..kbwwbbbbwwbk..",
    "..kbwwbbbbwwbk..",
    "..kbbbbbbbbbkk..",
    "..kbwwbwwbwwbk..",
    "..kbwwbwwbwwbk..",
    "..kbbbbbbbbbkk..",
    "..kbwwbbbbwwbk..",
    "..kbwwbbbbwwbk..",
    "..kbbbbrrbbbbk..",
    "...kbbggggbbk...",
    "....kkkkkkkk....",
    "................",
    "................",
  ],
  blackhole: [
    "................",
    ".....pp..pp.....",
    "...ppkkkkkkpp...",
    "..pkkppppppkkp..",
    ".pkppkkkkkkppkp.",
    ".pkpkkddddkkpkp.",
    "ppkkdrrrrrrdkkpp",
    "..kkdrkkkkrdikk.",
    "..kkdrkkkkrdikk.",
    "ppkkdrrrrrrdkkpp",
    ".pkpkkddddkkpkp.",
    ".pkppkkkkkkppkp.",
    "..pkkppppppkkp..",
    "...ppkkkkkkpp...",
    ".....pp..pp.....",
    "................",
  ],
  katana: [
    "................",
    ".............kk.",
    "............kwwk",
    "...........kwwk.",
    "..........kwwbk.",
    ".........kwwbk..",
    "........kwwbk...",
    ".......kwwbk....",
    "......kwwbk.....",
    ".....krrbk......",
    "....kggkk.......",
    "...krrgk........",
    "..krrk..........",
    ".kggk...........",
    ".kkk............",
    "................",
  ],
  flamewalker: [
    "................",
    ".......rr.......",
    "......rgg.......",
    ".....rgggk......",
    "....rrgwwk......",
    ".....kssssk.....",
    "....ksssssk.....",
    "....ksssssk.....",
    "...ksssssskk....",
    "..ksssssrrrrk...",
    ".krrrrssssssgk..",
    ".kgggrrrrrrrgk..",
    "..kkkkkkkkkkk...",
    "................",
    "................",
    "................",
  ],
  aegis: [
    "................",
    "...kkkkkkkkkk...",
    "..kggggggggggk..",
    ".kgwwwwsswwwwgk.",
    ".kgwsssssssswgk.",
    ".kgwssgwwgsswgk.",
    ".kgwssgwwgsswgk.",
    "..kgwsssssswgk..",
    "..kgwssggsswgk..",
    "...kgwsssswgk...",
    "....kgwsswgk....",
    ".....kgwwgk.....",
    "......kggk......",
    ".......kk.......",
    "................",
    "................",
  ],
  frostwalker: [
    "................",
    ".......ii.......",
    ".....i.ii.i.....",
    "......iwwi......",
    ".....kssssk.....",
    "....ksssssk.....",
    "....kssiiisk....",
    "...ksssiiiskk...",
    "..ksssssiiiiik..",
    ".kiiiisssssswk..",
    ".kwwiiiiiiiiiwk.",
    "..kkkkkkkkkkk...",
    "................",
    "................",
    "................",
    "................",
  ],
  ossuary_arc: [
    "................",
    "....kkkkkkkk....",
    "...kbbbbbbbbk...",
    "..kbbwwwwwwbbk..",
    ".kbbwwk..kkbbbk.",
    ".kbbwk.....kbbk.",
    ".kbbk.......kk..",
    ".kbbk...........",
    ".kbbk...........",
    ".kbbwk.....kbbk.",
    ".kbbwwk..kkbbbk.",
    "..kbbwwwwwwbbk..",
    "...kbbbrrrbbk...",
    "....kkkkkkkk....",
    "................",
    "................",
  ],
  daggers: [
    "................",
    "..kk........kk..",
    ".kwwk......kwwk.",
    "..kwwk....kwwk..",
    "...kwwk..kwwk...",
    "....krrkkrrk....",
    ".....kggggk.....",
    "......kwwk......",
    ".....kwwwwk.....",
    "....kwwbbwwk....",
    "...kwwk..kwwk...",
    "..krrk....krrk..",
    ".kggk......kggk.",
    "..kk........kk..",
    "................",
    "................",
  ],
  glaive: [
    "................",
    ".....kkkkkk.....",
    "...kkttttttkk...",
    "..ktwwwwwwwwtk..",
    ".ktwwkk..kkwwtk.",
    ".ktwk......kwtk.",
    ".ktk...gg...ktk.",
    ".ktk..gwwg..ktk.",
    ".ktk...gg...ktk.",
    ".ktwk......kwtk.",
    ".ktwwkk..kkwwtk.",
    "..ktwwwwwwwwtk..",
    "...kkttttttkk...",
    ".....kkkkkk.....",
    "................",
    "................",
  ],
  starfall: [
    "................",
    ".......rr.......",
    "......rwwr......",
    ".....rwwwwr.....",
    "....rrgwwgrr....",
    "..rr..gwwg..rr..",
    ".rwwggwwwwggwwr.",
    "..rr..gwwg..rr..",
    "....rrgwwgrr....",
    ".....rwwwwr.....",
    "......rwwr......",
    "....kkrrrrkk....",
    "..kkrrgggggrkk..",
    ".krrrrrrrrrrrrk.",
    "..kkkkkkkkkkkk..",
    "................",
  ],
  epidemic: [
    "................",
    ".....kkkkkk.....",
    "...kkttttttkk...",
    "..ktpppppppptk..",
    ".ktppkkttkkpptk.",
    ".ktpkttwwttkptk.",
    ".ktpktwwwwtkptk.",
    ".ktpkttwwttkptk.",
    ".ktppkkttkkpptk.",
    "..ktpppppppptk..",
    "...kkttttttkk...",
    "....t..kk..t....",
    "..tt........tt..",
    "................",
    "................",
    "................",
  ],
  rocket: [
    "................",
    "...........kk...",
    "..........krrk..",
    ".........krrrrk.",
    "........kssrrrk.",
    ".......ksssskk..",
    "......ksssssk...",
    ".....kssggssk...",
    "....kssssssk....",
    "...krrssssk.....",
    "..krrkssrrk.....",
    ".kggk..krrk.....",
    ".kgg....kk......",
    "..r.............",
    "................",
    "................",
  ],
  gauntlet: [
    "................",
    "....kkkkkkkk....",
    "...kssgssgssk...",
    "..ksswgsswgssk..",
    "..kssssssssssk..",
    "..kssssssssssk..",
    "..kssggggggssk..",
    "..kssgwwwwgssk..",
    "...kssggggssk...",
    "...kssssssssk...",
    "....kssrrssk....",
    "....kssrrssk....",
    "....kkkkkkkk....",
    "................",
    "................",
    "................",
  ],
  turret: [
    "................",
    "......kkkk......",
    ".....kggggk.....",
    "....kgssssgkkkk.",
    "....kgsswwsssssk",
    "....kgssssgkkkk.",
    ".....kggggk.....",
    "......kssk......",
    ".....kssssk.....",
    "....kssggssk....",
    "...kssk..kssk...",
    "..kssk....kssk..",
    "..kkk......kkk..",
    "................",
    "................",
    "................",
  ],
  nanobomb: [
    "................",
    "....ii....ii....",
    "...i..kkkk..i...",
    "..i.kkttttkk.i..",
    "...ktwwiiwwtk...",
    "..ktwiwwwwiwtk..",
    ".iktwwwwwwwwtki.",
    "..ktwiwwwwiwtk..",
    "...ktwwiiwwtk...",
    "..i.kkttttkk.i..",
    "...i..kkkk..i...",
    "....ii....ii....",
    "................",
    "................",
    "................",
    "................",
  ],
  // --- 4 New Charms ---
  proc_tome: [
    "................",
    ".....kkkkkk.....",
    "...kkttttttkk...",
    "..kttkkwwkkttk..",
    ".kttkwwggwwkttk.",
    ".kttkwgwwgwkttk.",
    ".kttkwwggwwkttk.",
    "..kttkkwwkkttk..",
    "...kkttttttkk...",
    ".....kkkkkk.....",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  momentum: [
    "................",
    "........kkkk....",
    "......kkttttk...",
    "....kkttwwwwk...",
    "..kkttttkkkk....",
    ".kttwwwwk.......",
    "..kkkkttkkkk....",
    ".....kttwwwwk...",
    "....kttttkk.....",
    "...kttkk........",
    "....kk..........",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  greed: [
    "................",
    "....kkkkkkkk....",
    "...kggggggggk...",
    "..kggwwwwwwggk..",
    "..kgwwGGGGwwgk..",
    "..kgwGggggGwgk..",
    "..kgwGggggGwgk..",
    "..kgwwGGGGwwgk..",
    "..kggwwwwwwggk..",
    "...kggggggggk...",
    "....kkkkkkkk....",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  overkill: [
    ".......kk.......",
    "......krrk......",
    "....kkrwwrkk....",
    "...krrwggwrrk...",
    "..krrwgwwgwrrk..",
    ".krwwgwwwwgwwrk.",
    "..krrwgwwgwrrk..",
    "...krrwggwrrk...",
    "....kkrwwrkk....",
    "......krrk......",
    ".......kk.......",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  // --- 10 New RoR2 Stackable Relics ---
  wisp_lantern: [
    "......kkkk......",
    ".....kggggk.....",
    "....kssggssk....",
    "...kssrrrrssk...",
    "...ksrrwwrrsk...",
    "...ksrwwwwrsk...",
    "...ksrrggrrsk...",
    "...kssrrrrssk...",
    "....kssggssk....",
    ".....kggggk.....",
    "......kkkk......",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  lute_of_ruin: [
    "...........kk...",
    "..........kggk..",
    ".........kggk...",
    "........kggk....",
    ".....kkkggk.....",
    "....kttggttk....",
    "...kttwwwwttk...",
    "...kttwttwttk...",
    "...kttwwwwttk...",
    "....kttttttk....",
    ".....kkkkkk.....",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  crows_talons: [
    "................",
    "....kk..kk..kk..",
    "...kssk.kssk.kk.",
    "..ksswk.ksswksk.",
    "..ksswk.ksswksk.",
    "...ksswk.ksswkk.",
    "....krrwkkrrwk..",
    ".....krrrrrrk...",
    "......krrrrk....",
    ".......kkkk.....",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  barbed_halo: [
    "......kkkk......",
    "....kkwwwwkk....",
    "...kwwkkkkwwk...",
    "..kwwk....kwwk..",
    ".krrwk....kwrrk.",
    "..kwwk....kwwk..",
    "...kwwkkkkwwk...",
    "....kkwwwwkk....",
    "......kkkk......",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  hunters_glass: [
    "................",
    ".....kkkkkk.....",
    "...kkggggggkk...",
    "..kggkttttkggk..",
    "..kgktwwwwtkggk.",
    "..kgktwrrwtkggk.",
    "..kgktwwwwtkggk.",
    "..kggkttttkggk..",
    "...kkggggggkk...",
    ".....kkkkkk.....",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  atg_bone_pod: [
    "................",
    "...kkkkkkkkkk...",
    "..kssrrkkrrssk..",
    "..ksrwwkkrwwsk..",
    "..kssrrkkrrssk..",
    "..kssssssssssk..",
    "..ksrwwkkrwwsk..",
    "..kssrrkkrrssk..",
    "..kGGGGGGGGGGk..",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  executioners_bell: [
    "......kkkk......",
    ".....kggggk.....",
    "....kssssssk....",
    "...kssrrrrssk...",
    "...kssrrrrssk...",
    "..kssswwwwsssk..",
    "..ksssrwwrsssk..",
    "..kssssssssssk..",
    ".kGGGGGGGGGGGGk.",
    "......kggk......",
    ".......kk.......",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  ember_signet: [
    "................",
    "......kkkk......",
    ".....krrrrk.....",
    "....krrwwrrk....",
    "...kggkrrkggk...",
    "..kggk....kggk..",
    "..kggk....kggk..",
    "...kggkkkkggk...",
    "....kkggggkk....",
    "......kkkk......",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  obsidian_glass: [
    ".......kk.......",
    "......kppk......",
    ".....kpwwpk.....",
    "....kppwwppk....",
    "...kppptwpppk...",
    "..kppptwwtpppk..",
    "...kppptwpppk...",
    "....kppwwppk....",
    ".....kpwwpk.....",
    "......kppk......",
    ".......kk.......",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  gamblers_pact: [
    "................",
    "...kkkkkkkkkk...",
    "..kppggggggppk..",
    "..kpggwwwwggpk..",
    "..kpgwppppwgpk..",
    "..kpgwpwwpwgpk..",
    "..kpgwppppwgpk..",
    "..kpggwwwwggpk..",
    "..kppggggggppk..",
    "...kkkkkkkkkk...",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  mystery: [
    "................",
    ".....kkkkkk.....",
    "....kggggggk....",
    "...kggwwwwggk...",
    "...kgwwkkwwgk...",
    "....kk..kwwgk...",
    ".......kwwgk....",
    "......kwwgk.....",
    "......kggk......",
    ".......kk.......",
    "......kwwk......",
    "......kggk......",
    ".......kk.......",
    "................",
    "................",
    "................",
  ],
};

// XP Gem Sprites (3 tiers)
const GEM_SMALL = [
  "..kk..",
  ".kttk.",
  "ktwwtk",
  "kttttk",
  ".kTTk.",
  "..kk..",
];
const GEM_MED = [
  "...kk...",
  "..kttk..",
  ".ktwwtk.",
  "ktwwwwtk",
  "kttttttk",
  ".kTTTTk.",
  "..kTTk..",
  "...kk...",
];
const GEM_LARGE = [
  "....kk....",
  "...kggk...",
  "..kgwwgk..",
  ".kgtwwtgk.",
  "kgttwwttgk",
  "kgttttttgk",
  ".kgTTTTgk.",
  "..kgTTgk..",
  "...kggk...",
  "....kk....",
];

// ---------------------------------------------------------------------------
// 10 Organic 64x64 Multi-Variant Floor Tiles per Stage (Zero Visible Seams!)
// ---------------------------------------------------------------------------
function buildFloorTileVariant(stageId, variantIdx) {
  const st = GOTHIC_STAGES[stageId] || GOTHIC_STAGES.forest;
  const size = 64;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;

  g.fillStyle = st.floorBg;
  g.fillRect(0, 0, size, size);

  const seedBase = stageId === "crypt" ? 4109 : stageId === "tundra" ? 7321 : 1877;
  const rnd = makeDetRng(seedBase + variantIdx * 313);

  // Subtle organic ground noise kept away from hard vertical/horizontal edges
  for (let i = 0; i < 10; i++) {
    const x = 2 + Math.floor(rnd() * 26) * 2;
    const y = 2 + Math.floor(rnd() * 26) * 2;
    const w = (2 + Math.floor(rnd() * 4)) * 2;
    const h = (1 + Math.floor(rnd() * 3)) * 2;
    g.fillStyle = rnd() < 0.65 ? st.floorAccent : "#111821";
    g.fillRect(x, y, Math.min(w, size - x - 2), Math.min(h, size - y - 2));
  }

  if (stageId === "forest") {
    // Organic moss patches, sparse dead grass blades, tiny pebbles
    const tufts = 1 + (variantIdx % 3);
    for (let i = 0; i < tufts; i++) {
      const x = 6 + Math.floor(rnd() * 22) * 2;
      const y = 6 + Math.floor(rnd() * 22) * 2;
      g.fillStyle = st.floorDetail;
      g.fillRect(x, y + 2, 2, 4);
      g.fillRect(x + 4, y, 2, 6);
      if (rnd() < 0.7) g.fillRect(x + 8, y + 2, 2, 4);
      g.fillStyle = "#121A22";
      g.fillRect(x + 2, y + 6, 6, 2);
    }
    if (variantIdx % 2 === 0) {
      // Damp moss pebble
      const px = 10 + Math.floor(rnd() * 20) * 2;
      const py = 10 + Math.floor(rnd() * 20) * 2;
      g.fillStyle = "#10161D";
      g.fillRect(px, py + 2, 8, 4);
      g.fillStyle = "#263743";
      g.fillRect(px + 2, py, 4, 2);
    }
    if (variantIdx === 3 || variantIdx === 8) {
      // Twisting tiny root tendril
      const rx = 8 + Math.floor(rnd() * 14) * 2;
      const ry = 12 + Math.floor(rnd() * 16) * 2;
      g.fillStyle = "#10161C";
      g.fillRect(rx, ry, 14, 2);
      g.fillRect(rx + 12, ry + 2, 8, 2);
      g.fillStyle = "#24313E";
      g.fillRect(rx + 2, ry - 2, 6, 2);
    }
  } else if (stageId === "crypt") {
    // Broken organic stone patches (no uniform repeating grid!)
    const slabs = 1 + (variantIdx % 2);
    for (let i = 0; i < slabs; i++) {
      const sx = 4 + Math.floor(rnd() * 14) * 2;
      const sy = 4 + Math.floor(rnd() * 14) * 2;
      const sw = 18 + Math.floor(rnd() * 10) * 2;
      const sh = 14 + Math.floor(rnd() * 8) * 2;
      g.fillStyle = "#110E18";
      g.fillRect(sx, sy, Math.min(sw, 56 - sx), Math.min(sh, 56 - sy));
      g.fillStyle = st.floorAccent;
      g.fillRect(sx + 2, sy + 2, Math.min(sw - 4, 52 - sx), Math.min(sh - 4, 52 - sy));
      // Subtle crack
      if (rnd() < 0.65) {
        g.fillStyle = "#110E18";
        g.fillRect(sx + 6, sy + 4, 6, 2);
        g.fillRect(sx + 10, sy + 6, 4, 2);
      }
    }
    if (variantIdx === 2 || variantIdx === 7) {
      // Bone fragment
      const bx = 12 + Math.floor(rnd() * 16) * 2;
      const by = 14 + Math.floor(rnd() * 16) * 2;
      g.fillStyle = "rgba(242, 234, 216, 0.16)";
      g.fillRect(bx, by, 8, 2);
      g.fillRect(bx - 2, by - 2, 2, 2);
      g.fillRect(bx + 8, by + 2, 2, 2);
    }
    if (variantIdx === 5) {
      // Faint etched floor rune
      g.fillStyle = st.floorDetail;
      g.fillRect(24, 24, 12, 2);
      g.fillRect(24, 34, 12, 2);
      g.fillRect(24, 24, 2, 12);
      g.fillRect(34, 24, 2, 12);
      g.fillRect(29, 28, 2, 4);
    }
  } else {
    // Frost Tundra: irregular slate & snowdrifts + hairline ice cracks
    for (let i = 0; i < 4; i++) {
      const sx = 4 + Math.floor(rnd() * 20) * 2;
      const sy = 4 + Math.floor(rnd() * 20) * 2;
      g.fillStyle = "rgba(186, 230, 253, 0.08)";
      g.fillRect(sx, sy, 12, 4);
    }
    if (variantIdx % 2 === 1) {
      let cx = 8 + Math.floor(rnd() * 12) * 2;
      let cy = 12 + Math.floor(rnd() * 16) * 2;
      g.fillStyle = st.floorDetail;
      for (let s = 0; s < 5; s++) {
        g.fillRect(cx, cy, 4, 2);
        cx += 4;
        cy += rnd() < 0.5 ? 2 : -2;
      }
    }
    // Tiny frost glint
    for (let i = 0; i < 3; i++) {
      g.fillStyle = "rgba(216, 243, 255, 0.16)";
      g.fillRect(6 + Math.floor(rnd() * 26) * 2, 6 + Math.floor(rnd() * 26) * 2, 2, 2);
    }
  }
  return c;
}

// ---------------------------------------------------------------------------
// Environmental Landmark Props per Stage (drawn beneath entities, non-colliding)
// ---------------------------------------------------------------------------
function buildStageProps(stageId) {
  const props = [];
  const makeCanvas = (w, h, fn, light = null) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    fn(g, (x, y, rw, rh, col) => { g.fillStyle = col; g.fillRect(x, y, rw, rh); });
    props.push({ canvas: c, w, h, light });
  };

  if (stageId === "forest") {
    // 1. Gnarled dead roots & stump
    makeCanvas(44, 32, (g, px) => {
      px(6, 20, 32, 8, "rgba(6, 9, 14, 0.42)");
      px(14, 8, 16, 16, "#0B1016");
      px(16, 10, 12, 12, "#242E38");
      px(18, 10, 8, 4, "#374654");
      px(8, 18, 8, 4, "#1C252E");
      px(28, 18, 10, 4, "#1C252E");
      px(12, 22, 6, 4, "#1C252E");
      px(24, 22, 8, 4, "#242E38");
      px(18, 14, 4, 4, "#131A22");
    });
    // 2. Cracked mossy flagstones cluster
    makeCanvas(48, 36, (g, px) => {
      px(4, 8, 22, 16, "#0E141C");
      px(6, 10, 18, 12, "#212D3A");
      px(12, 12, 4, 2, "#0E141C");
      px(14, 14, 4, 2, "#0E141C");
      px(24, 14, 20, 16, "#0E141C");
      px(26, 16, 16, 12, "#1C2733");
      px(8, 10, 8, 4, "#27433E"); // moss patch
      px(30, 22, 8, 4, "#27433E");
    });
    // 3. Fallen mossy log
    makeCanvas(52, 24, (g, px) => {
      px(4, 14, 44, 8, "rgba(6, 9, 14, 0.45)");
      px(4, 6, 42, 12, "#0C1118");
      px(6, 8, 38, 8, "#222B35");
      px(8, 8, 34, 2, "#344250");
      px(6, 10, 4, 4, "#151B22");
      px(16, 8, 8, 4, "#264642");
      px(30, 10, 6, 4, "#264642");
    });
    // 4. Pale glowing mushrooms (subtle spectral light!)
    makeCanvas(32, 28, (g, px) => {
      px(4, 18, 24, 6, "rgba(6, 9, 14, 0.4)");
      // Big cap
      px(8, 8, 10, 6, "#090C12");
      px(9, 9, 8, 4, "#5EEAD4");
      px(11, 9, 4, 2, "#E8FFF9");
      px(12, 14, 2, 6, "#C9BFB0");
      // Small cap
      px(19, 13, 7, 5, "#090C12");
      px(20, 14, 5, 3, "#5EEAD4");
      px(22, 18, 2, 4, "#C9BFB0");
    }, { color: "rgba(94, 234, 212, 0.24)", radius: 68 });
    // 5. Weathered stone cairn
    makeCanvas(36, 36, (g, px) => {
      px(6, 24, 24, 8, "rgba(6, 9, 14, 0.45)");
      px(8, 18, 20, 10, "#0B1017");
      px(10, 20, 16, 6, "#283544");
      px(11, 12, 14, 8, "#0B1017");
      px(13, 14, 10, 4, "#354659");
      px(14, 7, 8, 6, "#0B1017");
      px(16, 8, 4, 4, "#4A5A70");
    });
  } else if (stageId === "crypt") {
    // 1. Shattered marble slabs
    makeCanvas(48, 36, (g, px) => {
      px(4, 6, 20, 18, "#0E0B14");
      px(6, 8, 16, 14, "#2B2538");
      px(6, 8, 16, 2, "#3F3752");
      px(26, 14, 18, 16, "#0E0B14");
      px(28, 16, 14, 12, "#252031");
      px(12, 14, 6, 2, "#0E0B14");
      px(32, 20, 6, 2, "#0E0B14");
    });
    // 2. Sunken bone pit
    makeCanvas(44, 34, (g, px) => {
      px(6, 8, 32, 20, "#0C0912");
      px(8, 10, 28, 16, "#14101D");
      px(12, 14, 8, 2, "#C9BFB0");
      px(22, 18, 10, 2, "#F2EAD8");
      px(16, 20, 6, 2, "#9AA7B8");
      // Tiny skull
      px(24, 12, 6, 5, "#F2EAD8");
      px(25, 14, 1, 1, "#0C0912");
      px(28, 14, 1, 1, "#0C0912");
    });
    // 3. Carved arcane floor circle
    makeCanvas(52, 52, (g, px) => {
      g.strokeStyle = "rgba(143, 30, 46, 0.34)";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(26, 26, 22, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = "rgba(180, 140, 210, 0.22)";
      g.beginPath();
      g.arc(26, 26, 14, 0, Math.PI * 2);
      g.stroke();
      px(24, 24, 4, 4, "rgba(224, 62, 79, 0.36)");
    });
    // 4. Broken pillar base
    makeCanvas(38, 36, (g, px) => {
      px(4, 22, 30, 10, "rgba(6, 5, 10, 0.5)");
      px(7, 14, 24, 14, "#0C0A12");
      px(9, 16, 20, 10, "#2C253A");
      px(11, 8, 16, 10, "#0C0A12");
      px(13, 10, 12, 8, "#3B324C");
      px(13, 10, 6, 2, "#514668");
    });
    // 5. Flickering floor candles (dynamic crimson-amber light!)
    makeCanvas(32, 28, (g, px) => {
      px(6, 18, 20, 6, "rgba(6, 5, 10, 0.45)");
      // Candle 1
      px(10, 12, 4, 10, "#090C12");
      px(11, 13, 2, 8, "#F2EAD8");
      px(11, 9, 2, 4, "#E03E4F");
      px(11, 10, 2, 2, "#F5C451");
      // Candle 2
      px(17, 14, 4, 8, "#090C12");
      px(18, 15, 2, 6, "#C9BFB0");
      px(18, 11, 2, 4, "#E03E4F");
      px(18, 12, 2, 2, "#FFF2D6");
    }, { color: "rgba(245, 140, 90, 0.28)", radius: 78, flicker: true });
  } else {
    // Frost Tundra
    // 1. Jagged ice fissure
    makeCanvas(52, 32, (g, px) => {
      px(6, 14, 10, 4, "#0B131E");
      px(14, 12, 14, 4, "#0B131E");
      px(26, 16, 16, 4, "#0B131E");
      px(16, 10, 10, 2, "#4B749C");
      px(28, 14, 12, 2, "#9AE6FF");
    });
    // 2. Frozen ribcage half-buried in snow
    makeCanvas(44, 34, (g, px) => {
      px(6, 20, 32, 8, "rgba(186, 230, 253, 0.14)");
      for (let i = 0; i < 4; i++) {
        px(10 + i * 7, 10, 4, 14, "#0B131E");
        px(11 + i * 7, 11, 2, 11, "#D8E4EE");
        px(11 + i * 7, 11, 2, 3, "#9AE6FF");
      }
      px(10, 22, 26, 3, "#C9BFB0");
    });
    // 3. Dark obsidian outcrop
    makeCanvas(40, 36, (g, px) => {
      px(6, 24, 28, 8, "rgba(6, 10, 18, 0.48)");
      px(12, 8, 16, 20, "#080D15");
      px(14, 10, 12, 16, "#182436");
      px(16, 10, 4, 12, "#2A3E59");
      px(16, 10, 2, 4, "#9AE6FF");
    });
    // 4. Frost-rimmed rune stone (faint cyan glow!)
    makeCanvas(36, 38, (g, px) => {
      px(6, 26, 24, 8, "rgba(6, 10, 18, 0.45)");
      px(11, 6, 14, 24, "#091019");
      px(13, 8, 10, 20, "#20334A");
      px(13, 8, 10, 2, "#9AE6FF");
      px(17, 12, 2, 10, "#5EEAD4");
      px(15, 16, 6, 2, "#5EEAD4");
    }, { color: "rgba(94, 234, 212, 0.22)", radius: 72 });
  }

  return props;
}

// ---------------------------------------------------------------------------
// 56x56 Wave 5 & Wave 8 Mini-Boss Sprites (Asymmetric Menacing Gothic Silhouettes)
// ---------------------------------------------------------------------------
function buildMiniBossSprite(id, frame) {
  const c = document.createElement("canvas");
  c.width = 56;
  c.height = 56;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  const bob = frame === 1 ? 2 : 0;
  const step = frame === 1 ? 2 : -1;
  const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const diag = (x0, y0, x1, y1, thick, col) => {
    g.fillStyle = col;
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      g.fillRect(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), thick, thick);
    }
  };

  if (id === "briar_warden") {
    // BRIAR WARDEN: Hulking gnarled thorn-antlered treant horror with twisted root limbs & pulsing crimson sap cracks
    // Twisted asymmetrical antlers
    diag(21, 14 + bob, 9, 3 + bob, 3, "#1D2822");
    diag(14, 8 + bob, 16, 2 + bob, 2, "#35493E");
    diag(35, 14 + bob, 47, 2 + bob, 3, "#1D2822");
    diag(41, 7 + bob, 39, 1 + bob, 2, "#35493E");
    diag(43, 8 + bob, 50, 10 + bob, 2, "#293A31");
    // Hunched gnarled wooden torso
    for (let r = 0; r < 28; r++) {
      const w = r < 10 ? 12 + r * 0.9 : 21 - (r - 10) * 0.45;
      px(28 - w - 1, 14 + r + bob, w * 2 + 2, 1, "#080C0A");
      px(28 - w, 14 + r + bob, w * 2, 1, r % 4 === 0 ? "#1D2922" : "#283930");
    }
    // Pulsing crimson sap cracks & hollow glowing bark eyes
    diag(23, 24 + bob, 29, 35 + bob, 2, "#E03E4F");
    diag(33, 26 + bob, 28, 34 + bob, 2, "#FF4D6D");
    px(22, 18 + bob, 3, 2, "#5EEAD4");
    px(31, 18 + bob, 3, 2, "#5EEAD4");
    // Heavy twisted root arms & striding root legs
    diag(11, 20 + bob, 5, 38 + step, 5, "#19231E");
    diag(42, 19 + bob, 48, 36 - step, 5, "#19231E");
    px(17, 41 + bob, 7, 12 + step, "#17211C");
    px(32, 41 + bob, 7, 12 - step, "#17211C");
    px(18, 43 + bob, 2, 8, "#384E42");
  } else if (id === "bone_colossus") {
    // BONE COLOSSUS: Towering hunched ossuary juggernaut of fused skulls, jagged bone shoulders & furnace ribcage
    // Huge hunched bone-plate shoulders
    px(9, 13 + bob, 38, 13, "#090B10");
    px(11, 14 + bob, 34, 11, "#C9BFB0");
    px(12, 15 + bob, 10, 4, "#EDE5D5");
    px(34, 15 + bob, 10, 4, "#EDE5D5");
    // Fused skull ornaments on shoulders
    px(11, 10 + bob, 7, 6, "#EDE5D5"); px(12, 12 + bob, 2, 2, "#090B10"); px(15, 12 + bob, 2, 2, "#090B10");
    px(38, 10 + bob, 7, 6, "#EDE5D5"); px(39, 12 + bob, 2, 2, "#090B10"); px(42, 12 + bob, 2, 2, "#090B10");
    // Central sunken executioner skull
    px(22, 6 + bob, 12, 12, "#090B10");
    px(23, 7 + bob, 10, 10, "#F2EAD8");
    px(25, 11 + bob, 2, 2, "#E03E4F"); px(29, 11 + bob, 2, 2, "#E03E4F");
    // Glowing furnace ribcage
    px(16, 25 + bob, 24, 18, "#090B10");
    px(21, 27 + bob, 14, 13, "#8F1E2E");
    px(24, 29 + bob, 8, 9, "#FF5A36");
    px(26, 31 + bob, 4, 5, "#F5C451");
    for (let r = 0; r < 4; r++) {
      px(17, 26 + r * 4 + bob, 7, 2, "#EDE5D5");
      px(32, 26 + r * 4 + bob, 7, 2, "#EDE5D5");
    }
    // Heavy ossuary legs
    px(17, 43 + bob, 8, 11 + step, "#B8AE9E");
    px(31, 43 + bob, 8, 11 - step, "#B8AE9E");
  } else if (id === "rime_stalker") {
    // RIME STALKER: Predatory 4-legged frost dire-wolf beast with crystalline ice spikes down spine & glowing cyan jaws
    // Arching muscular wolf body
    px(9, 23 + bob, 32, 14, "#080E18");
    px(10, 24 + bob, 30, 12, "#1E3650");
    px(12, 25 + bob, 26, 5, "#33587D");
    // Jagged crystalline ice spikes along spine
    diag(13, 23 + bob, 9, 15 + bob, 2, "#9AE6FF");
    diag(21, 22 + bob, 17, 13 + bob, 3, "#38BDF8");
    diag(29, 22 + bob, 26, 12 + bob, 3, "#9AE6FF");
    diag(28, 16 + bob, 27, 13 + bob, 1, "#FFFFFF");
    // Predatory snarling wolf head lunging right
    px(33, 16 + bob, 17, 14, "#080E18");
    px(34, 17 + bob, 15, 11, "#2A4B6E");
    px(35, 11 + bob, 4, 7, "#9AE6FF"); // ears
    px(41, 11 + bob, 4, 7, "#9AE6FF");
    px(43, 20 + bob, 3, 2, "#E03E4F"); // crimson eyes
    px(44, 20 + bob, 1, 1, "#FFF2D6");
    // Open glowing cyan frost jaws & fangs
    px(42, 25 + bob, 9, 5, "#09131F");
    px(43, 26 + bob, 7, 3, "#5EEAD4");
    px(45, 25 + bob, 2, 2, "#FFFFFF"); px(49, 25 + bob, 1, 2, "#FFFFFF");
    // Whipping frost tail & 4 striding clawed legs
    diag(9, 26 + bob, 2, 18 - bob, 3, "#38BDF8");
    px(11, 36 + bob, 5, 15 + step, "#172A40");
    px(19, 36 + bob, 5, 14 - step, "#233F5E");
    px(30, 36 + bob, 5, 14 - step, "#172A40");
    px(36, 36 + bob, 5, 15 + step, "#2A4B6E");
  } else if (id === "blood_inquisitor") {
    // BLOOD INQUISITOR: Tall gaunt crimson-veiled executioner-bishop crowned with an iron thorn-halo
    // Iron thorn-halo behind head
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      px(28 + Math.cos(ang) * 12, 14 + Math.sin(ang) * 12 + bob, 2, 2, a % 2 === 0 ? "#E03E4F" : "#9AA7B8");
    }
    // Tall mitered veil & gaunt silhouette
    for (let row = 0; row < 38; row++) {
      const y = 14 + row + bob;
      const hw = row < 12 ? 6 + row * 0.65 : 13 + (row - 12) * 0.25;
      px(28 - hw - 1, y, hw * 2 + 2, 1, "#09060A");
      px(28 - hw, y, hw * 2, 1, "#42101D");
      px(28 - hw + 2, y, 2, 1, "#6E1A30");
    }
    // Tall crimson bishop miter
    px(23, 5 + bob, 10, 12, "#09060A");
    px(24, 6 + bob, 8, 10, "#8C1D35");
    px(27, 4 + bob, 2, 12, "#F5C451");
    // Veiled shadow face with glowing scarlet eyes
    px(23, 15 + bob, 10, 7, "#09060A");
    px(25, 17 + bob, 2, 2, "#FF4D6D");
    px(29, 17 + bob, 2, 2, "#FF4D6D");
    // Gold inquisitor cross emblem down vestments
    px(27, 25 + bob, 2, 20, "#F5C451");
    px(22, 30 + bob, 12, 2, "#F5C451");
  } else if (id === "cinder_archon") {
    // CINDER ARCHON: Levitating charred skeletal pyromancer in magma-veined armor with animated ember crown
    // Roaring ember crown flames
    px(20, 4 + bob, 16, 10, "#E03E4F");
    px(22, 2 + (frame ? 0 : 2), 12, 9, "#FF7A3D");
    px(25, 1 + bob, 6, 7, "#F5C451");
    px(27, 3 + bob, 2, 4, "#FFFFFF");
    // Levitating tapered magma-veined torso
    for (let r = 0; r < 34; r++) {
      const y = 14 + r + bob;
      const hw = r < 14 ? 8 + r * 0.7 : Math.max(2, 18 - (r - 14) * 0.75);
      px(28 - hw - 1, y, hw * 2 + 2, 1, "#0B070C");
      px(28 - hw, y, hw * 2, 1, "#241620");
    }
    // Glowing magma fissures across chest armor
    diag(20, 24 + bob, 28, 34 + bob, 2, "#FF5A36");
    diag(36, 24 + bob, 28, 34 + bob, 2, "#F5C451");
    px(26, 30 + bob, 4, 6, "#FFF7D6");
    // Charred skeletal head & blazing gold eyes
    px(23, 13 + bob, 10, 10, "#120B10");
    px(24, 14 + bob, 8, 8, "#3D262D");
    px(25, 17 + bob, 2, 2, "#F5C451"); px(29, 17 + bob, 2, 2, "#F5C451");
    px(25, 17 + bob, 1, 1, "#FFFFFF"); px(30, 17 + bob, 1, 1, "#FFFFFF");
  } else {
    // GLACIAL JUGGERNAUT: Imposing asymmetrical permafrost titan with towering ice-crystal pauldrons & glowing cyan heart
    // Massive asymmetrical crystal shoulder spires
    diag(14, 16 + bob, 5, 4 + bob, 6, "#38BDF8");
    diag(13, 15 + bob, 6, 5 + bob, 3, "#9AE6FF");
    diag(40, 15 + bob, 49, 2 + bob, 7, "#38BDF8");
    diag(41, 14 + bob, 48, 3 + bob, 3, "#E0F7FF");
    // Hulking glacier torso
    for (let r = 0; r < 30; r++) {
      const hw = r < 14 ? 15 + r * 0.45 : 21 - (r - 14) * 0.55;
      px(28 - hw - 1, 14 + r + bob, hw * 2 + 2, 1, "#07101B");
      px(28 - hw, 14 + r + bob, hw * 2, 1, r % 5 === 0 ? "#244363" : "#182F47");
    }
    // Cracked glacier chest exposing glowing cyan core heart
    px(22, 23 + bob, 12, 12, "#07101B");
    px(23, 24 + bob, 10, 10, "#0EA5E9");
    px(25, 26 + bob, 6, 6, "#9AE6FF");
    px(26, 27 + bob, 4, 4, "#FFFFFF");
    // Frosted crown brow & intense ice-blue visor eyes
    px(21, 11 + bob, 14, 10, "#07101B");
    px(22, 12 + bob, 12, 8, "#2B5178");
    px(24, 15 + bob, 3, 2, "#5EEAD4"); px(29, 15 + bob, 3, 2, "#5EEAD4");
    // Pillar frost legs
    px(15, 43 + bob, 9, 11 + step, "#162A40");
    px(32, 43 + bob, 9, 11 - step, "#162A40");
  }
  return c;
}

// Revamped 32x28 Chunky Ornate Pixel-Art Gothic Dungeon Coffers (Closed + Open-Lid)
function buildChestSprite(tier, opened) {
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 28;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };

  const isMythic = tier === "mythic";
  const isGilded = tier === "gilded";
  const woodDark = isMythic ? "#210B14" : isGilded ? "#281C32" : "#241914";
  const woodMid  = isMythic ? "#4A1324" : isGilded ? "#40264F" : "#442D21";
  const woodHi   = isMythic ? "#731E38" : isGilded ? "#5D3873" : "#614130";
  const metalDk  = isMythic ? "#8C5B12" : isGilded ? "#9A6D1C" : "#3E4A5C";
  const metal    = isMythic ? "#F5C451" : isGilded ? "#F5C451" : "#8D9CAF";
  const metalHi  = isMythic ? "#FFF3C4" : isGilded ? "#FFF2BE" : "#D6E0EC";
  const glow     = isMythic ? "#FF3355" : isGilded ? "#C056FF" : "#F5C451";
  const glowCore = isMythic ? "#FFF0C2" : isGilded ? "#F0D6FF" : "#FFF8DC";

  // Heavy dark ground shadow
  px(2, 23, 28, 4, "rgba(5, 8, 13, 0.58)");
  px(4, 22, 24, 2, "rgba(5, 8, 13, 0.38)");

  // Lower dungeon coffer body
  px(3, 13, 26, 12, "#090C12");
  px(4, 14, 24, 10, woodDark);
  // Horizontal oak planks / crimson velvet paneling
  px(5, 15, 22, 2, woodMid);
  px(5, 18, 22, 2, woodMid);
  px(5, 21, 22, 2, woodDark);
  // Riveted vertical iron/gold straps
  px(4, 14, 3, 10, metalDk); px(5, 14, 1, 10, metal);
  px(25, 14, 3, 10, metalDk); px(26, 14, 1, 10, metal);
  px(10, 14, 2, 10, metalDk); px(20, 14, 2, 10, metalDk);
  // Bottom reinforced rim + corner studs
  px(4, 22, 24, 2, metalDk);
  px(4, 22, 24, 1, metal);
  px(5, 16, 1, 1, metalHi); px(26, 16, 1, 1, metalHi);
  px(5, 20, 1, 1, metalHi); px(26, 20, 1, 1, metalHi);

  // Sovereign Boss Vault horned obsidian side ornaments
  if (isMythic) {
    px(1, 9, 3, 6, "#090C12"); px(2, 10, 2, 4, "#E03E4F");
    px(28, 9, 3, 6, "#090C12"); px(28, 10, 2, 4, "#E03E4F");
    px(2, 7, 2, 3, "#F5C451"); px(28, 7, 2, 3, "#F5C451");
  }

  if (opened) {
    // Dramatic swung-open vaulted lid + blazing glowing treasure interior!
    px(3, 2, 26, 8, "#090C12");
    px(4, 3, 24, 6, woodMid);
    px(5, 3, 22, 2, woodHi);
    px(4, 3, 24, 1, metal);
    px(4, 3, 3, 6, metal); px(25, 3, 3, 6, metal);
    px(10, 3, 2, 6, metalDk); px(20, 3, 2, 6, metalDk);
    // Blazing glowing interior cavity
    px(4, 9, 24, 6, "#090C12");
    px(5, 10, 22, 4, glow);
    px(7, 10, 18, 3, glowCore);
    px(11, 11, 10, 2, "#FFFFFF");
    // Open brass clasp hanging down
    px(13, 14, 6, 4, "#090C12");
    px(14, 15, 4, 2, metal);
  } else {
    // Arched vaulted closed lid
    px(4, 5, 24, 9, "#090C12");
    px(3, 7, 26, 7, "#090C12");
    px(5, 6, 22, 7, woodMid);
    px(6, 6, 20, 2, woodHi);
    px(4, 8, 24, 5, woodDark);
    px(5, 9, 22, 2, woodMid);
    // Arched metal bands across lid
    px(4, 7, 3, 6, metalDk); px(5, 7, 1, 6, metal);
    px(25, 7, 3, 6, metalDk); px(26, 7, 1, 6, metal);
    px(10, 6, 2, 7, metal); px(20, 6, 2, 7, metal);
    px(6, 6, 20, 1, metalHi);
    // Faint warm magic light leaking from the lid seam!
    px(5, 13, 22, 1, glow);
    px(9, 13, 14, 1, glowCore);
    // Prominent keyhole lockplate + glowing crystal clasp
    px(12, 10, 8, 8, "#090C12");
    px(13, 11, 6, 6, metalDk);
    px(14, 11, 4, 5, metal);
    px(14, 11, 4, 1, metalHi);
    px(15, 12, 2, 3, glow);
    px(15, 13, 2, 1, glowCore);
  }
  return c;
}

function buildRavenSprite(evolved, frame) {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 16;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const body = evolved ? "#2A121D" : "#151C28";
  const wing = evolved ? "#E03E4F" : "#384B63";
  const eye = evolved ? "#F5C451" : "#5EEAD4";
  // Body & beak (facing right)
  px(5, 6, 7, 5, "#090C12");
  px(6, 7, 5, 3, body);
  px(12, 7, 3, 2, "#F2EAD8");
  px(10, 7, 1, 1, eye);
  // Flapping wings
  if (frame === 0) {
    px(3, 2, 6, 5, "#090C12");
    px(4, 3, 4, 3, wing);
  } else {
    px(3, 9, 6, 5, "#090C12");
    px(4, 10, 4, 3, wing);
  }
  // Tail
  px(2, 7, 3, 3, body);
  return c;
}

// Handcrafted Animated Pixel-Art Hollow Peddler & Reliquary Wagon Diorama (360x156 @ 2x integer pixel scale)
export function drawPeddlerBanner(canvas, elapsedSec = 0) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.imageSmoothingEnabled = false;

  const S = 2; // crisp 2x integer pixel scale (logical 180 x 78)
  const lw = Math.floor(W / S);
  const lh = Math.floor(H / S);
  const p = (x, y, w, h, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(x) * S, Math.round(y) * S, Math.round(w) * S, Math.round(h) * S);
  };

  // 1. Transparent background so pixel diorama floats seamlessly inside the Hollow Market scrim
  ctx.clearRect(0, 0, W, H);
  // Distant misty spire silhouettes (very low contrast so foreground pops)
  p(14, 24, 10, 40, "#0E131F");
  p(16, 16, 6, 8, "#0E131F");
  p(18, 10, 2, 6, "#0E131F");
  p(146, 20, 14, 44, "#0E131F");
  p(150, 12, 6, 8, "#0E131F");
  p(152, 7, 2, 5, "#0E131F");
  // Pale crescent moon (upper-left sky)
  p(12, 9, 4, 6, "#C9D4E3");
  p(14, 10, 3, 4, "#080B12");
  p(11, 11, 1, 2, "#E8DFCE");

  // 2. Warm flickering layered lantern light pools (drawn before foreground silhouettes)
  const flickerA = 0.88 + Math.sin(elapsedSec * 8.4) * 0.08 + Math.sin(elapsedSec * 17.7) * 0.04;
  const flickerB = 0.90 + Math.sin(elapsedSec * 6.8 + 1.4) * 0.07 + Math.sin(elapsedSec * 14.2) * 0.03;
  const sway = Math.round(Math.sin(elapsedSec * 2.1) * 1.4);

  const l1x = (111 + sway) * S;
  const l1y = 38 * S;
  const g1 = ctx.createRadialGradient(l1x, l1y, 4, l1x, l1y, 128 * flickerA);
  g1.addColorStop(0, "rgba(245, 196, 81, 0.34)");
  g1.addColorStop(0.42, "rgba(224, 96, 62, 0.12)");
  g1.addColorStop(1, "rgba(8, 11, 18, 0)");
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const l2x = 124 * S;
  const l2y = 53 * S;
  const g2 = ctx.createRadialGradient(l2x, l2y, 2, l2x, l2y, 74 * flickerB);
  g2.addColorStop(0, "rgba(255, 214, 120, 0.28)");
  g2.addColorStop(0.55, "rgba(94, 234, 212, 0.06)");
  g2.addColorStop(1, "rgba(8, 11, 18, 0)");
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // 3. Cobblestone sanctuary floor + warm reflected highlights
  const gY = 64;
  p(0, gY, lw, lh - gY, "#0F1420");
  p(0, gY, lw, 1, "#1D2638");
  const stones = [
    [10, 66, 12, 3, "#151D2C"], [26, 68, 14, 3, "#141B29"], [44, 66, 16, 3, "#192233"],
    [64, 69, 13, 3, "#151D2C"], [82, 66, 15, 3, "#1C2434"], [101, 68, 18, 3, "#262834"],
    [122, 66, 16, 3, "#2A2B36"], [142, 69, 14, 3, "#182030"], [160, 66, 12, 3, "#141B29"],
    [32, 72, 18, 3, "#131926"], [74, 73, 20, 3, "#171E2C"], [108, 72, 22, 3, "#21222E"],
  ];
  for (let i = 0; i < stones.length; i++) {
    const [sx, sy, sw, sh, sc] = stones[i];
    p(sx, sy, sw, sh, sc);
  }
  // Warm amber cobble reflections under lanterns
  p(103, 65, 16, 1, "rgba(245, 196, 81, 0.28)");
  p(116, 67, 14, 1, "rgba(245, 196, 81, 0.22)");

  // Ground drop shadow under wagon & Peddler
  p(22, gY, 88, 3, "#06080E");
  p(122, gY, 34, 3, "#06080E");

  // 4. Reliquary Caravan / Wagon (x: 20..108)
  // Iron stovepipe chimney on rear roof
  p(30, 14, 6, 14, "#07090F");
  p(31, 15, 4, 12, "#2B3444");
  p(32, 15, 1, 12, "#475569");
  p(29, 13, 8, 2, "#07090F");
  p(30, 14, 6, 1, "#52627A");

  // Chimney smoke / rising ember puffs
  for (let i = 0; i < 6; i++) {
    const prog = ((elapsedSec * 0.55 + i * 0.17) % 1);
    const sx = 32 + Math.sin(prog * 5 + i) * 3 + prog * 6;
    const sy = 12 - prog * 11;
    const alpha = Math.sin(prog * Math.PI) * 0.42;
    ctx.fillStyle = i % 2 === 0 ? `rgba(170, 182, 202, ${alpha.toFixed(3)})` : `rgba(245, 196, 81, ${(alpha * 0.9).toFixed(3)})`;
    ctx.fillRect(Math.round(sx) * S, Math.round(sy) * S, (prog > 0.5 ? 2 : 1) * S, (prog > 0.5 ? 2 : 1) * S);
  }

  // Wagon outer silhouette & dark timber hull
  p(22, 27, 84, 32, "#07090F");
  p(24, 29, 80, 28, "#1A1622");
  // Plank grooves & brass studs
  p(24, 48, 80, 9, "#251E2E");
  p(24, 48, 80, 1, "#44364F");
  p(24, 52, 80, 1, "#14101A");
  p(24, 55, 80, 1, "#14101A");
  for (let bx = 28; bx <= 100; bx += 14) {
    p(bx, 50, 1, 1, "#C99A3B");
    p(bx, 54, 1, 1, "#C99A3B");
  }

  // Open glowing interior shelf window inside the wagon
  p(30, 34, 68, 13, "#0B0D15");
  p(31, 41, 66, 1, "#35293D"); // wooden mid shelf
  // Glowing wares on shelves: teal vials, gold chalice, crimson candles, bone skulls
  // Top shelf
  p(35, 36, 3, 5, "#5EEAD4"); p(36, 35, 1, 1, "#D8FFF8"); // elixir vial 1
  p(40, 37, 2, 4, "#38BDF8"); // elixir vial 2
  p(49, 36, 4, 5, "#E8DFCE"); p(50, 38, 1, 1, "#0B0D15"); p(52, 38, 1, 1, "#0B0D15"); // miniature skull
  p(61, 36, 5, 3, "#F5C451"); p(63, 39, 1, 2, "#C99A3B"); p(62, 40, 3, 1, "#F5C451"); // golden chalice
  p(74, 37, 2, 4, "#F2EAD8"); p(74, 35, 2, 2, "#F5C451"); // flickering candle
  p(82, 36, 4, 5, "#A855F7"); p(83, 37, 2, 2, "#E9D5FF"); // cursed relic orb
  p(91, 37, 3, 4, "#E03E4F"); // crimson phial
  // Bottom counter shelf
  p(34, 43, 8, 4, "#3F2F28"); p(37, 44, 2, 1, "#F5C451"); // mini coffer
  p(48, 43, 3, 4, "#E03E4F"); p(52, 44, 3, 3, "#5EEAD4"); // jars
  p(64, 43, 10, 4, "#2B2235"); p(66, 42, 6, 1, "#F5C451"); // grimoire stack
  p(84, 43, 5, 4, "#E8DFCE"); p(85, 44, 1, 1, "#E03E4F"); p(87, 44, 1, 1, "#E03E4F"); // crimson-eyed skull

  // Vertical timber posts flanking the bay
  p(26, 32, 4, 25, "#3A2C2A");
  p(27, 32, 1, 25, "#59433E");
  p(98, 32, 4, 25, "#3A2C2A");
  p(99, 32, 1, 25, "#59433E");

  // Arched gothic roof & crimson-burgundy tattered awning with scalloped drape
  p(20, 21, 88, 11, "#07090F");
  p(24, 19, 80, 4, "#07090F");
  p(25, 20, 78, 3, "#2B2236");
  p(22, 22, 84, 9, "#5E1624");
  p(23, 23, 82, 3, "#8C2034");
  // Gold awning stripe & scalloped tassels
  for (let ax = 22; ax <= 98; ax += 10) {
    p(ax, 23, 5, 7, "#7A1B2C");
    p(ax + 1, 23, 3, 2, "#B82B42");
    p(ax, 31, 6, 3, "#07090F");
    p(ax + 1, 31, 4, 2, (ax / 10) % 2 === 0 ? "#E03E4F" : "#8F2032");
    p(ax + 2, 33, 2, 1, "#D4A43C");
  }
  p(22, 29, 84, 1, "#C99A3B"); // gold trim band

  // Dangling charm trinkets under awning
  p(55, 33, 1, 4, "#94A3B8"); p(54, 37, 3, 2, "#F5C451");
  p(79, 33, 1, 5, "#94A3B8"); p(78, 38, 3, 2, "#5EEAD4");

  // Spoked iron-rimmed wagon wheels
  for (const wx of [35, 92]) {
    p(wx - 7, gY - 12, 14, 14, "#07090F");
    p(wx - 6, gY - 11, 12, 12, "#2E3748");
    p(wx - 4, gY - 9, 8, 8, "#0A0E16");
    // Cross spokes + brass hub
    p(wx - 1, gY - 10, 2, 10, "#4B5970");
    p(wx - 5, gY - 6, 10, 2, "#4B5970");
    p(wx - 1, gY - 6, 2, 2, "#F5C451");
  }

  // Wrought-iron lantern crook & swaying brass lantern #1 (front corner of wagon)
  p(104, 26, 8, 2, "#07090F");
  p(105, 27, 7, 1, "#52627A");
  p(111, 27, 1, 3, "#52627A");
  const lx = 111 + sway;
  p(lx, 30, 1, 4, "#B8892D"); // chain
  p(lx - 3, 34, 7, 9, "#07090F");
  p(lx - 2, 34, 5, 1, "#C99A3B");
  p(lx - 2, 42, 5, 1, "#C99A3B");
  p(lx - 2, 35, 5, 7, "#F5C451");
  p(lx - 1, 36, 3, 4, "#FFF9E2");

  // 5. Timber Counter Crate + Brass Scale & Counter Lantern #2 (between wagon & Peddler)
  p(114, 53, 19, 12, "#07090F");
  p(115, 54, 17, 10, "#2A2029");
  p(115, 54, 17, 2, "#4A3844");
  p(115, 58, 17, 1, "#19131A");
  // Counter Lantern #2
  p(122, 48, 5, 6, "#07090F");
  p(123, 49, 3, 4, "#F5C451");
  p(124, 50, 1, 2, "#FFFFFF");
  // Tiny brass scale on counter
  p(118, 49, 1, 5, "#C99A3B");
  p(116, 49, 5, 1, "#F5C451");
  p(116, 51, 2, 1, "#D4A43C");
  p(119, 51, 2, 1, "#D4A43C");

  // 6. Hunched Hooded Hollow Peddler (x: 130..158)
  const bob = Math.round(Math.sin(elapsedSec * 2.2) * 1);
  const blink = (elapsedSec % 4.6) > 4.45;
  const px0 = 139;
  // Flowing tattered cloak & shoulder mantle
  p(px0 - 11, 38 + bob, 22, 27 - bob, "#07090F");
  p(px0 - 9, 40 + bob, 18, 24 - bob, "#171F2E");
  p(px0 - 8, 40 + bob, 6, 22 - bob, "#232F44"); // lantern-lit left fold
  p(px0 - 10, 42 + bob, 20, 7, "#28344B"); // shoulder mantle
  p(px0 - 10, 48 + bob, 20, 1, "#6E1928"); // crimson mantle trim
  p(px0 - 7, 63, 14, 2, "#0F1521"); // tattered hem

  // Deep pointed gothic cowl / hood
  p(px0 - 10, 29 + bob, 19, 13, "#07090F");
  p(px0 - 7, 26 + bob, 13, 5, "#07090F");
  p(px0 - 5, 24 + bob, 8, 3, "#07090F");
  p(px0 - 8, 30 + bob, 15, 10, "#1E293B");
  p(px0 - 6, 27 + bob, 11, 4, "#2B3A52");
  p(px0 - 4, 25 + bob, 6, 2, "#394B66");
  // Dark shadowed face alcove inside hood
  p(px0 - 7, 33 + bob, 10, 7, "#07090F");
  // Pale glowing merchant eyes peering toward the counter
  if (!blink) {
    p(px0 - 6, 35 + bob, 2, 2, "#F5C451");
    p(px0 - 6, 35 + bob, 1, 1, "#FFF9E2");
    p(px0 - 2, 35 + bob, 2, 2, "#F5C451");
    p(px0 - 2, 35 + bob, 1, 1, "#FFF9E2");
  }
  // Pale bony hands resting forward on the counter edge
  p(px0 - 12, 51 + bob, 4, 3, "#07090F");
  p(px0 - 11, 52 + bob, 3, 2, "#D9CEBC");
  p(px0 - 8, 52 + bob, 3, 2, "#C2B6A4");

  // Bone-tipped walking staff leaning beside Peddler with glowing teal finial
  p(px0 + 11, 28, 3, 37, "#07090F");
  p(px0 + 12, 29, 1, 35, "#D9CEBC");
  p(px0 + 10, 24, 5, 5, "#07090F");
  p(px0 + 11, 25, 3, 3, "#5EEAD4");
  p(px0 + 12, 25, 1, 1, "#FFFFFF");
  p(px0 + 13, 31, 2, 5, "#B82B42"); // crimson cloth strip

  // 7. Drifting embers & subtle lantern motes
  for (let i = 0; i < 18; i++) {
    const mx = ((i * 23 + elapsedSec * (5 + (i % 4) * 2.5)) % (lw + 8)) - 4;
    const my = lh - ((i * 17 + elapsedSec * (6 + (i % 3) * 2)) % (lh + 6));
    ctx.fillStyle = i % 3 === 0 ? "rgba(245, 196, 81, 0.58)" : "rgba(242, 234, 216, 0.25)";
    ctx.fillRect(Math.round(mx) * S, Math.round(my) * S, S, S);
  }

  // 8. Smooth feathered edge dissolution is handled via CSS radial mask on .market-diorama
}

// ---------------------------------------------------------------------------
// Bake Entire Sprite Atlas Once on Startup
// ---------------------------------------------------------------------------
let cachedAtlas = null;

export function getSpriteAtlas() {
  if (cachedAtlas) return cachedAtlas;

  const player = buildWitchHunterSprite("p1");
  player.previewUrl = player.idleFrames[0].toDataURL();
  const playerP2 = buildWitchHunterSprite("p2");
  playerP2.previewUrl = playerP2.idleFrames[0].toDataURL();
  const hunters = {
    lanternward: player,
    plague_doctor: buildHunterClassSprite("plague_doctor"),
    blood_knight: buildHunterClassSprite("blood_knight"),
    astral_arcanist: buildHunterClassSprite("astral_arcanist"),
  };

  // 4 New Tactical Enemy 16x16 2-Frame Sprites (Marksman, Hex Warden, Cinder Lobber, Volatile Rusher)
  const MARKSMAN_F0 = [
    ".....kkkk.......",
    "....kddddk......",
    "...kddssddk.....",
    "...kdrrkddk.....",
    "....kddddk......",
    "...kkdssdkkkk...",
    "..kddssddmmmmmkk",
    "..kddbbddmkkkkrr",
    "..kddssddk......",
    "...kddddk.......",
    "...kdssdk.......",
    "...kddddk.......",
    "...kd..dk.......",
    "..kk....kk......",
    "................",
    "................",
  ];
  const MARKSMAN_F1 = [
    "................",
    ".....kkkk.......",
    "....kddddk......",
    "...kddssddk.....",
    "...kdrrkddk.....",
    "....kddddk......",
    "...kkdssdkkkk...",
    "..kddssddmmmmmkk",
    "..kddbbddmkkkkwr",
    "..kddssddk......",
    "...kddddk.......",
    "...kdssdk.......",
    "....kd.dk.......",
    "...kk..kk.......",
    "................",
    "................",
  ];
  const WARDEN_F0 = [
    "......kk....kk..",
    ".....kppk..kgrk.",
    "....kppppk.krwk.",
    "....kpkkpk.kgrk.",
    "....kprrpk..kgk.",
    ".....kppk...kgk.",
    "...kkppppkk.kgk.",
    "..kppddddppkkgk.",
    "..kppdggdppkkgk.",
    "..kppddddppk.kk.",
    "...kppppppk.....",
    "...kppddppk.....",
    "...kpddddpk.....",
    "...kdk..kdk.....",
    "................",
    "................",
  ];
  const WARDEN_F1 = [
    "............kk..",
    "......kk...krwk.",
    ".....kppk..kgrk.",
    "....kppppk..kgk.",
    "....kpkkpk..kgk.",
    "....kprrpk..kgk.",
    ".....kppk...kgk.",
    "...kkppppkk.kgk.",
    "..kppddddppkkgk.",
    "..kppdggdppk.kk.",
    "..kppddddppk....",
    "...kppppppk.....",
    "...kppddppk.....",
    "....kdk.kdk.....",
    "................",
    "................",
  ];
  const LOBBER_F0 = [
    "..........kk....",
    ".........kgrk...",
    "....kkkk.krwk...",
    "...kssssk.kk....",
    "..kssrrsskk.....",
    ".kGgkssssdk.....",
    ".kgrkssdddk.....",
    ".kGgkssggdk.....",
    "..kk.kddddk.....",
    ".....kssssk.....",
    "....kss..ssk....",
    "....kdd..ddk....",
    "...kk......kk...",
    "................",
    "................",
    "................",
  ];
  const LOBBER_F1 = [
    "................",
    "..........kk....",
    ".........krwk...",
    "....kkkk.kgrk...",
    "...kssssk.kk....",
    "..kssrrsskk.....",
    ".kgrkssssdk.....",
    ".kGgkssdddk.....",
    ".kgrkssggdk.....",
    "..kk.kddddk.....",
    ".....kssssk.....",
    ".....ks..sk.....",
    "....kk....kk....",
    "................",
    "................",
    "................",
  ];
  const RUSHER_F0 = [
    ".....kkkk.......",
    "....kddddk......",
    "...kddggddk.....",
    "...kdrwwrdk.....",
    "....kddddk......",
    "..kkddrrddkk....",
    ".kdddgwwgdddk...",
    ".kdddrggrdddk...",
    "..kkddrrddkk....",
    "....kddddk......",
    "...kdd..ddk.....",
    "..kdk....kdk....",
    "..kk......kk....",
    "................",
    "................",
    "................",
  ];
  const RUSHER_F1 = [
    "................",
    ".....kkkk.......",
    "....kddddk......",
    "...kddrrddk.....",
    "...kdgwwgdk.....",
    "....kddddk......",
    "..kkddggddkk....",
    ".kdddrwwrdddk...",
    ".kdddgrrgdddk...",
    "..kkddggddkk....",
    "....kddddk......",
    "....kd..dk......",
    "...kk....kk.....",
    "................",
    "................",
    "................",
  ];

  const enemies = {
    bat: makeAnimatedPair(BAT_F0, BAT_F1, P),
    zombie: makeAnimatedPair(ZOMBIE_F0, ZOMBIE_F1, P),
    skeleton: makeAnimatedPair(SKELETON_F0, SKELETON_F1, P),
    wolf: makeAnimatedPair(WOLF_F0, WOLF_F1, P),
    golem: makeAnimatedPair(GOLEM_F0, GOLEM_F1, P),
    ghost: makeAnimatedPair(GHOST_F0, GHOST_F1, P),
    mage: makeAnimatedPair(MAGE_F0, MAGE_F1, P),
    slime: makeAnimatedPair(SLIME_F0, SLIME_F1, P),
    slimeling: makeAnimatedPair(SLIMELING_F0, SLIMELING_F1, P),
    bomber: makeAnimatedPair(BOMBER_F0, BOMBER_F1, P),
    illusionist: makeAnimatedPair(ILLUSIONIST_F0, ILLUSIONIST_F1, P),
    marksman: makeAnimatedPair(MARKSMAN_F0, MARKSMAN_F1, P),
    warden: makeAnimatedPair(WARDEN_F0, WARDEN_F1, P),
    lobber: makeAnimatedPair(LOBBER_F0, LOBBER_F1, P),
    rusher: makeAnimatedPair(RUSHER_F0, RUSHER_F1, P),
  };

  const bossSilhouettes = {};
  for (const bossId of Object.keys(GOTHIC_BOSSES)) {
    const f0 = buildBossSprite(bossId, 0);
    const f1 = buildBossSprite(bossId, 1);
    const fl0 = bakeSolidMask(f0, "#FFFFFF");
    const fl1 = bakeSolidMask(f1, "#FFFFFF");
    bossSilhouettes[bossId] = bakeSolidMask(f0, "#07090F");
    enemies[bossId] = {
      frames: [f0, f1],
      framesL: [bakeFlipX(f0), bakeFlipX(f1)],
      flash: [fl0, fl1],
      flashL: [bakeFlipX(fl0), bakeFlipX(fl1)],
      w: f0.width,
      h: f0.height,
    };
  }
  const bossParts = buildBossArticulatedParts();

  for (const mbId of ["briar_warden", "bone_colossus", "rime_stalker", "blood_inquisitor", "cinder_archon", "glacial_juggernaut"]) {
    const f0 = buildMiniBossSprite(mbId, 0);
    const f1 = buildMiniBossSprite(mbId, 1);
    const fl0 = bakeSolidMask(f0, "#FFFFFF");
    const fl1 = bakeSolidMask(f1, "#FFFFFF");
    enemies[mbId] = {
      frames: [f0, f1],
      framesL: [bakeFlipX(f0), bakeFlipX(f1)],
      flash: [fl0, fl1],
      flashL: [bakeFlipX(fl0), bakeFlipX(fl1)],
      w: f0.width,
      h: f0.height,
    };
  }

  const altars = {
    blood: buildAltarSprite("blood"),
    soul: buildAltarSprite("soul"),
    sanctuary: buildAltarSprite("sanctuary"),
    storm: buildAltarSprite("storm"),
  };

  const chests = {
    standard: { closed: buildChestSprite("standard", false), open: buildChestSprite("standard", true) },
    gilded: { closed: buildChestSprite("gilded", false), open: buildChestSprite("gilded", true) },
    mythic: { closed: buildChestSprite("mythic", false), open: buildChestSprite("mythic", true) },
  };
  const chestUrls = {
    standard: { closed: chests.standard.closed.toDataURL("image/png"), open: chests.standard.open.toDataURL("image/png") },
    gilded: { closed: chests.gilded.closed.toDataURL("image/png"), open: chests.gilded.open.toDataURL("image/png") },
    mythic: { closed: chests.mythic.closed.toDataURL("image/png"), open: chests.mythic.open.toDataURL("image/png") },
  };

  const ravens = {
    normal: [buildRavenSprite(false, 0), buildRavenSprite(false, 1)],
    evolved: [buildRavenSprite(true, 0), buildRavenSprite(true, 1)],
  };

  const gems = {
    small: bakeGrid(GEM_SMALL, P),
    medium: bakeGrid(GEM_MED, P),
    large: bakeGrid(GEM_LARGE, P),
  };

  const icons = {};
  const iconUrls = {};
  for (const [id, grid] of Object.entries(ICON_GRIDS)) {
    const cv = bakeGrid(grid, P);
    icons[id] = cv;
    iconUrls[id] = cv.toDataURL("image/png");
  }

  const floorTiles = {
    forest: Array.from({ length: 10 }, (_, i) => buildFloorTileVariant("forest", i)),
    crypt: Array.from({ length: 10 }, (_, i) => buildFloorTileVariant("crypt", i)),
    tundra: Array.from({ length: 10 }, (_, i) => buildFloorTileVariant("tundra", i)),
  };

  const props = {
    forest: buildStageProps("forest"),
    crypt: buildStageProps("crypt"),
    tundra: buildStageProps("tundra"),
  };

  // --- Pre-baked Offscreen Radial Glow Stamps (ZERO per-frame createRadialGradient or shadowBlur!) ---
  const bakeGlow = (innerColor, midColor, outerColor = "rgba(0,0,0,0)", size = 64) => {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const gctx = c.getContext("2d");
    const h = size * 0.5;
    const g = gctx.createRadialGradient(h, h, size * 0.04, h, h, h);
    g.addColorStop(0, innerColor);
    g.addColorStop(0.45, midColor);
    g.addColorStop(1, outerColor);
    gctx.fillStyle = g;
    gctx.fillRect(0, 0, size, size);
    return c;
  };
  const glows = {
    crimson: bakeGlow("rgba(255, 92, 110, 0.95)", "rgba(224, 62, 79, 0.42)"),
    teal: bakeGlow("rgba(155, 255, 240, 0.92)", "rgba(94, 234, 212, 0.38)"),
    gold: bakeGlow("rgba(255, 232, 160, 0.95)", "rgba(245, 196, 81, 0.42)"),
    violet: bakeGlow("rgba(216, 145, 255, 0.92)", "rgba(192, 86, 255, 0.40)"),
    cyan: bakeGlow("rgba(200, 248, 255, 0.95)", "rgba(122, 234, 255, 0.42)"),
    white: bakeGlow("rgba(255, 255, 255, 0.95)", "rgba(242, 234, 216, 0.38)"),
    emerald: bakeGlow("rgba(130, 255, 190, 0.92)", "rgba(52, 211, 153, 0.38)"),
    amber: bakeGlow("rgba(255, 188, 108, 0.95)", "rgba(255, 122, 61, 0.40)"),
    lanternWarm: bakeGlow("rgba(255, 216, 148, 0.85)", "rgba(245, 184, 102, 0.28)", "rgba(0,0,0,0)", 128),
    darkCutout: bakeGlow("rgba(0, 0, 0, 1.0)", "rgba(0, 0, 0, 0.65)", "rgba(0,0,0,0)", 128),
  };

  // --- Pre-baked Pixel Projectile Stamps (200+ simultaneous projectiles via fast drawImage!) ---
  const bakeProjStamp = (w, h, drawFn) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const pctx = c.getContext("2d");
    pctx.imageSmoothingEnabled = false;
    drawFn(pctx, w, h);
    return c;
  };
  const projSprites = {
    enemy_orb: bakeProjStamp(18, 18, (c) => {
      c.drawImage(glows.crimson, 0, 0, 18, 18);
      c.fillStyle = "#E03E4F";
      c.fillRect(6, 6, 6, 6);
      c.fillStyle = "#FFE5EA";
      c.fillRect(8, 8, 2, 2);
    }),
    enemy_void: bakeProjStamp(18, 18, (c) => {
      c.drawImage(glows.violet, 0, 0, 18, 18);
      c.fillStyle = "#C056FF";
      c.fillRect(6, 6, 6, 6);
      c.fillStyle = "#F5E1FF";
      c.fillRect(8, 8, 2, 2);
    }),
    enemy_chrono: bakeProjStamp(18, 18, (c) => {
      c.drawImage(glows.gold, 0, 0, 18, 18);
      c.fillStyle = "#F5C451";
      c.fillRect(6, 6, 6, 6);
      c.fillStyle = "#FFFBE6";
      c.fillRect(8, 8, 2, 2);
    }),
    magic_wand: bakeProjStamp(20, 20, (c) => {
      c.drawImage(glows.teal, 0, 0, 20, 20);
      c.fillStyle = "#5EEAD4";
      c.fillRect(6, 8, 8, 4);
      c.fillRect(8, 6, 4, 8);
      c.fillStyle = "#FFFFFF";
      c.fillRect(8, 8, 4, 4);
    }),
    magic_wand_evo: bakeProjStamp(22, 22, (c) => {
      c.drawImage(glows.gold, 0, 0, 22, 22);
      c.fillStyle = "#F5C451";
      c.fillRect(6, 9, 10, 4);
      c.fillRect(9, 6, 4, 10);
      c.fillStyle = "#FFFFFF";
      c.fillRect(9, 9, 4, 4);
    }),
    soul_shard: bakeProjStamp(16, 16, (c) => {
      c.drawImage(glows.gold, 0, 0, 16, 16);
      c.fillStyle = "#F5C451";
      c.fillRect(6, 4, 4, 8);
      c.fillRect(4, 6, 8, 4);
      c.fillStyle = "#FFF9DB";
      c.fillRect(7, 6, 2, 4);
    }),
    condensed_xp: bakeProjStamp(22, 22, (c) => {
      c.drawImage(glows.teal, 0, 0, 22, 22);
      c.fillStyle = "#F5C451";
      c.fillRect(7, 4, 8, 14);
      c.fillRect(4, 7, 14, 8);
      c.fillStyle = "#5EEAD4";
      c.fillRect(8, 6, 6, 10);
      c.fillRect(6, 8, 10, 6);
      c.fillStyle = "#FFFFFF";
      c.fillRect(9, 9, 4, 4);
    }),
    atg_missile: bakeProjStamp(22, 14, (c) => {
      c.drawImage(glows.crimson, 0, 0, 16, 14);
      c.fillStyle = "#F2EAD8";
      c.fillRect(6, 4, 11, 6);
      c.fillStyle = "#E03E4F";
      c.fillRect(15, 5, 5, 4);
      c.fillStyle = "#F5C451";
      c.fillRect(3, 5, 4, 4);
    }),
    tome_skull: bakeProjStamp(18, 18, (c) => {
      c.drawImage(glows.violet, 0, 0, 18, 18);
      c.fillStyle = "#F2EAD8";
      c.fillRect(5, 4, 8, 8);
      c.fillRect(6, 12, 6, 2);
      c.fillStyle = "#E03E4F";
      c.fillRect(6, 7, 2, 2);
      c.fillRect(10, 7, 2, 2);
    }),
    tome_skull_evo: bakeProjStamp(20, 20, (c) => {
      c.drawImage(glows.gold, 0, 0, 20, 20);
      c.fillStyle = "#F5C451";
      c.fillRect(6, 2, 8, 3);
      c.fillStyle = "#FFF7E2";
      c.fillRect(6, 5, 8, 8);
      c.fillStyle = "#E03E4F";
      c.fillRect(7, 8, 2, 2);
      c.fillRect(11, 8, 2, 2);
    }),
    bone_needle: bakeProjStamp(18, 8, (c) => {
      c.fillStyle = "#F2EAD8";
      c.fillRect(2, 3, 13, 2);
      c.fillStyle = "#E03E4F";
      c.fillRect(13, 3, 4, 2);
    }),
    sawblade: bakeProjStamp(26, 26, (c) => {
      c.fillStyle = "#9AA7B8";
      c.fillRect(6, 6, 14, 14);
      c.fillStyle = "#F2EAD8";
      c.fillRect(11, 2, 4, 22);
      c.fillRect(2, 11, 22, 4);
      c.fillStyle = "#3B4758";
      c.fillRect(9, 9, 8, 8);
      c.fillStyle = "#E03E4F";
      c.fillRect(11, 11, 4, 4);
    }),
    sawblade_evo: bakeProjStamp(28, 28, (c) => {
      c.drawImage(glows.crimson, 0, 0, 28, 28);
      c.fillStyle = "#E03E4F";
      c.fillRect(6, 6, 16, 16);
      c.fillStyle = "#F5C451";
      c.fillRect(12, 2, 4, 24);
      c.fillRect(2, 12, 24, 4);
      c.fillStyle = "#FFFFFF";
      c.fillRect(11, 11, 6, 6);
    }),
    // v1.2 Expansion Pre-Baked Stamps (zero shadowBlur!)
    dice: bakeProjStamp(18, 18, (c) => {
      c.fillStyle = "#090C12"; c.fillRect(2, 2, 14, 14);
      c.fillStyle = "#F2EAD8"; c.fillRect(3, 3, 12, 12);
      c.fillStyle = "#E03E4F"; c.fillRect(5, 5, 2, 2); c.fillRect(11, 5, 2, 2);
      c.fillRect(8, 8, 2, 2); c.fillRect(5, 11, 2, 2); c.fillRect(11, 11, 2, 2);
    }),
    dice_evo: bakeProjStamp(20, 20, (c) => {
      c.drawImage(glows.gold, 0, 0, 20, 20);
      c.fillStyle = "#090C12"; c.fillRect(3, 3, 14, 14);
      c.fillStyle = "#F5C451"; c.fillRect(4, 4, 12, 12);
      c.fillStyle = "#8A1C2A"; c.fillRect(6, 6, 2, 2); c.fillRect(12, 6, 2, 2);
      c.fillRect(6, 9, 2, 2); c.fillRect(12, 9, 2, 2); c.fillRect(6, 12, 2, 2); c.fillRect(12, 12, 2, 2);
    }),
    ossuary_arc: bakeProjStamp(28, 28, (c) => {
      c.fillStyle = "#090C12"; c.fillRect(4, 4, 20, 8); c.fillRect(4, 12, 8, 12);
      c.fillStyle = "#F2EAD8"; c.fillRect(5, 5, 18, 6); c.fillRect(5, 11, 6, 12);
      c.fillStyle = "#FFFFFF"; c.fillRect(7, 6, 14, 2);
    }),
    ossuary_arc_evo: bakeProjStamp(32, 32, (c) => {
      c.drawImage(glows.crimson, 0, 0, 32, 32);
      c.fillStyle = "#E03E4F"; c.fillRect(4, 4, 24, 9); c.fillRect(4, 13, 9, 15);
      c.fillStyle = "#F5C451"; c.fillRect(6, 6, 20, 5); c.fillRect(6, 11, 5, 14);
      c.fillStyle = "#FFFFFF"; c.fillRect(8, 7, 16, 2);
    }),
    glaive: bakeProjStamp(24, 24, (c) => {
      c.drawImage(glows.teal, 0, 0, 24, 24);
      c.fillStyle = "#5EEAD4"; c.fillRect(9, 2, 6, 20); c.fillRect(2, 9, 20, 6);
      c.fillStyle = "#FFFFFF"; c.fillRect(10, 4, 4, 16); c.fillRect(4, 10, 16, 4);
      c.fillStyle = "#090C12"; c.fillRect(9, 9, 6, 6);
    }),
    glaive_evo: bakeProjStamp(28, 28, (c) => {
      c.drawImage(glows.gold, 0, 0, 28, 28);
      c.fillStyle = "#F5C451"; c.fillRect(11, 2, 6, 24); c.fillRect(2, 11, 24, 6);
      c.fillStyle = "#FFFFFF"; c.fillRect(12, 4, 4, 20); c.fillRect(4, 12, 20, 4);
      c.fillStyle = "#E03E4F"; c.fillRect(11, 11, 6, 6);
    }),
    epidemic: bakeProjStamp(20, 20, (c) => {
      c.drawImage(glows.teal, 0, 0, 20, 20);
      c.fillStyle = "#090C12"; c.fillRect(4, 4, 12, 12);
      c.fillStyle = "#34D399"; c.fillRect(5, 5, 10, 10);
      c.fillStyle = "#A855F7"; c.fillRect(7, 7, 6, 6);
      c.fillStyle = "#E8FFEE"; c.fillRect(8, 8, 3, 3);
    }),
    rocket: bakeProjStamp(22, 12, (c) => {
      c.fillStyle = "#090C12"; c.fillRect(2, 2, 18, 8);
      c.fillStyle = "#9AA7B8"; c.fillRect(4, 3, 11, 6);
      c.fillStyle = "#E03E4F"; c.fillRect(14, 3, 5, 6); c.fillRect(3, 1, 4, 2); c.fillRect(3, 9, 4, 2);
      c.fillStyle = "#F5C451"; c.fillRect(0, 4, 4, 4);
    }),
    rocket_evo: bakeProjStamp(24, 14, (c) => {
      c.drawImage(glows.gold, 0, 0, 24, 14);
      c.fillStyle = "#090C12"; c.fillRect(2, 3, 20, 8);
      c.fillStyle = "#F5C451"; c.fillRect(4, 4, 12, 6);
      c.fillStyle = "#E03E4F"; c.fillRect(16, 4, 5, 6);
      c.fillStyle = "#FFFFFF"; c.fillRect(0, 5, 4, 4);
    }),
    dagger_proj: bakeProjStamp(20, 10, (c) => {
      c.fillStyle = "#E03E4F"; c.fillRect(1, 3, 5, 4);
      c.fillStyle = "#F2EAD8"; c.fillRect(6, 3, 11, 4);
      c.fillStyle = "#FFFFFF"; c.fillRect(9, 4, 10, 2);
    }),
    aegis_shield: bakeProjStamp(20, 22, (c) => {
      c.drawImage(glows.gold, 0, 0, 20, 22);
      c.fillStyle = "#090C12"; c.fillRect(3, 2, 14, 14); c.fillRect(5, 16, 10, 3); c.fillRect(7, 19, 6, 2);
      c.fillStyle = "#CBD5E1"; c.fillRect(4, 3, 12, 12); c.fillRect(6, 15, 8, 3);
      c.fillStyle = "#F5C451"; c.fillRect(9, 4, 2, 12); c.fillRect(5, 8, 10, 2);
    }),
    aegis_evo: bakeProjStamp(24, 26, (c) => {
      c.drawImage(glows.gold, 0, 0, 24, 26);
      c.fillStyle = "#090C12"; c.fillRect(4, 2, 16, 16); c.fillRect(6, 18, 12, 4); c.fillRect(9, 22, 6, 2);
      c.fillStyle = "#F5C451"; c.fillRect(5, 3, 14, 14); c.fillRect(7, 17, 10, 4);
      c.fillStyle = "#FFFFFF"; c.fillRect(11, 4, 2, 14); c.fillRect(6, 9, 12, 2);
    }),
    // Heavy wrought-iron & tarnished-brass 24x24 gothic tripod pedestal
    turret_base: bakeProjStamp(24, 24, (c) => {
      // Dark ground shadow
      c.fillStyle = "rgba(0,0,0,0.48)";
      c.fillRect(4, 18, 16, 4); c.fillRect(6, 17, 12, 6);
      // 3 wrought-iron splayed tripod legs
      c.fillStyle = "#090C12";
      c.fillRect(3, 15, 5, 6); c.fillRect(16, 15, 5, 6); c.fillRect(9, 17, 6, 5);
      c.fillStyle = "#3B4659";
      c.fillRect(4, 15, 3, 5); c.fillRect(17, 15, 3, 5); c.fillRect(10, 17, 4, 4);
      // Brass foot rivets
      c.fillStyle = "#C99A3B";
      c.fillRect(4, 19, 2, 1); c.fillRect(18, 19, 2, 1); c.fillRect(11, 20, 2, 1);
      // Central gear hub + brass collar
      c.fillStyle = "#090C12";
      c.fillRect(6, 7, 12, 11); c.fillRect(8, 5, 8, 14);
      c.fillStyle = "#8C6828";
      c.fillRect(7, 8, 10, 9);
      c.fillStyle = "#D4A74A";
      c.fillRect(8, 7, 8, 7);
      // Center pivot socket
      c.fillStyle = "#1E2634";
      c.fillRect(10, 9, 4, 4);
      c.fillStyle = "#F5C451";
      c.fillRect(11, 10, 2, 2);
    }),
    // Lv.10 Iron Bastion: silver-obsidian armored tripod with glowing crimson core vents
    turret_evo: bakeProjStamp(26, 26, (c) => {
      c.drawImage(glows.crimson, 0, 0, 26, 26);
      c.fillStyle = "rgba(0,0,0,0.55)";
      c.fillRect(3, 20, 20, 4); c.fillRect(6, 19, 14, 6);
      // Heavy obsidian-steel armored legs
      c.fillStyle = "#090C12";
      c.fillRect(2, 15, 6, 7); c.fillRect(18, 15, 6, 7); c.fillRect(9, 18, 8, 6);
      c.fillStyle = "#64748B";
      c.fillRect(3, 16, 4, 5); c.fillRect(19, 16, 4, 5); c.fillRect(10, 19, 6, 4);
      c.fillStyle = "#CBD5E1";
      c.fillRect(4, 16, 2, 2); c.fillRect(20, 16, 2, 2);
      // Silver-obsidian octagonal chassis
      c.fillStyle = "#090C12";
      c.fillRect(6, 6, 14, 13); c.fillRect(8, 4, 10, 16);
      c.fillStyle = "#2A3342";
      c.fillRect(7, 7, 12, 11);
      c.fillStyle = "#94A3B8";
      c.fillRect(8, 6, 10, 3); c.fillRect(8, 15, 10, 2);
      // Glowing crimson core vents
      c.fillStyle = "#E03E4F";
      c.fillRect(9, 10, 2, 4); c.fillRect(15, 10, 2, 4);
      c.fillStyle = "#FF8FA0";
      c.fillRect(12, 10, 2, 4);
    }),
    // Rotating brass repeating turret head (oriented along +X, pivot at x=8, y=8)
    turret_head_base: bakeProjStamp(24, 16, (c) => {
      // Rear clockwork drum & brass breech
      c.fillStyle = "#090C12";
      c.fillRect(2, 3, 11, 10);
      c.fillRect(11, 5, 12, 6);
      c.fillStyle = "#8C6828";
      c.fillRect(3, 4, 9, 8);
      c.fillStyle = "#F5C451";
      c.fillRect(4, 5, 7, 3);
      // Crimson lens sight on top
      c.fillStyle = "#E03E4F";
      c.fillRect(6, 6, 3, 4);
      c.fillStyle = "#FF9EB0";
      c.fillRect(7, 7, 1, 2);
      // Fluted steel repeating barrel + brass muzzle ring
      c.fillStyle = "#94A3B8";
      c.fillRect(12, 6, 9, 4);
      c.fillStyle = "#E2E8F0";
      c.fillRect(12, 6, 9, 2);
      c.fillStyle = "#F5C451";
      c.fillRect(20, 5, 2, 6);
    }),
    // Lv.10 Iron Bastion twin-barrel silver-obsidian rotating head (pivot at x=9, y=10)
    turret_head_evo: bakeProjStamp(28, 20, (c) => {
      // Heavy armored breech housing
      c.fillStyle = "#090C12";
      c.fillRect(2, 3, 13, 14);
      // Twin barrel outlines
      c.fillRect(13, 3, 14, 5);
      c.fillRect(13, 12, 14, 5);
      // Silver-obsidian chassis plates
      c.fillStyle = "#334155";
      c.fillRect(3, 4, 11, 12);
      c.fillStyle = "#CBD5E1";
      c.fillRect(4, 5, 9, 3); c.fillRect(4, 12, 9, 3);
      // Glowing crimson core vent spine
      c.fillStyle = "#E03E4F";
      c.fillRect(5, 8, 8, 4);
      c.fillStyle = "#FFE4E8";
      c.fillRect(7, 9, 4, 2);
      // Twin gleaming silver barrels + crimson muzzle brakes
      c.fillStyle = "#CBD5E1";
      c.fillRect(14, 4, 11, 3);
      c.fillRect(14, 13, 11, 3);
      c.fillStyle = "#FFFFFF";
      c.fillRect(14, 4, 10, 1);
      c.fillRect(14, 13, 10, 1);
      c.fillStyle = "#E03E4F";
      c.fillRect(24, 3, 2, 5);
      c.fillRect(24, 12, 2, 5);
    }),
    frost_splinter: bakeProjStamp(16, 8, (c) => {
      c.fillStyle = "#7DD3FC"; c.fillRect(2, 2, 12, 4);
      c.fillStyle = "#FFFFFF"; c.fillRect(5, 3, 9, 2);
    }),
  };

  // --- RoR2 Shrine of Chance & Pedestal Sprites ---
  const buildChanceShrine = (dormant) => {
    const c = document.createElement("canvas");
    c.width = 32;
    c.height = 40;
    const s = c.getContext("2d");
    s.imageSmoothingEnabled = false;
    s.fillStyle = "rgba(0,0,0,0.45)";
    s.fillRect(4, 34, 24, 5);
    s.fillStyle = "#2A3240";
    s.fillRect(6, 26, 20, 10);
    s.fillStyle = "#485468";
    s.fillRect(8, 12, 16, 16);
    s.fillStyle = "#181F2B";
    s.fillRect(10, 14, 12, 12);
    s.fillStyle = dormant ? "#5C6878" : "#F5C451";
    s.fillRect(13, 6, 6, 6);
    s.fillRect(11, 16, 10, 2);
    s.fillRect(15, 18, 2, 6);
    if (!dormant) {
      s.fillStyle = "#E03E4F";
      s.fillRect(14, 8, 4, 2);
    }
    return c;
  };
  const buildPedestal = () => {
    const c = document.createElement("canvas");
    c.width = 28;
    c.height = 24;
    const s = c.getContext("2d");
    s.imageSmoothingEnabled = false;
    s.fillStyle = "rgba(0,0,0,0.4)";
    s.fillRect(2, 19, 24, 4);
    s.fillStyle = "#252E3C";
    s.fillRect(4, 10, 20, 10);
    s.fillStyle = "#4A586E";
    s.fillRect(2, 6, 24, 5);
    s.fillStyle = "#F5C451";
    s.fillRect(6, 7, 16, 1);
    return c;
  };
  // --- Event Sprites: Gilded Mimic (chomping treasure chest with legs) & Blood Obelisk ---
  const MIMIC_F0 = [
    "....kkkkkkkk....",
    "...kggggggggk...",
    "..kgGGGGGGGGgk..",
    "..kggkkkkkkggk..",
    "..kgkrrkkrrkgk..",
    "..kggkkkkkkggk..",
    "..kbbkwkkwkbbk..",
    "..krrrrrrrrrrk..",
    "..kggwggggwggk..",
    "..kgGGGGGGGGgk..",
    "..kggggggkgggk..",
    "...kkkkkkkkkk...",
    "....kk....kk....",
    "...kk......kk...",
    "................",
    "................",
  ];
  const MIMIC_F1 = [
    "...kkkkkkkkkk...",
    "..kggggggggggk..",
    ".kgGGGGGGGGGGgk.",
    ".kggkkkkkkkkggk.",
    ".kgkrrkkkkrrkgk.",
    ".kbbkwkkkkwkbbk.",
    ".krrrrrrrrrrrrk.",
    ".krrrrrrrrrrrrk.",
    ".kggwggggggwggk.",
    "..kgGGGGGGGGgk..",
    "..kggggggggggk..",
    "...kkkkkkkkkk...",
    "...kk......kk...",
    "..kk........kk..",
    "................",
    "................",
  ];
  enemies.gilded_mimic = makeAnimatedPair(MIMIC_F0, MIMIC_F1, P);

  const buildBloodObelisk = () => {
    const c = document.createElement("canvas");
    c.width = 24; c.height = 36;
    const s = c.getContext("2d");
    s.imageSmoothingEnabled = false;
    s.fillStyle = "rgba(0,0,0,0.48)"; s.fillRect(3, 30, 18, 5);
    s.fillStyle = "#090C12";
    s.beginPath();
    s.moveTo(12, 1); s.lineTo(19, 10); s.lineTo(18, 32); s.lineTo(6, 32); s.lineTo(5, 10); s.closePath(); s.fill();
    s.fillStyle = "#1E2534";
    s.beginPath();
    s.moveTo(12, 3); s.lineTo(17, 10); s.lineTo(16, 30); s.lineTo(8, 30); s.lineTo(7, 10); s.closePath(); s.fill();
    s.fillStyle = "#3B475E"; s.fillRect(8, 10, 3, 19);
    // Glowing crimson blood-rune veins
    s.fillStyle = "#E03E4F"; s.fillRect(11, 7, 2, 19); s.fillRect(9, 13, 6, 2); s.fillRect(9, 20, 6, 2);
    s.fillStyle = "#FFF0C2"; s.fillRect(11, 13, 2, 2); s.fillRect(11, 20, 2, 2);
    return c;
  };
  const interactables = {
    chanceActive: buildChanceShrine(false),
    chanceDormant: buildChanceShrine(true),
    pedestal: buildPedestal(),
    bloodObelisk: buildBloodObelisk(),
  };

  // Bestiary enemy portrait URLs (all regular, tactical, event, mini-boss, and sovereign foes!)
  const enemyPreviewUrls = {};
  for (const eid of Object.keys(enemies)) {
    if (enemies[eid]?.frames?.[0]) {
      enemyPreviewUrls[eid] = enemies[eid].frames[0].toDataURL();
    }
  }

  // --- Upgrade ALL 39 Weapon Icons to Handcrafted 24x24 Gothic Pixel Art (Base + Lv.10 Evolved!) ---
  const weaponArt = bakeAllWeaponSprites();
  for (const wid of Object.keys(weaponArt.base)) {
    icons[wid] = weaponArt.base[wid];
    iconUrls[wid] = weaponArt.baseUrls[wid];
  }
  const weaponEvoIcons = weaponArt.evo;
  const weaponEvoUrls = weaponArt.evoUrls;
  const weaponHaloMeta = weaponArt.meta;
  Object.assign(projSprites, bakeUpgradedProjSprites(glows));

  cachedAtlas = {
    player, playerP2, hunters, enemies, enemyPreviewUrls, bossParts, bossSilhouettes, altars, chests, chestUrls, ravens, gems,
    icons, iconUrls, weaponEvoIcons, weaponEvoUrls, weaponHaloMeta,
    floorTiles, props, glows, projSprites, interactables,
  };
  return cachedAtlas;
}
