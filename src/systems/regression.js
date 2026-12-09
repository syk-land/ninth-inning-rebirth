// 회귀(NewGame+) 메타 영속화 + 액션.
//
// 캐릭터 세이브(ninthinning.save.v1)와 독립된 별도 localStorage 키에
// 영구 누적 데이터를 저장한다. 캐릭터 리셋/삭제와 무관하게 보존되어야 한다.
//
// 점수 산정: hallOfFame.computeHallOfFameScore 의 total 을 그대로 사용 — 은퇴 시
// recordRun(score) 호출이 balance / totalEarned / runs 를 업데이트.
//
// 영구 / 재구매 분류:
//   permanentPurchases  : 재능 슬롯, stage cap (영구 누적)
//   unlockedItems       : 도전과제 키 (영구)
//   loadout             : 다음 캐릭터에 적용될 1회용 선택 (시작능력치/특성/유물)
//                          → 캐릭터 생성 시 read, 생성 직후 reset

import { state } from "../state.js";
import {
  TALENT_SLOTS_TIERS, STAT_KEYS, STAT_CAP_STEP, statCapCost,
  STARTING_STAT_PRESETS, TRAITS, RELICS, isTraitUnlocked, relicCost,
} from "../data/shopCatalog.js";
import { getMasterDb, migrateRegressionSaveV1ToV2 } from "../data/dataLoader.js";

export const REGRESSION_KEY = "ninthinning.regression.v1";

// 기본 스키마. 새 사용자/로드 실패 시 모두 이 값으로 시작.
export function defaultRegressionMeta() {
  return {
    schemaVersion: 2,
    balance: 0,
    totalEarned: 0,
    runs: 0,
    favoriteClubId: "kbo_busan",
    permanentPurchases: {
      talentSlots: 0,                              // 0~2 (추가 슬롯 수. 총 1+N 재능)
      statCaps: {},                                // 스탯별 +5 캡 구매 횟수 { contact:N, ... } — 전 stage 공통
      ownedTraits: [],                              // 영구 소유 trait 키 — 장착/해제와 무관, 한 번 사면 보존
      ownedRelics: [],                              // 영구 소유 relic 키 (relicLevels 와 동기 — 키 존재 = 보유)
      relicLevels: {},                              // 유물 레벨 { relicKey: level(>=1) } — 재구매 시 +1, 효과 점증
    },
    unlockedItems: [],                              // 도전과제 해금 키
    trophyGear: [],                                 // 업적/이벤트 보상 영구 트로피 장비 ID 목록
    visitedClubs: [],                               // 다회차 누적 거쳐간 구단 ID 목록
    loadout: {
      startingStat: null,                           // "balanced" | "battingFocus" | "pitchingFocus"
      traits: [],                                   // 최대 3 — 장착 trait 키
      relics: [],                                   // 최대 2 — 장착 relic 키
      carryoverGear: null,                          // 다음 회차로 계승할 업적 장비 1개 ID
    },
    nemesisLedger: {},                              // 전생 숙적 및 설욕 기록장 (rivalId -> record map)
    hallOfRecords: {},                              // 구단별 영구결번·레전드 헌액 기록
    scoredCareerIds: [],                            // 중복 환생 정산 방지용 완료 커리어 ID 목록
    dailyAdDouble: { dateKey: "", count: 0 },       // 일일 은퇴 RP 2배 보상 카운터
    adDoubledCareerIds: [],                         // 2배 보상 중복 방지용 커리어 ID 목록
    legendCards: [],                                // 은퇴 레전드 드림팀 카드 보관함 (최대 40장)
    dreamTeam: { lineup: {}, clearedStages: [], matchCount: 0 }, // 드림팀 15인 로스터 + CPU 도장깨기 진행
  };
}

// 옛 v1 메타를 v2 스키마로 손실 없이 승격한다.
function migrateMeta(data) {
  if (!data || typeof data !== "object") return defaultRegressionMeta();
  const migrated = migrateRegressionSaveV1ToV2(data, getMasterDb());
  if (!migrated.dailyAdDouble || typeof migrated.dailyAdDouble !== "object") {
    migrated.dailyAdDouble = { dateKey: "", count: 0 };
  }
  if (!Array.isArray(migrated.adDoubledCareerIds)) migrated.adDoubledCareerIds = [];
  if (!Array.isArray(migrated.legendCards)) migrated.legendCards = [];
  if (!Array.isArray(migrated.trophyGear)) migrated.trophyGear = [];
  if (!Array.isArray(migrated.visitedClubs)) migrated.visitedClubs = [];
  if (!migrated.dreamTeam || typeof migrated.dreamTeam !== "object") {
    migrated.dreamTeam = { lineup: {}, clearedStages: [], matchCount: 0 };
  } else {
    if (!migrated.dreamTeam.lineup || typeof migrated.dreamTeam.lineup !== "object") migrated.dreamTeam.lineup = {};
    if (!Array.isArray(migrated.dreamTeam.clearedStages)) migrated.dreamTeam.clearedStages = [];
    migrated.dreamTeam.matchCount = Math.max(0, Number(migrated.dreamTeam.matchCount || 0));
  }
  return migrated;
}

