import { TOURNAMENT_GEAR_ACHIEVEMENTS } from "./tournamentGear.js";

export const GEAR_SLOTS = ["bat", "glove", "cleats", "helmet", "uniform", "accessory"];

export const GEAR_SLOT_LABELS = {
  bat: { ko: "🏏 배트", en: "🏏 Bat" },
  glove: { ko: "🧤 글러브", en: "🧤 Glove" },
  cleats: { ko: "👟 스파이크", en: "👟 Cleats" },
  helmet: { ko: "🪖 헬멧", en: "🪖 Helmet" },
  uniform: { ko: "👕 유니폼", en: "👕 Uniform" },
  accessory: { ko: "🎖️ 액세서리", en: "🎖️ Accessory" },
};

export const RECORD_TROPHY_GEAR = {
  TROPHY_30HR_BAT: {
    id: "TROPHY_30HR_BAT",
    gearType: "bat",
    icon: "assets/img/icons/trophy_30hr_bat.webp",
    nameKo: "30홈런 커스텀 배트",
    nameEn: "30-HR Custom Bat",
    descKo: "파워 +3 (영구·내구도 무제한)",
    descEn: "Power +3 (Permanent)",
    effect: { powerBonus: 3 },
  },
  TROPHY_15W_BALL: {
    id: "TROPHY_15W_BALL",
    gearType: "accessory",
    icon: "assets/img/icons/trophy_15w_ball.webp",
    nameKo: "15승 에이스 기념구",
    nameEn: "15-Win Ace Game Ball",
    descKo: "구속 +2 · 제구 +2 (영구)",
    descEn: "Velocity +2, Control +2 (Permanent)",
    effect: { velocityBonus: 2, controlBonus: 2 },
  },
  TROPHY_300HR_PLATE: {
    id: "TROPHY_300HR_PLATE",
    gearType: "accessory",
    icon: "assets/img/icons/trophy_300hr_plate.webp",
    nameKo: "300홈런 골든 플레이트",
    nameEn: "300-HR Golden Plate",
    descKo: "파워 +4 · 컨택 +2 (영구)",
    descEn: "Power +4, Contact +2 (Permanent)",
    effect: { powerBonus: 4, contactBonus: 2 },
  },
  TROPHY_200W_GLOVE: {
    id: "TROPHY_200W_GLOVE",
    gearType: "glove",
    icon: "assets/img/icons/trophy_200w_glove.webp",
    nameKo: "200승 다이아 글러브",
    nameEn: "200-Win Diamond Glove",
    descKo: "구속 +3 · 제구 +3 · 변화구 +2 (영구)",
    descEn: "VEL+3, CTRL+3, BRK+2 (Permanent)",
    effect: { velocityBonus: 3, controlBonus: 3, breakingBonus: 2 },
  },
  TROPHY_MLB_PASS: {
    id: "TROPHY_MLB_PASS",
    gearType: "accessory",
    icon: "assets/img/icons/trophy_mlb_pass.webp",
    nameKo: "메이저 플래티넘 패스",
    nameEn: "MLB Platinum Pass",
    descKo: "올 스탯 +2 (영구)",
    descEn: "All Stats +2 (Permanent)",
    effect: { contactBonus: 2, powerBonus: 2, eyeBonus: 2, speedBonus: 2, defenseBonus: 2, velocityBonus: 2, controlBonus: 2, breakingBonus: 2, mentalBonus: 2 },
  },
  TROPHY_TRIPLE_CROWN: {
    id: "TROPHY_TRIPLE_CROWN",
    gearType: "accessory",
    icon: "assets/img/icons/trophy_triple_crown.webp",
    nameKo: "3국 정복 트로피",
    nameEn: "3-League Trophy",
    descKo: "올 스탯 +3 · 훈련 효율 +5% (영구)",
    descEn: "All Stats +3, Train +5% (Permanent)",
    effect: { contactBonus: 3, powerBonus: 3, eyeBonus: 3, speedBonus: 3, defenseBonus: 3, velocityBonus: 3, controlBonus: 3, breakingBonus: 3, mentalBonus: 3, trainEfficiencyPct: 5 },
  },
  TROPHY_HOF_RING: {
    id: "TROPHY_HOF_RING",
    gearType: "accessory",
    icon: "assets/img/icons/trophy_hof_ring.webp",
    nameKo: "명예의 전당 링",
    nameEn: "Hall of Fame Ring",
    descKo: "올 스탯 +4 · 훈련 효율 +5% (영구)",
    descEn: "All Stats +4, Train +5% (Permanent)",
    effect: { contactBonus: 4, powerBonus: 4, eyeBonus: 4, speedBonus: 4, defenseBonus: 4, velocityBonus: 4, controlBonus: 4, breakingBonus: 4, mentalBonus: 4, trainEfficiencyPct: 5 },
  },
};

const TROPHY_GEAR_BY_ID = new Map([
  ...TOURNAMENT_GEAR_ACHIEVEMENTS.map(({ trophy }) => trophy),
  ...Object.values(RECORD_TROPHY_GEAR),
].map((trophy) => [trophy.id, trophy]));

export function getTrophyGearById(id) {
  return TROPHY_GEAR_BY_ID.get(id) ?? null;
}

export function getGearSlot(trophy) {
  return GEAR_SLOTS.includes(trophy?.gearType) ? trophy.gearType : null;
}

export function normalizeEquippedGear(equippedGear, ownedIds = []) {
  const equipped = Object.fromEntries(GEAR_SLOTS.map((slot) => [slot, null]));
  if (equippedGear !== undefined) {
    for (const slot of GEAR_SLOTS) {
      const id = equippedGear?.[slot];
      if (ownedIds.includes(id) && getGearSlot(getTrophyGearById(id)) === slot) {
        equipped[slot] = id;
      }
    }
    return equipped;
  }

  // Older saves have no equipment map. Within a slot, the first earned item wins a tie.
  const bestScores = {};
  for (const id of ownedIds) {
    const trophy = getTrophyGearById(id);
    const slot = getGearSlot(trophy);
    if (!slot) continue;
    const score = Object.values(trophy.effect).reduce(
      (total, value) => total + (Number.isFinite(value) ? value : 0),
      0
    );
    if (score > (bestScores[slot] ?? -Infinity)) {
      bestScores[slot] = score;
      equipped[slot] = id;
    }
  }
  return equipped;
}
