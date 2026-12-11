// Live Game POV & 3-Strike / 4-Ball Shrinking-Circle Pitch/Bat Duel Renderer.
//
// mode "bat" = Pitcher facing forward + Batter back (User hits).
// mode "pit" = Batter facing forward + Pitcher back (User pitches).

import { svgEl } from "./svg.js";
import { t, getLocale } from "../i18n/index.js";
import { state } from "../state.js";
import { createImage } from "../assets/images.js";
import { sfx, playBgm, getCurrentBgmKey } from "../assets/audio.js";

const W = 320, H = 220;
const ZONE = { x: 128, y: 90, w: 64, h: 68 };
const R_MAX = 52;
const R_MIN = 13;
const TAIL_MAX_P = 1.16;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const PITCH_CATALOG = {
  fastball: { speedBase: 148, durMs: 990,  breakX: -2,  breakY: 4,  trailColor: "#ffffff" },
  two_seam: { speedBase: 144, durMs: 1050, breakX: 11,  breakY: 9,  trailColor: "#f8fafc" },
  cutter:   { speedBase: 142, durMs: 1070, breakX: -12, breakY: 6,  trailColor: "#bae6fd" },
  slider:   { speedBase: 135, durMs: 1140, breakX: -24, breakY: 11, trailColor: "#38bdf8" },
  curve:    { speedBase: 123, durMs: 1280, breakX: -9,  breakY: 36, trailColor: "#c084fc" },
  changeup: { speedBase: 129, durMs: 1220, breakX: 13,  breakY: 16, trailColor: "#4ade80" },
  splitter: { speedBase: 137, durMs: 1120, breakX: 3,   breakY: 28, trailColor: "#fb923c" },
  forkball: { speedBase: 133, durMs: 1160, breakX: 2,   breakY: 29, trailColor: "#fb923c" },
};

const PLAYBOOK = {
  K:      { swing: false, ballEnd: "zone",      accent: "#ff5050" },
  BB:     { swing: false, ballEnd: "wide",      accent: "#5aff87" },
  "1B":   { swing: true,  ballEnd: "forward",   accent: "#86efac" },
  "2B":   { swing: true,  ballEnd: "side-mid",  accent: "#fde047" },
  "3B":   { swing: true,  ballEnd: "deep",      accent: "#38bdf8" },
  HR:     { swing: true,  ballEnd: "homerun",   accent: "#ffd166", firework: true },
  OUT:    { swing: true,  ballEnd: "side-roll", accent: "#94a3b8" },
  FOUL:   { swing: true,  ballEnd: "foul",      accent: "#fbbf24" },
  BALL:   { swing: false, ballEnd: "wide",      accent: "#60a5fa" },
  STRIKE: { swing: false, ballEnd: "zone",      accent: "#f87171" },
};

const AI_PITCH_POOL = ["fastball", "slider", "curve", "changeup", "splitter"];

export function getPlayerRatings(player) {
  const bat = player?.batter ?? {};
  const pit = player?.pitcher ?? {};
  const basePool = ["fastball", "slider", "curve", "changeup"];
  const rawAvail = Array.isArray(player?.pitches?.available)
    ? player.pitches.available.filter((p) => PITCH_CATALOG[p])
    : [];
  const pitches = [...new Set([...basePool, ...rawAvail])];
  const derivedStuff = (Number(pit.velocity ?? 55) + Number(pit.breaking ?? 55)) / 2;
  return {
    contact: Number(bat.contact ?? player?.contact ?? 55),
    power: Number(bat.power ?? player?.power ?? 55),
    eye: Number(bat.eye ?? player?.eye ?? 55),
    speed: Number(bat.speed ?? player?.speed ?? 55),
    control: Number(pit.control ?? player?.control ?? 55),
    stuff: Number(pit.stuff ?? derivedStuff),
    pitches,
  };
}

export function computePitchTrajectoryPoint(
  pitchType = "fastball",
  p = 0,
  start = { x: 160, y: 112, r: 3.2 },
  target = { x: 160, y: 124 },
  pitcherThrows = "R"
) {
  const spec = PITCH_CATALOG[pitchType] || PITCH_CATALOG.fastball;
  const handSign = pitcherThrows === "L" ? -1 : 1;
  const releaseX = start.x - 4.5 * handSign;
  const releaseY = start.y;
  const startR = start.r ?? 3.2;

  const evalAt = (bp) => {
    let u = bp, dx = 0, dy = 0;
    if (pitchType === "slider" || pitchType === "cutter") {
      const amp = pitchType === "cutter" ? 13 : 24;
      u = Math.pow(bp, 0.96);
      dx = -amp * handSign * Math.sin(Math.PI * Math.pow(bp, 1.45));
      dy = -5.5 * Math.sin(Math.PI * Math.pow(bp, 1.35));
    } else if (pitchType === "curve") {
      u = 0.72 * bp + 0.28 * bp * bp;
      dx = -8.5 * handSign * Math.sin(Math.PI * bp);
      dy = -36.0 * Math.sin(Math.PI * Math.pow(bp, 0.88));
    } else if (pitchType === "changeup") {
      u = 1 - Math.pow(1 - bp, 1.62);
      dx = 12.5 * handSign * Math.sin(Math.PI * Math.pow(bp, 1.5));
      dy = -15.5 * Math.sin(Math.PI * Math.pow(bp, 1.65));
    } else if (pitchType === "splitter" || pitchType === "forkball") {
      u = Math.pow(bp, 0.93);
      const cliff = Math.sin(Math.PI * Math.pow(bp, 2.55));
      dx = 2.8 * handSign * cliff;
      dy = -28.0 * cliff;
    } else if (pitchType === "two_seam") {
      u = Math.pow(bp, 0.90);
      dx = 11.0 * handSign * Math.sin(Math.PI * Math.pow(bp, 1.35));
      dy = -4.0 * Math.sin(Math.PI * bp);
    } else {
      u = Math.pow(bp, 0.88);
      const s = Math.sin(Math.PI * bp);
      dx = -2.0 * handSign * s;
      dy = -3.8 * s;
    }
    return {
      x: releaseX + (target.x - releaseX) * u + dx,
      y: releaseY + (target.y - releaseY) * u + dy,
      r: startR + (7.2 - startR) * u,
      u,
    };
  };

  const cp = clamp(p, 0, TAIL_MAX_P);
  if (cp <= 1.0) return { ...evalAt(cp), trailColor: spec.trailColor };
  const p0 = evalAt(0.95), p1 = evalAt(1.0), ex = (cp - 1.0) / 0.05;
  return {
    x: p1.x + (p1.x - p0.x) * ex * 0.65,
    y: p1.y + Math.max(1.2, p1.y - p0.y) * ex * 0.75,
    r: p1.r + ex * 0.18,
    u: cp,
    trailColor: spec.trailColor,
  };
}

function createPitchTrailLayer(svg, beforeNode) {
  const g = svgEl("g", { class: "pov-pitch-trail", "pointer-events": "none" });
  const segs = [], dots = [], N = 6, hist = [];
  for (let i = 0; i < N - 1; i++) {
    const ln = svgEl("line", { x1: 160, y1: 112, x2: 160, y2: 112, stroke: "#fff", "stroke-linecap": "round", opacity: "0" });
    g.appendChild(ln); segs.push(ln);
  }
  for (let i = 0; i < N; i++) {
    const c = svgEl("circle", { cx: 160, cy: 112, r: 2, fill: "#fff", opacity: "0" });
    g.appendChild(c); dots.push(c);
  }
  svg.insertBefore(g, beforeNode);
  return {
    push(x, y, r, color = "#ffffff") {
      hist.unshift({ x, y, r });
      if (hist.length > N + 1) hist.pop();
      for (let i = 0; i < dots.length; i++) {
        const pt = hist[i + 1], f = 1 - i / dots.length;
        if (!pt) { dots[i].setAttribute("opacity", "0"); continue; }
        dots[i].setAttribute("cx", pt.x.toFixed(1));
        dots[i].setAttribute("cy", pt.y.toFixed(1));
        dots[i].setAttribute("r", Math.max(1.1, pt.r * (0.28 + 0.56 * f)).toFixed(1));
        dots[i].setAttribute("fill", color);
        dots[i].setAttribute("opacity", (0.52 * f * f).toFixed(2));
      }
      for (let i = 0; i < segs.length; i++) {
        const a = hist[i], b = hist[i + 1], f = 1 - i / segs.length;
        if (!a || !b) { segs[i].setAttribute("opacity", "0"); continue; }
        segs[i].setAttribute("x1", a.x.toFixed(1)); segs[i].setAttribute("y1", a.y.toFixed(1));
        segs[i].setAttribute("x2", b.x.toFixed(1)); segs[i].setAttribute("y2", b.y.toFixed(1));
        segs[i].setAttribute("stroke", color);
        segs[i].setAttribute("stroke-width", Math.max(1.2, a.r * 1.15 * f).toFixed(1));
        segs[i].setAttribute("opacity", (0.62 * f).toFixed(2));
      }
    },
    clear() {
      hist.length = 0;
      for (const d of dots) d.setAttribute("opacity", "0");
      for (const s of segs) s.setAttribute("opacity", "0");
    },
  };
}

// Timing evaluation around p = 1.0 (smallest ring radius = optimal timing).
export function evaluateShrinkingTiming(p, statVal = 55) {
  const bonus = clamp((Number(statVal || 55) - 50) * 0.00035, -0.015, 0.045);
  const perfectHalf = clamp(0.08 + bonus, 0.065, 0.125);
  const goodHalf = clamp(0.18 + bonus * 1.6, 0.15, 0.25);
  const contactHalf = 0.32;
  const diff = Math.abs(p - 1.0);
  if (diff <= perfectHalf) return "PERFECT";
  if (diff <= goodHalf) return "GOOD";
  if (diff <= contactHalf) return p < 1.0 ? "EARLY" : "LATE";
  return "MISS";
}

function ringColorForProgress(p) {
  if (p < 0.72) return "#38bdf8";
  if (p < 0.89) return "#4ade80";
  if (p <= 1.08) return "#ffd166";
  return "#f87171";
}

// Pitcher silhouette facing viewer (bat mode top)
function pitcherFront() {
  return svgEl("g", { transform: "translate(160, 38)" }, [
    svgEl("ellipse", { cx: 0, cy: 28, rx: 20, ry: 26, fill: "#3a4a5e" }),
    svgEl("ellipse", { cx: -14, cy: 22, rx: 6, ry: 8, fill: "#3a4a5e" }),
    svgEl("ellipse", { cx: 14, cy: 22, rx: 6, ry: 8, fill: "#3a4a5e" }),
    svgEl("circle",  { cx: 0, cy: 0, r: 10, fill: "#e6c9a8" }),
    svgEl("path",    { d: "M -10,-3 Q 0,-15 10,-3 Z", fill: "#1e4a8e" }),
    svgEl("rect",    { x: -12, y: -2, width: 24, height: 2.2, fill: "#1e4a8e" }),
    svgEl("circle",  { cx: -18, cy: 20, r: 6.5, fill: "#5a3a1e" }),
  ]);
}

// Batter silhouette facing viewer (pit mode top)
function batterFront() {
  return svgEl("g", { transform: "translate(160, 38)" }, [
    svgEl("ellipse", { cx: 0, cy: 30, rx: 18, ry: 24, fill: "#6e3a3a" }),
    svgEl("ellipse", { cx: 16, cy: 18, rx: 5, ry: 7, fill: "#6e3a3a", transform: "rotate(-30 16 18)" }),
    svgEl("circle",  { cx: 0, cy: 0, r: 10, fill: "#e6c9a8" }),
    svgEl("path",    { d: "M -10,-3 Q 0,-15 10,-3 Z", fill: "#2a2a2a" }),
    svgEl("rect",    { x: -12, y: -2, width: 24, height: 2.2, fill: "#2a2a2a" }),
    svgEl("rect",    { x: 14, y: -22, width: 2.5, height: 36, fill: "#8a5a2a", transform: "rotate(18 14 -22)" }),
  ]);
}

function batterBack(swingRef) {
  const bat = svgEl("rect", {
    x: 14, y: -32, width: 3, height: 36, fill: "rgba(0,0,0,0.55)",
    transform: "rotate(20 14 -32)",
  });
  swingRef.bat = bat;
  return svgEl("g", { transform: "translate(160, 195)" }, [
    svgEl("ellipse", { cx: 0, cy: -8, rx: 17, ry: 13, fill: "rgba(0,0,0,0.55)" }),
    svgEl("ellipse", { cx: 0, cy: -28, rx: 8, ry: 7, fill: "rgba(0,0,0,0.65)" }),
    bat,
  ]);
}

function pitcherBack() {
  return svgEl("g", { transform: "translate(160, 211)" }, [
    svgEl("ellipse", { cx: 0, cy: -8, rx: 17, ry: 13, fill: "rgba(0,0,0,0.55)" }),
    svgEl("ellipse", { cx: 0, cy: -28, rx: 8, ry: 7, fill: "rgba(0,0,0,0.65)" }),
    svgEl("circle", { cx: -14, cy: -10, r: 5.5, fill: "rgba(0,0,0,0.55)" }),
  ]);
}

