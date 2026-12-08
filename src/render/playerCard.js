// 6-Tier Evolvable Player Card Renderer (normal -> rare -> special -> elite -> black -> signature)
// Respects prefers-reduced-motion before enabling 3D pointer tilt.

import { getMasterDb, localizedField } from "../data/dataLoader.js";
import { overallScore } from "../systems/player.js";
import { compositePlayerSpriteCanvas } from "./uniformCompositor.js";
import {
  hasClubEmblemAsset,
  getClubEmblemAsset,
  getSpriteAndMaskAssets,
  loadCachedBrowserImage,
} from "../assets/manifest.js";

const DEFAULT_TIERS = [
  {
    tier: "normal",
    labelKo: "노말",
    labelEn: "NORMAL",
    minOvr: 0,
    maxOvr: 74,
    cssSpec: {
      border: "2px solid #64748B",
      backgroundGradient: "linear-gradient(145deg, #1E293B 0%, #334155 100%)",
      boxShadow: "0 4px 10px rgba(15, 23, 42, 0.45)",
      ovrBadgeColor: "#CBD5E1",
      maxTiltDeg: 0,
      showMascotWatermark: false,
    },
  },
  {
    tier: "rare",
    labelKo: "레어",
    labelEn: "RARE",
    minOvr: 75,
    maxOvr: 99,
    cssSpec: {
      border: "2px solid #3B82F6",
      backgroundGradient: "linear-gradient(145deg, #0F172A 0%, #1D4ED8 65%, #1E3A8A 100%)",
      boxShadow: "0 0 14px rgba(59, 130, 246, 0.40)",
      ovrBadgeColor: "#60A5FA",
      maxTiltDeg: 4,
      showMascotWatermark: false,
    },
  },
  {
    tier: "special",
    labelKo: "스페셜",
    labelEn: "SPECIAL",
    minOvr: 100,
    maxOvr: 129,
    cssSpec: {
      border: "2px solid #10B981",
      backgroundGradient: "linear-gradient(145deg, #064E3B 0%, #047857 55%, #94A3B8 100%)",
      boxShadow: "0 0 18px rgba(16, 185, 129, 0.50)",
      ovrBadgeColor: "#34D399",
      maxTiltDeg: 6,
      showMascotWatermark: true,
    },
  },
  {
    tier: "elite",
    labelKo: "엘리트",
    labelEn: "ELITE",
    minOvr: 130,
    maxOvr: 169,
    cssSpec: {
      border: "3px solid #EF4444",
      backgroundGradient: "linear-gradient(145deg, #450A0A 0%, #B91C1C 55%, #7F1D1D 100%)",
      boxShadow: "0 0 24px rgba(239, 68, 68, 0.65)",
      ovrBadgeColor: "#FCA5A5",
      maxTiltDeg: 9,
      showMascotWatermark: true,
    },
  },
  {
    tier: "black",
    labelKo: "블랙",
    labelEn: "BLACK",
    minOvr: 170,
    maxOvr: 219,
    cssSpec: {
      border: "3px solid #D97706",
      backgroundGradient: "linear-gradient(145deg, #09090B 0%, #18181B 60%, #78350F 100%)",
      boxShadow: "0 0 30px rgba(245, 158, 11, 0.60)",
      ovrBadgeColor: "#FACC15",
      maxTiltDeg: 12,
      showMascotWatermark: true,
    },
  },
  {
    tier: "signature",
    labelKo: "시그니처",
    labelEn: "SIGNATURE",
    minOvr: 220,
    maxOvr: 999,
    cssSpec: {
      border: "3px solid #FDE047",
      backgroundGradient: "conic-gradient(from 135deg at 50% 50%, #0F172A, #3B0764, #B91C1C, #D97706, #065F46, #1D4ED8, #0F172A)",
      boxShadow: "0 0 38px rgba(250, 204, 21, 0.85)",
      ovrBadgeColor: "#FEF08A",
      maxTiltDeg: 15,
      showMascotWatermark: true,
    },
  },
];

