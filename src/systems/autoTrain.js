// 자동훈련 — 선수 타입 프리셋
//
// 방향형 프리셋은 "스탯별 목표 비중"(0~1)을 사용한다. 목표치 = 비중 × 해당 stat cap.
// 트레이너는 매 일자, 목표 대비 가장 부족한 스탯을 키우는 훈련을 (부족분 비례로) 고른다.
//   - 비중대로 빌드가 형성됨 (예: 슬러거는 파워가 가장 높고 투수 스탯은 안 키움)
//   - 목표(비중×cap)에 닿으면 그 스탯은 더 키우지 않음 → 다른 스탯으로 전환
//     (경기 경험으로 솟은 스탯도 목표 초과면 자동 제외 — 멘탈만 솟는 문제 방지)
//   - 비중 0 = 그 스탯을 올리는 훈련은 안 함
// 밸런스 프리셋은 그룹별 25점 격차와 각 능력치의 cap을 기준으로 한다.
// 라벨/설명은 i18n 의 preset.<key>.{label,desc} 에서 조회.

import { state } from "../state.js";
import { doDailyAction } from "./week.js";
import { getPlayerStatCap, BATTER_STATS, PITCHER_STATS } from "./player.js";
import { getMasterDb } from "../data/dataLoader.js";

const BALANCED_STAT_GAP = 25;
const MAX_WEEKLY_STAT_TRANSFER = 0.25;

// 스탯 순서: 컨택 파워 선구 주력 수비 | 구속 제구 변화 스태 멘탈
function W(contact, power, eye, speed, defense, velocity, control, breaking, stamina, mental) {
  return { contact, power, eye, speed, defense, velocity, control, breaking, stamina, mental };
}

export const AUTO_PRESETS = {
  //                  컨택  파워  선구  주력  수비  구속  제구  변화  스태  멘탈
  slugger:    { statWeights: W(0.82, 1.00, 0.82, 0.64, 0.64, 0, 0, 0, 0, 0) },          // 거포 — 파워 최우선
  contact:    { statWeights: W(1.00, 0.68, 0.92, 0.76, 0.70, 0, 0, 0, 0, 0) },          // 교타자 — 컨택/선구
  speedster:  { statWeights: W(0.84, 0.70, 0.76, 1.00, 0.80, 0, 0, 0, 0, 0) },          // 호타준족 — 주력 중심 호타
  defender:   { statWeights: W(0.72, 0.58, 0.70, 0.88, 1.00, 0, 0, 0, 0, 0) },          // 수비형 — 수비/주력
  batter_balance:  { statWeights: W(1, 1, 1, 1, 1, 0, 0, 0, 0, 0), balanceGroups: [BATTER_STATS] },
  fireballer: { statWeights: W(0, 0, 0, 0, 0, 1.00, 0.76, 0.78, 0.88, 0.70) },          // 파워피처 — 구속/스태미나
  finesse:    { statWeights: W(0, 0, 0, 0, 0, 0.70, 1.00, 0.92, 0.76, 0.88) },          // 기교파 — 제구/변화구/멘탈
  pitcher_balance: { statWeights: W(0, 0, 0, 0, 0, 1, 1, 1, 1, 1), balanceGroups: [PITCHER_STATS] },
  two_way:    { statWeights: W(1, 1, 1, 1, 1, 1, 1, 1, 1, 1), balanceGroups: [BATTER_STATS, PITCHER_STATS] },
  recovery:   { statWeights: W(0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5), restBias: 0.6 }, // 회복 우선
};

// 프리셋의 최고 비중 스탯 키 (동률이면 스탯 순서상 첫 번째). 안내 메시지/캡 판정용.
export function topWeightStat(presetKey) {
  const preset = AUTO_PRESETS[presetKey];
  if (!preset) return null;
  let best = null, bestW = -1;
  for (const [stat, w] of Object.entries(preset.statWeights)) {
    if (w > bestW) { bestW = w; best = stat; }
  }
  return best;
}

