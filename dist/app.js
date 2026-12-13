// DUSKWARD AAA-Indie & Roguelike Expansion Frontend Orchestrator.
// Passes { extended: true } to ./sim.js (leaving extended: false 100% untouched for rea-games verify),
// orchestrates procedural cover walls, 16 weapons, 15 3-tier Relics, Mini-Bosses, Treasure Chests,
// Souls currency, The Hollow Market Shopkeeper, multi-stage Descent, Cutscenes, Codex, and Audio.

import {
  ALL_PASSIVE_BY_ID,
  ALL_WEAPON_BY_ID,
  createSim,
  SIM_CONFIG,
  STAGE_DEFS,
} from "./sim.js";
import {
  getUpgradePreview,
  PEDDLER_QUIPS,
  RELIC_BY_ID,
  RELIC_DEFS,
  STAGE_ORDER,
  STYLE_RANKS,
} from "./content.js";
import {
  drawPeddlerBanner,
  getSpriteAtlas,
  GOTHIC_ALTARS,
  GOTHIC_BOSS_META,
  GOTHIC_BOSSES,
  GOTHIC_DIFFICULTIES,
  GOTHIC_PASSIVES,
  GOTHIC_STAGES,
  GOTHIC_TROPHIES,
  GOTHIC_WEAPONS,
} from "./sprites.js";
import { GothicRenderer } from "./renderer.js";
import { GothicAudio } from "./audio.js";

const JOYSTICK_MAX_R = 44;
const JOYSTICK_DEADZONE = 0.14;
const ELITE_IDS = new Set(["golem", "bomber", "illusionist"]);
const RECORDS_STORAGE_KEY = "duskward_records_v1";
const TROPHIES_STORAGE_KEY = "duskward_trophies_v1";
const RELIC_CODEX_KEY = "duskward_relic_codex_v1";
const STYLE_RING_CIRCUM = 2 * Math.PI * 36;

