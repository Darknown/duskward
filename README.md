<div align="center">

<a href="https://duskward.vercel.app">
  <img src="docs/media/banner.png" alt="DUSKWARD" width="100%" />
</a>

<p><strong>A zero-asset gothic roguelike built in pure HTML5 Canvas and procedural Web Audio.</strong></p>

<p>
  <a href="https://duskward.vercel.app"><img src="https://img.shields.io/badge/PLAY_LIVE-duskward.vercel.app-C9243A?style=flat-square&labelColor=0D1118" alt="Play Live" /></a>
  <img src="https://img.shields.io/badge/HTML5_Canvas_%C2%B7_Procedural_Audio-161B26?style=flat-square" alt="HTML5 Canvas and Procedural Audio" />
  <img src="https://img.shields.io/badge/Solo_%2B_2P_Local_Co--op-161B26?style=flat-square" alt="Solo and 2P Local Co-op" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/MIT_License-161B26?style=flat-square" alt="MIT License" /></a>
</p>

<br />

<img src="docs/media/gameplay.gif" alt="DUSKWARD Live Combat" width="820" />

</div>

---

<table width="100%" align="center">
  <tr>
    <td width="50%" align="center">
      <img src="docs/media/showcase-coop.png" alt="2P Local Co-op Split-Screen" width="100%" />
      <sub><strong>2P Local Co-op Split-Screen</strong></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/media/showcase-boss.png" alt="Multi-Phase Sovereign Bosses" width="100%" />
      <sub><strong>Multi-Phase Sovereign Bosses</strong></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/media/showcase-classes.png" alt="Starter Armament Draft" width="100%" />
      <sub><strong>Starter Armament Draft</strong></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/media/showcase-market.png" alt="The Hollow Market" width="100%" />
      <sub><strong>The Hollow Market</strong></sub>
    </td>
  </tr>
</table>

---

## Key Features

| Pillar | What You Get |
|---|---|
| **4 Hunter Classes** | Lanternward, Plague Doctor, Blood Knight, and Astral Arcanist with bespoke dashes and passives. |
| **2P Local Co-op** | Dynamic merge-and-split camera with Xbox controller and split-keyboard support. |
| **39 Weapons & 8 Dusk Pacts** | In-game armament draft, Lv.10 evolutions, Whip tagging, and cross-weapon synergies. |
| **Infinite Stackable Relics** | 21 Charms, 31 Relics with hyperbolic scaling, Cursed offerings, and Boss Mythics. |
| **Multi-Phase Bosses & Style Rank** | Articulated bosses, tactical cover walls, Daily Seeded Trials, and `D` to `SSS` rank scaling. |
| **Hall of Dusk Leaderboard** | Solo, 2P Co-op, and Daily rankings on serverless Upstash Redis with local fallback. |

<br />

<div align="center">
  <img src="docs/media/sprites-showcase.png" alt="DUSKWARD Procedural Sprites" width="100%" />
  <br />
  <sub><em>Every sprite, lightmap, and soundtrack layer is generated procedurally at runtime.</em></sub>
</div>

---

## Under the Hood

- **Zero External Assets:** All pixel sprites, articulated boss rigs, and adaptive Web Audio soundtracks are synthesized in code at boot.
- **60 FPS Bullet-Hell Renderer:** Quarter-resolution dynamic lightmap, frustum culling, sprite-stamped projectiles, zero `shadowBlur` in combat paths, and integer spatial hashing.
- **Decoupled Deterministic Core:** Headless simulation (`dist/sim.js`) isolated from Canvas and DOM rendering with automated input-replay verification.
- **Serverless Global Persistence:** Zero-dependency `/api/leaderboard.js` endpoint backed by Upstash Redis REST with automatic local archive fallback.

## Controls

| Action | Desktop (P1 / P2) | Xbox Controller | Mobile |
|---|---|---|---|
| Move | `W A S D` / `Arrows` | `Left Stick` | Floating joystick |
| Class Dash | `Space` / `Right Shift` | `A` / `LB` | Dash button |
| Open Chest / Shrine | `E` / `Enter` | `X` | Context button |
| Draft / Blessing | `1` to `3` / `7` to `9` / Click | `D-Pad` + `A` | Tap card |
| Reroll / Banish | `R` / `B` | `Y` / `X` | Tap button |
| Minimap / Pause / Mute | `Tab` / `Esc` (`P`) / `M` | `View` / `Start` | HUD buttons |

<details>
<summary><strong>Run Locally and Deployment</strong></summary>

<br />

`dist/` is a self-contained static build with zero bundler or build step:

```bash
npx serve dist
```

- **Global Hall of Dusk Persistence (Optional on Vercel):** Connect an Upstash Redis or Vercel KV database so `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`) are configured for `/api/leaderboard.js`. Without Redis env vars, the leaderboard falls back cleanly to local storage.
- **Deterministic Simulation Verification:** Re-verify the headless base simulation (`dist/sim.js`) against all 10 recorded reference traces:

```bash
rea-games verify dead-channel --port web
```

</details>

---

<sub>[MIT License](LICENSE) · Inspired by <a href="https://github.com/ricardo-foundry/canvas-vampire-survivors">canvas-vampire-survivors</a>.</sub>
