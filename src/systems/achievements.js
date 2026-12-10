// 회차(메타) 업적 14종 + 영구 트로피 장비 보상 + 유료 고급 훈련 4종.
//
// 설계 원칙:
//   - 회차 누적 마일스톤(2회차 재능 슬롯 +1, 5회차 누적 +2, 10회차 전 스탯 상한 +5)은
//     기존 회귀 상점 permanentPurchases 와 독립 계산(Single Source of Truth)하여 충돌 방지.
//   - 업적/이벤트로 획득한 영구 트로피 장비는 내구도 소모 없이 전 회차에 자동 적용.
//   - 유료 고급 훈련은 보유 자금(만원 / 만$)을 소모해 스탯·회복·명성을 가속.

import { state, pushLog, pushToast } from "../state.js";
import { addBalance, saveRegressionMeta } from "./regression.js";
import { BATTER_STATS, PITCHER_STATS, getPlayerStatCap, addFame } from "./player.js";
import { getLocale } from "../i18n/index.js";
import { TOURNAMENT_GEAR_ACHIEVEMENTS } from "../data/tournamentGear.js";
import { enqueueGearAcquired } from "./gearAcquired.js";

const POSTSEASON_KEYS = new Set([
  "kbo_wc", "kbo_spo", "kbo_po", "kbo_ks",
  "npb_cs1", "npb_cs2", "npb_js",
  "mlb_wc", "mlb_ds", "mlb_cs", "mlb_ws",
]);

function makeTournamentAchievement(def) {
  const tk = def.tournamentKey;
  const isPs = POSTSEASON_KEYS.has(tk);
  return {
    ...def,
    rewardType: "trophy_gear",
    check: ({ player }) => {
      if (!player) return false;
      if (isPs && (player.postseasonWins ?? []).includes(tk)) return true;
      return (player.tournamentHistory ?? []).some((r) => r?.tournamentKey === tk && r?.result === "champion");
    },
  };
}

function isMlbStage(stage) {
  return stage === "mlb" || stage === "mlb_aaa" || stage === "mlb_aa" || stage === "mlb_a";
}