// --- LocalStorage Meta Persistence ---
function loadJson(key, fallback) {
  try {
    const raw = window.localStorage?.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function saveJson(key, val) {
  try { window.localStorage?.setItem(key, JSON.stringify(val)); } catch {}
}

let stageRecords = loadJson(RECORDS_STORAGE_KEY, {});
let unlockedTrophies = new Set(loadJson(TROPHIES_STORAGE_KEY, []));
let discoveredRelics = new Set(loadJson(RELIC_CODEX_KEY, []));

// --- DOM References ---
const canvas = document.getElementById("gameCanvas");
const xpFillEl = document.getElementById("xpFill");
const levelPillEl = document.getElementById("levelPill");
const hudHeartIconEl = document.getElementById("hudHeartIcon");
const hudSkullIconEl = document.getElementById("hudSkullIcon");
const hpFillEl = document.getElementById("hpFill");
const hpTextEl = document.getElementById("hpText");
const frostWrapEl = document.getElementById("frostWrap");
const frostFillEl = document.getElementById("frostFill");
const weaponSlotsEl = document.getElementById("weaponSlots");
const passiveSlotsEl = document.getElementById("passiveSlots");
const relicSlotsEl = document.getElementById("relicSlots");
const buffRowEl = document.getElementById("buffRow");

const hudTimerEl = document.getElementById("hudTimer");
const hudWaveEl = document.getElementById("hudWave");
const hudKillsEl = document.getElementById("hudKills");
const soulReadoutEl = document.getElementById("soulReadout");
const hudSoulsEl = document.getElementById("hudSouls");

const bossHudEl = document.getElementById("bossHud");
const bossNameEl = document.getElementById("bossName");
const bossPhaseBadgeEl = document.getElementById("bossPhaseBadge");
const bossHpTextEl = document.getElementById("bossHpText");
const bossBarFillEl = document.getElementById("bossBarFill");

const btnPause = document.getElementById("btnPause");
const btnMusic = document.getElementById("btnMusic");
const btnMute = document.getElementById("btnMute");
const muteSvgOn = document.getElementById("muteSvgOn");
const muteSvgOff = document.getElementById("muteSvgOff");

// DMC Style Rank Crest DOM
const styleHudEl = document.getElementById("styleHud");
const styleRingFillEl = document.getElementById("styleRingFill");
const styleShockwaveEl = document.getElementById("styleShockwave");
const styleLetterEl = document.getElementById("styleLetter");
const styleNameEl = document.getElementById("styleName");
const styleBonusesEl = document.getElementById("styleBonuses");

const ribbonBannerEl = document.getElementById("ribbonBanner");
const ribbonTitleEl = document.getElementById("ribbonTitle");
const ribbonSubEl = document.getElementById("ribbonSub");

const trophyToastEl = document.getElementById("trophyToast");
const trophyToastIconEl = document.getElementById("trophyToastIcon");
const trophyToastNameEl = document.getElementById("trophyToastName");

const cinemaOverlayEl = document.getElementById("cinemaOverlay");
const cinemaTitleEl = document.getElementById("cinemaTitle");
const cinemaSubEl = document.getElementById("cinemaSub");
const deathBannerEl = document.getElementById("deathBanner");
const deathSubEl = document.getElementById("deathSub");

const startOverlay = document.getElementById("startOverlay");
const stageGridEl = document.getElementById("stageGrid");
const diffRowEl = document.getElementById("diffRow");
const diffHintEl = document.getElementById("diffHint");
const btnPlay = document.getElementById("btnPlay");
const btnTrophies = document.getElementById("btnTrophies");
const trophyCountBadgeEl = document.getElementById("trophyCountBadge");

const trophiesOverlay = document.getElementById("trophiesOverlay");
const trophiesSubEl = document.getElementById("trophiesSub");
const tabTrophies = document.getElementById("tabTrophies");
const tabRelics = document.getElementById("tabRelics");
const trophiesListEl = document.getElementById("trophiesList");
const relicCodexListEl = document.getElementById("relicCodexList");
const btnTrophiesClose = document.getElementById("btnTrophiesClose");

const levelUpOverlay = document.getElementById("levelUpOverlay");
const grimoireSubEl = document.getElementById("grimoireSub");
const grimoireGridEl = document.getElementById("grimoireGrid");
const grimoireRerollWrapEl = document.getElementById("grimoireRerollWrap");
const btnLevelReroll = document.getElementById("btnLevelReroll");
const rerollCountEl = document.getElementById("rerollCount");

// Casino / Roulette Chest Reveal Modal
const chestOverlay = document.getElementById("chestOverlay");
const casinoChestWrapEl = document.getElementById("casinoChestWrap");
const casinoChestImgEl = document.getElementById("casinoChestImg");
const casinoReelWrapEl = document.getElementById("casinoReelWrap");
const casinoReelLabelEl = document.getElementById("casinoReelLabel");
const casinoReelTrackEl = document.getElementById("casinoReelTrack");
const casinoSkipHintEl = document.getElementById("casinoSkipHint");
const chestCardEl = document.getElementById("chestCard");
const chestJackpotBannerEl = document.getElementById("chestJackpotBanner");
const chestRarityPillEl = document.getElementById("chestRarityPill");
const chestHeadingEl = document.getElementById("chestHeading");
const chestSoulsSubEl = document.getElementById("chestSoulsSub");
const chestIconFrameEl = document.getElementById("chestIconFrame");
const chestRelicIconEl = document.getElementById("chestRelicIcon");
const chestRelicNameEl = document.getElementById("chestRelicName");
const chestRelicHookEl = document.getElementById("chestRelicHook");
const chestRelicTagsEl = document.getElementById("chestRelicTags");
const chestRelicDescEl = document.getElementById("chestRelicDesc");
const chestJackpotDetailEl = document.getElementById("chestJackpotDetail");
const btnClaimChest = document.getElementById("btnClaimChest");

// Hollow Market Shopkeeper Modal
const shopOverlay = document.getElementById("shopOverlay");
const peddlerCanvas = document.getElementById("peddlerCanvas");
const peddlerQuipEl = document.getElementById("peddlerQuip");
const shopSoulsEl = document.getElementById("shopSouls");
const shopHpStatEl = document.getElementById("shopHpStat");
const shopRelicStatEl = document.getElementById("shopRelicStat");
const shopLoopBadgeEl = document.getElementById("shopLoopBadge");
const shopRelicGridEl = document.getElementById("shopRelicGrid");
const btnShopHeal = document.getElementById("btnShopHeal");
const shopHealPriceEl = document.getElementById("shopHealPrice");
const btnShopWhetstone = document.getElementById("btnShopWhetstone");
const shopWhetstoneDescEl = document.getElementById("shopWhetstoneDesc");
const shopWhetstonePriceEl = document.getElementById("shopWhetstonePrice");
const btnShopReroll = document.getElementById("btnShopReroll");
const shopRerollPriceEl = document.getElementById("shopRerollPrice");
const shopFeedbackEl = document.getElementById("shopFeedback");
const btnShopDescend = document.getElementById("btnShopDescend");
const btnShopRetire = document.getElementById("btnShopRetire");

const pauseOverlay = document.getElementById("pauseOverlay");
const pauseSubEl = document.getElementById("pauseSub");
const pauseTimeEl = document.getElementById("pauseTime");
const pauseLevelEl = document.getElementById("pauseLevel");
const pauseKillsEl = document.getElementById("pauseKills");
const pauseWeaponsEl = document.getElementById("pauseWeapons");
const pausePassivesEl = document.getElementById("pausePassives");
const pauseRelicsEl = document.getElementById("pauseRelics");
const btnResume = document.getElementById("btnResume");
const btnPauseRestart = document.getElementById("btnPauseRestart");
const btnPauseMenu = document.getElementById("btnPauseMenu");

const gameOverOverlay = document.getElementById("gameOverOverlay");
const gameOverHeadingEl = document.getElementById("gameOverHeading");
const gameOverSubEl = document.getElementById("gameOverSub");
const finalTimeEl = document.getElementById("finalTime");
const finalLevelEl = document.getElementById("finalLevel");
const finalKillsEl = document.getElementById("finalKills");
const finalStyleRankEl = document.getElementById("finalStyleRank");
const finalStyleScoreEl = document.getElementById("finalStyleScore");
const finalSoulsEl = document.getElementById("finalSouls");
const finalStageEl = document.getElementById("finalStage");
const finalRelicsSectionEl = document.getElementById("finalRelicsSection");
const finalRelicsEl = document.getElementById("finalRelics");
const bestTimeBadgeEl = document.getElementById("bestTimeBadge");
const bestKillsBadgeEl = document.getElementById("bestKillsBadge");
const damageChartEl = document.getElementById("damageChart");
const btnRetry = document.getElementById("btnRetry");
const btnGameOverMenu = document.getElementById("btnGameOverMenu");
const gothicTooltipEl = document.getElementById("gothicTooltip");

const touchJoystickEl = document.getElementById("touchJoystick");
const touchKnobEl = document.getElementById("touchKnob");
const btnTouchDash = document.getElementById("btnTouchDash");
const touchDashCdEl = document.getElementById("touchDashCd");

const atlas = getSpriteAtlas();
hudHeartIconEl.src = atlas.iconUrls.ui_heart;
hudSkullIconEl.src = atlas.iconUrls.ui_skull;

let selectedStage = "forest";
let selectedDifficulty = "normal";

const renderer = new GothicRenderer(canvas, selectedStage);
const audio = new GothicAudio();

let core = createSim({
  rng: Math.random,
  clock0: performance.now(),
  stage: selectedStage,
  difficulty: selectedDifficulty,
  extended: true,
  extRng: Math.random,
});

let mode = "title"; // "title" | "cutscene" | "active" | "paused" | "shop" | "dying"
let lastFrameMs = performance.now();
let prevSnap = null;
let prevEnemyMap = new Map();
let prevOrbMap = new Map();
let prevColdTicks = 0;
let prevWaveLabel = "";
let lastStyleRankIdx = 0;
let seenBossUids = new Set();
let seenBossIdsInRun = new Set();
let pendingPick = null;
let pendingDash = false;
let renderedChoicesKey = "";
let renderedLoadoutKey = "";
let renderedRelicKey = "";
let hitstopSec = 0;
let shopPurchasesInRun = 0;
let shopElapsedSec = 0;

let ribbonTimer = 0;
let xpPulseTimer = 0;
let soulPulseTimer = 0;
const trophyQueue = [];
let trophyToastTimer = 0;
let cutscene = null;
let chestCinematic = null;
let deathCinematic = null;

const pressed = new Set();

function getKeyboardString() {
  let keys = "";
  if (pressed.has("arrowup") || pressed.has("w")) keys += "u";
  if (pressed.has("arrowdown") || pressed.has("s")) keys += "d";
  if (pressed.has("arrowleft") || pressed.has("a")) keys += "l";
  if (pressed.has("arrowright") || pressed.has("d")) keys += "r";
  return keys;
}

const touchJoy = { active: false, pointerId: null, cx: 0, cy: 0, vx: 0, vy: 0 };

function resetTouchJoystick() {
  touchJoy.active = false;
  touchJoy.pointerId = null;
  touchJoy.vx = 0;
  touchJoy.vy = 0;
  touchJoystickEl.classList.remove("active");
  touchKnobEl.style.transform = "translate(0px, 0px)";
}

function updateTouchJoystick(clientX, clientY) {
  const dx = clientX - touchJoy.cx;
  const dy = clientY - touchJoy.cy;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, JOYSTICK_MAX_R);
  const nx = dist > 0 ? (dx / dist) * clamped : 0;
  const ny = dist > 0 ? (dy / dist) * clamped : 0;
  touchKnobEl.style.transform = `translate(${nx.toFixed(1)}px, ${ny.toFixed(1)}px)`;
  const mag = clamped / JOYSTICK_MAX_R;
  if (mag < JOYSTICK_DEADZONE) {
    touchJoy.vx = 0;
    touchJoy.vy = 0;
    return;
  }
  const scaled = (mag - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE);
  touchJoy.vx = (dx / dist) * scaled;
  touchJoy.vy = (dy / dist) * scaled;
}

function setMode(nextMode) {
  mode = nextMode;
  document.body.dataset.mode = nextMode;
}

function syncAudioButtons() {
  const muted = audio.isMuted();
  const musicMuted = audio.isMusicMuted();
  btnMute.classList.toggle("muted", muted);
  btnMute.setAttribute("aria-pressed", String(muted));
  muteSvgOn.style.display = muted ? "none" : "block";
  muteSvgOff.style.display = muted ? "block" : "none";
  btnMusic.classList.toggle("muted", muted || musicMuted);
  btnMusic.setAttribute("aria-pressed", String(musicMuted));
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function showRibbon(title, sub, color = "#F5C451", duration = 2.6) {
  ribbonTitleEl.textContent = title;
  ribbonSubEl.textContent = sub;
  ribbonBannerEl.style.setProperty("--ribbon-color", color);
  ribbonBannerEl.classList.add("visible");
  ribbonTimer = duration;
}

function unlockTrophy(id) {
  if (unlockedTrophies.has(id)) return;
  const meta = GOTHIC_TROPHIES.find((t) => t.id === id);
  if (!meta) return;
  unlockedTrophies.add(id);
  saveJson(TROPHIES_STORAGE_KEY, [...unlockedTrophies]);
  trophyQueue.push(meta);
  audio.playTrophyUnlock();
  syncTrophyBadge();
}

function discoverRelic(id) {
  if (!id || discoveredRelics.has(id)) return;
  discoveredRelics.add(id);
  saveJson(RELIC_CODEX_KEY, [...discoveredRelics]);
}

function syncTrophyBadge() {
  trophyCountBadgeEl.textContent = `${unlockedTrophies.size} / ${GOTHIC_TROPHIES.length}`;
}

function renderCodexModal(tab = "trophies") {
  tabTrophies.classList.toggle("active", tab === "trophies");
  tabRelics.classList.toggle("active", tab === "relics");
  trophiesListEl.style.display = tab === "trophies" ? "grid" : "none";
  relicCodexListEl.style.display = tab === "relics" ? "grid" : "none";
  trophiesSubEl.textContent = tab === "trophies"
    ? `${unlockedTrophies.size} / ${GOTHIC_TROPHIES.length} Trophies Unlocked`
    : `${discoveredRelics.size} / ${RELIC_DEFS.length} Relics Discovered`;

  trophiesListEl.innerHTML = "";
  for (const t of GOTHIC_TROPHIES) {
    const unlocked = unlockedTrophies.has(t.id);
    const el = document.createElement("div");
    el.className = unlocked ? "trophy-card unlocked" : "trophy-card";
    el.innerHTML = `
      <img class="px-icon" src="${atlas.iconUrls[t.icon] || atlas.iconUrls.ui_skull}" alt="" />
      <div>
        <div class="trophy-card-name">${t.name}</div>
        <div class="trophy-card-desc">${t.desc}</div>
      </div>
    `;
    trophiesListEl.appendChild(el);
  }

  relicCodexListEl.innerHTML = "";
  for (const r of RELIC_DEFS) {
    const found = discoveredRelics.has(r.id);
    const isMythicHidden = r.rarity === "mythic" && !found;
    const el = document.createElement("div");
    el.className = found
      ? `trophy-card unlocked ${r.rarity === "mythic" ? "rarity-mythic" : ""}`
      : `trophy-card ${isMythicHidden ? "silhouette" : ""}`;
    const name = isMythicHidden ? "??? [Boss Mythic]" : r.name;
    const desc = isMythicHidden ? `Slay ${r.bossSource} to claim this exclusive Mythic Relic.` : r.desc;
    el.innerHTML = `
      <img class="px-icon" src="${atlas.iconUrls[r.id] || atlas.iconUrls.ui_chest}" alt="" />
      <div>
        <div class="trophy-card-name">${name}</div>
        <div class="trophy-card-desc">${desc}</div>
      </div>
    `;
    relicCodexListEl.appendChild(el);
  }
}

function openTrophiesModal() {
  renderCodexModal("trophies");
  trophiesOverlay.classList.add("visible");
}

function buildTitleSelectors() {
  stageGridEl.innerHTML = "";
  for (const st of Object.values(GOTHIC_STAGES)) {
    const rec = stageRecords[st.id];
    const card = document.createElement("button");
    card.type = "button";
    card.className = st.id === selectedStage ? "stage-card active" : "stage-card";
    card.dataset.stage = st.id;
    const swatchCol = st.id === "crypt" ? "#E03E4F" : st.id === "tundra" ? "#9AE6FF" : "#5EEAD4";
    const recordHtml = rec && (rec.bestTime > 0 || rec.bestKills > 0)
      ? `<div class="stage-record"><span>BEST ${formatTime(rec.bestTime || 0)}</span><span>${rec.bestKills || 0} KILLS</span></div>`
      : "";
    card.innerHTML = `
      <div class="stage-card-head">
        <span class="stage-name">${st.name}</span>
        <span class="stage-swatch" style="background:${swatchCol}"></span>
      </div>
      <div class="stage-desc">${st.tagline}</div>
      <div class="pill-row">${st.pills.map((p) => `<span class="stat-pill">${p}</span>`).join("")}</div>
      ${recordHtml}
    `;
    card.addEventListener("click", () => {
      audio.unlock();
      selectedStage = st.id;
      renderer.setStageTheme(selectedStage);
      syncTitleSelectors();
    });
    stageGridEl.appendChild(card);
  }

  diffRowEl.innerHTML = "";
  for (const df of Object.values(GOTHIC_DIFFICULTIES)) {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = df.id === selectedDifficulty ? "diff-pill active" : "diff-pill";
    pill.dataset.diff = df.id;
    pill.textContent = df.name;
    pill.addEventListener("click", () => {
      audio.unlock();
      selectedDifficulty = df.id;
      syncTitleSelectors();
    });
    diffRowEl.appendChild(pill);
  }
  syncTrophyBadge();
}

function syncTitleSelectors() {
  stageGridEl.querySelectorAll(".stage-card").forEach((el) => {
    el.classList.toggle("active", el.dataset.stage === selectedStage);
  });
  diffRowEl.querySelectorAll(".diff-pill").forEach((el) => {
    el.classList.toggle("active", el.dataset.diff === selectedDifficulty);
  });
  const df = GOTHIC_DIFFICULTIES[selectedDifficulty] || GOTHIC_DIFFICULTIES.normal;
  diffHintEl.textContent = df.summary;
}

function snapshotEnemyMap(sim) {
  const m = new Map();
  for (let i = 0; i < sim.enemies.length; i++) {
    const e = sim.enemies[i];
    m.set(e.uid, { hp: e.hp, shieldHp: e.shieldHp, x: e.x, y: e.y, id: e.id, boss: e.boss, miniboss: e.miniboss });
  }
  return m;
}

function snapshotOrbMap(sim) {
  const m = new Map();
  for (let i = 0; i < sim.expOrbs.length; i++) {
    const o = sim.expOrbs[i];
    m.set(o.uid, { x: o.x, y: o.y });
  }
  return m;
}

// --- Cutscenes ---
function startWorldEntryCutscene(stageId, descentLevel = 0) {
  const st = GOTHIC_STAGES[stageId] || GOTHIC_STAGES.forest;
  const loopNote = descentLevel >= 3 ? ` · ENDLESS LOOP ${Math.floor(descentLevel / 3) + 1}` : descentLevel > 0 ? ` · DESCENT ${descentLevel + 1}` : "";
  cutscene = {
    kind: "entry",
    t: 0,
    duration: 2.5,
    ignited: false,
    titleShown: false,
  };
  cinemaTitleEl.classList.remove("boss");
  cinemaTitleEl.textContent = `${st.chapter}${loopNote}`;
  cinemaSubEl.textContent = st.subtitle;
  cinemaOverlayEl.classList.remove("visible");
  setMode("cutscene");
}

function startBossCutscene(bossEnemy) {
  const meta = GOTHIC_BOSS_META[bossEnemy.id] || {
    title: (GOTHIC_BOSSES[bossEnemy.id] || "BOSS").toUpperCase(),
    subtitle: "Harbinger of the Night",
    color: "#E03E4F",
  };
  cutscene = {
    kind: "boss",
    t: 0,
    duration: 2.15,
    fromX: core.sim.player.x,
    fromY: core.sim.player.y,
    bossX: bossEnemy.x,
    bossY: bossEnemy.y,
    color: meta.color,
    titleShown: false,
  };
  cinemaTitleEl.classList.add("boss");
  cinemaTitleEl.textContent = meta.title;
  cinemaSubEl.textContent = meta.subtitle;
  cinemaOverlayEl.classList.remove("visible");
  pressed.clear();
  resetTouchJoystick();
  setMode("cutscene");
  audio.playBossSpawn();
}

function finishCutscene() {
  if (!cutscene) return;
  if (cutscene.kind === "entry" && !cutscene.ignited) audio.playLanternIgnite();
  cutscene = null;
  cinemaOverlayEl.classList.remove("visible");
  setMode("active");
  lastFrameMs = performance.now();
  updateHud(core.snapshot());
}

function easeOutCubic(x) { return 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3); }
function easeInOutQuad(x) {
  const t = Math.max(0, Math.min(1, x));
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function stepCutscene(dt) {
  if (!cutscene) return null;
  cutscene.t += dt;
  const t = cutscene.t;

  if (cutscene.kind === "entry") {
    if (!cutscene.ignited && t >= 0.35) {
      cutscene.ignited = true;
      audio.playLanternIgnite();
    }
    if (!cutscene.titleShown && t >= 0.78) {
      cutscene.titleShown = true;
      cinemaOverlayEl.classList.add("visible");
    }
    if (t >= 2.05) cinemaOverlayEl.classList.remove("visible");
    if (t >= cutscene.duration) { finishCutscene(); return null; }
    const lanternFactor = t < 0.35 ? 0 : easeOutCubic((t - 0.35) / 0.7);
    const letterbox = t < 0.25 ? t / 0.25 : t > 2.0 ? 1 - (t - 2.0) / 0.5 : 1;
    const zoom = t > 1.85 ? 1.28 - 0.28 * easeOutCubic((t - 1.85) / 0.65) : 1.28;
    return { cameraFocus: { x: core.sim.player.x, y: core.sim.player.y }, zoom, lanternFactor, letterbox, bossSummon: null };
  }

  if (!cutscene.titleShown && t >= 0.55) {
    cutscene.titleShown = true;
    cinemaOverlayEl.classList.add("visible");
  }
  if (t >= 1.75) cinemaOverlayEl.classList.remove("visible");
  if (t >= cutscene.duration) { finishCutscene(); return null; }

  let pan = 1;
  if (t < 0.55) pan = easeInOutQuad(t / 0.55);
  else if (t > 1.55) pan = 1 - easeInOutQuad((t - 1.55) / 0.6);
  const cx = cutscene.fromX + (cutscene.bossX - cutscene.fromX) * pan;
  const cy = cutscene.fromY + (cutscene.bossY - cutscene.fromY) * pan;
  const letterbox = t < 0.22 ? t / 0.22 : t > 1.78 ? 1 - (t - 1.78) / 0.37 : 1;
  const zoom = 1 + 0.16 * pan;
  return {
    cameraFocus: { x: cx, y: cy },
    zoom,
    lanternFactor: 1,
    letterbox,
    bossSummon: { x: cutscene.bossX, y: cutscene.bossY, progress: Math.min(1, t / 1.4), color: cutscene.color },
  };
}

// --- Shared Viewport-Clamped Gothic Hover Tooltip ---
function showTooltip(targetEl, { name, tag = "", stats = "", desc = "" }) {
  gothicTooltipEl.innerHTML = `
    <div class="tt-head">
      <span class="tt-name">${name}</span>
      ${tag ? `<span class="tt-tag">${tag}</span>` : ""}
    </div>
    ${stats ? `<div class="tt-stats">${stats}</div>` : ""}
    <div class="tt-desc">${desc}</div>
  `;
  gothicTooltipEl.classList.add("visible");
  gothicTooltipEl.setAttribute("aria-hidden", "false");
  const rect = targetEl.getBoundingClientRect();
  const ttW = gothicTooltipEl.offsetWidth || 240;
  const ttH = gothicTooltipEl.offsetHeight || 80;
  let left = rect.right + 10;
  if (left + ttW > window.innerWidth - 12) left = rect.left - ttW - 10;
  if (left < 12) left = Math.max(12, Math.min(window.innerWidth - ttW - 12, rect.left));
  let top = rect.top;
  if (top + ttH > window.innerHeight - 12) top = window.innerHeight - ttH - 12;
  if (top < 12) top = 12;
  gothicTooltipEl.style.left = `${Math.round(left)}px`;
  gothicTooltipEl.style.top = `${Math.round(top)}px`;
}

function hideTooltip() {
  gothicTooltipEl.classList.remove("visible");
  gothicTooltipEl.setAttribute("aria-hidden", "true");
}

function bindTooltip(el, getData) {
  el.addEventListener("mouseenter", () => showTooltip(el, getData()));
  el.addEventListener("mouseleave", hideTooltip);
  el.addEventListener("focus", () => showTooltip(el, getData()));
  el.addEventListener("blur", hideTooltip);
}

function triggerDenyShake(el, msg = "") {
  audio.playErrorBuzz();
  el.classList.remove("shake-deny");
  void el.offsetWidth;
  el.classList.add("shake-deny");
  if (msg) shopFeedbackEl.textContent = msg;
}

// --- High-Octane Casino / Roulette Chest Reveal Cinematic (~3.4s, skippable after 0.6s) ---
function openChestModal(pc) {
  hideTooltip();
  const relic = pc.relic;
  const rarity = relic ? relic.rarity : "common";
  const tier = pc.tier || "standard";
  const chestSet = atlas.chestUrls[tier] || atlas.chestUrls.standard;

  // Build 22-slot horizontal roulette strip with winner cleanly placed at slot 18!
  const nonMythic = RELIC_DEFS.filter((r) => r.rarity !== "mythic");
  const reelPool = rarity === "mythic" ? RELIC_DEFS : nonMythic;
  const slots = [];
  const winIdx = 18;
  for (let i = 0; i < 23; i++) {
    if (i === winIdx && relic) {
      slots.push({ id: relic.id, name: relic.name, rarity: relic.rarity, isWinner: true });
    } else {
      const pick = reelPool[Math.floor(Math.random() * reelPool.length)];
      slots.push({ id: pick.id, name: pick.name, rarity: pick.rarity, isWinner: false });
    }
  }

  casinoReelTrackEl.innerHTML = slots.map((s) => `
    <div class="reel-slot ${s.rarity} ${s.isWinner ? "winner-slot" : ""}">
      <img class="px-icon" src="${atlas.iconUrls[s.id] || atlas.iconUrls.ui_chest}" alt="" />
      <span>${s.name}</span>
    </div>
  `).join("");
  casinoReelTrackEl.style.transform = "translateX(0px)";

  // Populate Prize Showcase Card (revealed at Stage 4 or on skip)
  chestCardEl.className = `gothic-modal chest-modal ${rarity}`;
  chestJackpotBannerEl.classList.toggle("visible", Boolean(pc.jackpot));
  chestRarityPillEl.className = `rarity-pill ${rarity}`;
  chestRarityPillEl.textContent = relic
    ? (rarity === "mythic" ? "✦ BOSS MYTHIC RELIC ✦" : rarity === "rare" ? "★ RARE RELIC ★" : "COMMON RELIC")
    : "SOUL TREASURY";
  chestHeadingEl.textContent = relic
    ? (rarity === "mythic" ? "SOVEREIGN'S SPOIL" : pc.jackpot ? "DOUBLE BLESSING!" : "RELIC UNSEALED")
    : "SOUL CACHE";
  chestSoulsSubEl.textContent = `+${pc.soulsGained} ✦ Souls`;
  chestIconFrameEl.className = `chest-icon-frame ${rarity}`;
  chestRelicIconEl.src = relic ? (atlas.iconUrls[relic.id] || atlas.iconUrls.ui_chest) : atlas.iconUrls.ui_soul;
  chestRelicNameEl.textContent = relic ? relic.name : "Relic Satchel Full";
  chestRelicHookEl.textContent = relic ? (relic.shortHook || relic.desc) : "All 8 Relic slots filled";
  chestRelicTagsEl.innerHTML = relic && relic.tags
    ? relic.tags.map((t) => `<span class="diff-chip ${rarity === "mythic" ? "gold" : rarity === "rare" ? "pos" : ""}">${t}</span>`).join("")
    : "";
  chestRelicDescEl.textContent = relic ? relic.desc : "Your 8 Relic slots are full—claim the bonus Souls instead.";
  if (pc.jackpot && pc.jackpotWeapon) {
    const wName = GOTHIC_WEAPONS[pc.jackpotWeapon.id]?.name || pc.jackpotWeapon.id;
    chestJackpotDetailEl.textContent = `BONUS UPGRADE: ${wName} LV. ${pc.jackpotWeapon.fromLevel} → ${pc.jackpotWeapon.toLevel}!`;
    chestJackpotDetailEl.classList.add("visible");
  } else if (pc.jackpot) {
    chestJackpotDetailEl.textContent = "BONUS JACKPOT SOUL FOUNTAIN!";
    chestJackpotDetailEl.classList.add("visible");
  } else {
    chestJackpotDetailEl.classList.remove("visible");
  }

  // Stage 1 setup: closed shaking chest
  casinoChestImgEl.src = chestSet.closed;
  casinoChestWrapEl.style.display = "flex";
  casinoChestWrapEl.className = "casino-chest-wrap shaking";
  casinoReelWrapEl.classList.remove("visible");
  casinoSkipHintEl.style.display = "block";

  // Build spinning golden coin fountain trajectories toward #soulReadout
  const soulRect = soulReadoutEl.getBoundingClientRect();
  const tx = soulRect.width > 0 ? soulRect.left + soulRect.width * 0.5 : window.innerWidth * 0.56;
  const ty = soulRect.height > 0 ? soulRect.top + soulRect.height * 0.5 : 44;
  const sx = window.innerWidth * 0.5;
  const sy = window.innerHeight * 0.44;
  const coinCount = pc.jackpot ? 18 : 12;
  const coins = [];
  for (let i = 0; i < coinCount; i++) {
    coins.push({
      sx, sy,
      cx: sx + (Math.random() - 0.5) * 380,
      cy: sy - 90 - Math.random() * 140,
      tx, ty,
      delay: 0.78 + i * 0.065,
      dur: 0.56,
      progress: -1,
      arrived: false,
    });
  }

  chestCinematic = {
    pc,
    tier,
    rarity,
    jackpot: Boolean(pc.jackpot),
    elapsed: 0,
    stage: 1, // 1: Shake -> 2: Boom & Coins -> 3: Roulette -> 4: Revealed
    lastTickStep: -1,
    lastReelSlot: -1,
    winIdx,
    coins,
    displayedSouls: pc.prevSouls ?? Math.max(0, (core.sim.ext?.souls || 0) - pc.soulsGained),
    targetSouls: core.sim.ext?.souls || 0,
    revealed: false,
  };

  pressed.clear();
  resetTouchJoystick();
  chestOverlay.classList.add("visible");
}

function revealChestCardNow() {
  if (!chestCinematic || chestCinematic.revealed) return;
  const cc = chestCinematic;
  cc.revealed = true;
  cc.stage = 4;
  cc.elapsed = Math.max(cc.elapsed, 2.7);
  const chestSet = atlas.chestUrls[cc.tier] || atlas.chestUrls.standard;
  casinoChestImgEl.src = chestSet.open;
  casinoChestWrapEl.style.display = "none";
  casinoReelWrapEl.classList.remove("visible");
  chestCardEl.classList.add("revealed");
  casinoSkipHintEl.style.display = "none";
  if (core.sim.ext) hudSoulsEl.textContent = String(core.sim.ext.souls);
  audio.playJackpot(cc.rarity, cc.jackpot);
}

function stepChestCinematic(dt) {
  if (!chestCinematic) return;
  const cc = chestCinematic;
  cc.elapsed += dt;
  const t = cc.elapsed;

  // Stage 1 (0.0s - 0.75s): Accelerating tremble + ratchet drumroll ticks
  if (t < 0.75) {
    const tickStep = Math.floor(t * (7 + t * 14));
    if (tickStep > cc.lastTickStep) {
      cc.lastTickStep = tickStep;
      audio.playCasinoTick(0.85 + t * 0.75);
    }
    return;
  }

  // Stage 2 (0.75s): LID EXPLOSION + God-rays + Coin fountain launch!
  if (cc.stage < 2) {
    cc.stage = 2;
    const chestSet = atlas.chestUrls[cc.tier] || atlas.chestUrls.standard;
    casinoChestImgEl.src = chestSet.open;
    casinoChestWrapEl.className = "casino-chest-wrap burst";
    audio.playChestBoom(cc.rarity);
  }

  // Animate flying golden coins & live HUD Soul counter tick-up!
  let arrivedCount = 0;
  for (let i = 0; i < cc.coins.length; i++) {
    const cn = cc.coins[i];
    if (t >= cn.delay) {
      cn.progress = Math.min(1, (t - cn.delay) / cn.dur);
      if (cn.progress >= 1 && !cn.arrived) {
        cn.arrived = true;
        audio.playCoinClink();
        soulReadoutEl.classList.add("pulse");
        soulPulseTimer = 0.14;
      }
      if (cn.arrived) arrivedCount++;
    }
  }
  if (!cc.revealed && cc.coins.length > 0) {
    const frac = arrivedCount / cc.coins.length;
    const liveVal = Math.round(cc.displayedSouls + (cc.targetSouls - cc.displayedSouls) * frac);
    hudSoulsEl.textContent = String(liveVal);
  }

  // Stage 3 (1.10s - 2.65s): High-octane Horizontal Gilded Relic Roulette Reel!
  if (t >= 1.08 && cc.stage < 3) {
    cc.stage = 3;
    if (cc.pc.relic) {
      casinoChestWrapEl.classList.add("compact");
      casinoReelWrapEl.classList.add("visible");
      casinoReelLabelEl.textContent = cc.rarity === "mythic"
        ? "✦ UNSEALING SOVEREIGN MYTHIC ✦"
        : cc.rarity === "rare"
        ? "★ RARE RELIQUARY ROLL ★"
        : "ROLLING RELIQUARY...";
    } else {
      revealChestCardNow();
      return;
    }
  }

  if (cc.stage === 3 && !cc.revealed) {
    const reelDur = 1.55;
    const u = Math.max(0, Math.min(1, (t - 1.08) / reelDur));
    // Smooth casino quartic ease-out deceleration (fast blur -> dramatic near-miss slow -> SLAM!)
    const eased = 1 - Math.pow(1 - u, 4);
    const slotW = 86; // 78px slot + 8px gap
    const winCenter = cc.winIdx * slotW + 39;
    const winW = casinoReelWrapEl.querySelector(".casino-reel-window")?.clientWidth || 540;
    const targetX = -(winCenter - winW * 0.5);
    const curX = targetX * eased;
    casinoReelTrackEl.style.transform = `translateX(${curX.toFixed(1)}px)`;

    const curSlot = Math.floor(Math.abs(curX) / slotW);
    if (curSlot !== cc.lastReelSlot) {
      cc.lastReelSlot = curSlot;
      audio.playCasinoTick(1.0 + u * 0.9);
    }

    if (u >= 1) {
      const winnerSlot = casinoReelTrackEl.querySelector(".winner-slot");
      if (winnerSlot) winnerSlot.classList.add("winner");
      if (t >= 2.82) revealChestCardNow();
    }
  }
}

function skipOrClaimChest() {
  if (!chestCinematic) return;
  if (!chestCinematic.revealed) {
    // Allow instant skip after 0.6s
    if (chestCinematic.elapsed >= 0.6) {
      revealChestCardNow();
    }
    return;
  }
  claimChest();
}

function claimChest() {
  if (!core.sim.ext?.pendingChest) return;
  const res = core.claimPendingChest();
  chestCinematic = null;
  chestOverlay.classList.remove("visible");
  chestCardEl.classList.remove("revealed");
  casinoReelWrapEl.classList.remove("visible");
  if (res?.granted) {
    discoverRelic(res.granted.id);
    if (res.granted.rarity === "mythic") unlockTrophy("mythic_bearer");
  }
  if (res?.jackpotWeapon) {
    const wName = GOTHIC_WEAPONS[res.jackpotWeapon.id]?.name || res.jackpotWeapon.id;
    showRibbon("DOUBLE BLESSING JACKPOT!", `${wName} upgraded to Lv. ${res.jackpotWeapon.toLevel}!`, "#F5C451", 3.0);
  }
  renderedRelicKey = "";
  renderedLoadoutKey = "";
  lastFrameMs = performance.now();
  updateHud(core.snapshot());
}

// --- The Hollow Market (End-of-Level Shopkeeper) ---
function openShopModal() {
  setMode("shop");
  pressed.clear();
  resetTouchJoystick();
  shopElapsedSec = 0;
  peddlerQuipEl.textContent = `"${PEDDLER_QUIPS[Math.floor(Math.random() * PEDDLER_QUIPS.length)]}"`;
  shopFeedbackEl.textContent = "";
  renderShopModal();
  shopOverlay.classList.add("visible");
}

function renderShopModal() {
  const sim = core.sim;
  const ext = sim.ext;
  if (!ext || !ext.shop) return;
  const shop = ext.shop;

  shopSoulsEl.textContent = String(ext.souls);
  shopHpStatEl.textContent = `HP ${Math.ceil(sim.player.hp)} / ${Math.ceil(sim.player.maxHp)}`;
  shopRelicStatEl.textContent = `RELICS ${ext.relics.length} / ${ext.maxRelics}`;

  const curIdx = STAGE_ORDER.indexOf(sim.stageId);
  const nextStageId = STAGE_ORDER[(curIdx + 1) % STAGE_ORDER.length];
  const nextStage = GOTHIC_STAGES[nextStageId] || GOTHIC_STAGES.crypt;
  const clearedTotal = ext.stagesCleared + 1;
  const isVictoryMilestone = clearedTotal === 3;
  shopLoopBadgeEl.textContent = isVictoryMilestone
    ? "DESCENT COMPLETE · ENTER ENDLESS"
    : `STAGE ${clearedTotal} CLEARED`;
  btnShopDescend.textContent = clearedTotal >= 3
    ? `ENDLESS DESCENT: ${nextStage.name.toUpperCase()}`
    : `DESCEND TO ${nextStage.name.toUpperCase()}`;

  // 3 Curated Relic Pedestals (strictly Common & Rare — never Boss Mythics!)
  shopRelicGridEl.innerHTML = "";
  shop.relics.forEach((slot, idx) => {
    const def = RELIC_BY_ID[slot.relicId];
    if (!def) return;
    const isFull = ext.relics.length >= ext.maxRelics;
    const unaffordable = !slot.sold && !isFull && ext.souls < slot.price;
    const card = document.createElement("button");
    card.type = "button";
    card.className = `shop-relic-card ${def.rarity} ${slot.sold ? "sold" : ""} ${unaffordable ? "unaffordable" : ""}`;
    card.disabled = slot.sold || isFull;
    card.innerHTML = `
      <span class="rarity-pill ${def.rarity}">${def.rarity}</span>
      <img class="px-icon" src="${atlas.iconUrls[def.id] || atlas.iconUrls.ui_chest}" alt="" />
      <div class="shop-relic-name">${def.name}</div>
      <div class="shop-relic-desc">${def.shortHook || def.desc}</div>
      <div class="card-drawer">
        <div class="card-drawer-inner">
          <div class="card-drawer-body">${def.desc}</div>
        </div>
      </div>
      <span class="shop-price-pill">${slot.sold ? "CLAIMED" : isFull ? "FULL" : `${slot.price} ✦`}</span>
    `;
    card.addEventListener("click", () => {
      const r = core.shopBuyRelic(idx);
      if (r.ok) {
        shopPurchasesInRun++;
        discoverRelic(r.relic.id);
        audio.playShopBuy();
        if (shopPurchasesInRun >= 3) unlockTrophy("hollow_patron");
        shopFeedbackEl.textContent = `Claimed ${r.relic.name}!`;
        renderedRelicKey = "";
        renderShopModal();
      } else if (r.reason === "souls") {
        triggerDenyShake(card, `Need ${slot.price - ext.souls} more ✦ Souls.`);
      }
    });
    shopRelicGridEl.appendChild(card);
  });

  // 3 Utility Services (unaffordable stays clickable to trigger rejection shake!)
  const fullHp = sim.player.hp >= sim.player.maxHp - 0.5;
  btnShopHeal.disabled = shop.healBought || fullHp;
  btnShopHeal.classList.toggle("unaffordable", !shop.healBought && !fullHp && ext.souls < shop.healPrice);
  shopHealPriceEl.textContent = shop.healBought ? "CLAIMED" : fullHp ? "FULL HP" : `${shop.healPrice} ✦`;

  const hasUpgradable = sim.player.weapons.some((w) => w.level < SIM_CONFIG.WEAPON_MAX_LEVEL);
  btnShopWhetstone.disabled = !hasUpgradable;
  btnShopWhetstone.classList.toggle("unaffordable", hasUpgradable && ext.souls < shop.whetstonePrice);
  shopWhetstonePriceEl.textContent = hasUpgradable ? `${shop.whetstonePrice} ✦` : "ALL MAXED";
  shopWhetstoneDescEl.textContent = shop.lastUpgradedWeapon
    ? `Last upgraded: ${GOTHIC_WEAPONS[shop.lastUpgradedWeapon.id]?.name || shop.lastUpgradedWeapon.id} (Lv. ${shop.lastUpgradedWeapon.level})`
    : "Upgrade 1 random weapon +1 Lv";

  btnShopReroll.disabled = false;
  btnShopReroll.classList.toggle("unaffordable", ext.souls < shop.rerollPrice);
  shopRerollPriceEl.textContent = `${shop.rerollPrice} ✦`;
}

function descendToNextStage() {
  const carry = core.exportCarryOver();
  shopOverlay.classList.remove("visible");
  const nextStage = carry.nextStage;
  renderer.setStageTheme(nextStage);
  const now = performance.now();

  core = createSim({
    rng: Math.random,
    clock0: now,
    stage: nextStage,
    difficulty: selectedDifficulty,
    extended: true,
    extRng: Math.random,
    carryOver: carry,
    descentLevel: carry.nextDescentLevel,
  });

  lastFrameMs = now;
  pendingPick = null;
  pendingDash = false;
  renderedChoicesKey = "";
  renderedLoadoutKey = "";
  renderedRelicKey = "";
  prevColdTicks = 0;
  prevWaveLabel = core.sim.currentWave.label;
  lastStyleRankIdx = 0;
  seenBossUids = new Set();
  seenBossIdsInRun = new Set();
  hitstopSec = 0;
  chestCinematic = null;
  deathCinematic = null;
  deathBannerEl.classList.remove("visible");
  styleHudEl.classList.remove("visible");
  hideTooltip();

  renderer.resetJuice(core.sim.player.x, core.sim.player.y);
  prevSnap = core.snapshot();
  prevEnemyMap = snapshotEnemyMap(core.sim);
  prevOrbMap = snapshotOrbMap(core.sim);

  startWorldEntryCutscene(nextStage, carry.nextDescentLevel);
}

function returnToTitle() {
  cutscene = null;
  chestCinematic = null;
  deathCinematic = null;
  cinemaOverlayEl.classList.remove("visible");
  deathBannerEl.classList.remove("visible");
  hideTooltip();
  setMode("title");
  pressed.clear();
  resetTouchJoystick();
  pauseOverlay.classList.remove("visible");
  levelUpOverlay.classList.remove("visible");
  chestOverlay.classList.remove("visible");
  chestCardEl.classList.remove("revealed");
  shopOverlay.classList.remove("visible");
  gameOverOverlay.classList.remove("visible");
  trophiesOverlay.classList.remove("visible");
  bossHudEl.classList.remove("visible");
  styleHudEl.classList.remove("visible");
  ribbonBannerEl.classList.remove("visible");
  startOverlay.classList.add("visible");
  renderer.setStageTheme(selectedStage);
  renderer.resetJuice(core.sim.player.x, core.sim.player.y);
  buildTitleSelectors();
  syncTitleSelectors();
}

function startRun({ skipIntro = false } = {}) {
  audio.unlock();
  renderer.setStageTheme(selectedStage);
  const now = performance.now();
  core = createSim({
    rng: Math.random,
    clock0: now,
    stage: selectedStage,
    difficulty: selectedDifficulty,
    extended: true,
    extRng: Math.random,
    descentLevel: 0,
  });

  lastFrameMs = now;
  pendingPick = null;
  pendingDash = false;
  renderedChoicesKey = "";
  renderedLoadoutKey = "";
  renderedRelicKey = "";
  prevColdTicks = 0;
  prevWaveLabel = core.sim.currentWave.label;
  lastStyleRankIdx = 0;
  seenBossUids = new Set();
  seenBossIdsInRun = new Set();
  hitstopSec = 0;
  shopPurchasesInRun = 0;
  ribbonTimer = 0;
  chestCinematic = null;
  deathCinematic = null;
  ribbonBannerEl.classList.remove("visible");
  styleHudEl.classList.remove("visible");
  deathBannerEl.classList.remove("visible");
  hideTooltip();

  renderer.resetJuice(core.sim.player.x, core.sim.player.y);
  resetTouchJoystick();

  prevSnap = core.snapshot();
  prevEnemyMap = snapshotEnemyMap(core.sim);
  prevOrbMap = snapshotOrbMap(core.sim);

  startOverlay.classList.remove("visible");
  trophiesOverlay.classList.remove("visible");
  pauseOverlay.classList.remove("visible");
  levelUpOverlay.classList.remove("visible");
  chestOverlay.classList.remove("visible");
  shopOverlay.classList.remove("visible");
  gameOverOverlay.classList.remove("visible");

  if (skipIntro) {
    setMode("active");
    updateHud(prevSnap);
  } else {
    startWorldEntryCutscene(selectedStage, 0);
  }
}

function renderBuildList(container, items, kind) {
  container.innerHTML = "";
  if (!items.length) {
    container.innerHTML = `<div class="build-empty">None acquired</div>`;
    return;
  }
  for (const item of items) {
    const el = document.createElement("div");
    if (kind === "relic") {
      const def = RELIC_BY_ID[item];
      if (!def) continue;
      el.className = `build-item rarity-${def.rarity}`;
      el.title = def.desc;
      el.innerHTML = `
        <img class="px-icon" src="${atlas.iconUrls[def.id] || atlas.iconUrls.ui_chest}" alt="" />
        <div class="build-item-info">
          <span class="build-item-name">${def.name}</span>
          <span class="build-item-lv">${def.rarity.toUpperCase()}</span>
        </div>
      `;
      bindTooltip(el, () => ({ name: def.name, tag: def.rarity.toUpperCase(), stats: (def.tags || []).join(" · "), desc: def.desc }));
    } else {
      const isWeapon = kind === "weapon";
      const meta = isWeapon ? GOTHIC_WEAPONS[item.id] : GOTHIC_PASSIVES[item.id];
      const evolved = isWeapon && Boolean(ALL_WEAPON_BY_ID[item.id]?.evolveLevel && item.level >= ALL_WEAPON_BY_ID[item.id].evolveLevel);
      const maxStack = isWeapon ? 5 : (ALL_PASSIVE_BY_ID[item.id]?.maxStack || 5);
      el.className = evolved ? "build-item evolved" : "build-item";
      const lvText = isWeapon
        ? evolved ? `EVOLVED · ${meta?.evolveName || "MAX"}` : `LV. ${item.level} / 5`
        : `LV. ${item.count} / ${maxStack}`;
      el.innerHTML = `
        <img class="px-icon" src="${atlas.iconUrls[item.id] || ""}" alt="" />
        <div class="build-item-info">
          <span class="build-item-name">${meta ? meta.name : item.id}</span>
          <span class="build-item-lv">${lvText}</span>
        </div>
      `;
      bindTooltip(el, () => {
        if (isWeapon) {
          const wObj = core.sim.player.weapons.find((w) => w.id === item.id);
          const stats = wObj
            ? `DMG ${Math.round(core.getWeaponDamage(wObj))} · CD ${core.getWeaponCooldown(wObj).toFixed(2)}s · RNG ${Math.round(core.getWeaponRange(wObj))}`
            : "";
          return { name: evolved && meta?.evolveName ? meta.evolveName : (meta?.name || item.id), tag: `LV. ${item.level}`, stats, desc: meta?.desc || "" };
        }
        return { name: meta?.name || item.id, tag: `LV. ${item.count}/${maxStack}`, stats: "CHARM", desc: meta?.desc || "" };
      });
    }
    container.appendChild(el);
  }
}

function renderDamageBreakdown(sim) {
  damageChartEl.innerHTML = "";
  const dmgMap = sim.ext?.damageByWeapon || {};
  const rows = sim.player.weapons.map((w) => ({
    id: w.id,
    level: w.level,
    evolved: Boolean(ALL_WEAPON_BY_ID[w.id]?.evolveLevel && w.level >= ALL_WEAPON_BY_ID[w.id].evolveLevel),
    dmg: Math.round(dmgMap[w.id] || 0),
  }));
  rows.sort((a, b) => b.dmg - a.dmg);
  const totalDmg = Math.max(1, rows.reduce((acc, r) => acc + r.dmg, 0));
  const maxDmg = Math.max(1, rows[0]?.dmg || 1);

  for (const r of rows) {
    const meta = GOTHIC_WEAPONS[r.id];
    const pct = Math.round((r.dmg / totalDmg) * 100);
    const barW = Math.max(2, Math.round((r.dmg / maxDmg) * 100));
    const el = document.createElement("div");
    el.className = r.evolved ? "dmg-row evolved" : "dmg-row";
    el.innerHTML = `
      <img class="px-icon" src="${atlas.iconUrls[r.id] || ""}" alt="" />
      <div class="dmg-mid">
        <div class="dmg-head">
          <span class="dmg-name">${r.evolved && meta?.evolveName ? meta.evolveName : (meta?.name || r.id)}</span>
          <span class="dmg-lv">${r.evolved ? "★ EVOLVED" : `LV. ${r.level}`}</span>
        </div>
        <div class="dmg-bar-track"><div class="dmg-bar-fill" style="width:${barW}%"></div></div>
      </div>
      <div class="dmg-nums">${r.dmg.toLocaleString()}<span class="dmg-pct">${pct}%</span></div>
    `;
    damageChartEl.appendChild(el);
  }
}

// --- Cinematic Death Sequence (~2.1s, skippable after 0.3s) ---
function startDeathSequence() {
  hideTooltip();
  pressed.clear();
  resetTouchJoystick();
  setMode("dying");
  hpFillEl.style.width = "0%";
  hpTextEl.textContent = `0 / ${Math.ceil(core.sim.player.maxHp)}`;
  renderer.onDeathShatter(core.sim.player.x, core.sim.player.y);
  audio.playDeathFuneral();
  deathSubEl.textContent = core.sim.stageId === "tundra"
    ? "Claimed by the eternal rime"
    : core.sim.stageId === "crypt"
    ? "The restless choir claims another"
    : "The lantern shatters into ash";
  deathBannerEl.classList.remove("visible");
  deathCinematic = { elapsed: 0, duration: 2.1, bannerShown: false };
}

function finishDeathSequence() {
  if (!deathCinematic) return;
  deathCinematic = null;
  deathBannerEl.classList.remove("visible");
  setMode("active");
  showEndRunModal({ retired: false });
}

function stepDeathSequence(dt) {
  if (!deathCinematic) return null;
  deathCinematic.elapsed += dt;
  const t = deathCinematic.elapsed;
  if (!deathCinematic.bannerShown && t >= 0.52) {
    deathCinematic.bannerShown = true;
    deathBannerEl.classList.add("visible");
  }
  if (t >= deathCinematic.duration) {
    finishDeathSequence();
    return null;
  }
  const lanternFactor = t < 0.14 ? 1 : Math.max(0, 1 - (t - 0.14) / 1.15);
  const zoom = 1 + Math.min(0.16, t * 0.08);
  return {
    cameraFocus: { x: core.sim.player.x, y: core.sim.player.y },
    zoom,
    lanternFactor,
    letterbox: Math.min(1, t / 0.45),
    deathCinematic,
  };
}

function animateCounter(el, target, formatFn, durationMs = 520) {
  const start = performance.now();
  const tick = (now) => {
    const p = Math.min(1, (now - start) / durationMs);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = formatFn(target * eased);
    if (p < 1) requestAnimationFrame(tick);
    else el.textContent = formatFn(target);
  };
  requestAnimationFrame(tick);
}

function showEndRunModal({ retired = false } = {}) {
  hideTooltip();
  const sim = core.sim;
  const ext = sim.ext;
  const st = GOTHIC_STAGES[sim.stageId] || GOTHIC_STAGES.forest;
  const df = GOTHIC_DIFFICULTIES[sim.difficultyId] || GOTHIC_DIFFICULTIES.normal;
  const totalSec = ext ? ext.totalRunTime : sim.gameTime;
  const stagesReached = (ext ? ext.descentLevel : 0) + 1;
  const clearedAll = (ext ? ext.stagesCleared : 0) + (retired ? 1 : 0) >= 3;
  const peakRank = STYLE_RANKS[ext ? ext.stylePeakRankIdx : 0] || STYLE_RANKS[0];
  const styleScore = ext ? ext.styleTotalScore : 0;

  const prevRec = stageRecords[sim.stageId] || { bestTime: 0, bestKills: 0, bestRankIdx: 0 };
  const newBestTime = totalSec > (prevRec.bestTime || 0) && totalSec >= 1;
  const newBestKills = sim.kills > (prevRec.bestKills || 0) && sim.kills >= 1;
  stageRecords[sim.stageId] = {
    bestTime: Math.max(prevRec.bestTime || 0, totalSec),
    bestKills: Math.max(prevRec.bestKills || 0, sim.kills),
    bestRankIdx: Math.max(prevRec.bestRankIdx || 0, ext ? ext.stylePeakRankIdx : 0),
  };
  saveJson(RECORDS_STORAGE_KEY, stageRecords);

  gameOverHeadingEl.textContent = clearedAll && retired ? "DAWN CLAIMED — VICTORY" : retired ? "DESCENT RECORDED" : "CLAIMED BY THE NIGHT";
  gameOverHeadingEl.className = clearedAll && retired ? "modal-title" : "modal-title crimson";
  gameOverSubEl.textContent = `${st.name} · ${df.name}${stagesReached > 1 ? ` · Stage ${stagesReached}` : ""}`;

  animateCounter(finalTimeEl, totalSec, (v) => formatTime(v), 480);
  animateCounter(finalLevelEl, sim.player.level, (v) => String(Math.max(1, Math.round(v))), 380);
  animateCounter(finalKillsEl, sim.kills, (v) => String(Math.round(v)), 520);
  finalStyleRankEl.textContent = peakRank.id;
  finalStyleRankEl.style.color = peakRank.color;
  animateCounter(finalStyleScoreEl, styleScore, (v) => `${Math.round(v).toLocaleString()} PTS`, 520);
  animateCounter(finalSoulsEl, ext ? ext.totalSoulsEarned : 0, (v) => `${Math.round(v)} ✦`, 520);
  finalStageEl.textContent = String(stagesReached);
  bestTimeBadgeEl.classList.toggle("visible", newBestTime);
  bestKillsBadgeEl.classList.toggle("visible", newBestKills);

  const relics = ext ? ext.relics : [];
  finalRelicsSectionEl.style.display = relics.length ? "block" : "none";
  finalRelicsEl.innerHTML = "";
  for (const rid of relics) {
    const def = RELIC_BY_ID[rid];
    if (!def) continue;
    const slot = document.createElement("div");
    slot.className = `relic-slot ${def.rarity}`;
    slot.innerHTML = `<img class="px-icon" src="${atlas.iconUrls[def.id] || atlas.iconUrls.ui_chest}" alt="" />`;
    bindTooltip(slot, () => ({ name: def.name, tag: def.rarity.toUpperCase(), stats: (def.tags || []).join(" · "), desc: def.desc }));
    finalRelicsEl.appendChild(slot);
  }

  renderDamageBreakdown(sim);
  shopOverlay.classList.remove("visible");
  chestOverlay.classList.remove("visible");
  levelUpOverlay.classList.remove("visible");
  pauseOverlay.classList.remove("visible");
  gameOverOverlay.classList.add("visible");
  resetTouchJoystick();
}

function renderPauseModal() {
  const sim = core.sim;
  const ext = sim.ext;
  const st = GOTHIC_STAGES[sim.stageId] || GOTHIC_STAGES.forest;
  const df = GOTHIC_DIFFICULTIES[sim.difficultyId] || GOTHIC_DIFFICULTIES.normal;
  pauseSubEl.textContent = `${st.name} · ${df.name}`;
  pauseTimeEl.textContent = formatTime(sim.gameTime);
  pauseLevelEl.textContent = String(sim.player.level);
  pauseKillsEl.textContent = String(sim.kills);

  renderBuildList(pauseWeaponsEl, sim.player.weapons, "weapon");
  const passiveArr = Object.keys(sim.player.passives)
    .sort()
    .map((id) => ({ id, count: sim.player.passives[id].count }));
  renderBuildList(pausePassivesEl, passiveArr, "passive");
  renderBuildList(pauseRelicsEl, ext ? ext.relics : [], "relic");
}

function pauseRun() {
  if (mode !== "active" || core.sim.state !== "playing" || core.sim.ext?.pendingChest) return;
  setMode("paused");
  pressed.clear();
  resetTouchJoystick();
  renderPauseModal();
  pauseOverlay.classList.add("visible");
}

function resumeRun() {
  if (mode !== "paused") return;
  setMode("active");
  lastFrameMs = performance.now();
  pauseOverlay.classList.remove("visible");
}

function togglePause() {
  if (mode === "paused") resumeRun();
  else if (mode === "active" && core.sim.state === "playing") pauseRun();
}

function selectUpgrade(index) {
  if (mode !== "active" || core.sim.state !== "levelup") return;
  if (!core.sim.levelUpChoices || !core.sim.levelUpChoices[index]) return;
  audio.unlock();
  pendingPick = index;
  levelUpOverlay.classList.remove("visible");
  renderedChoicesKey = "";
}

function doLevelUpReroll() {
  if (mode !== "active" || core.sim.state !== "levelup") return;
  const r = core.rerollLevelUpChoices();
  if (r.ok) {
    audio.playShopBuy();
    renderedChoicesKey = "";
    renderLevelUpModal(core.snapshot());
  }
}

function renderLevelUpModal(snap) {
  const choices = snap.levelUpChoices || [];
  const rerollsLeft = core.sim.ext?.levelUpRerollsLeft || 0;
  const key = choices.map((c) => `${c.type}:${c.id}:${c.maxed}`).join("|") + `@${snap.player.level}:r${rerollsLeft}`;
  if (key === renderedChoicesKey) return;
  renderedChoicesKey = key;
  hideTooltip();

  grimoireSubEl.textContent = `Level ${snap.player.level} · Hover a card for full details`;
  grimoireGridEl.innerHTML = "";

  choices.forEach((choice, idx) => {
    const isWeapon = choice.type === "weapon";
    const meta = isWeapon ? GOTHIC_WEAPONS[choice.id] : GOTHIC_PASSIVES[choice.id];
    const pv = getUpgradePreview(core.sim, choice, ALL_WEAPON_BY_ID, ALL_PASSIVE_BY_ID, GOTHIC_WEAPONS, GOTHIC_PASSIVES);

    let badgeText = isWeapon ? "NEW WEAPON" : "NEW CHARM";
    let badgeClass = "card-badge";
    if (choice.maxed) {
      badgeText = "MAXED";
      badgeClass = "card-badge maxed";
    } else if (pv.isEvolve) {
      badgeText = "EVOLVE ★";
      badgeClass = "card-badge evolve";
    } else if (pv.curLv > 0) {
      badgeText = `LV. ${pv.curLv} → ${pv.nextLv}`;
      badgeClass = "card-badge upgrade";
    }

    const displayName = pv.isEvolve && pv.evolveName ? pv.evolveName : (meta ? meta.name : choice.id);
    const chipsHtml = (pv.chips || [])
      .map((ch) => {
        const cls = ch.tone === "highlight" || ch.tone === "gold" ? "gold" : ch.tone === "up" || ch.tone === "teal" ? "pos" : "";
        return `<span class="diff-chip ${cls}">${ch.label}</span>`;
      })
      .join("");

    const evolveBannerHtml = pv.isEvolve && pv.evolveName
      ? `<div class="evolve-banner-pill">★ EVOLVES INTO ${pv.evolveName.toUpperCase()}</div>`
      : "";

    const evolvePreviewHtml = isWeapon && pv.evolveName && pv.evolveBullets?.length
      ? `<div class="card-drawer-evolve"><strong>Lv. 5 — ${pv.evolveName}:</strong> ${pv.evolveBullets.join(" · ")}</div>`
      : "";

    const card = document.createElement("button");
    card.type = "button";
    card.className = pv.isEvolve ? "grimoire-card evolve-card" : "grimoire-card";
    card.style.setProperty("--card-idx", String(idx));
    card.setAttribute("role", "menuitem");
    card.innerHTML = `
      <div class="card-top">
        <div class="card-icon-frame">
          <img class="px-icon" src="${atlas.iconUrls[choice.id] || ""}" alt="" />
        </div>
        <span class="card-key-pill">${idx + 1}</span>
      </div>
      <div class="card-mid">
        <div class="card-name">${displayName}</div>
        <span class="${badgeClass}">${badgeText}</span>
      </div>
      ${evolveBannerHtml}
      <div class="card-hook">${pv.shortHook}</div>
      <div class="diff-chips-row">${chipsHtml}</div>
      <div class="card-expand-hint">HOVER FOR DETAILS ▾</div>
      <div class="card-drawer">
        <div class="card-drawer-inner">
          <div class="card-drawer-body">
            <div>${pv.fullDesc}</div>
            ${evolvePreviewHtml}
          </div>
        </div>
      </div>
    `;
    card.addEventListener("click", () => selectUpgrade(idx));
    grimoireGridEl.appendChild(card);
  });

  grimoireRerollWrapEl.classList.toggle("visible", rerollsLeft > 0);
  rerollCountEl.textContent = String(rerollsLeft);
  levelUpOverlay.classList.add("visible");
}

function updateStyleHud(ext) {
  const pts = ext.stylePoints || 0;
  const rIdx = ext.styleRankIdx || 0;
  const rank = STYLE_RANKS[rIdx] || STYLE_RANKS[0];
  const visible = pts > 1 || rIdx > 0;
  styleHudEl.classList.toggle("visible", visible);
  if (!visible) return;

  styleHudEl.dataset.rank = rank.id;
  styleHudEl.style.setProperty("--rank-color", rank.color);
  styleLetterEl.textContent = rank.id;
  styleNameEl.textContent = rank.name;

  const span = Math.max(1, rank.max - rank.min);
  const frac = Math.max(0.04, Math.min(1, (pts - rank.min) / span));
  styleRingFillEl.style.strokeDashoffset = (STYLE_RING_CIRCUM * (1 - frac)).toFixed(1);

  const pills = [];
  if (rank.xpMult > 1) pills.push(`<span class="style-bonus-pill">+${Math.round((rank.xpMult - 1) * 100)}% XP</span>`);
  if (rank.soulMult > 1) pills.push(`<span class="style-bonus-pill gold">+${Math.round((rank.soulMult - 1) * 100)}% ✦</span>`);
  if (rank.speedMult > 1) pills.push(`<span class="style-bonus-pill">+${Math.round((rank.speedMult - 1) * 100)}% SPD</span>`);
  if (rank.atkSpeedMult > 1) pills.push(`<span class="style-bonus-pill gold">+${Math.round((rank.atkSpeedMult - 1) * 100)}% HASTE</span>`);
  styleBonusesEl.innerHTML = pills.join("");
}

function triggerStyleRankUpAnim() {
  styleLetterEl.classList.remove("slam");
  styleShockwaveEl.classList.remove("burst");
  void styleLetterEl.offsetWidth;
  styleLetterEl.classList.add("slam");
  styleShockwaveEl.classList.add("burst");
}

function triggerStyleDropAnim() {
  styleHudEl.classList.remove("cracked");
  void styleHudEl.offsetWidth;
  styleHudEl.classList.add("cracked");
}

function updateHud(snap) {
  const sim = core.sim;
  const ext = sim.ext;
  const p = snap.player;
  const stDef = STAGE_DEFS[sim.stageId] || STAGE_DEFS.forest;

  // XP bar & level pill
  const xpPct = p.expToNext > 0 ? Math.min(100, (p.exp / p.expToNext) * 100) : 0;
  xpFillEl.style.width = `${xpPct.toFixed(2)}%`;
  levelPillEl.textContent = `LV. ${p.level}`;

  // Top-center timer, wave label, kills, and Souls currency
  hudTimerEl.textContent = formatTime(snap.gameTime);
  hudWaveEl.textContent = snap.waveLabel || "Wave 1";
  hudKillsEl.textContent = String(snap.kills);
  if (ext) hudSoulsEl.textContent = String(ext.souls);

  // Top-left crimson HP bar (0 / maxHp on gameover/dead)
  const isDead = snap.state === "gameover" || p.dead || p.hp <= 0;
  const dispHp = isDead ? 0 : Math.ceil(p.hp);
  const hpPct = isDead ? 0 : (p.maxHp > 0 ? Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100)) : 0);
  hpFillEl.style.width = `${hpPct.toFixed(1)}%`;
  hpTextEl.textContent = `${dispHp} / ${Math.ceil(p.maxHp)}`;

  // Frost gauge visible only on Frost Tundra
  if (stDef.coldTickInterval > 0) {
    frostWrapEl.classList.add("visible");
    const cpct = Math.min(100, (sim.coldTickAccum / stDef.coldTickInterval) * 100);
    frostFillEl.style.width = `${cpct.toFixed(1)}%`;
  } else {
    frostWrapEl.classList.remove("visible");
  }

  // Active timed Altar Buff pills + Kill-Streak + Relic slots
  if (ext) {
    const activeBuffs = [
      { id: "blood", left: ext.buffs.blood, max: 18 },
      { id: "sanctuary", left: ext.buffs.sanctuary, max: 3.5 },
      { id: "storm", left: ext.buffs.storm, max: 14 },
    ].filter((b) => b.left > 0.05);

    buffRowEl.innerHTML = "";
    for (const b of activeBuffs) {
      const meta = GOTHIC_ALTARS[b.id];
      const frac = Math.min(1, b.left / b.max);
      const circum = 2 * Math.PI * 10;
      const pill = document.createElement("div");
      pill.className = "buff-pill";
      pill.style.setProperty("--buff-color", meta.color);
      pill.innerHTML = `
        <div class="buff-ring-wrap">
          <svg class="buff-ring-svg" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="10" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="2" />
            <circle cx="12" cy="12" r="10" fill="none" stroke="${meta.color}" stroke-width="2"
              stroke-dasharray="${circum.toFixed(1)}" stroke-dashoffset="${(circum * (1 - frac)).toFixed(1)}" />
          </svg>
          <img class="px-icon" src="${atlas.iconUrls["altar_" + b.id]}" alt="" />
        </div>
        <span class="buff-sec">${Math.ceil(b.left)}s</span>
      `;
      buffRowEl.appendChild(pill);
    }

    // Dedicated Relics Row (with rarity frames & viewport-clamped gothic tooltips)
    const relicKey = ext.relics.join(",");
    if (relicKey !== renderedRelicKey) {
      renderedRelicKey = relicKey;
      relicSlotsEl.innerHTML = "";
      for (const rid of ext.relics) {
        const def = RELIC_BY_ID[rid];
        if (!def) continue;
        const slot = document.createElement("div");
        slot.className = `relic-slot ${def.rarity}`;
        slot.innerHTML = `<img class="px-icon" src="${atlas.iconUrls[def.id] || atlas.iconUrls.ui_chest}" alt="" />`;
        bindTooltip(slot, () => ({ name: def.name, tag: def.rarity.toUpperCase(), stats: (def.tags || []).join(" · "), desc: def.desc }));
        relicSlotsEl.appendChild(slot);
      }
    }

    // DMC Gothic Style Rank Crest (replaces old Kill-Streak counter!)
    updateStyleHud(ext);
    lastStyleRankIdx = ext.styleRankIdx || 0;

    if (ext.dashCooldown > 0.05) {
      btnTouchDash.classList.add("cooldown");
      touchDashCdEl.textContent = `${ext.dashCooldown.toFixed(1)}s`;
    } else {
      btnTouchDash.classList.remove("cooldown");
      touchDashCdEl.textContent = "";
    }
  }

  // Boss & Mini-Boss HP Bar (+ Phase II Shimmer Badge!)
  const liveBoss = sim.enemies.find((e) => e.boss) || sim.enemies.find((e) => e.miniboss);
  if (liveBoss) {
    bossHudEl.classList.add("visible");
    bossHudEl.classList.toggle("phase2", Boolean(liveBoss.boss && liveBoss.phase === 2));
    bossNameEl.textContent = liveBoss.boss
      ? (GOTHIC_BOSSES[liveBoss.id] || liveBoss.type?.name || "Boss")
      : `MINI-BOSS · ${liveBoss.type?.name || liveBoss.id}`;
    bossHpTextEl.textContent = `${Math.ceil(liveBoss.hp)} / ${Math.ceil(liveBoss.maxHp)}`;
    const bpct = Math.max(0, Math.min(100, (liveBoss.hp / Math.max(1, liveBoss.maxHp)) * 100));
    bossBarFillEl.style.width = `${bpct.toFixed(1)}%`;
  } else {
    bossHudEl.classList.remove("visible");
    bossHudEl.classList.remove("phase2");
  }

  // Equipped weapon & charm square icon slots (with viewport-clamped live stat tooltips!)
  const loadoutKey =
    p.weapons.map((w) => `${w.id}:${w.level}`).join(",") +
    "|" +
    Object.entries(p.passives).map(([k, v]) => `${k}:${v}`).join(",");
  if (loadoutKey !== renderedLoadoutKey) {
    renderedLoadoutKey = loadoutKey;
    weaponSlotsEl.innerHTML = "";
    for (const w of p.weapons) {
      const def = ALL_WEAPON_BY_ID[w.id];
      const meta = GOTHIC_WEAPONS[w.id];
      const evolved = Boolean(def?.evolveLevel && w.level >= def.evolveLevel);
      const slot = document.createElement("div");
      slot.className = evolved ? "item-slot evolved" : "item-slot";
      slot.innerHTML = `
        <img class="px-icon" src="${atlas.iconUrls[w.id] || ""}" alt="" />
        <span class="slot-lv">${evolved ? "★" : w.level}</span>
      `;
      bindTooltip(slot, () => {
        const wObj = core.sim.player.weapons.find((x) => x.id === w.id);
        const stats = wObj
          ? `DMG ${Math.round(core.getWeaponDamage(wObj))} · CD ${core.getWeaponCooldown(wObj).toFixed(2)}s · RNG ${Math.round(core.getWeaponRange(wObj))}`
          : "";
        return {
          name: evolved && meta?.evolveName ? meta.evolveName : (meta?.name || w.id),
          tag: evolved ? "★ EVOLVED" : `LV. ${w.level}`,
          stats,
          desc: meta?.desc || "",
        };
      });
      weaponSlotsEl.appendChild(slot);
    }

    passiveSlotsEl.innerHTML = "";
    for (const [id, count] of Object.entries(p.passives)) {
      const meta = GOTHIC_PASSIVES[id];
      const maxS = ALL_PASSIVE_BY_ID[id]?.maxStack || 5;
      const slot = document.createElement("div");
      slot.className = "item-slot passive";
      slot.innerHTML = `
        <img class="px-icon" src="${atlas.iconUrls[id] || ""}" alt="" />
        <span class="slot-lv">${count}</span>
      `;
      bindTooltip(slot, () => ({
        name: meta?.name || id,
        tag: `LV. ${count}/${maxS}`,
        stats: "CHARM",
        desc: meta?.desc || "",
      }));
      passiveSlotsEl.appendChild(slot);
    }
  }
}

