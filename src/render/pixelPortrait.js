// 16-bit 카이로소프트풍 픽셀 초상화 컴포저
// - 150명 네임드 선수(appearance + clubColors + archetype + expressionKey) 자동 합성
// - 고정 NPC 6종(coach / scout / trainer / doctor / reporter / mentor) 전용 프리셋

import { getClubById } from "../data/teams.js";

const SKIN_MAP = {
  light:  { base: "#ffe0bd", shade: "#e6ba8e" },
  medium: { base: "#f3c594", shade: "#d49f6c" },
  tan:    { base: "#d69a64", shade: "#b37643" },
  dark:   { base: "#9c643b", shade: "#784826" },
};

const HAIR_MAP = {
  hs_buzz:    "#1f1b18",
  short_crop: "#241d17",
  curly:      "#3b2618",
  spiky:      "#1d2433",
  long:       "#2e1d12",
  silver:     "#cbd5e1",
  blonde:     "#e5b94c",
};

const ARCHETYPE_BG = {
  fireballer:  { bg1: "#3b1111", bg2: "#991b1b", aura: "#f97316", tag: "VEL" },
  finesse_pit: { bg1: "#0f2942", bg2: "#1d4ed8", aura: "#38bdf8", tag: "CTRL" },
  slugger:     { bg1: "#3f1d0b", bg2: "#b45309", aura: "#facc15", tag: "PWR" },
  contact:     { bg1: "#143524", bg2: "#15803d", aura: "#4ade80", tag: "CON" },
  speedster:   { bg1: "#0c3547", bg2: "#0284c7", aura: "#22d3ee", tag: "SPD" },
  two_way:     { bg1: "#311b47", bg2: "#7e22ce", aura: "#fde047", tag: "2WAY" },
};

const NPC_PRESETS = {
  coach:    { bg1: "#163820", bg2: "#1d522b", aura: "#ffe259", skin: "tan",    hair: "short_crop", cap: "#1d522b", jersey: "#f8fafc", trim: "#eab308", accessory: "mustache", tag: "감독" },
  scout:    { bg1: "#1e293b", bg2: "#334155", aura: "#38bdf8", skin: "medium", hair: "short_crop", cap: "#0f172a", jersey: "#1e293b", trim: "#94a3b8", accessory: "sunglasses", tag: "스카웃" },
  trainer:  { bg1: "#143524", bg2: "#15803d", aura: "#4ade80", skin: "medium", hair: "spiky",      cap: "#15803d", jersey: "#fef9c3", trim: "#15803d", accessory: "headband", tag: "트레이너" },
  doctor:   { bg1: "#1e3a5f", bg2: "#2563eb", aura: "#93c5fd", skin: "light",  hair: "short_crop", cap: null,      jersey: "#ffffff", trim: "#ef4444", accessory: "glasses", tag: "의사" },
  reporter: { bg1: "#3b1f3b", bg2: "#6b21a8", aura: "#f0abfc", skin: "light",  hair: "curly",      cap: null,      jersey: "#334155", trim: "#f59e0b", accessory: "glasses", tag: "기자" },
  mentor:   { bg1: "#3f2e08", bg2: "#854d0e", aura: "#fde047", skin: "tan",    hair: "silver",     cap: "#b45309", jersey: "#fffbeb", trim: "#d97706", accessory: "mustache", tag: "전설" },
  agent:    { bg1: "#0f172a", bg2: "#1e3a5f", aura: "#facc15", skin: "medium", hair: "short_crop", cap: null,      jersey: "#0f172a", trim: "#eab308", accessory: "sunglasses", tag: "에이전트" },
  guide:    { bg1: "#2e1065", bg2: "#581c87", aura: "#fde047", skin: "light",  hair: "silver",     cap: "#4c1d95", jersey: "#312e81", trim: "#fde047", accessory: null, tag: "안내자" },
};

