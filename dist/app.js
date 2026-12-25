// DUSKWARD AAA-Indie & Roguelike Expansion Frontend Orchestrator.
// Passes { extended: true } to ./sim.js (leaving extended: false 100% untouched for rea-games verify),
// orchestrates procedural cover walls, 16 weapons, 15 3-tier Relics, Mini-Bosses, Treasure Chests,
// Souls currency, The Hollow Market Shopkeeper, multi-stage Descent, Cutscenes, Codex, and Audio.

import {
  ALL_PASSIVE_BY_ID,
  ALL_WEAPON_BY_ID,
  createSim,
  ENEMY_DEFS,
  EXT_MAX_WEAPON_LV,
  RELIC_SALVAGE_BY_RARITY,
  SIM_CONFIG,
  STAGE_DEFS,
} from "./sim.js";
import {
  BESTIARY_ENTRIES,
  createSeededRng,
  DAILY_MUTATOR_BY_ID,
  DUSK_PACT_BY_ID,
  EXT_ENEMY_DEFS,
  getCompletablePacts,
  getDailyTrialConfig,
  getRelicStackSummary,
  getUpgradePreview,
  getUtcDateKey,
  hashSeedString,
  HUNTER_BY_ID,
  HUNTER_ORDER,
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
import { GamepadManager } from "./gamepad.js";
import { filigreeDivider, statIcon, titleEmblemSvg } from "./icons.js";
import {
  clearPendingRun,
  computeHunterScore,
  fetchLeaderboard,
  generateClientRunId,
  getOwnRunIds,
  loadPendingRun,
  loadSavedHunterName,
  sanitizeHunterName,
  saveHunterName,
  savePendingRun,
  SCORE_VERSION,
  submitLeaderboardRun,
} from "./leaderboard.js";

const JOYSTICK_MAX_R = 44;
const JOYSTICK_DEADZONE = 0.14;
const ELITE_IDS = new Set(["golem", "bomber", "illusionist"]);
const RECORDS_STORAGE_KEY = "duskward_records_v1";
const TROPHIES_STORAGE_KEY = "duskward_trophies_v1";
const RELIC_CODEX_KEY = "duskward_relic_codex_v1";
const BESTIARY_STORAGE_KEY = "duskward_bestiary_v1";
const DIFF_STORAGE_KEY = "duskward_diff_v1";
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
let bestiaryKills = loadJson(BESTIARY_STORAGE_KEY, {});

function flushBestiaryKills(ext) {
  if (!ext || !ext.enemyKillsById) return;
  let changed = false;
  for (const id in ext.enemyKillsById) {
    const n = ext.enemyKillsById[id] || 0;
    if (n > 0) {
      bestiaryKills[id] = (bestiaryKills[id] || 0) + n;
      ext.enemyKillsById[id] = 0;
      changed = true;
    }
  }
  if (changed) saveJson(BESTIARY_STORAGE_KEY, bestiaryKills);
}

// --- DOM References ---
const canvas = document.getElementById("gameCanvas");
const xpFillEl = document.getElementById("xpFill");
const xpSparkEl = document.getElementById("xpSpark");
const levelPillEl = document.getElementById("levelPill");
const lowHpVignetteEl = document.getElementById("lowHpVignette");
const vitalityRigEl = document.getElementById("vitalityRig");
const hudSkullIconWrapEl = document.getElementById("hudSkullIconWrap");
const hudSoulIconWrapEl = document.getElementById("hudSoulIconWrap");
const hpGhostEl = document.getElementById("hpGhost");
const hpFillEl = document.getElementById("hpFill");
const hpTextEl = document.getElementById("hpText");
const dashFilamentTrackEl = document.getElementById("dashFilamentTrack");
const dashFilamentFillEl = document.getElementById("dashFilamentFill");
const frostWrapEl = document.getElementById("frostWrap");
const frostFillEl = document.getElementById("frostFill");
const weaponSlotsEl = document.getElementById("weaponSlots");
const passiveSlotsEl = document.getElementById("passiveSlots");
const relicSlotsEl = document.getElementById("relicSlots");
const buffRowEl = document.getElementById("buffRow");

// Mirrored Co-op Hunter II HUD DOM references
const vitalityRigP2El = document.getElementById("vitalityRigP2");
const hpGhostP2El = document.getElementById("hpGhostP2");
const hpFillP2El = document.getElementById("hpFillP2");
const hpTextP2El = document.getElementById("hpTextP2");
const dashFilamentTrackP2El = document.getElementById("dashFilamentTrackP2");
const dashFilamentFillP2El = document.getElementById("dashFilamentFillP2");
const weaponSlotsP2El = document.getElementById("weaponSlotsP2");
const passiveSlotsP2El = document.getElementById("passiveSlotsP2");
const modeRowEl = document.getElementById("modeRow");
const coopPadStatusEl = document.getElementById("coopPadStatus");
const pauseHunterTabsEl = document.getElementById("pauseHunterTabs");
const tabPauseP1El = document.getElementById("tabPauseP1");
const tabPauseP2El = document.getElementById("tabPauseP2");
const coopEndNoticeEl = document.getElementById("coopEndNotice");

const hudTimerEl = document.getElementById("hudTimer");
const hudNightTierEl = document.getElementById("hudNightTier");
const hudWaveEl = document.getElementById("hudWave");
const hudKillsEl = document.getElementById("hudKills");
const soulReadoutEl = document.getElementById("soulReadout");
const hudSoulsEl = document.getElementById("hudSouls");

const bossHudEl = document.getElementById("bossHud");
const bossBarMap = new Map(); // uid -> { el, fillEl, ghostEl, hpEl, lastFrac, ghostFrac, ghostDelay, isPhase2 }

const btnPause = document.getElementById("btnPause");
const btnMusic = document.getElementById("btnMusic");
const btnMute = document.getElementById("btnMute");
const muteSvgOn = document.getElementById("muteSvgOn");
const muteSvgOff = document.getElementById("muteSvgOff");

// DMC Style Rank Crest DOM (100% borderless, no stat pills in combat)
const styleHudEl = document.getElementById("styleHud");
const styleRingFillEl = document.getElementById("styleRingFill");
const styleShockwaveEl = document.getElementById("styleShockwave");
const styleLetterEl = document.getElementById("styleLetter");
const styleNameEl = document.getElementById("styleName");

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
const reigningHunterEl = document.getElementById("reigningHunter");
const pendingRunPillEl = document.getElementById("pendingRunPill");
const titleEmblemWrapEl = document.getElementById("titleEmblemWrap");
const titleDividerEl = document.getElementById("titleDivider");
const stageGridEl = document.getElementById("stageGrid");
const hunterStripEl = document.getElementById("hunterStrip");
const hunterStripP2El = document.getElementById("hunterStripP2");
const hunterP2GroupEl = document.getElementById("hunterP2Group");
const hunterP1LabelEl = document.getElementById("hunterP1Label");
const hunterDescEl = document.getElementById("hunterDesc");
const dailyBriefEl = document.getElementById("dailyBrief");
const worldEventStripEl = document.getElementById("worldEventStrip");
const diffRowEl = document.getElementById("diffRow");
const diffHintEl = document.getElementById("diffHint");
const btnPlay = document.getElementById("btnPlay");
const btnHallOfDusk = document.getElementById("btnHallOfDusk");
const hallCrownIconEl = document.getElementById("hallCrownIcon");
const btnTrophies = document.getElementById("btnTrophies");
const trophyCountBadgeEl = document.getElementById("trophyCountBadge");

const leaderboardOverlay = document.getElementById("leaderboardOverlay");
const lbModeBadgeEl = document.getElementById("lbModeBadge");
const lbFiligreeEl = document.getElementById("lbFiligree");
const lbCallsignFormEl = document.getElementById("lbCallsignForm");
const lbCallsignInputEl = document.getElementById("lbCallsignInput");
const btnLbCallsignSave = document.getElementById("btnLbCallsignSave");
const lbPendingBannerEl = document.getElementById("lbPendingBanner");
const lbPendingMetaEl = document.getElementById("lbPendingMeta");
const lbPendingNameInputEl = document.getElementById("lbPendingNameInput");
const btnLbPendingClaim = document.getElementById("btnLbPendingClaim");
const btnLbPendingDismiss = document.getElementById("btnLbPendingDismiss");
const lbBoardTabsEl = document.getElementById("lbBoardTabs");
const lbStageTabsEl = document.getElementById("lbStageTabs");
const lbDiffTabsEl = document.getElementById("lbDiffTabs");
const lbRowsEl = document.getElementById("lbRows");
const btnLbClose = document.getElementById("btnLbClose");

const armamentOverlay = document.getElementById("armamentOverlay");
const armamentFiligreeEl = document.getElementById("armamentFiligree");
const armamentGridEl = document.getElementById("armamentGrid");
const btnArmamentShuffle = document.getElementById("btnArmamentShuffle");
const shuffleIconWrapEl = document.getElementById("shuffleIconWrap");

const trophiesOverlay = document.getElementById("trophiesOverlay");
const trophiesSubEl = document.getElementById("trophiesSub");
const codexFiligreeEl = document.getElementById("codexFiligree");
if (codexFiligreeEl) codexFiligreeEl.innerHTML = filigreeDivider(180);
const tabTrophies = document.getElementById("tabTrophies");
const tabRelics = document.getElementById("tabRelics");
const tabBestiary = document.getElementById("tabBestiary");
const trophiesListEl = document.getElementById("trophiesList");
const relicCodexListEl = document.getElementById("relicCodexList");
const bestiaryListEl = document.getElementById("bestiaryList");
const btnTrophiesClose = document.getElementById("btnTrophiesClose");

const levelUpOverlay = document.getElementById("levelUpOverlay");
const grimoireSubEl = document.getElementById("grimoireSub");
const grimoireGridEl = document.getElementById("grimoireGrid");
const grimoireRerollWrapEl = document.getElementById("grimoireRerollWrap");
const btnLevelReroll = document.getElementById("btnLevelReroll");
const rerollCountEl = document.getElementById("rerollCount");
const btnLevelBanish = document.getElementById("btnLevelBanish");
const banishCountEl = document.getElementById("banishCount");

// Atmospheric Reliquary Chest Cinematic & Borderless Floating Reveal
const chestOverlay = document.getElementById("chestOverlay");
const casinoChestWrapEl = document.getElementById("casinoChestWrap");
const casinoChestImgEl = document.getElementById("casinoChestImg");
const casinoReelWrapEl = document.getElementById("casinoReelWrap");
const casinoReelLabelEl = document.getElementById("casinoReelLabel");
const casinoReelTrackEl = document.getElementById("casinoReelTrack");
const casinoSkipHintEl = document.getElementById("casinoSkipHint");
const chestRevealEl = document.getElementById("chestReveal");
const chestEyebrowEl = document.getElementById("chestEyebrow");
const chestSubRarityEl = document.getElementById("chestSubRarity");
const chestIconHaloEl = document.getElementById("chestIconHalo");
const chestRelicIconEl = document.getElementById("chestRelicIcon");
const chestRelicNameEl = document.getElementById("chestRelicName");
const chestFiligreeEl = document.getElementById("chestFiligree");
const chestRelicStatEl = document.getElementById("chestRelicStat");
const chestRelicNextEl = document.getElementById("chestRelicNext");
const chestPayoutStripEl = document.getElementById("chestPayoutStrip");
const btnClaimChest = document.getElementById("btnClaimChest");
const btnDiscardChest = document.getElementById("btnDiscardChest");

// Hollow Market Full-Screen Sanctuary
const shopOverlay = document.getElementById("shopOverlay");
const peddlerCanvas = document.getElementById("peddlerCanvas");
const peddlerQuipEl = document.getElementById("peddlerQuip");
const shopFiligreeEl = document.getElementById("shopFiligree");
const shopTelemetryEl = document.getElementById("shopTelemetry");
const shopLoopBadgeEl = document.getElementById("shopLoopBadge");
const shopRelicGridEl = document.getElementById("shopRelicGrid");
const shopCursedSlotEl = document.getElementById("shopCursedSlot");
const btnShopHeal = document.getElementById("btnShopHeal");
const shopHealIcoEl = document.getElementById("shopHealIco");
const shopHealPriceEl = document.getElementById("shopHealPrice");
const btnShopWhetstone = document.getElementById("btnShopWhetstone");
const shopWhetstoneIcoEl = document.getElementById("shopWhetstoneIco");
const shopWhetstoneDescEl = document.getElementById("shopWhetstoneDesc");
const shopWhetstonePriceEl = document.getElementById("shopWhetstonePrice");
const btnShopReroll = document.getElementById("btnShopReroll");
const shopRerollIcoEl = document.getElementById("shopRerollIco");
const shopRerollPriceEl = document.getElementById("shopRerollPrice");
const shopFeedbackEl = document.getElementById("shopFeedback");
const btnShopDescend = document.getElementById("btnShopDescend");
const shopDescendLabelEl = document.getElementById("shopDescendLabel");
const btnShopRetire = document.getElementById("btnShopRetire");

if (chestFiligreeEl) chestFiligreeEl.innerHTML = filigreeDivider(180);
if (shopFiligreeEl) shopFiligreeEl.innerHTML = filigreeDivider(200);
if (shopHealIcoEl) shopHealIcoEl.innerHTML = statIcon("heart", { size: 13 });
if (shopWhetstoneIcoEl) shopWhetstoneIcoEl.innerHTML = statIcon("sword", { size: 13 });
if (shopRerollIcoEl) shopRerollIcoEl.innerHTML = statIcon("shuffle", { size: 13 });

const pauseOverlay = document.getElementById("pauseOverlay");
const pauseFiligreeEl = document.getElementById("pauseFiligree");
const pauseSubEl = document.getElementById("pauseSub");
const pauseTelemetryEl = document.getElementById("pauseTelemetry");
const pauseWeaponsEl = document.getElementById("pauseWeapons");
const pausePassivesEl = document.getElementById("pausePassives");
const pausePactsSectionEl = document.getElementById("pausePactsSection");
const pausePactsEl = document.getElementById("pausePacts");
const pauseRelicsEl = document.getElementById("pauseRelics");
const pauseKeycapsEl = document.getElementById("pauseKeycaps");
const btnResume = document.getElementById("btnResume");
const btnPauseRestart = document.getElementById("btnPauseRestart");
const btnPauseMenu = document.getElementById("btnPauseMenu");
const btnPauseSfx = document.getElementById("btnPauseSfx");
const btnPauseMusic = document.getElementById("btnPauseMusic");

const gameOverOverlay = document.getElementById("gameOverOverlay");
const gameOverHeadingEl = document.getElementById("gameOverHeading");
const gameOverFiligreeEl = document.getElementById("gameOverFiligree");
const gameOverSubEl = document.getElementById("gameOverSub");
const finalHunterScoreEl = document.getElementById("finalHunterScore");
const scoreSubmitFormEl = document.getElementById("scoreSubmitForm");
const hunterNameInputEl = document.getElementById("hunterNameInput");
const btnSubmitScore = document.getElementById("btnSubmitScore");
const scoreRecordedRowEl = document.getElementById("scoreRecordedRow");
const scoreRecordedMsgEl = document.getElementById("scoreRecordedMsg");
const btnChangeNameEnd = document.getElementById("btnChangeNameEnd");
const btnViewHallFromEnd = document.getElementById("btnViewHallFromEnd");
const endIcoClockEl = document.getElementById("endIcoClock");
const endIcoSkullEl = document.getElementById("endIcoSkull");
const endIcoSoulEl = document.getElementById("endIcoSoul");
const finalTimeEl = document.getElementById("finalTime");
const finalLevelEl = document.getElementById("finalLevel");
const finalKillsEl = document.getElementById("finalKills");
const finalStyleRankEl = document.getElementById("finalStyleRank");
const finalStyleScoreEl = document.getElementById("finalStyleScore");
const finalSoulsEl = document.getElementById("finalSouls");
const finalStageEl = document.getElementById("finalStage");
const finalRelicsSectionEl = document.getElementById("finalRelicsSection");
const endRelicMetaEl = document.getElementById("endRelicMeta");
const finalRelicsEl = document.getElementById("finalRelics");
const bestTimeBadgeEl = document.getElementById("bestTimeBadge");
const bestKillsBadgeEl = document.getElementById("bestKillsBadge");
const endTotalDmgEl = document.getElementById("endTotalDmg");
const damageChartEl = document.getElementById("damageChart");
const btnRetry = document.getElementById("btnRetry");
const btnGameOverMenu = document.getElementById("btnGameOverMenu");
const gothicTooltipEl = document.getElementById("gothicTooltip");

const touchJoystickEl = document.getElementById("touchJoystick");
const touchKnobEl = document.getElementById("touchKnob");
const btnTouchDash = document.getElementById("btnTouchDash");
const touchDashCdEl = document.getElementById("touchDashCd");
const btnTouchInteract = document.getElementById("btnTouchInteract");
const touchInteractLabelEl = document.getElementById("touchInteractLabel");

let pendingInteract = false;
const hudCache = {
  xpScale: "",
  xpSparkVis: null,
  xpSparkLeft: "",
  level: "",
  timer: "",
  nightId: "",
  wave: "",
  kills: "",
  souls: "",
  hpScale: "",
  hpText: "",
  lowHp: null,
  dashScale: "",
  dashReady: null,
  frostVis: null,
  frostScale: "",
  buffKey: "",
  bossVis: null,
  bossPhase2: null,
  bossName: "",
  bossHpText: "",
  bossScale: "",
  styleVis: null,
  styleRank: "",
  styleDash: "",
  dashCdText: "",
  touchIntVis: null,
  touchIntText: "",
  touchIntShort: null,
};

const atlas = getSpriteAtlas();
if (hudSkullIconWrapEl) hudSkullIconWrapEl.innerHTML = statIcon("skull", { size: 12, color: "#D6CCB8" });
if (hudSoulIconWrapEl) hudSoulIconWrapEl.innerHTML = statIcon("soul", { size: 11, color: "#F5C451" });
if (titleEmblemWrapEl) titleEmblemWrapEl.innerHTML = titleEmblemSvg();
if (titleDividerEl) titleDividerEl.innerHTML = filigreeDivider(210);
if (armamentFiligreeEl) armamentFiligreeEl.innerHTML = filigreeDivider(220);
if (pauseFiligreeEl) pauseFiligreeEl.innerHTML = filigreeDivider(180);
if (gameOverFiligreeEl) gameOverFiligreeEl.innerHTML = filigreeDivider(210);
if (lbFiligreeEl) lbFiligreeEl.innerHTML = filigreeDivider(220);
if (endIcoClockEl) endIcoClockEl.innerHTML = statIcon("clock", { size: 13 });
if (endIcoSkullEl) endIcoSkullEl.innerHTML = statIcon("skull", { size: 13 });
if (endIcoSoulEl) endIcoSoulEl.innerHTML = statIcon("soul", { size: 12 });
if (hallCrownIconEl) hallCrownIconEl.innerHTML = statIcon("crown", { size: 12 });
if (shuffleIconWrapEl) shuffleIconWrapEl.innerHTML = statIcon("shuffle", { size: 13 });

let lbBoardFilter = "current";
let lbStageFilter = "all";
let lbDiffFilter = "all";
let currentRunScorePayload = null;
let currentRunSubmitted = false;
let currentRunEditingName = false;
let gameOverGuardUntil = 0;
let gameOverGuardTimer = null;

function loadDifficultyPref() {
  try {
    const raw = window.localStorage?.getItem(DIFF_STORAGE_KEY);
    if (raw === "nightmare") return "nightmare";
    if (raw === "easy" || raw === "normal") {
      window.localStorage?.setItem(DIFF_STORAGE_KEY, "hard");
    }
  } catch {}
  return "hard";
}

function saveDifficultyPref(diffId) {
  try {
    window.localStorage?.setItem(DIFF_STORAGE_KEY, diffId === "nightmare" ? "nightmare" : "hard");
  } catch {}
}

let selectedStage = "forest";
let selectedDifficulty = loadDifficultyPref();
let selectedCoop = false;
let selectedDaily = false;
let selectedHunter = "lanternward";
let selectedP2Hunter = "plague_doctor";
let banishArmed = false;
let pauseInspectHunter = 0; // 0 = P1, 1 = P2

const gamepads = new GamepadManager();
const renderer = new GothicRenderer(canvas, selectedStage);
const audio = new GothicAudio();

// Per-player Xbox menu cursors (0..2 for Draft/Level-Up, 0..N for Title/Pause/Market)
let p1MenuCursor = 0;
let p2MenuCursor = 0;
let p1PickedLabel = "";
let p2PickedLabel = "";
let activeMenuFocusIdx = 0;
let pendingDashP2 = false;
let pendingInteractP2 = false;
let renderedLoadoutKeyP2 = "";
let prevWeaponLvMapP2 = new Map();
let hpGhostFracP2 = 1;
let hpGhostDelayP2 = 0;
let lastHpFracP2 = 1;
let lastConnectedPadCount = 0;
const hudCacheP2 = {
  hpScale: "",
  hpText: "",
  lowHp: null,
  downed: null,
  dashScale: "",
  dashReady: null,
};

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
let hpGhostFrac = 1;
let hpGhostDelay = 0;
let lastHpFrac = 1;
const trophyQueue = [];
let trophyToastTimer = 0;
let cutscene = null;
let chestCinematic = null;
let deathCinematic = null;

const pressed = new Set();

function getKeyboardString() {
  let keys = "";
  const isCoop = Boolean(core.sim.ext?.coop);
  if (isCoop) {
    // In 2P Co-op: P1 uses WASD, leaving Arrow Keys free for P2 fallback if no 2nd controller is plugged in!
    if (pressed.has("w")) keys += "u";
    if (pressed.has("s")) keys += "d";
    if (pressed.has("a")) keys += "l";
    if (pressed.has("d")) keys += "r";
    return keys;
  }
  if (pressed.has("arrowup") || pressed.has("w")) keys += "u";
  if (pressed.has("arrowdown") || pressed.has("s")) keys += "d";
  if (pressed.has("arrowleft") || pressed.has("a")) keys += "l";
  if (pressed.has("arrowright") || pressed.has("d")) keys += "r";
  return keys;
}

function getKeyboardMoveVecP2() {
  let x = 0, y = 0;
  if (pressed.has("arrowup")) y -= 1;
  if (pressed.has("arrowdown")) y += 1;
  if (pressed.has("arrowleft")) x -= 1;
  if (pressed.has("arrowright")) x += 1;
  if (x === 0 && y === 0) return null;
  const len = Math.hypot(x, y) || 1;
  return { x: x / len, y: y / len };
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
  if (btnPauseSfx) btnPauseSfx.textContent = muted ? "AUDIO: OFF" : "AUDIO: ON";
  if (btnPauseMusic) btnPauseMusic.textContent = (muted || musicMuted) ? "MUSIC: OFF" : "MUSIC: ON";
}

function getOwnedRelicEntries(ext) {
  if (!ext) return [];
  const seen = new Set();
  const out = [];
  const pushId = (rid) => {
    if (!rid || seen.has(rid)) return;
    const def = RELIC_BY_ID[rid];
    if (!def) return;
    const cnt = ext.relicCounts?.[rid] || (ext.relicSet?.has(rid) ? 1 : 0) || (Array.isArray(ext.relics) && ext.relics.includes(rid) ? 1 : 0);
    if (cnt <= 0) return;
    seen.add(rid);
    out.push({ def, count: cnt });
  };
  if (Array.isArray(ext.relics)) {
    for (let i = 0; i < ext.relics.length; i++) pushId(ext.relics[i]);
  }
  if (ext.relicCounts) {
    for (const rid of Object.keys(ext.relicCounts)) pushId(rid);
  }
  return out;
}

function toRoman(n) {
  const map = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
  return map[Math.max(0, Math.min(map.length - 1, (n || 1) - 1))] || String(n);
}

function getLiveHunterScore(sim) {
  const ext = sim.ext;
  return computeHunterScore({
    timeSec: ext ? ext.totalRunTime : sim.gameTime,
    kills: sim.kills,
    mainBosses: ext ? (ext.bossesSlain || 0) : 0,
    miniBosses: ext ? (ext.miniBossesSlain || 0) : 0,
    descentLevel: ext ? (ext.descentLevel || 0) : 0,
    peakStyleIdx: ext ? (ext.stylePeakRankIdx || 0) : 0,
    difficulty: sim.difficultyId || "hard",
  });
}

// --- Hall of Dusk Global Leaderboard ---
async function refreshReigningHunter() {
  if (!reigningHunterEl) return;
  const res = await fetchLeaderboard({ board: "current", stage: "all", difficulty: "all", limit: 1 });
  const top = res.entries && res.entries[0];
  if (top) {
    reigningHunterEl.innerHTML = `${statIcon("crown", { size: 12 })}<span>#1 ${top.name.toUpperCase()}</span><span class="reigning-score">${top.score.toLocaleString()}</span>`;
    reigningHunterEl.classList.add("visible");
  } else {
    reigningHunterEl.classList.remove("visible");
  }
}

async function refreshLeaderboard() {
  lbRowsEl.innerHTML = `<div class="lb-empty">Consulting the archives...</div>`;
  const dailyDate = getUtcDateKey();
  const res = await fetchLeaderboard({
    board: lbBoardFilter,
    date: lbBoardFilter === "daily" ? dailyDate : "",
    stage: lbBoardFilter === "daily" ? "all" : lbStageFilter,
    difficulty: lbBoardFilter === "daily" ? "all" : lbDiffFilter,
    limit: 50,
  });
  const ownIds = getOwnRunIds();
  const isLegacy = lbBoardFilter === "legacy";
  const isCoop = lbBoardFilter === "coop";
  const isDaily = lbBoardFilter === "daily";

  if (isLegacy) {
    lbModeBadgeEl.textContent = res.mode === "global" ? "LEGACY · PRE-REBALANCE" : "LOCAL LEGACY";
    lbModeBadgeEl.classList.toggle("local", res.mode !== "global");
    lbModeBadgeEl.classList.add("legacy");
  } else if (isCoop) {
    lbModeBadgeEl.textContent = res.mode === "global" ? "GLOBAL · 2P CO-OP" : "LOCAL · 2P CO-OP";
    lbModeBadgeEl.classList.toggle("local", res.mode !== "global");
    lbModeBadgeEl.classList.remove("legacy");
  } else if (isDaily) {
    lbModeBadgeEl.textContent = `${res.mode === "global" ? "DAILY" : "LOCAL DAILY"} · ${dailyDate}`;
    lbModeBadgeEl.classList.toggle("local", res.mode !== "global");
    lbModeBadgeEl.classList.remove("legacy");
  } else {
    lbModeBadgeEl.textContent = res.mode === "global" ? "GLOBAL" : "LOCAL ARCHIVE";
    lbModeBadgeEl.classList.toggle("local", res.mode !== "global");
    lbModeBadgeEl.classList.remove("legacy");
  }

  if (!res.entries.length) {
    lbRowsEl.innerHTML = isLegacy
      ? `<div class="lb-empty">No archived pre-rebalance hunts found for this filter.</div>`
      : isCoop
      ? `<div class="lb-empty">No 2P Co-op hunts recorded yet. Gather a partner and descend!</div>`
      : isDaily
      ? `<div class="lb-empty">No hunts recorded for today's Daily Trial (${dailyDate}) yet. Claim the first crown!</div>`
      : `<div class="lb-empty">No hunts recorded on the new board yet. Descend and claim the first crown — or check Legacy for pre-rebalance records.</div>`;
    return;
  }

  const stageShort = { forest: "Wood", crypt: "Crypt", tundra: "Tundra" };
  lbRowsEl.innerHTML = "";
  for (const row of res.entries) {
    const styleObj = STYLE_RANKS.find((s) => s.id === row.peakStyle) || STYLE_RANKS[0];
    const isOwn = ownIds.has(row.id);
    const rankCls = row.rank === 1 ? "r1" : row.rank === 2 ? "r2" : row.rank === 3 ? "r3" : "";
    const rankHtml = row.rank === 1
      ? `${statIcon("crown", { size: 12 })}<span>1</span>`
      : `<span>#${row.rank}</span>`;
    const wepIcons = (row.weapons || []).slice(0, 3)
      .map((wid) => `<img class="px-icon" src="${atlas.iconUrls[wid] || ""}" alt="" title="${GOTHIC_WEAPONS[wid]?.name || wid}" />`)
      .join("");
    const diffTag = row.difficulty === "nightmare" ? " · NM" : "";
    const el = document.createElement("div");
    el.className = isOwn ? "lb-row own" : "lb-row";
    el.innerHTML = `
      <span class="lb-rank ${rankCls}">${rankHtml}</span>
      <span class="lb-hunter">${row.name}</span>
      <span class="lb-score num">${row.score.toLocaleString()}</span>
      <span class="lb-style ctr" style="color:${styleObj.color}">${row.peakStyle}</span>
      <span class="lb-stage">${stageShort[row.stage] || row.stage} · ${toRoman(row.descent || 1)}${diffTag}</span>
      <span class="num">${formatTime(row.timeSec || 0)}</span>
      <span class="num">${(row.kills || 0).toLocaleString()}</span>
      <span class="lb-weapons rt">${wepIcons}</span>
    `;
    lbRowsEl.appendChild(el);
  }
}

function syncPendingRunUI() {
  const pending = loadPendingRun();
  if (pendingRunPillEl) {
    if (pending) {
      pendingRunPillEl.innerHTML = `<span>Unrecorded Run &middot;</span><span class="pending-pill-pts">${pending.score.toLocaleString()} pts</span><span class="pending-pill-cta">CLAIM &rarr;</span>`;
      pendingRunPillEl.classList.add("visible");
    } else {
      pendingRunPillEl.classList.remove("visible");
    }
  }
  if (lbPendingBannerEl) {
    if (pending) {
      lbPendingMetaEl.textContent = `Unrecorded Run · ${pending.score.toLocaleString()} pts`;
      if (!lbPendingNameInputEl.value) lbPendingNameInputEl.value = loadSavedHunterName();
      btnLbPendingClaim.disabled = false;
      btnLbPendingClaim.textContent = "CLAIM";
      lbPendingBannerEl.style.display = "flex";
    } else {
      lbPendingBannerEl.style.display = "none";
    }
  }
  if (lbCallsignInputEl && document.activeElement !== lbCallsignInputEl) {
    lbCallsignInputEl.value = loadSavedHunterName();
  }
}

function openLeaderboardModal({ focusPending = false } = {}) {
  hideTooltip();
  trophiesOverlay.classList.remove("visible");
  syncPendingRunUI();
  leaderboardOverlay.classList.add("visible");
  refreshLeaderboard();
  if (focusPending && lbPendingBannerEl && lbPendingBannerEl.style.display !== "none") {
    setTimeout(() => lbPendingNameInputEl?.focus(), 60);
  }
}

function clearBossBars() {
  bossBarMap.clear();
  bossHudEl.innerHTML = "";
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
  if (trophyCountBadgeEl) trophyCountBadgeEl.textContent = `${unlockedTrophies.size}/${GOTHIC_TROPHIES.length}`;
}

function renderCodexModal(tab = "trophies") {
  tabTrophies.classList.toggle("active", tab === "trophies");
  tabRelics.classList.toggle("active", tab === "relics");
  if (tabBestiary) tabBestiary.classList.toggle("active", tab === "bestiary");
  trophiesListEl.style.display = tab === "trophies" ? "grid" : "none";
  relicCodexListEl.style.display = tab === "relics" ? "grid" : "none";
  if (bestiaryListEl) bestiaryListEl.style.display = tab === "bestiary" ? "grid" : "none";

  const seenEnemies = BESTIARY_ENTRIES.filter((b) => (bestiaryKills[b.id] || 0) > 0).length;
  trophiesSubEl.textContent = tab === "trophies"
    ? `${unlockedTrophies.size} / ${GOTHIC_TROPHIES.length} Trophies Unlocked`
    : tab === "relics"
    ? `${discoveredRelics.size} / ${RELIC_DEFS.length} Relics Discovered`
    : `${seenEnemies} / ${BESTIARY_ENTRIES.length} Foes Cataloged`;

  if (tab === "bestiary" && bestiaryListEl) {
    bestiaryListEl.innerHTML = "";
    for (const b of BESTIARY_ENTRIES) {
      const kills = bestiaryKills[b.id] || 0;
      const seen = kills > 0;
      const el = document.createElement("div");
      el.className = seen ? "trophy-card bestiary-card unlocked" : "trophy-card bestiary-card silhouette";
      const preview = atlas.enemyPreviewUrls?.[b.id] || atlas.iconUrls.ui_skull;
      el.innerHTML = `
        <img class="px-icon" src="${preview}" alt="" />
        <div>
          <div class="bestiary-meta">
            <span class="trophy-card-name">${seen ? b.name : "???"}</span>
            <span class="bestiary-kills">${seen ? `${kills.toLocaleString()} slain` : b.tier}</span>
          </div>
          <div class="trophy-card-desc">${seen ? b.tip : "Slay in combat to record weaknesses."}</div>
        </div>
      `;
      bestiaryListEl.appendChild(el);
    }
    return;
  }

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
  const groups = [
    { key: "common", label: "Common Relics" },
    { key: "rare", label: "Rare Relics" },
    { key: "cursed", label: "Cursed Offerings" },
    { key: "mythic", label: "Boss Mythics" },
  ];
  for (const grp of groups) {
    const list = RELIC_DEFS.filter((r) => r.rarity === grp.key);
    for (const r of list) {
      const found = discoveredRelics.has(r.id);
      const isMythicHidden = r.rarity === "mythic" && !found;
      const el = document.createElement("div");
      el.className = found
        ? `trophy-card unlocked ${r.rarity === "mythic" ? "rarity-mythic" : r.rarity === "cursed" ? "rarity-cursed" : ""}`
        : `trophy-card ${isMythicHidden ? "silhouette" : ""}`;
      const name = isMythicHidden ? "??? [Boss Mythic]" : `${r.name} · ${grp.key.toUpperCase()}`;
      const desc = isMythicHidden ? `Slay ${r.bossSource} to claim this Mythic Relic.` : r.shortHook;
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
}

function openTrophiesModal() {
  renderCodexModal("trophies");
  trophiesOverlay.classList.add("visible");
}

const CHAPTER_NUMS = Object.freeze({ forest: "I.", crypt: "II.", tundra: "III." });

function buildTitleSelectors() {
  stageGridEl.innerHTML = "";
  for (const st of Object.values(GOTHIC_STAGES)) {
    const rec = stageRecords[st.id];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = st.id === selectedStage ? "chapter-item active" : "chapter-item";
    btn.dataset.stage = st.id;
    const hasRec = rec && (rec.bestTime > 0 || rec.bestKills > 0);
    const recordHtml = hasRec
      ? `<div class="chapter-record"><span class="rec-pair">${statIcon("clock", { size: 11 })}${formatTime(rec.bestTime || 0)}</span><span class="rec-pair">${statIcon("skull", { size: 11 })}${rec.bestKills || 0}</span></div>`
      : "";
    btn.innerHTML = `
      <span class="chapter-pointer" aria-hidden="true"></span>
      <span class="chapter-row">
        <span class="chapter-num">${CHAPTER_NUMS[st.id] || "I."}</span>
        <span class="chapter-name">${st.name}</span>
      </span>
      <span class="chapter-meta">
        <span class="chapter-sub">${st.subtitle}</span>
        ${recordHtml}
      </span>
    `;
    btn.addEventListener("mouseenter", () => audio.playUiTick());
    btn.addEventListener("click", () => {
      audio.unlock();
      audio.playUiTick();
      if (selectedDaily) selectedDaily = false;
      selectedStage = st.id;
      renderer.setStageTheme(selectedStage);
      syncTitleSelectors();
    });
    stageGridEl.appendChild(btn);
  }

  // Hunter Class Selectors (4 Distinct Animated Classes — P1 & P2 independent in Co-op!)
  const buildHunterRow = (container, isP2) => {
    if (!container) return;
    container.innerHTML = "";
    for (const hid of HUNTER_ORDER) {
      const h = HUNTER_BY_ID[hid];
      const spr = atlas.hunters?.[hid];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "hunter-portrait-btn";
      btn.dataset.hunter = hid;
      btn.style.setProperty("--hunter-accent", h.accent);
      btn.title = `${h.name} — ${h.passiveShort}`;
      btn.innerHTML = `<img src="${spr?.previewUrl || ""}" alt="${h.name}" />`;
      btn.addEventListener("mouseenter", () => audio.playUiTick());
      btn.addEventListener("click", () => {
        audio.unlock();
        audio.playUiTick();
        if (isP2) {
          selectedP2Hunter = hid;
        } else {
          selectedHunter = hid;
          renderer.setTitleHunter(selectedHunter);
        }
        syncTitleSelectors();
      });
      container.appendChild(btn);
    }
  };
  buildHunterRow(hunterStripEl, false);
  buildHunterRow(hunterStripP2El, true);
  renderer.setTitleHunter(selectedHunter);

  if (modeRowEl) {
    modeRowEl.innerHTML = "";
    const modes = [
      { id: "solo", label: "SOLO" },
      { id: "coop", label: "2P CO-OP" },
      { id: "daily", label: "DAILY" },
    ];
    for (const m of modes) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `seal-btn${m.id === "coop" ? " coop-seal" : ""}${m.id === "daily" ? " daily-seal" : ""}`;
      btn.dataset.mode = m.id;
      btn.innerHTML = `<span>${m.label}</span>`;
      btn.addEventListener("mouseenter", () => audio.playUiTick());
      btn.addEventListener("click", () => {
        audio.unlock();
        audio.playUiTick();
        selectedCoop = m.id === "coop";
        selectedDaily = m.id === "daily";
        if (selectedDaily) {
          const daily = getDailyTrialConfig();
          selectedStage = daily.stage;
          renderer.setStageTheme(selectedStage);
        }
        syncTitleSelectors();
      });
      modeRowEl.appendChild(btn);
    }
  }

  diffRowEl.innerHTML = "";
  for (const df of Object.values(GOTHIC_DIFFICULTIES)) {
    const seal = document.createElement("button");
    seal.type = "button";
    seal.className = df.id === selectedDifficulty ? "seal-btn active" : "seal-btn";
    seal.dataset.diff = df.id;
    const ico = df.id === "nightmare" ? statIcon("flame", { size: 13 }) : statIcon("skull", { size: 13 });
    seal.innerHTML = `${ico}<span>${df.name}</span>`;
    seal.addEventListener("mouseenter", () => audio.playUiTick());
    seal.addEventListener("click", () => {
      audio.unlock();
      audio.playUiTick();
      selectedDifficulty = df.id;
      saveDifficultyPref(selectedDifficulty);
      syncTitleSelectors();
    });
    diffRowEl.appendChild(seal);
  }
  syncTrophyBadge();
}

function updatePadStatusBanner() {
  if (!coopPadStatusEl) return;
  const assign = gamepads.getAssignment(selectedCoop);
  if (!selectedCoop) {
    coopPadStatusEl.innerHTML = assign.connectedCount > 0
      ? `<span class="pad-chip p1">● XBOX CONTROLLER READY</span>`
      : ``;
    return;
  }
  if (assign.connectedCount >= 2) {
    coopPadStatusEl.innerHTML = `<span class="pad-chip p1">● P1 XBOX PAD 1</span><span class="pad-dot">&middot;</span><span class="pad-chip p2">● P2 XBOX PAD 2</span>`;
  } else if (assign.connectedCount === 1) {
    coopPadStatusEl.innerHTML = `<span class="pad-chip p1">P1 WASD</span><span class="pad-dot">&middot;</span><span class="pad-chip p2">● P2 XBOX PAD 1</span>`;
  } else {
    coopPadStatusEl.innerHTML = `<span class="pad-chip p1">P1 WASD</span><span class="pad-dot">&middot;</span><span class="pad-chip p2">P2 ARROWS / CONNECT XBOX PAD</span>`;
  }
}

function syncTitleSelectors() {
  const daily = selectedDaily ? getDailyTrialConfig() : null;
  const activeStage = daily ? daily.stage : selectedStage;
  const activeDiff = daily ? daily.difficulty : selectedDifficulty;

  stageGridEl.classList.toggle("daily-locked", Boolean(daily));
  stageGridEl.querySelectorAll(".chapter-item").forEach((el) => {
    el.classList.toggle("active", el.dataset.stage === activeStage);
  });
  if (modeRowEl) {
    const activeMode = selectedDaily ? "daily" : selectedCoop ? "coop" : "solo";
    modeRowEl.querySelectorAll(".seal-btn").forEach((el) => {
      el.classList.toggle("active", el.dataset.mode === activeMode);
    });
  }
  if (hunterStripEl) {
    hunterStripEl.querySelectorAll(".hunter-portrait-btn").forEach((el) => {
      el.classList.toggle("active", el.dataset.hunter === selectedHunter);
    });
  }
  if (hunterP2GroupEl) {
    hunterP2GroupEl.style.display = selectedCoop ? "flex" : "none";
  }
  if (hunterP1LabelEl) {
    hunterP1LabelEl.textContent = selectedCoop ? "P1" : "HUNTER";
  }
  if (hunterStripP2El) {
    hunterStripP2El.querySelectorAll(".hunter-portrait-btn").forEach((el) => {
      el.classList.toggle("active", el.dataset.hunter === selectedP2Hunter);
    });
  }
  if (hunterDescEl) {
    const h = HUNTER_BY_ID[selectedHunter] || HUNTER_BY_ID.lanternward;
    const statsHtml = String(h.passiveShort || "")
      .split("·")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => `<span class="hd-stat">${s}</span>`)
      .join(`<span class="hd-dot">&middot;</span>`);
    const dashParts = String(h.dashShort || "").split(":");
    const dashLabel = (dashParts[0] || "Dash").trim();
    const dashText = dashParts.slice(1).join(":").trim();
    hunterDescEl.innerHTML = `
      <div class="hd-line hd-primary"><strong class="hd-name" style="color:${h.accent}">${h.name.toUpperCase()}</strong><span class="hd-stats">${statsHtml}</span></div>
      <div class="hd-line hd-dash"><span class="hd-dash-tag">${dashLabel}</span><span class="hd-dash-sep">&mdash;</span><span class="hd-dash-desc">${dashText}</span></div>
    `;
  }
  if (dailyBriefEl) {
    if (daily) {
      const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
      const parts = String(daily.dateKey || "").split("-");
      const mon = MONTHS[Math.max(0, (Number(parts[1]) || 1) - 1)] || "DAY";
      const dayNum = Number(parts[2]) || 1;
      const mutHtml = (daily.mutators || [])
        .map((m) => typeof m === "string" ? DAILY_MUTATOR_BY_ID[m] : m)
        .filter(Boolean)
        .map((m) => `<div class="daily-mutator-chip"><span class="dm-name" style="color:${m.color || "#FF8C98"}">${m.name}</span><span class="dm-sep">&mdash;</span><span class="dm-sub">${m.short}</span></div>`)
        .join("");
      dailyBriefEl.innerHTML = `<div class="daily-brief-head">${mon} ${dayNum} TRIAL &middot; ${String(daily.difficulty || "hard").toUpperCase()}</div><div class="daily-mutator-row">${mutHtml}</div>`;
      dailyBriefEl.style.display = "flex";
    } else {
      dailyBriefEl.style.display = "none";
    }
  }
  diffRowEl.style.display = daily ? "none" : "flex";
  diffHintEl.style.display = daily ? "none" : "flex";
  diffRowEl.querySelectorAll(".seal-btn").forEach((el) => {
    el.classList.toggle("active", el.dataset.diff === activeDiff);
  });
  const df = GOTHIC_DIFFICULTIES[activeDiff] || GOTHIC_DIFFICULTIES.hard;
  diffHintEl.innerHTML = `
    <span class="stat-pair">${statIcon("heart", { size: 12 })}<span>${df.hp}</span></span>
    <span class="stat-pair">${statIcon("sword", { size: 12 })}<span>${df.dmg}</span></span>
    <span class="stat-pair">${statIcon("skull", { size: 12 })}<span>${df.swarm}</span></span>
  `;
  updatePadStatusBanner();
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
  if (core.sim.ext?.starterDraft?.active) {
    renderArmamentDraft();
  }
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
    ${desc ? `<div class="tt-desc">${desc}</div>` : ""}
  `;
  gothicTooltipEl.classList.add("visible");
  gothicTooltipEl.setAttribute("aria-hidden", "false");
  const rect = targetEl.getBoundingClientRect();
  const ttW = gothicTooltipEl.offsetWidth || 220;
  const ttH = gothicTooltipEl.offsetHeight || 44;
  const isCompact = !stats && !desc;
  let left = rect.right + 10;
  let top = isCompact ? (rect.top + (rect.height - ttH) * 0.5) : rect.top;
  if (left + ttW > window.innerWidth - 12) {
    if (rect.left - ttW - 10 >= 12) {
      left = rect.left - ttW - 10;
    } else {
      left = Math.max(12, Math.min(window.innerWidth - ttW - 12, rect.left + rect.width * 0.5 - ttW * 0.5));
      top = rect.top - ttH - 10;
    }
  }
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

// Enhance concise relic stat strings with crisp inline SVG stat icons (no redundant words, crimson cursed downsides)
function formatRelicStatHtml(text, iconSize = 12, { isCursed = false } = {}) {
  if (!text) return "";
  const escapeHtml = (str) => String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const iconize = (seg, riskMode = false) => {
    const esc = escapeHtml(seg.trim());
    if (riskMode) {
      return esc
        .replace(/\bMax HP\b/g, () => `${statIcon("heart", { size: iconSize, color: "#FF6B7A" })} Max HP`)
        .replace(/✦/g, () => statIcon("soul", { size: iconSize }));
    }
    return esc.replace(
      /\b(Armor|Area|Crit DMG|Weapon DMG|DMG|Dash CD|Souls)\b|✦/g,
      (match) => {
        switch (match) {
          case "Armor": return statIcon("shield", { size: iconSize });
          case "Area": return statIcon("target", { size: iconSize });
          case "Crit DMG": return "Crit DMG";
          case "Weapon DMG": return statIcon("sword", { size: iconSize });
          case "DMG": return statIcon("sword", { size: iconSize });
          case "Dash CD": return `${statIcon("dodge", { size: iconSize })} CD`;
          case "Souls": return statIcon("soul", { size: iconSize });
          case "✦": return statIcon("soul", { size: iconSize });
          default: return match;
        }
      }
    );
  };

  const parts = String(text).split(/\s*·\s*/);
  return parts.map((part, idx) => {
    const looksDownside = (isCursed && idx > 0) || /^-\d+%\s*Max HP/i.test(part.trim()) || /halved|Aggression/i.test(part);
    if (looksDownside) {
      return `<span class="cursed-risk">${iconize(part, true)}</span>`;
    }
    return `<span>${iconize(part, false)}</span>`;
  }).join('<span class="stat-mid-dot">&middot;</span>');
}

let lastShopPurchasedKey = "";

// --- Atmospheric Reliquary Chest Cinematic (~2.4s, skippable via Space/Click) ---
function openChestModal(pc) {
  hideTooltip();
  // Always resolve authoritative rarity from RELIC_BY_ID so visual tier can never mismatch rolled Relic!
  const relic = pc.relic?.id ? (RELIC_BY_ID[pc.relic.id] || pc.relic) : (pc.relic || null);
  const rarity = relic ? (relic.rarity || "common") : "common";
  const tier = pc.tier || (rarity === "mythic" ? "boss" : rarity === "rare" ? "rare" : "standard");
  const chestSet = atlas.chestUrls[tier] || atlas.chestUrls.standard;

  // Build 23-slot borderless horizontal roulette strip with winner placed at slot 18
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
      <div class="reel-icon-glow">
        <img class="px-icon" src="${atlas.iconUrls[s.id] || atlas.iconUrls.ui_chest}" alt="" />
      </div>
      <span>${s.name}</span>
    </div>
  `).join("");
  casinoReelTrackEl.style.transform = "translateX(0px)";

  // Populate Borderless Floating Relic Reveal (zero boxed modal, zero duplicate "DOUBLE BLESSING")
  const nextCount = pc.nextCount || (relic ? ((core.sim.ext?.relicCounts?.[relic.id] || 0) + 1) : 1);
  const stackInfo = relic ? getRelicStackSummary(relic.id, nextCount) : null;
  const rarityLabel = relic
    ? (rarity === "mythic" ? "BOSS MYTHIC" : rarity === "cursed" ? "CURSED RELIC" : rarity === "rare" ? "RARE RELIC" : "COMMON RELIC")
    : "SOUL TREASURY";

  if (pc.jackpot) {
    chestEyebrowEl.className = "chest-eyebrow jackpot";
    chestEyebrowEl.textContent = "★ DOUBLE BLESSING";
    chestSubRarityEl.textContent = rarityLabel;
  } else {
    chestEyebrowEl.className = `chest-eyebrow ${rarity}`;
    chestEyebrowEl.textContent = rarityLabel;
    chestSubRarityEl.textContent = "";
  }

  chestIconHaloEl.className = `chest-icon-halo ${rarity}`;
  chestRelicIconEl.src = relic ? (atlas.iconUrls[relic.id] || atlas.iconUrls.ui_chest) : atlas.iconUrls.ui_soul;
  chestRelicNameEl.textContent = relic
    ? (nextCount > 1 ? `${relic.name} ×${nextCount}` : relic.name)
    : "SOUL CACHE";
  chestRelicStatEl.innerHTML = stackInfo
    ? formatRelicStatHtml(stackInfo.current, 14, { isCursed: rarity === "cursed" })
    : formatRelicStatHtml("Bonus Souls claimed.", 14);
  chestRelicNextEl.textContent = relic && nextCount > 1 && stackInfo?.next ? stackInfo.next : "";

  // Clean muted-gold inline payout strip (zero yellow boxes!)
  const payouts = [];
  if (pc.soulsGained > 0) {
    payouts.push(`<span class="payout-item">${statIcon("soul", { size: 13 })}<span>+${pc.soulsGained}</span></span>`);
  }
  if (pc.jackpot && pc.jackpotWeapon) {
    const wName = GOTHIC_WEAPONS[pc.jackpotWeapon.id]?.name || pc.jackpotWeapon.id;
    payouts.push(`<span class="payout-item">${statIcon("crown", { size: 13 })}<span>${wName} ${pc.jackpotWeapon.fromLevel} &rarr; ${pc.jackpotWeapon.toLevel}</span></span>`);
  }
  chestPayoutStripEl.innerHTML = payouts.join('<span class="payout-sep">&middot;</span>');

  // Stage 1 setup: closed shaking chest
  casinoChestImgEl.src = chestSet.closed;
  casinoChestWrapEl.style.display = "flex";
  casinoChestWrapEl.className = "reliquary-chest-wrap shaking";
  casinoReelWrapEl.classList.remove("visible");
  chestRevealEl.classList.remove("revealed");
  chestIconHaloEl.classList.remove("dissolving");
  if (btnDiscardChest) btnDiscardChest.classList.toggle("hidden", !relic);
  casinoSkipHintEl.style.display = "block";
  const salvageSouls = relic ? (RELIC_SALVAGE_BY_RARITY[rarity] || RELIC_SALVAGE_BY_RARITY.common) : 0;

  // Celebratory golden Soul coin arcs rising gracefully out of the open chest
  const sx = window.innerWidth * 0.5;
  const sy = window.innerHeight * 0.54;
  const coinCount = pc.jackpot ? 16 : 11;
  const coins = [];
  for (let i = 0; i < coinCount; i++) {
    const spreadX = (Math.random() - 0.5) * 340;
    const peakY = sy - 110 - Math.random() * 145;
    coins.push({
      sx, sy,
      cx: sx + spreadX * 0.55,
      cy: peakY,
      tx: sx + spreadX * 1.15,
      ty: sy + 55 + Math.random() * 45,
      delay: 0.62 + i * 0.055,
      dur: 0.72,
      progress: -1,
      arrived: false,
    });
  }

  chestCinematic = {
    pc,
    tier,
    rarity,
    salvageSouls,
    jackpot: Boolean(pc.jackpot),
    elapsed: 0,
    stage: 1, // 1: Shake -> 2: Lid Pop & Coins -> 3: Roulette -> 4: Floating Reveal
    lastTickStep: -1,
    lastReelSlot: -1,
    lockTime: 0,
    winIdx,
    coins,
    displayedSouls: pc.prevSouls ?? Math.max(0, (core.sim.ext?.souls || 0) - pc.soulsGained),
    targetSouls: core.sim.ext?.souls || 0,
    revealed: false,
    discarding: false,
    discardStart: 0,
    discardSparks: null,
  };

  pressed.clear();
  resetTouchJoystick();
  document.body.classList.add("chest-active");
  chestOverlay.classList.add("visible");
}