// --- State-Diff & Extended Event Processing ---
function processStateDiff(prev, curr) {
  if (!prev) return;
  const sim = core.sim;
  const ext = sim.ext;
  const currEnemyMap = snapshotEnemyMap(sim);
  const currOrbMap = snapshotOrbMap(sim);

  // 1. Wave transition ribbon
  if (curr.waveLabel && curr.waveLabel !== prevWaveLabel) {
    prevWaveLabel = curr.waveLabel;
    showRibbon(curr.waveLabel.toUpperCase(), "The night deepens", "#F2EAD8", 2.0);
  }

  // 2. Lv.5 weapon evolution detection (across all 16 weapons!)
  const prevWeaponsById = new Map(prev.player.weapons.map((w) => [w.id, w]));
  for (let i = 0; i < curr.player.weapons.length; i++) {
    const cw = curr.player.weapons[i];
    const pw = prevWeaponsById.get(cw.id);
    const def = ALL_WEAPON_BY_ID[cw.id];
    if (def?.evolveLevel && cw.level >= def.evolveLevel && (!pw || pw.level < def.evolveLevel)) {
      const meta = GOTHIC_WEAPONS[cw.id];
      renderer.onEvolution(curr.player.x, curr.player.y);
      audio.playEvolution();
      hitstopSec = Math.max(hitstopSec, 0.025);
      showRibbon(`EVOLVED — ${(meta?.evolveName || cw.id).toUpperCase()}`, `${meta?.name || cw.id} ascended to Level 5`, "#F5C451", 3.2);
      unlockTrophy("ascended_armament");
    }
  }

  // 3. Main Boss spawn detection -> Boss Entrance Cutscene
  for (let i = 0; i < sim.enemies.length; i++) {
    const e = sim.enemies[i];
    if (e.boss && !seenBossUids.has(e.uid)) {
      seenBossUids.add(e.uid);
      const bMeta = GOTHIC_BOSS_META[e.id];
      renderer.onBossSpawn(e.x, e.y, bMeta?.color || "#E03E4F");
      if (!seenBossIdsInRun.has(e.id)) {
        seenBossIdsInRun.add(e.id);
        startBossCutscene(e);
      } else {
        audio.playBossSpawn();
      }
    }
  }

  // 4. Consume extended simulation events
  let anyHit = false;
  if (ext && ext.events.length) {
    for (let i = 0; i < ext.events.length; i++) {
      const ev = ext.events[i];
      if (ev.type === "weapon_fire") {
        renderer.onWeaponFire(ev);
        if (ev.weaponId !== "garlic") audio.playWeaponFire(ev.weaponId, ev.evolved);
      } else if (ev.type === "enemy_hit") {
        renderer.onEnemyHit(ev.uid, ev.x, ev.y, ev.damage, ev.crit, ev.fromX, ev.fromY);
        anyHit = true;
        if (ev.crit && ev.damage >= 42) hitstopSec = Math.max(hitstopSec, 0.02);
      } else if (ev.type === "orbit_hit") {
        renderer.onOrbitHit(ev.x, ev.y, ev.evolved);
      } else if (ev.type === "proj_hit") {
        renderer.onProjectileHit(ev);
      } else if (ev.type === "wall_block") {
        renderer.onWallBlock(ev.x, ev.y);
        audio.playWallBlock();
      } else if (ev.type === "wall_hit") {
        renderer.onWallBlock(ev.x, ev.y);
      } else if (ev.type === "wall_ricochet") {
        renderer.onWallRicochet(ev.x, ev.y, ev.evolved);
        audio.playWallRicochet();
      } else if (ev.type === "bell_toll") {
        renderer.onBellToll(ev.x, ev.y, ev.radius, ev.evolved, ev.cleared);
        audio.playBellToll(ev.evolved);
      } else if (ev.type === "mortar_blast") {
        renderer.onMortarBlast(ev.x, ev.y, ev.radius, ev.evolved);
        audio.playMineBoom();
      } else if (ev.type === "familiar_hit") {
        audio.playFamiliarStrike();
      } else if (ev.type === "scythe_wave") {
        renderer.onScytheWave(ev.x, ev.y, ev.range, ev.angle);
        audio.playWeaponFire("whip", true);
      } else if (ev.type === "void_pulse") {
        renderer.onVoidPulse(ev.x, ev.y, ev.radius);
        audio.playBellToll(false);
      } else if (ev.type === "chrono_rewind") {
        renderer.onChronoRewind(ev.x, ev.y);
        audio.playEvolution();
      } else if (ev.type === "buckler_block") {
        renderer.onBucklerBlock(ev.x, ev.y);
        audio.playPerfectDodge();
      } else if (ev.type === "shatter_burst") {
        renderer.onShatterBurst(ev.x, ev.y, ev.radius);
      } else if (ev.type === "decoy_blast" || ev.type === "wisp_blast") {
        renderer.onMineDetonate(ev.x, ev.y, ev.radius || 58, false);
        audio.playMineBoom();
      } else if (ev.type === "mine_detonate" || ev.type === "bomber_blast") {
        renderer.onMineDetonate(ev.x, ev.y, ev.radius, Boolean(ev.evolved));
        audio.playMineBoom();
      } else if (ev.type === "dash") {
        renderer.onDash(ev.x, ev.y, ev.dx, ev.dy);
        audio.playDash();
      } else if (ev.type === "perfect_dodge") {
        renderer.onPerfectDodge(ev.x, ev.y);
        audio.playPerfectDodge();
        hitstopSec = Math.max(hitstopSec, 0.025);
        if (ext.perfectDodges >= 3) unlockTrophy("shadowstep_master");
      } else if (ev.type === "dodge") {
        renderer.spawnFloatingText("EVADE", ev.x, ev.y - 16, "callout");
      } else if (ev.type === "heal") {
        renderer.onHeal(ev.amount, ev.x, ev.y);
      } else if (ev.type === "player_hurt") {
        renderer.onPlayerDamage(ev.amount, ev.x, ev.y);
        audio.playPlayerHit();
      } else if (ev.type === "soul_pickup") {
        renderer.onSoulPickup(ev.x, ev.y, ev.amount);
        audio.playSoulPickup();
        soulReadoutEl.classList.add("pulse");
        soulPulseTimer = 0.16;
      } else if (ev.type === "altar_complete") {
        const meta = GOTHIC_ALTARS[ev.altarType] || GOTHIC_ALTARS.blood;
        renderer.onAltarComplete(ev.altarType, ev.x, ev.y, ev.bolts);
        audio.playAltarComplete();
        showRibbon(meta.blessing, meta.desc, meta.color, 3.0);
        if (ext.altarsClaimed >= 3) unlockTrophy("shrine_seeker");
      } else if (ev.type === "miniboss_spawn") {
        audio.playMiniBossHorn();
        renderer.onBossSpawn(ev.x, ev.y, ev.color || "#FF7A3D");
        showRibbon(`MINI-BOSS APPROACHING — ${ev.name.toUpperCase()}`, "Slay for a Gilded Relic Chest & Souls", "#FF7A3D", 3.2);
      } else if (ev.type === "miniboss_ring") {
        renderer._spawnWeaponFx({ kind: "ring", x: ev.x, y: ev.y, range: ev.radius, life: 0.42, color: ev.color || "#E03E4F" });
      } else if (ev.type === "miniboss_kill") {
        hitstopSec = Math.max(hitstopSec, 0.07);
        audio.playEvolution();
        showRibbon(`${ev.name.toUpperCase()} SLAIN`, "Gilded Relic Chest & Souls dropped!", "#F5C451", 3.0);
      } else if (ev.type === "boss_kill") {
        hitstopSec = Math.max(hitstopSec, 0.12);
        audio.playBossVanquished();
        showRibbon("BOSS VANQUISHED — SANCTUM PORTAL OPEN", "Claim your Mythic Relic and enter the Portal!", "#F5C451", 4.2);
        unlockTrophy("reaper_slayer");
      } else if (ev.type === "chest_open" && ext.pendingChest) {
        openChestModal(ext.pendingChest);
      } else if (ev.type === "enter_shop") {
        openShopModal();
      } else if (ev.type === "guillotine_slam") {
        renderer.onGuillotineSlam(ev.x, ev.y, ev.radius, ev.evolved, ev.executed);
        audio.playGuillotineSlam(ev.executed);
        if (ev.executed) hitstopSec = Math.max(hitstopSec, 0.025);
      } else if (ev.type === "plague_shatter") {
        renderer.onPlagueShatter(ev.x, ev.y, ev.radius, ev.evolved);
        audio.playPlagueShatter();
      } else if (ev.type === "mirror_dup") {
        renderer.onMirrorDup(ev.x, ev.y);
        audio.playMirrorDup();
      } else if (ev.type === "mirror_lance") {
        renderer.onMirrorLance(ev.x, ev.y, ev.angle);
        audio.playPerfectDodge();
      } else if (ev.type === "boss_phase2") {
        renderer.onBossPhase2(ev.x, ev.y);
        audio.playBossPhase2();
        showRibbon(`${(ev.name || "BOSS").toUpperCase()} — PHASE II`, "The night unleashes its true wrath!", "#F5C451", 3.0);
      } else if (ev.type === "metronome_beat") {
        renderer.onMetronomeBeat(ev.x, ev.y);
      } else if (ev.type === "style_rank_up") {
        triggerStyleRankUpAnim();
        audio.playStyleRankUp(ev.rankIdx);
        if (ev.rankIdx >= 6) unlockTrophy("sovereign_of_dusk");
      } else if (ev.type === "style_drop") {
        triggerStyleDropAnim();
        audio.playStyleDrop();
      }
    }
  }
  if (anyHit) audio.playEnemyHit();

  if (ext && ext.channelingAltarUid !== null) {
    const ch = ext.altars.find((a) => a.uid === ext.channelingAltarUid);
    if (ch) audio.playAltarChannelTick(ch.progress);
  }

  // 5. Enemy kill spectacle & trophies
  if (curr.kills > prev.kills) {
    if (curr.kills >= 1) unlockTrophy("first_blood");
    if (curr.kills >= 300) unlockTrophy("blood_harvest");
    if (ext && ext.styleRankIdx >= 6) unlockTrophy("sovereign_of_dusk");

    let emitted = 0;
    for (const [uid, pe] of prevEnemyMap) {
      if (!currEnemyMap.has(uid)) {
        const d = Math.hypot(pe.x - curr.player.x, pe.y - curr.player.y);
        if (d < SIM_CONFIG.DESPAWN_RADIUS - 30) {
          renderer.onEnemyKill(pe.x, pe.y, ELITE_IDS.has(pe.id) || pe.miniboss, pe.boss, curr.player.x, curr.player.y);
          emitted++;
        }
      }
    }
    if (emitted === 0) renderer.onEnemyKill(curr.player.x, curr.player.y, false, false, curr.player.x, curr.player.y);
    audio.playEnemyKill();
  }

  if (curr.gameTime >= 180) {
    if (sim.stageId === "crypt") unlockTrophy("crypt_survivor");
    if (sim.stageId === "tundra") unlockTrophy("tundra_conqueror");
  }

  // 6. XP crystal pickup sparks & bar glow
  const xpGained = curr.player.exp > prev.player.exp || curr.player.level > prev.player.level;
  if (xpGained) {
    xpFillEl.classList.add("pulse");
    xpPulseTimer = 0.18;
    let rings = 0;
    for (const [uid, po] of prevOrbMap) {
      if (!currOrbMap.has(uid)) {
        const d = Math.hypot(po.x - curr.player.x, po.y - curr.player.y);
        if (d < SIM_CONFIG.PICKUP_DISTANCE + 80) {
          renderer.onXpPickup(po.x, po.y);
          audio.playXpPickup();
          rings++;
        }
      }
    }
    if (rings === 0) {
      renderer.onXpPickup(curr.player.x, curr.player.y);
      audio.playXpPickup();
    }
  }

  // 7. Tundra frostbite
  const coldTicked = sim.coldTickCount > prevColdTicks;
  prevColdTicks = sim.coldTickCount;
  if (coldTicked) {
    renderer.onColdTick();
    audio.playColdTick();
  }

  // 8. Level-up Grimoire modal
  if (curr.state === "levelup" && prev.state !== "levelup") {
    renderer.onLevelUp(curr.player.x, curr.player.y);
    audio.playLevelUp();
    renderLevelUpModal(curr);
  }

  // 9. Cinematic Death Sequence (~2.1s -> Game Over modal)
  if (curr.state === "gameover" && prev.state !== "gameover") {
    startDeathSequence();
  }

  prevEnemyMap = currEnemyMap;
  prevOrbMap = currOrbMap;
}

