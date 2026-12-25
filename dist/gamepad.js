// Native Web Gamepad API Manager for DUSKWARD (Xbox / Standard Controller Layout)
// Supports Solo (Pad 0 + Keyboard), 2P Dual-Xbox (Pad 0 + Pad 1), and 2P Hybrid (Keyboard + Pad 0),
// with radial stick deadzones, edge-triggered combat actions, throttled menu navigation, hot-plugging, and dual-rumble haptics.

const STICK_DEADZONE = 0.18;
const MENU_AXIS_THRESH = 0.52;
const MENU_REPEAT_FIRST_MS = 300;
const MENU_REPEAT_RATE_MS = 145;

// Standard Xbox button indices
export const XBOX = Object.freeze({
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  VIEW: 8,
  START: 9,
  L3: 10,
  R3: 11,
  DPAD_UP: 12,
  DPAD_DOWN: 13,
  DPAD_LEFT: 14,
  DPAD_RIGHT: 15,
});

function readStick(ax, ay) {
  const x = Number.isFinite(ax) ? ax : 0;
  const y = Number.isFinite(ay) ? ay : 0;
  const mag = Math.hypot(x, y);
  if (mag < STICK_DEADZONE) return { x: 0, y: 0 };
  const norm = Math.min(1, (mag - STICK_DEADZONE) / (1 - STICK_DEADZONE));
  return { x: (x / mag) * norm, y: (y / mag) * norm };
}

function btnPressed(gp, idx) {
  const b = gp?.buttons?.[idx];
  if (!b) return false;
  return Boolean(b.pressed || (typeof b.value === "number" && b.value > 0.45));
}

function makePadState() {
  return {
    connected: false,
    padIndex: -1,
    id: "",
    moveX: 0,
    moveY: 0,
    moveMag: 0,
    // Edge-triggered button presses this frame
    just: {
      a: false,
      b: false,
      x: false,
      y: false,
      lb: false,
      rb: false,
      lt: false,
      rt: false,
      view: false,
      start: false,
      up: false,
      down: false,
      left: false,
      right: false,
    },
    // Held states for edge detection
    prev: {
      a: false, b: false, x: false, y: false,
      lb: false, rb: false, lt: false, rt: false,
      view: false, start: false,
      up: false, down: false, left: false, right: false,
    },
    // Throttled menu directional ticks (combines Left Stick + D-Pad cleanly)
    nav: { up: false, down: false, left: false, right: false },
    _navDir: "",
    _navNextMs: 0,
  };
}

export class GamepadManager {
  constructor() {
    this.slots = [makePadState(), makePadState()];
    this.connectedPads = []; // ordered list of connected gamepad indices
    this._listeners = new Set();
    this._onConnect = () => this._notify();
    this._onDisconnect = (ev) => this._notify(ev?.gamepad?.index ?? -1, true);
    if (typeof window !== "undefined") {
      window.addEventListener("gamepadconnected", this._onConnect);
      window.addEventListener("gamepaddisconnected", this._onDisconnect);
    }
  }

  onChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _notify(disconnectedIdx = -1, wasDisconnect = false) {
    this._scanConnected();
    for (const fn of this._listeners) {
      try { fn({ count: this.connectedPads.length, disconnectedIdx, wasDisconnect }); } catch {}
    }
  }

  _getRawGamepads() {
    if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return [];
    try {
      const list = navigator.getGamepads();
      return list ? Array.from(list) : [];
    } catch {
      return [];
    }
  }

  _scanConnected() {
    const raw = this._getRawGamepads();
    const active = [];
    for (let i = 0; i < raw.length; i++) {
      const gp = raw[i];
      if (gp && gp.connected) active.push(gp);
    }
    this.connectedPads = active;
    return active;
  }

  getConnectedCount() {
    return this._scanConnected().length;
  }

  // Returns clean assignment mapping for UI & polling:
  // - Solo: Pad 0 -> slot 0 (alongside Keyboard)
  // - 2P Co-op with 2+ pads: Pad 0 -> P1, Pad 1 -> P2
  // - 2P Co-op with 1 pad: Keyboard -> P1, Pad 0 -> P2 (Hybrid!)
  // - 2P Co-op with 0 pads: Keyboard WASD -> P1, Keyboard Arrows -> P2 (fallback!)
  getAssignment(isCoop) {
    const pads = this._scanConnected();
    if (!isCoop) {
      return {
        p1Pad: pads[0] || null,
        p2Pad: null,
        p1PadIdx: pads[0] ? pads[0].index : -1,
        p2PadIdx: -1,
        p1Label: pads[0] ? "Xbox Pad 1" : "Keyboard",
        p2Label: "",
        hybrid: false,
        padCount: pads.length,
        connectedCount: pads.length,
      };
    }
    if (pads.length >= 2) {
      return {
        p1Pad: pads[0],
        p2Pad: pads[1],
        p1PadIdx: pads[0].index,
        p2PadIdx: pads[1].index,
        p1Label: "Xbox Pad 1",
        p2Label: "Xbox Pad 2",
        hybrid: false,
        padCount: pads.length,
        connectedCount: pads.length,
      };
    }
    if (pads.length === 1) {
      return {
        p1Pad: null,
        p2Pad: pads[0],
        p1PadIdx: -1,
        p2PadIdx: pads[0].index,
        p1Label: "Keyboard (WASD)",
        p2Label: "Xbox Pad 1",
        hybrid: true,
        padCount: 1,
        connectedCount: 1,
      };
    }
    return {
      p1Pad: null,
      p2Pad: null,
      p1PadIdx: -1,
      p2PadIdx: -1,
      p1Label: "Keyboard (WASD)",
      p2Label: "Arrows / Connect Xbox Pad",
      hybrid: true,
      padCount: 0,
      connectedCount: 0,
    };
  }

