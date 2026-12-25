// Hall of Dusk — Hunter Score Formula, Pending Run Recovery & Leaderboard Client.

const LOCAL_LEGACY_LB_KEY = "duskward_hall_of_dusk_v1";
const LOCAL_CURRENT_LB_KEY = "duskward_hall_of_dusk_v2";
const LOCAL_COOP_LB_KEY = "duskward_hall_of_dusk_coop_v1";
const LOCAL_DAILY_LB_PREFIX = "duskward_hall_of_dusk_daily_";
const NAME_STORAGE_KEY = "duskward_hunter_name_v1";
const OWN_RUNS_KEY = "duskward_own_runs_v1";
const PENDING_RUN_KEY = "duskward_pending_run";

function localBoardStoreKey(board, dateKey = "") {
  if (board === "legacy") return LOCAL_LEGACY_LB_KEY;
  if (board === "coop") return LOCAL_COOP_LB_KEY;
  if (board === "daily") return `${LOCAL_DAILY_LB_PREFIX}${dateKey || new Date().toISOString().slice(0, 10)}`;
  return LOCAL_CURRENT_LB_KEY;
}

export const SCORE_VERSION = 2;

const STYLE_SCORE_BONUS = Object.freeze([0, 80, 180, 320, 500, 750, 1050]);

// Compact Arcade Score Formula (v2):
// Diminishing returns on kill-farming & time so Boss kills, Descent depth & Style Rank lead the board.
// Stage 1-2 solid runs land ~1,500-5,500; deep Stage 3-5 Nightmare descents land ~8,000-22,000.
export function computeHunterScore({
  timeSec = 0,
  kills = 0,
  mainBosses = 0,
  miniBosses = 0,
  descentLevel = 0,
  peakStyleIdx = 0,
  difficulty = "hard",
} = {}) {
  const sec = Math.max(0, Math.floor(timeSec));
  const k = Math.max(0, Math.floor(kills));
  const timePts = Math.min(sec, 300) * 1.2 + Math.max(0, sec - 300) * 0.45;
  const killPts = 52 * Math.sqrt(k) + Math.min(k, 2000) * 0.15;
  const bossPts = Math.max(0, mainBosses) * 850 + Math.max(0, miniBosses) * 220;
  const descentPts = Math.max(0, descentLevel) * 650;
  const stylePts = STYLE_SCORE_BONUS[Math.max(0, Math.min(STYLE_SCORE_BONUS.length - 1, peakStyleIdx))] || 0;
  const diffMult = difficulty === "nightmare" ? 1.35 : 1.0;
  return Math.round((timePts + killPts + bossPts + descentPts + stylePts) * diffMult);
}