// --- Main 60 FPS Loop ---
function frame(now) {
  const rawDtMs = Math.max(0, now - lastFrameMs);
  lastFrameMs = now;
  const clampedSec = Math.min(rawDtMs / 1000, SIM_CONFIG.DT_CLAMP);

  if (ribbonTimer > 0) {
    ribbonTimer -= clampedSec;
    if (ribbonTimer <= 0) ribbonBannerEl.classList.remove("visible");
  }
  if (xpPulseTimer > 0) {
    xpPulseTimer -= clampedSec;
    if (xpPulseTimer <= 0) xpFillEl.classList.remove("pulse");
  }
  if (soulPulseTimer > 0) {
    soulPulseTimer -= clampedSec;
    if (soulPulseTimer <= 0) soulReadoutEl.classList.remove("pulse");
  }
  if (trophyToastTimer > 0) {
    trophyToastTimer -= clampedSec;
    if (trophyToastTimer <= 0) trophyToastEl.classList.remove("visible");
  } else if (trophyQueue.length > 0) {
    const next = trophyQueue.shift();
    trophyToastIconEl.src = atlas.iconUrls[next.icon] || atlas.iconUrls.ui_skull;
    trophyToastNameEl.textContent = next.name;
    trophyToastEl.classList.add("visible");
    trophyToastTimer = 3.2;
  }

  const bossAlive = core.sim.enemies.some((e) => e.boss || e.miniboss);
  audio.updateMusicState({
    mode: mode === "dying" ? "dying" : mode === "shop" ? "shop" : mode === "title" ? "title" : "active",
    gameTime: core.sim.gameTime,
    bossAlive: mode === "active" && bossAlive,
    styleRankIdx: core.sim.ext ? (core.sim.ext.styleRankIdx || 0) : 0,
    ducked: mode === "paused" || core.sim.state === "levelup" || core.sim.state === "gameover" || Boolean(core.sim.ext?.pendingChest),
  });

  if (mode === "shop") {
    shopElapsedSec += clampedSec;
    drawPeddlerBanner(peddlerCanvas, shopElapsedSec);
  }

  let renderOpts = { isTitle: mode === "title" };

  if (mode === "dying") {
    const dOpts = stepDeathSequence(clampedSec);
    // 140ms lethal hitstop, then slow-mo 0.18x particle drift!
    const slowScale = deathCinematic && deathCinematic.elapsed < 0.14 ? 0 : 0.18;
    renderer.updateJuice(clampedSec * slowScale, null, core.sim.player, core.sim.ext);
    if (dOpts) renderOpts = { isTitle: false, ...dOpts };
    else renderOpts = { isTitle: false };
  } else if (mode === "cutscene") {
    const cOpts = stepCutscene(clampedSec);
    renderer.updateJuice(clampedSec, null, core.sim.player, core.sim.ext);
    if (cOpts) renderOpts = { isTitle: false, ...cOpts };
    else renderOpts = { isTitle: false };
  } else if (mode === "active") {
    if (core.sim.ext?.pendingChest || chestCinematic) {
      stepChestCinematic(clampedSec);
      renderer.updateJuice(clampedSec * 0.15, null, core.sim.player, core.sim.ext);
      renderOpts = { isTitle: false, chestCinematic };
    } else if (hitstopSec > 0) {
      hitstopSec = Math.max(0, hitstopSec - clampedSec);
      renderer.updateJuice(clampedSec * 0.15, null, core.sim.player, core.sim.ext);
    } else {
      const keys = getKeyboardString();
      const moveVec = touchJoy.active ? { x: touchJoy.vx, y: touchJoy.vy } : null;
      const pick = pendingPick;
      pendingPick = null;
      const dash = pendingDash;
      pendingDash = false;

      const currSnap = core.step({ dt: rawDtMs, keys, moveVec, pick, dash });
      processStateDiff(prevSnap, currSnap);
      prevSnap = currSnap;

      let fx = 0, fy = 0;
      if (keys.includes("u")) fy -= 1;
      if (keys.includes("d")) fy += 1;
      if (keys.includes("l")) fx -= 1;
      if (keys.includes("r")) fx += 1;
      if (fx === 0 && fy === 0 && moveVec) { fx = moveVec.x; fy = moveVec.y; }
      renderer.updateJuice(clampedSec, { x: fx, y: fy }, core.sim.player, core.sim.ext);
      updateHud(currSnap);
    }
  } else if (mode === "title") {
    renderer.updateJuice(clampedSec, null, core.sim.player, null);
  }

  renderer.render(core, renderOpts);
  requestAnimationFrame(frame);
}