function strikeZone() {
  const g = svgEl("g", {});
  const bounds = { x: ZONE.x, y: ZONE.y, width: ZONE.w, height: ZONE.h, "stroke-dasharray": "6 4", "vector-effect": "non-scaling-stroke" };
  g.appendChild(svgEl("rect", {
    ...bounds, fill: "none", stroke: "rgba(15,23,42,0.9)", "stroke-width": 4,
  }));
  g.appendChild(svgEl("rect", {
    ...bounds, fill: "rgba(255,255,255,0.05)", stroke: "rgba(255,255,255,0.85)", "stroke-width": 2,
  }));
  for (let i = 1; i < 3; i++) {
    g.appendChild(svgEl("line", {
      x1: ZONE.x + (ZONE.w / 3) * i, y1: ZONE.y,
      x2: ZONE.x + (ZONE.w / 3) * i, y2: ZONE.y + ZONE.h,
      stroke: "rgba(255,255,255,0.22)",
    }));
    g.appendChild(svgEl("line", {
      x1: ZONE.x, y1: ZONE.y + (ZONE.h / 3) * i,
      x2: ZONE.x + ZONE.w, y2: ZONE.y + (ZONE.h / 3) * i,
      stroke: "rgba(255,255,255,0.22)",
    }));
  }
  return g;
}

function ballEl() {
  return svgEl("circle", {
    r: 4, fill: "#ffffff", stroke: "#cc3030", "stroke-width": 1.1,
    style: "filter: drop-shadow(0 1px 2px rgba(0,0,0,0.6));",
  });
}

function makeBackground(svg) {
  svg.appendChild(svgEl("ellipse", { cx: 160, cy: 80, rx: 55, ry: 14, fill: "rgba(180,140,80,0.12)" }));
  svg.appendChild(svgEl("ellipse", { cx: 160, cy: 190, rx: 95, ry: 16, fill: "rgba(255,255,255,0.05)" }));
  svg.appendChild(svgEl("polygon", { points: "140,188 180,188 180,193 160,202 140,193", fill: "rgba(255,255,255,0.85)" }));
}

function createBsoBoardNode(showOuts = true) {
  const bar = document.createElement("div");
  bar.className = "pov-bso-board";
  bar.dataset.bsoBoard = "1";

  const makeGroup = (lbl, count, cls, key) => {
    const g = document.createElement("span");
    g.className = "pov-bso-group";
    const tEl = document.createElement("strong");
    tEl.textContent = lbl;
    g.appendChild(tEl);
    const dots = [];
    for (let i = 0; i < count; i++) {
      const d = document.createElement("span");
      d.className = `pov-bso-dot ${cls}`;
      d.dataset.dot = key;
      g.appendChild(d);
      dots.push(d);
    }
    return { g, dots };
  };

  const bGrp = makeGroup("B", 3, "dot-b", "b");
  const sGrp = makeGroup("S", 2, "dot-s", "s");
  bar.appendChild(bGrp.g);
  bar.appendChild(sGrp.g);

  let oGrp = null;
  if (showOuts) {
    oGrp = makeGroup("O", 2, "dot-o", "o");
    bar.appendChild(oGrp.g);
  }

  const pitchPill = document.createElement("span");
  pitchPill.className = "pov-pitch-pill";
  pitchPill.dataset.pitchPill = "1";
  pitchPill.textContent = "-";
  bar.appendChild(pitchPill);

  return {
    el: bar,
    update({ balls = 0, strikes = 0, outs = 0, pitchText = null, pillColor = null } = {}) {
      bar.dataset.balls = String(balls);
      bar.dataset.strikes = String(strikes);
      bar.dataset.outs = String(outs);
      bGrp.dots.forEach((d, i) => d.classList.toggle("on", i < balls));
      sGrp.dots.forEach((d, i) => d.classList.toggle("on", i < strikes));
      if (oGrp) oGrp.dots.forEach((d, i) => d.classList.toggle("on", i < outs));
      if (pitchText != null) pitchPill.textContent = pitchText;
      if (pillColor) pitchPill.style.borderColor = pillColor;
    },
  };
}

function buildTimingReticle(hostSvg, tx, ty) {
  const g = svgEl("g", { "pointer-events": "none" });
  const core = svgEl("circle", {
    cx: tx, cy: ty, r: R_MIN,
    fill: "rgba(0,0,0,0.22)",
    stroke: "#ffd166",
    "stroke-width": 1.6,
    "stroke-dasharray": "3 2",
    "data-timing-core": "1",
  });
  const dot = svgEl("circle", {
    cx: tx, cy: ty, r: 2.5,
    fill: "#ffd166",
    opacity: "0.95",
  });
  const ring = svgEl("circle", {
    cx: tx, cy: ty, r: R_MAX,
    fill: "none",
    stroke: "#38bdf8",
    "stroke-width": 2.8,
    opacity: "0.95",
    "data-timing-ring": "1",
  });
  g.appendChild(core);
  g.appendChild(dot);
  g.appendChild(ring);
  hostSvg.appendChild(g);
  return {
    g,
    ring,
    core,
    setProgress(p) {
      const clampedR = p <= 1.0 ? R_MAX - (R_MAX - R_MIN) * clamp(p, 0, 1) : R_MIN;
      ring.setAttribute("r", clampedR.toFixed(1));
      const color = ringColorForProgress(p);
      ring.setAttribute("stroke", color);
      ring.setAttribute("stroke-width", p >= 0.90 && p <= 1.08 ? "3.6" : "2.6");
      if (p > 1.06) {
        const fade = clamp(1 - (p - 1.06) / (TAIL_MAX_P - 1.06), 0.2, 1);
        ring.setAttribute("opacity", fade.toFixed(2));
      } else {
        ring.setAttribute("opacity", "0.95");
      }
    },
    remove() {
      g.remove();
    },
  };
}

function pickPitchSample(balls, strikes, ratings, forcedThrows = null) {
  const avail = AI_PITCH_POOL;
  const pitchType = avail[Math.floor(Math.random() * avail.length)] || "fastball";
  const spec = PITCH_CATALOG[pitchType] || PITCH_CATALOG.fastball;
  const pitcherThrows = forcedThrows || (Math.random() < 0.25 ? "L" : "R");
  // In real counts: pitchers challenge on 3-ball counts (~80% strike), tease on 0-2 / 1-2 (~50% strike).
  let strikeProb = 0.64;
  if (balls >= 3) strikeProb = 0.80;
  else if (strikes >= 2 && balls <= 1) strikeProb = 0.48;
  const isStrike = Math.random() < strikeProb;

  let tx, ty;
  if (isStrike) {
    tx = ZONE.x + 8 + Math.random() * (ZONE.w - 16);
    ty = ZONE.y + 8 + Math.random() * (ZONE.h - 16);
  } else {
    const side = Math.floor(Math.random() * 4);
    if (side === 0) {
      tx = ZONE.x - (18 + Math.random() * 18);
      ty = ZONE.y + 6 + Math.random() * (ZONE.h - 12);
    } else if (side === 1) {
      tx = ZONE.x + ZONE.w + (18 + Math.random() * 18);
      ty = ZONE.y + 6 + Math.random() * (ZONE.h - 12);
    } else if (side === 2) {
      tx = ZONE.x + 4 + Math.random() * (ZONE.w - 8);
      ty = ZONE.y - (16 + Math.random() * 14);
    } else {
      tx = ZONE.x + 4 + Math.random() * (ZONE.w - 8);
      ty = ZONE.y + ZONE.h + (16 + Math.random() * 14);
    }
  }
  tx = clamp(tx, 54, W - 54);
  ty = clamp(ty, 74, H - 38);

  const kmh = Math.round(spec.speedBase + (Math.random() * 6 - 3));
  return {
    pitchType,
    pitcherThrows,
    isStrike,
    tx,
    ty,
    kmh,
    breakX: spec.breakX,
    breakY: spec.breakY,
    duration: calcMinigameDurationMs("bat", ratings?.eye ?? 40, spec.durMs),
  };
}

export function calcPitchPowerMult(p) {
  const dist = Math.min(1, Math.abs(1 - Number(p ?? 0)));
  return +(1.2 - 0.4 * dist).toFixed(3); // p=1.0 -> 1.20x, p=0.0 -> 0.80x
}

export function calcMinigameDurationMs(mode, statValue, baseDurMs = 1080) {
  const raw = Number(statValue ?? 40);
  const clamped = clamp(raw, 40, 200);
  const progress = (clamped - 40) / 160; // 40 이하: 0.0 -> 200 이상: 1.0
  const base = mode === "pitch" ? 1080 : baseDurMs;
  const factor = mode === "bat" ? (0.68 + 0.32 * progress) : (0.5 + 0.5 * progress);
  return Math.round(base * factor);
}

function pickPitcherTargetSpot(intent = "zone") {
  if (intent === "chase") {
    const corners = [
      { x: ZONE.x - 14, y: ZONE.y + ZONE.h - 6 },
      { x: ZONE.x + ZONE.w + 14, y: ZONE.y + ZONE.h - 6 },
      { x: ZONE.x + ZONE.w + 13, y: ZONE.y + 10 },
      { x: ZONE.x - 13, y: ZONE.y + 10 },
    ];
    const c = corners[Math.floor(Math.random() * corners.length)];
    return { x: c.x + (Math.random() * 6 - 3), y: c.y + (Math.random() * 6 - 3), isChase: true };
  }
  const corners = [
    { x: ZONE.x + 12, y: ZONE.y + 14 },
    { x: ZONE.x + ZONE.w - 12, y: ZONE.y + 14 },
    { x: ZONE.x + 12, y: ZONE.y + ZONE.h - 14 },
    { x: ZONE.x + ZONE.w - 12, y: ZONE.y + ZONE.h - 14 },
  ];
  const c = corners[Math.floor(Math.random() * corners.length)];
  return { x: c.x + (Math.random() * 6 - 3), y: c.y + (Math.random() * 6 - 3), isChase: false };
}

function estimateHitDistance(hitType, power = 55, rng = Math.random) {
  if (hitType === "1B") return Math.round(55 + rng() * 23);
  if (hitType === "2B") return Math.round(85 + rng() * 17);
  if (hitType === "3B") return Math.round(100 + rng() * 14);
  if (hitType === "HR") {
    const pNorm = clamp((Number(power || 75) - 65) / 50, 0, 1);
    return clamp(Math.round(115 + pNorm * 24 + rng() * 6), 115, 145);
  }
  return 0;
}

function packBatOutcome(base, power = 55, rng = Math.random) {
  const hitType = (base.paOutcome === "1B" || base.paOutcome === "2B" || base.paOutcome === "3B" || base.paOutcome === "HR")
    ? base.paOutcome : null;
  return {
    ...base,
    outcome: base.paOutcome ?? base.callType,
    hitType,
    distanceM: hitType ? estimateHitDistance(hitType, power, rng) : 0,
  };
}

export function resolveBatPitch({
  action = "swing",
  grade = "MISS",
  isStrike = true,
  strikes = 0,
  balls = 0,
  ratings = {},
  rng = Math.random,
} = {}) {
  const power = Number(ratings?.power ?? 55);
  const speed = Number(ratings?.speed ?? 55);
  const g = typeof grade === "string" ? grade.toUpperCase() : "MISS";

  if (action === "take") {
    if (!isStrike) {
      const nextBalls = balls + 1;
      if (nextBalls >= 4) {
        return packBatOutcome({ callType: "BB", labelKey: "homerunDerby.walkCall", color: "#4ade80", balls: nextBalls, strikes, paOutcome: "BB", grade: "PERFECT" }, power, rng);
      }
      return packBatOutcome({ callType: "BALL", labelKey: "homerunDerby.ballCall", color: "#60a5fa", balls: nextBalls, strikes, paOutcome: null, grade: "GOOD" }, power, rng);
    }
    const nextStrikes = strikes + 1;
    if (nextStrikes >= 3) {
      return packBatOutcome({ callType: "K", labelKey: "homerunDerby.lookingK", color: "#f87171", balls, strikes: nextStrikes, paOutcome: "K", grade: "MISS" }, power, rng);
    }
    return packBatOutcome({ callType: "STRIKE", labelKey: "homerunDerby.strikeCall", color: "#fbbf24", balls, strikes: nextStrikes, paOutcome: null, grade: "MISS" }, power, rng);
  }

  if (isStrike) {
    if (g === "PERFECT") {
      let outcome;
      if (power < 65) {
        const p3b = speed >= 70 ? clamp(0.28 + (speed - 70) * 0.008, 0.28, 0.46) : 0;
        outcome = rng() < p3b ? "3B" : "2B";
      } else if (power < 85) {
        const pHr = clamp(0.18 + ((power - 65) / 20) * 0.36, 0.18, 0.54);
        if (rng() < pHr) outcome = "HR";
        else {
          const p3b = speed >= 70 ? clamp(0.28 + (speed - 70) * 0.006, 0.28, 0.44) : 0.14;
          outcome = rng() < p3b ? "3B" : "2B";
        }
      } else {
        const pHr = clamp(0.70 + (power - 85) * 0.008, 0.70, 0.90);
        if (rng() < pHr) outcome = "HR";
        else outcome = rng() < (speed >= 70 ? 0.38 : 0.22) ? "3B" : "2B";
      }
      return packBatOutcome({ callType: outcome, labelKey: "homerunDerby.perfect", color: "#ffd166", balls, strikes, paOutcome: outcome, grade: g }, power, rng);
    }
    if (g === "GOOD") {
      const r = rng();
      let outcome;
      if (power < 65) outcome = r < 0.70 ? "1B" : (speed >= 75 && r >= 0.94 ? "3B" : "2B");
      else if (power < 85) outcome = r < 0.64 ? "1B" : r < 0.91 ? "2B" : "HR";
      else outcome = r < 0.56 ? "1B" : r < 0.82 ? "2B" : "HR";
      return packBatOutcome({ callType: outcome, labelKey: "homerunDerby.good", color: "#4ade80", balls, strikes, paOutcome: outcome, grade: g }, power, rng);
    }
    if (g === "EARLY" || g === "LATE") {
      if (rng() < 0.58) {
        return packBatOutcome({ callType: "FOUL", labelKey: "homerunDerby.foul", color: "#fbbf24", balls, strikes: Math.min(2, strikes + 1), paOutcome: null, grade: g }, power, rng);
      }
      return packBatOutcome({ callType: "OUT", labelKey: g === "EARLY" ? "homerunDerby.early" : "homerunDerby.late", color: "#fb923c", balls, strikes, paOutcome: "OUT", grade: g }, power, rng);
    }
    const nextStrikes = strikes + 1;
    if (nextStrikes >= 3) {
      return packBatOutcome({ callType: "K", labelKey: "homerunDerby.swingingK", color: "#f87171", balls, strikes: nextStrikes, paOutcome: "K", grade: g }, power, rng);
    }
    return packBatOutcome({ callType: "STRIKE", labelKey: "homerunDerby.miss", color: "#f87171", balls, strikes: nextStrikes, paOutcome: null, grade: g }, power, rng);
  }

  if (g === "PERFECT") {
    const r = rng();
    if (r < 0.52) return packBatOutcome({ callType: "FOUL", labelKey: "homerunDerby.foul", color: "#fbbf24", balls, strikes: Math.min(2, strikes + 1), paOutcome: null, grade: g }, power, rng);
    if (r < 0.78) return packBatOutcome({ callType: "1B", labelKey: "homerunDerby.good", color: "#4ade80", balls, strikes, paOutcome: "1B", grade: g }, power, rng);
    return packBatOutcome({ callType: "OUT", labelKey: "homerunDerby.late", color: "#fb923c", balls, strikes, paOutcome: "OUT", grade: g }, power, rng);
  }
  if (g === "GOOD") {
    if (rng() < 0.58) return packBatOutcome({ callType: "FOUL", labelKey: "homerunDerby.foul", color: "#fbbf24", balls, strikes: Math.min(2, strikes + 1), paOutcome: null, grade: g }, power, rng);
    return packBatOutcome({ callType: "OUT", labelKey: "homerunDerby.early", color: "#fb923c", balls, strikes, paOutcome: "OUT", grade: g }, power, rng);
  }
  const nextStrikes = strikes + 1;
  if (nextStrikes >= 3) {
    return packBatOutcome({ callType: "K", labelKey: "homerunDerby.swingingK", color: "#f87171", balls, strikes: nextStrikes, paOutcome: "K", grade: g }, power, rng);
  }
  return packBatOutcome({ callType: "STRIKE", labelKey: "homerunDerby.miss", color: "#f87171", balls, strikes: nextStrikes, paOutcome: null, grade: g }, power, rng);
}

