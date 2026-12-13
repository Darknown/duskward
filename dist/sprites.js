// Procedural pixel-art sprite baker & unified gothic display catalog for DUSKWARD.
// Zero external image assets: every entity sprite, 28x28 Witch-Hunter, 64x64 multi-variant
// floor tile, environmental prop, buff shrine, projectile, and UI icon is baked onto
// offscreen canvases at startup and rendered with imageSmoothingEnabled = false.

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
  easy: Object.freeze({ id: "easy", name: "Easy", summary: "0.75× Foe HP & Dmg" }),
  normal: Object.freeze({ id: "normal", name: "Normal", summary: "Standard Balance" }),
  hard: Object.freeze({ id: "hard", name: "Hard", summary: "1.3× HP · 1.25× Dmg" }),
  nightmare: Object.freeze({ id: "nightmare", name: "Nightmare", summary: "1.75× HP · 1.6× Swarm" }),
});

export const GOTHIC_WEAPONS = Object.freeze({
  whip: Object.freeze({
    name: "Whip",
    evolveName: "Crimson Ring",
    desc: "Lashes horizontally to both sides. Evolves into a full crimson hurricane ring.",
  }),
  magic_wand: Object.freeze({
    name: "Arcane Wand",
    evolveName: "Seeker Storm",
    desc: "Fires a homing spectral comet at the nearest foe. Evolves into a triple volley.",
  }),
  knife: Object.freeze({
    name: "Silver Knife",
    evolveName: "Blade Fan",
    desc: "Throws a rapid piercing dagger. Evolves into a 5-blade crimson fan with +10% crit.",
  }),
  orbit: Object.freeze({
    name: "Rune Orbs",
    evolveName: "Twin Ring",
    desc: "Orbiting runic blades slice through nearby foes. Evolves into counter-rotating twin rings.",
  }),
  lightning: Object.freeze({
    name: "Storm Sigil",
    evolveName: "Thunder Call",
    desc: "Smites a foe from above and chains at Lv. 3+. Evolves into triple storm pillars.",
  }),
  mine: Object.freeze({
    name: "Hex Mine",
    evolveName: "Cluster Hex",
    desc: "Plants an inscribed sigil trap that detonates nearby foes. Evolves into linked twin mines.",
  }),
  garlic: Object.freeze({
    name: "Warding Ring",
    evolveName: null,
    desc: "Projects a steady runic magic circle that sears every foe within range.",
  }),
  frost_nova: Object.freeze({
    name: "Frost Nova",
    evolveName: "Glacial Echo",
    desc: "Unleashes a shattering crystalline burst that slows foes. Evolves with a shatter echo.",
  }),
  soul_drain: Object.freeze({
    name: "Blood Siphon",
    evolveName: "Crimson Tether",
    desc: "Tethers the nearest foe to drain life and heal 25%. Evolves to braided twin beams.",
  }),
  boomerang: Object.freeze({
    name: "Bone Glaive",
    evolveName: "Phantom Reaper",
    desc: "Hurls a spinning 3-blade glaive that curves back to you. Evolves with faster cadence.",
  }),
  retro_blaster: Object.freeze({
    name: "Twin Revolver",
    evolveName: "Dawn Volley",
    desc: "Fires paired piercing high-velocity rounds through enemy ranks.",
  }),
  censer: Object.freeze({
    name: "Cinder Censer",
    evolveName: "Purgatory Thurible",
    desc: "Swings a flaming brass censer leaving burning hellfire pools. Evolves to twin blue-gold rings.",
  }),
  crossbow: Object.freeze({
    name: "Spectral Crossbow",
    evolveName: "Phantom Ballista",
    desc: "Snipes elites with wall-ricocheting silver bolts (+25% crit dmg). Evolves to 4-bounce starbursts.",
  }),
  bell: Object.freeze({
    name: "Graveyard Bells",
    evolveName: "Cathedral Requiem",
    desc: "Tolls a ghostly bell that stuns foes & vaporizes bullets. Evolves to triple tolls executing <15% HP.",
  }),
  mortar: Object.freeze({
    name: "Brimstone Mortar",
    evolveName: "Abyssal Bombard",
    desc: "Lobs high-arc firebombs straight over arena walls. Evolves into a 3-shell meteor barrage.",
  }),
  familiar: Object.freeze({
    name: "Shadow Familiar",
    evolveName: "Murder of Dusk",
    desc: "Summons an autonomous Shadow Raven that ignores walls and hunts cultists. Evolves to 3 ravens.",
  }),
  guillotine: Object.freeze({
    name: "Spectral Guillotine",
    evolveName: "Sovereign Verdict",
    desc: "Drops a colossal execution blade on the strongest foe (+60% dmg below 40% HP). Evolves to chain up to 3 free executions.",
  }),
  chains: Object.freeze({
    name: "Sanguine Chains",
    evolveName: "Binding of Agony",
    desc: "Harpoons & links up to 3 foes so 40% of all damage echoes across the chain. Evolves to a 6-foe slowing hex-web that detonates corpses.",
  }),
  mirror: Object.freeze({
    name: "Phantom Mirrors",
    evolveName: "Hall of Reflections",
    desc: "Conjures 2 ornate mirrors that fire paired laser beams and duplicate passing projectiles. Evolves to a 4-mirror prism cathedral.",
  }),
  plague: Object.freeze({
    name: "Plague Lantern",
    evolveName: "Blight Apothecary",
    desc: "Lobs wall-clearing alchemical flasks spreading contagious Blight on death.",
  }),
  railgun: Object.freeze({
    name: "Witchfire Arquebus",
    evolveName: "Judgment Cannon",
    desc: "Locks a crimson sightline and blasts an instant piercing rail-slug across the arena.",
  }),
  sawblade: Object.freeze({
    name: "Rusted Chakram",
    evolveName: "Bloodmill Gyre",
    desc: "Wall-bouncing serrated buzzsaw that shreds armor (+15% vulnerability).",
  }),
  tome: Object.freeze({
    name: "Grimoire of Swarm",
    evolveName: "Legion of Ash",
    desc: "Unleashes curving homing ink-skulls that burst in dark splash rings.",
  }),
  totem: Object.freeze({
    name: "Pyre Conduit",
    evolveName: "Cathedral Spire",
    desc: "Deploys glowing iron spires that zap foes and link searing laser fences.",
  }),
});

