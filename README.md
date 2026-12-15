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

- **3 Procedural Realms + Endless Descent** — Whisperwood, Bone Crypt, and Frost Tundra with projectile-blocking cover walls and escalating Night difficulty.
- **39 Weapons, 21 Charms & Infinite Relics** — In-game starter weapon draft, Lv.10 evolutions, hitscan weakpoint sniper lance, Terraria-style Whip tagging, gravity singularities, Cursed offerings, and Boss-exclusive Mythics with hyperbolic stacking.
- **Soul-Paid Exploration & Hollow Market** — Spend Souls mid-run on Coffers, Multishops, and Shrines of Chance, or save them for the Peddler between realms.
- **Multi-Phase Bosses & Style Rank (`D`–`SSS`)** — Articulated Wave 5/8 Mini-Bosses and 4 Main Bosses, paired with a combat Style Meter that drives the adaptive gothic soundtrack.
- **Hall of Dusk Leaderboard** — Global Hard & Nightmare rankings backed by serverless Upstash Redis with automatic run recording and local fallback.

## Controls

| Action | Desktop | Mobile |
|---|---|---|
| Move | `W A S D` / Arrows | Floating joystick |
| Shadowstep Dash | `Space` / `Shift` | Dash button |
| Open Chest / Shrine | `E` | Context button |
| Draft / Blessing | `1`, `2`, `3` / Click | Tap card |
| Shuffle / Reroll | `R` | Tap button |
| Minimap / Pause / Mute | `Tab` / `Esc` (`P`) / `M` | HUD buttons |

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
