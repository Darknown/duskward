# dead-channel: behavior spec

Original: [ricardo-foundry/canvas-vampire-survivors](https://github.com/ricardo-foundry/canvas-vampire-survivors) (v2.8.0, MIT license), vendored unmodified in `originals/canvas-vampire-survivors/` (excluded from git via `.gitignore`; `originals/canvas-vampire-survivors/LICENSE` carries the original MIT text).

This specification describes the exact deterministic behavior of the verified game — **Stages 1–3 (`forest`, `crypt`, `tundra`), Difficulties (`easy`, `normal`, `hard`, `nightmare`), Standard mode, all 11 weapons, Lv.5 weapon evolutions, all 11 enemy archetypes, and Boss encounters** — observed by recording the unmodified original in headless Chromium. The headless clean-room simulation core (`dist/sim.js`) is implemented strictly from this spec and verified frame-for-frame and RNG-draw-for-RNG-draw against all 10 recorded cases.

## What was recorded

The unmodified original `index.html` is served locally over `127.0.0.1` and opened in Playwright Chromium (`1280×860` viewport) by `driver.mjs`. Nothing in the original repository is modified. Before any page script runs, `driver.mjs` wraps the browser environment:

| Replaced | By | Why |
|---|---|---|
| `performance.now`, `Date.now` | Fake clock starting at `clock0 = 1000` ms, advancing only by `t = t + input.dt` on each `step()` | `_frame(now)` computes `dt = Math.min((now - lastTime) / 1000, 0.05)` |
| `requestAnimationFrame`, `cancelAnimationFrame` | Synchronous queue with IDs and mid-frame cancellation, passing `t` to each callback | The original only advances when `step()` runs |
| `Math.random` | Two seeded `mulberry32` streams split by call stack (`game` recorded to `tape`, `visual` discarded) | Separates gameplay RNG from cosmetic particles, screen shake, and aura dust |
| `AudioContext`, `webkitAudioContext` | `undefined` | `AudioEngine` degrades cleanly to a no-op with zero `setInterval` / `setTimeout` timers |

### Deterministic Entry Point Choice

In `originals/canvas-vampire-survivors/src/main.js`, **Speedrun** and **Daily** modes only route `_spawnOne()` through an internal `SeededRng` LCG, while enemy timers (`fireTimer`, `dashTimer`, `cloneTimer`), critical hit rolls, dodge rolls, Lightning targeting, evolved Mine offsets, boss spawn/summon angles, and level-up upgrade selection (`ui.js`) still call `Math.random()`. Therefore, **Standard mode** (`#btnStart`, `speedrunMode = false`, `dailyMode = false`, Stage 1 `forest`, Normal difficulty) is the cleanest deterministic entry point: 100% of gameplay randomness flows through a single `Math.random` stream captured verbatim on `tape`.

### Cases Recorded

At case start, first-launch overlays (`#howtoClose`, `#tutorialOfferNo`) are dismissed if present and `#btnStart` is clicked at `t = clock0 = 1000` ms. One initial snapshot is recorded before the first input, followed by one snapshot per `step({ dt, keys, pick? })`:

- `dt`: elapsed milliseconds (floating-point added to `t`).
- `keys`: subset of `"u"`, `"d"`, `"l"`, `"r"` dispatched as `ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight` `keydown`/`keyup` edges before `rAF`.
- `pick` (optional `0 | 1 | 2`): when `state === "levelup"`, clicks the `pick`-th `.upgrade-option` card before `rAF`.

Ten focused cases were recorded (**20,404 inputs, 20,414 trace snapshots, 5,518 gameplay RNG draws**):

Original 5 Stage 1 regression-lock cases (unchanged):
1. `idle-death` (seed 101, `dt = 50` ms, 356 inputs) — stand still until killed, plus 4 post-gameover steps.
2. `kiting-kills` (seed 202, `dt = 1000/60` ms, 1,080 inputs) — 60 FPS kiting bot, Whip kills, XP drops, level-up.
3. `xp-levelup` (seed 303, `dt = 25` ms, 1,735 inputs) — orb magnet/pickup, 4 level-ups, weapon & passive picks, projectiles, dodge rolls.
4. `survival-60s` (seed 404, `dt = 50` ms with `75`/`100` ms spikes, 1,327 inputs) — 66.05 s multi-wave survival across Waves 1–3 (`Opening`, `Wave 2`, `Cultists`), 1-minute difficulty scaling, `DT_CLAMP` verification.
5. `arena-edge` (seed 505, `dt = 1000/60` ms, 1,600 inputs) — sprinting into all arena boundaries and corners, camera clamping, enemy despawning, edge collisions.

Expansion cases (Stages 2–3, non-Normal difficulties, all weapons, Lv.5 evolutions, late-game archetypes, boss):
6. `stage2-crypt` (seed 601, `stage: "crypt"`, `normal`, `dt = 50` ms, 902 inputs) — Stage 2 `crypt`: `extraEnemies: ['mage']` in Wave 1, weighted spawn pools (`poolOverrides`), 22 concurrent enemy projectiles.
7. `stage3-tundra` (seed 602, `stage: "tundra"`, `normal`, `dt = 50` ms, 885 inputs) — Stage 3 `tundra`: `playerSpeedMult: 0.9`, `enemyHpMult: 1.2`, `coldTickInterval: 10` (4 cold ticks draining 1 HP each), weighted spawn pools.
8. `difficulty-nightmare` (seed 603, `forest`, `difficulty: "nightmare"`, `dt = 50` ms, 721 inputs) — Nightmare difficulty (`1.75×` HP, `1.5×` DMG, `1.6×` spawn rate) with contact damage.
9. `weapons-and-evolve` (seed 604, `forest`, `difficulty: "easy"`, `dt = 50` ms, 6,263 inputs, 312.0 s) — Easy difficulty (`0.75×`/`0.75×`/`0.8×`), acquires `magic_wand`, `lightning`, `mine` (Lv.5 `Cluster Mine` evolution with offset mines), `frost_nova` (Lv.4), `soul_drain`, all 11 regular enemies (`wolf`, `golem`, `ghost`, `slime`→`slimeling`, `bomber` fuses, `illusionist` clones), and **`reaper` boss at 300 s** + `summon` ability.
10. `late-game-boss` (seed 605, `forest`, `normal`, `dt = 50` ms, 5,535 inputs, 275.7 s) — Normal difficulty through Wave 7 (`Pressure`), Lv.5 `whip` (`Bloody Sweep`), Lv.5 `boomerang` (`Twin Arc`), Lv.3 chaining `lightning`, `frost_nova`, `soul_drain`, all 11 regular enemies, natural late-game `gameover`.

## State that is compared

Every trace entry is compared with exact `===` equality (`lib/compare.mjs`, no tolerance or rounding):

- Top-level: `state` (`"playing" | "levelup" | "gameover"`), `gameTime` (s), `kills`, `waveLabel`, `spawnAccumulator` (s), `pendingLevelUps`.
- `camera`: `{ worldX, worldY }` (arena px, top-left of viewport, excluding visual shake).
- `player`: `{ x, y, hp, maxHp, level, exp, expToNext, invincible, invincibleTimer, dead, weapons, passives }`:
  - `weapons[]`: `{ id, level, cooldown }` (and `shards: [{ angle, x, y, radius, damage }]` for `orbit`).
  - `passives`: `{ [id]: count }` (sorted keys).
- `levelUpChoices`: `null` unless `state === "levelup"`, when it holds `[{ type, id, maxed }]` (up to 3 offered cards).
- `enemies[]`: `{ id, x, y, hp, maxHp, size, speed, damage, expValue, boss, shielded, shieldHp, slowTimer, slowPct, fireTimer, dashTimer, dashActive, dashAngle, fuseTimer, fuseArmed, cloneTimer, isClone, abilityTimer }`.
- `projectiles[]`: `{ id, x, y, vx, vy, angle, damage, life, travelDist, maxDist, piercing, homing, boomerang, hitCount }`.
- `enemyProjectiles[]`: `{ x, y, vx, vy, damage, life }`.
- `mines[]`: `{ x, y, radius, damage, fuse, maxFuse }`.
- `expOrbs[]`: `{ x, y, value, life, magnetSpeed }`.

## Constants

### World, Timing & Player
- `CANVAS_WIDTH = 1200`, `CANVAS_HEIGHT = 800` (viewport px)
- `ARENA_WIDTH = 2400`, `ARENA_HEIGHT = 1600` (world px)
- `DT_CLAMP = 0.05` (50 ms max simulation step in seconds)
- `SPATIAL_CELL_SIZE = 64` (px)
- Player start: `x = 1200`, `y = 800`, `size = 20`, `baseMaxHp = 100`, `hp = 100`, `level = 1`, `exp = 0`, `expToNext = 50`, starting weapon: `whip` Lv.1 (`cooldown = 0`)
- `PLAYER_SPEED = 240` px/s, `INVINCIBILITY_TIME = 0.5` s
- `PICKUP_DISTANCE = 24` px, `MAGNET_BASE = 120` px, `EXP_ORB_LIFETIME = 30` s
- Orb magnet acceleration: `+600` px/s², capped at `560` px/s
- `MAX_ENEMIES = 300`, `SPAWN_RADIUS = 900` px, `DESPAWN_RADIUS = 1200` px
- `MAX_WEAPONS = 6`, `MAX_PASSIVES = 6`, `WEAPON_MAX_LEVEL = 5`, `PASSIVE_MAX_STACK = 5`
### Difficulties (`Difficulty`)
- `easy`: `hpMult = 0.75`, `dmgMult = 0.75`, `spawnMult = 0.8`
- `normal`: `hpMult = 1.0`, `dmgMult = 1.0`, `spawnMult = 1.0`
- `hard`: `hpMult = 1.3`, `dmgMult = 1.25`, `spawnMult = 1.25`
- `nightmare`: `hpMult = 1.75`, `dmgMult = 1.5`, `spawnMult = 1.6`

### Stages (`STAGES`)
- **Stage 1 — `forest` (Whisperwood)**: `playerSpeedMult = 1`, `enemyHpMult = 1`, `coldTickInterval = 0`, `coldTickDamage = 0`, `poolOverrides = {}`, `extraEnemies = []`, `bossOffsets = {}`, `bossOverrides = {}`.
- **Stage 2 — `crypt` (Sunken Crypt)**: `playerSpeedMult = 1`, `enemyHpMult = 1`, `coldTickInterval = 0`, `extraEnemies = ['mage']` (appended to every wave's pool, deduplicated in order), `poolOverrides = { mage: 1.8, illusionist: 1.6, ghost: 1.4, skeleton: 1.2, bat: 0.6, zombie: 0.5, wolf: 0.7 }`, `bossOffsets = { reaper: -60, necromancer: -30 }` (clamped `>= 30`s: Reaper at 240s, Necromancer at 420s).
- **Stage 3 — `tundra` (Frozen Tundra)**: `playerSpeedMult = 0.9`, `enemyHpMult = 1.2`, `coldTickInterval = 10` s, `coldTickDamage = 1` HP (bypasses i-frames/armor/dodge, clamps at `>= 1` HP, runs right after death gate), `extraEnemies = []`, `poolOverrides = { wolf: 1.5, golem: 1.4, zombie: 1.1, skeleton: 1.1, bat: 0.5, mage: 0.7 }`, `bossOverrides = { void_lord: 'ice_queen' }` (`ice_queen`: hp 6200, speed 55, damage 60, exp 1300, size 66, ability `charge`, spawns at 600s).

Weighted spawn selection (`pickWeighted(pool, stageId, rng)`):
Accumulate `total += Math.max(0, weights[id] ?? 1)` into `cum[i]` for each `id` in `pool`; draw `r = rng() * total`; return first `pool[i]` with `r < cum[i]` (fallback `pool[pool.length - 1]`).

### Weapons (`WEAPONS` catalogue order)
All weapons scale by level `L >= 1`:
- `damage = baseDamage * (1 + (L - 1) * 0.2) * damageMult * (isEvolved && evolveDamageMult ? evolveDamageMult : 1)`
- `cooldown = baseCooldown * 0.92^(L - 1) * cooldownMult * (isEvolved && evolveCooldownMult ? evolveCooldownMult : 1)`
- `range = baseRange * (1 + (L - 1) * 0.1) * areaMult`
- `isEvolved = Boolean(evolveLevel) && L >= evolveLevel`

| Order | `id` | `type` | `baseDamage` | `baseCooldown` | `baseRange` | Extra |
|---|---|---|---|---|---|---|
| 0 | `whip` | `melee` | 20 | 1.5 | 90 | `evolveLevel: 5` (circular sweep) |
| 1 | `magic_wand` | `projectile` | 15 | 1.2 | 320 | `speed: 420`, `homing: true`, `projectileCount: 1`, `evolveLevel: 5` (+2 count) |
| 2 | `knife` | `projectile` | 12 | 0.4 | 420 | `speed: 620`, `piercing: true`, `projectileCount: 1`, `evolveLevel: 5` (min 5 count, `+0.1` crit) |
| 3 | `orbit` | `orbit` | 16 | 0.4 | 120 | `projectileCount: 2`, `piercing: true`, `evolveLevel: 5` (2× shards, `evolveDamageMult: 1.1`) |
| 4 | `lightning` | `instant` | 35 | 3.0 | 420 | `chain: true`, `chainCount: 3`, `evolveLevel: 5` (up to 3 strikes, +2 chains, `+0.15` crit) |
| 5 | `mine` | `mine` | 45 | 2.2 | 100 | `fuse: 1.2`, `evolveLevel: 5` (second mine offset 60px, `0.8` radius) |
| 6 | `garlic` | `aura` | 5 | 0.2 | 110 | continuous aura, no evolution |
| 7 | `frost_nova` | `nova` | 28 | 3.2 | 200 | `slowPct: 0.5`, `slowDuration: 1.2`, `evolveLevel: 5` (0.4s delayed 60% pulse) |
| 8 | `soul_drain` | `drain` | 8 | 0.25 | 260 | `lifestealPct: 0.25`, `evolveLevel: 5` (2 targets) |
| 9 | `boomerang` | `projectile` | 18 | 1.1 | 340 | `speed: 380`, `piercing: true`, `boomerang: true`, `evolveLevel: 5` (`evolveCooldownMult: 0.95`) |
| 10 | `retro_blaster` | `projectile` | 14 | 0.5 | 480 | `speed: 700`, `piercing: true`, `projectileCount: 2`, `evolveLevel: 5` |

### Passives (`PASSIVES` catalogue order)
Multiplicative passives compound as `Math.pow(1 + v, count)`; additive passives sum `v * count`:
- `max_hp` (`maxHpMult: +0.2`), `recovery` (`hpRegen: +0.5/s`), `armor` (`armor: +1`), `movespeed` (`speedMult: +0.1`), `might` (`damageMult: +0.1`), `area` (`areaMult: +0.1`), `cooldown` (`cooldownMult: -0.08`, floored at `0.2`), `magnet` (`magnetMult: +0.25`), `growth` (`expMult: +0.1`), `luck` (`critChance: +0.05`), `dodge` (`dodgeChance: +0.05`, capped at `0.6`), `magnet_plus` (`magnetMult: +0.35`), `damage_reduction` (`damageReduction: +0.08`, capped at `0.6`).

### Enemies & Waves (Stage 1 `forest`)
- `bat`: hp 15, speed 110, dmg 10, exp 10, size 12
- `zombie`: hp 30, speed 70, dmg 15, exp 15, size 18
- `skeleton`: hp 25, speed 95, dmg 12, exp 12, size 14
- `wolf`: hp 40, speed 150, dmg 20, exp 20, size 16, `dasher` (dashSpeed 320, dashInterval 3.5, dashDuration 0.6)
- `golem`: hp 120, speed 45, dmg 30, exp 50, size 28, `shielded` (shieldHp 60, damageReduction 0.5)
- `ghost`: hp 20, speed 130, dmg 18, exp 18, size 15
- `mage`: hp 28, speed 70, dmg 8, exp 22, size 14, `ranged` (firingRange 360, keepDistance 260, projectileSpeed 220, projectileDamage 14, fireCooldown 2.4)
- `slime`: hp 55, speed 65, dmg 14, exp 24, size 20, `splitter` (splitCount 2, splitInto `slimeling`)
- `slimeling`: hp 18, speed 105, dmg 8, exp 6, size 10
- `bomber`: hp 35, speed 120, dmg 10, exp 28, size 14, `bomber` (fuseRange 80, fuseTime 1.4, blastRadius 120, blastDamage 40)
- `illusionist`: hp 42, speed 95, dmg 12, exp 30, size 15, `illusionist` (cloneCooldown 5.5, cloneCount 2)
- Bosses: `reaper` (300s, hp 2500, summon), `necromancer` (450s, hp 4200, summon), `void_lord` (600s, hp 6000, charge), `chrono_lich` (720s, hp 10000, charge).

Wave windows `[from, to)` in seconds:
- `[0, 30)`: `Opening`, pool `['bat', 'zombie']`, `spawnMult: 1.0`
- `[30, 60)`: `Wave 2`, pool `['bat', 'zombie', 'skeleton']`, `spawnMult: 1.1`
- `[60, 90)`: `Cultists`, pool `['zombie', 'skeleton', 'mage']`, `spawnMult: 1.15`
- `[90, 120)`: `Pack`, pool `['skeleton', 'wolf', 'ghost', 'mage']`, `spawnMult: 1.2`
- `[120, 180)`: `Splitters`, pool `['wolf', 'ghost', 'slime', 'mage', 'bomber']`, `spawnMult: 1.3`
- `[180, 240)`: `Vanguard`, pool `['wolf', 'golem', 'ghost', 'slime', 'bomber']`, `spawnMult: 1.4`
- `[240, 300)`: `Pressure`, pool `['golem', 'ghost', 'slime', 'mage', 'illusionist']`, `spawnMult: 1.5`
- `[300, 420)`: `Post-Reaper`, pool `['wolf', 'golem', 'ghost', 'slime', 'mage', 'bomber', 'illusionist']`, `spawnMult: 1.6`
- `[420, 600)`: `Escalation`, pool `['golem', 'slime', 'mage', 'ghost', 'wolf', 'illusionist']`, `spawnMult: 1.75`
- `[600, Infinity)`: `Endgame`, pool `['golem', 'slime', 'mage', 'ghost', 'wolf', 'skeleton', 'bomber', 'illusionist']`, `spawnMult: 2.0`

## Randomness (the tape order)

`driver.mjs` splits `Math.random()` by stack frame into two independent `mulberry32` streams. Any call originating from `src/audio.js`, `src/effects.js`, `src/pool.js`, `src/systems.js`, `Particle` construction, or `Weapon._fireAura` (garlic cosmetic dust) draws from the **visual** stream and is NOT written to `tape`. Every other call draws from the **gameplay** stream and is appended to `tape`.

Verified caller audit across all 5 recorded cases (**522 gameplay draws**, **8,895 visual draws**):

| Stream | Call site | Count | Formula |
|---|---|---|---|
| gameplay | `pickWeighted@stages.js` (`_spawnOne`) | 162 | `r = rng() * total` (uniform on Stage 1) |
| gameplay | `_spawnOne` angle | 162 | `angle = rng() * Math.PI * 2` |
| gameplay | `_spawnOne` distance | 162 | `dist = 900 + rng() * 120` |
| gameplay | `Enemy` constructor (`fireTimer`) | 1 | `fireCooldown * (0.5 + rng() * 0.5)` (for `mage`) |
| gameplay | `Player.takeDamage` (dodge roll) | 2 | `if (dodge > 0 && rng() < dodge)` |
| gameplay | `pickN@ui.js` (`showLevelUp`) | 33 | 3 draws per level-up: `Math.floor(rng() * copy.length)` (11 level-ups × 3) |
| visual | `Particle` prealloc + `Pool.resetParticle` | 8,748 | excluded |
| visual | `ShakeCamera.update` | 106 | excluded |
| visual | `Weapon._fireAura` dust | 47 | excluded |

Additional gameplay RNG sites present in the rules (consumed in exact update order whenever triggered):
- `Weapon._rollCrit`: `if (chance > 0 && rng() < chance)` (per hit in Whip, Lightning, Frost Nova, Soul Drain)
- `Weapon._fireInstant` (Lightning): `targets[Math.floor(rng() * targets.length)]`
- `Weapon._fireMine` (evolved): `a = rng() * Math.PI * 2`
- `Enemy` constructor: `fireTimer`, `dashTimer`, `cloneTimer` (in that property order when defined on enemy def)
- `Enemy.update` (Illusionist clone): `a = (i / n) * Math.PI * 2 + rng() * 0.4`, followed by `new Enemy(...)` (`cloneTimer` draw!)
- `_updateProjectiles`: `if (chance > 0 && rng() < chance)` per projectile-enemy hit
- `_spawnBoss`: `angle = rng() * Math.PI * 2`; `onBossAbility` (`summon`): 3× `a = rng() * Math.PI * 2`
- `showLevelUp` maxed fallback: `Math.floor(rng() * maxedPool.length)` while `picks.length < 3`

## Order of operations in one step

For each input `{ dt, keys, pick }`:

1. **Clock advance**: `now = now + dt`.
2. **Input events**:
   - Update held directional keys (`u`, `d`, `l`, `r`).
   - If `pick !== undefined` and `state === "levelup"` and `levelUpChoices[pick]` exists: apply upgrade (`choice = maxed ? null : choice`), set `state = "playing"`, `lastTime = now`, `levelUpChoices = null`.
3. **Frame tick (`_frame(now)`)**:
   - If `state !== "playing" && state !== "levelup"`, return immediately (no rAF runs after `gameover`).
   - `simDt = Math.min((now - lastTime) / 1000, 0.05)`; `lastTime = now`.
   - If `state === "playing"`, run `update(simDt)`.
   - Tick scheduled delayed callbacks (`delays` queue, e.g. evolved Frost Nova follow-up pulse) by `simDt` (note: this runs during both `playing` and `levelup`, matching `effects.update(dt)`).

### Order inside `update(dt)`

1. `gameTime += dt`.
2. Compute difficulty multipliers: `timeDiff = 1 + Math.floor(gameTime / 60) * 0.3`; `hpMult = timeDiff`; `dmgMult = timeDiff`; `enemyDmgMult = dmgMult`.
3. Select `currentWave`: first wave in `WAVES` with `gameTime >= w.from && gameTime < w.to` (fallback: last wave).
4. **Player update (`player.update(dt)`)**:
   - Move vector `(vx, vy)` from held keys (`u: -1, d: +1, l: -1, r: +1`), normalized if `hypot(vx, vy) > 1`.
   - `speed = 240 * player.getSpeedMult()`; `player.x += vx * speed * dt`; `player.y += vy * speed * dt`.
   - Clamp `player.x` to `[20, 2380]`, `player.y` to `[20, 1580]`.
   - Update each weapon in `player.weapons` order:
     - `orbit`: ensure shard count (`min(12, (2 + floor((L-1)/2)) * (evolved ? 2 : 1) + floor(cooldownStacks/2))`), update each shard (`angle += dt * 2.4`, position on circle, tick `hitTimers`, query `spatial` with `r = 74`, hit enemies with `hypot < e.size + 10`, set 0.5s per-enemy cooldown).
     - others: `cooldown -= dt`; if `cooldown <= 0`, `fire()` then `cooldown = getCooldown()`.
   - If `invincible`: `invincibleTimer -= dt`; if `invincibleTimer <= 0`, `invincible = false`.
   - Passive regen: `hp = min(hp + hpRegen * dt, maxHp)`.
5. **Death gate**: if `player.dead`, transition `state = "gameover"` and return immediately.
6. **Spatial hash rebuild**: `spatial.insertAll(enemies)` (bucket key `${Math.floor(x / 64)},${Math.floor(y / 64)}`).
7. **Enemies (`_updateEnemies`, reverse index loop `i = enemies.length - 1 .. 0`)**:
   - Move/act according to archetype (`bomber`, `illusionist`, `ranged`, `dasher`, or `chaser`).
   - Check player contact: `d = Math.hypot(e.x - player.x, e.y - player.y)`. If `d < e.size + player.size && !player.invincible`, call `player.takeDamage(e.damage)`.
   - If `e.hp <= 0`: `kills++`, drop `ExpOrb(e.x, e.y, e.expValue)`, split children if `splitter`, splice `enemies[i]`, `continue`.
   - If `d > 1200 && !e.boss`: splice `enemies[i]`.
8. **Projectiles (`_updateProjectiles`, reverse index loop)**:
   - Update homing/arc/boomerang/position/travelDist/life; if `shouldRemove`, splice and `continue`.
   - Query `spatial.queryRect(p.x, p.y, p.size + 32)`. For each enemy not in `p.hitEnemies` with `Math.hypot(p.x - e.x, p.y - e.y) < e.size + p.size`: roll crit, call `e.takeDamage(dmg)`, add `e` to `p.hitEnemies`; if `!p.piercing`, trigger `_onEnd()`, set `shouldRemove = true`, and `break`.
9. **Enemy projectiles (`_updateEnemyProjectiles`, reverse loop)**: move, decay `life`, check `Math.hypot(ep.x - p.x, ep.y - p.y) < p.size + 6`; if hit, damage player if `!invincible` and mark `shouldRemove`; splice if `shouldRemove`.
10. **Mines (`_updateMines`, reverse loop)**: `fuse -= dt`; if `fuse <= 0`, query `spatial.queryRect(m.x, m.y, m.radius)`, damage enemies with `d < m.radius`, splice.
11. **XP Orbs (`_updateExpOrbs`, reverse loop)**:
    - `life -= dt`; if `life <= 0`, splice and `continue`.
    - `d = Math.hypot(p.x - o.x, p.y - o.y)`.
    - If `d < 24`: `p.gainExp(o.value)` (adds `value * expMult`, loops `while (exp >= expToNext)` incrementing `level`, `expToNext = Math.floor(expToNext * 1.2)`, healing `+20` clamped to `maxHp`, and incrementing `pendingLevelUps`), splice and `continue`.
    - Else if `d < p.getMagnetRange()`: `magnetSpeed = Math.min(magnetSpeed + 600 * dt, 560)`; move toward player by `(dx / d) * magnetSpeed * dt`, `(dy / d) * magnetSpeed * dt`.
12. **Level-up trigger (`_maybeTriggerLevelUp`)**: if `pendingLevelUps > 0 && state === "playing"`, decrement `pendingLevelUps`, set `state = "levelup"`, build upgrade pool (`WEAPONS` then `PASSIVES`, `live` then `maxed`), pick 3 via `pickN` (plus maxed fallback). If 0 picks, heal to full and resume `playing`.
13. **Spawning (`_spawnLogic`)**:
    - `maxEnemies = Math.min(300, 20 + Math.floor(gameTime / 10))`.
    - `interval = Math.max(0.2, 1.2 - gameTime / 200) / (diffSpawnMult * wave.spawnMult)`.
    - `spawnAccumulator += dt`.
    - `while (spawnAccumulator >= interval && enemies.length < maxEnemies)`: `spawnAccumulator -= interval`; spawn one enemy via `pickWeighted` + `angle` + `dist`.
    - Check boss schedule (`gameTime >= boss.spawnAt`).
14. **Camera follow (`_updateCamera`)**: `worldX = clamp(player.x - 600, 0, 1200)`, `worldY = clamp(player.y - 400, 0, 800)`.

## Quirks

Every quirk below was observed in the recorded traces and is reproduced identically by the port:

1. **One-frame delayed Game Over**: `player.dead` is checked in step 5 (right after `player.update`), BEFORE `_updateEnemies` in step 7. When an enemy deals lethal damage on frame $N$, `player.hp` becomes `0` and `player.dead` becomes `true`, yet the remainder of frame $N$ finishes with `state === "playing"`. On frame $N+1$, `player.update(dt)` runs one final time (including movement and weapon ticks!) before step 5 transitions `state` to `"gameover"`. (Observed in `idle-death` frames 352 -> 353.)
2. **Spatial hash lags `player.update` and retains same-frame deaths**: `spatial.insertAll(enemies)` runs at step 6 — AFTER `player.update` (so weapons firing in step 4 query the *previous* frame's spatial hash) and BEFORE `_updateEnemies` (so `_updateProjectiles` in step 8 queries buckets built at pre-move coordinates, which still hold enemies spliced out during step 7). Keeping `SpatialHash` and calling `insertAll` at step 6 reproduces this identically.
3. **Projectile `shouldRemove` on non-piercing hit**: In `_updateProjectiles`, when a non-piercing projectile hits an enemy during the spatial loop, it sets `p.shouldRemove = true` and `break`s, but does NOT splice itself until the *next* frame's `if (p.shouldRemove)` check (after calling `p.update(dt)` one more time!).
4. **`dt = 0` on level-up pick frame**: Clicking an upgrade card calls `_applyUpgrade()`, which sets `lastTime = performance.now()`. When the frame's `rAF` executes at the same `t`, `simDt = 0`, so newly acquired weapons (which start at `cooldown = 0`) fire immediately on that zero-`dt` frame.
5. **Retro Blaster is in the live upgrade pool**: Even though `data.js` comments describe `RETRO_BLASTER` as a Konami-code hidden weapon, `ui.js`'s `buildUpgradePool` iterates `Object.values(WEAPONS)` unconditionally, so `retro_blaster` appears in normal level-up rolls (observed in `xp-levelup`!).
6. **Non-evolved Knife/Wand/Boomerang projectile count**: `count = def.projectileCount + Math.floor((level - 1) / 2)`; non-evolved `whip` hits `Math.abs(dx) <= range && Math.abs(dy) <= 40` (note: Whip's `Math.abs(dy) <= 40` vertical band is NOT scaled by `areaMult`, whereas its spatial query uses `Math.max(range, 40)`).
7. **Level-up upgrade pick resets `lastTime` even while `state === "levelup"`**: While in `levelup`, `_frame(now)` still updates `this.lastTime = now` every frame.
8. **Cross-runtime trig precision (`Math.sin`/`cos`/`atan2`)**: Playwright Chromium (V8 14.x) returns correctly-rounded IEEE-754 results for `Math.sin`, `Math.cos`, and `Math.atan2`, whereas Node 24 (V8 13.6) differs by 1 ULP on ~3% of angles. `dist/sim.js` uses double-double correctly-rounded `sin`/`cos`/`atan2` so exact `===` verification holds across both Node and Chromium.

## Not modelled, and why that is safe

- **Particles & Floating damage numbers**: Purely visual; all particle `Math.random()` draws are routed to the unrecorded `visual` stream in `driver.mjs` and never read back by gameplay logic.
- **Screen shake (`ShakeCamera.x/y`)**: Purely visual offset applied only during canvas rendering; its `Math.random()` draws are in the `visual` stream.
- **Sprite bitmaps, CSS/DOM HUD, i18n**: Read-only presentation layers over the simulation state.
- **Audio & Haptics**: Side-effect-only outputs; `AudioContext` is disabled during recording so no timers or noise buffers run.
- **Achievements, Replay recorder, Tutorial, `localStorage` saves**: None of these feed back into Stage 1 Standard mode simulation physics, spawning, damage, or level-up pool (`buildUpgradePool` ignores save/unlock state).

## Coverage

Measured directly from all 10 recorded traces (`20,404` inputs, `20,414` states, `5,518` gameplay random draws):

| Case | Stage / Diff | Inputs | Time (s) | Final State | Kills | Level | Highlights |
|---|---|---:|---:|---|---:|---:|---|
| `idle-death` | forest / normal | 356 | 17.65 | `gameover` | 4 | 1 | Idle death, i-frames, 1-frame delayed gameover |
| `kiting-kills` | forest / normal | 1,080 | 17.98 | `playing` | 6 | 2 | 60 FPS kiting, diagonal normalization, Whip kills |
| `xp-levelup` | forest / normal | 1,735 | 43.27 | `playing` | 25 | 5 | Orb magnet/pickup, 4 level-ups, `knife`, `retro_blaster`, dodge RNG |
| `survival-60s` | forest / normal | 1,327 | 66.05 | `playing` | 52 | 7 | Waves 1–3, `garlic`, `orbit`, `75`/`100`ms `DT_CLAMP` |
| `arena-edge` | forest / normal | 1,600 | 26.67 | `playing` | 0 | 1 | All 4 arena edges, camera clamping, enemy despawn |
| `stage2-crypt` | crypt / normal | 902 | 45.05 | `playing` | 6 | 2 | `extraEnemies: ['mage']` in Wave 1, weighted pools, 22 enemy projectiles |
| `stage3-tundra` | tundra / normal | 885 | 44.05 | `playing` | 29 | 5 | `0.9×` speed, `1.2×` HP, 4 cold ticks (10/20/30/40s), weighted pools |
| `difficulty-nightmare` | forest / nightmare | 721 | 36.00 | `playing` | 5 | 2 | `1.75×` HP, `1.5×` DMG (contact hit), `1.6×` spawn rate |
| `weapons-and-evolve` | forest / easy | 6,263 | 312.00 | `playing` | 905 | 24 | `0.75×`/`0.8×`, `mine` Lv.5 (Cluster Mine), `magic_wand`, `lightning`, `frost_nova`, `soul_drain`, all 11 enemies, **`reaper` boss + `summon`** |
| `late-game-boss` | forest / normal | 5,535 | 275.70 | `gameover` | 664 | 22 | `whip` Lv.5 (`Bloody Sweep`), `boomerang` Lv.5 (`Twin Arc`), `lightning` Lv.3 chains, all 11 enemies, natural late-game `gameover` |

Covered across the 10 cases: all 3 stages (`forest`, `crypt`, `tundra` incl. cold-tick attrition, speed/HP modifiers, weighted pools, `extraEnemies`), 3 difficulty presets (`easy`, `normal`, `nightmare`), all 11 weapons (`whip`, `magic_wand`, `knife`, `orbit`, `lightning`, `mine`, `garlic`, `frost_nova`, `soul_drain`, `boomerang`, `retro_blaster`), 3 Lv.5 weapon evolutions (`whip`, `boomerang`, `mine` offset mines), all 11 regular enemy archetypes (`bat`, `zombie`, `skeleton`, `mage`, `wolf` dash, `ghost`, `slime`→`slimeling` split, `bomber` fuse/detonation, `golem` shield, `illusionist` clones), and `reaper` boss spawn + `summon` ability.

## Not covered

- `hard` difficulty preset (`1.3×`/`1.25×`/`1.25×` — uses the exact same multiplier code path verified by `easy`, `normal`, and `nightmare`).
- Late-schedule bosses past 312s (`necromancer` at 450s / 420s on `crypt`, `void_lord` at 600s, `ice_queen` on `tundra` at 600s, `chrono_lich` at 720s) and `charge` boss ability (implemented in `dist/sim.js` per spec).
- Evolved Lv.5 variants of `magic_wand`, `knife`, `orbit`, `lightning`, `frost_nova` (0.4s delayed echo pulse), `soul_drain`, and `retro_blaster` (implemented in `dist/sim.js` per spec).
- Speedrun and Daily Challenge modes (`SeededRng` spawn path, splits, daily boss offsets).
- Pause/resume state transitions (handled cleanly in the frontend loop without mutating simulation state).
