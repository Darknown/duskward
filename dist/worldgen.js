// Procedural Gothic Arena Wall & Tactical Cover Generator for DUSKWARD (extended: true only).
// Zero DOM dependencies. Strictly driven by injected extRng so base verification tape is never touched.

export const ARENA_W = 2400;
export const ARENA_H = 1600;
const SPAWN_X = ARENA_W / 2;
const SPAWN_Y = ARENA_H / 2;
const SPAWN_CLEAR_R = 265;
const PERIMETER_MARGIN = 128;
const MIN_CORRIDOR = 138;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function rectsClear(a, b, pad) {
  return (
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  );
}

function rectOverlapsCircle(r, cx, cy, rad) {
  const nx = clamp(cx, r.x, r.x + r.w);
  const ny = clamp(cy, r.y, r.y + r.h);
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < rad * rad;
}

// Build a modular cover formation centered near (cx, cy)
function makeFormation(kind, cx, cy, rng, stageId) {
  const walls = [];
  const alcoves = [];
  const style = stageId === "crypt" ? "crypt" : stageId === "tundra" ? "tundra" : "forest";
  const flipX = rng() < 0.5 ? 1 : -1;
  const flipY = rng() < 0.5 ? 1 : -1;

  if (kind === "short_wall") {
    const horiz = rng() < 0.55;
    const len = Math.round(112 + rng() * 52);
    const thick = 34;
    const w = horiz ? len : thick;
    const h = horiz ? thick : len;
    walls.push({ x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h, kind: "wall", style });
  } else if (kind === "l_ruin") {
    const armX = Math.round(108 + rng() * 34);
    const armY = Math.round(98 + rng() * 32);
    const t = 34;
    const ox = Math.round(cx - armX * 0.45);
    const oy = Math.round(cy - armY * 0.45);
    if (flipX > 0 && flipY > 0) {
      walls.push({ x: ox, y: oy, w: armX, h: t, kind: "ruin", style });
      walls.push({ x: ox, y: oy + t, w: t, h: armY - t, kind: "ruin", style });
      alcoves.push({ x: ox + t + 44, y: oy + t + 42 });
    } else if (flipX < 0 && flipY > 0) {
      walls.push({ x: ox, y: oy, w: armX, h: t, kind: "ruin", style });
      walls.push({ x: ox + armX - t, y: oy + t, w: t, h: armY - t, kind: "ruin", style });
      alcoves.push({ x: ox + armX - t - 44, y: oy + t + 42 });
    } else if (flipX > 0 && flipY < 0) {
      walls.push({ x: ox, y: oy + armY - t, w: armX, h: t, kind: "ruin", style });
      walls.push({ x: ox, y: oy, w: t, h: armY - t, kind: "ruin", style });
      alcoves.push({ x: ox + t + 44, y: oy + armY - t - 42 });
    } else {
      walls.push({ x: ox, y: oy + armY - t, w: armX, h: t, kind: "ruin", style });
      walls.push({ x: ox + armX - t, y: oy, w: t, h: armY - t, kind: "ruin", style });
      alcoves.push({ x: ox + armX - t - 44, y: oy + armY - t - 42 });
    }
  } else if (kind === "twin_pillars") {
    const horiz = rng() < 0.5;
    const pSize = 44;
    const gap = 82;
    if (horiz) {
      walls.push({ x: Math.round(cx - gap / 2 - pSize), y: Math.round(cy - pSize / 2), w: pSize, h: pSize, kind: "pillar", style });
      walls.push({ x: Math.round(cx + gap / 2), y: Math.round(cy - pSize / 2), w: pSize, h: pSize, kind: "pillar", style });
    } else {
      walls.push({ x: Math.round(cx - pSize / 2), y: Math.round(cy - gap / 2 - pSize), w: pSize, h: pSize, kind: "pillar", style });
      walls.push({ x: Math.round(cx - pSize / 2), y: Math.round(cy + gap / 2), w: pSize, h: pSize, kind: "pillar", style });
    }
  } else if (kind === "courtyard") {
    // Broken U-shaped courtyard alcove (great tactical bunker & chest hideout!)
    const span = 136;
    const depth = 96;
    const t = 32;
    const ox = Math.round(cx - span / 2);
    const oy = Math.round(cy - depth / 2);
    if (flipY > 0) {
      walls.push({ x: ox, y: oy, w: span, h: t, kind: "ruin", style });
      walls.push({ x: ox, y: oy + t, w: t, h: depth - t, kind: "pillar", style });
      walls.push({ x: ox + span - t, y: oy + t, w: t, h: depth - t, kind: "pillar", style });
      alcoves.push({ x: Math.round(cx), y: Math.round(oy + t + 36) });
    } else {
      walls.push({ x: ox, y: oy + depth - t, w: span, h: t, kind: "ruin", style });
      walls.push({ x: ox, y: oy, w: t, h: depth - t, kind: "pillar", style });
      walls.push({ x: ox + span - t, y: oy, w: t, h: depth - t, kind: "pillar", style });
      alcoves.push({ x: Math.round(cx), y: Math.round(oy + depth - t - 36) });
    }
  } else {
    // Diagonal monolith cluster (2 offset stone/tree/ice blocks)
    const s1 = 46;
    const s2 = 42;
    const dx = 64 * flipX;
    const dy = 56 * flipY;
    walls.push({ x: Math.round(cx - dx * 0.5 - s1 / 2), y: Math.round(cy - dy * 0.5 - s1 / 2), w: s1, h: s1, kind: "monolith", style });
    walls.push({ x: Math.round(cx + dx * 0.5 - s2 / 2), y: Math.round(cy + dy * 0.5 - s2 / 2), w: s2, h: s2, kind: "monolith", style });
  }

  return { walls, alcoves };
}

