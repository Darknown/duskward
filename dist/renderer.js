// DUSKWARD AAA-Indie Gothic Pixel-Art Renderer.
// 100% procedural Canvas 2D: half-res dynamic darkness/lightmap, spatial-hash
// multi-variant floors & props, 28x28 Witch-Hunter with physics crimson scarf,
// handcrafted VFX for all 11 weapons & Lv.5 evolutions, fixed-size zero-GC pools,
// Buff Altars, Tactical Minimap, Offscreen Beacons, and Cutscene Cinema Camera.

import { SIM_CONFIG } from "./sim.js";
import { getSpriteAtlas, GOTHIC_ALTARS, GOTHIC_STAGES } from "./sprites.js";

const FLOOR_TILE = 64;
const MOTE_COUNT = 42;
const MAX_PARTICLES = 380;
const MAX_DECALS = 120;
const MAX_DMG_NUMS = 90;
const MAX_LIGHTS = 56;
const MAX_AFTERIMAGES = 18;
const MAX_WEAPON_FX = 96;
const SCARF_NODES = 7;

function coordHash(tx, ty, seed) {
  let h = Math.imul(tx | 0, 374761393) ^ Math.imul(ty | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function buildWorldProps(stageId, propAtlasList) {
  const out = [];
  const seed = stageId === "crypt" ? 911 : stageId === "tundra" ? 1337 : 409;
  const W = SIM_CONFIG.ARENA_WIDTH;
  const H = SIM_CONFIG.ARENA_HEIGHT;
  const cell = 190;
  const cols = Math.floor((W - 180) / cell);
  const rows = Math.floor((H - 180) / cell);
  for (let gx = 0; gx < cols; gx++) {
    for (let gy = 0; gy < rows; gy++) {
      const h = coordHash(gx + 17, gy + 31, seed);
      if ((h & 0xff) > 158) continue; // ~62% occupancy for organic spacing
      const ox = ((h >>> 8) & 0xff) / 255;
      const oy = ((h >>> 16) & 0xff) / 255;
      const x = Math.round(100 + gx * cell + ox * (cell - 56));
      const y = Math.round(100 + gy * cell + oy * (cell - 56));
      // Keep immediate player spawn clearing breathable
      if (Math.hypot(x - W / 2, y - H / 2) < 120) continue;
      const idx = (h >>> 24) % propAtlasList.length;
      out.push({ x, y, prop: propAtlasList[idx], phase: (h & 1023) * 0.01 });
    }
  }
  return out;
}

export class GothicRenderer {
  constructor(canvas, stageId = "forest") {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.atlas = getSpriteAtlas();
    this.stage = GOTHIC_STAGES[stageId] || GOTHIC_STAGES.forest;
    this.stageSeed = stageId === "crypt" ? 29 : stageId === "tundra" ? 53 : 11;

    this.width = 1200;
    this.height = 800;
    this.dpr = 1;

    // Half-resolution offscreen dynamic lightmap
    this.lightCanvas = document.createElement("canvas");
    this.lightCtx = this.lightCanvas.getContext("2d");

    // Pre-scattered environmental landmark props per stage
    this.worldPropsByStage = {
      forest: buildWorldProps("forest", this.atlas.props.forest),
      crypt: buildWorldProps("crypt", this.atlas.props.crypt),
      tundra: buildWorldProps("tundra", this.atlas.props.tundra),
    };
    this.worldProps = this.worldPropsByStage[this.stage.id] || this.worldPropsByStage.forest;

    // --- Fixed-size Zero-GC Object Pools ---
    this.particles = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false, x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0,
      size: 2, life: 0, maxLife: 1, color: "#fff", drag: 0.1, kind: "dot", rot: 0, vrot: 0,
    }));
    this.particleCursor = 0;

    this.decals = Array.from({ length: MAX_DECALS }, () => ({
      active: false, x: 0, y: 0, r: 12, kind: "blood", life: 0, maxLife: 12, rot: 0,
    }));
    this.decalCursor = 0;

    this.damageNumbers = Array.from({ length: MAX_DMG_NUMS }, () => ({
      active: false, text: "", x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0.6,
      kind: "normal", scale: 1, uid: 0, val: 0,
    }));
    this.dmgCursor = 0;

    this.lights = Array.from({ length: MAX_LIGHTS }, () => ({
      active: false, x: 0, y: 0, r: 100, life: 0, maxLife: 0.2, color: "rgba(94,234,212,0.3)",
    }));
    this.lightCursor = 0;

    this.afterimages = Array.from({ length: MAX_AFTERIMAGES }, () => ({
      active: false, x: 0, y: 0, facingRight: true, frameIdx: 0, life: 0, maxLife: 0.24,
    }));
    this.afterimageCursor = 0;

    this.weaponFx = Array.from({ length: MAX_WEAPON_FX }, () => ({
      active: false, kind: "", x: 0, y: 0, range: 90, evolved: false,
      life: 0, maxLife: 0.2, extra: null, seed: 0, angle: 0, color: "#fff",
    }));
    this.weaponFxCursor = 0;

    // Transient per-entity render state
    this.hitFlashFrames = new Map(); // uid -> frames remaining
    this.enemyRecoil = new Map();    // uid -> { ox, oy, squash }
    this.projTrails = new Map();     // uid -> [{x,y}...]
    this.orbitTrails = new Map();    // shardIdx -> [{x,y}...]
    this.whipFlip = 1;

    // 7-segment Verlet Crimson Scarf
    this.scarf = Array.from({ length: SCARF_NODES }, () => ({ x: 1200, y: 800, px: 1200, py: 800 }));
    this.scarfInitialized = false;

    // Ambient motes
    this.motes = [];
    this._initMotes();

    // Screen/camera/feedback state
    this.shakeAmount = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.hurtFlashAlpha = 0;
    this.coldFlashAlpha = 0;
    this.skyFlashAlpha = 0;
    this.skyFlashColor = "rgba(180, 240, 255, 0.28)";
    this.dodgeFlashAlpha = 0;
    this.playerFacingRight = true;
    this.playerMoving = false;
    this.heroRecoilTimer = 0;
    this.heroLeanX = 0;
    this.elapsedSec = 0;
    this.showMinimap = true;
    this.dashTrailAccum = 0;

    // Live camera state (smoothly supports cutscenes!)
    this.lastCamX = 0;
    this.lastCamY = 0;
    this.lastScale = 1;
    this.lastViewW = 1200;
    this.lastViewH = 800;

    this.resize();
  }

  _initMotes() {
    this.motes = [];
    for (let i = 0; i < MOTE_COUNT; i++) {
      this.motes.push({
        x: Math.random() * 1400,
        y: Math.random() * 900,
        size: Math.random() < 0.68 ? 2 : 3,
        phase: Math.random() * Math.PI * 2,
        speedScale: 0.55 + Math.random() * 1.0,
      });
    }
  }

  setStageTheme(stageId) {
    this.stage = GOTHIC_STAGES[stageId] || GOTHIC_STAGES.forest;
    this.stageSeed = stageId === "crypt" ? 29 : stageId === "tundra" ? 53 : 11;
    this.worldProps = this.worldPropsByStage[this.stage.id] || this.worldPropsByStage.forest;
  }

  toggleMinimap() {
    this.showMinimap = !this.showMinimap;
    return this.showMinimap;
  }

  resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect() || {
      width: window.innerWidth,
      height: window.innerHeight,
    };
    this.width = Math.max(320, Math.floor(rect.width));
    this.height = Math.max(240, Math.floor(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;

    // Half-resolution lightmap for locked 60 FPS dynamic lighting
    this.lightCanvas.width = Math.max(160, Math.ceil(this.width * 0.5));
    this.lightCanvas.height = Math.max(120, Math.ceil(this.height * 0.5));
  }

  resetJuice(px = SIM_CONFIG.ARENA_WIDTH / 2, py = SIM_CONFIG.ARENA_HEIGHT / 2) {
    this.hitFlashFrames.clear();
    this.enemyRecoil.clear();
    this.projTrails.clear();
    this.orbitTrails.clear();
    for (let i = 0; i < MAX_PARTICLES; i++) this.particles[i].active = false;
    for (let i = 0; i < MAX_DECALS; i++) this.decals[i].active = false;
    for (let i = 0; i < MAX_DMG_NUMS; i++) this.damageNumbers[i].active = false;
    for (let i = 0; i < MAX_LIGHTS; i++) this.lights[i].active = false;
    for (let i = 0; i < MAX_AFTERIMAGES; i++) this.afterimages[i].active = false;
    for (let i = 0; i < MAX_WEAPON_FX; i++) this.weaponFx[i].active = false;
    this.shakeAmount = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.hurtFlashAlpha = 0;
    this.coldFlashAlpha = 0;
    this.skyFlashAlpha = 0;
    this.dodgeFlashAlpha = 0;
    this.playerFacingRight = true;
    this.playerMoving = false;
    this.heroRecoilTimer = 0;
    this.heroLeanX = 0;
    this.dashTrailAccum = 0;
    this._resetScarf(px, py);
  }

  _resetScarf(px, py) {
    for (let i = 0; i < SCARF_NODES; i++) {
      this.scarf[i].x = px - i * 4;
      this.scarf[i].y = py + 2;
      this.scarf[i].px = px - i * 4;
      this.scarf[i].py = py + 2;
    }
    this.scarfInitialized = true;
  }

  // --- Pool Spawners ---
  _spawnParticle(p) {
    const slot = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    slot.active = true;
    slot.x = p.x;
    slot.y = p.y;
    slot.vx = p.vx || 0;
    slot.vy = p.vy || 0;
    slot.z = p.z || 0;
    slot.vz = p.vz || 0;
    slot.size = p.size || 2;
    slot.life = p.life || 0.3;
    slot.maxLife = p.life || 0.3;
    slot.color = p.color || "#F2EAD8";
    slot.drag = p.drag ?? 0.08;
    slot.kind = p.kind || "dot";
    slot.rot = p.rot || 0;
    slot.vrot = p.vrot || 0;
  }

  _spawnDecal(x, y, r, kind, maxLife = 14) {
    const d = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % MAX_DECALS;
    d.active = true;
    d.x = x;
    d.y = y;
    d.r = r;
    d.kind = kind;
    d.life = maxLife;
    d.maxLife = maxLife;
    d.rot = Math.random() * Math.PI * 2;
  }

  _spawnLight(x, y, r, life, color) {
    const l = this.lights[this.lightCursor];
    this.lightCursor = (this.lightCursor + 1) % MAX_LIGHTS;
    l.active = true;
    l.x = x;
    l.y = y;
    l.r = r;
    l.life = life;
    l.maxLife = life;
    l.color = color;
  }

  _spawnWeaponFx(fx) {
    const slot = this.weaponFx[this.weaponFxCursor];
    this.weaponFxCursor = (this.weaponFxCursor + 1) % MAX_WEAPON_FX;
    slot.active = true;
    slot.kind = fx.kind;
    slot.x = fx.x;
    slot.y = fx.y;
    slot.range = fx.range || 90;
    slot.evolved = Boolean(fx.evolved);
    slot.life = fx.life || 0.22;
    slot.maxLife = fx.life || 0.22;
    slot.extra = fx.extra || null;
    slot.seed = fx.seed ?? Math.random() * 1000;
    slot.angle = fx.angle || 0;
    slot.color = fx.color || "#E03E4F";
  }

  spawnFloatingText(text, x, y, kind = "normal", uid = 0, val = 0) {
    // Subtle coalescing for rapid micro-ticks on same enemy (e.g. garlic / drain)
    if (kind === "normal" && uid > 0 && val > 0 && val < 14) {
      for (let i = 0; i < MAX_DMG_NUMS; i++) {
        const d = this.damageNumbers[i];
        if (d.active && d.kind === "normal" && d.uid === uid && d.life > d.maxLife * 0.62) {
          d.val += val;
          d.text = String(Math.round(d.val));
          d.life = d.maxLife;
          d.vy = -66;
          return;
        }
      }
    }
    const slot = this.damageNumbers[this.dmgCursor];
    this.dmgCursor = (this.dmgCursor + 1) % MAX_DMG_NUMS;
    slot.active = true;
    slot.text = text;
    slot.x = x + (Math.random() - 0.5) * 14;
    slot.y = y - 16;
    slot.vx = (Math.random() - 0.5) * 26;
    slot.vy = kind === "crit" ? -115 : kind === "callout" ? -78 : -84;
    slot.life = kind === "crit" ? 0.78 : kind === "callout" ? 0.88 : 0.62;
    slot.maxLife = slot.life;
    slot.kind = kind;
    slot.scale = kind === "crit" ? 1.35 : kind === "callout" ? 1.15 : 1;
    slot.uid = uid;
    slot.val = val;
  }

  // --- Combat & World Event Hooks (strictly frontend render-only) ---
  onEnemyHit(uid, x, y, dmgAmount, isCrit = false, fromX = x, fromY = y) {
    this.hitFlashFrames.set(uid, 2);
    const dx = x - fromX;
    const dy = y - fromY;
    const d = Math.hypot(dx, dy) || 1;
    this.enemyRecoil.set(uid, {
      ox: (dx / d) * (isCrit ? 6.5 : 4.2),
      oy: (dy / d) * (isCrit ? 6.5 : 4.2),
      squash: isCrit ? 0.24 : 0.14,
    });
    if (dmgAmount > 0.5) {
      const rounded = Math.max(1, Math.round(dmgAmount));
      if (isCrit) {
        this.spawnFloatingText(`${rounded}!`, x, y - 4, "crit", uid, rounded);
        this._spawnLight(x, y, 54, 0.14, "rgba(245, 196, 81, 0.34)");
      } else {
        this.spawnFloatingText(String(rounded), x, y, "normal", uid, rounded);
      }
    }
  }

  onEnemyKill(x, y, isElite, isBoss, fromX, fromY) {
    const baseAng = Math.atan2(y - fromY, x - fromX);
    const count = isBoss ? 44 : isElite ? 18 : 10;
    this._spawnDecal(x, y + 6, isBoss ? 34 : isElite ? 16 : 11, "blood", 14);

    for (let i = 0; i < count; i++) {
      const spread = isBoss ? Math.random() * Math.PI * 2 : baseAng + (Math.random() - 0.5) * 2.1;
      const spd = (isBoss ? 110 : 75) + Math.random() * (isBoss ? 260 : 175);
      const roll = Math.random();
      const color = isBoss
        ? (roll < 0.4 ? "#F5C451" : roll < 0.78 ? "#E03E4F" : "#F2EAD8")
        : isElite
        ? (roll < 0.45 ? "#F5C451" : roll < 0.8 ? "#E03E4F" : "#F2EAD8")
        : (roll < 0.48 ? "#E03E4F" : roll < 0.76 ? "#151922" : "#F2EAD8");
      this._spawnParticle({
        x, y,
        vx: Math.cos(spread) * spd,
        vy: Math.sin(spread) * spd,
        size: isBoss ? (roll < 0.4 ? 5 : 3) : isElite ? 4 : (roll < 0.5 ? 3 : 2),
        life: (isBoss ? 0.55 : 0.28) + Math.random() * 0.25,
        color,
        drag: 0.08,
        kind: roll < 0.35 ? "gib" : "dot",
      });
    }
    if (isBoss) {
      this.shakeAmount = Math.min(1.2, this.shakeAmount + 1.0);
      this._spawnWeaponFx({ kind: "ring", x, y, range: 260, life: 0.75, color: "#E03E4F" });
      this._spawnWeaponFx({ kind: "ring", x, y, range: 210, life: 0.62, color: "#F5C451" });
      this._spawnLight(x, y, 260, 0.55, "rgba(245, 196, 81, 0.45)");
      this.skyFlashAlpha = 0.4;
      this.skyFlashColor = "rgba(245, 196, 81, 0.26)";
    }
  }

  onXpPickup(x, y) {
    this._spawnWeaponFx({ kind: "ring", x, y, range: 26, life: 0.22, color: "#5EEAD4" });
    this._spawnLight(x, y, 42, 0.14, "rgba(94, 234, 212, 0.28)");
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 65;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        size: 2, life: 0.22, color: i === 0 ? "#FFFFFF" : "#5EEAD4", drag: 0.12,
      });
    }
  }

  onPlayerDamage(amount, x, y) {
    this.shakeAmount = Math.min(1, this.shakeAmount + 0.7);
    this.hurtFlashAlpha = 0.58;
    if (amount > 0) {
      this.spawnFloatingText(`-${Math.max(1, Math.round(amount))}`, x, y - 10, "hurt");
    }
  }

  onHeal(amount, x, y) {
    if (amount >= 1) {
      this.spawnFloatingText(`+${Math.round(amount)}`, x, y - 10, "heal");
    }
  }

  onColdTick() {
    this.coldFlashAlpha = 0.48;
  }

  onLevelUp(x, y) {
    this._spawnWeaponFx({ kind: "ring", x, y, range: 145, life: 0.55, color: "#5EEAD4" });
    this._spawnLight(x, y, 180, 0.4, "rgba(94, 234, 212, 0.36)");
  }

  onEvolution(x, y) {
    this.shakeAmount = Math.min(1, this.shakeAmount + 0.45);
    this._spawnWeaponFx({ kind: "ring", x, y, range: 210, life: 0.72, color: "#F5C451" });
    this._spawnWeaponFx({ kind: "ring", x, y, range: 145, life: 0.54, color: "#E03E4F" });
    this._spawnLight(x, y, 220, 0.5, "rgba(245, 196, 81, 0.42)");
  }

  onDash(x, y, dx, dy) {
    this.heroRecoilTimer = 0.16;
    this.heroLeanX = dx >= 0 ? 1 : -1;
    // Shadow feathers / dark smoke puff
    for (let i = 0; i < 12; i++) {
      const a = Math.atan2(-dy, -dx) + (Math.random() - 0.5) * 1.4;
      const spd = 60 + Math.random() * 140;
      this._spawnParticle({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 10,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: i % 3 === 0 ? 4 : 3,
        life: 0.28 + Math.random() * 0.16,
        color: i % 3 === 0 ? "#E03E4F" : "#0D1118",
        drag: 0.12,
      });
    }
    this._spawnLight(x, y, 90, 0.2, "rgba(224, 62, 79, 0.3)");
  }

  onPerfectDodge(x, y) {
    this.dodgeFlashAlpha = 0.55;
    this.shakeAmount = Math.min(1, this.shakeAmount + 0.35);
    this.spawnFloatingText("STYLISH DODGE!", x, y - 22, "callout");
    this._spawnWeaponFx({ kind: "ring", x, y, range: 95, life: 0.34, color: "#F2EAD8" });
    this._spawnWeaponFx({ kind: "ring", x, y, range: 64, life: 0.24, color: "#5EEAD4" });
    this._spawnLight(x, y, 160, 0.3, "rgba(242, 234, 216, 0.42)");
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * 140, vy: Math.sin(a) * 140,
        size: 3, life: 0.32, color: i % 2 === 0 ? "#FFFFFF" : "#5EEAD4", drag: 0.08,
      });
    }
  }

  onAltarComplete(altarType, x, y, bolts) {
    const meta = GOTHIC_ALTARS[altarType] || GOTHIC_ALTARS.blood;
    this.shakeAmount = Math.min(1, this.shakeAmount + 0.55);
    this._spawnWeaponFx({ kind: "pillar", x, y, range: 180, life: 0.85, color: meta.color });
    this._spawnWeaponFx({ kind: "ring", x, y, range: 230, life: 0.65, color: meta.color });
    this._spawnLight(x, y, 280, 0.75, meta.glow);
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 190;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 35,
        size: i % 2 === 0 ? 4 : 2, life: 0.45 + Math.random() * 0.3,
        color: i % 3 === 0 ? "#FFFFFF" : meta.color, drag: 0.1,
      });
    }
    if (bolts && bolts.length) {
      this.onWeaponFire({ weaponId: "lightning", x, y, range: 600, evolved: true, bolts });
    }
  }

  onBossSpawn(x, y, color = "#E03E4F") {
    this.shakeAmount = Math.min(1, this.shakeAmount + 0.9);
    this._spawnWeaponFx({ kind: "ring", x, y, range: 230, life: 0.85, color });
    this._spawnWeaponFx({ kind: "pillar", x, y, range: 160, life: 0.9, color });
    this._spawnLight(x, y, 280, 0.75, "rgba(224, 62, 79, 0.42)");
  }

  onOrbitHit(x, y, evolved) {
    this._spawnWeaponFx({ kind: "ring", x, y, range: 22, life: 0.14, color: evolved ? "#F5C451" : "#5EEAD4" });
    this._spawnLight(x, y, 48, 0.12, evolved ? "rgba(245, 196, 81, 0.32)" : "rgba(94, 234, 212, 0.3)");
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90,
        size: 2, life: 0.18, color: "#FFFFFF", drag: 0.12,
      });
    }
  }

  onProjectileHit(ev) {
    const { weaponId, x, y, angle, evolved } = ev;
    if (weaponId === "magic_wand") {
      this._spawnWeaponFx({ kind: "ring", x, y, range: evolved ? 34 : 24, life: 0.18, color: evolved ? "#F5C451" : "#5EEAD4" });
      this._spawnLight(x, y, 56, 0.14, evolved ? "rgba(245, 196, 81, 0.32)" : "rgba(94, 234, 212, 0.3)");
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2;
        this._spawnParticle({
          x, y, vx: Math.cos(a) * 110, vy: Math.sin(a) * 110,
          size: 2, life: 0.22, color: i % 2 === 0 ? "#FFFFFF" : (evolved ? "#F5C451" : "#A78BFA"), drag: 0.1,
        });
      }
    } else if (weaponId === "knife") {
      this._spawnWeaponFx({ kind: "xslash", x, y, range: 16, evolved, life: 0.14, angle });
      for (let i = 0; i < 5; i++) {
        const a = angle + Math.PI + (Math.random() - 0.5) * 1.4;
        this._spawnParticle({
          x, y, vx: Math.cos(a) * 130, vy: Math.sin(a) * 130,
          size: 2, life: 0.18, color: evolved ? "#E03E4F" : "#F2EAD8", drag: 0.12,
        });
      }
    } else if (weaponId === "boomerang") {
      this._spawnWeaponFx({ kind: "xslash", x, y, range: 22, evolved, life: 0.16, angle: Math.random() * Math.PI });
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2;
        this._spawnParticle({
          x, y, vx: Math.cos(a) * 140, vy: Math.sin(a) * 140,
          size: 2, life: 0.2, color: evolved ? "#F5C451" : "#F2EAD8", drag: 0.1,
        });
      }
    } else if (weaponId === "retro_blaster") {
      if (evolved) this._spawnWeaponFx({ kind: "ring", x, y, range: 24, life: 0.14, color: "#F5C451" });
      for (let i = 0; i < 6; i++) {
        const a = angle + (Math.random() - 0.5) * 0.9;
        this._spawnParticle({
          x, y, vx: Math.cos(a) * (130 + Math.random() * 90), vy: Math.sin(a) * (130 + Math.random() * 90),
          size: 2, life: 0.18, color: i === 0 ? "#FFFFFF" : "#F5C451", drag: 0.12,
        });
      }
    }
  }

  onMineDetonate(x, y, radius, evolved) {
    this.shakeAmount = Math.min(1, this.shakeAmount + 0.45);
    this._spawnDecal(x, y, radius * 0.55, "scorch", 16);
    this._spawnWeaponFx({ kind: "mine_blast", x, y, range: radius, evolved, life: 0.34 });
    this._spawnLight(x, y, radius * 1.9, 0.32, "rgba(255, 130, 75, 0.52)");
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 220;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        size: i % 3 === 0 ? 4 : 2, life: 0.32 + Math.random() * 0.2,
        color: i % 3 === 0 ? "#FFFFFF" : i % 2 === 0 ? "#FF7A3D" : "#E03E4F", drag: 0.08,
      });
    }
  }

  onWeaponFire(ev) {
    const { weaponId, x, y, range = 90, evolved = false, angle = 0, bolts = null, targets = null, echo = false } = ev;

    if (weaponId === "whip") {
      this.whipFlip = -this.whipFlip;
      this.heroRecoilTimer = 0.09;
      this._spawnWeaponFx({
        kind: "whip",
        x, y, range, evolved,
        life: evolved ? 0.24 : 0.18,
        seed: this.whipFlip,
      });
      this._spawnLight(x, y, range * 1.15, 0.16, "rgba(224, 62, 79, 0.28)");
      // 8-12 crimson sparks & slash air-streaks along the crack line
      const sparkCount = evolved ? 18 : 10;
      for (let i = 0; i < sparkCount; i++) {
        if (evolved) {
          const a = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.3;
          const r = range * (0.7 + Math.random() * 0.32);
          this._spawnParticle({
            x: x + Math.cos(a) * r,
            y: y + Math.sin(a) * r,
            vx: -Math.sin(a) * 140 + Math.cos(a) * 40,
            vy: Math.cos(a) * 140 + Math.sin(a) * 40,
            size: i % 3 === 0 ? 3 : 2,
            life: 0.24,
            color: i % 3 === 0 ? "#FFFFFF" : i % 2 === 0 ? "#FF4D6D" : "#F5C451",
            drag: 0.1,
            kind: "streak",
          });
        } else {
          const dir = i % 2 === 0 ? 1 : -1;
          const frac = 0.25 + Math.random() * 0.78;
          const sx = x + dir * range * frac;
          const sy = y + (Math.random() - 0.5) * 26;
          this._spawnParticle({
            x: sx, y: sy,
            vx: dir * (110 + Math.random() * 140),
            vy: (Math.random() - 0.5) * 60,
            size: i % 3 === 0 ? 3 : 2,
            life: 0.2 + Math.random() * 0.1,
            color: i % 4 === 0 ? "#FFFFFF" : "#FF4D6D",
            drag: 0.1,
            kind: "streak",
          });
        }
      }
    } else if (weaponId === "lightning" && Array.isArray(bolts) && bolts.length) {
      this._spawnWeaponFx({ kind: "lightning", x, y, range, evolved, life: 0.26, extra: bolts });
      this.skyFlashAlpha = evolved ? 0.34 : 0.18;
      this.skyFlashColor = evolved ? "rgba(255, 244, 194, 0.24)" : "rgba(154, 230, 255, 0.22)";
      this.shakeAmount = Math.min(1, this.shakeAmount + (evolved ? 0.34 : 0.18));
      for (let b = 0; b < bolts.length; b++) {
        const pts = bolts[b];
        if (!pts.length) continue;
        const p0 = pts[0];
        this._spawnLight(p0.x, p0.y, evolved ? 220 : 170, 0.28, evolved ? "rgba(245, 196, 81, 0.45)" : "rgba(94, 234, 212, 0.45)");
        this._spawnDecal(p0.x, p0.y + 4, 16, "scorch", 10);
        // Sizzling upward electric sparks
        for (let k = 0; k < 8; k++) {
          this._spawnParticle({
            x: p0.x + (Math.random() - 0.5) * 14,
            y: p0.y,
            vx: (Math.random() - 0.5) * 120,
            vy: -70 - Math.random() * 140,
            size: 2,
            life: 0.24 + Math.random() * 0.14,
            color: k % 2 === 0 ? "#FFFFFF" : (evolved ? "#F5C451" : "#9AE6FF"),
            drag: 0.12,
          });
        }
      }
    } else if (weaponId === "frost_nova") {
      this._spawnWeaponFx({ kind: "nova", x, y, range, evolved, life: echo ? 0.36 : 0.44, extra: { echo } });
      this._spawnDecal(x, y, range * 0.72, "frost", 6.5);
      this._spawnLight(x, y, range * 1.4, 0.38, echo ? "rgba(235, 250, 255, 0.5)" : "rgba(154, 230, 255, 0.4)");
      const shards = echo ? 22 : 14;
      for (let i = 0; i < shards; i++) {
        const a = (i / shards) * Math.PI * 2 + Math.random() * 0.25;
        const spd = range * (1.2 + Math.random() * 0.6);
        this._spawnParticle({
          x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
          size: echo ? 4 : 3, life: 0.34 + Math.random() * 0.16,
          color: i % 2 === 0 ? "#FFFFFF" : "#9AE6FF", drag: 0.06, kind: "shard", rot: a,
        });
      }
    } else if (weaponId === "soul_drain" && Array.isArray(targets) && targets.length) {
      this._spawnWeaponFx({ kind: "drain", x, y, range, evolved, life: 0.22, extra: targets });
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        this._spawnLight(t.x, t.y, 64, 0.18, "rgba(224, 62, 79, 0.3)");
      }
    } else if (weaponId === "garlic") {
      this._spawnWeaponFx({ kind: "garlic_pulse", x, y, range, life: 0.22 });
    } else if (weaponId === "retro_blaster") {
      this.heroRecoilTimer = 0.08;
      this.heroLeanX = Math.cos(angle) >= 0 ? -0.8 : 0.8;
      const mx = x + Math.cos(angle) * 20;
      const my = y + Math.sin(angle) * 20;
      this._spawnWeaponFx({ kind: "muzzle", x: mx, y: my, angle, evolved, life: 0.09 });
      this._spawnLight(mx, my, evolved ? 120 : 88, 0.1, evolved ? "rgba(216, 180, 254, 0.45)" : "rgba(255, 224, 130, 0.44)");
      const ejectAng = angle + (Math.random() < 0.5 ? 1.45 : -1.45) + (Math.random() - 0.5) * 0.35;
      this._spawnParticle({
        x: x + Math.cos(angle) * 8,
        y: y + Math.sin(angle) * 8,
        vx: Math.cos(ejectAng) * (55 + Math.random() * 45),
        vy: Math.sin(ejectAng) * (35 + Math.random() * 35),
        z: 14,
        vz: 85 + Math.random() * 35,
        size: 3,
        life: 0.85,
        color: "#F5C451",
        drag: 0.25,
        kind: "shell",
        rot: Math.random() * 6,
        vrot: 16,
      });
    } else if (weaponId === "censer") {
      this._spawnWeaponFx({ kind: "censer_arc", x, y, range, angle, evolved, life: 0.28 });
      this._spawnLight(x, y, range * 1.35, 0.26, evolved ? "rgba(94, 234, 212, 0.44)" : "rgba(255, 132, 62, 0.45)");
      for (let i = 0; i < (evolved ? 18 : 10); i++) {
        const a = evolved ? Math.random() * Math.PI * 2 : angle + (Math.random() - 0.5) * 2.2;
        const dist = range * (0.45 + Math.random() * 0.55);
        this._spawnParticle({
          x: x + Math.cos(a) * dist, y: y + Math.sin(a) * dist,
          vx: Math.cos(a) * 60, vy: -45 - Math.random() * 60,
          size: 3, life: 0.34, color: evolved ? (i % 2 === 0 ? "#5EEAD4" : "#F5C451") : (i % 2 === 0 ? "#FF7A3D" : "#F5C451"), drag: 0.14,
        });
      }
    } else if (weaponId === "crossbow") {
      this._spawnLight(x + Math.cos(angle) * 18, y + Math.sin(angle) * 18, 72, 0.12, evolved ? "rgba(224, 62, 79, 0.42)" : "rgba(216, 243, 255, 0.4)");
    } else if (weaponId === "mortar") {
      this.heroRecoilTimer = 0.11;
      this._spawnLight(x, y, 90, 0.14, "rgba(255, 122, 61, 0.42)");
    }
  }

  onWallBlock(x, y) {
    this._spawnLight(x, y, 42, 0.1, "rgba(242, 234, 216, 0.3)");
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 95;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        size: 2, life: 0.22, color: i % 2 === 0 ? "#F2EAD8" : "#E03E4F", drag: 0.12,
      });
    }
  }

  onWallRicochet(x, y, evolved = false) {
    this._spawnWeaponFx({ kind: "ring", x, y, range: evolved ? 34 : 24, life: 0.18, color: evolved ? "#E03E4F" : "#FFFFFF" });
    this._spawnLight(x, y, 76, 0.16, evolved ? "rgba(224, 62, 79, 0.45)" : "rgba(216, 243, 255, 0.48)");
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * 145, vy: Math.sin(a) * 145,
        size: 2, life: 0.22, color: i % 2 === 0 ? "#FFFFFF" : (evolved ? "#E03E4F" : "#9AE6FF"), drag: 0.1,
      });
    }
  }

  onBellToll(x, y, radius, evolved, cleared) {
    this.shakeAmount = Math.min(1, this.shakeAmount + (evolved ? 0.35 : 0.22));
    this._spawnWeaponFx({ kind: "bell_wave", x, y, range: radius, evolved, life: 0.42 });
    this._spawnLight(x, y, radius * 1.4, 0.35, "rgba(245, 196, 81, 0.42)");
    if (cleared > 0) this.spawnFloatingText(`CLEARED ${cleared}`, x, y - 22, "callout");
  }

  onMortarBlast(x, y, radius, evolved) {
    this.shakeAmount = Math.min(1, this.shakeAmount + 0.42);
    this._spawnDecal(x, y, radius * 0.58, "scorch", 15);
    this._spawnWeaponFx({ kind: "mine_blast", x, y, range: radius, evolved, life: 0.36 });
    this._spawnLight(x, y, radius * 1.85, 0.34, "rgba(255, 122, 61, 0.5)");
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 200;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        size: i % 3 === 0 ? 4 : 2, life: 0.36, color: i % 3 === 0 ? "#FFFFFF" : i % 2 === 0 ? "#FF7A3D" : "#F5C451", drag: 0.09,
      });
    }
  }

  onScytheWave(x, y, range, angle) {
    this._spawnWeaponFx({ kind: "scythe_wave", x, y, range, angle, life: 0.26 });
    this._spawnLight(x, y, range * 1.3, 0.24, "rgba(242, 234, 216, 0.42)");
  }

  onVoidPulse(x, y, radius) {
    this.shakeAmount = Math.min(1, this.shakeAmount + 0.35);
    this._spawnWeaponFx({ kind: "ring", x, y, range: radius, life: 0.45, color: "#A855F7" });
    this._spawnLight(x, y, radius * 1.3, 0.4, "rgba(168, 85, 247, 0.42)");
  }

  onChronoRewind(x, y) {
    this.skyFlashAlpha = 0.65;
    this.skyFlashColor = "rgba(245, 196, 81, 0.36)";
    this.shakeAmount = 0.8;
    this.spawnFloatingText("TEMPORAL REWIND!", x, y - 28, "crit");
    this._spawnWeaponFx({ kind: "ring", x, y, range: 320, life: 0.75, color: "#F5C451" });
  }

  onSoulPickup(x, y, amount) {
    this._spawnWeaponFx({ kind: "ring", x, y, range: 22, life: 0.2, color: "#F5C451" });
    this._spawnLight(x, y, 42, 0.14, "rgba(245, 196, 81, 0.32)");
    if (amount >= 5) this.spawnFloatingText(`+${amount} ✦`, x, y - 14, "crit");
  }

  onBucklerBlock(x, y) {
    this.spawnFloatingText("WARDED!", x, y - 22, "callout");
    this._spawnWeaponFx({ kind: "ring", x, y, range: 54, life: 0.28, color: "#5EEAD4" });
  }

  onShatterBurst(x, y, radius) {
    this._spawnWeaponFx({ kind: "ring", x, y, range: radius, life: 0.22, color: "#C084FC" });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * 145, vy: Math.sin(a) * 145,
        size: 3, life: 0.22, color: i % 2 === 0 ? "#FFFFFF" : "#C084FC", drag: 0.1, kind: "shard", rot: a,
      });
    }
  }

  onGuillotineSlam(x, y, radius, evolved, executed) {
    this.shakeAmount = Math.min(1.1, this.shakeAmount + (executed ? 0.55 : 0.35));
    this._spawnDecal(x, y + 6, radius * 0.52, "blood", 12);
    this._spawnWeaponFx({ kind: "guillotine_slam", x, y, range: radius, evolved, life: 0.34 });
    this._spawnLight(x, y, radius * 2.1, 0.28, executed ? "rgba(245, 196, 81, 0.55)" : "rgba(224, 62, 79, 0.48)");
    if (executed) this.spawnFloatingText("EXECUTED!", x, y - 24, "crit");
    for (let i = 0; i < (executed ? 18 : 11); i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 95 + Math.random() * 195;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        size: i % 3 === 0 ? 4 : 2, life: 0.3,
        color: i % 3 === 0 ? "#FFFFFF" : (executed ? "#F5C451" : "#E03E4F"), drag: 0.08,
      });
    }
  }

  onPlagueShatter(x, y, radius, evolved) {
    this._spawnWeaponFx({ kind: "ring", x, y, range: radius, life: 0.28, color: evolved ? "#F5C451" : "#34D399" });
    this._spawnLight(x, y, radius * 1.4, 0.25, evolved ? "rgba(245, 196, 81, 0.42)" : "rgba(52, 211, 153, 0.38)");
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 55 + Math.random() * 110;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 20,
        size: 3, life: 0.34, color: i % 2 === 0 ? "#34D399" : (evolved ? "#F5C451" : "#A7F3D0"), drag: 0.14,
      });
    }
  }

  onMirrorDup(x, y) {
    this._spawnWeaponFx({ kind: "ring", x, y, range: 28, life: 0.18, color: "#9AE6FF" });
    this._spawnLight(x, y, 64, 0.14, "rgba(154, 230, 255, 0.44)");
  }

  onMirrorLance(x, y, angle) {
    this._spawnWeaponFx({ kind: "ring", x, y, range: 48, life: 0.24, color: "#9AE6FF" });
    this._spawnLight(x, y, 110, 0.22, "rgba(154, 230, 255, 0.48)");
    for (let i = 0; i < 8; i++) {
      const a = angle + (Math.random() - 0.5) * 0.6;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * 210, vy: Math.sin(a) * 210,
        size: 3, life: 0.22, color: i % 2 === 0 ? "#FFFFFF" : "#5EEAD4", drag: 0.1, kind: "streak",
      });
    }
  }

  onBossPhase2(x, y) {
    this.shakeAmount = 1.05;
    this.skyFlashAlpha = 0.44;
    this.skyFlashColor = "rgba(224, 62, 79, 0.32)";
    this._spawnWeaponFx({ kind: "ring", x, y, range: 260, life: 0.72, color: "#E03E4F" });
    this._spawnWeaponFx({ kind: "ring", x, y, range: 195, life: 0.56, color: "#F5C451" });
    this._spawnLight(x, y, 290, 0.65, "rgba(224, 62, 79, 0.52)");
    this.spawnFloatingText("PHASE II!", x, y - 48, "crit");
  }

  onMetronomeBeat(x, y) {
    this._spawnWeaponFx({ kind: "ring", x, y, range: 44, life: 0.26, color: "#E03E4F" });
  }

  onDeathShatter(x, y) {
    this.shakeAmount = 1.0;
    this._spawnLight(x, y, 220, 0.45, "rgba(245, 196, 81, 0.55)");
    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 175;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 18,
        size: i % 3 === 0 ? 4 : 2,
        life: 0.9 + Math.random() * 0.8,
        color: i % 3 === 0 ? "#FFF7D6" : i % 2 === 0 ? "#F5C451" : "#E03E4F",
        drag: 0.22,
        kind: i % 4 === 0 ? "shard" : "dot",
        rot: a,
      });
    }
  }

  // --- Per-Frame Visual Juice & Physics Update ---
  updateJuice(dt, moveVec, playerPos = null, ext = null) {
    this.elapsedSec += dt;

    if (moveVec && (Math.abs(moveVec.x) > 0.02 || Math.abs(moveVec.y) > 0.02)) {
      this.playerMoving = true;
      if (moveVec.x < -0.05) this.playerFacingRight = false;
      else if (moveVec.x > 0.05) this.playerFacingRight = true;
    } else {
      this.playerMoving = false;
    }

    if (this.heroRecoilTimer > 0) this.heroRecoilTimer = Math.max(0, this.heroRecoilTimer - dt);

    // Update 7-segment Verlet Crimson Scarf attached to hero's collar
    if (playerPos) {
      const dir = this.playerFacingRight ? 1 : -1;
      const anchorX = playerPos.x + dir * this.atlas.player.scarfOffsetX * 2;
      const anchorY = playerPos.y + this.atlas.player.scarfOffsetY * 2;
      if (!this.scarfInitialized || Math.hypot(anchorX - this.scarf[0].x, anchorY - this.scarf[0].y) > 180) {
        this._resetScarf(anchorX, anchorY);
      }
      this.scarf[0].x = anchorX;
      this.scarf[0].y = anchorY;
      const windX = -dir * (this.playerMoving ? 95 : 32) + Math.sin(this.elapsedSec * 7.2) * 28;
      const windY = Math.cos(this.elapsedSec * 5.8) * 18 + 12;
      const dtSq = dt * dt;
      for (let i = 1; i < SCARF_NODES; i++) {
        const n = this.scarf[i];
        const vx = (n.x - n.px) * 0.82;
        const vy = (n.y - n.py) * 0.82;
        n.px = n.x;
        n.py = n.y;
        n.x += vx + windX * dtSq * (1.2 + i * 0.22);
        n.y += vy + windY * dtSq * (1.0 + i * 0.16);
      }
      const segLen = 4.2;
      for (let iter = 0; iter < 3; iter++) {
        this.scarf[0].x = anchorX;
        this.scarf[0].y = anchorY;
        for (let i = 1; i < SCARF_NODES; i++) {
          const a = this.scarf[i - 1];
          const b = this.scarf[i];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 0.001;
          if (d > segLen) {
            const pull = (d - segLen) / d;
            b.x -= dx * pull;
            b.y -= dy * pull;
          }
        }
      }

      // Shadowstep Dash afterimages (5 spectral silhouettes)
      if (ext && ext.dashTimer > 0) {
        this.dashTrailAccum += dt;
        if (this.dashTrailAccum >= 0.032) {
          this.dashTrailAccum = 0;
          const ai = this.afterimages[this.afterimageCursor];
          this.afterimageCursor = (this.afterimageCursor + 1) % MAX_AFTERIMAGES;
          ai.active = true;
          ai.x = playerPos.x;
          ai.y = playerPos.y;
          ai.facingRight = this.playerFacingRight;
          ai.frameIdx = Math.floor(this.elapsedSec * 12) % 4;
          ai.life = 0.26;
          ai.maxLife = 0.26;
        }
      } else {
        this.dashTrailAccum = 0.04;
      }

      // DMC Style Rank S / SS / SSS Sovereign Aura Embers & Flame Trail!
      if (ext && ext.styleRankIdx >= 4) {
        const rate = ext.styleRankIdx >= 6 ? 34 : ext.styleRankIdx >= 5 ? 20 : 11;
        if (Math.random() < dt * rate) {
          const isSSS = ext.styleRankIdx >= 6;
          const isSS = ext.styleRankIdx === 5;
          this._spawnParticle({
            x: playerPos.x + (Math.random() - 0.5) * (isSSS ? 42 : 34),
            y: playerPos.y + 6 + (Math.random() - 0.5) * 16,
            vx: (Math.random() - 0.5) * (isSSS ? 45 : 26),
            vy: -(isSSS ? 62 : 42) - Math.random() * 38,
            size: isSSS ? (Math.random() < 0.5 ? 4 : 3) : (Math.random() < 0.4 ? 3 : 2),
            life: 0.45 + Math.random() * 0.28,
            color: isSSS
              ? (Math.random() < 0.55 ? "#FFD166" : "#FF3355")
              : isSS
              ? (Math.random() < 0.5 ? "#C056FF" : "#FFD166")
              : (Math.random() < 0.45 ? "#FF5A36" : "#F5C451"),
            drag: 0.25,
          });
        }
      }
    }

    // Screen shake & edge flashes
    if (this.shakeAmount > 0) {
      const amp = this.shakeAmount * 8.5;
      this.shakeX = (Math.random() - 0.5) * 2 * amp;
      this.shakeY = (Math.random() - 0.5) * 2 * amp;
      this.shakeAmount = Math.max(0, this.shakeAmount - 3.6 * dt);
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
    }

    if (this.hurtFlashAlpha > 0) this.hurtFlashAlpha = Math.max(0, this.hurtFlashAlpha - 2.2 * dt);
    if (this.coldFlashAlpha > 0) this.coldFlashAlpha = Math.max(0, this.coldFlashAlpha - 1.4 * dt);
    if (this.skyFlashAlpha > 0) this.skyFlashAlpha = Math.max(0, this.skyFlashAlpha - 1.8 * dt);
    if (this.dodgeFlashAlpha > 0) this.dodgeFlashAlpha = Math.max(0, this.dodgeFlashAlpha - 3.2 * dt);

    // Decay enemy visual recoil
    for (const [uid, rec] of this.enemyRecoil) {
      rec.ox *= Math.pow(0.001, dt);
      rec.oy *= Math.pow(0.001, dt);
      rec.squash *= Math.pow(0.002, dt);
      if (Math.abs(rec.ox) < 0.15 && Math.abs(rec.oy) < 0.15 && rec.squash < 0.01) {
        this.enemyRecoil.delete(uid);
      }
    }

    // Ambient motes
    const drift = this.stage.moteDrift;
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      m.x += (drift.vx * m.speedScale + Math.sin(this.elapsedSec * 0.9 + m.phase) * 6) * dt;
      m.y += drift.vy * m.speedScale * dt;
      if (m.x < -20) m.x += this.width + 40;
      else if (m.x > this.width + 20) m.x -= this.width + 40;
      if (m.y < -20) m.y += this.height + 40;
      else if (m.y > this.height + 20) m.y -= this.height + 40;
    }

    // Update pools
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const damp = Math.pow(p.drag, dt);
      p.vx *= damp;
      p.vy *= damp;
      if (p.kind === "shell") {
        p.vz -= 420 * dt;
        p.z += p.vz * dt;
        if (p.z < 0) {
          p.z = 0;
          p.vz = -p.vz * 0.48;
          p.vx *= 0.65;
          p.vy *= 0.65;
          p.vrot *= 0.55;
        }
        p.rot += p.vrot * dt;
      }
    }

    for (let i = 0; i < MAX_DECALS; i++) {
      const d = this.decals[i];
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) d.active = false;
    }

    for (let i = 0; i < MAX_DMG_NUMS; i++) {
      const dn = this.damageNumbers[i];
      if (!dn.active) continue;
      dn.life -= dt;
      if (dn.life <= 0) { dn.active = false; continue; }
      dn.x += dn.vx * dt;
      dn.y += dn.vy * dt;
      dn.vy += 180 * dt; // crisp gravity arc
      dn.vx *= Math.pow(0.15, dt);
    }

    for (let i = 0; i < MAX_LIGHTS; i++) {
      const l = this.lights[i];
      if (!l.active) continue;
      l.life -= dt;
      if (l.life <= 0) l.active = false;
    }

    for (let i = 0; i < MAX_AFTERIMAGES; i++) {
      const ai = this.afterimages[i];
      if (!ai.active) continue;
      ai.life -= dt;
      if (ai.life <= 0) ai.active = false;
    }

    for (let i = 0; i < MAX_WEAPON_FX; i++) {
      const fx = this.weaponFx[i];
      if (!fx.active) continue;
      fx.life -= dt;
      if (fx.life <= 0) fx.active = false;
    }
  }

  // --- Main Render Pipeline ---
  render(core, opts = {}) {
    const {
      isTitle = false,
      cameraFocus = null,
      zoom = 1,
      lanternFactor = 1,
      letterbox = 0,
      bossSummon = null,
      chestCinematic = null,
      deathCinematic = null,
    } = opts;

    const ctx = this.ctx;
    const { sim } = core;
    const ext = sim.ext;
    const W = this.width;
    const H = this.height;
    ctx.imageSmoothingEnabled = false;

    ctx.fillStyle = this.stage.floorBg;
    ctx.fillRect(0, 0, W, H);

    const baseScale = Math.max(W / SIM_CONFIG.CANVAS_WIDTH, H / SIM_CONFIG.CANVAS_HEIGHT);
    const scale = baseScale * zoom;
    const viewW = W / scale;
    const viewH = H / scale;

    const focusX = cameraFocus ? cameraFocus.x : sim.player.x;
    const focusY = cameraFocus ? cameraFocus.y : sim.player.y;
    let camX = focusX - viewW / 2;
    let camY = focusY - viewH / 2;
    camX = Math.max(0, Math.min(Math.max(0, SIM_CONFIG.ARENA_WIDTH - viewW), camX));
    camY = Math.max(0, Math.min(Math.max(0, SIM_CONFIG.ARENA_HEIGHT - viewH), camY));

    this.lastCamX = camX;
    this.lastCamY = camY;
    this.lastScale = scale;
    this.lastViewW = viewW;
    this.lastViewH = viewH;

    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(Math.round(-camX + this.shakeX), Math.round(-camY + this.shakeY));
    ctx.imageSmoothingEnabled = false;

    // 1. Seamless Spatial-Hash Multi-Variant 64x64 Floor Tiles (zero repeating grid!)
    const tileVariants = this.atlas.floorTiles[this.stage.id] || this.atlas.floorTiles.forest;
    const tx0 = Math.max(0, Math.floor(camX / FLOOR_TILE));
    const ty0 = Math.max(0, Math.floor(camY / FLOOR_TILE));
    const tx1 = Math.min(Math.ceil(SIM_CONFIG.ARENA_WIDTH / FLOOR_TILE), Math.ceil((camX + viewW) / FLOOR_TILE));
    const ty1 = Math.min(Math.ceil(SIM_CONFIG.ARENA_HEIGHT / FLOOR_TILE), Math.ceil((camY + viewH) / FLOOR_TILE));
    for (let tx = tx0; tx <= tx1; tx++) {
      for (let ty = ty0; ty <= ty1; ty++) {
        const idx = coordHash(tx, ty, this.stageSeed) % tileVariants.length;
        ctx.drawImage(tileVariants[idx], tx * FLOOR_TILE, ty * FLOOR_TILE);
      }
    }

    // 2. Deterministic Environmental Landmark Props (drawn beneath entities)
    const propLights = [];
    for (let i = 0; i < this.worldProps.length; i++) {
      const wp = this.worldProps[i];
      if (wp.x < camX - 80 || wp.x > camX + viewW + 80 || wp.y < camY - 80 || wp.y > camY + viewH + 80) continue;
      const pr = wp.prop;
      ctx.drawImage(pr.canvas, Math.round(wp.x - pr.w / 2), Math.round(wp.y - pr.h / 2));
      if (pr.light) propLights.push(wp);
    }

    // 3. Persistent Battle Decals (ichor splatters, mine craters, frost rime)
    this._drawDecals(ctx, camX, camY, viewW, viewH);

    // 4. Ominous Gothic Perimeter Fence / Wall / Glacial Cliff
    this._drawArenaBorder(ctx);

    if (!isTitle) {
      // 4b. Burning Ground Pools, Plague Miasma Clouds, Rift Treads Wakes, Boss Hazards & Multi-Phase Effects
      if (ext && ext.burnZones.length) this._drawBurnZones(ctx, ext.burnZones, camX, camY, viewW, viewH);
      if (ext && ext.plagueClouds.length) this._drawPlagueClouds(ctx, ext.plagueClouds, camX, camY, viewW, viewH);
      if (ext && ext.dashWakes.length) this._drawDashWakes(ctx, ext.dashWakes);
      if (ext && ext.bossHazards.length) this._drawBossHazards(ctx, ext.bossHazards);
      if (ext && ext.bossEffects.length) this._drawBossEffects(ctx, ext.bossEffects);

      // 4c. Procedural 2.5D Tactical Cover Walls (with top cap, stone/ice art & ground shadows)
      if (ext && ext.walls.length) this._drawWalls(ctx, ext.walls, camX, camY, viewW, viewH);

      // 5. Ancient Buff Altars, Treasure Chests & Swirling Sanctum Portal
      if (ext && ext.altars.length) {
        this._drawAltars(ctx, ext.altars, camX, camY, viewW, viewH);
      }
      if (ext && ext.chests.length) {
        this._drawChests(ctx, ext.chests, camX, camY, viewW, viewH);
      }
      if (ext && ext.portal) {
        this._drawPortal(ctx, ext.portal);
      }

      // 6. Warding Ring (garlic) rotating gothic magic circle under hunter
      const garlic = sim.player.weapons.find((w) => w.id === "garlic");
      if (garlic) this._drawGarlicCircle(ctx, sim.player, core.getWeaponRange(garlic));

      // 7. Boss Entrance Summoning Circle (during Boss Cinematic)
      if (bossSummon) this._drawBossSummonCircle(ctx, bossSummon);

      // 8. XP Crystals & Pale-Gold Soul Shards
      this._drawXpOrbs(ctx, sim.expOrbs, sim.player, camX, camY, viewW, viewH);
      if (ext && ext.soulOrbs.length) this._drawSoulOrbs(ctx, ext.soulOrbs, sim.player, camX, camY, viewW, viewH);

      // 9. Hex Mines, Shadow Decoys & Ash Crown Spectral Wisps
      this._drawMines(ctx, sim.mines);
      if (ext && ext.decoys.length) this._drawDecoys(ctx, ext.decoys);
      if (ext && ext.wisps.length) this._drawWisps(ctx, ext.wisps);

      // 10. Ground-layer Weapon FX (nova, garlic pulse, rings)
      this._drawWeaponFx(ctx, "ground");

      // 11. Enemies & Mini-Bosses + Sanguine Chains Tethers + Phantom Mirrors
      if (ext && ext.chainLinks.length) this._drawChainLinks(ctx, ext.chainLinks);
      for (let i = 0; i < sim.enemies.length; i++) {
        const e = sim.enemies[i];
        if (e.x < camX - 150 || e.x > camX + viewW + 150 || e.y < camY - 150 || e.y > camY + viewH + 150) continue;
        this._drawEnemy(ctx, e, sim.player);
      }
      if (ext && ext.mirrors.length) this._drawMirrors(ctx, ext.mirrors);

      // 12. Rune Orbs & Autonomous Shadow Familiar Ravens
      this._drawOrbitWeapons(ctx, sim.player, core);
      if (ext && ext.familiars.length) this._drawFamiliars(ctx, ext.familiars);
    }

    // 13. Shadowstep Dash Spectral Afterimages
    if (!isTitle) this._drawAfterimages(ctx);

    // 14. 28x28 Animated Witch-Hunter + 7-Segment Physics Crimson Scarf + Diegetic Dash Arc + Relics
    this._drawPlayer(ctx, sim.player, ext, isTitle, lanternFactor, deathCinematic);

    if (!isTitle) {
      // 14b. Aerial Ghostly Cathedral Bells, Parabolic Mortars, Plague Flasks & Hanging Guillotines
      if (ext && ext.bells.length) this._drawBells(ctx, ext.bells);
      if (ext && ext.mortars.length) this._drawMortars(ctx, ext.mortars);
      if (ext && ext.plagueFlasks.length) this._drawPlagueFlasks(ctx, ext.plagueFlasks);
      if (ext && ext.guillotines.length) this._drawGuillotines(ctx, ext.guillotines);
      // 15. Player Projectiles + Smooth Comet / Blade / Revolver Trails
      this._drawProjectiles(ctx, sim.projectiles);

      // 16. Enemy Projectiles (glowing crimson cultist fire, boss scythes, void shards, clockwork pendulums)
      for (let i = 0; i < sim.enemyProjectiles.length; i++) {
        const ep = sim.enemyProjectiles[i];
        ctx.save();
        if (ep.kind === "chrono") {
          const isFrozen = ep.pendulumState === "frozen";
          ctx.fillStyle = isFrozen ? "rgba(255, 255, 255, 0.5)" : "rgba(245, 196, 81, 0.36)";
          ctx.beginPath();
          ctx.arc(ep.x, ep.y, isFrozen ? 15 : 11, 0, Math.PI * 2);
          ctx.fill();
          if (isFrozen) {
            ctx.strokeStyle = "#F5C451";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(ep.x, ep.y, 13 + Math.sin(this.elapsedSec * 28) * 2, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.fillStyle = "#090C12";
          ctx.fillRect(Math.round(ep.x - 6), Math.round(ep.y - 6), 12, 12);
          ctx.fillStyle = "#F5C451";
          ctx.fillRect(Math.round(ep.x - 4), Math.round(ep.y - 4), 8, 8);
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(Math.round(ep.x - 2), Math.round(ep.y - 2), 4, 4);
        } else if (ep.kind === "void") {
          ctx.translate(ep.x, ep.y);
          ctx.rotate(Math.atan2(ep.vy, ep.vx));
          ctx.fillStyle = "rgba(192, 86, 255, 0.36)";
          ctx.beginPath();
          ctx.arc(0, 0, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#090C12";
          ctx.beginPath();
          ctx.moveTo(10, 0); ctx.lineTo(0, -6); ctx.lineTo(-9, 0); ctx.lineTo(0, 6); ctx.closePath(); ctx.fill();
          ctx.fillStyle = "#C056FF";
          ctx.beginPath();
          ctx.moveTo(8, 0); ctx.lineTo(0, -4); ctx.lineTo(-7, 0); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill();
        } else if (ep.kind === "scythe") {
          ctx.translate(ep.x, ep.y);
          ctx.rotate(this.elapsedSec * 14 + ep.uid);
          ctx.strokeStyle = "#E03E4F";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, 0, 10, -0.9, 1.4);
          ctx.stroke();
          ctx.strokeStyle = "#F2EAD8";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 10, -0.7, 1.2);
          ctx.stroke();
        } else {
          ctx.fillStyle = "rgba(224, 62, 79, 0.34)";
          ctx.beginPath();
          ctx.arc(ep.x, ep.y, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#090C12";
          ctx.fillRect(Math.round(ep.x - 6), Math.round(ep.y - 6), 12, 12);
          ctx.fillStyle = "#E03E4F";
          ctx.fillRect(Math.round(ep.x - 4), Math.round(ep.y - 4), 8, 8);
          ctx.fillStyle = "#FFF2D6";
          ctx.fillRect(Math.round(ep.x - 2), Math.round(ep.y - 2), 4, 4);
        }
        ctx.restore();
      }

      // 17. Foreground Weapon FX (calligraphic Whip, Lightning forks, Blood Siphon, Muzzle flash, Altar pillars)
      this._drawWeaponFx(ctx, "top");

      // 18. Pooled Particles (sparks, gibs, frost shards, bouncing brass shells)
      this._drawParticles(ctx);

      // 19. Layered Floating Pixel Damage Numbers
      this._drawDamageNumbers(ctx);
    }

    ctx.restore();

    // 20. Half-Resolution Dynamic Darkness & Additive Combat Lightmap
    this._renderDynamicLightmap(ctx, sim, ext, propLights, camX, camY, scale, isTitle, lanternFactor);

    // 21. Ambient Drifting Ash / Embers / Snow Motes
    this._drawMotes(ctx, lanternFactor);

    // 22. Screen-space Combat & Environmental Flashes
    if (this.skyFlashAlpha > 0) {
      ctx.fillStyle = this.skyFlashColor;
      ctx.globalAlpha = Math.min(1, this.skyFlashAlpha);
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (this.dodgeFlashAlpha > 0) {
      const grad = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.28, W / 2, H / 2, Math.hypot(W, H) * 0.56);
      grad.addColorStop(0, "rgba(242, 234, 216, 0)");
      grad.addColorStop(1, `rgba(94, 234, 212, ${(this.dodgeFlashAlpha * 0.42).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.hurtFlashAlpha > 0) {
      const grad = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.34, W / 2, H / 2, Math.hypot(W, H) * 0.56);
      grad.addColorStop(0, "rgba(224, 62, 79, 0)");
      grad.addColorStop(1, `rgba(224, 62, 79, ${(this.hurtFlashAlpha * 0.6).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.coldFlashAlpha > 0) {
      const grad = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.38, W / 2, H / 2, Math.hypot(W, H) * 0.56);
      grad.addColorStop(0, "rgba(94, 234, 212, 0)");
      grad.addColorStop(1, `rgba(154, 230, 255, ${(this.coldFlashAlpha * 0.46).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    // 23. Offscreen Directional Beacons & Tactical Gothic Minimap (hidden on Title, Cutscenes, Chest & Death)
    if (!isTitle && letterbox < 0.05 && !chestCinematic && !deathCinematic) {
      this._drawOffscreenBeacons(ctx, sim, ext, camX, camY, viewW, viewH, scale);
      if (this.showMinimap) {
        this._drawMinimap(ctx, sim, ext, camX, camY, viewW, viewH);
      }
    }

    // 23b. Casino Chest Volumetric God-Rays & Spinning Gold Coin Fountain
    if (chestCinematic) {
      this._drawChestCinematicBackdrop(ctx, chestCinematic);
    }

    // 23c. Cinematic Death Sequence Overlay (white-crimson lethal flash, cold slate-crimson desaturation)
    if (deathCinematic) {
      this._drawDeathCinematicOverlay(ctx, deathCinematic);
    }

    // 24. Cinema Letterbox Bars (World-Entry & Boss Entrance Cutscenes)
    if (letterbox > 0.005) {
      const barH = Math.ceil(H * 0.11 * letterbox);
      ctx.fillStyle = "#06080D";
      ctx.fillRect(0, 0, W, barH);
      ctx.fillRect(0, H - barH, W, barH);
      ctx.fillStyle = "rgba(242, 234, 216, 0.14)";
      ctx.fillRect(0, barH - 1, W, 1);
      ctx.fillRect(0, H - barH, W, 1);
    }
  }

  // --- Arena Perimeter ---
  _drawArenaBorder(ctx) {
    const W = SIM_CONFIG.ARENA_WIDTH;
    const H = SIM_CONFIG.ARENA_HEIGHT;
    ctx.save();
    // Subtle crimson danger mist hugging edges
    ctx.strokeStyle = "rgba(224, 62, 79, 0.18)";
    ctx.lineWidth = 28;
    ctx.strokeRect(14, 14, W - 28, H - 28);

    // Outer deep void wall
    ctx.strokeStyle = "#080B10";
    ctx.lineWidth = 18;
    ctx.strokeRect(-9, -9, W + 18, H + 18);

    // Stage-themed gothic wall/fence posts
    const postCol = this.stage.id === "tundra" ? "#385678" : this.stage.id === "crypt" ? "#3B314E" : "#2D3B4A";
    const capCol = this.stage.id === "tundra" ? "#9AE6FF" : "#F2EAD8";
    ctx.strokeStyle = postCol;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, W - 4, H - 4);
    ctx.fillStyle = postCol;
    for (let x = 0; x <= W; x += 48) {
      ctx.fillRect(x - 3, -6, 6, 12);
      ctx.fillRect(x - 3, H - 6, 6, 12);
      ctx.fillStyle = capCol;
      ctx.fillRect(x - 1, -6, 2, 2);
      ctx.fillRect(x - 1, H - 6, 2, 2);
      ctx.fillStyle = postCol;
    }
    for (let y = 0; y <= H; y += 48) {
      ctx.fillRect(-6, y - 3, 12, 6);
      ctx.fillRect(W - 6, y - 3, 12, 6);
      ctx.fillStyle = capCol;
      ctx.fillRect(-6, y - 1, 2, 2);
      ctx.fillRect(W - 6, y - 1, 2, 2);
      ctx.fillStyle = postCol;
    }
    ctx.restore();
  }

  _drawDecals(ctx, camX, camY, viewW, viewH) {
    for (let i = 0; i < MAX_DECALS; i++) {
      const d = this.decals[i];
      if (!d.active) continue;
      if (d.x < camX - d.r - 10 || d.x > camX + viewW + d.r + 10 || d.y < camY - d.r - 10 || d.y > camY + viewH + d.r + 10) continue;
      const a = Math.min(1, d.life / Math.min(3, d.maxLife));
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      if (d.kind === "blood") {
        ctx.fillStyle = `rgba(52, 12, 22, ${(0.52 * a).toFixed(3)})`;
        ctx.fillRect(-d.r * 0.7, -d.r * 0.45, d.r * 1.4, d.r * 0.9);
        ctx.fillStyle = `rgba(110, 20, 36, ${(0.35 * a).toFixed(3)})`;
        ctx.fillRect(-d.r * 0.35, -d.r * 0.25, d.r * 0.7, d.r * 0.5);
      } else if (d.kind === "scorch") {
        ctx.fillStyle = `rgba(8, 10, 14, ${(0.56 * a).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, d.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(224, 62, 79, ${(0.18 * a).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (d.kind === "frost") {
        ctx.fillStyle = `rgba(154, 230, 255, ${(0.14 * a).toFixed(3)})`;
        ctx.strokeStyle = `rgba(154, 230, 255, ${(0.28 * a).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let s = 0; s < 6; s++) {
          const ang = (s / 6) * Math.PI * 2;
          const px = Math.cos(ang) * d.r;
          const py = Math.sin(ang) * d.r;
          if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // --- 2.5D Stage-Themed Procedural Cover Walls ---
  _drawWalls(ctx, walls, camX, camY, viewW, viewH) {
    const stageId = this.stage.id;
    const capH = 14;
    const pal = stageId === "crypt"
      ? { face: "#1C1726", top: "#2E263D", hi: "#4D4063", rim: "#09080E", accent: "#E03E4F" }
      : stageId === "tundra"
      ? { face: "#1A2C42", top: "#2A4766", hi: "#9AE6FF", rim: "#091019", accent: "#5EEAD4" }
      : { face: "#1F2A33", top: "#2E3D49", hi: "#4F6575", rim: "#0A0F14", accent: "#2F5C52" };

    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (w.x + w.w < camX - 40 || w.x > camX + viewW + 40 || w.y + w.h < camY - 40 || w.y > camY + viewH + 40) continue;

      // Ground drop shadow cast below/right
      ctx.fillStyle = "rgba(5, 8, 12, 0.54)";
      ctx.fillRect(w.x + 6, w.y + 8, w.w, w.h);

      // Deep ink outer outline
      ctx.fillStyle = pal.rim;
      ctx.fillRect(w.x - 2, w.y - capH - 2, w.w + 4, w.h + capH + 4);

      // Front vertical wall face (2.5D depth)
      ctx.fillStyle = pal.face;
      ctx.fillRect(w.x, w.y, w.w, w.h);

      // Top raised surface cap
      ctx.fillStyle = pal.top;
      ctx.fillRect(w.x, w.y - capH, w.w, Math.max(10, w.h - 4));

      // Crisp pixel highlight along top edge & chamfer lip
      ctx.fillStyle = pal.hi;
      ctx.fillRect(w.x, w.y - capH, w.w, 2);
      ctx.fillStyle = "rgba(9, 12, 18, 0.55)";
      ctx.fillRect(w.x, w.y + w.h - capH - 4, w.w, 2);

      // Stage-specific surface detail (masonry blocks / mossy cracks / glacial facets)
      const bricks = Math.max(2, Math.floor(w.w / 28));
      ctx.fillStyle = pal.rim;
      for (let b = 1; b < bricks; b++) {
        const bx = w.x + Math.round((b / bricks) * w.w);
        ctx.fillRect(bx, w.y - capH + 2, 2, w.h - 6);
      }
      if (stageId === "forest") {
        ctx.fillStyle = pal.accent;
        ctx.fillRect(w.x + 6, w.y - capH + 3, Math.min(18, w.w - 12), 4);
      } else if (stageId === "crypt" && w.kind === "pillar") {
        ctx.fillStyle = "rgba(224, 62, 79, 0.45)";
        ctx.fillRect(w.x + Math.floor(w.w / 2) - 2, w.y - capH + 6, 4, 4);
      } else if (stageId === "tundra") {
        ctx.fillStyle = "rgba(154, 230, 255, 0.25)";
        ctx.fillRect(w.x + 4, w.y - capH + 4, Math.min(20, w.w - 8), 3);
      }
    }
  }

  _drawBurnZones(ctx, zones, camX, camY, viewW, viewH) {
    for (let i = 0; i < zones.length; i++) {
      const bz = zones[i];
      if (bz.x + bz.radius < camX || bz.x - bz.radius > camX + viewW || bz.y + bz.radius < camY || bz.y - bz.radius > camY + viewH) continue;
      const a = Math.min(1, bz.life / 0.6);
      const pulse = 0.88 + Math.sin(this.elapsedSec * 12 + bz.uid) * 0.12;
      ctx.save();
      ctx.translate(bz.x, bz.y);
      ctx.globalAlpha = a;
      const g = ctx.createRadialGradient(0, 0, bz.radius * 0.12, 0, 0, bz.radius * pulse);
      if (bz.evolved) {
        g.addColorStop(0, "rgba(245, 196, 81, 0.48)");
        g.addColorStop(0.55, "rgba(94, 234, 212, 0.28)");
        g.addColorStop(1, "rgba(56, 189, 248, 0)");
      } else {
        g.addColorStop(0, "rgba(255, 175, 70, 0.46)");
        g.addColorStop(0.6, "rgba(224, 62, 79, 0.26)");
        g.addColorStop(1, "rgba(164, 19, 60, 0)");
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, bz.radius * pulse, 0, Math.PI * 2);
      ctx.fill();

      for (let f = 0; f < 5; f++) {
        const ang = (f / 5) * Math.PI * 2 + this.elapsedSec * 2 + bz.uid;
        const rr = bz.radius * 0.45 * (0.5 + 0.5 * Math.sin(this.elapsedSec * 9 + f * 2));
        ctx.fillStyle = bz.evolved ? (f % 2 === 0 ? "#5EEAD4" : "#F5C451") : (f % 2 === 0 ? "#FF7A3D" : "#F5C451");
        ctx.fillRect(Math.cos(ang) * rr - 2, Math.sin(ang) * rr - 3, 4, 5);
      }
      ctx.restore();
    }
  }

  _drawBossHazards(ctx, hazards) {
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      const pct = 1 - Math.max(0, h.fuse / (h.maxFuse || 1.15));
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.fillStyle = `rgba(255, 122, 61, ${(0.08 + pct * 0.2).toFixed(3)})`;
      ctx.strokeStyle = h.color || "#FF7A3D";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, h.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(8, h.radius * (1 - pct)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawChests(ctx, chests, camX, camY, viewW, viewH) {
    for (let i = 0; i < chests.length; i++) {
      const c = chests[i];
      if (c.x < camX - 64 || c.x > camX + viewW + 64 || c.y < camY - 64 || c.y > camY + viewH + 64) continue;
      const set = this.atlas.chests[c.tier] || this.atlas.chests.standard;
      const img = c.opened ? set.open : set.closed;
      ctx.save();
      ctx.translate(Math.round(c.x), Math.round(c.y));
      if (!c.opened) {
        const col = c.tier === "mythic" ? "rgba(255, 51, 85, 0.36)" : c.tier === "gilded" ? "rgba(192, 86, 255, 0.32)" : "rgba(245, 196, 81, 0.24)";
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(0, 2, 30 + Math.sin(this.elapsedSec * 4.5 + c.uid) * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      // 32x28 crisp integer 2x dungeon coffer
      ctx.drawImage(img, -32, -28, 64, 56);
      if (!c.opened) {
        // Subtle floating dust / flame motes rising from lid seam
        const sp = (this.elapsedSec * 2.2 + c.uid) % 1;
        ctx.fillStyle = c.tier === "mythic" ? "#FF3355" : c.tier === "gilded" ? "#F5C451" : "#FFF3C4";
        ctx.globalAlpha = 1 - sp;
        ctx.fillRect(Math.round(Math.sin(this.elapsedSec * 4 + c.uid) * 14), Math.round(-6 - sp * 18), 3, 3);
        ctx.globalAlpha = 1;
      }
      if (!c.opened && c.tier === "mythic") {
        ctx.font = '700 9px "Silkscreen", monospace';
        ctx.textAlign = "center";
        ctx.fillStyle = "#090C12";
        ctx.fillText("SOVEREIGN VAULT", 1, -33);
        ctx.fillStyle = "#F5C451";
        ctx.fillText("SOVEREIGN VAULT", 0, -34);
      }
      ctx.restore();
    }
  }

  _drawPlagueClouds(ctx, clouds, camX, camY, viewW, viewH) {
    for (let i = 0; i < clouds.length; i++) {
      const cl = clouds[i];
      if (cl.x + cl.radius < camX || cl.x - cl.radius > camX + viewW || cl.y + cl.radius < camY || cl.y - cl.radius > camY + viewH) continue;
      const a = Math.min(1, cl.life / 0.7);
      const pulse = 0.92 + Math.sin(this.elapsedSec * 7 + cl.uid) * 0.08;
      ctx.save();
      ctx.translate(cl.x, cl.y);
      ctx.globalAlpha = a;
      const g = ctx.createRadialGradient(0, 0, cl.radius * 0.12, 0, 0, cl.radius * pulse);
      if (cl.evolved) {
        g.addColorStop(0, "rgba(245, 196, 81, 0.44)");
        g.addColorStop(0.55, "rgba(52, 211, 153, 0.3)");
        g.addColorStop(1, "rgba(16, 185, 129, 0)");
      } else {
        g.addColorStop(0, "rgba(52, 211, 153, 0.42)");
        g.addColorStop(0.6, "rgba(16, 185, 129, 0.2)");
        g.addColorStop(1, "rgba(6, 78, 59, 0)");
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, cl.radius * pulse, 0, Math.PI * 2);
      ctx.fill();
      for (let b = 0; b < 5; b++) {
        const ang = b * 1.25 + this.elapsedSec * 1.6 + cl.uid;
        const rr = cl.radius * 0.52 * (0.4 + 0.6 * Math.abs(Math.sin(this.elapsedSec * 3 + b)));
        ctx.fillStyle = cl.evolved && b % 2 === 0 ? "#F5C451" : "#6EE7B7";
        ctx.fillRect(Math.cos(ang) * rr - 2, Math.sin(ang) * rr - 2, 4, 4);
      }
      ctx.restore();
    }
  }

  _drawPlagueFlasks(ctx, flasks) {
    for (let i = 0; i < flasks.length; i++) {
      const fl = flasks[i];
      if (fl.t < 0) continue;
      const p = Math.max(0, Math.min(1, fl.t / fl.flightTime));
      const x = fl.sx + (fl.tx - fl.sx) * p;
      const y = fl.sy + (fl.ty - fl.sy) * p;
      const arcH = Math.sin(p * Math.PI) * 115;
      ctx.save();
      ctx.strokeStyle = fl.evolved ? "rgba(245, 196, 81, 0.55)" : "rgba(52, 211, 153, 0.48)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(fl.tx, fl.ty, fl.radius * (0.4 + 0.6 * p), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.translate(x, y - arcH);
      ctx.rotate(p * Math.PI * 4);
      ctx.fillStyle = "#090C12";
      ctx.fillRect(-6, -6, 12, 12);
      ctx.fillStyle = fl.evolved ? "#F5C451" : "#34D399";
      ctx.fillRect(-4, -4, 8, 8);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(-2, -2, 3, 3);
      ctx.restore();
    }
  }

  _drawDashWakes(ctx, wakes) {
    for (let i = 0; i < wakes.length; i++) {
      const wk = wakes[i];
      const a = Math.max(0, wk.life / wk.maxLife);
      ctx.save();
      ctx.translate(wk.x, wk.y);
      ctx.globalAlpha = a * 0.72;
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, wk.radius);
      g.addColorStop(0, "rgba(94, 234, 212, 0.55)");
      g.addColorStop(0.55, "rgba(192, 86, 255, 0.34)");
      g.addColorStop(1, "rgba(192, 86, 255, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, wk.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawChainLinks(ctx, links) {
    ctx.save();
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      const ens = link.enemies;
      if (ens.length < 2) continue;
      const a = Math.min(1, link.life / 0.6);
      ctx.globalAlpha = a;
      for (let j = 0; j < ens.length; j++) {
        const nextIdx = (j + 1) % ens.length;
        if (ens.length === 2 && j === 1) break;
        const e1 = ens[j];
        const e2 = ens[nextIdx];
        ctx.strokeStyle = "#090C12";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(e1.x, e1.y);
        ctx.lineTo(e2.x, e2.y);
        ctx.stroke();

        ctx.strokeStyle = link.evolved ? "#FF4D6D" : "#E03E4F";
        ctx.lineWidth = 3;
        ctx.setLineDash([7, 5]);
        ctx.lineDashOffset = -this.elapsedSec * 45;
        ctx.beginPath();
        ctx.moveTo(e1.x, e1.y);
        ctx.lineTo(e2.x, e2.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Iron link glints along taut chain
        const mx = (e1.x + e2.x) * 0.5;
        const my = (e1.y + e2.y) * 0.5;
        ctx.fillStyle = link.evolved ? "#F5C451" : "#F2EAD8";
        ctx.fillRect(mx - 2.5, my - 2.5, 5, 5);
      }
    }
    ctx.restore();
  }

  _drawMirrors(ctx, mirrors) {
    ctx.save();
    // Draw crisp refracted laser beams between paired mirrors
    const n = mirrors.length;
    if (n >= 2) {
      const pairs = n === 2 ? [[0, 1]] : [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
      const pulse = 0.65 + Math.sin(this.elapsedSec * 22) * 0.35;
      for (let pi = 0; pi < pairs.length; pi++) {
        const a = mirrors[pairs[pi][0]];
        const b = mirrors[pairs[pi][1]];
        if (!a || !b) continue;
        const fade = Math.min(1, a.life / 0.8);
        ctx.strokeStyle = a.evolved ? "rgba(245, 196, 81, 0.34)" : "rgba(94, 234, 212, 0.32)";
        ctx.lineWidth = (a.evolved ? 11 : 8) * pulse;
        ctx.globalAlpha = fade;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        ctx.strokeStyle = a.evolved ? "#FF4D6D" : "#5EEAD4";
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    // Draw ornate hovering gothic mirrors
    for (let i = 0; i < n; i++) {
      const m = mirrors[i];
      const bob = Math.sin(this.elapsedSec * 4.5 + i * 1.7) * 3;
      ctx.save();
      ctx.translate(Math.round(m.x), Math.round(m.y + bob));
      ctx.globalAlpha = Math.min(1, m.life / 0.8);
      ctx.fillStyle = m.evolved ? "rgba(245, 196, 81, 0.25)" : "rgba(154, 230, 255, 0.24)";
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(this.atlas.icons.mirror, -18, -18, 36, 36);
      ctx.restore();
    }
    ctx.restore();
  }

  _drawGuillotines(ctx, guillotines) {
    for (let i = 0; i < guillotines.length; i++) {
      const g = guillotines[i];
      const p = 1 - Math.max(0, g.hangTimer / (g.maxHang || 0.35));
      ctx.save();
      ctx.translate(Math.round(g.x), Math.round(g.y));
      // Target execution circle on floor
      ctx.strokeStyle = g.evolved ? "#F5C451" : "#E03E4F";
      ctx.fillStyle = "rgba(224, 62, 79, 0.14)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, g.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Hanging colossal iron execution frame & poised angled blade above target
      const bladeY = -72 + p * 12;
      ctx.strokeStyle = "#9AA7B8";
      ctx.lineWidth = 3;
      ctx.strokeRect(-22, -88, 44, 86);
      // Poised diagonal bone-steel blade
      ctx.fillStyle = "#090C12";
      ctx.beginPath();
      ctx.moveTo(-20, bladeY - 12); ctx.lineTo(20, bladeY - 12);
      ctx.lineTo(20, bladeY + 14); ctx.lineTo(-20, bladeY + 2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = g.evolved ? "#F5C451" : "#F2EAD8";
      ctx.beginPath();
      ctx.moveTo(-18, bladeY - 10); ctx.lineTo(18, bladeY - 10);
      ctx.lineTo(18, bladeY + 11); ctx.lineTo(-18, bladeY + 1);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "#E03E4F";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-18, bladeY + 1); ctx.lineTo(18, bladeY + 11);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawBossEffects(ctx, effects) {
    for (let i = 0; i < effects.length; i++) {
      const bf = effects[i];
      ctx.save();
      if (bf.kind === "grave_cage") {
        const p = 1 - Math.max(0, bf.fuse / (bf.maxFuse || 0.9));
        ctx.translate(bf.x, bf.y);
        // Bone spike circle with ONE crystal-clear 75° escape gap!
        const startA = bf.gapAngle + bf.gapHalf;
        const endA = bf.gapAngle - bf.gapHalf + Math.PI * 2;
        ctx.strokeStyle = "rgba(224, 62, 79, 0.35)";
        ctx.lineWidth = 24;
        ctx.beginPath();
        ctx.arc(0, 0, bf.radius, startA, endA);
        ctx.stroke();

        ctx.strokeStyle = p > 0.7 ? "#FFFFFF" : "#F2EAD8";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, bf.radius, startA, endA);
        ctx.stroke();

        // Highlight safe escape gap in faint teal
        ctx.strokeStyle = "rgba(94, 234, 212, 0.65)";
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, bf.radius, bf.gapAngle - bf.gapHalf, bf.gapAngle + bf.gapHalf);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (bf.kind === "singularity") {
        const p = 1 - Math.max(0, bf.life / (bf.maxLife || 1.8));
        ctx.translate(bf.x, bf.y);
        const g = ctx.createRadialGradient(0, 0, 8, 0, 0, bf.radius);
        g.addColorStop(0, "rgba(12, 6, 24, 0.85)");
        g.addColorStop(0.55, `rgba(192, 86, 255, ${(0.18 + p * 0.25).toFixed(3)})`);
        g.addColorStop(1, "rgba(192, 86, 255, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, bf.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#C056FF";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, bf.radius * (1 - p * 0.55), 0, Math.PI * 2);
        ctx.stroke();
        // Swirling gravity arms
        ctx.rotate(-this.elapsedSec * 4.5);
        for (let a = 0; a < 4; a++) {
          const sa = (a / 4) * Math.PI * 2;
          ctx.strokeStyle = "rgba(240, 214, 255, 0.65)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, bf.radius * 0.48, sa, sa + 0.9);
          ctx.stroke();
        }
      } else if (bf.kind === "abyssal_beams") {
        ctx.translate(bf.x, bf.y);
        const charging = bf.chargeTimer > 0;
        for (let k = 0; k < bf.count; k++) {
          const a = bf.angle + (k / bf.count) * Math.PI * 2;
          const ex = Math.cos(a) * bf.length;
          const ey = Math.sin(a) * bf.length;
          if (charging) {
            const cp = 1 - bf.chargeTimer / (bf.maxCharge || 0.9);
            ctx.strokeStyle = `rgba(192, 86, 255, ${(0.35 + cp * 0.55).toFixed(3)})`;
            ctx.lineWidth = 2 + cp * 2;
            ctx.setLineDash([10, 6]);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(ex, ey);
            ctx.stroke();
            ctx.setLineDash([]);
          } else {
            ctx.strokeStyle = "rgba(192, 86, 255, 0.42)";
            ctx.lineWidth = 22;
            ctx.lineCap = "round";
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ex, ey); ctx.stroke();
            ctx.strokeStyle = "#C056FF";
            ctx.lineWidth = 10;
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ex, ey); ctx.stroke();
            ctx.strokeStyle = "#FFFFFF";
            ctx.lineWidth = 4;
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ex, ey); ctx.stroke();
          }
        }
      } else if (bf.kind === "chrono_zone") {
        const p = 1 - Math.max(0, bf.fuse / (bf.maxFuse || 0.85));
        ctx.translate(bf.x, bf.y);
        ctx.fillStyle = `rgba(245, 196, 81, ${(0.1 + p * 0.22).toFixed(3)})`;
        ctx.strokeStyle = "#F5C451";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, bf.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Golden clock-face ticks + sweeping hand!
        for (let h = 0; h < 12; h++) {
          const ha = (h / 12) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ha) * (bf.radius - 10), Math.sin(ha) * (bf.radius - 10));
          ctx.lineTo(Math.cos(ha) * bf.radius, Math.sin(ha) * bf.radius);
          ctx.stroke();
        }
        const handA = -Math.PI / 2 + p * Math.PI * 2;
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(handA) * (bf.radius * 0.78), Math.sin(handA) * (bf.radius * 0.78));
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // --- Casino Chest Volumetric God-Rays & Spinning Gold Coin Fountain ---
  _drawChestCinematicBackdrop(ctx, cc) {
    const W = this.width;
    const H = this.height;
    const cx = W * 0.5;
    const cy = H * 0.46;
    const t = cc.elapsed || 0;
    const rarity = cc.rarity || "common";
    const isJackpot = Boolean(cc.jackpot);
    const rayCol = rarity === "mythic"
      ? "rgba(255, 51, 85, 0.26)"
      : rarity === "rare"
      ? "rgba(192, 86, 255, 0.24)"
      : isJackpot
      ? "rgba(255, 209, 102, 0.28)"
      : "rgba(245, 196, 81, 0.2)";
    const coreCol = rarity === "mythic"
      ? "rgba(255, 209, 102, 0.36)"
      : rarity === "rare"
      ? "rgba(192, 86, 255, 0.34)"
      : "rgba(245, 196, 81, 0.28)";

    ctx.save();
    // Rich dark velvet vignette dim
    const vig = ctx.createRadialGradient(cx, cy, 40, cx, cy, Math.hypot(W, H) * 0.62);
    vig.addColorStop(0, "rgba(8, 10, 16, 0.45)");
    vig.addColorStop(1, "rgba(4, 6, 11, 0.88)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // Stage 2+: Rotating Volumetric Cathedral God-Rays!
    if (t >= 0.72) {
      const openAlpha = Math.min(1, (t - 0.72) / 0.35);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.globalCompositeOperation = "lighter";
      const rayCount = rarity === "mythic" ? 16 : 12;
      const maxR = Math.hypot(W, H) * 0.7;
      for (let i = 0; i < rayCount; i++) {
        const a = (i / rayCount) * Math.PI * 2 + t * (rarity === "mythic" ? 0.55 : 0.32);
        const spread = rarity === "mythic" ? 0.11 : 0.085;
        const grad = ctx.createRadialGradient(0, 0, 12, 0, 0, maxR);
        grad.addColorStop(0, coreCol);
        grad.addColorStop(0.5, rayCol);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = openAlpha * (0.65 + 0.35 * Math.sin(t * 5 + i));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, maxR, a - spread, a + spread);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Lid explosion blinding flash (0.72s -> 1.05s)
      if (t < 1.08) {
        const fA = Math.max(0, 1 - (t - 0.72) / 0.36);
        ctx.fillStyle = rarity === "mythic" ? `rgba(255, 224, 150, ${(fA * 0.52).toFixed(3)})` : `rgba(255, 248, 220, ${(fA * 0.42).toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
      }

      // Fountain of Spinning Golden Soul Coins arcing to the top-center Soul Counter!
      const coins = cc.coins || [];
      for (let i = 0; i < coins.length; i++) {
        const cn = coins[i];
        if (cn.progress < 0 || cn.progress > 1) continue;
        const p = cn.progress;
        const inv = 1 - p;
        // Quadratic Bezier arc from chest -> high fan -> top-center HUD Soul pill
        const x = inv * inv * cn.sx + 2 * inv * p * cn.cx + p * p * cn.tx;
        const y = inv * inv * cn.sy + 2 * inv * p * cn.cy + p * p * cn.ty;
        const spinW = Math.max(2, Math.abs(Math.cos(t * 18 + i * 1.4)) * 9);
        ctx.fillStyle = "rgba(245, 196, 81, 0.35)";
        ctx.beginPath();
        ctx.arc(x, y, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#090C12";
        ctx.fillRect(Math.round(x - spinW * 0.5 - 1), Math.round(y - 6), Math.round(spinW + 2), 12);
        ctx.fillStyle = "#F5C451";
        ctx.fillRect(Math.round(x - spinW * 0.5), Math.round(y - 5), Math.round(spinW), 10);
        ctx.fillStyle = "#FFF8DC";
        ctx.fillRect(Math.round(x - spinW * 0.25), Math.round(y - 3), Math.max(1, Math.round(spinW * 0.5)), 4);
      }
    }
    ctx.restore();
  }

  // --- Cinematic Death Sequence Overlay (white-crimson lethal flash + cold slate-crimson desaturation) ---
  _drawDeathCinematicOverlay(ctx, dc) {
    const W = this.width;
    const H = this.height;
    const t = dc.elapsed || 0;
    ctx.save();
    // 0.00s - 0.14s: Sharp white-crimson lethal flash
    if (t < 0.16) {
      const f = Math.max(0, 1 - t / 0.16);
      ctx.fillStyle = t < 0.06 ? `rgba(255, 240, 242, ${(f * 0.82).toFixed(3)})` : `rgba(224, 62, 79, ${(f * 0.65).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
    // Cold slate-crimson darkening veil deepening over 2.1s
    const fade = Math.min(0.76, Math.max(0, (t - 0.12) / 1.8) * 0.76);
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.08, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.55);
    vig.addColorStop(0, `rgba(20, 12, 18, ${(fade * 0.35).toFixed(3)})`);
    vig.addColorStop(1, `rgba(6, 7, 12, ${(fade + 0.18).toFixed(3)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  _drawPortal(ctx, portal) {
    ctx.save();
    ctx.translate(portal.x, portal.y);
    const t = this.elapsedSec;
    const g = ctx.createRadialGradient(0, 0, 6, 0, 0, 56);
    g.addColorStop(0, "rgba(255, 245, 200, 0.9)");
    g.addColorStop(0.45, "rgba(245, 196, 81, 0.55)");
    g.addColorStop(0.8, "rgba(224, 62, 79, 0.32)");
    g.addColorStop(1, "rgba(13, 17, 24, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 56 + Math.sin(t * 4) * 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#F5C451";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 38, t * 2.4, t * 2.4 + Math.PI * 1.4);
    ctx.stroke();

    ctx.strokeStyle = "#E03E4F";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 28, -t * 3.1, -t * 3.1 + Math.PI * 1.5);
    ctx.stroke();

    ctx.fillStyle = "#090C12";
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(0, 0, 6 + Math.sin(t * 7) * 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '700 10px "Silkscreen", monospace';
    ctx.textAlign = "center";
    ctx.fillStyle = "#090C12";
    ctx.fillText("SANCTUM PORTAL", 1, -49);
    ctx.fillStyle = "#F5C451";
    ctx.fillText("SANCTUM PORTAL", 0, -50);
    ctx.restore();
  }

  _drawSoulOrbs(ctx, orbs, player, camX, camY, viewW, viewH) {
    for (let i = 0; i < orbs.length; i++) {
      const s = orbs[i];
      if (s.x < camX - 40 || s.x > camX + viewW + 40 || s.y < camY - 40 || s.y > camY + viewH + 40) continue;
      const bob = s.magnetSpeed > 10 ? 0 : Math.sin(this.elapsedSec * 6 + s.uid) * 2;
      ctx.save();
      if (s.magnetSpeed > 25) {
        const dx = player.x - s.x;
        const dy = player.y - s.y;
        const d = Math.hypot(dx, dy) || 1;
        const tx = s.x - (dx / d) * Math.min(34, s.magnetSpeed * 0.055);
        const ty = s.y - (dy / d) * Math.min(34, s.magnetSpeed * 0.055);
        const grad = ctx.createLinearGradient(s.x, s.y, tx, ty);
        grad.addColorStop(0, "rgba(245, 196, 81, 0.85)");
        grad.addColorStop(1, "rgba(245, 196, 81, 0)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
      ctx.translate(Math.round(s.x), Math.round(s.y + bob));
      ctx.fillStyle = "rgba(245, 196, 81, 0.34)";
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#090C12";
      ctx.beginPath();
      ctx.moveTo(0, -7); ctx.lineTo(6, 0); ctx.lineTo(0, 7); ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#F5C451";
      ctx.beginPath();
      ctx.moveTo(0, -5); ctx.lineTo(4, 0); ctx.lineTo(0, 5); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(-1, -2, 2, 3);
      ctx.restore();
    }
  }

  _drawDecoys(ctx, decoys) {
    const spr = this.atlas.player;
    for (let i = 0; i < decoys.length; i++) {
      const dec = decoys[i];
      ctx.save();
      ctx.translate(Math.round(dec.x), Math.round(dec.y));
      ctx.globalAlpha = 0.45 + Math.sin(this.elapsedSec * 18) * 0.22;
      ctx.strokeStyle = "#C084FC";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, dec.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.drawImage(spr.ghostIdle[0], -28, -28, 56, 56);
      ctx.restore();
    }
  }

  _drawWisps(ctx, wisps) {
    for (let i = 0; i < wisps.length; i++) {
      const w = wisps[i];
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.fillStyle = "rgba(192, 132, 252, 0.35)";
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#C084FC";
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(-2, -2, 4, 4);
      ctx.restore();
    }
  }

  _drawFamiliars(ctx, familiars) {
    for (let i = 0; i < familiars.length; i++) {
      const f = familiars[i];
      const frames = f.evolved ? this.atlas.ravens.evolved : this.atlas.ravens.normal;
      const frame = frames[Math.floor(this.elapsedSec * 11 + i) % 2];
      const faceRight = Math.cos(f.angle) >= 0;

      if (Math.random() < 0.45) {
        this._spawnParticle({
          x: f.x, y: f.y, vx: -f.vx * 0.14, vy: -f.vy * 0.14,
          size: 3, life: 0.24, color: f.evolved ? "#E03E4F" : "#1E293B", drag: 0.15,
        });
      }
      ctx.save();
      ctx.translate(Math.round(f.x), Math.round(f.y));
      ctx.fillStyle = f.evolved ? "rgba(224, 62, 79, 0.28)" : "rgba(94, 234, 212, 0.22)";
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      if (!faceRight) ctx.scale(-1, 1);
      ctx.drawImage(frame, -16, -16, 32, 32);
      ctx.restore();
    }
  }

  _drawBells(ctx, bells) {
    for (let i = 0; i < bells.length; i++) {
      const b = bells[i];
      const prog = 1 - Math.max(0, b.delay / (b.maxDelay || 0.35));
      const sway = Math.sin(prog * Math.PI * 3) * 0.35;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.strokeStyle = b.evolved ? "rgba(245, 196, 81, 0.45)" : "rgba(242, 234, 216, 0.32)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.translate(0, -34 + prog * 14);
      ctx.rotate(sway);
      ctx.globalAlpha = 0.85;
      ctx.drawImage(this.atlas.icons.bell, -20, -20, 40, 40);
      ctx.restore();
    }
  }

  _drawMortars(ctx, mortars) {
    for (let i = 0; i < mortars.length; i++) {
      const m = mortars[i];
      if (m.t < 0) continue;
      const p = Math.max(0, Math.min(1, m.t / m.flightTime));
      const x = m.sx + (m.tx - m.sx) * p;
      const y = m.sy + (m.ty - m.sy) * p;
      const arcH = Math.sin(p * Math.PI) * 145;

      ctx.save();
      ctx.strokeStyle = m.evolved ? "#F5C451" : "#E03E4F";
      ctx.fillStyle = "rgba(224, 62, 79, 0.09)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(m.tx, m.ty, m.blastRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(m.tx, m.ty, Math.max(8, m.blastRadius * (1 - p)), 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "rgba(6, 9, 14, 0.45)";
      ctx.beginPath();
      ctx.ellipse(x, y, 8, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      const sz = 7 + Math.sin(p * Math.PI) * 5;
      ctx.fillStyle = "#090C12";
      ctx.beginPath();
      ctx.arc(x, y - arcH, sz + 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = m.evolved ? "#F5C451" : "#FF7A3D";
      ctx.beginPath();
      ctx.arc(x, y - arcH, sz, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(x, y - arcH, sz * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawAltars(ctx, altars, camX, camY, viewW, viewH) {
    for (let i = 0; i < altars.length; i++) {
      const a = altars[i];
      if (a.x < camX - 120 || a.x > camX + viewW + 120 || a.y < camY - 120 || a.y > camY + viewH + 120) continue;
      const meta = GOTHIC_ALTARS[a.type] || GOTHIC_ALTARS.blood;
      const pulse = 0.55 + Math.sin(this.elapsedSec * 3.8 + a.uid) * 0.22;

      ctx.save();
      ctx.translate(a.x, a.y);

      // Inscribed summoning circle (radius = 68px)
      ctx.fillStyle = meta.glow.replace(/[\d.]+\)$/, (0.07 + a.progress * 0.14).toFixed(3) + ")");
      ctx.beginPath();
      ctx.arc(0, 0, a.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = meta.color;
      ctx.globalAlpha = 0.35 + pulse * 0.28;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, a.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Rotating compass runes inside circle
      const rot = this.elapsedSec * (0.7 + a.progress * 2.8);
      ctx.globalAlpha = 0.35 + a.progress * 0.5;
      for (let r = 0; r < 4; r++) {
        const ang = rot + (r / 4) * Math.PI * 2;
        const rr = a.radius - 10 - a.progress * 18;
        ctx.fillStyle = meta.color;
        ctx.fillRect(Math.cos(ang) * rr - 2, Math.sin(ang) * rr - 2, 4, 4);
      }

      // Channeling radial progress arc (2.0s fill)
      if (a.progress > 0.005) {
        ctx.globalAlpha = 0.95;
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, a.radius + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * a.progress);
        ctx.stroke();
        ctx.strokeStyle = meta.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, a.radius + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * a.progress);
        ctx.stroke();
      }

      // Ground shadow + 32x32 pixel-art gothic shrine (scaled 2x -> 64x64)
      ctx.globalAlpha = 1;
      ctx.fillStyle = "rgba(6, 9, 14, 0.56)";
      ctx.beginPath();
      ctx.ellipse(0, 22, 24, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      const spr = this.atlas.altars[a.type] || this.atlas.altars.blood;
      const bob = Math.sin(this.elapsedSec * 3 + a.uid) * 1.5;
      ctx.drawImage(spr, -32, Math.round(-36 + bob), 64, 64);

      // Clean floating shrine name tag when player is close
      ctx.font = '700 9px "Silkscreen", monospace';
      ctx.textAlign = "center";
      ctx.fillStyle = "#090C12";
      ctx.fillText(meta.name.toUpperCase(), 1, 41);
      ctx.fillStyle = meta.color;
      ctx.fillText(meta.name.toUpperCase(), 0, 40);

      ctx.restore();
    }
  }

  _drawGarlicCircle(ctx, player, range) {
    ctx.save();
    ctx.translate(player.x, player.y);
    const rot = this.elapsedSec * 0.65;
    const pulse = 0.22 + Math.sin(this.elapsedSec * 3.8) * 0.06;

    // Subtle pulsing dark-teal mist edge
    const g = ctx.createRadialGradient(0, 0, range * 0.55, 0, 0, range);
    g.addColorStop(0, "rgba(94, 234, 212, 0)");
    g.addColorStop(0.85, "rgba(94, 234, 212, 0.05)");
    g.addColorStop(1, "rgba(94, 234, 212, 0.14)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, range, 0, Math.PI * 2);
    ctx.fill();

    // Fine concentric geometric rings
    ctx.strokeStyle = "#5EEAD4";
    ctx.globalAlpha = pulse;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, range, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = pulse * 0.7;
    ctx.lineWidth = 1;
    ctx.setLineDash([7, 9]);
    ctx.beginPath();
    ctx.arc(0, 0, range - 7, rot, rot + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Rotating small compass runes
    ctx.fillStyle = "#5EEAD4";
    ctx.globalAlpha = pulse * 1.4;
    for (let i = 0; i < 8; i++) {
      const a = rot + (i / 8) * Math.PI * 2;
      const rx = Math.cos(a) * (range - 3.5);
      const ry = Math.sin(a) * (range - 3.5);
      ctx.fillRect(Math.round(rx - 1.5), Math.round(ry - 1.5), 3, 3);
    }
    ctx.restore();
  }

  _drawBossSummonCircle(ctx, summon) {
    const p = Math.min(1, summon.progress);
    const col = summon.color || "#E03E4F";
    ctx.save();
    ctx.translate(summon.x, summon.y);
    ctx.strokeStyle = col;
    ctx.fillStyle = "rgba(224, 62, 79, 0.12)";
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 3;
    const r = 88 * (0.4 + p * 0.6);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rotating pentagram/hexagram runes
    ctx.rotate(this.elapsedSec * 2.2);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a1 = (i / 6) * Math.PI * 2;
      const a2 = ((i + 2) / 6) * Math.PI * 2;
      ctx.moveTo(Math.cos(a1) * r, Math.sin(a1) * r);
      ctx.lineTo(Math.cos(a2) * r, Math.sin(a2) * r);
    }
    ctx.stroke();

    // Dark vertical summoning lightning shaft + jagged crackling core
    if (p > 0.35) {
      const beamAlpha = Math.sin(((p - 0.35) / 0.65) * Math.PI);
      ctx.rotate(-this.elapsedSec * 2.2);
      ctx.fillStyle = col;
      ctx.globalAlpha = beamAlpha * 0.42;
      ctx.fillRect(-16, -500, 32, 500);
      ctx.strokeStyle = "#FFFFFF";
      ctx.globalAlpha = beamAlpha * 0.92;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, -500);
      for (let s = 1; s <= 9; s++) {
        const yy = -500 + (s / 9) * 500;
        const xx = s === 9 ? 0 : Math.sin(this.elapsedSec * 28 + s * 4.7) * 14;
        ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawXpOrbs(ctx, orbs, player, camX, camY, viewW, viewH) {
    for (let i = 0; i < orbs.length; i++) {
      const o = orbs[i];
      if (o.x < camX - 48 || o.x > camX + viewW + 48 || o.y < camY - 48 || o.y > camY + viewH + 48) continue;
      const gem = o.value >= 40 ? this.atlas.gems.large : o.value >= 16 ? this.atlas.gems.medium : this.atlas.gems.small;
      const bob = o.magnetSpeed > 5 ? 0 : Math.sin(this.elapsedSec * 5 + o.uid) * 2;
      const fade = o.life < 2 ? Math.max(0.2, o.life / 2) : 1;
      const dw = gem.width * 2;
      const dh = gem.height * 2;

      ctx.save();
      ctx.globalAlpha = fade;
      // Smooth glowing teal comet tail when magnetized!
      if (o.magnetSpeed > 25) {
        const dx = player.x - o.x;
        const dy = player.y - o.y;
        const d = Math.hypot(dx, dy) || 1;
        const tailLen = Math.min(34, o.magnetSpeed * 0.055);
        const tx = o.x - (dx / d) * tailLen;
        const ty = o.y - (dy / d) * tailLen;
        const grad = ctx.createLinearGradient(o.x, o.y, tx, ty);
        grad.addColorStop(0, o.value >= 40 ? "rgba(245, 196, 81, 0.78)" : "rgba(94, 234, 212, 0.78)");
        grad.addColorStop(1, "rgba(94, 234, 212, 0)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = o.value >= 40 ? 5 : 3.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(o.x, o.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }

      ctx.fillStyle = o.value >= 40 ? "rgba(245, 196, 81, 0.25)" : "rgba(94, 234, 212, 0.24)";
      ctx.beginPath();
      ctx.arc(o.x, o.y + bob, dw * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(gem, Math.round(o.x - dw / 2), Math.round(o.y + bob - dh / 2), dw, dh);
      ctx.restore();
    }
  }

  _drawMines(ctx, mines) {
    // Lv.5 twin linked sigil tether
    const drawnPairs = new Set();
    for (let i = 0; i < mines.length; i++) {
      const m = mines[i];
      if (m.pairUid && !drawnPairs.has(m.uid)) {
        const partner = mines.find((o) => o.uid === m.pairUid);
        if (partner) {
          drawnPairs.add(m.uid);
          drawnPairs.add(partner.uid);
          ctx.save();
          ctx.strokeStyle = "#F5C451";
          ctx.globalAlpha = 0.45 + Math.abs(Math.sin(this.elapsedSec * 14)) * 0.4;
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(m.x, m.y);
          ctx.lineTo(partner.x, partner.y);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    for (let i = 0; i < mines.length; i++) {
      const m = mines[i];
      const pct = 1 - Math.max(0, m.fuse / (m.maxFuse || 1.2));
      const pulseFreq = 6 + pct * 22;
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsedSec * pulseFreq);
      const col = pct > 0.55 ? "#E03E4F" : "#F5C451";

      ctx.save();
      ctx.translate(m.x, m.y);

      // Inscribed gothic runic trap floor sigil
      ctx.fillStyle = pct > 0.55
        ? `rgba(224, 62, 79, ${(0.06 + pct * 0.14).toFixed(3)})`
        : "rgba(245, 196, 81, 0.05)";
      ctx.beginPath();
      ctx.arc(0, 0, m.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.3 + pulse * 0.45;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, m.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Shrinking fuse countdown ring
      ctx.strokeStyle = pct > 0.7 ? "#FFFFFF" : col;
      ctx.globalAlpha = 0.55 + pct * 0.4;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(10, m.radius * (1 - pct * 0.85)), 0, Math.PI * 2);
      ctx.stroke();

      // Rotating inner diamond rune + glowing crimson crystal core
      ctx.rotate(this.elapsedSec * (1.2 + pct * 4));
      ctx.strokeStyle = "#F2EAD8";
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-11, -11, 22, 22);
      ctx.fillStyle = "#090C12";
      ctx.fillRect(-7, -7, 14, 14);
      ctx.fillStyle = pct > 0.65 ? "#FF4D6D" : "#E03E4F";
      ctx.fillRect(-5, -5, 10, 10);
      ctx.fillStyle = pulse > 0.5 ? "#FFFFFF" : "#F5C451";
      ctx.fillRect(-2, -2, 4, 4);

      ctx.restore();
    }
  }

  _drawOrbitWeapons(ctx, player, core) {
    const activeOrbitKeys = new Set();
    for (let i = 0; i < player.weapons.length; i++) {
      const w = player.weapons[i];
      if (w.def.type !== "orbit" || !w.shards) continue;
      const r = core.getWeaponRange(w);
      const evolved = core.isWeaponEvolved(w);

      // Faint ethereal dotted rune ring around hunter
      ctx.save();
      ctx.strokeStyle = evolved ? "rgba(245, 196, 81, 0.3)" : "rgba(94, 234, 212, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.arc(player.x, player.y, r, 0, Math.PI * 2);
      ctx.stroke();
      if (evolved) {
        ctx.strokeStyle = "rgba(224, 62, 79, 0.28)";
        ctx.beginPath();
        ctx.arc(player.x, player.y, r * 0.66, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      for (let j = 0; j < w.shards.length; j++) {
        const s = w.shards[j];
        const innerRing = evolved && j % 2 === 1;
        // Visual counter-rotation on inner ring for Lv.5 Twin Ring while outer matches exact sim shard positions
        const sx = innerRing ? player.x + Math.cos(-s.angle * 1.15) * (r * 0.66) : s.x;
        const sy = innerRing ? player.y + Math.sin(-s.angle * 1.15) * (r * 0.66) : s.y;

        const trailKey = `${i}:${j}`;
        activeOrbitKeys.add(trailKey);
        let tr = this.orbitTrails.get(trailKey);
        if (!tr) { tr = []; this.orbitTrails.set(trailKey, tr); }
        tr.push({ x: sx, y: sy });
        if (tr.length > 8) tr.shift();

        // Smooth curved motion arc trail behind each sigil blade
        if (tr.length > 2) {
          ctx.save();
          ctx.lineCap = "round";
          for (let t = 1; t < tr.length; t++) {
            const frac = t / tr.length;
            ctx.strokeStyle = innerRing ? "#E03E4F" : evolved ? "#F5C451" : "#5EEAD4";
            ctx.globalAlpha = frac * 0.52;
            ctx.lineWidth = 1.5 + frac * 4.5;
            ctx.beginPath();
            ctx.moveTo(tr[t - 1].x, tr[t - 1].y);
            ctx.lineTo(tr[t].x, tr[t].y);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Crackling bridge arc at Lv.5
        if (evolved && j > 0 && j % 2 === 0 && Math.sin(this.elapsedSec * 18 + j) > 0.35) {
          const prevS = w.shards[j - 2] || w.shards[0];
          ctx.save();
          ctx.strokeStyle = "rgba(245, 196, 81, 0.36)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo((sx + prevS.x) * 0.5 + (Math.random() - 0.5) * 10, (sy + prevS.y) * 0.5 + (Math.random() - 0.5) * 10);
          ctx.lineTo(prevS.x, prevS.y);
          ctx.stroke();
          ctx.restore();
        }

        // Rotating pixel-art gothic sigil blade
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate((innerRing ? -s.angle * 1.15 : s.angle) + Math.PI / 2);
        const primary = innerRing ? "#E03E4F" : evolved ? "#F5C451" : "#5EEAD4";
        ctx.fillStyle = innerRing ? "rgba(224, 62, 79, 0.32)" : evolved ? "rgba(245, 196, 81, 0.32)" : "rgba(94, 234, 212, 0.3)";
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();

        // Sharp gothic diamond sigil blade
        ctx.fillStyle = "#090C12";
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(8, 0);
        ctx.lineTo(0, 11);
        ctx.lineTo(-8, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = primary;
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(5, 0);
        ctx.lineTo(0, 8);
        ctx.lineTo(-5, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(-1.5, -6, 3, 9);
        ctx.restore();
      }
    }
    for (const k of this.orbitTrails.keys()) {
      if (!activeOrbitKeys.has(k)) this.orbitTrails.delete(k);
    }
  }

  _drawAfterimages(ctx) {
    const spr = this.atlas.player;
    const dw = spr.w * 2;
    const dh = spr.h * 2;
    for (let i = 0; i < MAX_AFTERIMAGES; i++) {
      const ai = this.afterimages[i];
      if (!ai.active) continue;
      const a = Math.max(0, ai.life / ai.maxLife);
      ctx.save();
      ctx.translate(Math.round(ai.x), Math.round(ai.y));
      if (!ai.facingRight) ctx.scale(-1, 1);
      // Crimson rim silhouette behind bone-white spectral figure
      ctx.globalAlpha = a * 0.5;
      ctx.drawImage(spr.crimsonGhostRun[ai.frameIdx % 4], Math.round(-dw / 2 - 2), Math.round(-dh / 2), dw, dh);
      ctx.globalAlpha = a * 0.58;
      ctx.drawImage(spr.ghostRun[ai.frameIdx % 4], Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
      ctx.restore();
    }
  }

  _drawPlayer(ctx, p, ext, isTitle, lanternFactor, deathCinematic = null) {
    if (deathCinematic) {
      // Dramatic collapsed dark cloak & dying scarf silhouette on lethal strike
      ctx.save();
      ctx.translate(Math.round(p.x), Math.round(p.y + 8));
      const tilt = Math.min(1, (deathCinematic.elapsed || 0) / 0.45);
      ctx.fillStyle = "rgba(6, 9, 14, 0.7)";
      ctx.beginPath();
      ctx.ellipse(0, 12, 22, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(tilt * (this.playerFacingRight ? 1.38 : -1.38));
      ctx.globalAlpha = Math.max(0.35, 1 - (deathCinematic.elapsed || 0) * 0.25);
      const spr = this.atlas.player;
      ctx.drawImage(spr.idleFrames[0], -28, -28, 56, 56);
      ctx.restore();
      return;
    }
    const isDashing = Boolean(ext && ext.dashTimer > 0);
    const hasSanctuary = Boolean(ext && ext.buffs.sanctuary > 0);
    const hasBlood = Boolean(ext && ext.buffs.blood > 0);
    const strobe = !isTitle && !isDashing && !hasSanctuary && p.invincible && Math.floor(this.elapsedSec * 20) % 2 === 0 ? 0.42 : 1;

    const spr = this.atlas.player;
    const frameIdx = this.playerMoving || isDashing
      ? Math.floor(this.elapsedSec * (isDashing ? 16 : 9.5)) % 4
      : Math.floor(this.elapsedSec * 2.4) % 2;
    const img = (this.playerMoving || isDashing) ? spr.runFrames[frameIdx] : spr.idleFrames[frameIdx];
    const dw = spr.w * 2; // 28x28 -> 56x56 crisp pixel art
    const dh = spr.h * 2;

    // 1. Diegetic Shadowstep Dash recharge arc beneath feet (invisible when ready!)
    if (!isTitle && ext && ext.dashCooldown > 0.02) {
      const readyPct = 1 - Math.min(1, ext.dashCooldown / ext.dashMaxCooldown);
      ctx.save();
      ctx.translate(Math.round(p.x), Math.round(p.y + 22));
      ctx.strokeStyle = "rgba(13, 17, 24, 0.72)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 17, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.strokeStyle = "#5EEAD4";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 17, Math.PI * 0.15, Math.PI * 0.15 + Math.PI * 0.7 * readyPct);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Sanctuary Aegis, Obsidian Buckler, Gargoyle Heart, Bloodied Metronome & Blood Frenzy
    if (!isTitle && ext && ext.gargoyleActive) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.strokeStyle = "rgba(242, 234, 216, 0.55)";
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 30, -this.elapsedSec, -this.elapsedSec + Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (!isTitle && ext && ext.relicSet?.has("bloodied_metronome") && ext.metronomePhase < 1.0) {
      ctx.save();
      ctx.translate(p.x, p.y);
      const beatA = 1 - ext.metronomePhase;
      ctx.strokeStyle = `rgba(224, 62, 79, ${(0.35 + beatA * 0.55).toFixed(3)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 24 + ext.metronomePhase * 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (!isTitle && ext && ext.relicSet?.has("obsidian_buckler") && ext.bucklerTimer <= 0) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.strokeStyle = "rgba(94, 234, 212, 0.55)";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, 27, this.elapsedSec * 1.4, this.elapsedSec * 1.4 + Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (!isTitle && hasSanctuary) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.strokeStyle = "#F5C451";
      ctx.fillStyle = "rgba(245, 196, 81, 0.14)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 32 + Math.sin(this.elapsedSec * 10) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    if (!isTitle && hasBlood) {
      ctx.save();
      for (let k = 0; k < 4; k++) {
        const a = this.elapsedSec * 6.5 + (k / 4) * Math.PI * 2;
        const bx = p.x + Math.cos(a) * 28;
        const by = p.y + Math.sin(a) * 24;
        ctx.fillStyle = k % 2 === 0 ? "#E03E4F" : "#FF7A88";
        ctx.fillRect(Math.round(bx - 2), Math.round(by - 2), 4, 4);
      }
      ctx.restore();
    }

    // 3. Procedural 7-Segment Verlet Crimson Scarf (drawn behind sprite when facing right)
    if (this.scarfInitialized) {
      ctx.save();
      ctx.globalAlpha = strobe;
      // Dark shadow edge (#8A1C2A)
      ctx.strokeStyle = "#8A1C2A";
      ctx.lineWidth = 6;
      ctx.lineCap = "square";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(Math.round(this.scarf[0].x), Math.round(this.scarf[0].y + 1));
      for (let i = 1; i < SCARF_NODES; i++) {
        ctx.lineTo(Math.round(this.scarf[i].x), Math.round(this.scarf[i].y + 1));
      }
      ctx.stroke();
      // Main crimson pixel scarf (#E03E4F) tapering slightly at tip
      ctx.strokeStyle = "#E03E4F";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(Math.round(this.scarf[0].x), Math.round(this.scarf[0].y));
      for (let i = 1; i < SCARF_NODES; i++) {
        ctx.lineTo(Math.round(this.scarf[i].x), Math.round(this.scarf[i].y));
      }
      ctx.stroke();
      ctx.restore();
    }

    // 4. Witch-Hunter Sprite with Cast/Dash Micro-Squash & Shadow
    ctx.save();
    ctx.translate(Math.round(p.x), Math.round(p.y));
    ctx.globalAlpha = strobe;

    // Ground elliptical shadow
    ctx.fillStyle = "rgba(6, 9, 14, 0.56)";
    ctx.beginPath();
    ctx.ellipse(0, 22, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle micro-squash/lean on dash or heavy fire
    let sx = this.playerFacingRight ? 1 : -1;
    let sy = 1;
    if (isDashing) {
      sx *= 1.14;
      sy = 0.88;
    } else if (this.heroRecoilTimer > 0) {
      const k = this.heroRecoilTimer / 0.1;
      sx *= 1 + k * 0.06;
      sy = 1 - k * 0.05;
    }
    ctx.scale(sx, sy);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);

    // Warm lantern glass sparkle on hero's held lantern
    if (lanternFactor > 0.05) {
      const lx = spr.lanternOffsetX * 2;
      const ly = spr.lanternOffsetY * 2;
      ctx.fillStyle = `rgba(255, 240, 180, ${(0.35 * lanternFactor).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(lx, ly, 8 * lanternFactor, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawEnemy(ctx, e, player) {
    const sprite = this.atlas.enemies[e.id] || this.atlas.enemies.bat;
    const frameIdx = Math.floor(this.elapsedSec * (e.boss ? 3.2 : 5.8) + e.uid * 0.7) % 2;
    const flashLeft = this.hitFlashFrames.get(e.uid) || 0;
    const img = flashLeft > 0 ? sprite.flash[frameIdx] : sprite.frames[frameIdx];

    const pxScale = e.boss ? (e.size >= 60 ? 4 : 3) : e.miniboss ? 3 : e.size >= 24 ? 3 : 2.5;
    const dw = Math.round(sprite.w * pxScale);
    const dh = Math.round(sprite.h * pxScale);
    const faceRight = player.x >= e.x;
    const rec = this.enemyRecoil.get(e.uid);
    const rx = rec ? rec.ox : 0;
    const ry = rec ? rec.oy : 0;
    const sq = rec ? rec.squash : 0;

    ctx.save();
    ctx.translate(Math.round(e.x + rx), Math.round(e.y + ry));

    // Mini-Boss Telegraphed Lane Arrow / Ground-Slam Ring
    if (e.miniboss && e.telegraphTimer > 0) {
      ctx.save();
      if (e.telegraphKind === "lane") {
        ctx.rotate(e.telegraphAngle);
        ctx.fillStyle = "rgba(224, 62, 79, 0.24)";
        ctx.strokeStyle = "#E03E4F";
        ctx.lineWidth = 2;
        ctx.fillRect(0, -16, 210, 32);
        ctx.strokeRect(0, -16, 210, 32);
        ctx.fillStyle = "#FF7A88";
        ctx.beginPath();
        ctx.moveTo(222, 0); ctx.lineTo(198, -14); ctx.lineTo(198, 14); ctx.closePath(); ctx.fill();
      } else {
        const p = 1 - Math.max(0, e.telegraphTimer / 0.62);
        ctx.strokeStyle = e.type?.color || "#E03E4F";
        ctx.fillStyle = "rgba(224, 62, 79, 0.12)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 155, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(0, 0, 155 * p, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Boss crimson/ice aura ring + Phase 2 Enrage shimmer + Reaper 52px Rush Corridor Telegraph
    if (e.boss) {
      const p2 = e.phase === 2;
      const auraR = e.size + (p2 ? 20 : 14) + Math.sin(this.elapsedSec * (p2 ? 7 : 4)) * 4;
      ctx.save();
      ctx.strokeStyle = p2
        ? "rgba(245, 196, 81, 0.85)"
        : e.type?.iceQueen ? "rgba(154, 230, 255, 0.62)" : "rgba(224, 62, 79, 0.62)";
      ctx.fillStyle = p2
        ? "rgba(224, 62, 79, 0.18)"
        : e.type?.iceQueen ? "rgba(154, 230, 255, 0.1)" : "rgba(224, 62, 79, 0.1)";
      ctx.lineWidth = p2 ? 3.5 : 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Reaper Crescent Scythe Rush 52px glowing crimson corridor telegraph!
      if (e.telegraphTimer > 0 && e.telegraphKind === "reaper_rush") {
        ctx.save();
        ctx.rotate(e.telegraphAngle);
        ctx.fillStyle = "rgba(224, 62, 79, 0.28)";
        ctx.strokeStyle = "#FF4D6D";
        ctx.lineWidth = 2.5;
        ctx.fillRect(0, -26, 260, 52);
        ctx.strokeRect(0, -26, 260, 52);
        ctx.fillStyle = "#FFF0C2";
        ctx.beginPath();
        ctx.moveTo(276, 0); ctx.lineTo(246, -18); ctx.lineTo(246, 18); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else if (e.telegraphTimer > 0) {
        const p = 1 - Math.max(0, e.telegraphTimer / 0.75);
        ctx.strokeStyle = "#F5C451";
        ctx.globalAlpha = 0.4 + p * 0.55;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, auraR + 10 + p * 28, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Bomber expanding red detonation radius telegraph
    if (e.bomber && e.fuseArmed) {
      const pct = Math.min(1, e.fuseTimer / (e.type.fuseTime || 1.4));
      const br = e.type.blastRadius || 120;
      ctx.save();
      ctx.fillStyle = `rgba(224, 62, 79, ${(0.08 + pct * 0.16).toFixed(3)})`;
      ctx.strokeStyle = "#E03E4F";
      ctx.globalAlpha = 0.55 + Math.abs(Math.sin(this.elapsedSec * (12 + pct * 18))) * 0.4;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(e.size, br * pct), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Wolf crimson dash trail
    if (e.dasher && e.dashActive > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(224, 62, 79, 0.72)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-Math.cos(e.dashAngle) * 46, -Math.sin(e.dashAngle) * 46);
      ctx.stroke();
      ctx.restore();
    }

    // Ground shadow
    ctx.fillStyle = "rgba(6, 9, 14, 0.48)";
    ctx.beginPath();
    ctx.ellipse(0, dh * 0.38, Math.max(10, e.size * 0.85), Math.max(4, e.size * 0.34), 0, 0, Math.PI * 2);
    ctx.fill();

    // Sprite with squash-stretch pop on hit
    ctx.save();
    if (e.id === "ghost") ctx.globalAlpha = 0.72;
    if (e.isBossEcho) {
      ctx.globalAlpha = 0.55 + Math.sin(this.elapsedSec * 16 + e.uid) * 0.2;
    }
    if (e.illusionist && e.isClone) {
      ctx.globalAlpha = 0.5 + Math.sin(this.elapsedSec * 24 + e.uid) * 0.22;
      ctx.translate(Math.sin(this.elapsedSec * 32 + e.uid) * 2.2, 0);
    }
    ctx.scale((faceRight ? 1 : -1) * (1 + sq), 1 - sq * 0.7);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
    ctx.restore();

    // Subtle emerald Blight aura on infected enemies
    if (e.blightTimer > 0 && flashLeft <= 0) {
      ctx.save();
      ctx.strokeStyle = e.blightEvolved ? "rgba(245, 196, 81, 0.78)" : "rgba(52, 211, 153, 0.75)";
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, e.size + 4, this.elapsedSec * 2, this.elapsedSec * 2 + Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Visible blue-white ice crystals crusted over slowed enemies
    if (e.slowTimer > 0 && flashLeft <= 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(154, 230, 255, 0.82)";
      ctx.fillStyle = "rgba(154, 230, 255, 0.45)";
      ctx.lineWidth = 1.5;
      const r = e.size * 0.75;
      for (let c = 0; c < 3; c++) {
        const a = c * 2.1 + (e.uid % 5) * 0.4;
        const cx = Math.cos(a) * r;
        const cy = Math.sin(a) * r * 0.65;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 5);
        ctx.lineTo(cx + 3.5, cy);
        ctx.lineTo(cx, cy + 5);
        ctx.lineTo(cx - 3.5, cy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    if (flashLeft > 0) {
      if (flashLeft <= 1) this.hitFlashFrames.delete(e.uid);
      else this.hitFlashFrames.set(e.uid, flashLeft - 1);
    }

    // Golem spectral shield ring
    if (e.shielded && e.shieldHp > 0) {
      const shieldMax = (e.type.shieldHp || 60) * (e.maxHp / Math.max(1, e.type.hp));
      const spct = Math.max(0.08, Math.min(1, e.shieldHp / Math.max(1, shieldMax)));
      ctx.save();
      ctx.strokeStyle = "#5EEAD4";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, e.size + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * spct);
      ctx.stroke();
      ctx.restore();
    }

    // Compact gothic HP bar for damaged non-boss enemies
    if (!e.boss && e.hp < e.maxHp) {
      const pct = Math.max(0, e.hp / e.maxHp);
      const bw = 28;
      const by = Math.round(-dh / 2) - 8;
      ctx.fillStyle = "#090C12";
      ctx.fillRect(-bw / 2 - 1, by - 1, bw + 2, 5);
      ctx.fillStyle = "#E03E4F";
      ctx.fillRect(-bw / 2, by, Math.round(bw * pct), 3);
    }

    ctx.restore();
  }

  _drawProjectiles(ctx, projectiles) {
    const alive = new Set();
    for (let i = 0; i < projectiles.length; i++) {
      const pr = projectiles[i];
      const evolved = pr.level >= 5;
      alive.add(pr.uid);

      let tr = this.projTrails.get(pr.uid);
      if (!tr) { tr = []; this.projTrails.set(pr.uid, tr); }
      tr.push({ x: pr.x, y: pr.y });
      if (tr.length > 8) tr.shift();

      // 1. Draw weapon-specific kinetic trail
      if (tr.length > 1) {
        ctx.save();
        ctx.lineCap = "round";
        if (pr.homing) {
          // Arcane Wand: smooth 8-point tapered spectral-teal / violet (Lv.5 twin-helix gold-teal) comet ribbon
          for (let t = 1; t < tr.length; t++) {
            const frac = t / tr.length;
            ctx.strokeStyle = evolved ? (t % 2 === 0 ? "#F5C451" : "#5EEAD4") : (t % 2 === 0 ? "#5EEAD4" : "#A78BFA");
            ctx.globalAlpha = frac * 0.78;
            ctx.lineWidth = 1.5 + frac * (evolved ? 7.5 : 5.5);
            ctx.beginPath();
            ctx.moveTo(tr[t - 1].x, tr[t - 1].y);
            ctx.lineTo(tr[t].x, tr[t].y);
            ctx.stroke();
          }
          if (Math.random() < 0.35) {
            this._spawnParticle({
              x: pr.x + (Math.random() - 0.5) * 4, y: pr.y + (Math.random() - 0.5) * 4,
              vx: -pr.vx * 0.08, vy: -pr.vy * 0.08,
              size: 2, life: 0.22, color: evolved ? "#F5C451" : "#E8FFF9", drag: 0.2,
            });
          }
        } else if (pr.id === "knife") {
          // Silver Knife: bright white / crimson motion-blur speedlines
          const tail = tr[0];
          const grad = ctx.createLinearGradient(pr.x, pr.y, tail.x, tail.y);
          grad.addColorStop(0, evolved ? "rgba(255, 77, 109, 0.9)" : "rgba(255, 255, 255, 0.85)");
          grad.addColorStop(1, "rgba(255, 255, 255, 0)");
          ctx.strokeStyle = grad;
          ctx.lineWidth = evolved ? 4 : 2.6;
          ctx.beginPath();
          ctx.moveTo(pr.x, pr.y);
          ctx.lineTo(tail.x, tail.y);
          ctx.stroke();
        } else if (pr.id === "mirror_lance") {
        // Mirror Cloak piercing silver-cyan counter-lance
        ctx.fillStyle = "#090C12";
        ctx.fillRect(-18, -4.5, 36, 9);
        ctx.fillStyle = "#5EEAD4";
        ctx.fillRect(-16, -3, 32, 6);
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(-8, -1.5, 22, 3);
      } else if (pr.id === "crossbow") {
          const tail = tr[0];
          const grad = ctx.createLinearGradient(pr.x, pr.y, tail.x, tail.y);
          grad.addColorStop(0, "#FFFFFF");
          grad.addColorStop(0.45, evolved ? "#E03E4F" : "#9AE6FF");
          grad.addColorStop(1, "rgba(154, 230, 255, 0)");
          ctx.strokeStyle = grad;
          ctx.lineWidth = evolved ? 5.5 : 3.5;
          ctx.beginPath();
          ctx.moveTo(pr.x, pr.y);
          ctx.lineTo(tail.x, tail.y);
          ctx.stroke();
        } else if (pr.id === "retro_blaster") {
          // Twin Revolver: ultra-bright silver-gold (Lv.5 arcane-gold + violet) tracer streak
          const tail = tr[0];
          const grad = ctx.createLinearGradient(pr.x, pr.y, tail.x, tail.y);
          grad.addColorStop(0, "#FFFFFF");
          grad.addColorStop(0.4, evolved ? "#F5C451" : "#FDE68A");
          grad.addColorStop(1, evolved ? "rgba(167, 139, 250, 0)" : "rgba(245, 196, 81, 0)");
          ctx.strokeStyle = grad;
          ctx.lineWidth = evolved ? 5 : 3.2;
          ctx.beginPath();
          ctx.moveTo(pr.x, pr.y);
          ctx.lineTo(tail.x, tail.y);
          ctx.stroke();
        } else if (pr.boomerang) {
          // Bone Glaive: curved wind-crescent afterimage trail
          for (let t = 1; t < tr.length; t++) {
            const frac = t / tr.length;
            ctx.strokeStyle = evolved ? "#F5C451" : "#E03E4F";
            ctx.globalAlpha = frac * 0.42;
            ctx.lineWidth = frac * (evolved ? 12 : 8);
            ctx.beginPath();
            ctx.moveTo(tr[t - 1].x, tr[t - 1].y);
            ctx.lineTo(tr[t].x, tr[t].y);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 2. Draw crisp weapon projectile core
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.rotate(pr.boomerang ? this.elapsedSec * 19 : pr.angle);

      if (pr.boomerang) {
        // Spinning 3-bladed curved bone-and-crimson scythe/glaive
        ctx.strokeStyle = evolved ? "rgba(245, 196, 81, 0.48)" : "rgba(242, 234, 216, 0.3)";
        ctx.lineWidth = evolved ? 4 : 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, evolved ? 18 : 15, 0, Math.PI * 2);
        ctx.stroke();
        for (let b = 0; b < 3; b++) {
          ctx.save();
          ctx.rotate((b / 3) * Math.PI * 2);
          ctx.fillStyle = "#090C12";
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(12, -10, 17, 2);
          ctx.quadraticCurveTo(8, 2, 0, 0);
          ctx.fill();
          ctx.fillStyle = evolved ? "#F5C451" : "#F2EAD8";
          ctx.beginPath();
          ctx.moveTo(2, 0);
          ctx.quadraticCurveTo(11, -7, 15, 1);
          ctx.quadraticCurveTo(8, 1, 2, 0);
          ctx.fill();
          ctx.fillStyle = "#E03E4F";
          ctx.fillRect(10, -4, 4, 2);
          ctx.restore();
        }
        ctx.fillStyle = "#090C12";
        ctx.fillRect(-4, -4, 8, 8);
        ctx.fillStyle = evolved ? "#F5C451" : "#E03E4F";
        ctx.fillRect(-2, -2, 4, 4);
      } else if (pr.id === "mirror_lance") {
        // Mirror Cloak piercing silver-cyan counter-lance
        ctx.fillStyle = "#090C12";
        ctx.fillRect(-18, -4.5, 36, 9);
        ctx.fillStyle = "#5EEAD4";
        ctx.fillRect(-16, -3, 32, 6);
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(-8, -1.5, 22, 3);
      } else if (pr.id === "crossbow") {
        ctx.fillStyle = "#090C12";
        ctx.fillRect(-15, -3.5, 30, 7);
        ctx.fillStyle = evolved ? "#E03E4F" : "#9AE6FF";
        ctx.fillRect(-13, -2, 26, 4);
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(-2, -1, 14, 2);
      } else if (pr.id === "retro_blaster") {
        // Heavy silver-gold bullet core
        ctx.fillStyle = "#090C12";
        ctx.fillRect(-10, -3.5, 20, 7);
        ctx.fillStyle = evolved ? "#F5C451" : "#FDE68A";
        ctx.fillRect(-8, -2, 16, 4);
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, -1, 8, 2);
      } else if (pr.homing) {
        // Faceted glowing arcane star core
        ctx.fillStyle = evolved ? "rgba(245, 196, 81, 0.36)" : "rgba(94, 234, 212, 0.34)";
        ctx.beginPath();
        ctx.arc(0, 0, evolved ? 14 : 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.rotate(this.elapsedSec * 9);
        ctx.fillStyle = "#090C12";
        ctx.fillRect(-6, -6, 12, 12);
        ctx.fillStyle = evolved ? "#F5C451" : "#5EEAD4";
        ctx.beginPath();
        ctx.moveTo(0, -9); ctx.lineTo(3, -3); ctx.lineTo(9, 0); ctx.lineTo(3, 3);
        ctx.lineTo(0, 9); ctx.lineTo(-3, 3); ctx.lineTo(-9, 0); ctx.lineTo(-3, -3);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(-2, -2, 4, 4);
      } else {
        // Razor-sharp angled bone-steel pixel dagger
        ctx.fillStyle = "#090C12";
        ctx.beginPath();
        ctx.moveTo(14, 0); ctx.lineTo(-4, -5); ctx.lineTo(-10, -2); ctx.lineTo(-10, 2); ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = evolved ? "#FF4D6D" : "#F2EAD8";
        ctx.beginPath();
        ctx.moveTo(12, 0); ctx.lineTo(-3, -3); ctx.lineTo(-3, 3);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(-1, -1, 10, 2);
        ctx.fillStyle = evolved ? "#F5C451" : "#E03E4F";
        ctx.fillRect(-9, -1.5, 5, 3);
      }
      ctx.restore();
    }

    for (const uid of this.projTrails.keys()) {
      if (!alive.has(uid)) this.projTrails.delete(uid);
    }
  }

  // --- Calligraphic Whip, Recursive Forked Lightning, Crystal Nova, Braided Siphon, Mine Blast ---
  _drawWeaponFx(ctx, layer) {
    for (let i = 0; i < MAX_WEAPON_FX; i++) {
      const fx = this.weaponFx[i];
      if (!fx.active) continue;
      const isGround = fx.kind === "nova" || fx.kind === "garlic_pulse" || fx.kind === "ring";
      if ((layer === "ground") !== isGround) continue;

      const a = Math.max(0, fx.life / fx.maxLife);
      const p = 1 - a; // progress 0 -> 1
      ctx.save();

      if (fx.kind === "whip") {
        // ZERO symmetrical ovals! Handcrafted calligraphic Bezier whip lash (180ms)
        if (fx.evolved) {
          // Lv.5 CRIMSON RING: 360° twin-layered serrated crimson hurricane slash ring
          const r = fx.range;
          const spin = p * 2.8;
          ctx.translate(fx.x, fx.y);
          // Outer dark-blood spiraling shockwave arcs
          for (let k = 0; k < 3; k++) {
            const sa = spin + (k / 3) * Math.PI * 2;
            ctx.strokeStyle = "#A4133C";
            ctx.globalAlpha = a * 0.85;
            ctx.lineWidth = (14 * a + 3);
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.arc(0, 0, r * (0.86 + p * 0.14), sa, sa + 1.55);
            ctx.stroke();

            ctx.strokeStyle = "#FF4D6D";
            ctx.globalAlpha = a;
            ctx.lineWidth = (7 * a + 2);
            ctx.beginPath();
            ctx.arc(0, 0, r * (0.9 + p * 0.1), sa + 0.1, sa + 1.4);
            ctx.stroke();

            // Bright white shock-edge flash on early frames
            if (p < 0.45) {
              ctx.strokeStyle = "#FFFFFF";
              ctx.globalAlpha = (1 - p / 0.45) * 0.95;
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.arc(0, 0, r * 0.96, sa + 0.25, sa + 1.25);
              ctx.stroke();
            }
          }
          // Inner serrated counter-ring
          ctx.strokeStyle = "#F5C451";
          ctx.globalAlpha = a * 0.82;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          for (let s = 0; s <= 36; s++) {
            const ang = -spin * 1.4 + (s / 36) * Math.PI * 2;
            const jag = s % 2 === 0 ? r * 0.72 : r * 0.62;
            const px = Math.cos(ang) * jag;
            const py = Math.sin(ang) * jag;
            if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.stroke();
        } else {
          // Base Whip: blistering tapered calligraphic whip-crack to both sides with curve variance
          const curveFlip = fx.seed >= 0 ? 1 : -1;
          const reach = Math.min(1, p * 3.8); // shoots outward rapidly in frames 1-3!
          for (const dir of [-1, 1]) {
            ctx.save();
            ctx.translate(fx.x, fx.y);
            ctx.scale(dir, dir === 1 ? curveFlip : -curveFlip);

            const len = fx.range * reach;
            const tipSnap = Math.sin(p * Math.PI) * 18;
            // Tapered Bezier ribbon (thick mid-sweep snapping to razor tip)
            const drawRibbon = (col, widthScale, alpha) => {
              ctx.fillStyle = col;
              ctx.globalAlpha = alpha;
              ctx.beginPath();
              ctx.moveTo(10, -2);
              ctx.bezierCurveTo(len * 0.34, -26 * widthScale, len * 0.72, -16 * widthScale - tipSnap * 0.3, len + 4, -tipSnap);
              ctx.bezierCurveTo(len * 0.74, -4 * widthScale - tipSnap * 0.2, len * 0.34, -10 * widthScale, 10, 3);
              ctx.closePath();
              ctx.fill();
            };

            // Layer 1: Dark-blood outer afterimage
            drawRibbon("#A4133C", 1.25 * a + 0.25, a * 0.78);
            // Layer 2: Blazing crimson lash
            drawRibbon("#FF4D6D", 0.9 * a + 0.15, a * 0.95);
            // Layer 3: Blinding bone-white kinetic core whip-crack (strongest in frames 1-4)
            if (p < 0.65) {
              const coreA = Math.min(1, (1 - p / 0.65) * 1.4);
              ctx.strokeStyle = "#FFFFFF";
              ctx.globalAlpha = coreA;
              ctx.lineWidth = Math.max(1.5, 4.2 * coreA);
              ctx.lineCap = "round";
              ctx.beginPath();
              ctx.moveTo(12, 0);
              ctx.bezierCurveTo(len * 0.35, -17, len * 0.72, -10 - tipSnap * 0.25, len + 5, -tipSnap);
              ctx.stroke();
            }
            // Faint counter-whip slash streak
            ctx.strokeStyle = "#FF4D6D";
            ctx.globalAlpha = a * 0.45;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(22, 10);
            ctx.quadraticCurveTo(len * 0.58, 20, len * 0.92, 4);
            ctx.stroke();

            ctx.restore();
          }
        }
      } else if (fx.kind === "lightning" && Array.isArray(fx.extra)) {
        // Multi-segment jagged recursive forked lightning bolts from sky -> targets -> chains
        const drawBolt = (x0, y0, x1, y1, depth, seed, widthMul) => {
          const segs = depth === 0 ? 7 : 4;
          const pts = [{ x: x0, y: y0 }];
          const dx = x1 - x0;
          const dy = y1 - y0;
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;
          for (let s = 1; s < segs; s++) {
            const frac = s / segs;
            const jitter = (Math.sin(seed * 13.7 + s * 7.3) * 0.5 + Math.cos(seed * 5.1 + s * 11.9) * 0.5) * (depth === 0 ? 28 : 16);
            pts.push({ x: x0 + dx * frac + nx * jitter, y: y0 + dy * frac + ny * jitter });
          }
          pts.push({ x: x1, y: y1 });

          // 3-layer stroke: wide pale glow + crisp mid-bolt + blinding #FFFFFF core
          const layers = fx.evolved
            ? [
                { col: "rgba(245, 196, 81, 0.38)", w: 14 * widthMul },
                { col: "#FDE68A", w: 5.5 * widthMul },
                { col: "#FFFFFF", w: 2.4 * widthMul },
              ]
            : [
                { col: "rgba(94, 234, 212, 0.36)", w: 12 * widthMul },
                { col: "#38BDF8", w: 4.5 * widthMul },
                { col: "#FFFFFF", w: 2.0 * widthMul },
              ];
          ctx.lineCap = "round";
          ctx.lineJoin = "miter";
          for (let l = 0; l < layers.length; l++) {
            ctx.strokeStyle = layers[l].col;
            ctx.lineWidth = layers[l].w * a;
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
            ctx.stroke();
          }

          // Recursive fork branches off main sky bolt
          if (depth === 0) {
            for (let b = 2; b < pts.length - 1; b += 2) {
              const bp = pts[b];
              const fang = Math.atan2(dy, dx) + (b % 4 === 0 ? 0.65 : -0.65);
              const flen = 42 + (b * 9) % 34;
              drawBolt(bp.x, bp.y, bp.x + Math.cos(fang) * flen, bp.y + Math.sin(fang) * flen, 1, seed + b * 3.1, 0.52);
            }
          }
        };

        ctx.globalAlpha = Math.min(1, a * 1.35);
        for (let b = 0; b < fx.extra.length; b++) {
          const chain = fx.extra[b];
          if (!chain || !chain.length) continue;
          const p0 = chain[0];
          // Sky pillar down to primary target
          drawBolt(p0.x + Math.sin(fx.seed + b) * 28, p0.y - 360, p0.x, p0.y, 0, fx.seed + b * 17, fx.evolved ? 1.2 : 1.0);
          // Scorched glowing ground impact circle
          ctx.strokeStyle = fx.evolved ? "#F5C451" : "#9AE6FF";
          ctx.lineWidth = 3 * a;
          ctx.beginPath();
          ctx.arc(p0.x, p0.y, 12 + p * 34, 0, Math.PI * 2);
          ctx.stroke();

          // Chaining arcs to secondary enemies
          for (let c = 1; c < chain.length; c++) {
            drawBolt(chain[c - 1].x, chain[c - 1].y, chain[c].x, chain[c].y, 1, fx.seed + c * 23, 0.72);
          }
        }
      } else if (fx.kind === "nova") {
        // Shattering crystalline ice burst (expanding jagged hexagonal ring + echo)
        const isEcho = Boolean(fx.extra && fx.extra.echo);
        const r = fx.range * (0.18 + p * 0.84);
        ctx.translate(fx.x, fx.y);
        ctx.fillStyle = isEcho
          ? `rgba(235, 250, 255, ${(0.22 * a).toFixed(3)})`
          : `rgba(154, 230, 255, ${(0.14 * a).toFixed(3)})`;
        ctx.strokeStyle = isEcho ? "#FFFFFF" : "#9AE6FF";
        ctx.globalAlpha = a;
        ctx.lineWidth = isEcho ? 5 : 3.5;
        ctx.beginPath();
        const verts = 12;
        for (let v = 0; v <= verts; v++) {
          const ang = (v / verts) * Math.PI * 2 + p * 0.4;
          const rad = v % 2 === 0 ? r : r * 0.86;
          const px = Math.cos(ang) * rad;
          const py = Math.sin(ang) * rad;
          if (v === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Inner swirling frost ring
        ctx.strokeStyle = isEcho ? "#F5C451" : "#5EEAD4";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.kind === "drain" && Array.isArray(fx.extra)) {
        // Wavy crimson-and-spectral-teal energy tether with soul motes flowing BACK into hunter
        ctx.globalAlpha = Math.min(1, a * 1.4);
        for (let j = 0; j < fx.extra.length; j++) {
          const t = fx.extra[j];
          const dx = t.x - fx.x;
          const dy = t.y - fx.y;
          const d = Math.hypot(dx, dy) || 1;
          const nx = -dy / d;
          const ny = dx / d;

          const drawStrand = (col, amp, phaseOff, width) => {
            ctx.strokeStyle = col;
            ctx.lineWidth = width;
            ctx.beginPath();
            ctx.moveTo(fx.x, fx.y);
            for (let s = 1; s <= 8; s++) {
              const frac = s / 8;
              const wave = Math.sin(frac * Math.PI * 3 - this.elapsedSec * 22 + phaseOff) * amp * Math.sin(frac * Math.PI);
              ctx.lineTo(fx.x + dx * frac + nx * wave, fx.y + dy * frac + ny * wave);
            }
            ctx.stroke();
          };

          drawStrand(fx.evolved ? "#F5C451" : "#E03E4F", 10, j * 2, 4.5);
          drawStrand("#5EEAD4", -7, j * 2 + 1.5, 2.2);

          // Glowing soul motes visibly traveling backward from enemy -> hunter's lantern
          for (let m = 0; m < 3; m++) {
            const backFrac = (1 - ((this.elapsedSec * 3.4 + m * 0.33) % 1));
            const mx = fx.x + dx * backFrac;
            const my = fx.y + dy * backFrac;
            ctx.fillStyle = m === 0 ? "#FFFFFF" : "#5EEAD4";
            ctx.beginPath();
            ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
            ctx.fill();
          }

          // Crimson drain halo around victim
          ctx.strokeStyle = "#E03E4F";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(t.x, t.y, 16 + p * 6, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (fx.kind === "mine_blast") {
        // Massive layered detonation: blinding white core + serrated crimson-orange ring
        const r = fx.range * (0.25 + p * 0.85);
        ctx.translate(fx.x, fx.y);
        if (p < 0.38) {
          ctx.fillStyle = "#FFFFFF";
          ctx.globalAlpha = (1 - p / 0.38) * 0.9;
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = a;
        ctx.strokeStyle = "#FF7A3D";
        ctx.lineWidth = 7 * a + 2;
        ctx.beginPath();
        for (let s = 0; s <= 18; s++) {
          const ang = (s / 18) * Math.PI * 2;
          const rr = s % 2 === 0 ? r : r * 0.82;
          if (s === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
          else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.strokeStyle = "#E03E4F";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.kind === "muzzle") {
        // Crisp Twin Revolver muzzle bloom
        ctx.translate(fx.x, fx.y);
        ctx.rotate(fx.angle);
        ctx.globalAlpha = a;
        ctx.fillStyle = fx.evolved ? "#C084FC" : "#F5C451";
        ctx.beginPath();
        ctx.moveTo(18, 0); ctx.lineTo(-2, -9); ctx.lineTo(2, 0); ctx.lineTo(-2, 9);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(3, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === "xslash") {
        // Sharp diagonal X-slash steel glint on knife / glaive hit
        ctx.translate(fx.x, fx.y);
        ctx.rotate(fx.angle);
        ctx.globalAlpha = a;
        ctx.strokeStyle = fx.evolved ? "#F5C451" : "#FFFFFF";
        ctx.lineWidth = 2.5;
        const r = fx.range * (0.7 + p * 0.5);
        ctx.beginPath();
        ctx.moveTo(-r, -r * 0.6); ctx.lineTo(r, r * 0.6);
        ctx.moveTo(-r, r * 0.6); ctx.lineTo(r, -r * 0.6);
        ctx.stroke();
      } else if (fx.kind === "garlic_pulse") {
        ctx.strokeStyle = "#5EEAD4";
        ctx.globalAlpha = a * 0.42;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.range * (0.65 + p * 0.4), 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.kind === "pillar") {
        // Sky-piercing Altar / Boss light pillar
        const w = 36 * a + 8;
        ctx.fillStyle = fx.color;
        ctx.globalAlpha = a * 0.42;
        ctx.fillRect(fx.x - w, fx.y - 680, w * 2, 690);
        ctx.fillStyle = "#FFFFFF";
        ctx.globalAlpha = a * 0.82;
        ctx.fillRect(fx.x - w * 0.28, fx.y - 680, w * 0.56, 690);
      } else if (fx.kind === "censer_arc") {
        ctx.translate(fx.x, fx.y);
        const span = fx.evolved ? Math.PI * 2 : 2.3;
        const start = fx.angle - span * 0.5;
        ctx.strokeStyle = fx.evolved ? "#5EEAD4" : "#FF7A3D";
        ctx.globalAlpha = a * 0.9;
        ctx.lineWidth = (10 * a + 2);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(0, 0, fx.range, start, start + span * Math.min(1, p * 2.2));
        ctx.stroke();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 3 * a;
        ctx.beginPath();
        ctx.arc(0, 0, fx.range, start + 0.15, start + span * Math.min(1, p * 2.2));
        ctx.stroke();
      } else if (fx.kind === "bell_wave") {
        const r = fx.range * (0.12 + p * 0.92);
        ctx.translate(fx.x, fx.y);
        ctx.strokeStyle = fx.evolved ? "#F5C451" : "#F2EAD8";
        ctx.globalAlpha = a * 0.92;
        ctx.lineWidth = 6 * a + 2;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = "#F5C451";
        ctx.globalAlpha = a * 0.55;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.kind === "scythe_wave") {
        ctx.translate(fx.x, fx.y);
        ctx.rotate(fx.angle);
        ctx.strokeStyle = "#E03E4F";
        ctx.globalAlpha = a * 0.85;
        ctx.lineWidth = 14 * a + 3;
        ctx.beginPath();
        ctx.arc(0, 0, fx.range * (0.6 + p * 0.45), -1.3, 1.3);
        ctx.stroke();
        ctx.strokeStyle = "#F2EAD8";
        ctx.lineWidth = 5 * a + 1;
        ctx.beginPath();
        ctx.arc(0, 0, fx.range * (0.64 + p * 0.45), -1.15, 1.15);
        ctx.stroke();
      } else if (fx.kind === "guillotine_slam") {
        // Colossal falling bone-steel guillotine blade + blinding crimson-gold shockwave!
        ctx.translate(fx.x, fx.y);
        const dropY = -120 * Math.max(0, 1 - p * 4.5);
        // Vertical iron slam streak
        ctx.fillStyle = fx.evolved ? "rgba(245, 196, 81, 0.34)" : "rgba(224, 62, 79, 0.32)";
        ctx.globalAlpha = a;
        ctx.fillRect(-20, -140, 40, 150);
        // Slammed colossal bone-steel angled blade
        ctx.fillStyle = "#090C12";
        ctx.beginPath();
        ctx.moveTo(-24, dropY - 22); ctx.lineTo(24, dropY - 22);
        ctx.lineTo(24, dropY + 12); ctx.lineTo(-24, dropY - 2);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = fx.evolved ? "#F5C451" : "#FFFFFF";
        ctx.beginPath();
        ctx.moveTo(-21, dropY - 19); ctx.lineTo(21, dropY - 19);
        ctx.lineTo(21, dropY + 9); ctx.lineTo(-21, dropY - 4);
        ctx.closePath(); ctx.fill();
        // Expanding execution shockwave ring
        ctx.strokeStyle = fx.evolved ? "#F5C451" : "#E03E4F";
        ctx.lineWidth = 6 * a + 2;
        ctx.beginPath();
        ctx.arc(0, 0, fx.range * (0.25 + p * 0.85), 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.kind === "ring") {
        ctx.strokeStyle = fx.color;
        ctx.globalAlpha = a * 0.85;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, 6 + (fx.range - 6) * p, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  _drawParticles(ctx) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.kind === "shell") {
        // Bouncing spinning brass shell casing + floor shadow
        ctx.fillStyle = "rgba(6, 9, 14, 0.4)";
        ctx.fillRect(Math.round(p.x - 2), Math.round(p.y + 1), 4, 2);
        ctx.translate(p.x, p.y - p.z);
        ctx.rotate(p.rot);
        ctx.fillStyle = "#F5C451";
        ctx.fillRect(-2.5, -1, 5, 2.2);
        ctx.fillStyle = "#FFF7D6";
        ctx.fillRect(-1, -1, 2, 1);
      } else if (p.kind === "streak") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size * 0.7;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      } else if (p.kind === "shard") {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.beginPath();
        ctx.moveTo(p.size * 1.8, 0);
        ctx.lineTo(-p.size, -p.size * 0.7);
        ctx.lineTo(-p.size, p.size * 0.7);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(Math.round(p.x - p.size / 2), Math.round(p.y - p.size / 2), p.size, p.size);
      }
      ctx.restore();
    }
  }

  _drawDamageNumbers(ctx) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < MAX_DMG_NUMS; i++) {
      const dn = this.damageNumbers[i];
      if (!dn.active) continue;
      const a = Math.min(1, (dn.life / dn.maxLife) * 1.8);
      const pop = dn.life > dn.maxLife * 0.82 ? 1.22 : 1.0;
      const sz = Math.round((dn.kind === "crit" ? 16 : dn.kind === "callout" ? 13 : 11) * pop);
      ctx.font = `700 ${sz}px "Silkscreen", monospace`;
      ctx.globalAlpha = a;
      ctx.fillStyle = "#090C12";
      ctx.fillText(dn.text, Math.round(dn.x) + 1.5, Math.round(dn.y) + 1.5);
      ctx.fillStyle =
        dn.kind === "crit" ? "#F5C451" :
        dn.kind === "heal" ? "#5EEAD4" :
        dn.kind === "hurt" ? "#E03E4F" :
        dn.kind === "callout" ? "#E8FFF9" : "#F2EAD8";
      ctx.fillText(dn.text, Math.round(dn.x), Math.round(dn.y));
    }
    ctx.restore();
  }

  // --- Half-Resolution Offscreen Dynamic Darkness & Additive Lightmap ---
  _renderDynamicLightmap(ctx, sim, ext, propLights, camX, camY, scale, isTitle, lanternFactor) {
    const lCanvas = this.lightCanvas;
    const lctx = this.lightCtx;
    const lw = lCanvas.width;
    const lh = lCanvas.height;
    const sx = lw / this.width;
    const sy = lh / this.height;
    const toLX = (wx) => (wx - camX + this.shakeX) * scale * sx;
    const toLY = (wy) => (wy - camY + this.shakeY) * scale * sy;
    const toLR = (wr) => wr * scale * sx;

    const [dr, dg, db] = this.stage.darknessRgb;
    const baseDark = isTitle ? Math.min(0.76, this.stage.darknessAlpha + 0.12) : this.stage.darknessAlpha;
    // During world-entry lantern ignition, darkness begins nearly opaque and opens as lanternFactor -> 1
    const darkness = baseDark + (1 - lanternFactor) * (0.96 - baseDark);

    lctx.save();
    lctx.globalCompositeOperation = "source-over";
    lctx.clearRect(0, 0, lw, lh);
    lctx.fillStyle = `rgba(${dr}, ${dg}, ${db}, ${darkness.toFixed(3)})`;
    lctx.fillRect(0, 0, lw, lh);

    // Punch light holes out of ambient darkness
    lctx.globalCompositeOperation = "destination-out";
    const punch = (wx, wy, wr, strength = 1) => {
      const cx = toLX(wx);
      const cy = toLY(wy);
      const r = Math.max(8, toLR(wr));
      if (cx + r < 0 || cx - r > lw || cy + r < 0 || cy - r > lh) return;
      const g = lctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      g.addColorStop(0, `rgba(0,0,0,${strength.toFixed(2)})`);
      g.addColorStop(0.55, `rgba(0,0,0,${(strength * 0.52).toFixed(2)})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      lctx.fillStyle = g;
      lctx.beginPath();
      lctx.arc(cx, cy, r, 0, Math.PI * 2);
      lctx.fill();
    };

    // 1. Hero Held Brass Lantern Spotlight (flickering warmly; +20% wider with Gilded Lantern Relic!)
    const dir = this.playerFacingRight ? 1 : -1;
    const lanternWX = sim.player.x + dir * this.atlas.player.lanternOffsetX * 2;
    const lanternWY = sim.player.y + this.atlas.player.lanternOffsetY * 2;
    const flicker = 1 + Math.sin(this.elapsedSec * 9.3) * 0.028 + Math.sin(this.elapsedSec * 23.1) * 0.015;
    const relicMult = ext && ext.relicSet?.has("gilded_lantern") ? 1.2 : 1;
    if (lanternFactor > 0.02) {
      punch(lanternWX, lanternWY, (isTitle ? 310 : 350) * relicMult * lanternFactor * flicker, 0.96 * lanternFactor);
    }

    // 2. Environmental Glowing Props (mushrooms, crypt candles, tundra rune stones)
    for (let i = 0; i < propLights.length; i++) {
      const wp = propLights[i];
      const f = wp.prop.light.flicker ? 0.9 + Math.sin(this.elapsedSec * 11 + wp.phase) * 0.12 : 1;
      punch(wp.x, wp.y, wp.prop.light.radius * f, 0.52);
    }

    if (!isTitle) {
      // 3. Active Altars, Chests, Sanctum Portal & Burning Ground Pools
      if (ext) {
        for (let i = 0; i < ext.altars.length; i++) {
          const a = ext.altars[i];
          punch(a.x, a.y, 130 + a.progress * 65, 0.78);
        }
        for (let i = 0; i < ext.chests.length; i++) {
          const c = ext.chests[i];
          if (!c.opened) punch(c.x, c.y, c.tier === "mythic" ? 135 : 85, 0.65);
        }
        if (ext.portal) punch(ext.portal.x, ext.portal.y, 190, 0.9);
        for (let i = 0; i < ext.burnZones.length; i++) {
          const bz = ext.burnZones[i];
          punch(bz.x, bz.y, bz.radius * 1.9, 0.75);
        }
      }
      // 4. Bosses & Mines
      for (let i = 0; i < sim.enemies.length; i++) {
        const e = sim.enemies[i];
        if (e.boss) punch(e.x, e.y, 165, 0.72);
      }
      for (let i = 0; i < sim.mines.length; i++) {
        punch(sim.mines[i].x, sim.mines[i].y, 72, 0.55);
      }
      // 5. Dense XP Crystal Glints (sampled up to 14 visible orbs)
      let orbLights = 0;
      for (let i = 0; i < sim.expOrbs.length && orbLights < 14; i += 2) {
        const o = sim.expOrbs[i];
        if (o.x > camX - 40 && o.x < camX + this.lastViewW + 40 && o.y > camY - 40 && o.y < camY + this.lastViewH + 40) {
          punch(o.x, o.y, o.value >= 40 ? 64 : 40, 0.36);
          orbLights++;
        }
      }
      // 6. Dynamic Combat Light Flashes (Lightning, Nova, Mine, Revolver, Crits, Altars)
      for (let i = 0; i < MAX_LIGHTS; i++) {
        const l = this.lights[i];
        if (!l.active) continue;
        const frac = Math.max(0, l.life / l.maxLife);
        punch(l.x, l.y, l.r * (0.7 + 0.3 * frac), Math.min(1, frac * 1.1));
      }
    }
    lctx.restore();

    // Composite darkness lightmap over full viewport
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(lCanvas, 0, 0, this.width, this.height);

    // Subtle colored additive glow pass (warm lantern tint + combat colored light blooms)
    ctx.globalCompositeOperation = "lighter";
    if (lanternFactor > 0.04) {
      const lx = (lanternWX - camX + this.shakeX) * scale;
      const ly = (lanternWY - camY + this.shakeY) * scale;
      const lr = 240 * scale * lanternFactor * flicker;
      const lg = ctx.createRadialGradient(lx, ly, 4, lx, ly, lr);
      lg.addColorStop(0, this.stage.lanternColor);
      lg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
      ctx.fill();
    }

    if (!isTitle) {
      for (let i = 0; i < MAX_LIGHTS; i++) {
        const l = this.lights[i];
        if (!l.active) continue;
        const frac = Math.max(0, l.life / l.maxLife);
        const cx = (l.x - camX + this.shakeX) * scale;
        const cy = (l.y - camY + this.shakeY) * scale;
        const r = l.r * scale * 0.85;
        if (cx + r < 0 || cx - r > this.width || cy + r < 0 || cy - r > this.height) continue;
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
        g.addColorStop(0, l.color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = frac;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.imageSmoothingEnabled = false;
  }

  _drawMotes(ctx, lanternFactor) {
    if (lanternFactor < 0.08) return;
    ctx.save();
    ctx.fillStyle = this.stage.moteColor;
    ctx.globalAlpha = Math.min(1, lanternFactor);
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      ctx.fillRect(Math.round(m.x), Math.round(m.y), m.size, m.size);
    }
    ctx.restore();
  }

  // --- Offscreen Directional Beacons (for Altars & Bosses outside viewport) ---
  _drawOffscreenBeacons(ctx, sim, ext, camX, camY, viewW, viewH, scale) {
    const W = this.width;
    const H = this.height;
    const padX = 46;
    const padY = 66;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const targets = [];

    if (ext) {
      for (let i = 0; i < ext.altars.length; i++) {
        const a = ext.altars[i];
        const meta = GOTHIC_ALTARS[a.type] || GOTHIC_ALTARS.blood;
        targets.push({ x: a.x, y: a.y, color: meta.color, label: "ALTAR", isBoss: false });
      }
      for (let i = 0; i < ext.chests.length; i++) {
        const c = ext.chests[i];
        if (!c.opened && c.alwaysVisible) {
          targets.push({ x: c.x, y: c.y, color: c.tier === "mythic" ? "#F5C451" : "#5EEAD4", label: "CHEST", isBoss: false });
        }
      }
      if (ext.portal) {
        targets.push({ x: ext.portal.x, y: ext.portal.y, color: "#F5C451", label: "PORTAL", isBoss: true });
      }
    }
    for (let i = 0; i < sim.enemies.length; i++) {
      const e = sim.enemies[i];
      if (e.boss || e.miniboss) targets.push({ x: e.x, y: e.y, color: e.boss ? "#E03E4F" : "#FF7A3D", label: "BOSS", isBoss: true });
    }

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const sx = (t.x - camX) * scale;
      const sy = (t.y - camY) * scale;
      if (sx >= 24 && sx <= W - 24 && sy >= 24 && sy <= H - 24) continue;

      const ang = Math.atan2(sy - cy, sx - cx);
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const maxX = W * 0.5 - padX;
      const maxY = H * 0.5 - padY;
      const tx = dx !== 0 ? maxX / Math.abs(dx) : Infinity;
      const ty = dy !== 0 ? maxY / Math.abs(dy) : Infinity;
      const k = Math.min(tx, ty);
      const bx = cx + dx * k;
      const by = cy + dy * k;
      const distM = Math.max(1, Math.round(Math.hypot(t.x - sim.player.x, t.y - sim.player.y) / 32));
      const pulse = 0.72 + Math.sin(this.elapsedSec * 5.5 + i) * 0.25;

      ctx.save();
      ctx.translate(Math.round(bx), Math.round(by));
      ctx.globalAlpha = pulse;

      // Dark backing pill
      ctx.fillStyle = "rgba(13, 17, 24, 0.88)";
      ctx.strokeStyle = t.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, t.isBoss ? 15 : 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Directional gothic chevron arrow pointing outward
      ctx.save();
      ctx.rotate(ang);
      ctx.fillStyle = t.color;
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(12, -5.5);
      ctx.lineTo(14, 0);
      ctx.lineTo(12, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Center diamond / skull dot + distance label
      ctx.fillStyle = t.isBoss ? "#FFFFFF" : t.color;
      ctx.fillRect(-3, -3, 6, 6);
      ctx.font = '700 9px "Silkscreen", monospace';
      ctx.textAlign = "center";
      ctx.fillStyle = "#090C12";
      ctx.fillText(`${distM}m`, 1, 24);
      ctx.fillStyle = "#F2EAD8";
      ctx.fillText(`${distM}m`, 0, 23);
      ctx.restore();
    }
  }

  // --- Tactical Gothic Minimap (Bottom-Right, 156x108 desktop / compact mobile) ---
  _drawMinimap(ctx, sim, ext, camX, camY, viewW, viewH) {
    const compact = this.width < 680;
    const mw = compact ? 112 : 156;
    const mh = compact ? 76 : 108;
    const margin = compact ? 10 : 16;
    const mx = this.width - mw - margin;
    const my = this.height - mh - (compact ? 110 : margin);
    const rx = mw / SIM_CONFIG.ARENA_WIDTH;
    const ry = mh / SIM_CONFIG.ARENA_HEIGHT;

    ctx.save();
    ctx.translate(mx, my);

    // Chamfered dark-slate backdrop + double bone-white/slate border
    ctx.fillStyle = "rgba(13, 17, 24, 0.84)";
    ctx.fillRect(0, 0, mw, mh);
    ctx.strokeStyle = "rgba(242, 234, 216, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(0.5, 0.5, mw - 1, mh - 1);
    ctx.strokeStyle = "rgba(40, 51, 69, 0.9)";
    ctx.strokeRect(3.5, 3.5, mw - 7, mh - 7);

    // Procedural tactical walls geometry in muted slate-bone
    if (ext && ext.walls && ext.walls.length) {
      ctx.fillStyle = "rgba(154, 167, 184, 0.45)";
      for (let i = 0; i < ext.walls.length; i++) {
        const w = ext.walls[i];
        ctx.fillRect(w.x * rx, w.y * ry, Math.max(2, w.w * rx), Math.max(2, w.h * ry));
      }
    }

    // Faint camera viewport frame
    ctx.strokeStyle = "rgba(242, 234, 216, 0.24)";
    ctx.lineWidth = 1;
    ctx.strokeRect(camX * rx, camY * ry, Math.min(mw, viewW * rx), Math.min(mh, viewH * ry));

    // Discovered Treasure Chests & Swirling Sanctum Portal on minimap
    if (ext) {
      for (let i = 0; i < ext.chests.length; i++) {
        const c = ext.chests[i];
        if (c.opened || !c.discovered) continue;
        ctx.fillStyle = c.tier === "mythic" ? "#E03E4F" : "#F5C451";
        ctx.fillRect(Math.round(c.x * rx) - 2.5, Math.round(c.y * ry) - 2.5, 5, 5);
      }
      if (ext.portal) {
        const px = ext.portal.x * rx;
        const py = ext.portal.y * ry;
        ctx.strokeStyle = "#F5C451";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(px, py, 4.5 + Math.sin(this.elapsedSec * 6) * 1.2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Soft teal glints for XP clusters
    ctx.fillStyle = "rgba(94, 234, 212, 0.45)";
    for (let i = 0; i < sim.expOrbs.length; i += 2) {
      const o = sim.expOrbs[i];
      ctx.fillRect(Math.round(o.x * rx), Math.round(o.y * ry), 1.5, 1.5);
    }

    // Subtle crimson swarm dots for enemies + pulsing boss / mini-boss markers
    let boss = null;
    const miniBosses = [];
    ctx.fillStyle = "rgba(224, 62, 79, 0.65)";
    for (let i = 0; i < sim.enemies.length; i++) {
      const e = sim.enemies[i];
      if (e.boss) { boss = e; continue; }
      if (e.miniboss) { miniBosses.push(e); continue; }
      ctx.fillRect(Math.round(e.x * rx) - 1, Math.round(e.y * ry) - 1, 2, 2);
    }
    for (let i = 0; i < miniBosses.length; i++) {
      const mb = miniBosses[i];
      ctx.fillStyle = "#FF7A3D";
      ctx.beginPath();
      ctx.arc(mb.x * rx, mb.y * ry, 3.6 + Math.sin(this.elapsedSec * 6) * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pulsing color-coded Altar diamond markers
    if (ext && ext.altars.length) {
      const p = 1 + Math.sin(this.elapsedSec * 5) * 0.25;
      for (let i = 0; i < ext.altars.length; i++) {
        const a = ext.altars[i];
        const meta = GOTHIC_ALTARS[a.type] || GOTHIC_ALTARS.blood;
        const ax = a.x * rx;
        const ay = a.y * ry;
        ctx.fillStyle = meta.color;
        ctx.beginPath();
        ctx.moveTo(ax, ay - 4.2 * p);
        ctx.lineTo(ax + 4.2 * p, ay);
        ctx.lineTo(ax, ay + 4.2 * p);
        ctx.lineTo(ax - 4.2 * p, ay);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#090C12";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Pulsing Boss skull marker
    if (boss) {
      const bx = boss.x * rx;
      const by = boss.y * ry;
      const pr = 4.5 + Math.sin(this.elapsedSec * 7) * 1.2;
      ctx.fillStyle = "#E03E4F";
      ctx.beginPath();
      ctx.arc(bx, by, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(bx - 1.5, by - 1.5, 3, 3);
    }

    // Bright bone-white directional player chevron
    const px = sim.player.x * rx;
    const py = sim.player.y * ry;
    const pang = ext ? Math.atan2(ext.lastFacingY, ext.lastFacingX) : (this.playerFacingRight ? 0 : Math.PI);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(pang);
    ctx.fillStyle = "#F2EAD8";
    ctx.beginPath();
    ctx.moveTo(5, 0);
    ctx.lineTo(-3.5, -3.5);
    ctx.lineTo(-1.5, 0);
    ctx.lineTo(-3.5, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Subtle [TAB] hint
    if (!compact) {
      ctx.font = '700 8px "Silkscreen", monospace';
      ctx.fillStyle = "rgba(154, 167, 184, 0.65)";
      ctx.textAlign = "right";
      ctx.fillText("MAP [TAB]", mw - 5, mh - 4);
    }

    ctx.restore();
  }
}