function revealChestCardNow() {
  if (!chestCinematic || chestCinematic.revealed) return;
  const cc = chestCinematic;
  cc.revealed = true;
  cc.stage = 4;
  cc.elapsed = Math.max(cc.elapsed, 2.4);
  if (!cc.lockTime) cc.lockTime = cc.elapsed;
  const chestSet = atlas.chestUrls[cc.tier] || atlas.chestUrls.standard;
  casinoChestImgEl.src = chestSet.open;
  casinoChestWrapEl.style.display = "none";
  casinoReelWrapEl.classList.remove("visible");
  chestRevealEl.classList.add("revealed");
  casinoSkipHintEl.style.display = "none";
  if (core.sim.ext) hudSoulsEl.textContent = String(core.sim.ext.souls);
  audio.playJackpot(cc.rarity, cc.jackpot);
}

function stepChestCinematic(dt) {
  if (!chestCinematic) return;
  const cc = chestCinematic;
  cc.elapsed += dt;
  const t = cc.elapsed;

  // Stage 1 (0.0s - 0.60s): Accelerating tremble + ratchet ticks
  if (t < 0.60) {
    const tickStep = Math.floor(t * (7 + t * 15));
    if (tickStep > cc.lastTickStep) {
      cc.lastTickStep = tickStep;
      audio.playCasinoTick(0.85 + t * 0.85);
    }
    return;
  }

  // Stage 2 (0.60s): Lid Pop + Cathedral Light Shaft + Shockwave Ring + Gold Coin Arcs
  if (cc.stage < 2) {
    cc.stage = 2;
    const chestSet = atlas.chestUrls[cc.tier] || atlas.chestUrls.standard;
    casinoChestImgEl.src = chestSet.open;
    casinoChestWrapEl.className = "reliquary-chest-wrap burst";
    audio.playChestBoom(cc.rarity);
  }

  // Animate arcing golden Soul coins
  for (let i = 0; i < cc.coins.length; i++) {
    const cn = cc.coins[i];
    if (t >= cn.delay) {
      cn.progress = Math.min(1, (t - cn.delay) / cn.dur);
      if (cn.progress >= 1 && !cn.arrived) {
        cn.arrived = true;
        audio.playCoinClink();
      }
    }
  }

  // Stage 3 (0.80s - 2.15s): Borderless Feathered Horizontal Roulette Reel
  if (t >= 0.80 && cc.stage < 3) {
    cc.stage = 3;
    if (cc.pc.relic) {
      casinoChestWrapEl.classList.add("compact");
      casinoReelWrapEl.classList.add("visible");
      casinoReelLabelEl.textContent = cc.rarity === "mythic"
        ? "BOSS MYTHIC"
        : cc.rarity === "rare"
        ? "RARE RELIQUARY"
        : cc.rarity === "cursed"
        ? "CURSED RELIQUARY"
        : "UNSEALING RELIQUARY";
    } else {
      revealChestCardNow();
      return;
    }
  }

  if (cc.stage === 3 && !cc.revealed) {
    const reelDur = 1.35;
    const u = Math.max(0, Math.min(1, (t - 0.80) / reelDur));
    const eased = 1 - Math.pow(1 - u, 4);
    const slotW = 94; // 82px slot + 12px gap
    const winCenter = cc.winIdx * slotW + 41;
    const winW = casinoReelWrapEl.querySelector(".reliquary-reel-window")?.clientWidth || 640;
    const targetX = -(winCenter - winW * 0.5);
    const curX = targetX * eased;
    casinoReelTrackEl.style.transform = `translateX(${curX.toFixed(1)}px)`;

    const curSlot = Math.floor(Math.abs(curX) / slotW);
    if (curSlot !== cc.lastReelSlot) {
      cc.lastReelSlot = curSlot;
      audio.playCasinoTick(1.0 + u * 0.9);
    }

    if (u >= 1) {
      if (!cc.lockTime) cc.lockTime = t;
      const winnerSlot = casinoReelTrackEl.querySelector(".winner-slot");
      if (winnerSlot) winnerSlot.classList.add("winner");
      if (t >= 2.40) revealChestCardNow();
    }
  }
}

