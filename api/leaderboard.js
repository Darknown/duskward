// Vercel Serverless Function: Global Hall of Dusk Leaderboard API
// Uses Upstash Redis / Vercel KV REST API via native fetch() (zero external npm deps)
// with graceful { mode: "local" } fallback when Redis env vars are not configured.

const VALID_STAGES = new Set(["forest", "crypt", "tundra"]);
const VALID_DIFFS = new Set(["hard", "nightmare"]);
const VALID_STYLES = new Set(["D", "C", "B", "A", "S", "SS", "SSS"]);
const VALID_WEAPONS = new Set([
  "whip", "magic_wand", "knife", "orbit", "lightning", "mine", "garlic", "frost_nova",
  "soul_drain", "boomerang", "retro_blaster", "censer", "crossbow", "bell", "mortar",
  "familiar", "guillotine", "chains", "mirror", "plague", "railgun", "sawblade", "tome", "totem",
]);

const SCORE_SET_KEY = "duskward:lb:scores";
const RUN_HASH_KEY = "duskward:lb:runs";
const MAX_STORED = 200;

// Lightweight in-memory anti-spam & dedupe (per warm serverless instance)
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

function validateSubmission(body) {
  if (!body || typeof body !== "object") return { ok: false, error: "Invalid JSON body" };

  const score = Number(body.score);
  const timeSec = Number(body.timeSec);
  const kills = Number(body.kills);
  const level = Number(body.level);
  const descent = Number(body.descent ?? 1);
  const relicCount = Number(body.relicCount ?? 0);

  if (!Number.isFinite(score) || score < 0 || score > 5_000_000) return { ok: false, error: "Invalid score" };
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

  const entry = {
    id: `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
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
  return { ok: true, entry };
}

function filterAndRank(entries, { stage = "all", difficulty = "all", limit = 50 } = {}) {
  const lim = Math.min(50, Math.max(1, Number(limit) || 50));
  const filtered = entries.filter((e) => {
    if (!e || typeof e !== "object") return false;
    if (stage !== "all" && VALID_STAGES.has(stage) && e.stage !== stage) return false;
    if (difficulty !== "all" && VALID_DIFFS.has(difficulty) && e.difficulty !== difficulty) return false;
    return true;
  });
  filtered.sort((a, b) => (b.score - a.score) || (b.kills - a.kills) || (b.timeSec - a.timeSec));
  return filtered.slice(0, lim).map((e, idx) => ({ ...e, rank: idx + 1 }));
}

async function fetchAllFromRedis(cfg) {
  const ids = await redisCmd(cfg, ["ZREVRANGE", SCORE_SET_KEY, 0, MAX_STORED - 1]);
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const rawList = await redisCmd(cfg, ["HMGET", RUN_HASH_KEY, ...ids]);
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
  res.setHeader("Cache-Control", "no-store");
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
    const stage = u.searchParams.get("stage") || "all";
    const difficulty = u.searchParams.get("difficulty") || "all";
    const limit = Number(u.searchParams.get("limit") || 50);

    if (!cfg) {
      return sendJson(res, 200, { mode: "local", entries: [] });
    }
    try {
      const all = await fetchAllFromRedis(cfg);
      const entries = filterAndRank(all, { stage, difficulty, limit });
      return sendJson(res, 200, { mode: "global", entries });
    } catch (err) {
      return sendJson(res, 200, { mode: "local", entries: [], note: "storage_unavailable" });
    }
  }

  if (method === "POST") {
    const body = await readJsonBody(req);
    const v = validateSubmission(body);
    if (!v.ok) {
      return sendJson(res, 400, { ok: false, error: v.error });
    }

    const now = Date.now();
    const fp = `${v.entry.name}|${v.entry.score}|${v.entry.kills}|${v.entry.timeSec}|${v.entry.stage}|${v.entry.difficulty}`;
    const prevFp = recentFingerprints.get(fp);
    if (prevFp && now - prevFp.ts < 60_000) {
      return sendJson(res, 200, {
        ok: true,
        mode: cfg ? "global" : "local",
        deduped: true,
        entry: prevFp.entry,
        rank: prevFp.rank || 1,
      });
    }

    const ip = String(req.headers?.["x-forwarded-for"] || req.socket?.remoteAddress || "anon").split(",")[0].trim();
    const lastIpTs = recentByIp.get(ip) || 0;
    if (now - lastIpTs < 3500) {
      return sendJson(res, 429, { ok: false, error: "Please wait a moment before recording another run." });
    }
    recentByIp.set(ip, now);

    if (!cfg) {
      recentFingerprints.set(fp, { ts: now, entry: v.entry, rank: 1 });
      return sendJson(res, 200, { ok: true, mode: "local", entry: v.entry });
    }

    try {
      // Write to Redis Sorted Set + Hash, then trim beyond top 200
      await redisCmd(cfg, ["HSET", RUN_HASH_KEY, v.entry.id, JSON.stringify(v.entry)]);
      await redisCmd(cfg, ["ZADD", SCORE_SET_KEY, v.entry.score, v.entry.id]);

      const total = Number(await redisCmd(cfg, ["ZCARD", SCORE_SET_KEY])) || 0;
      if (total > MAX_STORED) {
        const excess = total - MAX_STORED;
        const staleIds = await redisCmd(cfg, ["ZRANGE", SCORE_SET_KEY, 0, excess - 1]);
        await redisCmd(cfg, ["ZREMRANGEBYRANK", SCORE_SET_KEY, 0, excess - 1]);
        if (Array.isArray(staleIds) && staleIds.length) {
          await redisCmd(cfg, ["HDEL", RUN_HASH_KEY, ...staleIds]);
        }
      }

      const all = await fetchAllFromRedis(cfg);
      const rankedAll = filterAndRank(all, { stage: "all", difficulty: "all", limit: MAX_STORED });
      const found = rankedAll.find((r) => r.id === v.entry.id);
      const rank = found ? found.rank : rankedAll.length + 1;
      recentFingerprints.set(fp, { ts: now, entry: v.entry, rank });

      return sendJson(res, 200, {
        ok: true,
        mode: "global",
        entry: v.entry,
        rank,
        top: rankedAll.slice(0, 50),
      });
    } catch (err) {
      return sendJson(res, 200, { ok: true, mode: "local", entry: v.entry, note: "storage_unavailable" });
    }
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}

handler._internal = { sanitizeName, validateSubmission, filterAndRank };
module.exports = handler;
