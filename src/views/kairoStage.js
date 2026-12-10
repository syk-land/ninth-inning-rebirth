// Kairosoft "Home Run High" inspired 16-bit Pixel Art Live Field Viewport
// Optimized: capped DPR (<=2), dt clamping (<=50ms), visibilitychange auto-pause,
// particle/bubble caps, prefers-reduced-motion support, and real stat/match burst feedback.

import { sfx } from "../assets/audio.js";
import { getClubById } from "../data/teams.js";
import { getStageStadiumAsset, loadCachedBrowserImage } from "../assets/manifest.js";
import { getLocale } from "../i18n/index.js";

const NW = 320;
const NH = 152;
const CW = 512;
const CH = 256;
const MAX_SPARKS = 48;
const MAX_BUBBLES = 6;
const MAX_RINGS = 6;

const STAT_ABBR = {
  contact: "CON",
  power: "PWR",
  speed: "SPD",
  eye: "EYE",
  defense: "DEF",
  mental: "MNT",
  velocity: "VEL",
  control: "CTRL",
  breaking: "BRK",
  stamina: "STA",
};

const imgCache = new Map();
function loadImg(src) {
  if (!src) return null;
  if (imgCache.has(src)) return imgCache.get(src);
  const im = new Image();
  im.decoding = "async";
  im.src = src;
  imgCache.set(src, im);
  return im;
}