// 25점을 넘긴 격차는 서서히 좁힌다. 주간 조정은 그룹당 최대 0.25점만 옮겨 총합을 보존한다.
export function clampStatsToDirection(player, presetKey) {
  const groups = AUTO_PRESETS[presetKey]?.balanceGroups;
  if (!groups || !player) return;
  for (const stats of groups) {
    const values = player[stats === BATTER_STATS ? "batter" : "pitcher"];
    const sorted = stats.filter(stat => Number.isFinite(values?.[stat])).sort((a, b) => values[a] - values[b]);
    const weakest = sorted.find(stat => values[stat] < getPlayerStatCap(player, stat));
    const strongest = sorted.at(-1);
    if (!weakest) continue;
    const excess = Math.round((values[strongest] - values[weakest] - BALANCED_STAT_GAP) * 100);
    const headroom = Math.round((getPlayerStatCap(player, weakest) - values[weakest]) * 100);
    const transfer = Math.min(MAX_WEEKLY_STAT_TRANSFER * 100, Math.floor(excess / 2), headroom) / 100;
    if (transfer <= 0) continue;
    values[strongest] = +(values[strongest] - transfer).toFixed(2);
    values[weakest] = +(values[weakest] + transfer).toFixed(2);
  }
}

// 밸런스 방향은 대상 스탯이 각자의 cap에 도달하면 종료한다.
export function isTrainDirectionMaxed(player, presetKey) {
  const preset = AUTO_PRESETS[presetKey];
  if (!preset || !player) return false;
  if (preset.balanceGroups) {
    return preset.balanceGroups.flat().every(stat => statValue(player, stat) >= getPlayerStatCap(player, stat));
  }
  const stat = topWeightStat(presetKey);
  if (!stat) return false;
  const v = statValue(player, stat);
  const cap = getPlayerStatCap(player, stat);
  return v != null && isFinite(cap) && v >= cap;
}

function statValue(player, stat) {
  if (player.batter?.[stat] !== undefined) return player.batter[stat];
  if (player.pitcher?.[stat] !== undefined) return player.pitcher[stat];
  return null;
}

// 목표 대비 부족분 (0~1). 이미 목표 도달이면 0.
function statDeficit(stat, player, weight) {
  if (!weight || weight <= 0) return 0;
  const v = statValue(player, stat);
  if (v == null) return 0;
  const cap = getPlayerStatCap(player, stat);
  if (!isFinite(cap) || cap <= 0) return 0;
  const target = weight * cap;
  if (v >= target) return 0;
  return (target - v) / cap;
}

// 능력치 → 표시용 대표 훈련. 자동훈련은 "어떤 능력치를 올릴지"를 방향(프리셋)으로 정하고,
// 그 능력치 하나만 올린다(아래 pickAutoAction). 실제 상승 능력치와 훈련 종목을 분리해 —
// 옛 방식의 "훈련 종목이 고정 2스탯을 동시에 올려 특정 능력치(컨택/제구/파워)만 솟던" 불균형 제거.
// 훈련 이름·체력소모·부상위험은 이 대표 훈련에서 가져온다(피드/로그 표시용).
const STAT_TRAINING = {
  contact:  "batting",
  power:    "weight",
  eye:      "eye_drill",
  speed:    "running",
  defense:  "fielding",
  velocity: "pitching",
  control:  "breaking_drill",
  breaking: "breaking_drill",
  stamina:  "weight",
  mental:   "mental",
};

const ALL_STATS = [...BATTER_STATS, ...PITCHER_STATS];

// 경기 경험치(applyGameExperience) 클램프용 능력치 목표 맵 { contact:150, power:120, ... }.
//   - 방향형: 목표 = 비중 × cap → 경기를 잘 해도 비중 이상으로 특정 능력치가 솟지 않음(빌드 형태 유지).
//   - 밸런스: 경기 경험치를 허용하고 주말에 그룹 내 격차만 조정한다.
// presetKey 없으면 null → 클램프 안 함(기존 동작).
export function directionTargets(player, presetKey) {
  const preset = AUTO_PRESETS[presetKey];
  if (!preset || !player) return null;
  if (preset.balanceGroups) return null;
  const out = {};
  for (const stat of ALL_STATS) {
    const w = preset.statWeights[stat] ?? 0;
    const cap = getPlayerStatCap(player, stat);
    if (!isFinite(cap) || cap <= 0) continue;
    out[stat] = w * cap;
  }
  return out;
}