function computeCardOvr(player) {
  if (!player) return 50;
  const bVals = player.batter ? Object.values(player.batter).map(Number).filter(Number.isFinite) : [];
  const pVals = player.pitcher ? Object.values(player.pitcher).map(Number).filter(Number.isFinite) : [];
  const avgB = bVals.length ? bVals.reduce((a, b) => a + b, 0) / bVals.length : 0;
  const avgP = pVals.length ? pVals.reduce((a, b) => a + b, 0) / pVals.length : 0;
  const rawMax = Math.max(avgB, avgP);
  return Math.round(rawMax || overallScore(player));
}

export function getCardTierSpec(player, db = null) {
  const resolvedDb = db || getMasterDb();
  const tiers = resolvedDb?.visuals?.cardTiers?.length ? resolvedDb.visuals.cardTiers : DEFAULT_TIERS;
  const awards = Array.isArray(player?.awards) ? player.awards : [];
  const hasSignatureAward = awards.some((a) => /mvp|hall|retired|cy/i.test(String(a?.key ?? a))) || Boolean(player?.isRetiredNumberInducted);

  if (hasSignatureAward) {
    return tiers[tiers.length - 1];
  }

  const ovr = computeCardOvr(player);
  const found = tiers.find((t) => ovr >= t.minOvr && ovr <= t.maxOvr);
  return found || tiers[0];
}