export const META_ACHIEVEMENTS = [
  {
    id: "ACH_RUN_01",
    category: "runs",
    nameKo: "첫 번째 9회말",
    nameEn: "First 9th Inning",
    condKo: "첫 커리어 완주 (첫 환생 보너스)",
    condEn: "Complete your 1st career run",
    rewardType: "rp",
    rewardValue: 100,
    rewardKo: "회귀 포인트 +100 RP",
    rewardEn: "+100 Rebirth Points",
    check: ({ meta }) => (meta?.runs ?? 0) >= 1,
  },
  {
    id: "ACH_RUN_02",
    category: "runs",
    nameKo: "두 번째 9회말",
    nameEn: "2nd Run Complete",
    condKo: "커리어 2회 완주",
    condEn: "Complete 2 career runs",
    rewardType: "talent_slot",
    rewardValue: 1,
    rewardKo: "재능 슬롯 +1 (영구)",
    rewardEn: "Talent Slot +1 (Permanent)",
    check: ({ meta }) => (meta?.runs ?? 0) >= 2,
  },
  {
    id: "ACH_RUN_05",
    category: "runs",
    nameKo: "다섯 번의 환생",
    nameEn: "5th Run Complete",
    condKo: "커리어 5회 완주",
    condEn: "Complete 5 career runs",
    rewardType: "talent_slot",
    rewardValue: 1,
    rewardKo: "재능 슬롯 +1 (누적 +2)",
    rewardEn: "Talent Slot +1 (Total +2)",
    check: ({ meta }) => (meta?.runs ?? 0) >= 5,
  },
  {
    id: "ACH_RUN_10",
    category: "runs",
    nameKo: "윤회의 전설",
    nameEn: "10th Run Legend",
    condKo: "커리어 10회 완주",
    condEn: "Complete 10 career runs",
    rewardType: "stat_cap",
    rewardValue: 5,
    rewardKo: "전 능력치 상한 +5 (영구)",
    rewardEn: "All Stat Caps +5 (Permanent)",
    check: ({ meta }) => (meta?.runs ?? 0) >= 10,
  },
  ...TOURNAMENT_GEAR_ACHIEVEMENTS.map(makeTournamentAchievement),
  {
    id: "ACH_PRO_DEBUT",
    category: "career",
    nameKo: "프로 1군 데뷔",
    nameEn: "Pro 1st-Team Debut",
    condKo: "KBO 1군 무대 진입",
    condEn: "Reach KBO 1st Team",
    rewardType: "rp",
    rewardValue: 150,
    rewardKo: "회귀 포인트 +150 RP",
    rewardEn: "+150 Rebirth Points",
    check: ({ player }) => player?.stage === "pro1" || (player?.careerHistory ?? []).some((h) => h?.stage === "pro1"),
  },
  {
    id: "ACH_HR_30",
    category: "record",
    nameKo: "거포의 증명 (30홈런)",
    nameEn: "30-HR Slugger",
    condKo: "단일 시즌 30홈런 달성",
    condEn: "Hit 30 HRs in a single season",
    rewardType: "trophy_gear",
    trophy: {
      id: "TROPHY_30HR_BAT",
      icon: "assets/img/icons/trophy_30hr_bat.webp",
      nameKo: "30홈런 커스텀 배트",
      nameEn: "30-HR Custom Bat",
      descKo: "파워 +3 (영구·내구도 무제한)",
      descEn: "Power +3 (Permanent)",
      effect: { powerBonus: 3 },
    },
    rewardKo: "영구 장비: 30홈런 커스텀 배트 (파워 +3)",
    rewardEn: "Permanent Gear: 30-HR Bat (Power +3)",
    check: ({ player }) => (player?.seasonStats?.hr ?? 0) >= 30 || (player?.careerHistory ?? []).some((h) => (h?.stats?.hr ?? 0) >= 30),
  },
  {
    id: "ACH_W_15",
    category: "record",
    nameKo: "에이스의 품격 (15승)",
    nameEn: "15-Win Ace",
    condKo: "단일 시즌 15승 달성",
    condEn: "Record 15 wins in a single season",
    rewardType: "trophy_gear",
    trophy: {
      id: "TROPHY_15W_BALL",
      icon: "assets/img/icons/trophy_15w_ball.webp",
      nameKo: "15승 에이스 기념구",
      nameEn: "15-Win Ace Game Ball",
      descKo: "구속 +2 · 제구 +2 (영구)",
      descEn: "Velocity +2, Control +2 (Permanent)",
      effect: { velocityBonus: 2, controlBonus: 2 },
    },
    rewardKo: "영구 장비: 15승 기념구 (구속+2·제구+2)",
    rewardEn: "Permanent Gear: 15-Win Ball (VEL+2, CTRL+2)",
    check: ({ player }) => (player?.seasonStats?.w ?? 0) >= 15 || (player?.careerHistory ?? []).some((h) => (h?.stats?.w ?? 0) >= 15),
  },
  {
    id: "ACH_HR_300",
    category: "record",
    nameKo: "통산 300홈런",
    nameEn: "Career 300 Home Runs",
    condKo: "한 커리어 통산 300홈런 달성",
    condEn: "Reach 300 career HRs",
    rewardType: "trophy_gear",
    trophy: {
      id: "TROPHY_300HR_PLATE",
      icon: "assets/img/icons/trophy_300hr_plate.webp",
      nameKo: "300홈런 골든 플레이트",
      nameEn: "300-HR Golden Plate",
      descKo: "파워 +4 · 컨택 +2 (영구)",
      descEn: "Power +4, Contact +2 (Permanent)",
      effect: { powerBonus: 4, contactBonus: 2 },
    },
    rewardKo: "영구 장비: 골든 플레이트 (파워+4·컨택+2)",
    rewardEn: "Permanent Gear: Golden Plate (PWR+4, CON+2)",
    check: ({ player }) => ((player?.careerStats?.hr ?? 0) + (player?.seasonStats?.hr ?? 0)) >= 300,
  },
  {
    id: "ACH_W_200",
    category: "record",
    nameKo: "통산 200승",
    nameEn: "Career 200 Wins",
    condKo: "한 커리어 통산 200승 달성",
    condEn: "Reach 200 career wins",
    rewardType: "trophy_gear",
    trophy: {
      id: "TROPHY_200W_GLOVE",
      icon: "assets/img/icons/trophy_200w_glove.webp",
      nameKo: "200승 다이아 글러브",
      nameEn: "200-Win Diamond Glove",
      descKo: "구속 +3 · 제구 +3 · 변화구 +2 (영구)",
      descEn: "VEL+3, CTRL+3, BRK+2 (Permanent)",
      effect: { velocityBonus: 3, controlBonus: 3, breakingBonus: 2 },
    },
    rewardKo: "영구 장비: 다이아 글러브 (투수 +8)",
    rewardEn: "Permanent Gear: Diamond Glove (Pitching +8)",
    check: ({ player }) => ((player?.careerStats?.w ?? 0) + (player?.seasonStats?.w ?? 0)) >= 200,
  },
  {
    id: "ACH_NPB",
    category: "overseas",
    nameKo: "현해탄을 넘어 (NPB)",
    nameEn: "NPB Challenge",
    condKo: "일본프로야구(NPB) 진출",
    condEn: "Sign with an NPB club",
    rewardType: "rp",
    rewardValue: 300,
    rewardKo: "회귀 포인트 +300 RP",
    rewardEn: "+300 Rebirth Points",
    check: ({ player }) => ["npb", "npb2"].includes(player?.stage) || (player?.careerHistory ?? []).some((h) => ["npb", "npb2"].includes(h?.stage)),
  },
  {
    id: "ACH_MLB",
    category: "overseas",
    nameKo: "꿈의 무대 (MLB)",
    nameEn: "Major Leaguer",
    condKo: "메이저리그(MLB) 1군 데뷔",
    condEn: "Reach the MLB Majors",
    rewardType: "trophy_gear",
    trophy: {
      id: "TROPHY_MLB_PASS",
      icon: "assets/img/icons/trophy_mlb_pass.webp",
      nameKo: "메이저 플래티넘 패스",
      nameEn: "MLB Platinum Pass",
      descKo: "올 스탯 +2 (영구)",
      descEn: "All Stats +2 (Permanent)",
      effect: { contactBonus: 2, powerBonus: 2, eyeBonus: 2, speedBonus: 2, defenseBonus: 2, velocityBonus: 2, controlBonus: 2, breakingBonus: 2, mentalBonus: 2 },
    },
    rewardKo: "영구 장비: 메이저 패스 (올 스탯 +2)",
    rewardEn: "Permanent Gear: MLB Pass (All +2)",
    check: ({ player }) => player?.stage === "mlb" || (player?.careerHistory ?? []).some((h) => h?.stage === "mlb"),
  },
  {
    id: "ACH_TRIPLE_LEAGUE",
    category: "overseas",
    nameKo: "한·일·미 3국 정복",
    nameEn: "3-League Conqueror",
    condKo: "KBO · NPB · MLB 3개 리그 모두 경험",
    condEn: "Play in KBO, NPB, and MLB",
    rewardType: "trophy_gear",
    trophy: {
      id: "TROPHY_TRIPLE_CROWN",
      icon: "assets/img/icons/trophy_triple_crown.webp",
      nameKo: "3국 정복 트로피",
      nameEn: "3-League Trophy",
      descKo: "올 스탯 +3 · 훈련 효율 +5% (영구)",
      descEn: "All Stats +3, Train +5% (Permanent)",
      effect: { contactBonus: 3, powerBonus: 3, eyeBonus: 3, speedBonus: 3, defenseBonus: 3, velocityBonus: 3, controlBonus: 3, breakingBonus: 3, mentalBonus: 3, trainEfficiencyPct: 5 },
    },
    rewardKo: "영구 장비: 3국 트로피 (올+3·훈련+5%)",
    rewardEn: "Permanent Gear: 3-League Trophy",
    check: ({ player }) => {
      const stages = new Set([player?.stage, ...(player?.careerHistory ?? []).map((h) => h?.stage)].filter(Boolean));
      const hasKbo = stages.has("pro1") || stages.has("pro2");
      const hasNpb = stages.has("npb") || stages.has("npb2");
      const hasMlb = stages.has("mlb") || stages.has("mlb_aaa") || stages.has("mlb_aa") || stages.has("mlb_a");
      return hasKbo && hasNpb && hasMlb;
    },
  },
  {
    id: "ACH_RIVAL_REVENGE",
    category: "story",
    nameKo: "전생의 설욕",
    nameEn: "Nemesis Avenged",
    condKo: "전생 숙적에게 설욕 성공",
    condEn: "Avenge a past-life nemesis",
    rewardType: "rp",
    rewardValue: 250,
    rewardKo: "회귀 포인트 +250 RP",
    rewardEn: "+250 Rebirth Points",
    check: ({ meta }) => Object.values(meta?.nemesisLedger ?? {}).some((e) => Boolean(e?.avenged) || (e?.avengedCount ?? 0) > 0),
  },
  {
    id: "ACH_HOF",
    category: "legend",
    nameKo: "명예의 전당 헌액",
    nameEn: "Hall of Fame Inductee",
    condKo: "은퇴 후 구단 영구결번 또는 HOF 헌액",
    condEn: "Inducted into the Hall of Fame",
    rewardType: "trophy_gear",
    trophy: {
      id: "TROPHY_HOF_RING",
      icon: "assets/img/icons/trophy_hof_ring.webp",
      nameKo: "명예의 전당 링",
      nameEn: "Hall of Fame Ring",
      descKo: "올 스탯 +4 · 훈련 효율 +5% (영구)",
      descEn: "All Stats +4, Train +5% (Permanent)",
      effect: { contactBonus: 4, powerBonus: 4, eyeBonus: 4, speedBonus: 4, defenseBonus: 4, velocityBonus: 4, controlBonus: 4, breakingBonus: 4, mentalBonus: 4, trainEfficiencyPct: 5 },
    },
    rewardKo: "영구 장비: HOF 링 (올+4·훈련+5%)",
    rewardEn: "Permanent Gear: HOF Ring (All+4, Train+5%)",
    check: ({ meta }) => Object.keys(meta?.hallOfRecords ?? {}).length >= 1,
  },
];

