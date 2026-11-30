// 6-Layer Offscreen/2D Canvas Uniform & Sprite Compositor (64x64 pixel grid scaled to 256x256).
// Pure browser ES module with procedural 16-bit fallback when external WebP images are unavailable.

const SKIN_TONE_PALETTES = {
  light: { highlight: "#FFE4D6", mid: "#F5C6AA", shadow: "#D49B7E" },
  medium: { highlight: "#F3C69F", mid: "#E0A97B", shadow: "#B87E52" },
  tan: { highlight: "#DFA373", mid: "#C68652", shadow: "#965E32" },
  dark: { highlight: "#9C6644", mid: "#7F4F24", shadow: "#582F0E" },
};

const PIXEL_FONT_3X5 = {
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"],
  "7": ["111", "001", "001", "001", "001"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "111"],
};

function defaultCanvasFactory(w = 256, h = 256) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function resolveHairStyleForStage(customHair = "short_crop", stage = "pro1", militaryState = "none") {
  if (stage === "high") return "hs_buzz";
  if (stage === "sangmu" || militaryState === "sangmu" || militaryState === "active_bulk") {
    return "mil_buzz";
  }
  return customHair || "short_crop";
}

function resolvePalette(club, clubPalette) {
  if (clubPalette) return clubPalette;
  const cols = club?.colors ?? {};
  return {
    primary: cols.primary || "#B91C1C",
    secondary: cols.secondary || "#0F172A",
    accent: cols.accent || "#FACC15",
    uniformPattern: cols.uniformPattern || "solid",
    awayJerseyBase: "#E2E8F0",
    capCrown: cols.primary || "#B91C1C",
    capVisor: cols.secondary || "#0F172A",
    numberFill: cols.accent || "#FACC15",
    numberStroke: "#09090B",
  };
}

function drawPixelNumber(ctx, str, centerX, topY, scaleFactor, fill, stroke) {
  const digits = String(str).split("");
  const pxSize = Math.max(2, Math.round(4 * scaleFactor));
  const charW = 3 * pxSize;
  const gap = Math.max(1, Math.round(pxSize * 0.6));
  const totalW = digits.length * charW + Math.max(0, digits.length - 1) * gap;
  let cursorX = Math.round(centerX - totalW / 2);

  for (const ch of digits) {
    const bmp = PIXEL_FONT_3X5[ch] || PIXEL_FONT_3X5["0"];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 3; c++) {
        if (bmp[r][c] !== "1") continue;
        const x = cursorX + c * pxSize;
        const y = topY + r * pxSize;
        ctx.fillStyle = stroke;
        ctx.fillRect(x - 1, y - 1, pxSize + 2, pxSize + 2);
      }
    }
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 3; c++) {
        if (bmp[r][c] !== "1") continue;
        const x = cursorX + c * pxSize;
        const y = topY + r * pxSize;
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, pxSize, pxSize);
      }
    }
    cursorX += charW + gap;
  }
}