function drawPortraitPixels(ctx, spec) {
  // 32x32 native pixel canvas scaled cleanly to target size
  const px = (x, y, w, h, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, w, h);
  };

  // Background gradient bands (retro 16-bit)
  px(0, 0, 32, 32, spec.bg1);
  px(0, 14, 32, 18, spec.bg2);
  // Subtle archetype aura streaks
  ctx.fillStyle = spec.aura;
  ctx.globalAlpha = 0.25;
  px(2, 4, 28, 2, spec.aura);
  px(4, 9, 24, 1, spec.aura);
  ctx.globalAlpha = 1;

  // Frame border
  px(0, 0, 32, 1, "#2b1b12");
  px(0, 31, 32, 1, "#2b1b12");
  px(0, 0, 1, 32, "#2b1b12");
  px(31, 0, 1, 32, "#2b1b12");

  const skin = SKIN_MAP[spec.skin] ?? SKIN_MAP.medium;
  const hairCol = HAIR_MAP[spec.hair] ?? "#241d17";
  const outline = "#2b1b12";

  // Shoulders / Jersey (y: 22..31)
  px(6, 22, 20, 9, outline);
  px(7, 23, 18, 8, spec.jersey);
  px(14, 23, 4, 8, spec.trim);
  px(12, 23, 2, 2, skin.shade);
  px(18, 23, 2, 2, skin.shade);

  // Neck
  px(13, 20, 6, 3, skin.shade);

  // Head outline & face (x: 9..22, y: 7..21)
  px(8, 7, 16, 14, outline);
  px(9, 8, 14, 12, skin.base);
  px(9, 18, 14, 2, skin.shade);
  // Ears
  px(7, 12, 2, 4, skin.shade);
  px(23, 12, 2, 4, skin.shade);

  // Hair or Cap
  if (spec.cap) {
    px(8, 5, 16, 5, outline);
    px(9, 6, 14, 4, spec.cap);
    px(7, 9, 18, 2, spec.cap); // brim
    px(15, 7, 2, 2, spec.trim); // cap emblem dot
  } else {
    px(8, 5, 16, 5, hairCol);
    px(8, 8, 2, 4, hairCol);
    px(22, 8, 2, 4, hairCol);
    if (spec.hair === "spiky") {
      px(10, 4, 2, 2, hairCol);
      px(15, 3, 2, 3, hairCol);
      px(20, 4, 2, 2, hairCol);
    } else if (spec.hair === "long") {
      px(7, 9, 2, 10, hairCol);
      px(23, 9, 2, 10, hairCol);
    }
  }

  // Eyes by expressionKey
  const expr = spec.expressionKey || "normal";
  if (expr === "clutch" || expr === "fierce") {
    px(11, 12, 3, 1, outline); // angled brows
    px(18, 12, 3, 1, outline);
    px(12, 13, 2, 2, outline);
    px(18, 13, 2, 2, outline);
  } else if (expr === "victory") {
    px(11, 13, 3, 1, outline);
    px(18, 13, 3, 1, outline);
  } else {
    px(12, 13, 2, 2, outline);
    px(18, 13, 2, 2, outline);
  }

  // Mouth
  if (expr === "victory") {
    px(14, 17, 4, 2, "#b91c1c");
  } else if (expr === "clutch") {
    px(14, 17, 4, 1, outline);
  } else {
    px(15, 17, 3, 1, outline);
  }

  // Accessories
  if (spec.accessory === "glasses") {
    px(10, 12, 5, 4, outline);
    px(11, 13, 3, 2, "#e0f2fe");
    px(17, 12, 5, 4, outline);
    px(18, 13, 3, 2, "#e0f2fe");
    px(15, 13, 2, 1, outline);
  } else if (spec.accessory === "sunglasses") {
    px(10, 12, 5, 3, "#0f172a");
    px(17, 12, 5, 3, "#0f172a");
    px(15, 13, 2, 1, "#0f172a");
  } else if (spec.accessory === "headband") {
    px(9, 10, 14, 2, "#ef4444");
  } else if (spec.accessory === "mustache") {
    px(13, 16, 6, 1, hairCol);
  }

  // Tired / Injured overlays
  if (expr === "tired") {
    px(21, 10, 2, 3, "#38bdf8"); // sweat drop
  } else if (expr === "injured") {
    px(18, 15, 4, 2, "#fef3c7"); // bandage
    px(19, 15, 2, 2, "#fca5a5");
  }
}

const RIVAL_PORTRAIT_ASSETS = {
  hs_ace:     "assets/img/portraits/rival_hs_ace.webp",
  hs_slugger: "assets/img/portraits/rival_hs_slugger.webp",
  kbo_ace:    "assets/img/portraits/rival_kbo_ace.webp",
  kbo_closer: "assets/img/portraits/rival_kbo_closer.webp",
  npb_ace:    "assets/img/portraits/rival_npb_ace.webp",
  mlb_boss:   "assets/img/portraits/rival_mlb_boss.webp",
};

