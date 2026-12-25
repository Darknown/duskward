// Handcrafted 24x24 Gothic Pixel-Art Weapon Arsenal (39 Base + 39 Lv.10 Evolved)
// + Living Arsenal Halo orientation metadata + High-Craft Pixel Projectile Stamps.
// 100% procedural Canvas 2D offscreen baking — zero external image files.

const INK = "#080B12";

// Palette shortcuts for rich multi-tone dark-fantasy pixel art
const P = {
  ink: "#080B12",
  steelD: "#3B475C",
  steelM: "#7C8DA6",
  steelL: "#C8D5E6",
  white: "#FFFDF7",
  boneD: "#B6A892",
  bone: "#F2EAD8",
  ironD: "#1E2533",
  ironM: "#455166",
  ironL: "#6F7E96",
  woodD: "#3D2419",
  woodM: "#6E422C",
  woodL: "#9C6444",
  goldD: "#96651A",
  goldM: "#D99A2B",
  goldL: "#F5C451",
  goldW: "#FFF2B8",
  crimD: "#7A1624",
  crimM: "#C9243A",
  crimL: "#FF4D6D",
  crimW: "#FFC2CE",
  tealD: "#156366",
  tealM: "#2BC4B5",
  tealL: "#5EEAD4",
  tealW: "#D8FFF8",
  iceD: "#2A6B9C",
  iceM: "#60B8F0",
  iceL: "#BAE6FD",
  violD: "#4A1D7A",
  violM: "#9333EA",
  violL: "#D87CFF",
  violW: "#F5D0FE",
  emD: "#115E3C",
  emM: "#10B981",
  emL: "#4ADE80",
  emW: "#D1FAE5",
  fireD: "#9A2A14",
  fireM: "#F97316",
  fireL: "#FDBA74",
};

// Lightweight crisp pixel canvas helper with automatic 1px obsidian ink outline pass
function bake24(drawFn, { outline = true } = {}) {
  const S = 24;
  const raw = document.createElement("canvas");
  raw.width = S;
  raw.height = S;
  const c = raw.getContext("2d");
  c.imageSmoothingEnabled = false;

  const px = (x, y, col) => {
    const rx = Math.round(x), ry = Math.round(y);
    if (rx < 1 || rx >= S - 1 || ry < 1 || ry >= S - 1) return;
    c.fillStyle = col;
    c.fillRect(rx, ry, 1, 1);
  };
  const rect = (x, y, w, h, col) => {
    c.fillStyle = col;
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const line = (x0, y0, x1, y1, col, thick = 1) => {
    x0 = Math.round(x0); y0 = Math.round(y0);
    x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    c.fillStyle = col;
    for (let guard = 0; guard < 64; guard++) {
      c.fillRect(x0, y0, thick, thick);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x0 += sx; }
      if (e2 < dx) { err += dx; y0 += sy; }
    }
  };
  const circ = (cx, cy, r, col) => {
    c.fillStyle = col;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r + 0.15) {
          if (x >= 1 && x < S - 1 && y >= 1 && y < S - 1) c.fillRect(x, y, 1, 1);
        }
      }
    }
  };
  const ring = (cx, cy, rOut, rIn, col) => {
    c.fillStyle = col;
    for (let y = Math.floor(cy - rOut); y <= Math.ceil(cy + rOut); y++) {
      for (let x = Math.floor(cx - rOut); x <= Math.ceil(cx + rOut); x++) {
        const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (d2 <= rOut * rOut + 0.25 && d2 >= rIn * rIn - 0.15) {
          if (x >= 1 && x < S - 1 && y >= 1 && y < S - 1) c.fillRect(x, y, 1, 1);
        }
      }
    }
  };
  const diamond = (cx, cy, r, col) => {
    c.fillStyle = col;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if (Math.abs(x - cx) + Math.abs(y - cy) <= r + 0.1) {
          if (x >= 1 && x < S - 1 && y >= 1 && y < S - 1) c.fillRect(x, y, 1, 1);
        }
      }
    }
  };

  drawFn({ c, px, rect, line, circ, ring, diamond, S });

  if (!outline) return raw;

  // Apply crisp 4-neighbor 1px obsidian ink outline around all painted pixels
  const out = document.createElement("canvas");
  out.width = S;
  out.height = S;
  const octx = out.getContext("2d");
  octx.imageSmoothingEnabled = false;
  const img = c.getImageData(0, 0, S, S).data;
  octx.fillStyle = INK;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const a = img[(y * S + x) * 4 + 3];
      if (a > 24) continue;
      let touch = false;
      if (x > 0 && img[(y * S + (x - 1)) * 4 + 3] > 24) touch = true;
      else if (x < S - 1 && img[(y * S + (x + 1)) * 4 + 3] > 24) touch = true;
      else if (y > 0 && img[((y - 1) * S + x) * 4 + 3] > 24) touch = true;
      else if (y < S - 1 && img[((y + 1) * S + x) * 4 + 3] > 24) touch = true;
      if (touch) octx.fillRect(x, y, 1, 1);
    }
  }
  octx.drawImage(raw, 0, 0);
  return out;
}

