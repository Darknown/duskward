// Expanded Roguelike Content Catalog & Exact Stat-Diff Engine for DUSKWARD (extended: true only).
// Zero DOM dependencies. Imported by dist/sim.js, dist/sprites.js, dist/renderer.js, dist/app.js.

export const STAGE_ORDER = Object.freeze(["forest", "crypt", "tundra"]);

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
// 9 Extended Weapons (5 Roguelike + 4 New Creative Weapons = 20 Weapons Total)
// ---------------------------------------------------------------------------
export const EXT_WEAPON_DEFS = Object.freeze([
  Object.freeze({
    id: "censer",
    name: "Cinder Censer",
    evolveName: "Purgatory Thurible",
    shortHook: "Flaming chain arc leaving hellfire pools.",
    desc: "Swings a blazing brass censer in an arc, leaving burning ground pools (3.0s) that sear foes.",
    evolveBullets: ["Twin 360° counter-swinging censers", "3 roaring blue-gold hellfire pools", "Pools slow foes by 30%"],
    baseDamage: 18,
    baseCooldown: 1.65,
    baseRange: 112,
    projectileCount: 1,
    piercing: true,
    type: "censer",
    burnDuration: 3.0,
    evolveLevel: 5,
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
  }),
  Object.freeze({
    id: "bell",
    name: "Graveyard Bells",
    evolveName: "Cathedral Requiem",
    shortHook: "Sonic bell toll that stuns & clears bullets.",
    desc: "Manifests a ghostly bell above enemy clusters that stuns foes (0.4s) and vaporizes enemy bullets.",
    evolveBullets: ["Triple cascading golden bell tolls", "Massive intersecting sonic waves", "Executes non-boss foes below 15% HP"],
    baseDamage: 28,
    baseCooldown: 2.6,
    baseRange: 148,
    projectileCount: 1,
    piercing: true,
    type: "bell",
    stunDuration: 0.4,
    evolveLevel: 5,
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
  }),
  // --- 4 Brand-New Creative Weapons ---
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
  }),
  Object.freeze({
    id: "chains",
    name: "Sanguine Chains",
    evolveName: "Binding of Agony",
    shortHook: "Harpoons foes to share 40% of all damage.",
    desc: "Links up to 3 nearby enemies with taut crimson chains (4.0s); 40% of any hit echoes to all linked foes.",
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
  }),
  Object.freeze({
    id: "mirror",
    name: "Phantom Mirrors",
    evolveName: "Hall of Reflections",
    shortHook: "Laser turrets that duplicate passing bolts.",
    desc: "Conjures 2 ornate mirrors (8.0s) firing laser rays between them and duplicating passing player projectiles.",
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
  }),
  Object.freeze({
    id: "plague",
    name: "Plague Lantern",
    evolveName: "Blight Apothecary",
    shortHook: "Alchemical flasks spreading contagious Blight.",
    desc: "Lobs emerald flasks over walls into miasma pools (3.5s) inflicting Blight; Blighted deaths spread fresh clouds.",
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
  }),
]);

// ---------------------------------------------------------------------------
// 4 Brand-New Charms (Level-Up Passives -> Total 17 Charms in extended: true)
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
]);