const NPC_PORTRAIT_ASSETS = {
  coach:    "assets/img/portraits/npc_coach.webp",
  scout:    "assets/img/portraits/npc_scout.webp",
  trainer:  "assets/img/portraits/npc_trainer.webp",
  doctor:   "assets/img/portraits/npc_doctor.webp",
  reporter: "assets/img/portraits/npc_reporter.webp",
  mentor:   "assets/img/portraits/npc_mentor.webp",
  agent:    "assets/img/portraits/npc_agent.webp",
  guide:    "assets/img/portraits/npc_guide.webp",
};

function resolveRivalAsset(rival) {
  if (!rival) return null;
  const st = String(rival.initialStage || rival.stage || "");
  const arch = String(rival.archetype || "");
  if (st.startsWith("mlb")) return RIVAL_PORTRAIT_ASSETS.mlb_boss;
  if (st === "npb" || st === "npb2") return RIVAL_PORTRAIT_ASSETS.npb_ace;
  if (st === "high" || st === "univ") {
    return arch === "fireballer" || rival.role === "pitcher"
      ? RIVAL_PORTRAIT_ASSETS.hs_ace
      : RIVAL_PORTRAIT_ASSETS.hs_slugger;
  }
  if (rival.pos === "CP" || rival.pos === "RP") return RIVAL_PORTRAIT_ASSETS.kbo_closer;
  if (rival.role === "pitcher") return RIVAL_PORTRAIT_ASSETS.kbo_ace;
  return null;
}

function createAssetPortraitWithFallback(src, fallbackCanvas, size, altText) {
  const img = document.createElement("img");
  img.src = src;
  img.alt = altText;
  img.className = "pixel-canvas nir-pixel-portrait";
  img.style.width = `${size}px`;
  img.style.height = `${size}px`;
  img.style.objectFit = "cover";
  img.loading = "eager";
  img.decoding = "async";
  img.addEventListener("error", () => {
    img.replaceWith(fallbackCanvas);
  }, { once: true });
  return img;
}

export function createNamedPlayerPortrait(rival, opts = {}) {
  const size = opts.size ?? 56;
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  canvas.className = "pixel-canvas nir-pixel-portrait";
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  canvas.setAttribute("aria-label", rival?.nameKo || rival?.nameEn || "Player");

  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const club = getClubById(rival?.clubId);
  const arch = ARCHETYPE_BG[rival?.archetype] ?? ARCHETYPE_BG.two_way;
  const app = rival?.appearance ?? {};

  drawPortraitPixels(ctx, {
    bg1: arch.bg1,
    bg2: arch.bg2,
    aura: arch.aura,
    skin: app.skin || "medium",
    hair: app.hair || "short_crop",
    cap: club?.colors?.primary || "#1e6bd6",
    jersey: "#fffdf5",
    trim: club?.colors?.accent || club?.colors?.primary || "#f59e0b",
    accessory: app.accessory && app.accessory !== "none" ? app.accessory : (app.face === "f5" ? "glasses" : null),
    expressionKey: opts.expressionKey || "clutch",
  });

  const assetSrc = resolveRivalAsset(rival);
  if (assetSrc && !opts.forceProcedural) {
    return createAssetPortraitWithFallback(assetSrc, canvas, size, rival?.nameKo || rival?.nameEn || "Player");
  }
  return canvas;
}

export function createNpcPortrait(npcKey = "coach", opts = {}) {
  const size = opts.size ?? 44;
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  canvas.className = "pixel-canvas nir-pixel-portrait";
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  canvas.setAttribute("aria-label", npcKey);

  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const preset = NPC_PRESETS[npcKey] ?? NPC_PRESETS.coach;
  drawPortraitPixels(ctx, {
    ...preset,
    expressionKey: opts.expressionKey || "normal",
  });

  const assetSrc = NPC_PORTRAIT_ASSETS[npcKey] || NPC_PORTRAIT_ASSETS.coach;
  if (assetSrc && !opts.forceProcedural) {
    return createAssetPortraitWithFallback(assetSrc, canvas, size, npcKey);
  }
  return canvas;
}