function skipOrClaimChest() {
  if (!chestCinematic || chestCinematic.discarding) return;
  if (!chestCinematic.revealed) {
    if (chestCinematic.elapsed >= 0.45) {
      revealChestCardNow();
    }
    return;
  }
  claimChest();
}

function claimChest() {
  if (!core.sim.ext?.pendingChest || chestCinematic?.discarding) return;
  hideTooltip();
  const res = core.claimPendingRelic();
  chestCinematic = null;
  chestIconHaloEl.classList.remove("dissolving");
  document.body.classList.remove("chest-active");
  chestOverlay.classList.remove("visible");
  chestRevealEl.classList.remove("revealed");
  casinoReelWrapEl.classList.remove("visible");
  if (res?.granted) {
    discoverRelic(res.granted.id);
    if (res.granted.rarity === "mythic") unlockTrophy("mythic_bearer");
  }
  if (res?.jackpotWeapon) {
    const wName = GOTHIC_WEAPONS[res.jackpotWeapon.id]?.name || res.jackpotWeapon.id;
    showRibbon("DOUBLE BLESSING", `${wName} upgraded to Lv. ${res.jackpotWeapon.toLevel}`, "#F5C451", 3.0);
  }
  renderedRelicKey = "";
  renderedLoadoutKey = "";
  lastFrameMs = performance.now();
  updateHud(core.snapshot());
}

function discardChest({ immediate = false } = {}) {
  if (!chestCinematic || !chestCinematic.revealed || chestCinematic.discarding) return null;
  if (!core.sim.ext?.pendingChest || !chestCinematic.pc?.relic) return null;
  chestCinematic.discarding = true;
  hideTooltip();
  audio.playRelicDiscard();
  chestIconHaloEl.classList.add("dissolving");

  // Burst crisp ash-gold sparks from the Relic icon on Canvas during the 180ms dissolve
  const rect = chestIconHaloEl.getBoundingClientRect();
  const ox = rect.width ? (rect.left + rect.width * 0.5) : (window.innerWidth * 0.5);
  const oy = rect.height ? (rect.top + rect.height * 0.5) : (window.innerHeight * 0.42);
  const sparks = [];
  const palette = ["#F5C451", "#FFF3C4", "#D8CFC0", "#E03E4F", "#9AA7B8"];
  for (let i = 0; i < 20; i++) {
    const ang = (Math.PI * 2 * i) / 20 + (Math.random() - 0.5) * 0.35;
    const spd = 95 + Math.random() * 190;
    sparks.push({
      x: ox + (Math.random() - 0.5) * 20,
      y: oy + (Math.random() - 0.5) * 20,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 35,
      sz: i % 3 === 0 ? 3 : 2,
      col: palette[i % palette.length],
      a: 0.78 + Math.random() * 0.22,
    });
  }
  chestCinematic.discardStart = chestCinematic.elapsed;
  chestCinematic.discardSparks = sparks;

  const finishDiscard = () => {
    if (!core.sim.ext?.pendingChest) return null;
    const res = core.discardPendingRelic();
    chestCinematic = null;
    chestIconHaloEl.classList.remove("dissolving");
    document.body.classList.remove("chest-active");
    chestOverlay.classList.remove("visible");
    chestRevealEl.classList.remove("revealed");
    casinoReelWrapEl.classList.remove("visible");
    if (res?.salvageSouls > 0) {
      soulPulseTimer = 0.3;
      soulReadoutEl.classList.add("pulse");
    }
    if (res?.jackpotWeapon) {
      const wName = GOTHIC_WEAPONS[res.jackpotWeapon.id]?.name || res.jackpotWeapon.id;
      showRibbon("DOUBLE BLESSING", `${wName} Lv. ${res.jackpotWeapon.toLevel} · Salvaged +${res.salvageSouls} ✦`, "#F5C451", 3.0);
    }
    renderedRelicKey = "";
    renderedLoadoutKey = "";
    lastFrameMs = performance.now();
    updateHud(core.snapshot());
    return res;
  };

  if (immediate) return finishDiscard();
  setTimeout(finishDiscard, 180);
  return { pending: true };
}

// --- The Hollow Market (Full-Screen Atmospheric Sanctuary) ---
function openShopModal() {
  setMode("shop");
  pressed.clear();
  resetTouchJoystick();
  shopElapsedSec = 0;
  lastShopPurchasedKey = "";
  peddlerQuipEl.textContent = `"${PEDDLER_QUIPS[Math.floor(Math.random() * PEDDLER_QUIPS.length)]}"`;
  shopFeedbackEl.textContent = "";
  renderShopModal();
  drawPeddlerBanner(peddlerCanvas, 0);
  shopOverlay.classList.add("visible");
}

function renderShopModal() {
  const sim = core.sim;
  const ext = sim.ext;
  flushBestiaryKills(ext);
  if (!ext || !ext.shop) return;
  const shop = ext.shop;

  const totalStacks = getOwnedRelicEntries(ext).reduce((acc, e) => acc + e.count, 0);
  const curIdx = STAGE_ORDER.indexOf(sim.stageId);
  const nextStageId = STAGE_ORDER[(curIdx + 1) % STAGE_ORDER.length];
  const nextStage = GOTHIC_STAGES[nextStageId] || GOTHIC_STAGES.crypt;
  const clearedTotal = ext.stagesCleared + 1;
  const romanCleared = toRoman(clearedTotal);
  const isVictoryMilestone = clearedTotal === 3;

  shopLoopBadgeEl.textContent = isVictoryMilestone
    ? "DESCENT COMPLETE · ENTER ENDLESS"
    : `STAGE ${romanCleared} CLEARED`;

  shopTelemetryEl.innerHTML = ext.coop && ext.p2
    ? `
    <span class="market-stat-item souls">${statIcon("soul", { size: 14 })}<span>${ext.souls}</span></span>
    <span class="market-stat-sep"></span>
    <span class="market-stat-item">${statIcon("heart", { size: 13 })}<span>P1 ${Math.ceil(sim.player.hp)}/${Math.ceil(sim.player.maxHp)}</span></span>
    <span class="market-stat-sep"></span>
    <span class="market-stat-item" style="color:var(--teal)">${statIcon("heart", { size: 13 })}<span>P2 ${Math.ceil(ext.p2.hp)}/${Math.ceil(ext.p2.maxHp)}</span></span>
    <span class="market-stat-sep"></span>
    <span class="market-stat-item">${statIcon("crown", { size: 13 })}<span>${totalStacks} Relics</span></span>
  `
    : `
    <span class="market-stat-item souls">${statIcon("soul", { size: 14 })}<span>${ext.souls}</span></span>
    <span class="market-stat-sep"></span>
    <span class="market-stat-item">${statIcon("heart", { size: 13 })}<span>${Math.ceil(sim.player.hp)} / ${Math.ceil(sim.player.maxHp)}</span></span>
    <span class="market-stat-sep"></span>
    <span class="market-stat-item">${statIcon("crown", { size: 13 })}<span>${totalStacks} Relics</span></span>
  `;

  shopDescendLabelEl.textContent = clearedTotal >= 3
    ? `ENDLESS DESCENT: ${nextStage.name.toUpperCase()}`
    : `DESCEND TO ${nextStage.name.toUpperCase()}`;

  // 3 Floating Borderless Relic Pedestals (infinite stacking; excludes Boss Mythics & Cursed)
  shopRelicGridEl.innerHTML = "";
  shop.relics.forEach((slot, idx) => {
    const def = RELIC_BY_ID[slot.relicId];
    if (!def) return;
    const owned = ext.relicCounts?.[def.id] || 0;
    const stackPreview = getRelicStackSummary(def.id, owned + 1);
    const unaffordable = !slot.sold && ext.souls < slot.price;
    const justBought = lastShopPurchasedKey === `std_${idx}`;
    const card = document.createElement("button");
    card.type = "button";
    card.className = `market-pedestal ${def.rarity} ${slot.sold ? "sold" : ""} ${unaffordable ? "unaffordable" : ""} ${justBought ? "just-bought" : ""}`;
    card.disabled = slot.sold;
    card.innerHTML = `
      ${owned > 0 ? `<span class="pedestal-owned">×${owned}</span>` : ""}
      <span class="pedestal-rarity">${def.rarity}</span>
      <div class="pedestal-halo">
        <img class="px-icon" src="${atlas.iconUrls[def.id] || atlas.iconUrls.ui_chest}" alt="" />
      </div>
      <div class="pedestal-name">${def.name}</div>
      <div class="pedestal-stat">${formatRelicStatHtml(owned > 0 ? stackPreview.current : def.shortHook, 11)}</div>
      <span class="pedestal-price">${slot.sold ? "CLAIMED" : `${statIcon("soul", { size: 12 })}<span>${slot.price}</span>`}</span>
      ${slot.sold ? `<span class="pedestal-claimed-seal">CLAIMED</span>` : ""}
    `;
    if (!slot.sold) {
      card.addEventListener("mouseenter", () => audio.playUiTick());
    }
    card.addEventListener("click", () => {
      const r = core.shopBuyRelic(idx);
      if (r.ok) {
        shopPurchasesInRun++;
        lastShopPurchasedKey = `std_${idx}`;
        discoverRelic(r.relic.id);
        audio.playShopBuy();
        if (shopPurchasesInRun >= 3) unlockTrophy("hollow_patron");
        shopFeedbackEl.textContent = r.count > 1 ? `Stacked ${r.relic.name} (×${r.count})` : `Claimed ${r.relic.name}`;
        renderedRelicKey = "";
        renderShopModal();
      } else if (r.reason === "souls") {
        triggerDenyShake(card, `Need ${slot.price - ext.souls} more Souls.`);
      }
    });
    shopRelicGridEl.appendChild(card);
  });

  // Dedicated Cursed Offering Pedestal (eerie ambient glow + delicate SVG corner brackets)
  shopCursedSlotEl.innerHTML = "";
  if (shop.cursed) {
    const cSlot = shop.cursed;
    const def = RELIC_BY_ID[cSlot.relicId];
    if (def) {
      const owned = ext.relicCounts?.[def.id] || 0;
      const stackPreview = getRelicStackSummary(def.id, owned + 1);
      const unaffordable = !cSlot.sold && ext.souls < cSlot.price;
      const justBought = lastShopPurchasedKey === "cursed";
      const card = document.createElement("button");
      card.type = "button";
      card.className = `market-pedestal cursed ${cSlot.sold ? "sold" : ""} ${unaffordable ? "unaffordable" : ""} ${justBought ? "just-bought" : ""}`;
      card.disabled = cSlot.sold;
      card.innerHTML = `
        <svg class="cursed-bracket tl" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1 9V2L2 1H9" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>
        <svg class="cursed-bracket tr" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1 1H8L9 2V9" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>
        <svg class="cursed-bracket bl" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1 1V8L2 9H9" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>
        <svg class="cursed-bracket br" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1 9H8L9 8V1" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>
        ${owned > 0 ? `<span class="pedestal-owned">×${owned}</span>` : ""}
        <span class="pedestal-rarity">CURSED</span>
        <div class="pedestal-halo">
          <img class="px-icon" src="${atlas.iconUrls[def.id] || atlas.iconUrls.ui_chest}" alt="" />
        </div>
        <div class="pedestal-name">${def.name}</div>
        <div class="pedestal-stat">${formatRelicStatHtml(owned > 0 ? stackPreview.current : def.shortHook, 11, { isCursed: true })}</div>
        <span class="pedestal-price">${cSlot.sold ? "BOUND" : `${statIcon("soul", { size: 12 })}<span>${cSlot.price}</span>`}</span>
        ${cSlot.sold ? `<span class="pedestal-claimed-seal">BOUND</span>` : ""}
      `;
      if (!cSlot.sold) {
        card.addEventListener("mouseenter", () => audio.playUiTick());
      }
      card.addEventListener("click", () => {
        const r = core.shopBuyCursed();
        if (r.ok) {
          shopPurchasesInRun++;
          lastShopPurchasedKey = "cursed";
          discoverRelic(r.relic.id);
          audio.playJackpot("cursed", false);
          if (shopPurchasesInRun >= 3) unlockTrophy("hollow_patron");
          shopFeedbackEl.textContent = `Bound ${r.relic.name}${r.count > 1 ? ` ×${r.count}` : ""}`;
          renderedRelicKey = "";
          renderShopModal();
        } else if (r.reason === "souls") {
          triggerDenyShake(card, `Need ${cSlot.price - ext.souls} more Souls.`);
        }
      });
      shopCursedSlotEl.appendChild(card);
    }
  }

  // Compact Sanctum Services Hairline Bar (consistent ✦ N Soul pricing!)
  const p2Full = !(ext.coop && ext.p2) || (ext.p2.hp >= ext.p2.maxHp - 0.5 && !ext.p2.downed);
  const fullHp = sim.player.hp >= sim.player.maxHp - 0.5 && !sim.player.downed && p2Full;
  btnShopHeal.disabled = shop.healBought || fullHp;
  btnShopHeal.classList.toggle("unaffordable", !shop.healBought && !fullHp && ext.souls < shop.healPrice);
  shopHealPriceEl.innerHTML = shop.healBought
    ? "CLAIMED"
    : fullHp
    ? "FULL"
    : `${statIcon("soul", { size: 12 })}<span>${shop.healPrice}</span>`;

  const hasUpgradable = sim.player.weapons.some((w) => w.level < EXT_MAX_WEAPON_LV)
    || Boolean(ext.coop && ext.p2 && ext.p2.weapons.some((w) => w.level < EXT_MAX_WEAPON_LV));
  btnShopWhetstone.disabled = !hasUpgradable;
  btnShopWhetstone.classList.toggle("unaffordable", hasUpgradable && ext.souls < shop.whetstonePrice);
  shopWhetstonePriceEl.innerHTML = hasUpgradable
    ? `${statIcon("soul", { size: 12 })}<span>${shop.whetstonePrice}</span>`
    : "MAXED";
  shopWhetstoneDescEl.textContent = shop.lastUpgradedWeapon
    ? `${GOTHIC_WEAPONS[shop.lastUpgradedWeapon.id]?.name || shop.lastUpgradedWeapon.id} Lv.${shop.lastUpgradedWeapon.level}`
    : "+1 Lv";

  btnShopReroll.disabled = false;
  btnShopReroll.classList.toggle("unaffordable", ext.souls < shop.rerollPrice);
  shopRerollPriceEl.innerHTML = `${statIcon("soul", { size: 12 })}<span>${shop.rerollPrice}</span>`;
}

function descendToNextStage() {
  flushBestiaryKills(core.sim.ext);
  const carry = core.exportCarryOver();
  document.body.classList.remove("chest-active");
  shopOverlay.classList.remove("visible");
  const nextStage = carry.nextStage;
  renderer.setStageTheme(nextStage);
  const now = performance.now();
  const isDailyCarry = Boolean(carry.dailyDateKey);
  const stageSeed = isDailyCarry ? hashSeedString(`duskward-daily-${carry.dailyDateKey}-${carry.nextDescentLevel}`) : 0;

  core = createSim({
    rng: isDailyCarry ? createSeededRng(stageSeed) : Math.random,
    clock0: now,
    stage: nextStage,
    difficulty: core.sim.difficultyId || selectedDifficulty,
    extended: true,
    coop: Boolean(carry.coop),
    hunterId: carry.hunterId || selectedHunter,
    p2HunterId: carry.p2HunterId || selectedP2Hunter,
    dailyMutators: carry.dailyMutators || [],
    dailyDateKey: carry.dailyDateKey || "",
    extRng: isDailyCarry ? createSeededRng(stageSeed ^ 0x9e3779b9) : Math.random,
    carryOver: carry,
    descentLevel: carry.nextDescentLevel,
  });

  lastFrameMs = now;
  pendingPick = null;
  pendingDash = false;
  pendingDashP2 = false;
  pendingInteractP2 = false;
  renderedChoicesKey = "";
  renderedLoadoutKey = "";
  renderedLoadoutKeyP2 = "";
  renderedRelicKey = "";
  for (const k in hudCache) hudCache[k] = null;
  for (const k in hudCacheP2) hudCacheP2[k] = null;
  prevWeaponLvMap.clear();
  for (const w of core.sim.player.weapons) prevWeaponLvMap.set(w.id, w.level);
  prevWeaponLvMapP2.clear();
  if (core.sim.ext?.p2) {
    for (const w of core.sim.ext.p2.weapons) prevWeaponLvMapP2.set(w.id, w.level);
  }
  prevKillsCount = core.sim.kills;
  prevPlayerExp = core.sim.player.exp;
  prevPlayerLevel = core.sim.player.level;
  prevSimState = core.sim.state;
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
  armamentOverlay.classList.remove("visible");
  chestOverlay.classList.remove("visible");
  chestRevealEl.classList.remove("revealed");
  document.body.classList.remove("chest-active");
  document.body.classList.remove("gameover-active");
  document.body.classList.remove("coop-mode");
  shopOverlay.classList.remove("visible");
  gameOverOverlay.classList.remove("visible");
  trophiesOverlay.classList.remove("visible");
  leaderboardOverlay.classList.remove("visible");
  clearBossBars();
  styleHudEl.classList.remove("visible");
  ribbonBannerEl.classList.remove("visible");
  startOverlay.classList.add("visible");
  renderer.setStageTheme(selectedStage);
  renderer.resetJuice(core.sim.player.x, core.sim.player.y);
  buildTitleSelectors();
  syncTitleSelectors();
  refreshReigningHunter();
  syncPendingRunUI();
}