export const PAID_TRAININGS = [
  {
    id: "TRN_PRIVATE_LAB",
    nameKo: "사설 타격/투구 센터",
    nameEn: "Private Hitting/Pitching Lab",
    descKo: "주력 스탯 +2.5 (체력 -12)",
    descEn: "Primary Stats +2.5 (STA -12)",
    costKboMan: 3000,
    costMlbUsdMan: 30,
    maxPerSeason: 12,
    weeklyLimit: 1,
  },
  {
    id: "TRN_LEGEND_1ON1",
    nameKo: "1:1 전설 코치 레슨",
    nameEn: "1-on-1 Legend Coaching",
    descKo: "핵심 2스탯 +2.0 · 명성 +8",
    descEn: "2 Core Stats +2.0 · Fame +8",
    costKboMan: 5000,
    costMlbUsdMan: 50,
    maxPerSeason: 3,
    weeklyLimit: 1,
  },
  {
    id: "TRN_TRACKMAN_BIO",
    nameKo: "트랙맨 바이오 분석",
    nameEn: "TrackMan Biomechanics",
    descKo: "선구안·제구·변화구 +2.0 · 컨디션 +5",
    descEn: "Precision Stats +2.0 · CND +5",
    costKboMan: 4000,
    costMlbUsdMan: 40,
    maxPerSeason: 10,
    weeklyLimit: 1,
  },
  {
    id: "TRN_VIP_HYPERBARIC",
    nameKo: "VIP 고압산소 회복실",
    nameEn: "VIP Hyperbaric Recovery",
    descKo: "체력 100% · 컨디션 +15 · 부상 -1주",
    descEn: "Full STA · CND +15 · Injury -1w",
    costKboMan: 2500,
    costMlbUsdMan: 25,
    maxPerSeason: 20,
    weeklyLimit: 2,
  },
];

