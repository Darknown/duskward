<div align="center">

<a href="https://duskward.vercel.app">
  <img src="docs/media/banner.png" alt="DUSKWARD" width="100%" />
</a>

<p><strong>A gothic dark-fantasy roguelike built in pure HTML5 Canvas and procedural Web Audio.</strong></p>

<p>
  <a href="https://duskward.vercel.app"><img src="https://img.shields.io/badge/PLAY_LIVE-duskward.vercel.app-E03E4F?style=flat-square&labelColor=0D1118" alt="Play Live" /></a>
  <img src="https://img.shields.io/badge/HTML5_Canvas-Zero_Assets-F5C451?style=flat-square&labelColor=0D1118" alt="HTML5 Canvas · Zero Assets" />
  <img src="https://img.shields.io/badge/License-MIT-9AA7B8?style=flat-square&labelColor=0D1118" alt="MIT License" />
</p>

</div>

---

<table width="100%" align="center">
  <tr>
    <td width="50%" align="center">
      <img src="docs/media/showcase-combat.png" alt="Tactical Cover & Style Combat" width="100%" />
      <sub><strong>Tactical Cover &amp; Style Combat</strong></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/media/showcase-boss.png" alt="Multi-Phase Sovereign Bosses" width="100%" />
      <sub><strong>Multi-Phase Sovereign Bosses</strong></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/media/showcase-market.png" alt="The Hollow Market" width="100%" />
      <sub><strong>The Hollow Market</strong></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/media/showcase-chest.png" alt="Relic Unsealing" width="100%" />
      <sub><strong>Relic Unsealing</strong></sub>
    </td>
  </tr>
</table>

<div align="center">
  <img src="docs/media/sprites-showcase.png" alt="Duskward Pixel-Art Cast & Reliquary" width="100%" />
  <br />
  <sub><em>All sprites, lighting, and sound effects are synthesized procedurally at runtime.</em></sub>
</div>

---

## Highlights

- **4 Playable Hunter Classes** — Choose between **Lanternward**, **Plague Doctor**, **Blood Knight**, and **Astral Arcanist**, each with animated pixel sprites, unique passives, and bespoke dashes (Shadowstep, Miasma Dash, Iron Bull-Rush Wall-Slam, and Phase Warp through cover walls).
- **2P Local Co-op & Dynamic Split-Screen** — Full Xbox controller & split-keyboard support with smooth merge-and-split cameras, independent class picks, Twin-Lantern Resonance, and Heroic Revive Surge.
- **39 Weapons, 8 Dusk Pacts, 21 Charms & Infinite Relics** — Floating living arsenal, Lv.10 evolutions, 8 cross-weapon **Dusk Pact** synergies, Level-Up **Banish**, hitscan weakpoint sniper lance, Terraria-style Whip tagging, Cursed offerings, and Boss-exclusive Mythics with hyperbolic stacking.
- **Dynamic World Events & Daily Seeded Trials** — Survive Blood Moon Eclipses, fleeing Gilded Mimics, and Blood Obelisk Sieges, or compete on deterministic UTC Daily Trials with rotating Mutators.
- **3 Procedural Realms, Multi-Phase Bosses & Stage Soundtracks** — Whisperwood, Bone Crypt, and Frost Tundra with projectile-blocking cover walls, articulated Wave 5/8 Mini-Bosses and 4 Main Bosses, Style Rank (`D`–`SSS`), Codex Bestiary, and bespoke stage-specific procedural music.
- **Hall of Dusk Leaderboard** — Dedicated **Solo**, **2P Co-op**, **Daily**, and **Legacy** rankings backed by serverless Upstash Redis with automatic run recording and local fallback.

## Controls

| Action | Desktop (P1 / P2) | Xbox Controller | Mobile |
|---|---|---|---|
| Move | `W A S D` / `Arrows` | `Left Stick` | Floating joystick |
| Class Dash | `Space` / `Right Shift` | `A` / `LB` | Dash button |
| Open Chest / Shrine | `E` / `Enter` | `X` | Context button |
| Draft / Blessing | `1`–`3` / `7`–`9` / Click | `D-Pad` + `A` | Tap card |
| Reroll / Banish | `R` / `B` | `Y` / `X` | Tap button |
| Minimap / Pause / Mute | `Tab` / `Esc` (`P`) / `M` | `View` / `Start` | HUD buttons |

<details>
<summary><strong>Run Locally &amp; Leaderboard Setup</strong></summary>

<br />

`dist/` is a self-contained static build with zero bundler or build step:

```bash
npx serve dist
```

- **Global Hall of Dusk Persistence (Optional on Vercel):** Connect an Upstash Redis / Vercel KV database so `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`) are configured for `/api/leaderboard.js`. Without Redis env vars, the leaderboard falls back cleanly to local storage.
- **Deterministic Simulation Check:** Re-verify the headless base simulation (`dist/sim.js`) against all 10 recorded reference traces:

```bash
rea-games verify dead-channel --port web
```

</details>

---

<sub>MIT License &middot; Inspired by <a href="https://github.com/ricardo-foundry/canvas-vampire-survivors">canvas-vampire-survivors</a>.</sub>