export function generateArenaLayout(stageId = "forest", rng = Math.random) {
  const walls = [];
  const alcoves = [];
  const formationBBoxes = [];
  let nextId = 1;

  // Coarse layout grid across 2400x1600 -> 6 x 4 = 24 candidate sectors
  const cols = 6;
  const rows = 4;
  const usableW = ARENA_W - PERIMETER_MARGIN * 2;
  const usableH = ARENA_H - PERIMETER_MARGIN * 2;
  const cellW = usableW / cols;
  const cellH = usableH / rows;

  const sectors = [];
  for (let gx = 0; gx < cols; gx++) {
    for (let gy = 0; gy < rows; gy++) {
      sectors.push({ gx, gy });
    }
  }
  // Fisher-Yates shuffle using isolated extRng
  for (let i = sectors.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = sectors[i];
    sectors[i] = sectors[j];
    sectors[j] = tmp;
  }

  const targetFormations = 15 + Math.floor(rng() * 5); // 15..19 formations
  const kinds = ["l_ruin", "short_wall", "twin_pillars", "courtyard", "monolith", "short_wall", "l_ruin"];

  for (let s = 0; s < sectors.length && formationBBoxes.length < targetFormations; s++) {
    const { gx, gy } = sectors[s];
    const kind = kinds[Math.floor(rng() * kinds.length)];
    for (let attempt = 0; attempt < 6; attempt++) {
      const cx = PERIMETER_MARGIN + (gx + 0.22 + rng() * 0.56) * cellW;
      const cy = PERIMETER_MARGIN + (gy + 0.22 + rng() * 0.56) * cellH;
      const candidate = makeFormation(kind, cx, cy, rng, stageId);

      // Compute combined formation bounding box
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      let valid = true;
      for (let i = 0; i < candidate.walls.length; i++) {
        const w = candidate.walls[i];
        if (w.x < PERIMETER_MARGIN || w.y < PERIMETER_MARGIN || w.x + w.w > ARENA_W - PERIMETER_MARGIN || w.y + w.h > ARENA_H - PERIMETER_MARGIN) {
          valid = false;
          break;
        }
        if (rectOverlapsCircle(w, SPAWN_X, SPAWN_Y, SPAWN_CLEAR_R)) {
          valid = false;
          break;
        }
        if (w.x < minX) minX = w.x;
        if (w.y < minY) minY = w.y;
        if (w.x + w.w > maxX) maxX = w.x + w.w;
        if (w.y + w.h > maxY) maxY = w.y + w.h;
      }
      if (!valid) continue;

      const bbox = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
      for (let i = 0; i < formationBBoxes.length; i++) {
        if (!rectsClear(bbox, formationBBoxes[i], MIN_CORRIDOR)) {
          valid = false;
          break;
        }
      }
      if (!valid) continue;

      formationBBoxes.push(bbox);
      for (let i = 0; i < candidate.walls.length; i++) {
        const w = candidate.walls[i];
        w.id = nextId++;
        walls.push(w);
      }
      for (let i = 0; i < candidate.alcoves.length; i++) {
        alcoves.push(candidate.alcoves[i]);
      }
      break;
    }
  }

  return { walls, alcoves };
}