export function getAchievementBonusTalentSlots(meta = state.regression) {
  const unlocked = meta?.unlockedItems ?? [];
  let bonus = 0;
  if (unlocked.includes("ACH_RUN_02")) bonus += 1;
  if (unlocked.includes("ACH_RUN_05")) bonus += 1;
  return bonus;
}

export function getAchievementBonusStatCap(meta = state.regression) {
  const unlocked = meta?.unlockedItems ?? [];
  return unlocked.includes("ACH_RUN_10") ? 5 : 0;
}

export function getAllTrophyGearDefs() {
  return META_ACHIEVEMENTS
    .filter((a) => a.rewardType === "trophy_gear" && a.trophy)
    .map((a) => a.trophy);
}

export function getTrophyGearById(trophyId) {
  if (!trophyId) return null;
  const hit = META_ACHIEVEMENTS.find((a) => a.trophy?.id === trophyId);
  return hit?.trophy ?? null;
}

export function getUnlockedTrophyGearList(meta = state.regression) {
  const unlockedIds = new Set(meta?.unlockedItems ?? []);
  const ownedTrophyIds = new Set(meta?.trophyGear ?? []);
  return META_ACHIEVEMENTS
    .filter((a) => a.rewardType === "trophy_gear" && a.trophy && (unlockedIds.has(a.id) || ownedTrophyIds.has(a.trophy.id)))
    .map((a) => a.trophy);
}