function startRun({ skipIntro = false } = {}) {
  audio.unlock();
  const daily = selectedDaily ? getDailyTrialConfig() : null;
  const runStage = daily ? daily.stage : selectedStage;
  const runDiff = daily ? daily.difficulty : selectedDifficulty;
  const runCoop = daily ? false : selectedCoop;
  const dailyMutIds = daily ? (daily.mutators || []).map((m) => (typeof m === "string" ? m : m.id)) : [];
  renderer.setStageTheme(runStage);
  const now = performance.now();
  core = createSim({
    rng: daily ? createSeededRng(daily.seed) : Math.random,
    clock0: now,
    stage: runStage,
    difficulty: runDiff,
    extended: true,
    coop: runCoop,
    hunterId: selectedHunter,
    p2HunterId: selectedP2Hunter,
    dailyMutators: dailyMutIds,
    dailyDateKey: daily ? daily.dateKey : "",
    extRng: daily ? createSeededRng(`${daily.seed}:ext`) : Math.random,
    descentLevel: 0,
    starterDraft: true,
  });
  document.body.classList.toggle("coop-mode", runCoop);
  banishArmed = false;
  pauseInspectHunter = 0;

  lastFrameMs = now;
  hpGhostFrac = 1;
  hpGhostDelay = 0;
  lastHpFrac = 1;
  hpGhostFracP2 = 1;
  hpGhostDelayP2 = 0;
  lastHpFracP2 = 1;
  if (hpGhostEl) hpGhostEl.style.transform = "scaleX(1)";
  if (hpFillEl) {
    hpFillEl.style.width = "";
    hpFillEl.style.transform = "scaleX(1)";
  }
  if (hpGhostP2El) hpGhostP2El.style.transform = "scaleX(1)";
  if (hpFillP2El) hpFillP2El.style.transform = "scaleX(1)";
  if (vitalityRigEl) vitalityRigEl.classList.remove("low-hp", "downed");
  if (vitalityRigP2El) vitalityRigP2El.classList.remove("low-hp", "downed");
  if (lowHpVignetteEl) lowHpVignetteEl.classList.remove("active");
  if (dashFilamentFillEl) dashFilamentFillEl.style.transform = "scaleX(1)";
  if (dashFilamentTrackEl) dashFilamentTrackEl.classList.add("ready");
  if (dashFilamentFillP2El) dashFilamentFillP2El.style.transform = "scaleX(1)";
  if (dashFilamentTrackP2El) dashFilamentTrackP2El.classList.add("ready");
  if (xpSparkEl) xpSparkEl.classList.remove("visible");
  pendingPick = null;
  pendingDash = false;
  pendingDashP2 = false;
  pendingInteractP2 = false;
  p1MenuCursor = 0;
  p2MenuCursor = 0;
  p1PickedLabel = "";
  p2PickedLabel = "";
  renderedChoicesKey = "";
  renderedLoadoutKey = "";
  renderedLoadoutKeyP2 = "";
  renderedRelicKey = "";
  for (const k in hudCache) hudCache[k] = null;
  for (const k in hudCacheP2) hudCacheP2[k] = null;
  prevWeaponLvMap.clear();
  for (const w of core.sim.player.weapons) prevWeaponLvMap.set(w.id, w.level);
  prevWeaponLvMapP2.clear();
  if (core.sim.ext?.p2) {
    for (const w of core.sim.ext.p2.weapons) prevWeaponLvMapP2.set(w.id, w.level);
  }
  prevKillsCount = core.sim.kills;
  prevPlayerExp = core.sim.player.exp;
  prevPlayerLevel = core.sim.player.level;
  prevSimState = core.sim.state;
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
  leaderboardOverlay.classList.remove("visible");
  clearBossBars();
  pauseOverlay.classList.remove("visible");
  levelUpOverlay.classList.remove("visible");
  armamentOverlay.classList.remove("visible");
  chestOverlay.classList.remove("visible");
  chestRevealEl.classList.remove("revealed");
  document.body.classList.remove("chest-active");
  document.body.classList.remove("gameover-active");
  shopOverlay.classList.remove("visible");
  gameOverOverlay.classList.remove("visible");

  if (skipIntro) {
    setMode("active");
    updateHud(prevSnap);
    if (core.sim.ext?.starterDraft?.active) {
      renderArmamentDraft();
    }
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
      const cnt = core.sim.ext?.relicCounts?.[def.id] || 1;
      const sum = getRelicStackSummary(def.id, cnt);
      el.className = `build-item rarity-${def.rarity}`;
      el.innerHTML = `
        <img class="px-icon" src="${atlas.iconUrls[def.id] || atlas.iconUrls.ui_chest}" alt="" />
        <div class="build-item-info">
          <span class="build-item-name">${def.name}${cnt > 1 ? ` ×${cnt}` : ""}</span>
          <span class="build-item-lv">${def.rarity.toUpperCase()}</span>
        </div>
      `;
      bindTooltip(el, () => ({ name: `${def.name}${cnt > 1 ? ` (×${cnt})` : ""}`, tag: def.rarity.toUpperCase(), stats: sum.current, desc: sum.next }));
    } else {
      const isWeapon = kind === "weapon";
      const meta = isWeapon ? GOTHIC_WEAPONS[item.id] : GOTHIC_PASSIVES[item.id];
      const evolved = isWeapon && core.isWeaponEvolved({ id: item.id, level: item.level, def: ALL_WEAPON_BY_ID[item.id] });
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
    evolved: core.isWeaponEvolved(w),
    dmg: Math.round(dmgMap[w.id] || 0),
  }));
  rows.sort((a, b) => b.dmg - a.dmg);
  const rawTotal = rows.reduce((acc, r) => acc + r.dmg, 0);
  const totalDmg = Math.max(1, rawTotal);
  const maxDmg = Math.max(1, rows[0]?.dmg || 1);
  if (endTotalDmgEl) endTotalDmgEl.textContent = rawTotal > 0 ? `${rawTotal.toLocaleString()} total` : "";

  if (!rows.length) {
    damageChartEl.innerHTML = `<div class="endrun-empty-muted">No armaments drawn.</div>`;
    return;
  }

  const rowEls = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const meta = GOTHIC_WEAPONS[r.id];
    const pct = Math.round((r.dmg / totalDmg) * 100);
    const barScale = Math.max(0.025, r.dmg / maxDmg);
    const isTop = i === 0 && r.dmg > 0;
    const el = document.createElement("div");
    el.className = `endrun-dmg-row${isTop ? " top-dps" : ""}${r.evolved ? " evolved" : ""}`;
    el.style.setProperty("--bar-scale", barScale.toFixed(4));
    const lvHtml = r.evolved
      ? `${statIcon("crown", { size: 11, color: "#F5C451" })}<span>EVOLVED</span>`
      : `LV. ${r.level}`;
    el.innerHTML = `
      <div class="endrun-dmg-ico-wrap">
        <img class="px-icon" src="${atlas.iconUrls[r.id] || ""}" alt="" />
      </div>
      <div class="endrun-dmg-body">
        <div class="endrun-dmg-top">
          <span class="endrun-dmg-title">
            <span class="endrun-dmg-name">${r.evolved && meta?.evolveName ? meta.evolveName : (meta?.name || r.id)}</span>
            <span class="endrun-dmg-lv">${lvHtml}</span>
          </span>
          <span class="endrun-dmg-nums">
            <span>${r.dmg.toLocaleString()}</span>
            <span class="endrun-dmg-share">${pct}%</span>
          </span>
        </div>
        <div class="endrun-bar-track"><div class="endrun-bar-fill"></div></div>
      </div>
    `;
    damageChartEl.appendChild(el);
    rowEls.push(el);
  }
  requestAnimationFrame(() => {
    for (let i = 0; i < rowEls.length; i++) rowEls[i].classList.add("animate-in");
  });
}

// --- Cinematic Death Sequence (~2.1s, skippable after 0.3s) ---
function startDeathSequence() {
  prevSimState = "gameover";
  hideTooltip();
  pressed.clear();
  resetTouchJoystick();
  setMode("dying");
  hpFillEl.style.transform = "scaleX(0)";
  hpTextEl.textContent = `0 / ${Math.ceil(core.sim.player.maxHp)}`;
  if (vitalityRigEl) vitalityRigEl.classList.remove("low-hp");
  if (lowHpVignetteEl) lowHpVignetteEl.classList.remove("active");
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
  if (!retired) prevSimState = "gameover";
  hideTooltip();
  document.body.classList.remove("chest-active");
  const sim = core.sim;
  const ext = sim.ext;
  flushBestiaryKills(ext);
  const st = GOTHIC_STAGES[sim.stageId] || GOTHIC_STAGES.forest;
  const df = GOTHIC_DIFFICULTIES[sim.difficultyId] || GOTHIC_DIFFICULTIES.hard;
  const totalSec = ext ? ext.totalRunTime : sim.gameTime;
  const stagesReached = (ext ? ext.descentLevel : 0) + 1;
  const clearedAll = (ext ? ext.stagesCleared : 0) + (retired ? 1 : 0) >= 3;
  const peakRank = STYLE_RANKS[ext ? ext.stylePeakRankIdx : 0] || STYLE_RANKS[0];
  const styleScore = ext ? ext.styleTotalScore : 0;
  const hunterScore = getLiveHunterScore(sim);

  const prevRec = stageRecords[sim.stageId] || { bestTime: 0, bestKills: 0, bestRankIdx: 0 };
  const newBestTime = totalSec > (prevRec.bestTime || 0) && totalSec >= 1;
  const newBestKills = sim.kills > (prevRec.bestKills || 0) && sim.kills >= 1;
  stageRecords[sim.stageId] = {
    bestTime: Math.max(prevRec.bestTime || 0, totalSec),
    bestKills: Math.max(prevRec.bestKills || 0, sim.kills),
    bestRankIdx: Math.max(prevRec.bestRankIdx || 0, ext ? ext.stylePeakRankIdx : 0),
  };
  saveJson(RECORDS_STORAGE_KEY, stageRecords);

  const isCoopRun = Boolean(ext && ext.coop);
  const isDailyRun = Boolean(ext && ext.dailyDateKey);
  const verdictText = clearedAll && retired ? "VICTORY" : retired ? "RETIRED TO DUSK" : "CLAIMED BY THE NIGHT";
  const verdictCls = clearedAll && retired ? "endrun-verdict victory" : retired ? "endrun-verdict retired" : "endrun-verdict crimson";
  gameOverHeadingEl.textContent = verdictText;
  gameOverHeadingEl.className = verdictCls;
  gameOverSubEl.textContent = `${CHAPTER_NUMS[sim.stageId] || "I."} ${st.name} · ${df.name}${isCoopRun ? " · 2P Co-op" : isDailyRun ? ` · Daily ${ext.dailyDateKey}` : ""}${stagesReached > 1 ? ` · Descent ${toRoman(stagesReached)}` : ""}`;
  animateCounter(finalHunterScoreEl, hunterScore, (v) => Math.round(v).toLocaleString(), 580);

  // Prepare Hall of Dusk accidental-retry-proof scoring (Solo -> current, 2P -> coop, Daily -> daily!)
  const ownedRelics = getOwnedRelicEntries(ext);
  const totalRelicStacks = ownedRelics.reduce((acc, r) => acc + r.count, 0);
  const roundedSec = Math.round(totalSec);
  const qualifiesForBoard = hunterScore > 0 && (roundedSec >= 10 || sim.kills >= 1);
  const targetBoard = isCoopRun ? "coop" : isDailyRun ? "daily" : "current";
  if (coopEndNoticeEl) {
    coopEndNoticeEl.style.display = (isCoopRun || isDailyRun) ? "block" : "none";
    coopEndNoticeEl.textContent = isCoopRun
      ? "✦ 2P Co-op Run · Posts to 2P CO-OP Hall of Dusk"
      : `✦ Daily Seeded Trial (${ext?.dailyDateKey || getUtcDateKey()}) · Posts to DAILY Hall`;
  }
  currentRunSubmitted = false;
  currentRunEditingName = false;
  currentRunScorePayload = qualifiesForBoard
    ? {
        clientRunId: generateClientRunId(),
        scoreVersion: SCORE_VERSION,
        board: targetBoard,
        score: hunterScore,
        stage: sim.stageId,
        difficulty: sim.difficultyId === "nightmare" ? "nightmare" : "hard",
        descent: stagesReached,
        timeSec: roundedSec,
        kills: sim.kills,
        level: sim.player.level,
        peakStyle: peakRank.id,
        weapons: sim.player.weapons.map((w) => w.id).slice(0, 6),
        relicCount: totalRelicStacks,
        hunter: sim.player.hunterId || "lanternward",
        ...(isCoopRun && ext?.p2 ? { p2Hunter: ext.p2.hunterId || "plague_doctor" } : {}),
        ...(isDailyRun ? { dailyDate: ext.dailyDateKey, mutators: ext.dailyMutators || [] } : {}),
      }
    : null;

  // Anti-mash 450ms guard on RETRY so skipping the death animation never triggers an accidental restart
  gameOverGuardUntil = performance.now() + 450;
  if (gameOverGuardTimer) clearTimeout(gameOverGuardTimer);
  btnRetry.classList.add("guard-locked");
  gameOverGuardTimer = setTimeout(() => {
    btnRetry.classList.remove("guard-locked");
    gameOverGuardTimer = null;
  }, 450);

  const savedName = loadSavedHunterName();
  const defaultTeamName = isCoopRun ? (savedName ? `${savedName} & P2` : "") : savedName;
  hunterNameInputEl.maxLength = isCoopRun ? 24 : 16;
  hunterNameInputEl.placeholder = isCoopRun ? "Team Name (e.g. Ace & Kai)" : "Enter Hunter Name";
  hunterNameInputEl.value = defaultTeamName;
  btnSubmitScore.disabled = false;
  btnSubmitScore.textContent = "Record";

  if (!qualifiesForBoard) {
    scoreSubmitFormEl.style.display = "none";
    scoreRecordedRowEl.style.display = "none";
  } else {
    // Persist immediately BEFORE the player can click anything
    savePendingRun(currentRunScorePayload);
    syncPendingRunUI();

    if (defaultTeamName) {
      // Named hunter / duo: auto-submit immediately with keepalive so instant Retry/close still records cleanly!
      const autoPayload = { ...currentRunScorePayload, name: defaultTeamName };
      const runIdRef = autoPayload.clientRunId;
      scoreSubmitFormEl.style.display = "none";
      scoreRecordedMsgEl.textContent = `✦ Recording as ${defaultTeamName}...`;
      scoreRecordedRowEl.style.display = "flex";
      currentRunSubmitted = true;

      submitLeaderboardRun(autoPayload, { keepalive: true }).then((res) => {
        syncPendingRunUI();
        if (currentRunScorePayload?.clientRunId !== runIdRef) return;
        if (res && res.ok) {
          const dispName = res.entry?.name || defaultTeamName;
          const rankLabel = res.isPersonalBest === false ? `Best #${res.rank || 1}` : `#${res.rank || 1}`;
          scoreRecordedMsgEl.textContent = `✦ Recorded as ${dispName} · ${rankLabel}`;
          refreshReigningHunter();
        }
      });
    } else {
      // First-time unnamed hunter: show sleek underline form while keeping duskward_pending_run safely buffered
      scoreSubmitFormEl.style.display = "flex";
      scoreRecordedRowEl.style.display = "none";
    }
  }

  animateCounter(finalTimeEl, totalSec, (v) => formatTime(v), 480);
  animateCounter(finalLevelEl, sim.player.level, (v) => String(Math.max(1, Math.round(v))), 380);
  animateCounter(finalKillsEl, sim.kills, (v) => Math.round(v).toLocaleString(), 520);
  finalStyleRankEl.textContent = peakRank.id;
  finalStyleRankEl.style.color = peakRank.color;
  animateCounter(finalStyleScoreEl, styleScore, (v) => `${Math.round(v).toLocaleString()} pts`, 520);
  animateCounter(finalSoulsEl, ext ? ext.totalSoulsEarned : 0, (v) => Math.round(v).toLocaleString(), 520);
  finalStageEl.textContent = `Stage ${toRoman(stagesReached)}`;
  bestTimeBadgeEl.classList.toggle("visible", newBestTime);
  bestKillsBadgeEl.classList.toggle("visible", newBestKills);

  finalRelicsSectionEl.style.display = "block";
  if (endRelicMetaEl) {
    endRelicMetaEl.textContent = totalRelicStacks > 0
      ? `${ownedRelics.length} unique · ${totalRelicStacks} total`
      : "";
  }
  finalRelicsEl.innerHTML = "";
  if (!ownedRelics.length) {
    finalRelicsEl.innerHTML = `<div class="endrun-empty-muted">None claimed</div>`;
  } else {
    for (const { def, count: cnt } of ownedRelics) {
      const sum = getRelicStackSummary(def.id, cnt);
      const slot = document.createElement("div");
      slot.className = `item-slot relic-slot ${def.rarity}`;
      slot.innerHTML = `<img class="px-icon" src="${atlas.iconUrls[def.id] || atlas.iconUrls.ui_chest}" alt="" />${cnt > 1 ? `<span class="relic-stack-badge">×${cnt}</span>` : ""}`;
      bindTooltip(slot, () => ({ name: `${def.name}${cnt > 1 ? ` (×${cnt})` : ""}`, tag: def.rarity.toUpperCase(), stats: sum.current, desc: sum.next }));
      finalRelicsEl.appendChild(slot);
    }
  }

  renderDamageBreakdown(sim);
  document.body.classList.add("gameover-active");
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
  flushBestiaryKills(ext);
  const st = GOTHIC_STAGES[sim.stageId] || GOTHIC_STAGES.forest;
  const df = GOTHIC_DIFFICULTIES[sim.difficultyId] || GOTHIC_DIFFICULTIES.hard;
  const descentIdx = (ext?.descentLevel || 0) + 1;
  pauseSubEl.textContent = `${CHAPTER_NUMS[sim.stageId] || "I."} ${st.name} · ${df.name} · Descent ${toRoman(descentIdx)}`;

  // 1. Borderless Icon-Driven Run Telemetry Strip
  const rank = STYLE_RANKS[ext ? (ext.styleRankIdx || 0) : 0] || STYLE_RANKS[0];
  const bonusParts = [];
  if (rank.xpMult > 1) bonusParts.push(`+${Math.round((rank.xpMult - 1) * 100)}% XP`);
  if (rank.soulMult > 1) bonusParts.push(`+${Math.round((rank.soulMult - 1) * 100)}% Souls`);
  if (rank.speedMult > 1) bonusParts.push(`+${Math.round((rank.speedMult - 1) * 100)}% Speed`);
  if (rank.atkSpeedMult > 1) bonusParts.push(`+${Math.round((rank.atkSpeedMult - 1) * 100)}% Haste`);
  const score = getLiveHunterScore(sim);

  pauseTelemetryEl.innerHTML = `
    <span class="stat-pair">${statIcon("clock", { size: 13 })}<span>${formatTime(sim.gameTime)}</span></span>
    <span class="tele-sep"></span>
    <span style="color:var(--teal)">LV. ${sim.player.level}</span>
    <span class="tele-sep"></span>
    <span class="stat-pair">${statIcon("skull", { size: 13 })}<span>${sim.kills.toLocaleString()}</span></span>
    <span class="tele-sep"></span>
    <span class="stat-pair" style="color:var(--gold)">${statIcon("soul", { size: 12 })}<span>${ext ? ext.souls : 0}</span></span>
    <span class="tele-sep"></span>
    <span class="stat-pair" style="color:var(--gold)">${statIcon("crown", { size: 12 })}<span>${score.toLocaleString()}</span></span>
    <span class="tele-sep"></span>
    <span class="tele-style-rank" style="color:${rank.color}">${rank.id}</span>
    ${bonusParts.length ? `<span class="tele-style-bonus">${bonusParts.join(" · ")}</span>` : ""}
  `;

  const isCoop = Boolean(ext && ext.coop && ext.p2);
  if (pauseHunterTabsEl) {
    pauseHunterTabsEl.style.display = isCoop ? "flex" : "none";
    if (!isCoop) pauseInspectHunter = 0;
    if (tabPauseP1El) tabPauseP1El.classList.toggle("active", pauseInspectHunter === 0);
    if (tabPauseP2El) tabPauseP2El.classList.toggle("active", pauseInspectHunter === 1);
  }
  const targetHunter = (isCoop && pauseInspectHunter === 1) ? ext.p2 : sim.player;

  // 2. Borderless 2-Column Weapons with Visual Level Pips & Hover Tooltips
  pauseWeaponsEl.innerHTML = "";
  if (!targetHunter.weapons.length) {
    pauseWeaponsEl.innerHTML = `<div class="pause-empty-muted">No armaments equipped.</div>`;
  } else {
    for (const w of targetHunter.weapons) {
      const def = ALL_WEAPON_BY_ID[w.id];
      const meta = GOTHIC_WEAPONS[w.id];
      const evolved = core.isWeaponEvolved(w) || w.level >= EXT_MAX_WEAPON_LV;
      const progHtml = evolved
        ? `<span class="lv-evolved-tag">${statIcon("crown", { size: 11 })}EVOLVED</span>`
        : `<span class="lv-bar-wrap"><span class="lv-num-10">LV. ${w.level}/${EXT_MAX_WEAPON_LV}</span><span class="lv-bar-10">${Array.from({ length: EXT_MAX_WEAPON_LV }, (_, i) => `<span class="lv-seg${i < w.level ? " on" : ""}"></span>`).join("")}</span></span>`;
      const row = document.createElement("div");
      row.className = "pause-row";
      const wepSrc = (evolved && atlas.weaponEvoUrls?.[w.id]) || atlas.iconUrls[w.id] || "";
      row.innerHTML = `
        <div class="pause-row-ico"><img class="px-icon" src="${wepSrc}" alt="" /></div>
        <span class="pause-row-name">${evolved && meta?.evolveName ? meta.evolveName : (meta?.name || w.id)}</span>
        <span class="pause-row-pips">${progHtml}</span>
      `;
      bindTooltip(row, () => {
        const readStats = () => `DMG ${Math.round(core.getWeaponDamage(w))} · CD ${core.getWeaponCooldown(w).toFixed(2)}s · RNG ${Math.round(core.getWeaponRange(w))}`;
        const stats = core.withActiveHunter ? core.withActiveHunter(targetHunter, readStats) : readStats();
        return {
          name: evolved && meta?.evolveName ? meta.evolveName : (meta?.name || w.id),
          tag: evolved ? "★ EVOLVED" : `LV. ${w.level}/${EXT_MAX_WEAPON_LV}`,
          stats,
          desc: meta?.desc || "",
        };
      });
      pauseWeaponsEl.appendChild(row);
    }
  }

  // 3. Borderless 2-Column Charms with Visual Level Pips & Hover Tooltips
  pausePassivesEl.innerHTML = "";
  const passiveArr = Object.keys(targetHunter.passives)
    .sort()
    .map((id) => ({ id, count: targetHunter.passives[id].count }));
  if (!passiveArr.length) {
    pausePassivesEl.innerHTML = `<div class="pause-empty-muted">No charms claimed yet.</div>`;
  } else {
    for (const item of passiveArr) {
      const meta = GOTHIC_PASSIVES[item.id];
      const maxS = ALL_PASSIVE_BY_ID[item.id]?.maxStack || 5;
      const pipsHtml = Array.from({ length: maxS }, (_, i) => `<span class="lv-pip ${i < item.count ? "on charm" : ""}"></span>`).join("");
      const row = document.createElement("div");
      row.className = "pause-row";
      row.innerHTML = `
        <div class="pause-row-ico"><img class="px-icon" src="${atlas.iconUrls[item.id] || ""}" alt="" /></div>
        <span class="pause-row-name">${meta?.name || item.id}</span>
        <span class="pause-row-pips">${pipsHtml}</span>
      `;
      bindTooltip(row, () => ({
        name: meta?.name || item.id,
        tag: `LV. ${item.count}/${maxS}`,
        stats: "CHARM",
        desc: meta?.desc || "",
      }));
      pausePassivesEl.appendChild(row);
    }
  }

  // 3b. Active Dusk Pacts (Weapon Synergies)
  if (pausePactsSectionEl && pausePactsEl) {
    const targetExt = (isCoop && pauseInspectHunter === 1) ? ext?.p2Ext : ext;
    const pacts = targetExt?.activePacts ? Array.from(targetExt.activePacts) : [];
    pausePactsSectionEl.style.display = pacts.length ? "block" : "none";
    pausePactsEl.innerHTML = "";
    for (const pid of pacts) {
      const def = DUSK_PACT_BY_ID[pid];
      if (!def) continue;
      const chip = document.createElement("div");
      chip.className = "pause-pact-chip";
      chip.innerHTML = `${statIcon("crown", { size: 11 })}<span>${def.name}</span>`;
      bindTooltip(chip, () => ({
        name: def.name,
        tag: "★ DUSK PACT",
        stats: `${def.groupA.map((w) => GOTHIC_WEAPONS[w]?.name || w).join("/")} + ${def.groupB.map((w) => GOTHIC_WEAPONS[w]?.name || w).join("/")}`,
        desc: def.hook,
      }));
      pausePactsEl.appendChild(chip);
    }
  }

  // 3c. Dynamic Xbox Button Prompts when Controller Connected
  if (pauseKeycapsEl) {
    const padInfo = gamepads.getAssignment(isCoop);
    if (padInfo.connectedCount > 0) {
      pauseKeycapsEl.innerHTML = `
        <span><span class="xb-glyph xb-sys">LS</span> Move</span>
        <span><span class="xb-glyph xb-a">A</span> Dash</span>
        <span><span class="xb-glyph xb-x">X</span> Open / Banish</span>
        <span><span class="xb-glyph xb-y">Y</span> Reroll</span>
        ${isCoop ? `<span><span class="xb-glyph xb-sys">LB·RB</span> Hunter</span>` : `<span><span class="xb-glyph xb-sys">VIEW</span> Map</span>`}
      `;
    } else {
      pauseKeycapsEl.innerHTML = `
        <span><kbd class="keycap-mini">WASD</kbd> Move</span>
        <span><kbd class="keycap-mini">SPACE</kbd> Dash</span>
        <span><kbd class="keycap-mini">E</kbd> Open</span>
        <span><kbd class="keycap-mini">B</kbd> Banish</span>
        <span><kbd class="keycap-mini">TAB</kbd> Map</span>
      `;
    }
  }

  // 4. Fixed Relics Row (reads unified ext.relics + ext.relicCounts, floating rarity-glowing 28x28 icons!)
  pauseRelicsEl.innerHTML = "";
  const ownedRelics = getOwnedRelicEntries(ext);
  if (!ownedRelics.length) {
    pauseRelicsEl.innerHTML = `<div class="pause-empty-muted">No relics claimed yet.</div>`;
  } else {
    for (const { def, count } of ownedRelics) {
      const sum = getRelicStackSummary(def.id, count);
      const chip = document.createElement("div");
      chip.className = `pause-relic-chip ${def.rarity}`;
      chip.innerHTML = `
        <img class="px-icon" src="${atlas.iconUrls[def.id] || atlas.iconUrls.ui_chest}" alt="" />
        ${count > 1 ? `<span class="pause-relic-stack">×${count}</span>` : ""}
      `;
      bindTooltip(chip, () => ({
        name: `${def.name}${count > 1 ? ` (×${count})` : ""}`,
        tag: def.rarity.toUpperCase(),
        stats: sum.current,
        desc: sum.next,
      }));
      pauseRelicsEl.appendChild(chip);
    }
  }
  syncAudioButtons();
}

