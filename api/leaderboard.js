// Vercel Serverless Function: Global Hall of Dusk Leaderboard API
// Uses Upstash Redis / Vercel KV REST API via native fetch() (zero external npm deps)
// with honest { mode: "local", persistent: false } fallback when Redis env vars are absent.
// Preserves exact Redis keys ("duskward:lb:scores" & "duskward:lb:runs") and 100% backward-compatible POST payloads.

const crypto = require("node:crypto");

const VALID_STAGES = new Set(["forest", "crypt", "tundra"]);
const VALID_DIFFS = new Set(["hard", "nightmare"]);
const VALID_STYLES = new Set(["D", "C", "B", "A", "S", "SS", "SSS"]);
const VALID_WEAPONS = new Set([
  "whip", "magic_wand", "knife", "orbit", "lightning", "mine", "garlic", "frost_nova",
  "soul_drain", "boomerang", "retro_blaster", "censer", "crossbow", "bell", "mortar",
  "familiar", "guillotine", "chains", "mirror", "plague", "railgun", "sawblade", "tome", "totem",
  "dice", "blackhole", "katana", "flamewalker", "aegis", "frostwalker", "ossuary_arc",
  "daggers", "glaive", "starfall", "epidemic", "rocket", "gauntlet", "turret", "nanobomb",
]);

// Live Production Redis keys — DO NOT rename Legacy keys!
const LEGACY_SCORE_SET_KEY = "duskward:lb:scores";
const LEGACY_RUN_HASH_KEY = "duskward:lb:runs";
// Fresh balanced v2 board (compact arcade scoring + best-run-per-hunter ranking)
const CURRENT_SCORE_SET_KEY = "duskward:lb:v2:scores";
const CURRENT_RUN_HASH_KEY = "duskward:lb:v2:runs";
const SCORE_SET_KEY = LEGACY_SCORE_SET_KEY;
const RUN_HASH_KEY = LEGACY_RUN_HASH_KEY;
const CURRENT_SCORE_VERSION = 2;
const MAX_STORED = 200;

function getBoardKeys(board) {
  if (board === "legacy") {
    return { board: "legacy", scoreKey: LEGACY_SCORE_SET_KEY, hashKey: LEGACY_RUN_HASH_KEY };
  }
  return { board: "current", scoreKey: CURRENT_SCORE_SET_KEY, hashKey: CURRENT_RUN_HASH_KEY };
}

// Lightweight per-instance anti-spam & legacy fingerprint dedupe
const recentByIp = new Map();
const recentFingerprints = new Map();

function getRedisConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

async function redisCmd(cfg, cmdArgs) {
  const resp = await fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(cmdArgs),
  });
  if (!resp.ok) {
    throw new Error(`Redis REST HTTP ${resp.status}`);
  }
  const data = await resp.json();
  if (data.error) throw new Error(data.error);
  return data.result;
}