function prefersReducedMotion() {
  return typeof window !== "undefined"
    && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

export function createKairoStage(player, league, season) {
  const box = document.createElement("div");
  box.className = "kairo-stage-card";
  box.dataset.keep = "kairo-stage";

  const hud = document.createElement("div");
  hud.className = "kairo-stage-hud";
  hud.innerHTML = `<span class="kairo-badge" data-k="mode">PRACTICE</span><span class="kairo-streak" data-k="streak" hidden>HOT!</span><span class="kairo-ticker" data-k="ticker">PLAY BALL!</span>`;
  box.appendChild(hud);

  const canvas = document.createElement("canvas");
  canvas.className = "kairo-stage-canvas pixel-canvas";
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(CW * dpr);
  canvas.height = Math.round(CH * dpr);
  canvas.style.aspectRatio = "2 / 1";
  box.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr * (CW / NW), 0, 0, dpr * (CH / NH), 0, 0);
  ctx.imageSmoothingEnabled = false;

  const initClub = getClubById(player?.clubId);
  const st = {
    mode: "practice", // "game" | "practice" | "rest"
    label: "TRAINING",
    face: 1,
    isPitcher: false,
    hotStreak: false,
    gearTier: 0, // 0: wood, 1: silver, 2: gold, 3: diamond
    isTired: false,
    isInjured: false,
    clubColors: initClub?.colors ?? { primary: "#1e6bd6", secondary: "#0f172a", accent: "#f5b942" },
    stadiumType: initClub?.stadium?.type ?? "open_modern",
    stadiumSrc: getStageStadiumAsset(player?.stage, initClub?.stadium?.type ?? "open_modern", false),
    oppColors: { primary: "#d63b3b", secondary: "#1e293b", accent: "#facc15" },
    tick: 0,
    lastTs: 0,
    tickSpeed: 500,
    ball: { x: 160, y: 78, vx: 0, vy: 0, active: false, hit: false },
    bubbles: [],
    sparks: [],
    rings: [],
    rafId: null,
    lastActionSig: "",
    lastResultWeek: -1,
    milestoneTimer: null,
    spawnBubble: null,
    spawnSparks: null,
    spawnRing: null,
    triggerMilestone: null,
  };
  box._kairoState = st;

  const stadiumImg = loadImg("assets/img/field-stadium.webp");
  const practiceImg = loadImg("assets/img/field-practice.webp");

  function spawnBubble(x, y, text, bg, fg) {
    const cap = st.tickSpeed <= 250 ? 1 : 2;
    while (st.bubbles.length >= cap) st.bubbles.shift();
    // 기존 말풍선과 세로 겹침 방지
    let safeY = Math.max(20, Math.min(NH - 12, y));
    for (const prev of st.bubbles) {
      if (Math.abs(prev.y - safeY) < 16) safeY = Math.max(18, prev.y - 17);
    }
    st.bubbles.push({
      x: Math.max(36, Math.min(NW - 36, x)),
      y: safeY,
      vy: -0.34,
      text,
      bg: bg || "#fff9e0",
      fg: fg || "#3b2618",
      life: st.tickSpeed <= 250 ? 44 : 58,
    });
  }

  function spawnSparks(x, y, count, colors) {
    const palette = Array.isArray(colors) ? colors : [colors || "#ffd84d"];
    const actual = prefersReducedMotion() ? Math.min(count, 4) : count;
    for (let i = 0; i < actual; i++) {
      if (st.sparks.length >= MAX_SPARKS) st.sparks.shift();
      const a = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * 1.9;
      st.sparks.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 0.6,
        color: palette[i % palette.length],
        size: Math.random() < 0.35 ? 3 : 2,
        life: 16 + Math.floor(Math.random() * 14),
      });
    }
  }

  function spawnRing(x, y, color, maxR = 26) {
    if (prefersReducedMotion()) return;
    if (st.rings.length >= MAX_RINGS) st.rings.shift();
    st.rings.push({ x, y, r: 3, maxR, color: color || "#ffe259", life: 20, maxLife: 20 });
  }

  function triggerMilestone() {
    box.classList.remove("is-milestone");
    void box.offsetWidth;
    box.classList.add("is-milestone");
    if (st.milestoneTimer) clearTimeout(st.milestoneTimer);
    st.milestoneTimer = setTimeout(() => {
      box.classList.remove("is-milestone");
      st.milestoneTimer = null;
    }, 650);
  }

  st.spawnBubble = spawnBubble;
  st.spawnSparks = spawnSparks;
  st.spawnRing = spawnRing;
  st.triggerMilestone = triggerMilestone;

  function drawKairoPlayer(cx, bottomY, opts) {
    // Authentic Kairosoft 2-head-tall chibi pixel baseball player (14x20 native pixels)
    const { flipX, capColor, jerseyColor, trimColor, role, phase, swing, aura, gearTier = 0, tired = false, injured = false } = opts;
    const x0 = Math.round(cx);
    const y0 = Math.round(bottomY);
    ctx.save();
    ctx.translate(x0, y0);
    if (flipX) ctx.scale(-1, 1);

    const px = (x, y, w, h, col) => {
      ctx.fillStyle = col;
      ctx.fillRect(x, y, w, h);
    };

    if (aura) {
      ctx.fillStyle = "rgba(255, 226, 89, 0.28)";
      ctx.fillRect(-9, -24, 18, 25);
    }

    const outline = "#2b1b12";
    const skin = "#ffdbb5";
    const pants = "#f7f7f2";
    const legShift = phase ? 1 : -1;

    // Legs & cleats
    px(-4, -5 + (phase ? 0 : -1), 3, 5, pants);
    px(1, -5 + (phase ? -1 : 0), 3, 5, pants);
    px(-4, -2 + (phase ? 0 : -1), 4, 2, outline);
    px(1, -2 + (phase ? -1 : 0), 4, 2, outline);

    // Jersey torso + outline
    px(-6, -13, 12, 9, outline);
    px(-5, -12, 10, 7, jerseyColor);
    px(-1, -12, 2, 7, trimColor);
    px(-5, -6, 10, 1, outline);

    // Head + face + cap
    px(-6, -22, 12, 10, outline);
    px(-5, -20, 10, 7, skin);
    px(-5, -22, 10, 3, capColor);
    px(2, -20, 5, 2, capColor);
    px(1, -17, 2, 2, outline);
    px(-2, -17, 1, 2, outline);

    // Arms & equipment (Bat or Glove — tier-colored by owned/trophy gear)
    const batPalette = [
      { edge: "#3b2210", core: "#d99a54" }, // 0: wood
      { edge: "#475569", core: "#e2e8f0" }, // 1: silver
      { edge: "#92400e", core: "#fde047" }, // 2: gold
      { edge: "#0e7490", core: "#67e8f9" }, // 3: diamond
    ][Math.min(3, Math.max(0, gearTier))];
    const gloveCol = ["#8c4a1c", "#64748b", "#d97706", "#06b6d4"][Math.min(3, Math.max(0, gearTier))];
    if (role === "batter") {
      if (swing) {
        px(4, -11, 4, 3, skin);
        px(6, -12, 11, 3, batPalette.edge);
        px(7, -11, 9, 1, batPalette.core);
      } else {
        px(4, -12, 3, 3, skin);
        px(5, -22, 3, 12, batPalette.edge);
        px(6, -21, 1, 10, batPalette.core);
      }
    } else {
      px(4, -11 + legShift, 4, 4, gloveCol);
      px(-7, -11 - legShift, 3, 3, skin);
    }

    // Visual status cues (sweat drop when tired, bandage when injured)
    if (tired) {
      px(-7, -21, 2, 3, "#38bdf8");
    }
    if (injured) {
      px(-4, -15, 4, 2, "#fef3c7");
      px(-3, -15, 2, 2, "#ef4444");
    }

    ctx.restore();
  }

  function drawShadow(cx, cy, rx, ry) {
    ctx.fillStyle = "rgba(30, 20, 12, 0.35)";
    ctx.beginPath();
    ctx.ellipse(Math.round(cx), Math.round(cy), rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBubble(b) {
    ctx.font = "bold 9px monospace";
    const tw = Math.ceil(ctx.measureText(b.text).width);
    const pw = tw + 10;
    const ph = 14;
    const x = Math.round(b.x - pw / 2);
    const y = Math.round(b.y - ph);
    ctx.fillStyle = "#3b2618";
    ctx.fillRect(x - 1, y - 1, pw + 2, ph + 2);
    ctx.fillStyle = b.bg;
    ctx.fillRect(x, y, pw, ph);
    ctx.fillStyle = b.fg;
    ctx.fillText(b.text, x + 5, y + 10);
  }

  function frame(ts) {
    if (!document.body.contains(box)) {
      stopLoop();
      return;
    }
    if (document.hidden) {
      st.rafId = null;
      st.lastTs = 0;
      return;
    }

    const rawDt = st.lastTs ? (ts - st.lastTs) : 16.6667;
    st.lastTs = ts;
    // Clamp dt to 50ms max to prevent jumps after tab switch or lag spikes
    const dtScale = Math.min(Math.max(rawDt, 0), 50) / 16.6667;
    const prevTickInt = Math.floor(st.tick);
    st.tick += dtScale;
    const tickInt = Math.floor(st.tick);
    const crossedTick = tickInt !== prevTickInt;

    ctx.imageSmoothingEnabled = false;
    const stageImg = st.mode === "game" ? loadCachedBrowserImage(st.stadiumSrc) : null;
    const bg = (stageImg && stageImg.complete && stageImg.naturalWidth > 0)
      ? stageImg
      : (st.mode === "game" ? stadiumImg : practiceImg);
    if (bg && bg.complete && bg.naturalWidth > 0) {
      ctx.drawImage(bg, 0, 0, NW, NH);
      if (st.mode === "game") {
        // Club-specific stadium architectural accent banner along upper outfield fence
        ctx.fillStyle = st.clubColors.primary || "#1d4ed8";
        ctx.fillRect(0, 0, NW, 8);
        ctx.fillStyle = st.clubColors.accent || "#facc15";
        ctx.fillRect(0, 8, NW, 2);

        // Live crowd density + camera flashes (2x density & flashes on HOT streak or big games)
        const crowdStep = (st.hotStreak || st.isBigGame) ? 6 : 12;
        const crowdPalette = [st.clubColors.accent || "#facc15", "#ffffff", "#fda4af", "#93c5fd"];
        for (let cx = 3; cx < NW - 3; cx += crowdStep) {
          const hop = (!prefersReducedMotion() && (st.hotStreak || st.isBigGame) && ((tickInt + cx) % 18 < 6)) ? -1 : 0;
          ctx.fillStyle = crowdPalette[(cx / crowdStep) % crowdPalette.length | 0];
          ctx.fillRect(cx, 3 + hop, 2, 2);
        }
        if ((st.hotStreak || st.isBigGame) && !prefersReducedMotion()) {
          const flashSeed = Math.floor(st.tick / 4);
          for (let f = 0; f < 4; f++) {
            const fx = ((flashSeed * 73 + f * 89) % (NW - 16)) + 8;
            const fy = 2 + ((flashSeed + f * 3) % 5);
            ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
            ctx.fillRect(fx, fy, 3, 2);
          }
        }
      }
    } else {
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = i % 2 === 0 ? "#58b84c" : "#4ca842";
        ctx.fillRect(0, i * 10, NW, 10);
      }
      if (st.stadiumType === "dome") {
        ctx.fillStyle = "rgba(15, 23, 42, 0.35)";
        ctx.fillRect(0, 0, NW, 18);
      } else if (st.stadiumType === "coastal") {
        ctx.fillStyle = "#1d4ed8";
        ctx.fillRect(0, 0, NW, 14);
      } else if (st.stadiumType === "open_octagon") {
        ctx.fillStyle = st.clubColors.primary || "#1d4ed8";
        ctx.fillRect(24, 6, NW - 48, 8);
      }
      ctx.fillStyle = "#d99b52";
      ctx.beginPath();
      ctx.moveTo(160, 42);
      ctx.lineTo(245, 92);
      ctx.lineTo(160, 142);
      ctx.lineTo(75, 92);
      ctx.closePath();
      ctx.fill();
    }

    const reduced = prefersReducedMotion();
    const bounce = reduced ? 0 : Math.abs(Math.sin(st.tick * 0.16)) * 2.5;
    const stepPhase = Math.floor(st.tick / 10) % 2;
    const myCap = st.clubColors?.primary || "#1e6bd6";
    const myTrim = st.clubColors?.accent || "#f5b942";
    const oppCap = st.oppColors?.primary || "#d63b3b";
    const oppTrim = st.oppColors?.accent || "#f8fafc";

    if (st.mode === "game") {
      const px = 116;
      const py = 104;
      const bx = 212;
      const by = 114;

      const cyc = tickInt % 80;
      const swinging = cyc >= 34 && cyc <= 46;

      drawShadow(px, py, 9, 3);
      drawShadow(bx, by, 9, 3);
      drawShadow(bx + 22, by + 2, 8, 3);

      drawKairoPlayer(px, py - bounce * 0.4, {
        flipX: false,
        capColor: st.isPitcher ? myCap : oppCap,
        jerseyColor: "#ffffff",
        trimColor: st.isPitcher ? myTrim : oppTrim,
        role: "pitcher",
        phase: stepPhase,
        swing: false,
        aura: st.hotStreak && st.isPitcher,
      });
      drawKairoPlayer(bx, by - bounce * 0.5, {
        flipX: true,
        capColor: st.isPitcher ? oppCap : myCap,
        jerseyColor: "#fffdf5",
        trimColor: st.isPitcher ? oppTrim : myTrim,
        role: "batter",
        phase: stepPhase,
        swing: swinging,
        aura: st.hotStreak && !st.isPitcher,
      });
      drawKairoPlayer(bx + 22, by + 2, {
        flipX: true,
        capColor: "#2c7a3f",
        jerseyColor: "#eef2f6",
        trimColor: "#2c7a3f",
        role: "pitcher",
        phase: 0,
        swing: false,
      });

      if (crossedTick && cyc === 10) {
        st.ball = { x: px + 8, y: py - 12, vx: 3.6, vy: 0.32, active: true, hit: false };
      }
      if (st.ball.active) {
        st.ball.x += st.ball.vx * dtScale;
        st.ball.y += st.ball.vy * dtScale;
        if (!st.ball.hit && st.ball.x >= bx - 8) {
          st.ball.hit = true;
          st.ball.vx = -4.2 - Math.random() * 1.5;
          st.ball.vy = -2.8 - Math.random() * 1.2;
          // 장식 루프에서는 과도한 랜덤 말풍선(CRACK! 등)을 제거하고 절제된 타구 스파크만 유지
          if (st.tickSpeed > 125) {
            spawnSparks(bx - 8, by - 12, 4, ["#ffe655", "#ffffff"]);
          }
        }
        if (st.ball.hit) st.ball.vy += 0.08 * dtScale;
        ctx.fillStyle = "#2a1c12";
        ctx.fillRect(Math.round(st.ball.x) - 2, Math.round(st.ball.y) - 2, 5, 5);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(Math.round(st.ball.x) - 1, Math.round(st.ball.y) - 1, 3, 3);
        if (st.ball.x < -10 || st.ball.x > NW + 10 || st.ball.y < -10 || st.ball.y > NH + 10) {
          st.ball.active = false;
        }
      }
    } else if (st.mode === "rest") {
      const cx = 160;
      const cy = 112;
      drawShadow(cx, cy, 9, 3);
      drawKairoPlayer(cx, cy - bounce * 0.25, {
        flipX: false,
        capColor: "#1e6bd6",
        jerseyColor: "#ffffff",
        trimColor: "#1e6bd6",
        role: st.isPitcher ? "pitcher" : "batter",
        phase: 0,
        swing: false,
        aura: st.hotStreak,
      });
    } else {
      const patrol = reduced ? 0 : Math.sin(st.tick * 0.045) * 46;
      const cx = 160 + patrol;
      const cy = 112;
      const facingLeft = !reduced && Math.cos(st.tick * 0.045) < 0;

      drawShadow(82, 102, 8, 3);
      drawKairoPlayer(82, 102 - bounce * 0.3, {
        flipX: false, capColor: "#2c7a3f", jerseyColor: "#fffdf5", trimColor: "#2c7a3f",
        role: "batter", phase: stepPhase, swing: (tickInt % 48) < 12,
      });
      drawShadow(242, 104, 8, 3);
      drawKairoPlayer(242, 104 - bounce * 0.3, {
        flipX: true, capColor: "#2c7a3f", jerseyColor: "#fffdf5", trimColor: "#2c7a3f",
        role: "pitcher", phase: 1 - stepPhase, swing: false,
      });

      drawShadow(cx, cy, 9, 3);
      drawKairoPlayer(cx, cy - bounce, {
        flipX: facingLeft, capColor: "#1e6bd6", jerseyColor: "#ffffff", trimColor: "#ff9f1c",
        role: st.isPitcher ? "pitcher" : "batter", phase: stepPhase, swing: (tickInt % 52) < 10,
        aura: st.hotStreak, gearTier: st.gearTier, tired: st.isTired, injured: st.isInjured,
      });
      const focus = st.trainFocus || "general";
      if (focus === "bat" && !reduced) {
        // Golden batting arc streaks from home plate
        const arcPhase = (tickInt % 36) / 36;
        const bxArc = 88 + arcPhase * 130;
        const byArc = 96 - Math.sin(arcPhase * Math.PI) * 34;
        ctx.fillStyle = "#fde047";
        ctx.fillRect(Math.round(bxArc), Math.round(byArc), 4, 3);
        ctx.fillStyle = "rgba(253, 224, 71, 0.45)";
        ctx.fillRect(Math.round(bxArc - 5), Math.round(byArc + 1), 4, 2);
      } else if (focus === "pit" && !reduced) {
        // Cyan fastball streak in bullpen
        const pitPhase = (tickInt % 28) / 28;
        const pxBall = 236 - pitPhase * 110;
        const pyBall = 95 + Math.sin(pitPhase * Math.PI) * 4;
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(Math.round(pxBall), Math.round(pyBall), 6, 2);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(Math.round(pxBall), Math.round(pyBall), 3, 2);
      } else if (focus === "rest" && !reduced) {
        // Gentle green recovery plus sparkles
        const rise = (tickInt % 30) * 0.5;
        ctx.fillStyle = "#4ade80";
        ctx.fillRect(Math.round(cx - 1), Math.round(cy - 26 - rise), 3, 1);
        ctx.fillRect(Math.round(cx), Math.round(cy - 27 - rise), 1, 3);
      }
      if (st.hotStreak && crossedTick && tickInt % 30 === 0 && st.tickSpeed > 125) {
        spawnSparks(cx, cy - 12, 2, ["#ffe259", "#ff9f1c"]);
      }
    }

    // Expanding pixel impact rings
    st.rings = st.rings.filter((r) => {
      r.life -= dtScale;
      const p = 1 - Math.max(0, r.life / r.maxLife);
      const rad = Math.round(3 + (r.maxR - 3) * p);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(Math.round(r.x), Math.round(r.y), rad, 0, Math.PI * 2);
      ctx.stroke();
      return r.life > 0;
    });

    // Sparks
    st.sparks = st.sparks.filter((s) => {
      s.x += s.vx * dtScale;
      s.y += s.vy * dtScale;
      s.vy += 0.1 * dtScale;
      s.life -= dtScale;
      ctx.fillStyle = s.color;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), s.size || 2, s.size || 2);
      return s.life > 0;
    });

    // Floating Kairosoft stat/call bubbles
    st.bubbles = st.bubbles.filter((b) => {
      b.y += b.vy * dtScale;
      b.life -= dtScale;
      drawBubble(b);
      return b.life > 0;
    });

    st.rafId = requestAnimationFrame(frame);
  }

  function startLoop() {
    if (st.rafId != null || document.hidden) return;
    st.lastTs = 0;
    st.rafId = requestAnimationFrame(frame);
  }

  function stopLoop() {
    if (st.rafId != null) {
      cancelAnimationFrame(st.rafId);
      st.rafId = null;
    }
    st.lastTs = 0;
    document.removeEventListener("visibilitychange", onVisibility);
  }

  function onVisibility() {
    if (!document.body.contains(box)) {
      stopLoop();
      return;
    }
    if (document.hidden) {
      if (st.rafId != null) {
        cancelAnimationFrame(st.rafId);
        st.rafId = null;
      }
      st.lastTs = 0;
    } else {
      startLoop();
    }
  }

  document.addEventListener("visibilitychange", onVisibility);
  updateKairoStage(box, player, league, season);
  startLoop();
  return box;
}