function pauseRun() {
  if (mode !== "active" || core.sim.state !== "playing" || core.sim.ext?.pendingChest || core.sim.ext?.starterDraft?.active) return;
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

function selectUpgrade(index, playerIdx = 0) {
  if (mode !== "active" || core.sim.state !== "levelup") return;
  const ext = core.sim.ext;
  audio.unlock();
  if (banishArmed) {
    const bRes = core.banishLevelUpChoice(index, playerIdx);
    banishArmed = false;
    if (bRes?.ok) {
      audio.playBanish();
      renderedChoicesKey = "";
      renderLevelUpModal(core.sim);
    }
    return;
  }
  if (ext && ext.coop && ext.coopLevelUp) {
    const choices = playerIdx === 1 ? ext.p2LevelUpChoices : core.sim.levelUpChoices;
    const picked = choices && choices[index];
    if (!picked) return;
    const res = core.pickCoopUpgrade(playerIdx, index);
    if (!res?.ok) return;
    audio.playWeaponDraw();
    gamepads.rumble(playerIdx, { duration: 90, weak: 0.35, strong: 0.15 });
    const meta = picked.type === "weapon" ? GOTHIC_WEAPONS[picked.id] : GOTHIC_PASSIVES[picked.id];
    const lbl = meta?.name || picked.id;
    if (playerIdx === 1) p2PickedLabel = lbl;
    else p1PickedLabel = lbl;
    renderedChoicesKey = "";
    if (res.allDone || res.done) {
      levelUpOverlay.classList.remove("visible");
      p1PickedLabel = "";
      p2PickedLabel = "";
      renderedLoadoutKey = "";
      renderedLoadoutKeyP2 = "";
      lastFrameMs = performance.now();
      updateHud(core.snapshot());
    } else {
      if (core.sim.ext?.coopLevelUp && !core.sim.ext.coopLevelUp.p1Picked && !core.sim.ext.coopLevelUp.p2Picked) {
        // Chained immediately into next queued level-up!
        p1PickedLabel = "";
        p2PickedLabel = "";
      }
      renderLevelUpModal(core.sim);
    }
    return;
  }
  if (!core.sim.levelUpChoices || !core.sim.levelUpChoices[index]) return;
  pendingPick = index;
  levelUpOverlay.classList.remove("visible");
  renderedChoicesKey = "";
}

function doLevelUpReroll(playerIdx = 0) {
  if (mode !== "active" || core.sim.state !== "levelup") return;
  banishArmed = false;
  const r = core.rerollLevelUpChoices(playerIdx);
  if (r.ok) {
    audio.playShopBuy();
    renderedChoicesKey = "";
    renderLevelUpModal(core.sim);
  }
}

function toggleLevelUpBanish() {
  if (mode !== "active" || core.sim.state !== "levelup") return;
  const left = core.sim.ext?.banishesLeft || 0;
  if (left <= 0) return;
  banishArmed = !banishArmed;
  audio.playUiTick();
  if (btnLevelBanish) btnLevelBanish.classList.toggle("armed", banishArmed);
  grimoireGridEl.classList.toggle("banish-armed", banishArmed);
}

function attachTarotTilt(card) {
  card.addEventListener("mouseenter", () => audio.playUiTick());
  card.addEventListener("pointermove", (e) => {
    const r = card.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
    card.style.setProperty("--tilt-y", `${(nx * 3.5).toFixed(2)}deg`);
    card.style.setProperty("--tilt-x", `${(-ny * 3.5).toFixed(2)}deg`);
  });
  card.addEventListener("pointerleave", () => {
    card.style.setProperty("--tilt-x", "0deg");
    card.style.setProperty("--tilt-y", "0deg");
  });
}

function buildTarotCard(choice, idx, onPick, { isStarter = false, targetHunter = null, keyLabel = null } = {}) {
  const isWeapon = choice.type === "weapon";
  const meta = isWeapon ? GOTHIC_WEAPONS[choice.id] : GOTHIC_PASSIVES[choice.id];
  const readPreview = () => getUpgradePreview(core.sim, choice, ALL_WEAPON_BY_ID, ALL_PASSIVE_BY_ID, GOTHIC_WEAPONS);
  const pv = targetHunter && core.withActiveHunter
    ? core.withActiveHunter(targetHunter, readPreview)
    : readPreview();

  let kindText = isStarter ? "ARMAMENT" : isWeapon ? "WEAPON" : "CHARM";
  let kindClass = isWeapon ? "weapon" : "charm";
  if (choice.maxed) {
    kindText = "MAXED";
    kindClass = "upgrade";
  } else if (pv.isEvolve) {
    kindText = `${statIcon("crown", { size: 11 })} EVOLVES`;
    kindClass = "evolve";
  } else if (pv.curLv > 0) {
    kindText = `LV. ${pv.curLv} → ${pv.nextLv}`;
    kindClass = "upgrade";
  }

  const haloClass = pv.isEvolve ? "halo-evolve" : isWeapon ? "halo-weapon" : "halo-charm";
  const displayName = pv.isEvolve && pv.evolveName ? pv.evolveName : (meta ? meta.name : choice.id);

  let bodyHtml = "";
  if (pv.mode === "new_weapon") {
    const statRow = (pv.statItems || [])
      .map((s) => `<span class="stat-pair">${statIcon(s.icon, { size: 12 })}<span>${s.text}</span></span>`)
      .join("");
    bodyHtml = `
      <div class="card-hook">${pv.shortHook}</div>
      <div class="card-stat-row">${statRow}</div>
    `;
  } else if (pv.mode === "upgrade_weapon") {
    const rows = (pv.diffRows || []).map((r) => {
      const ico = statIcon(r.icon || "sword", { size: 12 });
      if (r.highlight) {
        return `<div class="card-diff-row highlight">${ico}<span>${r.value || r.label}</span></div>`;
      }
      return `<div class="card-diff-row pos">${ico}<span class="card-diff-val">${r.value}</span></div>`;
    }).join("");
    bodyHtml = `<div class="card-diff-rows">${rows}</div>`;
  } else if (pv.mode === "evolve_weapon") {
    bodyHtml = `<div class="card-stat-line evolve">${pv.statLine}</div>`;
  } else {
    const items = pv.charmItems && pv.charmItems.length
      ? pv.charmItems.map((it) => `
          <div class="charm-hero-stat ${it.highlight ? "highlight" : ""}">${statIcon(it.icon, { size: 15 })}<span>${it.value}</span></div>
          <div class="charm-sub-label">${it.sub}</div>
        `).join("")
      : `<div class="card-stat-line charm">${pv.statLine}</div>`;
    bodyHtml = items;
  }

  const pactList = isWeapon
    ? getCompletablePacts((targetHunter || core.sim.player)?.weapons || [], choice.id)
    : [];
  const pactHtml = pactList.length
    ? `<div class="card-pact-pill">${statIcon("crown", { size: 10 })}<span>PACT: ${pactList[0].name}</span></div>`
    : "";

  const footerHtml = pv.evolveFooter
    ? `<div class="evolve-footer">${statIcon("crown", { size: 11 })}<span>${pv.evolveFooter}</span></div>`
    : "";

  const card = document.createElement("button");
  card.type = "button";
  card.className = pv.isEvolve ? "grimoire-card evolve-card" : "grimoire-card";
  card.style.setProperty("--card-idx", String(idx));
  card.setAttribute("role", "menuitem");
  card.innerHTML = `
    <span class="card-key-num">${keyLabel !== null ? keyLabel : (idx + 1)}</span>
    <div class="card-filigree" aria-hidden="true">${filigreeDivider(120)}</div>
    <div class="icon-halo ${haloClass}">
      <img class="px-icon" src="${(pv.isEvolve && atlas.weaponEvoUrls?.[choice.id]) || atlas.iconUrls[choice.id] || ""}" alt="" />
    </div>
    <span class="card-kind-label ${kindClass}">${kindText}</span>
    <div class="card-name">${displayName}</div>
    ${bodyHtml}
    ${pactHtml}
    ${footerHtml}
  `;
  attachTarotTilt(card);
  card.addEventListener("click", () => onPick(idx));
  return card;
}

function syncOverlayCardFocus(gridEl) {
  if (!gridEl) return;
  const isCoop = gridEl.classList.contains("coop-split");
  const assign = gamepads.getAssignment(Boolean(core.sim.ext?.coop));
  const showPad = assign.connectedCount > 0 || isCoop;
  if (!isCoop) {
    const cards = gridEl.querySelectorAll(".grimoire-card");
    cards.forEach((c, idx) => c.classList.toggle("gp-focus-p1", showPad && idx === p1MenuCursor));
    return;
  }
  const p1Cards = gridEl.querySelectorAll('.coop-pick-col[data-p="0"] .grimoire-card');
  const p2Cards = gridEl.querySelectorAll('.coop-pick-col[data-p="1"] .grimoire-card');
  p1Cards.forEach((c, idx) => c.classList.toggle("gp-focus-p1", idx === p1MenuCursor));
  p2Cards.forEach((c, idx) => c.classList.toggle("gp-focus-p2", idx === p2MenuCursor));
}

function renderArmamentDraft() {
  const ext = core.sim.ext;
  const draft = ext?.starterDraft;
  if (!draft || !draft.active) return;
  hideTooltip();
  pressed.clear();
  resetTouchJoystick();
  const isCoop = Boolean(ext.coop && ext.p2 && draft.p2Choices);
  const shell = armamentOverlay.querySelector(".grimoire-shell");
  if (shell) shell.classList.toggle("coop-split-shell", isCoop);
  armamentGridEl.classList.toggle("coop-split", isCoop);
  const shuffleWrap = armamentOverlay.querySelector(".shuffle-wrap");
  if (shuffleWrap) shuffleWrap.style.display = isCoop ? "none" : "";

  armamentGridEl.innerHTML = "";
  if (!isCoop) {
    p1MenuCursor = Math.min(p1MenuCursor, Math.max(0, draft.choices.length - 1));
    draft.choices.forEach((choice, idx) => {
      armamentGridEl.appendChild(buildTarotCard(choice, idx, (i) => selectStarterArmament(i, 0), { isStarter: true }));
    });
  } else {
    const assign = gamepads.getAssignment(true);
    const buildCol = (pIdx, choices, picked, pickedLbl) => {
      const col = document.createElement("div");
      col.className = `coop-pick-col${picked ? " picked" : ""}`;
      col.dataset.p = String(pIdx);
      const hint = pIdx === 0
        ? (assign.p1Pad ? "PAD 1 · A PICK · Y SHUFFLE" : "1-3 / A-D · R SHUFFLE")
        : (assign.p2Pad ? `PAD ${assign.p2PadIdx + 1} · A PICK · Y SHUFFLE` : "←→ ENTER · 7-9");
      col.innerHTML = `
        <div class="coop-col-head">
          <span class="coop-col-title ${pIdx === 1 ? "p2" : "p1"}">${pIdx === 1 ? "HUNTER II" : "HUNTER I"}</span>
          <span class="coop-col-hint">${hint}</span>
        </div>
        <div class="coop-col-cards"></div>
        <div class="coop-col-footer"></div>
      `;
      const cardsEl = col.querySelector(".coop-col-cards");
      choices.forEach((choice, idx) => {
        const kLbl = pIdx === 1 ? (assign.p2Pad ? "" : String(7 + idx)) : String(idx + 1);
        cardsEl.appendChild(buildTarotCard(choice, idx, (i) => selectStarterArmament(i, pIdx), {
          isStarter: true,
          targetHunter: pIdx === 1 ? ext.p2 : core.sim.player,
          keyLabel: kLbl,
        }));
      });
      if (!picked) {
        const shBtn = document.createElement("button");
        shBtn.type = "button";
        shBtn.className = "shuffle-link";
        shBtn.innerHTML = `<span class="keycap-mini">${pIdx === 1 ? "Y" : "R/Y"}</span>${statIcon("shuffle", { size: 12 })}<span>SHUFFLE</span>`;
        shBtn.addEventListener("click", () => shuffleStarterArmament(pIdx));
        col.querySelector(".coop-col-footer").appendChild(shBtn);
      } else {
        const ready = document.createElement("div");
        ready.className = "coop-ready-banner";
        ready.innerHTML = `<div class="coop-ready-tag ${pIdx === 1 ? "p2" : ""}">✓ READY</div><div class="coop-ready-item">${pickedLbl}</div>`;
        col.appendChild(ready);
      }
      return col;
    };
    armamentGridEl.appendChild(buildCol(0, draft.choices, Boolean(draft.p1Picked), p1PickedLabel));
    const div = document.createElement("div");
    div.className = "coop-split-divider";
    armamentGridEl.appendChild(div);
    armamentGridEl.appendChild(buildCol(1, draft.p2Choices, Boolean(draft.p2Picked), p2PickedLabel));
  }
  syncOverlayCardFocus(armamentGridEl);
  armamentOverlay.classList.add("visible");
}

function selectStarterArmament(index, playerIdx = 0) {
  const draft = core.sim.ext?.starterDraft;
  if (!draft || !draft.active) return;
  audio.unlock();
  const choices = playerIdx === 1 ? draft.p2Choices : draft.choices;
  const chosen = choices && choices[index];
  const res = core.pickStarterWeapon(index, playerIdx);
  if (!res?.ok) return;
  audio.playWeaponDraw();
  gamepads.rumble(playerIdx, { duration: 100, weak: 0.4, strong: 0.2 });
  if (chosen) {
    const lbl = GOTHIC_WEAPONS[chosen.id]?.name || chosen.id;
    if (playerIdx === 1) p2PickedLabel = lbl;
    else p1PickedLabel = lbl;
  }
  if (!core.sim.ext.starterDraft.active) {
    armamentOverlay.classList.remove("visible");
    p1PickedLabel = "";
    p2PickedLabel = "";
    prevWeaponLvMap.clear();
    for (const w of core.sim.player.weapons) prevWeaponLvMap.set(w.id, w.level);
    prevWeaponLvMapP2.clear();
    if (core.sim.ext?.p2) {
      for (const w of core.sim.ext.p2.weapons) prevWeaponLvMapP2.set(w.id, w.level);
    }
    renderedLoadoutKey = "";
    renderedLoadoutKeyP2 = "";
    lastFrameMs = performance.now();
    updateHud(core.snapshot());
  } else {
    renderArmamentDraft();
  }
}

function shuffleStarterArmament(playerIdx = 0) {
  if (!core.sim.ext?.starterDraft?.active) return;
  audio.unlock();
  const res = core.shuffleStarterDraft(playerIdx);
  if (res?.ok) {
    audio.playUiTick();
    renderArmamentDraft();
  }
}

function renderLevelUpModal(snap) {
  const sim = core.sim;
  const ext = sim.ext;
  const isCoop = Boolean(ext && ext.coop && ext.p2 && ext.coopLevelUp);
  const choices = snap.levelUpChoices || sim.levelUpChoices || [];
  const p2Choices = isCoop ? (ext.p2LevelUpChoices || []) : [];
  const rerollsLeft = ext?.levelUpRerollsLeft || 0;
  const banishesLeft = ext?.banishesLeft || 0;
  const cl = ext?.coopLevelUp;
  const key = isCoop
    ? `${choices.map((c) => `${c.type}:${c.id}`).join("|")}#${p2Choices.map((c) => `${c.type}:${c.id}`).join("|")}@${sim.player.level}:p${cl.p1Picked ? 1 : 0}${cl.p2Picked ? 1 : 0}:r${cl.p1Rerolls}_${cl.p2Rerolls}:b${banishesLeft}`
    : choices.map((c) => `${c.type}:${c.id}:${c.maxed}`).join("|") + `@${sim.player.level}:r${rerollsLeft}:b${banishesLeft}`;
  if (key === renderedChoicesKey) return;
  renderedChoicesKey = key;
  banishArmed = false;
  grimoireGridEl.classList.remove("banish-armed");
  if (btnLevelBanish) btnLevelBanish.classList.remove("armed");
  hideTooltip();

  const shell = levelUpOverlay.querySelector(".grimoire-shell");
  if (shell) shell.classList.toggle("coop-split-shell", isCoop);
  grimoireGridEl.classList.toggle("coop-split", isCoop);
  grimoireSubEl.textContent = `LEVEL ${sim.player.level}`;
  grimoireGridEl.innerHTML = "";

  if (!isCoop) {
    p1MenuCursor = Math.min(p1MenuCursor, Math.max(0, choices.length - 1));
    choices.forEach((choice, idx) => {
      grimoireGridEl.appendChild(buildTarotCard(choice, idx, (i) => selectUpgrade(i, 0)));
    });
    grimoireRerollWrapEl.classList.toggle("visible", rerollsLeft > 0 || banishesLeft > 0);
    btnLevelReroll.style.display = rerollsLeft > 0 ? "" : "none";
    rerollCountEl.textContent = String(rerollsLeft);
    if (btnLevelBanish && banishCountEl) {
      btnLevelBanish.style.display = banishesLeft > 0 ? "" : "none";
      banishCountEl.textContent = String(banishesLeft);
    }
  } else {
    grimoireRerollWrapEl.classList.remove("visible");
    const assign = gamepads.getAssignment(true);
    const buildCol = (pIdx, list, picked, pickedLbl, rrLeft) => {
      const col = document.createElement("div");
      col.className = `coop-pick-col${picked ? " picked" : ""}`;
      col.dataset.p = String(pIdx);
      const hint = pIdx === 0
        ? (assign.p1Pad ? "PAD 1 · A PICK" : "1-3")
        : (assign.p2Pad ? `PAD ${assign.p2PadIdx + 1} · A PICK` : "←→ ENTER · 7-9");
      col.innerHTML = `
        <div class="coop-col-head">
          <span class="coop-col-title ${pIdx === 1 ? "p2" : "p1"}">${pIdx === 1 ? "HUNTER II" : "HUNTER I"}</span>
          <span class="coop-col-hint">${hint}</span>
        </div>
        <div class="coop-col-cards"></div>
        <div class="coop-col-footer"></div>
      `;
      const cardsEl = col.querySelector(".coop-col-cards");
      list.forEach((choice, idx) => {
        const kLbl = pIdx === 1 ? (assign.p2Pad ? "" : String(7 + idx)) : String(idx + 1);
        cardsEl.appendChild(buildTarotCard(choice, idx, (i) => selectUpgrade(i, pIdx), {
          targetHunter: pIdx === 1 ? ext.p2 : sim.player,
          keyLabel: kLbl,
        }));
      });
      if (!picked && rrLeft > 0) {
        const rrBtn = document.createElement("button");
        rrBtn.type = "button";
        rrBtn.className = "shuffle-link";
        rrBtn.innerHTML = `<span class="keycap-mini">${pIdx === 1 ? "Y" : "R/Y"}</span><span>REROLL (${rrLeft})</span>`;
        rrBtn.addEventListener("click", () => doLevelUpReroll(pIdx));
        col.querySelector(".coop-col-footer").appendChild(rrBtn);
      } else if (picked) {
        const ready = document.createElement("div");
        ready.className = "coop-ready-banner";
        ready.innerHTML = `<div class="coop-ready-tag ${pIdx === 1 ? "p2" : ""}">✓ READY</div><div class="coop-ready-item">${pickedLbl}</div>`;
        col.appendChild(ready);
      }
      return col;
    };
    grimoireGridEl.appendChild(buildCol(0, choices, Boolean(cl.p1Picked), p1PickedLabel, cl.p1Rerolls));
    const div = document.createElement("div");
    div.className = "coop-split-divider";
    grimoireGridEl.appendChild(div);
    grimoireGridEl.appendChild(buildCol(1, p2Choices, Boolean(cl.p2Picked), p2PickedLabel, cl.p2Rerolls));
  }

  syncOverlayCardFocus(grimoireGridEl);
  levelUpOverlay.classList.add("visible");
}

function updateStyleHud(ext) {
  const pts = ext.stylePoints || 0;
  const rIdx = ext.styleRankIdx || 0;
  const rank = STYLE_RANKS[rIdx] || STYLE_RANKS[0];
  const visible = pts > 1 || rIdx > 0;
  if (hudCache.styleVis !== visible) {
    hudCache.styleVis = visible;
    styleHudEl.classList.toggle("visible", visible);
  }
  if (!visible) return;

  if (hudCache.styleRank !== rank.id) {
    hudCache.styleRank = rank.id;
    styleHudEl.dataset.rank = rank.id;
    styleHudEl.style.setProperty("--rank-color", rank.color);
    styleLetterEl.textContent = rank.id;
    styleNameEl.textContent = rank.name;
  }

  const span = Math.max(1, rank.max - rank.min);
  const frac = Math.max(0.04, Math.min(1, (pts - rank.min) / span));
  const dashOff = (STYLE_RING_CIRCUM * (1 - frac)).toFixed(1);
  if (hudCache.styleDash !== dashOff) {
    hudCache.styleDash = dashOff;
    styleRingFillEl.style.strokeDashoffset = dashOff;
  }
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

  // GPU-composited dirty-checked XP filament, luminous leading spark & anchored level crest
  const xpFrac = p.expToNext > 0 ? Math.max(0, Math.min(1, p.exp / p.expToNext)) : 0;
  const xpScaleStr = `scaleX(${xpFrac.toFixed(4)})`;
  if (hudCache.xpScale !== xpScaleStr) {
    hudCache.xpScale = xpScaleStr;
    xpFillEl.style.transform = xpScaleStr;
  }
  if (xpSparkEl) {
    const showSpark = xpFrac > 0.006 && xpFrac < 0.998;
    if (hudCache.xpSparkVis !== showSpark) {
      hudCache.xpSparkVis = showSpark;
      xpSparkEl.classList.toggle("visible", showSpark);
    }
    if (showSpark) {
      const spLeft = `${(xpFrac * 100).toFixed(2)}%`;
      if (hudCache.xpSparkLeft !== spLeft) {
        hudCache.xpSparkLeft = spLeft;
        xpSparkEl.style.left = spLeft;
      }
    }
  }
  const lvStr = `LV. ${p.level}`;
  if (hudCache.level !== lvStr) {
    hudCache.level = lvStr;
    levelPillEl.textContent = lvStr;
  }

  // Top-center cathedral clock, Night Escalation tier, wave label, kills, and Souls currency
  const timerStr = formatTime(snap.gameTime);
  if (hudCache.timer !== timerStr) {
    hudCache.timer = timerStr;
    hudTimerEl.textContent = timerStr;
  }
  if (ext && ext.nightTier && hudCache.nightId !== ext.nightTier.id) {
    hudCache.nightId = ext.nightTier.id;
    hudNightTierEl.textContent = ext.nightTier.id.toUpperCase();
    hudNightTierEl.dataset.tier = ext.nightTier.id;
    hudNightTierEl.style.color = ext.nightTier.color;
  }
  const waveStr = (snap.waveLabel || snap.currentWave?.label || "Wave 1").toUpperCase();
  if (hudCache.wave !== waveStr) {
    hudCache.wave = waveStr;
    hudWaveEl.textContent = waveStr;
  }
  const killsStr = String(snap.kills);
  if (hudCache.kills !== killsStr) {
    hudCache.kills = killsStr;
    hudKillsEl.textContent = killsStr;
  }
  if (ext) {
    const soulsStr = String(ext.souls);
    if (hudCache.souls !== soulsStr) {
      hudCache.souls = soulsStr;
      hudSoulsEl.textContent = soulsStr;
    }
    if (worldEventStripEl) {
      const we = ext.worldEvent;
      if (we) {
        const weSec = Math.max(0, Math.ceil(we.timer));
        const weKey = `${we.kind}:${weSec}`;
        if (hudCache.worldEvent !== weKey) {
          hudCache.worldEvent = weKey;
          const weColor = we.kind === "gilded_mimic" ? "#F5C451" : "#FF6B7A";
          const weLabel = we.kind === "blood_moon" ? "BLOOD MOON ECLIPSE" : we.kind === "gilded_mimic" ? "GILDED MIMIC" : "OBELISK SIEGE";
          worldEventStripEl.style.color = weColor;
          worldEventStripEl.innerHTML = `<span>◆ ${weLabel}</span><span class="we-timer">${weSec}s</span>`;
          worldEventStripEl.classList.add("visible");
        }
      } else if (hudCache.worldEvent !== "") {
        hudCache.worldEvent = "";
        worldEventStripEl.classList.remove("visible");
      }
    }
  }

  // Top-left GPU-composited crimson HP bar + Souls-style trailing gold damage drain bar
  const isDead = snap.state === "gameover" || p.dead || p.hp <= 0;
  const isP1Downed = Boolean(ext?.coop && sim.player.downed && snap.state !== "gameover");
  const dispHp = (isDead || isP1Downed) ? 0 : Math.ceil(p.hp);
  const hpFrac = (isDead || isP1Downed) ? 0 : (p.maxHp > 0 ? Math.max(0, Math.min(1, p.hp / p.maxHp)) : 0);
  if (isP1Downed || isDead) {
    hpGhostFrac = 0;
    hpGhostDelay = 0;
  } else if (hpFrac < lastHpFrac - 0.002) {
    hpGhostFrac = Math.max(hpGhostFrac, lastHpFrac);
    hpGhostDelay = 0.35;
  } else if (hpFrac > hpGhostFrac) {
    hpGhostFrac = hpFrac;
  }
  lastHpFrac = hpFrac;
  const hpScaleStr = `scaleX(${hpFrac.toFixed(4)})`;
  if (hudCache.hpScale !== hpScaleStr) {
    hudCache.hpScale = hpScaleStr;
    hpFillEl.style.transform = hpScaleStr;
  }
  const hpTextStr = isP1Downed
    ? `DOWNED · ${Math.round((sim.player.reviveProgress || 0) * 100)}%`
    : `${dispHp} / ${Math.ceil(p.maxHp)}`;
  if (hudCache.hpText !== hpTextStr) {
    hudCache.hpText = hpTextStr;
    hpTextEl.textContent = hpTextStr;
  }
  if (vitalityRigEl) vitalityRigEl.classList.toggle("downed", isP1Downed);
  const isLowHp = !isDead && !isP1Downed && hpFrac > 0 && hpFrac < 0.30;
  if (hudCache.lowHp !== isLowHp) {
    hudCache.lowHp = isLowHp;
    if (vitalityRigEl) vitalityRigEl.classList.toggle("low-hp", isLowHp);
    if (lowHpVignetteEl) lowHpVignetteEl.classList.toggle("active", isLowHp);
  }

  // Mirrored Top-Right Co-op Hunter II HUD (HP, Ghost Drain, Dash Filament, Loadout Sockets)
  if (ext && ext.coop && ext.p2 && hpFillP2El) {
    const p2 = ext.p2;
    const p2Ext = ext.p2Ext;
    const isP2Dead = snap.state === "gameover" || p2.dead || p2.hp <= 0;
    const isP2Downed = Boolean(p2.downed && snap.state !== "gameover");
    const dispHp2 = (isP2Dead || isP2Downed) ? 0 : Math.ceil(p2.hp);
    const hpFrac2 = (isP2Dead || isP2Downed) ? 0 : (p2.maxHp > 0 ? Math.max(0, Math.min(1, p2.hp / p2.maxHp)) : 0);
    if (isP2Downed || isP2Dead) {
      hpGhostFracP2 = 0;
      hpGhostDelayP2 = 0;
    } else if (hpFrac2 < lastHpFracP2 - 0.002) {
      hpGhostFracP2 = Math.max(hpGhostFracP2, lastHpFracP2);
      hpGhostDelayP2 = 0.35;
    } else if (hpFrac2 > hpGhostFracP2) {
      hpGhostFracP2 = hpFrac2;
    }
    lastHpFracP2 = hpFrac2;
    const hpScale2 = `scaleX(${hpFrac2.toFixed(4)})`;
    if (hudCacheP2.hpScale !== hpScale2) {
      hudCacheP2.hpScale = hpScale2;
      hpFillP2El.style.transform = hpScale2;
    }
    const hpText2 = isP2Downed
      ? `DOWNED · ${Math.round((p2.reviveProgress || 0) * 100)}%`
      : `${dispHp2} / ${Math.ceil(p2.maxHp)}`;
    if (hudCacheP2.hpText !== hpText2) {
      hudCacheP2.hpText = hpText2;
      hpTextP2El.textContent = hpText2;
    }
    const isLow2 = !isP2Dead && !isP2Downed && hpFrac2 > 0 && hpFrac2 < 0.30;
    if (hudCacheP2.lowHp !== isLow2) {
      hudCacheP2.lowHp = isLow2;
      if (vitalityRigP2El) vitalityRigP2El.classList.toggle("low-hp", isLow2);
    }
    if (hudCacheP2.downed !== isP2Downed) {
      hudCacheP2.downed = isP2Downed;
      if (vitalityRigP2El) vitalityRigP2El.classList.toggle("downed", isP2Downed);
    }
    if (p2Ext && dashFilamentFillP2El && dashFilamentTrackP2El) {
      const maxDash2 = Math.max(0.1, p2Ext.dashMaxCooldown || 2.0);
      const dFrac2 = p2Ext.dashCooldown <= 0.01 ? 1 : Math.max(0, Math.min(1, 1 - p2Ext.dashCooldown / maxDash2));
      const dStr2 = `scaleX(${dFrac2.toFixed(3)})`;
      if (hudCacheP2.dashScale !== dStr2) {
        hudCacheP2.dashScale = dStr2;
        dashFilamentFillP2El.style.transform = dStr2;
      }
      const dReady2 = dFrac2 >= 0.999;
      if (hudCacheP2.dashReady !== dReady2) {
        hudCacheP2.dashReady = dReady2;
        dashFilamentTrackP2El.classList.toggle("ready", dReady2);
      }
    }
    const loadoutKey2 =
      p2.weapons.map((w) => `${w.id}:${w.level}`).join(",") +
      "|" +
      Object.entries(p2.passives).map(([k, v]) => `${k}:${typeof v === "object" ? v.count : v}`).join(",");
    if (loadoutKey2 !== renderedLoadoutKeyP2 && weaponSlotsP2El && passiveSlotsP2El) {
      renderedLoadoutKeyP2 = loadoutKey2;
      weaponSlotsP2El.innerHTML = "";
      for (const w of p2.weapons) {
        const meta = GOTHIC_WEAPONS[w.id];
        const evolved = core.isWeaponEvolved(w) || w.level >= EXT_MAX_WEAPON_LV;
        const slot = document.createElement("div");
        slot.className = evolved ? "item-slot evolved" : "item-slot";
        const wepSrc = (evolved && atlas.weaponEvoUrls?.[w.id]) || atlas.iconUrls[w.id] || "";
        slot.innerHTML = `<img class="px-icon" src="${wepSrc}" alt="" /><span class="slot-lv">${evolved ? "★" : w.level}</span>`;
        bindTooltip(slot, () => {
          const readStats = () => `DMG ${Math.round(core.getWeaponDamage(w))} · CD ${core.getWeaponCooldown(w).toFixed(2)}s · RNG ${Math.round(core.getWeaponRange(w))}`;
          return {
            name: evolved && meta?.evolveName ? meta.evolveName : (meta?.name || w.id),
            tag: evolved ? "P2 ★ EVOLVED" : `P2 LV. ${w.level}/${EXT_MAX_WEAPON_LV}`,
            stats: core.withActiveHunter ? core.withActiveHunter(p2, readStats) : readStats(),
            desc: meta?.desc || "",
          };
        });
        weaponSlotsP2El.appendChild(slot);
      }
      passiveSlotsP2El.innerHTML = "";
      for (const [id, rawVal] of Object.entries(p2.passives)) {
        const count = typeof rawVal === "object" ? rawVal.count : rawVal;
        const meta = GOTHIC_PASSIVES[id];
        const maxS = ALL_PASSIVE_BY_ID[id]?.maxStack || 5;
        const slot = document.createElement("div");
        slot.className = "item-slot passive";
        slot.innerHTML = `<img class="px-icon" src="${atlas.iconUrls[id] || ""}" alt="" /><span class="slot-lv">${count}</span>`;
        bindTooltip(slot, () => ({ name: meta?.name || id, tag: `P2 LV. ${count}/${maxS}`, stats: "CHARM", desc: meta?.desc || "" }));
        passiveSlotsP2El.appendChild(slot);
      }
    }
  }

  // Frost gauge visible only on Frost Tundra
  const showFrost = stDef.coldTickInterval > 0;
  if (hudCache.frostVis !== showFrost) {
    hudCache.frostVis = showFrost;
    frostWrapEl.classList.toggle("visible", showFrost);
  }
  if (showFrost) {
    const cFrac = Math.min(1, sim.coldTickAccum / stDef.coldTickInterval);
    const fScaleStr = `scaleX(${cFrac.toFixed(3)})`;
    if (hudCache.frostScale !== fScaleStr) {
      hudCache.frostScale = fScaleStr;
      frostFillEl.style.transform = fScaleStr;
    }
  }

  if (ext) {
    // Active timed Altar Buff pills (dirty-checked by second!)
    const activeBuffs = [
      { id: "blood", left: ext.buffs.blood, max: 18 },
      { id: "sanctuary", left: ext.buffs.sanctuary, max: 3.5 },
      { id: "storm", left: ext.buffs.storm, max: 14 },
    ].filter((b) => b.left > 0.05);
    const buffKey = activeBuffs.map((b) => `${b.id}:${Math.ceil(b.left)}`).join("|");
    if (hudCache.buffKey !== buffKey) {
      hudCache.buffKey = buffKey;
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
    }

    // Bottom-Left RoR2 Infinite Stackable Relic Ribbon (with xN stack badges & stacked tooltips!)
    const ownedHudRelics = getOwnedRelicEntries(ext);
    const relicKey = ownedHudRelics.map((r) => `${r.def.id}:${r.count}`).join(",");
    if (relicKey !== renderedRelicKey) {
      renderedRelicKey = relicKey;
      relicSlotsEl.innerHTML = "";
      for (const { def, count: cnt } of ownedHudRelics) {
        const slot = document.createElement("div");
        slot.className = `item-slot relic-slot ${def.rarity}`;
        slot.innerHTML = `<img class="px-icon" src="${atlas.iconUrls[def.id] || atlas.iconUrls.ui_chest}" alt="" />${cnt > 1 ? `<span class="relic-stack-badge">×${cnt}</span>` : ""}`;
        bindTooltip(slot, () => {
          const liveCnt = core.sim.ext?.relicCounts?.[def.id] || 1;
          const sum = getRelicStackSummary(def.id, liveCnt);
          return {
            name: `${def.name}${liveCnt > 1 ? ` (×${liveCnt})` : ""}`,
            tag: def.rarity.toUpperCase(),
            stats: sum.current,
            desc: sum.next,
          };
        });
        relicSlotsEl.appendChild(slot);
      }
    }

    // Borderless DMC Gothic Style Rank Crest
    updateStyleHud(ext);
    lastStyleRankIdx = ext.styleRankIdx || 0;

    // Shadowstep Dash charge filament tucked beneath the HP ironwork (GPU transform dirty-checked)
    if (dashFilamentFillEl && dashFilamentTrackEl) {
      const maxDashCd = Math.max(0.1, ext.dashMaxCooldown || 3.0);
      const dashFrac = ext.dashCooldown <= 0.01 ? 1 : Math.max(0, Math.min(1, 1 - ext.dashCooldown / maxDashCd));
      const dashScaleStr = `scaleX(${dashFrac.toFixed(3)})`;
      if (hudCache.dashScale !== dashScaleStr) {
        hudCache.dashScale = dashScaleStr;
        dashFilamentFillEl.style.transform = dashScaleStr;
      }
      const isDashReady = dashFrac >= 0.999;
      if (hudCache.dashReady !== isDashReady) {
        hudCache.dashReady = isDashReady;
        dashFilamentTrackEl.classList.toggle("ready", isDashReady);
      }
    }

    // Mobile touch Dash & [E] Interact button
    const dashCdStr = ext.dashCooldown > 0.05 ? `${ext.dashCooldown.toFixed(1)}s` : "";
    if (hudCache.dashCdText !== dashCdStr) {
      hudCache.dashCdText = dashCdStr;
      btnTouchDash.classList.toggle("cooldown", dashCdStr.length > 0);
      touchDashCdEl.textContent = dashCdStr;
    }

    const nb = ext.nearbyInteractable;
    const showTouchInt = Boolean(nb && touchJoy.active !== null && (window.matchMedia?.("(hover: none)").matches || touchJoy.active));
    if (hudCache.touchIntVis !== showTouchInt) {
      hudCache.touchIntVis = showTouchInt;
      btnTouchInteract.classList.toggle("visible", showTouchInt);
    }
    if (showTouchInt && nb) {
      const txt = nb.cost > 0 ? `✦ ${nb.cost}` : "OPEN";
      if (hudCache.touchIntText !== txt) {
        hudCache.touchIntText = txt;
        touchInteractLabelEl.textContent = txt;
      }
      const isShort = !nb.affordable;
      if (hudCache.touchIntShort !== isShort) {
        hudCache.touchIntShort = isShort;
        btnTouchInteract.classList.toggle("short", isShort);
      }
    }
  }

  // Borderless Dark Souls / Hades Sculpted Boss & Mini-Boss Health Bars (with 50% Phase II notch & trailing gold drain!)
  const activeBosses = [];
  for (let i = 0; i < sim.enemies.length; i++) {
    const e = sim.enemies[i];
    if (e.boss && !e.isBossEcho && e.hp > 0) activeBosses.push(e);
  }
  for (let i = 0; i < sim.enemies.length; i++) {
    const e = sim.enemies[i];
    if (e.miniboss && e.hp > 0) activeBosses.push(e);
  }
  const activeSet = new Set();
  for (let i = 0; i < activeBosses.length && i < 3; i++) {
    const b = activeBosses[i];
    activeSet.add(b.uid);
    const frac = Math.max(0, Math.min(1, b.hp / Math.max(1, b.maxHp)));
    const isMain = Boolean(b.boss);
    const isP2 = Boolean(isMain && (b.phase === 2 || frac <= 0.5));
    let entry = bossBarMap.get(b.uid);
    if (!entry) {
      const el = document.createElement("div");
      el.className = `boss-entry ${isMain ? "main" : "mini"}${isP2 ? " phase2" : ""}`;
      const bName = isMain
        ? (GOTHIC_BOSSES[b.id] || b.type?.name || "Boss")
        : (b.type?.name || b.id);
      const meta = isMain ? GOTHIC_BOSS_META[b.id] : null;
      const endcapL = `<svg class="boss-endcap" width="${isMain ? 16 : 12}" height="${isMain ? 14 : 10}" viewBox="0 0 16 14" aria-hidden="true"><path d="M1 7L8 2L15 7L8 12Z" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="8" cy="7" r="1.8" fill="currentColor"/></svg>`;
      const endcapR = `<svg class="boss-endcap" width="${isMain ? 16 : 12}" height="${isMain ? 14 : 10}" viewBox="0 0 16 14" aria-hidden="true"><path d="M1 7L8 2L15 7L8 12Z" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="8" cy="7" r="1.8" fill="currentColor"/></svg>`;
      el.innerHTML = `
        <div class="boss-head-row">
          <span class="boss-title-wrap">
            ${isMain ? statIcon("crown", { size: 12, color: "#E03E4F" }) : ""}
            <span class="boss-title-name">${bName}</span>
            ${isMain && meta?.subtitle ? `<span class="boss-epithet">${meta.subtitle}</span>` : ""}
            ${isMain ? `<span class="boss-phase-crest">II</span>` : ""}
          </span>
          <span class="boss-hp-num">${Math.ceil(b.hp).toLocaleString()}</span>
        </div>
        <div class="boss-bar-rail">
          ${endcapL}
          <div class="boss-trough">
            <div class="boss-trough-clip">
              <div class="boss-ghost-fill"></div>
              <div class="boss-bar-fill"></div>
            </div>
            ${isMain ? `<div class="boss-half-notch" aria-hidden="true"></div>` : ""}
          </div>
          ${endcapR}
        </div>
      `;
      bossHudEl.appendChild(el);
      entry = {
        el,
        fillEl: el.querySelector(".boss-bar-fill"),
        ghostEl: el.querySelector(".boss-ghost-fill"),
        hpEl: el.querySelector(".boss-hp-num"),
        lastFrac: frac,
        ghostFrac: frac,
        ghostDelay: 0,
        isPhase2: isP2,
        lastHpStr: "",
      };
      bossBarMap.set(b.uid, entry);
    }
    if (frac < entry.lastFrac - 0.002) {
      entry.ghostFrac = Math.max(entry.ghostFrac, entry.lastFrac);
      entry.ghostDelay = 0.38;
    } else if (frac > entry.ghostFrac) {
      entry.ghostFrac = frac;
    }
    entry.lastFrac = frac;
    entry.fillEl.style.transform = `scaleX(${frac.toFixed(4)})`;
    const hpStr = Math.ceil(b.hp).toLocaleString();
    if (entry.lastHpStr !== hpStr) {
      entry.lastHpStr = hpStr;
      entry.hpEl.textContent = hpStr;
    }
    if (entry.isPhase2 !== isP2) {
      entry.isPhase2 = isP2;
      entry.el.classList.toggle("phase2", isP2);
    }
  }
  for (const [uid, entry] of bossBarMap) {
    if (!activeSet.has(uid)) {
      entry.el.remove();
      bossBarMap.delete(uid);
    }
  }

  // Equipped weapon & charm square icon slots (with viewport-clamped live stat tooltips!)
  const loadoutKey =
    p.weapons.map((w) => `${w.id}:${w.level}`).join(",") +
    "|" +
    Object.entries(p.passives).map(([k, v]) => `${k}:${typeof v === "object" ? v.count : v}`).join(",");
  if (loadoutKey !== renderedLoadoutKey) {
    renderedLoadoutKey = loadoutKey;
    weaponSlotsEl.innerHTML = "";
    for (const w of p.weapons) {
      const def = ALL_WEAPON_BY_ID[w.id];
      const meta = GOTHIC_WEAPONS[w.id];
      const evolved = core.isWeaponEvolved(w) || w.level >= EXT_MAX_WEAPON_LV;
      const slot = document.createElement("div");
      slot.className = evolved ? "item-slot evolved" : "item-slot";
      const wepSrc = (evolved && atlas.weaponEvoUrls?.[w.id]) || atlas.iconUrls[w.id] || "";
      slot.innerHTML = `
        <img class="px-icon" src="${wepSrc}" alt="" />
        <span class="slot-lv">${evolved ? "★" : w.level}</span>
      `;
      bindTooltip(slot, () => {
        const wObj = core.sim.player.weapons.find((x) => x.id === w.id);
        const stats = wObj
          ? `DMG ${Math.round(core.getWeaponDamage(wObj))} · CD ${core.getWeaponCooldown(wObj).toFixed(2)}s · RNG ${Math.round(core.getWeaponRange(wObj))}`
          : "";
        return {
          name: evolved && meta?.evolveName ? meta.evolveName : (meta?.name || w.id),
          tag: evolved ? "★ EVOLVED" : `LV. ${w.level}/${EXT_MAX_WEAPON_LV}`,
          stats,
          desc: meta?.desc || "",
        };
      });
      weaponSlotsEl.appendChild(slot);
    }

    passiveSlotsEl.innerHTML = "";
    for (const [id, rawVal] of Object.entries(p.passives)) {
      const count = typeof rawVal === "object" ? rawVal.count : rawVal;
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
let prevWeaponLvMap = new Map();
let prevKillsCount = 0;
let prevPlayerExp = 0;
let prevPlayerLevel = 1;
let prevSimState = "playing";

function processStateDiff(prev, curr) {
  if (!prev) return;
  const sim = core.sim;
  const ext = sim.ext;
  const waveLabel = curr.waveLabel || curr.currentWave?.label || "";

  // 1. Wave transition ribbon
  if (waveLabel && waveLabel !== prevWaveLabel) {
    prevWaveLabel = waveLabel;
    showRibbon(waveLabel.toUpperCase(), "The night deepens", "#F2EAD8", 2.0);
  }

  // 2. Lv.10 weapon evolution detection (zero-allocation scalar map diff!)
  for (let i = 0; i < sim.player.weapons.length; i++) {
    const cw = sim.player.weapons[i];
    const prevLv = prevWeaponLvMap.get(cw.id) || 0;
    const def = ALL_WEAPON_BY_ID[cw.id];
    const evoLv = def?.evolveLevel ? EXT_MAX_WEAPON_LV : 0;
    if (evoLv && cw.level >= evoLv && prevLv < evoLv) {
      const meta = GOTHIC_WEAPONS[cw.id];
      renderer.onEvolution(sim.player.x, sim.player.y);
      audio.playEvolution();
      hitstopSec = Math.max(hitstopSec, 0.025);
      showRibbon(`EVOLVED — ${(meta?.evolveName || cw.id).toUpperCase()}`, `${meta?.name || cw.id} ascended to Level ${EXT_MAX_WEAPON_LV}`, "#F5C451", 3.2);
      unlockTrophy("ascended_armament");
    }
    prevWeaponLvMap.set(cw.id, cw.level);
  }
  if (ext && ext.coop && ext.p2) {
    for (let i = 0; i < ext.p2.weapons.length; i++) {
      const cw = ext.p2.weapons[i];
      const prevLv = prevWeaponLvMapP2.get(cw.id) || 0;
      const def = ALL_WEAPON_BY_ID[cw.id];
      const evoLv = def?.evolveLevel ? EXT_MAX_WEAPON_LV : 0;
      if (evoLv && cw.level >= evoLv && prevLv < evoLv) {
        const meta = GOTHIC_WEAPONS[cw.id];
        renderer.onEvolution(ext.p2.x, ext.p2.y);
        audio.playEvolution();
        gamepads.rumble(1, { duration: 240, weak: 0.7, strong: 0.55 });
        hitstopSec = Math.max(hitstopSec, 0.025);
        showRibbon(`P2 EVOLVED — ${(meta?.evolveName || cw.id).toUpperCase()}`, `${meta?.name || cw.id} ascended to Level ${EXT_MAX_WEAPON_LV}`, "#5EEAD4", 3.2);
      }
      prevWeaponLvMapP2.set(cw.id, cw.level);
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
        if (ev.weaponId === "whip" && ev.crack) audio.playWhipCrack(ev.evolved);
        else if (ev.weaponId === "sawblade") audio.playSawblade();
        else if (ev.weaponId === "tome") audio.playTome();
        else if (ev.weaponId !== "garlic") audio.playWeaponFire(ev.weaponId, ev.evolved);
      } else if (ev.type === "whip_tag_burst") {
        renderer.onWhipTagBurst(ev.x, ev.y, ev.radius);
        audio.playWhipTagBurst();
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
        gamepads.rumble(ev.playerIdx ?? 0, { duration: 150, weak: 0.5, strong: 0.7 });
      } else if (ev.type === "hunter_downed") {
        renderer.onHunterDowned(ev.playerIdx, ev.x, ev.y);
        audio.playBossSpawn();
        gamepads.rumbleBoth({ duration: 280, weak: 0.7, strong: 0.85 });
        showRibbon(`HUNTER ${ev.playerIdx === 1 ? "II" : "I"} FALLEN`, "Stand inside the circle for 3s to revive!", "#E03E4F", 3.5);
      } else if (ev.type === "hunter_revived") {
        renderer.onHunterRevived(ev.playerIdx, ev.x, ev.y);
        audio.playEvolution();
        gamepads.rumbleBoth({ duration: 220, weak: 0.65, strong: 0.5 });
        showRibbon(`HUNTER ${ev.playerIdx === 1 ? "II" : "I"} REVIVED`, "Back into the dark!", "#5EEAD4", 2.4);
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
      } else if (ev.type === "boss_stagger") {
        renderer.spawnFloatingText("WARD SHATTERED!", ev.x, ev.y - 44, "crit");
        renderer._spawnWeaponFx({ kind: "ring", x: ev.x, y: ev.y, range: 130, life: 0.35, color: "#9AE6FF" });
        renderer.shakeAmount = Math.max(renderer.shakeAmount, 0.55);
        audio.playEvolution();
      } else if (ev.type === "sniper_lock") {
        audio.playRailgunLock(false);
      } else if (ev.type === "dread_burn") {
        renderer.spawnFloatingText("ABYSSAL BURN", ev.x, ev.y - 26, "hurt");
        audio.playColdTick();
      } else if (ev.type === "metronome_beat") {
        renderer.onMetronomeBeat(ev.x, ev.y);
      } else if (ev.type === "style_rank_up") {
        triggerStyleRankUpAnim();
        audio.playStyleRankUp(ev.rankIdx);
        if (ev.rankIdx >= 6) unlockTrophy("sovereign_of_dusk");
      } else if (ev.type === "style_drop") {
        triggerStyleDropAnim();
        audio.playStyleDrop();
      } else if (ev.type === "railgun_lock") {
        audio.playRailgunLock(ev.evolved);
      } else if (ev.type === "railgun_fire") {
        renderer.onRailgunFire(ev.sx, ev.sy, ev.ex, ev.ey, ev.angle, ev.evolved, ev.weakpoint, ev.wallHits);
        audio.playRailgun(ev.evolved, Boolean(ev.weakpoint));
      } else if (ev.type === "dice_roll") {
        renderer.onDiceRoll(ev.x, ev.y, ev.face, ev.superCrit, ev.jackpot);
        audio.playDiceRoll(ev.superCrit);
      } else if (ev.type === "blackhole_cast") {
        audio.playBlackhole(false);
      } else if (ev.type === "blackhole_implode") {
        renderer._spawnWeaponFx({ kind: "ring", x: ev.x, y: ev.y, range: ev.radius, life: 0.34, color: ev.evolved ? "#F5C451" : "#C056FF" });
        renderer._spawnLight(ev.x, ev.y, ev.radius * 1.4, 0.24, "crimson");
        renderer.shakeAmount = Math.max(renderer.shakeAmount, ev.evolved ? 0.45 : 0.28);
        audio.playBlackhole(true);
      } else if (ev.type === "katana_snap") {
        renderer._spawnWeaponFx({ kind: "katana_snap", x: ev.x, y: ev.y, angle: ev.angle, evolved: ev.evolved, life: 0.24 });
        audio.playKatanaSnap(ev.evolved);
      } else if (ev.type === "flame_geyser") {
        renderer._spawnWeaponFx({ kind: "wisp_flame", x: ev.x, y: ev.y, range: ev.radius, life: 0.28, color: "#FF5A36" });
      } else if (ev.type === "aegis_block") {
        renderer._spawnWeaponFx({ kind: "ring", x: ev.x, y: ev.y, range: ev.radius, life: 0.32, color: ev.evolved ? "#F5C451" : "#E8FFEE" });
        renderer._spawnLight(ev.x, ev.y, ev.radius * 1.3, 0.22, "gold");
        renderer.shakeAmount = Math.max(renderer.shakeAmount, 0.32);
        audio.playAegisBlock(ev.reflected);
      } else if (ev.type === "frostwalker_ring") {
        renderer._spawnWeaponFx({ kind: "frost_ring", x: ev.x, y: ev.y, range: ev.radius, evolved: ev.evolved, life: 0.34 });
        renderer._spawnLight(ev.x, ev.y, ev.radius * 1.25, 0.2, "cyan");
        audio.playWeaponFire("frost_nova");
      } else if (ev.type === "frost_shatter") {
        renderer._spawnWeaponFx({ kind: "ring", x: ev.x, y: ev.y, range: 44, life: 0.22, color: "#7DD3FC" });
      } else if (ev.type === "dagger_dart") {
        renderer._spawnWeaponFx({ kind: "dagger_dart", x: ev.sx, y: ev.sy, evolved: ev.evolved, life: 0.2, extra: { ex: ev.ex, ey: ev.ey, isCrit: ev.isCrit } });
        audio.playDaggerDart();
      } else if (ev.type === "glaive_bounce") {
        renderer.onLuteArc([{ x: ev.x1, y: ev.y1 }, { x: ev.x2, y: ev.y2 }]);
        audio.playGlaiveBounce();
      } else if (ev.type === "epidemic_jump") {
        renderer._spawnWeaponFx({ kind: "epidemic_arc", x: ev.x1, y: ev.y1, evolved: ev.evolved, life: 0.22, extra: { x2: ev.x2, y2: ev.y2 } });
        audio.playLuteArc();
      } else if (ev.type === "starfall_mark") {
        audio.playStarfall(false);
      } else if (ev.type === "starfall_impact") {
        renderer._spawnWeaponFx({ kind: "starfall_pillar", x: ev.x, y: ev.y, range: ev.radius, evolved: ev.evolved, life: 0.42 });
        renderer._spawnLight(ev.x, ev.y, ev.radius * 2.0, 0.34, ev.evolved ? "gold" : "crimson");
        renderer.shakeAmount = Math.max(renderer.shakeAmount, ev.evolved ? 0.72 : 0.52);
        audio.playStarfall(true);
      } else if (ev.type === "starfall_aftershock") {
        renderer._spawnWeaponFx({ kind: "wisp_flame", x: ev.x, y: ev.y, range: ev.radius, life: 0.3, color: "#FF4D6D" });
        renderer.shakeAmount = Math.max(renderer.shakeAmount, 0.28);
        audio.playWispBlast();
      } else if (ev.type === "rocket_blast") {
        renderer._spawnWeaponFx({ kind: "wisp_flame", x: ev.x, y: ev.y, range: ev.radius, life: 0.3, color: ev.evolved ? "#F5C451" : "#FF6B3D" });
        renderer._spawnLight(ev.x, ev.y, ev.radius * 1.4, 0.22, "amber");
        audio.playRocketBlast();
      } else if (ev.type === "gauntlet_punch") {
        renderer._spawnWeaponFx({ kind: "gauntlet_cone", x: ev.x, y: ev.y, angle: ev.angle, range: ev.range, evolved: ev.evolved, life: 0.26 });
        renderer._spawnLight(ev.x + Math.cos(ev.angle) * 60, ev.y + Math.sin(ev.angle) * 60, 170, 0.2, ev.evolved ? "gold" : "crimson");
        renderer.shakeAmount = Math.max(renderer.shakeAmount, ev.wallSlams > 0 ? 0.48 : 0.3);
        audio.playGauntlet(ev.wallSlams > 0);
      } else if (ev.type === "wall_slam") {
        renderer._spawnWeaponFx({ kind: "ring", x: ev.x, y: ev.y, range: 54, life: 0.24, color: "#F5C451" });
        renderer.spawnFloatingText("WALL SLAM!", ev.x, ev.y - 24, "crit");
      } else if (ev.type === "turret_plant") {
        renderer._spawnWeaponFx({ kind: "ring", x: ev.x, y: ev.y, range: 42, life: 0.24, color: "#F5C451" });
        audio.playTotem();
      } else if (ev.type === "nanobomb_zap") {
        for (const tPt of (ev.targets || [])) {
          renderer.onTotemZap(ev.x, ev.y, tPt.x, tPt.y, ev.evolved);
        }
        audio.playLuteArc();
      } else if (ev.type === "nanobomb_detonate") {
        renderer._spawnWeaponFx({ kind: "ring", x: ev.x, y: ev.y, range: ev.radius, life: 0.32, color: ev.evolved ? "#F5C451" : "#5EEAD4" });
        renderer._spawnLight(ev.x, ev.y, ev.radius * 1.5, 0.26, "cyan");
        renderer.shakeAmount = Math.max(renderer.shakeAmount, 0.36);
        audio.playWispBlast();
      } else if (ev.type === "lute_arc") {
        renderer.onLuteArc(ev.pts);
        audio.playLuteArc();
      } else if (ev.type === "wisp_lantern_blast") {
        renderer.onWispLanternBlast(ev.x, ev.y, ev.radius);
        audio.playWispBlast();
      } else if (ev.type === "atg_launch") {
        audio.playAtgLaunch();
      } else if (ev.type === "exec_bell") {
        renderer.onExecBell(ev.x, ev.y);
        audio.playExecBell();
      } else if (ev.type === "totem_plant") {
        audio.playTotem();
        renderer._spawnWeaponFx({ kind: "ring", x: ev.x, y: ev.y, range: 44, life: 0.25, color: ev.evolved ? "#F5C451" : "#5EEAD4" });
      } else if (ev.type === "totem_zap") {
        renderer.onTotemZap(ev.x1, ev.y1, ev.x2, ev.y2, ev.evolved);
      } else if (ev.type === "multishop_buy") {
        audio.playPurchaseOpen();
        const def = RELIC_BY_ID[ev.relicId];
        if (def) {
          discoverRelic(def.id);
          showRibbon(`${def.name.toUpperCase()}${ev.count > 1 ? ` ×${ev.count}` : ""}`, def.shortHook, def.rarity === "rare" ? "#C056FF" : "#F5C451", 2.6);
        }
        for (const off of (ev.shatteredOffsets || [])) {
          renderer._spawnWeaponFx({ kind: "ring", x: ev.cx + off, y: ev.cy, range: 36, life: 0.3, color: "#9AA7B8" });
        }
      } else if (ev.type === "shrine_chance_win") {
        audio.playJackpot(ev.rarity || "common", false);
        const def = RELIC_BY_ID[ev.relicId];
        if (def) {
          discoverRelic(def.id);
          const col = def.rarity === "cursed" ? "#93C5FD" : def.rarity === "rare" ? "#C056FF" : "#F5C451";
          showRibbon(`FORTUNE SMILES — ${def.name.toUpperCase()}${ev.count > 1 ? ` ×${ev.count}` : ""}`, def.shortHook, col, 2.8);
        }
      } else if (ev.type === "shrine_chance_fail") {
        audio.playShrineFail();
        renderer.spawnFloatingText("The dark offers nothing...", ev.x, ev.y - 34, "hurt");
      } else if (ev.type === "interact_deny") {
        audio.playErrorBuzz();
        renderer.spawnFloatingText(`NEED ✦ ${ev.cost}`, ev.x, ev.y - 34, "hurt");
      } else if (ev.type === "pact_unlock") {
        audio.playPactUnlock();
        const pDef = ev.pact || DUSK_PACT_BY_ID[ev.pactId];
        if (pDef) {
          showRibbon(`★ DUSK PACT — ${pDef.name.toUpperCase()}`, pDef.hook, pDef.color || "#F5C451", 3.5);
        }
      } else if (ev.type === "world_event_start") {
        if (ev.kind === "blood_moon") {
          audio.playBloodMoonHorn();
          showRibbon("BLOOD MOON ECLIPSE", "2× XP & Souls · Elite Surge (22s)", "#E03E4F", 3.4);
        } else if (ev.kind === "gilded_mimic") {
          audio.playMimicLaugh();
          showRibbon("GILDED MIMIC APPEARS!", "Hunt it down before it flees for a Free Rare Chest!", "#F5C451", 3.4);
        } else if (ev.kind === "obelisk_siege") {
          audio.playBloodMoonHorn();
          showRibbon("BLOOD OBELISK SIEGE", "Shatter all 3 Obelisks within 25s for 40% Heal & XP!", "#E03E4F", 3.4);
        }
      } else if (ev.type === "world_event_complete") {
        audio.playJackpot("rare", false);
        showRibbon(
          ev.kind === "gilded_mimic" ? "GILDED MIMIC SLAIN!" : "OBELISK SIEGE BROKEN!",
          ev.kind === "gilded_mimic" ? "+75 Souls & Free Rare Reliquary Dropped!" : "+40% Team Heal & Arcane XP Shower!",
          "#F5C451",
          3.2,
        );
      } else if (ev.type === "obelisk_break") {
        audio.playObeliskBreak();
        renderer.onObeliskBreak(ev.x, ev.y);
      } else if (ev.type === "phase_warp") {
        audio.playPhaseWarp();
        renderer.onPhaseWarp(ev.sx, ev.sy, ev.x, ev.y, ev.radius || 95);
      } else if (ev.type === "bull_rush") {
        audio.playBullRush();
        renderer.onBullRushImpact(ev.x, ev.y, ev.wallSlam);
      } else if (ev.type === "resonance_start") {
        audio.playResonanceChime();
        renderer.spawnFloatingText("TWIN-LANTERN RESONANCE", sim.player.x, sim.player.y - 42, "gold");
      } else if (ev.type === "enemy_kill") {
        renderer.onEnemyKill(ev.x, ev.y, ev.elite, ev.boss, sim.player.x, sim.player.y);
      }
    }
  }
  if (anyHit) audio.playEnemyHit();

  if (ext && ext.channelingAltarUid !== null) {
    const ch = ext.altars.find((a) => a.uid === ext.channelingAltarUid);
    if (ch) audio.playAltarChannelTick(ch.progress);
  }

  // 5. Enemy kill trophies & audio (zero 250-entry Map rebuilds!)
  if (sim.kills > prevKillsCount) {
    prevKillsCount = sim.kills;
    if (sim.kills >= 1) unlockTrophy("first_blood");
    if (sim.kills >= 300) unlockTrophy("blood_harvest");
    if (ext && ext.styleRankIdx >= 6) unlockTrophy("sovereign_of_dusk");
    audio.playEnemyKill();
  }

  if (sim.gameTime >= 180) {
    if (sim.stageId === "crypt") unlockTrophy("crypt_survivor");
    if (sim.stageId === "tundra") unlockTrophy("tundra_conqueror");
  }

  // 6. XP crystal pickup sparks & bar glow (zero per-frame Orb Map rebuilds!)
  const xpGained = sim.player.exp > prevPlayerExp || sim.player.level > prevPlayerLevel;
  prevPlayerExp = sim.player.exp;
  prevPlayerLevel = sim.player.level;
  if (xpGained) {
    xpFillEl.classList.add("pulse");
    xpPulseTimer = 0.18;
    renderer.onXpPickup(sim.player.x, sim.player.y);
    audio.playXpPickup();
  }

  // 7. Tundra frostbite
  const coldTicked = sim.coldTickCount > prevColdTicks;
  prevColdTicks = sim.coldTickCount;
  if (coldTicked) {
    renderer.onColdTick();
    audio.playColdTick();
  }

  // 8. Level-up Grimoire modal
  if (sim.state === "levelup" && prevSimState !== "levelup") {
    renderer.onLevelUp(sim.player.x, sim.player.y);
    audio.playLevelUp();
    renderLevelUpModal(sim);
  }

  // 9. Cinematic Death Sequence (~2.1s -> Game Over modal)
  if (sim.state === "gameover" && prevSimState !== "gameover") {
    startDeathSequence();
  }

  prevSimState = sim.state;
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
  // Souls / Hades-style trailing gold HP ghost drain (0.35s hold -> smooth drain)
  if (hpGhostEl) {
    if (hpGhostDelay > 0) {
      hpGhostDelay = Math.max(0, hpGhostDelay - clampedSec);
    } else if (hpGhostFrac > lastHpFrac) {
      hpGhostFrac = Math.max(lastHpFrac, hpGhostFrac - clampedSec * 0.85);
    }
    hpGhostEl.style.transform = `scaleX(${hpGhostFrac.toFixed(4)})`;
  }
  if (hpGhostP2El && core.sim.ext?.coop) {
    if (hpGhostDelayP2 > 0) {
      hpGhostDelayP2 = Math.max(0, hpGhostDelayP2 - clampedSec);
    } else if (hpGhostFracP2 > lastHpFracP2) {
      hpGhostFracP2 = Math.max(lastHpFracP2, hpGhostFracP2 - clampedSec * 0.85);
    }
    hpGhostP2El.style.transform = `scaleX(${hpGhostFracP2.toFixed(4)})`;
  }

  // Poll Xbox Controllers every frame for menus, cutscenes, active combat, and hot-plug detection
  const isCoopCtx = mode === "title" ? selectedCoop : Boolean(core.sim.ext?.coop);
  const assignNow = gamepads.poll(now, isCoopCtx);
  renderer.p1UseXboxPrompt = Boolean(assignNow.p1Pad);
  renderer.p2UseXboxPrompt = Boolean(assignNow.p2Pad);
  if (assignNow.connectedCount !== lastConnectedPadCount) {
    const dropped = assignNow.connectedCount < lastConnectedPadCount;
    lastConnectedPadCount = assignNow.connectedCount;
    updatePadStatusBanner();
    if (dropped && mode === "active" && core.sim.ext?.coop && core.sim.state === "playing") {
      pauseRun();
      showRibbon("CONTROLLER DISCONNECTED", "Reconnect Xbox controller or continue with keyboard", "#F5C451", 3.5);
    }
  }
  handleGamepadUi(assignNow);
  // Boss & Mini-Boss trailing pale-gold damage bars
  if (bossBarMap.size > 0) {
    for (const entry of bossBarMap.values()) {
      if (entry.ghostDelay > 0) {
        entry.ghostDelay = Math.max(0, entry.ghostDelay - clampedSec);
      } else if (entry.ghostFrac > entry.lastFrac) {
        entry.ghostFrac = Math.max(entry.lastFrac, entry.ghostFrac - clampedSec * 0.72);
      }
      entry.ghostEl.style.transform = `scaleX(${entry.ghostFrac.toFixed(4)})`;
    }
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
    stageId: core.sim.stageId || selectedStage,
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
      const isCoop = Boolean(core.sim.ext?.coop);
      const p1Slot = gamepads.getSlot(0);
      const p2Slot = gamepads.getSlot(1);

      // P1 Movement (Keyboard WASD + Touch + Pad 1)
      const keys = getKeyboardString();
      let moveVec = touchJoy.active ? { x: touchJoy.vx, y: touchJoy.vy } : null;
      if (!moveVec && p1Slot.connected && p1Slot.moveMag > 0) {
        moveVec = { x: p1Slot.moveX, y: p1Slot.moveY };
      }

      const pick = pendingPick;
      pendingPick = null;
      const dash = pendingDash || Boolean(p1Slot.connected && (p1Slot.just.a || p1Slot.just.rt || p1Slot.just.rb));
      pendingDash = false;
      const doInteract = pendingInteract || Boolean(p1Slot.connected && p1Slot.just.x);
      pendingInteract = false;

      // P2 Movement, Dash & Interact (Pad 2 or Hybrid Pad 1, with Arrow Keys + RightShift + Enter fallback)
      let p2Input = null;
      let p2Fx = 0, p2Fy = 0;
      if (isCoop) {
        let p2Move = (p2Slot.connected && p2Slot.moveMag > 0) ? { x: p2Slot.moveX, y: p2Slot.moveY } : getKeyboardMoveVecP2();
        const p2Dash = pendingDashP2 || Boolean(p2Slot.connected && (p2Slot.just.a || p2Slot.just.rt || p2Slot.just.rb));
        pendingDashP2 = false;
        const p2Interact = pendingInteractP2 || Boolean(p2Slot.connected && p2Slot.just.x);
        pendingInteractP2 = false;
        p2Input = { moveVec: p2Move, dash: p2Dash, interact: p2Interact };
        if (p2Move) { p2Fx = p2Move.x; p2Fy = p2Move.y; }
      }

      // Start pauses, View toggles minimap from either connected Xbox controller
      if (core.sim.state === "playing" && !core.sim.ext?.starterDraft?.active && !core.sim.ext?.pendingChest) {
        if ((p1Slot.connected && p1Slot.just.start) || (p2Slot.connected && p2Slot.just.start)) {
          pauseRun();
        } else if ((p1Slot.connected && p1Slot.just.view) || (p2Slot.connected && p2Slot.just.view)) {
          renderer.toggleMinimap();
        }
      }

      const currSnap = core.step({ dt: rawDtMs, keys, moveVec, pick, dash, interact: doInteract, p2: p2Input, fast: true });
      processStateDiff(prevSnap, currSnap);
      prevSnap = currSnap;

      let fx = 0, fy = 0;
      if (keys.includes("u")) fy -= 1;
      if (keys.includes("d")) fy += 1;
      if (keys.includes("l")) fx -= 1;
      if (keys.includes("r")) fx += 1;
      if (fx === 0 && fy === 0 && moveVec) { fx = moveVec.x; fy = moveVec.y; }
      renderer.updateJuice(clampedSec, { x: fx, y: fy }, core.sim.player, core.sim.ext, isCoop ? { x: p2Fx, y: p2Fy } : null);
      updateHud(currSnap);
    }
  } else if (mode === "title") {
    renderer.updateJuice(clampedSec, null, core.sim.player, null);
  }

  renderer.render(core, renderOpts);
  requestAnimationFrame(frame);
}

// --- Full Xbox Controller UI Navigation (Title, Cutscenes, Co-op Draft/Level-Up, Chest, Market, Pause, Game Over) ---
function handleGamepadUi(assign) {
  if (assign.connectedCount <= 0) return;
  const anyJust = (btn) => {
    for (let i = 0; i < 2; i++) {
      const s = gamepads.getSlot(i);
      if (s.connected && s.just[btn]) return true;
    }
    return false;
  };
  const anyNav = (dir) => {
    for (let i = 0; i < 2; i++) {
      const s = gamepads.getSlot(i);
      if (s.connected && s.nav[dir]) return true;
    }
    return false;
  };

  if (anyJust("a") || anyJust("b") || anyJust("x") || anyJust("y") || anyJust("start")) {
    audio.unlock();
  }

  // 1. Cutscenes & Death Cinematic skip
  if (mode === "cutscene" && (anyJust("a") || anyJust("start") || anyJust("b"))) {
    finishCutscene();
    return;
  }
  if (mode === "dying" && (anyJust("a") || anyJust("start") || anyJust("b"))) {
    if (deathCinematic && deathCinematic.elapsed >= 0.3) finishDeathSequence();
    return;
  }

  // 2. Reliquary Chest Reveal (A claim/skip, X discard)
  if (chestOverlay.classList.contains("visible")) {
    if (anyJust("x") && chestCinematic?.revealed && !chestCinematic.discarding) {
      discardChest();
      return;
    }
    if (anyJust("a") || anyJust("start")) {
      skipOrClaimChest();
      return;
    }
    return;
  }

  // 3. Leaderboard / Codex close on B
  if (leaderboardOverlay.classList.contains("visible")) {
    if (anyJust("b") || anyJust("start")) {
      audio.playUiTick();
      leaderboardOverlay.classList.remove("visible");
    }
    return;
  }
  if (trophiesOverlay.classList.contains("visible")) {
    if (anyJust("b") || anyJust("start")) {
      audio.playUiTick();
      trophiesOverlay.classList.remove("visible");
    }
    return;
  }

  // 4. Title Screen Navigation
  if (mode === "title") {
    const stages = ["forest", "crypt", "tundra"];
    if (anyNav("up")) {
      const idx = (stages.indexOf(selectedStage) + stages.length - 1) % stages.length;
      selectedStage = stages[idx];
      renderer.setStageTheme(selectedStage);
      audio.playUiTick();
      syncTitleSelectors();
    } else if (anyNav("down")) {
      const idx = (stages.indexOf(selectedStage) + 1) % stages.length;
      selectedStage = stages[idx];
      renderer.setStageTheme(selectedStage);
      audio.playUiTick();
      syncTitleSelectors();
    }
    if (anyNav("left") || anyNav("right")) {
      selectedCoop = !selectedCoop;
      audio.playUiTick();
      syncTitleSelectors();
    }
    if (anyJust("lb") || anyJust("rb") || anyJust("x")) {
      selectedDifficulty = selectedDifficulty === "nightmare" ? "hard" : "nightmare";
      saveDifficultyPref(selectedDifficulty);
      audio.playUiTick();
      syncTitleSelectors();
    }
    if (anyJust("y")) {
      audio.playUiTick();
      openLeaderboardModal();
      return;
    }
    if (anyJust("a") || anyJust("start")) {
      startRun();
      return;
    }
    return;
  }

  // 5. Simultaneous Side-by-Side Starter Armament Draft (P1 & P2 independent!)
  if (armamentOverlay.classList.contains("visible") && core.sim.ext?.starterDraft?.active) {
    const draft = core.sim.ext.starterDraft;
    const isCoop = Boolean(core.sim.ext.coop && draft.p2Choices);
    const s1 = gamepads.getSlot(0);
    const s2 = gamepads.getSlot(1);
    let moved = false;
    if (s1.connected && (!isCoop || !draft.p1Picked)) {
      if (s1.nav.left) { p1MenuCursor = (p1MenuCursor + 2) % 3; moved = true; audio.playUiTick(); }
      if (s1.nav.right) { p1MenuCursor = (p1MenuCursor + 1) % 3; moved = true; audio.playUiTick(); }
      if (s1.just.y) { shuffleStarterArmament(0); return; }
      if (s1.just.a) { selectStarterArmament(p1MenuCursor, 0); return; }
    }
    if (isCoop && s2.connected && !draft.p2Picked) {
      if (s2.nav.left) { p2MenuCursor = (p2MenuCursor + 2) % 3; moved = true; audio.playUiTick(); }
      if (s2.nav.right) { p2MenuCursor = (p2MenuCursor + 1) % 3; moved = true; audio.playUiTick(); }
      if (s2.just.y) { shuffleStarterArmament(1); return; }
      if (s2.just.a) { selectStarterArmament(p2MenuCursor, 1); return; }
    }
    if (moved) syncOverlayCardFocus(armamentGridEl);
    return;
  }

  // 6. Simultaneous Side-by-Side Level-Up Grimoire (P1 & P2 independent!)
  if (mode === "active" && core.sim.state === "levelup" && levelUpOverlay.classList.contains("visible")) {
    const ext = core.sim.ext;
    const isCoop = Boolean(ext?.coop && ext.coopLevelUp);
    const s1 = gamepads.getSlot(0);
    const s2 = gamepads.getSlot(1);
    let moved = false;
    if (s1.connected && (!isCoop || !ext.coopLevelUp.p1Picked)) {
      const len1 = Math.max(1, (core.sim.levelUpChoices || []).length);
      if (s1.nav.left) { p1MenuCursor = (p1MenuCursor + len1 - 1) % len1; moved = true; audio.playUiTick(); }
      if (s1.nav.right) { p1MenuCursor = (p1MenuCursor + 1) % len1; moved = true; audio.playUiTick(); }
      if (s1.just.y) { doLevelUpReroll(0); return; }
      if (s1.just.x) {
        const bRes = core.banishLevelUpChoice(p1MenuCursor, 0);
        if (bRes?.ok) { audio.playBanish(); renderedChoicesKey = ""; renderLevelUpModal(core.sim); }
        return;
      }
      if (s1.just.a) { selectUpgrade(p1MenuCursor, 0); return; }
    }
    if (isCoop && s2.connected && !ext.coopLevelUp.p2Picked) {
      const len2 = Math.max(1, (ext.p2LevelUpChoices || []).length);
      if (s2.nav.left) { p2MenuCursor = (p2MenuCursor + len2 - 1) % len2; moved = true; audio.playUiTick(); }
      if (s2.nav.right) { p2MenuCursor = (p2MenuCursor + 1) % len2; moved = true; audio.playUiTick(); }
      if (s2.just.y) { doLevelUpReroll(1); return; }
      if (s2.just.a) { selectUpgrade(p2MenuCursor, 1); return; }
    }
    if (moved) syncOverlayCardFocus(grimoireGridEl);
    return;
  }

  // 7. Pause Menu Navigation
  if (mode === "paused" && pauseOverlay.classList.contains("visible")) {
    const items = [btnResume, btnPauseRestart, btnPauseMenu];
    if (anyJust("b") || anyJust("start")) {
      resumeRun();
      return;
    }
    if (core.sim.ext?.coop && (anyJust("lb") || anyJust("rb"))) {
      pauseInspectHunter = pauseInspectHunter === 0 ? 1 : 0;
      audio.playUiTick();
      renderPauseModal();
    }
    if (anyNav("up")) {
      activeMenuFocusIdx = (activeMenuFocusIdx + items.length - 1) % items.length;
      audio.playUiTick();
    } else if (anyNav("down")) {
      activeMenuFocusIdx = (activeMenuFocusIdx + 1) % items.length;
      audio.playUiTick();
    }
    items.forEach((el, idx) => el?.classList.toggle("active", idx === activeMenuFocusIdx));
    if (anyJust("a")) {
      items[activeMenuFocusIdx]?.click();
    }
    return;
  }

  // 8. Hollow Market Shop Navigation
  if (mode === "shop" && shopOverlay.classList.contains("visible")) {
    const btns = Array.from(shopOverlay.querySelectorAll(".market-pedestal:not(:disabled), .market-svc-btn:not(:disabled), #btnShopDescend, #btnShopRetire"));
    if (btns.length) {
      activeMenuFocusIdx = Math.max(0, Math.min(btns.length - 1, activeMenuFocusIdx));
      if (anyNav("left") || anyNav("up")) {
        activeMenuFocusIdx = (activeMenuFocusIdx + btns.length - 1) % btns.length;
        audio.playUiTick();
      } else if (anyNav("right") || anyNav("down")) {
        activeMenuFocusIdx = (activeMenuFocusIdx + 1) % btns.length;
        audio.playUiTick();
      }
      btns.forEach((b, i) => b.classList.toggle("gp-focus-p1", i === activeMenuFocusIdx));
      if (anyJust("a")) {
        btns[activeMenuFocusIdx]?.click();
        return;
      }
      if (anyJust("start")) {
        descendToNextStage();
        return;
      }
    }
    return;
  }

  // 9. Game Over / Victory Screen
  if (gameOverOverlay.classList.contains("visible")) {
    if (performance.now() < gameOverGuardUntil) return;
    if (anyJust("a") || anyJust("start")) {
      btnRetry.click();
      return;
    }
    if (anyJust("b")) {
      btnGameOverMenu.click();
      return;
    }
  }
}

// --- Event Listeners ---
window.addEventListener("resize", () => renderer.resize());

window.addEventListener("keydown", (e) => {
  // Never hijack keyboard typing inside any leaderboard/callsign text input!
  if (document.activeElement && document.activeElement.tagName === "INPUT") {
    if (e.key === "Escape") document.activeElement.blur();
    return;
  }
  audio.unlock();
  const k = e.key.toLowerCase();

  // Anti-mash guard on Game Over so skipping death animation never restarts prematurely
  if (gameOverOverlay.classList.contains("visible") && (k === " " || k === "enter")) {
    e.preventDefault();
    if (performance.now() < gameOverGuardUntil) return;
    return;
  }

  if (chestOverlay.classList.contains("visible")) {
    if (k === "x" && !e.repeat) {
      if (chestCinematic && chestCinematic.revealed && !chestCinematic.discarding) {
        e.preventDefault();
        discardChest();
      }
      return;
    }
    if ((k === " " || k === "enter" || k === "escape") && !e.repeat) {
      e.preventDefault();
      skipOrClaimChest();
      return;
    }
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
    if (leaderboardOverlay.classList.contains("visible")) {
      e.preventDefault();
      leaderboardOverlay.classList.remove("visible");
      return;
    }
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

  if (mode === "title" && !trophiesOverlay.classList.contains("visible") && !leaderboardOverlay.classList.contains("visible") && (k === "enter" || k === " ")) {
    e.preventDefault();
    startRun();
    return;
  }

  if (mode === "active" && core.sim.state === "gameover" && (k === "enter" || k === " ")) {
    e.preventDefault();
    startRun({ skipIntro: true });
    return;
  }

  if (armamentOverlay.classList.contains("visible") && core.sim.ext?.starterDraft?.active) {
    const draft = core.sim.ext.starterDraft;
    const isCoop = Boolean(core.sim.ext.coop && draft.p2Choices);
    if (k === "1" || k === "2" || k === "3") {
      e.preventDefault();
      selectStarterArmament(Number(k) - 1, 0);
      return;
    }
    if (isCoop && (k === "7" || k === "8" || k === "9")) {
      e.preventDefault();
      selectStarterArmament(Number(k) - 7, 1);
      return;
    }
    if (isCoop && !draft.p2Picked) {
      if (k === "arrowleft") { e.preventDefault(); p2MenuCursor = (p2MenuCursor + 2) % 3; audio.playUiTick(); syncOverlayCardFocus(armamentGridEl); return; }
      if (k === "arrowright") { e.preventDefault(); p2MenuCursor = (p2MenuCursor + 1) % 3; audio.playUiTick(); syncOverlayCardFocus(armamentGridEl); return; }
      if (k === "enter" && !e.repeat) { e.preventDefault(); selectStarterArmament(p2MenuCursor, 1); return; }
    }
    if (k === "r" && !e.repeat) {
      e.preventDefault();
      shuffleStarterArmament(0);
      return;
    }
    return;
  }

  if (mode === "active" && core.sim.state === "levelup") {
    const isCoop = Boolean(core.sim.ext?.coop && core.sim.ext.coopLevelUp);
    if (k === "1" || k === "2" || k === "3") {
      e.preventDefault();
      selectUpgrade(Number(k) - 1, 0);
      return;
    }
    if (isCoop && (k === "7" || k === "8" || k === "9")) {
      e.preventDefault();
      selectUpgrade(Number(k) - 7, 1);
      return;
    }
    if (isCoop && !core.sim.ext.coopLevelUp.p2Picked) {
      if (k === "arrowleft") { e.preventDefault(); p2MenuCursor = (p2MenuCursor + 2) % 3; audio.playUiTick(); syncOverlayCardFocus(grimoireGridEl); return; }
      if (k === "arrowright") { e.preventDefault(); p2MenuCursor = (p2MenuCursor + 1) % 3; audio.playUiTick(); syncOverlayCardFocus(grimoireGridEl); return; }
      if (k === "enter" && !e.repeat) { e.preventDefault(); selectUpgrade(p2MenuCursor, 1); return; }
    }
    if (k === "r" && !e.repeat) {
      e.preventDefault();
      doLevelUpReroll(0);
      return;
    }
    if (k === "b" && !e.repeat) {
      e.preventDefault();
      toggleLevelUpBanish();
      return;
    }
  }

  if (mode === "active" && core.sim.state === "playing" && (k === " " || e.code === "ShiftLeft") && !e.repeat) {
    e.preventDefault();
    pendingDash = true;
    return;
  }

  if (mode === "active" && core.sim.state === "playing" && core.sim.ext?.coop && (e.code === "ShiftRight" || k === "/") && !e.repeat) {
    e.preventDefault();
    pendingDashP2 = true;
    return;
  }

  if (mode === "active" && core.sim.state === "playing" && k === "e" && !e.repeat) {
    e.preventDefault();
    pendingInteract = true;
    return;
  }

  if (mode === "active" && core.sim.state === "playing" && core.sim.ext?.coop && k === "enter" && !e.repeat) {
    e.preventDefault();
    pendingInteractP2 = true;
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
    if (chestCinematic.elapsed >= 0.45) revealChestCardNow();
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
  if (mode === "title" && e.pointerType !== "touch") {
    const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    renderer.setTitleParallax(nx, ny);
  }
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
btnTouchInteract.addEventListener("pointerdown", (e) => {
  e.stopPropagation();
  audio.unlock();
  if (mode === "active" && core.sim.state === "playing") pendingInteract = true;
});

btnPlay.addEventListener("click", () => startRun());
btnHallOfDusk.addEventListener("click", () => { audio.unlock(); audio.playUiTick(); openLeaderboardModal(); });
reigningHunterEl.addEventListener("click", () => { audio.unlock(); audio.playUiTick(); openLeaderboardModal(); });
if (pendingRunPillEl) {
  pendingRunPillEl.addEventListener("click", () => { audio.unlock(); audio.playUiTick(); openLeaderboardModal({ focusPending: true }); });
}
btnLbClose.addEventListener("click", () => { audio.playUiTick(); leaderboardOverlay.classList.remove("visible"); });
btnHallOfDusk.addEventListener("mouseenter", () => audio.playUiTick());

if (lbCallsignFormEl) {
  const commitCallsign = () => {
    const clean = sanitizeHunterName(lbCallsignInputEl.value);
    if (clean.length >= 2) {
      saveHunterName(clean);
      lbCallsignInputEl.value = clean;
      btnLbCallsignSave.textContent = "SAVED";
      setTimeout(() => { btnLbCallsignSave.textContent = "SAVE"; }, 1200);
    }
  };
  lbCallsignFormEl.addEventListener("submit", (e) => {
    e.preventDefault();
    audio.playUiTick();
    commitCallsign();
  });
  lbCallsignInputEl.addEventListener("blur", commitCallsign);
}

if (lbPendingBannerEl) {
  lbPendingBannerEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pending = loadPendingRun();
    if (!pending) { syncPendingRunUI(); return; }
    const clean = sanitizeHunterName(lbPendingNameInputEl.value);
    if (clean.length < 2) {
      lbPendingNameInputEl.focus();
      return;
    }
    audio.unlock();
    btnLbPendingClaim.disabled = true;
    btnLbPendingClaim.textContent = "CLAIMING...";
    const res = await submitLeaderboardRun({ ...pending, name: clean }, { keepalive: true });
    if (res && res.ok) {
      audio.playShopBuy();
      syncPendingRunUI();
      refreshLeaderboard();
      refreshReigningHunter();
    } else {
      btnLbPendingClaim.disabled = false;
      btnLbPendingClaim.textContent = "CLAIM";
    }
  });
  btnLbPendingDismiss.addEventListener("click", () => {
    audio.playUiTick();
    clearPendingRun();
    syncPendingRunUI();
  });
}

if (lbBoardTabsEl) {
  lbBoardTabsEl.querySelectorAll(".lb-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      audio.playUiTick();
      const b = tab.dataset.board;
      lbBoardFilter = (b === "legacy" || b === "coop" || b === "daily") ? b : "current";
      lbBoardTabsEl.querySelectorAll(".lb-tab").forEach((t) => t.classList.toggle("active", t === tab));
      refreshLeaderboard();
    });
  });
}

lbStageTabsEl.querySelectorAll(".lb-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    audio.playUiTick();
    lbStageFilter = tab.dataset.stage || "all";
    lbStageTabsEl.querySelectorAll(".lb-tab").forEach((t) => t.classList.toggle("active", t === tab));
    refreshLeaderboard();
  });
});
lbDiffTabsEl.querySelectorAll(".lb-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    audio.playUiTick();
    lbDiffFilter = tab.dataset.diff || "all";
    lbDiffTabsEl.querySelectorAll(".lb-tab").forEach((t) => t.classList.toggle("active", t === tab));
    refreshLeaderboard();
  });
});