// --- Event Listeners ---
window.addEventListener("resize", () => renderer.resize());

window.addEventListener("keydown", (e) => {
  audio.unlock();
  const k = e.key.toLowerCase();

  if (chestOverlay.classList.contains("visible") && (k === " " || k === "enter" || k === "escape") && !e.repeat) {
    e.preventDefault();
    skipOrClaimChest();
    return;
  }

  if (mode === "dying" && (k === " " || k === "enter" || k === "escape") && !e.repeat) {
    if (deathCinematic && deathCinematic.elapsed >= 0.3) {
      e.preventDefault();
      finishDeathSequence();
    }
    return;
  }

  if (mode === "cutscene" && (k === " " || k === "enter" || k === "escape") && !e.repeat) {
    e.preventDefault();
    finishCutscene();
    return;
  }

  if (k === "m" && !e.repeat) {
    e.preventDefault();
    audio.toggleMute();
    syncAudioButtons();
    return;
  }

  if (k === "tab" && mode === "active" && !e.repeat) {
    e.preventDefault();
    renderer.toggleMinimap();
    return;
  }

  if ((k === "escape" || k === "p") && !e.repeat) {
    if (trophiesOverlay.classList.contains("visible")) {
      e.preventDefault();
      trophiesOverlay.classList.remove("visible");
      return;
    }
    if (mode === "paused" || (mode === "active" && core.sim.state === "playing")) {
      e.preventDefault();
      togglePause();
      return;
    }
  }

  if (mode === "title" && !trophiesOverlay.classList.contains("visible") && (k === "enter" || k === " ")) {
    e.preventDefault();
    startRun();
    return;
  }

  if (mode === "active" && core.sim.state === "gameover" && (k === "enter" || k === " ")) {
    e.preventDefault();
    startRun({ skipIntro: true });
    return;
  }

  if (mode === "active" && core.sim.state === "levelup") {
    if (k === "1" || k === "2" || k === "3") {
      e.preventDefault();
      selectUpgrade(Number(k) - 1);
      return;
    }
    if (k === "r" && !e.repeat) {
      e.preventDefault();
      doLevelUpReroll();
      return;
    }
  }

  if (mode === "active" && core.sim.state === "playing" && (k === " " || k === "shift") && !e.repeat) {
    e.preventDefault();
    pendingDash = true;
    return;
  }

  if (mode === "active" && ["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"].includes(k)) {
    if (k.startsWith("arrow")) e.preventDefault();
    pressed.add(k);
  }
});