export function loadRegressionMeta() {
  try {
    const raw = localStorage.getItem(REGRESSION_KEY);
    if (!raw) {
      state.regression = defaultRegressionMeta();
      return state.regression;
    }
    state.regression = migrateMeta(JSON.parse(raw));
    return state.regression;
  } catch (e) {
    console.error("regression load failed", e);
    state.regression = defaultRegressionMeta();
    return state.regression;
  }
}

export function saveRegressionMeta() {
  try {
    if (!state.regression) state.regression = defaultRegressionMeta();
    localStorage.setItem(REGRESSION_KEY, JSON.stringify(state.regression));
    return true;
  } catch (e) {
    console.error("regression save failed", e);
    return false;
  }
}

function ensureMeta() {
  if (!state.regression) state.regression = defaultRegressionMeta();
  return state.regression;
}

// ── 잔액 조작 ──────────────────────────────────────────────────────
export function addBalance(amount) {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const m = ensureMeta();
  m.balance += amount;
  m.totalEarned += amount;
  saveRegressionMeta();
  return m.balance;
}

// 차감 가능하면 차감 후 true, 부족하면 false (잔액 무변경).
export function spendBalance(amount) {
  if (!Number.isFinite(amount) || amount <= 0) return false;
  const m = ensureMeta();
  if (m.balance < amount) return false;
  m.balance -= amount;
  saveRegressionMeta();
  return true;
}

export function hasScoredCareer(careerId) {
  if (!careerId) return false;
  const m = state.regression;
  return Array.isArray(m?.scoredCareerIds) && m.scoredCareerIds.includes(careerId);
}

// 회귀 1회 기록 — 은퇴 시 HoF 점수를 balance/totalEarned 에 추가하고 runs++.
// careerId 가 주어지면 동일 커리어의 새로고침·중복 적립을 차단한다.
export function recordRun(score, careerId = null) {
  const m = ensureMeta();
  if (!Array.isArray(m.scoredCareerIds)) m.scoredCareerIds = [];
  if (careerId) {
    if (m.scoredCareerIds.includes(careerId)) return m;
    m.scoredCareerIds.push(careerId);
    if (m.scoredCareerIds.length > 50) {
      m.scoredCareerIds = m.scoredCareerIds.slice(-50);
    }
  }
  m.runs += 1;
  if (Number.isFinite(score) && score > 0) {
    m.balance += score;
    m.totalEarned += score;
  }
  saveRegressionMeta();
  return m;
}

// ── 영구 구매 ──────────────────────────────────────────────────────
// kind: "talentSlots" | "capBoost"
// talentSlots: payload 없음 — 다음 tier 자동 구매
// capBoost:    payload = { stat: "contact"|...|"mental" } — 해당 스탯 캡 +5 (상한 없음, 가격 점증)
// 성공 시 { ok: true, ... }, 실패 시 { ok: false, reason: "..." }.
export function purchasePermanent(kind, payload = {}) {
  const m = ensureMeta();
  if (kind === "talentSlots") {
    // 재능 슬롯은 회차 업적(2회차 +1, 5회차 +2) 전용 — 상점 구매 비활성화
    return { ok: false, reason: "achievement_only" };
  }
  if (kind === "capBoost") {
    const stat = payload.stat;
    if (!STAT_KEYS.includes(stat)) return { ok: false, reason: "invalid_stat" };
    if (!m.permanentPurchases.statCaps) m.permanentPurchases.statCaps = {};
    const owned = m.permanentPurchases.statCaps[stat] ?? 0;
    const cost = statCapCost(owned);
    if (m.balance < cost) return { ok: false, reason: "insufficient_balance" };
    m.balance -= cost;
    m.permanentPurchases.statCaps[stat] = owned + 1;
    saveRegressionMeta();
    return { ok: true, kind, stat, cost, add: STAT_CAP_STEP, owned: owned + 1 };
  }
  return { ok: false, reason: "unknown_kind" };
}