export function circleHitsWall(cx, cy, r, walls) {
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const nx = clamp(cx, w.x, w.x + w.w);
    const ny = clamp(cy, w.y, w.y + w.h);
    const dx = cx - nx;
    const dy = cy - ny;
    if (dx * dx + dy * dy < r * r) {
      let outNx = 0;
      let outNy = 0;
      if (dx === 0 && dy === 0) {
        // Inside AABB: push along shallowest exit axis
        const dL = cx - w.x;
        const dR = w.x + w.w - cx;
        const dT = cy - w.y;
        const dB = w.y + w.h - cy;
        const m = Math.min(dL, dR, dT, dB);
        if (m === dL) outNx = -1;
        else if (m === dR) outNx = 1;
        else if (m === dT) outNy = -1;
        else outNy = 1;
      } else {
        const d = Math.hypot(dx, dy) || 1;
        outNx = dx / d;
        outNy = dy / d;
      }
      return { hit: true, wall: w, nx: outNx, ny: outNy };
    }
  }
  return null;
}

// Smooth axis-independent circle-vs-AABB sliding resolution
export function resolveCircleWalls(ent, r, walls) {
  let collided = false;
  let blockNx = 0;
  let blockNy = 0;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      const nx = clamp(ent.x, w.x, w.x + w.w);
      const ny = clamp(ent.y, w.y, w.y + w.h);
      const dx = ent.x - nx;
      const dy = ent.y - ny;
      const d2 = dx * dx + dy * dy;
      if (d2 < r * r) {
        collided = true;
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const push = r - d;
          const ux = dx / d;
          const uy = dy / d;
          ent.x += ux * push;
          ent.y += uy * push;
          blockNx += ux;
          blockNy += uy;
        } else {
          // Center slipped inside rect: eject along nearest face
          const dL = ent.x - w.x;
          const dR = w.x + w.w - ent.x;
          const dT = ent.y - w.y;
          const dB = w.y + w.h - ent.y;
          const m = Math.min(dL, dR, dT, dB);
          if (m === dL) { ent.x = w.x - r; blockNx -= 1; }
          else if (m === dR) { ent.x = w.x + w.w + r; blockNx += 1; }
          else if (m === dT) { ent.y = w.y - r; blockNy -= 1; }
          else { ent.y = w.y + w.h + r; blockNy += 1; }
        }
      }
    }
  }

  return collided ? { nx: blockNx, ny: blockNy } : null;
}

export function isNearAnyWall(x, y, dist, walls) {
  for (let i = 0; i < walls.length; i++) {
    if (rectOverlapsCircle(walls[i], x, y, dist)) return true;
  }
  return false;
}

export function findOpenSpot({
  x0 = 160,
  x1 = ARENA_W - 160,
  y0 = 160,
  y1 = ARENA_H - 160,
  clearance = 48,
  walls = [],
  avoid = [],
  minAvoidDist = 260,
  rng = Math.random,
  attempts = 48,
}) {
  for (let i = 0; i < attempts; i++) {
    const cx = Math.round(x0 + rng() * (x1 - x0));
    const cy = Math.round(y0 + rng() * (y1 - y0));
    if (circleHitsWall(cx, cy, clearance, walls)) continue;
    let ok = true;
    for (let j = 0; j < avoid.length; j++) {
      const a = avoid[j];
      const req = a.minDist ?? minAvoidDist;
      if (Math.hypot(cx - a.x, cy - a.y) < req) {
        ok = false;
        break;
      }
    }
    if (ok) return { x: cx, y: cy };
  }
  return null;
}