export const GOTHIC_PASSIVES = Object.freeze({
  max_hp: Object.freeze({ name: "Crimson Heart", desc: "Raises Max HP by +20% and heals the difference." }),
  recovery: Object.freeze({ name: "Vital Chalice", desc: "Restores +0.5 HP per second continuously." }),
  armor: Object.freeze({ name: "Iron Plate", desc: "Reduces all incoming hit damage by 1." }),
  movespeed: Object.freeze({ name: "Swift Boots", desc: "Increases movement speed by +10%." }),
  might: Object.freeze({ name: "Wrath Sigil", desc: "Boosts all weapon damage by +10%." }),
  area: Object.freeze({ name: "Wide Lantern", desc: "Expands weapon range and blast area by +10%." }),
  cooldown: Object.freeze({ name: "Haste Hourglass", desc: "Speeds up weapon attack cadence by +8%." }),
  magnet: Object.freeze({ name: "Soul Magnet", desc: "Extends XP gem pull radius by +25%." }),
  growth: Object.freeze({ name: "Eldritch Tome", desc: "Increases experience gained from gems by +10%." }),
  luck: Object.freeze({ name: "Gilded Dice", desc: "Adds +5% critical strike chance for 2× damage." }),
  dodge: Object.freeze({ name: "Shadow Cloak", desc: "Grants +5% chance to evade incoming hits." }),
  magnet_plus: Object.freeze({ name: "Astral Magnet", desc: "Greatly expands XP gem pull radius by +35%." }),
  damage_reduction: Object.freeze({ name: "Stone Aegis", desc: "Reduces incoming damage taken by 8%." }),
  multishot: Object.freeze({ name: "Split Sigil", desc: "+10% Projectile Speed; +1 Projectile at Lv.2 & Lv.4." }),
  execution: Object.freeze({ name: "Executioner's Mark", desc: "+14% dmg vs Bosses & wounded (<50% HP) foes." }),
  rift_treads: Object.freeze({ name: "Rift Treads", desc: "-10% Dash cooldown & burning spectral dash wake." }),
  gilded_tether: Object.freeze({ name: "Gilded Tether", desc: "+16% Souls & +12% XP/Soul magnet range." }),
  proc_tome: Object.freeze({ name: "Resonance Seal", desc: "+12% Relic proc chance & +15% Relic proc damage." }),
  momentum: Object.freeze({ name: "Gale Sigil", desc: "Continuous movement builds up to +12% weapon damage." }),
  greed: Object.freeze({ name: "Tollkeeper's Coin", desc: "+10% Souls gained & -7% Chest / Market prices." }),
  overkill: Object.freeze({ name: "Cinder Wake", desc: "22% of excess killing-blow damage erupts in a 75px blast." }),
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
  Object.freeze({ id: "ascended_armament", name: "Ascended Armament", desc: "Evolve any weapon to Level 5.", icon: "might" }),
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

function buildWitchHunterSprite() {
  const idleFrames = [
    buildWitchHunterFrame("idle", 0),
    buildWitchHunterFrame("idle", 1),
  ];
  const runFrames = [
    buildWitchHunterFrame("run", 0),
    buildWitchHunterFrame("run", 1),
    buildWitchHunterFrame("run", 2),
    buildWitchHunterFrame("run", 3),
  ];
  return {
    frames: idleFrames,
    idleFrames,
    runFrames,
    ghostIdle: idleFrames.map((f) => bakeSolidMask(f, "#F2EAD8")),
    ghostRun: runFrames.map((f) => bakeSolidMask(f, "#F2EAD8")),
    crimsonGhostRun: runFrames.map((f) => bakeSolidMask(f, "#E03E4F")),
    w: 28,
    h: 28,
    // Pixel offset from center (14, 14) for lantern & scarf collar when facing right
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
// Boss Sprites (32x32 procedural pixel generators)
// ---------------------------------------------------------------------------
function buildBossSprite(id, frame) {
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 32;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  const bob = frame === 1 ? 1 : 0;

  const px = (x, y, w, h, col) => {
    g.fillStyle = col;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };

  const mainCol =
    id === "ice_queen" ? "#264663" :
    id === "chrono_lich" ? "#1E2B42" :
    id === "void_lord" ? "#261838" :
    id === "necromancer" ? "#2A1830" : "#1B1824";
  const trimCol =
    id === "ice_queen" ? "#9AE6FF" :
    id === "chrono_lich" ? "#F5C451" :
    id === "void_lord" ? "#E03E4F" : "#F2EAD8";
  const eyeCol = id === "ice_queen" ? "#5EEAD4" : "#E03E4F";

  px(9, 6 + bob, 14, 21, "#090C12");
  px(7, 13 + bob, 18, 14, "#090C12");
  px(10, 7 + bob, 12, 19, mainCol);
  px(8, 14 + bob, 16, 12, mainCol);

  for (let x = 8; x < 24; x += 3) {
    px(x, 26 + bob + ((x + frame) % 2), 2, 3, mainCol);
    px(x, 28 + bob, 2, 1, "#090C12");
  }

  if (id === "reaper") {
    px(11, 5 + bob, 10, 4, trimCol);
    px(11, 8 + bob, 10, 6, "#090C12");
    px(25, 4 + bob, 2, 23, "#9AA7B8");
    px(17, 2 + bob, 11, 2, "#F2EAD8");
    px(15, 4 + bob, 5, 2, "#E03E4F");
    px(23, 4 + bob, 4, 2, "#F2EAD8");
  } else if (id === "necromancer") {
    px(9, 2 + bob, 2, 6, "#F2EAD8");
    px(21, 2 + bob, 2, 6, "#F2EAD8");
    px(13, 3 + bob, 6, 4, "#F2EAD8");
    px(4, 5 + bob, 2, 22, "#9E7422");
    px(3, 3 + bob, 4, 4, "#E03E4F");
  } else if (id === "void_lord") {
    px(6, 2 + bob, 3, 7, "#E03E4F");
    px(23, 2 + bob, 3, 7, "#E03E4F");
    px(12, 4 + bob, 8, 3, trimCol);
    px(3, 12 - bob, 3, 2, "#E03E4F");
    px(26, 12 + bob, 3, 2, "#E03E4F");
  } else if (id === "chrono_lich") {
    px(10, 1 + bob, 12, 2, "#F5C451");
    px(8, 3 + bob, 2, 3, "#F5C451");
    px(22, 3 + bob, 2, 3, "#F5C451");
    px(12, 16 + bob, 8, 2, "#F5C451");
    px(13, 19 + bob, 6, 2, "#5EEAD4");
  } else {
    px(10, 2 + bob, 2, 5, "#9AE6FF");
    px(15, 1 + bob, 2, 6, "#FFFFFF");
    px(20, 2 + bob, 2, 5, "#9AE6FF");
    px(11, 6 + bob, 10, 2, "#5EEAD4");
  }

  px(12, 9 + bob, 8, 6, "#090C12");
  px(13, 10 + bob, 2, 2, eyeCol);
  px(17, 10 + bob, 2, 2, eyeCol);
  px(15, 16 + bob, 2, 9, trimCol);
  px(11, 14 + bob, 10, 1, trimCol);

  return c;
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
// 32x32 Wave 5 & Wave 8 Mini-Boss Sprites + Chests, Shadow Raven & Peddler Art
// ---------------------------------------------------------------------------
function buildMiniBossSprite(id, frame) {
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 32;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  const bob = frame === 1 ? 1 : 0;
  const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };

  if (id === "briar_warden") {
    // Horned armored treant with teal eyes & thorny antlers
    px(5, 3 + bob, 3, 7, "#2E3B34"); px(24, 3 + bob, 3, 7, "#2E3B34");
    px(8, 7 + bob, 16, 20, "#090C12");
    px(9, 8 + bob, 14, 18, "#22302A");
    px(11, 10 + bob, 10, 12, "#2F443A");
    px(12, 11 + bob, 2, 2, "#5EEAD4"); px(18, 11 + bob, 2, 2, "#5EEAD4");
    px(13, 17 + bob, 6, 4, "#5EEAD4");
    px(6, 14 + bob, 4, 11, "#1D2824"); px(22, 14 + bob, 4, 11, "#1D2824");
  } else if (id === "bone_colossus") {
    // Towering skeletal executioner with bone shield & cleaver
    px(9, 4 + bob, 14, 22, "#090C12");
    px(11, 5 + bob, 10, 8, "#F2EAD8");
    px(13, 8 + bob, 2, 2, "#E03E4F"); px(17, 8 + bob, 2, 2, "#E03E4F");
    px(10, 14 + bob, 12, 11, "#C9BFB0");
    px(12, 15 + bob, 8, 2, "#090C12"); px(12, 19 + bob, 8, 2, "#090C12");
    px(3, 12 + bob, 6, 13, "#F2EAD8"); // bone shield
    px(23, 6 + bob, 5, 19, "#9AA7B8"); // executioner cleaver
    px(24, 7 + bob, 3, 14, "#F2EAD8");
  } else if (id === "rime_stalker") {
    // Pale frost wolf-matriarch
    px(5, 11 + bob, 22, 12, "#090C12");
    px(6, 12 + bob, 20, 10, "#253D56");
    px(17, 7 + bob, 3, 6, "#9AE6FF"); px(22, 7 + bob, 3, 6, "#9AE6FF");
    px(16, 10 + bob, 12, 9, "#35587A");
    px(22, 13 + bob, 2, 2, "#E03E4F"); px(26, 13 + bob, 2, 2, "#E03E4F");
    px(7, 11 + bob, 10, 3, "#9AE6FF");
    px(7, 22 + bob, 4, 6, "#1A2C40"); px(20, 22 - bob, 4, 6, "#1A2C40");
  } else if (id === "blood_inquisitor") {
    // Cloaked crimson zealot with spiked iron halo
    px(9, 2 + bob, 14, 3, "#E03E4F");
    px(15, 0 + bob, 2, 4, "#F5C451");
    px(8, 6 + bob, 16, 22, "#090C12");
    px(9, 7 + bob, 14, 20, "#4B1320");
    px(11, 8 + bob, 10, 6, "#090C12");
    px(13, 10 + bob, 2, 2, "#FF4D6D"); px(17, 10 + bob, 2, 2, "#FF4D6D");
    px(14, 15 + bob, 4, 11, "#E03E4F");
    px(12, 17 + bob, 8, 2, "#F5C451");
  } else if (id === "cinder_archon") {
    // Floating flame-wreathed lich
    px(10, 1 + bob, 12, 6, "#FF7A3D");
    px(12, 2 + bob, 8, 4, "#F5C451");
    px(8, 7 + bob, 16, 20, "#090C12");
    px(9, 8 + bob, 14, 18, "#291824");
    px(12, 10 + bob, 2, 2, "#F5C451"); px(18, 10 + bob, 2, 2, "#F5C451");
    px(11, 16 + bob, 10, 5, "#FF7A3D");
    px(13, 17 + bob, 6, 3, "#FFFFFF");
  } else {
    // Glacial Juggernaut: massive crystalline frost golem
    px(5, 5 + bob, 22, 22, "#090C12");
    px(6, 6 + bob, 20, 20, "#1D3550");
    px(8, 7 + bob, 16, 4, "#9AE6FF");
    px(11, 12 + bob, 3, 2, "#38BDF8"); px(18, 12 + bob, 3, 2, "#38BDF8");
    px(12, 16 + bob, 8, 6, "#38BDF8");
    px(14, 18 + bob, 4, 2, "#FFFFFF");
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

// Animated Pixel-Art Hollow Peddler & Flickering Merchant Cart Banner for The Hollow Market
export function drawPeddlerBanner(canvas, elapsedSec = 0) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.imageSmoothingEnabled = false;

  // Deep twilight sky + distant gothic spire silhouette
  ctx.fillStyle = "#0B0F17";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#121824";
  ctx.fillRect(0, H - 22, W, 22);
  ctx.fillStyle = "#1B2434";
  ctx.fillRect(0, H - 22, W, 2);

  // Flickering warm lantern glow behind cart
  const flicker = 0.85 + Math.sin(elapsedSec * 9.5) * 0.1 + Math.sin(elapsedSec * 19.3) * 0.05;
  const lx = Math.round(W * 0.42);
  const ly = Math.round(H * 0.46);
  const grad = ctx.createRadialGradient(lx, ly, 4, lx, ly, 115 * flicker);
  grad.addColorStop(0, "rgba(245, 196, 81, 0.34)");
  grad.addColorStop(0.55, "rgba(224, 62, 79, 0.10)");
  grad.addColorStop(1, "rgba(11, 15, 23, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const px = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const cx = Math.round(W * 0.5);
  const groundY = H - 22;

  // Gothic Merchant Cart (wooden canopy, iron wheels, hanging lantern)
  px(cx - 88, groundY - 46, 118, 34, "#090C12");
  px(cx - 84, groundY - 42, 110, 26, "#211C28");
  px(cx - 84, groundY - 42, 110, 4, "#3A2F45");
  // Arched tattered awning
  px(cx - 94, groundY - 64, 130, 16, "#090C12");
  px(cx - 90, groundY - 60, 122, 10, "#4E1724");
  for (let i = 0; i < 8; i++) {
    px(cx - 90 + i * 16, groundY - 50, 10, 4, i % 2 === 0 ? "#E03E4F" : "#7A1F2D");
  }
  // Wooden posts & iron wheels
  px(cx - 86, groundY - 52, 4, 34, "#4A3A32");
  px(cx + 22, groundY - 52, 4, 34, "#4A3A32");
  for (const wx of [cx - 66, cx + 4]) {
    px(wx - 10, groundY - 18, 20, 20, "#090C12");
    px(wx - 7, groundY - 15, 14, 14, "#384457");
    px(wx - 3, groundY - 11, 6, 6, "#090C12");
  }
  // Hanging swaying brass lantern on cart pole
  const sway = Math.round(Math.sin(elapsedSec * 2.6) * 2);
  px(cx - 44 + sway, groundY - 50, 2, 10, "#9E7422");
  px(cx - 48 + sway, groundY - 40, 10, 12, "#090C12");
  px(cx - 46 + sway, groundY - 38, 6, 8, "#F5C451");
  px(cx - 45 + sway, groundY - 36, 4, 4, "#FFFFFF");

  // Hunched Lantern-Draped Hollow Peddler beside cart
  const bob = Math.round(Math.sin(elapsedSec * 2.4) * 1);
  const hx = cx + 48;
  px(hx - 14, groundY - 36 + bob, 28, 36 - bob, "#090C12");
  px(hx - 11, groundY - 33 + bob, 22, 31 - bob, "#1B2331");
  px(hx - 13, groundY - 44 + bob, 26, 12, "#090C12");
  px(hx - 10, groundY - 42 + bob, 20, 8, "#283548"); // wide hood
  px(hx - 6, groundY - 36 + bob, 12, 6, "#090C12");
  // Glowing golden merchant eyes
  px(hx - 4, groundY - 34 + bob, 3, 2, "#F5C451");
  px(hx + 2, groundY - 34 + bob, 3, 2, "#F5C451");
  // Bone staff
  px(hx + 16, groundY - 46, 3, 46, "#C9BFB0");
  px(hx + 14, groundY - 50, 7, 6, "#5EEAD4");

  // Drifting embers / ash motes across the banner
  for (let i = 0; i < 16; i++) {
    const mx = ((i * 53 + elapsedSec * (14 + (i % 4) * 5)) % (W + 16)) - 8;
    const my = H - ((i * 29 + elapsedSec * (11 + (i % 3) * 4)) % (H + 8));
    ctx.fillStyle = i % 3 === 0 ? "rgba(245, 196, 81, 0.55)" : "rgba(242, 234, 216, 0.28)";
    ctx.fillRect(Math.round(mx), Math.round(my), 2, 2);
  }
}

// ---------------------------------------------------------------------------
// Bake Entire Sprite Atlas Once on Startup
// ---------------------------------------------------------------------------
let cachedAtlas = null;

export function getSpriteAtlas() {
  if (cachedAtlas) return cachedAtlas;

  const player = buildWitchHunterSprite();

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
  };

  for (const bossId of Object.keys(GOTHIC_BOSSES)) {
    const f0 = buildBossSprite(bossId, 0);
    const f1 = buildBossSprite(bossId, 1);
    const fl0 = bakeSolidMask(f0, "#FFFFFF");
    const fl1 = bakeSolidMask(f1, "#FFFFFF");
    enemies[bossId] = {
      frames: [f0, f1],
      framesL: [bakeFlipX(f0), bakeFlipX(f1)],
      flash: [fl0, fl1],
      flashL: [bakeFlipX(fl0), bakeFlipX(fl1)],
      w: f0.width,
      h: f0.height,
    };
  }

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
  const interactables = {
    chanceActive: buildChanceShrine(false),
    chanceDormant: buildChanceShrine(true),
    pedestal: buildPedestal(),
  };

  cachedAtlas = { player, enemies, altars, chests, chestUrls, ravens, gems, icons, iconUrls, floorTiles, props, glows, projSprites, interactables };
  return cachedAtlas;
}