export function resolvePitcherPitch({ grade, intent, strikes, balls, ratings }) {
  const stuffBonus = clamp((Number(ratings?.stuff ?? 55) - 50) * 0.0025, -0.04, 0.12);

  if (grade === "PERFECT") {
    const r = Math.random();
    if (intent === "chase") {
      if (r < 0.62 + stuffBonus * 0.6) {
        const nextStrikes = strikes + 1;
        return {
          callType: nextStrikes >= 3 ? "K" : "STRIKE",
          labelKey: nextStrikes >= 3 ? "homerunDerby.swingingK" : "homerunDerby.perfect",
          color: "#ffd166",
          balls,
          strikes: nextStrikes,
          paOutcome: nextStrikes >= 3 ? "K" : null,
          grade,
          batterSwung: true,
        };
      }
      if (r < 0.86) {
        return { callType: "OUT", labelKey: "homerunDerby.perfect", color: "#4ade80", balls, strikes, paOutcome: "OUT", grade, batterSwung: true };
      }
      const nextBalls = balls + 1;
      return {
        callType: nextBalls >= 4 ? "BB" : "BALL",
        labelKey: nextBalls >= 4 ? "homerunDerby.walkCall" : "homerunDerby.ballCall",
        color: "#60a5fa",
        balls: nextBalls,
        strikes,
        paOutcome: nextBalls >= 4 ? "BB" : null,
        grade,
        batterSwung: false,
      };
    }
    // zone intent with PERFECT command
    if (r < 0.72 + stuffBonus * 0.5) {
      const nextStrikes = strikes + 1;
      return {
        callType: nextStrikes >= 3 ? "K" : "STRIKE",
        labelKey: nextStrikes >= 3 ? "homerunDerby.lookingK" : "homerunDerby.perfect",
        color: "#ffd166",
        balls,
        strikes: nextStrikes,
        paOutcome: nextStrikes >= 3 ? "K" : null,
        grade,
        batterSwung: nextStrikes >= 3 && Math.random() < 0.5,
      };
    }
    if (r < 0.90) {
      return { callType: "OUT", labelKey: "homerunDerby.perfect", color: "#4ade80", balls, strikes, paOutcome: "OUT", grade, batterSwung: true };
    }
    return { callType: "FOUL", labelKey: "homerunDerby.foul", color: "#fbbf24", balls, strikes: Math.min(2, strikes + 1), paOutcome: null, grade, batterSwung: true };
  }

  if (grade === "GOOD") {
    const r = Math.random();
    if (intent === "chase") {
      if (r < 0.42 + stuffBonus * 0.4) {
        const nextStrikes = strikes + 1;
        return {
          callType: nextStrikes >= 3 ? "K" : "STRIKE",
          labelKey: nextStrikes >= 3 ? "homerunDerby.swingingK" : "homerunDerby.good",
          color: "#4ade80",
          balls,
          strikes: nextStrikes,
          paOutcome: nextStrikes >= 3 ? "K" : null,
          grade,
          batterSwung: true,
        };
      }
      if (r < 0.58) {
        return { callType: "FOUL", labelKey: "homerunDerby.foul", color: "#fbbf24", balls, strikes: Math.min(2, strikes + 1), paOutcome: null, grade, batterSwung: true };
      }
      const nextBalls = balls + 1;
      return {
        callType: nextBalls >= 4 ? "BB" : "BALL",
        labelKey: nextBalls >= 4 ? "homerunDerby.walkCall" : "homerunDerby.ballCall",
        color: "#60a5fa",
        balls: nextBalls,
        strikes,
        paOutcome: nextBalls >= 4 ? "BB" : null,
        grade,
        batterSwung: false,
      };
    }
    if (r < 0.50) {
      const nextStrikes = strikes + 1;
      return {
        callType: nextStrikes >= 3 ? "K" : "STRIKE",
        labelKey: nextStrikes >= 3 ? "homerunDerby.swingingK" : "homerunDerby.good",
        color: "#4ade80",
        balls,
        strikes: nextStrikes,
        paOutcome: nextStrikes >= 3 ? "K" : null,
        grade,
        batterSwung: true,
      };
    }
    if (r < 0.72) {
      return { callType: "FOUL", labelKey: "homerunDerby.foul", color: "#fbbf24", balls, strikes: Math.min(2, strikes + 1), paOutcome: null, grade, batterSwung: true };
    }
    if (r < 0.90) {
      return { callType: "OUT", labelKey: "homerunDerby.good", color: "#4ade80", balls, strikes, paOutcome: "OUT", grade, batterSwung: true };
    }
    return { callType: "1B", labelKey: "event.1B", color: "#fb923c", balls, strikes, paOutcome: "1B", grade, batterSwung: true };
  }

  if (grade === "EARLY" || grade === "LATE") {
    const r = Math.random();
    if (r < 0.58) {
      const nextBalls = balls + 1;
      return {
        callType: nextBalls >= 4 ? "BB" : "BALL",
        labelKey: nextBalls >= 4 ? "homerunDerby.walkCall" : "homerunDerby.ballCall",
        color: "#60a5fa",
        balls: nextBalls,
        strikes,
        paOutcome: nextBalls >= 4 ? "BB" : null,
        grade,
        batterSwung: false,
      };
    }
    if (r < 0.78) {
      return { callType: "FOUL", labelKey: "homerunDerby.foul", color: "#fbbf24", balls, strikes: Math.min(2, strikes + 1), paOutcome: null, grade, batterSwung: true };
    }
    const hit = Math.random() < 0.72 ? "1B" : "2B";
    return { callType: hit, labelKey: "event." + hit, color: "#f87171", balls, strikes, paOutcome: hit, grade, batterSwung: true };
  }

  // MISS or timeout -> Ball or Meatball extra-base hit
  if (Math.random() < 0.56) {
    const nextBalls = balls + 1;
    return {
      callType: nextBalls >= 4 ? "BB" : "BALL",
      labelKey: nextBalls >= 4 ? "homerunDerby.walkCall" : "homerunDerby.ballCall",
      color: "#60a5fa",
      balls: nextBalls,
      strikes,
      paOutcome: nextBalls >= 4 ? "BB" : null,
      grade,
      batterSwung: false,
    };
  }
  const meat = Math.random() < 0.42 ? "HR" : "2B";
  return { callType: meat, labelKey: "event." + meat, color: "#f87171", balls, strikes, paOutcome: meat, grade, batterSwung: true };
}