// Per-weapon Living Arsenal Halo behavior & orientation metadata
export const WEAPON_HALO_META = Object.freeze({
  whip:          { aimMode: "target", fireAnim: "swing",  restAngle: Math.PI * 0.25, accent: "#E03E4F", evoAccent: "#F5C451" },
  magic_wand:    { aimMode: "target", fireAnim: "recoil", restAngle: Math.PI * 0.25, accent: "#5EEAD4", evoAccent: "#F5C451" },
  knife:         { aimMode: "target", fireAnim: "thrust", restAngle: Math.PI * 0.25, accent: "#C8D5E6", evoAccent: "#FF4D6D" },
  orbit:         { aimMode: "spin",   fireAnim: "pulse",  restAngle: 0,              accent: "#5EEAD4", evoAccent: "#F5C451" },
  lightning:     { aimMode: "target", fireAnim: "pulse",  restAngle: Math.PI * 0.25, accent: "#7DD3FC", evoAccent: "#F5C451" },
  mine:          { aimMode: "bob",    fireAnim: "pulse",  restAngle: 0,              accent: "#E03E4F", evoAccent: "#F5C451" },
  garlic:        { aimMode: "bob",    fireAnim: "pulse",  restAngle: 0,              accent: "#5EEAD4", evoAccent: "#F5C451" },
  frost_nova:    { aimMode: "spin",   fireAnim: "pulse",  restAngle: 0,              accent: "#9AE6FF", evoAccent: "#E0F7FF" },
  soul_drain:    { aimMode: "target", fireAnim: "pulse",  restAngle: Math.PI * 0.25, accent: "#E03E4F", evoAccent: "#FF4D6D" },
  boomerang:     { aimMode: "spin",   fireAnim: "swing",  restAngle: 0,              accent: "#F2EAD8", evoAccent: "#FF4D6D" },
  retro_blaster: { aimMode: "target", fireAnim: "recoil", restAngle: 0,              accent: "#F5C451", evoAccent: "#FF4D6D" },
  censer:        { aimMode: "bob",    fireAnim: "swing",  restAngle: 0,              accent: "#F97316", evoAccent: "#F5C451" },
  crossbow:      { aimMode: "target", fireAnim: "recoil", restAngle: Math.PI * 0.25, accent: "#5EEAD4", evoAccent: "#F5C451" },
  bell:          { aimMode: "bob",    fireAnim: "pulse",  restAngle: 0,              accent: "#F5C451", evoAccent: "#FFF2B8" },
  mortar:        { aimMode: "target", fireAnim: "recoil", restAngle: Math.PI * 0.15, accent: "#F97316", evoAccent: "#FF4D6D" },
  familiar:      { aimMode: "bob",    fireAnim: "pulse",  restAngle: 0,              accent: "#C056FF", evoAccent: "#F5C451" },
  guillotine:    { aimMode: "bob",    fireAnim: "swing",  restAngle: 0,              accent: "#E03E4F", evoAccent: "#F5C451" },
  chains:        { aimMode: "target", fireAnim: "thrust", restAngle: Math.PI * 0.25, accent: "#E03E4F", evoAccent: "#FF4D6D" },
  mirror:        { aimMode: "bob",    fireAnim: "pulse",  restAngle: 0,              accent: "#5EEAD4", evoAccent: "#F5C451" },
  plague:        { aimMode: "bob",    fireAnim: "pulse",  restAngle: 0,              accent: "#34D399", evoAccent: "#F5C451" },
  railgun:       { aimMode: "target", fireAnim: "recoil", restAngle: Math.PI * 0.25, accent: "#FF4D6D", evoAccent: "#F5C451" },
  sawblade:      { aimMode: "spin",   fireAnim: "thrust", restAngle: 0,              accent: "#E03E4F", evoAccent: "#F5C451" },
  tome:          { aimMode: "bob",    fireAnim: "pulse",  restAngle: 0,              accent: "#C056FF", evoAccent: "#F5C451" },
  totem:         { aimMode: "bob",    fireAnim: "pulse",  restAngle: 0,              accent: "#FF5A36", evoAccent: "#F5C451" },
  dice:          { aimMode: "spin",   fireAnim: "pulse",  restAngle: 0,              accent: "#F2EAD8", evoAccent: "#F5C451" },
  blackhole:     { aimMode: "spin",   fireAnim: "pulse",  restAngle: 0,              accent: "#C056FF", evoAccent: "#F5C451" },
  katana:        { aimMode: "target", fireAnim: "swing",  restAngle: Math.PI * 0.25, accent: "#E0F7FF", evoAccent: "#F5C451" },
  flamewalker:   { aimMode: "bob",    fireAnim: "pulse",  restAngle: 0,              accent: "#F97316", evoAccent: "#F5C451" },
  aegis:         { aimMode: "bob",    fireAnim: "pulse",  restAngle: 0,              accent: "#C8D5E6", evoAccent: "#F5C451" },
  frostwalker:   { aimMode: "bob",    fireAnim: "pulse",  restAngle: 0,              accent: "#7DD3FC", evoAccent: "#E0F7FF" },
  ossuary_arc:   { aimMode: "target", fireAnim: "recoil", restAngle: Math.PI * 0.25, accent: "#F2EAD8", evoAccent: "#F5C451" },
  daggers:       { aimMode: "target", fireAnim: "thrust", restAngle: Math.PI * 0.25, accent: "#C8D5E6", evoAccent: "#FF4D6D" },
  glaive:        { aimMode: "spin",   fireAnim: "swing",  restAngle: 0,              accent: "#5EEAD4", evoAccent: "#F5C451" },
  starfall:      { aimMode: "bob",    fireAnim: "pulse",  restAngle: 0,              accent: "#FF4D6D", evoAccent: "#F5C451" },
  epidemic:      { aimMode: "target", fireAnim: "pulse",  restAngle: Math.PI * 0.25, accent: "#34D399", evoAccent: "#F5C451" },
  rocket:        { aimMode: "target", fireAnim: "recoil", restAngle: Math.PI * 0.25, accent: "#F97316", evoAccent: "#F5C451" },
  gauntlet:      { aimMode: "target", fireAnim: "thrust", restAngle: 0,              accent: "#E03E4F", evoAccent: "#F5C451" },
  turret:        { aimMode: "target", fireAnim: "recoil", restAngle: 0,              accent: "#F5C451", evoAccent: "#FF4D6D" },
  nanobomb:      { aimMode: "spin",   fireAnim: "pulse",  restAngle: 0,              accent: "#5EEAD4", evoAccent: "#F5C451" },
});

