# DUSKWARD

A gothic dark-fantasy pixel-art survival roguelite whose base simulation core was reverse-engineered from [ricardo-foundry/canvas-vampire-survivors](https://github.com/ricardo-foundry/canvas-vampire-survivors) (MIT) using [`rea-games`](https://github.com/erkamyaman/rea-games), then expanded into a full standalone browser roguelite with procedural pixel-art sprites, dynamic lighting, procedural tactical cover walls, DMC-style combat ranks, multi-phase bosses, casino reliquary chests, an end-of-stage shopkeeper, and zero-asset adaptive Web Audio synthesis.

## Features

- **Verified Headless Simulation Core (`dist/sim.js`)**: Pure ES module with zero DOM, Canvas, or audio dependencies. With `{ extended: false }`, verified frame-for-frame (`===` exact float equality) and RNG-draw-for-RNG-draw against **10 Playwright-recorded traces** from the unmodified original (**20,404 inputs, 20,414 recorded states, 5,518/5,518 RNG draws**). All roguelite expansions live behind `{ extended: true }` with an isolated RNG stream (`extRng`).
- **Procedural Gothic Pixel-Art & Dynamic Lighting (`dist/sprites.js`, `dist/renderer.js`, `dist/worldgen.js`)**:
  - Zero external image or audio files—every sprite, 4-frame Witch-Hunter run cycle with physics crimson scarf, weapon VFX, multi-variant seamless stage tiles, cover walls, and UI icon is procedurally rendered at runtime (`imageSmoothingEnabled = false`).
  - Dynamic half-resolution lightmap with warm flickering lantern spotlight, additive combat lights, persistent floor decals, hitstop, screen shake, and world-entry / boss / death cinematics.
- **Tactical Procedural Arenas & Multi-Stage Descent**:
  - Procedurally generated cover walls and ruins (`Whisperwood`, `Bone Crypt`, `Frost Tundra`, plus Endless Descent Loop 2+) that block enemy projectiles and enable wall-ricochet builds.
  - **Wave 5 & Wave 8 Mini-Bosses**, **4 Multi-Phase Stage Main Bosses** (`The Reaper`, `The Necromancer`, `Void Lord`, `Chrono Lich`) with Phase II enrages, **Interactive Buff Altars**, **Tactical Minimap** (`Tab`), and **The Hollow Market** end-of-stage shopkeeper.
- **Deep Build Sandbox & Style Combat**:
  - **20 Weapons** (each with a Lv.5 Evolution), **17 Charms**, and **21 Relics** (Common, Rare, and Boss-exclusive Mythics) with live next-level stat-diff hover cards.
  - **Devil May Cry–Inspired Style Rank (`D` → `SSS`)** with weapon-variety bonuses, scaling combat perks, and adaptive soundtrack layers.
  - **Shadowstep Dash** (`Space` / `Shift`) with i-frames and Perfect Dodge cooldown refunds, plus **Casino Reliquary Chests** with roulette reveals and jackpot bonuses.
- **Zero-Asset Adaptive Gothic Web Audio (`dist/audio.js`)**:
  - State-diff triggered native Web Audio SFX for every weapon, boss telegraph, style rank, chest reel, and shop interaction, paired with a dynamic dark-gothic procedural soundtrack.

## Controls

| Action | Desktop | Mobile / Touch |
|---|---|---|
| Move | `W A S D` or Arrow Keys | Drag anywhere (floating joystick ring) |
| Shadowstep Dash | `Space` or `Shift` | Dash thumb button |
| Choose Level-Up Blessing | `1`, `2`, `3` or Click card | Tap Grimoire card |
| Reroll / Banish | `R` (Reroll) or Card buttons | Tap buttons |
| Toggle Minimap | `Tab` | Tap minimap |
| Pause / Build Summary | `Esc`, `P`, or Top-Right Pause | Tap Top-Right Pause |
| Mute / Unmute Audio | `M` or Top-Right Speaker | Tap Top-Right Speaker |

## Deployment (Vercel — Zero Build Step)

`vercel.json` is pre-configured at the repository root (`"buildCommand": ""`, `"outputDirectory": "dist"`). `dist/` is a self-contained static build with `index.html` at its root and zero external assets or build dependencies.

## Verification (`rea-games`)

The behavioral specification is documented in [`GAME.md`](./GAME.md). Re-verify `dist/sim.js` against all 10 recorded reference traces:

```bash
rea-games verify dead-channel --port web
```

### Verified Cases (10/10 Identical)

| Case | Stage / Diff | Inputs | States | RNG Draws | Coverage |
|---|---|---:|---:|---:|---|
| `idle-death` | forest / normal | 356 | 357 | 45 | Idle damage, 0.5s i-frames, 1-frame delayed Game Over |
| `kiting-kills` | forest / normal | 1,080 | 1,081 | 48 | 60 FPS kiting, diagonal normalization, Whip kills, level-up |
| `xp-levelup` | forest / normal | 1,735 | 1,736 | 137 | Orb magnet & pickup, 4 level-ups, `knife`/`retro_blaster`, dodge RNG |
| `survival-60s` | forest / normal | 1,327 | 1,328 | 223 | Waves 1–3, `garlic`, `orbit`, 50 ms `DT_CLAMP` spikes |
| `arena-edge` | forest / normal | 1,600 | 1,601 | 69 | All 4 arena edges/corners, camera clamping, enemy despawn |
| `stage2-crypt` | crypt / normal | 902 | 903 | 108 | Stage 2 `extraEnemies` (`mage` in Wave 1), weighted pools, enemy projectiles |
| `stage3-tundra` | tundra / normal | 885 | 886 | 138 | Stage 3 `0.9×` speed, `1.2×` HP, 10s cold-tick attrition, weighted pools |
| `difficulty-nightmare` | forest / nightmare | 721 | 722 | 90 | Nightmare `1.75×` HP / `1.5×` DMG / `1.6×` spawn rate + contact hit |
| `weapons-and-evolve` | forest / easy | 6,263 | 6,264 | 2,661 | Easy `0.75×`/`0.8×`, `mine` Lv.5, `magic_wand`/`lightning`/`frost_nova`/`soul_drain`, all 11 enemies, **`reaper` boss + `summon`** |
| `late-game-boss` | forest / normal | 5,535 | 5,536 | 1,999 | `whip` Lv.5, `boomerang` Lv.5, `lightning` Lv.3 chains, all 11 enemies, late-game `gameover` |

## License & Attribution

Original gameplay studied from [ricardo-foundry/canvas-vampire-survivors](https://github.com/ricardo-foundry/canvas-vampire-survivors) (MIT License). This rebuild uses a clean-room simulation, original procedural pixel art, and original Web Audio synthesis.