export function createPOVScene(mode = "bat", options = {}) {
  const playerObj = options.player || state.player;
  const hand = playerObj?.hand ?? "right";
  const fgFlip = mode === "bat"
    ? (hand === "left" || hand === "mixed")
    : (hand === "left" || hand === "lefty_rb");
  const aiPitcherThrows = options.pitcherThrows || (Math.random() < 0.25 ? "L" : "R");
  const userPitcherThrows = (hand === "left" || hand === "lefty_rb" || hand === "L") ? "L" : "R";

  const rootWrap = document.createElement("div");
  rootWrap.className = "pov-scene-wrap";
  rootWrap.style.cssText = "width:100%; max-width:380px; margin:0 auto; display:flex; flex-direction:column; gap:6px;";

  const container = document.createElement("div");
  container.className = "pov-stage";
  container.dataset.povMode = mode;
  container.style.cssText = options.stageStyle || "position:relative; width:100%; max-width:380px; height:215px; margin:0 auto; border-radius:8px; overflow:hidden; border:2px solid rgba(245,185,66,0.45); background:linear-gradient(180deg,#142030 0%,#1a2a3d 70%,#0e1116 100%); box-shadow:0 6px 18px rgba(0,0,0,0.48); user-select:none; touch-action:manipulation;";

  const bsoBoard = createBsoBoardNode(options.showOuts !== false);
  container.appendChild(bsoBoard.el);

  const svg = svgEl("svg", { width: "100%", height: "100%", viewBox: `0 0 ${W} ${H}` });
  svg.style.cssText = "position:absolute; inset:0; display:block; z-index:1;";

  const bgGroup = svgEl("g", {});
  makeBackground(bgGroup);
  svg.appendChild(bgGroup);

  const swingRef = { bat: null, fg: null, flip: fgFlip, mode };

  let opponentGroup, backGroup;
  if (mode === "bat") {
    opponentGroup = pitcherFront();
    backGroup = batterBack(swingRef);
  } else {
    opponentGroup = batterFront();
    backGroup = pitcherBack();
  }
  svg.appendChild(opponentGroup);
  svg.appendChild(backGroup);

  const ball = ballEl();
  ball.setAttribute("cx", "160");
  ball.setAttribute("cy", mode === "bat" ? "112" : "58");
  ball.style.opacity = "0";
  svg.appendChild(ball);
  const pitchTrail = createPitchTrailLayer(svg, ball);

  let moundDirtEl = null;
  let moundPitcherImg = null;
  let moundPitcherBase = "translateX(-50%)";
  let windupFramesReady = false;
  let windupFrameSrcs = PITCHER_WINDUP_FRAMES;
  let bgImgLoaded = false;
  if (mode === "bat") {
    moundDirtEl = document.createElement("div");
    moundDirtEl.className = "pov-mound-dirt";
    moundDirtEl.style.cssText = "position:absolute; left:50%; top:63.5%; width:22%; height:7.5%; transform:translateX(-50%); border-radius:50%; background:radial-gradient(ellipse at 50% 42%,#c97e4a 0%,#b36637 68%,#7c4220 100%); border:1.5px solid #5c3016; box-shadow:0 2px 0 rgba(0,0,0,0.28); z-index:1; pointer-events:none; display:none;";
    const rubber = document.createElement("div");
    rubber.style.cssText = "width:28%; height:22%; background:#f8fafc; border:1px solid #475569; margin:16% auto 0; border-radius:1px;";
    moundDirtEl.appendChild(rubber);

    moundPitcherBase = `translateX(-50%)${aiPitcherThrows === "L" ? " scaleX(-1)" : ""}`;
    moundPitcherImg = document.createElement("img");
    moundPitcherImg.alt = "";
    moundPitcherImg.decoding = "async";
    moundPitcherImg.className = "pixel-canvas pov-mound-pitcher";
    moundPitcherImg.style.cssText = `position:absolute; left:50%; top:39%; height:26%; width:auto; transform:${moundPitcherBase}; transform-origin:50% 100%; z-index:1; will-change:transform; image-rendering:pixelated; pointer-events:none; display:none; filter:drop-shadow(0 2px 3px rgba(0,0,0,0.45));`;
    moundPitcherImg.addEventListener("load", () => {
      // The batting background already paints the mound; keep the CSS mound only as a no-image fallback.
      if (!bgImgLoaded) moundDirtEl.style.display = "block";
      moundPitcherImg.style.display = "block";
      opponentGroup.style.display = "none";
    });
    moundPitcherImg.addEventListener("error", () => {
      moundDirtEl.remove();
      moundPitcherImg.remove();
      opponentGroup.style.display = "";
    });
    moundPitcherImg.dataset.frame = "0";
    moundPitcherImg.src = PITCHER_WINDUP_FRAMES[0];
    // Preload the windup frames (recoloured to the opponent's uniform when known);
    // until all are ready, the pitcher stays on frame 0.
    loadPitcherWindupFrames(options.opponentColors).then((srcs) => {
      windupFrameSrcs = srcs;
      windupFramesReady = true;
      if (moundPitcherImg.dataset.frame === "0") moundPitcherImg.src = srcs[0];
    }, () => {});
  }

  const bgImg = createImage(mode === "bat" ? "povBgBat" : "povBgPitch", {
    style: "position:absolute; inset:0; z-index:0;",
    imgStyle: "width:100%; height:100%; object-fit:cover;",
    onload: () => {
      bgImgLoaded = true;
      if (moundDirtEl) moundDirtEl.style.display = "none";
      bgGroup.style.display = "none";
      if (mode !== "bat") opponentGroup.style.display = "none";
    },
  });
  const fgLeft = mode === "bat" ? (fgFlip ? "72%" : "28%") : "50%";
  const fgBottom = mode === "bat" ? "-4%" : "-5%";
  const fgHeight = mode === "bat" ? "45%" : "26%";
  const fgImg = createImage(mode === "bat" ? "povFgBat" : "povFgPitch", {
    style: `position:absolute; left:${fgLeft}; bottom:${fgBottom}; height:${fgHeight}; aspect-ratio:1/1; width:auto; z-index:2; will-change:transform; transform-origin:50% 100%; transform:${fgBaseTransform(swingRef)}; pointer-events:none;`,
    imgStyle: "height:100%; width:100%; object-fit:contain;",
    onload: () => { backGroup.style.display = "none"; swingRef.fg = fgImg; },
  });

  const overlaySvg = svgEl("svg", { width: "100%", height: "100%", viewBox: `0 0 ${W} ${H}` });
  overlaySvg.style.cssText = "position:absolute; inset:0; z-index:3; pointer-events:none;";
  const targetHost = svgEl("g", {});
  const labelHost = svgEl("g", {});
  overlaySvg.appendChild(strikeZone());
  overlaySvg.appendChild(targetHost);
  overlaySvg.appendChild(labelHost);

  const inlineDock = document.createElement("div");
  inlineDock.className = "pov-inline-controls";
  inlineDock.hidden = true;

  container.appendChild(bgImg);
  if (moundDirtEl) container.appendChild(moundDirtEl);
  if (moundPitcherImg) container.appendChild(moundPitcherImg);
  container.appendChild(svg);
  container.appendChild(fgImg);
  container.appendChild(overlaySvg);

  rootWrap.appendChild(container);
  rootWrap.appendChild(inlineDock);

  let destroyed = false;
  let activeController = null;
  let currentPitchChoice = "fastball";
  let currentIntent = "zone";
  let prevBgmBeforeFinal = null;

  // 장면 BGM 은 결승전 등 모달 승부에서만 opt-in (options.sceneBgm). 일반 재생·더비는 현재 BGM 유지.
  const sceneBgm = options.sceneBgm || null;
  const enterFinalBgm = () => {
    if (!sceneBgm) return;
    const cur = getCurrentBgmKey();
    if (cur && cur !== sceneBgm) { prevBgmBeforeFinal = cur; playBgm(sceneBgm); }
    else if (!cur && state.view === "weekly") { prevBgmBeforeFinal = "game"; playBgm(sceneBgm); }
  };
  const restorePrevBgm = () => {
    if (prevBgmBeforeFinal && getCurrentBgmKey() === sceneBgm) {
      const k = prevBgmBeforeFinal; prevBgmBeforeFinal = null; playBgm(k);
    }
  };

  const ratings = getPlayerRatings(playerObj);
  currentPitchChoice = ratings.pitches[0] || "fastball";

  const sceneApi = {
    el: rootWrap,
    stageEl: container,
    bsoBoard,
    setCount(info) {
      bsoBoard.update(info);
    },
    setPitchChoice(pKey) {
      if (PITCH_CATALOG[pKey]) currentPitchChoice = pKey;
    },
    setIntentChoice(intentKey) {
      currentIntent = intentKey === "chase" ? "chase" : "zone";
    },
    triggerPrimaryAction() {
      activeController?.onPrimary?.();
    },
    triggerTakeAction() {
      activeController?.onTake?.();
    },
    destroy() {
      destroyed = true;
      pitchTrail.clear();
      activeController?.cancel?.();
      activeController = null;
      restorePrevBgm();
    },
    playSinglePitchInteractive(pitchOpts = {}) {
      enterFinalBgm();
      return runSinglePitchInteractive({
        container, svg, fxHost: overlaySvg, targetHost, ball, pitchTrail, labelHost,
        swingRef, bsoBoard, inlineDock, mode, aiPitcherThrows, userPitcherThrows,
        player: pitchOpts.player || playerObj,
        balls: pitchOpts.balls ?? 0,
        strikes: pitchOpts.strikes ?? 0,
        outs: pitchOpts.outs ?? 0,
        pitchIndex: pitchOpts.pitchIndex ?? 0,
        pitcherEl: moundPitcherImg
          ? { img: moundPitcherImg, base: moundPitcherBase, get frames() { return windupFrameSrcs; }, framesReady: () => windupFramesReady }
          : null,
        showInlineControls: pitchOpts.showInlineControls ?? (options.showInlineControls === true),
        getPitchChoice: () => pitchOpts.pitchChoice || currentPitchChoice,
        setPitchChoice: (p) => { currentPitchChoice = p; },
        getIntentChoice: () => pitchOpts.intent || currentIntent,
        setIntentChoice: (i) => { currentIntent = i === "chase" ? "chase" : "zone"; },
        allowQuickSkip: Boolean(pitchOpts.allowQuickSkip),
        skipRequest: pitchOpts.skipRequest || null,
        onRegisterController: (ctrl) => { activeController = ctrl; },
        isDestroyed: () => destroyed || !container.isConnected,
      });
    },
    playPitch(event) {
      enterFinalBgm();
      return playPitchSequence({
        container, svg, fxHost: overlaySvg, targetHost, ball, pitchTrail, labelHost,
        swingRef, bsoBoard, inlineDock, event, mode, aiPitcherThrows, userPitcherThrows, sceneApi,
      }).finally(() => {
        setTimeout(() => { if (!container.isConnected) restorePrevBgm(); }, 260);
      });
    },
  };

  return sceneApi;
}

function fgBaseTransform(ref) {
  const base = `translateX(-50%)${ref.flip ? " scaleX(-1)" : ""}`;
  return ref.mode === "bat" ? `${base} rotate(-20deg)` : base;
}

function pickEndPoint(spec, origin = null) {
  const cx = ZONE.x + ZONE.w / 2;
  const cy = ZONE.y + ZONE.h / 2;
  const jitter = (n) => (Math.random() - 0.5) * n;

  let contact = origin ? { x: origin.x, y: origin.y } : { x: cx + jitter(30), y: cy + jitter(28) };
  let final = { ...contact, r: 5, opacity: 1 };

  switch (spec.ballEnd) {
    case "zone":
    case "STRIKE":
      break;
    case "wide":
      if (!origin) {
        contact = {
          x: cx + (Math.random() < 0.5 ? -1 : 1) * (40 + Math.random() * 18),
          y: cy + jitter(40),
        };
      }
      final = { ...contact, r: 5, opacity: 0.9 };
      break;
    case "forward":
      final = { x: cx + jitter(140), y: 25 + Math.random() * 25, r: 5, opacity: 0.4 };
      break;
    case "side-mid":
      final = { x: Math.random() < 0.5 ? -30 : W + 30, y: contact.y - 15, r: 5, opacity: 0.5 };
      break;
    case "deep":
      final = { x: cx + jitter(160), y: 5 + Math.random() * 15, r: 6, opacity: 0.3 };
      break;
    case "homerun":
      final = { x: cx + jitter(80), y: -55, r: 11, opacity: 0.15 };
      break;
    case "foul":
      final = { x: Math.random() < 0.5 ? -24 : W + 24, y: 72 + Math.random() * 48, r: 4, opacity: 0.35 };
      break;
    case "side-roll": {
      const left = Math.random() < 0.5;
      final = { x: left ? -10 : W + 10, y: contact.y + 18 + Math.random() * 22, r: 3, opacity: 0.35 };
      break;
    }
  }
  return { contact, final };
}

export function buildHitFlightProfile(hitType, origin = null, ratings = {}, forcedDistanceM = null, rng = Math.random) {
  const cx = ZONE.x + ZONE.w / 2, cy = ZONE.y + ZONE.h / 2;
  const contact = origin ? { x: origin.x, y: origin.y } : { x: cx + (rng() - 0.5) * 20, y: cy + (rng() - 0.5) * 18 };
  const power = Number(ratings?.power ?? 65);
  const isKo = getLocale() === "ko";

  if (hitType === "1B") {
    const distanceM = forcedDistanceM || estimateHitDistance("1B", power, rng);
    const s = rng();
    const tx = s < 0.34 ? 68 + rng() * 44 : s < 0.67 ? 136 + rng() * 48 : 208 + rng() * 44;
    const ty = 123 + rng() * 13;
    return {
      hitType: "1B", contact, landing: { x: tx, y: ty, r: 2.5, opacity: 0.92 },
      rollEnd: { x: clamp(tx + (tx - 160) * 0.14, 24, W - 24), y: ty - 5, r: 2.1, opacity: 0.55 },
      arcLift: 15 + rng() * 7, flightMs: 430, distanceM, trailColor: "#ffffff", accentColor: "#86efac",
      bannerText: isKo ? `1루타! · ${distanceM}m` : `1B SINGLE! · ${distanceM}m`,
      sfxKey: "bat_single", exitVeloKmh: 148 + Math.round(rng() * 14),
    };
  }
  if (hitType === "2B") {
    const distanceM = forcedDistanceM || estimateHitDistance("2B", power, rng);
    const leftGap = rng() < 0.5;
    const tx = leftGap ? (58 + rng() * 42) : (220 + rng() * 42);
    const ty = 107 + rng() * 9;
    return {
      hitType: "2B", contact, landing: { x: tx, y: ty, r: 2.2, opacity: 0.9 },
      rollEnd: { x: clamp(tx + (leftGap ? -12 : 12), 18, W - 18), y: ty - 4, r: 1.9, opacity: 0.5 },
      arcLift: 36 + rng() * 9, flightMs: 560, distanceM, trailColor: "#fde047", accentColor: "#fde047",
      bannerText: `2B DOUBLE! · ${distanceM}m`, sfxKey: "bat_double", exitVeloKmh: 160 + Math.round(rng() * 12),
    };
  }
  if (hitType === "3B") {
    const distanceM = forcedDistanceM || estimateHitDistance("3B", power, rng);
    const leftCorner = rng() < 0.5;
    const tx = leftCorner ? (20 + rng() * 28) : (272 + rng() * 28);
    const ty = 101 + rng() * 8;
    return {
      hitType: "3B", contact, landing: { x: tx, y: ty, r: 2.0, opacity: 0.88 },
      rollEnd: { x: clamp(tx + (leftCorner ? 14 : -14), 16, W - 16), y: ty + 4, r: 1.8, opacity: 0.48 },
      arcLift: 48 + rng() * 10, flightMs: 620, distanceM, trailColor: "#fb923c", accentColor: "#38bdf8",
      bannerText: `3B TRIPLE! · ${distanceM}m`, sfxKey: "bat_triple", exitVeloKmh: 168 + Math.round(rng() * 12),
    };
  }
  const distanceM = forcedDistanceM || estimateHitDistance("HR", power, rng);
  const pNorm = clamp((distanceM - 115) / 30, 0, 1);
  const d = rng();
  const tx = d < 0.36 ? 40 + rng() * 66 : d < 0.68 ? 126 + rng() * 68 : 214 + rng() * 66;
  const ty = 22 - pNorm * 38 + (rng() * 8 - 4);
  return {
    hitType: "HR", contact, landing: { x: tx, y: ty, r: 1.5, opacity: 0.18 }, rollEnd: null,
    arcLift: 88 + pNorm * 28, flightMs: 780, distanceM, trailColor: "#ffd166", accentColor: "#ffd166",
    bannerText: `HOME RUN! ${distanceM}m`, sfxKey: "bat_homerun", exitVeloKmh: 174 + Math.round(pNorm * 16),
  };
}

function playNonHitOutcomeSfx(callType, didSwing = false, velocityKmh = 148, pitchType = "fastball") {
  if (callType === "FOUL") { sfx("foul_tick"); return; }
  if (callType === "OUT" || callType === "E" || callType === "DP" || callType === "SF") { sfx("out"); return; }
  if (callType === "K") {
    sfx(didSwing ? "swing_miss" : "mitt_pop", { velocityKmh, pitchType });
    setTimeout(() => sfx("strikeoutSiren"), 80);
    return;
  }
  if (callType === "STRIKE") { sfx(didSwing ? "swing_miss" : "mitt_pop", { velocityKmh, pitchType }); return; }
  if (callType === "BALL" || callType === "BB") {
    sfx("mitt_pop", { velocityKmh, pitchType });
    if (callType === "BB") setTimeout(() => sfx("good"), 90);
  }
}