export function updateKairoStage(box, player, league, season, tickSpeed = 500) {
  if (!box || !box._kairoState) return;
  const st = box._kairoState;
  st.tickSpeed = Number(tickSpeed) || 500;
  const isFast4x = st.tickSpeed <= 125;
  const isFast2x = !isFast4x && st.tickSpeed <= 250;
  st.face = (player?.avatar?.face ?? 0) + 1;
  st.isPitcher = player?.role === "pitcher" || (player?.archetype === "fireballer" || player?.archetype === "finesse_pit");
  const gearCount = (player?.ownedShopItems?.length ?? 0);
  st.gearTier = gearCount >= 6 ? 3 : gearCount >= 3 ? 2 : gearCount >= 1 ? 1 : 0;
  st.isTired = (player?.stamina ?? 100) < 30;
  st.isInjured = Boolean(player?.injury);
  const myClub = getClubById(player?.clubId);
  if (myClub) {
    st.clubColors = myClub.colors ?? st.clubColors;
    st.stadiumType = myClub.stadium?.type ?? st.stadiumType;
  }
  st.stadiumSrc = getStageStadiumAsset(player?.stage, st.stadiumType, false);
  loadCachedBrowserImage(st.stadiumSrc);

  const week = (season?.weekIndex ?? 0) + 1;
  const actions = season?.weekActions ?? [];
  const latestAction = actions.length > 0 ? actions[actions.length - 1] : null;
  const recent = latestAction?.action || season?.lastAction || "";
  const isGameWeek = Boolean(season?.dayIndex >= 5 || (season?.weekResults?.length > 0 && actions.length === 0));

  const isKo = getLocale() === "ko";
  if (recent === "rest") {
    st.mode = "rest";
    st.label = isKo ? "휴식 & 회복" : "REST & RECOVERY";
  } else if (isGameWeek) {
    st.mode = "game";
    st.label = isKo ? "경기일" : "MATCH DAY";
  } else {
    st.mode = "practice";
    st.label = isKo ? "구단 훈련" : "CLUB PRACTICE";
  }

  // Hot streak detection: high condition (>=82) or recent multi-hit / HR / K dominance
  let hotFromGame = false;
  const results = season?.weekResults ?? [];
  if (results.length > 0) {
    for (const r of results) {
      const b = r?.mainPlayer?.batterBox;
      const p = r?.mainPlayer?.pitcherBox;
      if ((b && (b.hr > 0 || b.h >= 2)) || (p && (p.pK >= 5 || p.w > 0 || p.sv > 0))) {
        hotFromGame = true;
        break;
      }
    }
  }
  st.isBigGame = Boolean(season?.inPostseason || season?.isFinal || (season?.weekIndex ?? 0) >= 22);
  const recentStat = latestAction?.stat || latestAction?.trainingKey || season?.lastTrainingKey || "";
  if (recent === "rest" || /rest|recover|stamina|mental/i.test(String(recentStat))) {
    st.trainFocus = "rest";
  } else if (/velocity|control|breaking|pitch/i.test(String(recentStat))) {
    st.trainFocus = "pit";
  } else if (/contact|power|eye|speed|defense|bat/i.test(String(recentStat))) {
    st.trainFocus = "bat";
  } else {
    st.trainFocus = st.isPitcher ? "pit" : "bat";
  }
  st.hotStreak = (player?.condition ?? 50) >= 82 || hotFromGame;
  box.classList.toggle("is-hot-streak", st.hotStreak);

  // Trigger real floating stat-gain popups on new daily action (speed-aware to prevent clutter)
  const actionSig = `${season?.weekIndex ?? 0}-${season?.dayIndex ?? 0}-${actions.length}`;
  if (latestAction && actionSig !== st.lastActionSig) {
    st.lastActionSig = actionSig;
    if (latestAction.action === "train" && latestAction.result?.gained) {
      const entries = Object.entries(latestAction.result.gained).filter(([, v]) => v > 0);
      const isCrit = !!latestAction.result.critical;
      const isCombo = !!latestAction.result.coachCombo;
      if (isCombo) {
        st.spawnBubble?.(160, 66, "! COMBO!!", "#fde047", "#7a2e00");
        if (!isFast4x) {
          st.spawnSparks?.(160, 88, isFast2x ? 8 : 12, ["#fde047", "#38bdf8", "#ffffff"]);
          if (!isFast2x) st.spawnRing?.(160, 88, "#fde047", 26);
        }
      } else if (isCrit) {
        const first = entries[0];
        if (first) {
          const abbr = STAT_ABBR[first[0]] || first[0].slice(0, 3).toUpperCase();
          st.spawnBubble?.(160, 78, `CRIT +${abbr}!`, "#ffe259", "#7a2e00");
        }
        if (!isFast4x) {
          st.spawnSparks?.(160, 92, isFast2x ? 8 : 14, ["#ffe259", "#ff9f1c", "#ffffff"]);
          if (!isFast2x) {
            st.spawnRing?.(160, 92, "#ffe259", 28);
            st.triggerMilestone?.();
            sfx("statUp");
          }
        }
      } else if (!isFast2x && !isFast4x && entries.length > 0) {
        // 1x: show only the primary stat bubble + restrained sparks
        const [statKey, val] = entries[0];
        const abbr = STAT_ABBR[statKey] || statKey.slice(0, 3).toUpperCase();
        st.spawnBubble?.(160, 82, `+${abbr} +${val.toFixed(1)}`, "#fff7d6", "#4a2c10");
        st.spawnSparks?.(160, 96, 4, ["#ffd84d", "#fff9e0"]);
      }
    } else if (latestAction.action === "rest" && !isFast2x && !isFast4x) {
      st.spawnBubble?.(160, 84, "+STAMINA!", "#d4ffdc", "#1d5c2a");
    }
  }

  // Trigger real match-day pixel bursts (HR / HIT / K) when weekly results arrive
  if (results.length > 0 && week !== st.lastResultWeek) {
    st.lastResultWeek = week;
    let totalHr = 0;
    let totalH = 0;
    let totalK = 0;
    for (const r of results) {
      const b = r?.mainPlayer?.batterBox;
      const p = r?.mainPlayer?.pitcherBox;
      if (b) { totalHr += b.hr ?? 0; totalH += b.h ?? 0; }
      if (p) { totalK += p.pK ?? 0; }
    }
    if (totalHr > 0) {
      st.spawnSparks?.(160, 70, isFast4x ? 8 : isFast2x ? 14 : 20, ["#ffe259", "#ff6b4a", "#5aff87", "#ffffff"]);
      if (!isFast4x) st.spawnRing?.(160, 70, "#ffe259", 34);
      st.spawnBubble?.(160, 66, totalHr > 1 ? `${totalHr} HR!!` : "HOMERUN!!", "#ffe259", "#8c1d00");
      if (!isFast4x) st.triggerMilestone?.();
    } else if (totalK >= 4) {
      st.spawnSparks?.(120, 84, isFast4x ? 6 : isFast2x ? 10 : 14, ["#ff5757", "#ffe259", "#ffffff"]);
      if (!isFast4x) st.spawnRing?.(120, 84, "#ff5757", 26);
      st.spawnBubble?.(120, 76, `${totalK} K!`, "#ffe5e5", "#991b1b");
    } else if (totalH > 0) {
      if (!isFast4x) {
        st.spawnSparks?.(204, 92, isFast2x ? 6 : 10, ["#ffe655", "#ffffff"]);
        if (!isFast2x) st.spawnRing?.(204, 92, "#ffe655", 20);
      }
      st.spawnBubble?.(204, 82, totalH > 1 ? `${totalH} HITS!` : "BASE HIT!", "#fff7d6", "#3b2618");
    }
  }

  const modeEl = box.querySelector("[data-k='mode']");
  const streakEl = box.querySelector("[data-k='streak']");
  const tickEl = box.querySelector("[data-k='ticker']");
  if (modeEl) {
    modeEl.textContent = st.label;
    modeEl.dataset.mode = st.mode;
  }
  if (streakEl) {
    streakEl.hidden = !st.hotStreak;
  }
  if (tickEl) {
    const yr = player?.grade ?? 1;
    const koUi = getLocale() === "ko";
    const lg = koUi
      ? (myClub?.shortNameKo || myClub?.nameKo || player?.teamName || league?.name || "CLUB")
      : (myClub?.shortNameEn || myClub?.nameEn || player?.teamName || league?.name || "CLUB");
    tickEl.textContent = koUi ? `${lg} · ${yr}년차 ${week}주` : `${lg} · Y${yr} W${week}`;
  }
}