// ── 도전과제 해금 ─────────────────────────────────────────────────
// 중복 방지. 신규 해금 시 true, 이미 해금된 키면 false.
export function unlockItem(key) {
  if (!key) return false;
  const m = ensureMeta();
  if (m.unlockedItems.includes(key)) return false;
  m.unlockedItems.push(key);
  saveRegressionMeta();
  return true;
}

// ── 로드아웃 ──────────────────────────────────────────────────────
// 캐릭터 생성 직전 사용자가 상점에서 고른 1회용 선택 — startingStat / traits / relics.
// 캐릭터 생성 시 read 한 뒤 즉시 resetLoadout() 호출 (캐릭터당 1회 효과).
export function setStartingStat(presetKey) {
  const m = ensureMeta();
  if (presetKey !== null && !STARTING_STAT_PRESETS[presetKey]) return false;
  m.loadout.startingStat = presetKey;
  saveRegressionMeta();
  return true;
}

// 장착만 담당 — 포인트 차감 없음. 이미 소유한(ownedTraits) 항목만 장착 가능.
export function setTraits(traitKeys) {
  const m = ensureMeta();
  if (!Array.isArray(traitKeys)) return false;
  if (traitKeys.length > 3) return false;
  for (const k of traitKeys) {
    if (!TRAITS[k]) return false;
    if (!isTraitUnlocked(k, m.unlockedItems)) return false;
    if (!m.permanentPurchases.ownedTraits.includes(k)) return false;
  }
  m.loadout.traits = [...traitKeys];
  saveRegressionMeta();
  return true;
}

// 장착만 담당 — 포인트 차감 없음. 이미 소유한(ownedRelics) 항목만 장착 가능.
export function setRelics(relicKeys) {
  const m = ensureMeta();
  if (!Array.isArray(relicKeys)) return false;
  if (relicKeys.length > 2) return false;
  for (const k of relicKeys) {
    if (!RELICS[k]) return false;
    if (!m.permanentPurchases.ownedRelics.includes(k)) return false;
  }
  m.loadout.relics = [...relicKeys];
  saveRegressionMeta();
  return true;
}

// trait 구매 — 미소유시 비용 차감 + ownedTraits 등록. 소유 중이면 no-op.
export function purchaseTrait(key) {
  const m = ensureMeta();
  if (!TRAITS[key]) return { ok: false, reason: "invalid" };
  if (!isTraitUnlocked(key, m.unlockedItems)) return { ok: false, reason: "locked" };
  if (m.permanentPurchases.ownedTraits.includes(key)) return { ok: false, reason: "owned" };
  const cost = TRAITS[key].cost;
  if (m.balance < cost) return { ok: false, reason: "insufficient_balance" };
  m.balance -= cost;
  m.permanentPurchases.ownedTraits.push(key);
  saveRegressionMeta();
  return { ok: true, key, cost };
}

// relic 구매 — 미소유시 비용 차감 + ownedRelics 등록. 소유 중이면 no-op.
// 유물 구매 — 첫 구매는 Lv.1 보유, 재구매 시 레벨업(효과·가격 점증, 상한 없음).
export function purchaseRelic(key) {
  const m = ensureMeta();
  if (!RELICS[key]) return { ok: false, reason: "invalid" };
  if (!m.permanentPurchases.relicLevels) m.permanentPurchases.relicLevels = {};
  const curLevel = m.permanentPurchases.relicLevels[key] ?? 0;
  const cost = relicCost(key, curLevel);
  if (m.balance < cost) return { ok: false, reason: "insufficient_balance" };
  m.balance -= cost;
  const wasNew = curLevel === 0;
  m.permanentPurchases.relicLevels[key] = curLevel + 1;
  if (!m.permanentPurchases.ownedRelics.includes(key)) m.permanentPurchases.ownedRelics.push(key);
  // 최초 구매 유물은 빈 슬롯이 있으면 자동 장착 (최대 2개). 모든 구매 경로에서 일관 적용.
  let equipped = false;
  if (wasNew && m.loadout.relics.length < 2 && !m.loadout.relics.includes(key)) {
    m.loadout.relics.push(key);
    equipped = true;
  }
  saveRegressionMeta();
  return { ok: true, key, cost, level: curLevel + 1, equipped };
}

export function resetLoadout() {
  const m = ensureMeta();
  m.loadout = {
    startingStat: null,
    traits: [],
    relics: [],
    carryoverGear: m.loadout?.carryoverGear ?? null,
  };
  saveRegressionMeta();
}