window.addEventListener("keyup", (e) => { pressed.delete(e.key.toLowerCase()); });
window.addEventListener("blur", () => { pressed.clear(); resetTouchJoystick(); });

window.addEventListener("pointerdown", (e) => {
  audio.unlock();
  if (mode === "dying") {
    if (deathCinematic && deathCinematic.elapsed >= 0.3) finishDeathSequence();
    return;
  }
  if (chestOverlay.classList.contains("visible") && chestCinematic && !chestCinematic.revealed) {
    if (chestCinematic.elapsed >= 0.6) revealChestCardNow();
    return;
  }
  if (mode === "cutscene") { finishCutscene(); return; }
  if (e.pointerType !== "touch") return;
  if (mode !== "active" || core.sim.state !== "playing") return;
  if (e.target && e.target.closest("button, .overlay.visible")) return;
  if (touchJoy.active) return;

  touchJoy.active = true;
  touchJoy.pointerId = e.pointerId;
  touchJoy.cx = e.clientX;
  touchJoy.cy = e.clientY;
  touchJoystickEl.style.left = `${e.clientX}px`;
  touchJoystickEl.style.top = `${e.clientY}px`;
  touchJoystickEl.classList.add("active");
  updateTouchJoystick(e.clientX, e.clientY);
});

window.addEventListener("pointermove", (e) => {
  if (!touchJoy.active || e.pointerId !== touchJoy.pointerId) return;
  updateTouchJoystick(e.clientX, e.clientY);
});