// Handcrafted 24x24 draw recipes for all 39 weapons (each accepts evo = false | true!)
const WEAPON_DRAWERS = {
  // 1. Whip -> Dusk Kaleidoscope
  whip: (g, evo) => {
    const { line, px, rect, diamond } = g;
    // Ornate hilt bottom-left
    line(4, 19, 8, 15, evo ? P.goldD : P.woodD, 2);
    line(5, 18, 8, 15, evo ? P.goldL : P.woodL, 1);
    px(4, 19, evo ? P.crimL : P.goldM);
    // Crossguard collar
    line(7, 13, 10, 16, evo ? P.goldW : P.steelL, 1);
    // Sweeping barbed lash coil
    const lash = evo ? P.goldL : P.bone;
    const shade = evo ? P.crimM : P.boneD;
    line(9, 14, 14, 14, shade, 1);
    line(14, 14, 18, 10, lash, 1);
    line(18, 10, 17, 5, lash, 1);
    line(17, 5, 12, 4, shade, 1);
    line(12, 4, 8, 7, lash, 1);
    line(8, 7, 11, 10, evo ? P.tealL : P.crimL, 1);
    // Razor barbs & glowing tip
    px(19, 9, P.crimL); px(16, 4, P.crimL); px(9, 5, P.crimL);
    if (evo) {
      // Twin prismatic trailing ribbon + diamond star at tip
      line(10, 12, 16, 12, P.tealL, 1);
      line(16, 12, 20, 7, P.violL, 1);
      diamond(11, 10, 2, P.white);
      px(20, 6, P.goldW);
    } else {
      rect(11, 9, 2, 2, P.crimL);
      px(12, 9, P.white);
    }
  },

  // 2. Arcane Wand -> Astral Scepter
  magic_wand: (g, evo) => {
    const { line, px, diamond } = g;
    line(4, 19, 14, 9, evo ? P.goldD : P.woodD, 2);
    line(5, 18, 14, 9, evo ? P.goldL : P.woodL, 1);
    if (evo) {
      // Winged gilded crown cradling an astral cyan-gold gem
      line(11, 7, 15, 3, P.goldL, 1);
      line(16, 12, 20, 8, P.goldL, 1);
      line(12, 8, 14, 5, P.goldW, 1);
      line(15, 11, 18, 9, P.goldW, 1);
      diamond(16, 7, 3, P.tealM);
      diamond(16, 7, 2, P.tealL);
      px(16, 7, P.white);
      px(19, 4, P.goldW); px(13, 3, P.tealW);
    } else {
      // Silver ferrule + glowing teal crystal head
      line(12, 9, 14, 11, P.steelL, 1);
      diamond(16, 7, 3, P.tealD);
      diamond(16, 7, 2, P.tealL);
      px(15, 6, P.white);
      px(19, 5, P.tealW);
    }
  },

  // 3. Silver Knife -> Phantom Edge
  knife: (g, evo) => {
    const { line, px } = g;
    // Pommel & grip
    line(4, 19, 8, 15, evo ? P.crimD : P.woodD, 2);
    px(4, 19, evo ? P.goldL : P.steelM);
    // Gothic crossguard
    line(6, 13, 11, 18, evo ? P.goldL : P.goldM, 1);
    px(8, 15, evo ? P.crimL : P.goldW);
    // Swept stiletto blade
    line(9, 14, 19, 4, evo ? P.ironD : P.steelM, 2);
    line(9, 13, 19, 3, evo ? P.crimL : P.steelL, 1);
    line(11, 12, 18, 5, evo ? P.white : P.white, 1);
    if (evo) {
      // Phantom twin spectral edge trailing behind blade
      line(12, 15, 20, 7, P.violL, 1);
      px(20, 3, P.white);
      px(14, 4, P.crimW);
    }
  },

  // 4. Rune Orbs -> Twin Eclipse
  orbit: (g, evo) => {
    const { ring, diamond, px } = g;
    ring(12, 12, 8, 6.5, evo ? P.goldM : P.tealD);
    ring(12, 12, 7.2, 6.5, evo ? P.goldL : P.tealL);
    if (evo) {
      ring(12, 12, 4.5, 3.2, P.crimL);
      diamond(12, 4, 2, P.goldW);
      diamond(12, 20, 2, P.goldW);
      diamond(4, 12, 2, P.crimL);
      diamond(20, 12, 2, P.crimL);
      diamond(12, 12, 2, P.white);
    } else {
      diamond(12, 4, 2, P.tealL);
      diamond(12, 20, 2, P.tealL);
      diamond(4, 12, 2, P.steelL);
      diamond(20, 12, 2, P.steelL);
      px(12, 4, P.white); px(12, 20, P.white);
      diamond(12, 12, 1.5, P.tealW);
    }
  },

  // 5. Storm Sigil -> Tempest Crown
  lightning: (g, evo) => {
    const { line, px, diamond } = g;
    if (evo) {
      // Golden Tesla spire + twin crackling storm arcs
      line(4, 19, 13, 10, P.goldD, 2);
      line(5, 18, 13, 10, P.goldL, 1);
      line(11, 7, 16, 12, P.goldW, 1);
      line(13, 9, 17, 4, P.iceL, 2);
      line(17, 4, 14, 9, P.white, 1);
      line(15, 8, 20, 6, P.goldW, 1);
      diamond(15, 8, 2, P.white);
      px(19, 3, P.iceL); px(20, 9, P.goldL);
    } else {
      // Jagged storm lightning bolt wreathed in cyan
      line(14, 3, 8, 12, P.iceM, 2);
      line(8, 12, 14, 11, P.iceL, 2);
      line(14, 11, 9, 20, P.iceM, 2);
      line(14, 4, 9, 11, P.white, 1);
      line(13, 12, 10, 19, P.white, 1);
      px(17, 6, P.iceL); px(6, 16, P.iceL);
    }
  },

  // 6. Hex Mine -> Twin Ruin
  mine: (g, evo) => {
    const { circ, ring, px, line } = g;
    // Spiked wrought-iron perimeter mines
    const sp = evo ? P.goldL : P.steelL;
    line(12, 3, 12, 20, sp, 1);
    line(3, 12, 20, 12, sp, 1);
    line(6, 6, 18, 18, sp, 1);
    line(18, 6, 6, 18, sp, 1);
    circ(12, 12, 6, evo ? P.ironD : P.ironM);
    ring(12, 12, 6, 4.5, evo ? P.goldM : P.steelD);
    circ(12, 12, 3.2, evo ? P.crimL : P.crimM);
    circ(12, 12, 1.5, evo ? P.goldW : P.crimW);
    px(11, 11, P.white);
  },

  // 7. Warding Ring -> Sanctum Halo
  garlic: (g, evo) => {
    const { ring, px, diamond } = g;
    ring(12, 12, 8.5, 6.2, evo ? P.goldD : P.tealD);
    ring(12, 12, 7.6, 6.4, evo ? P.goldL : P.tealL);
    ring(12, 12, 4.8, 3.6, evo ? P.crimL : P.bone);
    diamond(12, 3, 1.8, evo ? P.goldW : P.tealW);
    diamond(12, 21, 1.8, evo ? P.goldW : P.tealW);
    diamond(3, 12, 1.8, evo ? P.goldW : P.tealW);
    diamond(21, 12, 1.8, evo ? P.goldW : P.tealW);
    diamond(12, 12, 2, evo ? P.white : P.tealW);
    if (evo) {
      px(6, 6, P.goldW); px(18, 6, P.goldW); px(6, 18, P.goldW); px(18, 18, P.goldW);
    }
  },

  // 8. Frost Nova -> Shatter Crown
  frost_nova: (g, evo) => {
    const { line, diamond, px } = g;
    const c1 = evo ? P.white : P.iceL;
    const c2 = evo ? P.iceL : P.iceM;
    line(12, 3, 12, 21, c2, 1);
    line(3, 12, 21, 12, c2, 1);
    line(5, 5, 19, 19, c2, 1);
    line(19, 5, 5, 19, c2, 1);
    // Snowflake crystalline barbs
    px(10, 5, c1); px(14, 5, c1); px(10, 19, c1); px(14, 19, c1);
    px(5, 10, c1); px(5, 14, c1); px(19, 10, c1); px(19, 14, c1);
    diamond(12, 12, evo ? 4.5 : 3.5, P.iceD);
    diamond(12, 12, evo ? 3.2 : 2.3, c1);
    px(12, 12, P.white);
    if (evo) {
      diamond(12, 3, 1.6, P.goldL);
      diamond(21, 12, 1.6, P.goldL);
      diamond(12, 21, 1.6, P.goldL);
      diamond(3, 12, 1.6, P.goldL);
    }
  },

  // 9. Blood Siphon -> Crimson Tether
  soul_drain: (g, evo) => {
    const { line, circ, px, diamond } = g;
    // Ornate vampire chalice-athame draining glowing crimson essence
    line(4, 19, 10, 13, evo ? P.goldM : P.ironL, 2);
    line(9, 12, 15, 6, P.crimD, 2);
    line(10, 11, 16, 5, P.crimL, 1);
    // Siphon fangs / hooked jaws
    line(13, 5, 18, 4, evo ? P.goldL : P.steelL, 1);
    line(16, 9, 19, 7, evo ? P.goldL : P.steelL, 1);
    // Glowing blood orb drawn into jaws
    circ(18, 6, 2.2, P.crimL);
    px(18, 5, P.white);
    // Spectral crimson wisp curling back
    line(6, 11, 10, 7, P.tealL, 1);
    if (evo) {
      diamond(11, 12, 2, P.goldW);
      line(14, 13, 19, 11, P.crimL, 1);
    }
  },

  // 10. Bone Glaive -> Reaper Crescent
  boomerang: (g, evo) => {
    const { line, px } = g;
    const main = evo ? P.crimL : P.bone;
    const edge = evo ? P.goldL : P.white;
    const dark = evo ? P.crimD : P.boneD;
    // Swept gothic crescent boomerang blade
    line(5, 16, 7, 9, dark, 2);
    line(7, 9, 13, 5, main, 2);
    line(13, 5, 19, 7, main, 2);
    line(19, 7, 17, 13, dark, 2);
    line(7, 8, 13, 4, edge, 1);
    line(13, 4, 19, 6, edge, 1);
    // Bone knuckle / crimson wrap grip at apex
    line(11, 6, 14, 7, evo ? P.goldW : P.crimM, 2);
    if (evo) {
      // Triple-hooked razor crescent + fiery trail sparks
      line(5, 17, 10, 17, P.goldL, 1);
      line(16, 14, 19, 18, P.goldL, 1);
      px(13, 6, P.white);
    }
  },

  // 11. Twin Revolver -> Sovereign Twin-Iron
  retro_blaster: (g, evo) => {
    const { rect, line, px } = g;
    const barrel = evo ? P.goldM : P.steelM;
    const hi = evo ? P.goldW : P.steelL;
    // Long gothic barrel pointing right
    rect(8, 8, 13, 3, barrel);
    rect(8, 8, 13, 1, hi);
    px(20, 7, evo ? P.crimL : P.steelL); // front sight
    // Heavy engraved cylinder & frame
    rect(7, 10, 6, 5, evo ? P.ironD : P.steelD);
    rect(8, 11, 4, 3, evo ? P.crimL : P.goldM);
    px(9, 12, evo ? P.white : P.goldW);
    // Curved gothic grip
    line(7, 14, 4, 19, evo ? P.goldD : P.woodD, 2);
    line(6, 15, 5, 18, evo ? P.goldL : P.woodL, 1);
    // Trigger guard
    rect(9, 15, 3, 1, P.steelM);
    if (evo) {
      // Twin under-barrel arcane rail + muzzle ember
      rect(11, 11, 9, 2, P.crimM);
      px(21, 9, P.goldW);
    }
  },

  // 12. Cinder Censer -> Inferno Thurible
  censer: (g, evo) => {
    const { line, circ, rect, px } = g;
    // Hanging brass chain from top ring
    rect(10, 3, 4, 2, evo ? P.goldW : P.goldM);
    line(12, 5, 12, 9, P.goldL, 1);
    // Ornate swinging thurible vessel
    circ(12, 14, 5.2, evo ? P.ironD : P.goldD);
    rect(7, 12, 10, 2, evo ? P.goldL : P.goldM);
    // Glowing hellfire furnace vents inside
    rect(9, 14, 6, 3, evo ? P.tealL : P.fireM);
    rect(10, 14, 4, 2, evo ? P.white : P.goldL);
    // Bottom finial spike
    line(12, 19, 12, 21, P.goldL, 1);
    // Rising ember sparks
    px(7, 8, evo ? P.tealL : P.fireM);
    px(17, 9, evo ? P.goldW : P.fireL);
    px(15, 6, P.goldL);
  },

  // 13. Spectral Crossbow -> Siege Ballista
  crossbow: (g, evo) => {
    const { line, px } = g;
    const limb = evo ? P.goldL : P.steelM;
    const stock = evo ? P.crimM : P.woodM;
    // Diagonal stock pointing top-right
    line(4, 19, 16, 7, stock, 2);
    // Swept bow limbs perpendicular to stock
    line(8, 5, 15, 8, limb, 2);
    line(15, 8, 19, 15, limb, 2);
    // Taut bowstring
    line(8, 6, 9, 14, P.bone, 1);
    line(9, 14, 18, 15, P.bone, 1);
    // Loaded glowing quarrel bolt
    line(10, 13, 20, 3, evo ? P.goldW : P.tealL, 1);
    px(20, 3, P.white);
    px(19, 4, evo ? P.crimL : P.tealW);
    if (evo) {
      // Twin siege prod arms
      line(6, 8, 11, 10, P.goldW, 1);
      line(13, 12, 16, 17, P.goldW, 1);
    }
  },

  // 14. Graveyard Bells -> Bell of Ending
  bell: (g, evo) => {
    const { rect, line, px, ring } = g;
    // Top belfry crown loop
    rect(10, 3, 4, 2, evo ? P.goldW : P.goldM);
    // Sculpted bronze cathedral bell dome
    rect(8, 5, 8, 3, evo ? P.goldL : P.goldM);
    rect(7, 8, 10, 5, evo ? P.goldM : P.goldD);
    rect(6, 13, 12, 3, evo ? P.goldL : P.goldM);
    rect(5, 16, 14, 2, evo ? P.goldW : P.goldL);
    // Specular bell highlight & gothic crack
    line(8, 7, 7, 15, P.goldW, 1);
    line(14, 9, 13, 14, P.ink, 1);
    // Heavy clapper underneath
    rect(11, 18, 2, 3, evo ? P.crimL : P.steelL);
    if (evo) {
      // Spectral requiem halo rings flanking the bell
      ring(12, 11, 9.5, 9, P.tealL);
      px(4, 10, P.white); px(20, 10, P.white);
    }
  },

  // 15. Brimstone Mortar -> Cataclysm Cannon
  mortar: (g, evo) => {
    const { rect, line, circ, px } = g;
    // Heavy iron carriage base
    rect(4, 16, 15, 4, P.ironD);
    rect(5, 17, 13, 2, evo ? P.goldM : P.ironL);
    // Angled siege mortar barrel pointing top-right
    line(7, 15, 16, 6, P.ironD, 5);
    line(8, 14, 16, 6, evo ? P.crimD : P.ironM, 3);
    // Rim brass bands
    line(14, 4, 19, 9, evo ? P.goldL : P.goldM, 2);
    // Glowing molten shell primed in barrel mouth!
    circ(18, 5, 2.2, P.fireM);
    px(18, 5, P.goldW);
    px(20, 3, P.white);
  },

  // 16. Shadow Familiar -> Murder Sovereign
  familiar: (g, evo) => {
    const { line, rect, px } = g;
    const wing = evo ? P.violM : P.ironM;
    const edge = evo ? P.goldL : P.steelL;
    // Spread gothic raven wings (crisp silhouette that pops cleanly!)
    line(12, 12, 4, 6, wing, 3);
    line(12, 12, 20, 6, wing, 3);
    line(4, 6, 3, 12, edge, 1);
    line(20, 6, 21, 12, edge, 1);
    line(6, 11, 11, 14, P.ironL, 1);
    line(18, 11, 13, 14, P.ironL, 1);
    // Raven body, tail & sharp beak
    rect(10, 9, 4, 8, P.ironD);
    rect(11, 16, 2, 4, wing);
    // Glowing crimson/gold eyes
    px(10, 10, evo ? P.goldW : P.crimL);
    px(13, 10, evo ? P.goldW : P.crimL);
    if (evo) {
      // Sovereign triple-point crown above raven
      rect(10, 5, 4, 2, P.goldL);
      px(10, 4, P.goldW); px(12, 4, P.goldW); px(14, 4, P.goldW);
    }
  },

  // 17. Spectral Guillotine -> Sovereign Headsman
  guillotine: (g, evo) => {
    const { rect, line, px } = g;
    const post = evo ? P.goldM : P.ironL;
    // Twin vertical iron frame posts + crossbeam
    rect(5, 3, 2, 18, post);
    rect(17, 3, 2, 18, post);
    rect(4, 3, 16, 2, evo ? P.goldL : P.steelL);
    rect(4, 19, 16, 2, P.ironD);
    // Heavy angled razor execution blade poised mid-frame!
    for (let x = 7; x <= 16; x++) {
      const bot = 11 + Math.floor((x - 7) * 0.45);
      line(x, 6, x, bot, x > 13 ? P.white : P.steelL, 1);
    }
    // Blood-crimson razor edge along diagonal cut
    line(7, 11, 16, 15, P.crimL, 1);
    px(16, 15, P.white);
    if (evo) {
      rect(11, 2, 2, 3, P.crimL);
      px(12, 2, P.goldW);
    }
  },

  // 18. Sanguine Chains -> Bloodbound Fetters
  chains: (g, evo) => {
    const { ring, line, px } = g;
    const c1 = evo ? P.goldL : P.crimL;
    const c2 = evo ? P.crimL : P.steelL;
    // Interlocking diagonal forged links
    ring(8, 16, 3.6, 2.2, c2);
    ring(12, 12, 3.6, 2.2, c1);
    ring(16, 8, 3.6, 2.2, c2);
    // Razor chain hook tip at top-right
    line(17, 6, 20, 4, evo ? P.goldW : P.white, 1);
    line(20, 4, 20, 8, P.crimL, 1);
    px(12, 12, P.white);
    if (evo) {
      px(6, 12, P.crimL); px(18, 12, P.crimL);
    }
  },

  // 19. Phantom Mirrors -> Prism of Dusk
  mirror: (g, evo) => {
    const { rect, line, px } = g;
    const frame = evo ? P.goldL : P.steelL;
    // Ornate gothic arched mirror frame
    rect(7, 4, 10, 13, frame);
    rect(8, 3, 8, 15, frame);
    // Shimmering spectral glass interior
    rect(9, 5, 6, 11, evo ? P.violM : P.tealD);
    rect(9, 5, 5, 9, evo ? P.crimL : P.tealL);
    line(10, 12, 14, 6, P.white, 1);
    // Ornate pedestal stem
    rect(11, 17, 2, 3, evo ? P.goldM : P.goldD);
    rect(8, 20, 8, 2, frame);
    if (evo) {
      px(12, 2, P.goldW); px(6, 9, P.tealL); px(18, 9, P.crimL);
    }
  },

  // 20. Plague Lantern -> Pestilence Vial
  plague: (g, evo) => {
    const { rect, circ, px } = g;
    // Iron cork & bottle neck
    rect(10, 3, 4, 2, evo ? P.goldL : P.woodL);
    rect(9, 5, 6, 2, evo ? P.goldM : P.steelL);
    // Rounded apothecary flask body
    circ(12, 14, 6.2, P.ironD);
    circ(12, 14, 5.2, P.emD);
    // Bubbling glowing emerald ichor fill
    circ(12, 15, 4.4, P.emM);
    rect(9, 13, 6, 4, P.emL);
    px(10, 12, P.white); px(14, 14, P.emW);
    if (evo) {
      // Gold alchemy cage bands around flask
      rect(6, 13, 12, 1, P.goldL);
      rect(11, 8, 2, 12, P.goldM);
      px(12, 13, P.goldW);
    }
  },

  // 21. Witchfire Arquebus -> Judgment Cannon
  railgun: (g, evo) => {
    const { line, px } = g;
    // Heavy gothic stock bottom-left
    line(3, 19, 8, 14, evo ? P.ironD : P.woodD, 3);
    line(4, 18, 8, 14, evo ? P.goldM : P.woodL, 1);
    // Long dual-rail sniper lance barrel pointing top-right
    line(8, 14, 20, 2, evo ? P.goldD : P.ironM, 3);
    line(9, 13, 20, 2, evo ? P.goldL : P.steelL, 1);
    // Glowing crimson magnetic coil core running down the lance!
    line(10, 14, 19, 5, P.crimM, 1);
    px(12, 12, P.crimL); px(15, 9, P.crimL); px(18, 6, P.white);
    // Sniper sight & blazing muzzle flare
    px(10, 10, evo ? P.goldW : P.crimL);
    if (evo) {
      line(13, 6, 17, 10, P.goldW, 1);
      px(21, 2, P.white); px(20, 4, P.crimL);
    }
  },

  // 22. Rusted Chakram / Bone Saw -> Ripper Carousel
  sawblade: (g, evo) => {
    const { circ, ring, px } = g;
    // 8 sharp angled buzz-saw teeth around perimeter
    const teeth = [
      [12, 2], [19, 5], [21, 12], [19, 19],
      [12, 21], [5, 19], [2, 12], [5, 5],
    ];
    for (const [tx, ty] of teeth) {
      px(tx, ty, evo ? P.goldW : P.crimL);
      px(tx + (tx < 12 ? 1 : -1), ty, P.white);
    }
    circ(12, 12, 7.2, evo ? P.goldM : P.steelM);
    ring(12, 12, 7.2, 5.4, evo ? P.goldL : P.steelL);
    ring(12, 12, 4.4, 2.8, P.crimM);
    circ(12, 12, 2.4, P.ironD);
    px(12, 12, evo ? P.goldW : P.crimL);
  },

  // 23. Grimoire of Swarm -> Necronomicon
  tome: (g, evo) => {
    const { rect, px } = g;
    // Leatherbound gothic spellbook cover
    rect(5, 4, 14, 16, evo ? P.crimD : P.violD);
    rect(6, 5, 12, 14, evo ? P.ironD : "#2D1848");
    // Spine & gilded corner clasps
    rect(5, 4, 3, 16, evo ? P.goldM : P.violM);
    rect(16, 4, 3, 2, P.goldL);
    rect(16, 18, 3, 2, P.goldL);
    // Page edges on right
    rect(18, 6, 2, 12, P.bone);
    // Glowing skull emblem on cover
    rect(10, 8, 5, 5, P.bone);
    rect(11, 13, 3, 2, P.boneD);
    px(11, 10, evo ? P.goldL : P.crimL);
    px(13, 10, evo ? P.goldL : P.crimL);
    if (evo) {
      // Levitating flame-crown above Necronomicon
      px(10, 2, P.goldL); px(12, 2, P.white); px(14, 2, P.goldL);
    }
  },

  // 24. Pyre Conduit -> Sunspire Pylon
  totem: (g, evo) => {
    const { rect, line, diamond, px } = g;
    // Stepped obsidian obelisk base
    rect(6, 18, 12, 3, P.ironD);
    rect(7, 17, 10, 2, evo ? P.goldM : P.steelD);
    // Tapered carved rune pillar
    rect(9, 8, 6, 9, P.ironM);
    rect(10, 9, 4, 8, evo ? P.goldD : P.steelM);
    // Glowing central conduit rune line
    line(12, 10, 12, 16, evo ? P.goldW : P.fireM, 1);
    // Blazing brazier crystal floating at apex
    diamond(12, 5, 3, evo ? P.goldL : P.fireM);
    diamond(12, 5, 1.5, P.white);
    if (evo) {
      px(7, 6, P.goldL); px(17, 6, P.goldL);
    }
  },

  // 25. Cursed Dice -> Loaded Ossuary
  dice: (g, evo) => {
    const { rect, px } = g;
    // 3D beveled ivory/gilded cube
    rect(5, 5, 14, 14, evo ? P.goldD : P.boneD);
    rect(6, 5, 12, 12, evo ? P.goldL : P.bone);
    rect(6, 5, 12, 2, evo ? P.goldW : P.white);
    // 6-pip crimson/ruby dice face (high-roller!)
    const pip = evo ? P.crimL : P.crimM;
    const spots = [[8, 7], [14, 7], [8, 11], [14, 11], [8, 15], [14, 15]];
    for (const [sx, sy] of spots) {
      rect(sx, sy, 2, 2, pip);
      if (evo) px(sx, sy, P.crimW);
    }
  },

  // 26. Abyssal Singularity -> Event Horizon
  blackhole: (g, evo) => {
    const { circ, ring, line, px } = g;
    // Tilted glowing accretion disk
    line(3, 15, 21, 9, evo ? P.goldL : P.violL, 2);
    line(4, 14, 20, 10, evo ? P.white : P.violW, 1);
    ring(12, 12, 7.5, 5.5, evo ? P.goldM : P.violM);
    // Pitch-black gravity core
    circ(12, 12, 4.8, P.ink);
    ring(12, 12, 5.2, 4.4, evo ? P.crimL : P.violL);
    px(16, 8, P.white); px(8, 16, evo ? P.goldW : P.violW);
  },

  // 27. Phantom Katana -> Judgment Cut
  katana: (g, evo) => {
    const { line, px } = g;
    // Crimson-wrapped tsuka handle bottom-left
    line(3, 20, 8, 15, P.crimD, 2);
    px(4, 19, P.crimL); px(6, 17, P.crimL);
    // Circular brass tsuba guard
    line(7, 13, 10, 16, evo ? P.goldW : P.goldL, 1);
    // Sleek gently curved moonlit steel blade sweeping to top-right
    line(9, 14, 15, 8, evo ? P.goldL : P.steelM, 2);
    line(15, 8, 20, 4, evo ? P.white : P.steelL, 2);
    line(9, 13, 20, 3, P.white, 1);
    if (evo) {
      // Crescent anime slash-aura glimmer sweeping off the blade!
      line(12, 5, 20, 3, P.iceL, 1);
      line(16, 11, 21, 6, P.goldL, 1);
      px(21, 3, P.white);
    }
  },

  // 28. Cinder Stride -> Hellstrider Boots
  flamewalker: (g, evo) => {
    const { rect, line, px } = g;
    // Forged armored gothic war-boot
    rect(7, 6, 7, 11, evo ? P.goldD : P.ironM);
    rect(7, 14, 12, 5, evo ? P.goldM : P.ironD);
    rect(8, 7, 5, 8, evo ? P.goldL : P.steelM);
    // Molten ember sole & winged heel flame!
    rect(7, 18, 12, 2, P.fireM);
    rect(9, 18, 8, 1, P.goldW);
    line(6, 9, 3, 6, P.fireM, 2);
    line(5, 8, 3, 5, P.goldL, 1);
    px(4, 12, P.fireL);
    if (evo) {
      rect(14, 14, 5, 3, P.goldW);
      px(17, 13, P.crimL);
    }
  },

  // 29. Sovereign Aegis -> Bastion of Dusk
  aegis: (g, evo) => {
    const { rect, line, px } = g;
    const rim = evo ? P.goldL : P.steelL;
    const body = evo ? P.crimD : P.ironM;
    // Sculpted gothic kite-shield silhouette
    rect(5, 4, 14, 9, rim);
    rect(6, 13, 12, 4, rim);
    rect(8, 17, 8, 2, rim);
    rect(10, 19, 4, 2, rim);
    rect(7, 6, 10, 7, body);
    rect(8, 13, 8, 3, body);
    rect(10, 16, 4, 2, body);
    // Bold central heraldic cross + glowing core gem
    line(12, 6, 12, 17, evo ? P.goldW : P.bone, 1);
    line(7, 10, 17, 10, evo ? P.goldW : P.bone, 1);
    rect(11, 9, 2, 2, evo ? P.crimL : P.tealL);
    px(11, 9, P.white);
  },

  // 30. Rimequake Boots -> Permafrost Stride
  frostwalker: (g, evo) => {
    const { rect, line, px } = g;
    // Glacial steel war-boot
    rect(7, 6, 7, 11, evo ? P.iceM : P.steelD);
    rect(7, 14, 12, 5, P.iceD);
    rect(8, 7, 5, 8, evo ? P.iceL : P.steelL);
    // Crystalline ice spikes jutting off shin & heel
    line(6, 9, 3, 6, P.iceL, 2);
    line(14, 13, 18, 11, P.white, 1);
    rect(7, 18, 12, 2, P.iceL);
    rect(9, 18, 8, 1, P.white);
    if (evo) {
      px(4, 5, P.goldW); px(18, 10, P.goldL);
    }
  },

  // 31. Ossuary Arc -> Sovereign Longbow
  ossuary_arc: (g, evo) => {
    const { line, px } = g;
    const bow = evo ? P.goldL : P.bone;
    const shade = evo ? P.goldD : P.boneD;
    // Carved recurve bow curve (pointing top-right)
    line(6, 6, 12, 5, shade, 2);
    line(12, 5, 17, 9, bow, 2);
    line(17, 9, 19, 15, bow, 2);
    line(19, 15, 18, 19, shade, 2);
    // Bowstring
    line(6, 7, 9, 15, P.steelL, 1);
    line(9, 15, 18, 18, P.steelL, 1);
    // Nocked glowing spirit arrow ready to loose!
    line(8, 16, 20, 4, evo ? P.goldW : P.tealL, 1);
    px(20, 4, P.white);
    px(19, 4, evo ? P.crimL : P.tealW);
    px(20, 5, evo ? P.crimL : P.tealW);
  },

  // 32. Whispering Blades -> Thousand Cuts
  daggers: (g, evo) => {
    const { line, px } = g;
    const b = evo ? P.crimL : P.steelL;
    const h = evo ? P.goldL : P.crimM;
    // Trio of fanned throwing kunai/daggers pointing top-right!
    // Center dagger
    line(5, 19, 18, 6, b, 2);
    line(7, 17, 19, 5, P.white, 1);
    px(5, 19, h);
    // Upper fanned dagger
    line(4, 13, 14, 4, evo ? P.goldL : P.steelM, 1);
    px(14, 4, P.white);
    // Lower fanned dagger
    line(10, 20, 20, 10, evo ? P.goldL : P.steelM, 1);
    px(20, 10, P.white);
    if (evo) {
      px(17, 4, P.goldW); px(20, 7, P.goldW);
    }
  },

  // 33. Hunting Glaive -> Storm Chakram
  glaive: (g, evo) => {
    const { ring, line, px, diamond } = g;
    const blade = evo ? P.goldL : P.tealL;
    // Spinning 4-wing curved war-glaive / storm chakram
    line(12, 3, 16, 7, blade, 2);
    line(21, 12, 17, 16, blade, 2);
    line(12, 21, 8, 17, blade, 2);
    line(3, 12, 7, 8, blade, 2);
    ring(12, 12, 5.5, 3.6, evo ? P.goldW : P.steelL);
    diamond(12, 12, 2.2, evo ? P.crimL : P.tealM);
    px(12, 12, P.white);
    px(12, 3, P.white); px(21, 12, P.white); px(12, 21, P.white); px(3, 12, P.white);
  },

  // 34. Diablo Starfall -> Apocalypse Orrery
  starfall: (g, evo) => {
    const { ring, line, diamond, px } = g;
    // Celestial gothic astrolabe + blazing falling crimson-gold star!
    ring(12, 12, 8, 6.8, evo ? P.goldL : P.goldM);
    line(4, 12, 20, 12, P.goldD, 1);
    line(12, 4, 12, 20, P.goldD, 1);
    diamond(12, 12, 4.5, P.crimM);
    diamond(12, 12, 3, evo ? P.goldL : P.crimL);
    diamond(12, 12, 1.5, P.white);
    // Star rays breaking past the ring
    px(12, 2, P.goldW); px(12, 21, P.goldW); px(2, 12, P.goldW); px(21, 12, P.goldW);
    if (evo) {
      px(5, 5, P.crimL); px(19, 5, P.crimL); px(5, 19, P.crimL); px(19, 19, P.crimL);
    }
  },

  // 35. Blight Contagion -> Pandemic Scepter
  epidemic: (g, evo) => {
    const { line, circ, px } = g;
    // Twisted bone-and-iron plague rod
    line(4, 19, 14, 9, evo ? P.goldM : P.boneD, 2);
    line(5, 18, 13, 10, evo ? P.goldL : P.bone, 1);
    // Serpentine forked blight cradle
    line(12, 6, 16, 4, P.emL, 1);
    line(18, 8, 16, 12, P.emL, 1);
    // Glowing toxic contagion core + spores
    circ(16, 7, 3, P.emD);
    circ(16, 7, 2, P.emL);
    px(16, 6, P.white);
    px(19, 4, P.emW); px(13, 3, P.emL);
    if (evo) {
      px(19, 10, P.goldW);
    }
  },

  // 36. Siege Rockets -> Hellfire Barrage
  rocket: (g, evo) => {
    const { line, px } = g;
    // Diagonal gothic brass-and-iron siege warhead pointing top-right!
    line(7, 17, 17, 7, evo ? P.goldM : P.ironM, 4);
    line(8, 16, 17, 7, evo ? P.goldL : P.steelL, 2);
    // Crimson warhead nosecone
    line(16, 6, 20, 4, P.crimL, 2);
    px(20, 4, P.white);
    // Tail stabilizer fins
    line(6, 14, 6, 18, P.crimM, 1);
    line(6, 18, 10, 18, P.crimM, 1);
    // Blazing rocket exhaust plume bottom-left
    line(3, 20, 6, 17, P.fireM, 2);
    px(4, 19, P.goldW);
  },

  // 37. Charged Pilebunker -> Titan Breaker
  gauntlet: (g, evo) => {
    const { rect, line, px } = g;
    // Heavy spiked gothic war-gauntlet pointing right (ready to punch!)
    rect(4, 8, 6, 8, evo ? P.goldD : P.ironD);
    rect(5, 9, 4, 6, evo ? P.goldL : P.steelM);
    // Massive armored fist & pilebunker piston plate
    rect(9, 6, 9, 12, evo ? P.goldM : P.ironM);
    rect(10, 7, 7, 10, evo ? P.goldL : P.steelL);
    // Glowing molten knuckle-spikes on striking face
    rect(18, 7, 3, 2, P.crimL);
    rect(18, 11, 3, 2, evo ? P.goldW : P.crimL);
    rect(18, 15, 3, 2, P.crimL);
    // Hydraulic core glow
    line(11, 12, 16, 12, evo ? P.white : P.fireM, 2);
    px(15, 11, P.white);
  },

  // 38. Clockwork Turret -> Iron Bastion
  turret: (g, evo) => {
    const { rect, line, px } = g;
    // Heavy tripod legs
    line(11, 15, 6, 20, P.ironL, 2);
    line(12, 15, 17, 20, P.ironL, 2);
    rect(9, 14, 5, 3, evo ? P.steelL : P.goldD);
    // Rotating gothic gun housing
    rect(6, 7, 9, 7, evo ? P.ironD : P.goldM);
    rect(7, 8, 7, 5, evo ? P.steelM : P.goldL);
    // Repeating barrel(s) pointing right
    if (evo) {
      rect(14, 7, 7, 2, P.steelL);
      rect(14, 11, 7, 2, P.steelL);
      px(21, 7, P.crimL); px(21, 11, P.crimL);
      rect(9, 9, 3, 3, P.crimL);
      px(10, 10, P.white);
    } else {
      rect(14, 9, 7, 3, P.steelL);
      px(21, 10, P.goldW);
      rect(9, 9, 3, 3, P.crimM);
      px(10, 10, P.goldW);
    }
  },

  // 39. Tempest Orb -> Singularity Core
  nanobomb: (g, evo) => {
    const { circ, ring, line, px } = g;
    // Copper/Gold Tesla cage housing a crackling cyan-white plasma sphere
    circ(12, 12, 5.2, evo ? P.goldD : P.tealD);
    circ(12, 12, 4.0, evo ? P.goldL : P.tealL);
    circ(12, 12, 2.2, P.white);
    ring(12, 12, 7.2, 6.2, evo ? P.goldL : P.steelL);
    // Crackling lightning arcs radiating from orb
    line(4, 7, 8, 10, P.iceL, 1);
    line(20, 7, 16, 10, P.iceL, 1);
    line(4, 17, 8, 14, P.tealL, 1);
    line(20, 17, 16, 14, P.tealL, 1);
    px(12, 3, evo ? P.goldW : P.white);
    px(12, 20, evo ? P.goldW : P.white);
  },
};