export function renderPlayerCardElement({
  player,
  club = null,
  tierSpec = null,
  nemesisCount = 0,
  locale = "en",
  doc = globalThis.document,
  reducedMotion = null,
} = {}) {
  const d = doc;
  const spec = tierSpec || getCardTierSpec(player);
  const ovr = computeCardOvr(player);
  const preferReduced = reducedMotion != null
    ? Boolean(reducedMotion)
    : Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  const maxTilt = preferReduced ? 0 : Number(spec?.cssSpec?.maxTiltDeg ?? 0);

  const root = d.createElement("article");
  root.className = `nir-player-card tier-${spec.tier}`;
  root.dataset.tier = spec.tier;
  root.dataset.tiltEnabled = maxTilt > 0 ? "1" : "0";
  root.style.setProperty("--card-border", spec.cssSpec.border);
  root.style.setProperty("--card-bg", spec.cssSpec.backgroundGradient);
  root.style.setProperty("--card-shadow", spec.cssSpec.boxShadow);
  root.style.setProperty("--card-ovr-color", spec.cssSpec.ovrBadgeColor);

  const header = d.createElement("header");
  header.className = "nir-card-header";
  const tierLabel = locale === "ko" ? (spec.labelKo || spec.tier) : (spec.labelEn || spec.tier.toUpperCase());
  const tierBadge = d.createElement("span");
  const plaque = player?.succeededPlaque;
  if (plaque) {
    tierBadge.className = "nir-card-tier nir-card-heir";
    tierBadge.textContent = locale === "ko"
      ? `${tierLabel} · 👑 #${player?.jerseyNumber ?? 7} 계승`
      : `${tierLabel} · 👑 #${player?.jerseyNumber ?? 7} Heir`;
    const pastName = plaque.playerName || (locale === "ko" ? "선대 레전드" : "Club Legend");
    const pastWar = plaque.careerWar != null ? plaque.careerWar : "-";
    tierBadge.title = locale === "ko"
      ? `선대 레전드 ${pastName} (통산 WAR ${pastWar})의 영구결번 계승`
      : `Inherited retired #${player?.jerseyNumber ?? 7} from ${pastName} (Career WAR ${pastWar})`;
  } else {
    tierBadge.className = "nir-card-tier";
    tierBadge.textContent = `${tierLabel} · #${player?.jerseyNumber ?? 7}`;
  }

  const ovrBadge = d.createElement("strong");
  ovrBadge.className = "nir-card-ovr";
  ovrBadge.textContent = `OVR ${ovr}`;
  header.appendChild(tierBadge);
  header.appendChild(ovrBadge);
  root.appendChild(header);

  const db = getMasterDb();
  const pal = club?.id ? db?.visuals?.palettesByClubId?.[club.id] : null;
  const { spriteSrc, maskSrc } = getSpriteAndMaskAssets(player?.archetype, "card");
  const emblemSrc = hasClubEmblemAsset(club?.id) ? getClubEmblemAsset(club.id) : null;

  let canvas = null;
  let spriteImg = null;
  let maskImg = null;
  let emblemImg = null;

  const drawComposite = (targetCanvas = null) =>
    compositePlayerSpriteCanvas({
      player,
      club,
      clubPalette: pal,
      isHome: true,
      jerseyNumber: player?.jerseyNumber ?? 7,
      pose: "closeup_chest",
      baseSpriteImg: spriteImg,
      jerseyMaskImg: maskImg,
      emblemImg,
      existingCanvas: targetCanvas,
      tierColor: spec.cssSpec.ovrBadgeColor,
      canvasFactory: d ? (w, h) => {
        const c = d.createElement("canvas");
        c.width = w;
        c.height = h;
        return c;
      } : null,
    });

  spriteImg = loadCachedBrowserImage(spriteSrc, () => { if (canvas) drawComposite(canvas); });
  maskImg = loadCachedBrowserImage(maskSrc, () => { if (canvas) drawComposite(canvas); });
  emblemImg = emblemSrc ? loadCachedBrowserImage(emblemSrc, () => { if (canvas) drawComposite(canvas); }) : null;

  canvas = drawComposite(null);
  canvas.className = "nir-card-portrait pixel-canvas";
  root.appendChild(canvas);

  const footer = d.createElement("div");
  footer.className = "nir-card-footer";
  const nameEl = d.createElement("div");
  nameEl.className = "nir-card-name";
  nameEl.textContent = player?.name || "Rookie";

  const clubName = localizedField(club, "name", locale) || player?.teamName || "Free Agent";
  const handKey = player?.hand || "right";
  const HAND_LABELS_KO = { right: "우투우타", left: "좌투좌타", mixed: "우투좌타", lefty_rb: "좌투우타" };
  const HAND_LABELS_EN = { right: "R/R", left: "L/L", mixed: "R/L", lefty_rb: "L/R" };
  const handLabel = locale === "ko"
    ? (HAND_LABELS_KO[handKey] || HAND_LABELS_KO.right)
    : (HAND_LABELS_EN[handKey] || HAND_LABELS_EN.right);

  const subEl = d.createElement("div");
  subEl.className = "nir-card-sub";
  const clubSpan = d.createElement("span");
  clubSpan.textContent = `${clubName} · `;
  const handSpan = d.createElement("span");
  handSpan.className = "nir-card-hand";
  handSpan.dataset.cardHand = handKey;
  handSpan.textContent = handLabel;
  subEl.appendChild(clubSpan);
  subEl.appendChild(handSpan);
  if (nemesisCount > 0) {
    const rivalSpan = d.createElement("span");
    rivalSpan.textContent = ` · ${locale === "ko" ? `전생 숙적 ${nemesisCount}` : `Past Rivals ${nemesisCount}`}`;
    rivalSpan.title = locale === "ko" ? "전생에서 넘어온 설욕 대상 수" : "Past-life rivals carried over to avenge";
    subEl.appendChild(rivalSpan);
  }

  footer.appendChild(nameEl);
  footer.appendChild(subEl);
  root.appendChild(footer);

  if (maxTilt > 0) {
    root.addEventListener("pointermove", (ev) => {
      const rect = root.getBoundingClientRect?.();
      if (!rect || !rect.width || !rect.height) return;
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
      const rx = (-ny * maxTilt).toFixed(2);
      const ry = (nx * maxTilt).toFixed(2);
      root.style.transform = `perspective(600px) rotateX(${rx}deg) rotateY(${ry}deg)`;
    });
    root.addEventListener("pointerleave", () => {
      root.style.transform = "";
    });
  }

  return root;
}