  poll(nowMs = performance.now(), isCoop = false) {
    const assign = this.getAssignment(isCoop);
    this._pollSlot(this.slots[0], assign.p1Pad, nowMs);
    this._pollSlot(this.slots[1], assign.p2Pad, nowMs);
    return assign;
  }

  _pollSlot(slot, gp, nowMs) {
    if (!gp || !gp.connected) {
      slot.connected = false;
      slot.padIndex = -1;
      slot.id = "";
      slot.moveX = 0;
      slot.moveY = 0;
      slot.moveMag = 0;
      for (const k in slot.just) slot.just[k] = false;
      for (const k in slot.prev) slot.prev[k] = false;
      for (const k in slot.nav) slot.nav[k] = false;
      slot._navDir = "";
      return;
    }

    slot.connected = true;
    slot.padIndex = gp.index;
    slot.id = gp.id || "Xbox Controller";

    const stick = readStick(gp.axes?.[0] || 0, gp.axes?.[1] || 0);
    const cur = {
      a: btnPressed(gp, XBOX.A),
      b: btnPressed(gp, XBOX.B),
      x: btnPressed(gp, XBOX.X),
      y: btnPressed(gp, XBOX.Y),
      lb: btnPressed(gp, XBOX.LB),
      rb: btnPressed(gp, XBOX.RB),
      lt: btnPressed(gp, XBOX.LT),
      rt: btnPressed(gp, XBOX.RT),
      view: btnPressed(gp, XBOX.VIEW),
      start: btnPressed(gp, XBOX.START),
      up: btnPressed(gp, XBOX.DPAD_UP),
      down: btnPressed(gp, XBOX.DPAD_DOWN),
      left: btnPressed(gp, XBOX.DPAD_LEFT),
      right: btnPressed(gp, XBOX.DPAD_RIGHT),
    };

    for (const k in cur) {
      slot.just[k] = cur[k] && !slot.prev[k];
      slot.prev[k] = cur[k];
    }

    // Combine Left Stick + D-Pad for movement
    let mx = stick.x;
    let my = stick.y;
    const dx = (cur.right ? 1 : 0) - (cur.left ? 1 : 0);
    const dy = (cur.down ? 1 : 0) - (cur.up ? 1 : 0);
    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy) || 1;
      mx = dx / len;
      my = dy / len;
    }
    slot.moveX = mx;
    slot.moveY = my;
    slot.moveMag = Math.hypot(mx, my);

    // Throttled menu directional ticks (D-Pad OR Left Stick past 0.52)
    slot.nav.up = false;
    slot.nav.down = false;
    slot.nav.left = false;
    slot.nav.right = false;

    let wantDir = "";
    if (cur.left || stick.x < -MENU_AXIS_THRESH) wantDir = "left";
    else if (cur.right || stick.x > MENU_AXIS_THRESH) wantDir = "right";
    else if (cur.up || stick.y < -MENU_AXIS_THRESH) wantDir = "up";
    else if (cur.down || stick.y > MENU_AXIS_THRESH) wantDir = "down";

    if (!wantDir) {
      slot._navDir = "";
      slot._navNextMs = 0;
    } else if (wantDir !== slot._navDir) {
      slot._navDir = wantDir;
      slot.nav[wantDir] = true;
      slot._navNextMs = nowMs + MENU_REPEAT_FIRST_MS;
    } else if (nowMs >= slot._navNextMs) {
      slot.nav[wantDir] = true;
      slot._navNextMs = nowMs + MENU_REPEAT_RATE_MS;
    }
  }

  getSlot(playerIdx) {
    return this.slots[playerIdx === 1 ? 1 : 0];
  }

  // Subtle dual-rumble haptics on supported browsers/Xbox pads (safe no-op if unsupported)
  rumble(playerIdx, { duration = 90, weak = 0.25, strong = 0.2 } = {}) {
    const slot = this.getSlot(playerIdx);
    if (!slot.connected || slot.padIndex < 0) return;
    const raw = this._getRawGamepads();
    const gp = raw[slot.padIndex];
    const act = gp?.vibrationActuator;
    if (!act || typeof act.playEffect !== "function") return;
    try {
      act.playEffect("dual-rumble", {
        startDelay: 0,
        duration,
        weakMagnitude: Math.max(0, Math.min(1, weak)),
        strongMagnitude: Math.max(0, Math.min(1, strong)),
      });
    } catch {}
  }

  rumbleBoth(opts) {
    this.rumble(0, opts);
    this.rumble(1, opts);
  }
}