export function bakeAllWeaponSprites() {
  const base = {};
  const evo = {};
  const baseUrls = {};
  const evoUrls = {};

  for (const [id, drawFn] of Object.entries(WEAPON_DRAWERS)) {
    const bCanvas = bake24((g) => drawFn(g, false));
    const eCanvas = bake24((g) => drawFn(g, true));
    base[id] = bCanvas;
    evo[id] = eCanvas;
    baseUrls[id] = bCanvas.toDataURL();
    evoUrls[id] = eCanvas.toDataURL();
  }
  return { base, evo, baseUrls, evoUrls, meta: WEAPON_HALO_META };
}

// Upgraded High-Craft Pixel Projectile Stamps (crisp 1px outlined pixel art + pre-baked glow aura!)
export function bakeUpgradedProjSprites(glows) {
  const stamp = (w, h, drawFn) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    drawFn(ctx, w, h);
    return c;
  };

  return {
    // Arcane Wand comet missile (pointing right)
    magic_wand: stamp(24, 16, (c) => {
      c.drawImage(glows.teal, 4, 0, 18, 16);
      c.fillStyle = P.ink; c.fillRect(4, 5, 16, 6);
      c.fillStyle = P.tealD; c.fillRect(5, 6, 14, 4);
      c.fillStyle = P.tealL; c.fillRect(8, 6, 11, 4);
      c.fillStyle = P.white; c.fillRect(12, 7, 7, 2);
      c.fillStyle = P.tealW; c.fillRect(3, 7, 4, 2);
    }),
    magic_wand_evo: stamp(28, 18, (c) => {
      c.drawImage(glows.gold, 5, 0, 22, 18);
      c.fillStyle = P.ink; c.fillRect(4, 5, 20, 8);
      c.fillStyle = P.goldM; c.fillRect(5, 6, 18, 6);
      c.fillStyle = P.goldW; c.fillRect(10, 7, 12, 4);
      c.fillStyle = P.white; c.fillRect(15, 8, 7, 2);
      c.fillStyle = P.tealL; c.fillRect(2, 8, 5, 2);
    }),
    // Silver Knife / Phantom Edge sleek gothic dagger
    knife_proj: stamp(24, 12, (c) => {
      c.fillStyle = P.ink; c.fillRect(2, 4, 20, 4); c.fillRect(7, 2, 3, 8);
      c.fillStyle = P.woodM; c.fillRect(3, 5, 4, 2);
      c.fillStyle = P.goldL; c.fillRect(8, 3, 1, 6);
      c.fillStyle = P.steelL; c.fillRect(9, 5, 12, 2);
      c.fillStyle = P.white; c.fillRect(12, 5, 9, 1);
    }),
    knife_proj_evo: stamp(28, 14, (c) => {
      c.drawImage(glows.crimson, 6, 0, 20, 14);
      c.fillStyle = P.ink; c.fillRect(2, 5, 24, 4); c.fillRect(8, 2, 3, 10);
      c.fillStyle = P.goldL; c.fillRect(9, 3, 1, 8);
      c.fillStyle = P.crimL; c.fillRect(10, 6, 15, 2);
      c.fillStyle = P.white; c.fillRect(13, 6, 11, 1);
    }),
    // Spectral Crossbow glowing quarrel bolt
    crossbow_proj: stamp(26, 12, (c) => {
      c.drawImage(glows.teal, 8, 0, 18, 12);
      c.fillStyle = P.ink; c.fillRect(2, 4, 21, 4);
      c.fillStyle = P.woodL; c.fillRect(3, 5, 13, 2);
      c.fillStyle = P.tealL; c.fillRect(15, 4, 7, 4);
      c.fillStyle = P.white; c.fillRect(17, 5, 5, 2);
      c.fillStyle = P.tealW; c.fillRect(2, 3, 3, 2); c.fillRect(2, 7, 3, 2);
    }),
    crossbow_proj_evo: stamp(30, 14, (c) => {
      c.drawImage(glows.gold, 8, 0, 22, 14);
      c.fillStyle = P.ink; c.fillRect(2, 5, 25, 4);
      c.fillStyle = P.goldM; c.fillRect(3, 6, 16, 2);
      c.fillStyle = P.crimL; c.fillRect(18, 4, 8, 6);
      c.fillStyle = P.white; c.fillRect(20, 6, 6, 2);
      c.fillStyle = P.goldW; c.fillRect(2, 3, 4, 2); c.fillRect(2, 9, 4, 2);
    }),
    // Bone Glaive spinning crescent
    boomerang_proj: stamp(26, 26, (c) => {
      c.fillStyle = P.ink;
      c.fillRect(5, 4, 15, 5); c.fillRect(15, 6, 6, 14); c.fillRect(4, 7, 5, 7);
      c.fillStyle = P.bone;
      c.fillRect(6, 5, 13, 3); c.fillRect(16, 7, 4, 12); c.fillRect(5, 8, 3, 5);
      c.fillStyle = P.white;
      c.fillRect(7, 5, 11, 1); c.fillRect(19, 7, 1, 11);
      c.fillStyle = P.crimM;
      c.fillRect(15, 6, 3, 3);
    }),
    boomerang_proj_evo: stamp(30, 30, (c) => {
      c.drawImage(glows.crimson, 2, 2, 26, 26);
      c.fillStyle = P.ink;
      c.fillRect(5, 4, 19, 6); c.fillRect(18, 6, 7, 18); c.fillRect(4, 7, 6, 9);
      c.fillStyle = P.crimL;
      c.fillRect(6, 5, 17, 4); c.fillRect(19, 7, 5, 16); c.fillRect(5, 8, 4, 7);
      c.fillStyle = P.goldW;
      c.fillRect(7, 5, 15, 1); c.fillRect(23, 8, 1, 14);
      c.fillStyle = P.white;
      c.fillRect(18, 7, 3, 3);
    }),
    // Bone Saw / Ripper Carousel spinning buzz-saw
    sawblade: stamp(30, 30, (c) => {
      c.fillStyle = P.ink;
      c.fillRect(12, 2, 6, 26); c.fillRect(2, 12, 26, 6); c.fillRect(6, 6, 18, 18);
      c.fillStyle = P.steelM;
      c.fillRect(7, 7, 16, 16);
      c.fillStyle = P.steelL;
      c.fillRect(13, 3, 4, 24); c.fillRect(3, 13, 24, 4);
      c.fillStyle = P.crimL;
      c.fillRect(13, 3, 4, 3); c.fillRect(13, 24, 4, 3); c.fillRect(3, 13, 3, 4); c.fillRect(24, 13, 3, 4);
      c.fillStyle = P.ironD;
      c.fillRect(11, 11, 8, 8);
      c.fillStyle = P.crimM;
      c.fillRect(13, 13, 4, 4);
    }),
    sawblade_evo: stamp(34, 34, (c) => {
      c.drawImage(glows.gold, 2, 2, 30, 30);
      c.fillStyle = P.ink;
      c.fillRect(14, 2, 6, 30); c.fillRect(2, 14, 30, 6); c.fillRect(7, 7, 20, 20);
      c.fillStyle = P.goldM;
      c.fillRect(8, 8, 18, 18);
      c.fillStyle = P.goldW;
      c.fillRect(15, 3, 4, 28); c.fillRect(3, 15, 28, 4);
      c.fillStyle = P.crimL;
      c.fillRect(15, 3, 4, 4); c.fillRect(15, 27, 4, 4); c.fillRect(3, 15, 4, 4); c.fillRect(27, 15, 4, 4);
      c.fillStyle = P.ironD;
      c.fillRect(13, 13, 8, 8);
      c.fillStyle = P.white;
      c.fillRect(15, 15, 4, 4);
    }),
    // Hunting Glaive / Storm Chakram spinning 4-wing star
    glaive_proj: stamp(28, 28, (c) => {
      c.drawImage(glows.teal, 2, 2, 24, 24);
      c.fillStyle = P.ink;
      c.fillRect(12, 2, 4, 24); c.fillRect(2, 12, 24, 4); c.fillRect(8, 8, 12, 12);
      c.fillStyle = P.tealL;
      c.fillRect(13, 3, 2, 22); c.fillRect(3, 13, 22, 2);
      c.fillStyle = P.steelL;
      c.fillRect(9, 9, 10, 10);
      c.fillStyle = P.ink;
      c.fillRect(11, 11, 6, 6);
      c.fillStyle = P.white;
      c.fillRect(13, 13, 2, 2);
    }),
    glaive_proj_evo: stamp(32, 32, (c) => {
      c.drawImage(glows.gold, 2, 2, 28, 28);
      c.fillStyle = P.ink;
      c.fillRect(13, 2, 6, 28); c.fillRect(2, 13, 28, 6); c.fillRect(9, 9, 14, 14);
      c.fillStyle = P.goldL;
      c.fillRect(14, 3, 4, 26); c.fillRect(3, 14, 26, 4);
      c.fillStyle = P.white;
      c.fillRect(15, 3, 2, 26); c.fillRect(3, 15, 26, 2);
      c.fillStyle = P.crimL;
      c.fillRect(12, 12, 8, 8);
      c.fillStyle = P.white;
      c.fillRect(14, 14, 4, 4);
    }),
    // Siege Rocket warhead
    rocket_proj: stamp(28, 16, (c) => {
      c.drawImage(glows.amber, 0, 1, 14, 14);
      c.fillStyle = P.ink; c.fillRect(5, 4, 20, 8); c.fillRect(6, 2, 4, 12);
      c.fillStyle = P.ironM; c.fillRect(6, 5, 13, 6);
      c.fillStyle = P.steelL; c.fillRect(7, 5, 11, 2);
      c.fillStyle = P.crimL; c.fillRect(18, 5, 6, 6);
      c.fillStyle = P.white; c.fillRect(21, 7, 3, 2);
      c.fillStyle = P.fireM; c.fillRect(2, 6, 4, 4);
      c.fillStyle = P.goldW; c.fillRect(4, 7, 2, 2);
    }),
    rocket_proj_evo: stamp(32, 18, (c) => {
      c.drawImage(glows.gold, 0, 1, 18, 16);
      c.fillStyle = P.ink; c.fillRect(5, 4, 24, 10); c.fillRect(6, 2, 5, 14);
      c.fillStyle = P.goldM; c.fillRect(6, 5, 16, 8);
      c.fillStyle = P.goldW; c.fillRect(7, 5, 14, 3);
      c.fillStyle = P.crimL; c.fillRect(21, 5, 7, 8);
      c.fillStyle = P.white; c.fillRect(24, 8, 4, 2);
      c.fillStyle = P.fireM; c.fillRect(1, 6, 5, 6);
      c.fillStyle = P.white; c.fillRect(4, 8, 2, 2);
    }),
    // Tome flaming wisp skull
    tome_skull: stamp(22, 22, (c) => {
      c.drawImage(glows.violet, 0, 0, 22, 22);
      c.fillStyle = P.ink; c.fillRect(6, 4, 10, 12);
      c.fillStyle = P.bone; c.fillRect(7, 5, 8, 8); c.fillRect(8, 13, 6, 2);
      c.fillStyle = P.crimL; c.fillRect(8, 8, 2, 2); c.fillRect(12, 8, 2, 2);
      c.fillStyle = P.violW; c.fillRect(9, 5, 4, 1);
    }),
    tome_skull_evo: stamp(24, 24, (c) => {
      c.drawImage(glows.gold, 0, 0, 24, 24);
      c.fillStyle = P.ink; c.fillRect(7, 3, 10, 15);
      c.fillStyle = P.goldL; c.fillRect(8, 4, 8, 3);
      c.fillStyle = P.white; c.fillRect(8, 7, 8, 8); c.fillRect(9, 15, 6, 2);
      c.fillStyle = P.crimL; c.fillRect(9, 10, 2, 2); c.fillRect(13, 10, 2, 2);
    }),
    // Blight Contagion toxic bio-orb
    epidemic_proj: stamp(22, 22, (c) => {
      c.drawImage(glows.emerald, 0, 0, 22, 22);
      c.fillStyle = P.ink; c.fillRect(6, 6, 10, 10);
      c.fillStyle = P.emM; c.fillRect(7, 7, 8, 8);
      c.fillStyle = P.emL; c.fillRect(8, 8, 6, 6);
      c.fillStyle = P.white; c.fillRect(9, 9, 3, 3);
    }),
    epidemic_proj_evo: stamp(26, 26, (c) => {
      c.drawImage(glows.gold, 0, 0, 26, 26);
      c.fillStyle = P.ink; c.fillRect(7, 7, 12, 12);
      c.fillStyle = P.goldL; c.fillRect(8, 8, 10, 10);
      c.fillStyle = P.emL; c.fillRect(10, 10, 6, 6);
      c.fillStyle = P.white; c.fillRect(11, 11, 3, 3);
    }),
    // Dusk Revolver / Turret high-velocity brass-crimson slug
    revolver_slug: stamp(24, 10, (c) => {
      c.drawImage(glows.gold, 6, 0, 16, 10);
      c.fillStyle = P.goldM; c.fillRect(2, 4, 12, 2);
      c.fillStyle = P.goldW; c.fillRect(10, 3, 10, 4);
      c.fillStyle = P.white; c.fillRect(15, 4, 7, 2);
    }),
    revolver_slug_evo: stamp(28, 12, (c) => {
      c.drawImage(glows.crimson, 8, 0, 18, 12);
      c.fillStyle = P.crimL; c.fillRect(2, 5, 14, 2);
      c.fillStyle = P.goldL; c.fillRect(12, 3, 12, 6);
      c.fillStyle = P.white; c.fillRect(18, 5, 8, 2);
    }),
    // Ossuary Arc bone spirit arrow
    ossuary_arrow: stamp(26, 12, (c) => {
      c.fillStyle = P.ink; c.fillRect(2, 4, 21, 4);
      c.fillStyle = P.bone; c.fillRect(3, 5, 16, 2);
      c.fillStyle = P.crimL; c.fillRect(18, 4, 5, 4);
      c.fillStyle = P.white; c.fillRect(20, 5, 3, 2);
      c.fillStyle = P.tealL; c.fillRect(2, 3, 4, 2); c.fillRect(2, 7, 4, 2);
    }),
  };
}