export function generateClientRunId() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {}
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function sanitizeHunterName(raw, maxLen = 16) {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/<[^>]*>/g, "")
    .replace(/[^a-zA-Z0-9 _\-'.&]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function loadJson(key, fallback) {
  try {
    const raw = window.localStorage?.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

function saveJson(key, val) {
  try { window.localStorage?.setItem(key, JSON.stringify(val)); } catch {}
}

export function loadSavedHunterName() {
  try {
    const raw = window.localStorage?.getItem(NAME_STORAGE_KEY) || "";
    const clean = sanitizeHunterName(raw);
    return clean.length >= 2 ? clean : "";
  } catch { return ""; }
}

export function saveHunterName(name) {
  const clean = sanitizeHunterName(String(name || ""));
  try {
    if (clean.length >= 2) window.localStorage?.setItem(NAME_STORAGE_KEY, clean);
    else window.localStorage?.removeItem(NAME_STORAGE_KEY);
  } catch {}
  return clean;
}

export function loadPendingRun() {
  const obj = loadJson(PENDING_RUN_KEY, null);
  if (!obj || typeof obj !== "object" || !(obj.score > 0)) return null;
  return obj;
}

export function savePendingRun(payload) {
  if (!payload || typeof payload !== "object") return;
  saveJson(PENDING_RUN_KEY, { ...payload, savedAt: Date.now() });
}

export function clearPendingRun(matchClientRunId = "") {
  try {
    if (matchClientRunId) {
      const cur = loadPendingRun();
      if (cur && cur.clientRunId && cur.clientRunId !== matchClientRunId) return;
    }
    window.localStorage?.removeItem(PENDING_RUN_KEY);
  } catch {}
}

export function getOwnRunIds() {
  return new Set(loadJson(OWN_RUNS_KEY, []));
}

function markOwnRunId(id) {
  if (!id) return;
  const arr = loadJson(OWN_RUNS_KEY, []);
  if (!arr.includes(id)) {
    arr.unshift(id);
    saveJson(OWN_RUNS_KEY, arr.slice(0, 80));
  }
}

function filterAndRankLocal(entries, { stage = "all", difficulty = "all", limit = 50, uniqueHunters = false } = {}) {
  const list = entries.filter((e) => {
    if (!e || typeof e.score !== "number") return false;
    if (stage !== "all" && e.stage !== stage) return false;
    if (difficulty !== "all" && e.difficulty !== difficulty) return false;
    return true;
  });
  list.sort((a, b) => (b.score - a.score) || (b.kills - a.kills) || (b.timeSec - a.timeSec));

  let src = list;
  if (uniqueHunters) {
    const seen = new Set();
    src = [];
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const norm = String(e.name || "").trim().toLowerCase();
      const key = (!norm || norm === "unnamed hunter") ? `anon:${e.id}` : `name:${norm}`;
      if (seen.has(key)) continue;
      seen.add(key);
      src.push(e);
    }
  }
  return src.slice(0, limit).map((e, idx) => ({ ...e, rank: idx + 1 }));
}

function saveLocalEntry(entry, board = "current", dateKey = "") {
  const storeKey = localBoardStoreKey(board, dateKey);
  const arr = loadJson(storeKey, []);
  const existingIdx = arr.findIndex((x) =>
    x.id === entry.id || (entry.clientRunId && x.clientRunId === entry.clientRunId)
  );
  if (existingIdx >= 0) {
    arr[existingIdx] = { ...arr[existingIdx], ...entry, name: entry.name };
  } else {
    arr.push(entry);
  }
  arr.sort((a, b) => (b.score - a.score) || (b.kills - a.kills));
  const trimmed = arr.slice(0, 200);
  saveJson(storeKey, trimmed);
  const uniqueHunters = board !== "legacy";
  const ranked = filterAndRankLocal(trimmed, { stage: "all", difficulty: "all", limit: 200, uniqueHunters });
  const norm = String(entry.name || "").trim().toLowerCase();
  const exact = ranked.find((x) => x.id === entry.id || (entry.clientRunId && x.clientRunId === entry.clientRunId));
  const byName = (!exact && uniqueHunters && norm && norm !== "unnamed hunter")
    ? ranked.find((x) => String(x.name || "").trim().toLowerCase() === norm)
    : null;
  return {
    rank: exact ? exact.rank : (byName ? byName.rank : ranked.length + 1),
    isPersonalBest: Boolean(exact) || !byName,
  };
}

export async function fetchLeaderboard({ board = "current", date = "", stage = "all", difficulty = "all", limit = 50 } = {}) {
  const safeBoard = board === "legacy" ? "legacy" : board === "coop" ? "coop" : board === "daily" ? "daily" : "current";
  const qs = new URLSearchParams({ board: safeBoard, stage, difficulty, limit: String(limit) });
  if (safeBoard === "daily" && date) qs.set("date", date);
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const resp = await fetch(`/api/leaderboard?${qs.toString()}`, { signal: ctrl.signal, cache: "no-store" });
    clearTimeout(timer);
    if (resp.ok) {
      const data = await resp.json();
      if (data && data.mode === "global" && Array.isArray(data.entries)) {
        return { mode: "global", board: data.board || safeBoard, dateKey: data.dateKey || date, entries: data.entries };
      }
    }
  } catch { /* fallback cleanly to local archive */ }

  const storeKey = localBoardStoreKey(safeBoard, date);
  const localEntries = loadJson(storeKey, []);
  return {
    mode: "local",
    board: safeBoard,
    dateKey: date,
    entries: filterAndRankLocal(localEntries, { stage, difficulty, limit, uniqueHunters: safeBoard !== "legacy" }),
  };
}

export async function submitLeaderboardRun(payload, { keepalive = false } = {}) {
  const explicitBoard = payload.board === "coop" ? "coop" : payload.board === "daily" ? "daily" : "";
  const cleaned = sanitizeHunterName(String(payload.name || ""), explicitBoard === "coop" ? 24 : 16);
  const cleanName = cleaned.length >= 2 ? cleaned : "Unnamed Hunter";
  if (cleaned.length >= 2 && explicitBoard !== "coop") saveHunterName(cleanName);

  // Preserve explicit scoreVersion if buffered from before v2; default new runs to SCORE_VERSION (2)
  const scoreVersion = payload.scoreVersion !== undefined ? Number(payload.scoreVersion) : SCORE_VERSION;
  const targetBoard = explicitBoard || (scoreVersion >= SCORE_VERSION ? "current" : "legacy");
  const dateKey = payload.dailyDate || "";
  const reqPayload = { ...payload, scoreVersion, board: targetBoard, name: cleanName };
  try {
    const fetchOpts = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(reqPayload),
    };
    let timer = null;
    if (keepalive) {
      fetchOpts.keepalive = true;
    } else {
      const ctrl = new AbortController();
      timer = setTimeout(() => ctrl.abort(), 4500);
      fetchOpts.signal = ctrl.signal;
    }
    const resp = await fetch("/api/leaderboard", fetchOpts);
    if (timer) clearTimeout(timer);
    if (resp.ok) {
      const data = await resp.json();
      if (data && data.ok && data.entry) {
        markOwnRunId(data.entry.id);
        clearPendingRun(payload.clientRunId || "");
        if (data.mode === "global") {
          return {
            ok: true,
            mode: "global",
            board: data.board || targetBoard,
            entry: data.entry,
            rank: data.rank || 1,
            updated: Boolean(data.updated),
            isPersonalBest: data.isPersonalBest !== false,
          };
        }
        const localRes = saveLocalEntry(data.entry, targetBoard, dateKey);
        return {
          ok: true,
          mode: "local",
          board: targetBoard,
          entry: data.entry,
          rank: localRes.rank,
          updated: Boolean(data.updated),
          isPersonalBest: localRes.isPersonalBest,
        };
      }
    }
  } catch { /* fallback cleanly to local archive */ }

  const localId = payload.clientRunId
    ? `run_${payload.clientRunId}`
    : `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const localEntry = {
    id: localId,
    ...(payload.clientRunId ? { clientRunId: payload.clientRunId } : {}),
    scoreVersion,
    name: cleanName,
    score: Math.round(Number(payload.score) || 0),
    stage: payload.stage || "forest",
    difficulty: payload.difficulty || "hard",
    descent: Math.max(1, Math.round(Number(payload.descent) || 1)),
    timeSec: Math.max(0, Math.round(Number(payload.timeSec) || 0)),
    kills: Math.max(0, Math.round(Number(payload.kills) || 0)),
    level: Math.max(1, Math.round(Number(payload.level) || 1)),
    peakStyle: payload.peakStyle || "D",
    weapons: Array.isArray(payload.weapons) ? payload.weapons.slice(0, 6) : [],
    relicCount: Math.max(0, Math.round(Number(payload.relicCount) || 0)),
    ...(payload.hunter ? { hunter: payload.hunter } : {}),
    ...(payload.p2Hunter ? { p2Hunter: payload.p2Hunter } : {}),
    ...(dateKey ? { dailyDate: dateKey } : {}),
    createdAt: Date.now(),
  };
  markOwnRunId(localEntry.id);
  clearPendingRun(payload.clientRunId || "");
  const localRes = saveLocalEntry(localEntry, targetBoard, dateKey);
  return {
    ok: true,
    mode: "local",
    board: targetBoard,
    entry: localEntry,
    rank: localRes.rank,
    isPersonalBest: localRes.isPersonalBest,
  };
}