export function renderClubEmblemCanvas({ club = null, palette = null, size = 64, canvasFactory = null } = {}) {
  const makeCanvas = canvasFactory || defaultCanvasFactory;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const pal = resolvePalette(club, palette);
  const u = size / 16;

  // Pixel shield base
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = pal.secondary;
  ctx.fillRect(2 * u, 1 * u, 12 * u, 11 * u);
  ctx.fillRect(3 * u, 12 * u, 10 * u, 2 * u);
  ctx.fillRect(5 * u, 14 * u, 6 * u, 1 * u);

  // Inner shield primary fill
  ctx.fillStyle = pal.primary;
  ctx.fillRect(3 * u, 2 * u, 10 * u, 9 * u);
  ctx.fillRect(4 * u, 11 * u, 8 * u, 2 * u);

  // Accent diamond/stripe
  ctx.fillStyle = pal.accent;
  ctx.fillRect(3 * u, 6 * u, 10 * u, 2 * u);
  ctx.fillRect(6 * u, 3 * u, 4 * u, 8 * u);

  // Clean monogram letter
  const tag = (club?.shortNameEn || club?.shortNameKo || "BB").slice(0, 3);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `bold ${Math.round(size * 0.28)}px monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(tag, size / 2, size * 0.48);

  return canvas;
}

function colorLuminance(hexColor) {
  const s = String(hexColor || "").trim().replace(/^#/, "");
  let r = 30, g = 41, b = 59;
  if (s.length === 3) {
    r = parseInt(s[0] + s[0], 16);
    g = parseInt(s[1] + s[1], 16);
    b = parseInt(s[2] + s[2], 16);
  } else if (s.length >= 6) {
    r = parseInt(s.slice(0, 2), 16);
    g = parseInt(s.slice(2, 4), 16);
    b = parseInt(s.slice(4, 6), 16);
  }
  if ([r, g, b].some(Number.isNaN)) return 50;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function isDrawableImage(img) {
  if (!img) return false;
  if (img.naturalWidth === undefined) return true;
  return Boolean(img.complete && img.naturalWidth > 0);
}

export function compositePlayerSpriteCanvas({
  player = {},
  club = null,
  clubPalette = null,
  isHome = true,
  jerseyNumber = null,
  pose = "closeup_chest",
  baseSpriteImg = null,
  jerseyMaskImg = null,
  emblemImg = null,
  existingCanvas = null,
  tierColor = null,
  canvasFactory = null,
} = {}) {
  const makeCanvas = canvasFactory || defaultCanvasFactory;
  const canvas = existingCanvas || makeCanvas(256, 256);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 256, 256);

  const pal = resolvePalette(club, clubPalette);
  const skinKey = player?.skinTone || player?.appearance?.skin || "medium";
  const skin = SKIN_TONE_PALETTES[skinKey] || SKIN_TONE_PALETTES.medium;
  const archetype = player?.archetype || "two_way";
  const num = jerseyNumber ?? player?.jerseyNumber ?? player?.appearance?.jerseyNumber ?? 7;
  const isDevThreeDigit = Number(num) >= 100 && Number(num) <= 999;
  const numberScale = isDevThreeDigit ? 0.78 : 1;
  const customHair = player?.hair || player?.appearance?.hair || "short_crop";
  const effectiveHair = resolveHairStyleForStage(customHair, player?.stage, player?.militaryState);
  const accessory = player?.accessory || player?.appearance?.accessory || "none";
  const layersDrawn = [];

  const hasBaseImg = isDrawableImage(baseSpriteImg);
  const hasMaskImg = isDrawableImage(jerseyMaskImg);
  const hasEmblemImg = isDrawableImage(emblemImg);

  // Layer 0: Aura & watermark
  ctx.save();
  if (tierColor) {
    ctx.globalAlpha = hasBaseImg ? 0.12 : 0.25;
    ctx.fillStyle = tierColor;
    ctx.fillRect(16, 16, 224, 224);
  }
  if (hasEmblemImg) {
    ctx.globalAlpha = 0.78;
    ctx.drawImage(emblemImg, 184, 18, 52, 52);
  }
  ctx.restore();
  layersDrawn.push("aura_and_watermark");

  // Layer 1: Archetype base body + skin tone shading
  const shoulderW = archetype === "slugger" || archetype === "fireballer" ? 136 : archetype === "speedster" ? 112 : 124;
  const shoulderX = Math.round(128 - shoulderW / 2);
  if (hasBaseImg) {
    ctx.drawImage(baseSpriteImg, 12, 12, 232, 232);
  } else {
    // Neck, face block, arms
    ctx.fillStyle = skin.shadow;
    ctx.fillRect(112, 98, 32, 24);
    ctx.fillStyle = skin.mid;
    ctx.fillRect(92, 42, 72, 62);
    ctx.fillStyle = skin.highlight;
    ctx.fillRect(100, 48, 56, 46);
    // Arms
    ctx.fillStyle = skin.mid;
    ctx.fillRect(shoulderX - 14, 128, 18, 76);
    ctx.fillRect(shoulderX + shoulderW - 4, 128, 18, 76);
    // Legs if fullbody
    if (pose === "fullbody_front") {
      ctx.fillStyle = "#F1F5F9";
      ctx.fillRect(94, 198, 28, 42);
      ctx.fillRect(134, 198, 28, 42);
    }
  }
  layersDrawn.push("archetype_base_body");

  // Layer 2: Club jersey base & cap base + uniform pattern
  const jerseyColor = isHome ? pal.primary : (pal.awayJerseyBase || "#E2E8F0");
  const accentColor = pal.primary || "#1E6BD6";
  if (hasMaskImg && hasBaseImg) {
    const tintCanvas = makeCanvas(256, 256);
    const tintCtx = tintCanvas.getContext("2d");
    tintCtx.imageSmoothingEnabled = false;
    tintCtx.clearRect(0, 0, 256, 256);
    tintCtx.drawImage(jerseyMaskImg, 12, 12, 232, 232);
    tintCtx.globalCompositeOperation = "multiply";
    tintCtx.fillStyle = accentColor;
    tintCtx.fillRect(12, 12, 232, 232);
    tintCtx.globalCompositeOperation = "destination-in";
    tintCtx.drawImage(jerseyMaskImg, 12, 12, 232, 232);
    ctx.drawImage(tintCanvas, 0, 0);
  } else if (!hasBaseImg) {
    ctx.fillStyle = jerseyColor;
    ctx.fillRect(shoulderX, 118, shoulderW, pose === "fullbody_front" ? 84 : 120);
    const pat = pal.uniformPattern || "solid";
    if (pat === "pinstripe") {
      ctx.fillStyle = isHome ? (pal.secondary || "#0F172A") : pal.primary;
      for (let x = shoulderX + 8; x < shoulderX + shoulderW - 6; x += 12) {
        ctx.fillRect(x, 122, 3, pose === "fullbody_front" ? 78 : 112);
      }
    } else if (pat === "shoulder_trim") {
      ctx.fillStyle = pal.secondary || "#0F172A";
      ctx.fillRect(shoulderX, 118, shoulderW, 18);
    } else if (pat === "classic_two_tone") {
      ctx.fillStyle = pal.secondary || "#1E293B";
      ctx.fillRect(shoulderX, 118, 22, 56);
      ctx.fillRect(shoulderX + shoulderW - 22, 118, 22, 56);
    }
    ctx.fillStyle = pal.capCrown || pal.primary;
    ctx.fillRect(88, 22, 80, 28);
    ctx.fillStyle = pal.accent || "#FACC15";
    ctx.fillRect(122, 28, 12, 12);
  }
  layersDrawn.push("club_jersey_and_cap_base");

  // Layer 3: Club trim, cap visor, undershirt, belt, socks
  if (!hasBaseImg) {
    ctx.fillStyle = pal.capVisor || pal.secondary;
    ctx.fillRect(84, 44, 96, 8);
    ctx.fillStyle = pal.secondary || "#0F172A";
    ctx.fillRect(108, 116, 40, 12);
    ctx.fillRect(shoulderX - 14, 152, 16, 42);
    ctx.fillRect(shoulderX + shoulderW - 2, 152, 16, 42);
    ctx.fillStyle = pal.accent || "#FACC15";
    ctx.fillRect(shoulderX, 118, shoulderW, 5);
    if (pose === "fullbody_front") {
      ctx.fillStyle = pal.secondary || "#0F172A";
      ctx.fillRect(92, 192, 72, 8);
      ctx.fillStyle = pal.primary;
      ctx.fillRect(94, 226, 28, 16);
      ctx.fillRect(134, 226, 28, 16);
      ctx.fillStyle = pal.accent || "#FACC15";
      ctx.fillRect(94, 230, 28, 4);
      ctx.fillRect(134, 230, 28, 4);
    }
  } else {
    // Crisp uniform accent trim stripe at bottom corners when SDXL sprite is active
    ctx.fillStyle = pal.primary;
    ctx.fillRect(16, 234, 224, 6);
    ctx.fillStyle = pal.accent || "#FACC15";
    ctx.fillRect(16, 240, 224, 4);
  }
  layersDrawn.push("club_trim_belt_socks");

  // Layer 4: Pixel jersey number (luminance-guarded contrast on dark/light jerseys; centered on torso mask)
  const effectiveJerseyBg = (hasBaseImg && hasMaskImg) ? accentColor : jerseyColor;
  const isDarkJersey = colorLuminance(effectiveJerseyBg) < 145;
  const numFill = isDarkJersey
    ? "#F8FAFC"
    : (pal.primary && colorLuminance(pal.primary) < 145 ? pal.primary : "#0F172A");
  const numStroke = isDarkJersey ? "#09090B" : "#F8FAFC";
  const CHEST_ANCHORS = {
    slugger: [133, 126],
    speedster: [130, 124],
    two_way: [125, 114],
    fireballer: [128, 118],
    finesse_pit: [131, 122],
    technician: [127, 118],
  };
  const effectiveNumScale = hasBaseImg ? (isDevThreeDigit ? 0.52 : 0.62) : numberScale;
  const [chestX, chestY] = CHEST_ANCHORS[archetype] || [128, 120];
  const numCenterX = hasBaseImg ? chestX : (pose === "closeup_chest" ? 132 : 128);
  const numTopY = hasBaseImg ? chestY : (pose === "closeup_chest" ? 148 : 134);
  drawPixelNumber(ctx, num, numCenterX, numTopY, effectiveNumScale, numFill, numStroke);
  layersDrawn.push("pixel_jersey_number");

  // Layer 5: Face, stage-overridden hair, and accessories
  if (!hasBaseImg) {
    ctx.fillStyle = "#1E1B18";
    if (effectiveHair === "hs_buzz" || effectiveHair === "mil_buzz") {
      ctx.fillRect(90, 48, 8, 20);
      ctx.fillRect(158, 48, 8, 20);
    } else if (effectiveHair === "long_flow") {
      ctx.fillRect(84, 48, 12, 50);
      ctx.fillRect(160, 48, 12, 50);
    } else {
      ctx.fillRect(88, 48, 10, 32);
      ctx.fillRect(158, 48, 10, 32);
    }
    ctx.fillStyle = "#0F172A";
    ctx.fillRect(108, 66, 8, 10);
    ctx.fillRect(140, 66, 8, 10);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(110, 68, 3, 3);
    ctx.fillRect(142, 68, 3, 3);
    ctx.fillStyle = skin.shadow;
    ctx.fillRect(118, 88, 20, 4);

    if (accessory === "eyeblack") {
      ctx.fillStyle = "#09090B";
      ctx.fillRect(106, 78, 12, 4);
      ctx.fillRect(138, 78, 12, 4);
    } else if (accessory === "goggles") {
      ctx.fillStyle = "#38BDF8";
      ctx.fillRect(102, 62, 20, 14);
      ctx.fillRect(134, 62, 20, 14);
      ctx.fillStyle = "#0F172A";
      ctx.fillRect(122, 66, 12, 4);
    } else if (accessory === "necklace") {
      ctx.fillStyle = "#FACC15";
      ctx.fillRect(114, 114, 28, 4);
    }
  }
  layersDrawn.push("face_hair_and_accessories");

  canvas._layersDrawn = layersDrawn;
  canvas._hairResolved = effectiveHair;
  canvas._numberScale = numberScale;
  return canvas;
}