// ---------------------------------------------------------------------------
// 21 Balanced 3-Tier Relics (9 Common, 8 Rare, 4 Main Boss Exclusive Mythics)
// Rebalanced Higher Hollow Market Prices: Common 95-125, Rare 185-235
// ---------------------------------------------------------------------------
export const RELIC_DEFS = Object.freeze([
  // --- COMMON RELICS (95 - 125 Souls) ---
  Object.freeze({
    id: "obsidian_buckler",
    name: "Obsidian Buckler",
    rarity: "common",
    price: 120,
    shortHook: "Blocks 1 incoming hit every 22s.",
    tags: ["22s CD", "DEFENSE"],
    desc: "Generates a dark stone ward around the hunter that completely negates 1 incoming hit (22s recharge).",
  }),
  Object.freeze({
    id: "vampire_fang",
    name: "Vampire Fang",
    rarity: "common",
    price: 110,
    shortHook: "Every 14th kill restores +4 HP.",
    tags: ["SUSTAIN", "ON-KILL"],
    desc: "Every 14th enemy slain restores +4 HP with a crimson blood spark.",
  }),
  Object.freeze({
    id: "gilded_lantern",
    name: "Gilded Lantern",
    rarity: "common",
    price: 95,
    shortHook: "+25% Souls & +20% wider lantern radius.",
    tags: ["ECONOMY", "VISION"],
    desc: "+25% Souls gained from all sources and +20% wider dynamic lantern spotlight.",
  }),
  Object.freeze({
    id: "iron_bulwark",
    name: "Iron Bulwark",
    rarity: "common",
    price: 105,
    shortHook: "Near cover walls: +2 Armor & +15% haste.",
    tags: ["COVER", "HASTE"],
    desc: "Standing within 95px of any arena wall or pillar grants +2 Armor and +15% weapon attack speed.",
  }),
  Object.freeze({
    id: "ashen_hourglass",
    name: "Ashen Hourglass",
    rarity: "common",
    price: 100,
    shortHook: "Altars channel 40% faster & last 25% longer.",
    tags: ["ALTARS", "UTILITY"],
    desc: "Buff Altars channel in 1.2s (40% faster) and all timed Altar blessings last 25% longer.",
  }),
  Object.freeze({
    id: "quicksilver_spur",
    name: "Quick-Silver Spur",
    rarity: "common",
    price: 125,
    shortHook: "-0.6s Dash cooldown & +20% dash range.",
    tags: ["MOBILITY", "DASH"],
    desc: "Reduces Shadowstep Dash cooldown by 0.6s and extends dash travel distance by +20%.",
  }),
  Object.freeze({
    id: "alchemist_coin",
    name: "Alchemist's Coin",
    rarity: "common",
    price: 115,
    shortHook: "Soul pickups stack +3% haste (up to +24%).",
    tags: ["5s BUFF", "HASTE"],
    desc: "Collecting Soul Shards grants a stacking +3% attack speed rush for 5s (max 8 stacks = +24%).",
  }),
  Object.freeze({
    id: "gargoyle_heart",
    name: "Gargoyle Heart",
    rarity: "common",
    price: 110,
    shortHook: "Stand still 1s: +4 Armor & +22% Area.",
    tags: ["STANCE", "COVER"],
    desc: "Standing still for 1.0s encases you in stone runes granting +4 Armor and +22% Weapon Area until moving.",
  }),
  Object.freeze({
    id: "gravedigger_shovel",
    name: "Gravedigger's Shovel",
    rarity: "common",
    price: 105,
    shortHook: "+1 extra Chest per stage & +40% Chest Souls.",
    tags: ["CHESTS", "ECONOMY"],
    desc: "Spawns +1 extra Dungeon Chest on every stage descended and boosts all Chest Soul payouts by +40%.",
  }),

  // --- RARE RELICS (185 - 235 Souls) ---
  Object.freeze({
    id: "shatterglass_lens",
    name: "Shatterglass Lens",
    rarity: "rare",
    price: 225,
    shortHook: "Crits deal +35% dmg & splash 30% in 65px.",
    tags: ["0.25s ICD", "CRIT"],
    desc: "Critical hits deal +35% bonus damage and shatter for 30% splash damage in a 65px glass burst.",
  }),
  Object.freeze({
    id: "frostbite_signet",
    name: "Frostbite Signet",
    rarity: "rare",
    price: 195,
    shortHook: "+25% damage against slowed or stunned foes.",
    tags: ["SYNERGY", "CONTROL"],
    desc: "Enemies affected by slow, freeze, or stun take +25% increased damage from all sources.",
  }),
  Object.freeze({
    id: "shadow_decoy_bell",
    name: "Shadow Decoy Bell",
    rarity: "rare",
    price: 205,
    shortHook: "Dash leaves exploding decoy (2.5s).",
    tags: ["8s ICD", "DASH"],
    desc: "Shadowstep Dash leaves behind a flickering spectral decoy (2.5s) that detonates when enemies touch it.",
  }),
  Object.freeze({
    id: "blood_pact_chalice",
    name: "Blood Pact Chalice",
    rarity: "rare",
    price: 230,
    shortHook: "+22% weapon damage, -15% Max HP.",
    tags: ["POWER", "RISK"],
    desc: "High-risk blood pact: permanently increases all weapon damage by +22%, at the cost of -15% Max HP.",
  }),
  Object.freeze({
    id: "soul_prism",
    name: "Soul Prism",
    rarity: "rare",
    price: 185,
    shortHook: "Every 6th XP gem gives +1 ✦ & homing spark.",
    tags: ["0.4s ICD", "ECONOMY"],
    desc: "Every 6th XP crystal collected grants +1 Soul and fires a homing arcane spark at the nearest foe.",
  }),
  Object.freeze({
    id: "mirror_cloak",
    name: "Mirror Cloak",
    rarity: "rare",
    price: 215,
    shortHook: "Perfect Dodge fires 320% counter-lance.",
    tags: ["2s ICD", "COUNTER"],
    desc: "Triggering a Shadowstep Perfect Dodge fires a piercing 320%-damage spectral counter-lance straight back.",
  }),
  Object.freeze({
    id: "bloodied_metronome",
    name: "Bloodied Metronome",
    rarity: "rare",
    price: 210,
    shortHook: "Every 4s beat window: +35% Crit Damage.",
    tags: ["4s BEAT", "CRIT"],
    desc: "Pulses crimson every 4.0s; all hits landing during the 1.0s beat window deal +35% bonus Crit Damage.",
  }),
  Object.freeze({
    id: "cursed_dice",
    name: "Cursed Dice",
    rarity: "rare",
    price: 235,
    shortHook: "+10% Crit & +1 Free Level-Up Reroll [R].",
    tags: ["CRIT", "REROLL"],
    desc: "Grants +10% Crit Chance and unlocks 1 Free Blessing Reroll [R] on every Level-Up screen.",
  }),

  // --- MAIN BOSS EXCLUSIVE MYTHIC RELICS (NEVER sold in Shop, NEVER in regular chests!) ---
  Object.freeze({
    id: "pale_scythe",
    name: "Pale Scythe of the Reaper",
    rarity: "mythic",
    bossId: "reaper",
    bossSource: "The Reaper (Whisperwood)",
    price: 0,
    shortHook: "Every 8th attack: 140% harvest wave & +12% Crit.",
    tags: ["MYTHIC", "REAPER"],
    desc: "Every 8th weapon attack unleashes a wide spectral harvest crescent (140% scaled dmg) + permanent +12% Crit Chance.",
  }),
  Object.freeze({
    id: "ash_crown",
    name: "Crown of the Ash Sovereign",
    rarity: "mythic",
    bossId: "necromancer",
    bossSource: "The Necromancer (Bone Crypt)",
    price: 0,
    shortHook: "Kills have 14% chance to raise hunting wisps.",
    tags: ["MYTHIC", "NECROMANCER"],
    desc: "Slaying foes has a 14% chance to raise a loyal spectral wisp (4.5s, max 4, 0.5s ICD) that hunts and explodes.",
  }),
  Object.freeze({
    id: "void_heart",
    name: "Heart of the Void",
    rarity: "mythic",
    bossId: "void_lord",
    bossSource: "Void Lord (Frost Tundra)",
    price: 0,
    shortHook: "11s gravity well pull & permanent +18% Area.",
    tags: ["MYTHIC", "VOID LORD"],
    desc: "Every 11s pulses a dark gravity well pulling nearby foes inward, slowing 40% with void damage + permanent +18% Area.",
  }),
  Object.freeze({
    id: "chrono_pendulum",
    name: "Chrono Pendulum",
    rarity: "mythic",
    bossId: "chrono_lich",
    bossSource: "Chrono Lich (Endless Descent)",
    price: 0,
    shortHook: "Fatal hit triggers Temporal Rewind & -12% CD.",
    tags: ["MYTHIC", "CHRONO LICH"],
    desc: "Fatal damage once per stage triggers Temporal Rewind (50% HP, 3s freeze) + permanent -12% weapon cooldowns.",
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

// Exact Next-Level Stat-Diff Engine (Phase 1)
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
    const fullDesc = def?.desc || meta?.desc || "";
    const evolveBullets = def?.evolveBullets || baseUi?.evolveBullets || [];
    const evolveName = meta?.evolveName || def?.evolveName || null;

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
      return 1;
    };

    const chips = [];
    if (curLv === 0) {
      chips.push({ label: `DMG ${dmgAt(1)}`, tone: "base" });
      if (def.type !== "orbit" && def.type !== "familiar") {
        chips.push({ label: `CD ${cdAt(1).toFixed(2)}s`, tone: "base" });
      }
      if (def.piercing) chips.push({ label: "PIERCING", tone: "teal" });
      else if (def.id === "crossbow") chips.push({ label: "2× BOUNCE", tone: "teal" });
      else if (def.id === "guillotine") chips.push({ label: "+60% EXEC", tone: "gold" });
      else chips.push({ label: `RNG ${rangeAt(1)}`, tone: "base" });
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
        const noun = def.id === "orbit" ? "SHARDS" : def.id === "chains" ? "LINKS" : def.id === "familiar" ? "RAVENS" : def.id === "mirror" ? "MIRRORS" : "PROJ";
        chips.push({ label: `${noun} ${p0} → ${p1} (+${p1 - p0})`, tone: "highlight" });
      }
      if (def.id === "lightning" && nextLv === 3) {
        chips.push({ label: "CHAINS 0 → 3", tone: "highlight" });
      }
      if (def.id === "crossbow" && isEvolve) {
        chips.push({ label: "BOUNCES 2 → 4", tone: "highlight" });
      }
    }

    return {
      shortHook,
      fullDesc,
      chips,
      isEvolve,
      evolveName,
      evolveBullets,
      curLv,
      nextLv,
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

  return {
    shortHook: def?.shortHook || meta?.desc || "",
    fullDesc: def?.description || meta?.desc || "",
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
    ability: "briar_lunge", soulsMin: 45, soulsMax: 58, rarityDrop: "common", color: "#5EEAD4",
  }),
  bone_colossus: Object.freeze({
    id: "bone_colossus", name: "Bone Colossus", stage: "crypt", wave: 5,
    hp: 740, speed: 68, damage: 26, exp: 170, size: 36, miniboss: true,
    shielded: true, shieldHp: 220, damageReduction: 0.45,
    ability: "bone_slam", soulsMin: 48, soulsMax: 60, rarityDrop: "common", color: "#F2EAD8",
  }),
  rime_stalker: Object.freeze({
    id: "rime_stalker", name: "Rime Stalker", stage: "tundra", wave: 5,
    hp: 710, speed: 122, damage: 25, exp: 175, size: 32, miniboss: true,
    ability: "rime_dash", soulsMin: 48, soulsMax: 62, rarityDrop: "common", color: "#9AE6FF",
  }),
  blood_inquisitor: Object.freeze({
    id: "blood_inquisitor", name: "Blood Inquisitor", stage: "forest", wave: 8,
    hp: 1180, speed: 84, damage: 30, exp: 260, size: 34, miniboss: true,
    ability: "blood_spiral", soulsMin: 55, soulsMax: 65, rarityDrop: "rare", color: "#E03E4F",
  }),
  cinder_archon: Object.freeze({
    id: "cinder_archon", name: "Cinder Archon", stage: "crypt", wave: 8,
    hp: 1240, speed: 78, damage: 32, exp: 270, size: 36, miniboss: true, ghost: true,
    ability: "cinder_mortar", soulsMin: 55, soulsMax: 65, rarityDrop: "rare", color: "#FF7A3D",
  }),
  glacial_juggernaut: Object.freeze({
    id: "glacial_juggernaut", name: "Glacial Juggernaut", stage: "tundra", wave: 8,
    hp: 1420, speed: 62, damage: 34, exp: 280, size: 38, miniboss: true,
    shielded: true, shieldHp: 340, damageReduction: 0.5,
    ability: "glacial_wave", soulsMin: 55, soulsMax: 65, rarityDrop: "rare", color: "#38BDF8",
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
  "My finest wares—none forged by the Lords above.",
  "Every wall casts a shadow; every shadow hides a bargain.",
  "Quality costs dearly this deep in the night.",
  "Mythic relics? Ha! Those must be pried from dead Sovereigns.",
]);
