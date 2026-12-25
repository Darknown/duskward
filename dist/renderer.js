// DUSKWARD AAA-Indie Gothic Pixel-Art Renderer.
// 100% procedural Canvas 2D: half-res dynamic darkness/lightmap, spatial-hash
// multi-variant floors & props, 28x28 Witch-Hunter with physics crimson scarf,
// handcrafted VFX for all 11 weapons & Lv.5 evolutions, fixed-size zero-GC pools,
// Buff Altars, Tactical Minimap, Offscreen Beacons, and Cutscene Cinema Camera.

import { SIM_CONFIG } from "./sim.js";
import { getSpriteAtlas, GOTHIC_ALTARS, GOTHIC_STAGES } from "./sprites.js";
import { HUNTER_BY_ID } from "./content.js";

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

    // Quarter-resolution offscreen dynamic lightmap (4x faster at 60 FPS bullet-hell!)
    this.lightCanvas = document.createElement("canvas");
    this.lightCtx = this.lightCanvas.getContext("2d");

    // Adaptive Visual Load-Shedding (Dynamic LOD) telemetry
    this.avgFrameMs = 16.0;
    this.highIntensity = false;
    this.frameSparkCount = 0;
    this._lastRenderNow = 0;
    this._lightPickBuf = [];
    this.floorCacheByStage = {};
    this._propLightsBuf = [];
    // Living Arsenal Halo: per-weapon floating animation state (recoil, flash, live aim angle, swing polarity)
    this.haloState = new Map();
    this._haloPrevCd = new Map();
    this.haloStateP2 = new Map();
    this._haloPrevCdP2 = new Map();
    this._haloAimTargetP2 = null;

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
      active: false, x: 0, y: 0, facingRight: true, frameIdx: 0, life: 0, maxLife: 0.24, isP2: false,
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

    // 7-segment Verlet Crimson Scarf (P1) & Spectral-Teal Scarf (P2 Co-op)
    this.scarf = Array.from({ length: SCARF_NODES }, () => ({ x: 1200, y: 800, px: 1200, py: 800 }));
    this.scarfInitialized = false;
    this.scarf2 = Array.from({ length: SCARF_NODES }, () => ({ x: 1272, y: 800, px: 1272, py: 800 }));
    this.scarf2Initialized = false;
    this.titleHunterId = "lanternward";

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
    this.p2FacingRight = false;
    this.p2Moving = false;
    this.heroRecoilTimer = 0;
    this.heroLeanX = 0;
    this.titleParallaxX = 0;
    this.titleParallaxY = 0;
    this.titleTargetPX = 0;
    this.titleTargetPY = 0;
    this.titleFadeAlpha = 0;
    this.elapsedSec = 0;
    this.showMinimap = true;
    this.dashTrailAccum = 0;
    this.p2DashTrailAccum = 0;

    // Co-op Dynamic Merge-and-Split camera & input prompt hints
    this.splitActive = false;
    this.splitBlend = 0;
    this.mergedZoom = 1;
    this.p1UseXboxPrompt = false;
    this.p2UseXboxPrompt = false;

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

  _getFloorCache(stageId) {
    if (this.floorCacheByStage[stageId]) return this.floorCacheByStage[stageId];
    const W = SIM_CONFIG.ARENA_WIDTH;
    const H = SIM_CONFIG.ARENA_HEIGHT;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const fctx = c.getContext("2d", { alpha: false });
    fctx.imageSmoothingEnabled = false;
    const seed = stageId === "crypt" ? 29 : stageId === "tundra" ? 53 : 11;
    const tileVariants = this.atlas.floorTiles[stageId] || this.atlas.floorTiles.forest;
    const cols = Math.ceil(W / FLOOR_TILE);
    const rows = Math.ceil(H / FLOOR_TILE);
    for (let tx = 0; tx < cols; tx++) {
      for (let ty = 0; ty < rows; ty++) {
        const idx = coordHash(tx, ty, seed) % tileVariants.length;
        fctx.drawImage(tileVariants[idx], tx * FLOOR_TILE, ty * FLOOR_TILE);
      }
    }
    const props = this.worldPropsByStage[stageId] || [];
    for (let i = 0; i < props.length; i++) {
      const wp = props[i];
      const pr = wp.prop;
      fctx.drawImage(pr.canvas, Math.round(wp.x - pr.w * 0.5), Math.round(wp.y - pr.h * 0.5));
    }
    this.floorCacheByStage[stageId] = c;
    return c;
  }

  setStageTheme(stageId) {
    const prevId = this.stage?.id;
    this.stage = GOTHIC_STAGES[stageId] || GOTHIC_STAGES.forest;
    this.stageSeed = stageId === "crypt" ? 29 : stageId === "tundra" ? 53 : 11;
    this.worldProps = this.worldPropsByStage[this.stage.id] || this.worldPropsByStage.forest;
    if (prevId && prevId !== this.stage.id) {
      this.titleFadeAlpha = 0.65;
    }
  }

  setTitleParallax(nx, ny) {
    this.titleTargetPX = Math.max(-1, Math.min(1, nx || 0)) * 12;
    this.titleTargetPY = Math.max(-1, Math.min(1, ny || 0)) * 12;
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

    // Quarter-resolution lightmap for locked 60 FPS dynamic lighting under extreme bullet-hell
    this.lightCanvas.width = Math.max(120, Math.ceil(this.width * 0.25));
    this.lightCanvas.height = Math.max(80, Math.ceil(this.height * 0.25));
  }

  setTitleHunter(hunterId) {
    if (HUNTER_BY_ID[hunterId]) this.titleHunterId = hunterId;
  }

  _getHunterSprite(hunterId, isP2 = false, p1HunterId = "lanternward") {
    const id = hunterId || "lanternward";
    if (isP2 && id === p1HunterId && id === "lanternward" && this.atlas.playerP2) {
      return this.atlas.playerP2;
    }
    return this.atlas.hunters?.[id] || (isP2 ? (this.atlas.playerP2 || this.atlas.player) : this.atlas.player);
  }

  _getHunterScarf(hunterId, isP2 = false, p1HunterId = "lanternward") {
    const id = hunterId || "lanternward";
    if (isP2 && id === p1HunterId) {
      return { main: "#2DD4BF", dark: "#115E59" };
    }
    const def = HUNTER_BY_ID[id];
    if (def) return { main: def.scarfMain || "#E03E4F", dark: def.scarfDark || "#8A1C2A" };
    return isP2 ? { main: "#2DD4BF", dark: "#115E59" } : { main: "#E03E4F", dark: "#8A1C2A" };
  }

  onPhaseWarp(sx, sy, ex, ey, r = 95) {
    this._spawnWeaponFx({ kind: "ring", x: sx, y: sy, range: 44, life: 0.24, color: "#A78BFA" });
    this._spawnWeaponFx({ kind: "ring", x: ex, y: ey, range: r, life: 0.34, color: "#C4B5FD" });
    this._spawnLight(ex, ey, r * 1.8, 0.28, "rgba(167, 139, 250, 0.55)");
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const px = sx + (ex - sx) * t + (Math.random() - 0.5) * 14;
      const py = sy + (ey - sy) * t + (Math.random() - 0.5) * 14;
      this._spawnParticle({
        x: px, y: py, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60,
        size: i % 2 === 0 ? 3 : 2, life: 0.32, color: i % 3 === 0 ? "#FFFFFF" : "#A78BFA", drag: 0.1, kind: "streak",
      });
    }
  }

  onBullRushImpact(x, y, wallSlam = false) {
    this._spawnWeaponFx({ kind: "ring", x, y, range: wallSlam ? 92 : 46, life: wallSlam ? 0.3 : 0.18, color: wallSlam ? "#F5C451" : "#E03E4F" });
    this._spawnLight(x, y, wallSlam ? 150 : 85, 0.2, wallSlam ? "rgba(245, 196, 81, 0.55)" : "rgba(224, 62, 79, 0.45)");
    if (wallSlam) this.triggerShake(7.5);
    const n = wallSlam ? 14 : 6;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * (wallSlam ? 150 : 80);
      this._spawnParticle({
        x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        size: i % 2 === 0 ? 3 : 2, life: 0.34, color: i % 3 === 0 ? "#F5C451" : "#E03E4F", drag: 0.12, kind: "streak",
      });
    }
  }

  onObeliskBreak(x, y) {
    this._spawnWeaponFx({ kind: "ring", x, y, range: 110, life: 0.42, color: "#E03E4F" });
    this._spawnLight(x, y, 200, 0.35, "rgba(224, 62, 79, 0.65)");
    this.triggerShake(8);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.2;
      const spd = 90 + Math.random() * 140;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        size: i % 2 === 0 ? 4 : 2, life: 0.45, color: i % 3 === 0 ? "#FFFFFF" : i % 2 === 0 ? "#E03E4F" : "#F5C451", drag: 0.08, kind: "streak",
      });
    }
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
    this.p2FacingRight = false;
    this.p2Moving = false;
    this.heroRecoilTimer = 0;
    this.heroLeanX = 0;
    this.titleParallaxX = 0;
    this.titleParallaxY = 0;
    this.titleTargetPX = 0;
    this.titleTargetPY = 0;
    this.titleFadeAlpha = 0;
    this.dashTrailAccum = 0;
    this.p2DashTrailAccum = 0;
    this.splitActive = false;
    this.splitBlend = 0;
    this.mergedZoom = 1;
    this.haloState.clear();
    this._haloPrevCd.clear();
    this.haloStateP2.clear();
    this._haloPrevCdP2.clear();
    this._resetScarf(px, py);
    this._resetScarf2(px + 72, py);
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

  _resetScarf2(px, py) {
    for (let i = 0; i < SCARF_NODES; i++) {
      this.scarf2[i].x = px + i * 4;
      this.scarf2[i].y = py + 2;
      this.scarf2[i].px = px + i * 4;
      this.scarf2[i].py = py + 2;
    }
    this.scarf2Initialized = true;
  }

  // --- Pool Spawners ---
  _spawnParticle(p) {
    if (this.highIntensity && this.frameSparkCount >= 16) return;
    this.frameSparkCount++;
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
    // Coalesce rapid micro-ticks on same enemy, or aggressively within 36px in High-Intensity LOD
    if (kind === "normal" && val > 0) {
      const mergeRadius2 = this.highIntensity ? 1296 : 0;
      for (let i = 0; i < MAX_DMG_NUMS; i++) {
        const d = this.damageNumbers[i];
        if (!d.active || d.kind !== "normal" || d.life <= d.maxLife * 0.52) continue;
        const sameTarget = uid > 0 && d.uid === uid && val < 18;
        const nearbyMerge = mergeRadius2 > 0 && ((d.x - x) * (d.x - x) + (d.y - y) * (d.y - y) < mergeRadius2);
        if (sameTarget || nearbyMerge) {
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

  kickWeaponHalo(weaponId, angle = null, evolved = false, isP2 = false) {
    if (!weaponId) return;
    const map = isP2 ? this.haloStateP2 : this.haloState;
    let hs = map.get(weaponId);
    if (!hs) {
      hs = { recoil: 0, flash: 0, angle: 0, swingSign: 1, evolved: false };
      map.set(weaponId, hs);
    }
    hs.recoil = 1.0;
    hs.flash = 1.0;
    hs.evolved = Boolean(evolved);
    hs.swingSign = -hs.swingSign;
    if (typeof angle === "number" && Number.isFinite(angle)) hs.angle = angle;
  }

  onHunterDowned(playerIdx, x, y) {
    this.shakeAmount = Math.min(1, this.shakeAmount + 0.6);
    this.hurtFlashAlpha = Math.max(this.hurtFlashAlpha, 0.72);
    const col = playerIdx === 1 ? "#5EEAD4" : "#E03E4F";
    this._spawnWeaponFx({ kind: "ring", x, y, range: 110, life: 0.55, color: col });
    this._spawnLight(x, y, 160, 0.45, "rgba(224, 62, 79, 0.42)");
    this.spawnFloatingText(playerIdx === 1 ? "P2 DOWN!" : "P1 DOWN!", x, y - 24, "hurt", 0, 0);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const spd = 65 + Math.random() * 110;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        size: i % 2 === 0 ? 3 : 2, life: 0.48, color: i % 3 === 0 ? "#F2EAD8" : col, drag: 0.14,
      });
    }
  }

  onHunterRevived(playerIdx, x, y) {
    this.shakeAmount = Math.min(1, this.shakeAmount + 0.5);
    this.dodgeFlashAlpha = Math.max(this.dodgeFlashAlpha, 0.7);
    this._spawnWeaponFx({ kind: "pillar", x, y, range: 160, life: 0.75, color: "#F5C451" });
    this._spawnWeaponFx({ kind: "ring", x, y, range: 175, life: 0.55, color: "#5EEAD4" });
    this._spawnLight(x, y, 240, 0.65, "rgba(245, 196, 81, 0.46)");
    this.spawnFloatingText(playerIdx === 1 ? "P2 REVIVED!" : "P1 REVIVED!", x, y - 28, "callout", 0, 0);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const spd = 90 + Math.random() * 160;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 20,
        size: i % 2 === 0 ? 4 : 2, life: 0.52, color: i % 3 === 0 ? "#FFFFFF" : i % 2 === 0 ? "#F5C451" : "#5EEAD4", drag: 0.1,
      });
    }
  }

  onWeaponFire(ev) {
    const { weaponId, x, y, range = 90, evolved = false, angle = 0, bolts = null, targets = null, echo = false } = ev;
    this.kickWeaponHalo(weaponId, typeof ev.angle === "number" ? angle : null, evolved);

    if (weaponId === "whip") {
      this.whipFlip = ev.flip || -this.whipFlip;
      this.heroRecoilTimer = 0.08;
      this._spawnWeaponFx({
        kind: "whip",
        x, y, range, evolved, angle,
        life: evolved ? 0.26 : 0.23,
        seed: this.whipFlip,
        extra: {
          arcHalf: ev.arcHalf || (evolved ? 1.135 : 0.665),
          crack: Boolean(ev.crack),
          crackX: ev.crackX ?? (x + Math.cos(angle) * range),
          crackY: ev.crackY ?? (y + Math.sin(angle) * range),
        },
      });
      const tipX = x + Math.cos(angle) * range;
      const tipY = y + Math.sin(angle) * range;
      this._spawnLight(tipX, tipY, range * 0.85, 0.16, evolved ? "rgba(245, 196, 81, 0.34)" : "rgba(224, 62, 79, 0.28)");
      const sparkCount = evolved ? 14 : 8;
      for (let i = 0; i < sparkCount; i++) {
        const frac = 0.35 + (i / sparkCount) * 0.65;
        const sa = angle + (Math.random() - 0.5) * (evolved ? 1.6 : 0.9);
        const sx = x + Math.cos(sa) * range * frac;
        const sy = y + Math.sin(sa) * range * frac;
        this._spawnParticle({
          x: sx, y: sy,
          vx: Math.cos(sa) * (90 + Math.random() * 120),
          vy: Math.sin(sa) * (90 + Math.random() * 120),
          size: i % 3 === 0 ? 3 : 2,
          life: 0.2 + Math.random() * 0.1,
          color: evolved ? (i % 3 === 0 ? "#FFFFFF" : i % 2 === 0 ? "#F5C451" : "#C056FF") : (i % 4 === 0 ? "#FFFFFF" : "#FF4D6D"),
          drag: 0.1,
          kind: "streak",
        });
      }
      if (ev.crack) {
        const cx = ev.crackX ?? tipX;
        const cy = ev.crackY ?? tipY;
        this._spawnLight(cx, cy, 120, 0.18, "rgba(255, 240, 190, 0.48)");
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + Math.random() * 0.3;
          const spd = 110 + Math.random() * 110;
          this._spawnParticle({
            x: cx, y: cy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
            size: i % 2 === 0 ? 3 : 2, life: 0.22,
            color: i % 2 === 0 ? "#FFFFFF" : "#F5C451", drag: 0.08, kind: "streak",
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
    this.kickWeaponHalo("bell", null, evolved);
    this.shakeAmount = Math.min(1, this.shakeAmount + (evolved ? 0.35 : 0.22));
    this._spawnWeaponFx({ kind: "bell_wave", x, y, range: radius, evolved, life: 0.42 });
    this._spawnLight(x, y, radius * 1.4, 0.35, "rgba(245, 196, 81, 0.42)");
    if (cleared > 0) this.spawnFloatingText(`CLEARED ${cleared}`, x, y - 22, "callout");
  }

  onMortarBlast(x, y, radius, evolved) {
    this.kickWeaponHalo("mortar", null, evolved);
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
    if (amount >= 5) this.spawnFloatingText(`✦ +${amount}`, x, y - 14, "crit");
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
    this.kickWeaponHalo("guillotine", null, evolved);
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

  onRailgunFire(sx, sy, ex, ey, angle, evolved = false, weakpoint = null, wallHits = null) {
    this.kickWeaponHalo("railgun", angle, evolved);
    this._spawnWeaponFx({
      kind: "railgun", x: sx, y: sy, range: Math.hypot(ex - sx, ey - sy), angle,
      evolved, life: 0.32, extra: { ex, ey, weakpoint, wallHits },
    });
    this._spawnLight(sx + Math.cos(angle) * 140, sy + Math.sin(angle) * 140, evolved ? 250 : 175, 0.25, evolved ? "gold" : "crimson");
    if (weakpoint) {
      this._spawnLight(weakpoint.x, weakpoint.y, 140, 0.22, "gold");
      this.spawnFloatingText("WEAKPOINT!", weakpoint.x, weakpoint.y - 26, "crit");
    }
    // Muzzle brass sparks & scorched-line crimson ash particles
    const cos = Math.cos(angle), sin = Math.sin(angle);
    if (!this.highIntensity) {
      for (let i = 0; i < 8; i++) {
        const spA = angle + (Math.random() - 0.5) * 0.9;
        const spd = 110 + Math.random() * 140;
        this._spawnParticle(sx + cos * 14, sy + sin * 14, Math.cos(spA) * spd, Math.sin(spA) * spd, 0.22, 3, evolved ? "#F5C451" : "#FF9F68", 0.92);
      }
      for (let d = 80; d < 660; d += 95) {
        this._spawnParticle(sx + cos * d, sy + sin * d, (Math.random() - 0.5) * 34, -18 - Math.random() * 28, 0.38, 2.5, evolved ? "#F5C451" : "#FF4D6D", 0.94);
      }
      if (wallHits && wallHits.length) {
        for (let w = 0; w < wallHits.length; w++) {
          for (let k = 0; k < 4; k++) {
            const a = Math.random() * Math.PI * 2;
            this._spawnParticle(wallHits[w].x, wallHits[w].y, Math.cos(a) * 110, Math.sin(a) * 110, 0.24, 2.5, "#F5C451", 0.9);
          }
        }
      }
    }
    this.shakeAmount = Math.max(this.shakeAmount, evolved ? 0.58 : 0.34);
  }

  onDiceRoll(x, y, face, superCrit = false, jackpot = false) {
    const label = jackpot ? "DOUBLE 6!" : superCrit ? "[6] CRIT!" : `[${face}]`;
    this.spawnFloatingText(label, x, y - 22, superCrit ? "crit" : "normal");
    if (superCrit) {
      this._spawnWeaponFx({ kind: "ring", x, y, range: jackpot ? 150 : 72, life: 0.3, color: "#F5C451" });
      this._spawnLight(x, y, jackpot ? 200 : 120, 0.22, "gold");
    }
  }

  onLuteArc(pts) {
    if (!pts || pts.length < 2) return;
    this._spawnWeaponFx({
      kind: "lute_arc", x: pts[0].x, y: pts[0].y, life: 0.22, extra: pts,
    });
    this._spawnLight(pts[0].x, pts[0].y, 120, 0.16, "cyan");
  }

  onWispLanternBlast(x, y, radius) {
    this._spawnWeaponFx({
      kind: "wisp_flame", x, y, range: radius, life: 0.3, color: "#FF7A3D",
    });
    this._spawnLight(x, y, radius * 1.4, 0.22, "amber");
    if (!this.highIntensity) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
        const spd = 70 + Math.random() * 90;
        this._spawnParticle({
          x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
          size: 3, life: 0.34, color: i % 2 === 0 ? "#F5C451" : "#FF5A36", drag: 0.2,
        });
      }
    }
  }

  onExecBell(x, y) {
    this._spawnWeaponFx({ kind: "exec_bell", x, y, range: 34, life: 0.28, color: "#F5C451" });
    this.spawnFloatingText("EXECUTE!", x, y - 10, "crit", 0, 0);
  }

  onTotemZap(x1, y1, x2, y2, evolved = false) {
    this._spawnWeaponFx({
      kind: "lute_arc", x: x1, y: y1, life: 0.16, evolved, extra: [{ x: x1, y: y1 }, { x: x2, y: y2 }],
    });
  }

  // --- Per-Frame Visual Juice & Physics Update ---
  updateJuice(dt, moveVec, playerPos = null, ext = null, p2MoveVec = null) {
    this.elapsedSec += dt;

    if (moveVec && (Math.abs(moveVec.x) > 0.02 || Math.abs(moveVec.y) > 0.02)) {
      this.playerMoving = true;
      if (moveVec.x < -0.05) this.playerFacingRight = false;
      else if (moveVec.x > 0.05) this.playerFacingRight = true;
    } else {
      this.playerMoving = false;
    }

    if (p2MoveVec && (Math.abs(p2MoveVec.x) > 0.02 || Math.abs(p2MoveVec.y) > 0.02)) {
      this.p2Moving = true;
      if (p2MoveVec.x < -0.05) this.p2FacingRight = false;
      else if (p2MoveVec.x > 0.05) this.p2FacingRight = true;
    } else {
      this.p2Moving = false;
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
          ai.isP2 = false;
        }
      } else {
        this.dashTrailAccum = 0.04;
      }

      // Co-op Hunter II: Verlet Spectral-Teal Scarf, Dash Afterimages & Dynamic Merge-and-Split Hysteresis
      if (ext && ext.coop && ext.p2) {
        const p2 = ext.p2;
        const p2Ext = ext.p2Ext;
        const spr2 = this.atlas.playerP2 || this.atlas.player;
        const dir2 = this.p2FacingRight ? 1 : -1;
        const a2X = p2.x + dir2 * spr2.scarfOffsetX * 2;
        const a2Y = p2.y + spr2.scarfOffsetY * 2;
        if (!this.scarf2Initialized || Math.hypot(a2X - this.scarf2[0].x, a2Y - this.scarf2[0].y) > 180) {
          this._resetScarf2(a2X, a2Y);
        }
        this.scarf2[0].x = a2X;
        this.scarf2[0].y = a2Y;
        const w2X = -dir2 * (this.p2Moving ? 95 : 32) + Math.sin(this.elapsedSec * 7.6 + 1.4) * 28;
        const w2Y = Math.cos(this.elapsedSec * 5.9 + 0.8) * 18 + 12;
        const dtSq2 = dt * dt;
        for (let i = 1; i < SCARF_NODES; i++) {
          const n = this.scarf2[i];
          const vx = (n.x - n.px) * 0.82;
          const vy = (n.y - n.py) * 0.82;
          n.px = n.x;
          n.py = n.y;
          n.x += vx + w2X * dtSq2 * (1.2 + i * 0.22);
          n.y += vy + w2Y * dtSq2 * (1.0 + i * 0.16);
        }
        const segLen2 = 4.2;
        for (let iter = 0; iter < 3; iter++) {
          this.scarf2[0].x = a2X;
          this.scarf2[0].y = a2Y;
          for (let i = 1; i < SCARF_NODES; i++) {
            const a = this.scarf2[i - 1];
            const b = this.scarf2[i];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.hypot(dx, dy) || 0.001;
            if (d > segLen2) {
              const pull = (d - segLen2) / d;
              b.x -= dx * pull;
              b.y -= dy * pull;
            }
          }
        }
        if (p2Ext && p2Ext.dashTimer > 0 && !p2.downed) {
          this.p2DashTrailAccum += dt;
          if (this.p2DashTrailAccum >= 0.032) {
            this.p2DashTrailAccum = 0;
            const ai = this.afterimages[this.afterimageCursor];
            this.afterimageCursor = (this.afterimageCursor + 1) % MAX_AFTERIMAGES;
            ai.active = true;
            ai.x = p2.x;
            ai.y = p2.y;
            ai.facingRight = this.p2FacingRight;
            ai.frameIdx = Math.floor(this.elapsedSec * 12) % 4;
            ai.life = 0.26;
            ai.maxLife = 0.26;
            ai.isP2 = true;
          }
        } else {
          this.p2DashTrailAccum = 0.04;
        }

        // Dynamic Merge-and-Split hysteresis based on world separation vs viewport bounds
        const baseScale = Math.max(this.width / SIM_CONFIG.CANVAS_WIDTH, this.height / SIM_CONFIG.CANVAS_HEIGHT);
        const baseVW = this.width / baseScale;
        const baseVH = this.height / baseScale;
        const sepX = Math.abs(playerPos.x - p2.x);
        const sepY = Math.abs(playerPos.y - p2.y);
        if (!this.splitActive) {
          if (sepX > baseVW * 0.56 || sepY > baseVH * 0.58) this.splitActive = true;
        } else {
          if (sepX < baseVW * 0.42 && sepY < baseVH * 0.44) this.splitActive = false;
        }
        const targetBlend = this.splitActive ? 1 : 0;
        this.splitBlend += (targetBlend - this.splitBlend) * Math.min(1, dt * 5.4);
        if (Math.abs(targetBlend - this.splitBlend) < 0.004) this.splitBlend = targetBlend;

        const sepDist = Math.hypot(sepX, sepY);
        const targetMergedZoom = Math.max(0.86, Math.min(1.0, 1.0 - Math.max(0, sepDist - 220) / 2800));
        this.mergedZoom += (targetMergedZoom - this.mergedZoom) * Math.min(1, dt * 4.0);
      } else {
        this.splitActive = false;
        this.splitBlend = 0;
        this.mergedZoom = 1;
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
    if (this.titleFadeAlpha > 0) this.titleFadeAlpha = Math.max(0, this.titleFadeAlpha - 2.4 * dt);
    this.titleParallaxX += (this.titleTargetPX - this.titleParallaxX) * Math.min(1, 5 * dt);
    this.titleParallaxY += (this.titleTargetPY - this.titleParallaxY) * Math.min(1, 5 * dt);

    // Decay enemy visual recoil & Living Arsenal Halo fire kicks
    for (const hs of this.haloState.values()) {
      if (hs.recoil > 0) hs.recoil = Math.max(0, hs.recoil - dt * 5.2);
      if (hs.flash > 0) hs.flash = Math.max(0, hs.flash - dt * 4.4);
    }
    for (const hs of this.haloStateP2.values()) {
      if (hs.recoil > 0) hs.recoil = Math.max(0, hs.recoil - dt * 5.2);
      if (hs.flash > 0) hs.flash = Math.max(0, hs.flash - dt * 4.4);
    }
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

  // --- Main Render Pipeline (Supports Solo + Dynamic Merge-and-Split 2P Co-op!) ---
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

    const nowMs = performance.now();
    if (this._lastRenderNow > 0) {
      const deltaMs = Math.min(50, Math.max(1, nowMs - this._lastRenderNow));
      this.avgFrameMs = this.avgFrameMs * 0.9 + deltaMs * 0.1;
    }
    this._lastRenderNow = nowMs;
    this.frameSparkCount = 0;

    const ctx = this.ctx;
    const { sim } = core;
    const ext = sim.ext;
    const totalProj = sim.projectiles.length + sim.enemyProjectiles.length;
    this.highIntensity = totalProj > 110 || this.avgFrameMs > 17.5;
    const W = this.width;
    const H = this.height;
    ctx.imageSmoothingEnabled = false;

    ctx.fillStyle = this.stage.floorBg;
    ctx.fillRect(0, 0, W, H);

    const baseScale = Math.max(W / SIM_CONFIG.CANVAS_WIDTH, H / SIM_CONFIG.CANVAS_HEIGHT);
    const isCoopLive = Boolean(!isTitle && !deathCinematic && !bossSummon && !cameraFocus && ext && ext.coop && ext.p2);
    const useSplit = isCoopLive && this.splitBlend >= 0.03;

    let camX = 0;
    let camY = 0;
    let scale = baseScale * (isTitle ? 2.2 : zoom);
    let viewW = W / scale;
    let viewH = H / scale;
    let splitVPs = null;

    if (!useSplit) {
      const effectiveZoom = isTitle ? 2.2 : (isCoopLive ? zoom * this.mergedZoom : zoom);
      scale = baseScale * effectiveZoom;
      viewW = W / scale;
      viewH = H / scale;

      // On Title Screen, shift camera left so the Witch-Hunter + Brazier + Distant Boss frame the right 60% of the screen!
      const focusX = isTitle
        ? (sim.player.x - viewW * 0.17 + this.titleParallaxX * 0.8)
        : (cameraFocus ? cameraFocus.x : (isCoopLive ? (sim.player.x + ext.p2.x) * 0.5 : sim.player.x));
      const focusY = isTitle
        ? (sim.player.y - viewH * 0.04 + this.titleParallaxY * 0.8)
        : (cameraFocus ? cameraFocus.y : (isCoopLive ? (sim.player.y + ext.p2.y) * 0.5 : sim.player.y));
      camX = Math.max(0, Math.min(Math.max(0, SIM_CONFIG.ARENA_WIDTH - viewW), focusX - viewW / 2));
      camY = Math.max(0, Math.min(Math.max(0, SIM_CONFIG.ARENA_HEIGHT - viewH), focusY - viewH / 2));

      this.lastCamX = camX;
      this.lastCamY = camY;
      this.lastScale = scale;
      this.lastViewW = viewW;
      this.lastViewH = viewH;

      this._renderWorldViewport(ctx, core, opts, {
        vx: 0, vy: 0, vw: W, vh: H, camX, camY, scale, viewW, viewH, ownerIdx: -1,
      });
    } else {
      // Dynamic Splitscreen: Smooth blend from shared midpoint camera -> independent P1 (Left) / P2 (Right) cameras!
      const b = this.splitBlend;
      const halfW = Math.floor(W * 0.5);
      const rightW = W - halfW;
      // Slightly zoom out slightly in half-width panes so each hunter retains comfortable sightlines
      const splitScale = baseScale * zoom * (0.86 + (1 - b) * (this.mergedZoom - 0.86));
      const vWLeft = halfW / splitScale;
      const vWRight = rightW / splitScale;
      const vH = H / splitScale;
      const midX = (sim.player.x + ext.p2.x) * 0.5;
      const midY = (sim.player.y + ext.p2.y) * 0.5;

      const f1X = midX + (sim.player.x - midX) * b;
      const f1Y = midY + (sim.player.y - midY) * b;
      const f2X = midX + (ext.p2.x - midX) * b;
      const f2Y = midY + (ext.p2.y - midY) * b;

      const c1X = Math.max(0, Math.min(Math.max(0, SIM_CONFIG.ARENA_WIDTH - vWLeft), f1X - vWLeft * 0.5));
      const c1Y = Math.max(0, Math.min(Math.max(0, SIM_CONFIG.ARENA_HEIGHT - vH), f1Y - vH * 0.5));
      const c2X = Math.max(0, Math.min(Math.max(0, SIM_CONFIG.ARENA_WIDTH - vWRight), f2X - vWRight * 0.5));
      const c2Y = Math.max(0, Math.min(Math.max(0, SIM_CONFIG.ARENA_HEIGHT - vH), f2Y - vH * 0.5));

      this.lastCamX = c1X;
      this.lastCamY = c1Y;
      this.lastScale = splitScale;
      this.lastViewW = vWLeft;
      this.lastViewH = vH;

      const vpLeft = { vx: 0, vy: 0, vw: halfW, vh: H, camX: c1X, camY: c1Y, scale: splitScale, viewW: vWLeft, viewH: vH, ownerIdx: 0 };
      const vpRight = { vx: halfW, vy: 0, vw: rightW, vh: H, camX: c2X, camY: c2Y, scale: splitScale, viewW: vWRight, viewH: vH, ownerIdx: 1 };
      splitVPs = [vpLeft, vpRight];

      this._renderWorldViewport(ctx, core, opts, vpLeft);
      this._renderWorldViewport(ctx, core, opts, vpRight);
      this._drawSplitDivider(ctx, halfW, H, b, this.showMinimap);
    }

    // 21. Ambient Drifting Ash / Embers / Snow Motes (thinned under high-intensity LOD)
    this._drawMotes(ctx, lanternFactor);
    if (isTitle && this.titleFadeAlpha > 0.005) {
      ctx.fillStyle = `rgba(9, 12, 18, ${this.titleFadeAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }

    // 22. Screen-space Combat & Environmental Flashes (zero per-frame radial gradient allocations!)
    if (this.skyFlashAlpha > 0) {
      ctx.fillStyle = this.skyFlashColor;
      ctx.globalAlpha = Math.min(1, this.skyFlashAlpha);
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (this.dodgeFlashAlpha > 0) {
      ctx.strokeStyle = `rgba(94, 234, 212, ${(this.dodgeFlashAlpha * 0.48).toFixed(3)})`;
      ctx.lineWidth = 28;
      ctx.strokeRect(0, 0, W, H);
    }
    if (this.hurtFlashAlpha > 0) {
      ctx.strokeStyle = `rgba(224, 62, 79, ${(this.hurtFlashAlpha * 0.62).toFixed(3)})`;
      ctx.lineWidth = 34;
      ctx.strokeRect(0, 0, W, H);
    }
    if (this.coldFlashAlpha > 0) {
      ctx.strokeStyle = `rgba(154, 230, 255, ${(this.coldFlashAlpha * 0.45).toFixed(3)})`;
      ctx.lineWidth = 26;
      ctx.strokeRect(0, 0, W, H);
    }

    // 23. Offscreen Directional Beacons & Tactical Gothic Minimap (hidden on Title, Cutscenes, Chest, Death & Game Over)
    if (!isTitle && letterbox < 0.05 && !chestCinematic && !deathCinematic && sim.state !== "gameover") {
      if (splitVPs) {
        this._drawOffscreenBeacons(ctx, sim, ext, splitVPs[0].camX, splitVPs[0].camY, splitVPs[0].viewW, splitVPs[0].viewH, splitVPs[0].scale, splitVPs[0], splitVPs[1]);
        this._drawOffscreenBeacons(ctx, sim, ext, splitVPs[1].camX, splitVPs[1].camY, splitVPs[1].viewW, splitVPs[1].viewH, splitVPs[1].scale, splitVPs[1], splitVPs[0]);
      } else {
        this._drawOffscreenBeacons(ctx, sim, ext, camX, camY, viewW, viewH, scale, null, null);
      }
      if (this.showMinimap) {
        this._drawMinimap(ctx, sim, ext, camX, camY, viewW, viewH, splitVPs);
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

  _drawSplitDivider(ctx, x, H, blend, hasMinimap = true) {
    const a = Math.max(0, Math.min(1, blend));
    const compact = this.width < 680;
    const mh = compact ? 80 : 112;
    const topCap = 88;
    const botCap = hasMinimap ? (H - mh - 26) : (H - 16);
    ctx.save();
    // Full-height soft obsidian bevel separating the two viewports (zero shadowBlur!)
    ctx.fillStyle = `rgba(5, 7, 12, ${(0.52 * a).toFixed(3)})`;
    ctx.fillRect(x - 5, 0, 10, H);
    ctx.fillStyle = `rgba(9, 12, 18, ${(0.92 * a).toFixed(3)})`;
    ctx.fillRect(x - 1.5, 0, 3, H);

    // Tarnished antique-gold forged vertical hairline anchored cleanly between Cathedral Clock & Astrolabe Minimap
    if (botCap > topCap + 40) {
      ctx.fillStyle = `rgba(166, 144, 104, ${(0.76 * a).toFixed(3)})`;
      ctx.fillRect(x - 0.5, topCap, 1, botCap - topCap);

      // Subtle top & bottom spearhead caps terminating into Clock / Minimap ornaments
      ctx.globalAlpha = a * 0.9;
      ctx.fillStyle = "#C9AE7A";
      for (const capY of [topCap, botCap]) {
        ctx.beginPath();
        ctx.moveTo(x, capY - 4);
        ctx.lineTo(x + 3.2, capY);
        ctx.lineTo(x, capY + 4);
        ctx.lineTo(x - 3.2, capY);
        ctx.closePath();
        ctx.fill();
      }

      // Center wrought-iron diamond medallion
      const cy = Math.round((topCap + botCap) * 0.5);
      ctx.globalAlpha = a;
      ctx.fillStyle = "#090C12";
      ctx.strokeStyle = "#C9AE7A";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x, cy - 11);
      ctx.lineTo(x + 7, cy);
      ctx.lineTo(x, cy + 11);
      ctx.lineTo(x - 7, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#F5C451";
      ctx.beginPath();
      ctx.moveTo(x, cy - 4);
      ctx.lineTo(x + 3, cy);
      ctx.lineTo(x, cy + 4);
      ctx.lineTo(x - 3, cy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _renderWorldViewport(ctx, core, opts, vp) {
    const {
      isTitle = false,
      lanternFactor = 1,
      bossSummon = null,
      deathCinematic = null,
    } = opts;
    const { sim } = core;
    const ext = sim.ext;
    const { vx, vy, vw, vh, camX, camY, scale, viewW, viewH } = vp;
    const hasP2 = Boolean(!isTitle && ext && ext.coop && ext.p2);
    const focusHunter = (vp.ownerIdx === 1 && hasP2) ? ext.p2 : sim.player;

    ctx.save();
    ctx.beginPath();
    ctx.rect(vx, vy, vw, vh);
    ctx.clip();

    ctx.save();
    ctx.translate(vx, vy);
    ctx.scale(scale, scale);
    ctx.translate(Math.round(-camX + this.shakeX), Math.round(-camY + this.shakeY));
    ctx.imageSmoothingEnabled = false;

    // 1 & 2. Single-draw Pre-baked 2400x1600 Stage Floor + Environmental Props
    const floorCache = this._getFloorCache(this.stage.id);
    const sx0 = Math.max(0, Math.floor(camX - 16));
    const sy0 = Math.max(0, Math.floor(camY - 16));
    const sw0 = Math.min(SIM_CONFIG.ARENA_WIDTH - sx0, Math.ceil(viewW + 32));
    const sh0 = Math.min(SIM_CONFIG.ARENA_HEIGHT - sy0, Math.ceil(viewH + 32));
    if (sw0 > 0 && sh0 > 0) {
      ctx.drawImage(floorCache, sx0, sy0, sw0, sh0, sx0, sy0, sw0, sh0);
    }
    const propLights = this._propLightsBuf;
    propLights.length = 0;
    for (let i = 0; i < this.worldProps.length; i++) {
      const wp = this.worldProps[i];
      if (!wp.prop.light) continue;
      if (wp.x < camX - 80 || wp.x > camX + viewW + 80 || wp.y < camY - 80 || wp.y > camY + viewH + 80) continue;
      propLights.push(wp);
    }

    // 3. Persistent Battle Decals
    this._drawDecals(ctx, camX, camY, viewW, viewH);

    // 4. Ominous Gothic Perimeter Fence / Wall / Glacial Cliff
    this._drawArenaBorder(ctx);

    if (!isTitle) {
      if (ext && ext.burnZones.length) this._drawBurnZones(ctx, ext.burnZones, camX, camY, viewW, viewH);
      if (ext && ext.emberVortices?.length) this._drawEmberVortices(ctx, ext.emberVortices, camX, camY, viewW, viewH);
      if (ext && ext.plagueClouds.length) this._drawPlagueClouds(ctx, ext.plagueClouds, camX, camY, viewW, viewH);
      if (ext && ext.dashWakes.length) this._drawDashWakes(ctx, ext.dashWakes);
      if (ext && ext.bossDreadRing) this._drawBossDreadRing(ctx, ext.bossDreadRing, focusHunter);
      if (ext && ext.enemyPools?.length) this._drawEnemyPools(ctx, ext.enemyPools, camX, camY, viewW, viewH);
      if (ext && ext.bossHazards.length) this._drawBossHazards(ctx, ext.bossHazards);
      if (ext && ext.bossEffects.length) this._drawBossEffects(ctx, ext.bossEffects);

      if (ext && ext.walls.length) this._drawWalls(ctx, ext.walls, camX, camY, viewW, viewH);

      if (ext && ext.altars.length) this._drawAltars(ctx, ext.altars, camX, camY, viewW, viewH);
      if (ext && ext.chests.length) this._drawChests(ctx, ext.chests, camX, camY, viewW, viewH, core);
      if (ext && ext.totems?.length) this._drawTotems(ctx, ext.totems, camX, camY, viewW, viewH);
      if (ext && ext.flameTrails?.length) this._drawFlameTrails(ctx, ext.flameTrails, camX, camY, viewW, viewH);
      if (ext && ext.railFissures?.length) this._drawRailFissures(ctx, ext.railFissures);
      if (ext && ext.starfalls?.length) this._drawStarfalls(ctx, ext.starfalls);
      if (ext && ext.blackholes?.length) this._drawBlackholes(ctx, ext.blackholes);
      if (ext && ext.turrets?.length) this._drawTurrets(ctx, ext.turrets);
      if (ext && ext.portal) this._drawPortal(ctx, ext.portal);

      // 6. Warding Ring (garlic) rotating gothic magic circle under alive hunter(s)
      if (!sim.player.downed) {
        const garlic = sim.player.weapons.find((w) => w.id === "garlic");
        if (garlic) this._drawGarlicCircle(ctx, sim.player, core.getWeaponRange(garlic), core.isWeaponEvolved(garlic) || garlic.level >= 10);
      }
      if (hasP2 && !ext.p2.downed) {
        const g2 = ext.p2.weapons.find((w) => w.id === "garlic");
        if (g2) {
          const r2 = core.withActiveHunter ? core.withActiveHunter(ext.p2, () => core.getWeaponRange(g2)) : core.getWeaponRange(g2);
          this._drawGarlicCircle(ctx, ext.p2, r2, core.isWeaponEvolved(g2) || g2.level >= 10);
        }
      }

      if (bossSummon) this._drawBossSummonCircle(ctx, bossSummon);

      // 8. XP Crystals & Pale-Gold Soul Shards
      this._drawXpOrbs(ctx, sim.expOrbs, focusHunter, camX, camY, viewW, viewH);
      if (ext && ext.soulOrbs.length) this._drawSoulOrbs(ctx, ext.soulOrbs, focusHunter, camX, camY, viewW, viewH);

      // 9. Hex Mines, Shadow Decoys & Ash Crown Spectral Wisps
      this._drawMines(ctx, sim.mines);
      if (ext && ext.decoys.length) this._drawDecoys(ctx, ext.decoys);
      if (ext && ext.wisps.length) this._drawWisps(ctx, ext.wisps);

      // 10. Ground-layer Weapon FX
      this._drawWeaponFx(ctx, "ground");

      // 11. Enemies & Mini-Bosses (+ Obelisk Siege ritual tethers)
      if (ext && ext.worldEvent?.kind === "obelisk_siege") this._drawObeliskTethers(ctx, sim.enemies);
      if (ext && ext.chainLinks.length) this._drawChainLinks(ctx, ext.chainLinks);
      if (ext && ext.wardenLinks?.length) this._drawWardenLinks(ctx, ext.wardenLinks);
      for (let i = 0; i < sim.enemies.length; i++) {
        const e = sim.enemies[i];
        if (e.x < camX - 150 || e.x > camX + viewW + 150 || e.y < camY - 150 || e.y > camY + viewH + 150) continue;
        this._drawEnemy(ctx, e, focusHunter);
      }
      if (ext && ext.mirrors.length) this._drawMirrors(ctx, ext.mirrors);

      // 12. Rune Orbs & Autonomous Shadow Familiar Ravens
      if (!sim.player.downed) this._drawOrbitWeapons(ctx, sim.player, core, "p1:");
      if (hasP2 && !ext.p2.downed) {
        if (core.withActiveHunter) core.withActiveHunter(ext.p2, () => this._drawOrbitWeapons(ctx, ext.p2, core, "p2:"));
        else this._drawOrbitWeapons(ctx, ext.p2, core, "p2:");
      }
      if (ext && ext.familiars.length) this._drawFamiliars(ctx, ext.familiars);
    }

    // 13. Shadowstep Dash Spectral Afterimages (or Live Title Screen Diorama Props & Lurking Boss Silhouette)
    if (isTitle) {
      this._drawTitleDiorama(ctx, sim.player);
    } else {
      this._drawAfterimages(ctx);
    }

    // 13b & 14. Living Arsenal Halo + Animated Witch-Hunters (P1 & P2 in Co-op!)
    if (!isTitle && !deathCinematic) {
      if (!sim.player.downed) this._drawFloatingArsenal(ctx, sim, core, "back", sim.player, false);
      if (hasP2 && !ext.p2.downed) this._drawFloatingArsenal(ctx, sim, core, "back", ext.p2, true);
    }

    // 13c. Co-op Twin-Lantern Resonance braided tether when both hunters stand within 260px
    if (!isTitle && !deathCinematic && hasP2 && ext.resonanceActive && !sim.player.downed && !ext.p2.downed) {
      this._drawResonanceTether(ctx, sim.player, ext.p2);
    }

    this._drawPlayer(ctx, sim.player, ext, isTitle, lanternFactor, deathCinematic, false);
    if (hasP2) {
      this._drawPlayer(ctx, ext.p2, ext, false, lanternFactor, deathCinematic, true);
    }

    if (!isTitle && !deathCinematic) {
      if (!sim.player.downed) this._drawFloatingArsenal(ctx, sim, core, "front", sim.player, false);
      if (hasP2 && !ext.p2.downed) this._drawFloatingArsenal(ctx, sim, core, "front", ext.p2, true);
    }

    if (!isTitle) {
      if (ext && ext.bells.length) this._drawBells(ctx, ext.bells);
      if (ext && ext.mortars.length) this._drawMortars(ctx, ext.mortars);
      if (ext && ext.plagueFlasks.length) this._drawPlagueFlasks(ctx, ext.plagueFlasks);
      if (ext && ext.lobberFlasks?.length) this._drawLobberFlasks(ctx, ext.lobberFlasks);
      if (ext && ext.guillotines.length) this._drawGuillotines(ctx, ext.guillotines);
      if (ext && ext.railLocks?.length) this._drawRailLocks(ctx, sim.player, ext.railLocks);
      if (ext && !sim.player.downed && ext.aegisCharges > 0) this._drawAegis(ctx, sim.player, ext);
      if (hasP2 && !ext.p2.downed && ext.p2Ext && ext.p2Ext.aegisCharges > 0) this._drawAegis(ctx, ext.p2, ext.p2Ext);
      if (ext && ext.katanaSlashes?.length) this._drawKatanaSlashes(ctx, ext.katanaSlashes);
      if (ext && ext.daggers?.length) this._drawDaggers(ctx, ext.daggers);
      if (ext && ext.nanobombs?.length) this._drawNanobombs(ctx, ext.nanobombs);
      this._drawProjectiles(ctx, sim.projectiles, camX, camY, viewW, viewH);

      // 16. Enemy Projectiles
      const pStamps = this.atlas.projSprites;
      const eMinX = camX - 28, eMaxX = camX + viewW + 28;
      const eMinY = camY - 28, eMaxY = camY + viewH + 28;
      for (let i = 0; i < sim.enemyProjectiles.length; i++) {
        const ep = sim.enemyProjectiles[i];
        if (ep.x < eMinX || ep.x > eMaxX || ep.y < eMinY || ep.y > eMaxY) continue;
        if (ep.kind === "scythe" || ep.kind === "reaper_boom") {
          const isBoom = ep.kind === "reaper_boom";
          const paused = isBoom && ep.boomState === "pause";
          ctx.save();
          ctx.translate(ep.x, ep.y);
          if (paused) {
            const aimBack = Math.atan2(focusHunter.y - ep.y, focusHunter.x - ep.x);
            ctx.strokeStyle = "rgba(255, 240, 194, 0.52)";
            ctx.lineWidth = 1.5;
            ctx.setLineDash([6, 5]);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(aimBack) * 95, Math.sin(aimBack) * 95);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          ctx.rotate(this.elapsedSec * (paused ? 26 : 16) + ep.uid);
          const rad = isBoom ? 13 : 10;
          ctx.strokeStyle = paused ? "#F5C451" : "#E03E4F";
          ctx.lineWidth = isBoom ? 4.5 : 4;
          ctx.beginPath();
          ctx.arc(0, 0, rad, -1.0, 1.5);
          ctx.stroke();
          ctx.strokeStyle = paused ? "#FFFFFF" : "#F2EAD8";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, rad, -0.75, 1.25);
          ctx.stroke();
          ctx.restore();
        } else if (ep.kind === "sniper") {
          const ang = Math.atan2(ep.vy, ep.vx);
          const tx = Math.cos(ang), ty = Math.sin(ang);
          ctx.strokeStyle = "rgba(224, 62, 79, 0.55)";
          ctx.lineWidth = 7;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(ep.x - tx * 24, ep.y - ty * 24);
          ctx.lineTo(ep.x + tx * 8, ep.y + ty * 8);
          ctx.stroke();
          ctx.strokeStyle = "#FF6B7A";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(ep.x - tx * 18, ep.y - ty * 18);
          ctx.lineTo(ep.x + tx * 8, ep.y + ty * 8);
          ctx.stroke();
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(ep.x - tx * 8, ep.y - ty * 8);
          ctx.lineTo(ep.x + tx * 8, ep.y + ty * 8);
          ctx.stroke();
        } else if (ep.kind === "chrono") {
          ctx.drawImage(pStamps.enemy_chrono, Math.round(ep.x - 9), Math.round(ep.y - 9));
          if (ep.pendulumState === "frozen") {
            ctx.strokeStyle = "#F5C451";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(ep.x, ep.y, 13, 0, Math.PI * 2);
            ctx.stroke();
            if (typeof ep.reaimAngle === "number") {
              ctx.save();
              ctx.strokeStyle = "rgba(245, 196, 81, 0.55)";
              ctx.lineWidth = 1.4;
              ctx.setLineDash([5, 5]);
              ctx.beginPath();
              ctx.moveTo(ep.x, ep.y);
              ctx.lineTo(ep.x + Math.cos(ep.reaimAngle) * 78, ep.y + Math.sin(ep.reaimAngle) * 78);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.restore();
            }
          }
        } else if (ep.kind === "void") {
          ctx.drawImage(pStamps.enemy_void, Math.round(ep.x - 9), Math.round(ep.y - 9));
        } else {
          ctx.drawImage(pStamps.enemy_orb, Math.round(ep.x - 9), Math.round(ep.y - 9));
        }
      }

      // 17. Foreground Weapon FX
      this._drawWeaponFx(ctx, "top");

      // 18. Pooled Particles
      this._drawParticles(ctx, camX, camY, viewW, viewH);

      // 19. Layered Floating Pixel Damage Numbers & Diegetic Interactable Prompts (P1 & P2!)
      this._drawDamageNumbers(ctx, camX, camY, viewW, viewH);
      if (ext && !ext.pendingChest && !ext.inShop) {
        if (ext.nearbyInteractable && !sim.player.downed) {
          this._drawInteractPrompt(ctx, ext.nearbyInteractable, this.p1UseXboxPrompt ? "X" : "E");
        }
        if (hasP2 && ext.p2NearbyInteractable && !ext.p2.downed) {
          const sameTarget = ext.nearbyInteractable && ext.nearbyInteractable.chest === ext.p2NearbyInteractable.chest && ext.nearbyInteractable.slotIdx === ext.p2NearbyInteractable.slotIdx;
          if (!sameTarget) {
            this._drawInteractPrompt(ctx, ext.p2NearbyInteractable, this.p2UseXboxPrompt ? "X" : "ENTER", "#5EEAD4");
          }
        }
      }
    }

    ctx.restore();

    // 20. Quarter-Resolution Dynamic Darkness & Pre-Baked Glow Lightmap (clipped cleanly to viewport!)
    this._renderDynamicLightmap(ctx, sim, ext, propLights, camX, camY, scale, isTitle, lanternFactor, vp);

    ctx.restore();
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
    const glows = this.atlas.glows;
    for (let i = 0; i < zones.length; i++) {
      const bz = zones[i];
      if (bz.x + bz.radius < camX || bz.x - bz.radius > camX + viewW || bz.y + bz.radius < camY || bz.y - bz.radius > camY + viewH) continue;
      const a = Math.min(1, bz.life / 0.6);
      const r = bz.radius * (0.9 + Math.sin(this.elapsedSec * 12 + bz.uid) * 0.1);
      ctx.globalAlpha = a * 0.56;
      ctx.drawImage(bz.evolved ? glows.teal : glows.amber, bz.x - r, bz.y - r, r * 2, r * 2);
      ctx.globalAlpha = a;
      if (!this.highIntensity) {
        for (let f = 0; f < 4; f++) {
          const ang = (f / 4) * Math.PI * 2 + this.elapsedSec * 2 + bz.uid;
          const rr = bz.radius * 0.45 * (0.5 + 0.5 * Math.sin(this.elapsedSec * 9 + f * 2));
          ctx.fillStyle = bz.evolved ? (f % 2 === 0 ? "#5EEAD4" : "#F5C451") : (f % 2 === 0 ? "#FF7A3D" : "#F5C451");
          ctx.fillRect(Math.round(bz.x + Math.cos(ang) * rr - 2), Math.round(bz.y + Math.sin(ang) * rr - 3), 4, 5);
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  _drawEmberVortices(ctx, vortices, camX, camY, viewW, viewH) {
    const glows = this.atlas.glows;
    for (let i = 0; i < vortices.length; i++) {
      const vx = vortices[i];
      if (vx.x + vx.radius < camX || vx.x - vx.radius > camX + viewW || vx.y + vx.radius < camY || vx.y - vx.radius > camY + viewH) continue;
      const a = Math.min(1, vx.life / 0.55);
      const r = vx.radius * (0.92 + Math.sin(this.elapsedSec * 14 + vx.uid) * 0.08);
      ctx.globalAlpha = a * 0.65;
      ctx.drawImage(glows.amber, vx.x - r, vx.y - r, r * 2, r * 2);
      ctx.save();
      ctx.translate(vx.x, vx.y);
      ctx.rotate(this.elapsedSec * 5.5 + vx.uid);
      ctx.globalAlpha = a * 0.85;
      ctx.strokeStyle = "#F5C451";
      ctx.lineWidth = 2.5;
      for (let k = 0; k < 3; k++) {
        const sa = (k / 3) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.58, sa, sa + 1.1);
        ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  _drawTotems(ctx, totems, camX, camY, viewW, viewH) {
    const glows = this.atlas.glows;
    // Searing laser fences stretching between any two Conduits within 360px
    if (totems.length >= 2) {
      ctx.save();
      ctx.lineCap = "round";
      for (let a = 0; a < totems.length; a++) {
        for (let b = a + 1; b < totems.length; b++) {
          const ta = totems[a], tb = totems[b];
          const dx = tb.x - ta.x, dy = tb.y - ta.y;
          if (dx * dx + dy * dy > 360 * 360) continue;
          const evo = ta.evolved || tb.evolved;
          ctx.strokeStyle = evo ? "rgba(245, 196, 81, 0.42)" : "rgba(94, 234, 212, 0.38)";
          ctx.lineWidth = evo ? 11 : 7;
          ctx.beginPath();
          ctx.moveTo(ta.x, ta.y - 10);
          ctx.lineTo(tb.x, tb.y - 10);
          ctx.stroke();
          ctx.strokeStyle = evo ? "#F5C451" : "#5EEAD4";
          ctx.lineWidth = evo ? 4 : 2.5;
          ctx.beginPath();
          ctx.moveTo(ta.x, ta.y - 10);
          ctx.lineTo(tb.x, tb.y - 10);
          ctx.stroke();
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(ta.x, ta.y - 10);
          ctx.lineTo(tb.x, tb.y - 10);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    for (let i = 0; i < totems.length; i++) {
      const sp = totems[i];
      if (sp.x < camX - 48 || sp.x > camX + viewW + 48 || sp.y < camY - 48 || sp.y > camY + viewH + 48) continue;
      const a = Math.min(1, sp.life / 0.8);
      ctx.globalAlpha = a * 0.5;
      ctx.drawImage(sp.evolved ? glows.gold : glows.teal, sp.x - 28, sp.y - 30, 56, 56);
      ctx.globalAlpha = a;
      ctx.drawImage(this.atlas.icons.totem, Math.round(sp.x - 16), Math.round(sp.y - 24), 32, 32);
      ctx.globalAlpha = 1;
    }
  }

  _drawRailLocks(ctx, player, locks) {
    const glows = this.atlas.glows;
    ctx.save();
    for (let i = 0; i < locks.length; i++) {
      const rl = locks[i];
      const p = 1 - Math.max(0, rl.timer / rl.maxTimer);
      const tx = rl.tx ?? (player.x + Math.cos(rl.angle) * 420);
      const ty = rl.ty ?? (player.y + Math.sin(rl.angle) * 420);
      const ex = player.x + Math.cos(rl.angle) * rl.range;
      const ey = player.y + Math.sin(rl.angle) * rl.range;
      const col = rl.evolved ? "#F5C451" : "#FF4D6D";

      // Crisp dashed crimson/gold tracking laser sight to live target + faint through-line
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.14 + p * 0.24;
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 8]);
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(ex, ey); ctx.stroke();

      ctx.globalAlpha = 0.35 + p * 0.6;
      ctx.lineWidth = 1.4 + p * 1.6;
      ctx.setLineDash([10, 5]);
      ctx.beginPath(); ctx.moveTo(player.x, player.y); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.setLineDash([]);

      // Glowing ember charge ring gathering at hunter's muzzle
      const mx = player.x + Math.cos(rl.angle) * 14;
      const my = player.y + Math.sin(rl.angle) * 14;
      const mR = 16 * (1 - p * 0.6) + 4;
      ctx.globalAlpha = 0.4 + p * 0.5;
      ctx.drawImage(rl.evolved ? glows.gold : glows.crimson, mx - mR, my - mR, mR * 2, mR * 2);
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(mx, my, mR * 0.55, 0, Math.PI * 2); ctx.stroke();

      // Shrinking gothic diamond crosshair reticle tightening onto locked target!
      const retR = 34 * (1 - p * 0.58) + 9;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(p * 0.75);
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.55 + p * 0.45;
      ctx.lineWidth = 1.6 + p * 0.8;
      ctx.beginPath();
      ctx.moveTo(0, -retR); ctx.lineTo(retR, 0); ctx.lineTo(0, retR); ctx.lineTo(-retR, 0);
      ctx.closePath();
      ctx.stroke();
      // 4 cardinal lock ticks
      const tk = retR + 6;
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-tk, 0); ctx.lineTo(-retR + 4, 0);
      ctx.moveTo(tk, 0); ctx.lineTo(retR - 4, 0);
      ctx.moveTo(0, -tk); ctx.lineTo(0, -retR + 4);
      ctx.moveTo(0, tk); ctx.lineTo(0, retR - 4);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawRailFissures(ctx, fissures) {
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < fissures.length; i++) {
      const f = fissures[i];
      const a = Math.max(0, Math.min(1, f.life / f.maxLife));
      ctx.globalAlpha = a * 0.42;
      ctx.strokeStyle = "#E03E4F";
      ctx.lineWidth = 16 * a + 4;
      ctx.beginPath(); ctx.moveTo(f.sx, f.sy); ctx.lineTo(f.ex, f.ey); ctx.stroke();
      ctx.globalAlpha = a * 0.82;
      ctx.strokeStyle = "#F5C451";
      ctx.lineWidth = 5 * a + 1;
      ctx.beginPath(); ctx.moveTo(f.sx, f.sy); ctx.lineTo(f.ex, f.ey); ctx.stroke();
    }
    ctx.restore();
  }

  _drawFlameTrails(ctx, trails, camX, camY, viewW, viewH) {
    const glows = this.atlas.glows;
    ctx.save();
    for (let i = 0; i < trails.length; i++) {
      const ft = trails[i];
      if (ft.x < camX - 90 || ft.x > camX + viewW + 90 || ft.y < camY - 90 || ft.y > camY + viewH + 90) continue;
      const a = Math.max(0, Math.min(1, ft.life / ft.maxLife));
      const flick = Math.sin(this.elapsedSec * 14 + ft.uid * 1.7);
      const r = ft.radius * (0.86 + flick * 0.09);
      ctx.globalAlpha = a * 0.42;
      ctx.drawImage(ft.evolved ? glows.gold : glows.amber, ft.x - r, ft.y - r, r * 2, r * 2);
      // Molten ringed ground ember + dancing flame tongues!
      ctx.globalAlpha = a * 0.78;
      ctx.strokeStyle = ft.evolved ? "#F5C451" : "#FF5A36";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ft.x, ft.y, r * 0.68, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = ft.dashBoost ? "#FF7A3D" : (ft.evolved ? "#F5C451" : "#E03E4F");
      for (let t = 0; t < 3; t++) {
        const ang = (t / 3) * Math.PI * 2 + ft.uid;
        const ox = Math.cos(ang) * r * 0.28;
        const oy = Math.sin(ang) * r * 0.22;
        const fh = (10 + (t % 2) * 5 + flick * 3) * a;
        ctx.beginPath();
        ctx.moveTo(ft.x + ox - 4, ft.y + oy + 2);
        ctx.lineTo(ft.x + ox, ft.y + oy - fh);
        ctx.lineTo(ft.x + ox + 4, ft.y + oy + 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = ft.evolved ? "#FFFFFF" : "#FFF0B8";
      ctx.beginPath(); ctx.arc(ft.x, ft.y, r * 0.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  _drawStarfalls(ctx, starfalls) {
    ctx.save();
    for (let i = 0; i < starfalls.length; i++) {
      const sf = starfalls[i];
      const landed = Boolean(sf.landed || sf.impacted);
      if (!landed) {
        const maxT = sf.maxTimer || sf.maxFuse || 0.85;
        const curT = sf.timer !== undefined ? sf.timer : (sf.fuse ?? 0);
        const p = 1 - Math.max(0, curT / maxT);
        const col = sf.evolved ? "#F5C451" : "#FF4D6D";
        ctx.save();
        ctx.translate(sf.x, sf.y);
        // Celestial Astrolabe targeting ring + cardinal degree ticks
        ctx.fillStyle = sf.evolved ? `rgba(245, 196, 81, ${(0.08 + p * 0.12).toFixed(3)})` : `rgba(224, 62, 79, ${(0.08 + p * 0.12).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(0, 0, sf.radius, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.48 + p * 0.48;
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(0, 0, sf.radius, 0, Math.PI * 2); ctx.stroke();
        // Shrinking white-hot lock ring
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(0, 0, Math.max(6, sf.radius * (1 - p)), 0, Math.PI * 2); ctx.stroke();
        // Counter-rotating inscribed gothic 8-point celestial star!
        ctx.rotate(this.elapsedSec * 1.8 + sf.uid);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.4;
        const rr = sf.radius * 0.78;
        ctx.beginPath();
        ctx.moveTo(0, -rr); ctx.lineTo(rr, 0); ctx.lineTo(0, rr); ctx.lineTo(-rr, 0); ctx.closePath();
        ctx.stroke();
        ctx.rotate(Math.PI * 0.25);
        ctx.strokeStyle = "#FFF2C2";
        ctx.globalAlpha = 0.32 + p * 0.52;
        ctx.beginPath();
        ctx.moveTo(0, -rr * 0.84); ctx.lineTo(rr * 0.84, 0); ctx.lineTo(0, rr * 0.84); ctx.lineTo(-rr * 0.84, 0); ctx.closePath();
        ctx.stroke();
        // 12 outer astrolabe clock ticks
        for (let k = 0; k < 12; k++) {
          const ka = (k / 12) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ka) * (sf.radius - 7), Math.sin(ka) * (sf.radius - 7));
          ctx.lineTo(Math.cos(ka) * (sf.radius + 4), Math.sin(ka) * (sf.radius + 4));
          ctx.stroke();
        }
        ctx.restore();
      } else {
        // Blazing scorched impact crater awaiting Lv.10 aftershocks
        ctx.globalAlpha = 0.46;
        ctx.drawImage(this.atlas.glows.crimson, sf.x - sf.radius, sf.y - sf.radius, sf.radius * 2, sf.radius * 2);
        ctx.strokeStyle = "#F5C451";
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([7, 6]);
        ctx.beginPath(); ctx.arc(sf.x, sf.y, sf.radius * 0.82, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }

  _drawBlackholes(ctx, blackholes) {
    const glows = this.atlas.glows;
    ctx.save();
    for (let i = 0; i < blackholes.length; i++) {
      const bh = blackholes[i];
      const a = Math.min(1, bh.life * 2.5);
      const r = bh.radius;
      ctx.globalAlpha = a * 0.36;
      ctx.drawImage(bh.evolved ? glows.gold : glows.violet, bh.x - r * 0.78, bh.y - r * 0.78, r * 1.56, r * 1.56);

      ctx.save();
      ctx.translate(bh.x, bh.y);
      // Faint outer gravitational pull ring
      ctx.strokeStyle = bh.evolved ? "rgba(245, 196, 81, 0.25)" : "rgba(192, 86, 255, 0.25)";
      ctx.lineWidth = 1.4;
      ctx.setLineDash([8, 10]);
      ctx.beginPath(); ctx.arc(0, 0, r * 0.85, -this.elapsedSec * 1.2, -this.elapsedSec * 1.2 + Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);

      // 4 Spiraling inflowing plasma accretion arms!
      const spin = this.elapsedSec * (bh.evolved ? 5.6 : 4.2) + bh.uid;
      ctx.lineCap = "round";
      for (let arm = 0; arm < 4; arm++) {
        const baseA = spin + (arm / 4) * Math.PI * 2;
        ctx.strokeStyle = arm % 2 === 0 ? (bh.evolved ? "#F5C451" : "#D87CFF") : (bh.evolved ? "#FF4D6D" : "#9333EA");
        ctx.globalAlpha = a * 0.78;
        ctx.lineWidth = bh.evolved ? 3.2 : 2.4;
        ctx.beginPath();
        for (let s = 0; s <= 7; s++) {
          const f = s / 7;
          const rad = (bh.evolved ? 22 : 17) + f * (r * 0.56);
          const ang = baseA + f * 1.65;
          const px = Math.cos(ang) * rad, py = Math.sin(ang) * rad * 0.82;
          if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // Tilted glowing event-horizon accretion disk ellipse
      ctx.save();
      ctx.rotate(-0.32);
      ctx.strokeStyle = bh.evolved ? "#FFF2C2" : "#F5D0FE";
      ctx.globalAlpha = a * 0.85;
      ctx.lineWidth = bh.evolved ? 3 : 2;
      ctx.beginPath(); ctx.ellipse(0, 0, bh.evolved ? 42 : 34, bh.evolved ? 13 : 10, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();

      // Orbiting starlight debris specks sucked into the void
      for (let d = 0; d < 8; d++) {
        const da = -spin * 1.4 + (d / 8) * Math.PI * 2;
        const dr = 28 + ((d * 17 + this.elapsedSec * 40) % 44);
        ctx.fillStyle = d % 2 === 0 ? "#FFFFFF" : (bh.evolved ? "#F5C451" : "#D87CFF");
        ctx.globalAlpha = a * 0.82;
        ctx.fillRect(Math.round(Math.cos(da) * dr - 1.5), Math.round(Math.sin(da) * dr - 1.5), 3, 3);
      }

      // Pitch-black singularity core + blinding photon-sphere rim
      ctx.globalAlpha = a;
      ctx.fillStyle = "#05070D";
      ctx.beginPath(); ctx.arc(0, 0, bh.evolved ? 21 : 17, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = bh.evolved ? "#F5C451" : "#D87CFF";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, bh.evolved ? 22 : 18, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(0, 0, bh.evolved ? 20.5 : 16.5, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawTurrets(ctx, turrets) {
    const pStamps = this.atlas.projSprites;
    const glows = this.atlas.glows;
    ctx.save();
    for (let i = 0; i < turrets.length; i++) {
      const tu = turrets[i];
      const frac = Math.max(0, Math.min(1, tu.life / Math.max(0.1, tu.maxLife || 14)));
      const ringR = tu.evolved ? 17 : 15;

      // Soft pre-baked floor glow + sleek circular lifetime progress arc around the tripod base
      if (glows) {
        ctx.globalAlpha = tu.evolved ? 0.36 : 0.24;
        const gImg = tu.evolved ? glows.crimson : glows.gold;
        ctx.drawImage(gImg, Math.round(tu.x - 24), Math.round(tu.y - 20), 48, 48);
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = "rgba(9, 12, 18, 0.72)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(tu.x, tu.y + 4, ringR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = tu.evolved ? "#E03E4F" : "#F5C451";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(tu.x, tu.y + 4, ringR, -Math.PI * 0.5, -Math.PI * 0.5 + frac * Math.PI * 2);
      ctx.stroke();

      // Heavy wrought-iron & brass tripod pedestal planted on the floor
      const baseSt = tu.evolved ? pStamps.turret_evo : pStamps.turret_base;
      ctx.drawImage(baseSt, Math.round(tu.x - baseSt.width * 0.5), Math.round(tu.y - baseSt.height * 0.5));

      // Independently rotating turret head with crisp recoil kick & barrel-tip muzzle spark
      const headSt = tu.evolved ? pStamps.turret_head_evo : pStamps.turret_head_base;
      const recoilPx = (tu.recoil || 0) * 3.2;
      const pivX = tu.evolved ? 9 : 8;
      const pivY = tu.evolved ? 10 : 8;
      ctx.save();
      ctx.translate(tu.x, tu.y - 3);
      ctx.rotate(tu.angle);
      ctx.drawImage(headSt, Math.round(-pivX - recoilPx), Math.round(-pivY));

      if (tu.muzzleFlash > 0) {
        const mf = Math.min(1, tu.muzzleFlash / 0.09);
        const tipX = (tu.evolved ? 18 : 15) - recoilPx;
        ctx.globalAlpha = 0.85 * mf;
        if (tu.evolved) {
          // Twin crimson-white muzzle bursts for Iron Bastion
          for (const oy of [-4.5, 4.5]) {
            ctx.fillStyle = "#E03E4F";
            ctx.fillRect(tipX, oy - 3, 7 * mf + 2, 6);
            ctx.fillStyle = "#FFF1D0";
            ctx.fillRect(tipX, oy - 1.5, 4 * mf + 1, 3);
          }
        } else {
          // Crisp brass-gold muzzle spark at barrel tip
          ctx.fillStyle = "#F5C451";
          ctx.fillRect(tipX, -3.5, 7 * mf + 2, 7);
          ctx.fillStyle = "#FFF7DC";
          ctx.fillRect(tipX, -1.5, 4 * mf + 1, 3);
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _drawAegis(ctx, player, ext) {
    const pStamps = this.atlas.projSprites;
    const evoLv = ext ? 10 : 5;
    const evolved = Boolean(player.weapons.find((w) => w.id === "aegis" && w.level >= evoLv));
    const st = evolved ? pStamps.aegis_evo : pStamps.aegis_shield;
    const count = ext.aegisCharges;
    const rad = 38;
    ctx.save();
    for (let i = 0; i < count; i++) {
      const a = ext.aegisAngle + (i / Math.max(1, count)) * Math.PI * 2;
      const sx = Math.round(player.x + Math.cos(a) * rad - st.width * 0.5);
      const sy = Math.round(player.y + Math.sin(a) * rad - st.height * 0.5);
      ctx.drawImage(st, sx, sy);
    }
    ctx.restore();
  }

  _drawKatanaSlashes(ctx, slashes) {
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < slashes.length; i++) {
      const ks = slashes[i];
      const maxT = ks.maxTimer || ks.maxFuse || 0.25;
      const curT = ks.timer !== undefined ? ks.timer : (ks.fuse ?? 0);
      const p = 1 - Math.max(0, curT / maxT);
      const r = (ks.evolved ? 64 : 44) * (0.72 + p * 0.42);
      ctx.save();
      ctx.translate(ks.x, ks.y);
      ctx.rotate(ks.angle);
      // Anime Judgment Cut dimensional crescent smear + crisscrossing razor light cuts!
      ctx.globalAlpha = 0.35 + p * 0.55;
      ctx.strokeStyle = ks.evolved ? "#F5C451" : "#7DD3FC";
      ctx.lineWidth = ks.evolved ? 12 : 8;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.76, -1.05, 1.05); ctx.stroke();
      ctx.strokeStyle = ks.evolved ? "#FF4D6D" : "#FFFFFF";
      ctx.lineWidth = ks.evolved ? 4.5 : 3;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.8, -1.12, 1.12); ctx.stroke();
      // Razor straight spatial cut bisecting the crescent
      const dx = r * 1.15;
      ctx.strokeStyle = ks.evolved ? "#FFF5D6" : "#FFFFFF";
      ctx.globalAlpha = 0.88;
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-dx, 0); ctx.lineTo(dx, 0); ctx.stroke();
      if (ks.evolved) {
        ctx.strokeStyle = "#7DD3FC";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-dx * 0.65, -dx * 0.42); ctx.lineTo(dx * 0.65, dx * 0.42);
        ctx.moveTo(-dx * 0.65, dx * 0.42); ctx.lineTo(dx * 0.65, -dx * 0.42);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _drawDaggers(ctx, daggers) {
    const st = this.atlas.projSprites.knife_proj_evo || this.atlas.projSprites.dagger_proj;
    ctx.save();
    for (let i = 0; i < daggers.length; i++) {
      const dg = daggers[i];
      ctx.save();
      ctx.translate(dg.x, dg.y);
      ctx.rotate(dg.angle);
      ctx.drawImage(st, -st.width * 0.5, -st.height * 0.5);
      ctx.restore();
    }
    ctx.restore();
  }

  _drawNanobombs(ctx, nanobombs) {
    const glows = this.atlas.glows;
    ctx.save();
    for (let i = 0; i < nanobombs.length; i++) {
      const nb = nanobombs[i];
      const r = nb.evolved ? 34 : 24;
      ctx.globalAlpha = 0.55;
      ctx.drawImage(nb.evolved ? glows.gold : glows.cyan, nb.x - r * 1.6, nb.y - r * 1.6, r * 3.2, r * 3.2);
      ctx.save();
      ctx.translate(nb.x, nb.y);
      // Rotating jagged Tesla lightning tendrils around plasma orb!
      ctx.strokeStyle = nb.evolved ? "#F5C451" : "#7DD3FC";
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 2;
      const arcs = nb.evolved ? 5 : 3;
      for (let k = 0; k < arcs; k++) {
        const a0 = this.elapsedSec * 7 + k * (Math.PI * 2 / arcs) + nb.uid;
        const a1 = a0 + 0.72;
        const rm = r * 0.94 + Math.sin(this.elapsedSec * 24 + k * 5) * 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a0) * r * 0.72, Math.sin(a0) * r * 0.72);
        ctx.lineTo(Math.cos((a0 + a1) * 0.5) * rm, Math.sin((a0 + a1) * 0.5) * rm);
        ctx.lineTo(Math.cos(a1) * r * 0.72, Math.sin(a1) * r * 0.72);
        ctx.stroke();
      }
      ctx.fillStyle = nb.evolved ? "#F5C451" : "#5EEAD4";
      ctx.beginPath(); ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath(); ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawInteractPrompt(ctx, nb, keyLabel = "E", accentCol = "#F5C451") {
    const text = nb.cost > 0 ? `[${keyLabel}] ✦ ${nb.cost}` : `[${keyLabel}]`;
    const fade = nb.dist !== undefined ? Math.max(0.25, Math.min(1, (118 - nb.dist) / 36)) : 1;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.font = '700 12px "Inter", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const bx = Math.round(nb.x);
    const by = Math.round(nb.y - 40 + Math.sin(this.elapsedSec * 4.5) * 1.5);
    ctx.fillStyle = "rgba(9, 12, 18, 0.85)";
    ctx.fillText(text, bx + 1, by + 1.5);
    ctx.fillStyle = nb.affordable ? accentCol : "#B84452";
    ctx.fillText(text, bx, by);
    ctx.restore();
  }

  _drawBossDreadRing(ctx, ring, player) {
    const pulse = 0.65 + Math.sin(this.elapsedSec * 3.8) * 0.2;
    const dist = Math.hypot(player.x - ring.x, player.y - ring.y);
    const nearEdge = dist > ring.radius - 130;
    const outside = dist > ring.radius;
    ctx.save();
    ctx.translate(ring.x, ring.y);
    // Outer soft crimson warning band
    ctx.strokeStyle = outside
      ? "rgba(224, 62, 79, 0.42)"
      : nearEdge ? "rgba(224, 62, 79, 0.24)" : "rgba(224, 62, 79, 0.14)";
    ctx.lineWidth = outside ? 22 : 14;
    ctx.beginPath();
    ctx.arc(0, 0, ring.radius, 0, Math.PI * 2);
    ctx.stroke();
    // Crisp gothic forged-crimson dashed perimeter
    ctx.strokeStyle = outside ? "#FF6B7A" : `rgba(224, 62, 79, ${(0.55 + pulse * 0.35).toFixed(3)})`;
    ctx.lineWidth = outside ? 3.2 : 2.2;
    ctx.setLineDash([18, 10]);
    ctx.lineDashOffset = -this.elapsedSec * 28;
    ctx.beginPath();
    ctx.arc(0, 0, ring.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Antique-gold ritual compass ticks around the 640px Dread Ring
    ctx.strokeStyle = "rgba(245, 196, 81, 0.55)";
    ctx.lineWidth = 1.6;
    const ticks = 24;
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * Math.PI * 2 + this.elapsedSec * 0.08;
      const inner = i % 3 === 0 ? ring.radius - 14 : ring.radius - 7;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      ctx.lineTo(Math.cos(a) * (ring.radius + 5), Math.sin(a) * (ring.radius + 5));
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawEnemyPools(ctx, pools, camX, camY, viewW, viewH) {
    const glows = this.atlas.glows;
    for (let i = 0; i < pools.length; i++) {
      const ep = pools[i];
      if (ep.x + ep.radius < camX || ep.x - ep.radius > camX + viewW || ep.y + ep.radius < camY || ep.y - ep.radius > camY + viewH) continue;
      const fade = Math.min(1, ep.life / 0.55);
      const pulse = 0.92 + Math.sin(this.elapsedSec * 7 + ep.uid) * 0.08;
      const r = ep.radius * pulse;
      const isFrost = ep.kind === "frost_void";
      const isRift = ep.kind === "slash_rift";
      ctx.save();
      ctx.globalAlpha = fade * (isRift ? 0.62 : 0.54);
      ctx.drawImage(isFrost ? glows.violet : isRift ? glows.crimson : glows.amber, ep.x - r, ep.y - r, r * 2, r * 2);
      ctx.globalAlpha = fade * 0.78;
      ctx.strokeStyle = isFrost ? "#9AE6FF" : isRift ? "#FF4D6D" : "#FF7A3D";
      ctx.lineWidth = isRift ? 2.2 : 1.8;
      ctx.setLineDash(isRift ? [8, 5] : [5, 5]);
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, r * 0.86, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  _drawWardenLinks(ctx, links) {
    ctx.save();
    const dashOff = -this.elapsedSec * 36;
    for (let i = 0; i < links.length; i++) {
      const l = links[i];
      ctx.strokeStyle = "rgba(192, 86, 255, 0.28)";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(l.wx, l.wy);
      ctx.lineTo(l.tx, l.ty);
      ctx.stroke();

      ctx.strokeStyle = "#D87CFF";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = dashOff;
      ctx.beginPath();
      ctx.moveTo(l.wx, l.wy);
      ctx.lineTo(l.tx, l.ty);
      ctx.stroke();
      ctx.setLineDash([]);

      // Tiny crimson-violet aegis rune midpoint
      const mx = (l.wx + l.tx) * 0.5;
      const my = (l.wy + l.ty) * 0.5;
      ctx.fillStyle = "#F5D0FE";
      ctx.fillRect(mx - 2, my - 2, 4, 4);
    }
    ctx.restore();
  }

  _drawLobberFlasks(ctx, flasks) {
    for (let i = 0; i < flasks.length; i++) {
      const fl = flasks[i];
      const p = Math.max(0, Math.min(1, fl.elapsed / (fl.dur || 0.85)));
      const arcH = Math.sin(p * Math.PI) * 125;
      ctx.save();
      // Landing danger ring telegraph
      ctx.fillStyle = `rgba(255, 107, 61, ${(0.08 + p * 0.18).toFixed(3)})`;
      ctx.strokeStyle = "#FF6B3D";
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(fl.tx, fl.ty, fl.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "#FFD166";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(fl.tx, fl.ty, Math.max(6, fl.radius * p), 0, Math.PI * 2);
      ctx.stroke();
      // Tumbling cursed ember flask mid-air
      ctx.translate(fl.x, fl.y - arcH);
      ctx.rotate(p * Math.PI * 5);
      ctx.fillStyle = "#090C12";
      ctx.fillRect(-6, -6, 12, 12);
      ctx.fillStyle = "#FF6B3D";
      ctx.fillRect(-4, -4, 8, 8);
      ctx.fillStyle = "#FFF0C2";
      ctx.fillRect(-2, -2, 3, 3);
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

  _drawChests(ctx, chests, camX, camY, viewW, viewH, core = null) {
    const glows = this.atlas.glows;
    const ints = this.atlas.interactables;
    for (let i = 0; i < chests.length; i++) {
      const c = chests[i];
      if (c.x < camX - 110 || c.x > camX + viewW + 110 || c.y < camY - 90 || c.y > camY + viewH + 90) continue;

      if (c.kind === "multishop" && c.slots) {
        // RoR2 Tri-Pedestal Cache: 3 stone pedestals (2 revealed icons + 1 '?' mystery)
        for (let si = 0; si < c.slots.length; si++) {
          const sl = c.slots[si];
          const sx = Math.round(c.x + sl.offsetX);
          const sy = Math.round(c.y);
          if (!c.opened) {
            ctx.globalAlpha = 0.42;
            ctx.drawImage(sl.hidden ? glows.violet : glows.gold, sx - 26, sy - 28, 52, 52);
            ctx.globalAlpha = 1;
          }
          ctx.drawImage(ints.pedestal, sx - 21, sy - 10, 42, 36);
          if (!c.opened) {
            const ic = sl.hidden ? this.atlas.icons.mystery : (this.atlas.icons[sl.relicId] || this.atlas.icons.mystery);
            const bob = Math.sin(this.elapsedSec * 4.2 + c.uid + si * 1.4) * 3;
            ctx.drawImage(ic, sx - 12, Math.round(sy - 30 + bob), 24, 24);
          }
        }
        continue;
      }

      if (c.kind === "chance_shrine") {
        const spr = c.opened ? ints.chanceDormant : ints.chanceActive;
        const sx = Math.round(c.x);
        const sy = Math.round(c.y);
        if (!c.opened) {
          ctx.globalAlpha = 0.45 + Math.sin(this.elapsedSec * 4 + c.uid) * 0.12;
          ctx.drawImage(glows.gold, sx - 36, sy - 42, 72, 72);
          ctx.globalAlpha = 1;
        }
        ctx.drawImage(spr, sx - 24, sy - 42, 48, 60);
        continue;
      }

      const set = this.atlas.chests[c.tier] || this.atlas.chests.standard;
      const img = c.opened ? set.open : set.closed;
      const cx = Math.round(c.x);
      const cy = Math.round(c.y);
      if (!c.opened) {
        const gStamp = c.tier === "mythic" ? glows.crimson : c.tier === "gilded" ? glows.violet : glows.gold;
        ctx.globalAlpha = 0.46 + Math.sin(this.elapsedSec * 4.5 + c.uid) * 0.1;
        ctx.drawImage(gStamp, cx - 34, cy - 32, 68, 68);
        ctx.globalAlpha = 1;
      }
      ctx.drawImage(img, cx - 32, cy - 28, 64, 56);
    }
  }

  _drawPlagueClouds(ctx, clouds, camX, camY, viewW, viewH) {
    const glows = this.atlas.glows;
    for (let i = 0; i < clouds.length; i++) {
      const cl = clouds[i];
      if (cl.x + cl.radius < camX || cl.x - cl.radius > camX + viewW || cl.y + cl.radius < camY || cl.y - cl.radius > camY + viewH) continue;
      const a = Math.min(1, cl.life / 0.7);
      const r = cl.radius * (0.92 + Math.sin(this.elapsedSec * 7 + cl.uid) * 0.08);
      ctx.globalAlpha = a * 0.56;
      ctx.drawImage(cl.evolved ? glows.gold : glows.emerald, cl.x - r, cl.y - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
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
    const glow = this.atlas.glows.violet;
    for (let i = 0; i < wakes.length; i++) {
      const wk = wakes[i];
      ctx.globalAlpha = Math.max(0, wk.life / wk.maxLife) * 0.62;
      ctx.drawImage(glow, wk.x - wk.radius, wk.y - wk.radius, wk.radius * 2, wk.radius * 2);
    }
    ctx.globalAlpha = 1;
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
        ctx.globalAlpha = 0.5 + p * 0.35;
        ctx.drawImage(this.atlas.glows.violet, -bf.radius, -bf.radius, bf.radius * 2, bf.radius * 2);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "#C056FF";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, bf.radius * (1 - p * 0.55), 0, Math.PI * 2);
        ctx.stroke();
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
            const warn = bf.reverseWarn > 0;
            const flash = warn && Math.floor(this.elapsedSec * 22) % 2 === 0;
            ctx.strokeStyle = warn ? "rgba(245, 196, 81, 0.58)" : "rgba(192, 86, 255, 0.42)";
            ctx.lineWidth = warn ? 28 : 22;
            ctx.lineCap = "round";
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ex, ey); ctx.stroke();
            ctx.strokeStyle = warn ? (flash ? "#FFF5D6" : "#F5C451") : "#C056FF";
            ctx.lineWidth = warn ? 12 : 10;
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ex, ey); ctx.stroke();
            ctx.strokeStyle = "#FFFFFF";
            ctx.lineWidth = 4;
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ex, ey); ctx.stroke();
          }
        }
      } else if (bf.kind === "collapsing_ring") {
        ctx.translate(bf.x, bf.y);
        const p = Math.max(0, Math.min(1, 1 - bf.life / (bf.maxLife || 1.65)));
        ctx.strokeStyle = "rgba(192, 86, 255, 0.34)";
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(12, bf.radius), 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = p > 0.72 ? "#FFFFFF" : "#D87CFF";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(12, bf.radius), 0, Math.PI * 2);
        ctx.stroke();
      } else if (bf.kind === "void_blink") {
        const p = 1 - Math.max(0, bf.fuse / (bf.maxFuse || 0.7));
        ctx.translate(bf.x, bf.y);
        ctx.fillStyle = `rgba(192, 86, 255, ${(0.12 + p * 0.28).toFixed(3)})`;
        ctx.strokeStyle = p > 0.7 ? "#FFFFFF" : "#C056FF";
        ctx.lineWidth = 2.5;
        const r = 64 * (1 - p * 0.45);
        ctx.beginPath();
        ctx.moveTo(0, -r); ctx.lineTo(r * 0.65, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 0.65, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 12 + p * 26, 0, Math.PI * 2);
        ctx.stroke();
      } else if (bf.kind === "rift_laser") {
        const hx = Math.cos(bf.angle) * bf.length * 0.5;
        const hy = Math.sin(bf.angle) * bf.length * 0.5;
        const x1 = bf.x - hx, y1 = bf.y - hy;
        const x2 = bf.x + hx, y2 = bf.y + hy;
        if (bf.chargeTimer > 0) {
          const cp = 1 - bf.chargeTimer / (bf.maxCharge || 0.75);
          ctx.strokeStyle = `rgba(224, 62, 79, ${(0.32 + cp * 0.6).toFixed(3)})`;
          ctx.lineWidth = 2 + cp * 2.5;
          ctx.setLineDash([10, 6]);
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.setLineDash([]);
        } else {
          ctx.lineCap = "round";
          ctx.strokeStyle = "rgba(192, 86, 255, 0.44)";
          ctx.lineWidth = 24;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.strokeStyle = "#FF4D6D";
          ctx.lineWidth = 10;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 3.5;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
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

  // --- Atmospheric Cathedral Reliquary Light Shaft, Embers, Shockwave Rings & Soul Coins ---
  _drawChestCinematicBackdrop(ctx, cc) {
    const W = this.width;
    const H = this.height;
    const cx = W * 0.5;
    const cy = cc.revealed ? H * 0.43 : (cc.stage >= 3 ? H * 0.57 : H * 0.48);
    const t = cc.elapsed || 0;
    const rarity = cc.rarity || "common";
    const isJackpot = Boolean(cc.jackpot);

    // Rarity atmospheric palette (warm bone-gold, spectral violet, lunar crimson, molten mythic)
    const pal = rarity === "mythic"
      ? { primary: "255, 77, 109", core: "255, 214, 120", emberA: "#FFD166", emberB: "#FF4D6D" }
      : rarity === "rare"
      ? { primary: "168, 85, 247", core: "233, 213, 255", emberA: "#E9D5FF", emberB: "#C084FC" }
      : rarity === "cursed"
      ? { primary: "147, 197, 253", core: "244, 114, 140", emberA: "#93C5FD", emberB: "#E03E4F" }
      : isJackpot
      ? { primary: "245, 196, 81", core: "255, 242, 194", emberA: "#FFD166", emberB: "#F2EAD8" }
      : { primary: "245, 196, 81", core: "242, 234, 216", emberA: "#F5C451", emberB: "#F2EAD8" };

    ctx.save();

    // 1. Deep full-viewport obsidian veil (completely silences noisy battlefield & HUD behind it)
    const fadeIn = Math.min(1, t / 0.22);
    const veil = ctx.createRadialGradient(cx, cy, 30, cx, cy, Math.hypot(W, H) * 0.62);
    veil.addColorStop(0, `rgba(9, 12, 19, ${(0.84 * fadeIn).toFixed(3)})`);
    veil.addColorStop(0.65, `rgba(6, 8, 14, ${(0.92 * fadeIn).toFixed(3)})`);
    veil.addColorStop(1, `rgba(4, 5, 9, ${(0.96 * fadeIn).toFixed(3)})`);
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, W, H);

    // Subtle pre-open anticipation glow beneath closed chest
    if (t < 0.62) {
      const pre = Math.min(1, t / 0.6);
      const preGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 120 + pre * 40);
      preGrad.addColorStop(0, `rgba(${pal.core}, ${(0.14 * pre).toFixed(3)})`);
      preGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = preGrad;
      ctx.fillRect(cx - 170, cy - 170, 340, 340);
    }

    // 2. Stage 2+: Tall Softly Feathered Vertical Cathedral Light Shaft (ZERO cartoon pie rays!)
    if (t >= 0.58) {
      const openAlpha = Math.min(1, (t - 0.58) / 0.34);
      const breath = 0.9 + Math.sin(t * 2.1) * 0.1;
      const shaftBottom = Math.min(H, cy + 165);

      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      // Three concentric softly feathered vertical cathedral shafts (pure additive ellipses, zero rect seams!)
      const shaftH = cy + 165;
      const bands = [
        { rx: Math.min(W * 0.22, 220), ry: shaftH * 1.05, col: pal.primary, a: 0.14 * openAlpha * breath },
        { rx: Math.min(W * 0.11, 112), ry: shaftH * 0.96, col: pal.primary, a: 0.17 * openAlpha * breath },
        { rx: Math.min(W * 0.045, 44), ry: shaftH * 0.90, col: pal.core, a: 0.20 * openAlpha * breath },
      ];
      for (let b = 0; b < bands.length; b++) {
        const band = bands[b];
        ctx.save();
        ctx.translate(cx, 0);
        ctx.scale(band.rx / band.ry, 1);
        const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, band.ry);
        rg.addColorStop(0, `rgba(${band.col}, ${band.a.toFixed(3)})`);
        rg.addColorStop(0.55, `rgba(${band.col}, ${(band.a * 0.52).toFixed(3)})`);
        rg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(0, 0, band.ry, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Soft sanctuary halo pooling behind the open chest / floating Relic
      const haloR = cc.revealed ? 195 : 155;
      const halo = ctx.createRadialGradient(cx, cy, 8, cx, cy, haloR);
      halo.addColorStop(0, `rgba(${pal.core}, ${(0.24 * openAlpha * breath).toFixed(3)})`);
      halo.addColorStop(0.45, `rgba(${pal.primary}, ${(0.12 * openAlpha * breath).toFixed(3)})`);
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
      ctx.fill();

      // 3. Fine rising golden-crimson embers & slow floating dust motes inside the shaft
      const shaftSpan = Math.min(W * 0.36, 360);
      for (let i = 0; i < 34; i++) {
        const seed = i * 19.73;
        const speed = 26 + (i % 6) * 9;
        const life = ((t * speed + seed * 11) % (H * 0.82)) / (H * 0.82);
        const ex = cx + Math.sin(seed * 3.1) * shaftSpan * 0.48 + Math.sin(t * 1.4 + seed) * 14;
        const ey = (cy + 145) - life * (cy + 165);
        const alpha = Math.sin(life * Math.PI) * openAlpha * (i % 3 === 0 ? 0.72 : 0.42);
        if (alpha <= 0.02) continue;
        const sz = i % 5 === 0 ? 3 : 2;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = i % 4 === 0 ? pal.emberB : pal.emberA;
        ctx.fillRect(Math.round(ex), Math.round(ey), sz, sz);
      }
      // Subtle airborne dust motes drifting across the beam
      for (let i = 0; i < 20; i++) {
        const seed = i * 41.3;
        const mx = cx + Math.sin(seed + t * 0.25) * shaftSpan * 0.62;
        const my = ((seed * 17 + t * 7) % (H * 0.78)) + H * 0.06;
        const alpha = (0.14 + 0.12 * Math.sin(t * 2.3 + seed)) * openAlpha;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = "#F2EAD8";
        ctx.fillRect(Math.round(mx), Math.round(my), 2, 2);
      }
      ctx.globalAlpha = 1;

      // 4. Crisp expanding thin shockwave ring on lid pop (0.60s -> 1.25s)
      if (t >= 0.60 && t < 1.28) {
        const p = (t - 0.60) / 0.68;
        const eased = 1 - Math.pow(1 - p, 3);
        const r = 24 + eased * 255;
        const ringAlpha = (1 - p) * 0.72;
        ctx.strokeStyle = `rgba(${pal.core}, ${ringAlpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(0.8, 2.2 * (1 - p));
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();

        // Delicate secondary inner ring
        ctx.strokeStyle = `rgba(${pal.primary}, ${(ringAlpha * 0.55).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.76, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 5. Crisp expanding thin shockwave ring on roulette lock-in / reveal
      if (cc.lockTime && t >= cc.lockTime && t < cc.lockTime + 0.62) {
        const p = (t - cc.lockTime) / 0.62;
        const eased = 1 - Math.pow(1 - p, 3);
        const lockY = cc.revealed ? H * 0.43 : H * 0.40;
        const r = 20 + eased * 210;
        ctx.strokeStyle = `rgba(${pal.core}, ${((1 - p) * 0.78).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.8, 2 * (1 - p));
        ctx.beginPath();
        ctx.arc(cx, lockY, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();

      // Subtle brief atmospheric lid-pop flash (0.60s -> 0.86s)
      if (t < 0.86) {
        const fA = Math.max(0, 1 - (t - 0.60) / 0.26);
        ctx.fillStyle = `rgba(${pal.core}, ${(fA * 0.22).toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
      }

      // 6. Crisp Golden Soul Coins arcing smoothly out of the open chest with bright spark trails
      const coins = cc.coins || [];
      for (let i = 0; i < coins.length; i++) {
        const cn = coins[i];
        if (cn.progress < 0 || cn.progress >= 1) continue;
        const p = cn.progress;
        const inv = 1 - p;
        const x = inv * inv * cn.sx + 2 * inv * p * cn.cx + p * p * cn.tx;
        const y = inv * inv * cn.sy + 2 * inv * p * cn.cy + p * p * cn.ty;
        const fade = p > 0.78 ? Math.max(0, (1 - p) / 0.22) : 1;

        // 3-step spark wake behind each coin
        for (let k = 1; k <= 3; k++) {
          const tp = Math.max(0, p - k * 0.045);
          const tinv = 1 - tp;
          const txp = tinv * tinv * cn.sx + 2 * tinv * tp * cn.cx + tp * tp * cn.tx;
          const typ = tinv * tinv * cn.sy + 2 * tinv * tp * cn.cy + tp * tp * cn.ty;
          ctx.fillStyle = `rgba(245, 196, 81, ${((0.36 - k * 0.09) * fade).toFixed(3)})`;
          ctx.fillRect(Math.round(txp - 1), Math.round(typ - 1), 2, 2);
        }

        const spinW = Math.max(2, Math.abs(Math.cos(t * 17 + i * 1.4)) * 8);
        ctx.globalAlpha = fade;
        ctx.fillStyle = "#090C12";
        ctx.fillRect(Math.round(x - spinW * 0.5 - 1), Math.round(y - 5), Math.round(spinW + 2), 10);
        ctx.fillStyle = "#F5C451";
        ctx.fillRect(Math.round(x - spinW * 0.5), Math.round(y - 4), Math.round(spinW), 8);
        ctx.fillStyle = "#FFF8DC";
        ctx.fillRect(Math.round(x - spinW * 0.25), Math.round(y - 3), Math.max(1, Math.round(spinW * 0.5)), 3);
        ctx.globalAlpha = 1;
      }

      // 7. Crisp Ash-Gold Dissolve Spark Burst on Relic Discard
      if (cc.discardSparks && cc.discardSparks.length) {
        const dtD = Math.max(0, t - (cc.discardStart || t));
        const p = Math.min(1, dtD / 0.22);
        const fade = Math.max(0, 1 - p);
        if (fade > 0.01) {
          for (let i = 0; i < cc.discardSparks.length; i++) {
            const sp = cc.discardSparks[i];
            const sx = sp.x + sp.vx * dtD;
            const sy = sp.y + sp.vy * dtD - 28 * dtD * dtD;
            ctx.globalAlpha = fade * sp.a;
            ctx.fillStyle = sp.col;
            ctx.fillRect(Math.round(sx), Math.round(sy), sp.sz, sp.sz);
          }
          ctx.globalAlpha = 1;
        }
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
    ctx.restore();
  }

  _drawSoulOrbs(ctx, orbs, player, camX, camY, viewW, viewH) {
    const stamp = this.atlas.projSprites.soul_shard;
    const minX = camX - 40, maxX = camX + viewW + 40;
    const minY = camY - 40, maxY = camY + viewH + 40;
    ctx.strokeStyle = "rgba(245, 196, 81, 0.65)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    let hasTail = false;
    for (let i = 0; i < orbs.length; i++) {
      const s = orbs[i];
      if (s.x < minX || s.x > maxX || s.y < minY || s.y > maxY) continue;
      if (s.magnetSpeed > 25) {
        const dx = player.x - s.x, dy = player.y - s.y;
        const d = Math.hypot(dx, dy) || 1;
        const len = Math.min(28, s.magnetSpeed * 0.05);
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - (dx / d) * len, s.y - (dy / d) * len);
        hasTail = true;
      }
      const bob = s.magnetSpeed > 10 ? 0 : Math.sin(this.elapsedSec * 6 + s.uid) * 2;
      const sz = s.condensed ? 22 : 16;
      ctx.drawImage(stamp, Math.round(s.x - sz * 0.5), Math.round(s.y + bob - sz * 0.5), sz, sz);
    }
    if (hasTail) ctx.stroke();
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

      ctx.restore();
    }
  }

  _drawGarlicCircle(ctx, player, range, evolved = false) {
    ctx.save();
    ctx.translate(player.x, player.y);
    const rot = this.elapsedSec * (evolved ? 0.9 : 0.65);
    const pulse = 0.28 + Math.sin(this.elapsedSec * 4.2) * 0.08;
    const col = evolved ? "#F5C451" : "#5EEAD4";
    const subCol = evolved ? "#FF4D6D" : "#5EEAD4";

    ctx.fillStyle = evolved ? "rgba(245, 196, 81, 0.07)" : "rgba(94, 234, 212, 0.06)";
    ctx.beginPath(); ctx.arc(0, 0, range, 0, Math.PI * 2); ctx.fill();

    // Outer gothic cathedral ward perimeter + dashed counter-rotating inner rune ring
    ctx.strokeStyle = col;
    ctx.globalAlpha = pulse * 1.15;
    ctx.lineWidth = evolved ? 2.0 : 1.5;
    ctx.beginPath(); ctx.arc(0, 0, range, 0, Math.PI * 2); ctx.stroke();

    ctx.strokeStyle = subCol;
    ctx.globalAlpha = pulse * 0.78;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.arc(0, 0, range - 8, -rot, -rot + Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);

    // Inscribed subtle rotating gothic 4-point cathedral diamond frame
    ctx.save();
    ctx.rotate(rot * 0.6);
    ctx.strokeStyle = col;
    ctx.globalAlpha = pulse * 0.5;
    ctx.lineWidth = 1;
    const r2 = range * 0.92;
    ctx.beginPath();
    ctx.moveTo(0, -r2); ctx.lineTo(r2, 0); ctx.lineTo(0, r2); ctx.lineTo(-r2, 0); ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // 8 rotating cardinal diamond sigils along rim
    ctx.fillStyle = col;
    ctx.globalAlpha = pulse * 1.6;
    for (let i = 0; i < 8; i++) {
      const a = rot + (i / 8) * Math.PI * 2;
      const rx = Math.cos(a) * (range - 4);
      const ry = Math.sin(a) * (range - 4);
      const sz = i % 2 === 0 ? 3.5 : 2.2;
      ctx.beginPath();
      ctx.moveTo(rx, ry - sz); ctx.lineTo(rx + sz, ry); ctx.lineTo(rx, ry + sz); ctx.lineTo(rx - sz, ry);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // --- Living Arsenal Halo: Equipped Weapons Float, Bob, Aim, Recoil & Evolve Around the Witch-Hunter! ---
  _drawFloatingArsenal(ctx, sim, core, pass, targetPlayer = null, isP2 = false) {
    const p = targetPlayer || sim.player;
    const weapons = p?.weapons;
    if (!weapons || !weapons.length) return;
    const n = weapons.length;
    const metaMap = this.atlas.weaponHaloMeta || {};
    const glows = this.atlas.glows;
    const haloMap = isP2 ? this.haloStateP2 : this.haloState;
    const prevCdMap = isP2 ? this._haloPrevCdP2 : this._haloPrevCd;
    const facingRight = isP2 ? this.p2FacingRight : this.playerFacingRight;

    // Fast nearest on-screen enemy scan for live weapon aiming (only once on "back" pass)
    if (pass === "back") {
      let bestE = null;
      let bestD2 = 460 * 460;
      for (let i = 0; i < sim.enemies.length; i++) {
        const e = sim.enemies[i];
        const dx = e.x - p.x, dy = e.y - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) { bestD2 = d2; bestE = e; }
      }
      if (isP2) this._haloAimTargetP2 = bestE;
      else this._haloAimTarget = bestE;

      // Auto-detect cooldown resets so ALL 39 weapons kick & flare cleanly in the Living Arsenal Halo!
      for (let i = 0; i < n; i++) {
        const w = weapons[i];
        const prevCd = prevCdMap.get(w.id);
        if (prevCd !== undefined && w.cooldown > prevCd + 0.08) {
          const ang = bestE ? Math.atan2(bestE.y - p.y, bestE.x - p.x) : (facingRight ? 0 : Math.PI);
          this.kickWeaponHalo(w.id, ang, core.isWeaponEvolved(w) || w.level >= 10, isP2);
        }
        prevCdMap.set(w.id, w.cooldown);
      }
    }

    const aimTarget = isP2 ? this._haloAimTargetP2 : this._haloAimTarget;
    const defaultAim = facingRight ? 0 : Math.PI;
    // Graceful elliptical Living Arsenal Halo around the Witch-Hunter (wider as more armaments join)
    const rx = n <= 2 ? 38 : n <= 4 ? 44 : 49;
    const ry = n <= 2 ? 26 : n <= 4 ? 32 : 36;
    const baseRot = -Math.PI * 0.5 + Math.sin(this.elapsedSec * 0.55 + (isP2 ? 1.8 : 0)) * 0.14;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    for (let i = 0; i < n; i++) {
      const w = weapons[i];
      // Evenly distributed around the hunter, shifted so 1 weapon floats proudly over the hunter's shoulder
      const slotAng = n === 1
        ? (facingRight ? -Math.PI * 0.72 : -Math.PI * 0.28)
        : baseRot + (i / n) * Math.PI * 2;
      const isFront = Math.sin(slotAng) >= 0;
      if ((pass === "front") !== isFront) continue;

      const meta = metaMap[w.id] || { aimMode: "bob", fireAnim: "pulse", restAngle: 0, accent: "#5EEAD4", evoAccent: "#F5C451" };
      const evolved = core.isWeaponEvolved(w) || w.level >= 10;
      const hs = haloMap.get(w.id) || { recoil: 0, flash: 0, angle: defaultAim, swingSign: 1 };

      // Smooth levitation bob & 2.5D elliptical anchor position
      const bob = Math.sin(this.elapsedSec * 3.4 + i * 1.45) * 3.8;
      let wx = p.x + Math.cos(slotAng) * rx;
      let wy = (p.y - 6) + Math.sin(slotAng) * ry + bob;

      // Determine live orientation angle
      let aimAng = aimTarget
        ? Math.atan2(aimTarget.y - wy, aimTarget.x - wx)
        : (hs.flash > 0.1 ? hs.angle : defaultAim);

      // Apply tactile fire animation (recoil kick, thrust lunge, melee swing, or arcane pulse)
      const rk = hs.recoil || 0;
      const fl = hs.flash || 0;
      let extraRot = 0;
      let scalePop = 1;
      if (meta.fireAnim === "recoil" && rk > 0) {
        wx -= Math.cos(aimAng) * rk * 9;
        wy -= Math.sin(aimAng) * rk * 9;
      } else if (meta.fireAnim === "thrust" && rk > 0) {
        wx += Math.cos(aimAng) * rk * 12;
        wy += Math.sin(aimAng) * rk * 12;
      } else if (meta.fireAnim === "swing" && rk > 0) {
        extraRot = (rk - 0.35) * 1.9 * (hs.swingSign || 1);
        wx += Math.cos(aimAng) * rk * 6;
        wy += Math.sin(aimAng) * rk * 6;
      } else if (fl > 0) {
        scalePop = 1 + fl * 0.24;
      }

      const accent = evolved ? meta.evoAccent : meta.accent;

      // 1. Subtle floating arcane shadow & glowing levitation rune dot underneath the weapon
      ctx.fillStyle = "rgba(6, 9, 15, 0.42)";
      ctx.beginPath();
      ctx.ellipse(wx, wy + 16 - bob * 0.4, evolved ? 10 : 8, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      if (glows) {
        ctx.globalAlpha = evolved ? (0.32 + fl * 0.35) : (0.18 + fl * 0.28);
        const gStamp = evolved ? glows.gold : (accent === "#E03E4F" || accent === "#FF4D6D" ? glows.crimson : accent === "#C056FF" ? glows.violet : glows.teal);
        const gr = evolved ? 24 : 18;
        ctx.drawImage(gStamp, Math.round(wx - gr), Math.round(wy - gr), gr * 2, gr * 2);
        ctx.globalAlpha = 1;
      }

      // 2. Lv.10 Evolved rotating antique-gold diamond halo behind the levitating weapon!
      if (evolved) {
        ctx.save();
        ctx.translate(wx, wy);
        ctx.rotate(this.elapsedSec * 1.4 + i);
        ctx.strokeStyle = "rgba(245, 196, 81, 0.62)";
        ctx.lineWidth = 1.2;
        const dr = 17 + fl * 4;
        ctx.beginPath();
        ctx.moveTo(0, -dr); ctx.lineTo(dr, 0); ctx.lineTo(0, dr); ctx.lineTo(-dr, 0);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      // 3. Expanding arcane activation ring on pulse fire
      if (fl > 0.15 && meta.fireAnim === "pulse") {
        ctx.strokeStyle = accent;
        ctx.globalAlpha = fl * 0.85;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(wx, wy, 12 + (1 - fl) * 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // 4. Crisp 24x24 Handcrafted Floating Weapon Sprite (Base or Lv.10 Evolved!)
      const sprite = (evolved && this.atlas.weaponEvoIcons?.[w.id]) || this.atlas.icons[w.id];
      if (sprite) {
        const drawSz = Math.round((evolved ? 32 : 26) * scalePop);
        ctx.save();
        ctx.translate(Math.round(wx), Math.round(wy));
        if (meta.aimMode === "spin") {
          ctx.rotate(this.elapsedSec * (evolved ? 4.4 : 2.8) + i * 1.1 + extraRot);
        } else if (meta.aimMode === "target") {
          const facingLeft = Math.cos(aimAng) < 0;
          if (facingLeft) {
            ctx.rotate(aimAng + Math.PI - meta.restAngle - extraRot);
            ctx.scale(-1, 1);
          } else {
            ctx.rotate(aimAng + meta.restAngle + extraRot);
          }
        } else {
          ctx.rotate(Math.sin(this.elapsedSec * 2.2 + i) * 0.09 + extraRot * 0.4);
        }
        ctx.drawImage(sprite, -drawSz * 0.5, -drawSz * 0.5, drawSz, drawSz);
        ctx.restore();
      }

      // 5. Crisp 4-point muzzle/cast starburst flare at weapon tip on fire!
      if (fl > 0.25 && meta.aimMode === "target") {
        const tipX = wx + Math.cos(aimAng) * 16;
        const tipY = wy + Math.sin(aimAng) * 16;
        const sr = (evolved ? 13 : 9) * fl;
        ctx.save();
        ctx.translate(tipX, tipY);
        ctx.globalAlpha = fl;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-sr, 0); ctx.lineTo(sr, 0);
        ctx.moveTo(0, -sr); ctx.lineTo(0, sr);
        ctx.stroke();
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(-2, -2, 4, 4);
        ctx.restore();
      }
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
    const minX = camX - 48, maxX = camX + viewW + 48;
    const minY = camY - 48, maxY = camY + viewH + 48;
    const condensedStamp = this.atlas.projSprites.condensed_xp;
    ctx.strokeStyle = "rgba(94, 234, 212, 0.62)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    let hasTail = false;
    for (let i = 0; i < orbs.length; i++) {
      const o = orbs[i];
      if (o.x < minX || o.x > maxX || o.y < minY || o.y > maxY) continue;
      const bob = o.magnetSpeed > 5 ? 0 : Math.sin(this.elapsedSec * 5 + o.uid) * 2;
      if (o.magnetSpeed > 25) {
        const dx = player.x - o.x, dy = player.y - o.y;
        const d = Math.hypot(dx, dy) || 1;
        const tailLen = Math.min(28, o.magnetSpeed * 0.05);
        ctx.moveTo(o.x, o.y);
        ctx.lineTo(o.x - (dx / d) * tailLen, o.y - (dy / d) * tailLen);
        hasTail = true;
      }
      if (o.condensed) {
        ctx.drawImage(condensedStamp, Math.round(o.x - 11), Math.round(o.y + bob - 11), 22, 22);
      } else {
        const gem = o.value >= 40 ? this.atlas.gems.large : o.value >= 16 ? this.atlas.gems.medium : this.atlas.gems.small;
        const dw = gem.width * 2;
        const dh = gem.height * 2;
        ctx.drawImage(gem, Math.round(o.x - dw / 2), Math.round(o.y + bob - dh / 2), dw, dh);
      }
    }
    if (hasTail) ctx.stroke();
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

  _drawOrbitWeapons(ctx, player, core, keyPrefix = "") {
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

        const trailKey = `${keyPrefix}${i}:${j}`;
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
      if (k.startsWith(keyPrefix) && !activeOrbitKeys.has(k)) this.orbitTrails.delete(k);
    }
  }

  _drawAfterimages(ctx) {
    for (let i = 0; i < MAX_AFTERIMAGES; i++) {
      const ai = this.afterimages[i];
      if (!ai.active) continue;
      const spr = ai.isP2 ? (this.atlas.playerP2 || this.atlas.player) : this.atlas.player;
      const dw = spr.w * 2;
      const dh = spr.h * 2;
      const a = Math.max(0, ai.life / ai.maxLife);
      ctx.save();
      ctx.translate(Math.round(ai.x), Math.round(ai.y));
      if (!ai.facingRight) ctx.scale(-1, 1);
      ctx.globalAlpha = a * 0.5;
      ctx.drawImage(spr.crimsonGhostRun[ai.frameIdx % 4], Math.round(-dw / 2 - 2), Math.round(-dh / 2), dw, dh);
      ctx.globalAlpha = a * 0.58;
      ctx.drawImage(spr.ghostRun[ai.frameIdx % 4], Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
      ctx.restore();
    }
  }

  _drawDownedSpirit(ctx, p, isP2 = false) {
    const t = this.elapsedSec;
    const revR = 72;
    const pct = Math.max(0, Math.min(1, p.reviveProgress || 0));
    const accent = isP2 ? "#5EEAD4" : "#E03E4F";
    const pulse = 0.6 + Math.sin(t * 5.2) * 0.25;

    ctx.save();
    ctx.translate(Math.round(p.x), Math.round(p.y));

    // Stand-to-Revive 72px ritual circle on floor
    ctx.fillStyle = pct > 0.01 ? "rgba(245, 196, 81, 0.14)" : "rgba(224, 62, 79, 0.12)";
    ctx.beginPath();
    ctx.arc(0, 0, revR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = pct > 0.01 ? "#F5C451" : accent;
    ctx.globalAlpha = 0.45 + pulse * 0.4;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, revR, t * 0.6, t * 0.6 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Active 3.0s Stand-to-Revive golden progress arc
    if (pct > 0.005) {
      ctx.globalAlpha = 0.96;
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(0, 0, revR + 3, -Math.PI * 0.5, -Math.PI * 0.5 + pct * Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#F5C451";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, revR + 3, -Math.PI * 0.5, -Math.PI * 0.5 + pct * Math.PI * 2);
      ctx.stroke();
    }

    // Spectral fallen hunter silhouette hovering softly in the circle
    const spr = isP2 ? (this.atlas.playerP2 || this.atlas.player) : this.atlas.player;
    ctx.globalAlpha = 0.48 + pulse * 0.22;
    ctx.fillStyle = "rgba(6, 9, 14, 0.6)";
    ctx.beginPath();
    ctx.ellipse(0, 16, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(spr.ghostIdle[0], -28, Math.round(-22 + Math.sin(t * 4) * 3), 56, 56);

    // Crisp gothic REVIVE tag above the fallen hunter
    ctx.globalAlpha = 0.96;
    ctx.font = '700 10px "Cinzel", Georgia, serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const label = pct > 0.01 ? `REVIVING ${Math.round(pct * 100)}%` : `REVIVE ${isP2 ? "P2" : "P1"}`;
    ctx.fillStyle = "#06080E";
    ctx.fillText(label, 1, -34);
    ctx.fillStyle = pct > 0.01 ? "#F5C451" : "#FFF0D6";
    ctx.fillText(label, 0, -35);

    ctx.restore();
  }

  _drawPlayer(ctx, p, ext, isTitle, lanternFactor, deathCinematic = null, isP2 = false) {
    if (!isTitle && p.downed && !deathCinematic) {
      this._drawDownedSpirit(ctx, p, isP2);
      return;
    }
    if (deathCinematic) {
      // Dramatic collapsed dark cloak & dying scarf silhouette on lethal strike
      ctx.save();
      ctx.translate(Math.round(p.x), Math.round(p.y + 8));
      const tilt = Math.min(1, (deathCinematic.elapsed || 0) / 0.45);
      ctx.fillStyle = "rgba(6, 9, 14, 0.7)";
      ctx.beginPath();
      ctx.ellipse(0, 12, 22, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      const faceR = isP2 ? this.p2FacingRight : this.playerFacingRight;
      ctx.rotate(tilt * (faceR ? 1.38 : -1.38));
      ctx.globalAlpha = Math.max(0.35, 1 - (deathCinematic.elapsed || 0) * 0.25);
      const spr = this._getHunterSprite(p.hunterId || "lanternward", isP2, ext?.hunterId || "lanternward");
      ctx.drawImage(spr.idleFrames[0], -28, -28, 56, 56);
      ctx.restore();
      return;
    }
    const pExt = isP2 ? (ext?.p2Ext || null) : ext;
    const isDashing = Boolean(pExt && pExt.dashTimer > 0);
    const hasSanctuary = Boolean(ext && ext.buffs.sanctuary > 0);
    const hasBlood = Boolean(ext && ext.buffs.blood > 0);
    const strobe = !isTitle && !isDashing && !hasSanctuary && p.invincible && Math.floor(this.elapsedSec * 20) % 2 === 0 ? 0.42 : 1;

    const hunterId = isTitle ? this.titleHunterId : (p.hunterId || "lanternward");
    const p1HunterId = ext?.hunterId || "lanternward";
    const hDef = HUNTER_BY_ID[hunterId] || null;
    const spr = this._getHunterSprite(hunterId, isP2, p1HunterId);
    const isMoving = isP2 ? this.p2Moving : this.playerMoving;
    const facingRight = isP2 ? this.p2FacingRight : this.playerFacingRight;
    const frameIdx = isMoving || isDashing
      ? Math.floor(this.elapsedSec * (isDashing ? 16 : 9.5)) % 4
      : Math.floor(this.elapsedSec * 2.4) % 2;
    const img = (isMoving || isDashing) ? spr.runFrames[frameIdx] : spr.idleFrames[frameIdx];
    const dw = spr.w * 2; // 28x28 -> 56x56 crisp pixel art
    const dh = spr.h * 2;

    // 1. Diegetic Shadowstep Dash recharge arc beneath feet (invisible when ready!)
    if (!isTitle && pExt && pExt.dashCooldown > 0.02) {
      const readyPct = 1 - Math.min(1, pExt.dashCooldown / (pExt.dashMaxCooldown || 2.0));
      ctx.save();
      ctx.translate(Math.round(p.x), Math.round(p.y + 22));
      ctx.strokeStyle = "rgba(13, 17, 24, 0.72)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 17, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.strokeStyle = isP2 ? "#7DE8F8" : "#5EEAD4";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 17, Math.PI * 0.15, Math.PI * 0.15 + Math.PI * 0.7 * readyPct);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Sanctuary Aegis, Obsidian Buckler, Gargoyle Heart, Bloodied Metronome & Blood Frenzy
    if (!isTitle && pExt && pExt.gargoyleActive) {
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
    if (!isTitle && ext && ext.relicSet?.has("obsidian_buckler") && pExt && pExt.bucklerTimer <= 0) {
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
    if (!isTitle && pExt && pExt.whipMomentumTimer > 0) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.strokeStyle = "rgba(245, 196, 81, 0.58)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 23 + Math.sin(this.elapsedSec * 14) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (!isTitle && pExt && pExt.reviveFuryTimer > 0) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.strokeStyle = "#F5C451";
      ctx.fillStyle = "rgba(245, 196, 81, 0.14)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 29 + Math.sin(this.elapsedSec * 16) * 2.5, 0, Math.PI * 2);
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

    // 3. Procedural 7-Segment Verlet Scarf (Class-themed palette; distinct cyan tint for P2 mirror picks)
    const scarfNodes = isP2 ? this.scarf2 : this.scarf;
    const scarfReady = isP2 ? this.scarf2Initialized : this.scarfInitialized;
    const scarfCols = this._getHunterScarf(hunterId, isP2, p1HunterId);
    if (scarfReady) {
      ctx.save();
      ctx.globalAlpha = strobe;
      ctx.strokeStyle = scarfCols.dark;
      ctx.lineWidth = 6;
      ctx.lineCap = "square";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(Math.round(scarfNodes[0].x), Math.round(scarfNodes[0].y + 1));
      for (let i = 1; i < SCARF_NODES; i++) {
        ctx.lineTo(Math.round(scarfNodes[i].x), Math.round(scarfNodes[i].y + 1));
      }
      ctx.stroke();
      ctx.strokeStyle = scarfCols.main;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(Math.round(scarfNodes[0].x), Math.round(scarfNodes[0].y));
      for (let i = 1; i < SCARF_NODES; i++) {
        ctx.lineTo(Math.round(scarfNodes[i].x), Math.round(scarfNodes[i].y));
      }
      ctx.stroke();
      ctx.restore();
    }

    // 4. Witch-Hunter Sprite with Cast/Dash Micro-Squash & Shadow
    ctx.save();
    ctx.translate(Math.round(p.x), Math.round(p.y));
    ctx.globalAlpha = strobe;

    ctx.fillStyle = "rgba(6, 9, 14, 0.56)";
    ctx.beginPath();
    ctx.ellipse(0, 22, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    let sx = facingRight ? 1 : -1;
    let sy = 1;
    if (isDashing) {
      sx *= 1.14;
      sy = 0.88;
    } else if (!isP2 && this.heroRecoilTimer > 0) {
      const k = this.heroRecoilTimer / 0.1;
      sx *= 1 + k * 0.06;
      sy = 1 - k * 0.05;
    }
    ctx.scale(sx, sy);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);

    // Lantern glass sparkle (class-tinted glow!)
    if (lanternFactor > 0.05) {
      const lx = spr.lanternOffsetX * 2;
      const ly = spr.lanternOffsetY * 2;
      ctx.fillStyle = isP2 && hunterId === p1HunterId
        ? `rgba(125, 232, 248, ${(0.38 * lanternFactor).toFixed(3)})`
        : hunterId === "plague_doctor"
        ? `rgba(110, 231, 183, ${(0.4 * lanternFactor).toFixed(3)})`
        : hunterId === "blood_knight"
        ? `rgba(224, 62, 79, ${(0.42 * lanternFactor).toFixed(3)})`
        : hunterId === "astral_arcanist"
        ? `rgba(167, 139, 250, ${(0.42 * lanternFactor).toFixed(3)})`
        : `rgba(255, 240, 180, ${(0.35 * lanternFactor).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(lx, ly, 8 * lanternFactor, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 5. Diegetic Co-op Under-Foot Ground Ring & Crisp Under-Boots P1/P2 Pip (zero overlap with damage numbers or halo!)
    if (!isTitle && ext && ext.coop) {
      ctx.save();
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      ctx.strokeStyle = isP2 ? "rgba(94, 234, 212, 0.5)" : "rgba(245, 196, 81, 0.48)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(px, py + 22, 19, 7, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.font = '700 8.5px "Inter", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const ty = py + 34;
      const tag = isP2 ? "P2" : "P1";
      ctx.fillStyle = "rgba(5, 7, 12, 0.92)";
      ctx.fillText(tag, px + 1, ty + 1);
      ctx.fillText(tag, px - 1, ty + 1);
      ctx.fillStyle = isP2 ? "#5EEAD4" : "#F5C451";
      ctx.fillText(tag, px, ty);
      ctx.restore();
    }
  }

  onWhipTagBurst(x, y, radius = 70) {
    this._spawnWeaponFx({ kind: "ring", x, y, range: radius, life: 0.24, color: "#F5C451" });
    this._spawnLight(x, y, radius * 1.5, 0.2, "rgba(245, 196, 81, 0.42)");
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.random() * 0.2;
      const spd = 95 + Math.random() * 90;
      this._spawnParticle({
        x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        size: i % 2 === 0 ? 3 : 2, life: 0.26,
        color: i % 3 === 0 ? "#FFFFFF" : i % 2 === 0 ? "#F5C451" : "#C056FF", drag: 0.08, kind: "streak",
      });
    }
  }

  _drawTitleDiorama(ctx, player) {
    const px = player.x;
    const py = player.y;
    const stageId = this.stage.id;
    const bossId = stageId === "crypt" ? "necromancer" : stageId === "tundra" ? "void_lord" : "reaper";
    const t = this.elapsedSec;

    // 1. Weathered stage ruin & flickering iron brazier right beside the hunter
    const brazierX = px + 62;
    const brazierY = py + 14;
    ctx.save();
    // Weathered stone slab / broken ruin archway behind brazier
    ctx.fillStyle = "rgba(6, 9, 14, 0.55)";
    ctx.beginPath();
    ctx.ellipse(brazierX + 12, brazierY + 26, 44, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = stageId === "tundra" ? "#1A2C40" : stageId === "crypt" ? "#231B2E" : "#1C252E";
    ctx.fillRect(brazierX + 26, brazierY - 46, 22, 66);
    ctx.fillStyle = stageId === "tundra" ? "#3A5F85" : "#354154";
    ctx.fillRect(brazierX + 26, brazierY - 46, 22, 3);
    ctx.fillRect(brazierX + 22, brazierY + 16, 30, 6);

    // Ancient flickering iron brazier (blood altar sprite rendered crisp)
    const brazierSpr = stageId === "tundra" ? this.atlas.altars.storm : this.atlas.altars.blood;
    ctx.drawImage(brazierSpr, Math.round(brazierX - 24), Math.round(brazierY - 28), 48, 48);

    // Rising brazier embers
    for (let i = 0; i < 6; i++) {
      const cyc = (t * 0.75 + i * 0.17) % 1;
      const ex = brazierX + Math.sin(t * 3 + i * 2.1) * 7;
      const ey = brazierY - 12 - cyc * 38;
      ctx.globalAlpha = (1 - cyc) * 0.85;
      ctx.fillStyle = stageId === "tundra" ? "#9AE6FF" : (i % 2 === 0 ? "#F5C451" : "#FF4D6D");
      ctx.fillRect(Math.round(ex), Math.round(ey), 2, 2);
    }

    // 2. Distant Menacing Main Boss Silhouette looming dimly in the fog behind the ruin!
    const sil = this.atlas.bossSilhouettes?.[bossId];
    if (sil) {
      const bx = px + 114 + this.titleParallaxX * 0.45;
      const by = py - 58 + Math.sin(t * 1.4) * 3 + this.titleParallaxY * 0.3;
      const bw = 152;
      const bh = 152;
      ctx.globalAlpha = 0.56;
      ctx.drawImage(sil, Math.round(bx - bw * 0.5), Math.round(by - bh * 0.5), bw, bh);
      // Faint silhouetted articulated weapon / wings
      const parts = this.atlas.bossParts;
      if (parts && bossId === "reaper") {
        ctx.save();
        ctx.translate(bx + 28, by - 4);
        ctx.rotate(-0.18 + Math.sin(t * 1.3) * 0.08);
        ctx.globalAlpha = 0.34;
        ctx.drawImage(parts.reaper_scythe, -42, -78, 88, 102);
        ctx.restore();
      } else if (parts && bossId === "void_lord") {
        ctx.globalAlpha = 0.36;
        for (let w = 0; w < 2; w++) {
          const side = w === 0 ? -1 : 1;
          ctx.save();
          ctx.translate(bx + side * 52, by - 12 + Math.sin(t * 2 + w) * 4);
          ctx.scale(side, 1);
          ctx.drawImage(parts.void_wing, -14, -22, 44, 52);
          ctx.restore();
        }
      }
      // Dimly glowing menacing eyes piercing the mist
      const eyeGlow = 0.52 + Math.sin(t * 2.8) * 0.25;
      ctx.globalAlpha = eyeGlow;
      ctx.fillStyle = bossId === "necromancer" ? "#C056FF" : "#FF3355";
      if (bossId === "void_lord") {
        ctx.fillRect(Math.round(bx - 7), Math.round(by - 8), 14, 4);
        ctx.fillStyle = "#FFF0C2";
        ctx.fillRect(Math.round(bx - 1), Math.round(by - 12), 2, 12);
      } else {
        ctx.fillRect(Math.round(bx - 9), Math.round(by - 32), 4, 3);
        ctx.fillRect(Math.round(bx + 5), Math.round(by - 32), 4, 3);
      }
    }
    ctx.restore();
  }

  _drawWhipTagReticle(ctx, x, y, evolved) {
    const t = this.elapsedSec;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * (evolved ? 4.4 : 2.6));
    const col = evolved ? (Math.sin(t * 14) > 0 ? "#F5C451" : "#C056FF") : "#FF4D6D";
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -7); ctx.lineTo(7, 0); ctx.lineTo(0, 7); ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = evolved ? "#FFFFFF" : "#F5C451";
    ctx.fillRect(-1.5, -1.5, 3, 3);
    ctx.restore();
  }

  _drawBossRigBack(ctx, e, p2, faceDir) {
    const t = this.elapsedSec;
    const speed = p2 ? 2.2 : 1.0;
    const parts = this.atlas.bossParts;
    if (!parts) return;

    if (e.boss && e.id === "necromancer") {
      // Massive slowly rotating crimson-bone ritual rune wheel behind torso
      const r = p2 ? 72 : 62;
      ctx.save();
      ctx.rotate(t * 0.55 * speed);
      ctx.strokeStyle = p2 ? "#F5C451" : "#8C1D35";
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, -6, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#C056FF";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a1 = (i / 6) * Math.PI * 2;
        const a2 = ((i + 2) / 6) * Math.PI * 2;
        ctx.moveTo(Math.cos(a1) * r, -6 + Math.sin(a1) * r);
        ctx.lineTo(Math.cos(a2) * r, -6 + Math.sin(a2) * r);
      }
      ctx.stroke();
      ctx.restore();
    } else if (e.boss && e.id === "void_lord") {
      // 4 independently floating jagged obsidian wing-shards that splay wide during beams/Phase II
      const splay = (e.telegraphTimer > 0 || p2) ? 1.28 : 1.0;
      for (let i = 0; i < 4; i++) {
        const side = i < 2 ? -1 : 1;
        const row = i % 2;
        const bx = side * (44 + row * 12) * splay;
        const by = (-26 + row * 34) + Math.sin(t * (2.6 * speed) + i * 1.4) * 6;
        const ang = side * (0.25 + row * 0.32 + Math.sin(t * 2.2 * speed + i) * 0.14);
        ctx.save();
        ctx.translate(bx, by);
        ctx.scale(side, 1);
        ctx.rotate(ang);
        ctx.drawImage(parts.void_wing, -24, -30, 52, 62);
        ctx.restore();
      }
    } else if (e.boss && e.id === "chrono_lich") {
      // Towering fractured astronomical brass clockwork halo with live independently ticking hands!
      const r = p2 ? 70 : 62;
      ctx.save();
      ctx.translate(0, -12);
      ctx.strokeStyle = "#F5C451";
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + t * 0.12 * speed;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (r - 8), Math.sin(a) * (r - 8));
        ctx.lineTo(Math.cos(a) * (r + 3), Math.sin(a) * (r + 3));
        ctx.stroke();
      }
      // Live ticking minute & hour hands (spin wildly before Pendulum Volley!)
      const wild = e.telegraphTimer > 0 ? 11.0 : speed;
      ctx.strokeStyle = "#FFF7D6";
      ctx.lineWidth = 2.8;
      const minAng = t * 1.6 * wild - Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(minAng) * (r - 12), Math.sin(minAng) * (r - 12)); ctx.stroke();
      ctx.strokeStyle = "#5EEAD4";
      ctx.lineWidth = 3.4;
      const hrAng = t * 0.35 * wild - Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(hrAng) * (r * 0.56), Math.sin(hrAng) * (r * 0.56)); ctx.stroke();
      ctx.restore();
    } else if (e.boss && e.id === "reaper") {
      // Orbiting bone crown shards behind hood
      ctx.save();
      ctx.fillStyle = p2 ? "#F5C451" : "#D8CEBC";
      for (let i = 0; i < 5; i++) {
        const a = t * 1.8 * speed + (i / 5) * Math.PI * 2;
        const sx = Math.cos(a) * 52;
        const sy = -30 + Math.sin(a) * 14;
        ctx.fillRect(Math.round(sx - 3), Math.round(sy - 5), 6, 10);
      }
      ctx.restore();
    }
  }

  _drawBossRigFront(ctx, e, p2, faceDir) {
    const t = this.elapsedSec;
    const speed = p2 ? 2.1 : 1.0;
    const parts = this.atlas.bossParts;
    if (!parts) return;

    if (e.boss && e.id === "reaper") {
      // Separately animated Colossal Curved Bone & Obsidian Scythe (winds up on telegraph & cleaves wide!)
      const windup = e.telegraphTimer > 0 ? -0.95 : Math.sin(t * 2.5 * speed) * 0.22;
      ctx.save();
      ctx.scale(faceDir, 1);
      ctx.translate(22, 6);
      ctx.rotate(windup);
      ctx.drawImage(parts.reaper_scythe, -54, -92, 98, 112);
      ctx.restore();
    } else if (e.boss && e.id === "necromancer") {
      // Two detached hovering skeletal claws + 3 orbiting flaming skulls
      const flare = e.telegraphTimer > 0 ? 12 : 0;
      for (const side of [-1, 1]) {
        const cx = side * (46 + flare);
        const cy = -4 + Math.sin(t * 3.4 * speed + side) * 8 - flare * 0.5;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(side, 1);
        ctx.drawImage(parts.necro_claw, -18, -22, 36, 44);
        ctx.restore();
      }
      for (let i = 0; i < 3; i++) {
        const a = t * 2.2 * speed + (i / 3) * Math.PI * 2;
        const sx = Math.cos(a) * 62;
        const sy = Math.sin(a) * 26 - 8;
        ctx.drawImage(parts.necro_skull, Math.round(sx - 14), Math.round(sy - 16), 28, 32);
      }
    } else if (e.boss && e.id === "void_lord") {
      // 3 orbiting fractured eye-sigils
      for (let i = 0; i < 3; i++) {
        const a = -t * 2.4 * speed + (i / 3) * Math.PI * 2;
        const sx = Math.cos(a) * 60;
        const sy = Math.sin(a) * 28;
        ctx.drawImage(parts.void_eye, Math.round(sx - 14), Math.round(sy - 14), 28, 28);
      }
    } else if (e.boss && e.id === "chrono_lich") {
      // Two hovering fractured brass hourglasses
      for (const side of [-1, 1]) {
        const hx = side * 54;
        const hy = -6 + Math.sin(t * 2.8 * speed + side) * 7;
        ctx.drawImage(parts.chrono_hourglass, Math.round(hx - 15), Math.round(hy - 20), 30, 40);
      }
    } else if (e.miniboss) {
      if (e.id === "bone_colossus") {
        ctx.save();
        ctx.scale(faceDir, 1);
        ctx.translate(28, 6);
        ctx.rotate((e.telegraphTimer > 0 ? -0.85 : Math.sin(t * 3.2) * 0.18));
        ctx.drawImage(parts.colossus_cleaver, -14, -64, 42, 72);
        ctx.restore();
      } else if (e.id === "blood_inquisitor") {
        ctx.save();
        ctx.scale(faceDir, 1);
        ctx.translate(26, 2);
        ctx.rotate(Math.sin(t * 4.5) * 0.45);
        ctx.drawImage(parts.inquisitor_censer, -14, 0, 28, 40);
        ctx.restore();
      } else if (e.id === "cinder_archon") {
        for (const side of [-1, 1]) {
          const bx = side * 38;
          const by = -8 + Math.sin(t * 4 + side) * 6;
          ctx.drawImage(parts.archon_brazier, Math.round(bx - 14), Math.round(by - 16), 28, 32);
        }
      } else if (e.id === "glacial_juggernaut") {
        for (let i = 0; i < 4; i++) {
          const a = t * 2.8 + (i / 4) * Math.PI * 2;
          const sx = Math.cos(a) * 44;
          const sy = Math.sin(a) * 20;
          ctx.drawImage(parts.glacial_shard, Math.round(sx - 10), Math.round(sy - 14), 20, 28);
        }
      }
    }

    // Phase II (<50% HP) Crimson-Gold Ember Storm swirling around Main Bosses
    if (e.boss && p2) {
      ctx.save();
      for (let i = 0; i < 6; i++) {
        const a = t * 4.8 + (i / 6) * Math.PI * 2;
        const r = 46 + (i % 2) * 18;
        ctx.fillStyle = i % 2 === 0 ? "#F5C451" : "#FF4D6D";
        ctx.fillRect(Math.round(Math.cos(a) * r - 2), Math.round(Math.sin(a) * r * 0.7 - 2), 4, 4);
      }
      ctx.restore();
    }
  }

  _drawResonanceTether(ctx, p1, p2) {
    const t = this.elapsedSec;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const d = Math.hypot(dx, dy);
    if (d < 10) return;
    const nx = -dy / d;
    const ny = dx / d;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    // Subtle braided gold + teal spectral resonance thread
    ctx.strokeStyle = "rgba(245, 196, 81, 0.28)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i <= 12; i++) {
      const u = i / 12;
      const amp = Math.sin(u * Math.PI) * 5 * Math.sin(t * 7 + u * 8);
      const x = p1.x + dx * u + nx * amp;
      const y = p1.y + dy * u + ny * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = "rgba(94, 234, 212, 0.34)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i <= 12; i++) {
      const u = i / 12;
      const amp = -Math.sin(u * Math.PI) * 5 * Math.sin(t * 7 + u * 8 + 1.4);
      const x = p1.x + dx * u + nx * amp;
      const y = p1.y + dy * u + ny * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  _drawObeliskTethers(ctx, enemies) {
    const obs = [];
    for (let i = 0; i < enemies.length; i++) {
      if (enemies[i].isObelisk && enemies[i].hp > 0) obs.push(enemies[i]);
    }
    if (obs.length < 2) return;
    const pulse = 0.42 + Math.sin(this.elapsedSec * 7) * 0.2;
    ctx.save();
    ctx.strokeStyle = `rgba(224, 62, 79, ${pulse.toFixed(3)})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    for (let i = 0; i < obs.length; i++) {
      const a = obs[i];
      const b = obs[(i + 1) % obs.length];
      ctx.moveTo(a.x, a.y - 6);
      ctx.lineTo(b.x, b.y - 6);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  _drawEnemy(ctx, e, player) {
    if (e.isObelisk) {
      const obImg = this.atlas.interactables?.bloodObelisk;
      const ex = Math.round(e.x);
      const ey = Math.round(e.y);
      const flashLeft = this.hitFlashFrames.get(e.uid) || 0;
      if (flashLeft > 0) {
        if (flashLeft <= 1) this.hitFlashFrames.delete(e.uid);
        else this.hitFlashFrames.set(e.uid, flashLeft - 1);
      }
      ctx.save();
      ctx.strokeStyle = `rgba(224, 62, 79, ${(0.5 + Math.sin(this.elapsedSec * 6 + e.uid) * 0.25).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(ex, ey + 18, 28, 12, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (obImg) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(obImg, ex - obImg.width, ey - obImg.height + 12, obImg.width * 2, obImg.height * 2);
      }
      const pct = Math.max(0, e.hp / Math.max(1, e.maxHp));
      ctx.fillStyle = "#090C12";
      ctx.fillRect(ex - 24, ey - 48, 48, 6);
      ctx.fillStyle = flashLeft > 0 ? "#FFFFFF" : "#E03E4F";
      ctx.fillRect(ex - 23, ey - 47, Math.round(46 * pct), 4);
      ctx.restore();
      return;
    }
    if (e.isMimic) {
      const sprite = this.atlas.enemies?.gilded_mimic || this.atlas.enemies.bat;
      const frameIdx = Math.floor(this.elapsedSec * 9.5 + e.uid) % 2;
      const flashLeft = this.hitFlashFrames.get(e.uid) || 0;
      if (flashLeft > 0) {
        if (flashLeft <= 1) this.hitFlashFrames.delete(e.uid);
        else this.hitFlashFrames.set(e.uid, flashLeft - 1);
      }
      const img = flashLeft > 0 ? sprite.flash[frameIdx] : sprite.frames[frameIdx];
      const ex = Math.round(e.x);
      const ey = Math.round(e.y);
      const hop = Math.abs(Math.sin(this.elapsedSec * 12)) * 5;
      ctx.save();
      ctx.fillStyle = "rgba(6, 9, 14, 0.55)";
      ctx.beginPath();
      ctx.ellipse(ex, ey + 18, 22, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(245, 196, 81, 0.72)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ex, ey, 26 + Math.sin(this.elapsedSec * 8) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, ex - sprite.w, Math.round(ey - sprite.h - hop), sprite.w * 2, sprite.h * 2);
      const pct = Math.max(0, e.hp / Math.max(1, e.maxHp));
      ctx.fillStyle = "#090C12";
      ctx.fillRect(ex - 24, ey - 36, 48, 6);
      ctx.fillStyle = "#F5C451";
      ctx.fillRect(ex - 23, ey - 35, Math.round(46 * pct), 4);
      ctx.restore();
      return;
    }
    const sprite = this.atlas.enemies[e.id] || this.atlas.enemies.bat;
    const frameIdx = Math.floor(this.elapsedSec * (e.boss ? 3.2 : 5.8) + e.uid * 0.7) % 2;
    const flashLeft = this.hitFlashFrames.get(e.uid) || 0;
    const faceRight = player.x >= e.x;
    const isLargeArt = Boolean(e.boss || e.miniboss);
    const img = isLargeArt
      ? (flashLeft > 0 ? sprite.flash[frameIdx] : sprite.frames[frameIdx])
      : flashLeft > 0
      ? (faceRight ? sprite.flash[frameIdx] : (sprite.flashL?.[frameIdx] || sprite.flash[frameIdx]))
      : (faceRight ? sprite.frames[frameIdx] : (sprite.framesL?.[frameIdx] || sprite.frames[frameIdx]));

    const pxScale = e.boss ? 2 : e.miniboss ? 2 : e.size >= 24 ? 3 : 2.5;
    const dw = Math.round(sprite.w * pxScale);
    const dh = Math.round(sprite.h * pxScale);
    const rec = this.enemyRecoil.get(e.uid);
    const rx = rec ? rec.ox : 0;
    const ry = rec ? rec.oy : 0;
    const sq = rec ? rec.squash : 0;

    // Ultra-fast zero-save/restore stamp path for standard horde enemies (eliminates 250x save/restore + ellipse!)
    if (!e.boss && !e.miniboss && !e.bomber && !e.isClone && !e.isBossEcho && !e.dashActive && !e.lungeWindup && !e.sniperLockTimer && !e.wardedBy && !e.rushing && !e.shielded && e.id !== "ghost" && e.slowTimer <= 0 && sq <= 0.01) {
      const ex = Math.round(e.x + rx);
      const ey = Math.round(e.y + ry);
      ctx.fillStyle = "rgba(6, 9, 14, 0.45)";
      const sw = Math.round(e.size * 1.4);
      ctx.fillRect(ex - (sw >> 1), ey + Math.round(dh * 0.34), sw, 5);
      ctx.drawImage(img, ex - (dw >> 1), ey - (dh >> 1), dw, dh);
      if (flashLeft > 0) {
        if (flashLeft <= 1) this.hitFlashFrames.delete(e.uid);
        else this.hitFlashFrames.set(e.uid, flashLeft - 1);
      }
      if (e.champion) {
        ctx.strokeStyle = "rgba(245, 196, 81, 0.78)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ex, ey, e.size + 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (e.vulnTimer > 0) {
        ctx.strokeStyle = "rgba(224, 62, 79, 0.75)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ex, ey, e.size + 2, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (e.whipTagTimer > 0) {
        this._drawWhipTagReticle(ctx, ex, ey - (dh >> 1) - 16, Boolean(e.whipTagEvolved));
      }
      if (e.hp < e.maxHp) {
        const pct = Math.max(0, e.hp / e.maxHp);
        const bw = 28;
        const by = ey - (dh >> 1) - 8;
        ctx.fillStyle = "#090C12";
        ctx.fillRect(ex - 15, by - 1, bw + 2, 5);
        ctx.fillStyle = "#E03E4F";
        ctx.fillRect(ex - 14, by, Math.round(bw * pct), 3);
      }
      return;
    }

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

    // Wolf predictive Flank-Lunger crouch gleam & crimson dash trail
    if (e.lungeWindup > 0) {
      ctx.save();
      const ang = e.dashAngle || 0;
      ctx.strokeStyle = "rgba(224, 62, 79, 0.72)";
      ctx.lineWidth = 2.2;
      ctx.setLineDash([7, 4]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(ang) * 115, Math.sin(ang) * 115);
      ctx.stroke();
      ctx.setLineDash([]);
      // Crimson predator eye-gleam star
      ctx.strokeStyle = "#FF6B7A";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-10, -8); ctx.lineTo(10, -8);
      ctx.moveTo(0, -16); ctx.lineTo(0, 0);
      ctx.stroke();
      ctx.restore();
    }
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

    // Dusk Marksman 0.85s crimson sniper sightline (flashes bone-white during final 0.23s frozen lock!)
    if (e.sniperLockTimer > 0) {
      ctx.save();
      const ang = e.sniperAngle || 0;
      const frozen = Boolean(e.sniperFrozen);
      const blink = frozen && Math.floor(this.elapsedSec * 28) % 2 === 0;
      ctx.strokeStyle = frozen ? (blink ? "#FFFFFF" : "#FF4D6D") : "rgba(224, 62, 79, 0.68)";
      ctx.lineWidth = frozen ? 2.4 : 1.5;
      if (!frozen) ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(ang) * 480, Math.sin(ang) * 480);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Hex Warden-warded ally pulsing crimson-violet Aegis rim
    if (e.wardedBy && !e.boss && !e.miniboss) {
      ctx.save();
      ctx.strokeStyle = "rgba(216, 124, 255, 0.86)";
      ctx.fillStyle = "rgba(192, 86, 255, 0.14)";
      ctx.lineWidth = 2;
      const r = e.size + 6;
      ctx.beginPath();
      for (let h = 0; h < 6; h++) {
        const a = (h / 6) * Math.PI * 2 + this.elapsedSec * 1.4;
        const hx = Math.cos(a) * r, hy = Math.sin(a) * r;
        if (h === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Volatile Rusher surging amber-crimson detonation aura
    if (e.rushing && !e.boss) {
      ctx.save();
      const pulse = 0.6 + Math.abs(Math.sin(this.elapsedSec * 18)) * 0.4;
      ctx.strokeStyle = `rgba(255, 165, 61, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, e.size + 6 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Ground shadow + dark dread-aura beneath Bosses
    ctx.fillStyle = e.boss ? "rgba(6, 4, 12, 0.65)" : "rgba(6, 9, 14, 0.48)";
    ctx.beginPath();
    ctx.ellipse(0, dh * 0.4, Math.max(10, e.boss ? 54 : e.miniboss ? 36 : e.size * 0.85), Math.max(4, e.boss ? 18 : e.miniboss ? 12 : e.size * 0.34), 0, 0, Math.PI * 2);
    ctx.fill();

    // Articulated Multi-Part Boss Back Rig (rune wheels, obsidian wings, clockwork halo, orbiting crown shards)
    const faceDir = faceRight ? 1 : -1;
    if (e.boss) {
      this._drawBossRigBack(ctx, e, e.phase === 2, faceDir);
    }

    // Sprite with squash-stretch pop on hit (avoid double-flip on standard sprites!)
    ctx.save();
    if (e.id === "ghost") ctx.globalAlpha = 0.72;
    if (e.isBossEcho) {
      ctx.globalAlpha = 0.55 + Math.sin(this.elapsedSec * 16 + e.uid) * 0.2;
    }
    if (e.illusionist && e.isClone) {
      ctx.globalAlpha = 0.5 + Math.sin(this.elapsedSec * 24 + e.uid) * 0.22;
      ctx.translate(Math.sin(this.elapsedSec * 32 + e.uid) * 2.2, 0);
    }
    ctx.scale((isLargeArt ? faceDir : 1) * (1 + sq), 1 - sq * 0.7);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
    ctx.restore();

    // Articulated Front Rig (Reaper scythe, Necro claws/skulls, Void eyes, Chrono hourglasses, Mini-Boss weapons)
    if (e.boss || e.miniboss) {
      this._drawBossRigFront(ctx, e, e.phase === 2, faceDir);
    }

    // Terraria Whip Tag brand reticle above tagged foes
    if (e.whipTagTimer > 0) {
      this._drawWhipTagReticle(ctx, 0, -Math.round(dh * 0.5) - 16, Boolean(e.whipTagEvolved));
    }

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

    // Golem spectral shield ring & Necromancer Breakable Bone Ward bar / Stagger halo / Chrono Lich real-mask gleam
    if (e.shielded && e.shieldHp > 0) {
      const shieldMax = e.boss && e.id === "necromancer"
        ? Math.max(1, e.maxHp * 0.18)
        : (e.type.shieldHp || 60) * (e.maxHp / Math.max(1, e.type.hp));
      const spct = Math.max(0.08, Math.min(1, e.shieldHp / Math.max(1, shieldMax)));
      ctx.save();
      ctx.strokeStyle = e.boss ? "#9AE6FF" : "#5EEAD4";
      ctx.lineWidth = e.boss ? 3.5 : 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, e.size + (e.boss ? 14 : 7), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * spct);
      ctx.stroke();
      if (e.boss && e.id === "necromancer" && e.boneWardTimer > 0) {
        const bw = 72;
        const by = -Math.round(dh * 0.5) - 18;
        ctx.fillStyle = "#090C12";
        ctx.fillRect(-bw * 0.5 - 1, by - 1, bw + 2, 7);
        ctx.fillStyle = "#9AE6FF";
        ctx.fillRect(-bw * 0.5, by, Math.round(bw * spct), 5);
      }
      ctx.restore();
    }
    if (e.boss && e.staggerTimer > 0) {
      ctx.save();
      const sy = -Math.round(dh * 0.5) - 16;
      ctx.strokeStyle = "#F5C451";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, sy, 26, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
      for (let s = 0; s < 3; s++) {
        const a = this.elapsedSec * 7 + (s / 3) * Math.PI * 2;
        ctx.fillStyle = "#FFF5D6";
        ctx.fillRect(Math.cos(a) * 26 - 2, sy + Math.sin(a) * 8 - 2, 4, 4);
      }
      ctx.restore();
    }
    if (e.boss && e.id === "chrono_lich" && !e.isBossEcho) {
      // Subtle crimson-gold cracked-mask gleam distinguishing the Real Chrono Lich from its True Echoes!
      const gl = 0.55 + Math.sin(this.elapsedSec * 9) * 0.4;
      ctx.save();
      ctx.strokeStyle = `rgba(245, 196, 81, ${gl.toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-8, -14); ctx.lineTo(8, -14);
      ctx.moveTo(0, -21); ctx.lineTo(0, -7);
      ctx.stroke();
      ctx.fillStyle = "#FF4D6D";
      ctx.fillRect(-2, -16, 4, 4);
      ctx.restore();
    }

    // Champion golden-crimson aura ring & Rusted Chakram vulnerability glint
    if (e.champion && !e.boss && !e.miniboss) {
      ctx.strokeStyle = "rgba(245, 196, 81, 0.78)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, e.size + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (e.vulnTimer > 0) {
      ctx.strokeStyle = "rgba(224, 62, 79, 0.75)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, e.size + 2, 0, Math.PI * 2);
      ctx.stroke();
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

  _drawProjectiles(ctx, projectiles, camX = 0, camY = 0, viewW = 2400, viewH = 1600) {
    const alive = new Set();
    const maxTrail = this.highIntensity ? 3 : 8;
    const minX = camX - 60, maxX = camX + viewW + 60;
    const minY = camY - 60, maxY = camY + viewH + 60;
    const pStamps = this.atlas.projSprites;

    for (let i = 0; i < projectiles.length; i++) {
      const pr = projectiles[i];
      const evolved = pr.level >= 10;
      alive.add(pr.uid);
      if (pr.x < minX || pr.x > maxX || pr.y < minY || pr.y > maxY) continue;

      let tr = this.projTrails.get(pr.uid);
      if (!tr) { tr = []; this.projTrails.set(pr.uid, tr); }
      tr.push({ x: pr.x, y: pr.y });
      while (tr.length > maxTrail) tr.shift();

      // 1. Rich multi-layered zero-gradient kinetic trails (outer ribbon + bright inner core)
      if (tr.length > 1) {
        const tail = tr[0];
        ctx.lineCap = "round";
        if (pr.id === "atg_missile" || pr.id === "rocket" || pr.id === "rocket_bomblet") {
          ctx.strokeStyle = evolved ? "rgba(245, 196, 81, 0.55)" : "rgba(255, 110, 58, 0.58)";
          ctx.lineWidth = evolved ? 7 : 5;
          ctx.beginPath(); ctx.moveTo(tr[0].x, tr[0].y);
          for (let t = 1; t < tr.length; t++) ctx.lineTo(tr[t].x, tr[t].y);
          ctx.stroke();
          ctx.strokeStyle = "#FFF2C2";
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(pr.x, pr.y); ctx.lineTo(tail.x, tail.y); ctx.stroke();
        } else if (pr.id === "tome") {
          ctx.strokeStyle = evolved ? "rgba(245, 196, 81, 0.58)" : "rgba(192, 86, 255, 0.58)";
          ctx.lineWidth = evolved ? 5.5 : 4;
          ctx.beginPath(); ctx.moveTo(tr[0].x, tr[0].y);
          for (let t = 1; t < tr.length; t++) ctx.lineTo(tr[t].x, tr[t].y);
          ctx.stroke();
        } else if (pr.homing) {
          ctx.strokeStyle = evolved ? "rgba(245, 196, 81, 0.56)" : "rgba(94, 234, 212, 0.56)";
          ctx.lineWidth = evolved ? 6.5 : 4.5;
          ctx.beginPath();
          ctx.moveTo(tr[0].x, tr[0].y);
          for (let t = 1; t < tr.length; t++) ctx.lineTo(tr[t].x, tr[t].y);
          ctx.stroke();
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 1.6;
          ctx.stroke();
        } else if (pr.id === "knife" || pr.id === "crossbow" || pr.id === "retro_blaster" || pr.id === "ossuary_arc" || pr.id === "turret") {
          ctx.strokeStyle = pr.id === "crossbow"
            ? (evolved ? "rgba(224, 62, 79, 0.72)" : "rgba(94, 234, 212, 0.7)")
            : pr.id === "retro_blaster" || pr.id === "turret"
            ? (evolved ? "rgba(255, 77, 109, 0.72)" : "rgba(245, 196, 81, 0.7)")
            : (evolved ? "rgba(255, 77, 109, 0.74)" : "rgba(242, 234, 216, 0.64)");
          ctx.lineWidth = evolved ? 4.8 : 3.2;
          ctx.beginPath(); ctx.moveTo(pr.x, pr.y); ctx.lineTo(tail.x, tail.y); ctx.stroke();
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(pr.x, pr.y); ctx.lineTo((pr.x + tail.x) * 0.5, (pr.y + tail.y) * 0.5); ctx.stroke();
        } else if (pr.boomerang || pr.id === "sawblade" || pr.id === "glaive") {
          ctx.strokeStyle = pr.id === "glaive"
            ? (evolved ? "rgba(245, 196, 81, 0.5)" : "rgba(94, 234, 212, 0.45)")
            : (evolved ? "rgba(245, 196, 81, 0.46)" : "rgba(224, 62, 79, 0.42)");
          ctx.lineWidth = evolved ? 9 : 6;
          ctx.beginPath();
          ctx.moveTo(tr[0].x, tr[0].y);
          for (let t = 1; t < tr.length; t++) ctx.lineTo(tr[t].x, tr[t].y);
          ctx.stroke();
        }
      }

      // 2. Crisp High-Craft Pixel Projectile Stamps (Base & Lv.10 Evolved!)
      if (pr.id === "tome") {
        const st = evolved ? pStamps.tome_skull_evo : pStamps.tome_skull;
        ctx.drawImage(st, Math.round(pr.x - st.width * 0.5), Math.round(pr.y - st.height * 0.5));
        continue;
      }

      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.rotate(pr.boomerang || pr.id === "sawblade" || pr.id === "dice" || pr.id === "glaive" ? this.elapsedSec * 22 : pr.angle);

      if (pr.homing && pr.id !== "atg_missile") {
        const st = evolved ? pStamps.magic_wand_evo : pStamps.magic_wand;
        ctx.drawImage(st, -st.width * 0.5, -st.height * 0.5);
      } else if (pr.id === "sawblade") {
        const st = evolved ? pStamps.sawblade_evo : pStamps.sawblade;
        const sz = pr.isMiniSaw ? 20 : st.width;
        ctx.drawImage(st, -sz * 0.5, -sz * 0.5, sz, sz);
      } else if (pr.id === "dice") {
        const st = evolved ? pStamps.dice_evo : pStamps.dice;
        ctx.drawImage(st, -st.width * 0.5, -st.height * 0.5);
      } else if (pr.id === "ossuary_arc") {
        const st = pStamps.ossuary_arrow || (evolved ? pStamps.ossuary_arc_evo : pStamps.ossuary_arc);
        ctx.drawImage(st, -st.width * 0.5, -st.height * 0.5);
      } else if (pr.id === "glaive") {
        const st = (evolved ? pStamps.glaive_proj_evo : pStamps.glaive_proj) || (evolved ? pStamps.glaive_evo : pStamps.glaive);
        ctx.drawImage(st, -st.width * 0.5, -st.height * 0.5);
      } else if (pr.id === "epidemic") {
        const st = (evolved ? pStamps.epidemic_proj_evo : pStamps.epidemic_proj) || pStamps.epidemic;
        ctx.drawImage(st, -st.width * 0.5, -st.height * 0.5);
      } else if (pr.id === "rocket" || pr.id === "rocket_bomblet") {
        const st = (evolved ? pStamps.rocket_proj_evo : pStamps.rocket_proj) || (evolved ? pStamps.rocket_evo : pStamps.rocket);
        const sc = pr.id === "rocket_bomblet" ? 0.65 : 1;
        ctx.drawImage(st, -st.width * 0.5 * sc, -st.height * 0.5 * sc, st.width * sc, st.height * sc);
      } else if (pr.id === "frost_splinter") {
        ctx.drawImage(pStamps.frost_splinter, -8, -4);
      } else if (pr.id === "aegis_bolt") {
        ctx.fillStyle = "#F5C451"; ctx.fillRect(-11, -3.5, 22, 7);
        ctx.fillStyle = "#FFFFFF"; ctx.fillRect(-7, -1.5, 16, 3);
      } else if (pr.id === "turret" || pr.id === "retro_blaster") {
        const st = evolved ? pStamps.revolver_slug_evo : pStamps.revolver_slug;
        ctx.drawImage(st, -st.width * 0.5, -st.height * 0.5);
      } else if (pr.id === "atg_missile") {
        ctx.drawImage(pStamps.atg_missile, -11, -7);
      } else if (pr.id === "bone_needle") {
        ctx.drawImage(pStamps.bone_needle, -9, -4);
      } else if (pr.boomerang) {
        const st = evolved ? pStamps.boomerang_proj_evo : pStamps.boomerang_proj;
        ctx.strokeStyle = evolved ? "rgba(245, 196, 81, 0.42)" : "rgba(242, 234, 216, 0.28)";
        ctx.lineWidth = evolved ? 3 : 2;
        ctx.beginPath(); ctx.arc(0, 0, evolved ? 18 : 15, 0, Math.PI * 2); ctx.stroke();
        ctx.drawImage(st, -st.width * 0.5, -st.height * 0.5);
      } else if (pr.id === "mirror_lance") {
        ctx.fillStyle = "#090C12"; ctx.fillRect(-19, -4.5, 38, 9);
        ctx.fillStyle = "#5EEAD4"; ctx.fillRect(-17, -3, 34, 6);
        ctx.fillStyle = "#FFFFFF"; ctx.fillRect(-9, -1.5, 24, 3);
      } else if (pr.id === "crossbow") {
        const st = evolved ? pStamps.crossbow_proj_evo : pStamps.crossbow_proj;
        ctx.drawImage(st, -st.width * 0.5, -st.height * 0.5);
      } else {
        const st = evolved ? pStamps.knife_proj_evo : pStamps.knife_proj;
        ctx.drawImage(st, -st.width * 0.5, -st.height * 0.5);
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
        // Terraria-Inspired 12-Segment Animated Bezier Whip (back-curl windup -> blistering snap arc -> sweet-spot crack!)
        const ex = fx.extra || {};
        const flip = fx.seed >= 0 ? 1 : -1;
        const lashes = fx.evolved ? [-1, 1] : [flip];
        const drawTerrariaLash = (dirSign, isPrismSecond) => {
          ctx.save();
          ctx.translate(fx.x, fx.y);
          ctx.rotate(fx.angle + (fx.evolved ? dirSign * 0.26 : 0));

          // Phase timing: 0..0.16 windup curl, 0.16..0.55 explosive extension, 0.55..1.0 whip-snap retract
          const extFrac = p < 0.16
            ? 0.22 + (p / 0.16) * 0.18
            : p < 0.52
            ? 0.4 + Math.min(1, (p - 0.16) / 0.32) * 0.6
            : Math.max(0.18, 1 - ((p - 0.52) / 0.48) * 0.78);
          const len = fx.range * extFrac;
          const sweepProg = Math.min(1, Math.max(0, (p - 0.12) / 0.42));
          const bend = (1 - sweepProg * 1.45) * dirSign * fx.range * (fx.evolved ? 0.52 : 0.42);
          const tipSnap = Math.sin(Math.min(1, p * 1.75) * Math.PI) * dirSign * 26;

          // Compute 12 articulated whip segments along quadratic/cubic Bezier curve
          const SEGS = 12;
          const pts = [];
          for (let s = 0; s <= SEGS; s++) {
            const u = s / SEGS;
            const omt = 1 - u;
            const c1x = len * 0.32, c1y = bend * 0.95;
            const c2x = len * 0.72, c2y = bend * 0.35 - tipSnap * 0.4;
            const exX = len, exY = -tipSnap;
            const px = 3 * omt * omt * u * c1x + 3 * omt * u * u * c2x + u * u * u * exX;
            const py = 3 * omt * omt * u * c1y + 3 * omt * u * u * c2y + u * u * u * exY;
            pts.push({ x: px, y: py });
          }

          // Glowing sweep afterimage ribbon
          ctx.strokeStyle = fx.evolved ? (isPrismSecond ? "#C056FF" : "#F5C451") : "#A4133C";
          ctx.globalAlpha = a * 0.62;
          ctx.lineWidth = (fx.evolved ? 13 : 9) * a + 2;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let s = 1; s <= SEGS; s++) ctx.lineTo(pts[s].x, pts[s].y);
          ctx.stroke();

          // Braided dark-leather & crimson core lash
          ctx.strokeStyle = fx.evolved ? (isPrismSecond ? "#FF4D6D" : "#FFF2BE") : "#FF4D6D";
          ctx.globalAlpha = a * 0.96;
          ctx.lineWidth = Math.max(2, (fx.evolved ? 5.5 : 4.2) * a);
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let s = 1; s <= SEGS; s++) ctx.lineTo(pts[s].x, pts[s].y);
          ctx.stroke();

          // Visible metallic bone barbs along the 12 articulated joints!
          ctx.fillStyle = fx.evolved ? "#FFF7D6" : "#F2EAD8";
          ctx.globalAlpha = a * 0.95;
          for (let s = 2; s < SEGS; s += 2) {
            const pt = pts[s];
            const prev = pts[s - 1];
            const ang = Math.atan2(pt.y - prev.y, pt.x - prev.x) + Math.PI * 0.5 * dirSign;
            ctx.fillRect(Math.round(pt.x + Math.cos(ang) * 4 - 1.5), Math.round(pt.y + Math.sin(ang) * 4 - 1.5), 3, 3);
          }

          // Blinding white-gold kinetic core on peak snap frames
          if (p > 0.14 && p < 0.68) {
            const ca = Math.sin(((p - 0.14) / 0.54) * Math.PI);
            ctx.strokeStyle = "#FFFFFF";
            ctx.globalAlpha = ca * 0.95;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.moveTo(pts[2].x, pts[2].y);
            for (let s = 3; s <= SEGS; s++) ctx.lineTo(pts[s].x, pts[s].y);
            ctx.stroke();
          }

          // Apex tip starburst crack (intensified on outer 35% sweet-spot crack!)
          if (p > 0.24 && p < 0.72) {
            const tip = pts[SEGS];
            const ba = Math.sin(((p - 0.24) / 0.48) * Math.PI);
            const rStar = (ex.crack ? 22 : 12) * ba;
            ctx.translate(tip.x, tip.y);
            ctx.strokeStyle = ex.crack || fx.evolved ? "#FFF7D6" : "#FF4D6D";
            ctx.globalAlpha = ba;
            ctx.lineWidth = ex.crack ? 2.6 : 1.8;
            ctx.beginPath();
            ctx.moveTo(-rStar, 0); ctx.lineTo(rStar, 0);
            ctx.moveTo(0, -rStar); ctx.lineTo(0, rStar);
            ctx.moveTo(-rStar * 0.65, -rStar * 0.65); ctx.lineTo(rStar * 0.65, rStar * 0.65);
            ctx.moveTo(rStar * 0.65, -rStar * 0.65); ctx.lineTo(-rStar * 0.65, rStar * 0.65);
            ctx.stroke();
          }
          ctx.restore();
        };

        for (let l = 0; l < lashes.length; l++) {
          drawTerrariaLash(lashes[l], l === 1);
        }
        ctx.restore();
        continue;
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
      } else if (fx.kind === "railgun") {
        // Reworked Witchfire Arquebus / Lv.5 Judgment Cannon: 3-layer sniper beam + 4 supersonic elliptical rings + weakpoint starburst!
        const ex = fx.extra?.ex ?? (fx.x + Math.cos(fx.angle) * fx.range);
        const ey = fx.extra?.ey ?? (fx.y + Math.sin(fx.angle) * fx.range);
        const cos = Math.cos(fx.angle), sin = Math.sin(fx.angle);
        ctx.lineCap = "round";
        // Outer translucent glow ribbon
        ctx.globalAlpha = a * 0.42;
        ctx.strokeStyle = fx.evolved ? "#F5C451" : "#E03E4F";
        ctx.lineWidth = (fx.evolved ? 46 : 26) * (0.4 + a * 0.6);
        ctx.beginPath(); ctx.moveTo(fx.x, fx.y); ctx.lineTo(ex, ey); ctx.stroke();
        // Vibrant molten mid-beam
        ctx.globalAlpha = a * 0.92;
        ctx.strokeStyle = fx.evolved ? "#FF5A36" : "#FF4D6D";
        ctx.lineWidth = (fx.evolved ? 18 : 10) * a;
        ctx.beginPath(); ctx.moveTo(fx.x, fx.y); ctx.lineTo(ex, ey); ctx.stroke();
        // Blinding white-hot core
        ctx.globalAlpha = Math.min(1, a * 1.25);
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = (fx.evolved ? 8 : 4) * a;
        ctx.beginPath(); ctx.moveTo(fx.x, fx.y); ctx.lineTo(ex, ey); ctx.stroke();

        // 4 expanding supersonic elliptical shockwave rings spaced along the beam trajectory
        const ringDists = [105, 255, 420, 600];
        for (let r = 0; r < ringDists.length; r++) {
          const d = ringDists[r];
          if (d > fx.range) break;
          const rx = fx.x + cos * d;
          const ry = fx.y + sin * d;
          const radY = (fx.evolved ? 28 : 18) * (0.45 + p * 1.15);
          const radX = radY * 0.32;
          ctx.save();
          ctx.translate(rx, ry);
          ctx.rotate(fx.angle);
          ctx.globalAlpha = a * (0.85 - r * 0.14);
          ctx.strokeStyle = r % 2 === 0 ? "#FFFFFF" : (fx.evolved ? "#F5C451" : "#FF7A8A");
          ctx.lineWidth = 2.2 * a;
          ctx.beginPath();
          ctx.ellipse(0, 0, radX, radY, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Weakpoint Crit Starburst at primary locked target!
        const wp = fx.extra?.weakpoint;
        if (wp) {
          const sr = (fx.evolved ? 40 : 28) * (0.5 + p * 0.9);
          ctx.save();
          ctx.translate(wp.x, wp.y);
          ctx.globalAlpha = a;
          ctx.strokeStyle = "#F5C451";
          ctx.lineWidth = 2.5 * a;
          ctx.beginPath();
          ctx.moveTo(-sr, 0); ctx.lineTo(sr, 0);
          ctx.moveTo(0, -sr); ctx.lineTo(0, sr);
          ctx.moveTo(-sr * 0.6, -sr * 0.6); ctx.lineTo(sr * 0.6, sr * 0.6);
          ctx.moveTo(sr * 0.6, -sr * 0.6); ctx.lineTo(-sr * 0.6, sr * 0.6);
          ctx.stroke();
          ctx.restore();
        }
      } else if (fx.kind === "katana_snap") {
        const len = (fx.evolved ? 64 : 44) * (0.6 + p * 0.6);
        const dx = Math.cos(fx.angle) * len, dy = Math.sin(fx.angle) * len;
        ctx.lineCap = "round";
        ctx.globalAlpha = a;
        ctx.strokeStyle = fx.evolved ? "#F5C451" : "#E03E4F";
        ctx.lineWidth = 6 * a;
        ctx.beginPath(); ctx.moveTo(fx.x - dx, fx.y - dy); ctx.lineTo(fx.x + dx, fx.y + dy); ctx.stroke();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2.5 * a;
        ctx.beginPath(); ctx.moveTo(fx.x - dx, fx.y - dy); ctx.lineTo(fx.x + dx, fx.y + dy); ctx.stroke();
        if (fx.evolved) {
          ctx.strokeStyle = "#FF4D6D";
          ctx.lineWidth = 3 * a;
          ctx.beginPath(); ctx.moveTo(fx.x - dy * 0.7, fx.y + dx * 0.7); ctx.lineTo(fx.x + dy * 0.7, fx.y - dx * 0.7); ctx.stroke();
        }
      } else if (fx.kind === "dagger_dart") {
        const ex = fx.extra?.ex ?? fx.x, ey = fx.extra?.ey ?? fx.y;
        ctx.lineCap = "round";
        ctx.globalAlpha = a * 0.9;
        ctx.strokeStyle = fx.extra?.isCrit ? "#F5C451" : (fx.evolved ? "#FF4D6D" : "#E8FFEE");
        ctx.lineWidth = (fx.evolved ? 5 : 3.2) * a;
        ctx.beginPath(); ctx.moveTo(fx.x, fx.y); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 1.5 * a;
        ctx.beginPath(); ctx.moveTo(fx.x, fx.y); ctx.lineTo(ex, ey); ctx.stroke();
      } else if (fx.kind === "epidemic_arc") {
        const x2 = fx.extra?.x2 ?? fx.x, y2 = fx.extra?.y2 ?? fx.y;
        ctx.globalAlpha = a * 0.85;
        ctx.strokeStyle = fx.evolved ? "#A855F7" : "#34D399";
        ctx.lineWidth = 4 * a;
        ctx.beginPath(); ctx.moveTo(fx.x, fx.y); ctx.lineTo(x2, y2); ctx.stroke();
      } else if (fx.kind === "starfall_pillar") {
        // Cataclysmic tapered orbital meteor spire + blazing meteor crown + 3 concentric ground shockwaves!
        const w = fx.range * (0.58 * a + 0.14);
        ctx.save();
        // Tapered outer plasma cone (NO flat ugly rectangle!)
        ctx.globalAlpha = a * 0.36;
        ctx.fillStyle = fx.evolved ? "#F5C451" : "#E03E4F";
        ctx.beginPath();
        ctx.moveTo(fx.x - w * 0.35, fx.y - 680);
        ctx.lineTo(fx.x + w * 0.35, fx.y - 680);
        ctx.lineTo(fx.x + w, fx.y + 8);
        ctx.lineTo(fx.x - w, fx.y + 8);
        ctx.closePath();
        ctx.fill();
        // Inner molten crimson/gold beam core
        ctx.globalAlpha = a * 0.72;
        ctx.fillStyle = fx.evolved ? "#FF5A36" : "#FF4D6D";
        ctx.beginPath();
        ctx.moveTo(fx.x - w * 0.18, fx.y - 680);
        ctx.lineTo(fx.x + w * 0.18, fx.y - 680);
        ctx.lineTo(fx.x + w * 0.48, fx.y + 4);
        ctx.lineTo(fx.x - w * 0.48, fx.y + 4);
        ctx.closePath();
        ctx.fill();
        // White-hot lance spine
        ctx.globalAlpha = a * 0.94;
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(fx.x - w * 0.16, fx.y - 680, w * 0.32, 684);
        // 3 Concentric ground shockwave rings + radial scorched flare spikes!
        ctx.strokeStyle = fx.evolved ? "#F5C451" : "#FF4D6D";
        ctx.lineWidth = 4.5 * a;
        ctx.beginPath(); ctx.arc(fx.x, fx.y, fx.range * (0.38 + p * 0.92), 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2.2 * a;
        ctx.beginPath(); ctx.arc(fx.x, fx.y, fx.range * (0.22 + p * 0.64), 0, Math.PI * 2); ctx.stroke();
        for (let sp = 0; sp < 8; sp++) {
          const sa = (sp / 8) * Math.PI * 2 + p * 0.25;
          const rIn = fx.range * 0.18;
          const rOut = fx.range * (0.55 + p * 0.65);
          ctx.beginPath();
          ctx.moveTo(fx.x + Math.cos(sa) * rIn, fx.y + Math.sin(sa) * rIn);
          ctx.lineTo(fx.x + Math.cos(sa) * rOut, fx.y + Math.sin(sa) * rOut);
          ctx.stroke();
        }
        ctx.restore();
      } else if (fx.kind === "gauntlet_cone") {
        // Multi-ring kinetic pilebunker shockwave cone + radiating impact fractures!
        const r = fx.range * (0.45 + p * 0.68);
        ctx.save();
        ctx.translate(fx.x, fx.y);
        ctx.rotate(fx.angle);
        ctx.globalAlpha = a * 0.68;
        ctx.fillStyle = fx.evolved ? "rgba(245, 196, 81, 0.28)" : "rgba(224, 62, 79, 0.28)";
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, -0.56, 0.56); ctx.closePath(); ctx.fill();
        // Triple concentric pressure-wave arcs
        for (let k = 0; k < 3; k++) {
          const rk = r * (0.52 + k * 0.24);
          ctx.strokeStyle = k === 2 ? "#FFFFFF" : (fx.evolved ? "#F5C451" : "#FF4D6D");
          ctx.lineWidth = (4 - k) * a + 0.8;
          ctx.beginPath(); ctx.arc(0, 0, rk, -0.54, 0.54); ctx.stroke();
        }
        // Radiating fracture lines
        ctx.strokeStyle = "#FFF2C2";
        ctx.lineWidth = 1.6 * a;
        for (let f = -2; f <= 2; f++) {
          const fa = f * 0.22;
          ctx.beginPath();
          ctx.moveTo(Math.cos(fa) * 18, Math.sin(fa) * 18);
          ctx.lineTo(Math.cos(fa) * r * 1.04, Math.sin(fa) * r * 1.04);
          ctx.stroke();
        }
        ctx.restore();
      } else if (fx.kind === "frost_ring") {
        const r = fx.range * (0.35 + p * 0.72);
        ctx.save();
        ctx.translate(fx.x, fx.y);
        ctx.globalAlpha = a * 0.88;
        ctx.strokeStyle = fx.evolved ? "#FFFFFF" : "#7DD3FC";
        ctx.lineWidth = (fx.evolved ? 5.5 : 3.8) * a;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
        // 8 sharp crystalline icicle spikes bursting outward along the ring!
        ctx.fillStyle = "#E0F7FF";
        for (let k = 0; k < 8; k++) {
          const ka = (k / 8) * Math.PI * 2 + p * 0.3;
          const x0 = Math.cos(ka) * (r - 4), y0 = Math.sin(ka) * (r - 4);
          const x1 = Math.cos(ka) * (r + 14 * a), y1 = Math.sin(ka) * (r + 14 * a);
          ctx.strokeStyle = k % 2 === 0 ? "#FFFFFF" : "#5EEAD4";
          ctx.lineWidth = 2.4 * a;
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        }
        ctx.restore();
      } else if (fx.kind === "lute_arc") {
        // Lute of Ruin / Pyre Conduit jagged chain-lightning polyline
        const pts = fx.extra || [];
        if (pts.length >= 2) {
          ctx.lineCap = "round";
          ctx.strokeStyle = fx.evolved ? "#F5C451" : "#5EEAD4";
          ctx.globalAlpha = a * 0.78;
          ctx.lineWidth = 4.5 * a + 1;
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let k = 1; k < pts.length; k++) {
            const mx = (pts[k - 1].x + pts[k].x) * 0.5 + Math.sin(fx.seed + k * 7) * 14;
            const my = (pts[k - 1].y + pts[k].y) * 0.5 + Math.cos(fx.seed + k * 5) * 14;
            ctx.lineTo(mx, my);
            ctx.lineTo(pts[k].x, pts[k].y);
          }
          ctx.stroke();
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 1.6 * a;
          ctx.stroke();
        }
      } else if (fx.kind === "wisp_flame") {
        const r = fx.range * (0.25 + p * 0.85);
        ctx.globalAlpha = a * 0.65;
        ctx.drawImage(this.atlas.glows.amber, fx.x - r, fx.y - r, r * 2, r * 2);
        ctx.strokeStyle = "#F5C451";
        ctx.globalAlpha = a * 0.85;
        ctx.lineWidth = 4 * a + 1;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.kind === "exec_bell") {
        const r = fx.range * (0.5 + p * 0.8);
        ctx.strokeStyle = "#F5C451";
        ctx.globalAlpha = a;
        ctx.lineWidth = 4 * a;
        ctx.beginPath();
        ctx.moveTo(fx.x - r, fx.y - r); ctx.lineTo(fx.x + r, fx.y + r);
        ctx.moveTo(fx.x + r, fx.y - r); ctx.lineTo(fx.x - r, fx.y + r);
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

  _drawParticles(ctx, camX = 0, camY = 0, viewW = 2400, viewH = 1600) {
    const minX = camX - 24, maxX = camX + viewW + 24;
    const minY = camY - 24, maxY = camY + viewH + 24;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) continue;
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      if (p.kind === "dot") {
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x - p.size * 0.5), Math.round(p.y - p.size * 0.5), p.size, p.size);
      } else if (p.kind === "streak") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size * 0.7;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      } else {
        ctx.save();
        if (p.kind === "shell") {
          ctx.fillStyle = "rgba(6, 9, 14, 0.4)";
          ctx.fillRect(Math.round(p.x - 2), Math.round(p.y + 1), 4, 2);
          ctx.translate(p.x, p.y - p.z);
          ctx.rotate(p.rot);
          ctx.fillStyle = "#F5C451";
          ctx.fillRect(-2.5, -1, 5, 2.2);
          ctx.fillStyle = "#FFF7D6";
          ctx.fillRect(-1, -1, 2, 1);
        } else {
          ctx.fillStyle = p.color;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.beginPath();
          ctx.moveTo(p.size * 1.8, 0);
          ctx.lineTo(-p.size, -p.size * 0.7);
          ctx.lineTo(-p.size, p.size * 0.7);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  _drawDamageNumbers(ctx, camX = 0, camY = 0, viewW = 2400, viewH = 1600) {
    const minX = camX - 40, maxX = camX + viewW + 40;
    const minY = camY - 40, maxY = camY + viewH + 40;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < MAX_DMG_NUMS; i++) {
      const dn = this.damageNumbers[i];
      if (!dn.active) continue;
      if (dn.x < minX || dn.x > maxX || dn.y < minY || dn.y > maxY) continue;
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

  _pickGlowStamp(colorStr) {
    const g = this.atlas.glows;
    if (!colorStr) return g.teal;
    if (g[colorStr]) return g[colorStr];
    if (colorStr.includes("224") || colorStr.includes("255, 77") || colorStr.includes("FF33")) return g.crimson;
    if (colorStr.includes("245") || colorStr.includes("255, 215") || colorStr.includes("gold")) return g.gold;
    if (colorStr.includes("192") || colorStr.includes("167")) return g.violet;
    if (colorStr.includes("154") || colorStr.includes("56, 189") || colorStr.includes("200, 248")) return g.cyan;
    if (colorStr.includes("52, 211") || colorStr.includes("16, 185")) return g.emerald;
    if (colorStr.includes("255, 122") || colorStr.includes("255, 165")) return g.amber;
    if (colorStr.includes("255, 255")) return g.white;
    return g.teal;
  }

  // --- Quarter-Resolution Offscreen Dynamic Darkness & Pre-Baked Glow Stamp Lightmap (ZERO gradients!) ---
  _renderDynamicLightmap(ctx, sim, ext, propLights, camX, camY, scale, isTitle, lanternFactor, vp = null) {
    const vx = vp ? vp.vx : 0;
    const vy = vp ? vp.vy : 0;
    const vw = vp ? vp.vw : this.width;
    const vh = vp ? vp.vh : this.height;
    const lCanvas = this.lightCanvas;
    const lctx = this.lightCtx;
    const lw = lCanvas.width;
    const lh = lCanvas.height;
    const sx = lw / vw;
    const sy = lh / vh;
    const toLX = (wx) => (wx - camX + this.shakeX) * scale * sx;
    const toLY = (wy) => (wy - camY + this.shakeY) * scale * sy;
    const toLR = (wr) => wr * scale * sx;
    const cutout = this.atlas.glows.darkCutout;

    const [baseDr, dg, db] = this.stage.darknessRgb;
    const isBloodMoon = Boolean(!isTitle && ext?.worldEvent?.kind === "blood_moon");
    const dr = isBloodMoon ? Math.min(255, baseDr + 56) : baseDr;
    const baseDark = isTitle ? Math.min(0.76, this.stage.darknessAlpha + 0.12) : (isBloodMoon ? Math.min(0.68, this.stage.darknessAlpha + 0.08) : this.stage.darknessAlpha);
    const darkness = baseDark + (1 - lanternFactor) * (0.96 - baseDark);

    lctx.save();
    lctx.globalCompositeOperation = "source-over";
    lctx.clearRect(0, 0, lw, lh);
    lctx.fillStyle = `rgba(${dr}, ${dg}, ${db}, ${darkness.toFixed(3)})`;
    lctx.fillRect(0, 0, lw, lh);

    // Punch light holes via fast GPU drawImage stamp (ZERO createRadialGradient calls!)
    lctx.globalCompositeOperation = "destination-out";
    let punchCount = 0;
    const MAX_PUNCHES = 36;
    const punch = (wx, wy, wr, strength = 1) => {
      if (punchCount >= MAX_PUNCHES) return;
      const cx = toLX(wx);
      const cy = toLY(wy);
      const r = Math.max(8, toLR(wr));
      if (cx + r < 0 || cx - r > lw || cy + r < 0 || cy - r > lh) return;
      punchCount++;
      lctx.globalAlpha = Math.min(1, strength);
      lctx.drawImage(cutout, cx - r, cy - r, r * 2, r * 2);
    };

    // 1. Hero Held Brass Lantern Spotlight (stacked √n wider with Gilded Lantern Relic!) + Co-op P2 Astral Lantern
    const dir = this.playerFacingRight ? 1 : -1;
    const lanternWX = sim.player.x + dir * this.atlas.player.lanternOffsetX * 2;
    const lanternWY = sim.player.y + this.atlas.player.lanternOffsetY * 2;
    const flicker = 1 + Math.sin(this.elapsedSec * 9.3) * 0.028 + Math.sin(this.elapsedSec * 23.1) * 0.015;
    const glCnt = ext?.relicCounts?.gilded_lantern || (ext?.relicSet?.has("gilded_lantern") ? 1 : 0);
    const relicMult = glCnt > 0 ? (1 + 0.2 * Math.sqrt(glCnt)) : 1;
    const eclipseMult = (!isTitle && ext?.eclipseDarkness) ? Math.max(0.6, 1 - ext.eclipseDarkness) : 1;
    if (lanternFactor > 0.02) {
      punch(lanternWX, lanternWY, (isTitle ? 260 : 350) * relicMult * eclipseMult * lanternFactor * flicker, 0.96 * lanternFactor);
    }
    const hasP2 = Boolean(!isTitle && ext && ext.coop && ext.p2);
    let p2LanternWX = 0, p2LanternWY = 0;
    if (hasP2 && lanternFactor > 0.02) {
      const spr2 = this.atlas.playerP2 || this.atlas.player;
      const dir2 = this.p2FacingRight ? 1 : -1;
      p2LanternWX = ext.p2.x + dir2 * spr2.lanternOffsetX * 2;
      p2LanternWY = ext.p2.y + spr2.lanternOffsetY * 2;
      punch(p2LanternWX, p2LanternWY, 350 * relicMult * eclipseMult * lanternFactor * flicker, 0.96 * lanternFactor);
    }
    if (isTitle) {
      // Title Diorama flickering brazier light + eerie dim glow behind distant boss silhouette
      punch(sim.player.x + 62, sim.player.y + 4, 185 * flicker, 0.88);
      punch(sim.player.x + 114, sim.player.y - 54, 145, 0.42);
    }

    // 2. Environmental Glowing Props
    for (let i = 0; i < propLights.length && punchCount < 12; i++) {
      const wp = propLights[i];
      const f = wp.prop.light.flicker ? 0.9 + Math.sin(this.elapsedSec * 11 + wp.phase) * 0.12 : 1;
      punch(wp.x, wp.y, wp.prop.light.radius * f, 0.52);
    }

    if (!isTitle) {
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
        for (let i = 0; i < ext.burnZones.length && i < 6; i++) {
          const bz = ext.burnZones[i];
          punch(bz.x, bz.y, bz.radius * 1.8, 0.72);
        }
        if (ext.totems) {
          for (let i = 0; i < ext.totems.length; i++) punch(ext.totems[i].x, ext.totems[i].y, 110, 0.65);
        }
        if (ext.turrets) {
          for (let i = 0; i < ext.turrets.length; i++) {
            const tu = ext.turrets[i];
            punch(tu.x, tu.y, tu.evolved ? 125 : 105, tu.muzzleFlash > 0 ? 0.88 : 0.72);
          }
        }
      }
      for (let i = 0; i < sim.enemies.length; i++) {
        const e = sim.enemies[i];
        if (e.boss) punch(e.x, e.y, e.phase === 2 ? 215 : 165, e.phase === 2 ? 0.86 : 0.72);
      }
      // Cap dynamic combat lights to 32 closest/brightest
      const picked = this._lightPickBuf;
      picked.length = 0;
      for (let i = 0; i < MAX_LIGHTS; i++) {
        const l = this.lights[i];
        if (!l.active) continue;
        const frac = Math.max(0, l.life / l.maxLife);
        punch(l.x, l.y, l.r * (0.7 + 0.3 * frac), Math.min(1, frac * 1.05));
        if (picked.length < 32) picked.push(l);
      }
    }
    lctx.restore();

    // Composite quarter-res darkness lightmap smoothly over current viewport
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(lCanvas, vx, vy, vw, vh);

    // Subtle colored additive glow pass using pre-baked radial stamps (ZERO per-frame gradients!)
    ctx.globalCompositeOperation = "lighter";
    if (lanternFactor > 0.04) {
      const lx = vx + (lanternWX - camX + this.shakeX) * scale;
      const ly = vy + (lanternWY - camY + this.shakeY) * scale;
      const lr = 240 * scale * lanternFactor * flicker;
      ctx.globalAlpha = 0.26 * lanternFactor;
      ctx.drawImage(this.atlas.glows.lanternWarm, lx - lr, ly - lr, lr * 2, lr * 2);
      if (hasP2) {
        const lx2 = vx + (p2LanternWX - camX + this.shakeX) * scale;
        const ly2 = vy + (p2LanternWY - camY + this.shakeY) * scale;
        ctx.globalAlpha = 0.24 * lanternFactor;
        ctx.drawImage(this.atlas.glows.cyan, lx2 - lr, ly2 - lr, lr * 2, lr * 2);
      }
    }

    if (!isTitle) {
      const picked = this._lightPickBuf;
      const maxGlow = this.highIntensity ? Math.min(8, picked.length) : Math.min(18, picked.length);
      // Density-scaled additive glow alpha so stacked Lv.10 weapon flashes NEVER blow out into a white-yellow sun over the hunter!
      const glowScale = maxGlow > 4 ? (4 / maxGlow) : 1;
      for (let i = 0; i < maxGlow; i++) {
        const l = picked[i];
        const frac = Math.max(0, l.life / l.maxLife);
        const cx = vx + (l.x - camX + this.shakeX) * scale;
        const cy = vy + (l.y - camY + this.shakeY) * scale;
        const r = Math.min(165 * scale, l.r * scale * 0.68);
        if (cx + r < vx || cx - r > vx + vw || cy + r < vy || cy - r > vy + vh) continue;
        ctx.globalAlpha = frac * 0.2 * glowScale;
        ctx.drawImage(this._pickGlowStamp(l.color), cx - r, cy - r, r * 2, r * 2);
      }
    }
    ctx.restore();
    ctx.imageSmoothingEnabled = false;
  }

  _drawMotes(ctx, lanternFactor) {
    if (lanternFactor < 0.08 || this.highIntensity) return;
    ctx.save();
    ctx.fillStyle = this.stage.moteColor;
    ctx.globalAlpha = Math.min(1, lanternFactor);
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      ctx.fillRect(Math.round(m.x), Math.round(m.y), m.size, m.size);
    }
    ctx.restore();
  }

  // --- Pre-baked Minimap Inner Vignette (zero per-frame gradient allocations) ---
  _ensureMinimapVignette(mw, mh) {
    if (this._minimapVigCanvas && this._minimapVigW === mw && this._minimapVigH === mh) {
      return this._minimapVigCanvas;
    }
    const c = document.createElement("canvas");
    c.width = mw;
    c.height = mh;
    const g = c.getContext("2d");
    const cx = mw * 0.5;
    const cy = mh * 0.5;
    const rOuter = Math.hypot(cx, cy);
    const rg = g.createRadialGradient(cx, cy, rOuter * 0.36, cx, cy, rOuter);
    rg.addColorStop(0, "rgba(0, 0, 0, 0)");
    rg.addColorStop(0.72, "rgba(4, 6, 11, 0.26)");
    rg.addColorStop(1, "rgba(2, 4, 8, 0.62)");
    g.fillStyle = rg;
    g.fillRect(0, 0, mw, mh);
    this._minimapVigCanvas = c;
    this._minimapVigW = mw;
    this._minimapVigH = mh;
    return c;
  }

  // --- Offscreen Gothic Diamond Compass Beacons (Clipped, Edge-Pinned & Deduplicated in Splitscreen!) ---
  _drawOffscreenBeacons(ctx, sim, ext, camX, camY, viewW, viewH, scale, vp = null, otherVp = null) {
    const vx = vp ? vp.vx : 0;
    const vy = vp ? vp.vy : 0;
    const W = vp ? vp.vw : this.width;
    const H = vp ? vp.vh : this.height;
    const ownerIdx = vp ? vp.ownerIdx : -1;
    const isCoop = Boolean(ext && ext.coop);
    const originHunter = (ownerIdx === 1 && ext?.p2) ? ext.p2 : sim.player;
    const padX = vp ? 32 : 44;
    const padY = vp ? 38 : 56;
    const cx = vx + W * 0.5;
    const cy = vy + H * 0.5;
    const targets = [];

    const visibleInOther = (wx, wy) => {
      if (!otherVp) return false;
      const ox = otherVp.vx + (wx - otherVp.camX) * otherVp.scale;
      const oy = otherVp.vy + (wy - otherVp.camY) * otherVp.scale;
      return ox >= otherVp.vx + 22 && ox <= otherVp.vx + otherVp.vw - 22 && oy >= otherVp.vy + 22 && oy <= otherVp.vy + otherVp.vh - 22;
    };

    if (isCoop && ext.p2) {
      if (ownerIdx === 0) {
        targets.push({ x: ext.p2.x, y: ext.p2.y, color: ext.p2.downed ? "#E03E4F" : "#5EEAD4", label: ext.p2.downed ? "REVIVE" : "P2", isBoss: Boolean(ext.p2.downed), priority: true });
      } else if (ownerIdx === 1) {
        targets.push({ x: sim.player.x, y: sim.player.y, color: sim.player.downed ? "#E03E4F" : "#F5C451", label: sim.player.downed ? "REVIVE" : "P1", isBoss: Boolean(sim.player.downed), priority: true });
      }
    }

    let hasActiveBoss = false;
    for (let i = 0; i < sim.enemies.length; i++) {
      const e = sim.enemies[i];
      if (e.boss || e.miniboss) {
        hasActiveBoss = true;
        targets.push({ x: e.x, y: e.y, color: e.boss ? "#E03E4F" : "#FF7A3D", label: "BOSS", isBoss: true, priority: true });
      } else if (e.isMimic) {
        targets.push({ x: e.x, y: e.y, color: "#F5C451", label: "MIMIC", isBoss: true, priority: true });
      } else if (e.isObelisk) {
        targets.push({ x: e.x, y: e.y, color: "#E03E4F", label: "OBELISK", isBoss: false, priority: true });
      }
    }

    if (ext) {
      if (ext.portal) {
        targets.push({ x: ext.portal.x, y: ext.portal.y, color: "#F5C451", label: "PORTAL", isBoss: true, priority: true });
      }
      for (let i = 0; i < ext.altars.length; i++) {
        const a = ext.altars[i];
        if (otherVp && visibleInOther(a.x, a.y)) continue;
        const meta = GOTHIC_ALTARS[a.type] || GOTHIC_ALTARS.blood;
        targets.push({ x: a.x, y: a.y, color: meta.color, label: "ALTAR", isBoss: false, priority: false });
      }
      for (let i = 0; i < ext.chests.length; i++) {
        const c = ext.chests[i];
        if (!c.opened && c.alwaysVisible) {
          if (otherVp && visibleInOther(c.x, c.y)) continue;
          targets.push({ x: c.x, y: c.y, color: c.tier === "mythic" ? "#F5C451" : "#5EEAD4", label: "CHEST", isBoss: false, priority: false });
        }
      }
    }

    ctx.save();
    // Strictly clip beacons to their own viewport half so spearheads NEVER poke across the split seam!
    ctx.beginPath();
    ctx.rect(vx, vy, W, H);
    ctx.clip();

    const placed = [];
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const sx = vx + (t.x - camX) * scale;
      const sy = vy + (t.y - camY) * scale;
      if (sx >= vx + 22 && sx <= vx + W - 22 && sy >= vy + 22 && sy <= vy + H - 22) continue;

      const ang = Math.atan2(sy - cy, sx - cx);
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const maxX = W * 0.5 - padX;
      const maxY = H * 0.5 - padY;
      const tx = dx !== 0 ? maxX / Math.abs(dx) : Infinity;
      const ty = dy !== 0 ? maxY / Math.abs(dy) : Infinity;
      const k = Math.min(tx, ty);
      let bx = cx + dx * k;
      let by = cy + dy * k;

      // Tight, exact HUD safe-zone nudges (NEVER creates a wide floating mid-screen wall!)
      const clockTopSafe = hasActiveBoss ? 124 : 84;
      if (by < clockTopSafe && Math.abs(bx - this.width * 0.5) < 138) by = clockTopSafe;
      if (bx < 268 && by < 126) by = 126;
      if (isCoop && bx > this.width - 268 && by < 126) by = 126;
      if (!isCoop && bx > this.width - 156 && by < 220) bx = Math.min(bx, this.width - 156);
      if (isCoop && bx > this.width - 122 && by > 130 && by < 252) bx = Math.min(bx, this.width - 122);
      if (isCoop && this.showMinimap && Math.abs(bx - this.width * 0.5) < 104 && by > this.height - 144) {
        by = this.height - 144;
      }
      if (!isCoop && this.showMinimap && bx > this.width - 204 && by > this.height - 152) {
        by = this.height - 152;
      }

      bx = Math.max(vx + 28, Math.min(vx + W - 28, bx));
      by = Math.max(vy + 32, Math.min(vy + H - 40, by));

      for (let p = 0; p < placed.length; p++) {
        const prev = placed[p];
        if (Math.hypot(bx - prev.x, by - prev.y) < 46) {
          if (Math.abs(bx - (vx + padX)) < 28 || Math.abs(bx - (vx + W - padX)) < 28) {
            by += (by >= prev.y ? 46 : -46);
            by = Math.max(vy + 46, Math.min(vy + H - 46, by));
          } else {
            bx += (bx >= prev.x ? 46 : -46);
            bx = Math.max(vx + 32, Math.min(vx + W - 32, bx));
          }
        }
      }
      placed.push({ x: bx, y: by });

      const distM = Math.max(1, Math.round(Math.hypot(t.x - originHunter.x, t.y - originHunter.y) / 32));
      const pulse = 0.78 + Math.sin(this.elapsedSec * 5.2 + i) * 0.2;
      const r = t.isBoss ? 14.5 : 12.5;

      ctx.save();
      ctx.translate(Math.round(bx), Math.round(by));
      ctx.globalAlpha = pulse;

      // Sharp forged spearhead pointer tip aimed outward toward the target
      ctx.save();
      ctx.rotate(ang);
      ctx.fillStyle = t.color;
      ctx.beginPath();
      ctx.moveTo(r + 10.5, 0);
      ctx.lineTo(r + 1.5, -5.2);
      ctx.lineTo(r + 4.2, 0);
      ctx.lineTo(r + 1.5, 5.2);
      ctx.closePath();
      ctx.fill();
      // Tiny bone-gold pinpoint spine inside the spearhead
      ctx.fillStyle = "#FFF5D6";
      ctx.beginPath();
      ctx.moveTo(r + 8.5, 0);
      ctx.lineTo(r + 4.4, -1.6);
      ctx.lineTo(r + 5.3, 0);
      ctx.lineTo(r + 4.4, 1.6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Rotated Gothic Diamond Compass Sigil (dark obsidian core + forged rim + inner hairline)
      ctx.fillStyle = "rgba(9, 13, 20, 0.92)";
      ctx.strokeStyle = t.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const ri = r - 3.2;
      ctx.strokeStyle = "rgba(242, 234, 216, 0.24)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(0, -ri);
      ctx.lineTo(ri, 0);
      ctx.lineTo(0, ri);
      ctx.lineTo(-ri, 0);
      ctx.closePath();
      ctx.stroke();

      // Distinct crisp center emblem per target kind
      if (t.label === "BOSS") {
        ctx.fillStyle = "#F5C451";
        ctx.beginPath();
        ctx.moveTo(-4.5, 3);
        ctx.lineTo(-3.5, -3);
        ctx.lineTo(-1, 0);
        ctx.lineTo(0, -4.5);
        ctx.lineTo(1, 0);
        ctx.lineTo(3.5, -3);
        ctx.lineTo(4.5, 3);
        ctx.closePath();
        ctx.fill();
      } else if (t.label === "CHEST") {
        ctx.fillStyle = t.color;
        ctx.fillRect(-4, -3, 8, 6);
        ctx.fillStyle = "#090C12";
        ctx.fillRect(-4, -0.5, 8, 1.2);
        ctx.fillStyle = "#FFF7D6";
        ctx.fillRect(-1.2, -1.5, 2.4, 3);
      } else if (t.label === "PORTAL") {
        ctx.strokeStyle = "#FFF5D6";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(0, -4.5);
        ctx.lineTo(4.5, 0);
        ctx.lineTo(0, 4.5);
        ctx.lineTo(-4.5, 0);
        ctx.closePath();
        ctx.stroke();
      } else if (t.label === "P1" || t.label === "P2" || t.label === "REVIVE") {
        ctx.fillStyle = t.label === "REVIVE" ? "#FFF5D6" : t.color;
        ctx.font = '700 8px "Inter", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(t.label === "REVIVE" ? "+" : t.label, 0, 0.5);
      } else {
        // Altar 4-point star
        ctx.fillStyle = t.color;
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(1.8, -1.8);
        ctx.lineTo(5, 0);
        ctx.lineTo(1.8, 1.8);
        ctx.lineTo(0, 5);
        ctx.lineTo(-1.8, 1.8);
        ctx.lineTo(-5, 0);
        ctx.lineTo(-1.8, -1.8);
        ctx.closePath();
        ctx.fill();
      }

      // Clean bone-white distance label tucked neatly below the diamond
      ctx.globalAlpha = 0.94;
      ctx.font = '700 9.5px "Inter", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#06080E";
      ctx.fillText(`${distM}m`, 1, r + 5);
      ctx.fillText(`${distM}m`, -1, r + 5);
      ctx.fillStyle = "#F3EBDD";
      ctx.fillText(`${distM}m`, 0, r + 4);
      ctx.restore();
    }
    ctx.restore();
  }

  // --- Gothic Cartographer Astrolabe Minimap (Bottom-Right in Solo, Bottom-Center straddling seam in Co-op!) ---
  _drawMinimap(ctx, sim, ext, camX, camY, viewW, viewH, splitVPs = null) {
    const compact = this.width < 680;
    const isCoop = Boolean(ext && ext.coop);
    const mw = compact ? 116 : 162;
    const mh = compact ? 80 : 112;
    const margin = compact ? 10 : 14;
    const mx = isCoop ? Math.round((this.width - mw) * 0.5) : (this.width - mw - (compact ? 10 : 18));
    const my = this.height - mh - (compact ? 112 : margin);
    const rx = mw / SIM_CONFIG.ARENA_WIDTH;
    const ry = mh / SIM_CONFIG.ARENA_HEIGHT;

    ctx.save();
    ctx.translate(mx, my);

    // Chamfered dark-obsidian octagonal slate
    const ch = compact ? 8 : 11;
    const drawOct = (inset = 0) => {
      const c = Math.max(3, ch - inset * 0.7);
      ctx.beginPath();
      ctx.moveTo(c + inset, inset);
      ctx.lineTo(mw - c - inset, inset);
      ctx.lineTo(mw - inset, c + inset);
      ctx.lineTo(mw - inset, mh - c - inset);
      ctx.lineTo(mw - c - inset, mh - inset);
      ctx.lineTo(c + inset, mh - inset);
      ctx.lineTo(inset, mh - c - inset);
      ctx.lineTo(inset, c + inset);
      ctx.closePath();
    };
    drawOct(0);
    ctx.fillStyle = "rgba(9, 13, 20, 0.88)";
    ctx.fill();

    ctx.save();
    drawOct(0);
    ctx.clip();

    // Subtle cartographer crosshair axes & cardinal midpoint ticks
    ctx.strokeStyle = "rgba(166, 144, 104, 0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mw * 0.5, 4); ctx.lineTo(mw * 0.5, mh - 4);
    ctx.moveTo(4, mh * 0.5); ctx.lineTo(mw - 4, mh * 0.5);
    ctx.stroke();

    // Procedural tactical walls geometry in muted slate-bone
    if (ext && ext.walls && ext.walls.length) {
      ctx.fillStyle = "rgba(154, 167, 184, 0.44)";
      for (let i = 0; i < ext.walls.length; i++) {
        const w = ext.walls[i];
        ctx.fillRect(w.x * rx, w.y * ry, Math.max(2, w.w * rx), Math.max(2, w.h * ry));
      }
    }

    // Faint camera viewport frame(s)
    if (splitVPs) {
      ctx.strokeStyle = "rgba(245, 196, 81, 0.34)";
      ctx.lineWidth = 1;
      ctx.strokeRect(splitVPs[0].camX * rx, splitVPs[0].camY * ry, Math.min(mw, splitVPs[0].viewW * rx), Math.min(mh, splitVPs[0].viewH * ry));
      ctx.strokeStyle = "rgba(94, 234, 212, 0.34)";
      ctx.strokeRect(splitVPs[1].camX * rx, splitVPs[1].camY * ry, Math.min(mw, splitVPs[1].viewW * rx), Math.min(mh, splitVPs[1].viewH * ry));
    } else {
      ctx.strokeStyle = "rgba(242, 234, 216, 0.24)";
      ctx.lineWidth = 1;
      ctx.strokeRect(camX * rx, camY * ry, Math.min(mw, viewW * rx), Math.min(mh, viewH * ry));
    }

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
      if (e.isMimic) {
        ctx.fillStyle = "#F5C451";
        ctx.beginPath();
        ctx.arc(e.x * rx, e.y * ry, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(224, 62, 79, 0.65)";
        continue;
      }
      if (e.isObelisk) {
        ctx.fillStyle = "#FF4D6D";
        ctx.fillRect(Math.round(e.x * rx) - 2.5, Math.round(e.y * ry) - 2.5, 5, 5);
        ctx.fillStyle = "rgba(224, 62, 79, 0.65)";
        continue;
      }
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

    // Pulsing Boss skull marker + 640px Dread Arena perimeter circle
    if (ext && ext.bossDreadRing) {
      const dr = ext.bossDreadRing;
      ctx.save();
      ctx.strokeStyle = "rgba(224, 62, 79, 0.78)";
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.ellipse(dr.x * rx, dr.y * ry, dr.radius * rx, dr.radius * ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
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

    // High-contrast outlined directional player chevrons (P1 Gold-Bone, P2 Spectral-Teal in Co-op)
    const px = sim.player.x * rx;
    const py = sim.player.y * ry;
    const pang = ext ? Math.atan2(ext.lastFacingY, ext.lastFacingX) : (this.playerFacingRight ? 0 : Math.PI);
    if (sim.player.downed) {
      ctx.strokeStyle = "#E03E4F";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(px, py, 4.8 + Math.sin(this.elapsedSec * 7) * 1.4, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(pang);
      ctx.fillStyle = (ext && ext.coop) ? "#F5D996" : "#F2EAD8";
      ctx.strokeStyle = "#06080E";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(5.8, 0);
      ctx.lineTo(-4.0, -4.0);
      ctx.lineTo(-1.8, 0);
      ctx.lineTo(-4.0, 4.0);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    }

    if (ext && ext.coop && ext.p2) {
      const p2x = ext.p2.x * rx;
      const p2y = ext.p2.y * ry;
      if (ext.p2.downed) {
        ctx.strokeStyle = "#5EEAD4";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(p2x, p2y, 4.8 + Math.sin(this.elapsedSec * 7) * 1.4, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const p2ang = ext.p2Ext ? Math.atan2(ext.p2Ext.lastFacingY, ext.p2Ext.lastFacingX) : (this.p2FacingRight ? 0 : Math.PI);
        ctx.save();
        ctx.translate(p2x, p2y);
        ctx.rotate(p2ang);
        ctx.fillStyle = "#5EEAD4";
        ctx.strokeStyle = "#06080E";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(5.8, 0);
        ctx.lineTo(-4.0, -4.0);
        ctx.lineTo(-1.8, 0);
        ctx.lineTo(-4.0, 4.0);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
        ctx.restore();
      }
    }

    // Subtle pre-baked inner radial vignette so the cartographer slate recesses naturally
    const vig = this._ensureMinimapVignette(mw, mh);
    ctx.drawImage(vig, 0, 0);

    // Faint cardinal midpoint cross-ticks (N/S/E/W)
    ctx.strokeStyle = "rgba(186, 162, 114, 0.52)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mw * 0.5, 0); ctx.lineTo(mw * 0.5, 5);
    ctx.moveTo(mw * 0.5, mh); ctx.lineTo(mw * 0.5, mh - 5);
    ctx.moveTo(0, mh * 0.5); ctx.lineTo(5, mh * 0.5);
    ctx.moveTo(mw, mh * 0.5); ctx.lineTo(mw - 5, mh * 0.5);
    ctx.stroke();

    ctx.restore(); // close chamfered clip

    // Subtle recessed inner hairline bevel
    drawOct(2.5);
    ctx.strokeStyle = "rgba(154, 167, 184, 0.14)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Crisp outer wrought-iron octagonal astrolabe rim
    drawOct(0);
    ctx.strokeStyle = "rgba(154, 136, 98, 0.54)";
    ctx.lineWidth = 1.15;
    ctx.stroke();

    // Ornate Tarnished Antique-Brass Spear-Point Corner Brackets on all 4 chamfered corners
    const bLen = compact ? 9 : 13;
    ctx.strokeStyle = "#A69068";
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    // Top-left chamfer bracket
    ctx.moveTo(0, ch + bLen); ctx.lineTo(0, ch); ctx.lineTo(ch, 0); ctx.lineTo(ch + bLen, 0);
    // Top-right chamfer bracket
    ctx.moveTo(mw - ch - bLen, 0); ctx.lineTo(mw - ch, 0); ctx.lineTo(mw, ch); ctx.lineTo(mw, ch + bLen);
    // Bottom-right chamfer bracket
    ctx.moveTo(mw, mh - ch - bLen); ctx.lineTo(mw, mh - ch); ctx.lineTo(mw - ch, mh); ctx.lineTo(mw - ch - bLen, mh);
    // Bottom-left chamfer bracket
    ctx.moveTo(ch + bLen, mh); ctx.lineTo(ch, mh); ctx.lineTo(0, mh - ch); ctx.lineTo(0, mh - ch - bLen);
    ctx.stroke();

    // Pinpoint antique-gold diamond corner rivets
    const rivets = [
      [ch * 0.5, ch * 0.5],
      [mw - ch * 0.5, ch * 0.5],
      [mw - ch * 0.5, mh - ch * 0.5],
      [ch * 0.5, mh - ch * 0.5],
    ];
    ctx.fillStyle = "#DFC58D";
    for (let i = 0; i < rivets.length; i++) {
      const [rxp, ryp] = rivets[i];
      ctx.beginPath();
      ctx.moveTo(rxp, ryp - 2.3);
      ctx.lineTo(rxp + 2.3, ryp);
      ctx.lineTo(rxp, ryp + 2.3);
      ctx.lineTo(rxp - 2.3, ryp);
      ctx.closePath();
      ctx.fill();
    }

    // Sharp North-Diamond Finial with crisp 'N' rune centered on top rim
    const nx = mw * 0.5;
    ctx.fillStyle = "#0B0F17";
    ctx.strokeStyle = "#C9AE7A";
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(nx, -8.5);
    ctx.lineTo(nx + 7.5, -1);
    ctx.lineTo(nx, 5.5);
    ctx.lineTo(nx - 7.5, -1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#F5D996";
    ctx.font = '700 7.5px "Cinzel", Georgia, serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("N", nx, -1);

    ctx.restore();
  }
}
