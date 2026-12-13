# DUSKWARD

A dark-fantasy roguelike bullet-heaven survival game built in pure HTML5 Canvas and Web Audio.

**Play Live:** [https://duskward.vercel.app](https://duskward.vercel.app)

## Features

- **Procedural Stages & Tactical Cover:** Battle across three distinct realms (**Whisperwood**, **Bone Crypt**, **Frost Tundra**, plus Endless Descent Loop 2+) featuring procedurally generated stone walls, pillars, and ruins that block enemy volleys and enable wall-ricochet builds.
- **24 Weapons & Lv.5 Evolutions:** Draft your starting armament at `00:00` and evolve weapons at Lv.5—including Terraria-style 360° Whip tagging, ricocheting crossbows and chakrams, homing grimoires, linked pyre conduits, and rail-shots.
- **21 Charms & 31 Infinitely Stackable Relics:** Combine passive Charms with infinitely stackable Common, Rare, Cursed, and Boss-exclusive Mythic Relics governed by hyperbolic diminishing returns and per-weapon proc coefficients.
- **Soul-Paid Exploration & The Hollow Market:** Spend Souls mid-stage on Ironbound Coffers, Gilded Reliquaries, Tri-Pedestal Caches, and Shrines of Chance—or save them for the Hollow Peddler between stages.
- **Multi-Phase Bosses & Wave Mini-Bosses:** Confront telegraphed Wave 5 & Wave 8 Mini-Bosses and 4 articulated Main Bosses (*The Reaper*, *The Necromancer*, *Void Lord*, *Chrono Lich*) with Phase II enrages.
- **Gothic Style Rank (`D` → `SSS`):** Chain kills, weapon variety, and Shadowstep Perfect Dodges to climb the Style Meter, unlock combat perks, and drive the adaptive soundtrack.
- **Zero-Asset Procedural Craft:** Every pixel-art sprite, dynamic lightmap, weapon effect, SFX cue, and layered dark-gothic music track is synthesized at runtime with zero external image or audio files.
- **Hall of Dusk Leaderboard:** Compete across stages and difficulties (`Hard` and `Nightmare`) on a global serverless leaderboard backed by Upstash Redis with automatic local-archive fallback.

## Controls

| Action | Desktop | Mobile / Touch |
|---|---|---|
| Move | `W A S D` or Arrow Keys | Drag anywhere (floating joystick) |
| Shadowstep Dash | `Space` or `Shift` | Dash button |
| Open Chest / Shrine | `E` | Context button |
| Armament / Blessing Pick | `1`, `2`, `3` or Click | Tap card |
| Shuffle / Reroll | `R` | Tap Shuffle / Reroll |
| Toggle Minimap | `Tab` | Tap minimap |
| Pause / Build Grimoire | `Esc` or `P` | Pause button |
| Mute Audio | `M` | Audio toggle |

## Running Locally & Architecture

`dist/` is a self-contained static build with zero bundler or build step required:

```bash
npx serve dist
```

- **Global Leaderboard (Optional on Vercel):** Connect an Upstash Redis database in your Vercel project so `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set for `/api/leaderboard.js`. Without those variables, the Hall of Dusk automatically falls back to local storage.
- **Deterministic Core Verification:** The decoupled simulation core (`dist/sim.js`) is verified against 10 recorded reference traces:

```bash
rea-games verify dead-channel --port web
```

## License & Credits

Released under the **MIT License**. Inspired by [ricardo-foundry/canvas-vampire-survivors](https://github.com/ricardo-foundry/canvas-vampire-survivors) (MIT).