function flushPendingScoreBeforeLeave() {
  if (!currentRunScorePayload) return;
  const typed = sanitizeHunterName(hunterNameInputEl.value);
  if ((!currentRunSubmitted || currentRunEditingName) && typed.length >= 2) {
    currentRunSubmitted = true;
    currentRunEditingName = false;
    submitLeaderboardRun({ ...currentRunScorePayload, name: typed }, { keepalive: true }).then(() => {
      syncPendingRunUI();
      refreshReigningHunter();
    });
  }
}

scoreSubmitFormEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentRunScorePayload) return;
  if (currentRunSubmitted && !currentRunEditingName) return;
  const typed = sanitizeHunterName(hunterNameInputEl.value);
  if (typed.length < 2) {
    hunterNameInputEl.focus();
    return;
  }
  audio.unlock();
  btnSubmitScore.disabled = true;
  btnSubmitScore.textContent = currentRunEditingName ? "Saving..." : "Recording...";
  const res = await submitLeaderboardRun({
    ...currentRunScorePayload,
    name: typed,
  }, { keepalive: true });
  if (res && res.ok) {
    currentRunSubmitted = true;
    currentRunEditingName = false;
    audio.playShopBuy();
    scoreSubmitFormEl.style.display = "none";
    const dispName = res.entry?.name || typed;
    const rankLabel = res.isPersonalBest === false ? `Best #${res.rank || 1}` : `#${res.rank || 1}`;
    scoreRecordedMsgEl.textContent = `✦ Recorded as ${dispName} · ${rankLabel}`;
    scoreRecordedRowEl.style.display = "flex";
    syncPendingRunUI();
    refreshReigningHunter();
  } else {
    btnSubmitScore.disabled = false;
    btnSubmitScore.textContent = currentRunEditingName ? "Save" : "Record";
  }
});