// 현재 회차에서 실제 적용 중인 장비 목록:
//   - 회차 시작 시 계승 선택한 1개 + 이번 회차 중 새로 최초 달성해 획득한 장비들.
//   - player.activeGearIds 가 없으면(구 세이브 호환) carryoverGear 또는 첫 보유 장비 1개만 적용.
export function getActiveTrophyGearList(player = state.player, meta = state.regression) {
  const unlockedList = getUnlockedTrophyGearList(meta);
  if (unlockedList.length === 0) return [];
  const byId = new Map(unlockedList.map((g) => [g.id, g]));

  if (player && Array.isArray(player.activeGearIds)) {
    return player.activeGearIds.map((id) => byId.get(id)).filter(Boolean);
  }
  const carryId = meta?.loadout?.carryoverGear;
  if (carryId && byId.has(carryId)) return [byId.get(carryId)];
  return [unlockedList[0]];
}

export function getTrophyGearBonuses(meta = state.regression, player = state.player) {
  const out = {};
  for (const trophy of getActiveTrophyGearList(player, meta)) {
    for (const [k, v] of Object.entries(trophy.effect ?? {})) {
      if (typeof v === "number") out[k] = (out[k] ?? 0) + v;
    }
  }
  return out;
}

export function evaluateMetaAchievements(meta = state.regression, player = state.player, season = state.season, opts = {}) {
  if (!meta) return [];
  if (!Array.isArray(meta.unlockedItems)) meta.unlockedItems = [];
  if (!Array.isArray(meta.trophyGear)) meta.trophyGear = [];

  const newlyUnlocked = [];
  const isKo = getLocale() === "ko";

  for (const ach of META_ACHIEVEMENTS) {
    // 이미 달성한 업적/장비는 중복 획득 불가
    if (meta.unlockedItems.includes(ach.id)) continue;
    if (ach.trophy?.id && meta.trophyGear.includes(ach.trophy.id)) {
      meta.unlockedItems.push(ach.id);
      continue;
    }
    let ok = false;
    try {
      ok = Boolean(ach.check({ meta, player, season }));
    } catch (_) {
      ok = false;
    }
    if (!ok) continue;

    meta.unlockedItems.push(ach.id);
    if (ach.rewardType === "rp" && ach.rewardValue > 0) {
      addBalance(ach.rewardValue);
    } else if (ach.rewardType === "trophy_gear" && ach.trophy) {
      if (!meta.trophyGear.includes(ach.trophy.id)) {
        meta.trophyGear.push(ach.trophy.id);
      }
      // 이번 회차에서 새로 최초 획득한 장비는 즉시 현재 캐릭터에 장착
      if (player) {
        if (!Array.isArray(player.activeGearIds)) {
          const carry = meta.loadout?.carryoverGear;
          player.activeGearIds = carry && meta.trophyGear.includes(carry) ? [carry] : [];
        }
        if (!player.activeGearIds.includes(ach.trophy.id)) {
          player.activeGearIds.push(ach.trophy.id);
        }
      }
      // 계승 장비가 아직 미지정이면 자동 지정
      if (meta.loadout && !meta.loadout.carryoverGear) {
        meta.loadout.carryoverGear = ach.trophy.id;
      }
      if (!opts.silent) enqueueGearAcquired(ach.trophy);
    }
    newlyUnlocked.push(ach);

    if (!opts.silent) {
      const msg = isKo
        ? `🏆 업적 달성: ${ach.nameKo} (${ach.rewardKo})`
        : `🏆 Achievement: ${ach.nameEn} (${ach.rewardEn})`;
      pushToast(msg, "good");
      pushLog({ msg, kind: "good" });
    }
  }

  if (newlyUnlocked.length > 0) saveRegressionMeta();
  return newlyUnlocked;
}