function sanitizeName(raw) {
  if (typeof raw !== "string") return "Unnamed Hunter";
  const stripped = raw
    .replace(/<[^>]*>/g, "")
    .replace(/[^a-zA-Z0-9 _\-'.]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 16);
  return stripped.length >= 2 ? stripped : "Unnamed Hunter";
}

function sanitizeClientRunId(raw) {
  if (typeof raw !== "string") return "";
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return cleaned.length >= 8 ? cleaned : "";
}

function validateSubmission(body) {
  if (!body || typeof body !== "object") return { ok: false, error: "Invalid JSON body" };

  const score = Number(body.score);
  const timeSec = Number(body.timeSec);
  const kills = Number(body.kills);
  const level = Number(body.level);
  const descent = Number(body.descent ?? 1);
  const relicCount = Number(body.relicCount ?? 0);

  // Optional scoreVersion routes new compact clients to CURRENT (v2) while older open tabs safely route to LEGACY
  const scoreVersion = Number(body.scoreVersion) >= CURRENT_SCORE_VERSION ? CURRENT_SCORE_VERSION : 1;
  const maxAllowedScore = scoreVersion >= CURRENT_SCORE_VERSION ? 250_000 : 5_000_000;

  if (!Number.isFinite(score) || score < 0 || score > maxAllowedScore) return { ok: false, error: "Invalid score" };
  if (!Number.isFinite(timeSec) || timeSec < 0 || timeSec > 86_400) return { ok: false, error: "Invalid timeSec" };
  if (!Number.isFinite(kills) || kills < 0 || kills > 200_000) return { ok: false, error: "Invalid kills" };
  if (!Number.isFinite(level) || level < 1 || level > 500) return { ok: false, error: "Invalid level" };
  if (!Number.isFinite(descent) || descent < 1 || descent > 50) return { ok: false, error: "Invalid descent" };
  if (!Number.isFinite(relicCount) || relicCount < 0 || relicCount > 500) return { ok: false, error: "Invalid relicCount" };

  const stage = String(body.stage || "");
  const difficulty = String(body.difficulty || "");
  const peakStyle = String(body.peakStyle || "D");

  if (!VALID_STAGES.has(stage)) return { ok: false, error: "Invalid stage" };
  if (!VALID_DIFFS.has(difficulty)) return { ok: false, error: "Invalid difficulty" };
  if (!VALID_STYLES.has(peakStyle)) return { ok: false, error: "Invalid peakStyle" };

  let weapons = [];
  if (Array.isArray(body.weapons)) {
    weapons = body.weapons
      .map((w) => String(w))
      .filter((w) => VALID_WEAPONS.has(w))
      .slice(0, 6);
  }

  // Optional clientRunId enables idempotent auto-submit & in-place rename without breaking legacy payloads
  const clientRunId = sanitizeClientRunId(body.clientRunId);
  const id = clientRunId ? `run_${clientRunId}` : `run_${crypto.randomUUID()}`;

  const entry = {
    id,
    ...(clientRunId ? { clientRunId } : {}),
    scoreVersion,
    name: sanitizeName(body.name),
    score: Math.round(score),
    stage,
    difficulty,
    descent: Math.round(descent),
    timeSec: Math.round(timeSec),
    kills: Math.round(kills),
    level: Math.round(level),
    peakStyle,
    weapons,
    relicCount: Math.round(relicCount),
    createdAt: Date.now(),
  };
  return { ok: true, entry, clientRunId, board: scoreVersion >= CURRENT_SCORE_VERSION ? "current" : "legacy" };
}

function filterAndRank(entries, { stage = "all", difficulty = "all", limit = 50, uniqueHunters = false } = {}) {
  const lim = Math.min(50, Math.max(1, Number(limit) || 50));
  const filtered = entries.filter((e) => {
    if (!e || typeof e !== "object") return false;
    if (stage !== "all" && VALID_STAGES.has(stage) && e.stage !== stage) return false;
    if (difficulty !== "all" && VALID_DIFFS.has(difficulty) && e.difficulty !== difficulty) return false;
    return true;
  });
  filtered.sort((a, b) => (b.score - a.score) || (b.kills - a.kills) || (b.timeSec - a.timeSec));

  let rankedSource = filtered;
  if (uniqueHunters) {
    const seen = new Set();
    rankedSource = [];
    for (let i = 0; i < filtered.length; i++) {
      const e = filtered[i];
      const norm = String(e.name || "").trim().toLowerCase();
      const key = (!norm || norm === "unnamed hunter") ? `anon:${e.id}` : `name:${norm}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rankedSource.push(e);
    }
  }
  return rankedSource.slice(0, lim).map((e, idx) => ({ ...e, rank: idx + 1 }));
}

async function fetchAllFromRedis(cfg, board = "current") {
  const { scoreKey, hashKey } = getBoardKeys(board);
  const ids = await redisCmd(cfg, ["ZREVRANGE", scoreKey, 0, MAX_STORED - 1]);
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const rawList = await redisCmd(cfg, ["HMGET", hashKey, ...ids]);
  if (!Array.isArray(rawList)) return [];
  const entries = [];
  for (let i = 0; i < rawList.length; i++) {
    if (!rawList[i]) continue;
    try {
      const parsed = typeof rawList[i] === "string" ? JSON.parse(rawList[i]) : rawList[i];
      if (parsed && typeof parsed.score === "number") entries.push(parsed);
    } catch { /* skip corrupt row */ }
  }
  return entries;
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch { return null; }
  }
  return await new Promise((resolve) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 16384) raw = raw.slice(0, 16384);
    });
    req.on("end", () => {
      try { resolve(raw ? JSON.parse(raw) : null); } catch { resolve(null); }
    });
    req.on("error", () => resolve(null));
  });
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.end(JSON.stringify(payload));
}

async function handler(req, res) {
  const method = (req.method || "GET").toUpperCase();
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  const cfg = getRedisConfig();

  if (method === "GET") {
    const u = new URL(req.url || "/api/leaderboard", "http://localhost");
    const board = u.searchParams.get("board") === "legacy" ? "legacy" : "current";
    const stage = u.searchParams.get("stage") || "all";
    const difficulty = u.searchParams.get("difficulty") || "all";
    const limit = Number(u.searchParams.get("limit") || 50);

    if (!cfg) {
      return sendJson(res, 200, { mode: "local", persistent: false, board, entries: [] });
    }
    try {
      const all = await fetchAllFromRedis(cfg, board);
      const entries = filterAndRank(all, {
        stage,
        difficulty,
        limit,
        uniqueHunters: board === "current",
      });
      return sendJson(res, 200, { mode: "global", persistent: true, board, entries });
    } catch (err) {
      return sendJson(res, 200, { mode: "local", persistent: false, board, entries: [], note: "storage_unavailable" });
    }
  }

  if (method === "POST") {
    const body = await readJsonBody(req);
    const v = validateSubmission(body);
    if (!v.ok) {
      return sendJson(res, 400, { ok: false, error: v.error });
    }

    const targetBoard = v.board || "legacy";
    const { scoreKey, hashKey } = getBoardKeys(targetBoard);
    const now = Date.now();
    const fp = `${targetBoard}|${v.entry.name}|${v.entry.score}|${v.entry.kills}|${v.entry.timeSec}|${v.entry.stage}|${v.entry.difficulty}|${v.clientRunId || ""}`;
    const prevFp = recentFingerprints.get(fp);
    if (prevFp && now - prevFp.ts < 60_000) {
      return sendJson(res, 200, {
        ok: true,
        mode: cfg ? "global" : "local",
        persistent: Boolean(cfg),
        board: targetBoard,
        deduped: true,
        entry: prevFp.entry,
        rank: prevFp.rank || 1,
      });
    }

    if (!cfg) {
      recentFingerprints.set(fp, { ts: now, entry: v.entry, rank: 1 });
      return sendJson(res, 200, { ok: true, mode: "local", persistent: false, board: targetBoard, entry: v.entry });
    }

    try {
      // Check whether this clientRunId already exists in Redis (allows instant rename without duplicate row or 429)
      let existingEntry = null;
      if (v.clientRunId) {
        const rawExisting = await redisCmd(cfg, ["HGET", hashKey, v.entry.id]);
        if (rawExisting) {
          try {
            existingEntry = typeof rawExisting === "string" ? JSON.parse(rawExisting) : rawExisting;
          } catch { existingEntry = null; }
        }
      }

      const ip = String(req.headers?.["x-forwarded-for"] || req.socket?.remoteAddress || "anon").split(",")[0].trim();
      const lastIpTs = recentByIp.get(ip) || 0;
      if (!existingEntry && now - lastIpTs < 3500) {
        return sendJson(res, 429, { ok: false, error: "Please wait a moment before recording another run." });
      }
      recentByIp.set(ip, now);

      // Preserve immutable run stats & original timestamp if renaming an existing clientRunId
      const entryToStore = existingEntry
        ? { ...existingEntry, name: v.entry.name, updatedAt: now }
        : v.entry;

      await redisCmd(cfg, ["HSET", hashKey, entryToStore.id, JSON.stringify(entryToStore)]);
      await redisCmd(cfg, ["ZADD", scoreKey, entryToStore.score, entryToStore.id]);

      // Safe Top-200 trim: check ZCARD first, fetch ONLY lowest-scoring excess IDs via ZRANGE 0 (total - 201), remove by exact ID
      const total = Number(await redisCmd(cfg, ["ZCARD", scoreKey])) || 0;
      if (total > MAX_STORED) {
        const excess = total - MAX_STORED;
        const staleIds = await redisCmd(cfg, ["ZRANGE", scoreKey, 0, excess - 1]);
        if (Array.isArray(staleIds) && staleIds.length) {
          await redisCmd(cfg, ["ZREM", scoreKey, ...staleIds]);
          await redisCmd(cfg, ["HDEL", hashKey, ...staleIds]);
        }
      }

      const all = await fetchAllFromRedis(cfg, targetBoard);
      const uniqueHunters = targetBoard === "current";
      const rankedAll = filterAndRank(all, { stage: "all", difficulty: "all", limit: MAX_STORED, uniqueHunters });
      const normName = String(entryToStore.name || "").trim().toLowerCase();
      const foundExact = rankedAll.find((r) => r.id === entryToStore.id);
      const foundHunter = (!foundExact && uniqueHunters && normName && normName !== "unnamed hunter")
        ? rankedAll.find((r) => String(r.name || "").trim().toLowerCase() === normName)
        : null;
      const rank = foundExact ? foundExact.rank : (foundHunter ? foundHunter.rank : rankedAll.length + 1);
      const isPersonalBest = Boolean(foundExact) || !foundHunter;
      recentFingerprints.set(fp, { ts: now, entry: entryToStore, rank });

      return sendJson(res, 200, {
        ok: true,
        mode: "global",
        persistent: true,
        board: targetBoard,
        updated: Boolean(existingEntry),
        isPersonalBest,
        entry: entryToStore,
        rank,
        top: rankedAll.slice(0, 50),
      });
    } catch (err) {
      return sendJson(res, 200, { ok: true, mode: "local", persistent: false, board: targetBoard, entry: v.entry, note: "storage_unavailable" });
    }
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}

handler._internal = {
  SCORE_SET_KEY,
  RUN_HASH_KEY,
  LEGACY_SCORE_SET_KEY,
  LEGACY_RUN_HASH_KEY,
  CURRENT_SCORE_SET_KEY,
  CURRENT_RUN_HASH_KEY,
  CURRENT_SCORE_VERSION,
  MAX_STORED,
  getBoardKeys,
  sanitizeName,
  sanitizeClientRunId,
  validateSubmission,
  filterAndRank,
};
module.exports = handler;