function onPointerEnd(e) {
  if (!touchJoy.active || e.pointerId !== touchJoy.pointerId) return;
  resetTouchJoystick();
}
window.addEventListener("pointerup", onPointerEnd);
window.addEventListener("pointercancel", onPointerEnd);

btnTouchDash.addEventListener("pointerdown", (e) => {
  e.stopPropagation();
  audio.unlock();
  if (mode === "active" && core.sim.state === "playing") pendingDash = true;
});

btnPlay.addEventListener("click", () => startRun());
btnTrophies.addEventListener("click", () => { audio.unlock(); openTrophiesModal(); });
tabTrophies.addEventListener("click", () => renderCodexModal("trophies"));
tabRelics.addEventListener("click", () => renderCodexModal("relics"));
btnTrophiesClose.addEventListener("click", () => trophiesOverlay.classList.remove("visible"));
btnClaimChest.addEventListener("click", claimChest);
btnLevelReroll.addEventListener("click", doLevelUpReroll);

btnShopHeal.addEventListener("click", () => {
  const r = core.shopBuyHeal();
  if (r.ok) {
    shopPurchasesInRun++;
    audio.playShopBuy();
    if (shopPurchasesInRun >= 3) unlockTrophy("hollow_patron");
    shopFeedbackEl.textContent = `Restored +${r.healed} HP!`;
    renderShopModal();
  } else if (r.reason === "souls") {
    triggerDenyShake(btnShopHeal, `Need ${core.sim.ext.shop.healPrice - core.sim.ext.souls} more ✦ Souls.`);
  }
});
btnShopWhetstone.addEventListener("click", () => {
  const r = core.shopBuyWhetstone();
  if (r.ok) {
    shopPurchasesInRun++;
    audio.playShopBuy();
    if (shopPurchasesInRun >= 3) unlockTrophy("hollow_patron");
    const wName = GOTHIC_WEAPONS[r.weaponId]?.name || r.weaponId;
    shopFeedbackEl.textContent = `Sharpened ${wName} to Lv. ${r.level}!`;
    renderedLoadoutKey = "";
    renderShopModal();
  } else if (r.reason === "souls") {
    triggerDenyShake(btnShopWhetstone, `Need ${core.sim.ext.shop.whetstonePrice - core.sim.ext.souls} more ✦ Souls.`);
  }
});
btnShopReroll.addEventListener("click", () => {
  const r = core.shopReroll();
  if (r.ok) {
    audio.playShopBuy();
    shopFeedbackEl.textContent = "The Peddler reveals fresh wares.";
    renderShopModal();
  } else if (r.reason === "souls") {
    triggerDenyShake(btnShopReroll, `Need ${core.sim.ext.shop.rerollPrice - core.sim.ext.souls} more ✦ Souls.`);
  }
});
btnShopDescend.addEventListener("click", descendToNextStage);
btnShopRetire.addEventListener("click", () => showEndRunModal({ retired: true }));