// 다음 한 칸의 행동 결정 — 방향의 목표 대비 가장 부족한 "능력치 하나"를 부족분 비례 추첨으로 선택.
//   - 밸런스: 25점 넘게 뒤처진 스탯을 우선하고, 평소에는 cap 미만 스탯을 균등 추첨한다.
//   - 방향형: 목표 = 비중×cap. 비중 높은 능력치일수록 목표가 높아 더 자주 뽑힘(빌드 형성). 비중 0 은 제외.
//   세션당 능력치 1개만 올리므로, 대상 능력치가 많은 양방향(10종)은 타자/투수 밸런스(5종)보다 능력치당 절반 속도로 오른다.
// 모든 목표 도달(또는 비중 0뿐) 이면 휴식.
export function pickAutoAction(presetKey, player) {
  if (player.injury) return { action: "rest" };
  if (player.stamina < 25) return { action: "rest" };
  const preset = AUTO_PRESETS[presetKey];
  if (!preset) return { action: "rest" };

  // restBias (회복 우선) — 일정 확률로 휴식
  if (preset.restBias && Math.random() < preset.restBias) return { action: "rest" };
  // 체력 50 미만이면 추가 휴식 확률
  if (player.stamina < 50 && Math.random() < 0.2) return { action: "rest" };

  let scored;
  if (preset.balanceGroups) {
    scored = [];
    for (const stats of preset.balanceGroups) {
      const strongest = Math.max(...stats.map(stat => statValue(player, stat)));
      for (const stat of stats) {
        const value = statValue(player, stat);
        if (value == null || value >= getPlayerStatCap(player, stat)) continue;
        const excess = Math.max(0, strongest - value - BALANCED_STAT_GAP);
        scored.push([stat, 1 + excess / BALANCED_STAT_GAP]);
      }
    }
  } else {
    scored = ALL_STATS
      .map(stat => [stat, statDeficit(stat, player, preset.statWeights[stat])])
      .filter(([, deficit]) => deficit > 0);
  }
  const total = scored.reduce((sum, [, weight]) => sum + weight, 0);
  // 모든 목표 달성 — 더 키울 게 없음. 휴식.
  if (total <= 0.001) return { action: "rest" };

  // 부족분 비례 가중 추첨 → 가장 부족한 능력치일수록 자주 뽑힘
  let r = Math.random() * total;
  let chosen = scored[0][0];
  for (const [stat, def] of scored) {
    r -= def;
    if (r <= 0) { chosen = stat; break; }
  }
  return { action: "train", detail: STAT_TRAINING[chosen] ?? "batting", stat: chosen };
}

// 남은 평일 자동 진행
export function autoFillWeek(presetKey) {
  const days = [];
  let crits = 0;
  let injuriesBefore = state.player.injury ? 1 : 0;
  let newInjury = false;
  let safetyLimit = 10; // 무한 루프 방지
  while (state.season.dayIndex < 5 && safetyLimit-- > 0) {
    const pick = pickAutoAction(presetKey, state.player);
    const res = doDailyAction(pick.action, pick.detail, { stat: pick.stat });
    if (!res.ok) break;
    days.push({ pick, res });
    if (res.result?.critical) crits++;
    // 새 부상 감지
    if (state.player.injury && !injuriesBefore) {
      newInjury = true;
      injuriesBefore = 1;
    }
  }
  return { days, crits, newInjury };
}

const HINTABLE_PRESETS = [
  "slugger",
  "contact",
  "speedster",
  "defender",
  "batter_balance",
  "fireballer",
  "finesse",
  "pitcher_balance",
  "two_way",
];

function presetForLegendOrRole(card, rng = Math.random) {
  if (!card) return HINTABLE_PRESETS[Math.floor(rng() * HINTABLE_PRESETS.length)];
  if (card.isTwoWay || card.archetype === "two_way") return "two_way";
  const isPitcher = card.role === "pitcher" || ["SP", "RP", "CP"].includes(card.pitcherRole) || ["fireballer", "finesse_pit"].includes(card.archetype);
  if (isPitcher) {
    return card.archetype === "fireballer" ? "fireballer" : card.archetype === "finesse_pit" ? "finesse" : "pitcher_balance";
  }
  if (card.archetype === "slugger") return "slugger";
  if (card.archetype === "speedster") return "speedster";
  if (card.archetype === "technician") return "contact";
  return ["slugger", "contact", "speedster", "defender", "batter_balance"][Math.floor(rng() * 5)];
}

function presetForStaffItem(item, rng = Math.random) {
  const id = String(item?.id || "");
  if (/batting|hitting|bat/i.test(id)) return rng() < 0.5 ? "slugger" : "contact";
  if (/pitch|bullpen|mech/i.test(id)) return rng() < 0.5 ? "fireballer" : "finesse";
  if (/speed|sprint|agility/i.test(id)) return "speedster";
  if (/trainer|physio|sleep|diet/i.test(id)) return "two_way";
  return HINTABLE_PRESETS[Math.floor(rng() * HINTABLE_PRESETS.length)];
}