if (btnChangeNameEnd) {
  btnChangeNameEnd.addEventListener("click", () => {
    audio.playUiTick();
    currentRunEditingName = true;
    hunterNameInputEl.value = loadSavedHunterName();
    btnSubmitScore.disabled = false;
    btnSubmitScore.textContent = "Save";
    scoreRecordedRowEl.style.display = "none";
    scoreSubmitFormEl.style.display = "flex";
    hunterNameInputEl.focus();
    hunterNameInputEl.select();
  });
}
btnViewHallFromEnd.addEventListener("click", () => { audio.playUiTick(); openLeaderboardModal(); });

btnTrophies.addEventListener("click", () => { audio.unlock(); openTrophiesModal(); });
tabTrophies.addEventListener("click", () => renderCodexModal("trophies"));
tabRelics.addEventListener("click", () => renderCodexModal("relics"));
if (tabBestiary) tabBestiary.addEventListener("click", () => renderCodexModal("bestiary"));
btnTrophiesClose.addEventListener("click", () => trophiesOverlay.classList.remove("visible"));
btnClaimChest.addEventListener("click", claimChest);
if (btnDiscardChest) {
  btnDiscardChest.addEventListener("click", () => discardChest());
  btnDiscardChest.addEventListener("mouseenter", () => audio.playUiTick());
}
btnLevelReroll.addEventListener("click", () => doLevelUpReroll(0));
if (btnLevelBanish) btnLevelBanish.addEventListener("click", toggleLevelUpBanish);
btnArmamentShuffle.addEventListener("click", shuffleStarterArmament);
btnPlay.addEventListener("mouseenter", () => audio.playUiTick());
btnTrophies.addEventListener("mouseenter", () => audio.playUiTick());