btnResume.addEventListener("click", resumeRun);
btnPauseRestart.addEventListener("click", () => startRun({ skipIntro: true }));
btnPauseMenu.addEventListener("click", returnToTitle);
btnRetry.addEventListener("click", () => startRun({ skipIntro: true }));
btnGameOverMenu.addEventListener("click", returnToTitle);
btnPause.addEventListener("click", () => { audio.unlock(); togglePause(); });
btnMusic.addEventListener("click", () => { audio.unlock(); audio.toggleMusicMute(); syncAudioButtons(); });
btnMute.addEventListener("click", () => { audio.unlock(); audio.toggleMute(); syncAudioButtons(); });

document.addEventListener("visibilitychange", () => {
  audio.setHidden(document.hidden);
  if (document.hidden && mode === "active" && core.sim.state === "playing") {
    pauseRun();
  }
});

// Read-only / QA inspection hook (does not touch base simulation)
window.__DUSKWARD_QA__ = {
  getCore: () => core,
  getMode: () => mode,
  getRenderer: () => renderer,
  getChestCinematic: () => chestCinematic,
  getDeathCinematic: () => deathCinematic,
  openShopModal: () => { core.openHollowMarket(); openShopModal(); },
  openChestModal: (pc) => { core.sim.ext.pendingChest = pc; openChestModal(pc); },
  revealChestNow: () => revealChestCardNow(),
  claimChest: () => claimChest(),
  triggerDeathSequence: () => { core.sim.player.hp = 0; core.sim.player.dead = true; core.sim.state = "gameover"; startDeathSequence(); },
  finishDeathSequence: () => finishDeathSequence(),
  renderLevelUpNow: () => renderLevelUpModal(core.snapshot()),
  descendToNextStage: () => descendToNextStage(),
};

// --- Bootstrap ---
buildTitleSelectors();
syncTitleSelectors();
syncAudioButtons();
renderer.resetJuice(core.sim.player.x, core.sim.player.y);
requestAnimationFrame(frame);