function pulseStageClass(container, cls, ms = 440) {
  if (!container) return;
  container.classList.remove(cls);
  void container.offsetWidth;
  container.classList.add(cls);
  setTimeout(() => { if (container.isConnected) container.classList.remove(cls); }, ms);
}

function spawnImpactBurst(fxHost, x, y, color = "#ffffff", maxR = 26, withSpeedLines = false) {
  const layer = svgEl("g", { "pointer-events": "none" });
  const ring = svgEl("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: "4", fill: "none", stroke: color, "stroke-width": "2.4", opacity: "0.95" });
  layer.appendChild(ring);
  const lines = [];
  if (withSpeedLines) {
    for (let i = 0; i < 14; i++) {
      const ang = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.16;
      const ln = svgEl("line", { x1: x, y1: y, x2: x, y2: y, stroke: i % 2 === 0 ? "#fb923c" : "#38bdf8", "stroke-width": "2.0", "stroke-linecap": "round" });
      layer.appendChild(ln);
      lines.push({ ln, ang, r0: 14 + Math.random() * 10, r1: 75 + Math.random() * 65 });
    }
  }
  fxHost.appendChild(layer);
  const dur = Math.max(90, 320 * speedMult());
  let elapsed = 0, lastNow = performance.now();
  function frame(now) {
    if (!layer.isConnected) return;
    const dt = document.hidden ? 0 : Math.min(Math.max(now - lastNow, 0), 50);
    lastNow = now; elapsed += dt;
    const p = Math.min(1, elapsed / dur);
    ring.setAttribute("r", (4 + (maxR - 4) * p).toFixed(1));
    ring.setAttribute("opacity", (0.95 * (1 - p)).toFixed(2));
    for (const it of lines) {
      const a = it.r0 + p * 38, b = it.r0 + p * it.r1;
      it.ln.setAttribute("x1", (x + Math.cos(it.ang) * a).toFixed(1));
      it.ln.setAttribute("y1", (y + Math.sin(it.ang) * a).toFixed(1));
      it.ln.setAttribute("x2", (x + Math.cos(it.ang) * b).toFixed(1));
      it.ln.setAttribute("y2", (y + Math.sin(it.ang) * b).toFixed(1));
      it.ln.setAttribute("opacity", (0.92 * (1 - p)).toFixed(2));
    }
    if (p < 1) requestAnimationFrame(frame); else layer.remove();
  }
  requestAnimationFrame(frame);
}

async function playHitBallPresentation({ container, svg, fxHost, ball, labelHost, hitType, origin, ratings, forcedDistanceM = null }) {
  const prof = buildHitFlightProfile(hitType, origin, ratings, forcedDistanceM);
  const host = fxHost ?? svg;
  sfx(prof.sfxKey, { exitVeloKmh: prof.exitVeloKmh, distanceM: prof.distanceM });
  showLabel(labelHost, prof.bannerText, prof.accentColor, hitType);

  if (hitType === "1B") spawnImpactBurst(host, prof.contact.x, prof.contact.y, "#ffffff", 26, false);
  else if (hitType === "2B") { spawnImpactBurst(host, prof.contact.x, prof.contact.y, "#fde047", 32, false); pulseStageClass(container, "pov-shake-xbh", 240); }
  else if (hitType === "3B") { spawnImpactBurst(host, prof.contact.x, prof.contact.y, "#38bdf8", 36, true); pulseStageClass(container, "pov-shake-xbh", 280); }
  else if (hitType === "HR") {
    if (container) {
      const fl = document.createElement("div"); fl.className = "pov-hr-flash"; container.appendChild(fl);
      setTimeout(() => fl.remove(), 420);
    }
    spawnImpactBurst(host, prof.contact.x, prof.contact.y, "#ffd166", 46, false);
    pulseStageClass(container, "pov-shake-hr", 460);
  }

  const trace = svgEl("g", { "pointer-events": "none" });
  const arc = svgEl("path", { d: "", fill: "none", stroke: prof.trailColor, "stroke-width": hitType === "HR" ? "3.0" : "2.3", "stroke-linecap": "round", opacity: "0.84" });
  trace.appendChild(arc);
  const secArc = hitType === "3B" ? svgEl("path", { d: "", fill: "none", stroke: "#38bdf8", "stroke-width": "1.6", "stroke-linecap": "round", opacity: "0.78" }) : null;
  if (secArc) trace.appendChild(secArc);
  host.appendChild(trace);

  const dur = Math.max(24, prof.flightMs * speedMult());
  const pts = [], sparks = [];
  await new Promise((resolve) => {
    let elapsed = 0, lastNow = performance.now(), spTick = 0;
    function frame(now) {
      if (!ball.isConnected) { resolve(); return; }
      const dt = document.hidden ? 0 : Math.min(Math.max(now - lastNow, 0), 50);
      lastNow = now; elapsed += dt;
      const p = Math.min(1, elapsed / dur);
      const ep = 1 - Math.pow(1 - p, hitType === "1B" ? 1.25 : 1.45);
      const bx = prof.contact.x + (prof.landing.x - prof.contact.x) * ep;
      const by = prof.contact.y + (prof.landing.y - prof.contact.y) * ep - prof.arcLift * Math.sin(Math.PI * Math.pow(p, hitType === "HR" ? 0.86 : 0.95));
      const br = 6.4 + (prof.landing.r - 6.4) * ep;
      ball.style.opacity = (1 - (1 - prof.landing.opacity) * p).toFixed(2);
      ball.setAttribute("cx", bx.toFixed(1)); ball.setAttribute("cy", by.toFixed(1)); ball.setAttribute("r", br.toFixed(1));
      pts.push([bx, by]);
      const tail = pts.slice(-14);
      arc.setAttribute("d", tail.map((c, i) => `${i ? "L" : "M"}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(" "));
      if (secArc) secArc.setAttribute("d", tail.map((c, i) => `${i ? "L" : "M"}${(c[0] + 2.2).toFixed(1)},${(c[1] + 2.2).toFixed(1)}`).join(" "));
      spTick += dt;
      if ((hitType === "2B" || hitType === "HR") && spTick >= 28 && p < 0.94) {
        spTick = 0;
        const sp = svgEl("circle", { cx: (bx + (Math.random() - 0.5) * 5).toFixed(1), cy: (by + (Math.random() - 0.5) * 5).toFixed(1), r: hitType === "HR" ? "2.4" : "1.9", fill: Math.random() < 0.5 ? "#fde047" : "#fb923c", opacity: "0.9" });
        trace.appendChild(sp); sparks.push({ el: sp, life: 0 });
      }
      for (const s of sparks) { s.life += dt / 240; s.el.setAttribute("opacity", Math.max(0, 0.9 * (1 - s.life)).toFixed(2)); }
      if (p < 1) requestAnimationFrame(frame); else resolve();
    }
    requestAnimationFrame(frame);
  });

  trace.remove();
  if (hitType === "HR") { spawnFireworks(host); await waitMs(800); }
  else {
    if (prof.rollEnd) { spawnImpactBurst(host, prof.landing.x, prof.landing.y, prof.trailColor, 12, false); await animateBall(ball, prof.landing, prof.rollEnd, 150); }
    await waitMs(300);
  }
}

function animatePitchFlightWithTrail(ball, pitchTrail, pitchType, start, target, pitcherThrows, durationMs) {
  const dur = Math.max(24, durationMs * speedMult());
  const spec = PITCH_CATALOG[pitchType] || PITCH_CATALOG.fastball;
  pitchTrail.clear();
  ball.style.opacity = "1";
  return new Promise((resolve) => {
    let elapsed = 0, lastNow = performance.now();
    function frame(now) {
      if (!ball.isConnected) { pitchTrail.clear(); resolve(); return; }
      const dt = document.hidden ? 0 : Math.min(Math.max(now - lastNow, 0), 50);
      lastNow = now; elapsed += dt;
      const p = Math.min(1, elapsed / dur);
      const pt = computePitchTrajectoryPoint(pitchType, p, start, target, pitcherThrows);
      ball.setAttribute("cx", pt.x.toFixed(1)); ball.setAttribute("cy", pt.y.toFixed(1)); ball.setAttribute("r", pt.r.toFixed(1));
      pitchTrail.push(pt.x, pt.y, pt.r, spec.trailColor);
      if (p < 1) requestAnimationFrame(frame); else resolve();
    }
    requestAnimationFrame(frame);
  });
}

let interactiveActiveCount = 0;

function updateEventResult(event, finalResult) {
  if (!event) return;
  event.type = finalResult;
  if (finalResult === "HR") {
    event.runsScored = Math.max(1, event.runsScored ?? 0);
    event.rbi = Math.max(1, event.rbi ?? 0);
  } else if (finalResult === "1B" || finalResult === "2B" || finalResult === "3B" || finalResult === "BB") {
    event.runsScored = event.runsScored ?? 0;
    event.rbi = event.rbi ?? 0;
  } else {
    event.runsScored = 0;
    event.rbi = 0;
  }
}

function renderInlinePitchControls({
  inlineDock,
  mode,
  ratings,
  getPitchChoice,
  setPitchChoice,
  getIntentChoice,
  setIntentChoice,
  onPrimary,
  onTake,
  allowQuickSkip,
  onQuickSkip,
}) {
  inlineDock.innerHTML = "";
  inlineDock.hidden = false;

  if (mode === "pit") {
    const pickRow = document.createElement("div");
    pickRow.className = "pov-inline-pills";
    for (const pk of ratings.pitches.slice(0, 5)) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pov-mini-pill" + (getPitchChoice() === pk ? " active" : "");
      b.textContent = t("pitch." + pk);
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        setPitchChoice(pk);
        for (const c of pickRow.children) c.classList.toggle("active", c === b);
      });
      pickRow.appendChild(b);
    }
    const intentBtn = document.createElement("button");
    intentBtn.type = "button";
    intentBtn.className = "pov-mini-pill intent";
    const syncIntentText = () => {
      const it = getIntentChoice();
      intentBtn.textContent = it === "chase" ? t("homerunDerby.intentChase") : t("homerunDerby.intentZone");
      intentBtn.classList.toggle("chase", it === "chase");
    };
    syncIntentText();
    intentBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      setIntentChoice(getIntentChoice() === "zone" ? "chase" : "zone");
      syncIntentText();
    });
    pickRow.appendChild(intentBtn);
    inlineDock.appendChild(pickRow);
  }

  const actRow = document.createElement("div");
  actRow.className = "pov-inline-actions";

  const prim = document.createElement("button");
  prim.type = "button";
  prim.className = "pov-act-btn primary";
  prim.dataset.povPrimary = "1";
  prim.textContent = mode === "bat" ? t("homerunDerby.swingBtn") : t("homerunDerby.pitchBtn");
  prim.addEventListener("click", (e) => {
    e.stopPropagation();
    onPrimary();
  });
  actRow.appendChild(prim);

  if (mode === "bat") {
    const takeBtn = document.createElement("button");
    takeBtn.type = "button";
    takeBtn.className = "pov-act-btn";
    takeBtn.dataset.povTake = "1";
    takeBtn.textContent = t("homerunDerby.takeBtn");
    takeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      onTake();
    });
    actRow.appendChild(takeBtn);
  }

  if (allowQuickSkip) {
    const skipBtn = document.createElement("button");
    skipBtn.type = "button";
    skipBtn.className = "pov-act-btn muted";
    skipBtn.textContent = t("weekly.btnSkipLive");
    skipBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      onQuickSkip?.();
    });
    actRow.appendChild(skipBtn);
  }

  inlineDock.appendChild(actRow);
}

// Mound pitcher windup: the single action sprite is posed per frame so the batter
// can read the release point. Poses: lift (lean back, rise), stride (toward the
// plate, grow), release (snap forward). Quick pitches from the stretch skip the lift.
const RELEASE_HOLD_MS = 60;
const FOLLOW_THROUGH_MS = 280;
const POSE_SET = { f: 0, y: 0, rot: 0, s: 1, sx: 1, sy: 1 };
// f = drawn frame (0 set, 1 leg kick, 2 stride, 3 release, 4 follow-through);
// frames switch at the key's progress, transforms ease between keys.
const WINDUP_FULL = [
  [0, POSE_SET],
  [0.14, { f: 1, y: 0, rot: 0, s: 1, sx: 1.02, sy: 0.98 }],
  [0.5, { f: 1, y: -4, rot: -3, s: 1, sx: 0.98, sy: 1.02 }],
  [0.56, { f: 2, y: -2, rot: -2, s: 1.01, sx: 1, sy: 1 }],
  [0.86, { f: 2, y: 1, rot: 1, s: 1.05, sx: 1.02, sy: 0.98 }],
  [0.88, { f: 3, y: 1, rot: 2, s: 1.06, sx: 1.02, sy: 0.98 }],
  [1, { f: 3, y: 2, rot: 4, s: 1.09, sx: 1.03, sy: 0.97 }],
];
const WINDUP_QUICK = [
  [0, POSE_SET],
  [0.22, { f: 2, y: -1, rot: -2, s: 1, sx: 0.99, sy: 1.01 }],
  [0.78, { f: 2, y: 1, rot: 1, s: 1.05, sx: 1.02, sy: 0.98 }],
  [0.8, { f: 3, y: 1, rot: 2, s: 1.06, sx: 1.02, sy: 0.98 }],
  [1, { f: 3, y: 2, rot: 4, s: 1.09, sx: 1.03, sy: 0.97 }],
];
export const PITCHER_WINDUP_FRAMES = [0, 1, 2, 3, 4].map((i) => `assets/img/sprites/pitcher_windup_${i}.webp?v=1`);
const PITCHER_WINDUP_MASKS = [0, 1, 2, 3, 4].map((i) => `assets/img/sprites/pitcher_windup_${i}_mask.webp?v=1`);
const recolouredFrameCache = new Map();

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function decodeImage(src) {
  const im = new Image();
  im.src = src;
  return im.decode().then(() => im);
}

// Mask channels: R = jersey/cap shade (x primary), G = trim shade (x secondary).
// Shades keep the pinstripes and folds as darker tones of the team colour.
function recolourFrame(base, mask, primary, secondary) {
  const w = base.naturalWidth, h = base.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(mask, 0, 0, w, h);
  const m = ctx.getImageData(0, 0, w, h).data;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(base, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (m[i + 3] === 0) continue;
    const body = m[i], trim = m[i + 1];
    const [c, shade] = body > 0 ? [primary, body] : trim > 0 ? [secondary, trim] : [null, 0];
    if (!c) continue;
    d[i] = (c[0] * shade) / 255;
    d[i + 1] = (c[1] * shade) / 255;
    d[i + 2] = (c[2] * shade) / 255;
  }
  ctx.putImageData(img, 0, 0);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : canvas.toDataURL()), "image/png"));
}

export function loadPitcherWindupFrames(colors = null) {
  const primary = hexToRgb(colors?.primary);
  const secondary = hexToRgb(colors?.secondary) || [15, 23, 42];
  if (!primary || typeof document === "undefined") {
    return Promise.all(PITCHER_WINDUP_FRAMES.map(decodeImage)).then(() => PITCHER_WINDUP_FRAMES);
  }
  const key = `${colors.primary}|${colors.secondary || ""}`;
  if (!recolouredFrameCache.has(key)) {
    const job = Promise.all([
      Promise.all(PITCHER_WINDUP_FRAMES.map(decodeImage)),
      Promise.all(PITCHER_WINDUP_MASKS.map(decodeImage)),
    ]).then(([bases, masks]) => Promise.all(bases.map((b, i) => recolourFrame(b, masks[i], primary, secondary))))
      .catch(() => {
        recolouredFrameCache.delete(key);
        return Promise.all(PITCHER_WINDUP_FRAMES.map(decodeImage)).then(() => PITCHER_WINDUP_FRAMES);
      });
    recolouredFrameCache.set(key, job);
  }
  return recolouredFrameCache.get(key);
}

function prefersReducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function lerpPose(a, b, t) {
  const e = t * t * (3 - 2 * t);
  const out = {};
  for (const k of Object.keys(a)) out[k] = a[k] + (b[k] - a[k]) * e;
  out.f = b.f;
  return out;
}

function windupPose(progress, quick) {
  const keys = quick ? WINDUP_QUICK : WINDUP_FULL;
  const p = Math.min(Math.max(progress, 0), 1);
  for (let i = 1; i < keys.length; i++) {
    if (p <= keys[i][0]) {
      const [p0, a] = keys[i - 1];
      const [p1, b] = keys[i];
      return { ...lerpPose(a, b, (p - p0) / (p1 - p0)), f: p >= p1 ? b.f : a.f };
    }
  }
  return keys[keys.length - 1][1];
}

function followThroughPose(progress) {
  const release = WINDUP_FULL[WINDUP_FULL.length - 1][1];
  const p = Math.min(Math.max(progress, 0), 1);
  const f = progress <= 0 ? 3 : p < 0.85 ? 4 : 0;
  return { ...lerpPose(release, POSE_SET, p), f };
}

function pitcherPoseTransform(base, pose) {
  if (!pose) return base;
  return `${base} translateY(${pose.y.toFixed(2)}%) rotate(${pose.rot.toFixed(2)}deg) scale(${(pose.s * pose.sx).toFixed(3)}, ${(pose.s * pose.sy).toFixed(3)})`;
}

function runSinglePitchInteractive({
  container,
  svg,
  fxHost,
  targetHost,
  ball,
  pitchTrail,
  labelHost,
  swingRef,
  bsoBoard,
  inlineDock,
  mode,
  aiPitcherThrows = "R",
  userPitcherThrows = "R",
  player,
  balls,
  strikes,
  outs,
  pitchIndex = 0,
  pitcherEl = null,
  showInlineControls,
  getPitchChoice,
  setPitchChoice,
  getIntentChoice,
  setIntentChoice,
  allowQuickSkip,
  skipRequest = null,
  onRegisterController,
  isDestroyed,
}) {
  const ratings = getPlayerRatings(player);
  // Batting: the ball leaves the pitcher's throwing hand (catcher view, so a
  // right-hander's hand is on the viewer's left), not the centre of the chest.
  const start = mode === "bat"
    ? { x: aiPitcherThrows === "L" ? 166 : 154, y: 108, r: 3.2 }
    : { x: 160, y: 58, r: 3.2 };

  return new Promise((resolve) => {
    let resolved = false;
    let rafId = null;
    let pitchTriggered = false;
    let skipped = false;
    interactiveActiveCount++;

    const batSample = mode === "bat" ? pickPitchSample(balls, strikes, ratings, aiPitcherThrows) : null;
    const pitSpot = mode === "pit" ? pickPitcherTargetSpot(getIntentChoice()) : null;
    const pitKey = mode === "pit" ? (getPitchChoice() || "fastball") : batSample.pitchType;
    const pitSpec = PITCH_CATALOG[pitKey] || PITCH_CATALOG.fastball;

    const tx = mode === "bat" ? batSample.tx : pitSpot.x;
    const ty = mode === "bat" ? batSample.ty : pitSpot.y;
    const duration = mode === "bat"
      ? batSample.duration
      : calcMinigameDurationMs("pitch", ratings?.control ?? 40, 1080);
    const kmh = mode === "bat"
      ? batSample.kmh
      : Math.round(pitSpec.speedBase + (ratings.stuff - 55) * 0.14);

    bsoBoard.update({
      balls,
      strikes,
      outs,
      pitchText: `${t("pitch." + pitKey)} ${kmh}km`,
      pillColor: pitSpec.trailColor,
    });

    while (targetHost.firstChild) targetHost.removeChild(targetHost.firstChild);
    hideLabel(labelHost);
    pitchTrail.clear();

    const reticle = buildTimingReticle(targetHost, tx, ty);
    reticle.setProgress(0);

    const windupMs = mode === "bat" ? (pitchIndex === 0 ? 720 : 420) : 0;
    let windupElapsed = 0;
    let pitchReleased = mode !== "bat";
    const quickPitch = pitchIndex !== 0;
    const animPitcher = mode === "bat" && pitcherEl?.img && !prefersReducedMotion();
    const setPitcherPose = (pose) => {
      if (!animPitcher) return;
      const img = pitcherEl.img;
      img.style.transform = pitcherPoseTransform(pitcherEl.base, pose);
      const frame = pitcherEl.framesReady?.() ? (pose?.f ?? 0) : 0;
      if (pitcherEl.frames && img.dataset.frame !== String(frame)) {
        img.dataset.frame = String(frame);
        img.src = pitcherEl.frames[frame];
      }
    };
    const duelArena = mode === "bat" ? container.closest("#minigame-arena") : null;
    const duelLog = duelArena?.querySelector("#minigame-last-call");
    const waitingText = getLocale() === "ko" ? "투구 대기 중…" : "Ready for pitch…";
    const batActions = [];
    const setBatActionsReady = (ready) => {
      for (const button of batActions) button.disabled = !ready;
    };

    ball.style.opacity = "0";
    ball.setAttribute("cx", start.x.toFixed(1));
    ball.setAttribute("cy", start.y.toFixed(1));
    ball.setAttribute("r", start.r.toFixed(1));
    if (mode === "bat" && !animPitcher) {
      showLabel(labelHost, waitingText, "#38bdf8");
    }

    let elapsedMs = 0;
    let lastNow = performance.now();

    const finishResolve = (res) => {
      if (resolved) return;
      resolved = true;
      cleanup();
      resolve(res);
    };

    const cleanup = () => {
      interactiveActiveCount = Math.max(0, interactiveActiveCount - 1);
      setPitcherPose(null);
      pitchTrail.clear();
      if (rafId != null) cancelAnimationFrame(rafId);
      rafId = null;
      container.removeEventListener("click", onContainerClick);
      document.removeEventListener("keydown", onKeyDown);
      onRegisterController(null);
      reticle.remove();
      setBatActionsReady(false);
      inlineDock.hidden = true;
    };

    const triggerBatAction = (action) => {
      if (!pitchReleased || pitchTriggered || resolved) return;
      pitchTriggered = true;
      setBatActionsReady(false);
      const p = elapsedMs / duration;
      const grade = action === "take" ? "TAKE" : evaluateShrinkingTiming(p, ratings.contact);
      const outcome = resolveBatPitch({
        action,
        grade,
        isStrike: batSample.isStrike,
        strikes,
        balls,
        ratings,
      });

      reticle.remove();
      pitchTrail.clear();
      bsoBoard.update({ balls: outcome.balls, strikes: outcome.strikes, outs });

      if (action === "swing") {
        swingBat(swingRef);
      }

      const curX = parseFloat(ball.getAttribute("cx")) || tx;
      const curY = parseFloat(ball.getAttribute("cy")) || ty;
      const curR = parseFloat(ball.getAttribute("r")) || 6.5;

      if (action === "swing" && outcome.grade) showGradeChip(fxHost ?? svg, outcome.grade, container);
      if (outcome.hitType) {
        playHitBallPresentation({
          container, svg, fxHost: fxHost ?? svg, ball, labelHost,
          hitType: outcome.hitType, origin: { x: curX, y: curY }, ratings, forcedDistanceM: outcome.distanceM,
        }).then(() => {
          ball.style.opacity = "0";
          hideLabel(labelHost);
          finishResolve({ ...outcome, pitchAction: action, pitchType: pitKey, kmh, isStrikePitch: batSample.isStrike, skipped: false });
        });
        return;
      }

      const showCount = action === "take" && (outcome.callType === "STRIKE" || outcome.callType === "BALL");
      const bannerText = showCount
        ? `${t(outcome.labelKey)} (${outcome.balls}B-${outcome.strikes}S)`
        : t(outcome.labelKey);
      showLabel(labelHost, bannerText, outcome.color);
      playNonHitOutcomeSfx(outcome.callType, action === "swing", kmh, pitKey);

      const spec = PLAYBOOK[outcome.callType] ?? PLAYBOOK.OUT;
      const { final } = pickEndPoint(spec, { x: curX, y: curY });
      const flyDur = (outcome.callType === "BALL" || outcome.callType === "BB" || outcome.callType === "STRIKE" || outcome.callType === "K") ? 200 : 480;

      animateBall(ball, { x: curX, y: curY, r: curR }, final, flyDur)
        .then(() => new Promise((r) => setTimeout(r, 460)))
        .then(() => {
          ball.style.opacity = "0";
          hideLabel(labelHost);
          finishResolve({ ...outcome, pitchAction: action, pitchType: pitKey, kmh, isStrikePitch: batSample.isStrike, skipped: false });
        });
    };

    const triggerPitRelease = () => {
      if (pitchTriggered || resolved) return;
      pitchTriggered = true;
      const liveIntent = getIntentChoice();
      const livePit = getPitchChoice() || pitKey;
      const liveSpot = liveIntent === "chase" && !pitSpot.isChase
        ? pickPitcherTargetSpot("chase")
        : { x: tx, y: ty, isChase: liveIntent === "chase" };

      const p = (elapsedMs / duration) % TAIL_MAX_P;
      const powerMult = calcPitchPowerMult(p);
      const effectiveKmh = Math.round(kmh * (0.94 + (powerMult - 0.8) * 0.25));
      const effectiveRatings = {
        ...ratings,
        stuff: Math.round(Number(ratings?.stuff ?? 55) * powerMult),
      };
      const grade = evaluateShrinkingTiming(p, ratings.control);
      showGradeChip(svg, grade);
      const outcome = resolvePitcherPitch({
        grade,
        intent: liveIntent,
        strikes,
        balls,
        ratings: effectiveRatings,
      });

      reticle.remove();
      bsoBoard.update({
        balls: outcome.balls,
        strikes: outcome.strikes,
        outs,
        pitchText: `${t("pitch." + livePit)} ${effectiveKmh}km (${Math.round(powerMult * 100)}%)`,
      });

      sfx("pitch", { pitchType: livePit });
      if (swingRef.fg) throwPush(swingRef);

      animatePitchFlightWithTrail(ball, pitchTrail, livePit, start, { x: liveSpot.x, y: liveSpot.y }, userPitcherThrows, 360)
        .then(() => {
          pitchTrail.clear();
          const isHit = outcome.callType === "1B" || outcome.callType === "2B" || outcome.callType === "3B" || outcome.callType === "HR";
          if (isHit) {
            return playHitBallPresentation({
              container, svg, fxHost: fxHost ?? svg, ball, labelHost,
              hitType: outcome.callType, origin: { x: liveSpot.x, y: liveSpot.y }, ratings: { power: 75 },
            });
          }
          showLabel(labelHost, t(outcome.labelKey), outcome.color);
          playNonHitOutcomeSfx(outcome.callType, Boolean(outcome.batterSwung), kmh, livePit);
          if (outcome.callType === "BALL" || outcome.callType === "BB" || outcome.callType === "STRIKE" || outcome.callType === "K") {
            return new Promise((r) => setTimeout(r, 280));
          }
          const spec = PLAYBOOK[outcome.callType] ?? PLAYBOOK.OUT;
          const { final } = pickEndPoint(spec, { x: liveSpot.x, y: liveSpot.y });
          return animateBall(ball, { x: liveSpot.x, y: liveSpot.y, r: 6.5 }, final, 480)
            .then(() => new Promise((r) => setTimeout(r, 260)));
        })
        .then(() => {
          ball.style.opacity = "0";
          hideLabel(labelHost);
          finishResolve({
            ...outcome,
            pitchType: livePit,
            kmh,
            intent: liveIntent,
            skipped: false,
          });
        });
    };

    const onPrimary = () => {
      if (mode === "bat") triggerBatAction("swing");
      else triggerPitRelease();
    };
    const onTake = () => {
      if (mode === "bat") triggerBatAction("take");
    };
    const onQuickSkip = () => {
      if (pitchTriggered || resolved) {
        // Tapped while this pitch is resolving: honour it once the pitch ends.
        if (skipRequest) skipRequest.requested = true;
        return;
      }
      skipped = true;
      pitchTriggered = true;
      finishResolve({
        callType: "SKIP",
        labelKey: "homerunDerby.good",
        color: "#cbd5e1",
        balls,
        strikes,
        paOutcome: null,
        grade: "SKIP",
        skipped: true,
      });
    };

    onRegisterController({
      onPrimary,
      onTake,
      cancel: () => {
        if (!resolved) {
          finishResolve({
            callType: "CANCEL",
            balls,
            strikes,
            paOutcome: null,
            grade: "CANCEL",
            cancelled: true,
            skipped: false,
          });
        }
      },
    });

    const onContainerClick = (e) => {
      if (e.target?.closest?.("button")) return;
      onPrimary();
    };
    const onKeyDown = (e) => {
      if (isDestroyed() || resolved || pitchTriggered) return;
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        onPrimary();
      } else if (mode === "bat" && (e.code === "KeyT" || e.code === "ShiftLeft")) {
        e.preventDefault();
        onTake();
      }
    };

    container.addEventListener("click", onContainerClick);
    document.addEventListener("keydown", onKeyDown);

    if (showInlineControls) {
      renderInlinePitchControls({
        inlineDock,
        mode,
        ratings,
        getPitchChoice,
        setPitchChoice,
        getIntentChoice,
        setIntentChoice,
        onPrimary,
        onTake,
        allowQuickSkip,
        onQuickSkip,
      });
    } else {
      inlineDock.hidden = true;
    }
    if (mode === "bat") {
      batActions.push(...inlineDock.querySelectorAll("[data-pov-primary], [data-pov-take]"));
      if (duelArena) batActions.push(...duelArena.querySelectorAll("#minigame-action-btn, #minigame-take-btn"));
      for (const button of batActions) button.classList.add("pov-bat-action");
      setBatActionsReady(false);
    }

    const frame = (now) => {
      if (resolved || pitchTriggered || skipped) return;
      if (isDestroyed()) {
        finishResolve({ callType: "CANCEL", balls, strikes, paOutcome: null, cancelled: true });
        return;
      }
      const dt = document.hidden ? 0 : Math.min(Math.max(now - lastNow, 0), 50);
      lastNow = now;
      if (!pitchReleased) {
        windupElapsed += dt;
        setPitcherPose(windupPose(windupElapsed / windupMs, quickPitch));
        if (windupElapsed >= windupMs) {
          pitchReleased = true;
          setBatActionsReady(true);
          if (duelLog?.textContent === waitingText) {
            duelLog.textContent = getLocale() === "ko" ? "투구 시작!" : "Pitch in flight!";
          }
          hideLabel(labelHost);
          ball.style.opacity = "1";
          sfx("pitch", { pitchType: pitKey });
        } else {
          rafId = requestAnimationFrame(frame);
          return;
        }
      }
      elapsedMs += dt;
      if (animPitcher && elapsedMs <= RELEASE_HOLD_MS + FOLLOW_THROUGH_MS + 50) {
        setPitcherPose(followThroughPose((elapsedMs - RELEASE_HOLD_MS) / FOLLOW_THROUGH_MS));
      }
      const rawP = elapsedMs / duration;
      const p = mode === "pit" ? (rawP % TAIL_MAX_P) : rawP;

      reticle.setProgress(p);

      if (mode === "bat") {
        const pt = computePitchTrajectoryPoint(pitKey, p, start, { x: tx, y: ty }, batSample.pitcherThrows);
        ball.setAttribute("cx", pt.x.toFixed(1));
        ball.setAttribute("cy", pt.y.toFixed(1));
        ball.setAttribute("r", pt.r.toFixed(1));
        pitchTrail.push(pt.x, pt.y, pt.r, pitSpec.trailColor);
      }

      if (mode === "bat" && rawP >= TAIL_MAX_P) {
        triggerBatAction("take");
        return;
      }
      rafId = requestAnimationFrame(frame);
    };
    rafId = requestAnimationFrame(frame);
  });
}

// Run a complete 3-Strike / 4-Ball Plate Appearance inside an existing POV scene (or newly created container).
export async function runInteractiveAtBat({
  scene = null,
  container = null,
  mode = "bat",
  player = null,
  initialBalls = 0,
  initialStrikes = 0,
  outs = 0,
  showOuts = true,
  showInlineControls = true,
  allowQuickSkip = true,
  autoFallbackResult = "OUT",
  onPitchComplete = null,
} = {}) {
  const localScene = scene || createPOVScene(mode, { player, showOuts, showInlineControls });
  if (!scene && container) {
    container.appendChild(localScene.el);
  }

  let balls = initialBalls;
  let strikes = initialStrikes;
  let pitchesThrown = 0;
  let lastGrade = "GOOD";
  const pitchLog = [];

  const skipRequest = { requested: false };
  localScene.setCount({ balls, strikes, outs });
  interactiveActiveCount++;

  try {
    while (true) {
      if (!localScene.el.isConnected) {
        return { outcomeType: autoFallbackResult, balls, strikes, pitchesThrown, pitchLog, lastGrade, cancelled: true, skipped: false };
      }
      const pitchRes = await localScene.playSinglePitchInteractive({
        player,
        balls,
        strikes,
        outs,
        pitchIndex: pitchesThrown,
        showInlineControls,
        allowQuickSkip,
        skipRequest,
      });
      if (pitchRes.cancelled) {
        return { outcomeType: autoFallbackResult, balls, strikes, pitchesThrown, pitchLog, lastGrade, cancelled: true, skipped: false };
      }
      if (pitchRes.skipped) {
        return { outcomeType: autoFallbackResult, balls, strikes, pitchesThrown, pitchLog, lastGrade: "SKIP", cancelled: false, skipped: true };
      }
      pitchesThrown++;
      balls = pitchRes.balls;
      strikes = pitchRes.strikes;
      lastGrade = pitchRes.grade || lastGrade;
      pitchLog.push(pitchRes);
      onPitchComplete?.(pitchRes);

      if (!pitchRes.paOutcome && skipRequest.requested) {
        return { outcomeType: autoFallbackResult, balls, strikes, pitchesThrown, pitchLog, lastGrade: "SKIP", cancelled: false, skipped: true };
      }

      if (pitchRes.paOutcome) {
        return {
          outcomeType: pitchRes.paOutcome,
          balls,
          strikes,
          pitchesThrown,
          pitchLog,
          lastGrade,
          cancelled: false,
          skipped: false,
        };
      }
    }
  } finally {
    interactiveActiveCount = Math.max(0, interactiveActiveCount - 1);
  }
}

function playPitchSequence({ container, svg, fxHost, targetHost, ball, pitchTrail, labelHost, swingRef, bsoBoard, inlineDock, event, mode, aiPitcherThrows, userPitcherThrows, sceneApi }) {
  const isManual = state.settings?.manualPlay !== false;
  if (isManual) {
    return playPitchSequenceManual({ container, svg, fxHost, targetHost, ball, pitchTrail, labelHost, swingRef, bsoBoard, inlineDock, event, mode, aiPitcherThrows, userPitcherThrows, sceneApi });
  }
  return playPitchSequenceAuto({ container, svg, fxHost, ball, pitchTrail, labelHost, swingRef, bsoBoard, event, mode, aiPitcherThrows, userPitcherThrows });
}

function playPitchSequenceAuto({ container, svg, fxHost, ball, pitchTrail, labelHost, swingRef, bsoBoard, event, mode, aiPitcherThrows = "R", userPitcherThrows = "R" }) {
  const spec = PLAYBOOK[event.type] ?? PLAYBOOK.OUT;
  const pitchKey = PITCH_CATALOG[event.pitchType] ? event.pitchType : (AI_PITCH_POOL[Math.floor(Math.random() * AI_PITCH_POOL.length)] || "fastball");
  const pitSpec = PITCH_CATALOG[pitchKey] || PITCH_CATALOG.fastball;
  const { contact, final } = pickEndPoint(spec);
  const start = { x: 160, y: mode === "bat" ? 112 : 58, r: 3.2 };
  const throwsHand = mode === "bat" ? aiPitcherThrows : userPitcherThrows;
  const kmh = Math.round(pitSpec.speedBase + (Math.random() * 6 - 3));

  bsoBoard.update({ balls: 0, strikes: 0, outs: 0, pitchText: `${t("pitch." + pitchKey)} ${kmh}km`, pillColor: pitSpec.trailColor });
  sfx("pitch", { pitchType: pitchKey });
  if (mode === "pit" && swingRef.fg) throwPush(swingRef);

  return animatePitchFlightWithTrail(ball, pitchTrail, pitchKey, start, contact, throwsHand, 400)
    .then(() => {
      pitchTrail.clear();
      if (spec.swing && mode === "bat" && (swingRef.fg || swingRef.bat)) swingBat(swingRef);
      if (event.type === "1B" || event.type === "2B" || event.type === "3B" || event.type === "HR") {
        return playHitBallPresentation({
          container, svg, fxHost: fxHost ?? svg, ball, labelHost,
          hitType: event.type, origin: contact, ratings: getPlayerRatings(state.player),
        });
      }
      playNonHitOutcomeSfx(event.type, Boolean(spec.swing), kmh, pitchKey);
      showLabel(labelHost, t("event." + event.type), spec.accent);
      return animateBall(ball, { x: contact.x, y: contact.y, r: 5 }, final, 520).then(() => waitMs(220));
    })
    .then(() => {
      ball.style.opacity = "0";
      hideLabel(labelHost);
    });
}

function showPreparationOverlay(container, mode) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "pov-prep-overlay";
    overlay.style.cssText = "position:absolute; inset:0; z-index:10; background:rgba(10, 15, 26, 0.9); backdrop-filter:blur(2px); display:flex; flex-direction:column; justify-content:center; align-items:center; gap:8px; color:#ffffff; text-align:center; padding:12px; box-sizing:border-box;";

    const title = document.createElement("div");
    title.style.cssText = "font-size:14px; font-weight:800; color:var(--accent-2); letter-spacing:0.4px;";
    title.textContent = mode === "bat" ? t("weekly.startBattingNotice") : t("weekly.startPitchingNotice");

    const desc = document.createElement("div");
    desc.style.cssText = "font-size:11px; color:#cbd5e1; max-width:270px; line-height:1.45;";
    desc.textContent = mode === "bat"
      ? t("weekly.startBattingDesc")
      : t("weekly.startPitchingDesc");

    const btns = document.createElement("div");
    btns.style.cssText = "display:flex; gap:8px; flex-wrap:wrap; justify-content:center; margin-top:2px;";

    let settled = false;
    const finishChoice = (picked, e) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (settled) return;
      settled = true;
      sfx("click");
      overlay.remove();
      resolve(picked);
    };

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "primary";
    playBtn.textContent = t("weekly.confirmBtn");
    playBtn.style.cssText = "padding:6px 16px; font-size:12px; font-weight:700;";
    playBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    playBtn.addEventListener("click", (e) => finishChoice("manual", e));

    const autoBtn = document.createElement("button");
    autoBtn.type = "button";
    autoBtn.textContent = t(mode === "bat" ? "homerunDerby.autoAtBatBtn" : "weekly.autoPitchingBtn");
    autoBtn.style.cssText = "padding:6px 12px; font-size:11px;";
    autoBtn.addEventListener("pointerdown", (e) => finishChoice("auto", e));
    autoBtn.addEventListener("click", (e) => finishChoice("auto", e));

    ensureFinalsEarlyInningSummary(container?.closest(".modal-dialog, .modal-backdrop") || document.body);
    btns.appendChild(playBtn);
    btns.appendChild(autoBtn);
    overlay.appendChild(title);
    overlay.appendChild(desc);
    overlay.appendChild(btns);
    container.appendChild(overlay);
  });
}

function ensureFinalsEarlyInningSummary(scopeRoot) {
  if (typeof document === "undefined" || !scopeRoot) return;
  const isKo = /[가-힣]/.test(t("weekly.confirmBtn"));
  for (const box of scopeRoot.querySelectorAll("div, ul, section")) {
    if (box.children.length === 0 || box.children.length > 40) continue;
    const firstChild = Array.from(box.children).find((c) => !c.dataset?.earlyInningSummary);
    if (!firstChild) continue;
    const firstText = (firstChild.textContent || "").trim();
    const m = firstText.match(/^\[(\d+)\]/);
    if (!m) continue;
    const firstInning = Number(m[1]);
    if (firstInning > 1 && !box.querySelector("[data-early-inning-summary='1']")) {
      const makeLine = (txt) => {
        const row = document.createElement("div");
        row.dataset.earlyInningSummary = "1";
        row.className = "muted small";
        row.style.cssText = "padding:2px 0; font-size:11.5px; opacity:0.88;";
        row.textContent = txt;
        return row;
      };
      if (firstInning >= 5) {
        const midEnd = firstInning - 1;
        box.insertBefore(makeLine(isKo
          ? `[4~${midEnd}회] 중반 불펜 대기 및 수비 집중력 대결 — 팽팽한 흐름이 이어집니다.`
          : `[Inn 4-${midEnd}] Tight mid-inning defensive duel keeps the score within reach.`), firstChild);
        box.insertBefore(makeLine(isKo
          ? "[1~3회] 결승전 개시 — 양 팀 선발 투수진의 호투로 초반 탐색전이 전개됩니다."
          : "[Inn 1-3] Finals underway — both starters trade scoreless early frames."), box.firstChild);
      } else {
        box.insertBefore(makeLine(isKo
          ? `[1~${firstInning - 1}회] 초반 선발 맞대결 속에 이닝이 빠르게 진행되었습니다.`
          : `[Inn 1-${firstInning - 1}] Quick early innings set the stage for a key matchup.`), firstChild);
      }
    }
  }
}

if (typeof document !== "undefined" && typeof MutationObserver !== "undefined" && document.body) {
  new MutationObserver(() => ensureFinalsEarlyInningSummary(document.body)).observe(document.body, { childList: true, subtree: true });
}

async function playPitchSequenceManual({ container, svg, fxHost, ball, pitchTrail, labelHost, swingRef, bsoBoard, event, mode, aiPitcherThrows, userPitcherThrows, sceneApi }) {
  interactiveActiveCount++;
  try {
    const choice = await showPreparationOverlay(container, mode);
    if (!container.isConnected) return;
    if (choice === "auto") {
      // 빠른 결과를 선택하면 기존 시뮬레이션 결과를 즉시 확정.
      if (event && !event.type) {
        updateEventResult(event, "OUT");
      }
      return;
    }
    const paRes = await runInteractiveAtBat({
      scene: sceneApi,
      mode,
      player: state.player,
      initialBalls: 0,
      initialStrikes: 0,
      outs: 0,
      showOuts: true,
      showInlineControls: true,
      allowQuickSkip: true,
      autoFallbackResult: event?.type || "OUT",
    });
    if (!paRes.cancelled && !paRes.skipped && paRes.outcomeType) {
      updateEventResult(event, paRes.outcomeType);
    }
  } finally {
    interactiveActiveCount = Math.max(0, interactiveActiveCount - 1);
  }
}

function spawnFireworks(svg) {
  const colors = ["#ff5050", "#ffb84e", "#5aff87", "#5ad6ff", "#ff80d0", "#ffff80"];
  const bursts = [
    { x: 80,  y: 70, count: 14 },
    { x: 240, y: 80, count: 14 },
    { x: 160, y: 50, count: 16 },
  ];
  const layer = svgEl("g", { "pointer-events": "none" });
  svg.appendChild(layer);

  const particles = [];
  for (const burst of bursts) {
    for (let i = 0; i < burst.count; i++) {
      const angle = (Math.PI * 2 * i) / burst.count + Math.random() * 0.4;
      const speed = 50 + Math.random() * 60;
      const color = colors[Math.floor(Math.random() * colors.length)];
      const dot = svgEl("circle", {
        cx: burst.x, cy: burst.y, r: 2.5, fill: color, opacity: 1,
      });
      layer.appendChild(dot);
      particles.push({
        el: dot, x: burst.x, y: burst.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
      });
    }
    const flash = svgEl("circle", {
      cx: burst.x, cy: burst.y, r: 6, fill: "#ffffff", opacity: 0.9,
    });
    layer.appendChild(flash);
    particles.push({ el: flash, flash: true, t: 0 });
  }

  let elapsedSec = 0;
  let lastNow = performance.now();
  function frame(now) {
    if (!layer.isConnected) return;
    const dtMs = document.hidden ? 0 : Math.min(Math.max(now - lastNow, 0), 50);
    lastNow = now;
    elapsedSec += (dtMs / 1000) / speedMult();
    const sec = elapsedSec;
    const p = Math.min(1, sec / 0.9);
    for (const pt of particles) {
      if (pt.flash) {
        const r = 6 + sec * 40;
        const op = Math.max(0, 0.9 - sec * 1.6);
        pt.el.setAttribute("r", r.toFixed(1));
        pt.el.setAttribute("opacity", op.toFixed(2));
      } else {
        const x = pt.x + pt.vx * sec;
        const y = pt.y + pt.vy * sec + 60 * sec * sec;
        const op = Math.max(0, 1 - p);
        pt.el.setAttribute("cx", x.toFixed(1));
        pt.el.setAttribute("cy", y.toFixed(1));
        pt.el.setAttribute("opacity", op.toFixed(2));
      }
    }
    if (p < 1) requestAnimationFrame(frame);
    else layer.remove();
  }
  requestAnimationFrame(frame);
}

function animateBall(ball, from, to, duration) {
  const dur = Math.max(16, duration * speedMult());
  return new Promise((resolve) => {
    let elapsed = 0;
    let lastNow = performance.now();
    const fromR = from.r ?? (+ball.getAttribute("r") || 4);
    const toR = to.r ?? fromR;
    const fromOp = +ball.style.opacity || 1;
    const toOp = to.opacity ?? 1;
    function frame(now) {
      if (!ball.isConnected) { resolve(); return; }
      const dt = document.hidden ? 0 : Math.min(Math.max(now - lastNow, 0), 50);
      lastNow = now;
      elapsed += dt;
      const p = Math.min(1, elapsed / dur);
      const x = from.x + (to.x - from.x) * p;
      const y = from.y + (to.y - from.y) * p;
      const r = fromR + (toR - fromR) * p;
      const op = fromOp + (toOp - fromOp) * p;
      ball.setAttribute("cx", x.toFixed(1));
      ball.setAttribute("cy", y.toFixed(1));
      ball.setAttribute("r", r.toFixed(1));
      ball.style.opacity = op.toFixed(2);
      if (p < 1) requestAnimationFrame(frame);
      else resolve();
    }
    requestAnimationFrame(frame);
  });
}

function swingBat(ref) {
  if (ref && ref.fg) { swingFgImage(ref); return; }
  const bat = ref && ref.bat ? ref.bat : ref;
  if (!bat || !bat.setAttribute) return;
  swingSvgBat(bat);
}

function swingFgImage(ref) {
  const el = ref.fg;
  const noRot = `translateX(-50%)${ref.flip ? " scaleX(-1)" : ""}`;
  const rest = fgBaseTransform(ref);
  const m = speedMult();
  el.style.transition = `transform ${Math.round(70 * m)}ms ease-in`;
  el.style.transform = `${noRot} rotate(34deg)`;
  setTimeout(() => {
    if (!el.isConnected) return;
    el.style.transition = `transform ${Math.round(170 * m)}ms ease-out`;
    el.style.transform = rest;
  }, Math.round(80 * m));
}

function throwPush(ref) {
  const el = ref.fg;
  const base = fgBaseTransform(ref);
  const m = speedMult();
  el.style.transition = `transform ${Math.round(90 * m)}ms ease-out`;
  el.style.transform = `${base} translateY(6px) scale(1.04)`;
  setTimeout(() => {
    if (!el.isConnected) return;
    el.style.transition = `transform ${Math.round(200 * m)}ms ease-in`;
    el.style.transform = base;
  }, Math.round(100 * m));
}

function swingSvgBat(bat) {
  const baseTransform = "rotate({deg} 14 -32)";
  const start = 20, mid = -70, end = 20;
  const mult = speedMult();
  const dur1 = 120 * mult, dur2 = 180 * mult;
  const t0 = performance.now();
  function frame(now) {
    if (!bat.isConnected) return;
    const elapsed = now - t0;
    if (elapsed < dur1) {
      const p = elapsed / dur1;
      const deg = start + (mid - start) * p;
      bat.setAttribute("transform", baseTransform.replace("{deg}", deg.toFixed(1)));
      requestAnimationFrame(frame);
    } else if (elapsed < dur1 + dur2) {
      const p = (elapsed - dur1) / dur2;
      const deg = mid + (end - mid) * p;
      bat.setAttribute("transform", baseTransform.replace("{deg}", deg.toFixed(1)));
      requestAnimationFrame(frame);
    } else {
      bat.setAttribute("transform", baseTransform.replace("{deg}", String(end)));
    }
  }
  requestAnimationFrame(frame);
}

function showLabel(host, text, color, tier = null) {
  while (host.firstChild) host.removeChild(host.firstChild);
  const isHr = tier === "HR";
  const boxW = isHr ? 250 : 236, boxH = isHr ? 36 : 34;
  // Keep banners over the stands so they never hide the pitcher or the strike zone.
  const boxY = 40;
  const g = svgEl("g", { class: isHr ? "pov-hit-banner is-hr" : "pov-hit-banner" });
  g.appendChild(svgEl("rect", {
    x: (W - boxW) / 2, y: boxY, width: boxW, height: boxH, rx: 6,
    fill: isHr ? "rgba(24,14,4,0.92)" : "rgba(4,9,18,0.86)", stroke: color, "stroke-width": isHr ? 2.2 : 1.5,
  }));
  const txt = svgEl("text", {
    x: 160, y: boxY + 23, "text-anchor": "middle", "font-size": isHr ? 16.5 : 15, "font-weight": "800",
    fill: color, "letter-spacing": "0.6px",
  });
  txt.textContent = text;
  g.appendChild(txt);
  g.style.opacity = "0";
  g.style.transition = "opacity 120ms";
  host.appendChild(g);
  requestAnimationFrame(() => { g.style.opacity = "1"; });
}

// 스윙 타이밍 등급 칩 — PERFECT 금색 팝 + 짧은 햅틱, 나머지는 색상만 다르게.
const GRADE_CHIP = {
  PERFECT: { ko: "PERFECT!", color: "#ffd166", scale: 1.25 },
  GOOD: { ko: "GOOD", color: "#4ade80", scale: 1.1 },
  EARLY: { ko: "EARLY", color: "#fb923c", scale: 1 },
  LATE: { ko: "LATE", color: "#fb923c", scale: 1 },
  MISS: { ko: "MISS", color: "#94a3b8", scale: 1 },
};
function showGradeChip(svg, grade, contactStage = null) {
  const spec = GRADE_CHIP[grade];
  if (!spec || !svg) return;
  const g = svgEl("g", { class: "pov-grade-chip", "pointer-events": "none" });
  g.appendChild(svgEl("rect", { x: 160 - 46, y: 8, width: 92, height: 24, rx: 12, fill: "rgba(4,9,18,0.88)", stroke: spec.color, "stroke-width": 1.6 }));
  const txt = svgEl("text", { x: 160, y: 25, "text-anchor": "middle", "font-size": 13, "font-weight": "900", fill: spec.color, "letter-spacing": "1px" });
  txt.textContent = spec.ko;
  g.appendChild(txt);
  g.style.transformOrigin = "160px 20px";
  g.style.transformBox = "view-box";
  svg.appendChild(g);
  const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduce && typeof g.animate === "function") {
    g.animate([
      { transform: "scale(0.6)", opacity: 0 },
      { transform: `scale(${spec.scale})`, opacity: 1, offset: 0.35 },
      { transform: "scale(1)", opacity: 1, offset: 0.6 },
      { transform: "scale(1)", opacity: 0 },
    ], { duration: 900, easing: "ease-out", fill: "forwards" });
  }
  setTimeout(() => g.remove(), 950);
  if (grade === "PERFECT") {
    try { navigator.vibrate?.(18); } catch (_) {}
    if (!reduce && typeof contactStage?.animate === "function") {
      contactStage.animate([
        { translate: "0 0" },
        { translate: "-3px 1px" },
        { translate: "3px -1px" },
        { translate: "0 0" },
      ], { duration: 40, easing: "ease-out" });
      const flash = document.createElement("div");
      flash.className = "pov-perfect-flash";
      contactStage.appendChild(flash);
      const animation = flash.animate([{ opacity: 0.38 }, { opacity: 0 }], { duration: 100, easing: "ease-out" });
      animation.onfinish = () => flash.remove();
    }
  }
}

function hideLabel(host) {
  while (host.firstChild) host.removeChild(host.firstChild);
}

function speedMult() {
  if (interactiveActiveCount > 0) return 1.0;
  return (state.tickSpeed ?? 500) / 500;
}

function waitMs(ms) {
  return new Promise((r) => setTimeout(r, ms * speedMult()));
}

export function pulseDiamondHome(diamondSvg) {
  if (!diamondSvg) return;
  const ring = svgEl("circle", {
    cx: 50, cy: 88, r: 5, fill: "none",
    stroke: "var(--accent-2)", "stroke-width": 2, opacity: "0.9",
  });
  diamondSvg.appendChild(ring);
  let elapsed = 0;
  let lastNow = performance.now();
  function frame(now) {
    if (!ring.isConnected) return;
    const dt = document.hidden ? 0 : Math.min(Math.max(now - lastNow, 0), 50);
    lastNow = now;
    elapsed += dt;
    const p = Math.min(1, elapsed / 700);
    ring.setAttribute("r", (5 + p * 22).toFixed(1));
    ring.setAttribute("opacity", (0.9 * (1 - p)).toFixed(2));
    if (p < 1) requestAnimationFrame(frame);
    else ring.remove();
  }
  requestAnimationFrame(frame);
}