export function getPaidTrainingCost(training, player) {
  const isMlb = isMlbStage(player?.stage);
  return {
    amount: isMlb ? training.costMlbUsdMan : training.costKboMan,
    isMlb,
  };
}

export function executePaidTraining(player, season, trainingId) {
  if (!player || !season) return { ok: false, reason: "noSession" };
  const def = PAID_TRAININGS.find((t) => t.id === trainingId);
  if (!def) return { ok: false, reason: "notFound" };

  if (!season.paidTrainCounts) season.paidTrainCounts = {};
  if (!season.paidTrainWeekCounts || season.paidTrainWeekIndex !== season.weekIndex) {
    season.paidTrainWeekCounts = {};
    season.paidTrainWeekIndex = season.weekIndex;
  }

  const seasonUsed = season.paidTrainCounts[def.id] ?? 0;
  const weekUsed = season.paidTrainWeekCounts[def.id] ?? 0;
  if (seasonUsed >= def.maxPerSeason) return { ok: false, reason: "seasonLimit" };
  if (weekUsed >= def.weeklyLimit) return { ok: false, reason: "weekLimit" };

  const { amount } = getPaidTrainingCost(def, player);
  if ((player.money ?? 0) < amount) return { ok: false, reason: "noMoney" };

  player.money = Math.max(0, Math.round((player.money ?? 0) - amount));
  season.paidTrainCounts[def.id] = seasonUsed + 1;
  season.paidTrainWeekCounts[def.id] = weekUsed + 1;

  const isPitcher = player.talent === "pitcher" || player.role === "pitcher";
  const bump = (statKey, delta) => {
    const grp = BATTER_STATS.includes(statKey) ? "batter" : PITCHER_STATS.includes(statKey) ? "pitcher" : null;
    if (!grp || typeof player[grp]?.[statKey] !== "number") return;
    const cap = getPlayerStatCap(player, statKey);
    player[grp][statKey] = +Math.min(cap, player[grp][statKey] + delta).toFixed(1);
  };

  if (def.id === "TRN_PRIVATE_LAB") {
    if (isPitcher) {
      bump("velocity", 2.5);
      bump("control", 2.0);
    } else {
      bump("power", 2.5);
      bump("contact", 2.0);
    }
    player.stamina = Math.max(0, (player.stamina ?? 0) - 12);
  } else if (def.id === "TRN_LEGEND_1ON1") {
    if (isPitcher) {
      bump("breaking", 2.0);
      bump("mental", 2.0);
    } else {
      bump("eye", 2.0);
      bump("power", 2.0);
    }
    addFame(player, 8);
  } else if (def.id === "TRN_TRACKMAN_BIO") {
    if (isPitcher) {
      bump("control", 2.0);
      bump("breaking", 2.0);
    } else {
      bump("eye", 2.0);
      bump("contact", 2.0);
    }
    player.condition = Math.min(100, (player.condition ?? 50) + 5);
  } else if (def.id === "TRN_VIP_HYPERBARIC") {
    player.stamina = player.maxStamina ?? 100;
    player.condition = Math.min(100, (player.condition ?? 50) + 15);
    if (player.injury && !player.injury.surgery && (player.injury.weeksLeft ?? 0) > 1) {
      player.injury.weeksLeft = Math.max(1, player.injury.weeksLeft - 1);
    }
  }

  return { ok: true, training: def, cost: amount };
}