// 다음 회차로 계승할 업적 장비 1개 선택 (null 이면 미선택)
export function setCarryoverGear(trophyId) {
  const m = ensureMeta();
  if (!m.loadout || typeof m.loadout !== "object") {
    m.loadout = { startingStat: null, traits: [], relics: [], carryoverGear: null };
  }
  if (!trophyId) {
    m.loadout.carryoverGear = null;
    saveRegressionMeta();
    return { ok: true, carryoverGear: null };
  }
  const owned = Array.isArray(m.trophyGear) ? m.trophyGear : [];
  if (!owned.includes(trophyId)) return { ok: false, reason: "not_owned" };
  m.loadout.carryoverGear = trophyId;
  saveRegressionMeta();
  return { ok: true, carryoverGear: trophyId };
}

// 캐릭터 생성 직전 호출 — 현재 loadout snapshot 을 반환하고 1회성 시작 능력치(startingStat)만 소진.
// 영구 보유 특성(traits), 유물(relics), 계승 장비(carryoverGear 1개) 프리셋은 다음 회차에서도 자동 유지된다.
export function consumeLoadoutForCharacter() {
  const m = ensureMeta();
  // 장착 유물의 레벨도 함께 넘김 — 캐릭터 효과 계산(traitEffects)에서 레벨 반영.
  const relicLevels = {};
  for (const k of m.loadout.relics) relicLevels[k] = m.permanentPurchases.relicLevels?.[k] ?? 1;
  const ownedGear = Array.isArray(m.trophyGear) ? m.trophyGear : [];
  const carryoverGear = m.loadout.carryoverGear && ownedGear.includes(m.loadout.carryoverGear)
    ? m.loadout.carryoverGear
    : (ownedGear[0] ?? null);
  const snapshot = {
    startingStat: m.loadout.startingStat,
    traits: [...m.loadout.traits],
    relics: [...m.loadout.relics],
    relicLevels,
    carryoverGear,
  };
  m.loadout = {
    startingStat: null,
    traits: [...m.loadout.traits],
    relics: [...m.loadout.relics],
    carryoverGear,
  };
  saveRegressionMeta();
  return snapshot;
}

export function recordVisitedClub(clubId) {
  if (!clubId || typeof clubId !== "string") return false;
  const m = ensureMeta();
  if (!Array.isArray(m.visitedClubs)) m.visitedClubs = [];
  if (m.visitedClubs.includes(clubId)) return false;
  m.visitedClubs.push(clubId);
  saveRegressionMeta();
  return true;
}

export const MAX_DAILY_AD_RP_DOUBLE = 3;

export function getTodayDateKey(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getRemainingDailyAdDoubles(now = new Date()) {
  const m = ensureMeta();
  const today = getTodayDateKey(now);
  if (!m.dailyAdDouble || m.dailyAdDouble.dateKey !== today) return MAX_DAILY_AD_RP_DOUBLE;
  return Math.max(0, MAX_DAILY_AD_RP_DOUBLE - Number(m.dailyAdDouble.count || 0));
}

export function hasDoubledCareerRp(careerId) {
  if (!careerId) return false;
  const m = state.regression;
  return Array.isArray(m?.adDoubledCareerIds) && m.adDoubledCareerIds.includes(careerId);
}

export function claimCareerAdDoubleBonus(careerId, bonusPts, now = new Date()) {
  const m = ensureMeta();
  const add = Math.round(Number(bonusPts) || 0);
  if (!careerId || add <= 0) return { ok: false, reason: "invalid" };
  if (hasDoubledCareerRp(careerId)) return { ok: false, reason: "already_claimed" };
  if (getRemainingDailyAdDoubles(now) <= 0) return { ok: false, reason: "daily_limit" };

  const today = getTodayDateKey(now);
  if (!m.dailyAdDouble || m.dailyAdDouble.dateKey !== today) {
    m.dailyAdDouble = { dateKey: today, count: 0 };
  }
  m.dailyAdDouble.count = Number(m.dailyAdDouble.count || 0) + 1;
  if (!Array.isArray(m.adDoubledCareerIds)) m.adDoubledCareerIds = [];
  m.adDoubledCareerIds.push(careerId);
  if (m.adDoubledCareerIds.length > 50) m.adDoubledCareerIds = m.adDoubledCareerIds.slice(-50);

  m.balance += add;
  m.totalEarned += add;
  saveRegressionMeta();
  return {
    ok: true,
    bonusAdded: add,
    remainingToday: getRemainingDailyAdDoubles(now),
    balance: m.balance,
  };
}

// 디버그/probe 용 — 전체 메타 초기화.
export function resetRegressionMeta() {
  state.regression = defaultRegressionMeta();
  saveRegressionMeta();
  return state.regression;
}