btnShopHeal.addEventListener("click", () => {
  const r = core.shopBuyHeal();
  if (r.ok) {
    shopPurchasesInRun++;
    audio.playShopBuy();
    if (shopPurchasesInRun >= 3) unlockTrophy("hollow_patron");
    shopFeedbackEl.textContent = `Restored +${r.healed} HP!`;
    renderShopModal();
  } else if (r.reason === "souls") {
    triggerDenyShake(btnShopHeal, `Need ✦ ${core.sim.ext.shop.healPrice - core.sim.ext.souls} more.`);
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
    triggerDenyShake(btnShopWhetstone, `Need ✦ ${core.sim.ext.shop.whetstonePrice - core.sim.ext.souls} more.`);
  }
});
btnShopReroll.addEventListener("click", () => {
  const r = core.shopReroll();
  if (r.ok) {
    audio.playShopBuy();
    shopFeedbackEl.textContent = "The Peddler reveals fresh wares.";
    renderShopModal();
  } else if (r.reason === "souls") {
    triggerDenyShake(btnShopReroll, `Need ✦ ${core.sim.ext.shop.rerollPrice - core.sim.ext.souls} more.`);
  }
});
btnShopDescend.addEventListener("click", descendToNextStage);
btnShopRetire.addEventListener("click", () => showEndRunModal({ retired: true }));
[btnClaimChest, btnShopHeal, btnShopWhetstone, btnShopReroll, btnShopDescend, btnShopRetire].forEach((b) => {
  if (b) b.addEventListener("mouseenter", () => audio.playUiTick());
});

btnResume.addEventListener("click", resumeRun);
btnPauseRestart.addEventListener("click", () => startRun({ skipIntro: true }));
btnPauseMenu.addEventListener("click", returnToTitle);
if (tabPauseP1El) tabPauseP1El.addEventListener("click", () => { pauseInspectHunter = 0; audio.playUiTick(); renderPauseModal(); });
if (tabPauseP2El) tabPauseP2El.addEventListener("click", () => { pauseInspectHunter = 1; audio.playUiTick(); renderPauseModal(); });
gamepads.onChange(() => { updatePadStatusBanner(); });
[btnResume, btnPauseRestart, btnPauseMenu].forEach((b) => b.addEventListener("mouseenter", () => audio.playUiTick()));
if (btnPauseSfx) btnPauseSfx.addEventListener("click", () => { audio.unlock(); audio.toggleMute(); syncAudioButtons(); });
if (btnPauseMusic) btnPauseMusic.addEventListener("click", () => { audio.unlock(); audio.toggleMusicMute(); syncAudioButtons(); });
btnRetry.addEventListener("click", () => {
  if (performance.now() < gameOverGuardUntil) return;
  flushPendingScoreBeforeLeave();
  startRun({ skipIntro: true });
});
btnGameOverMenu.addEventListener("click", () => {
  flushPendingScoreBeforeLeave();
  returnToTitle();
});
btnPause.addEventListener("click", () => { audio.unlock(); hideTooltip(); togglePause(); });
btnMusic.addEventListener("click", () => { audio.unlock(); audio.toggleMusicMute(); syncAudioButtons(); });
btnMute.addEventListener("click", () => { audio.unlock(); audio.toggleMute(); syncAudioButtons(); });
[btnPause, btnMusic, btnMute].forEach((b) => b.addEventListener("mouseenter", () => audio.playUiTick()));
bindTooltip(btnPause, () => ({ name: "Pause [P]" }));
bindTooltip(btnMusic, () => ({ name: audio.isMusicMuted() ? "Music: Off" : "Music" }));
bindTooltip(btnMute, () => ({ name: audio.isMuted() ? "Unmute [M]" : "Mute [M]" }));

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
  getGamepads: () => gamepads,
  setCoopMode: (flag) => { selectedCoop = Boolean(flag); syncTitleSelectors(); },
  startCoopRun: ({ skipIntro = true } = {}) => { selectedCoop = true; syncTitleSelectors(); startRun({ skipIntro }); },
  selectStarterArmamentFor: (idx, pIdx = 0) => selectStarterArmament(idx, pIdx),
  selectUpgradeFor: (idx, pIdx = 0) => selectUpgrade(idx, pIdx),
  getWeaponDefs: () => ALL_WEAPON_BY_ID,
  getEnemyDefs: () => ({ ...ENEMY_DEFS, ...EXT_ENEMY_DEFS }),
  getChestCinematic: () => chestCinematic,
  getDeathCinematic: () => deathCinematic,
  openShopModal: () => { core.openHollowMarket(); openShopModal(); },
  openChestModal: (pc) => { core.sim.ext.pendingChest = pc; openChestModal(pc); },
  stepChestTo: (targetSec) => {
    if (!chestCinematic) return;
    const step = 0.04;
    while (chestCinematic && chestCinematic.elapsed < targetSec) {
      stepChestCinematic(Math.min(step, targetSec - chestCinematic.elapsed));
    }
  },
  revealChestNow: () => revealChestCardNow(),
  claimChest: () => claimChest(),
  discardChest: (opts) => discardChest(opts),
  triggerDeathSequence: () => { core.sim.player.hp = 0; core.sim.player.dead = true; core.sim.state = "gameover"; startDeathSequence(); },
  finishDeathSequence: () => finishDeathSequence(),
  renderLevelUpNow: () => renderLevelUpModal(core.snapshot()),
  renderArmamentDraft: () => renderArmamentDraft(),
  selectStarterArmament: (idx) => selectStarterArmament(idx),
  shuffleStarterArmament: () => shuffleStarterArmament(),
  descendToNextStage: () => descendToNextStage(),
  pauseRun: () => pauseRun(),
  resumeRun: () => resumeRun(),
  openLeaderboardModal: () => openLeaderboardModal(),
  showEndRunNow: () => showEndRunModal({ retired: false }),
  refreshReigningHunter: () => refreshReigningHunter(),
  updateHudNow: () => updateHud(core.snapshot()),
  interactNow: () => { const r = core.interact(); updateHud(core.snapshot()); return r; },
  spawnBulletHellStress: ({ enemyCount = 250, playerProj = 95, enemyProj = 95 } = {}) => {
    const sim = core.sim;
    const ext = sim.ext;
    sim.player.invincible = true;
    sim.player.invincibleTimer = 999;
    // Equip high-cadence + RoR2 proc weapons & infinite stacked relics
    const wantWeapons = ["whip", "sawblade", "tome", "railgun", "totem", "magic_wand"];
    sim.player.weapons = wantWeapons.map((id) => ({
      def: ALL_WEAPON_BY_ID[id], id, level: 10, cooldown: 0.05, shards: null,
    }));
    const stackRelics = ["wisp_lantern", "lute_of_ruin", "atg_bone_pod", "shatterglass_lens", "ember_signet", "obsidian_glass", "crows_talons", "hunters_glass"];
    for (const rid of stackRelics) { core.grantRelic(rid); core.grantRelic(rid); }
    ext.souls = 450;
    ext.stylePoints = 980;
    ext.styleRankIdx = 5;
    // Spawn 250 enemies distributed around viewport + 1 Boss
    const px = sim.player.x, py = sim.player.y;
    const sample = sim.enemies[0] || {
      type: { id: "skeleton", hp: 40, speed: 70, damage: 10, exp: 8, size: 14 },
      id: "skeleton", size: 14, speed: 70, damage: 10, expValue: 8,
    };
    while (sim.enemies.length < enemyCount) {
      const a = Math.random() * Math.PI * 2;
      const d = 110 + Math.random() * 440;
      const isBoss = sim.enemies.length === 0;
      sim.enemies.push({
        uid: 50000 + sim.enemies.length,
        x: Math.max(80, Math.min(2320, px + Math.cos(a) * d)),
        y: Math.max(80, Math.min(1520, py + Math.sin(a) * d)),
        type: sample.type,
        size: isBoss ? 38 : 14,
        maxHp: isBoss ? 4000 : 120,
        hp: isBoss ? 3200 : 120,
        speed: 55,
        damage: 10,
        expValue: 10,
        id: isBoss ? "reaper" : (sim.enemies.length % 3 === 0 ? "bat" : sim.enemies.length % 3 === 1 ? "zombie" : "skeleton"),
        boss: isBoss,
        miniboss: false,
        champion: sim.enemies.length % 9 === 0,
        flashTimer: 0, ability: null, abilityTimer: 5, telegraphTimer: 0, telegraphAngle: 0, telegraphKind: null, spiralPhase: 0,
        archetype: "chaser", ranged: false, splitter: false, dasher: false, shielded: false, bomber: false, illusionist: false,
        fireTimer: 0, dashTimer: 0, dashActive: 0, dashAngle: 0, shieldHp: 0, fuseTimer: 0, fuseArmed: false, cloneTimer: 0,
        slowTimer: 0, slowPct: 0, stunTimer: 0, blightTimer: 0, blightDmg: 0, blightTick: 0, blightEvolved: false,
        vulnTimer: 0, vulnPct: 0, procIcd: 0, lastExcessDmg: 0, deathChainDepth: 0, phase: 1, bossAttackIdx: 0, bossSubTimer: 0,
        bossChainLeft: 0, isBossEcho: false, isClone: false,
      });
    }
    for (let i = 0; i < playerProj; i++) {
      const a = (i / playerProj) * Math.PI * 2;
      const ids = ["tome", "sawblade", "atg_missile", "magic_wand", "knife"];
      const id = ids[i % ids.length];
      sim.projectiles.push({
        uid: 70000 + i, x: px + Math.cos(a) * 60, y: py + Math.sin(a) * 60, startX: px, startY: py,
        angle: a, def: ALL_WEAPON_BY_ID[id] || { id }, damage: 25, level: 5, size: 9, speed: 320,
        piercing: true, homing: id === "tome" || id === "atg_missile", arc: false, boomerang: false,
        explode: false, explodeRadius: 0, vx: Math.cos(a) * 320, vy: Math.sin(a) * 320,
        life: 6.0, hitEnemies: new Set(), shouldRemove: false, travelDist: 0, maxDist: 1600, id, bouncesLeft: 3,
      });
    }
    for (let i = 0; i < enemyProj; i++) {
      const a = (i / enemyProj) * Math.PI * 2;
      const kinds = ["orb", "void", "chrono"];
      sim.enemyProjectiles.push({
        uid: 80000 + i, x: px + Math.cos(a) * 260, y: py + Math.sin(a) * 260,
        vx: -Math.cos(a) * 90, vy: -Math.sin(a) * 90, damage: 8, life: 6.0, size: 7,
        shouldRemove: false, kind: kinds[i % kinds.length],
      });
    }
    return { enemies: sim.enemies.length, playerProj: sim.projectiles.length, enemyProj: sim.enemyProjectiles.length };
  },
};

// --- Bootstrap ---
buildTitleSelectors();
syncTitleSelectors();
syncAudioButtons();
refreshReigningHunter();
syncPendingRunUI();
renderer.resetJuice(core.sim.player.x, core.sim.player.y);
requestAnimationFrame(frame);