// 주간 '!' 깜짝 코치/전생 멘토 훈련 합류 생성 (매주 1~2개 훈련 방향에 등장)
export function rollWeeklyCoachHints(player, meta = null, rng = Math.random) {
  if (!player) return [];
  const db = state.masterDb || getMasterDb();
  const shopById = db?.economy?.shopById;
  const candidates = [];

  // 1) 보유 스태프 (상점 staff 카테고리)
  for (const itemId of player.ownedShopItems ?? []) {
    const item = shopById?.get ? shopById.get(itemId) : null;
    if (item && item.category === "staff") {
      candidates.push({
        sourceType: "staff",
        sourceId: item.id,
        nameKo: item.nameKo || "전담 스태프",
        nameEn: item.nameEn || "Personal Staff",
        presetKey: presetForStaffItem(item, rng),
        mult: 1.35,
        staminaSave: 3,
      });
    }
  }

  // 2) 은퇴 레전드 카드 / 구단 영구결번 동판 멘토
  const legendCards = Array.isArray(meta?.legendCards) ? meta.legendCards : [];
  for (const card of legendCards) {
    if (!card || card.cardId === player.careerId) continue;
    candidates.push({
      sourceType: "legend",
      sourceId: card.cardId,
      nameKo: `${card.name} (전생 멘토)`,
      nameEn: `${card.name} (Legend Mentor)`,
      presetKey: presetForLegendOrRole(card, rng),
      signatureTraitId: Array.isArray(card.catalogTraits) ? card.catalogTraits.find((x) => String(x).includes("gold") || String(x).includes("blue")) ?? null : null,
      mult: 1.40,
      staminaSave: 4,
    });
  }
  const clubPlaques = meta?.hallOfRecords?.[player.clubId || player.favoriteClubId]?.retiredNumbers ?? [];
  for (const pl of clubPlaques) {
    if (!pl?.playerName) continue;
    candidates.push({
      sourceType: "legend",
      sourceId: `plaque_${pl.jerseyNumber}_${pl.playerName}`,
      nameKo: `${pl.playerName} (#${pl.jerseyNumber})`,
      nameEn: `${pl.playerName} (#${pl.jerseyNumber})`,
      presetKey: presetForLegendOrRole(pl, rng),
      signatureTraitId: pl.signatureTraitId || pl.baseBlueTraitId || null,
      mult: 1.40,
      staminaSave: 4,
    });
  }

  // 3) 기본 구단 코치 폴백
  if (candidates.length === 0) {
    const roleHint = player.archetype === "fireballer" ? "fireballer"
      : player.archetype === "finesse_pit" ? "finesse"
      : player.archetype === "slugger" ? "slugger"
      : player.archetype === "speedster" ? "speedster"
      : player.archetype === "technician" ? "contact"
      : "two_way";
    candidates.push(
      {
        sourceType: "coach",
        sourceId: "club_skill_coach",
        nameKo: "구단 전담 코치",
        nameEn: "Club Skill Coach",
        presetKey: roleHint,
        mult: 1.30,
        staminaSave: 3,
      },
      {
        sourceType: "coach",
        sourceId: "club_cond_coach",
        nameKo: "수석 컨디셔닝 코치",
        nameEn: "Head Conditioning Coach",
        presetKey: HINTABLE_PRESETS[Math.floor(rng() * HINTABLE_PRESETS.length)],
        mult: 1.25,
        staminaSave: 3,
      }
    );
  }

  const hasPremiumSource = candidates.some((c) => c.sourceType === "staff" || c.sourceType === "legend");
  const wantCount = hasPremiumSource ? (rng() < 0.45 ? 2 : 1) : (rng() < 0.60 ? 1 : 0);
  if (wantCount <= 0) return [];

  const pool = [...candidates];
  const picked = [];
  const usedPresets = new Set();
  while (picked.length < wantCount && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    const item = pool.splice(idx, 1)[0];
    let pk = item.presetKey;
    if (usedPresets.has(pk)) {
      const alt = HINTABLE_PRESETS.find((k) => !usedPresets.has(k));
      if (!alt) continue;
      pk = alt;
    }
    usedPresets.add(pk);
    picked.push({
      ...item,
      presetKey: pk,
      bonusStat: topWeightStat(pk) || "contact",
      claimedThisWeek: false,
    });
  }
  return picked;
}

export function getActiveCoachHintForPreset(season, presetKey) {
  if (!season || !presetKey || !Array.isArray(season.weeklyHints)) return null;
  return season.weeklyHints.find((h) => h && h.presetKey === presetKey) ?? null;
}
